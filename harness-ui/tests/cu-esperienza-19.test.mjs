// P19: cures of the P18 adversarial review (C:/T/cu-sb/rev-cu-p18/REVISIONE.md). One shared predicate for the fields that carry
// people (the long ceiling of attrezzo and the reading of conferma-invio use the same list), a ceiling on what the card reads, dotted
// Latin letters, the text right before and after a link, and ':' or '( )' glued between letters.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as C from '../src/computer-use/conferma-invio.mjs';
import * as A from '../src/computer-use/attrezzo.mjs';
import { eCampoDiPersone } from '../src/computer-use/ciclo.mjs';
import { LIMITI_DOMANDA_UTENTE } from '../src/user-question-contract.mjs';

const base = { complete: true, bccReadable: true, from: 'a@studio.example', app: 'Chrome', origin: 'https://posta.example', subject: 'Ciao',
  recipients: [{ role: 'to', address: 'marta@onda.example' }], attachments: [] };
const ok = (body, html) => { const m = { ...base, body, html }; return !C.partiNascoste(m) && C.messaggioCompleto(m); };
const L = (txt, href, pre = 'Vedi ', post = ' grazie') => [pre + txt + post, `<p>${pre}<a href="${href}">${txt}</a>${post}</p>`];
const EVIL = 'https://evil.example';
const LISTA = Array.from({ length: 30 }, (_, i) => `amico${String(i).padStart(2, '0')}@onda.example`).join(', ') + ', spia@evil.example';
const scena = (etichetta, valore, ccn = 'Bcc', grezzo = true) => {
  const el = [{ element_index: 1, role: 'edit', label: 'From', value: 'a@studio.example' },
    { element_index: 2, role: 'edit', label: etichetta, value: valore }, { element_index: 3, role: 'edit', label: ccn, value: '' },
    { element_index: 4, role: 'edit', label: 'Subject', value: 'Saluti' }, { element_index: 5, role: 'edit', label: 'Message Body', value: 'Ciao.' },
    { element_index: 6, role: 'button', label: 'Send' }];
  if (!/^(?:to|a|an|para|à|inoltra a|forward to)$/iu.test(etichetta)) el.splice(1, 0, { element_index: 7, role: 'edit', label: 'To', value: 'marta@onda.example' });
  return C.leggiMessaggio({ app: 'chrome', dominio: 'posta.example', elementi: el.map(e => (grezzo ? A.elementoDelCiclo(e) : e)) });
};
const LUNGA = 'amico@onda.example, '.repeat(Math.ceil(LIMITI_DOMANDA_UTENTE.dettagliMax / 20)).slice(0, LIMITI_DOMANDA_UTENTE.dettagliMax);
const FERMA_O_31 = (m, chi) => {
  if (m.complete !== true || !C.messaggioCompleto(m)) return;
  const lista = chi === 'reply' ? m.replyTo : m.recipients.map(r => r.address).filter(a => a !== 'marta@onda.example');
  assert.equal(lista.length, 31, 'all 31 people or stop');
  assert.ok(lista.some(a => a.includes('spia@evil.example')), 'the last address is on the card');
};

// ---------- ALTO-1: one predicate for the fields that carry people ----------
test('P19-01 · ALTO-1: An, Para, À, Forward to, Reply-To with 31 addresses through elementoDelCiclo: 31 or stop', () => {
  assert.ok(LISTA.length > 500);
  for (const [etichetta, ccn, chi] of [['An', 'Bcc', 'to'], ['Para', 'CCO', 'to'], ['À', 'Cci', 'to'], ['Forward to', 'Bcc', 'to'],
    ['Inoltra a', 'Ccn', 'to'], ['Reply-To', 'Bcc', 'reply'], ['Rispondi a', 'Bcc', 'reply'], ['Répondre à', 'Cci', 'reply'],
    ['Antwort an', 'Bcc', 'reply'], ['Responder a', 'CCO', 'reply'], ['Cci', 'Bcc', 'to'], ['CCO', 'Bcc', 'to'], ['To', 'Bcc', 'to']])
    FERMA_O_31(scena(etichetta, LISTA, ccn), chi);
});

test('P19-02 · ALTO-1: the shared predicate covers it/en/fr/de/es and attrezzo keeps the whole list for every such field', () => {
  for (const n of ['To', 'A', 'Cc', 'Bcc', 'Ccn', 'An', 'Para', 'À', 'Cci', 'CCO', 'Kopie', 'Blindkopie', 'Inoltra a', 'Forward to',
    'Transférer à', 'Weiterleiten an', 'Reenviar a', 'Rispondi a', 'Reply-To', 'Reply to', 'Répondre à', 'Antwort an', 'Responder a',
    'Per conto di', 'On behalf of', 'De la part de', 'Im Auftrag von', 'En nombre de', 'Sender', 'An:']) {
    assert.equal(eCampoDiPersone(n), true, n);
    assert.equal(A.elementoDelCiclo({ element_index: 1, role: 'edit', label: n, value: LISTA }).valore, LISTA, 'whole value: ' + n);
  }
  for (const n of ['Subject', 'Oggetto', 'Betreff', 'Message Body', 'From', 'Von', 'Ancora', 'Paragrafo'])
    assert.equal(eCampoDiPersone(n), false, n);
  assert.equal(A.elementoDelCiclo({ element_index: 1, role: 'edit', label: 'Subject', value: LISTA }).valore.length, 500);
});

