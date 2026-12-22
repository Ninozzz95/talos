/*
 * Flows L1 step 2, condition 4: a program run recorded by step 1 (its own JSONL file) is never silently lost. The first open
 * through the store carries it into a store run of kind «programma» ONCE; a second open carries nothing; a migration cut in
 * the middle resumes where it stopped; the step-1 file is only read, byte for byte the same, and stays readable.
 */
import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';

import { LIMITI_DEL_SERVER, apriRegistroDelProgramma, depositoNelloStore, leggiRegistroDelProgramma } from '../src/workflow/programma-registro.mjs';
import { PROGRAM_RUN_KIND, isProgramRunCreated } from '../src/workflow/programma-core.mjs';
import { appendEvent, createWorkflowStore, findProgramRun, readEvents, readRunState } from '../src/workflow/store.mjs';
import { rimuoviCartellaDiProva } from './aiuto/rimuovi-cartella-di-prova.mjs';

const WF = 'flusso-passo1';
const RUN = 'r-passo1';
const K = (lettera) => `sha256:${lettera.repeat(64)}`;
const fileDel = (root) => join(root, 'programmi', WF, `registro-${createHash('sha256').update(RUN).digest('hex').slice(0, 40)}.jsonl`);
const impronta = (root) => createHash('sha256').update(readFileSync(fileDel(root))).digest('hex');

function rootFor(t) {
  const root = mkdtempSync(join(tmpdir(), 'talos-passo1-'));
  t.after(() => rimuoviCartellaDiProva(root));
  return root;
}

/** The step-1 writer (the file deposit): calls a and b end, call c leaves a child alive and is cut by a stop. */
async function scriviIlPasso1(root, lettere = ['a', 'b', 'c']) {
  const r = await apriRegistroDelProgramma({ workflowDataRoot: root, workflowId: WF, runId: RUN });
  for (const lettera of lettere) {
    const index = lettera.charCodeAt(0) - 97;
    if (lettera !== 'c') { await r.esegui({ key: K(lettera), index, chiama: async () => ({ value: `R(${lettera})` }) }); continue; }
    const ac = new AbortController();
    await assert.rejects(r.esegui({ key: K('c'), index, signal: ac.signal, chiama: async ({ signal, registraFiglio }) => {
      await registraFiglio('figlio-vivo');
      setTimeout(() => ac.abort(), 5);
      await new Promise((_ok, ko) => signal.addEventListener('abort', () => ko(Object.assign(new Error('stop'), { name: 'AbortError' }))));
    } }), { name: 'AbortError', message: 'stop' });
  }
  await r.chiudi();
}

/** Opens the run through the store (step 2), as eseguiProgramma does, and closes it. */
async function apriNelloStore(root, store, dentro = async () => {}) {
  const r = await apriRegistroDelProgramma({
    workflowDataRoot: root, workflowId: WF, runId: RUN, esitoDelFiglio: async () => 'in-corso',
    deposito: depositoNelloStore({ store, workflowDataRoot: root, workflowId: WF, runId: RUN, rootSessionId: randomUUID() }),
  });
  try { await dentro(r); } finally { await r.chiudi(); }
}

async function eventiDelloStore(store) {
  const storeRunId = await findProgramRun(store, { programId: WF, programRunId: RUN });
  return storeRunId ? readEvents(store, { runId: storeRunId }) : null;
}

const delProgramma = (eventi) => eventi.filter((e) => !['run_created', 'run_started', 'run_resumed'].includes(e.type));
const forma = (e) => [e.type, e.nodeId, e.activityExecutionId, JSON.stringify(e.payload)];

