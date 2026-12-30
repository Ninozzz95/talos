/*
 * C1, review Y1 (bugfixer, 10/10/2026): col motore di serie `server.mjs` passa SEMPRE `contextHooksFn`, e ogni giro, anche delle
 * conversazioni legacy, partiva dopo un passo asincrono (`await contextHooksFn`). Il contratto del registro è un altro:
 * `RunStarted` nel buffer — cioè `avviaSessioneFn` già chiamata — al ritorno di `avvia`/`avviaESegui` (righe 2385/2527/5976/6114,
 * «un tick = 148 test, un await = 213»). A/B del bugfixer su 94 file con i ganci di produzione: 9 → 615 rossi.
 * ⇒ Qui il registro si compone COME `server.mjs`: `contextHooksFn` presente, `giroUsaIlMotoreFn: giroUsaIlMotore(...)`.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { createSessionRegistry as createSessionRegistryReale } from '../src/session-registry.mjs';
import { giroUsaIlMotore } from '../src/impostazioni-contesto.mjs';
import { TaskCatalogError } from '../src/task-catalog.mjs';

const createSessionRegistry = (opzioni) => createSessionRegistryReale({ guardaWorkspaceFn: () => () => {}, ...opzioni });
function preparaEsecuzioneFinta(taskId) {
  if (taskId !== 'task-vero') throw new TaskCatalogError(`Task non ammesso: ${taskId}`);
  return { cartella: '/tmp/x', comandoProva: 'npm test', task: { id: taskId, consegna: 'c' } };
}

/** Il registro di produzione: i ganci ci sono sempre (default `async () => undefined`, cioè «non mio»), il predicato pure. */
function composizioneDiProduzione({ motore, trialSessionIds = null, predicato = giroUsaIlMotore({ trialSessionIds }) }) {
  const chiamate = { avvii: [], ganci: [] };
  const aperte = [];
  const registro = createSessionRegistry({
    avviaSessioneFn: (input) => {
      chiamate.avvii.push(input);
      input.onEvento({ type: 'RunStarted', threadId: 't', runId: 'r' });
      return new Promise((risolvi) => aperte.push({ input, risolvi }));
    },
    preparaEsecuzioneFn: preparaEsecuzioneFinta, modello: 'm', chiave: 'k',
    motoreContestoPerNuoveFn: () => motore,
    contextHooksFn: async (input) => { chiamate.ganci.push(input.sessionId); return undefined; },
    giroUsaIlMotoreFn: predicato,
  });
  const concludi = () => { for (const a of aperte.splice(0)) { a.input.onEvento({ type: 'RunFinished' }); a.risolvi({ ok: true, esito: { comeFinita: 'concluso', messaggiFinali: [] } }); } };
  return { registro, chiamate, concludi };
}

test('C1-GANCI-01: a LEGACY conversation starts synchronously, as before C1: the kernel is called before avvia returns, no hooks', async () => {
  const { registro, chiamate, concludi } = composizioneDiProduzione({ motore: 'legacy' });
  const { sessionId } = registro.avvia('task-vero');
  assert.equal(chiamate.avvii.length, 1, 'avviaSessioneFn already called when avvia returns (RunStarted in the buffer)');
  await new Promise((r) => setTimeout(r, 0));
  assert.deepEqual(chiamate.ganci, [], 'the engine hooks are never asked for a legacy conversation');
  assert.equal(registro.leggiSessioneContesto(sessionId).motoreContesto, 'legacy');
  concludi();
});

test('C1-GANCI-02: a conversation born before C1 (no stamp) is legacy too: synchronous, no hooks', async () => {
  const { registro, chiamate, concludi } = composizioneDiProduzione({ motore: null });
  registro.avvia('task-vero');
  assert.equal(chiamate.avvii.length, 1);
  await new Promise((r) => setTimeout(r, 0));
  assert.deepEqual(chiamate.ganci, []);
  concludi();
});

