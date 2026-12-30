/*
 * Riga 31 (owner 11/12/2026, PROGETTO-31-FINESTRA-VERA §3 punti 4 e 9): la carta «Finestra di lavoro» delle Impostazioni e la riga
 * «Compatta a 525k di 700k · ~0,16 $ a messaggio» della scheda Contesto, con «Cambia». I blocchi sono COPIATI dal sorgente del server
 * (`descriviFinestraDiLavoro` di `src/impostazioni-contesto.mjs`, eseguito l'11/12 con i prezzi 0,30 $/M e 0,03 $/M in cache): mai inventati.
 */
import { descriviFinestraDiLavoro, finestraAutomaticaPer } from '../../../src/impostazioni-contesto.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { documento, clic } from './aiuto-dom-blocchi.mjs';
import { impostaLingua } from '../../src/components/lingua.js';
import { TESTI } from '../../src/i18n/testi/index.js';
import {
  EVENTO_APRI_FINESTRA_DI_LAVORO, EVENTO_SCEGLI_FINESTRA_DI_LAVORO, formatoDollari, kiloToken, leggiFinestraLibera,
  rigaFinestraDiLavoro, testoCostoDellaScelta, vociDelMenu,
} from '../../src/components/finestra-di-lavoro.js';
import { aiutoDelleSoglie, montaCartaFinestraDiLavoro } from '../../src/components/carta-finestra-di-lavoro.js';
import { disegnaContesto } from '../../src/components/pannello/contesto.js';
import { creaStato } from '../fixtures/pannello-dati.mjs';

/* descriviFinestraDiLavoro({ finestra: 700_000, fonte: 'catalogo', prezzo: { in: 0.3 }, prezzoCacheLettura: 0.03 }) */
const SETTECENTO = {
  finestra: 700000, fonte: 'catalogo', scelta: 'auto', token: 700000, soglia: 525000, emergenza: 630000, prezzi: 'noti',
  scelte: [
    { valore: 'auto', token: 700000, soglia: 525000, emergenza: 630000, costoPerMessaggio: { freddo: 0.1575, caldo: 0.01575, valuta: 'USD' } },
    { valore: 200000, token: 200000, soglia: 150000, emergenza: 180000, costoPerMessaggio: { freddo: 0.045, caldo: 0.0045, valuta: 'USD' } },
    { valore: 400000, token: 400000, soglia: 300000, emergenza: 360000, costoPerMessaggio: { freddo: 0.09, caldo: 0.009, valuta: 'USD' } },
    { valore: 600000, token: 600000, soglia: 450000, emergenza: 540000, costoPerMessaggio: { freddo: 0.135, caldo: 0.0135, valuta: 'USD' } },
    { valore: 700000, token: 700000, soglia: 525000, emergenza: 630000, costoPerMessaggio: { freddo: 0.1575, caldo: 0.01575, valuta: 'USD' } },
  ],
  passo: 50000, minima: 100000, massima: 700000,
};
/* descriviFinestraDiLavoro({ finestra: 1_000_000, fonte: 'catalogo', scelta: 350_000, prezzo: { in: 0.3 } }) — senza prezzo in cache */
const MILIONE_350 = {
  finestra: 1000000, fonte: 'catalogo', scelta: 350000, token: 350000, soglia: 262500, emergenza: 315000, prezzi: 'noti',
  scelte: [
    { valore: 'auto', token: 1000000, soglia: 750000, emergenza: 900000, costoPerMessaggio: { freddo: 0.225, caldo: null, valuta: 'USD' } },
    { valore: 200000, token: 200000, soglia: 150000, emergenza: 180000, costoPerMessaggio: { freddo: 0.045, caldo: null, valuta: 'USD' } },
    { valore: 400000, token: 400000, soglia: 300000, emergenza: 360000, costoPerMessaggio: { freddo: 0.09, caldo: null, valuta: 'USD' } },
    { valore: 600000, token: 600000, soglia: 450000, emergenza: 540000, costoPerMessaggio: { freddo: 0.135, caldo: null, valuta: 'USD' } },
    { valore: 900000, token: 900000, soglia: 675000, emergenza: 810000, costoPerMessaggio: { freddo: 0.2025, caldo: null, valuta: 'USD' } },
  ],
  passo: 50000, minima: 100000, massima: 900000,
};
/* descriviFinestraDiLavoro({ finestra: 400_000, fonte: 'rotta', prezzo: null }) */
const IGNOTI = {
  finestra: 400000, fonte: 'rotta', scelta: 'auto', token: 400000, soglia: 300000, emergenza: 360000, prezzi: 'ignoti',
  scelte: [
    { valore: 'auto', token: 400000, soglia: 300000, emergenza: 360000, costoPerMessaggio: null },
    { valore: 200000, token: 200000, soglia: 150000, emergenza: 180000, costoPerMessaggio: null },
    { valore: 400000, token: 400000, soglia: 300000, emergenza: 360000, costoPerMessaggio: null },
  ],
  passo: 50000, minima: 100000, massima: 400000,
};
/* descriviFinestraDiLavoro({ finestra: 32_768, fonte: 'motore-locale' }) */
const LOCALE = {
  finestra: 32768, fonte: 'motore-locale', scelta: 'auto', token: 32768, soglia: 24576, emergenza: 29491, prezzi: 'locale',
  scelte: [{ valore: 'auto', token: 32768, soglia: 24576, emergenza: 29491, costoPerMessaggio: null }], passo: 50000, minima: 100000, massima: null,
};

