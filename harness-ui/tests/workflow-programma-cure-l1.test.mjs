/*
 * G1 flows, lot L1: cures of the judge's verification of step 1 (17/12/2026).
 *   R2  owner decision 3: program children on a LOCAL model run one at a time (in call order); cloud children keep the cap.
 *   R3  a record line that parses but is not a fact (null, a number, a fact with no payload) is skipped, never a TypeError.
 *   R4  a junction in place of the run folder is refused, never followed.
 *   R5  a lock whose pid is alive but whose holder stopped beating and whose start differs (a recycled pid) is taken over
 *       (since cure B1 of 17/12 an old beat alone never is: see workflow-programma-cure-l1-lotto.test.mjs).
 *   N3-N9  the six live mutants of the verification, each pinned by a case below.
 */
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmdirSync, statSync, symlinkSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { createRequire, syncBuiltinESMExports } from 'node:module';
import test from 'node:test';

import { eseguiProgramma } from '../src/workflow/esegui-programma.mjs';
import { creaHostDelegato } from '../src/workflow/programma-host.mjs';
import { LIMITI_DEL_SERVER, apriRegistroDelProgramma, depositoNelloStore, leggiRegistroDelProgramma } from '../src/workflow/programma-registro.mjs';
import { createWorkflowStore, findProgramRun, readEvents } from '../src/workflow/store.mjs';
import { rimuoviCartellaDiProva } from './aiuto/rimuovi-cartella-di-prova.mjs';

const WF = 'flusso-cure';
const CAPS = { maxUsd: 1, estimateUsd: 0.01, settleGraceMs: 50 };
const pausa = (ms) => new Promise((ok) => setTimeout(ok, ms));
const nomeDel = (runId) => createHash('sha256').update(runId).digest('hex').slice(0, 40);
const fileDel = (root, runId, workflowId = WF) => join(root, 'programmi', workflowId, `registro-${nomeDel(runId)}.jsonl`);
const bloccoDel = (root, runId, workflowId = WF) => fileDel(root, runId, workflowId).replace(/\.jsonl$/u, '.blocco');

function rootFor(t) {
  const root = mkdtempSync(join(tmpdir(), 'talos-programma-cure-'));
  t.after(() => rimuoviCartellaDiProva(root));
  return root;
}

/** A fake child machine that counts how many children are in flight at once, and in which order they started. */
function figliMisurati({ durataMs = 30, modelloDelPadre } = {}) {
  let inVolo = 0;
  const stato = { picco: 0, ordine: [], figli: [] };
  const delega = async (task, _cartella, opzioni) => {
    inVolo += 1;
    stato.picco = Math.max(stato.picco, inVolo);
    stato.ordine.push(task);
    const childId = `figlio-${task}`;
    stato.figli.push({ task, opzioni, childId });
    return { esito: 'avviato', childId };
  };
  const attendiConclusione = async (childId) => {
    await pausa(durataMs);
    inVolo -= 1;
    return { esito: 'succeeded', testo: `R(${childId})`, costUsd: 0.001 };
  };
  const host = creaHostDelegato({ delega, attendiConclusione, cartella: 'C:/progetto', fermaFiglio: async () => {}, ...(modelloDelPadre !== undefined ? { modelloDelPadre } : {}) });
  return { host, stato };
}

const cinque = (modello) => "export const meta = { name: 'cinque', description: 'five in parallel', maxAgents: 10 }\n"
  + `return await parallel([1, 2, 3, 4, 5].map((i) => () => agent('l' + i, ${modello ? `{ modello: '${modello}' }` : '{}'})))`;

test('R2: five agent() calls on a local model: never more than one child in flight, in call order', async (t) => {
  const root = rootFor(t);
  const locale = figliMisurati();
  const out = await eseguiProgramma({ source: cinque('local:qwen3-4b-q4'), workflowDataRoot: root, workflowId: WF, runId: 'r2-a', host: locale.host, caps: CAPS, registro: true });
  assert.equal(out.outcome, 'ok', JSON.stringify(out.error));
  assert.equal(locale.stato.figli.length, 5);
  assert.equal(locale.stato.picco, 1, 'one local child at a time');
  // straight on the host the call order is fixed: the queue keeps it
  const diretto = figliMisurati();
  await Promise.all(['a', 'b', 'c', 'd', 'e'].map((x) => diretto.host.agent(x, { modello: 'ollama:llama3' })));
  assert.equal(diretto.stato.picco, 1);
  assert.deepEqual(diretto.stato.ordine, ['a', 'b', 'c', 'd', 'e'], 'in call order');
});

