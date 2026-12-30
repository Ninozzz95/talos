import test from 'node:test';
import assert from 'node:assert/strict';
import { documento, clic, spento, orologio } from './aiuto-dom-blocchi.mjs';
import { creaPaginaConsumo, leggiRottaConsumo, ROTTA_CONSUMO } from '../../src/components/consumo-pagina.js';
import { creaConsumo, vistaConsumo } from '../../src/components/consumo-pannello.js';
import { impostaLingua } from '../../src/components/lingua.js';
import TESTI from '../../src/i18n/testi/consumo.js';

// 16/12/2026 — 029 fase 1b, parte 2: la pagina «Consumo» della Bacheca (bozzetto C), letta solo dalla rotta della sessione.

const T0 = new Date(2026, 11, 16, 14, 5, 0).getTime();
const MIN = 60_000;
const chiamata = (o) => ({ nonInCache: 0, cacheLetta: 0, cacheScritta: 0, usciti: 0, ...o });

function rapporto({ consigli = true, cause = [['modello'], ['servizio']] } = {}) {
  return {
    chiamate: 38,
    totali: chiamata({ nonInCache: 412_300, cacheLetta: 1_306_400, cacheScritta: 58_900, usciti: 62_400 }),
    tassoCache: 0.71, costoDichiarato: null,
    piuCare: [
      { origine: 'sessione', model: 'claude-x', alle: T0 + 4 * MIN, ...chiamata({ nonInCache: 190_000, cacheLetta: 22_000 }) },
      { origine: 'figlio-abcdef1234', model: 'claude-y', alle: T0 + 20 * MIN, ...chiamata({ nonInCache: 20_000, cacheLetta: 80_000 }) },
    ],
    rotture: cause.map((causa, k) => ({ tokenPersi: 100_000 - k * 10_000, causa, alle: T0 + (20 + k * 20) * MIN })),
    sottoAgenti: { numero: 1, elenco: [{ id: 'figlio-abcdef1234', chiamate: 4, ...chiamata({ nonInCache: 20_000, cacheLetta: 80_000 }) }] },
    serie: { intervalloMs: 300_000, punti: [
      { inizio: T0, ...chiamata({ nonInCache: 38_000, usciti: 4_000 }) },
      { inizio: T0 + 20 * MIN, ...chiamata({ nonInCache: 168_000, cacheLetta: 4_000, usciti: 9_000 }) },
      { inizio: T0 + 60 * MIN, ...chiamata({ nonInCache: 12_000, cacheLetta: 83_000, usciti: 5_000 }) },
    ] },
    consigli: consigli ? [
      { codice: 'rotture-ripetute', causa: 'modello', numero: 1, guadagno: { token: 170_000, quota: 0.09 } },
      { codice: 'risultati-enormi', numero: 14, guadagno: { token: 150_000, quota: 0.08 } },
    ] : [],
    modelli: [{ model: 'claude-x', primaAlle: T0, ultimaAlle: T0 + 72 * MIN }],
    riassunto: { chiamate: 38, primaAlle: T0, ultimaAlle: T0 + 72 * MIN },
  };
}

const SESSIONI = [
  { sessionId: 's-prezzi', nome: 'Pagina prezzi', avviataAlle: new Date(T0).toISOString(), modello: 'claude-x' },
  { sessionId: 's-menu', nome: 'Menu del sito', avviataAlle: new Date(T0 - 4 * 3600_000).toISOString(), modello: 'claude-x' },
  { sessionId: 's-vecchia', nome: 'Vecchia', avviataAlle: new Date(T0 - 3 * 86_400_000).toISOString(), modello: 'claude-x' },
];

function banco({ leggi = () => rapporto(), corrente = { id: 's-prezzi', nome: 'Pagina prezzi' }, sessioni = SESSIONI } = {}) {
  const doc = documento();
  const schermo = doc.createElement('section');
  schermo.setAttribute('id', 'schermoBoard');
  const radice = doc.createElement('div');
  radice.setAttribute('id', 'consumoPagina');
  radice.hidden = true;
  schermo.append(radice);
  doc.body.append(schermo);
  const { timer, avanza } = orologio();
  const letture = [];
  const chat = [];
  const vie = [];
  const p = creaPaginaConsumo({
    documento: doc, schermo, radice, timer, adesso: () => T0 + 80 * MIN,
    leggi: async (id) => { letture.push(id); return leggi(id); },
    sessioni: () => sessioni, sessioneCorrente: () => corrente,
    apriChat: (s) => chat.push(s.sessionId), vai: (id) => vie.push(id),
  });
  return { doc, schermo, radice, p, letture, chat, vie, avanza };
}
const attendi = () => new Promise((r) => setImmediate(r));
const testo = (n) => n.textContent.replace(/\s+/gu, ' ').trim();
const tasto = (doc, key) => { const e = new Event('keydown', { bubbles: true, cancelable: true }); e.key = key; doc.dispatchEvent(e); return e; };

