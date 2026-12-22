/*
 * G1 flows L2, piece d4 (17/12/2026): Stop, resume and queue of a program started from the root session.
 *   1. the person's Stop of the root (and its deletion) aborts the program run and stops the children it started;
 *   2. the host gets esitoDelFiglio and a rispostaDelFiglio that answers at once for a child that already ended;
 *   3. a program's child delivers to the program, never as a message in the root's queue;
 *   4. the real eseguiProgramma with a real store: run_created keeps fingerprint and estimate, the Stop ends the run cancelled.
 * Fake delegation runtime, no real model. Scaffold copied from workflow-flussi-l2-server.test.mjs.
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createSessionRegistry } from '../src/session-registry.mjs'
import { attendiScritture } from '../src/session-store.mjs'
import { createWorkflowStore, listRunsForSession, readRunState, readEvents } from '../src/workflow/store.mjs'
import { rimuoviCartellaDiProva } from './aiuto/rimuovi-cartella-di-prova.mjs'
import { eseguiProgramma } from '../src/workflow/esegui-programma.mjs'

const CON_TEMPO = { timeout: 30_000 }
const IMPRONTA = 'b'.repeat(64)
const STIMA = { fasi: ['uno'], agentiMin: 1, agentiMax: 1, costoStimato: { minUsd: 0.05, maxUsd: 0.1 } }
const LIMITI = Object.freeze({ maxItemBytes: 1_048_576, maxRunBytes: 8_388_608 })
const pausa = (ms = 30) => new Promise((r) => setTimeout(r, ms))
const finoA = async (prova, volte = 300) => { for (let i = 0; i < volte && !prova(); i++) await pausa(10); return prova() }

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

async function scena(t, { flussi = {} } = {}) {
  const cartellaStore = mkdtempSync(join(tmpdir(), 'talos-flussi-l2-stop-'))
  const workflowDataRoot = mkdtempSync(join(tmpdir(), 'talos-flussi-l2-stop-dati-'))
  const runtime = runtimeControllabile()
  const corse = []
  const flussiDelProgramma = {
    workflowDataRoot,
    eseguiProgrammaFn: (argomenti) => { corse.push(argomenti); return new Promise(() => {}) },
    ...flussi,
  }
  const registry = createSessionRegistry({ cartellaStore, avviaSessioneFn: runtime.avviaSessioneFn,
    preparaEsecuzioneFn: () => ({ cartella: '/tmp/x', comandoProva: 'npm test', task: { id: 'task', consegna: 'delega' } }),
    modello: 'm', chiave: 'k', cartellaEsisteFn: () => true, coordinazione: true, flussiDelProgramma })
  t.after(async () => {
    await registry.chiudi?.()
    try { await attendiScritture({ cartellaStore }) } catch { /* cleanup anyway */ }
    rimuoviCartellaDiProva(cartellaStore)
    rimuoviCartellaDiProva(workflowDataRoot)
  })
  const { sessionId } = registry.avvia('task', { permessiScelto: 'Workspace write', modalitaOperativaScelta: 'normale' })
  assert.ok(await finoA(() => runtime.runs[0]), 'the session never started')
  return { registry, runtime, sessionId, input: runtime.runs[0].input, corse, workflowDataRoot }
}

const avvio = (programma = 'export const meta = { name: "x", description: "x", maxAgents: 1 }') => ({ fase: 'avvio', programma,
  argomenti: null, nome: 'Stop lot', toolCallId: 'c1', impronta: IMPRONTA, stima: STIMA, carta: 'persona' })
const FINE_BUONA = { ok: true, esito: { detto: 'child answer', comeFinita: 'naturale' } }

test('FL2-D4-01 — the Stop of the root aborts the program run and stops its child; so does the deletion', CON_TEMPO, async (t) => {
  const { input, registry, sessionId, runtime, corse } = await scena(t)
  assert.equal((await input.onFlussoFn(avvio())).ok, true)
  const { host, signal } = corse[0]
  const chiamata = host.agent('long child', {}, { signal })
  chiamata.catch(() => {})
  assert.ok(await finoA(() => runtime.runs[1]), 'the child never started')
  assert.equal(signal.aborted, false)
  registry.ferma(sessionId)
  assert.equal(signal.aborted, true, 'the root Stop must abort the program run')
  await assert.rejects(chiamata, (e) => e?.code === 'WORKFLOW_PROGRAM_STOPPED')
  const figlio = registry.elenca().find((v) => v.padreId === sessionId || v.parentId === sessionId)
  assert.ok(figlio, 'the child session is listed')
  assert.ok(await finoA(() => { const v = registry.elenca().find((x) => x.sessionId === figlio.sessionId); return v?.interrotta || v?.conclusa || v?.stato !== 'running' }),
    'the child the program started must be stopped')

  const altra = await scena(t)
  assert.equal((await altra.input.onFlussoFn(avvio())).ok, true)
  await altra.registry.elimina(altra.sessionId)
  assert.equal(altra.corse[0].signal.aborted, true, 'deleting the root must abort its program run')
})