test('R2: cloud children keep the program cap, and a child with no model follows the parent model', async (t) => {
  const root = rootFor(t);
  const cloud = figliMisurati({ durataMs: 80 });
  const out = await eseguiProgramma({ source: cinque('openrouter:qwen/qwen3-coder'), workflowDataRoot: root, workflowId: WF, runId: 'r2-b', host: cloud.host, caps: CAPS, registro: true });
  assert.equal(out.outcome, 'ok', JSON.stringify(out.error));
  assert.ok(cloud.stato.picco > 1, `cloud children run together (peak ${cloud.stato.picco})`);
  const padreLocale = figliMisurati({ modelloDelPadre: () => 'local:qwen3-4b-q4' });
  await Promise.all(['a', 'b', 'c'].map((x) => padreLocale.host.agent(x, {})));
  assert.equal(padreLocale.stato.picco, 1, 'no model asked, the parent model is local: one at a time');
  const padreCloud = figliMisurati({ durataMs: 80, modelloDelPadre: 'openrouter:qwen/qwen3-coder' });
  await Promise.all(['a', 'b', 'c'].map((x) => padreCloud.host.agent(x, {})));
  assert.equal(padreCloud.stato.picco, 3);
  // a local cloud mix: the cloud child never waits for the local queue
  const misto = figliMisurati({ durataMs: 80 });
  await Promise.all([misto.host.agent('l1', { modello: 'local:a' }), misto.host.agent('l2', { modello: 'local:a' }), misto.host.agent('c1', { modello: 'openrouter:x/y' })]);
  assert.equal(misto.stato.picco, 2, 'one local + one cloud');
});

test('R2: a call stopped while it waits for the local turn leaves the queue, starts no child, and the next one goes on', async () => {
  const { host, stato } = figliMisurati({ durataMs: 60 });
  const ctrl = new AbortController();
  const primo = host.agent('p', { modello: 'local:a' });
  const fermata = host.agent('f', { modello: 'local:a' }, { signal: ctrl.signal });
  const terzo = host.agent('t', { modello: 'local:a' });
  ctrl.abort();
  await assert.rejects(fermata, (e) => e.code === 'WORKFLOW_PROGRAM_STOPPED');
  await primo;
  await terzo;
  assert.deepEqual(stato.ordine, ['p', 't']);
  assert.equal(stato.picco, 1);
  // a failed local child releases its turn
  const guasto = creaHostDelegato({ delega: async () => { throw new Error('boom'); }, attendiConclusione: async () => ({ esito: 'succeeded' }), cartella: 'C:/p' });
  await assert.rejects(guasto.agent('x', { modello: 'local:a' }), /boom/u);
  const dopo = figliMisurati();
  await dopo.host.agent('y', { modello: 'local:a' });
  assert.deepEqual(dopo.stato.ordine, ['y'], 'the queue is free again');
});

const REG_R3 = '0b6f2a52-4c1e-4d8a-9f3e-7a1b2c3d4e5f';
/** A step-1 record whose lines parse but are not facts: only lines 1 and 2 are facts. */
const RIGHE_NON_FATTI = [
  { type: 'program_run_opened', payload: { kind: 'programma', registroId: REG_R3, programRunId: 'r3' } },
  { type: 'program_call_declared', nodeId: 'n0', payload: { key: `sha256:${'a'.repeat(64)}`, index: 0, label: null, phase: null } },
  null, 42, 'testo', [], true,
  { type: 'program_call_declared', nodeId: 'n1' },
  { type: 'node_succeeded', nodeId: 'n0', payload: {} },
  { type: 'node_succeeded', nodeId: 'n0', payload: { resultIds: 'r' } },
  { payload: {} },
  { type: 7, payload: {} },
  { type: 'run_created', payload: null },
  { type: 'program_record_line_skipped', payload: [] },
  { type: 'activity_scheduled', nodeId: 'n0', activityExecutionId: 'a', attempt: 1, leaseId: 'l', leaseEpoch: 1 },
];
const SALTATE = RIGHE_NON_FATTI.map((_, i) => i + 1).slice(2);