test('C1-GANCI-03: an ENGINE conversation does ask the hooks, then starts the kernel', async () => {
  const { registro, chiamate, concludi } = composizioneDiProduzione({ motore: 'engine' });
  const { sessionId } = registro.avvia('task-vero');
  await new Promise((r) => setTimeout(r, 10));
  assert.deepEqual(chiamate.ganci, [sessionId]);
  assert.equal(chiamate.avvii.length, 1);
  concludi();
});

test('C1-GANCI-04: with the trial list only the listed conversations use the hooks, whatever their stamp', async () => {
  const { registro, chiamate, concludi } = composizioneDiProduzione({ motore: 'engine', trialSessionIds: ['nessuna-di-queste'] });
  registro.avvia('task-vero');
  assert.equal(chiamate.avvii.length, 1, 'not in the list: synchronous');
  await new Promise((r) => setTimeout(r, 0));
  assert.deepEqual(chiamate.ganci, []);
  concludi();
});

test('C1-GANCI-05: a predicate that throws means legacy (synchronous), never the engine by accident', async () => {
  const { registro, chiamate, concludi } = composizioneDiProduzione({ motore: 'engine', predicato: () => { throw new Error('rotto'); } });
  registro.avvia('task-vero');
  assert.equal(chiamate.avvii.length, 1);
  await new Promise((r) => setTimeout(r, 0));
  assert.deepEqual(chiamate.ganci, []);
  concludi();
});

/* Revisione di fine fase della compattazione (01/11/2026, D2): `contextHooksFn` che lancia (archivio che non si apre) fermava il giro prima del kernel. */
function ganciRotti(comportamento) {
  const avvii = [];
  const registro = createSessionRegistry({
    avviaSessioneFn: async (input) => { avvii.push(input); input.onEvento({ type: 'RunStarted', threadId: 't', runId: 'r' }); input.onEvento({ type: 'RunFinished' }); return { ok: true, esito: { comeFinita: 'concluso', messaggiFinali: [{ role: 'user', content: 'c' }, { role: 'assistant', content: 'r' }] } }; },
    preparaEsecuzioneFn: preparaEsecuzioneFinta, modello: 'm', chiave: 'k', motoreContestoPerNuoveFn: () => 'engine', giroUsaIlMotoreFn: giroUsaIlMotore({}),
    contextHooksFn: comportamento,
  });
  return { registro, avvii };
}
const passa = (ms = 20) => new Promise((r) => setTimeout(r, ms));
const righeDelRipiego = (eventi) => eventi.filter((e) => e.type === 'CUSTOM' && e.name === 'talos.compattazione' && e.value?.motivo === 'ripiego');
const archivioRotto = (code) => Object.assign(new Error('The context archive is not available.'), { code });

test('C1-GANCI-07: hooks that throw do not stop the turn: the kernel starts without them, and the fallback line says so once, inside the turn', async () => {
  const stato = { rotto: true };
  const { registro, avvii } = ganciRotti(async () => { if (stato.rotto) throw archivioRotto('CTX_LEGACY_CORRUPT'); return undefined; });
  const { sessionId } = registro.avvia('task-vero');
  const ricevuti = [];
  registro.iscriviti(sessionId, (e) => ricevuti.push(e));
  await passa();
  assert.equal(avvii.length, 1, 'the kernel started');
  assert.equal(Object.hasOwn(avvii[0], 'contextHooks'), false, 'without the hooks: the simple compaction');
  const prima = righeDelRipiego(ricevuti);
  assert.equal(prima.length, 1);
  assert.deepEqual({ fase: prima[0].value.fase, compattato: prima[0].value.compattato, ragione: prima[0].value.ragione, codice: prima[0].value.codice }, { fase: 'fine', compattato: false, ragione: 'rifiutato', codice: 'CTX_LEGACY_CORRUPT' });
  /* revisione del blocco 25, R3: chi SA che il motore non è partito lo dice in un campo suo; la riga si decide su quello, mai su `giro === 0` */
  assert.equal(prima[0].value.motoreNonPartito, true);
  assert.ok(ricevuti.indexOf(prima[0]) > ricevuti.findIndex((e) => e.type === 'RunStarted'), 'the line belongs to the turn it talks about');
  /* lo stesso guasto non si ripete; guariti i ganci, un guasto dopo si dice di nuovo */
  registro.resume(sessionId, 'ancora'); await passa();
  assert.equal(righeDelRipiego(ricevuti).length, 1, 'same failure, same line');
  stato.rotto = false;
  registro.resume(sessionId, 'ancora'); await passa();
  stato.rotto = true;
  registro.resume(sessionId, 'ancora'); await passa();
  assert.equal(avvii.length, 4);
  assert.equal(righeDelRipiego(ricevuti).length, 2, 'healed, then broken again: said again');
});

