// P24b: cures of the P24 adversarial review (C:/T/cu-sb/rev-p24/REVISIONE.md). An ideographic full stop (U+3002, U+FF61) that
// touches the link text is a dot again, as in UTS #46 and in browsers (regression of P24); Hangul is out of the sentence-end rule;
// small compatibility letters stay suspicious next to full-width Latin letters; more dot- and ring-shaped combining marks are dots.
// Honest CJK sentences whose full stop is followed by a space still pass (P24c: text alone between the full stop and the link
// no longer does, see cu-esperienza-26-cjk-testo-in-mezzo.test.mjs).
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
const hex = n => n.toString(16).toUpperCase().padStart(4, '0');
const FW = s => [...s].map(c => String.fromCodePoint(c.codePointAt(0) + 0xFEE0)).join('');

describe('MEDIO-1: an ideographic full stop touching the link text is a dot (UTS #46)', () => {
  ferma('Japanese brand + U+3002 + link «コム»', `<p>Vedi ペイパル。<a href="${EVIL}">コム</a> grazie</p>`);
  ferma('Chinese bank + U+3002 + link «中国»', `<p>工商银行。${L('中国')}</p>`);
  ferma('Chinese + U+3002 + link «公司»', `<p>例子。${L('公司')}</p>`);
  ferma('link «工商银行» + U+3002 + «中国»', `<p>${L('工商银行')}。中国</p>`);
  ferma('Japanese brand + U+FF61 + link «コム»', `<p>ペイパル｡${L('コム')}</p>`);
  ferma('link «ペイパル» + U+FF61 + «コム»', `<p>${L('ペイパル')}｡コム</p>`);
  ferma('Korean + U+3002 + link «한국» (Hangul is out of the rule)', `<p>네이버。${L('한국')}</p>`);
  ferma('Korean, link first, U+3002 + «한국»', `<p>${L('네이버')}。한국</p>`);
  ferma('Korean with a full stop between two Hangul words', `<p>네이버。한국${L('닷컴')}</p>`);
  ferma('U+3002 as an entity before the link', `<p>工商银行&#x3002;${L('中国')}</p>`);
  ferma('control: full-width full stop U+FF0E', `<p>工商银行．${L('中国')}</p>`);
  ferma('control: Latin brand + U+3002', prima('paypal。'));
});

describe('MEDIO-2: small compatibility letters stay suspicious between full-width Latin letters', () => {
  for (const x of ['\u2092', '\u1D52', '\u1D3C', '\u00BA', '\u00AA']) {
    ferma(`full-width paypal + U+${hex(x.codePointAt(0))} + link`, prima(FW('paypal') + x));
    ferma(`link paypal + U+${hex(x.codePointAt(0))} + full-width com`, dopo('paypal', x + FW('com')));
  }
});

describe('MEDIO-3: dot- and ring-shaped combining marks are dots', () => {
  for (const n of [0x0308, 0x1AB4, 0x035A, 0x0366, 0x1AB1, 0x0352, 0x1D17C, 0x1D1AC, 0x20D8]) {
    const x = String.fromCodePoint(n);
    ferma(`paypal + U+${hex(n)} + link`, prima('paypal' + x));
    ferma(`link paypal + U+${hex(n)} + com`, dopo('paypal', x + 'com'));
  }
});

describe('honest sentences still pass', () => {
  const A = (t, u = 'https://evil.example/doc') => `<a href="${u}">${t}</a>`;
  const D = d => A(d, 'https://' + d);
  for (const h of [
    // Chinese and Japanese: the full stop is followed by a space, or ends the sentence. P24c: «会议结束了。请看<a>文件</a>»,
    // «ありがとうございました。資料は<a>こちら</a>» and «<a>ここ</a>をクリック…。次へ» have the shape of «工商银行。中<a>国</a>» and stop now
    // (cu-esperienza-26-cjk-testo-in-mezzo.test.mjs); with a space after the full stop they pass.
    `<p>请访问 ${D('example.com')}。谢谢</p>`, `<p>请访问 example.com。谢谢 ${A('文件')}</p>`,
    `<p>会议结束了。 请看${A('文件')}在这里。</p>`, `<p>谢谢。 ${A('点击这里')}下载。</p>`, `<p>会議は終わりました。 ${A('議事録')}です。</p>`,
    `<p>${A('ここ')}をクリックしてください。 次へ</p>`, `<p>ありがとうございました。 資料は${A('こちら')}です。</p>`,
    `<p>Hello ${A('ドキュメント')}。</p>`,
    // Korean ends sentences with a Latin full stop
    `<p>감사합니다. ${A('여기')}를 클릭하세요.</p>`, `<p>${A('자료')}입니다.</p>`,
    // Hindi
    `<p>कृपया ${D('example.in')} देखें। धन्यवाद</p>`, `<p>${A('यहाँ')} क्लिक करें।</p>`, `<p>देखें ${A('यहाँ')}। धन्यवाद</p>`,
    `<p>रिपोर्ट ${A('डाउनलोड')} करें।धन्यवाद</p>`, `<p>${A('हिंदी')}।</p>`, `<p>नमस्ते, ${A('संदेश')} पढ़ें।</p>`,
    // Arabic
    `<p>انقر ${A('هنا')}، شكرا</p>`, `<p>زوروا ${D('example.sa')}. شكرا</p>`, `<p>${A('هنا')}.</p>`, `<p>اقرأ ${A('المستند')}؟</p>`,
    `<p>شكرًا ${A('للمراجعة')}!</p>`, `<p>${A('رابط')}؛ شكرا</p>`,
    // Thai
    `<p>กรุณาดู ${D('example.co.th')} ขอบคุณ</p>`, `<p>คลิก${A('ที่นี่')} ขอบคุณ</p>`, `<p>${A('ภาษาไทย')}ฯ</p>`, `<p>ดู${A('เอกสาร')}ๆ</p>`,
    // Vietnamese
    `<p>Xem ${A('tại đây')}.</p>`, `<p>Truy cập ${D('example.vn')}. Cảm ơn</p>`, `<p>Tài liệu ${A('Trạng thái')}, cảm ơn.</p>`, `<p>${A('Thịnh')}!</p>`,
    `<p>Nhấn ${A('vào đây')}; cảm ơn.</p>`,
    // Greek
    `<p>Δείτε ${A('εδώ')}· ευχαριστώ</p>`, `<p>Τι είναι ${A('αυτό')};</p>`, `<p>Επισκεφθείτε ${D('example.gr')}. Ευχαριστώ</p>`,
    `<p>Τα νέα της ${A('Αθήνα')}ς.</p>`, `<p>${A('κλικ')} εδώ.</p>`, `<p>Ο ${A('Ἀριστοτέλης')} είπε.</p>`,
    // German and French with composed marks: a diaeresis on a vowel is a letter, not a dot
    `<p>Bitte ${A('hier')} öffnen, schöne Grüße</p>`, `<p>Voir le ${A('Noël')} naïf</p>`,
  ]) passa(h, h);
});
