/**
 * G1 flows L2, cure C5 (judge re-read of C4, 17/12/2026: the two MEDIO findings that block turning the flows on).
 *   1. A declared cost of 0 is not taken on trust: with tokens and a list price the higher of the two counts (declared vs
 *      tokens x price); with no list price the call counts as one «without cost» (towards the cap of 50).
 *   2. A declared cost above 0 stays as it was.
 *   3. R2 bound: after the Stop, a child that has not closed within the grace (30 s, injectable here) is closed by force
 *      (RunError `stop-timeout`) and the root's place frees.
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import * as registro from '../src/session-registry.mjs'
import { attendiScritture } from '../src/session-store.mjs'
import { rimuoviCartellaDiProva } from './aiuto/rimuovi-cartella-di-prova.mjs'

const { createSessionRegistry, consumoDellaFigliaInCloud } = registro
const CON_TEMPO = { timeout: 30_000 }
const IMPRONTA = 'f'.repeat(64)
const pausa = (ms = 30) => new Promise((r) => setTimeout(r, ms))
const finoA = async (prova, volte = 300) => { for (let i = 0; i < volte && !prova(); i++) await pausa(10); return prova() }
const META = "export const meta = { name: 'c5', description: 'c5 probe', maxAgents: 5 }\n"
const FINE_BUONA = { ok: true, esito: { detto: 'child answer', comeFinita: 'naturale' } }
let sequenza = 0
// a call whose provider declares a cost of 0 (costoDichiarato and usage.cost), with 15 tokens
const zero = () => ({ type: 'CUSTOM', name: 'consumo-fornitore', _sequenza: ++sequenza,
  value: { costoDichiarato: 0, usage: { prompt_tokens: 10, completion_tokens: 5, cost: 0 } } })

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
  const cartellaStore = mkdtempSync(join(tmpdir(), 'talos-flussi-l2-c5-'))
  const workflowDataRoot = mkdtempSync(join(tmpdir(), 'talos-flussi-l2-c5-dati-'))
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
  return { registry, sessionId, runtime, input: runtime.runs[0].input, corse }
}

const avvio = (stima) => ({ fase: 'avvio', programma: META + 'return 1', argomenti: null, nome: 'C5 lot', toolCallId: 'c5',
  impronta: IMPRONTA, stima, carta: 'persona' })
const STIMA_UNO = { fasi: ['uno'], agentiMin: 1, agentiMax: 1, costoStimato: { minUsd: 0.5, maxUsd: 1 } }
const segnali = (input) => Object.values(input).filter((v) => v instanceof AbortSignal)

test('FL2-C5-01 — a program child: a declared 0 with tokens and a list price counts the higher (tokens x price); without a price it has no cost', () => {
  const prezzo = { in: 2, out: 4 }
  const daiToken = (10 * 2 + 5 * 4) / 1e6
  const delProgramma = { delProgramma: true }
  const conPrezzo = consumoDellaFigliaInCloud([zero(), zero()], prezzo, delProgramma)
  assert.ok(conPrezzo && Math.abs(conPrezzo.costoUsd - 2 * daiToken) < 1e-12, `a declared 0 must not hide the tokens: ${JSON.stringify(conPrezzo)}`)
  assert.equal(consumoDellaFigliaInCloud([zero()], null, delProgramma).costoUsd, null, 'a declared 0 without a list price is a call without cost')
  const soloUsage = { type: 'CUSTOM', name: 'consumo-fornitore', _sequenza: ++sequenza, value: { usage: { prompt_tokens: 10, completion_tokens: 5, cost: 0 } } }
  assert.ok(Math.abs(consumoDellaFigliaInCloud([soloUsage], prezzo, delProgramma).costoUsd - daiToken) < 1e-12, 'usage.cost = 0 is read the same way')
  const dichiarato = { type: 'CUSTOM', name: 'consumo-fornitore', _sequenza: ++sequenza, value: { costoDichiarato: 0.000001, usage: { prompt_tokens: 10, completion_tokens: 5 } } }
  assert.equal(consumoDellaFigliaInCloud([dichiarato], prezzo, delProgramma).costoUsd, 0.000001, 'a declared cost above 0 stays as declared')
})

test('FL2-C5-01b — a normal child (not from a program): a declared 0 stays 0, with or without a list price (judge 17/12 22:47)', () => {
  const prezzo = { in: 2, out: 4 }
  assert.equal(consumoDellaFigliaInCloud([zero(), zero()], prezzo)?.costoUsd, 0, 'a real free model (OpenRouter :free) keeps 0 even with a list price')
  assert.equal(consumoDellaFigliaInCloud([zero()])?.costoUsd, 0, 'a declared 0 without a list price is 0, not a cost unknown')
  const soloUsage = { type: 'CUSTOM', name: 'consumo-fornitore', _sequenza: ++sequenza, value: { usage: { prompt_tokens: 10, completion_tokens: 5, cost: 0 } } }
  assert.equal(consumoDellaFigliaInCloud([soloUsage], prezzo)?.costoUsd, 0, 'usage.cost = 0 is read the same way')
})

test('FL2-C5-02 — the running cap does not believe a declared 0: tokens x price stop the child at its share', CON_TEMPO, async (t) => {
  // 15 tokens at 1000 USD per million = 0.015 a call; cap = 0.1 / 2 agents = 0.05 => the 4th call (0.06) is over
  const { input, runtime, corse } = await scena(t, { extra: { prezzoDelModelloFn: () => ({ in: 1000, out: 1000 }) } })
  const stima = { fasi: ['uno'], agentiMin: 2, agentiMax: 2, costoStimato: { minUsd: 0.1, maxUsd: 0.1 } }
  assert.equal((await input.onFlussoFn(avvio(stima))).ok, true)
  const esito = corse[0].host.agent('free-declared child', {}, {}).then(() => null, (errore) => errore)
  assert.ok(await finoA(() => runtime.runs[1]), 'the child never started')
  const figlio = runtime.runs[1].input
  await pausa(50)
  for (let i = 0; i < 3; i++) figlio.onEvento(zero())
  await pausa(30)
  assert.ok(!segnali(figlio).some((s) => s.aborted), 'stopped under its cap (0.045 of 0.05)')
  figlio.onEvento(zero())
  assert.ok(await finoA(() => segnali(figlio).some((s) => s.aborted)), 'a child declaring 0 over its cap by tokens was not stopped')
  runtime.runs[1].resolve(FINE_BUONA)
  const errore = await esito
  assert.ok(errore, 'the capped child must not come back as a success')
  assert.equal(errore.code, 'WORKFLOW_CHILD_SPEND_CAP')
  assert.ok(Math.abs(errore.costUsd - 0.06) < 1e-9, `cost ${errore.costUsd}`)
})

test('FL2-C5-03 — a declared 0 with no list price counts towards the cap of calls without cost', CON_TEMPO, async (t) => {
  const N = registro.CHIAMATE_SENZA_COSTO_MAX_DEL_FIGLIO
  const { input, runtime, corse } = await scena(t)
  assert.equal((await input.onFlussoFn(avvio(STIMA_UNO))).ok, true)
  const esito = corse[0].host.agent('router child', {}, {}).then(() => null, (errore) => errore)
  assert.ok(await finoA(() => runtime.runs[1]), 'the child never started')
  const figlio = runtime.runs[1].input
  await pausa(50)
  for (let i = 0; i < N; i++) figlio.onEvento(zero())
  assert.ok(await finoA(() => segnali(figlio).some((s) => s.aborted)), `a child declaring 0 with no price is not stopped after ${N} calls`)
  runtime.runs[1].resolve(FINE_BUONA)
  const errore = await esito
  assert.ok(errore, 'the stopped child must not come back as a success')
  assert.equal(errore.code, 'WORKFLOW_CHILD_UNPRICED_CAP')
  assert.equal(errore.costUsd, undefined, 'a declared 0 without a price is never a real total')
})

test('FL2-C5-04 — R2 bound: a child that never closes after the Stop is closed by force after the grace, and the root frees', CON_TEMPO, async (t) => {
  assert.equal(registro.ATTESA_CHIUSURA_FIGLI_DOPO_STOP_MS, 30_000, 'the grace after the Stop is a named constant of 30 s')
  const GRAZIA = 250
  const { input, runtime, corse, registry, sessionId } = await scena(t, { flussi: { attesaChiusuraFigliMs: GRAZIA } })
  assert.equal((await input.onFlussoFn(avvio(STIMA_UNO))).ok, true)
  corse[0].host.agent('stuck child', {}, {}).catch(() => null)
  assert.ok(await finoA(() => runtime.runs[1]), 'the child never started')
  registry.ferma(sessionId)
  assert.equal(corse[0].signal.aborted, true)
  // the child's runtime never resolves: it does not close, ever
  await pausa(30)
  const presto = await input.onFlussoFn({ fase: 'anteprima', programma: META + 'return 1', toolCallId: 'q1' })
  assert.equal(presto.ok, false, 'inside the grace the place stays taken')
  assert.equal(presto.codice, 'WORKFLOW_RUN_ALREADY_RUNNING')
  let dopo = null
  const inizio = Date.now()
  for (let i = 0; i < 200 && !dopo?.ok; i++) { await pausa(10); dopo = await input.onFlussoFn({ fase: 'anteprima', programma: META + 'return 1', toolCallId: `q${i + 2}` }) }
  assert.equal(dopo?.ok, true, 'a child that never closes must not keep the root taken past the grace')
  assert.ok(Date.now() - inizio < 2_000, 'freed within the grace plus a margin, never a real 30 s wait')
})