test('C1-GANCI-08: a different failure has its own line; an error with no code is still a line', async () => {
  const errori = [archivioRotto('CTX_LEGACY_CORRUPT'), archivioRotto('CTX_STORE_CLOSED'), new Error('senza codice')];
  const { registro } = ganciRotti(async () => { throw errori.shift(); });
  const { sessionId } = registro.avvia('task-vero');
  const ricevuti = [];
  registro.iscriviti(sessionId, (e) => ricevuti.push(e));
  await passa();
  registro.resume(sessionId, 'ancora'); await passa();
  registro.resume(sessionId, 'ancora'); await passa();
  assert.deepEqual(righeDelRipiego(ricevuti).map((e) => e.value.codice), ['CTX_LEGACY_CORRUPT', 'CTX_STORE_CLOSED', 'unknown']);
});

test('C1-GANCI-09: AL CONTRARIO: Stop while the hooks fail stays a Stop: no turn without the engine, no fallback line', async () => {
  let ferma = null;
  const { registro, avvii } = ganciRotti(async () => { ferma(); throw archivioRotto('CTX_LEGACY_CORRUPT'); });
  const { sessionId } = registro.avvia('task-vero');
  const ricevuti = [];
  registro.iscriviti(sessionId, (e) => ricevuti.push(e));
  ferma = () => registro.ferma(sessionId);
  await passa();
  assert.equal(avvii.length, 0, 'the kernel does not start after a Stop');
  assert.equal(righeDelRipiego(ricevuti).length, 0);
});

/* Same family as R116-11: the kernel reads the workspace context before it announces the turn, so RunStarted comes AFTER avviaSessioneFn returns.
   A row about a turn waits for that RunStarted; a turn that never announces itself takes its rows with it. */
function nucleoLento(contextHooksFn, storie = []) {
  const stato = { muto: false, giro: 0 };
  const registro = createSessionRegistry({
    avviaSessioneFn: async (input) => {
      const giro = (stato.giro += 1); const muto = stato.muto; const storia = storie[giro - 1] ?? [];
      await passa(10);
      if (muto) throw new Error('the workspace context could not be read');
      input.onEvento({ type: 'RunStarted', threadId: 't', runId: `r${giro}` });
      input.onEvento({ type: 'RunFinished', runId: `r${giro}`, outcome: { type: 'success' } });
      return { ok: true, esito: { comeFinita: 'concluso', messaggiFinali: [{ role: 'user', content: 'c' }, ...storia, { role: 'assistant', content: 'r' }] } };
    },
    preparaEsecuzioneFn: preparaEsecuzioneFinta, modello: 'm', chiave: 'k', motoreContestoPerNuoveFn: () => 'engine', giroUsaIlMotoreFn: giroUsaIlMotore({}), contextHooksFn,
  });
  const { sessionId } = registro.avvia('task-vero'); const ricevuti = [];
  registro.iscriviti(sessionId, (e) => ricevuti.push(e));
  return { registro, sessionId, ricevuti, stato };
}
/** For each matching row, the runId of the turn it was written in (the last RunStarted before it). */
const giroDelleRighe = (eventi, scegli) => eventi.flatMap((e, i) => (scegli(e) ? [eventi.slice(0, i).findLast((x) => x.type === 'RunStarted')?.runId ?? null] : []));
const eRipiego = (e) => e.name === 'talos.compattazione' && e.value?.motivo === 'ripiego';
const eRecupero = (e) => e.type === 'StateDelta' && e.delta?.[0]?.path === '/recuperoCronologia';
const CHIAMATA_ROTTA = [{ role: 'assistant', content: '', tool_calls: [{ id: 'a1', type: 'function', function: { name: 'leggi', arguments: '{"percorso":' } }] }, { role: 'tool', tool_call_id: 'a1', content: 'x' }];

