/**
 * G1 flows L2, three items of the list «before the flows are turned on» (18/12/2026), after the B1-B3 cures.
 *   (a) A child whose start was already done when the Stop came, but not yet recorded in its run, is closed by force too: the
 *       defensive re-arm in delegaDelProgramma arms the forced close again, because the Stop's timer is already gone (it ran
 *       out while the start was in flight, or B1 cleared it when the run's other recorded children closed).
 *   (b) workflow_control cancel on a program run arms the forced close of its children exactly like the root Stop (the same
 *       per-run timer, once), and B1 clears it when the children close in time.
 *   (c) Every child of a program has a cap of model calls, with or without a spend estimate: past
 *       CHIAMATE_MAX_DEL_FIGLIO_DEL_PROGRAMMA calls it is stopped and ends with WORKFLOW_CHILD_CALL_CAP.
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import * as registro from '../src/session-registry.mjs'
import { attendiScritture } from '../src/session-store.mjs'
import { rimuoviCartellaDiProva } from './aiuto/rimuovi-cartella-di-prova.mjs'

const { createSessionRegistry } = registro
const CON_TEMPO = { timeout: 60_000 }
const IMPRONTA = 'a'.repeat(64)
const pausa = (ms = 30) => new Promise((r) => setTimeout(r, ms))
const finoA = async (prova, volte = 300) => { for (let i = 0; i < volte && !prova(); i++) await pausa(10); return prova() }
const META = "export const meta = { name: 'acc', description: 'turn-on probe', maxAgents: 5 }\n"
const FINE_BUONA = { ok: true, esito: { detto: 'child answer', comeFinita: 'naturale' } }
let sequenza = 0
// one model call whose provider declares its cost
const spesa = (usd) => ({ type: 'CUSTOM', name: 'consumo-fornitore', _sequenza: ++sequenza,
  value: { costoDichiarato: usd, usage: { prompt_tokens: 10, completion_tokens: 5, cost: usd } } })
// one model call with no declared cost
const senzaCosto = () => ({ type: 'CUSTOM', name: 'consumo-fornitore', _sequenza: ++sequenza,
  value: { usage: { prompt_tokens: 10, completion_tokens: 5 } } })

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

async function scena(t, { flussi = {}, extra = {} } = {}) {
  const cartellaStore = mkdtempSync(join(tmpdir(), 'talos-flussi-l2-acc-'))
  const workflowDataRoot = mkdtempSync(join(tmpdir(), 'talos-flussi-l2-acc-dati-'))
  const runtime = runtimeControllabile()
  const corse = []
  const flussiDelProgramma = {
    workflowDataRoot,
    eseguiProgrammaFn: (argomenti) => { corse.push(argomenti); return new Promise(() => {}) },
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
  assert.ok(await finoA(() => runtime.runs[0]), 'the session never started')
  const annunci = []
  registry.iscriviti(sessionId, (e) => { if (e?.type === 'CUSTOM' && e.name === 'talos.agenti') annunci.push(e.value) })
  return { registry, sessionId, runtime, input: runtime.runs[0].input, corse, annunci }
}

const avvio = (stima, nome = 'Turn-on lot') => ({ fase: 'avvio', programma: META + 'return 1', argomenti: null, nome, toolCallId: 'acc1',
  impronta: IMPRONTA, stima, carta: 'persona' })
const STIMA = (agenti, maxUsd = 0.1) => ({ fasi: ['uno'], agentiMin: 1, agentiMax: agenti, costoStimato: { minUsd: maxUsd / 2, maxUsd } })
const segnali = (input) => Object.values(input).filter((v) => v instanceof AbortSignal)
const idDelFiglio = (annunci, n) => [...new Set(annunci.filter((a) => a.reason === 'created').map((a) => a.childId))][n]
const finiDi = (annunci, childId) => annunci.filter((a) => a.childId === childId && a.reason === 'completed')
const anteprima = (input) => input.onFlussoFn({ fase: 'anteprima', programma: META + 'return 1', toolCallId: 'acc-anteprima' })

/** Records the setTimeout handles armed with one delay, and which of them clearTimeout cleared. */
function spiaDeiTimer(t, ritardo, { subito = false } = {}) {
  const originaleSet = globalThis.setTimeout
  const originaleClear = globalThis.clearTimeout
  const armati = []
  const cancellati = new Set()
  const scattati = []
  globalThis.setTimeout = function (fn, ms, ...resto) {
    if (subito && ms === ritardo) {
      /* a fake clock for this delay only: the grace runs out at once (on the next microtask), as when a start takes longer than it */
      const handle = { unref() { return this }, ref() { return this } }
      armati.push(handle)
      queueMicrotask(() => { if (!cancellati.has(handle)) { scattati.push(handle); fn(...resto) } })
      return handle
    }
    const handle = originaleSet.call(this, fn, ms, ...resto)
    if (ms === ritardo) armati.push(handle)
    return handle
  }
  globalThis.clearTimeout = function (handle) {
    cancellati.add(handle)
    if (armati.includes(handle) && subito) return undefined
    return originaleClear.call(this, handle)
  }
  t.after(() => { globalThis.setTimeout = originaleSet; globalThis.clearTimeout = originaleClear })
  return { armati, cancellati, scattati, vivi: () => armati.filter((h) => !cancellati.has(h) && !scattati.includes(h)).length }
}

