/*
 * Riga 86 (segnalazioni), lotto N0: il NUCLEO COMUNE `src/segnalazione-comune.mjs`, una funzione sola per PC, CLI e telefono
 *   (FORMA-SEGNALAZIONI-86.md §6). Le prove 1-10 della forma (§8), rosse prima del codice. Nessuna rete, nessun browser, nessuna issue:
 *   la funzione non apre niente e non scrive file, restituisce soltanto.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  preparaSegnalazione, anteprimaDaIndirizzo, indirizzoAmmesso, indirizzoConCampi,
  PRODOTTI, INDIRIZZO_NUOVA_SEGNALAZIONE, TETTO_INDIRIZZO, CAMPI_DEL_MODELLO, ripulisciTestoComune,
} from '../src/segnalazione-comune.mjs';
import { SEGRETO_OSCURATO } from '../src/forme-di-segreto.mjs';

const CHIAVE_FINTA = `sk-proj-${'A1b2C3d4E5'.repeat(4)}`; // forma di chiave OpenAI, non vera
const base = (altro = {}) => ({
  prodotto: 'desktop', tipo: 'bug', titolo: 'The chat froze', descrizione: 'It stopped after the second message.',
  diagnostica: { versione: '0.2.7', sistema: { piattaforma: 'windows', arch: 'x64' }, sessione: { fornitore: 'openrouter', modello: 'z-ai/glm-5' } },
  adesso: new Date(2026, 11, 16, 9, 5), ...altro,
});
const parametri = (url) => new URL(url).searchParams;

/*
 * Cura 3 (owner 17/12): la pagina pubblica non porta piu la conversazione. Tolte qui le prove (1) e (1b) dell estratto e le parti di
 *   (4) su [hidden N] e «rivela»: estratto, pezziNascosti e rivela non esistono piu (la lista chiusa la prova segnalazione-lista-chiusa).
 *   Restano, aggiornate, le prove del blocco duro sul testo scritto dalla persona e quelle della descrizione.
 */
test('(2) chiave finta nel titolo o nella descrizione: bloccata col nome del campo; una diagnostica di testo non entra', () => {
  for (const [campo, altro] of [['titolo', { titolo: `key ${CHIAVE_FINTA}` }], ['descrizione', { descrizione: `my key is ${CHIAVE_FINTA}` }]]) {
    const r = preparaSegnalazione(base(altro));
    assert.equal(r.stato, 'bloccata');
    assert.deepEqual(r.bloccoIn, [campo]);
    assert.equal(r.url, null);
    assert.equal(r.file, null);
    assert.equal(JSON.stringify(r).includes(CHIAVE_FINTA), false);
  }
  const d = preparaSegnalazione(base({ diagnostica: `Model: x ${CHIAVE_FINTA}` }));
  assert.equal(d.stato, 'pronta');
  assert.equal(JSON.stringify(d).includes(CHIAVE_FINTA), false);
});

test('(3) valore noto che non ha forma di chiave: blocca, e non finisce nell esito', () => {
  const noto = 'correct-horse-battery';
  const r = preparaSegnalazione(base({ descrizione: `password was ${noto} yesterday, about it`, segretiNoti: [noto, '', null, 'ab'] }));
  assert.equal(r.stato, 'bloccata');
  assert.deepEqual(r.bloccoIn, ['descrizione']);
  assert.equal(JSON.stringify(r).includes(noto), false);
  /* un valore di due caratteri non si cerca: spezzerebbe le parole */
  const corto = preparaSegnalazione(base({ descrizione: 'about it', segretiNoti: ['ab'] }));
  assert.equal(corto.stato, 'pronta');
});

