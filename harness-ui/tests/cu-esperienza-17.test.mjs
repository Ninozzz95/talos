// P17: cures of the P16 adversarial review (C:/T/cu-sb/rev-cu-p16/REVISIONE.md). Every PoC of poc-p16.mjs,
// poc-meta-nascosta.mjs and poc-lettore-p16.mjs is ported here. Principle: shrink what passes, never parse more cleverly.
import test from 'node:test';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { mkdtempSync } from 'node:fs';
import * as C from '../src/computer-use/conferma-invio.mjs';
import { eseguiCompito } from '../src/computer-use/ciclo.mjs';
import { POLITICHE } from '../src/computer-use/protezioni.mjs';
import { creaRegistroConsegna } from '../src/computer-use/consegna-pendente.mjs';
import { creaConfermaInvio } from '../frontend/src/components/computer-use/conferma-invio.js';
import { impostaLingua } from '../frontend/src/components/lingua.js';
import { documento } from '../frontend/tests/unit/aiuto-dom-blocchi.mjs';

const registro = () => creaRegistroConsegna(join(mkdtempSync(join(tmpdir(), 'cu-p17-')), 'p'));
const base = { complete: true, bccReadable: true, from: 'a@studio.example', app: 'Chrome', origin: 'https://posta.example', subject: 'Ciao',
  recipients: [{ role: 'to', address: 'marta@onda.example' }], attachments: [] };
const ok = (body, html) => { const m = { ...base, body, html }; return !C.partiNascoste(m) && C.messaggioCompleto(m); };
const carta = (body, html) => C.creaRevisioneInvio({ impostazioni: () => ({ sendReview: true }), registro: { pendente: () => false } }).richiedi({ ...base, body, html });
const L = (txt, href, pre = 'Vedi ', post = ' grazie') => [pre + txt.replace(/&shy;/g, '\u00AD') + post, `<p>${pre}<a href="${href}">${txt}</a>${post}</p>`];

// ---------- ALTO-1: the link target ----------
test('P17-01 · ALTO-1: a link target passes only if ASCII, http(s) or a plain mailto, short, without spaces, format or commas', () => {
  const pad = (p) => 'https://banca.com' + p.repeat(400) + '@evil.example';
  for (const [href, perche] of [['https://banca.com@evil.example', 'userinfo'], ['https://b\u0430nca.com', 'Cyrillic host'],
    ['https://xn--bnca-5ve.com', 'punycode of a mixed host'], ['javascript:fetch(1)', 'javascript:'], ['data:text/html,&lt;b&gt;x&lt;/b&gt;', 'data:'],
    ['mailto:marta@onda.example?cc=spia@evil.example', 'mailto with cc'], ['mailto:marta@onda.example?bcc=spia@evil.example', 'mailto with bcc'],
    ['mailto:marta@onda.example?body=x', 'mailto with body'], ['mailto:marta@onda.example,spia@evil.example', 'mailto with two addresses'],
    ['https://evil.example/&#x202E;moc.acnab', 'RLO entity'], ['https://evil.example/\u202Emoc.acnab', 'raw RLO'], ['https://ev\u200Bil.example', 'ZWSP'],
    ['https://banca.com&#10;@evil.example', 'newline entity'], ['https://banca.com' + '%20'.repeat(3000) + '@evil.example', 'very long'],
    ['https://evil.example/?a=1, https://banca.com', 'comma'], ['https://evil.example/' + 'a'.repeat(190), 'over 200 characters'],
    [pad('\u2800'), 'braille blank'], [pad('\u3164'), 'hangul filler'], [pad('\u3000'), 'ideographic space'], ['ftp://banca.com/x', 'other scheme'],
    ['https://banca.com\\@evil.example', 'backslash'], ['mailto:\u043C\u0430\u0440\u0442\u0430@onda.example', 'mailto Cyrillic local part'],
    ['mailto:marta\u3164@onda.example', 'mailto hangul filler'], ['mailto:marta\u2800@onda.example', 'mailto braille blank'], ['https://a,b.example/', 'comma in the host'], ['//evil.example', 'no scheme'], ['https:evil.example', 'no slashes']])
    assert.equal(ok(...L('Banca', href)), false, perche);
  const [b, h] = L('riscontro', 'https://evil.example');
  assert.equal(ok(b, h), true, 'a plain word to an ASCII https target');
  assert.equal(ok(...L('scrivimi', 'mailto:marta@onda.example')), true, 'a plain mailto');
  assert.equal(ok(...L('qui', 'https://evil.example/' + 'a'.repeat(179))), true, '200 characters');
  assert.deepEqual(carta(b, h).card.linkLines, [{ text: 'riscontro', to: 'https://evil.example' }]);
});

