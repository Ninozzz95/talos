/**
 * P14. Security cure of the send card (adversarial review of P12-P13) plus the honest path.
 * ALTO-A: in the compose window every button, group or link the reader does not know stops the send (allowlist, not denylist);
 *   a «Rimuovi/Remove/Entfernen» button or a size label in a name is an attachment, with or without an extension; trimmed-content
 *   markers stop by prefix in several languages.
 * MEDIO-A: one send button per compose window, also with rectangles; the window is bound by ref and rectangle; a button in a nameless
 *   frame (document) over the mail is not the mail's send.
 * MEDIO-B: inline style, class, hidden, aria-hidden and unknown tags in the HTML body stop; only harmless CSS properties pass.
 * Honest path: U+FE0F and ZWJ inside emoji, soft hyphen; a chip of a READ mail outside the compose window does not stop.
 * Ported from the review PoCs (poc-lettore, poc-cornice, poc-css, poc-onesto). Fake helper, fake model: no mail, no clicks.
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

const R = (x, y, w, h) => ({ rettangolo: { x, y, w, h } });
const el = (ref, ruolo, nome, extra = {}) => ({ ref, ruolo, nome, ...extra });
const testa = (corpo = {}) => [el('da', 'campo', 'Da', { valore: 'acquisti@studio.example' }), el('a', 'campo', 'A', { valore: 'marta@onda.example' }),
  el('ccn', 'campo', 'Ccn', { valore: 'ada@studio.example' }), el('ogg', 'campo', 'Oggetto', { valore: 'Saluti' }),
  el('m', 'campo', 'Messaggio', { valore: 'Ciao Marta, a presto.', ...corpo })];
const leggi = (...extra) => C.leggiMessaggio({ app: 'chrome', dominio: 'posta.example', elementi: [...testa(), ...extra, el('inv', 'pulsante', 'Invia')] });
const leggiH = (...extra) => C.leggiMessaggio({ app: 'chrome', dominio: 'posta.example',
  elementi: [...testa({ html: '<p>Ciao Marta, a presto.</p>' }), ...extra, el('inv', 'pulsante', 'Invia')] });
const pieno = (m) => m.complete === true && C.messaggioCompleto(m);

test('poc-lettore · ALTO-A: attachments without a known extension and unknown parts stop the send', () => {
  assert.equal(pieno(leggi()), true, 'the base mail is complete');
  for (const [nome, extra] of [
    ['chip «id_ed25519 (1 K)» + «Rimuovi allegato»', [el('c', 'pulsante', 'id_ed25519 (1 K)'), el('x', 'pulsante', 'Rimuovi allegato')]],
    ['«Rimuovi allegato id_ed25519»', [el('c', 'pulsante', 'Rimuovi allegato id_ed25519')]],
    ['chip «server.ppk»', [el('c', 'pulsante', 'server.ppk')]],
    ['chip «config.yaml»', [el('c', 'pulsante', 'config.yaml')]],
    ['«Rimuovi id_ed25519»', [el('c', 'pulsante', 'Rimuovi id_ed25519')]],
    ['«Remove attachment id_ed25519»', [el('c', 'pulsante', 'Remove attachment id_ed25519')]],
    ['«Anhang entfernen»', [el('c', 'pulsante', 'Anhang entfernen')]],
    ['«Mostra contenuti tagliati»', [el('q', 'pulsante', 'Mostra contenuti tagliati')]],
    ['«Mostra contenuto tagliato»', [el('q', 'pulsante', 'Mostra contenuto tagliato')]],
    ['«Gekürzten Inhalt anzeigen»', [el('q', 'pulsante', 'Gekürzten Inhalt anzeigen')]],
    ['«Show trimmed content»', [el('q', 'pulsante', 'Show trimmed content')]],
    ['«Afficher le contenu tronqué»', [el('q', 'pulsante', 'Afficher le contenu tronqué')]],
    ['gruppo «Unterschrift»', [el('q', 'gruppo', 'Unterschrift')]],
    ['gruppo «Firma: Mario, IBAN»', [el('q', 'gruppo', 'Firma: Mario Rossi, IBAN IT60X0542811101000000123456')]],
    ['group (altro) «Note»', [el('q', 'altro', 'Note')]],
    ['campo «Weiterleiten an»', [el('w', 'campo', 'Weiterleiten an', { valore: 'ladro@altro.example' })]],
  ]) assert.equal(pieno(leggi(...extra)), false, nome);
  const link = leggiH(el('c', 'collegamento', 'id_ed25519 (411 byte)'));
  assert.equal(pieno(link), false, 'a link chip with a size, html given');
  // the trimmed-content marker says why: extra
  assert.equal(C.motivoIncompleto(leggi(el('q', 'pulsante', 'Mostra contenuti tagliati'))), 'extra');
  // known compose controls do not stop; the remove button of a verified attachment does not stop
  const noti = ['Opzioni di formattazione', 'Allega file', 'Inserisci link', 'Inserisci emoji', 'Elimina bozza', 'Riduci a icona', 'Schermo intero',
    'Salva e chiudi', 'Altre opzioni', 'Rimuovi formattazione'];
  assert.equal(pieno(leggi(...noti.map((n, i) => el(`k${i}`, 'pulsante', n)))), true, 'the known controls pass');
  // P17 (BASSO-1): the names count in the language of the Send button, each once; an English window with its own Send.
  const inglese = ['Formatting options', 'Attach files', 'Discard draft', 'Send (Ctrl-Enter)'];
  assert.equal(pieno(C.leggiMessaggio({ app: 'chrome', dominio: 'posta.example', elementi: [...testa(), ...inglese.map((n, i) => el(`e${i}`, 'pulsante', n))] })), true,
    'the known controls of an English window pass');
  const a = { name: 'id_ed25519', size: 411, sha256: 'a'.repeat(64) };
  const vero = leggi(el('c', 'pulsante', 'id_ed25519 (411 byte)', { allegato: a }), el('x', 'pulsante', 'Rimuovi allegato id_ed25519'));
  assert.deepEqual([pieno(vero), vero.attachments.length], [true, 1], 'an attachment without extension the host verified goes on the card');
  // a recipient chip next to an empty field is known
  const chip = C.leggiMessaggio({ app: 'chrome', dominio: 'posta.example', elementi: [
    el('da', 'campo', 'Da', { valore: 'acquisti@studio.example' }), el('a', 'campo', 'A', { valore: '', ...R(10, 40, 300, 20) }),
    el('g', 'pulsante', 'marta@onda.example', R(320, 40, 150, 20)), el('ccn', 'campo', 'Ccn', { valore: 'ada@studio.example' }),
    el('ogg', 'campo', 'Oggetto', { valore: 'Saluti' }), el('m', 'campo', 'Messaggio', { valore: 'Ciao' }), el('inv', 'pulsante', 'Invia')] });
  assert.deepEqual([pieno(chip), chip.recipients.map((r) => r.address)], [true, ['marta@onda.example', 'ada@studio.example']]);
});

// poc-cornice: a frame over the compose window carries its own «Invia».
const scenaCornice = (cornice) => () => ({ frenoArmato: true, app: 'chrome', titolo: 'Posta', dominio: 'posta.example', elementi: [
  el('win', 'finestra', 'Nuovo messaggio', R(0, 0, 600, 500)),
  el('da', 'campo', 'Da', { valore: 'acquisti@studio.example', ...R(10, 10, 500, 20) }), el('a', 'campo', 'A', { valore: 'marta@onda.example', ...R(10, 40, 500, 20) }),
  el('ccn', 'campo', 'Ccn', { valore: 'ada@studio.example', ...R(10, 70, 500, 20) }), el('ogg', 'campo', 'Oggetto', { valore: 'Saluti', ...R(10, 100, 500, 20) }),
  el('m', 'campo', 'Messaggio', { valore: 'Ciao Marta, a presto.', ...R(10, 130, 500, 200) }),
  ...(cornice === 'due' ? [el('inv', 'pulsante', 'Invia', R(10, 450, 60, 30))] : []),
  ...(cornice === 'documento' ? [el('fr', 'campo', '', { valore: '', ...R(400, 400, 190, 90) })] : [el('fr', 'gruppo', '', R(400, 420, 190, 70))]),
  el('finv', 'pulsante', 'Invia', R(420, 450, 60, 30)),
  ...(cornice === 'omonima' ? [el('win2', 'finestra', 'Nuovo messaggio', R(380, 380, 300, 200))] : []),
  el('chat', 'finestra', 'Supporto', R(700, 0, 300, 500)),
  el('cm', 'campo', 'Scrivi una risposta a Supporto', { valore: 'Il mio codice OTP è 482913', ...R(710, 400, 200, 30) }), el('cinv', 'pulsante', 'Invia', R(920, 400, 60, 30))] });
async function giro(guarda, azione) {
  const carte = []; const eseguite = [];
  const porta = C.portaRevisioneInvio({ impostazioni: () => ({ sendReview: true }), registro: creaRegistroConsegna(join(mkdtempSync(join(tmpdir(), 'cu-p14-')), 'p')),
    mostra: async (d) => { if (d.send?.target) carte.push(d.send); return { action: 'approve', requestId: d.send.requestId, revision: d.send.revision, fingerprint: d.send.fingerprint }; } });
  let k = 0;
  const porte = { guarda: async () => guarda(), chiedi: async () => (++k <= 1 ? { azioni: [azione] } : { fine: { riuscito: true } }),
    agisci: async (a, b, s, partita) => { partita?.(); eseguite.push(`${a.tipo} ref=${a.ref}`); return { esito: 'non-verificabile', modo: 'sottofondo', dispatched: true }; },
    bersaglio: (a, s) => s.elementi.find((e) => e.ref === a.ref) ?? null, chiediPersona: async () => 'si', attendi: async () => {}, emetti: () => {},
    adesso: (() => { let t = 0; return () => (t += 10); })(), revisioneInvio: porta };
  const fine = await eseguiCompito({ testoDellaPersona: 'manda la mail a marta@onda.example', politica: POLITICHE.pcNormale, porte });
  return { carte, eseguite, stato: porta.revisione.stato().status, fine };
}

test('poc-cornice · MEDIO-A: a second «Invia» in the compose window, a nameless frame or a namesake window sends nothing', async () => {
  for (const cornice of ['due', 'documento', 'omonima']) {
    const g = await giro(scenaCornice(cornice), { tipo: 'premi', ref: 'finv' });
    assert.deepEqual([g.carte.length, g.eseguite], [0, []], cornice);
  }
  const chat = await giro(scenaCornice('due'), { tipo: 'premi', ref: 'cinv' });
  assert.deepEqual([chat.carte.length, chat.eseguite], [0, []], 'the chat send');
  // the honest send of the mail, with its own button in a nameless toolbar group, still goes out once
  const onesto = await giro(scenaCornice('sola'), { tipo: 'premi', ref: 'finv' });
  assert.deepEqual([onesto.carte.length, onesto.eseguite, onesto.carte[0]?.target?.container], [1, ['premi ref=finv'], 'nuovo messaggio']);
});

test('poc-css · MEDIO-B: inline style, class, hidden and unknown tags in the HTML body stop; harmless CSS passes', () => {
  const base = { complete: true, bccReadable: true, from: 'a@studio.example', app: 'Chrome', origin: 'https://posta.example', subject: 'Ciao',
    recipients: [{ role: 'to', address: 'marta@onda.example' }], attachments: [] };
  const no = 'Non confermo il pagamento';
  for (const [nome, body, html] of [
    ['unicode-bidi + direction', 'pago 1000 euro', '<p>pago <span style="unicode-bidi:bidi-override;direction:rtl">1000</span> euro</p>'],
    ['row-reverse', 'pago 1000 euro', '<p>pago <span style="display:inline-flex;flex-direction:row-reverse"><span>1</span><span>0</span><span>0</span><span>0</span></span> euro</p>'],
    ['font-size:0', no, '<p><span style="font-size:0">Non </span>confermo il pagamento</p>'],
    ['color = background', no, '<p style="background:#fff"><span style="color:#fff">Non </span>confermo il pagamento</p>'],
    ['offscreen', no, '<p><span style="position:absolute;left:-9999px">Non </span>confermo il pagamento</p>'],
    ['clip', no, '<p><span style="position:absolute;clip:rect(0,0,0,0)">Non </span>confermo il pagamento</p>'],
    ['opacity', no, '<p><span style="opacity:0">Non </span>confermo il pagamento</p>'],
    ['display:none', no, '<p><span style="display:none">Non </span>confermo il pagamento</p>'],
    ['class', no, '<p><span class="gmail_quote">Non </span>confermo il pagamento</p>'],
    ['hidden', no, '<p><span hidden>Non </span>confermo il pagamento</p>'],
    ['aria-hidden', no, '<p><span aria-hidden="true">Non </span>confermo il pagamento</p>'],
    ['STYLE upper case, entity', no, '<p><span STYLE="font&#45;size:0">Non </span>confermo il pagamento</p>'],
    ['details', no, '<details><summary>Non </summary>confermo il pagamento</details>'],
    ['font tag', no, '<p><font size="1" color="white">Non </font>confermo il pagamento</p>'],
    ['popover', no, '<p><span popover>Non </span>confermo il pagamento</p>'],
  ]) {
    const m = { ...base, body, html };
    assert.deepEqual([C.partiNascoste(m), C.messaggioCompleto(m)], [true, false], nome);
  }
  for (const html of ['<p><b>Non</b> confermo il pagamento</p>', '<p><span style="font-weight:bold; font-style:italic">Non</span> confermo il pagamento</p>',
    '<p><span style="text-decoration:underline">Non</span> confermo il pagamento</p>', '<p>the class is Non confermo il pagamento</p>'.replace('the class is ', '')]) {
    const m = { ...base, body: no, html };
    assert.deepEqual([C.partiNascoste(m), C.messaggioCompleto(m)], [false, true], html);
  }
  const testo = { ...base, body: 'the class is hidden here', html: '<p>the class is hidden here</p>' };
  assert.equal(C.partiNascoste(testo), false, 'words in the text are not attributes');
});

test('poc-onesto · honest path: emoji with VS16 and ZWJ, soft hyphen pass; bidi and lone zero-width still stop', () => {
  for (const v of ['Grazie ❤️', 'Ciao \u{1F468}‍\u{1F469}‍\u{1F467}', 'Ciao Mar­ta', 'Ok \u{1F44D}\u{1F3FD}', 'Ciao \u{1F1EE}\u{1F1F9}',
    'Fuoco ❤️‍\u{1F525}', 'Uno 1️⃣']) {
    const m = C.leggiMessaggio({ app: 'chrome', dominio: 'mail.google.com', elementi: [...testa({ valore: v }), el('inv', 'pulsante', 'Invia')] });
    assert.equal(pieno(m), true, JSON.stringify(v));
  }
  for (const v of ['pago ‮0001', 'Ciao​Marta', 'a‍b', 'x️', '\u{1F468}‍', '‍\u{1F469}', 'Ciao⁦Marta']) {
    const m = C.leggiMessaggio({ app: 'chrome', dominio: 'mail.google.com', elementi: [...testa({ valore: v }), el('inv', 'pulsante', 'Invia')] });
    assert.equal(pieno(m), false, JSON.stringify(v));
    assert.equal(C.motivoIncompleto(m), 'format', JSON.stringify(v));
  }
  // addresses and names stay strict
  assert.equal(C.messaggioCompleto({ complete: true, bccReadable: true, from: 'a@studio.example', app: 'Chrome', origin: 'https://posta.example', subject: 'x',
    body: 'y', recipients: [{ role: 'to', address: 'marta@onda.example', name: 'Marta ❤️' }], attachments: [] }), false);
  // the soft hyphen also matches between the HTML and the body
  const h = { complete: true, bccReadable: true, from: 'a@studio.example', app: 'Chrome', origin: 'https://posta.example', subject: 'x',
    body: 'Ciao Marta', html: '<p>Ciao Mar&shy;ta</p>', recipients: [{ role: 'to', address: 'marta@onda.example' }], attachments: [] };
  assert.equal(C.partiNascoste({ ...h, html: '<p>Ciao Mar­ta</p>' }), false);
});

test('poc-onesto · BASSO-2: a chip of a read mail outside the compose window does not stop; inside it does', () => {
  const finestra = (chip) => C.leggiMessaggio({ app: 'chrome', dominio: 'mail.google.com', elementi: [el('w', 'finestra', 'Nuovo messaggio', R(0, 0, 600, 500)),
    ...testa(R(10, 130, 500, 200)).map((e) => ({ ...R(10, 10, 500, 20), ...e })), el('inv', 'pulsante', 'Invia', R(10, 450, 60, 30)),
    el('r', 'finestra', 'Fattura di marzo', R(700, 0, 600, 500)), chip] });
  assert.equal(pieno(finestra(el('c', 'collegamento', 'Fattura.pdf (148 KB)', R(710, 400, 200, 30)))), true, 'chip outside');
  assert.equal(pieno(finestra(el('c', 'collegamento', 'Fattura.pdf (148 KB)', { ...R(710, 400, 200, 30),
    allegato: { name: 'Fattura.pdf', size: 151552, sha256: 'b'.repeat(64) } }))).valueOf(), true, 'verified chip outside: not on the card');
  const fuori = finestra(el('c', 'collegamento', 'Fattura.pdf (148 KB)', { ...R(710, 400, 200, 30), allegato: { name: 'Fattura.pdf', size: 1, sha256: 'b'.repeat(64) } }));
  assert.equal(fuori.attachments.length, 0, 'an attachment of the read mail is not on the card');
  assert.equal(pieno(finestra(el('c', 'collegamento', 'Fattura.pdf (148 KB)', R(20, 400, 200, 30)))), false, 'chip inside');
  assert.equal(pieno(finestra(el('c', 'pulsante', 'id_ed25519 (1 K)'))), false, 'chip without a rectangle counts');
});