test('(4) normalizzazione prima del blocco: chiave o valore noto spezzati da un carattere a larghezza zero bloccano', () => {
  const spezzata = `${CHIAVE_FINTA.slice(0, 12)}\u200B${CHIAVE_FINTA.slice(12)}`;
  const r = preparaSegnalazione(base({ descrizione: `here ${spezzata}` }));
  assert.equal(r.stato, 'bloccata');
  assert.equal(JSON.stringify(r).includes(CHIAVE_FINTA.slice(12)), false);
  const r2 = preparaSegnalazione(base({ titolo: 'hunter\u200B22secretvalue', segretiNoti: ['hunter22secretvalue'] }));
  assert.equal(r2.stato, 'bloccata');
  assert.deepEqual(r2.bloccoIn, ['titolo']);
  assert.equal(JSON.stringify(r2).includes('hunter22secretvalue'), false);
});

test('(5) percorsi: con la spunta danno l avviso, senza niente avviso', () => {
  const p = 'C:\\Users\\Mario\\progetti\\app.js';
  const senza = preparaSegnalazione(base({ descrizione: `crash in ${p}` }));
  assert.equal(senza.avvisi.includes('percorso'), false);
  const con = preparaSegnalazione(base({ descrizione: `crash in ${p}`, percorsi: true }));
  assert.equal(con.stato, 'pronta');
  assert.ok(con.avvisi.includes('percorso'));
});

test('(6) descrizione oltre il tetto: si accorcia, l URL sta nel tetto, il file resta intero; tetto minimo = troppo-lunga', () => {
  const lungo = Array.from({ length: 40 }, (_, i) => `riga ${i} ${'parola '.repeat(30)}`).join('\n');
  const s = preparaSegnalazione(base({ descrizione: lungo }));
  assert.equal(s.stato, 'pronta');
  assert.ok(s.url.length <= TETTO_INDIRIZZO);
  assert.ok(s.avvisi.includes('tagliata'));
  assert.equal(s.anteprima, anteprimaDaIndirizzo(s.url));
  /* il tetto giusto per il solo titolo: la descrizione vuota non entra piu, l indirizzo vuoto si */
  const tetto = indirizzoConCampi('desktop', { title: '[Bug] The chat froze' }).length;
  const r = preparaSegnalazione(base({ tetto, descrizione: lungo }));
  assert.equal(r.stato, 'troppo-lunga');
  assert.equal(r.url, null);
  assert.deepEqual([...parametri(r.urlVuoto).keys()].sort(), ['template', 'title']);
  assert.ok(r.file.testo.includes(lungo.trim()));
  assert.equal(r.anteprima, r.file.testo);
  assert.equal(r.file.nome, 'talos-report-2026-12-16-0905.md');
  assert.ok(r.avvisi.includes('troppo-lunga'));
});

test('(7) offline: solo-file, nessun URL', () => {
  const r = preparaSegnalazione(base({ offline: true }));
  assert.equal(r.stato, 'solo-file');
  assert.equal(r.url, null);
  assert.equal(r.urlVuoto, null);
  assert.ok(r.file.testo.includes('The chat froze'));
  assert.ok(r.avvisi.includes('offline'));
  /* anche quando sarebbe troppo lunga */
  const lungo = preparaSegnalazione(base({ offline: true, descrizione: 'y'.repeat(7000) }));
  assert.equal(lungo.stato, 'solo-file');
  assert.equal(lungo.urlVuoto, null);
});