test('FL2-ACC-A-01 — a child started before the Stop but recorded after it is closed by force (defensive re-arm)', CON_TEMPO, async (t) => {
  const GRAZIA = 211
  const spia = spiaDeiTimer(t, GRAZIA, { subito: true })
  /* The Stop comes from INSIDE the child's start, after the R3 check of onDelega has passed (the orchestrator checks the folder
     synchronously, then creates the session): the window the re-arm covers. The grace of the Stop's timer runs out before the
     child is recorded in its run (fake clock: as a start slower than the grace would), so that timer closes nobody. */
  let registryDellaScena = null
  let sessioneDellaScena = null
  let fermaDentroLAvvio = false
  let fermateDentro = 0
  const cartellaEsisteFn = () => {
    if (fermaDentroLAvvio) { fermaDentroLAvvio = false; fermateDentro += 1; registryDellaScena.ferma(sessioneDellaScena) }
    return true
  }
  const { input, runtime, corse, registry, sessionId, annunci } = await scena(t, { flussi: { attesaChiusuraFigliMs: GRAZIA }, extra: { cartellaEsisteFn } })
  registryDellaScena = registry
  sessioneDellaScena = sessionId
  assert.equal((await input.onFlussoFn(avvio(STIMA(2)))).ok, true)
  const { host } = corse[0]
  fermaDentroLAvvio = true
  const tardiva = host.agent('a child whose start meets the Stop, stuck', {}, {}).catch((errore) => errore)
  assert.ok(await finoA(() => runtime.runs[1]), 'the child never started')
  assert.equal(fermateDentro, 1, 'the Stop did not come inside the start')
  assert.ok(await finoA(() => idDelFiglio(annunci, 0)), 'the child was never announced')
  const tardivo = idDelFiglio(annunci, 0)
  assert.ok(spia.scattati.includes(spia.armati[0]), 'the Stop\'s own timer must have run out before the child was recorded')
  assert.ok(await tardiva, 'the program must not get a success from a stopped run')
  assert.ok(await finoA(() => finiDi(annunci, tardivo).length === 1), `the late child is never closed by force (${finiDi(annunci, tardivo).length} end lines, ${spia.armati.length} timers)`)
  assert.equal(finiDi(annunci, tardivo)[0].operation?.status, 'failed')
  assert.equal(await host.esitoDelFiglio(tardivo), 'failed')
  assert.equal(spia.armati.length, 2, 'the re-arm armed the forced close exactly once more')
  // the root's place frees: a new preview passes
  const nuova = await anteprima(input)
  assert.equal(nuova.ok, true, `the late child keeps the root taken: ${nuova.messaggio}`)
})

