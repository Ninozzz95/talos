/**
 * G1 flows L2, BASSI B1-B3 of the judge re-read C5 (17/12/2026), before the flows are turned on.
 *   B1. The forced-close timer of a stopped run (ATTESA_CHIUSURA_FIGLI_DOPO_STOP_MS) is cleared when the last open child of the
 *       run closes (a child landing after the Stop arms it again: covered by the R3 refusal of a start after a Stop, so it has
 *       no probe here).
 *   B2. A child closed by force that later ends for real does not rewrite its end: the first end wins, and the root's journal
 *       gets ONE end line for it (the forced one), never a second.
 *   B3. (check only, the bound R2 wants) a stuck child closed by force keeps its spend cap, stays bound to its old run, and a new
 *       run on the root gets a new runId that the stuck child cannot hold or unlock.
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
const CON_TEMPO = { timeout: 30_000 }
const IMPRONTA = 'b'.repeat(64)
const pausa = (ms = 30) => new Promise((r) => setTimeout(r, ms))
const finoA = async (prova, volte = 300) => { for (let i = 0; i < volte && !prova(); i++) await pausa(10); return prova() }
const META = "export const meta = { name: 'b1b3', description: 'b1-b3 probe', maxAgents: 5 }\n"
const FINE_BUONA = { ok: true, esito: { detto: 'child answer', comeFinita: 'naturale' } }
let sequenza = 0
// a call whose provider declares a cost of 0.02 USD
const spesa = (usd) => ({ type: 'CUSTOM', name: 'consumo-fornitore', _sequenza: ++sequenza,
  value: { costoDichiarato: usd, usage: { prompt_tokens: 10, completion_tokens: 5, cost: usd } } })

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
  const cartellaStore = mkdtempSync(join(tmpdir(), 'talos-flussi-l2-b1b3-'))
  const workflowDataRoot = mkdtempSync(join(tmpdir(), 'talos-flussi-l2-b1b3-dati-'))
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

const avvio = (stima, nome = 'B lot') => ({ fase: 'avvio', programma: META + 'return 1', argomenti: null, nome, toolCallId: 'b1',
  impronta: IMPRONTA, stima, carta: 'persona' })
const STIMA = (agenti) => ({ fasi: ['uno'], agentiMin: 1, agentiMax: agenti, costoStimato: { minUsd: 0.05, maxUsd: 0.1 } })
const segnali = (input) => Object.values(input).filter((v) => v instanceof AbortSignal)
const idDelFiglio = (annunci, n) => [...new Set(annunci.filter((a) => a.reason === 'created').map((a) => a.childId))][n]

/** Records the setTimeout handles armed with one delay, and which of them clearTimeout cleared. */
function spiaDeiTimer(t, ritardo) {
  const originaleSet = globalThis.setTimeout
  const originaleClear = globalThis.clearTimeout
  const armati = []
  const cancellati = new Set()
  globalThis.setTimeout = function (fn, ms, ...resto) {
    const handle = originaleSet.call(this, fn, ms, ...resto)
    if (ms === ritardo) armati.push(handle)
    return handle
  }
  globalThis.clearTimeout = function (handle) { cancellati.add(handle); return originaleClear.call(this, handle) }
  t.after(() => { globalThis.setTimeout = originaleSet; globalThis.clearTimeout = originaleClear })
  return { armati, cancellati, vivi: () => armati.filter((h) => !cancellati.has(h)).length }
}

test('FL2-B1-01 — the forced-close timer of a stopped run is cleared when its only child closes first', CON_TEMPO, async (t) => {
  const GRAZIA = 7_771
  const spia = spiaDeiTimer(t, GRAZIA)
  const { input, runtime, corse, registry, sessionId } = await scena(t, { flussi: { attesaChiusuraFigliMs: GRAZIA } })
  assert.equal((await input.onFlussoFn(avvio(STIMA(1)))).ok, true)
  const fine = corse[0].host.agent('child', {}, {}).catch((errore) => errore)
  assert.ok(await finoA(() => runtime.runs[1]), 'the child never started')
  registry.ferma(sessionId)
  assert.equal(spia.armati.length, 1, 'the Stop arms one forced-close timer')
  assert.equal(spia.vivi(), 1)
  runtime.runs[1].resolve(FINE_BUONA)
  await fine
  assert.ok(await finoA(() => spia.vivi() === 0), 'the timer stays armed after the last child closed')
})

test('FL2-B1-02 — with two children the timer stays until the LAST one closes', CON_TEMPO, async (t) => {
  const GRAZIA = 7_773
  const spia = spiaDeiTimer(t, GRAZIA)
  const { input, runtime, corse, registry, sessionId } = await scena(t, { flussi: { attesaChiusuraFigliMs: GRAZIA } })
  assert.equal((await input.onFlussoFn(avvio(STIMA(2)))).ok, true)
  const prima = corse[0].host.agent('child one', {}, {}).catch((errore) => errore)
  assert.ok(await finoA(() => runtime.runs[1]), 'the first child never started')
  const seconda = corse[0].host.agent('child two', {}, {}).catch((errore) => errore)
  assert.ok(await finoA(() => runtime.runs[2]), 'the second child never started')
  registry.ferma(sessionId)
  assert.equal(spia.vivi(), 1)
  runtime.runs[1].resolve(FINE_BUONA)
  await prima
  await pausa(50)
  assert.equal(spia.vivi(), 1, 'one child is still open: the forced close must stay armed')
  runtime.runs[2].resolve(FINE_BUONA)
  await seconda
  assert.ok(await finoA(() => spia.vivi() === 0), 'the timer stays armed after the last child closed')
})

