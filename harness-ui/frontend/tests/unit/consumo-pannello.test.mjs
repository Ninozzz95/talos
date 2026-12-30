import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { documento, clic, spento, orologio } from './aiuto-dom-blocchi.mjs';
import { creaConsumo, vistaConsumo, disegnaRiga, elencoConsigli, eventoDiConsumo, fmtToken, fmtCorto } from '../../src/components/consumo-pannello.js';
import { impostaLingua } from '../../src/components/lingua.js';
import TESTI from '../../src/i18n/testi/consumo.js';

// 16/12/2026 — 029 fase 1b: la riga del consumo nel piede e il pannello a destra (bozzetti B e A), letti solo dalla rotta.

const T0 = Date.UTC(2026, 11, 16, 9, 0, 0);
const MIN = 60_000;
const chiamata = (o) => ({ nonInCache: 0, cacheLetta: 0, cacheScritta: 0, usciti: 0, ...o, ingresso: (o.nonInCache ?? 0) + (o.cacheLetta ?? 0) + (o.cacheScritta ?? 0) });

/** Un rapporto come lo restituisce `GET /api/v1/sessions/:id/consumo`. */
function rapportoVero() {
  return {
    chiamate: 23, chiamateLocali: 0,
    totali: chiamata({ nonInCache: 400_000, cacheLetta: 2_000_000, cacheScritta: 150_000, usciti: 40_000 }),
    tassoCache: 0.784, peso: { totale: 1, quote: {} }, costoDichiarato: 1.25,
    piuCare: [
      { sequenza: 4, origine: 'sessione', provider: 'anthropic', model: 'claude-x', peso: 1, quota: 0.2, alle: T0 + 12 * MIN, ...chiamata({ nonInCache: 180_000, cacheLetta: 10_000 }) },
      { sequenza: 9, origine: 'figlio-abcdef1234', provider: 'anthropic', model: 'claude-y', peso: 1, quota: 0.1, alle: T0 + 30 * MIN, ...chiamata({ nonInCache: 20_000, cacheLetta: 80_000 }) },
    ],
    rotture: [
      { indice: 2, sequenza: 9, origine: 'sessione', tokenPersi: 90_000, causa: ['servizio'], alle: T0 + 30 * MIN },
      { indice: 1, sequenza: 4, origine: 'sessione', tokenPersi: 180_000, causa: ['modello', 'sistema'], alle: T0 + 12 * MIN },
      { indice: 3, sequenza: 12, origine: 'sessione', tokenPersi: 5_000, causa: ['nuova-causa-ignota'], alle: null },
    ],
    sottoAgenti: { numero: 1, chiamates: 3, peso: 1, quota: 0.04, elenco: [{ id: 'figlio-abcdef1234', chiamate: 3, peso: 1, quota: 0.04, ...chiamata({ nonInCache: 20_000, cacheLetta: 80_000 }) }] },
    contesto: { medioPerChiamata: 90_000, massimo: 180_000, finestraToken: 200_000, quotaFinestra: 0.45 },
    serie: { intervalloMs: 300_000, senzaIstante: 1, punti: [
      { inizio: T0, chiamate: 3, ...chiamata({ nonInCache: 50_000, cacheLetta: 10_000, usciti: 2_000 }) },
      { inizio: T0 + 10 * MIN, chiamate: 5, ...chiamata({ nonInCache: 180_000, cacheLetta: 100_000, cacheScritta: 20_000, usciti: 5_000 }) },
      { inizio: T0 + 30 * MIN, chiamate: 4, ...chiamata({ nonInCache: 20_000, cacheLetta: 300_000, usciti: 3_000 }) },
    ] },
    consigli: [
      { codice: 'rotture-ripetute', causa: 'modello', numero: 2, tokenPersi: 180_000, guadagno: { token: 180_000, quota: 0.12 }, testo: 'Keep the model' },
      { codice: 'contesto-alto', numero: 1, guadagno: { token: null, quota: null }, testo: 'Compact earlier' },
      { codice: 'codice-futuro', numero: 1, guadagno: { quota: 0.05 }, testo: 'Something new' },
    ],
    modelli: [{ provider: 'anthropic', model: 'claude-x', chiamate: 10, primaAlle: T0, ultimaAlle: T0 + 20 * MIN }, { provider: 'anthropic', model: 'claude-z', chiamate: 13, primaAlle: T0 + 21 * MIN, ultimaAlle: T0 + 95 * MIN }],
    riassunto: { chiamate: 23, tassoCache: 0.784, peso: 1, primaAlle: T0, ultimaAlle: T0 + 95 * MIN, costoDichiarato: 1.25, rotture: 3, consigli: 3, quotaSottoAgenti: 0.04 },
  };
}
function rapportoVuoto() {
  return { chiamate: 0, chiamateLocali: 0, totali: chiamata({}), tassoCache: null, peso: { totale: 0, quote: {} }, costoDichiarato: null, piuCare: [], rotture: [],
    sottoAgenti: { numero: 0, chiamate: 0, peso: 0, quota: 0, elenco: [] }, serie: { intervalloMs: 300_000, senzaIstante: 0, punti: [] }, consigli: [], modelli: [],
    riassunto: { chiamate: 0, tassoCache: null, peso: 0, primaAlle: null, ultimaAlle: null, costoDichiarato: null, rotture: 0, consigli: 0, quotaSottoAgenti: 0 } };
}
function rapportoSenzaConsigli() {
  const r = rapportoVero();
  r.consigli = []; r.rotture = []; r.riassunto.consigli = 0; r.riassunto.rotture = 0;
  return r;
}

