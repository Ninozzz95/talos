/*
 * G1 flows, lot L1: cures of the judge's verification of the whole lot (17/12/2026, GIALLO).
 *   C1  after one agent() call that failed or was refused, the next calls of the same program go on: a failed child is an
 *       outcome of the program, never a corruption of its record (probes s-fallito F1/F2, s-corrupt C1/C2).
 *   A1  owner decision 3: «local» is decided on the RESOLVED model, never only on what the program declared (probe s-tetto T1-T4).
 *   A2  the local turn is released only once the stopped child is really still (probe s-tetto T7).
 *   B1  a live holder keeps its lock however old its mtime: pid + process start, never time alone (probe s-blocco B1).
 *   V7  EPERM from the liveness signal means alive (nodejs.org/api/process.html, process.kill: signal 0 tests existence).
 */
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import test from 'node:test';

import { eModelloLocale, nomeDelModelloChiesto } from '../src/kernel/chiamata-nel-testo.mjs';
import { createSessionRegistry } from '../src/session-registry.mjs';
import { attendiScritture } from '../src/session-store.mjs';
import { eseguiProgramma } from '../src/workflow/esegui-programma.mjs';
import { creaHostDelegato } from '../src/workflow/programma-host.mjs';
import { LIMITI_DEL_SERVER, depositoSuFile } from '../src/workflow/programma-registro.mjs';
import { createWorkflowStore, findProgramRun, readEvents } from '../src/workflow/store.mjs';
import { rimuoviCartellaDiProva } from './aiuto/rimuovi-cartella-di-prova.mjs';

const WF = 'flusso-lotto';
const CAPS = { maxUsd: 1, estimateUsd: 0.01, settleGraceMs: 50 };
const META = "export const meta = { name: 'p', description: 'p', maxAgents: 20 }\n";
const pausa = (ms) => new Promise((ok) => setTimeout(ok, ms));

function rootFor(t) {
  const root = mkdtempSync(join(tmpdir(), 'talos-programma-lotto-'));
  t.after(() => rimuoviCartellaDiProva(root));
  return root;
}

const corri = (root, runId, host, corpo) => eseguiProgramma({
  source: META + corpo, workflowDataRoot: root, workflowId: WF, runId, host, caps: CAPS, registro: true,
});

async function tipiDelGiro(root, runId) {
  const store = await createWorkflowStore({ workflowDataRoot: root, resultLimits: LIMITI_DEL_SERVER });
  try {
    const storeRunId = await findProgramRun(store, { programId: WF, programRunId: runId });
    return (await readEvents(store, { runId: storeRunId })).map((e) => e.type);
  } finally { await store.close(); }
}

const conUnFiglioCattivo = () => creaHostDelegato({
  delega: async (task) => ({ esito: 'avviato', childId: `c-${task}` }), cartella: 'C:/p', modelloDelPadre: 'openrouter:x/y',
  attendiConclusione: async (id) => (id === 'c-cattivo' ? { esito: 'failed' } : { esito: 'succeeded', testo: `ok:${id}` }),
});

// ---------------------------------------------------------------- C1

test('C1: a failed child, then another call: the second call runs and the run ends well (probe s-fallito F1)', async (t) => {
  const root = rootFor(t);
  const out = await corri(root, 'c1-f1', conUnFiglioCattivo(), "const r=[]; for (const p of ['cattivo','buono']) { try { r.push(await agent(p)); } catch (e) { r.push(e.code); } } return r;");
  assert.equal(out.outcome, 'ok', JSON.stringify(out.error));
  assert.deepEqual(out.value, ['WORKFLOW_PROGRAM_CHILD_FAILED', 'ok:c-buono']);
  const tipi = await tipiDelGiro(root, 'c1-f1');
  assert.ok(tipi.includes('node_failed'), 'the failed call stays in the journal');
  assert.equal(tipi.at(-1), 'run_succeeded', `the run ends well: ${tipi.slice(-4).join(',')}`);
});

test('C1: parallel with a failed child, then another call (probe s-fallito F2)', async (t) => {
  const root = rootFor(t);
  const out = await corri(root, 'c1-f2', conUnFiglioCattivo(), "const a = await parallel([() => agent('cattivo'), () => agent('uno')]); let b; try { b = await agent('due'); } catch (e) { b = e.code; } return [a, b];");
  assert.equal(out.outcome, 'ok', JSON.stringify(out.error));
  assert.deepEqual(out.value, [[null, 'ok:c-uno'], 'ok:c-due']);
  assert.equal((await tipiDelGiro(root, 'c1-f2')).at(-1), 'run_succeeded');
});