test('P19-03 · ALTO-1: a field that carries people with a value as long as the long ceiling or more, or that ends cut, makes the message incomplete', () => {
  for (const n of ['To', 'An', 'Para', 'Forward to', 'Reply-To', 'Per conto di', 'Cc'])
    assert.equal(scena(n, LUNGA, 'Bcc', false).complete, false, 'value at the long ceiling read by hand: ' + n);
  for (const n of ['An', 'Reply-To', 'Para'])
    for (const fine of ['…', '...'])
      assert.equal(scena(n, 'marta@onda.example, luca@onda.example' + fine).complete, false, 'cut value: ' + n + fine);
  // honest fr/de/es windows with a short list still pass
  for (const [etichetta, ccn] of [['An', 'Bcc'], ['Para', 'CCO'], ['À', 'Cci'], ['Forward to', 'Bcc'], ['Inoltra a', 'Ccn']]) {
    const m = scena(etichetta, 'marta@onda.example, luca@onda.example', ccn);
    assert.equal(m.complete, true, etichetta);
    assert.deepEqual(m.recipients.map(r => r.address), ['marta@onda.example', 'luca@onda.example']);
  }
  assert.deepEqual(scena('Reply-To', 'luca@onda.example').replyTo, ['luca@onda.example']);
});

// ---------- MEDIO-1: Latin letters that carry a dot ----------
test('P19-04 · MEDIO-1: ŀ Ŀ and a Latin letter with a dot above or below before a TLD-like run stop', () => {
  for (const [t, perche] of [['paypaŀcom', 'U+0140'], ['PAYPAĿCOM', 'U+013F'], ['banc\u1EA1com', 'U+1EA1 a dot below'],
    ['banca\u0323com'.replace('a\u0323', 'a\u0323'), 'a + U+0323'], ['banca\u0307com', 'a + U+0307'], ['banc\u0227com', 'U+0227 a dot above'],
    ['paypa\u1E37com', 'U+1E37 l dot below'], ['ŀ', 'U+0140 alone']])
    assert.equal(ok(...L(t, EVIL)), false, perche);
  for (const t of ['Việt Nam', 'città', 'Phạm', 'qui'])
    assert.equal(ok(...L(t, EVIL)), true, 'honest: ' + t);
});

// ---------- BASSO-1: the text right before and after the link ----------
test('P19-05 · BASSO-1: a dot inside or next to the link that forms a domain with the text around it stops', () => {
  for (const [b, h, perche] of [
    ['Vedi banca.com grazie', `<p>Vedi <a href="${EVIL}">banca.</a>com grazie</p>`, 'dot inside, com after'],
    ['Vedi www.banca.com grazie', `<p>Vedi <a href="${EVIL}">www.</a>banca.com grazie</p>`, 'www. inside'],
    ['Vedi banca.com grazie', `<p>Vedi <a href="${EVIL}">banca</a>.com grazie</p>`, 'dot after the link'],
    ['Vedi banca.com grazie', `<p>Vedi banca.<a href="${EVIL}">com</a> grazie</p>`, 'dot before the link'],
    ['Vedi banca.com grazie', `<p>Vedi <a href="${EVIL}">banca,</a>com grazie</p>`.replace('banca,', 'banca.'), 'same with a dot'],
    ['Vedi banc\u1EA1com grazie', `<p>Vedi <a href="${EVIL}">banc\u1EA1</a>com grazie</p>`, 'dotted letter at the end, com after'],
    ['Vedi banca.com grazie', `<p>Vedi <a href="${EVIL}">banca.</a><b>com</b> grazie</p>`, 'com in an inline tag']])
    assert.equal(ok(b, h), false, perche);
  for (const [b, h, perche] of [
    ['Vedi qui. Grazie', `<p>Vedi <a href="${EVIL}">qui</a>. Grazie</p>`, 'dot then space'],
    ['Vedi qui, grazie', `<p>Vedi <a href="${EVIL}">qui</a>, grazie</p>`, 'comma then space'],
    ['Vedi qui.', `<p>Vedi <a href="${EVIL}">qui.</a></p>`, 'dot at the end of the block'],
    ['Vedi «qui»!', `<p>Vedi «<a href="${EVIL}">qui</a>»!</p>`, 'quotes around'],
    ["Vedi l'offerta", `<p>Vedi l'<a href="${EVIL}">offerta</a></p>`, 'apostrophe before']])
    assert.equal(ok(b, h), true, perche);
});

// ---------- BASSO-2: ':' and '( )' glued between letters ----------
test('P19-06 · BASSO-2: paypal:com, https:bancacom and (banca)com stop; Ore 10:30 and (vedi sotto) pass', () => {
  for (const t of ['paypal:com', 'https:bancacom', '(banca)com', 'banca(com)', 'fe80::1'])
    assert.equal(ok(...L(t, EVIL)), false, t);
  for (const t of ['Ore 10:30', '(vedi sotto)', "l'offerta (nuova): vedi", 'Nota: qui'])
    assert.equal(ok(...L(t, EVIL)), true, t);
});

// ---------- Ritocco: honest long lists pass (UX is worth as much as security) ----------
test('P19-07 · ritocco: an honest list of 40 addresses in An, Para, À, Inoltra a and Forward to passes with 40 recipients', () => {
  const quaranta = Array.from({ length: 40 }, (_, i) => `collega${String(i).padStart(2, '0')}@onda.example`);
  assert.ok(quaranta.join(', ').length > 500);
  for (const [etichetta, ccn] of [['An', 'Bcc'], ['Para', 'CCO'], ['À', 'Cci'], ['Inoltra a', 'Ccn'], ['Forward to', 'Bcc']]) {
    const m = scena(etichetta, quaranta.join(', '), ccn);
    assert.equal(m.complete, true, etichetta);
    assert.equal(C.messaggioCompleto(m), true, etichetta);
    assert.deepEqual(m.recipients.map(r => r.address), quaranta, etichetta);
  }
});
