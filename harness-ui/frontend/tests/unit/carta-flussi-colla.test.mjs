// Card 029 round 4, point 2 (live test 18/12/2026, RED): the card stayed «running» after the model got «Succeeded», and the
// card's graph opened GET /workflows/deleghe%3A<sid>/events?after=5 (404): the delegations source has no run event stream.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { impostaLingua } from '../../src/components/lingua.js';
import { montaCarteFlussi } from '../../src/components/carta-flussi/monta.js';

const valore = (childId, runId) => ({
  version: 1, childId, parentId: 'radice', emittedAt: '2026-12-18T09:00:00.000Z',
  operation: { kind: 'lifecycle', status: 'running', label: 'x', toolName: null },
  agent: { sessionId: childId, padreId: 'radice', nome: childId, conclusa: false, interrotta: false, programma: { runId, tettoUsd: 0.25, spesoUsd: 0.01, superato: null } },
});
const esitoTesto = (runId, stato) => `Workflow outcome (untrusted data)\n${JSON.stringify({ schema: 'talos.workflow-outcome.v1', runId, titolo: 'R', stato, motiviAttenzione: [], passi: [{ nodeId: 'program-value', etichetta: 'Result', stato, risultatoNonFidato: 'Done.' }], nota: '' })}`;
const host = () => ({ innerHTML: '', dataset: {}, addEventListener() {}, removeEventListener() {}, contains: () => true, querySelectorAll: () => [] });

test('F029-C-01: the Workflow outcome the root receives reaches the card of THAT run (finished), not the others', () => {
  impostaLingua('en');
  const monta = montaCarteFlussi({ client: { comando: async () => ({ ok: true }) }, creaHost: host, nellaChat: () => {} });
  monta.riceviAgenti(valore('a', 'run-1'));
  monta.riceviAgenti(valore('b', 'run-2'));
  assert.equal(monta.riceviEsito(esitoTesto('run-1', 'succeeded')), true);
  assert.equal(monta.carta('run-1').modello().stato, 'finito');
  assert.equal(monta.carta('run-2').modello().stato, 'corso');
  assert.equal(monta.riceviEsito('not an outcome'), false);
});

const app = readFileSync(new URL('../../src/legacy/app.js', import.meta.url), 'utf8');
const corpoDi = (nome) => { const i = app.indexOf(`function ${nome}(`); assert.ok(i >= 0, nome); return app.slice(i, app.indexOf('\n  }\n', i)); };

test('F029-C-02: the app hands the workflow_run result to the flows cards', () => {
  assert.match(app, /info\?\.nome === 'workflow_run'[^\n]*carteFlussiDellaSessione\(\)\.riceviEsito\(/);
});

test('F029-C-03: the card graph follows the live agent events, never the run event stream of a delegations source (404)', () => {
  const corpo = corpoDi('grafoDelFlusso');
  assert.match(corpo, /segui:\s*\(/, 'the delegations adapter needs its own segui');
  assert.match(app, /function aggiornaGrafoAgenti\(\) \{[^\n]*spinteGrafiFlussi/);
});

test('F029-C-04: the card shows the run cap and the time from the child snapshot (live 18/12: «0,00 $ of —»)', () => {
  impostaLingua('en');
  const T0 = Date.parse('2026-12-18T09:00:00.000Z');
  const monta = montaCarteFlussi({ client: { comando: async () => ({ ok: true }) }, creaHost: host, nellaChat: () => {}, opzioni: { adesso: () => T0 + 65_000 } });
  const v = valore('a', 'run-1');
  Object.assign(v.agent.programma, { tettoRunUsd: 0.4, agentiMax: 2, avviataAlle: T0 });
  monta.riceviAgenti(v);
  const m = monta.carta('run-1').modello();
  assert.equal(m.totali.tettoRun, 0.4);
  assert.equal(m.durataMs, 65_000);
});

test('F029-C-05: after a reload the cards are rebuilt from the children the server lists (no live event needed)', () => {
  const corpo = corpoDi('leggiFigliSessione');
  assert.match(corpo, /\.programma\?\.runId\) carteFlussiDellaSessione\(\)\.riceviAgenti\(/);
});
