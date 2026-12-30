import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { creaVistaViva } from '../../src/components/browser-vivo.js';

/*
 * Browser integrato, fase 1 (20/12/2026): la vista viva non perde il lavoro della persona e non tace.
 *   BV-ORDINE      un fotogramma decodificato in ritardo non copre quello più nuovo
 *   BV-GESTO       un gesto che non arriva si vede, e il messaggio se ne va da solo
 *   BV-VISIBILITA  finestra nascosta ⇒ si ferma solo la trasmissione; si chiude a `pagehide` o per scelta
 *   BV-COPIA       davanti alla copia testuale la vista lo dice
 * Il percorso vero (Chromium, rotta, modulo compilato) sta in `tests/browser-ritorno-alla-finestra.test.mjs`.
 */
const leggi = (percorso) => readFileSync(new URL(`../../src/${percorso}`, import.meta.url), 'utf8');
const modulo = async (nome) => {
  const dove = new URL(`../../src/components/${nome}`, import.meta.url);
  assert.ok(existsSync(dove), `manca ${nome}`);
  return import(dove);
};

function nodo(tag) {
  const n = {
    tag, className: '', textContent: '', hidden: false, width: 0, height: 0, dataset: {}, figli: [], disegni: [], attributi: {},
    classList: { add() {}, remove() {} },
    setAttribute: (k, v) => { n.attributi[k] = String(v); }, getAttribute: (k) => n.attributi[k] ?? null,
    append: (...x) => n.figli.push(...x), replaceChildren: (...x) => { n.figli = x; },
    addEventListener() {}, removeEventListener() {}, getBoundingClientRect: () => ({ left: 0, top: 0, width: 800, height: 600 }),
    getContext: () => ({ drawImage: (immagine) => n.disegni.push(immagine.nome) }),
  };
  return n;
}

/** Una vista con i fotogrammi di schermo, le decodifiche e i timer dati a mano. */
function banco() {
  const coda = []; const decodifiche = []; const timer = []; const errori = [];
  const finestra = {
    Blob, atob,
    requestAnimationFrame: (f) => coda.push(f), cancelAnimationFrame() {},
    createImageBitmap: () => new Promise((ok, ko) => decodifiche.push({ ok, ko })),
    setTimeout: (f, ms) => { timer.push({ f, ms, vivo: true }); return timer.length; },
    clearTimeout: (id) => { if (timer[id - 1]) timer[id - 1].vivo = false; },
  };
  const contenitore = nodo('div');
  const vista = creaVistaViva(contenitore, { documento: { createElement: nodo }, finestra, onErrore: (e) => errori.push(e) });
  const chiusi = [];
  return {
    vista, decodifiche, timer, errori, chiusi, contenitore,
    immagine: (nome) => ({ nome, width: 800, height: 600, close: () => chiusi.push(nome) }),
    async arriva(dati) { vista.frame({ dati, metadati: { deviceWidth: 800 } }); coda.splice(0).forEach((f) => f()); await respira(); },
  };
}
const respira = () => new Promise((ok) => setTimeout(ok, 0));

test('BV-ORDINE-01: il fotogramma 1, decodificato dopo il 2, non lo copre; si conta fra gli scartati e si libera', async () => {
  const b = banco();
  await b.arriva('AAAA');
  await b.arriva('BBBB');
  assert.equal(b.decodifiche.length, 2, 'premessa: due decodifiche in volo insieme');
  b.decodifiche[1].ok(b.immagine('nuovo')); await respira();
  b.decodifiche[0].ok(b.immagine('vecchio')); await respira();
  assert.deepEqual(b.vista.tela.disegni, ['nuovo'], 'a schermo resta il più recente');
  assert.deepEqual(b.chiusi.sort(), ['nuovo', 'vecchio'], 'e nessuno dei due tiene memoria');
  const { ricevuti, dipinti, scartati } = b.vista.misura();
  assert.deepEqual({ ricevuti, dipinti, scartati }, { ricevuti: 2, dipinti: 1, scartati: 1 });
});

test('BV-ORDINE-02: in ordine si dipingono tutti; un vecchio illeggibile non dà «errore» sopra uno nuovo che si vede', async () => {
  const b = banco();
  await b.arriva('AAAA'); b.decodifiche[0].ok(b.immagine('uno')); await respira();
  await b.arriva('BBBB'); b.decodifiche[1].ok(b.immagine('due')); await respira();
  assert.deepEqual(b.vista.tela.disegni, ['uno', 'due']);
  await b.arriva('CCCC'); await b.arriva('DDDD');
  b.decodifiche[3].ok(b.immagine('quattro')); await respira();
  b.decodifiche[2].ko(new Error('rotto')); await respira();
  assert.equal(b.vista.stato(), 'pronto');
  assert.deepEqual(b.errori, []);
});