async function scenaConAnnulla(t, GRAZIA) {
  const chiamateAlServer = []
  const workflowPerIlModelloFn = async (nome, argomenti) => {
    chiamateAlServer.push({ nome, argomenti })
    throw Object.assign(new Error('a program run is driven by its program, not by the workflow runtime'), { code: 'WORKFLOW_PROGRAM_RUN_NOT_CONTROLLABLE' })
  }
  const s = await scena(t, { flussi: { attesaChiusuraFigliMs: GRAZIA }, extra: { workflowPerIlModelloFn } })
  return { ...s, chiamateAlServer }
}

test('FL2-ACC-B-01 — workflow_control cancel arms the forced close like the Stop: a stuck child is closed by force, once', CON_TEMPO, async (t) => {
  const GRAZIA = 223
  const spia = spiaDeiTimer(t, GRAZIA)
  const { input, runtime, corse, registry, sessionId, annunci, chiamateAlServer } = await scenaConAnnulla(t, GRAZIA)
  const avviato = await input.onFlussoFn(avvio(STIMA(1)))
  assert.equal(avviato.ok, true)
  const { host } = corse[0]
  const fine = host.agent('stuck child', {}, {}).then(() => null, (errore) => errore)
  assert.ok(await finoA(() => runtime.runs[1]), 'the child never started')
  assert.ok(await finoA(() => idDelFiglio(annunci, 0)), 'the child was never announced')
  const childId = idDelFiglio(annunci, 0)
  const testo = String(await input.onWorkflowFn('workflow_control', { runId: avviato.runId, azione: 'cancel' }))
  assert.match(testo, /cancel accepted/)
  assert.equal(chiamateAlServer.length, 0)
  assert.equal(spia.armati.length, 1, 'cancel must arm the forced close of the run, as the Stop does')
  // idempotent: a second cancel and a later Stop arm nothing more
  assert.match(String(await input.onWorkflowFn('workflow_control', { runId: avviato.runId, azione: 'cancel' })), /already/)
  registry.ferma(sessionId)
  assert.equal(spia.armati.length, 1, 'a second cancel or the Stop must not arm a second timer')
  assert.ok(await fine, 'the forced end reaches the program as a failure')
  assert.ok(await finoA(() => finiDi(annunci, childId).length === 1), `the stuck child is never closed by force (${finiDi(annunci, childId).length})`)
  assert.equal(finiDi(annunci, childId)[0].operation?.status, 'failed')
  assert.equal(await host.esitoDelFiglio(childId), 'failed')
  const nuova = await anteprima(input)
  assert.equal(nuova.ok, true, `the stuck child keeps the root taken after a cancel: ${nuova.messaggio}`)
})

test('FL2-ACC-B-02 — after a cancel the timer is cleared when the child closes in time (cure B1 on the cancel path)', CON_TEMPO, async (t) => {
  const GRAZIA = 7_779
  const spia = spiaDeiTimer(t, GRAZIA)
  const { input, runtime, corse, annunci } = await scenaConAnnulla(t, GRAZIA)
  const avviato = await input.onFlussoFn(avvio(STIMA(1)))
  assert.equal(avviato.ok, true)
  const fine = corse[0].host.agent('child', {}, {}).catch((errore) => errore)
  assert.ok(await finoA(() => runtime.runs[1]), 'the child never started')
  assert.ok(await finoA(() => idDelFiglio(annunci, 0)))
  await input.onWorkflowFn('workflow_control', { runId: avviato.runId, azione: 'cancel' })
  assert.equal(spia.vivi(), 1, 'cancel must arm the forced close')
  runtime.runs[1].resolve(FINE_BUONA)
  await fine
  assert.ok(await finoA(() => spia.vivi() === 0), 'the timer stays armed after the child closed')
})

