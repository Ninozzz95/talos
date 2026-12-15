/*
 * Row 247 (owner decision 278, variant A chosen on 14/12/2026): «Modifica…» in the «⋯» menu of a PC chat block. The field opens UNDER
 * the block (where «Versioni» opens), the request goes to the model as one chat message, and the model changes the block IN PLACE with
 * `blocco_aggiorna`: a new version, never a lock (decision 277 intact). Mockup: giudice/bozzetti/bozzetto-247-modifica-blocco-2026-12-14.html.
 * Sources: Hermes, Esc closes the inline comment card (`apps/desktop/src/app/chat/right-rail/preview-annotate-card.tsx:98`); WAI-ARIA APG
 * «Menu Button Pattern» (focus back on the button when the menu action is dismissed).
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { documento, clic, orologio, voceDelMenu } from './aiuto-dom-blocchi.mjs';
import { leggi } from '../../../src/blocchi/lettore.mjs';
import { aggiungiVersione, creaStorico, versioneCorrente } from '../../../src/blocchi/versioni.mjs';
import { impostaLingua, t } from '../../src/components/lingua.js';
import { disegnaBlocco } from '../../src/components/blocchi/guscio.js';
import { azioniDelBlocco } from '../../src/components/blocchi/menu-del-blocco.js';

impostaLingua('it');
const FIXTURE = new URL('../../../tests/fixtures/blocchi/', import.meta.url);
const corpo = (nome) => readFileSync(new URL(`${nome}.txt`, FIXTURE), 'utf8');
const tasto = (key) => Object.assign(new Event('keydown', { cancelable: true, bubbles: true }), { key });
const dopo = () => new Promise((r) => setImmediate(r));
const PIU = '.gu__testa button[aria-haspopup="menu"]';

/* the host as the chat gives it: `invia` resolves when the turn ends (true = finished, false = refused before it started) */
function ospite({ occupato = false, locale = false, rifiuta = false } = {}) {
  const h = { inviate: [], fermate: 0, occupato, locale, fine: null, composti: [] };
  h.modifica = {
    occupato: () => h.occupato,
    locale: () => h.locale,
    invia: (richiesta) => {
      h.inviate.push(richiesta);
      if (rifiuta) return false;
      return new Promise((res) => { h.fine = res; });
    },
    ferma: () => { h.fermate += 1; h.fine?.(true); },
    nelCompositore: (r) => { h.composti.push(r); },
  };
  return h;
}

function monta(h, extra = {}) {
  const doc = documento();
  const tempo = orologio();
  const cambi = [];
  const testo = corpo('01-tabella');
  const nodo = disegnaBlocco(leggi(testo), {
    document: doc, timer: tempo.timer, nome: 'b1', testo, modifica: h?.modifica,
    quandoCambiaVersione: (storico) => { cambi.push(storico); }, ...extra,
  });
  doc.body.append(nodo);
  return { doc, nodo, tempo, cambi };
}
const campo = (nodo) => nodo.querySelector('.gu__modifica input');
const scrivi = (nodo, testo) => { const c = campo(nodo); c.value = testo; c.dispatchEvent(new Event('input', { bubbles: true })); return c; };
/* the model's v2 arrives as the host redraws a named shell (`aggancio.js`, `aggiornaVersione` → `__storicoDalServer`) */
const arrivaV2 = (nodo) => {
  const storico = nodo.__storico;
  const v1 = versioneCorrente(storico).blocco;
  const righe = [...v1.righe].reverse();
  nodo.__storicoDalServer(aggiungiVersione(storico, { ...v1, righe }, { origine: 'modello', lingua: 'it', cosa: 'ordinato, totale aggiunto' }));
};

