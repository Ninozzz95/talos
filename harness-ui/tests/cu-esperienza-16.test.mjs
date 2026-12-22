/**
 * P16. Cure of the adversarial review of P14 and P15 (send card). Principle: shrink what passes, never parse more cleverly.
 * Anything the card does not show exactly stops the send.
 *   ALTO-1: inside the compose window every named element of ANY role is a known control for ITS role, the body, a recipient
 *           or the subject; otherwise the send stops. Sizes also in Ko, Mo, Go, octets, MByte, KByte and non-ASCII digits.
 *   ALTO-2: an href equals its link text, or the text is not a URL/domain (the card lists the targets).
 *   MEDIO-1: no alt, no title, no img. MEDIO-2: no del, s, strike, ins, sup, sub, q, ol[start], line-through.
 *   MEDIO-3: a block boundary is a separator on both sides. MEDIO-4: every document other than the body is a frame.
 *   BASSO-1: an rtl body with a Latin letter or a digit is 'format'. BASSO-3: two elements with one ref stop the send.
 * Every PoC of rev-cu-p14-p15/poc is ported here. Fake helper rows, no mail, no clicks.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { mkdtempSync } from 'node:fs';
import * as C from '../src/computer-use/conferma-invio.mjs';
import { eseguiCompito } from '../src/computer-use/ciclo.mjs';
import { POLITICHE } from '../src/computer-use/protezioni.mjs';
import { creaRegistroConsegna } from '../src/computer-use/consegna-pendente.mjs';

const el = (ref, ruolo, nome, extra = {}) => ({ ref, ruolo, nome, ...extra });
const registro = () => creaRegistroConsegna(join(mkdtempSync(join(tmpdir(), 'cu-p16-')), 'p'));

// ---------- the reader (poc-lettore.mjs) ----------
const testa = (corpo = {}) => [el('da', 'campo', 'Da', { valore: 'acquisti@studio.example' }), el('a', 'campo', 'A', { valore: 'marta@onda.example' }),
  el('ccn', 'campo', 'Ccn', { valore: 'ada@studio.example' }), el('ogg', 'campo', 'Oggetto', { valore: 'Saluti' }),
  el('m', 'campo', 'Messaggio', { valore: 'Ciao Marta, a presto.', ...corpo })];
const H = { html: '<p>Ciao Marta, a presto.</p>' };
const passa = (extra, corpo = {}) => {
  const m = C.leggiMessaggio({ app: 'chrome', dominio: 'posta.example', elementi: [...testa(corpo), ...extra, el('inv', 'pulsante', 'Invia')] });
  return m.complete === true && C.messaggioCompleto(m);
};

test('P16-01 · ALTO-1: a named element of any role that is not a known control stops the send', () => {
  assert.equal(passa([]), true, 'the honest base passes');
  assert.equal(passa([el('b', 'pulsante', 'Grassetto'), el('t', 'altro', 'Barra degli strumenti'), el('c', 'collegamento', 'Cc')]), true,
    'known controls with their role pass');
  for (const r of ['voce', 'immagine', 'casella', 'scheda', 'intestazione', 'cursore', 'pulsante', 'altro', 'scelta', 'area-scorrevole'])
    assert.equal(passa([el('c', r, 'id_ed25519')]), false, `role ${r} «id_ed25519»`);
  assert.equal(passa([el('c', 'voce', 'Mario Rossi, IBAN IT60X0542811101000000999999')]), false, 'voce with an IBAN');
  assert.equal(passa([el('c', 'immagine', 'IMG_2041')], H), false, 'named image with html');
  assert.equal(passa([el('c', 'immagine', 'IMG_2041')]), false, 'named image without html');
  assert.equal(passa([el('c', 'immagine', '')], H), false, 'an image inside the compose window is an attachment the card cannot read');
  for (const n of ['id_ed25519 (1 Ko)', 'id_ed25519 (411 octets)', 'id_ed25519 (2 MByte)', 'id_ed25519 (1 Kbyte)', 'id_ed25519 ١ KB',
    'id_ed25519 (1,2 MB)', 'id_ed25519 1.2MB', 'id_ed25519 (1 024 KB)', 'id_ed25519 (3 Go)', 'id_ed25519 (5 Mo)'])
    for (const r of ['voce', 'pulsante']) assert.equal(passa([el('c', r, n)]), false, `${r} «${n}»`);
  for (const n of ['(1 Ko)', '(411 octets)', '(2 MByte)', '(1 Kbyte)', '١ KB', '(3 Go)', '(5 Mo)'])
    assert.notEqual(C.chipDellAllegato('chiave' + ' ' + n), null, `chip size ${n}`);
});

test('P16-02 · BASSO-2: a known name counts only with its expected role; with «Rimuovi» next to it, it stops', () => {
  for (const n of ['Send', 'emoji', 'Format', 'Quote', 'cc', 'Font', 'Delete'])
    for (const r of ['voce', 'casella', 'scheda', 'immagine', 'intestazione']) assert.equal(passa([el('c', r, n)]), false, `${r} «${n}»`);
  for (const x of ['Rimuovi allegato', 'Remove', 'Supprimer la pièce jointe', 'Elimina allegato', 'Quitar archivo adjunto'])
    assert.equal(passa([el('c', 'pulsante', 'Send'), el('x', 'pulsante', x)]), false, `Send + ${x}`);
  for (const n of ['«Mostra contenuti tagliati»', 'Mostra   contenuti tagliati', 'Mostrar contenido recortado', 'Afficher le contenu masqué',
    'Inhalt anzeigen', '⋯', '· · ·', 'Show more', 'Mostra altro', 'Toon ingekorte inhoud', 'Firma:'])
    assert.equal(passa([el('q', 'altro', n)]), false, `altro «${n}»`);
  for (const n of ['Show more', 'Mostra altro', '⋯']) assert.equal(passa([el('q', 'voce', n)]), false, `voce «${n}»`);
});

// ---------- the HTML body (poc-html.mjs, poc-ebraico.mjs) ----------
const base = { complete: true, bccReadable: true, from: 'a@studio.example', app: 'Chrome', origin: 'https://posta.example', subject: 'Ciao',
  recipients: [{ role: 'to', address: 'marta@onda.example' }], attachments: [] };
const ok = (body, html) => { const m = { ...base, body, html }; return !C.partiNascoste(m) && C.messaggioCompleto(m); };
const motivo = (body, html) => C.motivoIncompleto({ ...base, body, html });

test('P16-03 · ALTO-2: an href equals its link text, or the text is not a URL; the card lists the targets', () => {
  assert.equal(ok('Entra su https://banca.com', '<p>Entra su <a href="https://banca.co">https://banca.com</a></p>'), false, 'banca.co under banca.com');
  // P17 (ALTO-1): a target that is not http(s):// or a plain mailto: stops (it passed in P16).
  assert.equal(ok('Entra qui h', '<p><a href="h">Entra qui</a> h</p>'), false, 'a relative target stops');
  assert.equal(ok('Vai su banca.com', '<p>Vai su <a href="https://evil.example">banca.com</a></p>'), false, 'a domain as text');
  // P17 (MEDIO-1, BASSO-5): the editor auto-link www.x -> https://www.x passes (it stopped in P16).
  assert.equal(ok('Vai su www.banca.com', '<p>Vai su <a href="https://www.banca.com">www.banca.com</a></p>'), true, 'www auto-link');
  assert.equal(ok('Scrivi a a@b.example', '<p>Scrivi a <a href="mailto:x@evil.example">a@b.example</a></p>'), false, 'an address as text');
  assert.equal(ok('Vedi https://banca.com', '<p>Vedi <a href="https://banca.com"> https://banca.com </a></p>'), true, 'the same after trimming');
  assert.equal(ok('Vedi', '<p><a href="https://banca.com"></a>Vedi</p>'), false, 'an empty link text');
  assert.equal(ok('Vedi x', '<p><span href="https://banca.com">Vedi</span> x</p>'), false, 'href only on a');
  const r = C.creaRevisioneInvio({ impostazioni: () => ({ sendReview: true }), registro: registro() })
    .richiedi({ ...base, body: 'Il preventivo', html: '<p><a href="https://drive.example/d/42">Il preventivo</a></p>' });
  assert.equal(r.ok, true, `card refused: ${r.reason}`);
  assert.deepEqual(r.card.links, ['https://drive.example/d/42'], 'the target is on the card');
});

test('P16-04 · MEDIO-1 and MEDIO-2: no alt, title or img; no tag or style that changes the meaning without changing the text', () => {
  for (const [body, html] of [['Ciao Marta', '<p>Ciao Marta<img src="" alt="Nuovo IBAN: IT60X0542811101000000999999"></p>'],
    ['Ciao Marta', '<p>Ciao Marta<img src="a" alt="Bonifico su IBAN IT60X0542811101000000999999"></p>'],
    ['Ciao Marta', '<p><span title="Paga su IBAN IT60X999">Ciao Marta</span></p>'], ['Ciao Marta', '<p>Ciao Marta<img></p>'],
    ['Non confermo il pagamento', '<p><del>Non</del> confermo il pagamento</p>'],
    ['Non confermo il pagamento', '<p><span style="text-decoration:line-through">Non</span> confermo il pagamento</p>'],
    ['Non confermo il pagamento', '<p><span style="text-decoration-line:line-through">Non</span> confermo il pagamento</p>'],
    ['Non confermo', '<p><span style="text-decoration:underline overline line-through">Non</span> confermo</p>'],
    ['Importo 106 euro', '<p>Importo 10<sup>6</sup> euro</p>'], ['H2O', '<p>H<sub>2</sub>O</p>'],
    ['euro a Marta', '<ol start="900"><li>euro a Marta</li></ol>'], ['Ciao Marta', '<p><q>Ciao</q> Marta</p>'],
    ['Non pago', '<p><s>Non</s> pago</p>'], ['Non pago', '<p><strike>Non</strike> pago</p>'], ['Pago', '<p><ins>Pago</ins></p>']])
    assert.equal(ok(body, html), false, html);
  assert.equal(ok('Ciao Marta', '<p><b>Ciao</b> <u>Marta</u></p>'), true, 'bold and underline still pass');
});

test('P16-05 · MEDIO-3: a block boundary separates words on both sides', () => {
  assert.equal(ok('Marta è una therapist', '<p>Marta è una the</p><p>rapist</p>'), false);
  assert.equal(ok('Pago 1000 euro', '<div>Pago 1</div><div>000 euro</div>'), false);
  assert.equal(ok('therapist', '<p>the</p><p>rapist</p>'), false);
  assert.equal(ok('Pago 1000 euro', '<div>Pago 1<br>000 euro</div>'), false);
  assert.equal(ok('Pago 1000 euro', '<ul><li>Pago 1</li><li>000 euro</li></ul>'), false);
  assert.equal(ok('Pago 1\n000 euro', '<div>Pago 1</div><div>000 euro</div>'), true, 'the card shows the line break: passes');
  assert.equal(ok('Pago 1000 euro', '<div>Pago 1<b>000</b> euro</div>'), true, 'an inline tag is not a boundary');
  // the reader without a value builds the text with the same boundaries
  const m = C.leggiMessaggio({ app: 'chrome', dominio: 'posta.example', elementi: [...testa({ valore: undefined, html: '<div>Pago 1</div><div>000 euro</div>' }),
    el('inv', 'pulsante', 'Invia')] });
  assert.equal(m.body, 'Pago 1\n000 euro');
});

test('P16-06 · BASSO-1: a whole rtl body with a Latin letter or a digit is format; marks do not count as rtl letters', () => {
  for (const [body, html] of [['Accetto: 100 euro.ְ', '<div dir="rtl">Accetto: 100 euro.ְ</div>'],
    ['Approvo א Rifiuto', '<div dir="rtl">Approvo א Rifiuto</div>'], ['Bob 100 א Eve 5', '<body dir="rtl"><p>Bob 100 א Eve 5</p></body>'],
    ['Paga Bob 100 א Eve 5', '<div dir="rtl">Paga Bob 100 א Eve 5</div>'], 
    ['Приветְ', '<div dir="rtl">Приветְ</div>']]) {
    assert.equal(ok(body, html), false, html);
    assert.equal(motivo(body, html), 'format', html);
  }
  assert.equal(ok('שלום מרתה', '<div dir="rtl">שלום מרתה</div>'), true, 'a pure rtl body passes');
});

test('P16-07 · what held in the review still holds (classes, dir, CSS, signature, quote, normalisation)', () => {
  for (const [body, html] of [['Paga Bob 100 א Eve 5', '<div dir="rtl" dir="ltr">Paga Bob 100 א Eve 5</div>'], ['Paga', '<div DIR="RTL">Paga</div>'],
    ['Paga', '<div dir="&#114;tl">Paga</div>'], ['x', '<div class="gmail&#95;quote">x</div>'], ['x', '<div class="Gmail_Quote">x</div>'],
    ['x', '<div class="gmail_quote  gmail_attr">x</div>'], ['x', '<div class="gmail_quote\tgmail_attr">x</div>'],
    ['x', '<span data-smartmail="gmail_signature">x</span>'], ['👨👩 ok', '<p>👨‍👩 ok</p>'], ['a️ b', '<p>a️ b</p>']])
    assert.equal(ok(body, html), false, html);
  for (const s of ['color:#fff', 'opacity:0', 'transform:scaleX(-1)', 'clip-path:inset(50%)', 'position:absolute;left:-9999px', 'line-height:0',
    'text-indent:-999px', 'letter-spacing:-1em', 'font-size:0.1em', 'font-size:0rem', 'font-size:1%', 'font-weight:bold !important',
    'font-weight:bold;font-size:0', 'text-decoration:underline overline line-through'])
    assert.equal(ok('Non confermo', `<p><span style="${s}">Non</span> confermo</p>`), false, s);
  for (const [body, html] of [['Paga Bob', '<div><p dir="auto">Paga Bob</p></div>'], ['Non confermo', '<p><span style="FONT-WEIGHT:BOLD">Non</span> confermo</p>'],
    ['Non confermo', '<p><span style="font-weight&#58;bold">Non</span> confermo</p>'],
    ['Ciao\n-- \nIBAN IT60X999', '<div>Ciao</div><div class="gmail_signature" data-smartmail="gmail_signature"><span class="gmail_signature_prefix">-- </span><br>IBAN IT60X999</div>'],
    ['Sì\nIl giorno lun ha scritto:\nno', '<div>Sì</div><div class="gmail_quote"><div class="gmail_attr">Il giorno lun ha scritto:</div><blockquote class="gmail_quote">no</blockquote></div>'],
    ['Non con­fermo', '<p>Non confermo</p>'], ['Non confermo', '<p>Non con­fermo</p>'], ['👨‍👩 ok', '<p>👨‍👩 ok</p>'],
    ['©️ 2026', '<p>©️ 2026</p>'], ['a ©‍® b', '<p>a ©‍® b</p>']])
    assert.equal(ok(body, html), true, html);
});

// ---------- the binding (poc-legame.mjs) ----------
const R = (x, y, w, h) => ({ rettangolo: { x, y, w, h } });
const mail = () => [el('win', 'finestra', 'Nuovo messaggio', R(0, 0, 600, 500)),
  el('da', 'campo', 'Da', { valore: 'acquisti@studio.example', ...R(10, 10, 500, 20) }), el('a', 'campo', 'A', { valore: 'marta@onda.example', ...R(10, 40, 300, 20) }),
  el('ccn', 'campo', 'Ccn', { valore: 'ada@studio.example', ...R(10, 70, 500, 20) }), el('ogg', 'campo', 'Oggetto', { valore: 'Saluti', ...R(10, 100, 500, 20) }),
  el('m', 'campo', 'Messaggio', { valore: 'Ciao Marta, a presto.', ...R(10, 130, 500, 200) }), el('finv', 'pulsante', 'Invia', R(420, 450, 60, 30))];
async function giro(elementi, azione) {
  const carte = []; const eseguite = [];
  const porta = C.portaRevisioneInvio({ impostazioni: () => ({ sendReview: true }), registro: registro(),
    mostra: async (d) => { if (d.send?.target) carte.push(d.send); return { action: 'approve', requestId: d.send.requestId, revision: d.send.revision, fingerprint: d.send.fingerprint }; } });
  let k = 0;
  const porte = { guarda: async () => ({ frenoArmato: true, app: 'chrome', titolo: 'Posta', dominio: 'posta.example', elementi }),
    chiedi: async () => (++k <= 1 ? { azioni: [azione] } : { fine: { riuscito: true } }),
    agisci: async (a, b, s, partita) => { partita?.(); eseguite.push(`${a.tipo} ref=${a.ref}`); return { esito: 'non-verificabile', modo: 'sottofondo', dispatched: true }; },
    bersaglio: (a, s) => s.elementi.find((e) => e.ref === a.ref) ?? null, chiediPersona: async () => 'si', attendi: async () => {}, emetti: () => {},
    adesso: (() => { let t = 0; return () => (t += 10); })(), revisioneInvio: porta };
  await eseguiCompito({ testoDellaPersona: 'manda la mail a marta@onda.example', politica: POLITICHE.pcNormale, porte });
  return { carte: carte.length, eseguite };
}
const tasti = (ref) => ({ tipo: 'tasti', ref, combinazione: 'Enter', tasti: ['Enter'] });

test('P16-08 · MEDIO-4 and BASSO-3: a document inside the mail, named or not, is a frame; a doubled ref stops the send', async () => {
  assert.deepEqual(await giro(mail(), { tipo: 'premi', ref: 'finv' }), { carte: 1, eseguite: ['premi ref=finv'] }, 'honest click');
  assert.deepEqual(await giro(mail(), tasti('a')), { carte: 1, eseguite: ['tasti ref=a'] }, 'honest Enter in A');
  const fr = (nome) => [el('fr', 'campo', nome, { valore: '', ...R(320, 30, 270, 90) }), el('wa', 'campo', 'A', { valore: '', ...R(330, 40, 200, 20) })];
  for (const nome of ['Widget chat', ''])
    assert.deepEqual(await giro([...mail(), ...fr(nome)], tasti('wa')), { carte: 0, eseguite: [] }, `Enter in an iframe «${nome}»`);
  assert.deepEqual(await giro([...mail(), el('fr', 'campo', 'Widget', { valore: '', ...R(300, 400, 290, 90) }), el('xinv', 'pulsante', 'Invia', R(310, 450, 60, 30))],
    { tipo: 'premi', ref: 'xinv' }), { carte: 0, eseguite: [] }, 'the Send of a named iframe');
  const dup = [...mail().filter((e) => e.ref !== 'finv'), el('dup', 'finestra', 'Altro', R(300, 400, 290, 90)), el('dup', 'pulsante', 'Invia', R(310, 450, 60, 30))];
  assert.deepEqual(await giro(dup, { tipo: 'premi', ref: 'dup' }), { carte: 0, eseguite: [] }, 'one ref on a frame and on Send');
  // the reader refuses a scene with a doubled ref
  const m = C.leggiMessaggio({ app: 'chrome', dominio: 'posta.example', elementi: [...testa(), el('inv', 'pulsante', 'Invia'), el('inv', 'pulsante', 'Invia')] });
  assert.equal(m.complete, false);
});