test('FL2-ACC-C-01 — a priced child well under its spend cap still stops at the cap of model calls, with its own code', CON_TEMPO, async (t) => {
  const N = registro.CHIAMATE_MAX_DEL_FIGLIO_DEL_PROGRAMMA
  assert.equal(N, 250, 'the cap of model calls of a program child is a named constant (250, Hermes delegation.max_iterations)')
  assert.ok(N > registro.CHIAMATE_SENZA_COSTO_MAX_DEL_FIGLIO, 'the call cap never stops a child before the unpriced cap')
  const { input, runtime, corse } = await scena(t)
  assert.equal((await input.onFlussoFn(avvio(STIMA(1)))).ok, true) // spend cap 0.1 USD
  const esito = corse[0].host.agent('busy child', {}, {}).then(() => null, (errore) => errore)
  assert.ok(await finoA(() => runtime.runs[1]), 'the child never started')
  const figlio = runtime.runs[1].input
  await pausa(50)
  for (let i = 0; i < N - 1; i++) figlio.onEvento(spesa(0.0001)) // 0.0249 USD in all: a quarter of its cap
  await pausa(50)
  assert.ok(!segnali(figlio).some((s) => s.aborted), `stopped before ${N} calls`)
  figlio.onEvento(spesa(0.0001))
  assert.ok(await finoA(() => segnali(figlio).some((s) => s.aborted)), `a child past ${N} model calls is never stopped`)
  runtime.runs[1].resolve(FINE_BUONA)
  const errore = await esito
  assert.ok(errore, 'the child stopped at its call cap must not come back as a success')
  assert.equal(errore.code, 'WORKFLOW_CHILD_CALL_CAP')
  assert.match(errore.message, new RegExp(`stopped after ${N} model calls`, 'u'))
  assert.ok(Math.abs(errore.costUsd - N * 0.0001) < 1e-9, `its real cost still travels with the end (${errore.costUsd})`)
})

test('FL2-ACC-C-02 — a child without a spend estimate (share rounds to 0) still has the cap of model calls', CON_TEMPO, async (t) => {
  const N = registro.CHIAMATE_MAX_DEL_FIGLIO_DEL_PROGRAMMA
  const { input, runtime, corse } = await scena(t)
  // the smallest positive top shared among 2 agents rounds to 0: the run starts, but its children get no spend cap
  const stima = STIMA(2, Number.MIN_VALUE)
  assert.equal(stima.costoStimato.maxUsd / stima.agentiMax, 0)
  assert.equal((await input.onFlussoFn(avvio(stima))).ok, true)
  const esito = corse[0].host.agent('child without estimate', {}, {}).then(() => null, (errore) => errore)
  assert.ok(await finoA(() => runtime.runs[1]), 'the child never started')
  const figlio = runtime.runs[1].input
  await pausa(50)
  // without a spend cap neither the spend nor the unpriced cap applies: dear and unpriced calls alike count only as calls
  for (let i = 0; i < N - 1; i++) figlio.onEvento(i % 2 ? spesa(1) : senzaCosto())
  await pausa(50)
  assert.ok(!segnali(figlio).some((s) => s.aborted), `stopped before ${N} calls`)
  figlio.onEvento(senzaCosto())
  assert.ok(await finoA(() => segnali(figlio).some((s) => s.aborted)), 'a child without an estimate has no cap at all')
  runtime.runs[1].resolve(FINE_BUONA)
  const errore = await esito
  assert.ok(errore, 'the child stopped at its call cap must not come back as a success')
  assert.equal(errore.code, 'WORKFLOW_CHILD_CALL_CAP')
  assert.doesNotMatch(errore.message, /USD/, 'a child without a spend cap is not told about one')
})