test('FL2-B2-01 — a child closed by force that ends later keeps its first end, with one end line in the root journal', CON_TEMPO, async (t) => {
  const GRAZIA = 120
  const { input, runtime, corse, registry, sessionId, annunci } = await scena(t, { flussi: { attesaChiusuraFigliMs: GRAZIA } })
  assert.equal((await input.onFlussoFn(avvio(STIMA(1)))).ok, true)
  const { host } = corse[0]
  const fine = host.agent('stuck child', {}, {}).then(() => null, (errore) => errore)
  assert.ok(await finoA(() => runtime.runs[1]), 'the child never started')
  assert.ok(await finoA(() => idDelFiglio(annunci, 0)), 'the child was never announced')
  const childId = idDelFiglio(annunci, 0)
  registry.ferma(sessionId)
  const errore = await fine
  assert.ok(errore, 'the forced end reaches the program as a failure')
  assert.equal(await host.esitoDelFiglio(childId), 'failed')
  const fini = () => annunci.filter((a) => a.childId === childId && a.reason === 'completed')
  assert.ok(await finoA(() => fini().length === 1), `the forced close writes one end line (${fini().length})`)
  assert.equal(fini()[0].operation?.status, 'failed')
  // the stuck child now ends for real, after its forced close
  runtime.runs[1].resolve(FINE_BUONA)
  await pausa(150)
  assert.equal(await host.esitoDelFiglio(childId), 'failed', 'the late real end must not rewrite the forced one')
  assert.equal(fini().length, 1, 'the late real end must not add a second end line to the root journal')
})

test('FL2-B3-01 — a stuck child closed by force keeps its spend cap and its old run; a new run gets its own runId', CON_TEMPO, async (t) => {
  const GRAZIA = 120
  const abortiti = []
  const originaleAbort = AbortController.prototype.abort
  AbortController.prototype.abort = function (motivo) { abortiti.push({ segnale: this.signal, motivo }); return originaleAbort.call(this, motivo) }
  t.after(() => { AbortController.prototype.abort = originaleAbort })
  const { input, runtime, corse, registry, sessionId, annunci } = await scena(t, { flussi: { attesaChiusuraFigliMs: GRAZIA } })
  // cap of one child = 0.1 / 2 agents = 0.05 USD
  const primo = await input.onFlussoFn(avvio(STIMA(2), 'B3 first'))
  assert.equal(primo.ok, true)
  const fine = corse[0].host.agent('stuck child', {}, {}).then(() => null, (errore) => errore)
  assert.ok(await finoA(() => runtime.runs[1]), 'the child never started')
  const figlio = runtime.runs[1].input
  await pausa(50)
  registry.ferma(sessionId)
  assert.ok(await fine, 'the forced end reaches the program')
  const childId = idDelFiglio(annunci, 0)
  const delFiglio = () => abortiti.filter((a) => segnali(figlio).includes(a.segnale))
  assert.ok(await finoA(() => delFiglio().some((a) => a.motivo === 'stop-timeout')), 'the forced close never aborted the child')
  // the place frees (R2): a new run starts with a NEW runId
  let secondo = null
  for (let i = 0; i < 100 && !secondo?.ok; i++) { await pausa(10); secondo = await input.onFlussoFn(avvio(STIMA(2), 'B3 second')) }
  assert.equal(secondo?.ok, true, 'the stuck child must not keep the root taken past the grace')
  assert.notEqual(secondo.runId, primo.runId, 'a new run never reuses the old runId')
  // the stuck child ignores the abort and keeps spending: under its cap no stop, over it the registry stops it again
  const primaDelTetto = delFiglio().length
  figlio.onEvento(spesa(0.02))
  figlio.onEvento(spesa(0.02))
  await pausa(30)
  assert.equal(delFiglio().length, primaDelTetto, 'under its cap (0.04 of 0.05) nobody stops it again')
  figlio.onEvento(spesa(0.02))
  assert.ok(await finoA(() => delFiglio().length > primaDelTetto), 'over its cap (0.06 of 0.05) the stuck child is not stopped again')
  // it stays bound to the old run: the new run still holds the place alone, and the late end changes nothing
  runtime.runs[1].resolve(FINE_BUONA)
  await pausa(100)
  const terzo = await input.onFlussoFn({ fase: 'anteprima', programma: META + 'return 1', toolCallId: 'b3-3' })
  assert.equal(terzo.ok, false, 'the new run keeps its place: the stuck child cannot unlock it')
  assert.equal(terzo.codice, 'WORKFLOW_RUN_ALREADY_RUNNING')
  assert.match(terzo.messaggio, new RegExp(secondo.runId))
  assert.equal(await corse[1].host.esitoDelFiglio(childId), 'failed', 'the old child ends as the forced close said')
})
