/*
 * G1 flows, lot L2, piece d3 (17/12/2026, contract AVVISO-MOBILE-CLI-PERFORMANCE-NUCLEO-G1-FLUSSI-L2 §2; judge decision
 * DECISIONE-GIUDICE-2026-12-17-L2-FLUSSI): the server side of workflow_run.
 *   a. only the ROOT session gets onFlussoFn; a child never does;
 *   b. the preview answers avvio: true and, when the model has a price, stimaPerAgenteUsd;
 *   c. the start builds the program host on the session's own delegation port and runs the program without waiting for its
 *      end: it answers a run id and «avviato», and the run carries the fingerprint and the dry-run estimate;
 *   d. «always» on the card of a program goes to consensiSessione.flussiSempre (never to the tools' consents), and that card
 *      no longer hides the session button;
 *   e. two children the program declares cloud but that really run on the local engine start one at a time.
 * Fake environment only: a controllable runtime, no model, a fake program runner.
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createSessionRegistry } from '../src/session-registry.mjs'
import { attendiScritture } from '../src/session-store.mjs'
import { CARTA_SEMPRE } from '../src/kernel/talosHarness.mjs'
import { chiaveSempreFlusso, sempreCopreFlusso, CAMPO_FLUSSI_SEMPRE } from '../src/workflow/flussi-sempre.mjs'
import { rimuoviCartellaDiProva } from './aiuto/rimuovi-cartella-di-prova.mjs'

const CON_TEMPO = { timeout: 30_000 }
const IMPRONTA = 'a'.repeat(64)
const STIMA = { fasi: ['uno'], agentiMin: 1, agentiMax: 2, costoStimato: { minUsd: 0.05, maxUsd: 0.1 } }
const pausa = (ms = 30) => new Promise((r) => setTimeout(r, ms))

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

async function scena(t, { extra = {}, flussi = {} } = {}) {
  const cartellaStore = mkdtempSync(join(tmpdir(), 'talos-flussi-l2-server-'))
  const workflowDataRoot = mkdtempSync(join(tmpdir(), 'talos-flussi-l2-dati-'))
  const runtime = runtimeControllabile()
  const corse = []
  const flussiDelProgramma = {
    workflowDataRoot,
    eseguiProgrammaFn: (argomenti) => { corse.push(argomenti); return new Promise(() => {}) }, // never ends: the start must not wait
    ...flussi,
  }
  const registry = createSessionRegistry({ cartellaStore, avviaSessioneFn: runtime.avviaSessioneFn,
    preparaEsecuzioneFn: () => ({ cartella: '/tmp/x', comandoProva: 'npm test', task: { id: 'task', consegna: 'delega' } }),
    modello: 'm', chiave: 'k', cartellaEsisteFn: () => true, coordinazione: true, flussiDelProgramma, ...extra })
  t.after(async () => {
    await registry.chiudi?.()
    try { await attendiScritture({ cartellaStore }) } catch { /* cleanup anyway */ }
    rimuoviCartellaDiProva(cartellaStore)
    rimuoviCartellaDiProva(workflowDataRoot)
  })
  const { sessionId } = registry.avvia('task', { permessiScelto: 'Workspace write', modalitaOperativaScelta: 'normale' })
  for (let i = 0; i < 200 && !runtime.runs[0]; i++) await pausa(10)
  assert.ok(runtime.runs[0], 'the session never started')
  return { registry, runtime, sessionId, input: runtime.runs[0].input, corse, workflowDataRoot }
}

const avvio = (extra = {}) => ({ fase: 'avvio', programma: 'export const meta = { name: "x", description: "x", maxAgents: 2 }', argomenti: null,
  nome: 'Review lot', toolCallId: 'c1', impronta: IMPRONTA, stima: STIMA, carta: 'persona', ...extra })

test('FL2-D3-01 — the root session gets onFlussoFn, a child does not', CON_TEMPO, async (t) => {
  const { input, runtime } = await scena(t)
  assert.equal(typeof input.onFlussoFn, 'function')
  const esito = await input.onDelega('child', '/tmp/x', {})
  assert.equal(esito?.esito, 'avviato')
  for (let i = 0; i < 200 && !runtime.runs[1]; i++) await pausa(10)
  assert.ok(runtime.runs[1], 'the child never started')
  assert.equal(runtime.runs[1].input.onFlussoFn, undefined)
})

test('FL2-D3-01b — without the program host option no session gets onFlussoFn', CON_TEMPO, async (t) => {
  const { input } = await scena(t, { extra: { flussiDelProgramma: null } })
  assert.equal(input.onFlussoFn, undefined)
})

test('FL2-D3-02 — the preview answers avvio: true and the price per agent of the session model', CON_TEMPO, async (t) => {
  const visti = []
  const { input } = await scena(t, { flussi: { stimaPerAgenteUsdFn: async (modello) => { visti.push(modello); return 0.12 } } })
  const risposta = await input.onFlussoFn({ fase: 'anteprima', programma: 'x', toolCallId: 'c1' })
  assert.equal(risposta.ok, true)
  assert.equal(risposta.avvio, true)
  assert.equal(risposta.stimaPerAgenteUsd, 0.12)
  assert.deepEqual(visti, ['m'])
  // an unknown price gives no estimate (the kernel keeps its own default)
  const { input: senza } = await scena(t, { flussi: { stimaPerAgenteUsdFn: async () => null } })
  const altra = await senza.onFlussoFn({ fase: 'anteprima', programma: 'x', toolCallId: 'c2' })
  assert.equal(altra.avvio, true)
  assert.equal('stimaPerAgenteUsd' in altra, false)
})