test('BV-GESTO-01: un gesto non recapitato mostra un avviso nella vista, che sparisce da solo; uno recapitato tace', async () => {
  const b = banco();
  assert.equal(typeof b.vista.avviso, 'function', 'la vista sa mostrare un avviso');
  const riga = b.vista.radice.figli.find((x) => x.className.includes('__avviso'));
  assert.equal(riga.hidden, true);
  assert.equal(riga.getAttribute('role'), 'status');
  const { inviaGestoVerificato } = await modulo('browser-collegamento.js');
  assert.equal(await inviaGestoVerificato({ tipo: 'clic' }, { invia: async () => ({}), avvisa: b.vista.avviso }), true);
  assert.equal(riga.hidden, true, 'arrivato: niente da dire');
  assert.equal(await inviaGestoVerificato({ tipo: 'clic' }, { invia: async () => { throw new Error('rete'); }, avvisa: b.vista.avviso }), false);
  assert.equal(riga.hidden, false);
  assert.ok(riga.textContent.length > 10);
  b.timer.filter((x) => x.vivo).at(-1).f();
  assert.equal(riga.hidden, true, 'breve: non resta a schermo');
  b.vista.avviso('ancora');
  b.vista.distruggi();
  assert.equal(b.timer.some((x) => x.vivo && x !== b.timer[0]), false, 'la vista smontata non lascia timer');
});

