/* 0.2.10, fast start: the splash leaves when the app is drawn, and what is typed under it is never lost nor sent twice. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { MASSIMO_MS, RIPIEGO_MS, chiediSubito, creaTastiDiAvvio, pezziDaChiedereSubito, vitaDelVelo } from '../../src/avvio-velo.js';
import { unisciBozza } from '../../src/app/invio-in-attesa.js';

/** Minimal page on the real `EventTarget`: only what the module uses. */
function pagina({ bozza = '', visibile = true, host = false, dialoghi = [], svuota = null } = {}) {
  const orologio = []; const invii = []; const nodi = {};
  const nodo = (tagName, id) => Object.assign(new EventTarget(), { tagName, id, attributi: {}, getAttribute(n) { return this.attributi[n] ?? null; },
    setAttribute(n, v) { this.attributi[n] = v; }, remove() { delete nodi[id]; }, focus() { document.activeElement = this; } });
  const body = nodo('BODY', 'body'); const testa = [];
  const document = Object.assign(new EventTarget(), { body, activeElement: body, readyState: 'loading', getElementById: (id) => nodi[id] ?? null, querySelectorAll: () => dialoghi,
    createElement: (t) => nodo(t.toUpperCase(), ''), head: { append: (n) => testa.push(n) } });
  for (const [t, id] of [['DIV', 'talosAvvio'], ['TEXTAREA', 'composerInput'], ['INPUT', 'altro']]) nodi[id] = nodo(t, id);
  const campo = nodi.composerInput;
  Object.assign(campo, { value: bozza, disabled: false, readOnly: false, getClientRects: () => (visibile ? [{}] : []),
    setSelectionRange(da) { this.selectionStart = da; }, form: { requestSubmit: () => { invii.push(campo.value); if (svuota === 'subito') campo.value = ''; else if (svuota) orologio.push({ ms: 'svuota', f: () => { campo.value = ''; } }); } } });
  const finestra = { Event, ClipboardEvent: class extends Event { constructor(t, o) { super(t, o); this.clipboardData = o.clipboardData; } },
    DataTransfer: class { files = []; items = { add: (f) => this.files.push(f) }; }, addEventListener: (t, f) => orologio.push({ t, f }), setTimeout: (f, ms) => orologio.push({ ms, f }),
    matchMedia: () => ({ matches: true }), ...(host ? { __talosHarnessHost: {} } : {}) };
  const premi = (key, resto = {}, su = body) => {
    const e = Object.defineProperty(new Event('keydown', { cancelable: true }), 'target', { value: su });
    document.dispatchEvent(Object.assign(e, { key, ctrlKey: false, altKey: false, metaKey: false, shiftKey: false, isComposing: false, repeat: false, ...resto })); return e;
  };
  const scrivi = (testo) => [...testo].forEach((k) => premi(k));
  let aperture = 0; // the Home card that opens the writing screen
  document.querySelector = (q) => (q === '#schermoHome [data-home-action="home.conversation"]' ? { click() { aperture += 1; campo.getClientRects = () => [{}]; } } : null);
  return { aperture: () => aperture, document, finestra, orologio, invii, campo, premi, scrivi, testa, velo: () => document.getElementById('talosAvvio') };
}
const scatta = (p, ms) => { const ora = p.orologio.filter((o) => o.ms === ms); for (const o of ora) { p.orologio.splice(p.orologio.indexOf(o), 1); o.f(); } }; // a timer fires once

