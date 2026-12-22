/**
 * P15. The HTML body of a rich compose area (the Gmail «document» body) is readable for the send card.
 * The helper (cua-driver get_window_state, third-party Rust under native/aiutante-nativo) gives no HTML: this piece does not patch it.
 * What changes here is the reader: real webmail markup passes through a SMALL allowlist.
 *   dir: ltr/rtl/auto only on block elements; a direction that differs from the whole body is 'format'.
 *   class: only fixed Gmail and Outlook editor names, each on the elements where the editor puts it; gmail_quote and gmail_signature
 *   content goes onto the card as a quote or signature part. data-smartmail only as "gmail_signature" on a div.
 *   Everything else stays refused; inline style keeps the P14 harmless-CSS list.
 * Fake helper rows, no mail, no clicks.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { mkdtempSync } from 'node:fs';
import * as C from '../src/computer-use/conferma-invio.mjs';
import { elementoDelCiclo } from '../src/computer-use/attrezzo.mjs';
import { creaRegistroConsegna } from '../src/computer-use/consegna-pendente.mjs';

const el = (ref, ruolo, nome, extra = {}) => ({ ref, ruolo, nome, ...extra });
const LINK = 'https://drive.example/d/42';
// Gmail compose innerHTML: root div dir=ltr, gmail_default lines, an autolinked URL, the signature prefix and the signature div.
const GMAIL = `<div dir="ltr"><div class="gmail_default">Ciao Marta,</div><div class="gmail_default">ecco il preventivo: <a href="${LINK}">${LINK}</a></div>`
  + '<div><br></div><span class="gmail_signature_prefix">-- </span><br><div dir="ltr" class="gmail_signature" data-smartmail="gmail_signature">'
  + '<div dir="ltr">Mario Rossi<br>Studio Rossi</div></div></div>';
const VISTO = `Ciao Marta,\necco il preventivo: ${LINK}\n\n-- \nMario Rossi\nStudio Rossi`;
// the body row as the helper would give it (role document), through the same mapping the loop uses
const corpo = (html, value = VISTO) => ({ ...elementoDelCiclo({ element_index: 9, role: 'document', label: 'Corpo del messaggio', value, html }), ref: 'm' });
const scena = (html, value) => ({ app: 'chrome', dominio: 'mail.google.com', elementi: [
  el('da', 'campo', 'Da', { valore: 'mario@studio.example' }), el('a', 'campo', 'A', { valore: 'marta@onda.example' }),
  el('ccn', 'campo', 'Ccn', { valore: '' }), el('ogg', 'campo', 'Oggetto', { valore: 'Preventivo' }),
  corpo(html, value), el('l', 'collegamento', LINK), el('inv', 'pulsante', 'Invia')] });
const revisione = () => C.creaRevisioneInvio({ impostazioni: () => ({ sendReview: true }),
  registro: creaRegistroConsegna(join(mkdtempSync(join(tmpdir(), 'cu-p15-')), 'p')) });

test('P15-01 · a realistic Gmail compose body gives a card with the exact visible text, the link target and the signature part', () => {
  const m = C.leggiMessaggio(scena(GMAIL));
  assert.equal(m.html, GMAIL, 'the reader keeps the helper html as it is');
  assert.equal(C.partiNascoste(m), false, 'honest Gmail markup is not hidden');
  assert.deepEqual([m.complete, C.messaggioCompleto(m), m.why], [true, true, undefined]);
  const r = revisione().richiedi(m);
  assert.equal(r.ok, true, `card refused: ${r.reason}`);
  assert.equal(r.card.body, VISTO, 'the card shows the exact visible text');
  assert.deepEqual(r.card.links, [LINK], 'the card shows the link target');
  assert.deepEqual(r.card.parts, [{ kind: 'signature', text: 'Mario Rossi\nStudio Rossi' }], 'the signature is a part on the card');
  // a quoted block is shown on the card as a quote part
  const q = `<div dir="ltr"><div>Va bene.</div><div class="gmail_quote gmail_quote_container"><div dir="ltr" class="gmail_attr">Il giorno lun Marta ha scritto:<br></div>`
    + '<blockquote class="gmail_quote">Mi mandi il preventivo?</blockquote></div></div>';
  const mq = C.leggiMessaggio({ ...scena(q, 'Va bene.\nIl giorno lun Marta ha scritto:\nMi mandi il preventivo?'),
    elementi: scena(q, 'Va bene.\nIl giorno lun Marta ha scritto:\nMi mandi il preventivo?').elementi.filter(e => e.ref !== 'l') });
  assert.equal(C.messaggioCompleto(mq), true, 'a plain Gmail quote passes');
  assert.deepEqual(revisione().richiedi(mq).card.parts, [{ kind: 'quote', text: 'Il giorno lun Marta ha scritto:\nMi mandi il preventivo?' }]);
  // Outlook on the web
  const o = '<div class="elementToProof">Ciao Marta,</div><div class="elementToProof">a presto.</div>';
  assert.equal(C.partiNascoste({ body: 'Ciao Marta,\na presto.', html: o }), false, 'Outlook elementToProof passes');
});

test('P15-02 · class="gmail_default" plus style="font-size:0" is still refused', () => {
  for (const html of ['<div dir="ltr"><div class="gmail_default" style="font-size:0">Non </div>confermo il pagamento</div>',
    '<div class="gmail_default" style="font-size:0">Non confermo il pagamento</div>']) {
    const m = { body: 'Non confermo il pagamento', html };
    assert.deepEqual([C.partiNascoste(m), C.motivoIncompleto(m)], [true, 'hidden'], html);
  }
  const letto = C.leggiMessaggio(scena('<div class="gmail_default" style="font-size:0">Ciao</div>', 'Ciao'));
  assert.deepEqual([C.messaggioCompleto(letto), C.motivoIncompleto(letto)], [false, 'hidden']);
});

test('P15-03 · an unknown class, a known class on the wrong element, or any other attribute is refused', () => {
  for (const html of ['<div class="hidden-text">Ciao</div>', '<div class="gmail_default x">Ciao</div>', '<div class="Gmail_Default">Ciao</div>',
    '<div class="">Ciao</div>', '<span class="gmail_quote">Ciao</span>', '<span class="gmail_signature">Ciao</span>',
    '<div class="gmail_signature_prefix">Ciao</div>', '<p data-smartmail="gmail_signature">Ciao</p>', '<div data-smartmail="x">Ciao</div>',
    '<div id="x">Ciao</div>', '<span dir="ltr">Ciao</span>', '<div dir="rtl-x">Ciao</div>', '<div dir="">Ciao</div>',
    '<div class="gmail&#95;default">Ciao</div>']) {
    const m = { body: 'Ciao', html };
    assert.deepEqual([C.partiNascoste(m), C.messaggioCompleto({ ...m }), C.motivoIncompleto(m)], [true, false, 'hidden'], html);
  }
});

test('P15-04 · dir=rtl in the middle of the body is format; a whole rtl body in an rtl script passes', () => {
  const mezzo = '<div dir="ltr"><div>Pago </div><div dir="rtl">-1000</div><div> euro</div></div>';
  const m = { body: 'Pago -1000 euro', html: mezzo };
  assert.equal(C.motivoIncompleto(m), 'format');
  assert.equal(C.partiNascoste(m), true, 'a direction change never reaches the card');
  const letto = C.leggiMessaggio(scena(mezzo, 'Pago\n-1000\neuro'));
  assert.deepEqual([C.messaggioCompleto(letto), C.motivoIncompleto(letto)], [false, 'format']);
  // ltr inside an rtl body, auto over rtl text, rtl on a Latin-only body: format too
  for (const [html, body] of [['<div dir="rtl">שלום <div dir="ltr">-5</div></div>', 'שלום -5'], ['<div dir="auto">שלום -5</div>', 'שלום -5'],
    ['<div dir="rtl">Pago -1000 euro</div>', 'Pago -1000 euro'], ['<div dir="rtl">שלום</div><div>-5</div>', 'שלום -5']])
    assert.equal(C.motivoIncompleto({ body, html }), 'format', html);
  for (const [html, body] of [['<div dir="rtl"><div>שלום</div><div dir="rtl">מרתה</div></div>', 'שלום מרתה'],
    ['<div dir="auto">Ciao</div>', 'Ciao'], ['<div dir="ltr"><p dir="ltr">Ciao</p></div>', 'Ciao']]) {
    const x = { body, html };
    assert.equal(C.partiNascoste(x), false, html);
  }
});