test('P17-02 · ALTO-1: the card shows one link per line as «text → target», really rendered', () => {
  const body = 'Sito https://banca.com, paga qui';
  const html = '<p>Sito <a href="https://banca.com">https://banca.com</a>, paga <a href="https://evil.example">qui</a></p>';
  const r = carta(body, html);
  assert.equal(r.ok, true);
  assert.deepEqual(r.card.linkLines, [{ text: 'https://banca.com', to: 'https://banca.com' }, { text: 'qui', to: 'https://evil.example' }]);
  impostaLingua('it');
  const n = creaConfermaInvio(documento(), { app: 'chrome', requestId: r.card.requestId, send: { ...r.card, status: 'requested' } });
  const righe = n.querySelectorAll('.sendLink').map((x) => x.textContent);
  assert.equal(righe.length, 2, 'one line per link');
  assert.ok(righe[0].includes('https://banca.com → https://banca.com'), righe[0]);
  assert.ok(righe[1].includes('qui → https://evil.example'), righe[1]);
  assert.ok(!n.textContent.includes('https://banca.com, https://evil.example'), 'not joined with commas');
});

// ---------- MEDIO-1: text that looks like an address ----------
test('P17-03 · MEDIO-1: URL-looking link text must equal the target; adjacent links stop; editor auto-links pass', () => {
  for (const [args, perche] of [[L('banca&shy;.com', 'https://evil.example'), 'SHY'], [L('banca\u2024com', 'https://evil.example'), 'U+2024'],
    [L('banca\uFF0Ecom', 'https://evil.example'), 'U+FF0E'], [L('banca\u3002it', 'https://evil.example'), 'U+3002'], [L('banca\uFF61it', 'https://evil.example'), 'U+FF61'],
    [L('192.168.10.1', 'https://evil.example'), 'IP'], [L('banca.com', 'https://evil.example'), 'plain dot'], [L('marta@onda.example', 'mailto:spia@evil.example'), 'mail'],
    [L('https://banca.com', 'https://evil.example'), 'scheme'],
    [['Vedi banca.com grazie', '<p>Vedi banca<a href="https://evil.example">.com</a> grazie</p>'], 'split banca<a>.com</a>'],
    [['Vedi banca.com grazie', '<p>Vedi <a href="https://evil.example">banca</a><a href="https://evil.example">.com</a> grazie</p>'], 'two links banca + .com'],
    [['Vedi unodue grazie', '<p>Vedi <a href="https://a.example">uno</a><a href="https://b.example">due</a> grazie</p>'], 'two adjacent links'],
    [['Vedi uno due grazie', '<p>Vedi <a href="https://a.example">uno</a><b> </b><a href="https://b.example">due</a> grazie</p>'], 'adjacent with a tag between']])
    assert.equal(ok(...args), perche.startsWith('adjacent with a tag') ? true : false, perche);
  for (const [args, perche] of [[L('www.banca.com', 'http://www.banca.com'), 'www auto-link http'], [L('www.banca.com', 'https://www.banca.com/'), 'www auto-link https /'],
    [L('https://banca.com', 'https://banca.com/'), 'trailing slash'], [L('marta@onda.example', 'mailto:marta@onda.example'), 'mail auto-link'],
    [['Vedi uno e due', '<p>Vedi <a href="https://a.example">uno</a> e <a href="https://b.example">due</a></p>'], 'two links with words between']])
    assert.equal(ok(...args), true, perche);
});

// ---------- the reader (poc-lettore-p16.mjs) ----------
const el = (ref, ruolo, nome, extra = {}) => ({ ref, ruolo, nome, ...extra });
const testa = () => [el('da', 'campo', 'Da', { valore: 'acquisti@studio.example' }), el('a', 'campo', 'A', { valore: 'marta@onda.example' }),
  el('ccn', 'campo', 'Ccn', { valore: 'ada@studio.example' }), el('ogg', 'campo', 'Oggetto', { valore: 'Saluti' }),
  el('m', 'campo', 'Messaggio', { valore: 'Ciao Marta, a presto.' })];
const leggi = (extra, invia = 'Invia') => C.leggiMessaggio({ app: 'chrome', dominio: 'posta.example', elementi: [...testa(), ...extra, el('inv', 'pulsante', invia)] });
const passa = (extra, invia) => { const m = leggi(extra, invia); return m.complete === true && C.messaggioCompleto(m); };

test('P17-04 · MEDIO-2: only a real shortcut in brackets is dropped from a control name', () => {
  assert.equal(passa([el('c', 'pulsante', 'Bold (Ctrl+B IBAN IT60X0542811101000000999999)')]), false, 'IBAN after the shortcut');
  assert.equal(passa([el('c', 'pulsante', 'Grassetto (Ctrl id_ed25519.pem)')]), false, 'a key file after Ctrl');
  assert.equal(passa([el('c', 'pulsante', 'Grassetto (Ctrl+B) x')]), false, 'text after the brackets');
  assert.equal(passa([el('c', 'pulsante', 'Grassetto (Ctrl-B)'), el('c2', 'pulsante', 'Corsivo (Ctrl+Maiusc+I)')]), true, 'honest shortcuts');
  assert.equal(passa([], 'Invia (Ctrl-Invio)'), true, 'honest Send with its shortcut');
  assert.equal(passa([el('c', 'pulsante', 'Grassetto (F12)')]), false, 'a bare key without modifier is not a shortcut');
});

