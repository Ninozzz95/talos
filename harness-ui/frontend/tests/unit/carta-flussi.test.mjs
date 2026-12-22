/*
 * Carta dei flussi (owner 18/12/2026 09:39): the five states of the mockup from REAL server events. Every fake event below is
 * copied from the server source, never invented:
 *   - `talos.agenti`: harness-ui/src/session-registry.mjs:5343-5355 (annunciaAgenteAgliAntenati broadcast);
 *   - the end of a helper: session-registry.mjs:4708-4710, the forced close: session-registry.mjs:10206-10208;
 *   - `consumo-fornitore`: harness-ui/src/agent-service.mjs:3005;
 *   - the outcome: harness-ui/src/kernel/confine-dati.mjs testoDellEsitoWorkflow (schema talos.workflow-outcome.v1);
 *   - the overview: harness-ui/src/workflow/read-model.mjs projectWorkflowOverview.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { impostaLingua } from '../../src/components/lingua.js';
import {
  ATTESA_CHIUSURA_MS, CODICE_CHIUSURA_FORZATA, tettoPerAiutante, costoDichiarato, unisciEvento, esitoDalTesto, statoAiutante, modelloCarta, tonoGrafo, tonoCarta,
} from '../../src/components/carta-flussi/modello.js';
import * as vista from '../../src/components/carta-flussi/vista.js';
const { cartaPC, cartaTelefono, menu, pannello, segnapostoGrafo, rigaDiStato, azionePrimaria, vociDelMenu, soldi } = vista;

const T0 = Date.parse('2026-12-18T09:00:00.000Z');
const stima = { costoStimato: { minUsd: 0.2, maxUsd: 1 }, agentiMax: 4 };
const agentiEvento = (childId, agent, operation, emittedAt = new Date(T0).toISOString()) => ({
  type: 'CUSTOM',
  name: 'talos.agenti',
  value: { version: 1, sessionId: 'radice', parentId: 'radice', childId, reason: operation ? 'completed' : 'updated', emittedAt, agent, operation },
});
const snapshot = (sessionId, extra = {}) => ({ sessionId, parentId: 'radice', nome: `aiutante ${sessionId}`, modello: 'openai/gpt-5-mini', conclusa: false, interrotta: false, ...extra });
const consumo = (cost, seq) => ({ type: 'CUSTOM', name: 'consumo-fornitore', value: { usage: { prompt_tokens: 1200, completion_tokens: 300, cost } }, _sequenza: seq });
const fine = (ok) => ({ kind: 'lifecycle', status: ok ? 'completed' : 'failed', label: ok ? 'Agent finished' : 'Agent did not finish', toolName: null });
const esitoTesto = (runId, stato, passo) => `Workflow outcome (untrusted data)\n${JSON.stringify({ schema: 'talos.workflow-outcome.v1', runId, titolo: 'Ricerca', stato, motiviAttenzione: [], passi: [passo], nota: '' })}`;
const panoramica = (status, extra = {}) => ({ runId: 'run-1', status, cancelRequested: false, total: 4, terminated: 0, attention: 0,
  groups: [{ phaseId: 'cerca', label: 'Cerca', order: 0, total: 2, terminated: 0, attention: 0 }, { phaseId: 'scrivi', label: 'Scrivi', order: 1, total: 2, terminated: 0, attention: 0 }], ...extra });

function quattro() {
  const m = new Map();
  ['a', 'b', 'c', 'd'].forEach((id, i) => unisciEvento(m, agentiEvento(id, snapshot(id)), { ordine: i }));
  return m;
}

test('the cap per helper is the approved top shared among the most agents, like the server', () => {
  assert.equal(tettoPerAiutante(stima), 0.25);
  assert.equal(tettoPerAiutante({ costoStimato: { maxUsd: 1 } }), 1);
  assert.equal(tettoPerAiutante({ costoStimato: { maxUsd: 0 }, agentiMax: 2 }), null);
  assert.equal(tettoPerAiutante(null), null);
});

test('spend comes from the helper journal, a resent call is counted once, a declared 0 adds nothing', () => {
  assert.equal(costoDichiarato({ costoDichiarato: 0.03, usage: { cost: 0.5 } }), 0.03);
  assert.equal(costoDichiarato({ usage: { cost: 0 } }), 0);
  const m = quattro();
  unisciEvento(m, consumo(0.1, 7), { childId: 'a' });
  unisciEvento(m, consumo(0.1, 7), { childId: 'a' });
  unisciEvento(m, consumo(0.05, 8), { childId: 'a' });
  assert.equal(Math.round(m.get('a').spesoUsd * 100), 15);
  assert.equal(m.get('a').chiamate, 2);
});

test('state 1, running: helpers working, Stop is the primary action', () => {
  impostaLingua('en');
  const m = modelloCarta({ panoramica: panoramica('running'), aiutanti: quattro(), stima, ora: T0 + 61_000, avviataAlle: T0 });
  assert.equal(m.stato, 'corso');
  assert.equal(m.totali.aperti, 4);
  assert.equal(azionePrimaria(m).azione, 'ferma');
  assert.deepEqual(rigaDiStato(m), ['4 of 4 helpers working', 'each one stops at $0.25']);
  const html = cartaPC(m, { titolo: 'Research' });
  assert.match(html, /data-stato="corso"/u);
  assert.match(html, /1:01/u);
  assert.match(html, /Show 4 helpers/u);
});

test('state 2, cap reached: the helper over its cap is capped, the others go on', () => {
  impostaLingua('en');
  const a = quattro();
  unisciEvento(a, consumo(0.26, 1), { childId: 'b' });
  const m = modelloCarta({ panoramica: panoramica('running'), aiutanti: a, stima, ora: T0 });
  assert.equal(m.stato, 'tetto');
  assert.equal(m.aiutanti.find((r) => r.childId === 'b').stato, 'capped');
  assert.equal(tonoGrafo('capped'), 'avviso');
  assert.equal(azionePrimaria(m).azione, 'ferma');
  assert.match(cartaTelefono(m), /Stopped at cap/u);
  // exactly at the cap is not over it
  const pari = quattro();
  unisciEvento(pari, consumo(0.25, 1), { childId: 'b' });
  assert.equal(modelloCarta({ panoramica: panoramica('running'), aiutanti: pari, stima, ora: T0 }).stato, 'corso');
});

test('state 3, stopping: a 30 s countdown, Close now replaces Stop', () => {
  impostaLingua('en');
  const m = modelloCarta({ panoramica: panoramica('running', { cancelRequested: true }), aiutanti: quattro(), stima, fermataAlle: T0, ora: T0 + 12_400 });
  assert.equal(m.stato, 'chiusura');
  assert.equal(m.secondi, 18);
  assert.equal(azionePrimaria(m).azione, 'chiudiSubito');
  assert.ok(m.aiutanti.every((r) => r.stato === 'closing'));
  assert.match(cartaTelefono(m), /Closing · 18 s/u);
  assert.match(cartaPC(m), /class="cf-cd"/u);
  assert.equal(ATTESA_CHIUSURA_MS, 30_000);
});

test('state 4, closed by force: the RunError stop-timeout or the server forced-close code', () => {
  impostaLingua('en');
  const a = quattro();
  unisciEvento(a, agentiEvento('a', snapshot('a', { conclusa: true, esitoDelega: 'concluso' }), fine(true), new Date(T0 + 4_000).toISOString()));
  // child c: its own journal says stop-timeout (session-registry.mjs:10206)
  unisciEvento(a, { type: 'RunError', code: 'stop-timeout', message: 'stop-timeout: the agent did not close within 30 s of the Stop, so it was closed by force' }, { childId: 'c' });
  // child d: only the root's lifecycle event, with the server's forced-close code (session-registry.mjs chiudiDiForzaIFigliDellaCorsa)
  unisciEvento(a, agentiEvento('d', snapshot('d', { conclusa: true }), { ...fine(false), code: 'WORKFLOW_CHILD_FORCED_CLOSE' }, new Date(T0 + 30_050).toISOString()));
  // child b: failed in time on its own, so it is stopped, not forced
  unisciEvento(a, agentiEvento('b', snapshot('b', { conclusa: true, esitoDelega: 'non concluso' }), fine(false), new Date(T0 + 5_000).toISOString()));
  const m = modelloCarta({ panoramica: panoramica('cancelled'), aiutanti: a, stima, fermataAlle: T0, ora: T0 + 31_000 });
  assert.equal(m.stato, 'forzato');
  assert.deepEqual(m.aiutanti.map((r) => r.stato), ['done', 'stopped', 'forced', 'forced']);
  assert.equal(azionePrimaria(m), null);
  assert.deepEqual(rigaDiStato(m), ['Stopped by you', '2 helpers didn\'t answer and were closed by force']);
  assert.match(cartaPC(m), /Nothing came back/u);
});

test('state 5, finished: what went back to the model, and a failure shows its code', () => {
  impostaLingua('en');
  const a = quattro();
  for (const id of ['a', 'b', 'c', 'd']) unisciEvento(a, agentiEvento(id, snapshot(id, { conclusa: true, esitoDelega: 'concluso' }), fine(true)));
  const esito = esitoDalTesto(esitoTesto('run-1', 'succeeded', { nodeId: 'program-value', etichetta: 'Result', stato: 'succeeded', risultatoNonFidato: 'Four sources found.' }), 'run-1');
  const m = modelloCarta({ panoramica: panoramica('succeeded'), aiutanti: a, stima, ora: T0, esito });
  assert.equal(m.stato, 'finito');
  assert.equal(m.errore, false);
  assert.equal(m.ritorno.testo, 'Four sources found.');
  assert.match(cartaPC(m), /Sent back to the model/u);
  const ko = esitoDalTesto(esitoTesto('run-1', 'failed', { nodeId: 'reason', etichetta: 'Reason', stato: 'failed', risultatoNonFidato: 'WORKFLOW_CHILD_SPEND_CAP: the child agent ended with «failed»: stopped at its spend cap' }), 'run-1');
  assert.equal(ko.codice, 'WORKFLOW_CHILD_SPEND_CAP');
  assert.equal(modelloCarta({ panoramica: panoramica('failed'), aiutanti: a, stima, ora: T0, esito: ko }).errore, true);
  assert.equal(esitoDalTesto(esitoTesto('run-2', 'succeeded', { nodeId: 'program-value' }), 'run-1'), null);
});

test('the menu holds every row action, the phone menu opens the graph, no «resume with a new cap»', () => {
  impostaLingua('en');
  const m = modelloCarta({ panoramica: panoramica('running'), aiutanti: quattro(), stima, ora: T0 });
  assert.deepEqual(vociDelMenu(m).map((v) => v.azione), ['ferma', 'apriPannello', 'apriGrafo', 'copiaRiassunto']);
  assert.deepEqual(vociDelMenu(m, { telefono: true }).map((v) => v.azione), ['ferma', 'apriGrafo', 'copiaRiassunto']);
  const html = menu(m, { telefono: true });
  assert.match(html, /Open the graph/u);
  assert.doesNotMatch(html + menu(m) + cartaPC(m), /resume|riprendi/iu);
  assert.doesNotMatch(html + cartaPC(m) + pannello(m), /<select|<input|<details/u);
});

test('the panel has the Helpers and Graph tabs, Italian is the mockup text', () => {
  impostaLingua('it');
  const m = modelloCarta({ panoramica: panoramica('running'), aiutanti: quattro(), stima, ora: T0 });
  const html = pannello(m, { scheda: 'grafo' });
  assert.match(html, />Aiutanti</u);
  assert.match(html, />Grafo</u);
  assert.match(html, /aria-selected="true"[^>]*data-scheda="grafo"/u);
  assert.equal(soldi(0.25), '0,25 $');
  assert.match(menu(m, { telefono: true }), /Apri il grafo/u);
  impostaLingua('en');
  assert.equal(soldi(0.25), '$0.25');
});

test('the graph runs top to bottom in the panel, left to right on the full page', () => {
  const m = modelloCarta({ panoramica: panoramica('running'), aiutanti: quattro(), stima, ora: T0 });
  // judge 10:52: the card draws no graph of its own; it leaves a place where the EXISTING diagram (montaGrafoWorkflow) mounts
  const html = pannello(m, { scheda: 'grafo' });
  assert.match(html, /<div class="cf-grafo-host" data-posto="pannello" data-orientamento="verticale"><\/div>/u);
  assert.doesNotMatch(html, /gv-|<svg/u);
  assert.equal(segnapostoGrafo('pagina', 'orizzontale'), '<div class="cf-grafo-host" data-posto="pagina" data-orientamento="orizzontale"></div>');
  assert.equal(typeof vista.grafo, 'undefined', 'no second graph grammar');
  assert.equal(typeof vista.disposizione, 'undefined');
  assert.equal(tonoCarta('forced'), 'bad');
  assert.equal(statoAiutante({ forzato: false, fallitoAlle: null, spesoUsd: 0, agente: null }, { fermata: true }), 'notStarted');
  // a helper still open after the grace is stopped, never «closing · 0 s»
  const aperto = { forzato: false, fallitoAlle: null, spesoUsd: 0, agente: { conclusa: false } };
  assert.equal(statoAiutante(aperto, { fermata: true }), 'closing');
  assert.equal(statoAiutante(aperto, { fermata: true, scaduta: true }), 'stopped');
  const tardi = modelloCarta({ panoramica: panoramica('cancelled'), aiutanti: quattro(), stima, fermataAlle: T0, ora: T0 + 40_000 });
  assert.ok(tardi.aiutanti.every((r) => r.stato === 'stopped'));
});

/* Funzione 029, wiring to the server (18/12): the forced close is the server's own code, never a guess from the clock, and the cap
   and spend of a helper come from its snapshot's `programma` (session-registry.mjs statisticheFiglio). */