test('C1: a refused call, then another or the same again: each goes on (probe s-corrupt C1/C2)', async (t) => {
  const root = rootFor(t);
  for (const [runId, chiamate] of [['c1-c1', "['a','b']"], ['c1-c2', "['a','a']"]]) {
    const host = creaHostDelegato({ delega: async () => ({ esito: 'rifiutato', codice: 'X_HOST', motivo: 'no' }),
      attendiConclusione: async () => ({ esito: 'succeeded' }), cartella: 'C:/p', modelloDelPadre: 'openrouter:x/y' });
    const out = await corri(root, runId, host, `const r=[]; for (const p of ${chiamate}) { try { r.push(await agent(p, {})); } catch (e) { r.push(e.code); } } return r;`);
    assert.equal(out.outcome, 'ok', JSON.stringify(out.error));
    assert.deepEqual(out.value, ['X_HOST', 'X_HOST'], runId);
  }
});

test('C1: a failed child that the program does not catch still fails the program, not the record', async (t) => {
  const root = rootFor(t);
  const out = await corri(root, 'c1-giu', conUnFiglioCattivo(), "await agent('cattivo'); return 1;");
  assert.equal(out.outcome, 'error');
  assert.equal(out.error?.code, 'WORKFLOW_PROGRAM_CHILD_FAILED', JSON.stringify(out.error));
  void pausa;
});

// ---------------------------------------------------------------- A1

/** A fake child machine that measures the children in flight; `risolto(task, opzioni)` plays onDelega's model resolution. */
function misurati({ modelloDelPadre, durata = 40, fermaRitardo = 0, risolto, ritardoDelega = 0, fermaFallisce = false } = {}) {
  const stato = { inVolo: 0, picco: 0, vivi: new Set(), ordine: [] };
  const delega = async (task, _cartella, opzioni, ctxDelega = {}) => {
    if (ritardoDelega) await pausa(ritardoDelega);
    if (risolto) await ctxDelega.modelloRisolto(risolto(task, opzioni));
    stato.inVolo += 1;
    stato.picco = Math.max(stato.picco, stato.inVolo);
    stato.ordine.push(task);
    const childId = `f-${task}-${stato.ordine.length}`;
    stato.vivi.add(childId);
    return { esito: 'avviato', childId };
  };
  const finito = (id) => { if (stato.vivi.delete(id)) stato.inVolo -= 1; };
  const attendiConclusione = async (id) => { await pausa(durata); finito(id); return { esito: 'succeeded', testo: 'ok' }; };
  const fermaFiglio = async (id) => {
    await pausa(fermaRitardo);
    if (fermaFallisce) throw new Error('the stop did not reach the child');
    finito(id);
  };
  const host = creaHostDelegato({ delega, attendiConclusione, fermaFiglio, cartella: 'C:/p', ...(modelloDelPadre !== undefined ? { modelloDelPadre } : {}) });
  return { host, stato };
}
const cinque = (opzioni) => `return await parallel([1, 2, 3, 4, 5].map((i) => () => agent('l' + i, ${opzioni})))`;

test('A1: one local child at a time in all four ways a program can ask for one (probe s-tetto T1-T4)', async (t) => {
  const root = rootFor(t);
  const casi = [
    ['t1', "{ modello: 'local:qwen3-4b-q4' }", { modelloDelPadre: 'anthropic:claude' }],
    ['t2', "{ agente: 'local:qwen3-4b-q4' }", { modelloDelPadre: 'anthropic:claude' }],
    ['t3', "{ agente: 'revisore-locale' }", { modelloDelPadre: 'anthropic:claude' }],
    ['t4', '{}', {}],
  ];
  const picchi = {};
  for (const [runId, opzioni, quale] of casi) {
    const { host, stato } = misurati(quale);
    const out = await corri(root, runId, host, cinque(opzioni));
    assert.equal(out.outcome, 'ok', `${runId}: ${JSON.stringify(out.error)}`);
    assert.equal(stato.ordine.length, 5, runId);
    picchi[runId] = stato.picco;
  }
  assert.deepEqual(picchi, { t1: 1, t2: 1, t3: 1, t4: 1 });
});

