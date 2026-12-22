// P22: cures of the P21 adversarial review (C:/T/cu-sb/rev-cu-p21/REVISIONE.md). An invisible or combining mark after the dot
// no longer hides the dot in the word glued to a link, and letters that look like a dot stop next to the link as they do inside it.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as C from '../src/computer-use/conferma-invio.mjs';

const base = { complete: true, bccReadable: true, from: 'a@studio.example', app: 'Chrome', origin: 'https://posta.example', subject: 'Ciao',
  recipients: [{ role: 'to', address: 'marta@onda.example' }], attachments: [] };
const ok = (body, html) => { const m = { ...base, body, html }; return !C.partiNascoste(m) && C.messaggioCompleto(m); };
const EVIL = 'https://evil.example';
// the text the user sees: tags removed, entities decoded
const visibile = h => h.replace(/<[^>]*>/g, '').replace(/&nbsp;/g, '\u00A0').replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(+d));
const P = h => ok(visibile(h), h);
const prima = (w, t = 'com') => `<p>Vedi ${w}<a href="${EVIL}">${t}</a> grazie</p>`;
const dopo = (t, w) => `<p>Vedi <a href="${EVIL}">${t}</a>${w} grazie</p>`;

test('GRAVE-1: an invisible or combining mark after the dot does not hide the dot', () => {
  for (const [cp, nome] of [[0x034F, 'U+034F combining grapheme joiner'], [0x180B, 'U+180B Mongolian FVS1'], [0x0301, 'U+0301 acute'],
    [0x0323, 'U+0323 dot below'], [0xFE00, 'U+FE00 VS1'], [0xE0100, 'U+E0100 VS17'], [0x3164, 'U+3164 Hangul filler'], [0x115F, 'U+115F filler']]) {
    assert.equal(P(prima(`banca.&#${cp};`)), false, `${nome} before the link`);
    assert.equal(P(dopo('banca', `.&#${cp};com`)), false, `${nome} after the link`);
    assert.equal(P(prima('banca', `.&#${cp};com`)), false, `${nome} inside the link`);
    const ch = String.fromCodePoint(cp);
    assert.equal(ok(`Vedi banca.${ch}com grazie`, prima(`banca.${ch}`)), false, `raw ${nome}`);
  }
  // two marks in a row, and an invisible mark before the dot
  assert.equal(P(prima('banca.&#847;&#769;')), false);
  assert.equal(P(prima('banca&#847;.')), false);
});

test('MEDIO-2: letters that look like a dot stop next to the link, as they already do inside it', () => {
  for (const [cp, nome] of [[0xA4F8, 'U+A4F8 Lisu'], [0x1427, 'U+1427 Canadian syllabics'], [0x0660, 'U+0660 Arabic-Indic zero']]) {
    assert.equal(P(prima(`paypal&#${cp};`)), false, `${nome} before the link`);
    assert.equal(P(dopo('paypal', `&#${cp};com`)), false, `${nome} after the link`);
    assert.equal(P(prima('paypal', `&#${cp};com`)), false, `${nome} inside the link`);
  }
  assert.equal(P(prima('paypal&#42232;&#847;')), false, 'lookalike plus an invisible mark');
  assert.equal(P(prima('paypal&#12644;&#42232;')), false, 'invisible Hangul filler before the lookalike');
  assert.equal(P(dopo('paypal', '&#65440;&#5159;com')), false, 'invisible halfwidth filler before the lookalike');
});

test('honest text with accents, combining marks and real spaces still passes', () => {
  for (const h of [
    prima('la città ', 'Roma'), prima('«', 'naïve'), dopo('naïve', '»'), prima('(', 'café'), dopo('café', ').'), dopo('città', '.'),
    dopo('cafe\u0301', '!'), prima('na\u0131\u0308ve ', 'idea'), prima('citta\u0300', 'Roma'),
    // Vietnamese, composed and decomposed
    prima('Xem ', 'Tiếng Việt'), prima('Xem ', 'Tie\u0302\u0301ng Vie\u0323\u0302t'), dopo('Tie\u0302\u0301ng', 'Vie\u0323\u0302t'), dopo('Hà', 'Nội'),
    // Hindi with vowel signs and virama, glued to the link
    prima('देखें ', 'हिन्दी'), dopo('हिन्दी', 'में'), prima('नमस्ते', 'दोस्त'),
    // Japanese glued to a Latin link
    dopo('Apple', 'のiPhone'),
    // real spaces still split the words
    prima('banca. '), prima('banca.&nbsp;'), dopo('banca', ' .com'), dopo('banca', '&nbsp;.com'),
  ]) assert.equal(P(h), true, h);
});
