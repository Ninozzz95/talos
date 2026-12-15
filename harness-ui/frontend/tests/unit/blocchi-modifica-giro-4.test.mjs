/*
 * Row 247, round 4 (14/12/2026): what the reviewer's GIALLO left open on «Modifica…» of a PC chat block.
 * D1 the Italian «com’è» / «com’era» with the typographic apostrophe of the rest of the dictionary.
 * D2 the wait of a «Modifica…» ends only with the RunFinished/RunError of ITS chat and ITS run (the event shapes are the server's,
 *    `src/agui-events.mjs`: RunStarted/RunFinished carry `runId`, a RunError usually does not).
 * D3 a block with no title and no name never reads «Modifica «»: …»: it gets the neutral «Modifica il blocco: …».
 * Behaviour tests for the reviewer's live mutants: A3 (outcome row after a later version), A5 (the chat reaches the host), A8 (a block
 * of another chat never sends), B2 («Ferma» in the local case gives the words back), B3 (the name from the history), and both branches
 * of the chat's send (cloud in place / local or unnamed as a new block).
 * Sources: Hermes drops a session event that is not the focused one (`apps/desktop/src/app/session/hooks/use-preview-routing.ts:192`)
 * and restarts a cursor when the turn id changes (`use-message-stream/segment-identity.ts:56`); Codex hands TurnCompleted only to the
 * waiter of the same thread (`codex-rs/tui/src/app/app_server_events.rs:343-349`).
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { documento, clic, orologio, voceDelMenu } from './aiuto-dom-blocchi.mjs';
import { leggi } from '../../../src/blocchi/lettore.mjs';
import { aggiungiVersione, creaStorico, versioneCorrente } from '../../../src/blocchi/versioni.mjs';
import { impostaLingua, t } from '../../src/components/lingua.js';
import { disegnaBlocco } from '../../src/components/blocchi/guscio.js';
import { creaAggancioBlocchi } from '../../src/components/blocchi/aggancio.js';
import { creaModificaDellaChat } from '../../src/components/blocchi/modifica.js';

impostaLingua('it');
const TESTO = readFileSync(new URL('../../../tests/fixtures/blocchi/01-tabella.txt', import.meta.url), 'utf8');
const tasto = (key) => Object.assign(new Event('keydown', { cancelable: true, bubbles: true }), { key });
const dopo = () => new Promise((r) => setImmediate(r));
const scrivi = (nodo, testo) => { const c = nodo.querySelector('.gu__modifica input'); c.value = testo; c.dispatchEvent(new Event('input', { bubbles: true })); return c; };

function ospite({ locale = false } = {}) {
  const h = { inviate: [], fermate: 0, locale, fine: null };
  h.modifica = {
    occupato: () => false,
    locale: () => h.locale,
    invia: (r) => { h.inviate.push(r); return new Promise((res) => { h.fine = res; }); },
    ferma: () => { h.fermate += 1; h.fine?.(true); },
  };
  return h;
}
const nuovaVersione = (nodo, cosa) => {
  const v = versioneCorrente(nodo.__storico).blocco;
  nodo.__storicoDalServer(aggiungiVersione(nodo.__storico, { ...v, righe: [...v.righe].reverse() }, { origine: 'modello', lingua: 'it', cosa }));
};

/* the chat side, as app.js wires it: `manda` is `submitPrompt` */
function chat({ qui = 'sA', locale = false, rifiuta = false } = {}) {
  const c = { qui, locale, mandate: [] };
  c.m = creaModificaDellaChat({
    sessione: () => c.qui,
    locale: () => c.locale,
    manda: (testo, opzioni) => { c.mandate.push({ testo, ...opzioni }); return rifiuta ? false : undefined; },
  });
  return c;
}
const segui = (p) => { const s = { fine: undefined }; p.then((v) => { s.fine = v; }); return s; };

test('G4.D1 the Italian texts take the typographic apostrophe: «com’è», «com’era»', () => {
  assert.equal(t('blocchi.edit.local'), 'Con un modello locale la modifica arriva come blocco nuovo nella risposta: questo resta com’è.');
  assert.equal(t('blocchi.edit.undone', { n: 2 }), '✓ Tornato com’era prima · la v2 resta in «Versioni»');
});

