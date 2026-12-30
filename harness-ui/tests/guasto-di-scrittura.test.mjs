/*
 * 25/12/2026: a durable chat record refused by the disk (ENOSPC) left a rejected promise nobody handled, and Node closed the whole
 * server. The refusal is always made by the test (`registraRigaFn`); the cases that used to end the process run in a child, because
 * inside the test runner the unhandled rejection is taken by the runner.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { creaGuardiaDiScrittura } from '../src/guasto-di-scrittura.mjs';
import { createSessionRegistry } from '../src/session-registry.mjs';
import { attendiScritture, registraRiga } from '../src/session-store.mjs';
import { rimuoviCartellaDiProvaAttesa } from './aiuto/rimuovi-cartella-di-prova.mjs';

const FIGLIO = fileURLToPath(new URL('./aiuto/figlio-disco-pieno.mjs', import.meta.url));
const discoPieno = () => Object.assign(new Error('ENOSPC: no space left on device, write \'C:\\casa\\segreta\' CONTENUTO-SEGRETO'), { code: 'ENOSPC' });

async function figlio(t, caso) {
  const radice = mkdtempSync(join(tmpdir(), 'talos-guasto-scrittura-'));
  t.after(() => rimuoviCartellaDiProvaAttesa(radice));
  const store = join(radice, 'store');
  const lavoro = join(radice, 'lavoro');
  mkdirSync(store);
  mkdirSync(lavoro);
  const env = { ...process.env };
  delete env.NODE_TEST_CONTEXT;
  delete env.NODE_OPTIONS;
  const processo = spawn(process.execPath, [FIGLIO, caso, store, lavoro], { env, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
  let fuori = '';
  let errori = '';
  processo.stdout.on('data', (b) => { fuori += b; });
  processo.stderr.on('data', (b) => { errori += b; });
  const codice = await new Promise((ok, ko) => { processo.on('error', ko); processo.on('close', ok); });
  const riga = fuori.split('\n').find((r) => r.startsWith('ESITO '));
  const dette = errori.split('\n').map((r) => r.trim()).filter((r) => r.includes('durable record not saved'));
  return { codice, esito: riga ? JSON.parse(riga.slice(6)) : null, dette, tutto: fuori + errori, radice };
}
/* alive, usable, one line in the log with nothing private in it */
function restaVivo(r, evento, rifiutate) {
  assert.equal(r.codice, 0, `the process stays alive:\n${r.tutto.slice(-1500)}`);
  assert.equal(r.esito.rifiutate, rifiutate, 'premise: the disk refused the record');
  assert.equal(r.esito.ripresa, 'ok', 'the chat takes another turn');
  assert.deepEqual(r.dette, [`[session-store] durable record not saved: ${evento} (ENOSPC)`]);
  assert.doesNotMatch(r.tutto, /CONTENUTO-SEGRETO|no space left/u, 'neither the message nor the content');
  assert.equal(r.tutto.includes(r.radice), false, 'no path');
}

test('the bench without a refusal leaves with 0 and says nothing', { timeout: 60_000 }, async (t) => {
  const r = await figlio(t, 'sano');
  assert.equal(r.codice, 0, r.tutto.slice(-1500));
  assert.deepEqual(r.esito, { tolto: 'tolto', ripresa: 'ok', rifiutate: 0 });
  assert.deepEqual(r.dette, []);
});

test('removing a finished process while the disk refuses the record: TALOS stays alive', { timeout: 60_000 }, async (t) => {
  const r = await figlio(t, 'togli');
  restaVivo(r, 'CUSTOM talos.processo-tolto', 1);
  assert.equal(r.esito.tolto, 'tolto');
});

test('the record of a creation refused, from the turn and from the menu: TALOS stays alive', { timeout: 60_000 }, async (t) => {
  restaVivo(await figlio(t, 'creazione'), 'CUSTOM talos.creazione.prova', 2);
});

test('a block version that waited for its text is refused when it is delivered: TALOS stays alive', { timeout: 60_000 }, async (t) => {
  const r = await figlio(t, 'v1');
  restaVivo(r, 'CUSTOM talos.blocco.versione', 1);
  assert.equal(r.esito.primaDelTesto, 0, 'premise: it was waiting');
});

