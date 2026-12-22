/*
 * G1 flows, lot L2, cure C4 of the judge's re-read (17/12/2026 22:28, C:/T/cu-sb/rev-l2-cure/REVISIONE.md), before the switch:
 *   1. a call whose provider declares no cost is priced from its tokens x the model's list price (prezzoDelModelloFn), both in
 *      the child's end (costUsd) and against its running spend cap; a call with neither is «without cost»;
 *   2. with an unknown price the child stops after CHIAMATE_SENZA_COSTO_MAX_DEL_FIGLIO calls without cost, with a fixed code;
 *   3. R1: the dearest model the program names is read from the real options `modello` and `agente` (programma-host.mjs:14);
 *   5. R2: after a Stop the root's place frees only once the old children have closed.
 * Fake environment only: a controllable runtime, no model, a fake program runner.
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import * as registro from '../src/session-registry.mjs'
import { attendiScritture } from '../src/session-store.mjs'
import { tipoAgente } from '../src/catalogo-agenti.mjs'
import { rimuoviCartellaDiProva } from './aiuto/rimuovi-cartella-di-prova.mjs'

const { createSessionRegistry, consumoDellaFigliaInCloud } = registro
const CON_TEMPO = { timeout: 30_000 }
const IMPRONTA = 'e'.repeat(64)
const pausa = (ms = 30) => new Promise((r) => setTimeout(r, ms))
const finoA = async (prova, volte = 300) => { for (let i = 0; i < volte && !prova(); i++) await pausa(10); return prova() }
const META = "export const meta = { name: 'c4', description: 'c4 probe', maxAgents: 5 }\n"
const FINE_BUONA = { ok: true, esito: { detto: 'child answer', comeFinita: 'naturale' } }
let sequenza = 0
const consumo = (cost) => ({ type: 'CUSTOM', name: 'consumo-fornitore', _sequenza: ++sequenza,
  value: { usage: { prompt_tokens: 10, completion_tokens: 5, ...(cost === undefined ? {} : { cost }) } } })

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
  const cartellaStore = mkdtempSync(join(tmpdir(), 'talos-flussi-l2-c4-'))
  const workflowDataRoot = mkdtempSync(join(tmpdir(), 'talos-flussi-l2-c4-dati-'))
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

const avvio = (stima) => ({ fase: 'avvio', programma: META + 'return 1', argomenti: null, nome: 'C4 lot', toolCallId: 'c4',
  impronta: IMPRONTA, stima, carta: 'persona' })
const STIMA_UNO = { fasi: ['uno'], agentiMin: 1, agentiMax: 1, costoStimato: { minUsd: 0.5, maxUsd: 1 } }
const segnali = (input) => Object.values(input).filter((v) => v instanceof AbortSignal)

test('FL2-C4-01 — the end cost of a child sums each call: declared, else tokens x list price; one call with neither = no total', () => {
  const eventi = [consumo(0.01), consumo(undefined)]
  const conPrezzo = consumoDellaFigliaInCloud(eventi, { in: 2, out: 4 })
  assert.ok(conPrezzo && Math.abs(conPrezzo.costoUsd - (0.01 + (10 * 2 + 5 * 4) / 1e6)) < 1e-12, JSON.stringify(conPrezzo))
  assert.equal(consumoDellaFigliaInCloud(eventi).costoUsd, null, 'without a price the undeclared call has no cost')
  assert.equal(consumoDellaFigliaInCloud(eventi, null).costoUsd, null)
})

test('FL2-C4-02 — a program child whose provider declares no cost ends with its cost from tokens x the list price', CON_TEMPO, async (t) => {
  const { input, runtime, corse } = await scena(t, { extra: { prezzoDelModelloFn: (m) => (m === 'm' ? { in: 2, out: 4 } : null) } })
  assert.equal((await input.onFlussoFn(avvio(STIMA_UNO))).ok, true)
  const chiamata = corse[0].host.agent('child', {}, {})
  assert.ok(await finoA(() => runtime.runs[1]), 'the child never started')
  runtime.runs[1].input.onEvento(consumo(0.01))
  runtime.runs[1].input.onEvento(consumo(undefined))
  runtime.runs[1].resolve(FINE_BUONA)
  const fine = await chiamata
  assert.equal(typeof fine.costUsd, 'number', 'the undeclared call must be priced from its tokens')
  assert.ok(Math.abs(fine.costUsd - 0.01004) < 1e-12, `cost ${fine.costUsd}`)
})

test('FL2-C4-03 — the running cap counts the cost computed from tokens: a child of a provider without cost is stopped at its share', CON_TEMPO, async (t) => {
  // 15 tokens at 1000 USD per million = 0.015 a call; cap = 0.1 / 2 agents = 0.05 => the 4th call (0.06) is over
  const { input, runtime, corse } = await scena(t, { extra: { prezzoDelModelloFn: () => ({ in: 1000, out: 1000 }) } })
  const stima = { fasi: ['uno'], agentiMin: 2, agentiMax: 2, costoStimato: { minUsd: 0.1, maxUsd: 0.1 } }
  assert.equal((await input.onFlussoFn(avvio(stima))).ok, true)
  const esito = corse[0].host.agent('dear child', {}, {}).then(() => null, (errore) => errore)
  assert.ok(await finoA(() => runtime.runs[1]), 'the child never started')
  const figlio = runtime.runs[1].input
  await pausa(50) // the list price is read once, when the cap is set
  for (let i = 0; i < 3; i++) figlio.onEvento(consumo(undefined))
  await pausa(30)
  assert.ok(!segnali(figlio).some((s) => s.aborted), 'stopped under its cap (0.045 of 0.05)')
  figlio.onEvento(consumo(undefined))
  assert.ok(await finoA(() => segnali(figlio).some((s) => s.aborted)), 'the child over its cap by computed cost was not stopped')
  runtime.runs[1].resolve(FINE_BUONA)
  const errore = await esito
  assert.ok(errore, 'the capped child must not come back as a success')
  assert.equal(errore.code, 'WORKFLOW_CHILD_SPEND_CAP')
  assert.ok(Math.abs(errore.costUsd - 0.06) < 1e-9, `cost ${errore.costUsd}`)
})

test('FL2-C4-04 — unknown price: the child stops after the named number of calls without cost, with a fixed code and the reason', CON_TEMPO, async (t) => {
  const N = registro.CHIAMATE_SENZA_COSTO_MAX_DEL_FIGLIO
  assert.equal(N, 50, 'the cap of calls without cost is a named constant (50, Hermes delegation.max_iterations)')
  const { input, runtime, corse } = await scena(t)
  assert.equal((await input.onFlussoFn(avvio(STIMA_UNO))).ok, true)
  const esito = corse[0].host.agent('local child', {}, {}).then(() => null, (errore) => errore)
  assert.ok(await finoA(() => runtime.runs[1]), 'the child never started')
  const figlio = runtime.runs[1].input
  await pausa(50)
  for (let i = 0; i < N - 1; i++) figlio.onEvento(consumo(undefined))
  await pausa(30)
  assert.ok(!segnali(figlio).some((s) => s.aborted), `stopped before ${N} calls without cost`)
  figlio.onEvento(consumo(undefined))
  assert.ok(await finoA(() => segnali(figlio).some((s) => s.aborted)), 'a child with an unknown price never stops')
  runtime.runs[1].resolve(FINE_BUONA)
  const errore = await esito
  assert.ok(errore, 'the stopped child must not come back as a success')
  assert.equal(errore.code, 'WORKFLOW_CHILD_UNPRICED_CAP')
  assert.match(errore.message, new RegExp(`${N} model calls without a known cost`, 'u'))
  assert.equal(errore.costUsd, undefined, 'a partial total must never pass as the real cost')
})

test('FL2-C4-05 — R1: the dearest model is read from the real option `modello`, so the top cost rises', CON_TEMPO, async (t) => {
  const prezzi = { m: 0.01, 'dear/model': 0.5 }
  const { input } = await scena(t, { flussi: { stimaPerAgenteUsdFn: async (modello) => prezzi[modello] ?? null } })
  const caro = await input.onFlussoFn({ fase: 'anteprima', programma: META + "return await agent('x', { modello: 'dear/model' })", toolCallId: 'a1' })
  assert.equal(caro.stimaPerAgenteUsd, 0.5, 'modello: names the child model, and it must price the agent')
  const padre = await input.onFlussoFn({ fase: 'anteprima', programma: META + "return await agent('x')", toolCallId: 'a2' })
  assert.equal(padre.stimaPerAgenteUsd, 0.01)
})

test('FL2-C4-06 — R1: `agente` is priced at the model the catalog resolves; an unknown agent keeps the parent price', CON_TEMPO, async (t) => {
  const candidati = ['openrouter:dear/model', 'openrouter/dear/model', 'dear/model', 'openai:dear-model']
  const caro = candidati.find((id) => tipoAgente(id) === 'cloud')
  assert.ok(caro, 'no candidate id is a cloud agent here')
  const prezzi = { m: 0.01, [caro]: 0.5 }
  const { input } = await scena(t, { flussi: { stimaPerAgenteUsdFn: async (modello) => prezzi[modello] ?? null },
    extra: { modelliDisponibiliFn: async () => [caro] } })
  const conAgente = await input.onFlussoFn({ fase: 'anteprima', programma: `${META}return await agent('x', { agente: ${JSON.stringify(caro)} })`, toolCallId: 'a1' })
  assert.equal(conAgente.stimaPerAgenteUsd, 0.5, 'the agent resolved in the catalog must price the child')
  const ignoto = await input.onFlussoFn({ fase: 'anteprima', programma: META + "return await agent('x', { agente: 'nobody-here' })", toolCallId: 'a2' })
  assert.equal(ignoto.stimaPerAgenteUsd, 0.01, 'an agent that does not resolve keeps the parent price as the estimate')
})

test('FL2-C4-07 — R2: after the Stop the root place stays taken until the old children have closed', CON_TEMPO, async (t) => {
  const { input, runtime, corse, registry, sessionId } = await scena(t)
  assert.equal((await input.onFlussoFn(avvio(STIMA_UNO))).ok, true)
  const chiamata = corse[0].host.agent('slow child', {}, {}).catch(() => null)
  assert.ok(await finoA(() => runtime.runs[1]), 'the child never started')
  registry.ferma(sessionId)
  assert.equal(corse[0].signal.aborted, true)
  const presto = await input.onFlussoFn({ fase: 'anteprima', programma: META + 'return 1', toolCallId: 'p1' })
  assert.equal(presto.ok, false, 'a new run must wait for the old children to close')
  assert.equal(presto.codice, 'WORKFLOW_RUN_ALREADY_RUNNING')
  runtime.runs[1].resolve(FINE_BUONA)
  await chiamata
  let dopo = null
  for (let i = 0; i < 100 && !dopo?.ok; i++) { await pausa(10); dopo = await input.onFlussoFn({ fase: 'anteprima', programma: META + 'return 1', toolCallId: `p${i + 2}` }) }
  assert.equal(dopo?.ok, true, 'once the children closed, the place is free')
})