test('UIG-247.1 «Modifica…» opens the versions group: lato schermo libreria copia | esporta condividi | modifica vista torna versioni testo', () => {
  const blocco = leggi(corpo('01-tabella')).blocco;
  const due = aggiungiVersione(creaStorico(blocco, 'b1', {}), { ...blocco, titolo: 'Altro titolo' }, { origine: 'modello', lingua: 'it' });
  const ospiteMenu = { lato() {}, schermo() {}, libreria() {}, navigatore: { canShare: () => true, share: async () => {} }, ora: new Date(2026, 11, 14) };
  const aggancio = { ...ospiteMenu, versioni: { storico: () => due, cambia() {} }, mostraVersioni() {}, mostraTesto() {}, modifica() {} };
  const voci = azioniDelBlocco(versioneCorrente(due).blocco, aggancio);
  assert.equal(voci.map((a) => (a.separa ? `|${a.id}` : a.id)).join(' '), 'lato schermo libreria copia |esporta condividi |modifica vista torna versioni testo');
  assert.equal(voci.find((a) => a.id === 'modifica').testo, 'Modifica…');
  /* alone in its group (one version, no switch): still first, still after a separator */
  const sola = azioniDelBlocco(blocco, { modifica() {} });
  assert.deepEqual(sola.map((a) => (a.separa ? `|${a.id}` : a.id)), ['copia', '|esporta', '|modifica']);
});

/* `=== null` and not `assert.equal(x, null)`: a failing compare of a DOM node made node:assert inspect the whole fake document and die
   with «Array buffer allocation failed» (mutant M4 of round 1 counted VIVO for that), so every check here compares booleans */
test('UIG-247.2 no «Modifica» without the host hook, on a block still arriving or broken, or read-only', () => {
  assert.equal(voceDelMenu(monta(null).nodo, 'modifica') === null, true, 'no hook: no entry (UIG-8.1)');
  const h = ospite();
  assert.ok(voceDelMenu(monta(h).nodo, 'modifica'), 'named block with the hook: the entry is there');
  const doc = documento();
  const rotto = disegnaBlocco({ stato: 'rotto', motivo: 'json' }, { document: doc, nome: 'b2', modifica: h.modifica });
  doc.body.append(rotto);
  assert.equal(rotto.querySelector(PIU) === null, true, 'a broken block has no menu at all');
  const parziale = disegnaBlocco({ stato: 'in-arrivo', parziale: null, tipo: 'tabella' }, { document: doc, nome: 'b3', modifica: h.modifica });
  doc.body.append(parziale);
  assert.equal(parziale.querySelector(PIU) === null, true, 'a block still arriving has no menu');
  /* reopened from the Library (`soloLettura`, decision 142): no chat to send the change to. The guard in `versioniDel` is the ONLY path
     that removes it (the menu of a read-only block is drawn as any other: mutant M4 of round 1) */
  const soloLettura = monta(h, { soloLettura: true }).nodo;
  assert.ok(voceDelMenu(soloLettura, 'copia'), 'AL CONTRARIO: the read-only block has its menu, with «Copia»');
  assert.equal(voceDelMenu(soloLettura, 'modifica') === null, true, 'read-only block: no entry');
});

test('UIG-247.3 the field opens under the block with focus and the mockup texts; a second click closes it; Esc closes and gives focus back to «⋯»', () => {
  const h = ospite();
  const { doc, nodo } = monta(h);
  clic(voceDelMenu(nodo, 'modifica'));
  const pannello = nodo.querySelector('.gu__corpo .gu__modifica');
  assert.ok(pannello, 'the field lives in gu__corpo, like «Versioni»');
  const c = campo(nodo);
  assert.equal(doc.activeElement, c, 'the field takes the focus');
  const etichetta = pannello.querySelector('label');
  assert.equal(etichetta.textContent, 'Cosa cambio in questo blocco?');
  assert.equal(etichetta.getAttribute('for'), c.id, 'the label names the field');
  const tasti = [...pannello.querySelectorAll('button')].map((b) => b.textContent);
  assert.deepEqual(tasti, ['Modifica', 'Annulla', 'Scrivi nel compositore']);
  assert.equal(pannello.querySelector('.gu__modifica-aiuto').textContent, 'Invio per mandare · Esc per chiudere · la versione di ora resta in «Versioni»');
  assert.equal(pannello.querySelector('.gu__modifica-avviso'), null, 'no local-model warning with a cloud model');
  clic(voceDelMenu(nodo, 'modifica'));
  assert.equal(nodo.querySelector('.gu__modifica'), null, 'second click: closed');
  clic(voceDelMenu(nodo, 'modifica'));
  const evento = tasto('Escape');
  campo(nodo).dispatchEvent(evento);
  assert.equal(nodo.querySelector('.gu__modifica'), null, 'Esc closes');
  assert.equal(evento.defaultPrevented, true);
  assert.equal(doc.activeElement, nodo.querySelector(PIU), 'focus back on «⋯»');
  /* «Annulla» of the field: the same as Esc */
  clic(voceDelMenu(nodo, 'modifica'));
  clic([...nodo.querySelectorAll('.gu__modifica button')].find((b) => b.textContent === 'Annulla'));
  assert.equal(nodo.querySelector('.gu__modifica'), null);
  assert.equal(doc.activeElement, nodo.querySelector(PIU));
  assert.equal(h.inviate.length, 0, 'nothing was sent');
});