test('a record that arrives while the chat is read again from the disk: TALOS stays alive, one line', { timeout: 60_000 }, async (t) => {
  const r = await figlio(t, 'ricarica');
  restaVivo(r, 'CUSTOM talos.prova', 1);
  assert.equal(r.esito.inRicarica, true, 'premise: the reload was in flight');
  assert.equal(r.esito.primaDellaFine, 0, 'premise: the record waited for the reload');
});

test('a record in line behind the end of the turn: TALOS stays alive, one line', { timeout: 60_000 }, async (t) => {
  const r = await figlio(t, 'fila');
  restaVivo(r, 'CUSTOM talos.prova', 1);
  assert.equal(r.esito.dentroIlTerminale, 0, 'premise: the record waited behind the end');
});

test('who awaits the durable write still receives the same rejection, also behind the end of the turn', { timeout: 30_000 }, async (t) => {
  const radice = mkdtempSync(join(tmpdir(), 'talos-guasto-attesa-'));
  const errore = discoPieno();
  const giri = [];
  const registro = createSessionRegistry({
    cartellaStore: radice, modello: 'm', chiave: 'k', guardaWorkspaceFn: () => () => {},
    registraRigaFn: (a, ...resto) => (a?.record?.name === 'talos.prova' ? Promise.reject(errore) : registraRiga(a, ...resto)),
    preparaEsecuzioneLiberaFn: (_c, { cartellaLibera, consegna }) => ({ cartella: cartellaLibera, comandoProva: 'npm test', task: { consegna, consegnaCorta: consegna } }),
    avviaSessioneFn: (input) => new Promise((risolvi) => { giri.push({ input, risolvi }); input.onEvento({ type: 'RunStarted', threadId: 't0', runId: 'r0' }); }),
  });
  t.after(async () => {
    giri[0]?.risolvi({ ok: true, esito: { detto: 'ok', comeFinita: 'concluso', messaggiFinali: [] } });
    await registro.chiudi({ attesaMassimaMs: 2_000 });
    await attendiScritture({ cartellaStore: radice });
    await rimuoviCartellaDiProvaAttesa(radice);
  });
  t.mock.method(console, 'error', () => {});
  const { sessionId } = registro.avviaLibero({ cartellaLibera: radice, consegna: 'lavora', permessi: 'Full access' });
  const fine = Date.now() + 10_000;
  while (giri.length === 0 && Date.now() < fine) await new Promise((r) => setTimeout(r, 5));
  const { input } = giri[0];
  const prova = () => input.onEvento({ type: 'CUSTOM', name: 'talos.prova', value: {} }, { durable: true });
  await assert.rejects(prova(), (e) => e === errore, 'the direct road');
  let inFila;
  registro.iscriviti(sessionId, (e) => { if (e.type === 'RunFinished') inFila = prova(); });
  input.onEvento({ type: 'RunFinished', threadId: 't0', runId: 'r0', outcome: { type: 'success' }, result: { detto: 'ok' } });
  await assert.rejects(inFila, (e) => e === errore, 'in line behind the end');
});

function banco(opzioni = {}) {
  const righe = [];
  const orologio = { ora: 0 };
  const guarda = creaGuardiaDiScrittura({ orologio: () => orologio.ora, scrivi: (r) => righe.push(r), ...opzioni });
  const guasto = async (evento, errore = discoPieno()) => { await guarda(Promise.reject(errore), evento).catch(() => {}); };
  return { righe, orologio, guarda, guasto };
}
const tolto = () => ({ type: 'CUSTOM', name: 'talos.processo-tolto', value: { toolCallId: 'ID-SEGRETO' } });
const RIGA = '[session-store] durable record not saved: CUSTOM talos.processo-tolto (ENOSPC)';

