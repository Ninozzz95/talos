/*
 * G1 flows, lot L2, cures C2 of the judge's RED re-read (17/12/2026, C:/T/cu-sb/rev-l2/REVISIONE.md points ALTO 2, BASSO 7):
 *   ALTO 2. the run's spend counts the cost the provider declared for each child, not the estimate: the end of a program's
 *      child carries costUsd (its `consumo-fornitore` events), the sandbox pays it; a call without it falls back on the
 *      estimate, counted apart (usage.estimatedCalls / estimatedUsd); each child has its own cap (run cap / most agents),
 *      past it the child is stopped and the program gets WORKFLOW_CHILD_SPEND_CAP with the reason;
 *   BASSO 7. the per-agent estimate is priced at the dearest model the program names, not only the parent's.
 * Fake environment only: a controllable runtime, no model, a fake program runner.
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createSessionRegistry } from '../src/session-registry.mjs'
import { attendiScritture } from '../src/session-store.mjs'
import { eseguiNelRecinto } from '../src/workflow/recinto.mjs'
import { provaASecco } from '../src/workflow/flussi-prova.mjs'
import { rimuoviCartellaDiProva } from './aiuto/rimuovi-cartella-di-prova.mjs'

const CON_TEMPO = { timeout: 30_000 }
const IMPRONTA = 'e'.repeat(64)
const pausa = (ms = 30) => new Promise((r) => setTimeout(r, ms))
const finoA = async (prova, volte = 300) => { for (let i = 0; i < volte && !prova(); i++) await pausa(10); return prova() }
const META = "export const meta = { name: 'c2', description: 'c2 probe', maxAgents: 5 }\n"
const FINE_BUONA = { ok: true, esito: { detto: 'child answer', comeFinita: 'naturale' } }
const consumo = (cost) => ({ type: 'CUSTOM', name: 'consumo-fornitore',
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

async function scena(t, flussi = {}) {
  const cartellaStore = mkdtempSync(join(tmpdir(), 'talos-flussi-l2-c2-'))
  const workflowDataRoot = mkdtempSync(join(tmpdir(), 'talos-flussi-l2-c2-dati-'))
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
  registry.avvia('task', { permessiScelto: 'Workspace write', modalitaOperativaScelta: 'normale' })
  assert.ok(await finoA(() => runtime.runs[0]), 'the session never started')
  return { runtime, input: runtime.runs[0].input, corse }
}

const avvio = (stima) => ({ fase: 'avvio', programma: META + 'return 1', argomenti: null, nome: 'C2 lot', toolCallId: 'c2',
  impronta: IMPRONTA, stima, carta: 'persona' })
const STIMA_UNO = { fasi: ['uno'], agentiMin: 1, agentiMax: 1, costoStimato: { minUsd: 0.5, maxUsd: 1 } }

test('FL2-C2-01 — the sandbox pays the cost each call declared: the run spend is the real sum, nothing estimated', async () => {
  const costi = [0.03, 0.05]
  const agente = async (p, o, ctx) => { await ctx.reserve(); return { value: p, costUsd: costi[ctx.index] } }
  const out = await eseguiNelRecinto({ source: META + "return [await agent('a'), await agent('b')]", agent: agente,
    caps: { maxUsd: 1, estimateUsd: 0.2 } })
  assert.equal(out.outcome, 'ok')
  assert.ok(Math.abs(out.usage.costUsd - 0.08) < 1e-9, `spend ${out.usage.costUsd}, expected the real 0.08`)
  assert.equal(out.usage.estimatedCalls, 0)
  assert.equal(out.usage.estimatedUsd, 0)
})

test('FL2-C2-02 — a call without a declared cost falls back on the estimate, and the fallback is marked', async () => {
  const agente = async (p, o, ctx) => { await ctx.reserve(); return { value: p, costUsd: ctx.index === 0 ? 0.03 : undefined } }
  const out = await eseguiNelRecinto({ source: META + "return [await agent('a'), await agent('b')]", agent: agente,
    caps: { maxUsd: 1, estimateUsd: 0.2 } })
  assert.equal(out.outcome, 'ok')
  assert.ok(Math.abs(out.usage.costUsd - 0.23) < 1e-9, `spend ${out.usage.costUsd}`)
  assert.equal(out.usage.estimatedCalls, 1)
  assert.ok(Math.abs(out.usage.estimatedUsd - 0.2) < 1e-9)
})

test('FL2-C2-03 — a program child ends with the cost its provider declared (costUsd = the sum of its consumo-fornitore)', CON_TEMPO, async (t) => {
  const { input, runtime, corse } = await scena(t)
  assert.equal((await input.onFlussoFn(avvio(STIMA_UNO))).ok, true)
  const chiamata = corse[0].host.agent('child', {}, {})
  assert.ok(await finoA(() => runtime.runs[1]), 'the child never started')
  runtime.runs[1].input.onEvento(consumo(0.01))
  runtime.runs[1].input.onEvento(consumo(0.02))
  runtime.runs[1].resolve(FINE_BUONA)
  const fine = await chiamata
  assert.equal(typeof fine.costUsd, 'number', 'the child end lost its real cost')
  assert.ok(Math.abs(fine.costUsd - 0.03) < 1e-9, `cost ${fine.costUsd}`)
})

/* FL2-C2-04 was removed by cure C4 (judge re-read 22:26): it asserted only `costUsd === undefined`, which the parent without
   cure C2 also gave (no costUsd at all), so it proved nothing. Its two halves are now real tests that fail without the cures:
   workflow-flussi-l2-cure-c4.test.mjs FL2-C4-02 (an undeclared call priced from tokens x list price) and FL2-C4-04 (unknown
   price: no partial total, and the child stops after the named number of calls without cost). */