test('UIG-247.4 Enter sends ONE request with the block name, its title and the words; the block is never locked', async () => {
  const h = ospite();
  const { nodo } = monta(h);
  clic(voceDelMenu(nodo, 'modifica'));
  const c = scrivi(nodo, '  ordina dal più caro e aggiungi il totale ');
  c.dispatchEvent(tasto('Enter'));
  c.dispatchEvent(tasto('Enter'));
  await dopo();
  assert.equal(h.inviate.length, 1, 'one request, even with two Enter');
  const [r] = h.inviate;
  assert.equal(r.nome, 'b1');
  assert.equal(r.istruzione, 'ordina dal più caro e aggiungi il totale');
  assert.equal(r.titolo, nodo.getAttribute('aria-label'));
  assert.equal(r.nodo, nodo, 'the host can tell which shell asked (another chat: refused there)');
  /* decision 277: no lock, no gesture state */
  assert.equal(nodo.dataset.usato, undefined);
  assert.equal(nodo.querySelectorAll('[aria-disabled="true"]').length, 0);
});

test('UIG-247.5 empty words: nothing is sent and the field stays open', async () => {
  const h = ospite();
  const { nodo } = monta(h);
  clic(voceDelMenu(nodo, 'modifica'));
  scrivi(nodo, '   ').dispatchEvent(tasto('Enter'));
  clic([...nodo.querySelectorAll('.gu__modifica button')].find((b) => b.textContent === 'Modifica'));
  await dopo();
  assert.equal(h.inviate.length, 0);
  assert.ok(campo(nodo), 'the field is still there');
});

test('UIG-247.6 waiting: «Sto modificando il blocco… N s», polite status, «Ferma» stops the turn; no new version, the words come back', async () => {
  const h = ospite();
  const { nodo, tempo, cambi } = monta(h);
  clic(voceDelMenu(nodo, 'modifica'));
  scrivi(nodo, 'aggiungi il totale').dispatchEvent(tasto('Enter'));
  const attesa = nodo.querySelector('.gu__modifica-attesa');
  assert.ok(attesa, 'the wait line');
  assert.equal(attesa.getAttribute('role'), 'status');
  assert.equal(attesa.getAttribute('aria-live'), 'polite');
  assert.equal(attesa.querySelector('.gu__giro').getAttribute('aria-hidden'), 'true');
  tempo.avanza(4000);
  assert.match(nodo.querySelector('.gu__modifica-attesa').textContent, /^Sto modificando il blocco… 4 s/u);
  assert.equal(campo(nodo), null, 'no field while waiting: the block is not veiled, only the field gives way');
  clic([...nodo.querySelectorAll('.gu__modifica-attesa button')].find((b) => b.textContent === 'Ferma'));
  await dopo();
  assert.equal(h.fermate, 1);
  assert.equal(nodo.__storico ? nodo.__storico.voci.length : 1, 1, '0 new versions');
  assert.equal(cambi.length, 0);
  assert.equal(campo(nodo)?.value, 'aggiungi il totale', 'stopped: the words are back in the field');
});

