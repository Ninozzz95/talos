// Funzione 029 (18/12/2026): the flows card's controller — it follows ONE program run, renders card, menu, panel and phone sheet,
// and sends «Stop» to cancel and «Close now» to POST /sessions/:sid/workflows/:runId/close-now (server door added in 33440f4f9).
import test from 'node:test';
import assert from 'node:assert/strict';
import { impostaLingua } from '../../src/components/lingua.js';
import { creaClientGrafo } from '../../src/components/workflow-graph-client.js';
import { creaCartaFlussi, instradaAgenti } from '../../src/components/carta-flussi/monta.js';

const T0 = Date.parse('2026-12-18T09:00:00.000Z');
const valore = (childId, runId, extra = {}, operation = { kind: 'lifecycle', status: 'running', label: 'x', toolName: null }) => ({
  childId, parentId: 'radice', emittedAt: new Date(T0).toISOString(), operation,
  agent: { sessionId: childId, parentId: 'radice', nome: `aiutante ${childId}`, conclusa: false, interrotta: false, programma: { runId, tettoUsd: 0.25, spesoUsd: 0.05, superato: null }, ...extra },
});

function clientFinto() {
  const chiamate = [];
  const fetchFn = async (url, init) => { chiamate.push({ url, init }); return { ok: true, status: 200, json: async () => ({ ok: true, data: { runId: 'run-1', closed: 2 } }) }; };
  return { chiamate, client: creaClientGrafo({ fetchFn, sessionId: 'radice' }) };
}

test('F029-M-01: «Close now» posts close-now for this run with a commandId; «Stop» posts cancel', async () => {
  impostaLingua('en');
  const { chiamate, client } = clientFinto();
  const carta = creaCartaFlussi({ runId: 'run-1', client, adesso: () => T0, uuid: () => 'cmd-1' });
  const esito = await carta.azione('chiudiSubito');
  assert.equal(esito.ok, true);
  assert.equal(chiamate.length, 1);
  assert.equal(chiamate[0].url, '/api/v1/sessions/radice/workflows/run-1/close-now');
  assert.equal(chiamate[0].init.method, 'POST');
  assert.deepEqual(JSON.parse(chiamate[0].init.body), { commandId: 'cmd-1' });
  await carta.azione('ferma');
  assert.equal(chiamate[1].url, '/api/v1/sessions/radice/workflows/run-1/cancel');
});

test('F029-M-02: the card takes only its own run\'s children, and «Stop» moves it to closing', async () => {
  impostaLingua('en');
  const { client } = clientFinto();
  const carta = creaCartaFlussi({ runId: 'run-1', client, adesso: () => T0 });
  assert.equal(carta.riceviAgenti(valore('a', 'run-1')), true);
  assert.equal(carta.riceviAgenti(valore('b', 'run-2')), false, 'another run stays out');
  assert.equal(carta.riceviAgenti({ ...valore('c', 'run-1'), agent: { sessionId: 'c', parentId: 'radice' } }), false, 'a child with no program stays out');
  assert.equal(carta.modello().aiutanti.length, 1);
  carta.impostaPanoramica({ runId: 'run-1', status: 'running', total: 1, terminated: 0 });
  await carta.azione('ferma');
  assert.equal(carta.modello().stato, 'chiusura');
  assert.match(carta.html(), /data-azione="chiudiSubito"/);
});

test('F029-M-03: the forced-close code from the server makes the card forced', () => {
  impostaLingua('en');
  const { client } = clientFinto();
  const carta = creaCartaFlussi({ runId: 'run-1', client, adesso: () => T0 });
  carta.impostaPanoramica({ runId: 'run-1', status: 'cancelled', cancelRequested: true, total: 1, terminated: 1 });
  carta.riceviAgenti(valore('a', 'run-1', { interrotta: true }, { kind: 'lifecycle', status: 'failed', label: 'closed', toolName: null, code: 'WORKFLOW_CHILD_FORCED_CLOSE' }));
  assert.equal(carta.modello().aiutanti[0].stato, 'forced');
  assert.equal(carta.modello().stato, 'forzato');
});

test('F029-M-04: PC «Open graph» opens the panel on the Graph tab, vertical; the full page is horizontal', () => {
  impostaLingua('en');
  const { client } = clientFinto();
  const aperti = [];
  const carta = creaCartaFlussi({ runId: 'run-1', client, adesso: () => T0, onApriPannello: (scheda) => aperti.push(scheda) });
  carta.riceviAgenti(valore('a', 'run-1'));
  carta.azione('apriGrafo');
  carta.azione('apriPannello');
  assert.deepEqual(aperti, ['grafo', 'aiutanti']);
  carta.azione('scheda', { scheda: 'grafo' });
  assert.match(carta.htmlPannello(), /aria-selected="true"[^>]*data-scheda="grafo"/);
  assert.match(carta.htmlPannello(), /data-posto="pannello" data-orientamento="verticale"/);
  assert.match(carta.htmlPagina(), /data-posto="pagina" data-orientamento="orizzontale"/);
  assert.doesNotMatch(carta.htmlPannello() + carta.htmlPagina(), /gv-|<svg/);
});

test('F029-M-05: phone «⋯» → «Open graph» opens a full sheet with the vertical graph; Cancel closes the menu', () => {
  impostaLingua('en');
  const { client } = clientFinto();
  const carta = creaCartaFlussi({ runId: 'run-1', client, telefono: true, adesso: () => T0 });
  carta.riceviAgenti(valore('a', 'run-1'));
  carta.azione('menu');
  assert.match(carta.html(), /class="cf-sheet"/);
  assert.match(carta.html(), /data-azione="apriGrafo"/);
  carta.azione('apriGrafo');
  const h = carta.html();
  assert.doesNotMatch(h, /class="cf-sheet"/, 'the menu closes when the sheet opens');
  assert.match(h, /class="cf-foglio-grafo"/);
  assert.match(h, /data-posto="foglio" data-orientamento="verticale"/);
  // the sheet holds only the host of the live diagram, never a hand-drawn graph (the card's own icons are svg since round 4)
  assert.doesNotMatch(h.slice(h.indexOf('class="cf-foglio-grafo"')), /gv-|<svg/);
  carta.azione('chiudiFoglio');
  assert.doesNotMatch(carta.html(), /cf-foglio-grafo/);
  carta.azione('menu'); carta.azione('annulla');
  assert.doesNotMatch(carta.html(), /class="cf-sheet"/);
});

test('F029-M-06: the router opens one card per program run and ignores children with no program', () => {
  impostaLingua('en');
  const { client } = clientFinto();
  const carte = new Map();
  const nuova = (runId) => creaCartaFlussi({ runId, client, adesso: () => T0 });
  assert.equal(instradaAgenti(carte, valore('a', 'run-1'), nuova)?.runId, 'run-1');
  assert.equal(instradaAgenti(carte, valore('b', 'run-1'), nuova)?.runId, 'run-1');
  assert.equal(instradaAgenti(carte, valore('c', 'run-2'), nuova)?.runId, 'run-2');
  assert.equal(instradaAgenti(carte, { ...valore('d', 'x'), agent: { sessionId: 'd' } }, nuova), null);
  assert.equal(carte.size, 2);
  assert.equal(carte.get('run-1').modello().aiutanti.length, 2);
});