test('FL31-01 (punto 4): ogni voce del menu col costo di un messaggio, memoria calda e fredda; la scelta libera in coda in proporzione', () => {
  impostaLingua('en');
  try {
    assert.deepEqual(vociDelMenu(SETTECENTO, 'acme/grande'), [
      { valore: 'auto', testo: 'Automatic · whole window (700k) · ~$0.02 warm, ~$0.16 cold per message' },
      { valore: '200000', testo: '200k · ~$0.005 warm, ~$0.05 cold per message' },
      { valore: '400000', testo: '400k · ~$0.009 warm, ~$0.09 cold per message' },
      { valore: '600000', testo: '600k · ~$0.01 warm, ~$0.14 cold per message' },
      { valore: '700000', testo: '700k · ~$0.02 warm, ~$0.16 cold per message' },
    ]);
    const voci = vociDelMenu(MILIONE_350, 'acme/grande');
    assert.deepEqual(voci.map((v) => v.valore), ['auto', '200000', '400000', '600000', '900000', '350000'], 'la scelta di Avanzate in coda');
    assert.equal(voci[0].testo, 'Automatic · whole window (1M) · ~$0.23 per message', 'senza prezzo in cache: solo la fredda');
    assert.equal(voci.at(-1).testo, '350k · ~$0.08 per message', '262.500 / 750.000 × 0,225 $ = 0,07875 $');
    impostaLingua('it');
    assert.equal(vociDelMenu(SETTECENTO, 'acme/grande')[0].testo, 'Automatica · tutta la finestra (700k) · ~0,02 $ calda, ~0,16 $ fredda a messaggio');
  } finally { impostaLingua('it'); }
});

test('FL31-01b (0.2.10): dove TALOS riduce l\'Automatica il menu dice quanta su quanta, coi numeri del server; gli altri modelli come prima', () => {
  const blocco = (modello, scelta = null, finestra = 1_000_000) => descriviFinestraDiLavoro({ finestra, fonte: 'catalogo', scelta, automatica: finestraAutomaticaPer(modello) });
  const V4 = 'deepseek/deepseek-v4-pro';
  const auto = (b, m) => vociDelMenu(b, m)[0].testo;
  try {
    impostaLingua('it');
    assert.equal(auto(blocco(V4), V4), 'Automatica · 400k su 1M');
    assert.equal(auto(blocco(V4, 600_000), V4), 'Automatica · 400k su 1M', 'anche quando la persona ha scelto altro');
    assert.equal(auto(blocco('acme/grande'), 'acme/grande'), 'Automatica · tutta la finestra (1M)');
    assert.equal(auto(blocco(V4, null, 128_000), V4), 'Automatica · tutta la finestra (128k)', 'la finestra vera sta sotto il limite');
    impostaLingua('en');
    assert.equal(auto(blocco(V4), V4), 'Automatic · 400k of 1M');
    assert.equal(auto(blocco('acme/grande'), 'acme/grande'), 'Automatic · whole window (1M)');
  } finally { impostaLingua('it'); }
  /* i testi che valgono per tutti i modelli non promettono la finestra intera */
  assert.match(TESTI.it['varie.workingWindow.card.description'], /Automatica usa tutta la finestra, o una parte per i modelli/u);
  assert.match(TESTI.en['varie.workingWindow.card.description'], /Automatic uses the whole window, or part of it for the models/u);
  assert.doesNotMatch(TESTI.it['varie.workingWindow.card.none'], /tutta la sua finestra/u);
  assert.doesNotMatch(TESTI.en['varie.workingWindow.card.none'], /whole window/u);
});