test('FL2-D4-02 — the host gets esitoDelFiglio, and rispostaDelFiglio answers at once for a child that already ended', CON_TEMPO, async (t) => {
  const { input, runtime, corse } = await scena(t)
  assert.equal((await input.onFlussoFn(avvio())).ok, true)
  const { host } = corse[0]
  assert.equal(typeof host.esitoDelFiglio, 'function', 'esitoDelFiglio must reach the host')
  assert.equal(await host.esitoDelFiglio('nobody-here'), null)
  const chiamata = host.agent('child', {}, {})
  assert.ok(await finoA(() => runtime.runs[1]), 'the child never started')
  runtime.runs[1].resolve(FINE_BUONA)
  const fine = await chiamata
  assert.equal(typeof fine.childId, 'string')
  assert.equal(await host.esitoDelFiglio(fine.childId), 'succeeded')
  const risposta = await Promise.race([host.rispostaDelFiglio(fine.childId), pausa(2_000).then(() => 'hung')])
  assert.notEqual(risposta, 'hung', 'rispostaDelFiglio waited for an end that already happened')
  assert.equal(risposta.childId, fine.childId)
  assert.deepEqual(risposta.value, fine.value)
})

test('FL2-D4-03 — a program child delivers to the program, never as a message in the root queue', CON_TEMPO, async (t) => {
  const { input, registry, sessionId, runtime, corse } = await scena(t)
  assert.equal((await input.onFlussoFn(avvio())).ok, true)
  const chiamata = corse[0].host.agent('child', {}, {})
  assert.ok(await finoA(() => runtime.runs[1]), 'the child never started')
  runtime.runs[1].resolve(FINE_BUONA)
  await chiamata
  await pausa(200)
  const coda = registry.statoCoda(sessionId)?.voci
  assert.ok(Array.isArray(coda), 'the root queue is readable')
  assert.equal(coda.filter((m) => m.origine === 'delega').length, 0, JSON.stringify(coda))
  // a child delegated by the root itself still delivers to the root
  const propria = await input.onDelega('own child', '/tmp/x', {})
  assert.equal(propria.esito, 'avviato')
  assert.ok(await finoA(() => runtime.runs[2]), 'the own child never started')
  runtime.runs[2].resolve(FINE_BUONA)
  assert.ok(await finoA(() => (registry.statoCoda(sessionId)?.voci ?? []).some((m) => m.origine === 'delega')
    || runtime.runs.length > 3), 'the root own child must still deliver to the root')
})

test('FL2-D4-04 — real eseguiProgramma and store: run_created keeps fingerprint and estimate, the Stop ends it cancelled', CON_TEMPO, async (t) => {
  const esiti = []
  const vero = async (argomenti) => {
    try { const esito = await eseguiProgramma(argomenti); esiti.push(esito); return esito } catch (errore) { esiti.push({ lanciato: errore?.code ?? String(errore?.message ?? errore) }); throw errore }
  }
  const { input, registry, sessionId, runtime, workflowDataRoot } = await scena(t, { flussi: { eseguiProgrammaFn: vero } })
  const programma = "export const meta = { name: 'x', description: 'x', maxAgents: 10 }\nconst a = await agent('long child');\nreturn a"
  const risposta = await input.onFlussoFn(avvio(programma))
  assert.equal(risposta.ok, true, JSON.stringify(risposta))
  assert.ok(await finoA(() => runtime.runs[1], 1000), `the program never started its child: ${JSON.stringify(esiti)}`)
  registry.ferma(sessionId)
  let store = null
  for (let i = 0; i < 500 && !store; i++) {
    try { store = await createWorkflowStore({ workflowDataRoot, resultLimits: LIMITI }) } catch { await pausa(20) }
  }
  assert.ok(store, 'the program run never released the store')
  // read, then close the store BEFORE the scene's cleanup removes its folder
  let runId, eventi, state
  try {
    [runId] = await listRunsForSession(store, { rootSessionId: sessionId })
    eventi = runId ? await readEvents(store, { runId }) : []
    state = runId ? (await readRunState(store, { runId })).state : null
  } finally { await store.close() }
  assert.ok(runId, 'the program run is listed for the root session')
  assert.equal(eventi[0].type, 'run_created')
  assert.equal(JSON.stringify(eventi[0].payload).includes(IMPRONTA), true, 'run_created keeps the fingerprint')
  assert.equal(JSON.stringify(eventi[0].payload).includes('"agentiMax":1'), true, 'run_created keeps the estimate')
  assert.equal(state.run.status, 'cancelled', `the store must read the stopped run as cancelled: ${eventi.map((e) => e.type).join(',')} ${JSON.stringify(esiti.map((e) => e.diagnostics ?? e))}`)
})