test('R3: a record line that parses but is not a fact is skipped as a broken line, never a TypeError', async (t) => {
  const root = rootFor(t);
  const where = { workflowDataRoot: root, workflowId: WF, runId: 'r3' };
  mkdirSync(dirname(fileDel(root, 'r3')), { recursive: true });
  writeFileSync(fileDel(root, 'r3'), RIGHE_NON_FATTI.map((r) => `${JSON.stringify(r)}\n`).join(''));
  const vista = await leggiRegistroDelProgramma(where);
  assert.deepEqual(vista.righeSaltate, SALTATE);
  assert.equal(vista.registroId, REG_R3);
  // the writer opens it too, and says which lines it skipped
  const r = await apriRegistroDelProgramma(where);
  await r.chiudi();
  const dopo = await leggiRegistroDelProgramma(where);
  assert.deepEqual(dopo.events.filter((e) => e.type === 'program_record_line_skipped').map((e) => e.payload.line), SALTATE);
  // carried into the store: only the facts go, the open does not fail
  const store = await createWorkflowStore({ workflowDataRoot: root, resultLimits: LIMITI_DEL_SERVER });
  try {
    const nelloStore = await apriRegistroDelProgramma({ ...where, esitoDelFiglio: async () => 'in-corso',
      deposito: depositoNelloStore({ store, ...where, rootSessionId: randomUUID() }) });
    await nelloStore.chiudi();
    const storeRunId = await findProgramRun(store, { programId: WF, programRunId: 'r3' });
    const portati = (await readEvents(store, { runId: storeRunId })).filter((e) => !['run_created', 'run_started', 'run_resumed'].includes(e.type));
    assert.deepEqual(portati.map((e) => [e.type, e.nodeId]), [['program_call_declared', 'n0']]);
  } finally { await store.close(); }
});

/**
 * A data root and a folder outside it, side by side in one temp folder. The junction is made only inside that folder
 * (fs.symlinkSync with 'junction') and unlinked BEFORE the folder is removed, so the removal never walks through it.
 */
function radiceConGiunzione(t, dove) {
  const base = mkdtempSync(join(tmpdir(), 'talos-programma-giunzione-'));
  const root = join(base, 'root');
  const fuori = join(base, 'fuori');
  mkdirSync(join(root, 'programmi'), { recursive: true });
  mkdirSync(fuori, { recursive: true });
  const giunzione = dove === 'cartella-del-flusso' ? join(root, 'programmi', WF) : join(root, 'programmi');
  if (dove !== 'cartella-del-flusso') rmdirSync(giunzione);
  symlinkSync(fuori, giunzione, 'junction');
  t.after(() => {
    if (lstatSync(giunzione, { throwIfNoEntry: false })?.isSymbolicLink()) rmdirSync(giunzione);
    return rimuoviCartellaDiProva(base);
  });
  return { root, fuori, giunzione };
}

const rifiutato = (e) => e?.code === 'WORKFLOW_PROGRAM_RECORD_UNSAFE';

for (const dove of ['cartella-del-flusso', 'programmi']) {
  test(`R4: a junction in place of the run folder (${dove}) is refused by every opener and reader, never followed`, async (t) => {
    const { root, fuori } = radiceConGiunzione(t, dove);
    assert.ok(lstatSync(join(root, 'programmi', ...(dove === 'programmi' ? [] : [WF]))).isSymbolicLink(), 'the junction is there');
    const where = { workflowDataRoot: root, workflowId: WF, runId: 'r4' };
    await assert.rejects(apriRegistroDelProgramma(where), rifiutato, 'the file record refuses to open');
    assert.deepEqual(readdirSync(fuori), [], 'nothing was written through the junction');
    const store = await createWorkflowStore({ workflowDataRoot: root, resultLimits: LIMITI_DEL_SERVER });
    try {
      await assert.rejects(apriRegistroDelProgramma({ ...where, esitoDelFiglio: async () => 'in-corso',
        deposito: depositoNelloStore({ store, ...where, rootSessionId: randomUUID() }) }), rifiutato, 'the store record refuses to open');
    } finally { await store.close(); }
    assert.deepEqual(readdirSync(fuori), [], 'nothing was written through the junction');
    // a record placed beyond the junction is never read as this run's record
    const oltre = dove === 'programmi' ? join(fuori, WF) : fuori;
    mkdirSync(oltre, { recursive: true });
    writeFileSync(join(oltre, `registro-${nomeDel('r4')}.jsonl`), `${JSON.stringify({ type: 'program_run_opened', payload: { kind: 'programma', registroId: REG_R3, programRunId: 'r4' } })}\n`);
    await assert.rejects(leggiRegistroDelProgramma(where), rifiutato, 'the reader refuses it');
  });
}

