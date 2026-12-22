// P24c: cure of the P24b re-read (C:/T/cu-sb/rev-p24b/REVISIONE.md, MEDIO-1 with text in the middle). An ideographic full stop
// (U+3002, U+FF61) is a dot (UTS #46) wherever it sits in the run of non-space characters that holds the link text, tags ignored,
// as in P23: text between the full stop and the link no longer turns it into a word break. No list of known top-level domains.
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
const ferma = (nome, h) => it(`stops: ${nome}`, () => assert.equal(P(h), false, h));
const passa = (nome, h) => it(`passes: ${nome}`, () => assert.equal(P(h), true, h));

describe('MEDIO-1 (text in the middle): a full stop anywhere in the word of the link is a dot', () => {
  ferma('工商银行。中<a>国</a>', `<p>工商银行。中${L('国')}</p>`);
  ferma('ペイパル。コ<a>ム</a>', `<p>ペイパル。コ${L('ム')}</p>`);
  ferma('<a>工</a>商银行。中国', `<p>${L('工')}商银行。中国</p>`);
  ferma('<a>工商银</a>行。中国', `<p>${L('工商银')}行。中国</p>`);
  ferma('例子。公<a>司</a>', `<p>例子。公${L('司')}</p>`);
  ferma('ペイパル｡コ<a>ム</a>', `<p>ペイパル｡コ${L('ム')}</p>`);
  ferma('工商银行。<b>中</b><a>国</a>', `<p>工商银行。<b>中</b>${L('国')}</p>`);
  // three more of the same shape
  ferma('two full stops before the link: 工商。银行。中<a>国</a>', `<p>Vedi 工商。银行。中${L('国')} grazie</p>`);
  ferma('link in the middle, full stop after: 支<a>付</a>宝。中国', `<p>Vedi 支${L('付')}宝。中国 grazie</p>`);
  ferma('halfwidth full stop and a nested tag: <i>ペイ</i>パル｡<b>コ</b><a>ム</a>', `<p><i>ペイ</i>パル｡<b>コ</b>${L('ム')}</p>`);
});

describe('the cases that had the same shape still stop', () => {
  ferma('Chinese sentence end, then text before a link', `<p>会议结束了。请看${L('文件')}在这里。</p>`);
  ferma('Chinese full stop touching the link', `<p>会议结束了。${L('文件')}在这里</p>`);
  ferma('Japanese sentence end, then text before a link', `<p>ありがとうございました。資料は${L('こちら')}です。</p>`);
  ferma('Korean stays stopped: 네이버。한<a>국</a>', `<p>네이버。한${L('국')}</p>`);
});

describe('honest CJK sentences with a space or no full stop in the word still pass', () => {
  passa('full stop then a space before the link', `<p>谢谢。 ${L('点击这里')}下载。</p>`);
  passa('Japanese full stop then a space', `<p>会議は終わりました。 ${L('議事録')}です。</p>`);
  passa('full stop only at the end of the sentence', `<p>Hello ${L('ドキュメント')}。</p>`);
  passa('link with no full stop in its word', `<p>会议结束了。 请看 ${L('文件')}在这里</p>`);
});