test('the splash leaves on the second voice, whatever the order, with no minimum time', () => {
  for (const ordine of [['schermata', 'pagina'], ['pagina', 'schermata']]) {
    const p = pagina(); let uscite = 0;
    const pronta = vitaDelVelo({ finestra: p.finestra, documento: p.document, allUscita: () => { uscite += 1; } });
    assert.equal(p.velo().getAttribute('data-anima'), null, 'the logo is whole from the first frame: nothing starts');
    pronta(ordine[0]); pronta(ordine[0]); pronta('altro');
    assert.equal(p.velo().getAttribute('data-uscita'), null, 'one voice alone would uncover the skeleton');
    pronta(ordine[1]);
    assert.equal(p.velo().getAttribute('data-uscita'), 'si'); assert.equal(uscite, 1);
    pronta(ordine[1]); scatta(p, MASSIMO_MS); assert.equal(uscite, 1, 'it leaves once');
    scatta(p, 140); assert.equal(p.velo(), null);
  }
});
test('an app that never answers does not keep the splash for ever', () => {
  for (const ms of [RIPIEGO_MS, MASSIMO_MS]) {
    const p = pagina(); vitaDelVelo({ finestra: p.finestra, documento: p.document });
    p.orologio.filter((o) => o.t === 'load').forEach((o) => o.f());
    scatta(p, ms); assert.equal(p.velo().getAttribute('data-uscita'), 'si', `after ${ms}`);
  }
});
test('text typed early is in the composer, focused, and an early Enter sends it exactly once', () => {
  const p = pagina({ svuota: 'subito' }); const consegna = creaTastiDiAvvio({ finestra: p.finestra, documento: p.document });
  let sentito = 0; p.campo.addEventListener('input', () => { sentito += 1; });
  p.scrivi(' ciaox'); p.premi('Backspace'); p.premi('Enter', { shiftKey: true }); p.scrivi('a te');
  p.premi('Enter'); p.premi('Enter'); p.premi('Enter', { repeat: true });
  consegna(); consegna();
  assert.deepEqual(p.invii, ['ciao\na te']); assert.equal(p.campo.value, ''); assert.equal(sentito, 1);
  assert.equal(p.document.activeElement, p.campo);
  assert.equal(p.premi('k').defaultPrevented, false, 'after the hand-over the keys belong to the page'); assert.equal(p.campo.value, '');
});
test('what is typed after the early Enter is kept for the next message: never in the one sent, never sent by itself', () => {
  for (const svuota of ['subito', 'dopo']) {
    const p = pagina({ svuota }); const consegna = creaTastiDiAvvio({ finestra: p.finestra, documento: p.document });
    p.scrivi('uno'); p.premi('Enter'); p.scrivi('duex'); p.premi('Backspace'); p.premi('Enter'); p.scrivi('tre'); consegna();
    scatta(p, 50); assert.deepEqual(p.invii, ['uno']);
    scatta(p, 'svuota'); scatta(p, 50);
    assert.equal(p.campo.value, 'due\ntre', svuota); assert.deepEqual(p.invii, ['uno']);
  }
});
test('an early Enter does not send over an open dialog nor after a press elsewhere: all the words stay in the field', () => {
  const altrove = (p) => p.document.dispatchEvent(Object.defineProperty(new Event('pointerdown'), 'target', { value: { closest: () => null } }));
  for (const [opzioni, prima] of [[{ dialoghi: [{ getClientRects: () => [{}] }] }, () => {}], [{}, altrove], [{}, (p) => p.document.getElementById('altro').focus()]]) {
    const p = pagina(opzioni); const consegna = creaTastiDiAvvio({ finestra: p.finestra, documento: p.document });
    p.scrivi('ciao'); p.premi('Enter'); p.scrivi('poi'); prima(p); consegna();
    assert.deepEqual(p.invii, []); assert.equal(p.campo.value, 'ciao\npoi');
  }
});
test('files and pictures pasted early reach the composer as a paste, once, and hold back the early send', () => {
  const p = pagina(); const consegna = creaTastiDiAvvio({ finestra: p.finestra, documento: p.document }); const foto = { name: 'a.png' }; const arrivati = [];
  p.campo.addEventListener('paste', (e) => arrivati.push(...e.clipboardData.files));
  const e = Object.defineProperty(new Event('paste', { cancelable: true }), 'target', { value: p.document.body });
  p.document.dispatchEvent(Object.assign(e, { clipboardData: { files: [foto], getData: () => '' } })); assert.equal(e.defaultPrevented, true);
  p.scrivi('guarda'); p.premi('Enter'); consegna(); consegna();
  assert.deepEqual(arrivati, [foto]); assert.equal(p.campo.value, 'guarda'); assert.deepEqual(p.invii, []);
});
test('a held Enter is not a send, and a page already loaded still has its way out', () => {
  const p = pagina(); const consegna = creaTastiDiAvvio({ finestra: p.finestra, documento: p.document });
  p.scrivi('ciao'); p.premi('Enter', { repeat: true }); consegna();
  assert.deepEqual([p.campo.value, p.invii.length], ['ciao', 0]);
  const q = pagina(); q.document.readyState = 'complete';
  vitaDelVelo({ finestra: q.finestra, documento: q.document }); scatta(q, RIPIEGO_MS);
  assert.equal(q.velo().getAttribute('data-uscita'), 'si');
});