test('G4.D2 only the end of ITS run in ITS chat closes the «Modifica…»: another chat, another run, a replay do not', async () => {
  const c = chat();
  const s = segui(c.m.invia({ nome: 'b1', titolo: 'Costi', istruzione: 'ordina', chat: 'sA', nuovo: false, testo: '' }));
  /* a replayed turn of this chat (history) is never this run */
  c.m.evento({ type: 'RunStarted', threadId: 't0', runId: 'r0' }, { sessione: 'sA', inRigiocata: true });
  c.m.evento({ type: 'RunFinished', threadId: 't0', runId: 'r0' }, { sessione: 'sA', inRigiocata: true });
  c.m.evento({ type: 'RunError', message: 'vecchio' }, { sessione: 'sA', inRigiocata: true });
  c.m.evento({ type: 'RunStarted', threadId: 't1', runId: 'r1' }, { sessione: 'sA' });
  /* the person moved to chat B: B's turns end there */
  c.m.evento({ type: 'RunStarted', threadId: 't9', runId: 'r9' }, { sessione: 'sB' });
  c.m.evento({ type: 'RunFinished', threadId: 't9', runId: 'r9' }, { sessione: 'sB' });
  c.m.evento({ type: 'RunError', message: 'B', code: 'fermato' }, { sessione: 'sB' });
  c.m.evento({ type: 'RunFinished', threadId: 't1', runId: 'r1' }, { sessione: 'sB' }); // same run id, other chat
  c.m.evento({ type: 'RunError', message: 'altro giro', runId: 'r2' }, { sessione: 'sA' }); // same chat, other run
  await dopo();
  assert.equal(s.fine, undefined, 'still waiting');
  c.m.evento({ type: 'RunFinished', threadId: 't1', runId: 'r1' }, { sessione: 'sA' });
  await dopo();
  assert.equal(s.fine, true, 'its own RunFinished closes it');
  /* its RunError closes it too, as a failure: with the run id, or live without one (the server's `runError` has none) */
  const e = chat();
  const se = segui(e.m.invia({ nome: 'b1', titolo: 'Costi', istruzione: 'x', chat: 'sA', nuovo: false, testo: '' }));
  e.m.evento({ type: 'RunStarted', threadId: 't3', runId: 'r3' }, { sessione: 'sA' });
  e.m.evento({ type: 'RunError', message: 'guasto', runId: 'r3' }, { sessione: 'sA' });
  await dopo();
  assert.equal(se.fine, false);
  const f = chat();
  const sf = segui(f.m.invia({ nome: 'b1', titolo: 'Costi', istruzione: 'x', chat: 'sA', nuovo: false, testo: '' }));
  f.m.evento({ type: 'RunError', message: 'The session is in use', code: 'SESSION_LEASED' }, { sessione: 'sA' });
  await dopo();
  assert.equal(sf.fine, false, 'a live RunError of this chat with no run id (refused before it started) ends the wait');
});

test('G4.D3 a block with no title and no name: «Modifica il blocco: …», never «Modifica «»: …»; English first', () => {
  const c = chat();
  c.m.invia({ nome: '', titolo: '', istruzione: 'aggiungi il totale', chat: 'sA', nuovo: true, testo: 'x' });
  assert.equal(c.mandate[0].mostra, 'Modifica il blocco: aggiungi il totale');
  assert.doesNotMatch(c.mandate[0].testo, /«»/u);
  c.m.invia({ nome: 'b4', titolo: '', istruzione: 'x', chat: 'sA', nuovo: false, testo: '' });
  assert.equal(c.mandate[1].mostra, 'Modifica «b4»: x', 'with no title the name is the title, as before');
  impostaLingua('en');
  try {
    c.m.invia({ nome: '', titolo: '', istruzione: 'add the total', chat: 'sA', nuovo: true, testo: 'x' });
    assert.equal(c.mandate[2].mostra, 'Edit block: add the total');
  } finally { impostaLingua('it'); }
});

/* round 5: the «another chat» refusal is gone, it was dead (the hook's chat and the host's chat were the same read of the open chat) */
test('G4.A8 a refused send leaves no wait behind', async () => {
  const r = chat({ rifiuta: true });
  assert.equal(r.m.invia({ nome: 'b1', titolo: 'Costi', istruzione: 'x', chat: 'sA', nuovo: false, testo: '' }), false, '`submitPrompt` refused');
  r.m.evento({ type: 'RunFinished', threadId: 't', runId: 'r' }, { sessione: 'sA' });
});

