/*
 * F0210-R (21/12/2026): after a reload the flows card came back at the top of the chat, «in progress» with a Stop button although
 * the server said the run was cancelled, and its clock kept running. The replay carries the real place (the start result of
 * workflow_run) and the outcome; the run's overview carries the real state. The card must use them, never guess.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { montaCarteFlussi } from '../../src/components/carta-flussi/monta.js';
import { impostaLingua } from '../../src/components/lingua.js';

const leggi = (rel) => readFileSync(new URL(rel, import.meta.url), 'utf8');
const INIZIO = Date.parse('2026-12-21T09:00:00.000Z');
const FINE = '2026-12-21T09:02:00.000Z';
const ORA = Date.parse('2026-12-21T11:00:00.000Z');

const figlio = (runId, childId = 'a', extra = {}) => ({
  version: 1, childId, parentId: 'radice',
  agent: { sessionId: childId, padreId: 'radice', nome: childId, conclusa: true, interrotta: true, conclusaAlle: FINE, programma: { runId, tettoUsd: 0.25, spesoUsd: 0.01, avviataAlle: INIZIO, superato: null }, ...extra },
});
const avvio = (runId) => JSON.stringify({ runId, stato: 'avviato', carta: 'x' });
const esito = (runId, stato = 'succeeded') => `Workflow outcome\n${JSON.stringify({ schema: 'talos.workflow-outcome.v1', runId, stato, passi: [{ nodeId: 'n1', risultatoNonFidato: 'All good' }] })}`;

function chat({ panoramica } = {}) {
  const righe = [];
  const lette = [];
  const client = { comando: async () => ({ ok: true }) };
  if (panoramica) client.panoramica = async (s) => { lette.push(s); return panoramica(s); };
  const carte = montaCarteFlussi({
    client,
    creaHost: (runId) => ({ runId, innerHTML: '', isConnected: true, addEventListener() {}, removeEventListener() {} }),
    nellaChat: (h) => { const i = righe.indexOf(h); if (i >= 0) righe.splice(i, 1); righe.push(h); },
    opzioni: { adesso: () => ORA },
  });
  return { righe, lette, carte, nomi: () => righe.map((r) => r.runId ?? r) };
}
const giro = () => new Promise((f) => setImmediate(f));

test('F0210-R-01: the start result of the run gives the card its place, and the listed helpers fill it there', () => {
  impostaLingua('en');
  const { righe, carte, nomi } = chat();
  righe.push('first message');
  assert.equal(carte.riceviAvvio(avvio('run-1')), true);
  righe.push('later message');
  assert.equal(righe[1].innerHTML, '', 'no helper yet: a place, not a card');
  assert.ok(carte.riceviAgenti(figlio('run-1'), { daElenco: true }));
  assert.deepEqual(nomi(), ['first message', 'run-1', 'later message']);
  assert.match(righe[1].innerHTML, /cf-flow/);
  carte.riceviAvvio(avvio('run-1'));
  assert.deepEqual(nomi(), ['first message', 'run-1', 'later message'], 'a second reading of the start does not move it');
});

test('F0210-R-02: helpers read before the history wait for the place; a live event does not wait', () => {
  impostaLingua('en');
  const { righe, carte, nomi } = chat();
  assert.equal(carte.riceviAgenti(figlio('run-1', 'a'), { daElenco: true }), null);
  assert.equal(carte.riceviAgenti(figlio('run-1', 'b'), { daElenco: true }), null);
  assert.equal(carte.riceviAgenti(figlio('run-1', 'b'), { daElenco: true }), null);
  assert.deepEqual(nomi(), [], 'nothing on top of the chat');
  righe.push('message');
  carte.riceviAvvio(avvio('run-1'));
  assert.deepEqual(nomi(), ['message', 'run-1']);
  assert.equal(carte.carta('run-1').modello().totali.aiutanti, 2, 'both held helpers, each once');

  const viva = chat();
  viva.carte.riceviAgenti(figlio('run-2', 'a'), { daElenco: true });
  assert.ok(viva.carte.riceviAgenti(figlio('run-2', 'b')));
  assert.deepEqual(viva.nomi(), ['run-2']);
  assert.equal(viva.carte.carta('run-2').modello().totali.aiutanti, 2);
});

test('F0210-R-03: a run the server says cancelled comes back stopped, with no Stop button, and is not read again', async () => {
  impostaLingua('en');
  const { righe, lette, carte } = chat({ panoramica: async () => ({ data: { runId: 'run-1', status: 'cancelled', cancelRequested: true, groups: [] } }) });
  carte.riceviAvvio(avvio('run-1'));
  carte.riceviAgenti(figlio('run-1'), { daElenco: true });
  await giro();
  assert.deepEqual(lette, [{ tipo: 'run', runId: 'run-1' }]);
  const m = carte.carta('run-1').modello();
  assert.equal(m.stato, 'forzato');
  assert.equal(m.conti.stopped, 1, 'a helper cut by the person is stopped, not failed');
  assert.doesNotMatch(righe[0].innerHTML, /data-azione="ferma"/);
  carte.riceviAgenti(figlio('run-1'), { daElenco: true });
  await giro();
  assert.equal(lette.length, 1);
});

test('F0210-R-04: an open run is read again only when a helper ends; a failed read leaves the card as it is', async () => {
  let stato = 'running';
  const { lette, carte } = chat({ panoramica: async () => { if (stato === null) throw new Error('down'); return { data: { runId: 'run-1', status: stato, groups: [] } }; } });
  carte.riceviAvvio(avvio('run-1'));
  const aperto = { conclusa: false, interrotta: false, conclusaAlle: null };
  carte.riceviAgenti(figlio('run-1', 'a', aperto), { daElenco: true });
  await giro();
  carte.riceviAgenti(figlio('run-1', 'a', aperto), { daElenco: true });
  await giro();
  assert.equal(lette.length, 1, 'nothing changed: no second request');
  assert.equal(carte.carta('run-1').modello().stato, 'corso');
  stato = null;
  carte.riceviAgenti(figlio('run-1', 'a'), { daElenco: true });
  await giro();
  assert.equal(lette.length, 2);
  assert.equal(carte.carta('run-1').modello().stato, 'corso');
  stato = 'succeeded';
  carte.riceviAgenti(figlio('run-1', 'a'), { daElenco: true });
  await giro();
  assert.equal(carte.carta('run-1').modello().stato, 'finito', 'a failed read is tried again');
});

test('F0210-R-05: an outcome replayed before the helpers are listed closes the card when it appears', () => {
  impostaLingua('en');
  const { carte } = chat();
  carte.riceviAvvio(avvio('run-1'));
  assert.equal(carte.riceviEsito(esito('run-1')), true);
  assert.equal(carte.riceviEsito('not an outcome'), false);
  assert.equal(carte.riceviEsito(avvio('run-1')), false);
  carte.riceviAgenti(figlio('run-1', 'a', { interrotta: false, esitoDelega: 'concluso' }), { daElenco: true });
  const m = carte.carta('run-1').modello();
  assert.equal(m.stato, 'finito');
  assert.equal(m.ritorno.testo, 'All good');
});

test('F0210-R-06: the clock of a finished run stops at its last helper, an open one keeps going', () => {
  const { carte } = chat();
  carte.riceviAvvio(avvio('run-1'));
  carte.riceviAgenti(figlio('run-1'), { daElenco: true });
  assert.equal(carte.carta('run-1').modello().durataMs, ORA - INIZIO, 'not known to be over: still going');
  carte.riceviEsito(esito('run-1'));
  assert.equal(carte.carta('run-1').modello().durataMs, Date.parse(FINE) - INIZIO);
});

test('F0210-R-07: a start result that is not one places nothing; a place taken off the page is put back', () => {
  const { righe, carte, nomi } = chat();
  for (const t of ['', 'text', '{"runId":"run-1"}', '{"runId":"run-1","stato":"rifiutato"}', undefined]) assert.equal(carte.riceviAvvio(t), false);
  assert.deepEqual(nomi(), []);
  assert.equal(carte.riceviAvvio(`${avvio('run-1').slice(0, -3)}…`), true, 'a shortened result still names its run');
  righe[0].isConnected = false;
  righe.push('later message');
  carte.riceviAvvio(avvio('run-1'));
  assert.deepEqual(nomi(), ['later message', 'run-1']);
  carte.azzera();
  assert.equal(carte.riceviAgenti(figlio('run-1'), { daElenco: true }), null, 'a session change forgets the places');
});

test('F0210-R-08: the app feeds the card with the replayed start, the outcome message and the list as a list', () => {
  const app = leggi('../../src/legacy/app.js');
  assert.match(app, /riceviEsito\(evento\.content\) \|\| carteFlussiDellaSessione\(\)\.riceviAvvio\(evento\.content\)/);
  const i = app.indexOf('function mostraEsitoWorkflow(evento)');
  assert.match(app.slice(i, app.indexOf('return true;', i)), /carteFlussiDellaSessione\(\)\.riceviEsito\(item\.testo\)/);
  assert.match(app, /\.programma\?\.runId\) carteFlussiDellaSessione\(\)\.riceviAgenti\([^\n]*\{ daElenco: true \}\)/);
  assert.match(leggi('../../src/styles/carta-flussi.css'), /\.cf-host:empty\s*\{[^}]*display:\s*none/);
});