test('A1: the delegation decides on the resolved model: an agent resolved to a cloud model runs together, a declared cloud model resolved to a local one waits', async () => {
  // what onDelega knows and the program does not: the catalog agent or profile behind «agente», the model behind no model
  const cloudDavvero = misurati({ modelloDelPadre: 'anthropic:claude', risolto: () => 'openrouter:x/y' });
  await Promise.all(['a', 'b', 'c'].map((x) => cloudDavvero.host.agent(x, { agente: 'revisore' })));
  assert.equal(cloudDavvero.stato.picco, 3, 'an agent resolved to a cloud model keeps the program cap');
  const localeDavvero = misurati({ modelloDelPadre: 'anthropic:claude', risolto: () => 'local:qwen3-4b-q4' });
  await Promise.all(['a', 'b', 'c'].map((x) => localeDavvero.host.agent(x, { modello: 'openrouter:x/y' })));
  assert.equal(localeDavvero.stato.picco, 1, 'a model resolved to a local one takes the turn even if the program said cloud');
  // null = the parent model: local parent, one at a time; cloud parent, together
  const padreLocale = misurati({ modelloDelPadre: () => 'local:qwen3-4b-q4', risolto: () => null });
  await Promise.all(['a', 'b', 'c'].map((x) => padreLocale.host.agent(x, { agente: 'revisore' })));
  assert.equal(padreLocale.stato.picco, 1);
  const padreCloud = misurati({ modelloDelPadre: 'openrouter:x/y', risolto: () => null });
  await Promise.all(['a', 'b', 'c'].map((x) => padreCloud.host.agent(x, { agente: 'revisore' })));
  assert.equal(padreCloud.stato.picco, 3);
});

test('A1: a call that waits for the local turn at the resolution and is stopped starts no child and leaves the queue', async () => {
  const { host, stato } = misurati({ modelloDelPadre: 'openrouter:x/y', durata: 60, risolto: () => 'local:a' });
  const ctrl = new AbortController();
  const primo = host.agent('p', { modello: 'openrouter:x/y' });
  const fermata = host.agent('f', { modello: 'openrouter:x/y' }, { signal: ctrl.signal });
  const terzo = host.agent('t', { modello: 'openrouter:x/y' });
  await pausa(10);
  ctrl.abort();
  await assert.rejects(fermata, (e) => e.code === 'WORKFLOW_PROGRAM_STOPPED');
  await primo; await terzo;
  assert.deepEqual(stato.ordine, ['p', 't']);
  assert.equal(stato.picco, 1);
});

const CON_TEMPO = { timeout: 30_000 };
/** A real session registry with a fake runtime (the same shape as c2b-coordinazione-registro): only onDelega is used here. */
async function scenaDelRegistro(t, extra) {
  const cartellaStore = mkdtempSync(join(tmpdir(), 'talos-l1-a1-reg-'));
  const runs = [];
  const avviaSessioneFn = (input) => {
    runs.push(input);
    input.onEvento({ type: 'RunStarted', threadId: `t${runs.length}`, runId: `r${runs.length}` });
    return new Promise(() => {});
  };
  const registry = createSessionRegistry({ cartellaStore, avviaSessioneFn,
    preparaEsecuzioneFn: () => ({ cartella: '/tmp/x', comandoProva: 'npm test', task: { id: 'task', consegna: 'delega' } }),
    modello: 'm', chiave: 'k', cartellaEsisteFn: () => true, ...extra });
  t.after(async () => {
    await registry.chiudi?.();
    try { await attendiScritture({ cartellaStore }); } catch { /* cleaned anyway */ }
    rimuoviCartellaDiProva(cartellaStore);
  });
  const { sessionId } = registry.avvia('task', { permessiScelto: 'Workspace write', modalitaOperativaScelta: 'normale' });
  return { registry, sessionId, input: runs[0] };
}

/* L1 A1 (review 17/12, MEDIO): the server trims the name it checks and runs (verificaModelloChiesto), so a name with spaces or tabs
   around a local model is a local child; the host reads it through the same normalisation and gives it the one local turn */