test('UIG-247.7 the model changes the block: v2 in place, «v2 · …», «✓ Modificato, ora è la v2 · Annulla», «Torna alla v1» and «Versioni» lists both', async () => {
  const h = ospite();
  const { nodo } = monta(h);
  const v1 = nodo.querySelector('.gu__dentro');
  clic(voceDelMenu(nodo, 'modifica'));
  scrivi(nodo, 'ordina dal più caro e aggiungi il totale').dispatchEvent(tasto('Enter'));
  arrivaV2(nodo);
  assert.ok(nodo.querySelector('.gu__modifica-attesa'), 'the redraw keeps the wait until the turn ends');
  h.fine(true);
  await dopo();
  assert.notEqual(nodo.querySelector('.gu__dentro'), v1, 'same shell, new body');
  assert.equal(nodo.querySelector('.gu__versione').textContent, 'v2 · ordinato, totale aggiunto');
  const esito = nodo.querySelector('.gu__modifica-esito');
  assert.equal(esito.textContent, '✓ Modificato, ora è la v2 · Annulla');
  assert.equal(esito.getAttribute('role'), 'status');
  assert.equal(nodo.querySelector('.gu__modifica input'), null, 'the field is closed');
  assert.ok(voceDelMenu(nodo, 'torna'), '«Torna alla v1»');
  clic(voceDelMenu(nodo, 'versioni'));
  assert.deepEqual([...nodo.querySelectorAll('.gu__versione-tasto')].map((b) => b.dataset.versione), ['1', '2']);
  assert.equal(nodo.__storico.voci[0].versione, 1, 'v1 intact');
});

test('UIG-247.8 the turn ends with no new version: «Il blocco non è cambiato…», the words back, «Riprova»', async () => {
  const h = ospite();
  const { nodo } = monta(h);
  clic(voceDelMenu(nodo, 'modifica'));
  scrivi(nodo, 'aggiungi il totale').dispatchEvent(tasto('Enter'));
  h.fine(true);
  await dopo();
  const errore = nodo.querySelector('.gu__modifica-errore');
  assert.equal(errore.textContent, 'Il blocco non è cambiato. Riprova o scrivilo in un altro modo.');
  assert.equal(campo(nodo).value, 'aggiungi il totale');
  const riprova = [...nodo.querySelectorAll('.gu__modifica button')].find((b) => b.textContent === 'Riprova');
  assert.ok(riprova);
  clic(riprova);
  await dopo();
  assert.equal(h.inviate.length, 2, '«Riprova» sends again');
  /* refused before the turn starts (a file still uploading): the same error, nothing waits */
  const r = ospite({ rifiuta: true });
  const altro = monta(r).nodo;
  clic(voceDelMenu(altro, 'modifica'));
  scrivi(altro, 'aggiungi il totale').dispatchEvent(tasto('Enter'));
  await dopo();
  assert.ok(altro.querySelector('.gu__modifica-errore'));
  assert.equal(altro.querySelector('.gu__modifica-attesa'), null);
});

test('UIG-247.9 «Annulla» after the edit adds a «ritorno» version: v3 back to v1, nothing deleted, v2 still listed', async () => {
  const h = ospite();
  const { nodo, cambi } = monta(h);
  clic(voceDelMenu(nodo, 'modifica'));
  scrivi(nodo, 'ordina').dispatchEvent(tasto('Enter'));
  arrivaV2(nodo);
  h.fine(true);
  await dopo();
  clic(nodo.querySelector('.gu__modifica-esito button'));
  const storico = nodo.__storico;
  assert.deepEqual(storico.voci.map((v) => [v.versione, v.origine]), [[1, 'modello'], [2, 'modello'], [3, 'ritorno']]);
  assert.equal(versioneCorrente(storico).aVersione, 1);
  assert.equal(cambi.length, 1, 'the host saves the return, like «Torna alla v1»');
  assert.equal(nodo.querySelector('.gu__modifica-esito').textContent, '✓ Tornato com’era prima · la v2 resta in «Versioni»');
});

test('UIG-247.10 turn in progress: «Modifica» disabled with «Aspetta la fine della risposta»; it wakes when the turn ends', async () => {
  const h = ospite({ occupato: true });
  const { nodo } = monta(h);
  clic(voceDelMenu(nodo, 'modifica'));
  const invia = () => [...nodo.querySelectorAll('.gu__modifica button')].find((b) => b.textContent === 'Modifica');
  assert.equal(invia().disabled, true);
  assert.equal(nodo.querySelector('.gu__modifica-nota').textContent, 'Aspetta la fine della risposta');
  scrivi(nodo, 'aggiungi il totale').dispatchEvent(tasto('Enter'));
  await dopo();
  assert.equal(h.inviate.length, 0, 'nothing sent during a turn');
  h.occupato = false;
  scrivi(nodo, 'aggiungi il totale');
  assert.equal(invia().disabled, false);
  assert.equal(nodo.querySelector('.gu__modifica-nota'), null);
  campo(nodo).dispatchEvent(tasto('Enter'));
  await dopo();
  assert.equal(h.inviate.length, 1);
});