test('FL2-D3-03 — the start runs the program on the session delegation port and answers at once', CON_TEMPO, async (t) => {
  const { input, runtime, corse, workflowDataRoot } = await scena(t)
  const risposta = await input.onFlussoFn(avvio())
  assert.equal(risposta.ok, true)
  assert.equal(risposta.stato, 'avviato')
  assert.match(risposta.runId, /^[0-9a-f-]{36}$/u)
  assert.equal(corse.length, 1)
  const corsa = corse[0]
  assert.equal(corsa.runId, risposta.runId)
  assert.equal(corsa.registro, true)
  assert.equal(corsa.workflowDataRoot, workflowDataRoot)
  assert.equal(corsa.impronta, IMPRONTA)
  assert.deepEqual(corsa.stima, STIMA)
  assert.match(corsa.workflowId, /^[a-z0-9][a-z0-9._-]{0,127}$/u)
  assert.equal(typeof corsa.host?.agent, 'function')
  assert.ok(corsa.signal instanceof AbortSignal)
  // the host's agent() goes through the session's own onDelega: a child session starts
  const prima = runtime.runs.length
  corsa.host.agent('child task', {}, {}).catch(() => {})
  for (let i = 0; i < 200 && runtime.runs.length === prima; i++) await pausa(10)
  assert.equal(runtime.runs.length, prima + 1)
  // an unknown phase is a refusal, never a start
  const strana = await input.onFlussoFn({ fase: 'boh' })
  assert.equal(strana.ok, false)
  assert.equal(corse.length, 1)
})

/* Cure C1 (judge re-read L2, MEDIO 3): the card no longer offers the session button (sempreNonBasta) until the client sends
   ambito 'flusso'; the server side of that scope is still checked here. */
test('FL2-D3-04 — «always» on a program card goes to flussiSempre, never to the tools; the card hides its session button for now', CON_TEMPO, async (t) => {
  const { input, registry, sessionId } = await scena(t)
  const parti = { impronta: IMPRONTA, cartella: '/tmp/x', agentiMax: 2, maxUsd: 0.1 }
  const chiave = chiaveSempreFlusso(parti)
  const risposta = Promise.resolve(input.chiediApprovazioneFn({ tipo: 'workflow_run', toolCallId: 'c1', ...STIMA, impronta: IMPRONTA,
    sempreFlusso: chiave, [CARTA_SEMPRE]: true }))
  let carta = null
  for (let i = 0; i < 200 && !carta; i++) { carta = registry.domandaInAttesa(sessionId)?.requestId ? registry.domandaInAttesa(sessionId) : null; if (!carta) await pausa(10) }
  assert.ok(carta, 'the card never arrived')
  assert.equal(carta.azione?.tipo, 'workflow_run')
  assert.equal(carta.azione?.sempreNonBasta, true)
  const esito = await registry.rispondiApprovazione(sessionId, carta.requestId, true, { ambito: 'flusso' })
  assert.equal(esito?.code, undefined, JSON.stringify(esito))
  assert.equal(await risposta, true)
  const voce = registry.leggiSessioneContesto?.(sessionId)
  const consensi = voce?.consensiSessione ?? input.consensiSessione
  assert.deepEqual(consensi?.[CAMPO_FLUSSI_SEMPRE], [chiave])
  assert.equal(sempreCopreFlusso(consensi, parti), true)
  assert.equal(input.permessiPerAttrezzo.workflow_run, undefined)
  // a card with no «always» key refuses the flow scope
  const seconda = Promise.resolve(input.chiediApprovazioneFn({ tipo: 'workflow_run', toolCallId: 'c2', [CARTA_SEMPRE]: true }))
  let altra = null
  for (let i = 0; i < 200 && !altra; i++) { altra = registry.domandaInAttesa(sessionId)?.requestId ? registry.domandaInAttesa(sessionId) : null; if (!altra) await pausa(10) }
  const rifiutata = await registry.rispondiApprovazione(sessionId, altra.requestId, true, { ambito: 'flusso' })
  assert.equal(rifiutata?.code, 'QUERY_INVALID')
  await registry.rispondiApprovazione(sessionId, altra.requestId, false)
  await seconda
  assert.equal(consensi[CAMPO_FLUSSI_SEMPRE].length, 1)
})

test('FL2-D3-05 — two children declared cloud that run on the local engine start one at a time through the server wiring', CON_TEMPO, async (t) => {
  const { input, runtime, corse } = await scena(t, { extra: { modello: 'openrouter:z-ai/glm-5.3-flash', figlioDefault: { modello: 'local:mio.gguf' } } })
  const risposta = await input.onFlussoFn(avvio())
  assert.equal(risposta.ok, true)
  const prima = runtime.runs.length
  const { host } = corse[0]
  host.agent('first', {}, {}).catch(() => {})
  host.agent('second', {}, {}).catch(() => {})
  await pausa(300)
  assert.equal(runtime.runs.length - prima, 1, `only one local child may run at a time, started: ${runtime.runs.length - prima}`)
})
