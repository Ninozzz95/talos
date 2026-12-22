// P18: cures of the P17 adversarial review (C:/T/cu-sb/rev-cu-p17/REVISIONE.md). The PoCs of poc-p17.mjs, poc-p17-lettore.mjs,
// poc-onesti.mjs and poc-mutanti.mjs are ported here. Principle: shrink what passes (a white list), never list lookalikes.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as C from '../src/computer-use/conferma-invio.mjs';

const base = { complete: true, bccReadable: true, from: 'a@studio.example', app: 'Chrome', origin: 'https://posta.example', subject: 'Ciao',
  recipients: [{ role: 'to', address: 'marta@onda.example' }], attachments: [] };
const ok = (body, html) => { const m = { ...base, body, html }; return !C.partiNascoste(m) && C.messaggioCompleto(m); };
const carta = (body, html) => C.creaRevisioneInvio({ impostazioni: () => ({ sendReview: true }), registro: { pendente: () => false } }).richiedi({ ...base, body, html });
const L = (txt, href, pre = 'Vedi ', post = ' grazie') => [pre + txt + post, `<p>${pre}<a href="${href}">${txt}</a>${post}</p>`];
const EVIL = 'https://evil.example';

// ---------- MEDIO-1: link text, a white list instead of a list of dots ----------
test('P18-01 · MEDIO-1: a link text is free only if it is words of one script; every dot or fullwidth character must equal the target', () => {
  for (const [t, perche] of [['banca\u0702com', 'U+0702 Syriac dot'], ['banca\u0701com', 'U+0701'], ['banca\uA60Ecom', 'U+A60E Vai'],
    ['banca\u0660com', 'U+0660 Arabic zero'], ['banca\u06F0com', 'U+06F0'], ['banca\uA4F8com', 'U+A4F8 Lisu'], ['banca\u00B7com', 'U+00B7 middle dot'],
    ['banca\u2027com', 'U+2027'], ['banca\u30FBcom', 'U+30FB'], ['banca\u2E33com', 'U+2E33'], ['banca\u{10A50}com', 'U+10A50'],
    ['ｂａｎｃａ．ｃｏｍ', 'all fullwidth'], ['ｂａｎｃａ·ｃｏｍ', 'fullwidth with middle dot'], ['ｂａｎｃａ', 'fullwidth letters only'],
    ['b\u0430nca', 'Latin mixed with Cyrillic'], ['banca\u02D9com', 'modifier symbol dot above'], ['banca\u02B0com', 'Latin modifier letter (Lm)'], ['banca\uA78Fcom', 'U+A78F Latin sinological dot (Lo)'], ['صفحة ٢', 'Arabic-Indic digit'],
    ['banca;com', 'other ASCII mark'], ['banca/com', 'slash'], ['banca.com', 'ASCII dot'], ['banc\u0323om', 'combining dot below that does not compose']])
    assert.equal(ok(...L(t, EVIL)), false, perche);
  for (const t of ['qui', 'Clicca qui!', "l'offerta (nuova): vedi", 'Pagina 2', 'città', 'здесь', 'הנה', 'Sì? - no'])
    assert.equal(ok(...L(t, EVIL)), true, 'a plain word: ' + t);
});

// ---------- MEDIO-2: mailto through the address checks, the comma only in the host ----------
test('P18-02 · MEDIO-2: a mailto target passes the address checks; a comma stops in the host and passes in the path', () => {
  for (const h of ['mailto:\u043C\u0430\u0440\u0442\u0430@onda.example', 'mailto:marta\u3164@onda.example', 'mailto:marta\u2800@onda.example',
    'https://a,b.example/', 'https://a,b.example'])
    assert.equal(ok(...L('qui', h)), false, h);
  for (const h of ['https://maps.example/@1,2', 'https://evil.example/a,b', 'https://www.google.com/maps/@41.9,12.5,15z'])
    assert.equal(ok(...L('qui', h)), true, h);
  const g = 'https://www.google.com/maps/@41.9,12.5,15z';
  assert.equal(ok(...L(g, g)), true, 'Google Maps link with its own text');
  assert.deepEqual(carta(...L('qui', 'https://maps.example/@1,2')).card.linkLines, [{ text: 'qui', to: 'https://maps.example/@1,2' }]);
});

// ---------- BASSO-4: honest false alarms ----------
test('P18-03 · BASSO-4: bare domain auto-link, tel:, a trailing dot or comma pass; the cap and non-ASCII paths stay', () => {
  for (const h of ['http://banca.com', 'https://banca.com', 'http://banca.com/', 'https://banca.com/'])
    assert.equal(ok(...L('banca.com', h)), true, 'bare domain ' + h);
  for (const h of [EVIL, 'https://banca.com.evil.example', 'https://evil.banca.com', 'http://banca.co'])
    assert.equal(ok(...L('banca.com', h)), false, 'bare domain to ' + h);
  assert.equal(ok(...L('+39 06 1234 5678', 'tel:+390612345678')), true, 'phone number in a signature');
  assert.equal(ok(...L('+39 06 1234 5678', 'tel:+39 06-1234.5678')), true, 'tel: with spaces, dashes and dots');
  assert.equal(ok(...L('Chiamami', 'tel:+390612345678')), true, 'a word to a tel: target');
  assert.deepEqual(carta(...L('+39 06 1234 5678', 'tel:+390612345678')).card.linkLines, [{ text: '+39 06 1234 5678', to: 'tel:+390612345678' }]);
  for (const h of ['tel:+39%0a', 'tel:*21#', 'tel:+39,123', 'tel:+39;ext=1', 'tel:', 'tel:+39\u3164', 'TEL:+39123'])
    assert.equal(ok(...L('Chiamami', h)), false, h);
  assert.equal(ok(...L('+39 06 999', 'tel:+390612345678')), false, 'a different number in the text');
  assert.equal(ok(...L('qui.', 'https://banca.com')), true, 'a trailing dot');
  assert.equal(ok(...L('qui,', 'https://banca.com')), true, 'a trailing comma');
  assert.equal(ok(...L('banca.com.', EVIL)), false, 'a trailing dot does not free an address');
  assert.equal(ok(...L('qui..', EVIL)), false, 'only one trailing mark');
  assert.equal(ok(...L('qui', 'https://evil.example/' + 'a'.repeat(180))), false, 'over 200 characters');
  const w = 'https://it.wikipedia.org/wiki/Citt\u00E0';
  assert.equal(ok(...L(w, w)), false, 'a non-ASCII path stays a stop');
});

