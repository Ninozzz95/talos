/*
 * G1 flussi, lot L1 (owner decision 16/12/2026: the program is the ONLY engine, the graph stays as view and record).
 * A real host for agent(): it starts a child through the same port as delega_sottotask (the registry's onDelega), and every
 * agent() call becomes an `agent-session` Activity in the program run's durable record, driven by the existing activity runner:
 * the journal key is the Activity's idempotency key, a resume serves the finished calls without calling them again, and a call
 * cut in the middle is closed by the existing reconciler before it runs again, once.
 */
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { appendFileSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';

import { eseguiProgramma } from '../src/workflow/esegui-programma.mjs';
import { creaHostDelegato } from '../src/workflow/programma-host.mjs';
import { LIMITI_DEL_SERVER, apriRegistroDelProgramma, leggiRegistroDelProgramma } from '../src/workflow/programma-registro.mjs';
import { apriArchivioInSolaLettura, findProgramRun } from '../src/workflow/store.mjs';
import { WorkflowProgramError } from '../src/workflow/recinto.mjs';
import { rimuoviCartellaDiProva } from './aiuto/rimuovi-cartella-di-prova.mjs';

const WF = 'flusso-l1';
const CAPS = { maxUsd: 1, estimateUsd: 0.01, settleGraceMs: 50 };
const TRE = "export const meta = { name: 'tre', description: 'three in parallel', maxAgents: 10 }\n"
  + "return await parallel([() => agent('a', { label: 'A' }), () => agent('b'), () => agent('c', { phase: 'Verify' })])";

function rootFor(t) {
  const root = mkdtempSync(join(tmpdir(), 'talos-programma-l1-'));
  t.after(() => rimuoviCartellaDiProva(root));
  return root;
}

/**
 * A fake child machine with the onDelega shape: counts the children by task; `appeso` tasks never conclude (a killed process);
 * `delegaAppesa` tasks never get an answer from the delegation itself (the process dies before the child starts);
 * `rigettaSuStop` makes the wait for an appeso child reject when its signal stops, like a real host does; `esito` is what
 * esitoDelFiglio answers, and `chiesti` lists the children it was asked about.
 */
function figliFinti({ appesi = new Set(), delegaAppesa = new Set(), rifiutati = new Set(), rigettaSuStop = false, esito = 'interrotto', conclusi = new Map() } = {}) {
  const figli = [];
  const chiesti = [];
  const fermati = [];
  const conclusioni = new Map(conclusi);
  const delega = async (task, cartella, opzioni, extra) => {
    if (delegaAppesa.has(task)) return new Promise(() => {});
    if (rifiutati.has(task)) return { esito: 'rifiutato', motivo: 'no' };
    // Named by task, never by arrival: parallel calls each await the journal (a file read) before they reach delega, so
    // which one starts a child first is not fixed (intermittency of 16/12, reproduced with a 0-20 ms read jitter).
    const childId = `figlio-${task}-${figli.filter((f) => f.task === task).length + 1}`;
    figli.push({ task, cartella, opzioni, childId, extra });
    conclusioni.set(childId, appesi.has(task)
      ? null
      : Promise.resolve({ esito: 'succeeded', testo: `R(${task})`, costUsd: 0.001 }));
    return { esito: 'avviato', childId, riassunto: 'started' };
  };
  const attendiConclusione = (childId, { signal } = {}) => conclusioni.get(childId) ?? new Promise((_ok, ko) => {
    if (!rigettaSuStop || !signal) return;
    const ferma = () => ko(Object.assign(new Error('the child wait was stopped'), { code: 'ABORT_ERR' }));
    if (signal.aborted) ferma(); else signal.addEventListener('abort', ferma, { once: true });
  });
  const host = creaHostDelegato({
    delega,
    cartella: 'C:/progetto',
    // a cloud parent: these cases are about the record; an unknown parent model counts as local (cure A1 of 17/12)
    modelloDelPadre: 'openrouter:x/y',
    attendiConclusione,
    esitoDelFiglio: async (childId) => { chiesti.push(childId); return esito; },
    fermaFiglio: async (childId) => { fermati.push(childId); },
  });
  return { host, figli, chiesti, fermati, conta: (task) => figli.filter((f) => f.task === task).length };
}

const fileDel = (root, runId, workflowId = WF) => join(root, 'programmi', workflowId, `registro-${createHash('sha256').update(runId).digest('hex').slice(0, 40)}.jsonl`);
const bloccoDel = (root, runId, workflowId = WF) => fileDel(root, runId, workflowId).replace(/\.jsonl$/u, '.blocco');
const pausa = (ms) => new Promise((ok) => setTimeout(ok, ms));

/** Passo 2: the journal segment of the store run that holds a program run (one segment in these small runs). */
async function giornaleDel(root, runId, workflowId = WF) {
  const archivio = await apriArchivioInSolaLettura({ workflowDataRoot: root, resultLimits: LIMITI_DEL_SERVER });
  try {
    const storeRunId = await findProgramRun(archivio, { programId: workflowId, programRunId: runId });
    assert.ok(storeRunId, 'the program run is a run of the store');
    return join(archivio.root, 'runs', storeRunId, 'journal', '000001.jsonl');
  } finally { await archivio.close(); }
}

/** Polls the record of a run until `pronto(registro)` holds and returns it. After 20 s it fails loudly: a silent timeout
 *  turned a wait that never matched into a wrong answer further down (intermittency of 16/12). */
async function aspettaRegistro(root, runId, pronto) {
  const fine = Date.now() + 20_000;
  let r = null;
  while (Date.now() < fine) {
    r = await leggiRegistroDelProgramma({ workflowDataRoot: root, workflowId: WF, runId }).catch(() => null);
    if (r && pronto(r)) return r;
    await pausa(10);
  }
  throw new Error(`the record of ${runId} never reached the awaited state in 20 s: ${JSON.stringify(r && attivitaDi(r).map((a) => [a.state, a.childId]))}`);
}

/** Runs TRE in a first «process» with the given fake children, stops it once `pronto` holds, and returns the stopped outcome. */
async function primaCorsaFermata(root, runId, primo, pronto) {
  const stop = new AbortController();
  const corsa = eseguiProgramma({ source: TRE, workflowDataRoot: root, workflowId: WF, runId, host: primo.host, caps: CAPS, registro: true, signal: stop.signal });
  await aspettaRegistro(root, runId, pronto);
  stop.abort();
  return corsa;
}

const chiaveDiC = (registro) => attivitaDi(registro).find((a) => a.label === null && a.phase === 'Verify')?.idempotencyKey;

const attivitaDi = (registro) => registro.activities.filter((a) => a.activityKind === 'agent-session');

test('L1-a: parallel of 3 agent() gives 3 agent-session activities in a run of kind programma, and 3 children', async (t) => {
  const root = rootFor(t);
  const { host, figli } = figliFinti();
  const out = await eseguiProgramma({ source: TRE, workflowDataRoot: root, workflowId: WF, runId: 'r1', host, caps: CAPS, registro: true });
  assert.equal(out.outcome, 'ok', JSON.stringify(out.error));
  assert.deepEqual(out.value, ['R(a)', 'R(b)', 'R(c)']);
  assert.equal(figli.length, 3);
  assert.ok(figli.every((f) => f.opzioni.modalita === 'lettura' && f.cartella === 'C:/progetto'), 'children start read-only');
  const registro = await leggiRegistroDelProgramma({ workflowDataRoot: root, workflowId: WF, runId: 'r1' });
  assert.equal(registro.kind, 'programma');
  const attivita = attivitaDi(registro);
  assert.equal(attivita.length, 3);
  assert.ok(attivita.every((a) => a.state === 'completed'));
  assert.ok(attivita.every((a) => /^sha256:[0-9a-f]{64}$/u.test(a.idempotencyKey)), 'the journal key is the idempotency key');
  assert.equal(new Set(attivita.map((a) => a.idempotencyKey)).size, 3);
  assert.equal(new Set(attivita.map((a) => a.childId)).size, 3, 'each activity names its child');
});

test('L1-b: kill after 2 of 3 with the third in flight, then resume: 0 repeated calls, the third reconciled as uncertain and run once', async (t) => {
  const root = rootFor(t);
  const primo = figliFinti({ appesi: new Set(['c']) });
  const stop = new AbortController();
  const corsa = eseguiProgramma({ source: TRE, workflowDataRoot: root, workflowId: WF, runId: 'r2', host: primo.host, caps: CAPS, registro: true, signal: stop.signal });
  await aspettaRegistro(root, 'r2', (r) => attivitaDi(r).filter((a) => a.state === 'completed').length === 2 && primo.figli.length === 3);
  stop.abort(); // the process «dies»: the third call never answers, its Activity stays started
  const fermata = await corsa;
  assert.notEqual(fermata.outcome, 'ok');
  assert.equal(primo.figli.length, 3);
  // a new process: a fresh module (no shared in-flight map) and a fresh record read from disk
  const { eseguiProgramma: nuovo } = await import('../src/workflow/esegui-programma.mjs?processo-nuovo');
  const secondo = figliFinti();
  const out = await nuovo({ source: TRE, workflowDataRoot: root, workflowId: WF, runId: 'r2', host: secondo.host, caps: CAPS, registro: true });
  assert.equal(out.outcome, 'ok', JSON.stringify(out.error));
  assert.deepEqual(out.value, ['R(a)', 'R(b)', 'R(c)']);
  assert.equal(secondo.conta('a'), 0, 'finished call a is served, not repeated');
  assert.equal(secondo.conta('b'), 0, 'finished call b is served, not repeated');
  assert.equal(secondo.conta('c'), 1, 'the cut call runs once');
  assert.equal(out.usage.journal.replayed, 2);
  const registro = await leggiRegistroDelProgramma({ workflowDataRoot: root, workflowId: WF, runId: 'r2' });
  const attivita = attivitaDi(registro);
  const chiaveC = attivita.find((a) => a.label === null && a.phase === 'Verify')?.idempotencyKey;
  const diC = attivita.filter((a) => a.idempotencyKey === chiaveC);
  assert.equal(diC.length, 2, 'the cut attempt and the new one');
  assert.equal(diC[0].state, 'uncertain', 'a child that was started is reconciled as uncertain, never as done');
  assert.ok(registro.events.some((e) => e.type === 'activity_uncertain' && e.activityExecutionId === diC[0].activityExecutionId));
  assert.ok(registro.events.some((e) => e.type === 'activity_reconciled' && e.activityExecutionId === diC[0].activityExecutionId
    && e.payload.outcome === 'still_unknown'));
  assert.ok(registro.events.some((e) => e.type === 'program_call_retried' && e.payload.key === chiaveC && e.payload.reason === 'read_only_child_not_alive'));
  assert.equal(diC[1].state, 'completed');
  assert.notEqual(diC[1].nodeId, diC[0].nodeId, 'the retried call runs on a NEW node, the uncertain one stays as it was');
  const dichiarati = registro.events.filter((e) => e.type === 'program_call_declared' && e.payload.key === chiaveC).map((e) => e.nodeId);
  assert.equal(new Set(dichiarati).size, 2, 'two distinct nodes declared for the same call key');
  assert.equal(attivita.filter((a) => a.state === 'completed').length, 3);
});

test('L1-e: resume while the cut child may still be running: the call is refused as uncertain and no new child starts', async (t) => {
  const root = rootFor(t);
  const primo = figliFinti({ appesi: new Set(['c']) });
  const fermata = await primaCorsaFermata(root, 'r5', primo,
    (r) => attivitaDi(r).filter((a) => a.state === 'completed').length === 2 && attivitaDi(r).some((a) => a.childId === 'figlio-c-1'));
  assert.notEqual(fermata.outcome, 'ok');
  const { eseguiProgramma: nuovo } = await import('../src/workflow/esegui-programma.mjs?processo-nuovo-e');
  const secondo = figliFinti({ esito: 'in-corso' });
  // the same three calls in the same order (same journal keys); the third shows the error parallel() would turn into null
  const treConCodice = TRE.replace("() => agent('c', { phase: 'Verify' })", "() => agent('c', { phase: 'Verify' }).catch((e) => e.code)");
  assert.notEqual(treConCodice, TRE);
  const prenotazioni = [];
  const spend = { reserve: ({ estimateUsd }) => { prenotazioni.push(estimateUsd); return { estimateUsd }; }, settle() {} };
  const out = await nuovo({ source: treConCodice, workflowDataRoot: root, workflowId: WF, runId: 'r5', host: secondo.host, caps: CAPS, spend, registro: true });
  assert.equal(out.outcome, 'ok', JSON.stringify(out.error));
  assert.deepEqual(out.value, ['R(a)', 'R(b)', 'WORKFLOW_PROGRAM_CALL_UNCERTAIN'], 'the cut call is refused, the finished ones are served');
  assert.equal(prenotazioni.length, 0, 'a refused uncertain call reserves no spend (cure 7)');
  assert.deepEqual(secondo.chiesti, ['figlio-c-1'], 'the record asked about the cut child');
  assert.equal(secondo.conta('c'), 0, 'a child that may still run is never started twice');
  assert.equal(secondo.figli.length, 0);
  const registro = await leggiRegistroDelProgramma({ workflowDataRoot: root, workflowId: WF, runId: 'r5' });
  assert.ok(!registro.events.some((e) => e.type === 'program_call_retried'));
  assert.equal(attivitaDi(registro).filter((a) => a.idempotencyKey === chiaveDiC(registro)).length, 1);
});

test('L1-f: the process dies before the child starts: on resume the call runs again once, with no question about a child', async (t) => {
  const root = rootFor(t);
  const primo = figliFinti({ delegaAppesa: new Set(['c']) });
  await primaCorsaFermata(root, 'r6', primo,
    (r) => attivitaDi(r).filter((a) => a.state === 'completed').length === 2 && attivitaDi(r).some((a) => a.state === 'started'));
  assert.equal(primo.conta('c'), 0, 'the delegation never answered: no child was started');
  const { eseguiProgramma: nuovo } = await import('../src/workflow/esegui-programma.mjs?processo-nuovo-f');
  const secondo = figliFinti();
  const out = await nuovo({ source: TRE, workflowDataRoot: root, workflowId: WF, runId: 'r6', host: secondo.host, caps: CAPS, registro: true });
  assert.equal(out.outcome, 'ok', JSON.stringify(out.error));
  assert.deepEqual(out.value, ['R(a)', 'R(b)', 'R(c)']);
  assert.equal(secondo.conta('c'), 1, 'the call that never started a child runs once');
  assert.equal(secondo.conta('a') + secondo.conta('b'), 0);
  assert.deepEqual(secondo.chiesti, [], 'no child to ask about');
  const registro = await leggiRegistroDelProgramma({ workflowDataRoot: root, workflowId: WF, runId: 'r6' });
  const diC = attivitaDi(registro).filter((a) => a.idempotencyKey === chiaveDiC(registro));
  assert.equal(diC.length, 2);
  assert.equal(diC[0].childId, null);
  assert.ok(registro.events.some((e) => e.type === 'activity_reconciled' && e.activityExecutionId === diC[0].activityExecutionId
    && e.payload.outcome === 'proved_not_performed'));
  assert.equal(diC[1].state, 'completed');
});

test('L1-g: a host that rejects when the stop arrives leaves the cut call uncertain, never failed', async (t) => {
  const root = rootFor(t);
  const primo = figliFinti({ appesi: new Set(['c']), rigettaSuStop: true });
  const fermata = await primaCorsaFermata(root, 'r7', primo,
    (r) => attivitaDi(r).filter((a) => a.state === 'completed').length === 2 && attivitaDi(r).some((a) => a.childId === 'figlio-c-1'));
  assert.notEqual(fermata.outcome, 'ok');
  const registro = await aspettaRegistro(root, 'r7', (r) => attivitaDi(r).some((a) => a.childId === 'figlio-c-1' && a.state !== 'started'));
  const c = attivitaDi(registro).find((a) => a.childId === 'figlio-c-1');
  assert.equal(c.state, 'uncertain', 'a call stopped mid-way may have done its work: uncertain, not failed');
  assert.ok(!registro.events.some((e) => e.type === 'activity_failed'));
});

test('L1-c: modalita «modifica» is refused with a clear error (it arrives in L7), and no child starts', async (t) => {
  const { host, figli } = figliFinti();
  await assert.rejects(host.agent('scrivi', { modalita: 'modifica' }, {}), (e) => e.code === 'WORKFLOW_PROGRAM_WRITE_NOT_YET' && /L7|read/iu.test(e.message));
  await assert.rejects(host.agent('x', { modalita: 'boh' }, {}), (e) => e.code === 'WORKFLOW_PROGRAM_OPTION_INVALID');
  await assert.rejects(host.agent('x', { isolamento: 'worktree' }, {}), (e) => e.code === 'WORKFLOW_PROGRAM_OPTION_INVALID');
  assert.equal(figli.length, 0);
  const root = rootFor(t);
  const out = await eseguiProgramma({ source: "export const meta = { name: 'w', description: 'write', maxAgents: 2 }\nreturn await agent('s', { modalita: 'modifica' })", workflowDataRoot: root, workflowId: WF, runId: 'r3', host, caps: CAPS, registro: true });
  assert.notEqual(out.outcome, 'ok');
  assert.equal(figli.length, 0);
  // the options travel to the child machine with the delega_sottotask names
  const ok = await host.agent('y', { agente: 'revisore', schema: { type: 'object' }, sforzo: 'alto', modello: 'm1', modalita: 'lettura', label: 'L', phase: 'P' }, {});
  assert.equal(ok.value, 'R(y)');
  assert.deepEqual(figli[0].opzioni, { modalita: 'lettura', agente: 'revisore', formaRisultato: { type: 'object' }, sforzo: 'alto', modello: 'm1' });
});

test('L1-d: the old host signature still works, with no record written', async (t) => {
  const root = rootFor(t);
  const chiamate = [];
  const host = { agent: async (prompt) => { chiamate.push(prompt); return { value: `V(${prompt})`, costUsd: 0 }; } };
  const out = await eseguiProgramma({ source: TRE, workflowDataRoot: root, workflowId: WF, runId: 'r4', host, caps: CAPS });
  assert.equal(out.outcome, 'ok');
  assert.deepEqual(out.value, ['V(a)', 'V(b)', 'V(c)']);
  assert.equal(chiamate.length, 3);
  await assert.rejects(leggiRegistroDelProgramma({ workflowDataRoot: root, workflowId: WF, runId: 'r4' }), (e) => e.code === 'WORKFLOW_PROGRAM_RECORD_NOT_FOUND');
});

/* ---- Review cures of 16/12 (giro 3, passo 1): the two reviewer probes and one test per cure. ---- */

const UNO = "export const meta = { name: 'uno', description: 'one', maxAgents: 10 }\nreturn await agent('c')";

/** A host whose children never end until stopped (the reviewers' probe host): `esiti` answers esitoDelFiglio by child id. */
function figliCheRestano(nome, esiti = new Map()) {
  const lista = [];
  const fermati = [];
  const host = creaHostDelegato({
    cartella: 'C:/p',
    modelloDelPadre: 'openrouter:x/y',
    delega: async (task) => { const childId = `${nome}-${task}-${lista.length + 1}`; lista.push(childId); return { esito: 'avviato', childId }; },
    attendiConclusione: (_id, { signal } = {}) => new Promise((_ok, ko) => {
      const f = () => ko(new Error('stopped'));
      if (signal?.aborted) f(); else signal?.addEventListener('abort', f, { once: true });
    }),
    esitoDelFiglio: async (id) => esiti.get(id) ?? 'interrotto',
    fermaFiglio: async (id) => { fermati.push(id); },
  });
  return { host, lista, fermati };
}

let processi = 0;
/** Starts UNO in a fresh «process»; `ferma()` stops it once its child is written (or at once if it never starts one). */
async function corsaUno(root, runId, f) {
  const { eseguiProgramma: nuovo } = await import(`../src/workflow/esegui-programma.mjs?cura-${processi++}`);
  const stop = new AbortController();
  const corsa = nuovo({ source: UNO, workflowDataRoot: root, workflowId: WF, runId, host: f.host, caps: CAPS, registro: true, signal: stop.signal });
  corsa.catch(() => {});
  const pronto = async () => {
    const fine = Date.now() + 20_000;
    while (Date.now() < fine && f.lista.length === 0) {
      if (await Promise.race([corsa.then(() => true, () => true), pausa(10).then(() => false)])) return;
    }
    if (f.lista.length > 0) await aspettaRegistro(root, runId, (r) => attivitaDi(r).some((a) => a.childId === f.lista.at(-1)));
  };
  return { corsa, ferma: async () => { await pronto(); stop.abort(); return corsa; } };
}

test('L1-h (cure 1, probe rev1-A): a cut last line never glues to the next fact, and a live child is never started twice after it', async (t) => {
  const root = rootFor(t);
  const f1 = figliCheRestano('h1');
  await (await corsaUno(root, 'r', f1)).ferma();
  const giornale = await giornaleDel(root, 'r');
  const prima = readFileSync(giornale, 'utf8').split('\n').filter(Boolean).length;
  appendFileSync(giornale, '{"seq":99,"event":{"type":"activity_compl'); // the crash cut a write in the middle
  const f2 = figliCheRestano('h2');
  await (await corsaUno(root, 'r', f2)).ferma();
  assert.equal(f2.lista.length, 1, 'resume 2 starts one new child (the h1 child is not alive)');
  const testo = readFileSync(giornale, 'utf8');
  assert.ok(testo.endsWith('\n'));
  assert.ok(!testo.includes('activity_compl"'), 'the cut bytes never glue to the next fact');
  const righe = testo.split('\n').filter(Boolean);
  assert.ok(righe.every((r) => { try { JSON.parse(r); return true; } catch { return false; } }), 'every line of the record is a whole fact');
  assert.ok(righe.length > prima, 'resume 2 wrote after the cut');
  const registro = await leggiRegistroDelProgramma({ workflowDataRoot: root, workflowId: WF, runId: 'r' });
  assert.equal(registro.events.length, righe.length, 'every fact written after the cut is read back');
  const f3 = figliCheRestano('h3', new Map([[f2.lista[0], 'in-corso']]));
  await (await corsaUno(root, 'r', f3)).ferma();
  assert.equal(f3.lista.length, 0, 'the h2 child is still running: resume 3 starts no other child');
});

test('L1-i (cure 1): a broken line in the middle is skipped and written down once, the valid lines after it are kept', async (t) => {
  const root = rootFor(t);
  // passo 2: a run no longer writes this file; it is the passo-1 record file, kept readable, written here by its own deposit
  const vecchio = await apriRegistroDelProgramma({ workflowDataRoot: root, workflowId: WF, runId: 'ri' });
  for (const [index, lettera] of ['a', 'b', 'c'].entries()) {
    await vecchio.esegui({ key: `sha256:${lettera.repeat(64)}`, index, chiama: async () => ({ value: `R(${lettera})` }) });
  }
  await vecchio.chiudi();
  const righe = readFileSync(fileDel(root, 'ri'), 'utf8').split('\n');
  righe.splice(2, 0, '{"type":"rotta');
  writeFileSync(fileDel(root, 'ri'), righe.join('\n'));
  const letto = await leggiRegistroDelProgramma({ workflowDataRoot: root, workflowId: WF, runId: 'ri' });
  assert.deepEqual(letto.righeSaltate, [3]);
  assert.equal(attivitaDi(letto).filter((a) => a.state === 'completed').length, 3, 'the lines after the broken one still count');
  for (let giro = 0; giro < 2; giro += 1) {
    const r = await apriRegistroDelProgramma({ workflowDataRoot: root, workflowId: WF, runId: 'ri' });
    await r.chiudi();
  }
  const dopo = await leggiRegistroDelProgramma({ workflowDataRoot: root, workflowId: WF, runId: 'ri' });
  assert.deepEqual(dopo.events.filter((e) => e.type === 'program_record_line_skipped').map((e) => e.payload.line), [3], 'signalled once, never silent');
  // a whole last fact that only lost its newline is kept, and the next fact starts on its own line
  const testo = readFileSync(fileDel(root, 'ri'), 'utf8');
  writeFileSync(fileDel(root, 'ri'), testo.slice(0, -1));
  const r = await apriRegistroDelProgramma({ workflowDataRoot: root, workflowId: WF, runId: 'ri' });
  await r.esegui({ key: `sha256:${'d'.repeat(64)}`, index: 9, chiama: async () => ({ value: 1 }) });
  await r.chiudi();
  const finale = await leggiRegistroDelProgramma({ workflowDataRoot: root, workflowId: WF, runId: 'ri' });
  assert.deepEqual(finale.righeSaltate, [3]);
  assert.deepEqual(finale.events.slice(0, dopo.events.length), dopo.events, 'every fact before, the last one too, is kept');
  assert.deepEqual(finale.events.slice(dopo.events.length).map((e) => e.type),
    ['program_call_declared', 'activity_scheduled', 'activity_started', 'activity_completed', 'node_succeeded']);
  assert.ok(!finale.events.some((e) => e.type === 'program_record_tail_dropped'));
});

test('L1-j (cure 2, probe rev1-B): two concurrent resumes of the same run: one opens, the other is refused as busy, one child', async (t) => {
  const root = rootFor(t);
  await (await corsaUno(root, 'r', figliCheRestano('h1'))).ferma();
  const fa = figliCheRestano('ha');
  const fb = figliCheRestano('hb');
  const [a, b] = await Promise.all([corsaUno(root, 'r', fa), corsaUno(root, 'r', fb)]);
  const esiti = await Promise.allSettled([a.ferma(), b.ferma()]);
  assert.equal(fa.lista.length + fb.lista.length, 1, 'one call, one new child');
  const occupati = esiti.filter((e) => e.status === 'rejected' && e.reason?.code === 'WORKFLOW_PROGRAM_RUN_BUSY');
  assert.equal(occupati.length, 1, JSON.stringify(esiti.map((e) => e.reason?.code ?? e.value?.outcome)));
  // both ended: the lock is gone and the run opens again
  const r = await apriRegistroDelProgramma({ workflowDataRoot: root, workflowId: WF, runId: 'r' });
  await assert.rejects(apriRegistroDelProgramma({ workflowDataRoot: root, workflowId: WF, runId: 'r' }), (e) => e.code === 'WORKFLOW_PROGRAM_RUN_BUSY');
  await r.chiudi();
  await (await apriRegistroDelProgramma({ workflowDataRoot: root, workflowId: WF, runId: 'r' })).chiudi();
});

test('L1-k (cure 2): the lock of a dead process is taken over, a live one is not', async (t) => {
  const root = rootFor(t);
  const where = { workflowDataRoot: root, workflowId: WF, runId: 'rk' };
  mkdirSync(dirname(bloccoDel(root, 'rk')), { recursive: true });
  const morto = spawnSync(process.execPath, ['--version']).pid;
  for (const proprietario of [{ pid: morto, token: 'morto' }, { pid: process.pid, token: 'di-un-processo-di-prima' }]) {
    writeFileSync(bloccoDel(root, 'rk'), JSON.stringify({ ...proprietario, ora: new Date().toISOString() }));
    const r = await apriRegistroDelProgramma(where);
    assert.notEqual(JSON.parse(readFileSync(bloccoDel(root, 'rk'), 'utf8')).token, proprietario.token, 'the lock is ours now');
    await r.chiudi();
  }
  for (const testo of [JSON.stringify({ pid: process.ppid, token: 'vivo', ora: new Date().toISOString() }), '{"pid":']) {
    writeFileSync(bloccoDel(root, 'rk'), testo);
    await assert.rejects(apriRegistroDelProgramma(where), (e) => e.code === 'WORKFLOW_PROGRAM_RUN_BUSY');
    assert.equal(readFileSync(bloccoDel(root, 'rk'), 'utf8'), testo, 'a live (or just written) lock is left as it was');
  }
});

test('L1-l (cure 1+2, probe rev2 «PARTITO DI NUOVO»): a child alive after a stop is never started again, cut line or not', async (t) => {
  const KEY = `sha256:${'b'.repeat(64)}`;
  for (const conTaglio of [false, true]) {
    const where = { workflowDataRoot: rootFor(t), workflowId: 'w1', runId: 'r1' };
    const avviati = [];
    const r1 = await apriRegistroDelProgramma({ ...where, esitoDelFiglio: async () => 'in-corso' });
    let r1b = r1;
    if (conTaglio) {
      appendFileSync(fileDel(where.workflowDataRoot, 'r1', 'w1'), '{"type":"x');
      await r1.chiudi();
      r1b = await apriRegistroDelProgramma({ ...where, esitoDelFiglio: async () => 'in-corso' });
    }
    const ac = new AbortController();
    await assert.rejects(r1b.esegui({ key: KEY, index: 0, signal: ac.signal, chiama: async ({ signal, registraFiglio }) => {
      avviati.push(1);
      await registraFiglio('figlio-vivo');
      setTimeout(() => ac.abort(), 5);
      await new Promise((_ok, ko) => signal.addEventListener('abort', () => ko(Object.assign(new Error('stop'), { name: 'AbortError' }))));
    } }), { name: 'AbortError', message: 'stop' });
    await r1b.chiudi();
    const r2 = await apriRegistroDelProgramma({ ...where, esitoDelFiglio: async () => 'in-corso' });
    let secondo = 'rifiutato';
    try { await r2.esegui({ key: KEY, index: 0, chiama: async () => { secondo = 'PARTITO DI NUOVO'; return 1; } }); } catch (e) { secondo = `rifiutato ${e.code}`; }
    await r2.chiudi();
    assert.equal(secondo, 'rifiutato WORKFLOW_PROGRAM_CALL_UNCERTAIN', `cut=${conTaglio}`);
    assert.equal(avviati.length, 1);
  }
});

test('L1-m (cure 3): a cut call whose child ended well takes the child answer: 0 repeated calls, proved completed', async (t) => {
  const root = rootFor(t);
  const primo = figliFinti({ appesi: new Set(['c']) });
  const fermata = await primaCorsaFermata(root, 'rm', primo,
    (r) => attivitaDi(r).filter((a) => a.state === 'completed').length === 2 && attivitaDi(r).some((a) => a.childId === 'figlio-c-1'));
  assert.notEqual(fermata.outcome, 'ok');
  const { eseguiProgramma: nuovo } = await import('../src/workflow/esegui-programma.mjs?processo-nuovo-m');
  const secondo = figliFinti({ esito: 'succeeded', conclusi: new Map([['figlio-c-1', Promise.resolve({ esito: 'succeeded', testo: 'R(c) dal figlio', costUsd: 0.002 })]]) });
  const out = await nuovo({ source: TRE, workflowDataRoot: root, workflowId: WF, runId: 'rm', host: secondo.host, caps: CAPS, registro: true });
  assert.equal(out.outcome, 'ok', JSON.stringify(out.error));
  assert.deepEqual(out.value, ['R(a)', 'R(b)', 'R(c) dal figlio']);
  assert.equal(secondo.figli.length, 0, 'nothing runs again');
  const registro = await leggiRegistroDelProgramma({ workflowDataRoot: root, workflowId: WF, runId: 'rm' });
  const diC = attivitaDi(registro).filter((a) => a.idempotencyKey === chiaveDiC(registro));
  assert.equal(diC.length, 1);
  assert.ok(registro.events.some((e) => e.type === 'activity_reconciled' && e.payload.outcome === 'proved_completed' && e.activityExecutionId === diC[0].activityExecutionId));
  assert.ok(registro.events.some((e) => e.type === 'program_call_adopted' && e.nodeId === diC[0].nodeId && e.payload.childId === 'figlio-c-1'));
  assert.ok(!registro.events.some((e) => e.type === 'program_call_retried'));
  // the adopted answer is in the journal: the next run serves all three
  const terzo = figliFinti();
  const ancora = await eseguiProgramma({ source: TRE, workflowDataRoot: root, workflowId: WF, runId: 'rm-2', host: terzo.host, caps: CAPS, registro: true });
  assert.deepEqual(ancora.value, ['R(a)', 'R(b)', 'R(c) dal figlio']);
  assert.equal(ancora.usage.journal.replayed, 3);
  // a child that ended failed lets the call run again, once
  const root2 = rootFor(t);
  await primaCorsaFermata(root2, 'rm', figliFinti({ appesi: new Set(['c']) }),
    (r) => attivitaDi(r).some((a) => a.childId === 'figlio-c-1'));
  const quarto = figliFinti({ esito: 'fallito' });
  const dopo = await eseguiProgramma({ source: TRE, workflowDataRoot: root2, workflowId: WF, runId: 'rm', host: quarto.host, caps: CAPS, registro: true });
  assert.equal(dopo.outcome, 'ok', JSON.stringify(dopo.error));
  assert.equal(quarto.conta('c'), 1);
});

test('L1-n (cure 4): the stop and an error that ends the run reach the child, a stopped run starts no child, delega gets the signal', async (t) => {
  const root = rootFor(t);
  const primo = figliFinti({ appesi: new Set(['c']) });
  // a and b ended first: only c is running when the stop arrives, whatever order the three calls started in
  await primaCorsaFermata(root, 'rn', primo,
    (r) => attivitaDi(r).filter((a) => a.state === 'completed').length === 2 && attivitaDi(r).some((a) => a.childId === 'figlio-c-1'));
  assert.deepEqual(primo.fermati, ['figlio-c-1'], 'the stop stops the child that was running');
  assert.ok(primo.figli.every((f) => f.extra?.signal instanceof AbortSignal), 'the delegation gets the signal');
  const secondo = figliFinti({ appesi: new Set(['c']), rifiutati: new Set(['z']) });
  const tutti = "export const meta = { name: 'pa', description: 'all', maxAgents: 10 }\nreturn await Promise.all([agent('c'), agent('z')])";
  const out = await eseguiProgramma({ source: tutti, workflowDataRoot: root, workflowId: WF, runId: 'rn-2', host: secondo.host, caps: CAPS, registro: true });
  assert.notEqual(out.outcome, 'ok');
  const diC = () => secondo.figli.filter((f) => f.task === 'c').map((f) => f.childId);
  for (const fine = Date.now() + 20_000; Date.now() < fine && secondo.fermati.length < diC().length;) await pausa(10);
  assert.deepEqual(secondo.fermati, diC(), 'the error ended the run and stopped the child');
  const terzo = figliFinti();
  await assert.rejects(terzo.host.agent('x', {}, { signal: AbortSignal.abort() }), (e) => e.code === 'WORKFLOW_PROGRAM_STOPPED');
  assert.equal(terzo.figli.length, 0);
});

test('L1-o (cure 5): a child started but not written stays uncertain with its id, is stopped, and is never run blind again', async (t) => {
  const { host, fermati } = figliFinti({ appesi: new Set(['x']) });
  await assert.rejects(host.agent('x', {}, { registraFiglio: async () => { throw new Error('disk full'); } }),
    (e) => e.code === 'WORKFLOW_PROGRAM_CHILD_NOT_RECORDED' && e.childId === 'figlio-x-1' && e.fermatoDavvero === true);
  assert.deepEqual(fermati, ['figlio-x-1']);
  const where = { workflowDataRoot: rootFor(t), workflowId: WF, runId: 'ro' };
  const KEY = `sha256:${'e'.repeat(64)}`;
  const nonScritto = Object.assign(new WorkflowProgramError('WORKFLOW_PROGRAM_CHILD_NOT_RECORDED', 'not recorded'), { childId: 'figlio-x-1' });
  const r = await apriRegistroDelProgramma(where);
  await assert.rejects(r.esegui({ key: KEY, index: 0, chiama: async () => { throw nonScritto; } }), (e) => e === nonScritto);
  const [a] = r.vista().activities;
  assert.equal(a.state, 'uncertain', 'never failed');
  assert.equal(a.childId, 'figlio-x-1');
  assert.ok(!r.vista().events.some((e) => e.type === 'activity_failed'));
  await r.chiudi();
  const vivo = await apriRegistroDelProgramma({ ...where, esitoDelFiglio: async () => 'in-corso' });
  await assert.rejects(vivo.esegui({ key: KEY, index: 0, chiama: async () => ({ value: 1 }) }), (e) => e.code === 'WORKFLOW_PROGRAM_CALL_UNCERTAIN');
  await vivo.chiudi();
  const morto = await apriRegistroDelProgramma({ ...where, esitoDelFiglio: async () => 'interrotto' });
  assert.deepEqual(await morto.esegui({ key: KEY, index: 0, chiama: async () => ({ value: 2 }) }), { value: 2 });
  await morto.chiudi();
});

test('L1-p (cure 4): the record adapter cancel stops the child through the host', async (t) => {
  const where = { workflowDataRoot: rootFor(t), workflowId: WF, runId: 'rp' };
  const fermati = [];
  const r = await apriRegistroDelProgramma({ ...where, fermaFiglio: async (id) => { fermati.push(id); return true; } });
  const nonScritto = Object.assign(new WorkflowProgramError('WORKFLOW_PROGRAM_CHILD_NOT_RECORDED', 'x'), { childId: 'figlio-p' });
  await assert.rejects(r.esegui({ key: `sha256:${'f'.repeat(64)}`, index: 0, chiama: async () => { throw nonScritto; } }),
    { code: 'WORKFLOW_PROGRAM_CHILD_NOT_RECORDED', childId: 'figlio-p' });
  const { activityExecutionId } = r.vista().activities[0];
  assert.deepEqual(await r.adattatore.cancel({ activityExecutionId }), { outcome: 'cancelled', evidenceResultIds: [] });
  assert.deepEqual(fermati, ['figlio-p']);
  await r.chiudi();
  const senza = await apriRegistroDelProgramma(where);
  assert.equal((await senza.adattatore.cancel({ activityExecutionId })).outcome, 'unknown');
  await senza.chiudi();
});

test('L1-q (cure 6): a workflow id outside the journal rule, or a relative root, never becomes a path', async (t) => {
  const root = rootFor(t);
  for (const workflowId of ['../fuori', 'Maiuscolo', 'con', 'finisce.', '', 'a/b']) {
    await assert.rejects(apriRegistroDelProgramma({ workflowDataRoot: root, workflowId, runId: 'r' }), (e) => e.code === 'WORKFLOW_PROGRAM_RECORD_INVALID', workflowId);
    await assert.rejects(leggiRegistroDelProgramma({ workflowDataRoot: root, workflowId, runId: 'r' }), (e) => e.code === 'WORKFLOW_PROGRAM_RECORD_INVALID', workflowId);
  }
  await assert.rejects(apriRegistroDelProgramma({ workflowDataRoot: 'relativa', workflowId: WF, runId: 'r' }), (e) => e.code === 'WORKFLOW_PROGRAM_RECORD_INVALID');
});

test('L1-r (cure 7): invalid options reserve no spend, and only registro === true writes a record', async (t) => {
  const root = rootFor(t);
  const { host, figli } = figliFinti();
  const prenotazioni = [];
  const spend = { reserve: ({ estimateUsd }) => { prenotazioni.push(estimateUsd); return { estimateUsd }; }, settle() {} };
  const out = await eseguiProgramma({ source: "export const meta = { name: 'o', description: 'bad', maxAgents: 2 }\nreturn await agent('s', { modalita: 'boh' })", workflowDataRoot: root, workflowId: WF, runId: 'rr', host, caps: CAPS, spend, registro: true });
  assert.notEqual(out.outcome, 'ok');
  assert.equal(prenotazioni.length, 0, 'refused before any spend');
  assert.equal(figli.length, 0);
  const si = await eseguiProgramma({ source: TRE, workflowDataRoot: root, workflowId: WF, runId: 'rr-2', host, caps: CAPS, registro: 'yes' });
  assert.equal(si.outcome, 'ok');
  await assert.rejects(leggiRegistroDelProgramma({ workflowDataRoot: root, workflowId: WF, runId: 'rr-2' }), (e) => e.code === 'WORKFLOW_PROGRAM_RECORD_NOT_FOUND');
});