/** A lock written by another live process (the test runner, our parent): its pid is alive and is not ours. */
function bloccoDiUnAltro(root, runId, etaMs, altro = {}) {
  assert.notEqual(process.ppid, process.pid);
  assert.doesNotThrow(() => process.kill(process.ppid, 0), 'the parent pid is alive');
  const blocco = bloccoDel(root, runId);
  mkdirSync(dirname(blocco), { recursive: true });
  writeFileSync(blocco, JSON.stringify({ pid: process.ppid, ora: new Date().toISOString(), token: 'un-altro', ...altro }));
  const quando = new Date(Date.now() - etaMs);
  utimesSync(blocco, quando, quando);
  return blocco;
}

test('R5: a lock whose pid is alive but whose holder stopped beating (a recycled pid) is taken over; a beating one is not', async (t) => {
  const root = rootFor(t);
  const where = { workflowDataRoot: root, workflowId: WF, runId: 'r5' };
  bloccoDiUnAltro(root, 'r5', 5_000);
  await assert.rejects(apriRegistroDelProgramma(where), (e) => e.code === 'WORKFLOW_PROGRAM_RUN_BUSY', 'a recent beat: the run is still on');
  // recycled: the start written in the lock is not the start of the live process that has the pid now
  const blocco = bloccoDiUnAltro(root, 'r5', 120_000, { avvio: 'proc:altra-macchina:1' });
  const r = await apriRegistroDelProgramma(where);
  try {
    assert.notEqual(JSON.parse(readFileSync(blocco, 'utf8')).token, 'un-altro', 'the stale lock was taken over');
    assert.equal(JSON.parse(readFileSync(blocco, 'utf8')).pid, process.pid);
  } finally { await r.chiudi(); }
  assert.equal(existsSync(blocco), false, 'released at close');
});

test('R5: the holder beats on its lock while the record is open, and stops beating once it is closed', async (t) => {
  const root = rootFor(t);
  const where = { workflowDataRoot: root, workflowId: WF, runId: 'r5b' };
  const r = await apriRegistroDelProgramma(where);
  const blocco = bloccoDel(root, 'r5b');
  try {
    const vecchio = new Date(Date.now() - 120_000);
    utimesSync(blocco, vecchio, vecchio);
    await pausa(5_600);
    assert.ok(Date.now() - statSync(blocco).mtimeMs < 4_000, 'the lock was touched again by its holder');
  } finally { await r.chiudi(); }
  // after the close no beat recreates or touches anything
  await pausa(50);
  assert.equal(existsSync(blocco), false);
});

const fermatoCome = (e) => e?.code === 'WORKFLOW_PROGRAM_STOPPED';
/** Guards a promise that must settle: a mutant that hangs fails the case instead of the whole file. */
const entro = (promessa, ms = 3_000) => Promise.race([promessa, pausa(ms).then(() => { throw new Error('did not settle'); })]);

test('N3: a child the delegation starts only after the stop is stopped as soon as its id is known', async () => {
  let risolvi;
  const fermati = [];
  const host = creaHostDelegato({ delega: () => new Promise((ok) => { risolvi = ok; }), attendiConclusione: async () => ({ esito: 'succeeded' }),
    fermaFiglio: async (id) => { fermati.push(id); }, cartella: 'C:/p' });
  const ctrl = new AbortController();
  const chiamata = host.agent('x', {}, { signal: ctrl.signal });
  await pausa(5);
  ctrl.abort();
  await assert.rejects(entro(chiamata), fermatoCome);
  risolvi({ esito: 'avviato', childId: 'tardivo' });
  await pausa(20);
  assert.deepEqual(fermati, ['tardivo']);
});