test('A1: a local model name with spaces or tabs around it takes the one local turn, never two at once', async (t) => {
  const root = rootFor(t);
  const casi = [
    ['s1', "{ modello: ' local:q ' }"],
    ['s2', "{ modello: 'local:q' }"],
    ['s3', "{ modello: '\\tlocal:q\\t' }"],
  ];
  const picchi = {};
  for (const [runId, opzioni] of casi) {
    const { host, stato } = misurati({ modelloDelPadre: 'anthropic:claude' });
    const out = await corri(root, runId, host, cinque(opzioni));
    assert.equal(out.outcome, 'ok', `${runId}: ${JSON.stringify(out.error)}`);
    assert.equal(stato.ordine.length, 5, runId);
    picchi[runId] = stato.picco;
  }
  assert.deepEqual(picchi, { s1: 1, s2: 1, s3: 1 });
  // the spaced name and the plain one wait for each other: the local turn is one for both spellings
  const misti = misurati({ modelloDelPadre: 'anthropic:claude' });
  await Promise.all([' local:q ', 'local:q', '\tlocal:q', 'local:q '].map((m, i) => misti.host.agent(`m${i}`, { modello: m })));
  assert.equal(misti.stato.picco, 1);
  // the same at the resolution: a delegation that reports the name with a space still takes the turn
  const risolto = misurati({ modelloDelPadre: 'anthropic:claude', risolto: () => ' local:q' });
  await Promise.all(['a', 'b', 'c'].map((x) => risolto.host.agent(x, { agente: 'revisore' })));
  assert.equal(risolto.stato.picco, 1);
});

test('A1: the server runs the trimmed name it checks, the same name the host calls local', CON_TEMPO, async (t) => {
  const disponibili = ['local:q', 'z-ai/glm-5.3-flash'];
  const { registry, sessionId, input } = await scenaDelRegistro(t, { coordinazione: true, modelliDisponibiliFn: async () => disponibili });
  const nomi = [' local:q ', '\tlocal:q', 'local:q'];
  for (const nome of nomi) {
    const esito = await input.onDelega('figlia', '/tmp/x', { modello: nome });
    assert.equal(esito?.esito, 'avviato', JSON.stringify(esito));
    assert.equal(nomeDelModelloChiesto(nome), 'local:q');
    assert.equal(eModelloLocale(nomeDelModelloChiesto(nome)), true);
  }
  const figlie = registry.elenca().filter((s) => s.padreId === sessionId).map((s) => s.modello);
  assert.deepEqual(figlie, ['local:q', 'local:q', 'local:q'], 'each child runs the trimmed name');
  assert.equal(nomeDelModelloChiesto('LOCAL:q'), 'LOCAL:q', 'no case folding: the server does not fold case either');
});

// S-A2f from the review of 17/12 (mutant M12): the abort check in modelloRisolto
test('A2: stopped before the delegation resolves its model, the late resolution takes no turn and starts no child', async () => {
  const { host, stato } = misurati({ modelloDelPadre: 'openrouter:x/y', risolto: () => 'local:q', ritardoDelega: 120 });
  const ctrl = new AbortController();
  const a = host.agent('a', { modello: 'openrouter:x/y' }, { signal: ctrl.signal });
  await pausa(20);
  ctrl.abort();
  await assert.rejects(a, (e) => e.code === 'WORKFLOW_PROGRAM_STOPPED');
  await pausa(200);
  assert.deepEqual(stato.ordine, [], 'a child started after the stop');
  const dopo = misurati({ modelloDelPadre: 'local:q', durata: 10 });
  await Promise.race([
    dopo.host.agent('z', {}),
    pausa(1000).then(() => { throw new Error('the local turn leaked to a resolution after the stop'); }),
  ]);
  assert.deepEqual(dopo.stato.ordine, ['z']);
});

// ---------------------------------------------------------------- A2

/** Waits until `fatto()` holds (a short poll: the fake machine has no events to listen to). */
async function finché(fatto, ms = 5000) {
  const fine = Date.now() + ms;
  while (!fatto()) { if (Date.now() > fine) throw new Error('timed out'); await pausa(10); }
}

