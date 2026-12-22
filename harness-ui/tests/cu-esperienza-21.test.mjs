// P21: cures of the P20 adversarial review (C:/T/cu-sb/rev-cu-p20/REVISIONE.md). Thin and zero-width spaces stay inside the word
// glued to a link; a non-person value in a recipient-named field stops with the "extra" reason; inclusive forms like
// "Freund(in)nen" pass while "paypal(s).com" and friends still stop.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as C from '../src/computer-use/conferma-invio.mjs';
import * as A from '../src/computer-use/attrezzo.mjs';

const base = { complete: true, bccReadable: true, from: 'a@studio.example', app: 'Chrome', origin: 'https://posta.example', subject: 'Ciao',
  recipients: [{ role: 'to', address: 'marta@onda.example' }], attachments: [] };
const ok = (body, html) => { const m = { ...base, body, html }; return !C.partiNascoste(m) && C.messaggioCompleto(m); };
const EVIL = 'https://evil.example';
const L = (txt, pre = 'Vedi ', post = ' grazie') => [pre + txt + post, `<p>${pre}<a href="${EVIL}">${txt}</a>${post}</p>`];
const scena = (campi) => {
  const el = [{ element_index: 1, role: 'edit', label: 'From', value: 'a@studio.example' },
    { element_index: 2, role: 'edit', label: 'To', value: 'marta@onda.example' },
    ...campi.map((c, i) => ({ element_index: 10 + i, role: 'edit', ...c })), { element_index: 3, role: 'edit', label: 'Bcc', value: '' },
    { element_index: 4, role: 'edit', label: 'Subject', value: 'Saluti' }, { element_index: 5, role: 'edit', label: 'Message Body', value: 'Ciao.' },
    { element_index: 6, role: 'button', label: 'Send' }];
  return C.leggiMessaggio({ app: 'chrome', dominio: 'posta.example', elementi: el.map(e => A.elementoDelCiclo(e)) });
};
const passa = m => m.complete === true && C.messaggioCompleto(m);

test('BASSO-1: a thin or zero-width space next to the link does not split the glued word', () => {
  for (const [cp, nome] of [['8202', 'hair'], ['8201', 'thin'], ['8239', 'narrow no-break'], ['8203', 'zero width'], ['8287', 'math'], ['8200', 'punctuation']]) {
    const ch = String.fromCodePoint(Number(cp));
    assert.equal(ok(`Vedi banca.${ch}com grazie`, `<p>Vedi banca.&#${cp};<a href="${EVIL}">com</a> grazie</p>`), false, `${nome} before the link`);
    assert.equal(ok(`Vedi banca${ch}.com grazie`, `<p>Vedi <a href="${EVIL}">banca</a>&#${cp};.com grazie</p>`), false, `${nome} after the link`);
  }
  assert.equal(ok('Vedi banca.\u200Acom grazie', `<p>Vedi banca.\u200A<a href="${EVIL}">com</a> grazie</p>`), false, 'raw U+200A');
  // honest text: a normal space, a no-break space, a line break or a block still separate the words
  assert.equal(ok('Vedi il sito grazie', `<p>Vedi <a href="${EVIL}">il sito</a> grazie</p>`), true);
  assert.equal(ok('Vedi banca. com grazie', `<p>Vedi banca. <a href="${EVIL}">com</a> grazie</p>`), true);
  assert.equal(ok('Vedi banca.\u00A0com grazie', `<p>Vedi banca.&nbsp;<a href="${EVIL}">com</a> grazie</p>`), true);
  assert.equal(ok('Vedi banca.\ncom grazie', `<p>Vedi banca.<br><a href="${EVIL}">com</a> grazie</p>`), true);
  assert.equal(ok('Leggi il sito\noggi', `<p>Leggi il <a href="${EVIL}">sito</a></p><p>oggi</p>`), true);
});

test('BASSO-2: a date or a number in a recipient-named field stops with the "extra" reason, not "parts"', () => {
  for (const [label, value] of [['Do', '20.12.2026'], ['DW', '123'], ['Do', '09:00'], ['UDW', '42']]) {
    const m = scena([{ label, value }]);
    assert.equal(passa(m), false, `${label} = ${value} still stops`);
    assert.equal(C.motivoIncompleto(m), 'extra', `${label} = ${value}`);
  }
  // a recipient field with a name but no address is still a recipient that cannot be read in full
  const nome = scena([{ label: 'Cc', value: 'Mario Rossi' }]);
  assert.equal(passa(nome), false);
  assert.notEqual(C.motivoIncompleto(nome), 'extra');
  // a real Polish recipient still passes
  const vero = scena([{ label: 'Do', value: 'marta2@onda.example' }]);
  assert.equal(passa(vero), true);
});

test('BASSO-3: inclusive forms with letters after the bracket pass; bracketed domains still stop', () => {
  for (const t of ['Freund(in)nen', 'amigo(a)s', 'ami(e)s', 'Kund(en)', 'Mitarbeiter(innen)', 'bank(en)'])
    assert.equal(ok(...L(t)), true, t);
  for (const t of ['paypal(s).com', 'banca(in).it', 'banca(it)', 'banca(.)com', 'banca[.]com', 'banca(dot)com', 'bank(com', 'paypal/com',
    'paypal_com', 'banca)com', 'Freund(in)nen.com', 'ami(e)s.fr', 'www.ami(e)s'])
    assert.equal(ok(...L(t)), false, t);
  // glued text around the link counts too
  assert.equal(ok('Vedi paypal(s).com grazie', `<p>Vedi <a href="${EVIL}">paypal(s)</a>.com grazie</p>`), false);
  assert.equal(ok('Vedi Freund(in)nen grazie', `<p>Vedi <a href="${EVIL}">Freund(in)</a>nen grazie</p>`), true);
});