test('G4.invia the two branches: a named block with a cloud model in place; a local model or an unnamed block as a NEW block', () => {
  const c = chat();
  c.m.invia({ nome: 'b1', titolo: 'Costi di ottobre', istruzione: 'ordina', chat: 'sA', nuovo: false, testo: 'TESTO' });
  assert.deepEqual(c.mandate[0], {
    testo: 'Modifica «Costi di ottobre»: ordina\n\n(block b1: change it in place with blocco_aggiorna)',
    mostra: 'Modifica «Costi di ottobre»: ordina',
    blocco: { tipo: 'modifica', idBlocco: 'b1', chiave: 'modifica:b1#b1', titolo: 'Costi di ottobre' },
  });
  c.locale = true; // the same named block with a local model: no `blocco_aggiorna`, its text goes along
  c.m.invia({ nome: 'b1', titolo: 'Costi di ottobre', istruzione: 'ordina', chat: 'sA', nuovo: true, testo: 'TESTO' });
  assert.equal(c.mandate[1].testo, 'Modifica «Costi di ottobre»: ordina\n\n(block b1: answer with a NEW block that has the change; this one stays as it is. Its text now:\nTESTO)');
  c.m.invia({ nome: 'b1', titolo: 'Costi', istruzione: 'ordina', chat: 'sA', nuovo: false, testo: '' });
  assert.equal(c.mandate[2].testo, 'Modifica «Costi»: ordina\n\n(block b1: answer with a NEW block that has the change; this one stays as it is)', 'local model even when the shell said in place');
  c.locale = false; // an unnamed block with a cloud model
  c.m.invia({ nome: '', titolo: '', istruzione: 'ordina', chat: 'sA', nuovo: true, testo: 'T2' });
  assert.deepEqual(c.mandate[3], {
    testo: 'Modifica il blocco: ordina\n\n(this block: answer with a NEW block that has the change; this one stays as it is. Its text now:\nT2)',
    mostra: 'Modifica il blocco: ordina',
    blocco: { tipo: 'modifica', idBlocco: 'blocco', chiave: 'modifica:blocco#blocco' },
  });
});

test('G4.A3 the outcome row belongs to its version: a later version takes it away', async () => {
  const h = ospite();
  const doc = documento();
  const nodo = disegnaBlocco(leggi(TESTO), { document: doc, timer: orologio().timer, nome: 'b1', testo: TESTO, modifica: h.modifica });
  doc.body.append(nodo);
  clic(voceDelMenu(nodo, 'modifica'));
  scrivi(nodo, 'ordina').dispatchEvent(tasto('Enter'));
  nuovaVersione(nodo, 'ordinato');
  h.fine(true);
  await dopo();
  assert.equal(nodo.querySelector('.gu__modifica-esito').textContent, '✓ Modificato, ora è la v2 · Annulla');
  nuovaVersione(nodo, 'di nuovo'); // v3 from the model (another turn): «ora è la v2» would be false
  assert.equal(nodo.querySelector('.gu__versione').textContent, 'v3 · di nuovo');
  assert.equal(nodo.querySelector('.gu__modifica-esito'), null);
});

test('G4.B2 local model: «Ferma» gives the words back in the field (no error, nothing closed)', async () => {
  const h = ospite({ locale: true });
  const doc = documento();
  const nodo = disegnaBlocco(leggi(TESTO), { document: doc, timer: orologio().timer, nome: 'b1', testo: TESTO, modifica: h.modifica });
  doc.body.append(nodo);
  clic(voceDelMenu(nodo, 'modifica'));
  scrivi(nodo, 'aggiungi il totale').dispatchEvent(tasto('Enter'));
  await dopo();
  clic(nodo.querySelector('.gu__modifica-attesa button'));
  await dopo();
  assert.equal(h.fermate, 1);
  assert.equal(nodo.querySelector('.gu__modifica input')?.value, 'aggiungi il totale');
  assert.equal(nodo.querySelector('.gu__modifica-errore'), null);
});

test('G4.B3 a block whose name is only in its history (a reload) is still changed in place, by that name', async () => {
  const h = ospite();
  const doc = documento();
  const letto = leggi(TESTO);
  const nodo = disegnaBlocco(letto, { document: doc, timer: orologio().timer, testo: TESTO, modifica: h.modifica });
  doc.body.append(nodo);
  /* the host gives back the history bound to the name (`aggancio.js` → `__storicoDalServer`), the shell redraws in place */
  nodo.__storicoDalServer(creaStorico(letto.blocco, 'b7'));
  clic(voceDelMenu(nodo, 'modifica'));
  scrivi(nodo, 'ordina').dispatchEvent(tasto('Enter'));
  await dopo();
  assert.equal(h.inviate[0].nome, 'b7');
  assert.equal(h.inviate[0].nuovo, false);
});

test('G4.A5 the hook hands the request to the host as it is (round 5: no dead `chat` field)', async () => {
  const inviate = [];
  const document = documento();
  const a = creaAggancioBlocchi({
    document, sessione: () => 'sA', consegna: () => {}, timer: orologio().timer,
    modifica: { occupato: () => false, locale: () => false, invia: (r) => { inviate.push(r); return new Promise(() => {}); } },
  });
  const nodo = a.blocco(TESTO, true);
  document.body.append(nodo);
  clic(voceDelMenu(nodo, 'modifica'));
  scrivi(nodo, 'ordina').dispatchEvent(tasto('Enter'));
  await dopo();
  assert.equal(inviate.length, 1);
  assert.equal(inviate[0].istruzione, 'ordina');
  assert.equal('chat' in inviate[0], false);
});
