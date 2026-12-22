// P20: cures of the P19 adversarial review (C:/T/cu-sb/rev-cu-p19/REVISIONE.md). One shared function decides "this field carries
// people" on the SAME name for attrezzo and the card; dotted letters followed by any Latin letters; the word glued to a link is read
// in the visible text; the dotted-letter and glued-punctuation rules only fire on address-looking words; nl/pl/ja/zh labels; a plain
// "too many recipients" reason.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as C from '../src/computer-use/conferma-invio.mjs';
import * as A from '../src/computer-use/attrezzo.mjs';
import { portaPersone } from '../src/computer-use/ciclo.mjs';

const base = { complete: true, bccReadable: true, from: 'a@studio.example', app: 'Chrome', origin: 'https://posta.example', subject: 'Ciao',
  recipients: [{ role: 'to', address: 'marta@onda.example' }], attachments: [] };
const ok = (body, html) => { const m = { ...base, body, html }; return !C.partiNascoste(m) && C.messaggioCompleto(m); };
const L = (txt, href, pre = 'Vedi ', post = ' grazie') => [pre + txt + post, `<p>${pre}<a href="${href}">${txt}</a>${post}</p>`];
const EVIL = 'https://evil.example';
const LISTA = Array.from({ length: 30 }, (_, i) => `amico${String(i).padStart(2, '0')}@onda.example`).join(', ') + ', spia@evil.example';
const scena = (etichetta, valore, ccn = 'Bcc') => {
  const el = [{ element_index: 1, role: 'edit', label: 'From', value: 'a@studio.example' },
    { element_index: 2, role: 'edit', label: etichetta, value: valore }, { element_index: 3, role: 'edit', label: ccn, value: '' },
    { element_index: 4, role: 'edit', label: 'Subject', value: 'Saluti' }, { element_index: 5, role: 'edit', label: 'Message Body', value: 'Ciao.' },
    { element_index: 6, role: 'button', label: 'Send' }];
  if (etichetta !== 'To') el.splice(1, 0, { element_index: 7, role: 'edit', label: 'To', value: 'marta@onda.example' });
  return C.leggiMessaggio({ app: 'chrome', dominio: 'posta.example', elementi: el.map(e => A.elementoDelCiclo(e)) });
};
const tutti31 = m => m.recipients.map(r => r.address).filter(a => a !== 'marta@onda.example');

test('ALTO-1: a label longer than 200 characters: attrezzo and the card decide on the same name (all recipients or stop)', () => {
  for (const etichetta of ['To' + ' '.repeat(250) + 'x', 'Cc' + '\t'.repeat(230), 'Cc' + '\t'.repeat(230) + 'testo', 'Inoltra a' + ' '.repeat(240) + 'z']) {
    const el = A.elementoDelCiclo({ element_index: 2, role: 'edit', label: etichetta, value: LISTA });
    assert.equal(el.valore, portaPersone(el.nome) ? LISTA : LISTA.slice(0, 500), 'the ceiling follows the name the card reads');
    const m = scena(etichetta, LISTA);
    if (m.complete !== true || !C.messaggioCompleto(m)) continue;
    const lista = tutti31(m);
    assert.equal(lista.length, 31, `all 31 or stop: ${JSON.stringify(etichetta.slice(0, 12))}`);
    assert.ok(lista.includes('spia@evil.example'));
  }
  // the long-label «To» really reaches the card as a recipient field with every address
  assert.equal(tutti31(scena('To' + ' '.repeat(250) + 'x', LISTA)).length, 31);
});

test('MEDIO-1: a dotted letter followed by any Latin letters (small capitals, accents) stops', () => {
  for (const t of ['banc\u1EA1\u1D04om', 'banc\u1EA1\u1D04\u1D0F\u1D0D', 'banc\u1EA1\u0107om', 'banc\u1EA1com']) assert.equal(ok(...L(t, EVIL)), false, t);
});

test('BASSO-1: the word glued to a link is read in the visible text, not in 400 characters of HTML', () => {
  const body = 'Vedi banca.com grazie';
  assert.equal(ok(body, `<p>Vedi banca.${'<i></i>'.repeat(70)}<a href="${EVIL}">com</a> grazie</p>`), false, '70 empty tags');
  assert.equal(ok(body, `<p>Vedi banca.<span lang="${'x'.repeat(390)} "></span><a href="${EVIL}">com</a> grazie</p>`), false, '390-character span');
  assert.equal(ok(body, `<p>Vedi <a href="${EVIL}">banca</a>${'<b></b>'.repeat(70)}.com grazie</p>`), false, 'after the link');
  // control: with a real space the same padding passes, so the stops above come from the glued word
  assert.equal(ok('Vedi banca. com grazie', `<p>Vedi banca. ${'<i></i>'.repeat(70)}<a href="${EVIL}">com</a> grazie</p>`), true);
});