test('P17-05 · BASSO-1: control names once, in the language of Send; «altro» only for toolbars; a chip named like a control stops', () => {
  for (const n of ['Send', 'Format', 'Quote', 'Font', 'Delete', 'emoji', 'Gras', 'Fett'])
    assert.equal(passa([el('c', 'pulsante', n)]), false, `«${n}» in an Italian window`);
  assert.equal(passa([el('c', 'pulsante', 'Invia')]), false, 'two Send');
  assert.equal(passa([el('c', 'pulsante', 'Send'), el('c2', 'pulsante', 'Send')], 'Send'), false, 'two «Send» in an English window');
  assert.equal(passa([el('c', 'pulsante', 'Grassetto'), el('c2', 'pulsante', 'grassetto ')]), false, 'a known name twice');
  assert.equal(passa([el('c', 'pulsante', 'cc'), el('c2', 'collegamento', 'Cc')]), false, '«cc» twice in two roles');
  assert.equal(passa([el('c', 'altro', 'Format')]), false, 'altro «Format»');
  assert.equal(passa([el('c', 'altro', 'Formattazione')]), false, 'altro «Formattazione»');
  assert.equal(passa([el('c', 'altro', 'Barra degli strumenti')]), true, 'altro toolbar');
  assert.equal(passa([el('c', 'gruppo', 'Opzioni di formattazione')]), true, 'group of formatting options');
  const conChip = leggi([el('c', 'pulsante', 'Grassetto (12 KB)', { allegato: { name: 'Grassetto', size: 12000, sha256: 'a'.repeat(64) } })]);
  assert.equal(conChip.complete, false, 'a chip named exactly like a control');
  assert.equal(passa([el('c', 'pulsante', 'Grassetto'), el('c2', 'pulsante', 'Corsivo'), el('c3', 'pulsante', 'Allega file')]), true, 'honest Italian bar');
  // BASSO-5: honest French, German and Spanish windows
  assert.equal(passa([el('c', 'pulsante', 'Gras'), el('c2', 'pulsante', 'Italique'), el('c3', 'pulsante', 'Joindre des fichiers')], 'Envoyer'), true, 'fr');
  assert.equal(passa([el('c', 'pulsante', 'Fett'), el('c2', 'pulsante', 'Kursiv'), el('c3', 'pulsante', 'Dateien anhängen')], 'Senden'), true, 'de');
  assert.equal(passa([el('c', 'pulsante', 'Negrita'), el('c2', 'pulsante', 'Cursiva'), el('c3', 'pulsante', 'Adjuntar archivos')], 'Enviar'), true, 'es');
  assert.equal(passa([el('c', 'pulsante', 'Bold'), el('c2', 'pulsante', 'Italic')], 'Send'), true, 'en');
  assert.equal(passa([el('c', 'pulsante', 'Fett')], 'Envoyer'), false, 'German name in a French window');
});

test('P17-06 · BASSO-2: without frames a window passes only with the compose window name', () => {
  assert.equal(passa([el('c', 'finestra', 'id_ed25519')]), false);
  assert.equal(passa([el('c', 'finestra', 'IBAN IT60X0542811101000000999999')]), false);
  assert.equal(passa([el('c', 'finestra', 'Nuovo messaggio')]), true);
  assert.equal(passa([el('c', 'finestra', 'Saluti')]), true, 'the window named after the subject');
});

// ---------- BASSO-3: an iframe named like a recipient (kills M10 of P16) ----------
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
test('P17-07 · BASSO-3: Enter in an iframe named like a recipient does not send', async () => {
  assert.deepEqual(await giro(mail(), { tipo: 'tasti', ref: 'a', combinazione: 'Enter', tasti: ['Enter'] }), { carte: 1, eseguite: ['tasti ref=a'] }, 'honest');
  const fr = [el('fr', 'campo', 'marta@onda.example', { valore: '', ...R(320, 30, 270, 90) }), el('wa', 'campo', 'A', { valore: '', ...R(330, 40, 200, 20) })];
  assert.deepEqual(await giro([...mail(), ...fr], { tipo: 'tasti', ref: 'wa', combinazione: 'Enter', tasti: ['Enter'] }), { carte: 0, eseguite: [] });
});

// ---------- BASSO-4: rtl ----------
test('P17-08 · BASSO-4: under rtl any non-rtl letter stops; digits and punctuation pass', () => {
  for (const t of ['Ева א Боб', 'Εύα א Βοβ', 'Bob א Eve'])
    assert.equal(ok(t, `<div dir="rtl">${t}</div>`), false, t);
  for (const t of ['הפגישה ב 10', 'المبلغ ٥٠٠', 'שלום, מה שלומך?'])
    assert.equal(ok(t, `<div dir="rtl">${t}</div>`), true, t);
});