test('BV-GESTO-02: app.js manda i gesti da `inviaGestoVerificato`, e il rifiuto non finisce più nel niente', () => {
  const app = leggi('legacy/app.js');
  const riga = app.split('\n').find((x) => x.includes('/api/v1/browser/vivo/gesto'));
  assert.match(riga, /inviaGestoVerificato\(/);
  assert.doesNotMatch(riga, /catch\(\(\) => \{\}\)/);
});

/* ── punto 1 ─────────────────────────────────────────────────────────────────────────────────── */
function bersaglio(extra = {}) {
  const mani = new Map();
  return {
    ...extra, mani,
    addEventListener: (t, f) => { mani.set(t, [...(mani.get(t) || []), f]); },
    removeEventListener: (t, f) => { mani.set(t, (mani.get(t) || []).filter((x) => x !== f)); },
    lancia(t) { for (const f of mani.get(t) || []) f({ type: t }); },
  };
}
async function bancoCollegamento({ nascosta = false } = {}) {
  const { creaCollegamentoBrowser } = await modulo('browser-collegamento.js');
  const documento = bersaglio({ visibilityState: nascosta ? 'hidden' : 'visible' });
  const finestra = bersaglio();
  const flussi = []; const chiusure = []; const messaggi = []; let assenti = 0; let fermi = 0;
  class Flusso { constructor(url) { this.url = url; this.aperto = true; flussi.push(this); } close() { this.aperto = false; } }
  const collegamento = creaCollegamentoBrowser({
    sessione: 'la mia', documento, finestra, EventSourceFn: Flusso,
    navigatore: { sendBeacon: (url) => { chiusure.push(url); return true; } },
    suMessaggio: (m) => messaggi.push(m), suFermo: () => { fermi += 1; }, suAssente: () => { assenti += 1; },
  });
  return { collegamento, documento, finestra, flussi, chiusure, messaggi, assenti: () => assenti, fermi: () => fermi,
    vai(stato) { documento.visibilityState = stato; documento.lancia('visibilitychange'); } };
}

test('BV-VISIBILITA-01: nascosta, ferma solo la trasmissione; al ritorno riparte sulla stessa sessione; nessuna chiusura', async () => {
  const b = await bancoCollegamento();
  b.collegamento.avvia();
  assert.equal(b.flussi.length, 1);
  b.vai('hidden');
  assert.equal(b.flussi[0].aperto, false, 'a finestra nascosta nessuno dipinge');
  assert.deepEqual(b.chiusure, [], 'ma la pagina vera resta');
  b.vai('hidden'); b.vai('visible'); b.vai('visible');
  assert.equal(b.flussi.length, 2, 'un flusso nuovo, uno solo');
  assert.equal(b.flussi[1].url, b.flussi[0].url);
  assert.match(b.flussi[1].url, /sessione=la%20mia$/);
  b.flussi[1].onmessage({ data: '{"dati":"x"}' });
  assert.deepEqual(b.messaggi, [{ dati: 'x' }]);
  assert.deepEqual(b.chiusure, []);
});

test('BV-VISIBILITA-02: `pagehide` chiude la pagina vera, anche mentre si sta ancora aprendo; dopo lo smontaggio non più', async () => {
  const b = await bancoCollegamento();
  b.finestra.lancia('pagehide'); // prima di avvia(): l'apertura è in corso
  assert.deepEqual(b.chiusure, ['/api/v1/browser/vivo/chiudi?sessione=la%20mia']);
  b.collegamento.avvia();
  b.collegamento.chiudi();
  assert.equal(b.flussi[0].aperto, false);
  b.finestra.lancia('pagehide'); b.vai('hidden'); b.vai('visible');
  assert.equal(b.chiusure.length, 1);
  assert.equal(b.flussi.length, 1, 'smontato vuol dire smontato');
});

test('BV-VISIBILITA-03: aperta a finestra nascosta aspetta il ritorno; scaduta nel frattempo lo dice una volta e non si riaggancia', async () => {
  const b = await bancoCollegamento({ nascosta: true });
  b.collegamento.avvia();
  assert.equal(b.flussi.length, 0);
  b.vai('visible');
  assert.equal(b.flussi.length, 1);
  b.flussi[0].onerror();
  assert.equal(b.fermi(), 1);
  b.flussi[0].onmessage({ data: JSON.stringify({ errore: 'no page', codice: 'BROWSER_VIVO_SCHEDA_ASSENTE' }) });
  assert.equal(b.assenti(), 1);
  assert.equal(b.flussi[0].aperto, false, 'EventSource riproverebbe per sempre');
  assert.deepEqual(b.messaggi, []);
  b.vai('hidden'); b.vai('visible');
  assert.equal(b.flussi.length, 1);
});

test('BV-VISIBILITA-04: in app.js nessuna chiusura del browser vivo parte più da `visibilitychange`', () => {
  const app = leggi('legacy/app.js');
  assert.doesNotMatch(app, /chiudiIlBrowserVivoAllUscita/);
  assert.doesNotMatch(app, /sendBeacon[^\n]*\bdove\b/);
  assert.match(app, /creaCollegamentoBrowser\(/);
});

/* ── punto 5 ─────────────────────────────────────────────────────────────────────────────────── */
test('BV-COPIA-01: la copia testuale si dichiara; la pagina, la viva e un indirizzo rifiutato no; il motivo già detto vince', async () => {
  const { avvisoDellaLettura } = await modulo('browser-copia.js');
  const lettura = { tipo: 'lettura', url: 'https://example.org', testo: 'ciao' };
  const detto = avvisoDellaLettura(lettura, 'testo', '');
  assert.match(detto, /text copy|copia testuale/);
  assert.match(detto, /not the real page|non la pagina vera/);
  assert.equal(avvisoDellaLettura(lettura, 'pagina', ''), '');
  assert.equal(avvisoDellaLettura({ ...lettura, tipo: 'viva' }, 'testo', ''), '');
  assert.equal(avvisoDellaLettura({ ...lettura, rifiutata: true }, 'testo', ''), '');
  assert.equal(avvisoDellaLettura(null, 'testo', ''), '');
  assert.equal(avvisoDellaLettura(lettura, 'testo', 'Il sito vieta. Qui sotto il testo.'), 'Il sito vieta. Qui sotto il testo.');
  assert.match(leggi('components/browser.js'), /mostraAvviso\(situazione === 'loaded' \? avvisoDellaLettura\(s, modoQui, avvisoCornice\) : ''\)/);
});

test('BV-TESTI: ogni frase nuova c’è nelle due lingue, diversa, e il rifiuto dell’isolamento è detto a parole', async () => {
  const { TESTI } = await import('../../src/i18n/testi/index.js');
  for (const chiave of ['browserVivo.gestureLost', 'browserVivo.textCopy', 'browserVivo.expired', 'errori.BROWSER_VIVO_SENZA_ISOLAMENTO.message']) {
    assert.ok(TESTI.it[chiave], `it ${chiave}`);
    assert.ok(TESTI.en[chiave], `en ${chiave}`);
    assert.notEqual(TESTI.it[chiave], TESTI.en[chiave]);
  }
});