test('A2: a stopped call answers at once, but the local turn passes on only once its child is really still (probe s-tetto T7)', async () => {
  const { host, stato } = misurati({ modelloDelPadre: 'local:a', durata: 2_500, fermaRitardo: 1_200 });
  const ctrl = new AbortController();
  const a = host.agent('a', {}, { signal: ctrl.signal });
  await finché(() => stato.inVolo >= 1);
  const b = host.agent('b', {});
  await pausa(20);
  const t0 = Date.now();
  ctrl.abort();
  await assert.rejects(a, (e) => e.code === 'WORKFLOW_PROGRAM_STOPPED');
  assert.ok(Date.now() - t0 < 1_000, 'the stop does not wait for the child to be still');
  await b;
  assert.deepEqual(stato.ordine, ['a', 'b']);
  assert.equal(stato.picco, 1, 'b started while the stopped child was still running');
});

test('A2: a child the delegation starts after the stop holds the turn until it is stopped', async () => {
  const { host, stato } = misurati({ modelloDelPadre: 'local:a', durata: 200, fermaRitardo: 300, ritardoDelega: 150 });
  const ctrl = new AbortController();
  const a = host.agent('a', {}, { signal: ctrl.signal });
  const b = host.agent('b', {});
  await pausa(30);
  ctrl.abort();
  await assert.rejects(a, (e) => e.code === 'WORKFLOW_PROGRAM_STOPPED');
  await b;
  assert.deepEqual(stato.ordine, ['a', 'b']);
  assert.equal(stato.picco, 1);
});

test('A2: when the stop does not reach the child, the turn waits for the child to end', async () => {
  const { host, stato } = misurati({ modelloDelPadre: 'local:a', durata: 400, fermaFallisce: true });
  const ctrl = new AbortController();
  const a = host.agent('a', {}, { signal: ctrl.signal });
  await finché(() => stato.inVolo >= 1);
  const b = host.agent('b', {});
  ctrl.abort();
  await assert.rejects(a, (e) => e.code === 'WORKFLOW_PROGRAM_STOPPED');
  await b;
  assert.equal(stato.picco, 1);
});

test('A2: a cloud call that is stopped holds no turn: the next local call starts at once', async () => {
  const { host, stato } = misurati({ modelloDelPadre: 'openrouter:x/y', durata: 300, fermaRitardo: 300 });
  const ctrl = new AbortController();
  const a = host.agent('a', {}, { signal: ctrl.signal });
  await finché(() => stato.inVolo >= 1);
  ctrl.abort();
  await assert.rejects(a, (e) => e.code === 'WORKFLOW_PROGRAM_STOPPED');
  const t0 = Date.now();
  await host.agent('b', { modello: 'local:a' });
  assert.ok(Date.now() - t0 < 1000);
  assert.equal(stato.ordine.at(-1), 'b');
});

// ---------------------------------------------------------------- B1, V7

const bloccoDel = (root, runId) => join(root, 'programmi', WF, `registro-${createHash('sha256').update(runId).digest('hex').slice(0, 40)}.blocco`);
const occupato = (e) => e.code === 'WORKFLOW_PROGRAM_RUN_BUSY';

function scriviBlocco(root, runId, proprietario, etaMs) {
  const blocco = bloccoDel(root, runId);
  mkdirSync(dirname(blocco), { recursive: true });
  writeFileSync(blocco, JSON.stringify(proprietario));
  const quando = new Date(Date.now() - etaMs);
  utimesSync(blocco, quando, quando);
  return blocco;
}

/** Another live process that holds the record of `runId` open (and beats on its lock) until the test ends. */
async function unAltroTitolare(t, root, runId) {
  const modulo = pathToFileURL(join(import.meta.dirname, '..', 'src', 'workflow', 'programma-registro.mjs')).href;
  const figlio = spawn(process.execPath, ['--input-type=module'], { stdio: ['pipe', 'pipe', 'inherit'] });
  t.after(() => { figlio.kill(); });
  figlio.stdin.end(`import { depositoSuFile } from ${JSON.stringify(modulo)};
const d = depositoSuFile(${JSON.stringify({ workflowDataRoot: root, workflowId: WF, runId })});
await d.apri(); process.stdout.write('APERTO\\n'); setInterval(() => {}, 1000);`);
  await new Promise((ok, ko) => {
    figlio.stdout.on('data', (b) => { if (String(b).includes('APERTO')) ok(); });
    figlio.on('exit', (code) => ko(new Error(`the holder exited (${code})`)));
  });
  return figlio;
}