test('FL31-02 (punto 4): piano ChatGPT «incluso nel piano», motore locale «gratis, più lento», prezzo ignoto senza numero', () => {
  impostaLingua('en');
  try {
    assert.equal(testoCostoDellaScelta(SETTECENTO.scelte[0], { prezzi: 'noti', modello: 'chatgpt:gpt-5.5' }), 'included in your plan');
    assert.equal(testoCostoDellaScelta(null, { prezzi: 'ignoti', modello: 'lmstudio:qwen3-8b' }), 'free, slower');
    assert.equal(testoCostoDellaScelta(LOCALE.scelte[0], { prezzi: LOCALE.prezzi, modello: 'acme/x' }), 'free, slower');
    assert.equal(testoCostoDellaScelta(IGNOTI.scelte[0], { prezzi: 'ignoti', modello: 'acme/x' }), '', 'mai un costo inventato');
    assert.equal(testoCostoDellaScelta(SETTECENTO.scelte[0], { prezzi: 'ignoti', modello: 'acme/x' }), '', 'prezzi ignoti vince sul numero');
    assert.deepEqual(vociDelMenu(IGNOTI, 'acme/x').map((v) => v.testo), ['Automatic · whole window (400k)', '200k', '400k']);
    assert.equal(formatoDollari(0.0045), '$0.005'); assert.equal(formatoDollari(Number.NaN), '');
    assert.equal(kiloToken(1_050_000), '1.05M'); assert.equal(kiloToken(0), '');
    impostaLingua('it');
    assert.equal(testoCostoDellaScelta(null, { modello: 'chatgpt:gpt-5.5' }), 'incluso nel piano');
    assert.equal(testoCostoDellaScelta(null, { modello: 'ollama:llama3' }), 'gratis, più lento');
    assert.equal(formatoDollari(0.16), '0,16 $');
  } finally { impostaLingua('it'); }
});

test('FL31-03 (Q3): il valore libero di Avanzate a passi di 50k fra 100k e la finestra; la finestra vera esatta sotto 900k', () => {
  const lim = { minima: 100_000, massima: 900_000, passo: 50_000, vera: 1_000_000 };
  for (const [testo, valore] of [['350k', 350_000], ['350000', 350_000], ['350.000', 350_000], ['350,000', 350_000], [' 0,9m ', 900_000], ['100k', 100_000]]) {
    assert.deepEqual(leggiFinestraLibera(testo, lim), { ok: true, valore }, testo);
  }
  for (const testo of ['325k', '50k', '950k', '1m', 'tanti', '', '-200k', '35']) assert.deepEqual(leggiFinestraLibera(testo, lim), { ok: false }, testo);
  const piccola = { minima: 100_000, massima: 131_072, passo: 50_000, vera: 131_072 };
  assert.deepEqual(leggiFinestraLibera('131072', piccola), { ok: true, valore: 131_072 }, 'la finestra vera esatta, sotto 900k');
  assert.deepEqual(leggiFinestraLibera('131071', piccola), { ok: false });
  assert.deepEqual(leggiFinestraLibera('200k', { ...lim, massima: null }), { ok: false }, 'senza finestra nota nessuna scelta');
});