test('P18-04 · BASSO-4: in an rtl mail the rtl rule reads the text outside the links; the links follow the link rules', () => {
  const r = (b, h) => ok(b, h);
  assert.equal(r('שלום www.banca.com תודה', '<div dir="rtl">שלום <a href="https://www.banca.com">www.banca.com</a> תודה</div>'), true, 'www link');
  assert.equal(r('שלום www.banca.com תודה', '<div dir="rtl">שלום <a href="https://evil.example">www.banca.com</a> תודה</div>'), false, 'lying www link');
  assert.equal(r('שלום bank תודה', '<div dir="rtl">שלום bank תודה</div>'), false, 'a Latin word outside links');
  assert.equal(r('שלום bank תודה', '<div dir="rtl">שלום <a href="https://evil.example">bank</a> תודה</div>'), true, 'a Latin word as link text (card shows the target)');
});

// ---------- BASSO-2b and BASSO-3: the window reader ----------
const el = (ref, ruolo, nome, extra = {}) => ({ ref, ruolo, nome, ...extra });
const T = { it: ['Da', 'A', 'Ccn', 'Oggetto', 'Messaggio'], en: ['From', 'To', 'Bcc', 'Subject', 'Message Body'], fr: ['De', '\u00C0', 'Cci', 'Objet', 'Corps du message'],
  de: ['Von', 'An', 'Bcc', 'Betreff', 'Nachrichtentext'], es: ['De', 'Para', 'CCO', 'Asunto', 'Cuerpo del mensaje'] };
const testa = (l) => { const [da, a, ccn, ogg, m] = T[l]; return [el('da', 'campo', da, { valore: 'acquisti@studio.example' }), el('a', 'campo', a, { valore: 'marta@onda.example' }),
  el('ccn', 'campo', ccn, { valore: 'ada@studio.example' }), el('ogg', 'campo', ogg, { valore: 'Saluti' }), el('m', 'campo', m, { valore: 'Ciao Marta, a presto.' })]; };
const pieno = (extra, invia = 'Invia', l = 'it') => { const m = C.leggiMessaggio({ app: 'chrome', dominio: 'posta.example',
  elementi: [...testa(l), ...extra, ...(invia ? [el('inv', 'pulsante', invia)] : [])] }); return m.complete === true && C.messaggioCompleto(m) ? m : null; };

test('P18-05 · BASSO-2b: known control names with no Send button to give the language stop', () => {
  assert.equal(pieno([el('c', 'pulsante', 'Grassetto'), el('c2', 'pulsante', 'Bold')], null), null, 'two languages without Send');
  assert.equal(pieno([el('c', 'pulsante', 'Grassetto')], null), null, 'one control without Send');
  assert.notEqual(pieno([el('c', 'pulsante', 'Grassetto')]), null, 'the same control with Invia');
  assert.notEqual(pieno([]), null, 'only Invia');
});

test('P18-06 · BASSO-3: honest French, German and Spanish windows are complete', () => {
  for (const [l, invia, extra] of [['fr', 'Envoyer', ['Options de mise en forme', 'Gras', 'Joindre des fichiers']],
    ['de', 'Senden', ['Formatierungsoptionen', 'Fett', 'Dateien anh\u00E4ngen']], ['es', 'Enviar', ['Opciones de formato', 'Negrita', 'Adjuntar archivos']]]) {
    const m = pieno(extra.map((n, i) => el('k' + i, i ? 'pulsante' : 'gruppo', n)), invia, l);
    assert.notEqual(m, null, 'honest ' + l);
    assert.equal(m.subject, 'Saluti', l);
    assert.deepEqual(m.recipients.map(r => r.role).sort(), ['bcc', 'to'], l);
  }
  const fr = C.leggiMessaggio({ app: 'chrome', dominio: 'posta.example', elementi: [...testa('fr'), el('cc', 'campo', 'Cc', { valore: 'bea@onda.example' }), el('inv', 'pulsante', 'Envoyer')] });
  assert.deepEqual(fr.recipients.map(r => r.role).sort(), ['bcc', 'cc', 'to'], 'French Cc');
  const en = C.leggiMessaggio({ app: 'chrome', dominio: 'posta.example', elementi: [...testa('en'), el('inv', 'pulsante', 'Send')] });
  assert.equal(en.complete, true, 'English stays complete');
});