test.beforeEach(() => impostaLingua('it'));

test('CONSUMO-ROTTA: si riconosce solo #/board/consumo, con o senza la sessione; tutto il resto dell hash resta di chi era', () => {
  assert.equal(ROTTA_CONSUMO, '#/board/consumo');
  assert.deepEqual(leggiRottaConsumo('#/board/consumo'), { sessione: null });
  assert.deepEqual(leggiRottaConsumo('#/board/consumo/s%20uno'), { sessione: 's uno' });
  assert.equal(leggiRottaConsumo('#/board'), null);
  assert.equal(leggiRottaConsumo('#/board/consumox'), null);
  assert.equal(leggiRottaConsumo('#open-workspace=C%3A%2Fx'), null);
  assert.equal(leggiRottaConsumo('#/board/consumo/%E0%A4%A'), null);
  assert.equal(leggiRottaConsumo(''), null);
});

test('CONSUMO-PAGINA-SENZA-MISURA: con sole richieste senza misura la pagina lo dice e non mostra zeri', async () => {
  const { radice, p } = banco({ leggi: () => ({ chiamate: 0, eventiScartati: 1, fermati: 0, totali: chiamata({}), riassunto: { chiamate: 0 } }) });
  await p.apri(null);
  assert.equal(testo(radice.querySelector('.fascia')), '1 richiesta senza misura');
  assert.match(testo(radice), /TALOS non ha ricevuto i token usati/u);
  assert.equal(radice.querySelectorAll('.carta').length, 0);
});

test('CONSUMO-PAGINA: la pagina del bozzetto C, coi dati della rotta, nell ordine delle carte', async () => {
  const { schermo, radice, p, letture } = banco();
  await p.apri(null);
  assert.deepEqual(letture, ['s-prezzi']);
  assert.equal(radice.hidden, false);
  assert.equal(schermo.getAttribute('data-consumo'), 'aperta');
  assert.equal(testo(radice.querySelector('.briciole')), 'Bacheca › Consumo');
  assert.equal(testo(radice.querySelector('.testa h1')), 'Consumo della sessione');
  const scegli = radice.querySelector('.scegli');
  assert.equal(scegli.getAttribute('title'), 'Scegli un’altra sessione');
  assert.equal(scegli.getAttribute('aria-haspopup'), 'menu');
  assert.match(testo(scegli), /^Pagina prezzi · oggi 14:05$/u);
  assert.equal(testo(radice.querySelector('.testa .btn')), 'Apri la chat');
  const fascia = radice.querySelector('.fascia');
  assert.match(testo(fascia), /^1,84 M in tutto·71% memoria riusata·2 consigli per spendere meno/u);
  assert.match(testo(fascia.querySelector('.dopo')), /^38 richieste in 1 h 12 min$/u);
  const carte = radice.querySelectorAll('.carta');
  assert.deepEqual(carte.map((c) => c.getAttribute('data-carta')), ['tempo', 'consigli', 'perdite', 'care', 'agenti', 'esatti']);
  assert.deepEqual(carte.map((c) => (c.querySelector('h2') ? testo(c.querySelector('h2')) : null)),
    ['Nel tempo', 'Consigli 2', 'Quando la memoria si è persa 2', 'Le 2 richieste più care', 'Sotto-agenti 1', null]);
  assert.deepEqual(carte.slice(0, 4).map((c) => testo(c.querySelector('.spiega'))), [
    'Token ogni 5 minuti. I numeri arancioni sono i momenti in cui la memoria si è persa.',
    'Cosa cambiare per spendere meno la prossima volta.',
    'TALOS ha dovuto rileggere tutto da capo.',
    'Più memoria riusata, meno spesa.',
  ]);
  assert.deepEqual(carte.map((c) => c.getAttribute('class')), ['carta w4', 'carta w2', 'carta w2', 'carta w2', 'carta w2', 'carta w6']);
  // il grafico largo del bozzetto C (720 × 190), barre a 5 minuti coi buchi e i punti numerati
  assert.equal(radice.querySelector('.grafico svg').getAttribute('viewBox'), '0 0 720 190');
  assert.equal(radice.querySelectorAll('.bar').length, 13);
  assert.deepEqual(radice.querySelectorAll('.perdita text').map(testo), ['1', '2']);
  // i consigli col tasto spento «presto»
  for (const b of radice.querySelectorAll('.btn-applica')) assert.ok(spento(b));
  assert.match(testo(carte[1]), /Scegli il modello all’inizio e tienilo.*circa −9% della spesa/u);
  assert.doesNotMatch(testo(carte[1]), /volta\)\. circa [^C]*token in meno/u, "cura unione: la rottura parla di spesa, non di token");
  assert.match(testo(carte[2]), /1Hai cambiato modello.*\+100 mila.*2Il servizio ha svuotato la memoria.*\+90 mila/u);
  assert.match(testo(carte[4]), /Insieme fanno 100 mila su 1,84 milioni \(5%\)/u);
  // i numeri esatti in fondo, chiusi
  const esatti = carte[5].querySelector('details');
  assert.equal(Boolean(esatti.open), false);
  assert.match(testo(esatti), /Numeri esatti.*Testo nuovo letto · prima volta che TALOS lo vede412\.300.*Totale · 38 richieste in 1 h 12 min1\.840\.000/u);
});