test('without Enter nothing is sent; an Enter on nothing is nothing', () => {
  const p = pagina(); const consegna = creaTastiDiAvvio({ finestra: p.finestra, documento: p.document });
  assert.equal(p.premi('Enter').defaultPrevented, false); p.scrivi('bozza'); consegna();
  assert.equal(p.campo.value, 'bozza'); assert.deepEqual(p.invii, []);
});
test('on Home the text opens the writing screen, in sight and focused, and is not sent; a kept draft is not sent along', () => {
  const casa = pagina({ visibile: false }); const a = creaTastiDiAvvio({ finestra: casa.finestra, documento: casa.document });
  casa.scrivi('ciao'); casa.premi('Enter'); a();
  assert.equal(casa.campo.value, 'ciao'); assert.deepEqual(casa.invii, []); assert.equal(casa.aperture(), 1, 'the words are in sight'); assert.equal(casa.document.activeElement, casa.campo);
  const muta = pagina({ visibile: false }); creaTastiDiAvvio({ finestra: muta.finestra, documento: muta.document })(); assert.equal(muta.aperture(), 0, 'nothing typed: Home stays');
  const conBozza = pagina({ bozza: 'vecchia ' }); const b = creaTastiDiAvvio({ finestra: conBozza.finestra, documento: conBozza.document });
  conBozza.scrivi('nuova'); conBozza.premi('Enter'); b();
  assert.equal(conBozza.campo.value, 'vecchia nuova'); assert.deepEqual(conBozza.invii, []);
});
test('a kept draft and the words typed under the splash stay apart, with the same rule as the app (`unisciBozza`) and no doubled line', () => {
  const unita = (bozza, scritta) => {
    const p = pagina({ bozza }); const consegna = creaTastiDiAvvio({ finestra: p.finestra, documento: p.document });
    for (const k of scritta) p.premi(k === '\n' ? 'Enter' : k, { shiftKey: k === '\n' });
    consegna(); assert.deepEqual(p.invii, []); return p.campo.value;
  };
  assert.equal(unita('bozza vecchia', 'testo nuovo'), 'bozza vecchia\ntesto nuovo');
  for (const [bozza, scritta] of [['bozza vecchia', 'testo nuovo'], ['bozza', 'bozza e altro'], ['', 'testo'], ['bozza', ''], ['bozza', '\n']]) assert.equal(unita(bozza, scritta), unisciBozza(bozza, scritta));
  assert.equal(unita('riga\n', 'altra'), 'riga\naltra'); assert.equal(unita('parola ', 'altra'), 'parola altra');
});
test('a slow reopening: the splash goes, the words wait for the conversation and leave once; a click elsewhere gives them back at once', () => {
  const prepara = () => { const p = pagina({ visibile: false }); const pronta = vitaDelVelo({ finestra: p.finestra, documento: p.document, allUscita: creaTastiDiAvvio({ finestra: p.finestra, documento: p.document }) }); return { p, pronta }; };
  const { p, pronta } = prepara();
  p.scrivi('ciao'); p.premi('Enter'); pronta('pagina'); scatta(p, MASSIMO_MS);
  assert.equal(p.velo().getAttribute('data-uscita'), 'si'); assert.equal(p.campo.value, '', 'not left in the hidden field'); assert.equal(p.aperture(), 0); assert.deepEqual(p.invii, []);
  assert.equal(p.premi('x', {}, p.document.getElementById('talosAvvio')).defaultPrevented, false, 'a focused control of the page keeps its keys');
  p.campo.getClientRects = () => [{}]; pronta('schermata'); pronta('schermata');
  assert.deepEqual(p.invii, ['ciao']);
  const altrove = prepara();
  altrove.p.scrivi('ciao'); altrove.p.premi('Enter'); scatta(altrove.p, MASSIMO_MS);
  altrove.p.document.dispatchEvent(new Event('pointerdown')); altrove.p.campo.getClientRects = () => [{}]; scatta(altrove.p, 0);
  assert.equal(altrove.p.campo.value, 'ciao'); assert.deepEqual(altrove.p.invii, []);
  altrove.pronta('schermata'); altrove.pronta('pagina'); assert.equal(altrove.p.campo.value, 'ciao'); assert.deepEqual(altrove.p.invii, []);
});
test('shortcuts, composition and real fields keep their keys; the focus is never stolen nor taken on the phone', () => {
  const p = pagina(); const consegna = creaTastiDiAvvio({ finestra: p.finestra, documento: p.document }); const altro = p.document.getElementById('altro');
  for (const e of [p.premi('r', { ctrlKey: true }), p.premi('a', { isComposing: true }), p.premi('x', {}, altro), p.premi('F5')]) assert.equal(e.defaultPrevented, false);
  altro.focus(); consegna(); assert.equal(p.campo.value, ''); assert.equal(p.document.activeElement, altro);
  const tel = pagina({ host: true }); creaTastiDiAvvio({ finestra: tel.finestra, documento: tel.document })(); assert.notEqual(tel.document.activeElement, tel.campo);
});
test('the composer does not take the focus when the person has clicked elsewhere or a dialog is open', () => {
  const premi = (p, id) => p.document.dispatchEvent(Object.defineProperty(new Event('pointerdown'), 'target', { value: { closest: (s) => (s === `#${id}` ? {} : null) } }));
  const fuoco = (opzioni, prima = () => {}) => { const p = pagina(opzioni); const consegna = creaTastiDiAvvio({ finestra: p.finestra, documento: p.document }); prima(p); p.scrivi('ciao'); consegna();
    assert.equal(p.campo.value, 'ciao', 'the words are never lost'); return p.document.activeElement === p.campo; };
  assert.equal(fuoco({}), true);
  assert.equal(fuoco({}, (p) => premi(p, 'altrove')), false, 'clicked elsewhere');
  assert.equal(fuoco({}, (p) => premi(p, 'talosAvvio')), true, 'a press on the splash is not a choice');
  assert.equal(fuoco({ dialoghi: [{ getClientRects: () => [{}] }] }), false, 'a dialog is open');
  assert.equal(fuoco({ dialoghi: [{ getClientRects: () => [] }] }), true, 'a dialog in the page but not shown');
});
test('the Italian piece is asked at once only when the start language is Italian', () => {
  const it = JSON.stringify({ appearance: { uiLanguage: 'it' } }); const en = JSON.stringify({ appearance: { uiLanguage: 'en' } });
  assert.deepEqual(pezziDaChiedereSubito({ lingueBrowser: ['it-IT', 'en'] }), ['/lingua-it.js', '/desktop-scenes.js']);
  assert.deepEqual(pezziDaChiedereSubito({ salvate: it, lingueBrowser: ['en-US'] }), ['/lingua-it.js', '/desktop-scenes.js']);
  assert.deepEqual(pezziDaChiedereSubito({ salvate: en, lingueBrowser: ['it-IT'] }), ['/desktop-scenes.js']);
  assert.deepEqual(pezziDaChiedereSubito({ salvate: '{rotto', lingueBrowser: ['fr', 'en', 'it'] }), ['/desktop-scenes.js']);
  const p = pagina(); chiediSubito({ finestra: { localStorage: { getItem: () => it }, navigator: {} }, documento: p.document });
  assert.deepEqual(p.testa.filter((l) => l.rel === 'modulepreload').map((l) => l.href), ['/lingua-it.js', '/desktop-scenes.js']);
});
test('both voices are spoken by the app, and the template fades as long as the module waits', () => {
  const leggi = (f) => readFileSync(new URL(`../../${f}`, import.meta.url), 'utf8');
  assert.match(leggi('src/legacy/app.js'), /avviaWorkspaceDesktop\(\)\.finally\(\(\) => \{ window\.__talosAvvioPronta\?\.\('schermata'\);/u);
  assert.match(leggi('src/main.js'), /__talosAvvioPronta\?\.\('pagina'\)/u);
  assert.match(leggi('index.template.html'), /transition:opacity \.12s ease\}/u);
});