test('FL2-C2-05 — a child past its own cap (run cap / most agents) is stopped, the program gets the code and the reason, the next child starts', CON_TEMPO, async (t) => {
  const { input, runtime, corse } = await scena(t)
  const stima = { fasi: ['uno'], agentiMin: 2, agentiMax: 2, costoStimato: { minUsd: 0.1, maxUsd: 0.1 } }
  assert.equal((await input.onFlussoFn(avvio(stima))).ok, true)
  const chiamata = corse[0].host.agent('dear child', {}, {})
  const esito = chiamata.then(() => null, (errore) => errore)
  assert.ok(await finoA(() => runtime.runs[1]), 'the child never started')
  const figlio = runtime.runs[1].input
  figlio.onEvento(consumo(0.04))
  await pausa(30)
  const segnali = () => Object.values(figlio).filter((v) => v instanceof AbortSignal)
  assert.ok(!segnali().some((s) => s.aborted), 'stopped under its cap of 0.05')
  figlio.onEvento(consumo(0.03))
  assert.ok(await finoA(() => segnali().some((s) => s.aborted)), 'the child over its cap was not stopped')
  runtime.runs[1].resolve(FINE_BUONA)
  const errore = await esito
  assert.ok(errore, 'the capped child must not come back as a success')
  assert.equal(errore.code, 'WORKFLOW_CHILD_SPEND_CAP')
  assert.match(errore.message, /spend cap of 0\.0500 USD/u)
  assert.ok(Math.abs(errore.costUsd - 0.07) < 1e-9, 'the spend before the stop is kept')
  // the run goes on by the program's own rule: a next child starts with its own fresh cap
  const seconda = corse[0].host.agent('next child', {}, {})
  assert.ok(await finoA(() => runtime.runs[2]), 'the next child never started')
  runtime.runs[2].input.onEvento(consumo(0.04))
  runtime.runs[2].resolve(FINE_BUONA)
  const fine = await seconda
  assert.ok(Math.abs(fine.costUsd - 0.04) < 1e-9)
})

test('FL2-C2-06 — the per-agent estimate uses the dearest model the program names, so the top cost is higher', CON_TEMPO, async (t) => {
  const prezzi = { m: 0.01, 'dear/model': 0.5 }
  const { input } = await scena(t, { stimaPerAgenteUsdFn: async (modello) => prezzi[modello] ?? null })
  // cure C4 (R1): the real option of agent() is `modello` (programma-host.mjs OPZIONI); `model:` cannot happen
  const conCaro = META + "return await agent('x', { modello: 'dear/model' })"
  const senza = META + "return await agent('x')"
  const caro = await input.onFlussoFn({ fase: 'anteprima', programma: conCaro, toolCallId: 'a1' })
  const padre = await input.onFlussoFn({ fase: 'anteprima', programma: senza, toolCallId: 'a2' })
  assert.equal(caro.stimaPerAgenteUsd, 0.5, 'the child model dearer than the parent must price the agent')
  assert.equal(padre.stimaPerAgenteUsd, 0.01)
  const secCaro = await provaASecco({ programma: conCaro, stimaPerAgenteUsd: caro.stimaPerAgenteUsd })
  const secPadre = await provaASecco({ programma: conCaro, stimaPerAgenteUsd: padre.stimaPerAgenteUsd })
  assert.ok(secCaro.costoStimato.maxUsd > secPadre.costoStimato.maxUsd, JSON.stringify([secCaro.costoStimato, secPadre.costoStimato]))
})