test('FL31-04 (punto 9): la riga della scheda Contesto dice soglia, finestra e costo; il costo solo dal blocco dello stesso modello', () => {
  impostaLingua('en');
  try {
    assert.deepEqual(rigaFinestraDiLavoro({ limite: { soglia: 525_000, finestra: 700_000 }, blocco: SETTECENTO, modello: 'acme/grande' }),
      { testo: 'Compacts at 525k of 700k · ~$0.02 warm, ~$0.16 cold per message', modello: 'acme/grande' });
    assert.equal(rigaFinestraDiLavoro({ limite: { soglia: 262_500, finestra: 1_000_000, lavoro: 350_000 }, blocco: MILIONE_350, modello: 'acme/grande' }).testo,
      'Compacts at 262.5k of 350k · ~$0.08 per message', 'con la finestra di lavoro scelta, la riga dice quella');
    assert.equal(rigaFinestraDiLavoro({ limite: { soglia: 525_000, finestra: 700_000 }, blocco: null, modello: 'acme/grande' }).testo, 'Compacts at 525k of 700k');
    assert.equal(rigaFinestraDiLavoro({ limite: { soglia: 24_576, finestra: null }, modello: 'local:qwen' }).testo, 'Compacts at 24.6k · free, slower');
    assert.equal(rigaFinestraDiLavoro({ limite: { soglia: 300_000, finestra: 400_000 }, modello: 'chatgpt:gpt-5.5' }).testo, 'Compacts at 300k of 400k · included in your plan');
    assert.equal(rigaFinestraDiLavoro({ limite: null }), null);
    impostaLingua('it');
    assert.equal(rigaFinestraDiLavoro({ limite: { soglia: 525_000, finestra: 700_000 }, blocco: SETTECENTO, modello: 'acme/grande' }).testo,
      'Compatta a 525k di 700k · ~0,02 $ calda, ~0,16 $ fredda a messaggio');
  } finally { impostaLingua('it'); }
});

test('FL31-05: le soglie della carta, e il perché quando non si sceglie', () => {
  impostaLingua('en');
  try {
    assert.equal(aiutoDelleSoglie(SETTECENTO, 'acme/grande'), 'Compacts at 525k at the end of a turn, and at once at 630k.');
    assert.equal(aiutoDelleSoglie(LOCALE, 'local:qwen'), TESTI.en['varie.workingWindow.card.localHelp']);
    assert.equal(aiutoDelleSoglie(null, 'acme/x'), TESTI.en['varie.workingWindow.card.unknownWindow']);
  } finally { impostaLingua('it'); }
});