test('C4-a: a step-1 run is carried into the store once; the live child is never started again; the file is left as it was', async (t) => {
  const root = rootFor(t);
  await scriviIlPasso1(root);
  const primaImpronta = impronta(root);
  const letto = await leggiRegistroDelProgramma({ workflowDataRoot: root, workflowId: WF, runId: RUN });
  assert.equal(letto.activities.filter((a) => a.state === 'completed').length, 2, 'the step-1 file reads before any migration');
  const store = await createWorkflowStore({ workflowDataRoot: root, resultLimits: LIMITI_DEL_SERVER });
  try {
    assert.equal(await eventiDelloStore(store), null, 'reading the step-1 file creates no store run');
    let ripartito = 0;
    await apriNelloStore(root, store, async (r) => {
      await assert.rejects(r.esegui({ key: K('c'), index: 2, chiama: async () => { ripartito += 1; return { value: 1 }; } }),
        (e) => e.code === 'WORKFLOW_PROGRAM_CALL_UNCERTAIN');
    });
    assert.equal(ripartito, 0, 'the child written only in the step-1 file is alive: the call is refused, never started twice');
    const dopoUno = await eventiDelloStore(store);
    assert.ok(dopoUno, 'the step-1 run is now a store run');
    assert.equal(dopoUno.filter((e) => e.type === 'program_call_declared').length, 3);
    assert.ok(dopoUno.some((e) => e.type === 'program_child_recorded' && JSON.stringify(e.payload).includes('figlio-vivo')));
    assert.equal(dopoUno.filter((e) => e.type === 'activity_completed').length, 2);
    assert.ok(!dopoUno.some((e) => ['program_run_opened', 'program_record_tail_dropped', 'program_record_line_skipped'].includes(e.type)));
    await apriNelloStore(root, store);
    const dopoDue = await eventiDelloStore(store);
    const primi = delProgramma(dopoUno).map(forma);
    const secondi = delProgramma(dopoDue).map(forma);
    assert.deepEqual(secondi.slice(0, primi.length), primi, 'a second open keeps every carried fact as it was');
    // each open asks the live child again (runner.recover): that answer is new, a carried step-1 fact is not
    assert.deepEqual(secondi.slice(primi.length).map((f) => [f[0], JSON.parse(f[3]).outcome]), [['activity_reconciled', 'still_unknown']],
      'a second open carries nothing again: only the recovery question of the live child is added');
    const vista = await leggiRegistroDelProgramma({ workflowDataRoot: root, workflowId: WF, runId: RUN });
    assert.equal(vista.kind, 'programma');
    assert.equal(vista.activities.filter((a) => a.state === 'completed').length, 2);
    assert.ok(vista.activities.some((a) => a.childId === 'figlio-vivo'));
  } finally { await store.close(); }
  assert.equal(impronta(root), primaImpronta, 'the step-1 file is only read: byte for byte the same');
});

test('C4-b: a migration cut after the first call resumes where it stopped and ends equal to one done in one go', async (t) => {
  const intero = rootFor(t);
  await scriviIlPasso1(intero);
  const storeIntero = await createWorkflowStore({ workflowDataRoot: intero, resultLimits: LIMITI_DEL_SERVER });
  let attese;
  try { await apriNelloStore(intero, storeIntero); attese = delProgramma(await eventiDelloStore(storeIntero)).map(forma); } finally { await storeIntero.close(); }

  const tagliato = rootFor(t);
  await scriviIlPasso1(tagliato, ['a']);
  const store = await createWorkflowStore({ workflowDataRoot: tagliato, resultLimits: LIMITI_DEL_SERVER });
  try {
    await apriNelloStore(tagliato, store); // only a is carried: the store run holds a prefix, as after a crash mid-migration
    const prefisso = delProgramma(await eventiDelloStore(store)).length;
    assert.ok(prefisso > 0 && prefisso < attese.length);
  } finally { await store.close(); }
  await scriviIlPasso1(tagliato, ['b', 'c']); // the rest of the step-1 file, as it stood before the cut migration
  const store2 = await createWorkflowStore({ workflowDataRoot: tagliato, resultLimits: LIMITI_DEL_SERVER });
  try {
    await apriNelloStore(tagliato, store2);
    const finali = delProgramma(await eventiDelloStore(store2)).map(forma);
    assert.equal(finali.length, attese.length, 'nothing duplicated, nothing missing');
    assert.deepEqual(finali.map((f) => f[0]), attese.map((f) => f[0]));
  } finally { await store2.close(); }
});

