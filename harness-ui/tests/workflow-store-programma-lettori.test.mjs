// Passo 2 of the L1 flows lot, condition 2 of the judge: a program run lives in the Workflow store as a run of kind
// `programma`, WITHOUT an approved Definition. Every store reader gets one test with such a run on disk: no error and no
// hidden run. Readers: the store itself (and the five functions http-app imports), per-il-modello, esito-al-padre,
// run-stream, questions, run-control, plan-compiler, planning-control, avvio-da-solo, plus the orchestrator and the scheduler.
// kernel/stato-della-sessione is covered by tests/stato-della-sessione-dichiarato.test.mjs.
import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { existsSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';

import { eseguiProgramma } from '../src/workflow/esegui-programma.mjs';
import { creaHostDelegato } from '../src/workflow/programma-host.mjs';
import { leggiRegistroDelProgramma } from '../src/workflow/programma-registro.mjs';
import {
  apriArchivioInSolaLettura, createWorkflowStore, listRunIds, listRunsForSession, listRunSummariesForSession,
  ordinaPerCreazione, readEvents, readRunHistory, readRunState, removeRun, watchRunStatusChanges,
} from '../src/workflow/store.mjs';
import { creaOnWorkflowFn } from '../src/workflow/per-il-modello.mjs';
import { creaRisveglioDaiWorkflow } from '../src/workflow/esito-al-padre.mjs';
import { serveWorkflowRunStream } from '../src/workflow/run-stream.mjs';
import { createHumanGate } from '../src/workflow/questions.mjs';
import { startWorkflowRun } from '../src/workflow/run-control.mjs';
import { compileWorkflowProposal } from '../src/workflow/plan-compiler.mjs';
import { listWorkflowProposals } from '../src/workflow/planning-control.mjs';
import { creaAvvioDaSolo } from '../src/workflow/avvio-da-solo.mjs';
import { createWorkflowOrchestrator } from '../src/workflow-orchestrator.mjs';
import { createCapacitaAdattiva, createWorkflowScheduler } from '../src/workflow/scheduler.mjs';
import { rimuoviCartellaDiProva } from './aiuto/rimuovi-cartella-di-prova.mjs';

const WF = 'flusso-l1';
const LIMITI = Object.freeze({ maxItemBytes: 1_048_576, maxRunBytes: 8_388_608 });
const CAPS = { maxUsd: 1, estimateUsd: 0.01, settleGraceMs: 50 };
const TRE = "export const meta = { name: 'tre', description: 'three in parallel', maxAgents: 10 }\n"
  + "return await parallel([() => agent('a', { label: 'A' }), () => agent('b'), () => agent('c', { phase: 'Verify' })])";
const fileDelPasso1 = (root, runId) => join(root, 'programmi', WF, `registro-${createHash('sha256').update(runId).digest('hex').slice(0, 40)}.jsonl`);

/** Things to close before the root goes (node:test runs t.after hooks in the order they were added). */
const chiusure = new Map();
const chiudiPrima = (root, fn) => chiusure.set(root, [...(chiusure.get(root) ?? []), fn]);

function rootFor(t) {
  const root = mkdtempSync(join(tmpdir(), 'talos-programma-lettori-'));
  t.after(async () => {
    for (const fn of (chiusure.get(root) ?? []).reverse()) await fn();
    chiusure.delete(root);
    rimuoviCartellaDiProva(root);
  });
  return root;
}

/** The smallest fake child machine (same shape as the L1 test): every child succeeds with R(task). */
function figliFinti() {
  const figli = [];
  const conclusioni = new Map();
  const host = creaHostDelegato({
    delega: async (task) => {
      const childId = `figlio-${task}-${figli.filter((f) => f.task === task).length + 1}`;
      figli.push({ task, childId });
      conclusioni.set(childId, Promise.resolve({ esito: 'succeeded', testo: `R(${task})`, costUsd: 0.001 }));
      return { esito: 'avviato', childId, riassunto: 'started' };
    },
    cartella: 'C:/progetto',
    attendiConclusione: (childId) => conclusioni.get(childId) ?? new Promise(() => {}),
    esitoDelFiglio: async () => 'interrotto',
    fermaFiglio: async () => {},
  });
  return { host, figli };
}

/** One program run with three children, recorded in the store `store` (or in the shared one of the root when null). */
async function corsaDelProgramma(root, { store = null, rootSessionId = randomUUID(), runId = 'r1' } = {}) {
  const { host, figli } = figliFinti();
  const out = await eseguiProgramma({ source: TRE, workflowDataRoot: root, workflowId: WF, runId, host, caps: CAPS, registro: true,
    ...(store ? { store } : {}), rootSessionId });
  assert.equal(out.outcome, 'ok', JSON.stringify(out.error));
  assert.equal(figli.length, 3);
  return { rootSessionId };
}

async function storeConLaCorsa(t, root, opzioni = {}) {
  const store = await createWorkflowStore({ workflowDataRoot: root, resultLimits: LIMITI });
  chiudiPrima(root, () => store.close());
  const { rootSessionId } = await corsaDelProgramma(root, { ...opzioni, store });
  const runIds = await listRunIds(store);
  assert.equal(runIds.length, 1, 'the program run is a store run');
  return { store, rootSessionId, runId: runIds[0] };
}

const codiceDi = async (fn) => { try { await fn(); return null; } catch (error) { return error?.code ?? `untyped: ${error?.message}`; } };

test('P2-store: a program run is a store run of kind programma with one program_call_declared per agent(), and no passo-1 file', async (t) => {
  const root = rootFor(t);
  const { rootSessionId } = await corsaDelProgramma(root);
  assert.equal(existsSync(fileDelPasso1(root, 'r1')), false, 'the passo-1 journal file is no longer written');
  const store = await createWorkflowStore({ workflowDataRoot: root, resultLimits: LIMITI });
  chiudiPrima(root, () => store.close());
  assert.equal(store.state, 'ready', JSON.stringify(store.diagnostics));
  const [runId] = await listRunIds(store);
  assert.ok(runId, 'the run is listed');
  const events = await readEvents(store, { runId });
  assert.equal(events[0].type, 'run_created');
  assert.equal(events[0].payload.runKind, 'programma');
  assert.equal(events[0].payload.programId, WF);
  assert.equal(events[0].payload.programRunId, 'r1');
  assert.equal(events[0].payload.rootSessionId, rootSessionId);
  assert.equal(events.filter((e) => e.type === 'program_call_declared').length, 3, 'one declared fact per agent()');
  const { state } = await readRunState(store, { runId });
  assert.equal(state.run.status, 'succeeded');
  assert.equal(state.nodes.size, 3);
  assert.ok([...state.nodes.values()].every((n) => n.state === 'succeeded'));
  const registro = await leggiRegistroDelProgramma({ workflowDataRoot: root, workflowId: WF, runId: 'r1' });
  assert.equal(registro.kind, 'programma');
  assert.equal(registro.registroId, runId, 'the record names its store run');
  assert.equal(registro.activities.filter((a) => a.activityKind === 'agent-session' && a.state === 'completed').length, 3);
});

test('P2-http-app: the five store functions http-app uses read the program run and none hides it', async (t) => {
  const root = rootFor(t);
  const { store, rootSessionId, runId } = await storeConLaCorsa(t, root);
  const riassunti = await listRunSummariesForSession(store, { rootSessionId });
  assert.equal(riassunti.length, 1, 'not hidden from the session list');
  assert.equal(riassunti[0].runId, runId);
  assert.equal(riassunti[0].kind, 'programma');
  assert.equal(riassunti[0].status, 'succeeded');
  assert.deepEqual(ordinaPerCreazione(riassunti).map((r) => r.runId), [runId]);
  assert.deepEqual(await listRunsForSession(store, { rootSessionId }), [runId]);
  const storia = await readRunHistory(store, { runId });
  assert.ok(Array.isArray(storia.history ?? storia.snapshots ?? storia.events ?? storia), 'history reads');
  assert.equal((await readRunState(store, { runId })).state.run.status, 'succeeded');
  await removeRun(store, { runId });
  assert.deepEqual(await listRunIds(store), []);
});

test('P2-sola-lettura: a read-only archive of the root reads the program run', async (t) => {
  const root = rootFor(t);
  const { store, runId } = await storeConLaCorsa(t, root);
  await store.close();
  const archivio = await apriArchivioInSolaLettura({ workflowDataRoot: root, resultLimits: LIMITI });
  assert.notEqual(archivio.state, 'needs_attention', JSON.stringify(archivio.diagnostics));
  assert.deepEqual(await listRunIds(archivio), [runId]);
  assert.equal((await readRunState(archivio, { runId })).state.run.status, 'succeeded');
});

test('P2-per-il-modello: workflow_status lists the program run and gives its detail', async (t) => {
  const root = rootFor(t);
  const { store, rootSessionId, runId } = await storeConLaCorsa(t, root);
  const onWorkflowFn = creaOnWorkflowFn({ store, runtimeFn: () => null });
  const elenco = await onWorkflowFn('workflow_status', {}, { rootSessionId });
  assert.match(elenco, new RegExp(runId));
  assert.match(elenco, /succeeded/u);
  const dettaglio = await onWorkflowFn('workflow_status', { runId }, { rootSessionId });
  assert.equal(typeof dettaglio, 'string');
  assert.match(dettaglio, /succeeded/u);
});

test('P2-esito-al-padre: a program run never wakes the parent (the caller already has the value) and never errors', async (t) => {
  const root = rootFor(t);
  const store = await createWorkflowStore({ workflowDataRoot: root, resultLimits: LIMITI });
  chiudiPrima(root, () => store.close());
  const accodati = [];
  const errori = [];
  const ferma = creaRisveglioDaiWorkflow({ store, accodaFn: (x) => accodati.push(x), onErrore: (e) => errori.push(e?.code ?? e?.message) });
  chiudiPrima(root, () => ferma());
  const cambi = [];
  const smetti = watchRunStatusChanges(store, { onChange: (c) => cambi.push(c.status) });
  chiudiPrima(root, () => smetti());
  await corsaDelProgramma(root, { store });
  await new Promise((ok) => setTimeout(ok, 30));
  assert.ok(cambi.includes('succeeded'), `the status watcher sees the program run: ${cambi}`);
  assert.deepEqual(errori, []);
  assert.deepEqual(accodati, []);
});

test('P2-run-stream: a finished program run with the client in step answers 204', async (t) => {
  const root = rootFor(t);
  const { store, runId } = await storeConLaCorsa(t, root);
  const { state } = await readRunState(store, { runId });
  let codice = null;
  const res = { writeHead: (c) => { codice = c; }, end: () => {}, write: () => {} };
  const esito = await serveWorkflowRunStream({ res, store, runId, afterSeq: state.lastSeq });
  assert.equal(codice, 204);
  assert.equal(esito.stato, 'finito');
});

test('P2-questions: a question on a finished program run is refused with the typed WORKFLOW_NOT_READY', async (t) => {
  const root = rootFor(t);
  const { store, runId } = await storeConLaCorsa(t, root);
  const [nodeId] = (await readRunState(store, { runId })).state.nodes.keys();
  const codice = await codiceDi(() => createHumanGate(store, {
    runId, nodeId, decisionKey: 'k', onSkip: 'forbidden', timeoutPolicy: null,
    questions: [{ id: 'q', question: 'Q?', options: [{ label: 'A', description: 'a' }, { label: 'B', description: 'b' }], multiSelect: false, allowOther: false }],
  }, { uuidFn: randomUUID, nowFn: () => new Date().toISOString() }));
  assert.equal(codice, 'WORKFLOW_NOT_READY');
});

test('P2-run-control: starting the program workflowId is a typed «proposal not found», never a crash', async (t) => {
  const root = rootFor(t);
  const { store, runId } = await storeConLaCorsa(t, root);
  const nato = (await readEvents(store, { runId }))[0];
  const codice = await codiceDi(() => startWorkflowRun(store, {
    workflowId: nato.payload.workflowId, version: 1, definitionHash: nato.payload.definitionHash, commandId: randomUUID(),
  }, { sessionExistsFn: async () => true, supportedNodeKinds: ['agent'] }));
  assert.equal(codice, 'WORKFLOW_PROPOSAL_NOT_FOUND');
});

test('P2-plan-compiler e planning-control: proposals compile and list with a program run on disk, which is not a proposal', async (t) => {
  const root = rootFor(t);
  const { store, rootSessionId } = await storeConLaCorsa(t, root);
  const elenco = await listWorkflowProposals(store, { sessionId: rootSessionId, offset: 0, limit: 10 }, { sessionExistsFn: async () => true });
  assert.deepEqual(elenco.items, [], 'a program run is not a proposal');
  const codice = await codiceDi(() => compileWorkflowProposal(store, { workflowId: randomUUID(), version: 1 }, {}));
  assert.notEqual(codice?.startsWith?.('untyped'), true, `typed or fine: ${codice}`);
});

test('P2-avvio-da-solo: the program workflowId is a typed «definition not found», never a crash', async (t) => {
  const root = rootFor(t);
  const { store, rootSessionId, runId } = await storeConLaCorsa(t, root);
  const nato = (await readEvents(store, { runId }))[0];
  const avviaDaSolo = creaAvvioDaSolo({ store, sessionExistsFn: async () => true, runtimeFn: () => ({ scheduler: { sveglia() {} } }) });
  const codice = await codiceDi(() => avviaDaSolo({ sessionId: rootSessionId, workflowId: nato.payload.workflowId, version: 1,
    definitionHash: nato.payload.definitionHash, prenota: () => true }));
  assert.equal(codice, 'WORKFLOW_DEFINITION_NOT_FOUND');
});

test('P2-orchestratore e scheduler: recovery succeeds with a program run, the scheduler skips it silently, control is refused typed', async (t) => {
  const root = rootFor(t);
  const { store, runId } = await storeConLaCorsa(t, root);
  const capacita = createCapacitaAdattiva();
  const orchestrator = createWorkflowOrchestrator({ store, nowFn: () => new Date().toISOString(), randomFn: () => 0.5,
    capacityFn: () => capacita.politica(), adapters: new Map() });
  await orchestrator.recover();
  const errori = [];
  const scheduler = createWorkflowScheduler({ orchestrator, store, capacita, nowFn: () => Date.now(),
    onErrore: (e) => errori.push(e?.code ?? e?.message), timerFn: () => null, clearTimerFn: () => {} });
  chiudiPrima(root, () => scheduler.ferma());
  await scheduler.avvia();
  assert.deepEqual(errori, [], 'a program run is not a graph run to schedule');
  const codice = await codiceDi(() => orchestrator.requestRunControl({ runId, action: 'pause', commandId: randomUUID() }));
  assert.equal(codice, 'WORKFLOW_PROGRAM_RUN_NOT_CONTROLLABLE');
});