test('B1: a live holder in another process keeps its lock however old its beat looks (probe s-blocco B1)', async (t) => {
  const root = rootFor(t);
  const figlio = await unAltroTitolare(t, root, 'b1');
  const blocco = bloccoDel(root, 'b1');
  const prima = readFileSync(blocco, 'utf8');
  assert.equal(JSON.parse(prima).pid, figlio.pid);
  const vecchio = new Date(Date.now() - 120_000);
  utimesSync(blocco, vecchio, vecchio); // a suspended or loaded holder that missed its beats
  await assert.rejects(depositoSuFile({ workflowDataRoot: root, workflowId: WF, runId: 'b1' }).apri(), occupato);
  assert.equal(readFileSync(blocco, 'utf8'), prima, 'the lock is still the holder\'s');
});

test('B1: a live pid that is not the holder any more (its start differs) gives the lock back', async (t) => {
  const root = rootFor(t);
  assert.doesNotThrow(() => process.kill(process.ppid, 0), 'the parent pid is alive');
  scriviBlocco(root, 'b1r', { pid: process.ppid, ora: new Date().toISOString(), token: 'riusato', avvio: 'proc:altra-macchina:1' }, 120_000);
  const d = depositoSuFile({ workflowDataRoot: root, workflowId: WF, runId: 'b1r' });
  await d.apri();
  try { assert.equal(JSON.parse(readFileSync(bloccoDel(root, 'b1r'), 'utf8')).pid, process.pid); } finally { await d.chiudi(); }
  if (process.platform === 'win32') {
    // no start in the lock: a process created after the lock was written cannot be the one that wrote it
    scriviBlocco(root, 'b1w', { pid: process.ppid, ora: '2000-01-01T00:00:00.000Z', token: 'riusato' }, 120_000);
    const w = depositoSuFile({ workflowDataRoot: root, workflowId: WF, runId: 'b1w' });
    await w.apri();
    await w.chiudi();
    scriviBlocco(root, 'b1v', { pid: process.ppid, ora: new Date().toISOString(), token: 'vivo' }, 120_000);
    await assert.rejects(depositoSuFile({ workflowDataRoot: root, workflowId: WF, runId: 'b1v' }).apri(), occupato);
  }
});

test('B1: a run whose lock was taken by another writer writes nothing more beside it', async (t) => {
  const root = rootFor(t);
  const d = depositoSuFile({ workflowDataRoot: root, workflowId: WF, runId: 'b1p' });
  await d.apri();
  await d.aggiungi({ type: 'prima', payload: {} });
  const blocco = bloccoDel(root, 'b1p');
  writeFileSync(blocco, JSON.stringify({ pid: process.ppid, ora: new Date().toISOString(), token: 'un-altro' }));
  const registro = blocco.replace(/\.blocco$/u, '.jsonl');
  const prima = readFileSync(registro, 'utf8');
  await assert.rejects(d.aggiungi({ type: 'dopo', payload: {} }), (e) => e.code === 'WORKFLOW_PROGRAM_LOCK_LOST');
  assert.equal(readFileSync(registro, 'utf8'), prima);
  await d.chiudi();
  assert.equal(JSON.parse(readFileSync(blocco, 'utf8')).token, 'un-altro', 'the other writer\'s lock is not removed');
});

test('V7: EPERM from the liveness signal means the process exists: its lock is busy (nodejs.org process.kill)', async (t) => {
  const root = rootFor(t);
  const estraneo = 2_000_000_001; // a pid of another user's process: signal 0 answers EPERM
  const vero = process.kill;
  process.kill = (pid, segnale) => {
    if (pid === estraneo && segnale === 0) throw Object.assign(new Error('kill EPERM'), { code: 'EPERM' });
    return vero.call(process, pid, segnale);
  };
  try {
    scriviBlocco(root, 'v7', { pid: estraneo, ora: new Date().toISOString(), token: 'di-un-altro-utente' }, 0);
    await assert.rejects(depositoSuFile({ workflowDataRoot: root, workflowId: WF, runId: 'v7' }).apri(), occupato);
    scriviBlocco(root, 'v7b', { pid: estraneo, ora: new Date().toISOString(), token: 'di-un-altro-utente' }, 120_000);
    await assert.rejects(depositoSuFile({ workflowDataRoot: root, workflowId: WF, runId: 'v7b' }).apri(), occupato,
      'a start that cannot be read keeps the lock: never two writers on time alone');
  } finally { process.kill = vero; }
});