function banco(leggi) {
  const doc = documento();
  const riga = doc.createElement('button');
  riga.setAttribute('id', 'consumoRiga');
  riga.setAttribute('aria-expanded', 'false');
  riga.hidden = true; // come nel modello HTML
  const pannello = doc.createElement('aside');
  pannello.setAttribute('id', 'consumoPannello');
  pannello.hidden = true;
  doc.body.append(riga, pannello);
  const { timer, avanza } = orologio();
  const letture = [];
  const c = creaConsumo({ documento: doc, riga, pannello, timer, leggi: async (id) => { letture.push(id); return leggi(id); } });
  return { doc, riga, pannello, c, letture, avanza };
}
const attendi = () => new Promise((r) => setImmediate(r));
const testo = (n) => n.textContent.replace(/\s+/gu, ' ').trim();
const tasto = (doc, key) => { const e = new Event('keydown', { bubbles: true, cancelable: true }); e.key = key; doc.dispatchEvent(e); return e; };

test.beforeEach(() => impostaLingua('it'));

test('CONSUMO-RIGA: con i dati della rotta mostra token, memoria riusata e il numero dei consigli', async () => {
  const { riga, c, letture } = banco(() => rapportoVero());
  c.impostaSessione('s1');
  await attendi();
  assert.deepEqual(letture, ['s1']);
  assert.equal(riga.hidden, false);
  assert.match(testo(riga), /^2,59 M in tutto·78% memoria riusata·3 consigli per spendere meno$/u);
  assert.equal(riga.getAttribute('aria-label'), 'Consumo della sessione: in tutto 2,59 milioni, memoria riusata 78%, 3 consigli per spendere meno. Apri il pannello');
  assert.equal(riga.querySelector('.frase').getAttribute('class'), 'frase att');
});

test('CONSUMO-PANNELLO: rendering coi dati della rotta, cause come arrivano, rotture numerate in ordine', async () => {
  const { riga, pannello, c } = banco(() => rapportoVero());
  c.impostaSessione('s1');
  await attendi();
  clic(riga);
  assert.equal(c.aperto, true);
  assert.equal(pannello.hidden, false);
  assert.equal(riga.getAttribute('aria-expanded'), 'true');
  const sez = Object.fromEntries(pannello.querySelectorAll('details').map((d) => [d.getAttribute('data-sez'), d]));
  assert.deepEqual(Object.keys(sez), ['consigli', 'tempo', 'perdite', 'care', 'agenti', 'esatti']);
  assert.deepEqual(Object.values(sez).map((d) => Boolean(d.open)), [true, true, true, false, false, false]);
  // le perdite: ordinate per ora, la causa così come arriva («servizio» e un codice ignoto detto grezzo)
  const perse = pannello.querySelectorAll('.persa').map(testo);
  assert.equal(perse.length, 3);
  assert.match(perse[0], /^1Hai cambiato modello \(e altro\).*il modello nuovo.*\+180 mila$/u);
  assert.match(perse[1], /^2Il servizio ha svuotato la memoria/u);
  assert.match(perse[2], /^3nuova-causa-ignota.*ora non registrata · TALOS ha riletto da capo/u);
  // il grafico: i punti numerati solo per le rotture con l'ora, barre a 5 minuti coi buchi riempiti
  const segni = pannello.querySelectorAll('.perdita text').map(testo);
  assert.deepEqual(segni, ['1', '2']);
  assert.equal(pannello.querySelectorAll('.bar').length, 7);
  // i consigli: guadagno stimato, «Applica» spento con «presto»; un codice ignoto mostra il testo della rotta
  const consigli = pannello.querySelectorAll('.consiglio');
  assert.equal(consigli.length, 3);
  assert.match(testo(consigli[0]), /Scegli il modello all’inizio e tienilo.*oggi è successo 2 volte.*circa −12% della spesa/u);
  assert.doesNotMatch(testo(consigli[0]), /token in meno/u, "cura unione: le rotture si rileggono dalla cache, scende solo la spesa");
  assert.match(testo(consigli[1]), /guadagno da misurare/u);
  assert.match(testo(consigli[2]), /Un consiglio per spendere meno.*Something new.*circa −5% della spesa/u);
  for (const b of pannello.querySelectorAll('.btn-applica')) {
    assert.ok(spento(b));
    assert.equal(b.getAttribute('title'), 'Arriva nella prossima fase');
    assert.match(testo(b), /Applicapresto/u);
  }
  // richieste più care, sotto-agenti, numeri esatti
  assert.match(testo(sez.care), /Richiesta a claude-x.*quasi tutto da rileggere/u);
  assert.match(testo(sez.care), /Sotto-agente figlio-a · claude-y/u);
  assert.match(testo(sez.agenti), /Insieme fanno 100 mila su 2,59 milioni \(4%\)/u);
  assert.match(testo(sez.esatti), /Totale · 23 richieste in 1 h 35 min/u);
  assert.match(testo(sez.esatti), /claude-x fino alle \d\d:\d\d, poi claude-z/u);
  assert.match(testo(pannello.querySelector('.su-riga')), /23 richieste in 1 h 35 min · costo dichiarato/u);
  const link = pannello.querySelector('a.link');
  assert.equal(link.getAttribute('href'), '#/board/consumo');
  assert.equal(testo(link), 'Apri la pagina completa');
});