test('CONSUMO-CAUSE: le cause nuove della rotta hanno il loro titolo, le ignote restano grezze; lo schermo non le ricalcola', async () => {
  const cause = [['compattazione'], ['persa-dal-fornitore'], ['sconosciuta'], ['servizio'], ['causa-di-domani']];
  const { radice, p } = banco({ leggi: () => rapporto({ cause }) });
  await p.apri('s-prezzi');
  const perse = radice.querySelectorAll('.persa').map(testo);
  assert.match(perse[0], /^1La conversazione è stata compattata/u);
  assert.match(perse[1], /^2Il fornitore ha perso la memoria/u);
  assert.match(perse[2], /^3Causa non nota/u);
  assert.match(perse[3], /^4Il servizio ha svuotato la memoria/u);
  assert.match(perse[4], /^5causa-di-domani.*TALOS ha riletto da capo/u);
  for (const lingua of ['it', 'en']) {
    for (const codice of ['compattazione', 'persaDalFornitore', 'sconosciuta', 'servizio']) {
      for (const parte of ['titolo', 'dett']) assert.ok(TESTI[lingua][`causa.${codice}.${parte}`], `${lingua} causa.${codice}.${parte}`);
      for (const parte of ['cosa', 'perche']) assert.ok(TESTI[lingua][`consiglio.${codice}.${parte}`], `${lingua} consiglio.${codice}.${parte}`);
    }
  }
  const consigli = vistaConsumo({ ...rapporto(), consigli: [
    { codice: 'rotture-ripetute', causa: 'compattazione', numero: 2, guadagno: {} },
    { codice: 'rotture-ripetute', causa: 'persa-dal-fornitore', numero: 1, guadagno: {} },
  ] }).consigli;
  assert.deepEqual(consigli.map((c) => c.cosa), ['Apri una sessione nuova per un lavoro nuovo', 'Prova un altro fornitore se succede spesso']);
  // giro 2: la compattazione è voluta, nessun risparmio promesso (stesso testo della CLI)
  assert.equal(consigli[0].perche, 'Il contesto è stato riscritto 2 volte: è normale nelle sessioni lunghe.');
  assert.equal(consigli[0].gain, null);
  assert.equal(vistaConsumo({ ...rapporto(), consigli: [{ codice: 'rotture-ripetute', causa: 'compattazione', numero: 2, guadagno: { quota: 0.31 } }] }).consigli[0].gain, null,
    'anche con una quota vecchia: mai «−31% della spesa» sulla compattazione');
  assert.match(consigli[1].gain, /guadagno da misurare/u);
  impostaLingua('en');
  p.ridisegna();
  assert.match(testo(radice.querySelectorAll('.persa')[0]), /^1The conversation was compacted/u);
  assert.match(testo(radice.querySelectorAll('.persa')[1]), /^2The provider lost the memory/u);
  assert.equal(vistaConsumo({ ...rapporto(), consigli: [{ codice: 'rotture-ripetute', causa: 'compattazione', numero: 2, guadagno: {} }] }).consigli[0].perche,
    'The context was rewritten 2 times: this is normal in long sessions.');
});