test('UIG-247.12 local model: the mockup warning under the field, and the placeholder', () => {
  const h = ospite({ locale: true });
  const { nodo } = monta(h);
  clic(voceDelMenu(nodo, 'modifica'));
  assert.equal(nodo.querySelector('.gu__modifica-avviso').textContent, 'Con un modello locale la modifica arriva come blocco nuovo nella risposta: questo resta com’è.');
  assert.equal(campo(nodo).getAttribute('placeholder'), 'Scrivi cosa cambiare');
});

/* the mockup, case «Modello locale»: ONLY the question, the field and the warning — no row of buttons, no hint; Enter sends */
const soloCampoEAvviso = (nodo) => {
  const pannello = nodo.querySelector('.gu__modifica');
  assert.deepEqual([...pannello.children].map((x) => x.className), ['gu__modifica-etichetta', 'gu__modifica-campo', 'gu__modifica-avviso']);
  assert.equal(pannello.querySelector('.gu__modifica-etichetta').textContent, 'Cosa cambio in questo blocco?');
  assert.equal(pannello.querySelectorAll('button').length, 0, 'no buttons');
};
test('UIG-247.15 local model: the mockup panel (question, field, warning, no buttons); Enter sends; the turn ends and the field closes, no error', async () => {
  const h = ospite({ locale: true });
  const { nodo } = monta(h);
  clic(voceDelMenu(nodo, 'modifica'));
  soloCampoEAvviso(nodo);
  scrivi(nodo, 'aggiungi il totale').dispatchEvent(tasto('Enter'));
  await dopo();
  assert.equal(h.inviate.length, 1);
  assert.equal(h.inviate[0].nuovo, true, 'the host is told: the change comes as a NEW block in the answer');
  assert.ok(nodo.querySelector('.gu__modifica-attesa'), 'the wait row, as for a cloud model');
  h.fine(true);
  await dopo();
  assert.equal(nodo.querySelector('.gu__modifica-errore') === null, true, 'no «Il blocco non è cambiato»: this block stays as it is by design');
  assert.equal(nodo.querySelector('.gu__modifica') === null, true, 'the field closes');
  /* a turn is running: Enter does not send, and the mockup note says why (the only addition to the panel) */
  const o = ospite({ locale: true, occupato: true });
  const altro = monta(o).nodo;
  clic(voceDelMenu(altro, 'modifica'));
  scrivi(altro, 'aggiungi il totale').dispatchEvent(tasto('Enter'));
  await dopo();
  assert.equal(o.inviate.length, 0);
  assert.equal(altro.querySelector('.gu__modifica-nota').textContent, 'Aspetta la fine della risposta');
  assert.equal(altro.querySelectorAll('.gu__modifica button').length, 0, 'round 3: the note alone, no «Modifica» button even while busy');
  o.occupato = false;
  campo(altro).dispatchEvent(new Event('input', { bubbles: true }));
  assert.equal(altro.querySelector('.gu__modifica-nota') === null, true);
  soloCampoEAvviso(altro);
});

test('UIG-247.16 a block with no name (local model, child agent) has «Modifica» too: the local path, with the block text for the model', async () => {
  const h = ospite();
  const doc = documento();
  const testo = corpo('01-tabella');
  const senzaNome = disegnaBlocco(leggi(testo), { document: doc, testo, modifica: h.modifica });
  doc.body.append(senzaNome);
  clic(voceDelMenu(senzaNome, 'modifica'));
  soloCampoEAvviso(senzaNome);
  scrivi(senzaNome, 'aggiungi il totale').dispatchEvent(tasto('Enter'));
  await dopo();
  assert.equal(h.inviate.length, 1);
  const [r] = h.inviate;
  assert.equal(r.nome, '');
  assert.equal(r.nuovo, true);
  assert.equal(r.testo, testo, 'the model cannot reach an unnamed block by name: it gets its text');
  assert.equal(r.titolo, senzaNome.getAttribute('aria-label'));
  h.fine(true);
  await dopo();
  assert.equal(senzaNome.querySelector('.gu__modifica') === null, true);
  /* AL CONTRARIO: a named block with a cloud model keeps the in-place path */
  const n = ospite();
  const { nodo } = monta(n);
  clic(voceDelMenu(nodo, 'modifica'));
  assert.ok(nodo.querySelector('.gu__modifica-tasti'));
  scrivi(nodo, 'x').dispatchEvent(tasto('Enter'));
  await dopo();
  assert.equal(n.inviate[0].nuovo, false);
});