test('FL31-06: inglese e italiano hanno le stesse chiavi e gli stessi segnaposto; niente più tetto del motore', () => {
  const chiavi = Object.keys(TESTI.en).filter((k) => k.startsWith('varie.workingWindow.') || k.startsWith('processi.inspector.limitWhyWorking'));
  assert.ok(chiavi.length >= 30, `chiavi: ${chiavi.length}`);
  const segnaposto = (s) => [...String(s).matchAll(/\{(\w+)\}/gu)].map((x) => x[1]).sort().join(',');
  for (const k of chiavi) {
    assert.equal(typeof TESTI.it[k], 'string', `manca in italiano: ${k}`);
    assert.equal(segnaposto(TESTI.it[k]), segnaposto(TESTI.en[k]), k);
    assert.doesNotMatch(k, /-/u, 'chiavi senza trattino');
  }
  for (const lingua of ['en', 'it']) {
    for (const [k, v] of Object.entries(TESTI[lingua])) {
      if (!/compat|compact/iu.test(k + v)) continue;
      assert.doesNotMatch(v, /tetto del motore|engine ceiling|engine's ceiling/iu, `${lingua} ${k}: ${v}`);
    }
  }
});

/* ---------- la riga nella scheda Contesto, disegnata (DOM finto dei blocchi, come `pannello-contesto-evitati-disegno.test.mjs`) ---------- */
const S = creaStato(Date.parse('2026-12-11T15:00:00Z'));
const POLITICA = { triggerTokens: 525_000, warningTokens: 472_500, windowTokens: 700_000, source: 'route-minimum', windowSource: 'real-window', modelId: 'acme/grande' };
function disegna(dati) {
  const doc = documento();
  doc.querySelector = (s) => doc.body.querySelector(s);
  doc.querySelectorAll = (s) => doc.body.querySelectorAll(s);
  doc.documentElement = doc.body;
  doc.defaultView = { Node: doc.body.constructor, getComputedStyle: () => ({}) };
  const prima = globalThis.document;
  globalThis.document = doc;
  try {
    const contenitore = doc.createElement('div');
    doc.body.append(contenitore);
    disegnaContesto(contenitore, dati);
    return { doc, contenitore };
  } finally { globalThis.document = prima; }
}

test('FL31-07 (punto 9): «Compacts at 525k of 700k · costo» sotto la barra, e «Change» chiede la carta sul modello della chat', () => {
  impostaLingua('en');
  try {
    const dati = { ...S.contesto, schedaContesto: { ...S.contesto.schedaContesto, budget: null, politica: POLITICA }, finestraDiLavoro: { modello: 'acme/grande', blocco: SETTECENTO } };
    const { doc, contenitore } = disegna(dati);
    const note = contenitore.querySelectorAll('[data-contesto-finestra-di-lavoro]');
    assert.equal(note.length, 1, 'una riga sola');
    assert.match(note[0].textContent, /^Compacts at 525k of 700k · ~\$0\.02 warm, ~\$0\.16 cold per message Change$/u, note[0].textContent);
    const cambia = note[0].querySelector('[data-controllo="cambia-finestra"]');
    assert.equal(cambia.getAttribute('aria-label'), 'Change the working window');
    const chiesti = [];
    doc.addEventListener(EVENTO_APRI_FINESTRA_DI_LAVORO, (e) => chiesti.push(e.detail));
    clic(cambia);
    assert.deepEqual(chiesti, [{ modello: 'acme/grande' }]);

    /* al contrario: il blocco di un ALTRO modello non presta il suo costo; senza modello niente «Change» */
    const altro = disegna({ ...dati, finestraDiLavoro: { modello: 'acme/piccolo', blocco: SETTECENTO } }).contenitore;
    assert.match(altro.querySelector('[data-contesto-finestra-di-lavoro]').textContent, /^Compacts at 525k of 700k Change$/u);
    const senza = disegna({ ...dati, schedaContesto: { ...dati.schedaContesto, politica: { ...POLITICA, modelId: undefined } } }).contenitore;
    assert.equal(senza.querySelector('[data-contesto-finestra-di-lavoro]').textContent, 'Compacts at 525k of 700k');
    assert.equal(senza.querySelector('[data-controllo="cambia-finestra"]'), null);
  } finally { impostaLingua('it'); }
});

/* ---------- la carta con un DOM finto (come la sorella in `soglia-passaggio-revisore-unico-11-11.test.mjs`) ---------- */
function elemento(nome) {
  const figli = new Map(); const ascoltatori = {}; const attributi = new Map();
  return {
    nome, dataset: {}, style: {}, hidden: false, disabled: false, textContent: '', value: '', innerHTML: '', placeholder: '', title: '', opzioni: [], isConnected: false, nextElementSibling: null,
    setAttribute(k, v) { attributi.set(k, String(v)); }, getAttribute(k) { return attributi.has(k) ? attributi.get(k) : null; },
    addEventListener(tipo, fn) { (ascoltatori[tipo] ??= []).push(fn); }, removeEventListener() {},
    emetti(tipo, evento) { for (const fn of ascoltatori[tipo] ?? []) fn(evento); },
    querySelector(sel) { if (!figli.has(sel)) figli.set(sel, elemento(sel)); return figli.get(sel); },
    replaceChildren(...voci) { this.opzioni = voci; }, append(...n) { for (const x of n) if (x) x.isConnected = true; this.aggiunti = [...(this.aggiunti ?? []), ...n]; }, remove() { this.isConnected = false; }, after(n) { this.nextElementSibling = n; n.isConnected = true; },
    closest() { return null; }, focus() { this.focalizzato = true; }, click() { this.cliccato = (this.cliccato ?? 0) + 1; },
  };
}
const ok = (data) => ({ ok: true, json: async () => ({ ok: true, data }) });
const giri = async (n = 30) => { for (let i = 0; i < n; i += 1) await new Promise((r) => { setImmediate(r); }); };

function bancoCarta() {
  const pannello = elemento('pannello');
  pannello.querySelector = () => null; // nessuna sorella: la carta si appende al pannello
  let scheda = null;
  pannello.append = (n) => { scheda = n; n.isConnected = true; };
  const ascolta = new EventTarget();
  const documento = {
    createElement: (tag) => elemento(tag), getElementById: (id) => (id === 'setting-panel-memoria' ? pannello : null),
    addEventListener: (t, f) => ascolta.addEventListener(t, f), removeEventListener: (t, f) => ascolta.removeEventListener(t, f),
    dispatchEvent: (e) => ascolta.dispatchEvent(e), documentElement: elemento('radice'),
  };
  let scritte = {};
  const inviati = [];
  const blocchi = { 'acme/grande': SETTECENTO, 'chatgpt:gpt-5.5': { ...IGNOTI, prezzi: 'ignoti' } };
  const fetchFn = async (url, opzioni = {}) => {
    const u = String(url);
    if (u.startsWith('/api/v1/context-settings/model-window')) {
      const modello = new URL(u, 'http://x').searchParams.get('model');
      const scelta = scritte[modello] ?? 'auto';
      const base = blocchi[modello] ?? null;
      return ok({ modello, finestra: base?.finestra ?? null, fonte: 'catalogo', letta: { finestra: base?.finestra ?? null, fonte: 'catalogo' }, finestraDiLavoro: base ? { ...base, scelta, ...(scelta === 'auto' ? {} : { token: scelta, soglia: Math.floor(scelta * 0.75), emergenza: Math.floor(scelta * 0.9) }) } : null });
    }
    if (u === '/api/v1/context-settings' && opzioni.method === 'POST') {
      const corpo = JSON.parse(opzioni.body);
      inviati.push(corpo);
      for (const [id, v] of Object.entries(corpo.finestreDiLavoro)) { if (v === 'auto') delete scritte[id]; else scritte = { ...scritte, [id]: v }; }
      return ok({ finestreDiLavoro: { ...scritte } });
    }
    if (u === '/api/v1/context-settings') return ok({ finestreDiLavoro: { ...scritte } });
    if (u === '/api/v1/sessions') return ok({ items: [{ modello: 'acme/grande', avviataAlle: '2026-12-11T10:00:00Z' }, { modello: 'chatgpt:gpt-5.5', avviataAlle: '2026-12-11T09:00:00Z' }] });
    return { ok: false, json: async () => null };
  };
  const win = { requestAnimationFrame: (f) => f() };
  const carta = montaCartaFinestraDiLavoro({ documento, fetchFn, win });
  return { carta, documento, inviati, scheda: () => scheda };
}

test('FL31-08 (punto 9): la carta mostra i costi nel menu, scrive la scelta, la toglie con «Remove», e «Change» la apre sul modello', { timeout: 15_000 }, async () => {
  impostaLingua('en');
  const { carta, documento, inviati, scheda } = bancoCarta();
  try {
    await carta.leggi(); await giri();
    const s = scheda();
    assert.ok(s, 'la carta sta nel pannello Memoria e contesto');
    assert.equal(s.dataset.settingsCard, 'memoria-finestra-di-lavoro');
    const selM = s.querySelector('#setting-finestraLavoroModello'); const selS = s.querySelector('#setting-finestraLavoroScelta');
    assert.equal(selM.value, 'acme/grande', 'il modello della conversazione più recente');
    assert.deepEqual(selS.opzioni.map((o) => o.textContent), vociDelMenu(SETTECENTO, 'acme/grande').map((v) => v.testo));
    assert.equal(selS.value, 'auto'); assert.equal(selS.disabled, false);
    assert.equal(s.querySelector('[data-finestra-lavoro-avanzate]').hidden, false, 'Avanzate c\'è quando si può scegliere');

    selS.emetti('change', { target: { value: '400000' } }); await giri();
    assert.deepEqual(inviati.at(-1), { finestreDiLavoro: { 'acme/grande': 400_000 } });
    assert.equal(selS.value, '400000', 'il menu riletto dal server');
    const righe = s.querySelector('[data-finestra-lavoro-elenco]').opzioni;
    assert.equal(righe.length, 1);
    assert.equal(righe[0].dataset.finestraLavoroScritta, 'acme/grande');

    /* Avanzate: un valore fuori dai passi resta nel campo col messaggio, nessuna scrittura */
    const campo = s.querySelector('[data-finestra-lavoro-libera]');
    campo.value = '325k';
    s.querySelector('[data-finestra-lavoro-salva]').emetti('click', {}); await giri();
    assert.equal(inviati.length, 1, 'niente POST per un valore fuori dai passi');
    assert.equal(s.querySelector('[data-finestra-lavoro-stato]').textContent, TESTI.en['varie.workingWindow.card.invalid']);
    campo.value = '350k';
    s.querySelector('[data-finestra-lavoro-salva]').emetti('click', {}); await giri();
    assert.deepEqual(inviati.at(-1), { finestreDiLavoro: { 'acme/grande': 350_000 } });
    assert.equal(campo.value, '', 'salvato: il campo si svuota');

    /* «Remove» torna ad Automatica */
    const riga = s.querySelector('[data-finestra-lavoro-elenco]').opzioni[0];
    assert.equal(riga.dataset.finestraLavoroScritta, 'acme/grande');
    const [testoRiga, togli] = riga.aggiunti;
    assert.match(testoRiga.textContent, /grande.*350k/u, 'la riga dice modello e finestra');
    assert.equal(togli.textContent, TESTI.en['varie.workingWindow.card.remove']);
    togli.emetti('click', {}); await giri();
    assert.deepEqual(inviati.at(-1), { finestreDiLavoro: { 'acme/grande': 'auto' } });
    assert.equal(s.querySelector('[data-finestra-lavoro-elenco]').opzioni[0].textContent, TESTI.en['varie.workingWindow.card.none']);

    /* «Change» dalla scheda Contesto: la carta passa al modello della chat e apre il menu delle finestre */
    documento.dispatchEvent(new CustomEvent(EVENTO_SCEGLI_FINESTRA_DI_LAVORO, { detail: { modello: 'chatgpt:gpt-5.5' } })); await giri();
    assert.equal(selM.value, 'chatgpt:gpt-5.5');
    assert.deepEqual(selS.opzioni.map((o) => o.textContent), [
      'Automatic · whole window (400k) · included in your plan', '200k · included in your plan', '400k · included in your plan',
    ], 'il piano: «incluso», anche coi prezzi ignoti');
    assert.equal(selS.focalizzato, true, 'il menu delle finestre ha il fuoco');
    assert.equal(selS.cliccato, 1, 'e si apre una volta');
  } finally { carta.distruggi(); impostaLingua('it'); }
});

test('FL31-09: una finestra che il server rifiuta lascia la scelta di prima e dice perché; il motore locale non si sceglie', { timeout: 15_000 }, async () => {
  impostaLingua('en');
  const pannello = elemento('pannello'); pannello.querySelector = () => null;
  let scheda = null; pannello.append = (n) => { scheda = n; n.isConnected = true; };
  const documento = { createElement: (tag) => elemento(tag), getElementById: (id) => (id === 'setting-panel-memoria' ? pannello : null), addEventListener() {}, removeEventListener() {}, documentElement: elemento('radice') };
  const fetchFn = async (url, opzioni = {}) => {
    const u = String(url);
    if (u.startsWith('/api/v1/context-settings/model-window')) {
      const modello = new URL(u, 'http://x').searchParams.get('model');
      return ok({ modello, finestra: 32768, fonte: 'motore-locale', letta: null, finestraDiLavoro: modello.startsWith('local:') ? LOCALE : SETTECENTO });
    }
    if (u === '/api/v1/context-settings' && opzioni.method === 'POST') return { ok: false, json: async () => ({ ok: false, error: { code: 'CTX_SETTINGS_INVALID' } }) };
    if (u === '/api/v1/context-settings') return ok({ finestreDiLavoro: {} });
    if (u === '/api/v1/sessions') return ok({ items: [{ modello: 'acme/grande', avviataAlle: '2026-12-11T10:00:00Z' }, { modello: 'local:qwen', avviataAlle: '2026-12-11T09:00:00Z' }] });
    return { ok: false, json: async () => null };
  };
  const carta = montaCartaFinestraDiLavoro({ documento, fetchFn, win: {} });
  try {
    await carta.leggi(); await giri();
    const selS = scheda.querySelector('#setting-finestraLavoroScelta');
    selS.emetti('change', { target: { value: '600000' } }); await giri();
    assert.equal(scheda.querySelector('[data-finestra-lavoro-stato]').textContent, TESTI.en['varie.workingWindow.card.notSavedRange']);
    assert.equal(selS.value, 'auto', 'la scelta resta quella di prima');
    scheda.querySelector('#setting-finestraLavoroModello').emetti('change', { target: { value: 'local:qwen' } }); await giri();
    assert.equal(selS.disabled, true, 'il motore locale: niente da scegliere');
    assert.deepEqual(selS.opzioni.map((o) => o.textContent), ['Automatic · whole window (32.8k) · free, slower']);
    assert.equal(scheda.querySelector('[data-finestra-lavoro-avanzate]').hidden, true);
    assert.equal(scheda.querySelector('[data-setting-row="finestraLavoroScelta"]').querySelector('[data-aiuto]').textContent, TESTI.en['varie.workingWindow.card.localHelp']);
  } finally { carta.distruggi(); impostaLingua('it'); }
});
