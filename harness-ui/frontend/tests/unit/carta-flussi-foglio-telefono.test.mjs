/*
 * F0210-F (21/12/2026): on the phone the «⋯» sheet opened under the composer. A closed turn has `content-visibility: auto`, which
 * traps and clips a fixed child, so no z-index could save it: the sheet goes into the product's modal layer, a child of <body>.
 * The real geometry is in lab/carta-flussi/luoghi.spec.mjs (a real browser); here the wiring, with a small document.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { creaCartaFlussi, collegaCarta } from '../../src/components/carta-flussi/monta.js';
import { impostaLingua } from '../../src/components/lingua.js';

const leggi = (rel) => readFileSync(new URL(rel, import.meta.url), 'utf8');

/** A node that knows only what the layer asks: its text, the two sheets in it, listeners and parent. */
function documento() {
  const doc = { ascolti: [], createElement: () => nodo(), addEventListener: (t, f) => doc.ascolti.push(f), removeEventListener: (t, f) => { doc.ascolti = doc.ascolti.filter((x) => x !== f); } };
  function nodo() {
    const n = {
      ownerDocument: doc, className: '', innerHTML: '', figli: [], padre: null, ascolti: [], dataset: {}, scritture: 0,
      append(x) { x.padre = n; n.figli.push(x); },
      remove() { n.padre.figli = n.padre.figli.filter((x) => x !== n); n.padre = null; },
      addEventListener: (t, f) => n.ascolti.push(f),
      removeEventListener: (t, f) => { n.ascolti = n.ascolti.filter((x) => x !== f); },
      contains: () => true,
      querySelector: () => null,
      querySelectorAll: (sel) => (sel.includes('.cf-sheet')
        ? [...n.innerHTML.matchAll(/<div class="cf-(?:sheet|foglio-grafo)"[^]*?(?=<div class="cf-(?:sheet|foglio-grafo)"|$)/g)]
          .map(([testo]) => ({ outerHTML: testo, remove: () => { n.innerHTML = n.innerHTML.replace(testo, ''); } }))
        : []),
    };
    return n;
  }
  doc.body = nodo();
  return { doc, nodo };
}
function apri(telefono = true) {
  impostaLingua('en');
  const { doc, nodo } = documento();
  const host = nodo();
  const carta = creaCartaFlussi({ runId: 'run-1', client: {}, telefono });
  const collegata = collegaCarta(host, carta);
  const clic = (su, azione) => { const b = { dataset: { azione }, closest: (s) => (s === '[data-azione]' ? b : null) }; for (const f of su.ascolti) f({ target: b, stopPropagation() {} }); };
  return { doc, host, carta, clic, collegata };
}

test('F0210-F-01: the sheet leaves the card for one modal layer of the page, and goes away with it', () => {
  const { doc, host, clic } = apri();
  assert.equal(doc.body.figli.length, 0);
  clic(host, 'menu');
  assert.equal(doc.body.figli.length, 1);
  const velo = doc.body.figli[0];
  assert.match(velo.className, /\boverlay-layer\b/);
  assert.match(velo.className, /\boverlay-layer--modal\b/);
  assert.match(velo.innerHTML, /cf-sheet/);
  assert.doesNotMatch(host.innerHTML, /cf-sheet/, 'not twice');
  clic(velo, 'annulla');
  assert.equal(doc.body.figli.length, 0);
  assert.equal(doc.ascolti.length, 0, 'Escape is listened to only while it is open');
});

test('F0210-F-02: a redraw keeps the open layer; a tap outside and Escape close it and do not reach the page', () => {
  const { doc, host, clic, collegata, carta } = apri();
  clic(host, 'menu');
  const velo = doc.body.figli[0];
  velo.innerHTML += '<!-- live -->';
  collegata.aggiorna();
  assert.equal(doc.body.figli[0], velo);
  assert.match(velo.innerHTML, /<!-- live -->/, 'same sheet: not written again under the finger');
  let fermati = 0;
  for (const f of velo.ascolti) f({ target: velo, stopPropagation: () => { fermati += 1; } });
  assert.equal(doc.body.figli.length, 0);
  clic(host, 'menu');
  for (const f of doc.ascolti) f({ key: 'a', stopPropagation: () => { fermati += 100; } });
  assert.equal(doc.body.figli.length, 1, 'another key does nothing');
  for (const f of doc.ascolti) f({ key: 'Escape', stopPropagation: () => { fermati += 1; } });
  assert.equal(doc.body.figli.length, 0);
  assert.equal(fermati, 2);
  assert.doesNotMatch(carta.html(), /cf-sheet/);
});

test('F0210-F-03: a session change takes the open layer away; the PC menu stays in the card', () => {
  const { doc, host, clic, collegata } = apri();
  clic(host, 'menu');
  collegata.smonta();
  assert.equal(doc.body.figli.length, 0);
  assert.equal(doc.ascolti.length, 0);
  const pc = apri(false);
  pc.clic(pc.host, 'menu');
  assert.equal(pc.doc.body.figli.length, 0);
  assert.match(pc.host.innerHTML, /cf-menu/);
});

test('F0210-F-04: the level comes from the product scale, no number of its own', () => {
  const css = leggi('../../src/styles/carta-flussi.css');
  const velo = /\.cf-velo\s*\{([^}]*)\}/.exec(css);
  assert.ok(velo);
  assert.doesNotMatch(velo[1], /z-index/);
  assert.doesNotMatch(/\.cf-foglio-grafo\s*\{([^}]*)\}/.exec(css)[1], /z-index/);
  assert.match(leggi('../../src/styles/index.css'), /\.overlay-layer\s*\{[^}]*z-index:\s*var\(--talos-z-app-overlay\)/);
});
