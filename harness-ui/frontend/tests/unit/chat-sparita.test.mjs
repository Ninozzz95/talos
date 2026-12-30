import test from 'node:test';
import assert from 'node:assert/strict';
import { creaChatSparita, mostraAvvisoChatSparita } from '../../src/components/chat-sparita.js';
import { creaRipresaFlusso } from '../../src/components/ripresa-flusso.js';

// Riga 41 (19/12/2026): la chat eliminata da un altro dispositivo mentre questo PC era senza rete.

const errore = (status) => Object.assign(new Error(`HTTP ${status}`), { status });

function bersaglio() {
  const ascolti = new Map();
  return {
    visibilityState: 'visible',
    addEventListener(tipo, fn) { ascolti.set(tipo, fn); },
    removeEventListener(tipo) { ascolti.delete(tipo); },
    lancia(tipo) { ascolti.get(tipo)?.(); },
  };
}

/** La ripresa vera col controllo davanti: il server risponde `risposta()` a ogni domanda, il tempo è finto. */
function banco(risposta) {
  const finestra = bersaglio();
  const timer = [];
  const conti = { domande: 0, riaperture: 0, sparite: 0 };
  let flussoAperto = false;
  const chat = creaChatSparita({
    chiedi: async () => { conti.domande += 1; const r = risposta(); if (r !== 200) throw r === 'rete' ? new TypeError('Failed to fetch') : errore(r); },
    quandoSparita: () => { conti.sparite += 1; },
  });
  const ripresa = creaRipresaFlusso({
    finestra, documento: bersaglio(),
    daRiaprire: () => !flussoAperto && !chat.sparita('s1'),
    riapri: () => { void chat.primaDiRiaprire('s1', () => { conti.riaperture += 1; }); },
    pianifica: (fn) => { timer.push(fn); return timer.length; },
    annulla: () => {},
  });
  const scorri = async () => { for (let i = 0; i < 20; i += 1) await Promise.resolve(); };
  return { finestra, ripresa, conti, chat, scorri, timer };
}

test('404 al ritorno della rete: una sola domanda, nessuna riapertura, la chat è sparita e la ripresa si ferma', async () => {
  const b = banco(() => 404);
  b.finestra.lancia('online');
  b.finestra.lancia('online');
  await b.scorri();
  assert.deepEqual(b.conti, { domande: 1, riaperture: 0, sparite: 1 });
  for (let i = 0; i < 30; i += 1) { b.ripresa.caduto(() => {}); b.timer.shift()?.(); b.finestra.lancia('online'); }
  await b.scorri();
  assert.deepEqual(b.conti, { domande: 1, riaperture: 0, sparite: 1 }, 'dopo il 404 nessuno chiede più');
});

test('domande insieme sulla stessa chat diventano una', async () => {
  const b = banco(() => 404);
  await Promise.all([b.chat.primaDiRiaprire('s1', () => {}), b.chat.primaDiRiaprire('s1', () => {})]);
  assert.equal(b.conti.domande, 1);
  assert.equal(b.conti.sparite, 1);
});

for (const caso of [500, 'rete']) {
  test(`${caso === 'rete' ? 'rete giù' : '500'}: si riapre come prima e si riprova ancora`, async () => {
    const b = banco(() => caso);
    b.finestra.lancia('online');
    await b.scorri();
    b.finestra.lancia('online');
    await b.scorri();
    assert.deepEqual(b.conti, { domande: 2, riaperture: 2, sparite: 0 });
    assert.equal(b.chat.sparita('s1'), false);
  });
}

test('la chat che c\'è si riapre', async () => {
  const b = banco(() => 200);
  assert.equal(await b.chat.primaDiRiaprire('s1', () => { b.conti.riaperture += 1; }), true);
  assert.equal(b.conti.riaperture, 1);
  assert.equal(await b.chat.primaDiRiaprire('', () => {}), false, 'senza chat non si chiede niente');
});

/** Un DOM minimo: abbastanza per l'avviso. */
function documentoFinto() {
  const crea = (tag) => {
    const el = { tagName: tag, children: [], dataset: {}, attributi: {}, ascolti: {}, textContent: '', disabled: false, parent: null,
      setAttribute(k, v) { this.attributi[k] = v; },
      addEventListener(t, fn) { this.ascolti[t] = fn; },
      append(...figli) { for (const f of figli) { f.parent = this; this.children.push(f); } },
      before(nuovo) { const i = this.parent.children.indexOf(this); nuovo.parent = this.parent; this.parent.children.splice(i, 0, nuovo); },
      remove() { if (this.parent) this.parent.children.splice(this.parent.children.indexOf(this), 1); this.parent = null; },
      click() { this.ascolti.click?.(); },
    };
    return el;
  };
  return { createElement: crea };
}

test('l\'avviso compare sopra il compositore, il testo della chat resta, Chiudi lo toglie e chiama chi chiude', () => {
  const documento = documentoFinto();
  const vista = documento.createElement('section');
  const messaggio = documento.createElement('p');
  messaggio.textContent = 'Risposta di prima';
  const forma = documento.createElement('form');
  vista.append(messaggio, forma);
  const compositore = documento.createElement('textarea');
  let chiusa = 0;
  mostraAvvisoChatSparita({ ancora: forma, compositore, titolo: 'Eliminata da un altro dispositivo', corpo: 'Il testo resta qui in sola lettura.', etichettaChiudi: 'Chiudi', suChiudi: () => { chiusa += 1; }, documento });
  const [primo, avviso, ultimo] = vista.children;
  assert.equal(primo, messaggio, 'il testo della chat resta');
  assert.equal(ultimo, forma);
  assert.equal(avviso.attributi.role, 'alert');
  assert.match(avviso.children[0].textContent, /Eliminata da un altro dispositivo/);
  assert.equal(compositore.disabled, true, 'sola lettura');
  const chiudi = avviso.children[1];
  assert.equal(chiudi.textContent, 'Chiudi');
  chiudi.click();
  assert.equal(chiusa, 1);
  assert.equal(vista.children.length, 2, 'l\'avviso se ne va');
  assert.equal(compositore.disabled, false);
});
