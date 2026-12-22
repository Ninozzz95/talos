/**
 * Card 029 round 4, point 3 (live test 18/12/2026, RED): the card's Stop posts `…/workflows/:runId/cancel` and the server
 * answered 500. The cause: the run-control route sent a PROGRAM run to the workflow runtime, which refuses it with
 * WORKFLOW_PROGRAM_RUN_NOT_CONTROLLABLE (workflow-orchestrator.mjs load), a code the API does not know ⇒ INTERNAL_ERROR 500,
 * and the run went on. Here the scene is the production one: the same store for the registry and the route, the real
 * eseguiProgramma, the real orchestrator. The person's cancel must go the model's way (the root's program run: abort + the
 * forced close armed once), any other control on a program run must be a typed 409, never a 500.
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createServer } from 'node:http'
import * as registro from '../src/session-registry.mjs'
import { attendiScritture } from '../src/session-store.mjs'
import { createHttpApp } from '../src/http-app.mjs'
import { createWorkflowStore, readRunState } from '../src/workflow/store.mjs'
import { createWorkflowOrchestrator } from '../src/workflow-orchestrator.mjs'
import { createCapacitaAdattiva } from '../src/workflow/scheduler.mjs'
import { rimuoviCartellaDiProva } from './aiuto/rimuovi-cartella-di-prova.mjs'

const { createSessionRegistry } = registro
const CON_TEMPO = { timeout: 60_000 }
const LIMITI = Object.freeze({ maxItemBytes: 1_048_576, maxRunBytes: 8_388_608 })
const pausa = (ms = 30) => new Promise((r) => setTimeout(r, ms))
const finoA = async (prova, volte = 300) => { for (let i = 0; i < volte && !(await prova()); i++) await pausa(10); return prova() }
const META = "export const meta = { name: 'ann', description: 'cancel probe', maxAgents: 2 }\n"
const PROGRAMMA = META + "return await agent('stuck child')"
const STIMA = { fasi: ['uno'], agentiMin: 1, agentiMax: 1, costoStimato: { minUsd: 0.05, maxUsd: 0.1 } }
const avvio = () => ({ fase: 'avvio', programma: PROGRAMMA, argomenti: null, nome: 'Cancel lot', toolCallId: 'ann1',
  impronta: 'a'.repeat(64), stima: STIMA, carta: 'persona' })

function spiaDeiTimer(t, ritardo) {
  const originaleSet = globalThis.setTimeout
  const originaleClear = globalThis.clearTimeout
  const armati = []
  globalThis.setTimeout = function (fn, ms, ...resto) {
    const handle = originaleSet.call(this, fn, ms, ...resto)
    if (ms === ritardo) armati.push(handle)
    return handle
  }
  globalThis.clearTimeout = function (handle) { return originaleClear.call(this, handle) }
  t.after(() => { globalThis.setTimeout = originaleSet; globalThis.clearTimeout = originaleClear })
  return { armati }
}

async function scena(t, GRAZIA) {
  const cartellaStore = mkdtempSync(join(tmpdir(), 'talos-flussi-l2-ann-'))
  const workflowDataRoot = mkdtempSync(join(tmpdir(), 'talos-flussi-l2-ann-dati-'))
  const store = await createWorkflowStore({ workflowDataRoot, resultLimits: LIMITI })
  const capacita = createCapacitaAdattiva()
  const orchestrator = createWorkflowOrchestrator({ store, capacityFn: () => capacita.politica(), adapters: new Map() })
  await orchestrator.recover()
  const sveglie = []
  const workflowRuntime = { orchestrator, scheduler: { sveglia: (runId) => sveglie.push(runId) } }
  const figli = []
  const avviaSessioneFn = (input) => {
    figli.push(input)
    input.onEvento({ type: 'RunStarted', threadId: `t${figli.length}`, runId: `r${figli.length}` })
    return new Promise(() => {}) // the root and every child stay in flight: the child is "stuck"
  }
  const registry = createSessionRegistry({ cartellaStore, avviaSessioneFn,
    preparaEsecuzioneFn: () => ({ cartella: '/tmp/x', comandoProva: 'npm test', task: { id: 'task', consegna: 'delega' } }),
    modello: 'm', chiave: 'k', cartellaEsisteFn: () => true, coordinazione: true,
    flussiDelProgramma: { workflowDataRoot, store, attesaChiusuraFigliMs: GRAZIA } })
  const server = createServer(createHttpApp({ senzaGettone: 'prove', staticHandler: async () => null, sessionRegistry: registry,
    workflowStore: store, workflowRuntime }))
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  t.after(async () => {
    await new Promise((r) => server.close(r))
    await registry.chiudi?.()
    try { await attendiScritture({ cartellaStore }) } catch { /* cleanup anyway */ }
    try { await store.close() } catch { /* already closed */ }
    rimuoviCartellaDiProva(cartellaStore)
    rimuoviCartellaDiProva(workflowDataRoot)
  })
  const { sessionId } = registry.avvia('task', { permessiScelto: 'Workspace write', modalitaOperativaScelta: 'normale' })
  assert.ok(await finoA(() => figli[0]), 'the session never started')
  const annunci = []
  registry.iscriviti(sessionId, (e) => { if (e?.type === 'CUSTOM' && e.name === 'talos.agenti') annunci.push(e.value) })
  const porta = server.address().port
  const posta = async (sessione, run, azione) => {
    const r = await fetch(`http://127.0.0.1:${porta}/api/v1/sessions/${encodeURIComponent(sessione)}/workflows/${encodeURIComponent(run)}/${azione}`,
      { method: 'POST', headers: { 'content-type': 'application/json', origin: `http://127.0.0.1:${porta}` },
        body: JSON.stringify({ commandId: randomUUID() }) })
    return { status: r.status, corpo: await r.json().catch(() => null) }
  }
  return { registry, sessionId, input: figli[0], figli, annunci, store, posta, sveglie }
}