test('CONSUMO-PAGINA-BENE: senza consigli e senza rotture la pagina lo dice con le frasi del bozzetto', async () => {
  const { radice, p } = banco({ leggi: () => rapporto({ consigli: false, cause: [] }) });
  await p.apri('s-prezzi');
  const carte = radice.querySelectorAll('.carta');
  assert.equal(testo(carte[1].querySelector('h2')), 'Consigli');
  assert.match(testo(carte[1]), /Nessun consiglio: questa sessione spende già poco\./u);
  assert.equal(testo(carte[2].querySelector('h2')), 'Quando la memoria si è persa 0');
  assert.match(testo(carte[2]), /La memoria non si è mai persa\./u);
  assert.match(testo(radice.querySelector('.fascia')), /Tutto bene/u);
  assert.equal(radice.querySelector('.fascia .frase').getAttribute('class'), 'frase ok');
});

test('CONSUMO-PAGINA-SESSIONE: senza la sessione aperta prende la più recente; senza nessuna lo dice; un errore non resta muto', async () => {
  const a = banco({ corrente: null });
  await a.p.apri(null);
  assert.deepEqual(a.letture, ['s-prezzi']);
  const b = banco({ corrente: null, sessioni: [] });
  await b.p.apri(null);
  assert.deepEqual(b.letture, []);
  assert.match(testo(b.radice), /Nessuna sessione da mostrare\./u);
  assert.equal(b.radice.querySelector('.fascia'), null);
  const c = banco({ leggi: () => { throw new Error('giù'); } });
  await c.p.apri('s-menu');
  assert.match(testo(c.radice), /Non riesco a leggere il consumo di questa sessione\./u);
  assert.match(testo(c.radice.querySelector('.scegli')), /Menu del sito · oggi 10:05/u);
  // una sessione che la lista non conosce ancora: il nome della sessione aperta, poi «senza nome»
  const d = banco({ corrente: { id: 's-nuova', nome: 'Appena aperta' }, sessioni: [] });
  await d.p.apri(null);
  assert.equal(testo(d.radice.querySelector('.scegli')), 'Appena aperta');
  await d.p.apri('s-ignota');
  assert.equal(testo(d.radice.querySelector('.scegli')), 'Sessione senza nome');
});

test('CONSUMO-SCEGLI: il tasto apre l elenco delle sessioni; una voce porta a quella sessione; Esc chiude e rende il fuoco', async () => {
  const { doc, radice, p, vie } = banco();
  await p.apri('s-prezzi');
  const scegli = radice.querySelector('.scegli');
  assert.equal(scegli.getAttribute('aria-expanded'), 'false');
  clic(scegli);
  assert.equal(scegli.getAttribute('aria-expanded'), 'true');
  const menu = radice.querySelector('[role="menu"]');
  assert.equal(menu.hidden, false);
  assert.equal(menu.getAttribute('aria-label'), 'Sessioni');
  const voci = menu.querySelectorAll('[role="menuitem"]');
  assert.deepEqual(voci.map(testo), ['Pagina prezzi · oggi 14:05', 'Menu del sito · oggi 10:05', 'Vecchia · il 13/12 alle 14:05']);
  assert.equal(voci[0].getAttribute('aria-current'), 'true');
  assert.equal(doc.activeElement, voci[0]);
  const giu = tasto(doc, 'ArrowDown');
  assert.equal(giu.defaultPrevented, true);
  assert.equal(doc.activeElement, voci[1]);
  const esc = tasto(doc, 'Escape');
  assert.equal(esc.defaultPrevented, true);
  assert.equal(menu.hidden, true);
  assert.equal(doc.activeElement, scegli);
  clic(scegli);
  clic(radice.querySelectorAll('[role="menuitem"]')[1]);
  assert.deepEqual(vie, ['s-menu']);
  assert.equal(radice.querySelector('[role="menu"]').hidden, true);
});

test('CONSUMO-APRI-CHAT: «Apri la chat» porta alla sessione mostrata', async () => {
  const { radice, p, chat } = banco();
  await p.apri('s-menu');
  clic(radice.querySelector('.testa .btn'));
  assert.deepEqual(chat, ['s-menu']);
});

test('CONSUMO-PAGINA-VIVA: si rilegge allo StateDelta /usage e a fine turno solo se la pagina è aperta; chiusa torna la Bacheca', async () => {
  const { schermo, radice, p, letture, avanza } = banco();
  p.evento({ type: 'RunFinished' });
  avanza(1000);
  await attendi();
  assert.deepEqual(letture, []);
  await p.apri('s-prezzi');
  p.evento({ type: 'StateDelta', delta: [{ op: 'replace', path: '/usage/totale', value: 1 }] });
  p.evento({ type: 'RunFinished' });
  avanza(1000);
  await attendi();
  assert.deepEqual(letture, ['s-prezzi', 's-prezzi']);
  p.evento({ type: 'TextMessageContent' });
  avanza(1000);
  await attendi();
  assert.equal(letture.length, 2);
  p.chiudi();
  assert.equal(p.aperta, false);
  assert.equal(radice.hidden, true);
  assert.equal(schermo.hasAttribute('data-consumo'), false);
  p.evento({ type: 'RunFinished' });
  avanza(1000);
  await attendi();
  assert.equal(letture.length, 2);
});