test('CONSUMO-VUOTA: una sessione senza richieste non mostra la riga; il pannello dice che non ce n\'è', async () => {
  const { riga, pannello, c } = banco(() => rapportoVuoto());
  c.impostaSessione('s-vuota');
  await attendi();
  assert.equal(riga.hidden, true);
  c.apri();
  assert.match(testo(pannello), /Ancora nessuna richiesta con l’ora/u);
  assert.match(testo(pannello), /Nessuna richiesta finora\./u);
  assert.match(testo(pannello), /Nessun sotto-agente in questa sessione\./u);
  assert.match(testo(pannello), /La memoria non si è mai persa\./u);
  assert.match(testo(pannello), /nessuno finora/u);
  // senza sessione la riga tace e non si legge niente
  const b = banco(() => rapportoVero());
  b.c.impostaSessione(null);
  await attendi();
  assert.deepEqual(b.letture, []);
  assert.equal(b.riga.hidden, true);
});

test('CONSUMO-SENZA-MISURA: con sole richieste senza misura la riga resta e lo dice, mai uno zero, un costo o «Tutto bene»', async () => {
  const dati = { ...rapportoVuoto(), eventiScartati: 1, fermati: 1, costoDichiarato: 0 };
  const { riga, pannello, c } = banco(() => dati);
  c.impostaSessione('s-senza');
  await attendi();
  assert.equal(riga.hidden, false);
  assert.equal(testo(riga), '1 richiesta senza misura · 1 fermata');
  assert.equal(riga.getAttribute('aria-label'), 'Consumo della sessione: 1 richiesta senza misura · 1 fermata. Apri il pannello');
  c.apri();
  assert.equal(testo(pannello.querySelector('.su-riga')), '1 richiesta senza misura · 1 fermata');
  assert.match(testo(pannello), /TALOS non ha ricevuto i token usati/u);
  assert.doesNotMatch(testo(pannello), /\b0\b|costo|Tutto bene|Nessuna richiesta|\$/u);
  // senza fermate e in inglese
  impostaLingua('en');
  const altro = banco(() => ({ ...rapportoVuoto(), eventiScartati: 2, fermati: 0 }));
  altro.c.impostaSessione('s-senza-2');
  await attendi();
  assert.equal(testo(altro.riga), '2 requests without usage data');
});

test('CONSUMO-SENZA-MISURA-MISTA: accanto alle richieste misurate la riga e il pannello dicono quante non lo sono', async () => {
  const { riga, pannello, c } = banco(() => ({ ...rapportoVero(), eventiScartati: 3, fermati: 2 }));
  c.impostaSessione('s1');
  await attendi();
  assert.match(testo(riga), /^2,59 M in tutto·78% memoria riusata·3 consigli per spendere meno · 3 richieste senza misura · 2 fermate$/u);
  assert.match(riga.getAttribute('aria-label'), /3 consigli per spendere meno · 3 richieste senza misura · 2 fermate\. Apri/u);
  c.apri();
  assert.match(testo(pannello.querySelector('.su-riga')), /23 richieste in 1 h 35 min · 3 richieste senza misura · 2 fermate · costo dichiarato/u);
  assert.match(testo(pannello.querySelector('details[data-sez="esatti"]')), /Totale · 23 richieste in 1 h 35 min · 3 richieste senza misura · 2 fermate/u);
});

test('CONSUMO-TUTTO-BENE: nessun consiglio = «Tutto bene» e la sezione dei consigli senza conteggio', async () => {
  const { riga, pannello, c } = banco(() => rapportoSenzaConsigli());
  c.impostaSessione('s1');
  await attendi();
  assert.match(testo(riga), /Tutto bene$/u);
  assert.equal(riga.querySelector('.frase').getAttribute('class'), 'frase ok');
  c.apri();
  const sez = pannello.querySelector('details[data-sez="consigli"]');
  assert.equal(sez.querySelector('.conta'), null);
  assert.match(testo(sez), /Nessun consiglio: questa sessione spende già poco\./u);
  assert.equal(pannello.querySelector('details[data-sez="perdite"] .conta').textContent, '0');
});

test('CONSUMO-ESC: Esc chiude il pannello e rimette il fuoco sulla riga; a pannello chiuso Esc non è suo', async () => {
  const { doc, riga, pannello, c } = banco(() => rapportoVero());
  c.impostaSessione('s1');
  await attendi();
  clic(riga);
  assert.equal(doc.activeElement, pannello.querySelector('[data-consumo-chiudi]'));
  const e = tasto(doc, 'Escape');
  assert.equal(e.defaultPrevented, true);
  assert.equal(c.aperto, false);
  assert.equal(pannello.hidden, true);
  assert.equal(riga.getAttribute('aria-expanded'), 'false');
  assert.equal(doc.activeElement, riga);
  const dopo = tasto(doc, 'Escape');
  assert.equal(dopo.defaultPrevented, false);
});