test('a forced close is read from operation.code WORKFLOW_CHILD_FORCED_CLOSE, never deduced from the clock', () => {
  impostaLingua('en');
  const a = quattro();
  // «Close now» at T0 + 5 s: the forced end comes well inside the grace, with its code
  unisciEvento(a, agentiEvento('c', snapshot('c', { conclusa: true }), { ...fine(false), code: 'WORKFLOW_CHILD_FORCED_CLOSE' }, new Date(T0 + 5_000).toISOString()));
  // a plain failure that happens to land after the grace is NOT a forced close
  unisciEvento(a, agentiEvento('d', snapshot('d', { conclusa: true }), fine(false), new Date(T0 + 30_050).toISOString()));
  const m = modelloCarta({ panoramica: panoramica('cancelled'), aiutanti: a, stima, fermataAlle: T0, ora: T0 + 31_000 });
  assert.equal(m.aiutanti.find((r) => r.childId === 'c').stato, 'forced');
  assert.equal(m.aiutanti.find((r) => r.childId === 'd').stato, 'stopped');
  assert.equal(CODICE_CHIUSURA_FORZATA, 'WORKFLOW_CHILD_FORCED_CLOSE');
});

test('cap and spend of a helper come from its snapshot programma when the server sends it', () => {
  impostaLingua('en');
  const a = new Map();
  unisciEvento(a, agentiEvento('a', snapshot('a', { programma: { runId: 'run-1', tettoUsd: 0.3, spesoUsd: 0.31, superato: 'spesa' } })), { ordine: 0 });
  unisciEvento(a, agentiEvento('b', snapshot('b', { programma: { runId: 'run-1', tettoUsd: 0.3, spesoUsd: 0.12, superato: false } })), { ordine: 1 });
  // the server says the call cap was hit: capped even with spend under the cap
  unisciEvento(a, agentiEvento('c', snapshot('c', { programma: { runId: 'run-1', tettoUsd: 0.3, spesoUsd: 0.05, superato: 'chiamate' } })), { ordine: 2 });
  const m = modelloCarta({ panoramica: panoramica('running'), aiutanti: a, stima: null, ora: T0 });
  const riga = (id) => m.aiutanti.find((r) => r.childId === id);
  assert.deepEqual([riga('a').spesoUsd, riga('a').tettoUsd, riga('a').stato], [0.31, 0.3, 'capped']);
  assert.deepEqual([riga('b').spesoUsd, riga('b').stato], [0.12, 'working']);
  assert.equal(riga('c').stato, 'capped');
  assert.equal(m.stato, 'tetto');
  assert.equal(m.totali.tetto, 0.3, 'the cap per helper is the server one, without the estimate');
});

test('only the helpers of this card\'s run are folded in: another run\'s child stays out', () => {
  const a = new Map();
  unisciEvento(a, agentiEvento('x', snapshot('x', { programma: { runId: 'run-2', tettoUsd: 1, spesoUsd: 0, superato: false } })), { runId: 'run-1' });
  unisciEvento(a, agentiEvento('y', snapshot('y', { programma: { runId: 'run-1', tettoUsd: 1, spesoUsd: 0, superato: false } })), { runId: 'run-1' });
  assert.deepEqual([...a.keys()], ['y']);
});