test('UIG-247.18 an unnamed block with a cloud model: a neutral warning, never «Con un modello locale…»; a local model keeps it', () => {
  const avviso = (nodo) => nodo.querySelector('.gu__modifica-avviso').textContent;
  const senzaNome = (h) => {
    const doc = documento();
    const testo = corpo('01-tabella');
    const nodo = disegnaBlocco(leggi(testo), { document: doc, testo, modifica: h.modifica });
    doc.body.append(nodo);
    clic(voceDelMenu(nodo, 'modifica'));
    return nodo;
  };
  const cloud = senzaNome(ospite());
  soloCampoEAvviso(cloud);
  assert.equal(avviso(cloud), 'La modifica arriva come blocco nuovo nella risposta: questo resta com’è.');
  const locale = senzaNome(ospite({ locale: true }));
  assert.equal(avviso(locale), 'Con un modello locale la modifica arriva come blocco nuovo nella risposta: questo resta com’è.');
  const { nodo } = monta(ospite({ locale: true }));
  clic(voceDelMenu(nodo, 'modifica'));
  assert.equal(avviso(nodo), 'Con un modello locale la modifica arriva come blocco nuovo nella risposta: questo resta com’è.');
  impostaLingua('en');
  try {
    assert.equal(avviso(senzaNome(ospite())), 'The change comes as a new block in the answer: this one stays as it is.');
  } finally { impostaLingua('it'); }
});

test('UIG-247.17 the chat host is wired to `creaModificaDellaChat` (its behaviour: blocchi-modifica-giro-4.test.mjs, G4.invia and G4.D2)', () => {
  const app = readFileSync(new URL('../../src/legacy/app.js', import.meta.url), 'utf8');
  assert.match(app, /invia: \(richiesta\) => modificaDellaChat\.invia\(richiesta\)/u);
  assert.match(app, /creaModificaDellaChat\(\{[^\n]*sequenza: \(\) => ultimaSequenzaVista\(state\.realSession\.sequenzeViste\) \}\)/u, 'round 5: the last sequence seen at the send');
  assert.match(app, /modificaDellaChat\.evento\(evento, \{ inRigiocata: state\.realSession\.inRigiocata === true, sessione: sessioneDegliEventi \?\? state\.realSession\.id \}\)/u);
});

test('UIG-247.13 «Scrivi nel compositore» hands the words to the composer and closes the field', () => {
  const h = ospite();
  const passati = h.composti;
  const { nodo } = monta(h);
  clic(voceDelMenu(nodo, 'modifica'));
  scrivi(nodo, 'aggiungi il totale');
  clic([...nodo.querySelectorAll('.gu__modifica button')].find((b) => b.textContent === 'Scrivi nel compositore'));
  assert.equal(passati.length, 1);
  assert.equal(passati[0].nome, 'b1');
  assert.equal(passati[0].istruzione, 'aggiungi il totale');
  assert.equal(nodo.querySelector('.gu__modifica'), null);
  assert.equal(h.inviate.length, 0);
});

test('UIG-247.14 every new text exists in Italian and English', () => {
  const chiavi = ['entry', 'question', 'send', 'cancel', 'composer', 'hint', 'placeholder', 'local', 'newBlock', 'busy', 'waiting', 'stop', 'failed', 'retry', 'done', 'undo', 'undone'];
  for (const k of chiavi) {
    impostaLingua('en');
    const en = t(`blocchi.edit.${k}`, { n: 2, s: 4 });
    impostaLingua('it');
    const it = t(`blocchi.edit.${k}`, { n: 2, s: 4 });
    assert.notEqual(en, `blocchi.edit.${k}`, k);
    assert.notEqual(it, `blocchi.edit.${k}`, k);
  }
});