test('CONSUMO-TASTIERA: ogni comando ha un nome accessibile, il tasto chiudi chiude, le sezioni hanno l\'aria-label', async () => {
  const { riga, pannello, c } = banco(() => rapportoVero());
  c.impostaSessione('s1');
  await attendi();
  c.apri();
  for (const b of pannello.querySelectorAll('button')) assert.ok(b.getAttribute('aria-label') || testo(b), 'un bottone senza nome');
  assert.equal(pannello.getAttribute('aria-label'), 'Consumo della sessione');
  const summary = pannello.querySelectorAll('details.sez summary').map((s) => s.getAttribute('aria-label'));
  assert.equal(summary[0], 'Apri o chiudi la sezione Consigli');
  assert.equal(summary.length, 5);
  assert.ok(pannello.querySelector('svg[role="img"]').getAttribute('aria-label').startsWith('Token ogni 5 minuti'));
  // un ridisegno tiene le sezioni come le ha lasciate l'utente
  pannello.querySelector('details[data-sez="care"]').open = true;
  pannello.querySelector('details[data-sez="consigli"]').open = false;
  await c.ricarica();
  assert.equal(pannello.querySelector('details[data-sez="care"]').open, true);
  assert.equal(Boolean(pannello.querySelector('details[data-sez="consigli"]').open), false);
  clic(pannello.querySelector('[data-consumo-chiudi]'));
  assert.equal(c.aperto, false);
  assert.equal(riga.getAttribute('aria-expanded'), 'false');
});

test('CONSUMO-EVENTI: si rilegge solo allo StateDelta /usage e a fine turno, una lettura per raffica, niente polling', async () => {
  const { c, letture, avanza } = banco(() => rapportoVero());
  c.impostaSessione('s1');
  await attendi();
  assert.equal(letture.length, 1);
  c.evento({ type: 'TextMessageContent', delta: 'ciao' });
  c.evento({ type: 'StateDelta', delta: [{ op: 'replace', path: '/todo', value: [] }] });
  avanza(10_000);
  await attendi();
  assert.equal(letture.length, 1, 'eventi estranei non leggono');
  c.evento({ type: 'StateDelta', delta: [{ op: 'replace', path: '/usage', value: {} }] });
  c.evento({ type: 'RunFinished' });
  avanza(399);
  assert.equal(letture.length, 1);
  avanza(1);
  await attendi();
  assert.equal(letture.length, 2, 'una sola lettura per la raffica');
  avanza(600_000);
  await attendi();
  assert.equal(letture.length, 2, 'nessuna lettura senza eventi');
  assert.equal(eventoDiConsumo({ type: 'RunError' }), true);
  assert.equal(eventoDiConsumo(null), false);
});

test('CONSUMO-SESSIONE: una risposta vecchia non scrive sulla sessione nuova; l\'errore della rotta lo dice', async () => {
  let rispondi;
  const lente = new Promise((r) => { rispondi = r; });
  const { riga, pannello, c } = banco((id) => (id === 'vecchia' ? lente : Promise.reject(new Error('500'))));
  c.impostaSessione('vecchia');
  c.impostaSessione('nuova');
  await attendi();
  rispondi(rapportoVero());
  await attendi();
  assert.equal(c.vista, null);
  assert.equal(riga.hidden, true);
  c.apri();
  assert.match(testo(pannello), /Non riesco a leggere il consumo di questa sessione\./u);
});

test('CONSUMO-INGLESE: i testi seguono la lingua, numeri compresi', () => {
  impostaLingua('en');
  try {
    const v = vistaConsumo(rapportoVero());
    assert.equal(v.frase, TESTI.en['riga.consigliMany'].replace('{n}', '3'));
    assert.match(fmtCorto(2_590_000), /2\.59/u);
    assert.ok(!/[àèìòù]/u.test(v.perdite.map((p) => p.dett).join(' ')), 'le cause in inglese');
    const doc = documento();
    const riga = doc.createElement('button');
    disegnaRiga(riga, v);
    assert.ok(riga.getAttribute('aria-label').length > 10);
  } finally { impostaLingua('it'); }
  assert.equal(fmtToken(840), '840');
  assert.equal(fmtToken(412_400), '412 mila');
  assert.equal(fmtToken(2_594_000), '2,59 milioni');
});

// giro 4 (verifica T1): il modello in testa a un gruppo misto non dice «Cambiarlo a metà… 3 volte» se il modello è cambiato 2 volte
test('CONSUMO-GRUPPO-MISTO: col modello o il fornitore in un gruppo di più cause il testo nomina tutte le cause, in italiano e in inglese', () => {
  const misto = (causa, cause, numero) => ({ ...rapportoVero(), consigli: [{ codice: 'rotture-ripetute', causa, cause, numero, tokenPersi: 30, guadagno: { quota: null }, testo: 'x' }] });
  const attesi = {
    it: [/^Tieni ferma la configurazione durante la sessione$/u, /^La memoria è ripartita da zero 3 volte; nel frattempo sono cambiati il modello e le regole\.$/u,
      /^La memoria è ripartita da zero 2 volte; nel frattempo sono cambiati il fornitore, il modello e gli strumenti\.$/u],
    en: [/^Keep the setup steady during the session$/u, /^The memory restarted from zero 3 times; meanwhile the model and the rules changed\.$/u,
      /^The memory restarted from zero 2 times; meanwhile the provider, the model and the tools changed\.$/u],
  };
  for (const lingua of ['it', 'en']) {
    impostaLingua(lingua);
    try {
      const [a] = vistaConsumo(misto('modello', ['modello', 'istruzioni'], 3)).consigli;
      assert.match(a.cosa, attesi[lingua][0]); assert.match(a.perche, attesi[lingua][1]);
      const [b] = vistaConsumo(misto('fornitore', ['fornitore', 'modello', 'strumenti'], 2)).consigli;
      assert.match(b.perche, attesi[lingua][2]);
      // una causa sola: il testo fisso del modello resta
      const [c] = vistaConsumo(misto('modello', ['modello'], 2)).consigli;
      assert.equal(c.perche, TESTI[lingua]['consiglio.modello.perche'].replace('{volte}', lingua === 'it' ? '2 volte' : '2 times'));
    } finally { impostaLingua('it'); }
  }
});

