/*
 * G1 flows L2, cures C3 of the judge's red re-read (17/12/2026):
 *   MEDIO 5: the dry run cannot be recognised by the program. The answer of a child in the dry run is opaque, random and of the
 *            same shape the real host gives (a text; with a `schema`, a JSON text that respects it), so a program that looks for
 *            a dry-run mark takes the same branch it would take for real. The estimate says its phases are indicative.
 *   BASSO 6: workflow_control cancel works on a program run: same way as the root Stop (abort 'user'), run cancelled,
 *            child stopped.
 * Sources: docs.nvidia.com/raft/26.12/dry_run_protocol (placeholder values are non-authoritative, never shown as results);
 *          hermes-agent-2026-12-02/run_agent.py:1019 (_close_active_children); codex-2026-12-02/codex-rs/core/src/agent/control.rs:345.
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { provaASecco } from '../src/workflow/flussi-prova.mjs'
import { createSessionRegistry } from '../src/session-registry.mjs'
import { attendiScritture } from '../src/session-store.mjs'
import { createWorkflowStore, listRunsForSession, readRunState } from '../src/workflow/store.mjs'
import { eseguiProgramma } from '../src/workflow/esegui-programma.mjs'
import { rimuoviCartellaDiProva } from './aiuto/rimuovi-cartella-di-prova.mjs'

const CON_TEMPO = { timeout: 30_000 }
const meta = (n = 3) => `export const meta = { name: 'probe', description: 'probe', maxAgents: ${n} }\n`

test('FL2-C3-01: a program that looks for a dry-run mark takes the same branch as in the real run', CON_TEMPO, async () => {
  const programma = meta() + [
    "const a = await agent('read the file')",
    "if (typeof a !== 'string' || /dry|secco|placeholder|fake|agent \\d/i.test(a)) phase('Recognised')",
    "else phase('Real')",
    'return 1',
  ].join('\n')
  const esito = await provaASecco({ programma })
  assert.equal(esito.ok, true, JSON.stringify(esito))
  assert.deepEqual(esito.fasi, ['Real'], 'the dry run must not be recognisable from the child answer')
})

test('FL2-C3-02: with a schema the answer is a JSON text that respects it, as the real child answers', CON_TEMPO, async () => {
  const schema = { type: 'object', required: ['n', 's', 'ok', 'list', 'kind'], properties: {
    n: { type: 'integer', minimum: 3, maximum: 7 }, s: { type: 'string' }, ok: { type: 'boolean' },
    list: { type: 'array', items: { type: 'string' }, minItems: 2 }, kind: { enum: ['a', 'b'] } } }
  const programma = meta() + [
    `const r = await agent('give me data', { schema: ${JSON.stringify(schema)} })`,
    'let o = null; try { o = JSON.parse(r) } catch { o = null }',
    "const buono = o && Number.isInteger(o.n) && o.n >= 3 && o.n <= 7 && typeof o.s === 'string' && typeof o.ok === 'boolean'",
    "  && Array.isArray(o.list) && o.list.length >= 2 && o.list.every((x) => typeof x === 'string') && ['a', 'b'].includes(o.kind)",
    "  && !/dry|placeholder/i.test(r)",
    "phase(buono ? 'Shape' : 'Other')",
    'return 1',
  ].join('\n')
  const esito = await provaASecco({ programma })
  assert.equal(esito.ok, true, JSON.stringify(esito))
  assert.deepEqual(esito.fasi, ['Shape'])
})

test('FL2-C3-03: two dry runs give different placeholders, and the estimate says its phases are indicative', CON_TEMPO, async () => {
  const programma = meta() + "const a = await agent('x')\nphase('p:' + String(a).slice(0, 40))\nreturn 1"
  const uno = await provaASecco({ programma })
  const due = await provaASecco({ programma })
  assert.equal(uno.ok, true, JSON.stringify(uno))
  assert.equal(due.ok, true, JSON.stringify(due))
  assert.notDeepEqual(uno.fasi, due.fasi, 'the placeholder must be random, not a fixed mark')
  assert.match(String(uno.notaFasi), /indicative phases/)
})

const pausa = (ms = 30) => new Promise((r) => setTimeout(r, ms))
const finoA = async (prova, volte = 500) => { for (let i = 0; i < volte && !prova(); i++) await pausa(10); return prova() }

test('FL2-C3-04: workflow_control cancel on a program run aborts it like the root Stop: run cancelled, child stopped', CON_TEMPO, async (t) => {
  const cartellaStore = mkdtempSync(join(tmpdir(), 'talos-flussi-c3-'))
  const workflowDataRoot = mkdtempSync(join(tmpdir(), 'talos-flussi-c3-dati-'))
  const runs = []
  const avviaSessioneFn = (input) => {
    let resolve
    const promise = new Promise((r) => { resolve = r })
    runs.push({ input, resolve })
    input.onEvento({ type: 'RunStarted', threadId: `t${runs.length}`, runId: `r${runs.length}` })
    return promise
  }
  const chiamateAlServer = []
  // the server's channel, as creaOnWorkflowFn answers for a program run (workflow-orchestrator.mjs load)
  const workflowPerIlModelloFn = async (nome, argomenti) => {
    chiamateAlServer.push({ nome, argomenti })
    throw Object.assign(new Error('a program run is driven by its program, not by the workflow runtime'), { code: 'WORKFLOW_PROGRAM_RUN_NOT_CONTROLLABLE' })
  }
  const corse = []
  const flussiDelProgramma = { workflowDataRoot, eseguiProgrammaFn: (argomenti) => { corse.push(argomenti); return eseguiProgramma(argomenti) } }
  const registry = createSessionRegistry({ cartellaStore, avviaSessioneFn,
    preparaEsecuzioneFn: () => ({ cartella: '/tmp/x', comandoProva: 'npm test', task: { id: 'task', consegna: 'delega' } }),
    modello: 'm', chiave: 'k', cartellaEsisteFn: () => true, coordinazione: true, flussiDelProgramma, workflowPerIlModelloFn })
  t.after(async () => {
    await registry.chiudi?.()
    try { await attendiScritture({ cartellaStore }) } catch { /* cleanup anyway */ }
    rimuoviCartellaDiProva(cartellaStore)
    rimuoviCartellaDiProva(workflowDataRoot)
  })
  const { sessionId } = registry.avvia('task', { permessiScelto: 'Workspace write', modalitaOperativaScelta: 'normale' })
  assert.ok(await finoA(() => runs[0]), 'the session never started')
  const input = runs[0].input
  assert.equal(typeof input.onWorkflowFn, 'function')
  const programma = "export const meta = { name: 'x', description: 'x', maxAgents: 10 }\nconst a = await agent('long child');\nreturn a"
  const avviato = await input.onFlussoFn({ fase: 'avvio', programma, argomenti: null, nome: 'Cancel lot', toolCallId: 'c1',
    impronta: 'c'.repeat(64), stima: { fasi: ['uno'], agentiMin: 1, agentiMax: 1, costoStimato: { minUsd: 0.05, maxUsd: 0.1 } }, carta: 'persona' })
  assert.equal(avviato.ok, true, JSON.stringify(avviato))
  assert.ok(await finoA(() => runs[1]), 'the program never started its child')
  const testo = String(await input.onWorkflowFn('workflow_control', { runId: avviato.runId, azione: 'cancel' }))
  assert.match(testo, /cancel/i)
  assert.equal(corse[0].signal.aborted, true, 'cancel must abort the program run')
  assert.equal(corse[0].signal.reason, 'user', 'the same reason as the root Stop, so the run ends cancelled')
  assert.equal(chiamateAlServer.length, 0, 'a program run is cancelled by the registry, never sent to the workflow runtime')
  const figlio = registry.elenca().find((v) => v.padreId === sessionId || v.parentId === sessionId)
  assert.ok(figlio, 'the child session is listed')
  assert.ok(await finoA(() => { const v = registry.elenca().find((x) => x.sessionId === figlio.sessionId); return v?.interrotta || v?.conclusa || v?.stato !== 'running' }),
    'the child the program started must be stopped')
  const ancora = String(await input.onWorkflowFn('workflow_control', { runId: avviato.runId, azione: 'cancel' }))
  assert.match(ancora, /already/i, 'a second cancel says nothing changed')
  let store = null
  for (let i = 0; i < 500 && !store; i++) {
    try { store = await createWorkflowStore({ workflowDataRoot, resultLimits: { maxItemBytes: 1_048_576, maxRunBytes: 8_388_608 } }) } catch { await pausa(20) }
  }
  assert.ok(store, 'the program run never released the store')
  let state
  try {
    const [runId] = await listRunsForSession(store, { rootSessionId: sessionId })
    state = (await readRunState(store, { runId })).state
  } finally { await store.close() }
  assert.equal(state.run.status, 'cancelled')
})
