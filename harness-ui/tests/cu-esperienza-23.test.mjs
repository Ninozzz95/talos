// P23: cures of the P22 adversarial review (C:/T/cu-sb/rev-p22/REVISIONE.md). The word glued to a link is read through a
// skeleton (NFKD, marks and invisible code points dropped, every dot-like character turned into «.», lookalike letters turned
// into Latin): a dot between two labels stops, whatever hides it. One `it` per case, so every case reports on its own.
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
const prima = (w, t = 'com') => `<p>Vedi ${w}<a href="${EVIL}">${t}</a> grazie</p>`;
const dopo = (t, w) => `<p>Vedi <a href="${EVIL}">${t}</a>${w} grazie</p>`;
const ferma = (nome, h) => it(`stops: ${nome}`, () => assert.equal(P(h), false, h));
const passa = (nome, h) => it(`passes: ${nome}`, () => assert.equal(P(h), true, h));

describe('ALTO-1: a mark after the dot and a second sign hide both dots', () => {
  ferma('banca.&#x301;.<a>com</a>', prima('banca.&#x301;.'));
  ferma('<a>banca</a>.&#x301;.com', dopo('banca', '.&#x301;.com'));
  ferma('paypal.&#x323;.<a>com</a>', prima('paypal.&#x323;.'));
  ferma('banca.&#x301;<a>banca.&#x301;.com</a> inside', prima('x ', 'banca.&#x301;.com'));
  for (const x of ['&#x2800;', '&#xe000;', '!', '?', '-', "'", '&#x2024;', '&#x37e;', '&#x2010;', '&#x10ffff;', '&#x3000;', '&#xa4f8;'])
    ferma(`banca.&#x301;${x}<a>com</a>`, prima(`banca.&#x301;${x}`));
  ferma('banca&#x378;&#x301;.<a>com</a>', prima('banca&#x378;&#x301;.'));
  ferma('paypal-&#x301;.<a>com</a>', prima('paypal-&#x301;.'));
});

describe('MEDIO-1: \' ! ? - before the dot', () => {
  for (const w of ['paypal-.', "paypal'.", 'paypal!.', 'paypal?.', 'paypal-&#x2024;', 'paypal?&#xff0e;', 'www-.paypal-.', 'paypal&#x2010;.', 'paypal--!?.'])
    ferma(`${w}<a>com</a>`, prima(w));
  ferma('<a>paypal</a>-.com', dopo('paypal', '-.com'));
});

describe('MEDIO-2: a lookalike letter next to a dot letter', () => {
  ferma('PAYPA&#xa4e1;&#xa4f8;<a>COM</a>', prima('PAYPA&#xa4e1;&#xa4f8;', 'COM'));
  ferma('<a>paypal</a>&#xa4f8;&#x441;om', dopo('paypal', '&#xa4f8;&#x441;om'));
  ferma('paypa&#x4cf;&#x660;<a>com</a>', prima('paypa&#x4cf;&#x660;'));
  ferma('paypa&#x4cf;&#x1427;<a>com</a>', prima('paypa&#x4cf;&#x1427;'));
  ferma('paypal&#xa4f8;&#x3bf;<a>com</a>', prima('paypal&#xa4f8;&#x3bf;'));
  ferma('paypal&#xa4f8;&#xa4f8;<a>com</a>', prima('paypal&#xa4f8;&#xa4f8;'));
});

describe('MEDIO-3: CJK letters shaped like a dot', () => {
  for (const c of ['318d', '119e', '11a2', '4e36', 'ffda', 'ffdb', 'ffdc'])
    ferma(`paypal&#x${c};<a>com</a>`, prima(`paypal&#x${c};`));
  ferma('<a>paypal</a>&#x318d;com', dopo('paypal', '&#x318d;com'));
});

describe('MEDIO-4: enclosed digits with a dot and dot marks', () => {
  for (const c of ['2488', '2490', '249b', '1f100', '1f101', '1f10a'])
    ferma(`paypa&#x${c};<a>com</a>`, prima(`paypa&#x${c};`));
  for (const c of ['302e', '302d', 'e4d', 'f35', '5c5', '5b4', '93c', '1df8', '324', '358'])
    ferma(`paypal&#x${c};<a>com</a>`, prima(`paypal&#x${c};`));
  ferma('<a>paypal</a>&#x302e;com', dopo('paypal', '&#x302e;com'));
});

describe('MEDIO-5: no quadratic scan before the link', () => {
  for (const [nome, riga] of [['digits 1٠', '1\u0660'], ['Latin ab', 'ab'], ['marks a\u0301', 'a\u0301']]) {
    it(`50k characters without a space before a link (${nome}) in under 200 ms`, () => {
      const h = `<p>${riga.repeat(25000)} <a href="${EVIL}">qui</a></p>`;
      const t = performance.now(); P(h); const ms = performance.now() - t;
      assert.ok(ms < 200, `${ms.toFixed(0)} ms`);
    });
  }
});

