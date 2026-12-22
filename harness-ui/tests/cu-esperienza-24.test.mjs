// P24: cures of the P23 adversarial review (C:/T/cu-sb/rev-p23/REVISIONE.md). Dot-shaped letters are dots in the skeleton, the
// stray-letter rule also runs on the skeleton, the syllable exception is for true letters only, a combining mark of another script
// than its base letter is a dot, the separator scan is linear, and an ideographic full stop between two CJK letters is a space.
// One `it` per case, so every case reports on its own.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import * as C from '../src/computer-use/conferma-invio.mjs';

const base = { complete: true, bccReadable: true, from: 'a@studio.example', app: 'Chrome', origin: 'https://posta.example', subject: 'Ciao',
  recipients: [{ role: 'to', address: 'marta@onda.example' }], attachments: [] };
const ok = (body, html) => { const m = { ...base, body, html }; return !C.partiNascoste(m) && C.messaggioCompleto(m); };
const EVIL = 'https://evil.example';
// the text the user sees: tags removed, entities decoded
const visibile = h => h.replace(/<[^>]*>/g, '').replace(/&nbsp;/g, '\u00A0')
  .replace(/&#x([0-9a-f]+);/gi, (_, d) => String.fromCodePoint(parseInt(d, 16))).replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(+d));
const P = h => ok(visibile(h), h);
const L = t => `<a href="${EVIL}">${t}</a>`;
const prima = (w, t = 'com') => `<p>Vedi ${w}${L(t)} grazie</p>`;
const dopo = (t, w) => `<p>Vedi ${L(t)}${w} grazie</p>`;
const ferma = (nome, h) => it(`stops: ${nome}`, () => assert.equal(P(h), false, h));
const passa = (nome, h) => it(`passes: ${nome}`, () => assert.equal(P(h), true, h));
const CYR = '\u0441\u043E\u043C'; // «сом», Cyrillic lookalike of «com»
const hex = n => n.toString(16).toUpperCase();

describe('MEDIO-1: dot-shaped letters stop even with a lookalike or a styled neighbour', () => {
  for (const n of [0xA78F, 0x0971, 0x02D1, 0xA4FA, 0xA4FB]) {
    const x = String.fromCodePoint(n);
    ferma(`paypal U+${hex(n)} + Cyrillic link`, prima('paypal' + x, CYR));
    ferma(`paypal U+${hex(n)} + Latin link`, prima('paypal' + x));
    ferma(`link paypal, then U+${hex(n)} + Cyrillic`, dopo('paypal', x + CYR));
    ferma(`entity &#x${hex(n)}; + Cyrillic link`, prima(`paypal&#x${hex(n)};`, CYR));
    ferma(`mathematical bold paypal U+${hex(n)}`, prima('\u{1D429}\u{1D41A}\u{1D432}\u{1D429}\u{1D41A}\u{1D425}' + x, CYR));
    ferma(`Cherokee paypal U+${hex(n)}`, prima('\u13E2\u13AAY\u13E2\u13AA\u13DE' + x, CYR));
  }
  // a stray letter between a Latin letter and a Cyrillic lookalike is read on the skeleton
  for (const n of [0x0E50, 0x0ED0, 0x1810, 0x17E0, 0x0966, 0x0E46, 0x2092, 0x00BA])
    ferma(`paypal U+${hex(n)} + Cyrillic link`, prima('paypal' + String.fromCodePoint(n), CYR));
  ferma('Cyrillic paypal U+0E50 + Cyrillic link', prima('\u0440\u0430\u0443\u0440\u0430\u04CF\u0E50', CYR));
  // honest words of one script whose letters are partly lookalikes do not stop
  passa('Russian link text', `<p>${L('Смотрите')}</p>`);
  passa('Greek link text', `<p>${L('κλικ')} εδώ</p>`);
  passa('Greek word glued to a link', `<p>Τα νέα της ${L('Αθήνα')}ς.</p>`);
});

describe('MEDIO-2: the syllable exception is for true letters only, never digits or dot letters', () => {
  ferma('paypal U+0971 U+093C <a>com</a>', prima('paypal\u0971\u093C'));
  ferma('paypal U+0E50 U+0E3A <a>com</a>', prima('paypal\u0E50\u0E3A'));
  ferma('paypal U+17E0 U+17D2 <a>com</a>', prima('paypal\u17E0\u17D2'));
  ferma('paypal U+1040 U+103A <a>com</a>', prima('paypal\u1040\u103A'));
  ferma('paypal U+0966 U+0951 <a>com</a>', prima('paypal\u0966\u0951'));
  passa('Apple + Devanagari syllable + <a>iPhone</a>', prima('Apple\u0915\u093E', 'iPhone'));
});

describe('MEDIO-3: a combining mark of another script than its base letter is a dot', () => {
  for (const n of [0x1DFA, 0x20E8, 0x065C, 0x0742, 0x0902, 0x1E94A, 0x20DB, 0x0325, 0x0E4E, 0x1036, 0x0F82, 0x11001]) {
    const x = String.fromCodePoint(n);
    ferma(`paypal U+${hex(n)} <a>com</a>`, prima('paypal' + x));
    ferma(`<a>paypal</a> U+${hex(n)} com`, dopo('paypal', x + 'com'));
  }
  ferma('entity paypal&#x065c;<a>com</a>', prima('paypal&#x065c;'));
  // 20 honest words with their own marks: as link text and glued to a link of the same script
  const parole = ['नमस्ते', 'हिंदी', 'संदेश', 'धन्यवाद', 'कृपया', 'ขอบคุณ', 'ที่นี่', 'ภาษาไทย', 'สวัสดี', 'น้ำ',
    'မြန်မာ', 'မင်္ဂလာပါ', 'ကျေးဇူး', 'စာရွက်', 'ဒီမှာ', 'សួស្តី', 'អរគុណ', 'ឯកសារ', 'ភាសាខ្មែរ', 'ទីនេះ'];
  for (const w of parole) {
    passa(`link text ${w}`, `<p>Vedi ${L(w)} grazie</p>`);
    passa(`${w} glued around a link`, `<p>${w}${L(w)}${w}</p>`);
  }
});

describe('MEDIO-4: many marks in the link text are read in linear time', () => {
  it('ka + 50,000 anusvara in a link: under 100 ms', () => {
    const h = `<p>Vedi ${L('\u0915' + '\u0902'.repeat(50000))}</p>`;
    const t0 = performance.now(); P(h); const ms = performance.now() - t0;
    assert.ok(ms < 100, `${ms.toFixed(0)} ms`);
  });
  it('ka + 50,000 anusvara glued before a link: under 100 ms', () => {
    const h = `<p>Vedi \u0915${'\u0902'.repeat(50000)}${L('qui')}</p>`;
    const t0 = performance.now(); P(h); const ms = performance.now() - t0;
    assert.ok(ms < 100, `${ms.toFixed(0)} ms`);
  });
  it('50,000 \u00ab!\u00bb in a link: under 100 ms', () => {
    const h = `<p>Vedi ${L('a' + '!'.repeat(50000) + 'b')}</p>`;
    const t0 = performance.now(); P(h); const ms = performance.now() - t0;
    assert.ok(ms < 100, `${ms.toFixed(0)} ms`);
  });
  passa('link text of 2000 code points (4000 UTF-16 units)', `<p>Vedi ${L('\u{20000}'.repeat(2000))} grazie</p>`);
  passa('link text of 2000 plain letters', `<p>Vedi ${L('a'.repeat(2000))} grazie</p>`);
  ferma('link text of 2001 astral code points', `<p>Vedi ${L('\u{20000}'.repeat(2001))} grazie</p>`);
  ferma('link text of 2001 code points', `<p>Vedi ${L('a'.repeat(2001))} grazie</p>`);
  ferma('a separator after many marks still stops', prima('paypal' + '\u0301'.repeat(300) + '.'));
});

// P24b: a full stop that touches the link text is a dot again (UTS #46), see cu-esperienza-25-punto-cjk.test.mjs.
// P24c: a full stop anywhere in the word of the link is a dot, text in the middle too; these three have the shape of
// «工商银行。中<a>国</a>», so they stop (see cu-esperienza-26-cjk-testo-in-mezzo.test.mjs). A space after the full stop still passes.
describe('BASSO-1: an ideographic full stop in the word of the link is a dot', () => {
  ferma('Japanese sentence end, then text before a link', `<p>ありがとうございました。資料は${L('こちら')}です。</p>`);
  ferma('Chinese sentence end, then text before a link', `<p>会议结束了。请看${L('文件')}在这里。</p>`);
  ferma('halfwidth full stop between Japanese words', `<p>ありがとう｡資料は${L('こちら')}</p>`);
  ferma('Chinese full stop touching the link', `<p>会议结束了。${L('文件')}在这里</p>`);
  passa('Chinese full stop, a space, then text before a link', `<p>会议结束了。 请看${L('文件')}在这里。</p>`);
  ferma('Japanese full stop touching the link', `<p>ありがとうございました。${L('資料')}はこちらです。</p>`);
  ferma('halfwidth full stop touching the link', `<p>ありがとう｡${L('資料')}｡はこちら</p>`);
  ferma('paypal。<a>com</a>', prima('paypal\u3002'));
  ferma('paypal｡<a>com</a>', prima('paypal\uFF61'));
  ferma('<a>paypal</a>。com', dopo('paypal', '\u3002com'));
  ferma('資料。<a>com</a>', prima('資料\u3002'));
});