test('RIGHE-DOPO-INIZIO-01: the broken hooks line waits for a late RunStarted, on the first turn and on a resumed one', async () => {
  const codici = ['CTX_A', 'CTX_B'];
  const { registro, sessionId, ricevuti } = nucleoLento(async () => { throw archivioRotto(codici.shift()); });
  await passa(80); registro.resume(sessionId, 'ancora'); await passa(80);
  assert.deepEqual(giroDelleRighe(ricevuti, eRipiego), ['r1', 'r2']);
});

test('RIGHE-DOPO-INIZIO-02: a turn that fails before its RunStarted drops the line; the next turn says it once, as its own', async () => {
  const { registro, sessionId, ricevuti, stato } = nucleoLento(async () => { if (stato.giro === 0) return undefined; throw archivioRotto('CTX_A'); });
  await passa(80); stato.muto = true; registro.resume(sessionId, 'ancora'); await passa(80);
  assert.deepEqual(giroDelleRighe(ricevuti, eRipiego), [], 'the turn never started: no line in the turn before');
  stato.muto = false; registro.resume(sessionId, 'ancora'); await passa(80);
  assert.equal(stato.giro, 3);
  assert.deepEqual(giroDelleRighe(ricevuti, eRipiego), ['r3'], 'not lost, and not doubled');
});

test('RIGHE-DOPO-INIZIO-03: the recovered history row belongs to the resumed turn', async () => {
  const { registro, sessionId, ricevuti } = nucleoLento(async () => undefined, [CHIAMATA_ROTTA]);
  await passa(80); registro.resume(sessionId, 'ancora'); await passa(80);
  assert.deepEqual(giroDelleRighe(ricevuti, eRecupero), ['r2']);
  assert.equal(ricevuti.find(eRecupero).delta[0].value.chiamate, 1);
});

test('RIGHE-DOPO-INIZIO-03b: the other way round: a resumed turn that never starts leaves its recovered history row nowhere', async () => {
  const { registro, sessionId, ricevuti, stato } = nucleoLento(async () => undefined, [CHIAMATA_ROTTA]);
  await passa(80); stato.muto = true; registro.resume(sessionId, 'ancora'); await passa(80);
  assert.equal(stato.giro, 2);
  stato.muto = false; registro.resume(sessionId, 'ancora'); await passa(80);
  assert.equal(stato.giro, 3);
  /* The repaired history is already saved by the failed turn: the third turn repairs nothing, and must not inherit the row. */
  assert.deepEqual(giroDelleRighe(ricevuti, eRecupero), []);
});

test('RIGHE-DOPO-INIZIO-04: the other way round: healthy hooks and a clean history write no row', async () => {
  const { registro, sessionId, ricevuti } = nucleoLento(async () => undefined);
  await passa(80); registro.resume(sessionId, 'ancora'); await passa(80);
  assert.equal(ricevuti.filter((e) => e.type === 'RunStarted').length, 2);
  assert.equal(ricevuti.some((e) => eRipiego(e) || eRecupero(e)), false);
});

test('C1-GANCI-06: giroUsaIlMotore is the same rule as the runtime: stamp by default, list in the trial', () => {
  const diSerie = giroUsaIlMotore();
  assert.equal(diSerie('a', { motoreContesto: 'engine' }), true);
  assert.equal(diSerie('a', { motoreContesto: 'legacy' }), false);
  assert.equal(diSerie('a', { motoreContesto: null }), false);
  assert.equal(diSerie('a', undefined), false);
  const trial = giroUsaIlMotore({ trialSessionIds: ['a'] });
  assert.equal(trial('a', { motoreContesto: null }), true);
  assert.equal(trial('b', { motoreContesto: 'engine' }), false);
});