test('the guard gives back the very same promise, kept or refused', async () => {
  const { guarda, righe } = banco();
  const tenuta = Promise.resolve(7);
  assert.equal(guarda(tenuta, tolto()), tenuta);
  assert.equal(await tenuta, 7);
  assert.deepEqual(righe, []);
  const errore = discoPieno();
  const rifiutata = Promise.reject(errore);
  assert.equal(guarda(rifiutata, tolto()), rifiutata);
  await assert.rejects(rifiutata, (e) => e === errore);
  assert.deepEqual(righe, [RIGA]);
});

test('the same failure a hundred times is one line; after ten minutes a second line counts the others; another code is said at once', async () => {
  const { righe, orologio, guasto } = banco();
  for (let i = 0; i < 100; i += 1) await guasto(tolto());
  assert.deepEqual(righe, [RIGA]);
  await guasto(tolto(), Object.assign(new Error('x'), { code: 'EIO' }));
  assert.deepEqual(righe.slice(1), ['[session-store] durable record not saved: CUSTOM talos.processo-tolto (EIO)']);
  orologio.ora = 10 * 60_000 - 1;
  await guasto(tolto());
  assert.equal(righe.length, 2, 'one millisecond early: still quiet');
  orologio.ora = 10 * 60_000;
  await guasto(tolto());
  assert.deepEqual(righe.slice(2), [`${RIGA}; 100 more like this since the last line`]);
  orologio.ora = 20 * 60_000;
  await guasto(tolto());
  assert.deepEqual(righe.slice(3), [RIGA], 'nothing was left unsaid this time');
});

test('a derived promise with the same event and error is not said nor counted again; a new error for it is', async () => {
  const { righe, orologio, guasto } = banco();
  const evento = tolto();
  const errore = discoPieno();
  await guasto(evento, errore);
  await guasto(evento, errore);
  orologio.ora = 10 * 60_000;
  await guasto(evento, discoPieno());
  assert.deepEqual(righe, [RIGA, RIGA]);
});

test('only plain names and codes reach the log', async () => {
  const { righe, guasto } = banco();
  const casi = [
    [{ type: 'CUSTOM', name: 'C:\\casa\\segreta', value: 'CONTENUTO' }, discoPieno(), 'CUSTOM (ENOSPC)'],
    [{ type: 'CUSTOM', name: `${'a'.repeat(81)}` }, discoPieno(), null], // same pair as above: quiet
    [{ type: 'RunFinished', name: 'nome-non-suo' }, discoPieno(), 'RunFinished (ENOSPC)'],
    [{ type: 'a b\nc' }, discoPieno(), 'UNKNOWN (ENOSPC)'],
    [{ type: 'RunError' }, Object.assign(new Error('m'), { code: 'write C:\\casa' }), 'RunError (UNKNOWN)'],
    [{ type: 'RunStarted' }, Object.assign(new Error('m'), { code: 28 }), 'RunStarted (UNKNOWN)'],
    [{ type: 'StateDelta' }, 'C:\\casa\\segreta', 'StateDelta (UNKNOWN)'],
    [null, null, 'UNKNOWN (UNKNOWN)'], // null, not undefined: undefined would take the bench's own error
  ];
  for (const [evento, errore] of casi) await guasto(evento, errore);
  assert.deepEqual(righe, casi.filter(([, , r]) => r).map(([, , r]) => `[session-store] durable record not saved: ${r}`));
});

test('the memory of what was said has a ceiling: the oldest pair goes first', async () => {
  const { righe, guasto } = banco({ tettoCoppie: 2 });
  for (const type of ['A', 'B', 'C', 'C', 'B', 'A']) await guasto({ type });
  assert.deepEqual(righe.map((r) => r.match(/: (\w+) /u)[1]), ['A', 'B', 'C', 'A']);
});

test('a log that throws does not become the failure it reports', async () => {
  const cadute = [];
  const ascolta = (e) => cadute.push(e);
  process.on('unhandledRejection', ascolta);
  try {
    const { guasto } = banco({ scrivi: () => { throw new Error('closed pipe'); } });
    await guasto(tolto());
    await new Promise((r) => setTimeout(r, 20));
  } finally { process.off('unhandledRejection', ascolta); }
  assert.deepEqual(cadute, []);
});
