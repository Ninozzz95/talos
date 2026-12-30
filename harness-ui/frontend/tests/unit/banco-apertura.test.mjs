/* The interface bench must tell the legs of an opening apart, and must open a chat with cards too, not only prose. */
import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';

// The pieces live beside the tests, not in benchmarks/, which is not exported; APERTURA-04 (the bench text) sits next to the bench.
const cartella = new URL('../../../tests/aiuto/', import.meta.url);
const carica = (nome) => import(new URL(nome, cartella));

test('APERTURA-01: la chat mista ha 2.000 messaggi e tutte le schede di una sessione vera', async () => {
  const { eventiMisti } = await carica('chat-mista.mjs');
  const { eventi, messaggi } = eventiMisti({ id: 'm', giri: 1000, prosa: (i, n) => `parole ${i} ${n}`, risposta: (i) => `risposta ${i}` });
  assert.equal(messaggi.length, 2000);
  const quanti = (f) => eventi.filter(f).length;
  assert.equal(quanti((e) => e.type === 'RunStarted'), 1000);
  assert.equal(quanti((e) => e.type === 'RunFinished'), 1000);
  assert.equal(quanti((e) => e.type === 'ApprovalRequested'), 125);
  assert.deepEqual(eventi.filter((e) => e.type === 'ApprovalRequested').map((e) => e.requestId), eventi.filter((e) => e.type === 'ApprovalResolved').map((e) => e.requestId), 'nessun permesso resta in sospeso');
  assert.equal(quanti((e) => e.type === 'CUSTOM' && e.name === 'talos.passi.v1' && e.value.voci.length === 3), 500);
  assert.equal(quanti((e) => e.type === 'StateDelta' && e.delta[0].path.startsWith('/file/')), 125);
  assert.equal(quanti((e) => e.toolCallName === 'shell'), 250);
  assert.equal(quanti((e) => e.toolCallName === 'delega_sottotask'), 125);
  assert.equal(quanti((e) => e.type === 'ArtifactCreated'), 1);
  const aperti = eventi.filter((e) => e.type === 'ToolCallStart').map((e) => e.toolCallId);
  assert.equal(new Set(aperti).size, aperti.length, 'nessun attrezzo ripetuto');
  assert.deepEqual(eventi.filter((e) => e.type === 'ToolCallResult').map((e) => e.toolCallId), aperti);
});

async function banco() {
  const { tappeApertura, CONFINE_STORIA } = await carica('tappe-apertura.mjs');
  let ora = 0; const nate = [];
  class Finta { constructor(url) { this.url = url; this.chi = []; nate.push(this); } addEventListener(_, f) { this.chi.push(f); } arriva(data) { const e = { data }; for (const f of this.chi) f(e); this.onmessage?.(e); return e; } }
  const window = { EventSource: Finta };
  vm.runInNewContext(`(${tappeApertura})(${JSON.stringify(CONFINE_STORIA)})`, { window, performance: { now: () => ora } });
  return { window, a: (t) => { ora = t; }, confine: JSON.stringify({ type: 'CUSTOM', name: CONFINE_STORIA }) };
}

test('APERTURA-02: clic, primo evento, confine arrivato, confine letto e velo caduto sono tempi diversi', async () => {
  const { window, a, confine } = await banco(); const t = window.__tappe;
  t.arma(); a(100); t.clic(100);
  const s = new window.EventSource('/x'); const coda = []; s.onmessage = (e) => coda.push(e);
  a(130); s.arriva('{"type":"RunStarted"}'); a(140); s.arriva('{"type":"RunFinished"}'); a(180); s.arriva(confine);
  assert.equal(t.leggi().fineLetta, undefined, 'arrivato non vuol dire letto');
  a(900); assert.equal(coda[2].data, confine, 'la pagina legge il testo vero');
  a(1100); t.veloCaduto(); a(1300); t.veloCaduto();
  assert.deepEqual({ ...t.leggi() }, { primoEvento: 30, fineArrivata: 80, fineLetta: 800, veloCaduto: 1000 });
});

test('APERTURA-03: gli eventi vivi dopo il confine e le aperture non armate non sporcano i tempi', async () => {
  const { window, a, confine } = await banco(); const t = window.__tappe;
  const s = new window.EventSource('/x'); s.arriva('{"type":"RunStarted"}'); t.veloCaduto();
  assert.deepEqual({ ...t.leggi() }, {});
  t.arma(); a(10); t.clic(10); s.arriva(confine); a(50); s.arriva('{"vivo":1}');
  assert.deepEqual({ ...t.leggi() }, { primoEvento: 0, fineArrivata: 0 });
});