test('CONSUMO-PAGINA-EN: in inglese tutti i testi vengono dal dizionario, nessuna frase fissa', async () => {
  impostaLingua('en');
  const { radice, p } = banco();
  await p.apri('s-prezzi');
  assert.equal(testo(radice.querySelector('.briciole')), 'Board › Usage');
  assert.equal(testo(radice.querySelector('.testa h1')), 'Session usage');
  assert.match(testo(radice.querySelector('.scegli')), /^Pagina prezzi · today 14:05$/u);
  assert.equal(testo(radice.querySelector('.testa .btn')), 'Open the chat');
  assert.match(testo(radice), /What to change to spend less next time\./u);
  assert.doesNotMatch(testo(radice), /Consigli|Nel tempo|Richieste|memoria riusata|Apri la chat/u);
  for (const k of Object.keys(TESTI.it)) assert.ok(k in TESTI.en, `manca in inglese: ${k}`);
  for (const k of Object.keys(TESTI.en)) assert.ok(k in TESTI.it, `manca in italiano: ${k}`);
});

test('CONSUMO-LINK: il collegamento del pannello porta alla pagina e chiude il pannello', async () => {
  const doc = documento();
  const riga = doc.createElement('button');
  const pannello = doc.createElement('aside');
  pannello.hidden = true;
  doc.body.append(riga, pannello);
  const c = creaConsumo({ documento: doc, riga, pannello, timer: orologio().timer, leggi: async () => rapporto() });
  c.impostaSessione('s-prezzi');
  await attendi();
  c.apri();
  const link = pannello.querySelector('a.link');
  assert.equal(link.getAttribute('href'), '#/board/consumo');
  clic(link);
  assert.equal(c.aperto, false);
  assert.equal(pannello.hidden, true);
});

test('CONSUMO-BARRA: la barra in alto della Bacheca ha il collegamento «Consumo» alla pagina, col testo dal dizionario', async () => {
  const { readFile } = await import('node:fs/promises');
  const html = await readFile(new URL('../../index.template.html', import.meta.url), 'utf8');
  const inizio = html.indexOf('id="schermoBoard"');
  const barra = html.slice(inizio, html.indexOf('class="talos-page"', inizio));
  const link = barra.match(/<a\b[^>]*data-board-consumo[^>]*>([^<]*)<\/a>/);
  assert.ok(link, 'manca il collegamento nella barra della Bacheca');
  assert.match(link[0], /href="#\/board\/consumo"/);
  assert.match(link[0], /data-t="consumo\.board\.tab"/);
  assert.equal(link[1], TESTI.it['board.tab'] ?? 'Consumo');
});

test('CONSUMO-RIGA-UN-SOLO-GESTORE: la riga del piede apre il pannello da sé e il gestore generico delle disclosure non la richiude', async () => {
  /* foto dal vivo 16/12: un clic vero sulla riga apriva e subito richiudeva il pannello (app.js, «[aria-expanded][aria-controls]») */
  const { readFile } = await import('node:fs/promises');
  const html = await readFile(new URL('../../index.template.html', import.meta.url), 'utf8');
  const riga = html.match(/<button\b[^>]*id="consumoRiga"[^>]*>/);
  assert.ok(riga, 'manca la riga del piede');
  assert.match(riga[0], /aria-controls="consumoPannello"/);
  assert.match(riga[0], /\sdata-disclosure-propria[\s>=]/);
});

test('CONSUMO-PANNELLO-SOPRA: il pannello si posa sopra la colonna di destra e non prende una riga della griglia della app', async () => {
  /* foto dal vivo 16/12: con `grid-row:1` su tutta la larghezza la barra, la chat e l inspector scendevano tutti sotto il pannello */
  const { readFile } = await import('node:fs/promises');
  const css = await readFile(new URL('../../src/styles/consumo-pannello.css', import.meta.url), 'utf8');
  const regola = css.match(/\n\.talos-consumo-pannello\{([^}]*)\}/);
  assert.ok(regola, 'manca la regola del pannello');
  assert.doesNotMatch(regola[1], /grid-(row|column)\s*:/);
  assert.match(regola[1], /position:fixed/);
  assert.match(regola[1], /top:0/);
  assert.match(regola[1], /right:0/);
  assert.match(regola[1], /bottom:0/);
});
