/*
 * G1 flows, lot L2 (17/12, contract AVVISO-MOBILE-CLI-PERFORMANCE-NUCLEO-G1-FLUSSI-L2): the server side of workflow_run.
 *   a. the delegation port takes a 4th argument { signal, modelloRisolto }: after its own Stop check and before the child
 *      starts, it tells the program host the model the child REALLY uses, so a child the program declared cloud but that runs
 *      on the local engine still waits for the one local turn.
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createSessionRegistry } from '../src/session-registry.mjs'
import { attendiScritture } from '../src/session-store.mjs'
import { creaHostDelegato } from '../src/workflow/programma-host.mjs'
import { rimuoviCartellaDiProva } from './aiuto/rimuovi-cartella-di-prova.mjs'

const CON_TEMPO = { timeout: 30_000 }

function runtimeControllabile() {
  const runs = []
  return {
    runs,
    avviaSessioneFn(input) {
      let resolve
      const promise = new Promise((r) => { resolve = r })
      runs.push({ input, resolve })
      input.onEvento({ type: 'RunStarted', threadId: `t${runs.length}`, runId: `r${runs.length}` })
      return promise
    },
  }
}

async function scena(t, { extra = {}, avvio = {} } = {}) {
  const cartellaStore = mkdtempSync(join(tmpdir(), 'talos-flussi-l2-'))
  const runtime = runtimeControllabile()
  const registry = createSessionRegistry({ cartellaStore, avviaSessioneFn: runtime.avviaSessioneFn,
    preparaEsecuzioneFn: () => ({ cartella: '/tmp/x', comandoProva: 'npm test', task: { id: 'task', consegna: 'delega' } }),
    modello: 'm', chiave: 'k', cartellaEsisteFn: () => true, coordinazione: true, ...extra })
  t.after(async () => {
    await registry.chiudi?.()
    try { await attendiScritture({ cartellaStore }) } catch { /* cleanup anyway */ }
    rimuoviCartellaDiProva(cartellaStore)
  })
  const { sessionId } = registry.avvia('task', { permessiScelto: 'Workspace write', modalitaOperativaScelta: 'normale', ...avvio })
  // a local session starts after its engine check: wait for the first run instead of assuming it is synchronous
  for (let i = 0; i < 200 && !runtime.runs[0]; i++) await new Promise((r) => setTimeout(r, 10))
  assert.ok(runtime.runs[0], `the session never started: ${JSON.stringify(registry.stato?.(sessionId)?.stato ?? null)}`)
  return { registry, runtime, sessionId, input: runtime.runs[0].input }
}

const pausa = (ms = 30) => new Promise((r) => setTimeout(r, ms))

test('FL2-A-01 — two children declared cloud that really run on the local engine start one at a time', CON_TEMPO, async (t) => {
  // a cloud parent whose children default to the local engine (the CLI agents.model, Codex default_subagent_model)
  const { input } = await scena(t, { extra: { figlioDefault: { modello: 'local:mio.gguf' } } })
  const fini = new Map()
  const avviati = []
  const visti = []
  const delega = async (task, cartella, opzioni, extra) => {
    const esito = await input.onDelega(task, cartella, opzioni, {
      ...extra,
      modelloRisolto: async (modello) => { visti.push(modello); return extra.modelloRisolto(modello) },
    })
    if (esito?.esito === 'avviato') avviati.push(esito.childId)
    return esito
  }
  const attendiConclusione = (childId) => new Promise((resolve) => { fini.set(childId, resolve) })
  // the program host believes the parent is cloud (declared), the session really runs on the local engine
  const host = creaHostDelegato({ delega, attendiConclusione, cartella: '/tmp/x', modelloDelPadre: 'openrouter:z-ai/glm-5.3-flash' })
  const uno = host.agent('first child', {}, {})
  const due = host.agent('second child', {}, {})
  await pausa(80)
  assert.equal(avviati.length, 1, `only one local child may run at a time, started: ${avviati.length}`)
  assert.ok(visti.length >= 1 && visti.every((m) => typeof m === 'string' && m === 'local:mio.gguf'), `resolved models: ${JSON.stringify(visti)}`)
  fini.get(avviati[0])({ esito: 'succeeded', testo: 'uno' })
  await uno
  await pausa(80)
  assert.equal(avviati.length, 2)
  fini.get(avviati[1])({ esito: 'succeeded', testo: 'due' })
  assert.equal((await due).value, 'due')
})

test('FL2-A-02 — a stopped signal in the 4th argument starts no child', CON_TEMPO, async (t) => {
  const { input, runtime } = await scena(t)
  const ctl = new AbortController()
  ctl.abort()
  const prima = runtime.runs.length
  const esito = await input.onDelega('child', '/tmp/x', {}, { signal: ctl.signal })
  assert.equal(esito?.esito, 'rifiutato')
  assert.equal(esito?.codice, 'DELEGATION_STOPPED')
  assert.equal(runtime.runs.length, prima)
})

test('FL2-A-03 — a call with three arguments is unchanged: it starts the child', CON_TEMPO, async (t) => {
  const { input } = await scena(t)
  const esito = await input.onDelega('child', '/tmp/x', {})
  assert.equal(esito?.esito, 'avviato')
})