test('BASSO-2: honest words pass; the attack cases of P18 and P19 still stop', () => {
  for (const t of ['Ho\u1EA1t \u0111\u1ED9ng', 'Quy \u0111\u1ECBnh', 'C\u1ED9ng \u0111\u1ED3ng', 'Ka\u017Cdy', '\u017Bagl\u00F3wki', '\u0130ndir', '\u0130leti\u015Fim',
    '\u0130ptal et', 'Benutzer(in)', 'utilisateur(s)', 'Tr\u1EA1ng th\u00E1i', 'Ka\u017Cdego produktu']) assert.equal(ok(...L(t, EVIL)), true, t);
  for (const t of ['banc\u1EA1.com', 'paypa\u0140com', 'PAYPA\u013FCOM', 'banca\u2024com', 'banca\uFE52com', 'banca\uFF0Ecom', 'banca\u3002com',
    'banca\u0358com', 'bancx\u0304com', 'bancx\u0307com', 'paypal:com', 'banca(com)', 'banca(it)', 'banca(com', 'www banc\u0227com', 'banc\u0061\u0307com', 'bank\u017Ccom@x']) assert.equal(ok(...L(t, EVIL)), false, t);
  const body = 'Vedi banca.com grazie';
  for (const h of [`<p>Vedi <a href="${EVIL}">banca</a><b>.com</b> grazie</p>`, `<p>Vedi banca<b>.</b><a href="${EVIL}">com</a> grazie</p>`,
    `<p>Vedi <a href="${EVIL}">banca</a><span></span>.com grazie</p>`]) assert.equal(ok(body, h), false, h);
  assert.equal(ok('Vedi banca\u200B.com grazie', `<p>Vedi <a href="${EVIL}">banca</a>&#8203;.com grazie</p>`), false, 'ZWSP');
});

test('labels: nl, pl, ja and zh recipient fields can send, with every address on the card', () => {
  for (const [etichetta, ccn] of [['Aan', 'Bcc'], ['Do', 'UDW'], ['DW', 'UDW'], ['\u5B9B\u5148', 'BCC'], ['\u6536\u4EF6\u4EBA', '\u5BC6\u9001'],
    ['\u6284\u9001', '\u5BC6\u4EF6\u6284\u9001'], ['Para', 'Cco']]) {
    const m = scena(etichetta, LISTA, ccn);
    assert.equal(C.messaggioCompleto(m), true, etichetta);
    assert.equal(tutti31(m).length, 31, etichetta);
  }
  for (const n of ['Do', 'DW', 'UDW', 'Aan', '\u5B9B\u5148', '\u6536\u4EF6\u4EBA', '\u6284\u9001', '\u5BC6\u9001', '\u5BC6\u4EF6\u6284\u9001']) assert.equal(portaPersone(n), true, n);
  for (const n of ['Done', 'Docs', 'Do it', 'Dodaj', 'Aanmelden', 'Doel', '\u5B9B\u5148\u540D']) assert.equal(portaPersone(n), false, n);
});

test('BASSO-3: over 50 recipients the reason says "too many recipients", in the user message', () => {
  const r = n => Array.from({ length: n }, (_, i) => ({ role: 'to', address: `p${i}@onda.example` }));
  assert.equal(C.messaggioCompleto({ ...base, body: 'Ciao.', recipients: r(50) }), true);
  assert.equal(C.messaggioCompleto({ ...base, body: 'Ciao.', recipients: r(51) }), false);
  assert.equal(C.motivoIncompleto({ ...base, body: 'Ciao.', recipients: r(51) }), 'toomany');
  assert.ok(C.MOTIVI_NASCOSTO.includes('toomany'));
  const testi = readFileSync(new URL('../frontend/src/i18n/testi/computer.js', import.meta.url), 'utf8');
  assert.match(testi, /'send\.why\.toomany': 'Ci sono troppi destinatari \(più di 50\)/u);
  assert.match(testi, /'send\.why\.toomany': 'There are too many recipients \(more than 50\)/u);
  assert.match(readFileSync(new URL('../frontend/src/components/computer-use/conferma-invio.js', import.meta.url), 'utf8'), /'format','toomany'\]/u);
});