describe('corpus of the review: compatibility forms, CJK non-letters, legacy entities', () => {
  for (const c of ['ff10', '1d7ce', '2070', '2080', '3007', '2160', 'ba'])
    ferma(`paypa&#x${c};<a>com</a>`, prima(`paypa&#x${c};`));
  for (const c of ['30fc', '3005', '3161'])
    ferma(`paypal&#x${c};<a>com</a>`, prima(`paypal&#x${c};`));
  it('stops: banca&middot<a>com</a> (legacy entity without «;»)', () => {
    const h = prima('banca&middot');
    assert.equal(ok('Vedi banca&middotcom grazie', h), false, h);
  });
  ferma('paypal.&#x301;.com/ + 70 letters + <a>login</a>', prima('paypal.&#x301;.com/' + 'a'.repeat(70), 'login'));
});

describe('honest text keeps passing', () => {
  passa('it: la città <a>Roma</a>', prima('la città ', 'Roma'));
  passa('it: <a>perché</a>, dimmi', dopo('perché', ', dimmi'));
  passa("it: l'<a>amico</a>", prima("l'", 'amico'));
  passa('it: <a>Milano</a> è bella', dopo('Milano', ' è bella'));
  passa('vi: Xem <a>Tiếng Việt</a>', prima('Xem ', 'Tiếng Việt'));
  passa('vi: <a>Hà</a>Nội', dopo('Hà', 'Nội'));
  // «<a>Việt</a>Nam» keeps stopping, as on 3688d9288: «ệ» carries a dot below like «bancạcom»
  passa('hi: देखें <a>हिन्दी</a>', prima('देखें ', 'हिन्दी'));
  passa('hi: <a>हिन्दी</a>में', dopo('हिन्दी', 'में'));
  passa('hi: <a>iPhone</a>के', dopo('iPhone', 'के'));
  passa('hi: Appleका<a>iPhone</a>', prima('Appleका', 'iPhone'));
  passa('hi: नुक़्ता with nukta <a>link</a>', prima('ज़रूर ', 'link'));
  passa('ar: انظر <a>الرابط</a>', prima('انظر ', 'الرابط'));
  passa('ar: <a>رابط</a>هنا', dopo('رابط', 'هنا'));
  passa('ar: <a>iPhone</a>ات', dopo('iPhone', 'ات'));
  passa('he: <a>שָׁלוֹם</a>', prima('ראה ', 'שִׁיר'));
  passa('ja: <a>Apple</a>のiPhone', dopo('Apple', 'のiPhone'));
  passa('ja: 最新の<a>iPhone</a>', prima('最新の', 'iPhone'));
  passa('ja: <a>Google</a>ドライブ', dopo('Google', 'ドライブ'));
  passa('ja: こちら<a>link</a>', prima('こちら', 'link'));
  passa('zh: 请看<a>Apple</a>', prima('请看', 'Apple'));
  passa('zh: <a>iPhone</a>手机', dopo('iPhone', '手机'));
  passa('zh: <a>5G</a>网络', dopo('5G', '网络'));
  passa('ko: 여기<a>Samsung</a>', prima('여기', 'Samsung'));
  passa('ko: <a>Galaxy</a>폰', dopo('Galaxy', '폰'));
  passa('ko: <a>iPhone</a>을', dopo('iPhone', '을'));
  passa('th: <a>Apple</a>ที่นี่', dopo('Apple', 'ที่นี่'));
  passa('emoji VS16 after a space', dopo('Roma', ' ❤️'));
  passa('emoji VS16 glued', dopo('Roma', '❤️'));
  passa('emoji in the middle of a word', prima('ciao❤️amico ', 'qui'));
  passa('<a>filtro</a> 5µm', dopo('filtro', ' 5µm'));
  passa('<a>filtro</a>5µm', dopo('filtro', '5µm'));
  passa('price 5,99 €', dopo('offerta', ' 5,99 €'));
  passa('price €<a>20</a>', prima('€', '20'));
  passa('price €1.299,00', dopo('costa', ' €1.299,00'));
  passa('version 1.2.3', dopo('versione', ' 1.2.3'));
  passa('version v<a>2</a>', prima('v', '2'));
  passa('version v1.2.3', dopo('note', ' v1.2.3'));
  passa('Greek γ', dopo('raggi', ' γ'));
  passa('Greek α<a>test</a>', prima('α', 'test'));
  passa('<a>x</a>αy', dopo('x', 'αy'));
  passa('Cyrillic', prima('Привет ', 'друг'));
  passa('Cyrillic next to Latin', dopo('Москва', 'Moskva'));
  passa('Mongolian with FVS', prima('\u182E\u1823\u1829\u180B\u1820\u1823\u182F ', 'link'));
  passa('ordinal 1º posto', dopo('1º', ' posto'));
  passa('ordinal 1º<a>posto</a>', prima('1º', 'posto'));
  passa('German Benutzer(in)', prima('Benutzer(in) ', 'hier'));
  passa('COVID-١٩', dopo('COVID', '-١٩'));
  passa('Bangla', dopo('Dhaka', 'তে'));
  passa('<a>ciao</a>! end of sentence', dopo('ciao', '!'));
  passa("<a>Roma</a>'s", dopo('Roma', "'s"));
});