test('FL2-ANN-01 — the person\'s cancel on a running program run is accepted (202), never a 500, and arms the forced close once', CON_TEMPO, async (t) => {
  const GRAZIA = 227
  const spia = spiaDeiTimer(t, GRAZIA)
  const { sessionId, input, figli, annunci, store, posta, sveglie } = await scena(t, GRAZIA)
  const avviato = await input.onFlussoFn(avvio())
  assert.equal(avviato.ok, true, JSON.stringify(avviato))
  assert.ok(await finoA(() => figli[1]), 'the program\'s child never started')
  assert.ok(await finoA(async () => (await readRunState(store, { runId: avviato.runId }).catch(() => null))?.events?.[0]?.type === 'run_created'),
    'the program run is in the same store the route reads')
  const pausaChiesta = await posta(sessionId, avviato.runId, 'pause')
  assert.equal(pausaChiesta.status, 409, `pause on a program run is a typed refusal, never a 500: ${JSON.stringify(pausaChiesta)}`)
  assert.equal(pausaChiesta.corpo?.error?.code, 'WORKFLOW_RUN_STATE_CONFLICT')
  const annullo = await posta(sessionId, avviato.runId, 'cancel')
  assert.equal(annullo.status, 202, `cancel on a running program run: ${JSON.stringify(annullo)}`)
  assert.deepEqual([annullo.corpo?.data?.runId, annullo.corpo?.data?.action, annullo.corpo?.data?.status],
    [avviato.runId, 'cancel', 'cancelled'])
  assert.equal(spia.armati.length, 1, 'the person\'s cancel arms the forced close of the run, as the model\'s cancel does')
  assert.deepEqual(sveglie, [], 'a program run is not the workflow runtime\'s: nothing is woken there')
  const ancora = await posta(sessionId, avviato.runId, 'cancel')
  assert.equal(ancora.status, 409, `a second cancel says the run is already over: ${JSON.stringify(ancora)}`)
  assert.equal(ancora.corpo?.error?.code, 'WORKFLOW_RUN_STATE_CONFLICT')
  assert.equal(spia.armati.length, 1, 'a second cancel arms nothing more')
  const altrui = await posta('no-such-session', avviato.runId, 'cancel')
  assert.equal(altrui.status, 404, 'another conversation never cancels this root\'s run')
  assert.ok(await finoA(() => annunci.some((a) => a.reason === 'completed' && a.operation?.code === 'WORKFLOW_CHILD_FORCED_CLOSE')),
    'after the grace the stuck child is closed by force')
})

test('FL2-ANN-02 — a program run the registry no longer holds (a restart) is a typed 409, never a 500', CON_TEMPO, async (t) => {
  const { sessionId, input, figli, registry, store, posta } = await scena(t, 60_000)
  const avviato = await input.onFlussoFn(avvio())
  assert.equal(avviato.ok, true)
  assert.ok(await finoA(() => figli[1]))
  assert.ok(await finoA(async () => (await readRunState(store, { runId: avviato.runId }).catch(() => null))?.events?.[0]?.type === 'run_created'))
  // the registry forgets the run, as after a restart: the run stays only in the store
  registry.ferma(sessionId)
  const dopo = await posta(sessionId, avviato.runId, 'resume')
  assert.notEqual(dopo.status, 500, `never a 500: ${JSON.stringify(dopo)}`)
  assert.equal(dopo.status, 409, JSON.stringify(dopo))
  assert.equal(dopo.corpo?.error?.code, 'WORKFLOW_RUN_STATE_CONFLICT')
})
