// Funzione 029 (18/12/2026): the mounting of the flows card — one card in the chat per program run, where the root's
// `talos.agenti` events arrive; «Open graph» / «Show helpers» open the right panel (tabs Helpers and Graph, graph top to bottom);
// on the phone «⋯» → «Open graph» opens a full sheet; «Close now» clicked on the card posts close-now.
import test from 'node:test';
import assert from 'node:assert/strict';
import { impostaLingua } from '../../src/components/lingua.js';
import { creaClientGrafo } from '../../src/components/workflow-graph-client.js';
import { montaCarteFlussi } from '../../src/components/carta-flussi/monta.js';

const T0 = Date.parse('2026-12-18T09:00:00.000Z');
const valore = (childId, runId, extra = {}) => ({
  version: 1, childId, parentId: 'radice', emittedAt: new Date(T0).toISOString(),
  operation: { kind: 'lifecycle', status: 'running', label: 'x', toolName: null },
  agent: { sessionId: childId, padreId: 'radice', nome: `aiutante ${childId}`, conclusa: false, interrotta: false, ...(runId ? { programma: { runId, tettoUsd: 0.25, spesoUsd: 0.01, superato: null } } : {}), ...extra },
});

function hostFinto(runId = null) {
  const ascolti = [];
  return {
    runId, innerHTML: '', dataset: {},
    addEventListener: (tipo, f) => { if (tipo === 'click') ascolti.push(f); },
    removeEventListener: (tipo, f) => { const i = ascolti.indexOf(f); if (i >= 0) ascolti.splice(i, 1); },
    contains: () => true,
    // the graph places the card leaves: parsed from the HTML; a mounted graph node replaces its place
    ownerDocument: { createElement: (tag) => ({ tag, vivo: true }) },
    figli: [],
    querySelectorAll(sel) {
      if (sel !== '.cf-grafo-host') return [];
      return [...this.innerHTML.matchAll(/<div class="cf-grafo-host" data-posto="(\w+)" data-orientamento="(\w+)"><\/div>/g)]
        .map(([, posto, orientamento]) => ({ dataset: { posto, orientamento }, replaceWith: (n) => this.figli.push(n) }));
    },
    clic(azione, extra = {}) { const b = { dataset: { azione, ...extra } }; for (const f of [...ascolti]) f({ target: { closest: () => b } }); },
  };
}

function banco({ telefono = false } = {}) {
  impostaLingua('en');
  const chiamate = [];
  const fetchFn = async (url, init) => { chiamate.push({ url, init }); return { ok: true, status: 200, json: async () => ({ ok: true, data: { closed: 1 } }) }; };
  const inChat = [];
  const aperture = [];
  const pannello = hostFinto();
  const grafi = [];
  const monta = montaCarteFlussi({
    client: creaClientGrafo({ fetchFn, sessionId: 'radice' }), telefono,
    creaHost: (runId) => hostFinto(runId), nellaChat: (h) => inChat.push(h),
    hostPannello: () => pannello, apriPannello: (scheda) => aperture.push(scheda),
    opzioni: { adesso: () => T0, uuid: () => 'cmd-9' },
    montaGrafo: (nodo, opz) => { const g = { nodo, ...opz, distrutto: false, distruggi() { g.distrutto = true; } }; grafi.push(g); return g; },
  });
  return { monta, inChat, aperture, pannello, chiamate, grafi };
}

test('F029-MC-01: one card in the chat per program run; a child with no program opens none', () => {
  const { monta, inChat } = banco();
  monta.riceviAgenti(valore('a', 'run-1'));
  monta.riceviAgenti(valore('b', 'run-1'));
  monta.riceviAgenti(valore('c', null));
  assert.equal(inChat.length, 1);
  assert.match(inChat[0].innerHTML, /class="cf-flow/);
  monta.riceviAgenti(valore('d', 'run-2'));
  assert.equal(inChat.length, 2);
  assert.equal(monta.carta('run-1').modello().aiutanti.length, 2);
});

test('F029-MC-02: «Close now» clicked on the card posts close-now for its run', async () => {
  const { monta, inChat, chiamate } = banco();
  monta.riceviAgenti(valore('a', 'run-1'));
  inChat[0].clic('chiudiSubito');
  await new Promise((r) => setImmediate(r));
  assert.equal(chiamate.length, 1);
  assert.equal(chiamate[0].url, '/api/v1/sessions/radice/workflows/run-1/close-now');
  assert.deepEqual(JSON.parse(chiamate[0].init.body), { commandId: 'cmd-9' });
});

test('F029-MC-03: PC «Open graph» opens the right panel on the Graph tab, top to bottom; the tab switches back to Helpers', () => {
  const { monta, inChat, aperture, pannello, grafi } = banco();
  monta.riceviAgenti(valore('a', 'run-1'));
  inChat[0].clic('apriGrafo');
  assert.deepEqual(aperture, ['grafo']);
  assert.match(pannello.innerHTML, /aria-selected="true"[^>]*data-scheda="grafo"/);
  // the EXISTING diagram (montaGrafoWorkflow, wired by app.js) mounts in the panel, top to bottom; no second graph grammar
  assert.doesNotMatch(pannello.innerHTML, /gv-|<svg/);
  assert.deepEqual(grafi.map((g) => [g.runId, g.orientamento, g.posto]), [['run-1', 'verticale', 'pannello']]);
  assert.equal(pannello.figli.at(-1), grafi[0].nodo);
  // a redraw keeps the same diagram (no remount): its node goes back in the new place
  monta.riceviAgenti(valore('z', 'run-1'));
  assert.equal(grafi.length, 1);
  assert.equal(pannello.figli.at(-1), grafi[0].nodo);
  pannello.clic('scheda', { scheda: 'aiutanti' });
  assert.equal(grafi[0].distrutto, true, 'leaving the Graph tab destroys the diagram');
  assert.match(pannello.innerHTML, /aria-selected="true"[^>]*data-scheda="aiutanti"/);
  // a new event of the same run redraws the open panel
  monta.riceviAgenti(valore('b', 'run-1'));
  assert.equal((pannello.innerHTML.match(/class="cf-kid\b/g) ?? []).length, 3);
});

test('F029-MC-04: phone «⋯» → «Open graph» opens the full sheet inside the card, not the panel', () => {
  const { monta, inChat, aperture, grafi } = banco({ telefono: true });
  monta.riceviAgenti(valore('a', 'run-1'));
  inChat[0].clic('menu');
  assert.match(inChat[0].innerHTML, /class="cf-sheet"/);
  inChat[0].clic('apriGrafo');
  assert.deepEqual(aperture, []);
  assert.match(inChat[0].innerHTML, /class="cf-foglio-grafo"/);
  assert.deepEqual(grafi.map((g) => [g.runId, g.orientamento, g.posto]), [['run-1', 'verticale', 'foglio']]);
  assert.equal(inChat[0].figli.at(-1), grafi[0].nodo);
  inChat[0].clic('chiudiFoglio');
  assert.equal(grafi[0].distrutto, true, 'closing the sheet destroys the diagram');
});

test('F029-MC-05: a session change forgets the cards', () => {
  const { monta, inChat } = banco();
  monta.riceviAgenti(valore('a', 'run-1'));
  monta.azzera();
  monta.riceviAgenti(valore('b', 'run-1'));
  assert.equal(inChat.length, 2);
  assert.equal(monta.carta('run-1').modello().aiutanti.length, 1);
});