test('N4: a stop that lands while the child id is being recorded stops the child and ends the call as stopped', async () => {
  const fermati = [];
  const ctrl = new AbortController();
  const host = creaHostDelegato({ delega: async () => ({ esito: 'avviato', childId: 'c1' }),
    attendiConclusione: () => new Promise(() => {}), fermaFiglio: async (id) => { fermati.push(id); }, cartella: 'C:/p' });
  await assert.rejects(entro(host.agent('x', {}, { signal: ctrl.signal, registraFiglio: async () => { ctrl.abort(); } })), fermatoCome);
  assert.deepEqual(fermati, ['c1'], 'the child recorded at the stop is stopped once');
});

test('N5: a child that ended without success fails the call with its outcome, never a value', async () => {
  for (const esito of ['failed', 'cancelled', undefined]) {
    const host = creaHostDelegato({ delega: async () => ({ esito: 'avviato', childId: 'c' }),
      attendiConclusione: async () => ({ esito, testo: 'mezza risposta', costUsd: 0.002 }), cartella: 'C:/p' });
    await assert.rejects(host.agent('x', {}), (e) => e.code === 'WORKFLOW_PROGRAM_CHILD_FAILED' && e.costUsd === 0.002, String(esito));
  }
});

test('N6: a refusal keeps the code the delegation gave, and only a refusal without one is CHILD_REFUSED', async () => {
  const con = creaHostDelegato({ delega: async () => ({ esito: 'rifiutato', codice: 'DELEGATION_DEPTH_LIMIT', motivo: 'too deep' }), attendiConclusione: async () => ({}), cartella: 'C:/p' });
  await assert.rejects(con.agent('x', {}), (e) => e.code === 'DELEGATION_DEPTH_LIMIT' && /too deep/u.test(e.message));
  const senza = creaHostDelegato({ delega: async () => ({ esito: 'rifiutato', motivo: 'no' }), attendiConclusione: async () => ({}), cartella: 'C:/p' });
  await assert.rejects(senza.agent('x', {}), (e) => e.code === 'WORKFLOW_PROGRAM_CHILD_REFUSED');
});

test('N8: closing a record never removes a lock that another opener holds now', async (t) => {
  const root = rootFor(t);
  const r = await apriRegistroDelProgramma({ workflowDataRoot: root, workflowId: WF, runId: 'n8' });
  const blocco = bloccoDel(root, 'n8');
  const altro = JSON.stringify({ pid: process.ppid, ora: new Date().toISOString(), token: 'un-altro' });
  writeFileSync(blocco, altro); // our lock was taken over meanwhile
  await r.chiudi();
  assert.equal(readFileSync(blocco, 'utf8'), altro, 'the other opener keeps its lock');
});

test('N9: under the guard, a lock that changed since it was judged abandoned is left in place', async (t) => {
  const root = rootFor(t);
  const where = { workflowDataRoot: root, workflowId: WF, runId: 'n9' };
  const blocco = bloccoDel(root, 'n9');
  mkdirSync(dirname(blocco), { recursive: true });
  writeFileSync(blocco, JSON.stringify({ pid: process.pid, ora: new Date().toISOString(), token: 'morto' })); // our pid, a token we do not hold: dead
  const nuovo = JSON.stringify({ pid: process.ppid, ora: new Date().toISOString(), token: 'arrivato-ora' });
  // another opener takes the lock right after we take the guard (fs/promises.open patched for this case only)
  const fsp = createRequire(import.meta.url)('node:fs/promises');
  const open = fsp.open;
  let fatto = false;
  fsp.open = async (percorso, ...resto) => {
    const handle = await open(percorso, ...resto);
    if (!fatto && String(percorso).endsWith('.blocco.guardia')) { fatto = true; writeFileSync(blocco, nuovo); }
    return handle;
  };
  syncBuiltinESMExports();
  t.after(() => { fsp.open = open; syncBuiltinESMExports(); });
  await assert.rejects(entro(apriRegistroDelProgramma(where)), (e) => e.code === 'WORKFLOW_PROGRAM_RUN_BUSY');
  assert.equal(fatto, true, 'the guard was taken');
  assert.equal(readFileSync(blocco, 'utf8'), nuovo, 'the new lock is still there');
});