test('CONSUMO-I18N: ogni chiave usata dallo schermo esiste in italiano e in inglese, e le due lingue hanno le stesse chiavi', () => {
  const it = Object.keys(TESTI.it).sort();
  const en = Object.keys(TESTI.en).sort();
  assert.deepEqual(en, it);
  const sorgente = readFileSync(fileURLToPath(new URL('../../src/components/consumo-pannello.js', import.meta.url)), 'utf8');
  const usate = new Set();
  for (const [, k] of sorgente.matchAll(/\btn?\(\s*'consumo\.([a-zA-Z.]+)'/gu)) usate.add(k);
  for (const [, a, b] of sorgente.matchAll(/\btn\(\s*'consumo\.([a-zA-Z.]+)',\s*'consumo\.([a-zA-Z.]+)'/gu)) { usate.add(a); usate.add(b); }
  for (const [, k] of sorgente.matchAll(/\['(esatti\.[a-zA-Z]+)'/gu)) usate.add(k);
  for (const [, k] of sorgente.matchAll(/'(legenda\.[a-zA-Z]+)'/gu)) usate.add(k);
  assert.ok(usate.size > 40, `poche chiavi trovate: ${usate.size}`);
  const mancanti = [...usate].filter((k) => !(k in TESTI.it) || !(k in TESTI.en));
  assert.deepEqual(mancanti, []);
  // le chiavi composte: causa e consiglio per ogni codice che lo schermo sa dire
  for (const c of ['modello', 'fornitore', 'istruzioni', 'sistema', 'memoria', 'strumenti', 'abilita', 'scadenza', 'servizio', 'sconosciuta']) {
    assert.ok(`causa.${c}.titolo` in TESTI.it && `causa.${c}.dett` in TESTI.en, c);
  }
  for (const c of ['modello', 'fornitore', 'misto', 'scadenza', 'regole', 'sconosciuta', 'servizio', 'contesto', 'ripetizioni', 'enormi', 'agenti', 'cache']) {
    assert.ok(`consiglio.${c}.cosa` in TESTI.it && `consiglio.${c}.perche` in TESTI.en, c);
  }
  // l'HTML del modello porta le chiavi della riga e del pannello
  const modello = readFileSync(fileURLToPath(new URL('../../index.template.html', import.meta.url)), 'utf8');
  assert.match(modello, /id="consumoRiga"[^>]*aria-controls="consumoPannello"|aria-controls="consumoPannello"[^>]*id="consumoRiga"/u);
  assert.match(modello, /data-t-attr="\[aria-label\]consumo\.pannello\.aria" id="consumoPannello"/u);
});

/* ── 16/12/2026, ritocchi dalle foto del giudice (fase 1b) ─────────────────────────────────────────────────────────────── */
import { adattaScala } from '../../src/components/scala-composer.js';

const CSS_CONSUMO = readFileSync(fileURLToPath(new URL('../../src/styles/consumo-pannello.css', import.meta.url)), 'utf8');

/* Una barra finta: la pillola del consumo è tagliata finché il suo gradino è sotto `serve`; le etichette degli altri mai. */
function barraConConsumo({ serve, nascosta = false, pesoScala = 0 }) {
  const pillola = { hidden: nascosta, dataset: {} };
  const b = { dataset: {}, querySelector: (sel) => (sel === '#consumoRiga' ? pillola : null) };
  /* lo spazio cresce col gradino della pillola e, con `pesoScala`, con la scala degli altri */
  const gradino = () => Number(pillola.dataset.consumoScala ?? 0) + pesoScala * Number(b.dataset.scala ?? 0);
  const riassuntoFinto = {
    isConnected: true,
    getClientRects: () => (nascosta ? [] : [{}]),
    get scrollWidth() { return gradino() >= serve ? 100 : 160; },
    clientWidth: 100,
    getBoundingClientRect: () => ({ width: 100 }),
    ownerDocument: { createRange: () => ({ selectNodeContents() {}, getBoundingClientRect: () => ({ width: gradino() >= serve ? 100 : 160 }) }) },
  };
  pillola.querySelector = (sel) => (sel === '.riassunto' ? riassuntoFinto : null);
  const win = { getComputedStyle: () => ({ position: 'static', paddingLeft: '0px', paddingRight: '0px', borderLeftWidth: '0px', borderRightWidth: '0px', columnGap: '0px' }) };
  return { b, pillola, win };
}

test('CONSUMO-RITOCCO-1A: quando manca spazio cede prima la pillola del consumo, gli altri pulsanti restano interi', () => {
  const { b, pillola, win } = barraConConsumo({ serve: 2 });
  assert.equal(adattaScala(b, win), 0, 'la scala degli altri pulsanti non sale');
  assert.equal(b.dataset.scala, undefined);
  assert.equal(pillola.dataset.consumoScala, '2', 'consigli solo pallino, poi la memoria senza parola');
});

test('CONSUMO-RITOCCO-1B: AL CONTRARIO, con spazio la pillola è intera; se non basta nemmeno coi soli token sale la scala di tutti', () => {
  const intera = barraConConsumo({ serve: 0 });
  assert.equal(adattaScala(intera.b, intera.win), 0);
  assert.equal(intera.pillola.dataset.consumoScala, undefined);
  const stretta = barraConConsumo({ serve: 99 });
  assert.equal(adattaScala(stretta.b, stretta.win), 4);
  assert.equal(stretta.pillola.dataset.consumoScala, '4', 'restano il numero dei token e il pallino');
  // quando gli altri hanno ceduto, la pillola si riprende lo spazio liberato
  const riprende = barraConConsumo({ serve: 6, pesoScala: 3 });
  assert.equal(adattaScala(riprende.b, riprende.win), 1);
  assert.equal(riprende.pillola.dataset.consumoScala, '3');
  const nascosta = barraConConsumo({ serve: 99, nascosta: true });
  assert.equal(adattaScala(nascosta.b, nascosta.win), 0);
  assert.equal(nascosta.pillola.dataset.consumoScala, undefined);
});

test('CONSUMO-RITOCCO-1C: nel CSS la pillola si stringe lei (non è più rigida) e ha i tre gradini', () => {
  const regola = CSS_CONSUMO.match(/\.talos-composer__bar \.talos-consumo-riga\.talos-badge--lg\{([^}]*)\}/u)?.[1] ?? '';
  assert.doesNotMatch(regola, /flex:0 0 auto/u, 'rigida: schiaccia gli altri pulsanti');
  const ritiro = Number(regola.match(/flex:0 (\d+) auto/u)?.[1] ?? 0);
  assert.ok(ritiro >= 100, `si deve stringere prima degli altri (flex-shrink ${ritiro})`);
  assert.match(regola, /min-width:0/u);
  assert.match(CSS_CONSUMO, /#consumoRiga\[data-consumo-scala\] \.frase-testo\{display:none\}/u);
  assert.match(CSS_CONSUMO, /#consumoRiga:is\(\[data-consumo-scala="2"\], ?\[data-consumo-scala="3"\], ?\[data-consumo-scala="4"\]\) \.riu \.muted\{display:none\}/u);
  assert.match(CSS_CONSUMO, /#consumoRiga:is\(\[data-consumo-scala="3"\], ?\[data-consumo-scala="4"\]\) :is\(\.anello, ?\.riu, ?\.riu \+ \.sep\)\{display:none\}/u);
  assert.match(CSS_CONSUMO, /#consumoRiga\[data-consumo-scala="4"\] \.tok \.muted\{display:none\}/u);
});

test('CONSUMO-RITOCCO-1D: la riga ha i pezzi che i gradini nascondono, e il testo resta lo stesso', async () => {
  const { riga, c } = banco(() => rapportoVero());
  c.impostaSessione('s1');
  await attendi();
  assert.equal(testo(riga.querySelector('.frase .frase-testo')), '3 consigli per spendere meno');
  assert.equal(testo(riga.querySelector('.riu .muted')), 'memoria riusata');
  assert.ok(riga.querySelector('.riassunto .tok'));
  assert.match(testo(riga), /^2,59 M in tutto·78% memoria riusata·3 consigli per spendere meno$/u);
});

test('CONSUMO-RITOCCO-2: nel pannello e nella pagina numero e unità non vanno a capo', () => {
  assert.match(CSS_CONSUMO, /:is\(\.talos-consumo-pannello,\.talos-consumo-pagina\) \.riassunto\{[^}]*flex-wrap:wrap/u);
  assert.match(CSS_CONSUMO, /:is\(\.talos-consumo-pannello,\.talos-consumo-pagina\) \.riassunto > \*\{[^}]*white-space:nowrap/u);
});

test('CONSUMO-RITOCCO-3: il guadagno non ha il segno doppio, in italiano e in inglese', () => {
  for (const lingua of ['it', 'en']) {
    const s = TESTI[lingua]['consigli.guadagnoToken'];
    assert.doesNotMatch(s, /[−-]\{quota\}/u, `${lingua}: «in meno» e il meno insieme`);
    assert.match(s, /\(\{quota\}%\)$/u, lingua);
  }
});

// cura dell'unione 029, giro 3 (mutanti H9 e H6 della verifica): mai «↓ null» sotto un consiglio senza quota; «1 volta» / «1 time»
test('CONSUMO-GIRO3: senza quota nessuna freccia «↓ null»; il singolare nel pannello e nella pagina, in it e in en', () => {
  const r = { ...rapportoVero(), consigli: [
    { codice: 'rotture-ripetute', causa: 'compattazione', numero: 1, guadagno: { quota: null } },
    { codice: 'rotture-ripetute', causa: 'scadenza', numero: 1, guadagno: { quota: 0.1 } }] };
  for (const [lingua, uno, molti] of [['it', '1 volta', '1 volte'], ['en', '1 time', '1 times']]) {
    impostaLingua(lingua);
    try {
      const v = vistaConsumo(r);
      const iComp = v.consigli.findIndex((c) => c.gain === null);
      assert.ok(iComp >= 0, 'la compattazione non ha guadagno');
      for (const c of v.consigli) { assert.ok(c.perche.includes(uno), c.perche); assert.ok(!c.perche.includes(molti), c.perche); }
      const nodi = elencoConsigli(documento(), v);
      assert.equal(nodi[iComp].querySelector('.guadagno'), null, 'niente riga del guadagno senza quota');
      assert.doesNotMatch(nodi[iComp].textContent, /null/u);
      assert.ok(nodi[1 - iComp].querySelector('.guadagno'), 'la scadenza col guadagno la riga ce l ha');
      for (const n of nodi) assert.ok(!n.textContent.includes(molti), n.textContent);
    } finally { impostaLingua('it'); }
  }
});

/* ── Cura 029, difetti dal vivo sul 4174 (16/12 16:00): nomi degli strumenti, asse del grafico, pannello sopra la pagina ── */
import { grafico, elencoPerdite } from '../../src/components/consumo-pannello.js';

const IMPRONTE_VIVO = ['b95da4652c64', 'f25b35426c28', 'ab5fda33ee78', '13e3bd89d55f'];
function rapportoStrumenti() {
  const r = rapportoVero();
  r.rotture = [
    { indice: 2, sequenza: 47, origine: 'sessione', tokenPersi: 11_008, causa: ['strumenti'], alle: T0 + 1 * MIN,
      attrezziCambiati: { tolti: [], aggiunti: [], cambiato: { nome: 'delega_sottotask', prima: 'b95da4652c64', dopo: 'f25b35426c28' } } },
    { indice: 6, sequenza: 93, origine: 'sessione', tokenPersi: 4_864, causa: ['strumenti'], alle: T0 + 2 * MIN,
      attrezziCambiati: { tolti: [], aggiunti: ['scrivi', 'prova', 'shell', 'document_create', 'memory_write', 'research_start', 'file_edit'], cambiato: { nome: 'delega_sottotask', prima: 'ab5fda33ee78', dopo: '13e3bd89d55f' } } },
    { indice: 7, sequenza: 99, origine: 'sessione', tokenPersi: 4_000, causa: ['strumenti'], alle: T0 + 3 * MIN, attrezziCambiati: { tolti: ['web_fetch', 'shell'], aggiunti: [], cambiato: null } },
    { indice: 8, sequenza: 120, origine: 'sessione', tokenPersi: 4_000, causa: ['strumenti'], alle: T0 + 4 * MIN },
  ];
  return r;
}

test('CONSUMO-STRUMENTI-NOMI: la rottura dice QUALE strumento è cambiato, aggiunto o tolto, coi nomi; mai le impronte', () => {
  for (const [lingua, attese] of [
    ['it', [/è cambiato lo strumento delega_sottotask: tutto quello che veniva dopo è stato riletto\+11 mila$/u,
      /è cambiato lo strumento delega_sottotask; aggiunti: scrivi, prova, shell e altri 4: tutto/u,
      /tolti: web_fetch e shell: tutto/u, /uno strumento è stato aggiunto o tolto/u]],
    ['en', [/the tool delega_sottotask changed: everything after it was reread\+11k$/u,
      /the tool delega_sottotask changed; added: scrivi, prova, shell and 4 more: everything/u,
      /removed: web_fetch and shell: everything/u, /a tool was added or removed/u]],
  ]) {
    impostaLingua(lingua);
    try {
      const v = vistaConsumo(rapportoStrumenti());
      const doc = documento();
      const righe = elencoPerdite(doc, v).map(testo);
      assert.equal(righe.length, 4);
      attese.forEach((re, k) => assert.match(righe[k], re, `${lingua} ${k}: ${righe[k]}`));
      // AL CONTRARIO: le tre rotture coi nomi non ripetono la frase generica, e nessuna impronta va a schermo
      for (const k of [0, 1, 2]) assert.doesNotMatch(righe[k], /aggiunto o tolto|added or removed/u, righe[k]);
      for (const riga of righe) for (const imp of IMPRONTE_VIVO) assert.ok(!riga.includes(imp), riga);
    } finally { impostaLingua('it'); }
  }
});

test('CONSUMO-ASSE: le etichette dell asse a sinistra stanno dentro il grafico, nel pannello e nella pagina, in it e in en', () => {
  for (const lingua of ['it', 'en']) {
    impostaLingua(lingua);
    try {
      const r = rapportoVero();
      // le cifre del vivo: 150 mila in cima (le barre arrivano oltre 100 mila); e un caso più grande, 1.500 mila
      for (const cima of [101_000, 1_450_000]) {
        r.serie = { intervalloMs: 300_000, senzaIstante: 0, punti: [{ inizio: T0, chiamate: 8, ...chiamata({ nonInCache: cima - 42_000, cacheLetta: 42_000, usciti: 400 }) }] };
        const v = vistaConsumo(r);
        for (const misure of [{ w: 360, h: 150 }, { w: 720, h: 190 }]) {
          const svg = grafico(documento(), v, misure).querySelector('svg');
          const etichette = svg.querySelectorAll('text.asse').filter((n) => n.getAttribute('text-anchor') === 'end');
          assert.equal(etichette.length, 3);
          const base = Number(svg.querySelector('line.linea-base').getAttribute('x1'));
          for (const n of etichette) {
            const x = Number(n.getAttribute('x'));
            // 10 px di carattere a spaziatura fissa: ogni cifra o lettera è larga 0,6 em = 6 px (più un margine per i caratteri larghi)
            const largo = n.textContent.length * 6.2;
            assert.ok(x - largo >= 0, `${lingua} ${cima} ${misure.w}: «${n.textContent}» esce a sinistra (x ${x}, largo ${largo})`);
            assert.ok(x < base, `${lingua}: l etichetta sta prima della riga di base (x ${x}, base ${base})`);
          }
        }
      }
    } finally { impostaLingua('it'); }
  }
});

test('CONSUMO-PAGINA-COPRE: andando alla pagina Consumo dall indirizzo il pannello si chiude; altrove resta aperto', async () => {
  const doc = documento();
  const riga = doc.createElement('button'); const pannello = doc.createElement('aside'); pannello.hidden = true;
  doc.body.append(riga, pannello);
  const finestra = Object.assign(new EventTarget(), { location: { hash: '#/chat' } });
  const c = creaConsumo({ documento: doc, riga, pannello, finestra, timer: orologio().timer, leggi: async () => rapportoVero() });
  c.impostaSessione('s1');
  await attendi();
  c.apri();
  finestra.dispatchEvent(new Event('hashchange'));
  assert.equal(c.aperto, true, 'AL CONTRARIO: un cambio d indirizzo che non porta alla pagina lascia il pannello');
  finestra.location.hash = '#/board/consumo';
  finestra.dispatchEvent(new Event('hashchange'));
  assert.equal(c.aperto, false, 'sulla pagina Consumo il pannello non resta sopra le carte');
  assert.equal(pannello.hidden, true);
  // aperto mentre si è già sulla pagina (la pagina ha il suo grafico): si apre comunque se lo chiede l utente
  c.apri();
  assert.equal(c.aperto, true);
  c.distruggi();
  finestra.dispatchEvent(new Event('hashchange'));
  assert.equal(c.aperto, true, 'dopo distruggi nessun ascoltatore resta');
});

test('CONSUMO-TITOLO-FISSO: nel pannello il titolo della sezione aperta resta in vista scorrendo, sopra il contenuto', () => {
  const css = readFileSync(fileURLToPath(new URL('../../src/styles/consumo-pannello.css', import.meta.url)), 'utf8');
  const regola = css.match(/\.talos-consumo-pannello details\.sez\[open\] > summary\{([^}]*)\}/u);
  assert.ok(regola, 'manca la regola del titolo fisso');
  assert.match(regola[1], /position:sticky/u);
  assert.match(regola[1], /top:0/u);
  assert.match(regola[1], /background:var\(--talos-panel\)/u, 'senza fondo il contenuto si legge sotto il titolo');
  assert.match(regola[1], /z-index:\d/u);
});

// cura 0.2.9 (giudice 19/12 18:40): «contesto» era la SOMMA delle richieste (12 richieste Ollama da 12-15 mila = «170 mila») e la
// memoria riusata dei motori locali restava «—» anche con cached_tokens dichiarato
test('CONSUMO-CONTESTO-ULTIMO: contesto = ultima richiesta, la somma dice «in tutto», memoria riusata anche in locale, in it e in en', () => {
  const r = { ...rapportoVero(), contesto: { ultimo: 13_100 }, tassoCache: null, tassoCacheLocale: 0.893 };
  const v = vistaConsumo(r);
  assert.equal(v.contesto, 13_100);
  assert.equal(v.tasso, 89);
  const doc = documento();
  const riga = doc.createElement('button');
  disegnaRiga(riga, v);
  assert.match(testo(riga), /^13 mila contesto·2,59 M in tutto·89% memoria riusata·3 consigli per spendere meno$/u);
  assert.equal(riga.getAttribute('aria-label'), 'Consumo della sessione: contesto 13 mila, in tutto 2,59 milioni, memoria riusata 89%, 3 consigli per spendere meno. Apri il pannello');
  assert.ok(riga.querySelector('.tok .tot'), 'la somma in un pezzo suo, che il piede stretto nasconde');
  assert.equal(vistaConsumo({ ...rapportoVero(), tassoCache: 0.5, tassoCacheLocale: 0.9 }).tasso, 50, 'col cloud vale il tasso del cloud');
  impostaLingua('en');
  try {
    const en = doc.createElement('button');
    disegnaRiga(en, vistaConsumo(r));
    assert.match(testo(en), /^13k context·2\.59 M in total·89% memory reused·/u);
    assert.match(en.getAttribute('aria-label'), /^Session usage: context 13k, 2\.59 million in total, memory reused 89%/u);
  } finally { impostaLingua('it'); }
});

test('CONSUMO-CONTESTO-CSS: al gradino 3 e 4 la somma cede insieme alla memoria riusata', () => {
  assert.match(CSS_CONSUMO, /#consumoRiga:is\(\[data-consumo-scala="3"\], ?\[data-consumo-scala="4"\]\) \.tok \.tot\{display:none\}/u);
});