test('C4-c: a call adopted in step 1 (its child ended well) reaches the store as program_call_adopted, never as a raw step-1 fact', async (t) => {
  // the step-1 writer as shipped (c79c7abb2, programma-registro.mjs:441) wrote node_succeeded with adoptedChildId; today it writes program_call_adopted
  for (const formaDelPasso1 of ['as-shipped', 'today']) {
    const root = rootFor(t);
    await scriviIlPasso1(root);
    const r = await apriRegistroDelProgramma({ workflowDataRoot: root, workflowId: WF, runId: RUN, // step 1 again: the child ended well
      esitoDelFiglio: async () => 'succeeded', rispostaDelFiglio: async () => ({ value: 'R(c)' }) });
    let ripartito = 0;
    try { await r.esegui({ key: K('c'), index: 2, chiama: async () => { ripartito += 1; return { value: 'mai' }; } }); } finally { await r.chiudi(); }
    assert.equal(ripartito, 0, 'step 1 adopted the answer of the child');
    if (formaDelPasso1 === 'as-shipped') {
      const righe = readFileSync(fileDel(root), 'utf8').split('\n').filter(Boolean).map((riga) => JSON.parse(riga));
      assert.equal(righe.filter((f) => f.type === 'program_call_adopted').length, 1, 'one adoption in the file');
      const spedite = righe.map((f) => (f.type === 'program_call_adopted'
        ? { type: 'node_succeeded', nodeId: f.nodeId, payload: { resultIds: [], adoptedChildId: f.payload.childId } } : f));
      writeFileSync(fileDel(root), spedite.map((f) => `${JSON.stringify(f)}\n`).join(''));
      const vistaSpedita = await leggiRegistroDelProgramma({ workflowDataRoot: root, workflowId: WF, runId: RUN });
      assert.equal(vistaSpedita.activities.filter((a) => a.state === 'completed').length, 2, 'the shipped shape reads');
    }
    const store = await createWorkflowStore({ workflowDataRoot: root, resultLimits: LIMITI_DEL_SERVER });
    try {
      await apriNelloStore(root, store);
      const eventi = await eventiDelloStore(store);
      const adottati = eventi.filter((e) => e.type === 'program_call_adopted');
      assert.deepEqual(adottati.map((e) => e.payload), [{ childId: 'figlio-vivo' }], `${formaDelPasso1}: the adoption is carried in the store own fact`);
      assert.ok(!eventi.some((e) => e.payload && Object.hasOwn(e.payload, 'adoptedChildId')), `${formaDelPasso1}: no raw step-1 adoption payload in the store`);
    } finally { await store.close(); }
  }
});

test('C4-d: the run of a program is found only from a genuine first record, and only a run_created names a program run', async (t) => {
  assert.equal(isProgramRunCreated({ type: 'run_created', payload: { runKind: PROGRAM_RUN_KIND } }), true);
  assert.equal(isProgramRunCreated({ type: 'run_started', payload: { runKind: PROGRAM_RUN_KIND } }), false, 'a later fact never names a program run');
  const root = rootFor(t);
  let storeRunId;
  const store = await createWorkflowStore({ workflowDataRoot: root, resultLimits: LIMITI_DEL_SERVER });
  try {
    await apriNelloStore(root, store);
    storeRunId = await findProgramRun(store, { programId: WF, programRunId: RUN });
    assert.ok(storeRunId);
  } finally { await store.close(); }
  const giornale = join(root, 'runs', storeRunId, 'journal', '000001.jsonl');
  const righe = readFileSync(giornale, 'utf8').split('\n');
  const prima = JSON.parse(righe[0]);
  righe[0] = JSON.stringify({ ...prima, recordHash: `sha256:${'0'.repeat(64)}` }); // same run, same program, a forged hash
  writeFileSync(giornale, righe.join('\n'));
  const store2 = await createWorkflowStore({ workflowDataRoot: root, resultLimits: LIMITI_DEL_SERVER });
  try {
    assert.equal(await findProgramRun(store2, { programId: WF, programRunId: RUN }), null, 'a first record whose hash does not match is not the program run');
  } finally { await store2.close(); }
});

test('C4-e: a run that waits for attention with a cancel already asked is opened without resuming it', async (t) => {
  const root = rootFor(t);
  await scriviIlPasso1(root);
  const store = await createWorkflowStore({ workflowDataRoot: root, resultLimits: LIMITI_DEL_SERVER });
  try {
    await apriNelloStore(root, store);
    const eventi = await eventiDelloStore(store);
    const { state } = await readRunState(store, { runId: eventi[0].runId });
    assert.equal(state.run.status, 'running'); // resumed by the open; the next open asks the live child again and waits for attention
    await appendEvent(store, { event: { ...eventi[0], eventId: randomUUID(), seq: eventi.length + 1, at: new Date().toISOString(),
      type: 'run_cancel_requested', commandId: null, commandType: null, commandPayloadHash: null, graphVersion: eventi.at(-1).graphVersion,
      payload: { reason: 'user' } } });
    const prima = eventi.length + 1;
    await apriNelloStore(root, store);
    const dopo = await eventiDelloStore(store);
    assert.ok(dopo.slice(prima).some((e) => e.type === 'activity_reconciled'), 'the second open asked the live child again');
    assert.equal((await readRunState(store, { runId: dopo[0].runId })).state.run.status, 'needs_attention');
    assert.ok(!dopo.slice(prima).some((e) => e.type === 'run_resumed'), 'a cancel asked is never undone by a recovery resume');
  } finally { await store.close(); }
});