test('(8) menzioni, link, immagini, HTML, recinti e testo invisibile: neutralizzati', () => {
  const r = preparaSegnalazione(base({
    titolo: 'Bad \u202Eoutput',
    descrizione: 'ping @octocat and @org/team, see [docs](https://evil.example/x) and ![img](https://evil.example/p.png) <img src=x onerror=alert(1)> &#64;bot other/repo#12',
    diagnostica: 'line\n```\n@octocat outside',
  }));
  const d = parametri(r.url).get(CAMPI_DEL_MODELLO.descrizione);
  assert.match(d, /`@octocat`/u);
  assert.match(d, /`@org\/team`/u);
  assert.doesNotMatch(d, /(?<!`)@octocat/u);
  assert.match(d, /docs \(https:\/\/evil\.example\/x\)/u);
  assert.doesNotMatch(d, /\]\(/u);
  assert.doesNotMatch(d, /!\[/u);
  assert.doesNotMatch(d, /<img/u);
  assert.doesNotMatch(d, /&#64;/u);
  assert.match(d, /`other\/repo#12`/u);
  /* una diagnostica di testo (client vecchio) non entra affatto */
  assert.equal(parametri(r.url).get(CAMPI_DEL_MODELLO.diagnostica), null);
  assert.equal(parametri(r.url).get('title'), '[Bug] Bad output');
  assert.doesNotMatch(r.anteprima, /[\u200B-\u200F\u202A-\u202E\u2066-\u2069\uFEFF]/u);
});

test('(9) l URL ha sempre l origine e il percorso fissi; il prodotto sceglie solo il modello; prodotto ignoto = errore', () => {
  assert.deepEqual([...PRODOTTI], ['desktop', 'cli', 'mobile']);
  for (const prodotto of PRODOTTI) {
    const r = preparaSegnalazione(base({ prodotto, url: 'https://evil.example/', base: 'https://evil.example/', repo: 'evil/repo' }));
    const u = new URL(r.url);
    assert.equal(`${u.origin}${u.pathname}`, INDIRIZZO_NUOVA_SEGNALAZIONE);
    assert.equal(u.searchParams.get('template'), `${prodotto}.yml`);
    assert.equal(indirizzoAmmesso(r.url), true);
    const v = preparaSegnalazione(base({ prodotto, tetto: indirizzoConCampi(prodotto, { title: '[Bug] The chat froze' }).length, descrizione: 'parola '.repeat(1500) }));
    assert.equal(indirizzoAmmesso(v.urlVuoto), true);
  }
  for (const prodotto of ['web', 'desktop.yml&x=1', '', undefined, 'DESKTOP']) {
    assert.throws(() => preparaSegnalazione(base({ prodotto })), { name: 'TypeError', message: /^prodotto must be one of / });
  }
  assert.throws(() => preparaSegnalazione(base({ tipo: 'other' })), { name: 'TypeError', message: /^tipo must be one of / });
  for (const cattivo of [
    'https://github.com.evil.example/Ninozzz95/talos/issues/new?template=desktop.yml',
    'https://evil.example/?u=https://github.com/Ninozzz95/talos/issues/new?template=desktop.yml',
    'http://github.com/Ninozzz95/talos/issues/new?template=desktop.yml',
    'https://github.com/Ninozzz95/talos/issues/new?template=evil.yml',
    'https://github.com/Ninozzz95/talos/issues/new',
    'https://github.com/other/talos/issues/new?template=desktop.yml',
    'https://user@github.com/Ninozzz95/talos/issues/new?template=desktop.yml',
    'https://github.com/Ninozzz95/talos/issues/new?template=desktop.yml#x',
    'javascript:alert(1)', '', null,
  ]) assert.equal(indirizzoAmmesso(cattivo), false, String(cattivo));
  assert.equal(indirizzoAmmesso(indirizzoConCampi('cli', { title: 'x' })), true);
  assert.throws(() => indirizzoConCampi('evil', { title: 'x' }), { name: 'TypeError', message: /^prodotto must be one of / });
});

/* generatore con seme: la prova è ripetibile */
function generatore(seme) {
  let s = seme >>> 0;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 2 ** 32; };
}
const ALFABETO = ['a', 'Z', '7', ' ', '\n', '\t', '@', '#', '`', '```', '[', ']', '(', ')', '!', '<', '>', '&', '%', '+', '=', '?', '/', '\\',
  'é', 'ß', '\u202E', '\u2066', '\u200B', '\uFEFF', '😀', '👩‍💻', 'C:\\x', '~/y', 'http://a.b', '"', "'", '_', '*', '-', ';', '\r'];
const casuale = (caso, n) => Array.from({ length: Math.floor(caso() * n) }, () => ALFABETO[Math.floor(caso() * ALFABETO.length)]).join('');

test('(10) a proprietà: l anteprima è IDENTICA al corpo decodificato dall URL (testi casuali)', () => {
  const caso = generatore(86);
  let provate = 0;
  for (let i = 0; i < 300; i += 1) {
    const r = preparaSegnalazione(base({
      prodotto: PRODOTTI[i % 3], tipo: ['bug', 'wrong_answer', 'idea'][i % 3], titolo: casuale(caso, 40) || 't', descrizione: casuale(caso, 300),
      diagnostica: caso() < 0.3 ? null : { versione: casuale(caso, 12), sistema: { piattaforma: casuale(caso, 8) } }, percorsi: caso() < 0.5,
    }));
    if (r.stato !== 'pronta') continue;
    provate += 1;
    assert.equal(r.anteprima, anteprimaDaIndirizzo(r.url), `caso ${i}`);
    assert.doesNotMatch(r.anteprima, /[\u200B-\u200F\u202A-\u202E\u2066-\u2069\uFEFF]/u);
    if (!r.avvisi.includes('tagliata') && !r.avvisi.includes('diagnostica-fuori')) assert.equal(r.anteprima, r.file.testo, `caso ${i}`);
  }
  assert.ok(provate > 200, `provate ${provate}`);
});

/* 27/12/2026: coprire una chiave dentro un percorso (anche un `\n` scritto si legge così) spezzava il percorso, e il pezzo rimasto,
   che la 0.2.9 nascondeva come «[path]», finiva nella segnalazione pubblica. */
test('un percorso con dentro una chiave si nasconde intero, e il resto del testo non cambia', () => {
  const v = 'wsTD7xbq' + 'PqagFS5ATtEZhjEU', corta = 'sk' + '-proj-GD5Wo5eUiJiCy';
  const casi = [
    [`token ${v}\\n${corta}`, 'token [redacted]'],
    [`Authorization: Basic\\n${v}[--api-key\\n${corta}[`, null],
    [`echo\\\\nreadme.md /home/finto/x\\thttps://u:${v.slice(8)}}Basic ${v}\\\\/home/finto/x;`, null],
    [`leggi C:\\dati\\${v}\\file.txt con token=${v} e poi basta`, 'leggi [path] con token=[redacted] e poi basta'],
    ['niente segreti in C:\\dati\\file.txt', 'niente segreti in [path]'],
    /* la cartella personale si toglie prima nei due testi, e l'etichetta dice che cosa c'era: percorso o segreto */
    ['/\\/home/finto/', '/\\[path]'],
    [`OneDrive - Rossi\\ token ${corta}\\n`, 'OneDrive - [org]\\ token [redacted]'],
    [`\\\\n\\nbearer\\n${corta}`, '[path]'],
    [`ghp_${'a1B2c3D4e'.repeat(4)}\\nC:\\dati\\`, '[redacted]:\\[path]'],
  ];
  for (const [testo, atteso] of casi) {
    const fuori = ripulisciTestoComune(testo);
    for (const pezzo of [v, v.slice(8), 'GD5Wo5']) assert.ok(!fuori.includes(pezzo), `${testo} → ${fuori}`);
    if (atteso) assert.equal(fuori, atteso);
  }
  /* con la spunta dei percorsi restano leggibili */
  assert.equal(ripulisciTestoComune('apri C:\\dati\\file.txt', { percorsi: true }), 'apri C:\\dati\\file.txt');
  assert.equal(ripulisciTestoComune(`apri C:\\dati\\ghp_${'a1B2c3D4e'.repeat(4)}\\file.txt`, { percorsi: true }), 'apri C:\\dati\\[redacted]\\file.txt');
  assert.equal(ripulisciTestoComune(`token ${v}\\nC:\\dati\\file.txt`, { percorsi: true }), 'token [redacted]\\nC:\\dati\\file.txt');
});

test('gli avvisi: «pubblica» sempre; la funzione non apre e non scrive (nessun effetto)', () => {
  const r = preparaSegnalazione(base());
  assert.ok(r.avvisi.includes('pubblica'));
  assert.deepEqual(Object.keys(r).sort(), ['anteprima', 'avvisi', 'bloccoDove', 'bloccoIn', 'file', 'stato', 'url', 'urlVuoto']);
});