/*
 * Cura 247 «esito visibile» (judge v3828, 14/12/2026): when «Modifica…» ends the chat went to the BOTTOM (the reply's follow), and the
 * block's outcome row («✓ Modificato… · Annulla») stayed out of sight. The end of the edit hands the row to the host (`esitoInVista`),
 * which stops the follow and brings it into view under the sticky question (its `scroll-padding-top`, `domanda-appiccicata.js`).
 * Hermes stops the stick-to-bottom while an inline edit holds (`thread/list.tsx:870-880`) and jumps to the pending item, not the
 * bottom (`scroll-to-bottom-button.tsx:115-118`); Codex keeps the edited cell visible (`app_backtrack.rs:372-374`).
 */
test('UIG-247.19 the end of the edit brings the outcome row into view through the host; no outcome, no move', async () => {
  const h = ospite();
  const mostrate = [];
  h.modifica.esitoInVista = (riga) => { mostrate.push(riga); };
  const { nodo } = monta(h);
  clic(voceDelMenu(nodo, 'modifica'));
  scrivi(nodo, 'ordina').dispatchEvent(tasto('Enter'));
  arrivaV2(nodo);
  assert.equal(mostrate.length, 0, 'nothing moves while it waits');
  h.fine(true);
  await dopo();
  assert.equal(mostrate.length, 1, 'once, at the end');
  assert.equal(mostrate[0], nodo.querySelector('.gu__modifica-esito'), 'the outcome row, drawn and in the block');
  arrivaV2(nodo); // a later redraw of the block keeps the row but never moves the chat again
  assert.equal(mostrate.length, 1);
  /* the turn ends with no new version: an error under the block, the field has the focus, no outcome row to show */
  const g = ospite();
  const altre = [];
  g.modifica.esitoInVista = (riga) => { altre.push(riga); };
  const secondo = monta(g).nodo;
  clic(voceDelMenu(secondo, 'modifica'));
  scrivi(secondo, 'ordina').dispatchEvent(tasto('Enter'));
  g.fine(true);
  await dopo();
  assert.equal(altre.length, 0);
});

test('UIG-247.20 a host without `esitoInVista` still brings the row into view (nearest), and the chat host wires it to stop the follow', async () => {
  const h = ospite();
  const { nodo, doc } = monta(h);
  const proto = Object.getPrototypeOf(doc.body);
  const chiamate = [];
  proto.scrollIntoView = function (o) { chiamate.push([this, o]); };
  try {
    clic(voceDelMenu(nodo, 'modifica'));
    scrivi(nodo, 'ordina').dispatchEvent(tasto('Enter'));
    arrivaV2(nodo);
    h.fine(true);
    await dopo();
    const esito = nodo.querySelector('.gu__modifica-esito');
    assert.deepEqual(chiamate.filter(([n]) => n === esito).map(([, o]) => o), [{ block: 'nearest' }]);
  } finally { delete proto.scrollIntoView; }
  const app = readFileSync(new URL('../../src/legacy/app.js', import.meta.url), 'utf8');
  const gancio = app.slice(app.indexOf('esitoInVista: (riga) =>'));
  assert.ok(app.includes('esitoInVista: (riga) =>'), 'the chat host gives the hook');
  const corpoGancio = gancio.slice(0, gancio.indexOf('\n      },'));
  assert.match(corpoGancio, /streamingAutoFollow = false/u, 'the follow stops: the end of the turn never wins over the row');
  assert.match(corpoGancio, /streamingLastTargetTop = null/u, 'our own jump is never taken for «still at the bottom»');
  assert.match(corpoGancio, /scrollIntoView\?\.\(\{ block: 'end'/u, 'the block above the row stays in view');
  assert.match(corpoGancio, /pubblicaSegui\(\);/u, 'the «back to the bottom» state is published');
  assert.match(corpoGancio, /r\.top >= v\.top \+ \(parseFloat\(sc\.style\.scrollPaddingTop\) \|\| 0\)[^\n]*\) return;/u, 'a row in sight under the sticky band does not move');
});
