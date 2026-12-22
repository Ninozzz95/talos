/*
 * Console Kali (B5-UI, 16/12/2026): i sei stati del bozzetto approvato `kali-variante-B.html`, disegnati dal componente vero in
 * Chrome senza finestra (headless). Un clic finto da script non consente; il nome del sito sbagliato tiene spento «Consenti».
 * Con KALI_FOTO=<cartella> salva le sei foto (s1, s2, s2b, s3, s4, s5).
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { chromium } from '@playwright/test';

const FRONTEND = process.env.ATT_FRONTEND ?? fileURLToPath(new URL('../..', import.meta.url));
const FOTO = process.env.KALI_FOTO ?? null;

const terminaleAmbito = [
  [{ c: 'p', t: 'talos@kali' }, ':', { c: 'd', t: '~' }, '$ nmap -sT -p 80,443 shop.esempio.it'],
  [{ c: 'g', t: 'PORT    STATE SERVICE' }],
  ['80/tcp  open  http'],
  ['443/tcp open  https'],
];
const registro = { integra: true, totale: 13, keyId: 'talos-harness-receipt-2a7f', voci: [
  { n: 11, ora: '18:02', chi: 'persona', comando: 'nmap -sT -p 80,443 shop.esempio.it', esito: 'finito (0)' },
  { n: 12, ora: '18:04', chi: 'modello', comando: 'nmap -sT -p- 203.0.113.0/24', esito: 'rifiutato: fuori ambito' },
  { n: 13, ora: '18:05', chi: 'modello', comando: 'nmap -sT --script vuln -p 443 shop.esempio.it', esito: 'aspetta-conferma' },
] };
const ambito = { nome: 'Negozio online', produzione: true, scade: { giorni: 5, data: '21/12', ora: '18:00' } };
const carta = { id: 'AAAAAAAAAAAAAAAAAAAAAA', titolo: 'Il modello chiede di lanciare una scansione che cerca difetti', sito: 'shop.esempio.it', porta: 443,
  spiegazione: 'prova a scoprire difetti noti. È più invadente di una semplice visita.', perche: 'controllo i difetti noti prima del rilascio',
  comando: 'nmap -sT --script vuln -p 443 shop.esempio.it', produzione: true };

const STATI = {
  s1: { stato: 'spenta', modello: 'Claude (abbonamento)', installazione: { mb: 240, disco: '2 GB', tempo: '4 min', spazioLiberoGb: 41, impronta: 'sha256 4be1…' } },
  s2: { stato: 'ambito', modello: 'Claude (abbonamento)', ambito, terminale: terminaleAmbito, registro },
  s2b: { stato: 'lab', modello: 'Claude (abbonamento)', terminale: [[{ c: 'p', t: 'talos@kali' }, ':', { c: 'd', t: '~' }, '$ ']] , registro: { ...registro, totale: 2, voci: registro.voci.slice(0, 1) } },
  s3: { stato: 'conferma', modello: 'Claude (abbonamento)', ambito, carta, terminale: terminaleAmbito, registro },
  s4: { stato: 'nuovoAmbito', modello: 'Claude (abbonamento)', nuovo: { nome: 'Negozio online', da: '2026-12-16T18:00', a: '2026-12-21T18:00', produzione: false,
    bersagli: [{ host: 'shop.esempio.it', classe: 'attaccabile', stato: 'tuo' }, { host: 'blog.esempio.it', classe: 'solo-visita', stato: 'daProvare' }, { host: 'pagamenti.esempio.it', classe: 'vietato' }],
    prova: { dominio: 'blog.esempio.it', txt: { nome: '_talos-challenge.blog.esempio.it', valore: 'talos-verify=Q2xhdWRlIGZvciBUQUxPUw' }, wellKnown: { url: 'https://blog.esempio.it/.well-known/talos-Q2xh.txt', contenuto: 'talos-verify=Q2xh' }, ultimoControllo: '18:12', provata: false } } },
  s5: { stato: 'rifiuti', modello: 'Claude (abbonamento)', ambito, terminale: terminaleAmbito,
    rifiuti: [{ tipo: 'admin', comando: 'sudo nmap -sS shop.esempio.it', alternativa: 'nmap -sT shop.esempio.it', voce: 15 }, { tipo: 'pacchetti', comando: 'masscan -p1-65535 203.0.113.0/24 --rate 10000', voce: 16 }] },
};

const ATTESI = {
  s1: ['Funzioni cyber: spente', 'Accendi e scarica Kali (240 MB)', 'Non ora', '240 MB', 'circa 2 GB', 'Si toglie con un clic, senza lasciare nulla.', 'Spazio libero sul disco C: 41 GB · basta.'],
  s2: ['Ambito: Negozio online', '✓ firmato · proprietà provata', 'Sito in produzione: solo prove che non rompono nulla', 'scade tra 5 giorni · 21/12 alle 18:00', 'Vedi ambito', 'rete: solo verso l’ambito «Negozio online» tramite TALOS', 'Registro firmato · 13 voci', '✓ Catena integra: 13 voci, tutte firmate, nessuna tolta o cambiata', 'Esporta (firmato)', 'Verifica di nuovo', '■ Ferma tutto', 'Modello: Claude (abbonamento)'],
  s2b: ['Solo laboratorio', 'nessun ambito attivo', 'Crea un ambito', 'rete: SOLO laboratorio di TALOS e questo PC (localhost)'],
  s3: ['Il modello chiede di lanciare una scansione che cerca difetti', 'serve il tuo sì', 'Sito in produzione: seconda conferma.', 'scrivi il nome del sito', 'Consenti (una volta)', 'Rifiuta', 'nessun «consenti sempre»', 'in attesa della tua conferma…', 'Perché lo chiede: «controllo i difetti noti prima del rilascio»'],
  s4: ['Nuovo ambito: cosa può toccare Kali', 'si può controllare', '✓ tuo', 'solo visita', 'da provare', 'vietato', 'nessuna prova serve', '+ Aggiungi un sito', 'A (al massimo 30 giorni)', 'Dimostra che blog.esempio.it è tuo', 'Record DNS', 'File sul sito', 'Controlla', 'non ancora trovato · ultimo controllo 18:12', 'Firma e attiva l’ambito', 'Salva bozza', 'blog.esempio.it resterà «vietato» finché la prova non torna.'],
  s5: ['Comando non eseguito: chiede i permessi di amministratore', 'Usa la versione normale', 'Lascia stare', 'Già scritto nel registro firmato (voce 15)', 'Comando non eseguito: programma che spedisce pacchetti fatti a mano', 'Ho capito'],
};

let browser; let page;

test.before(async () => {
  const pacco = await build({ entryPoints: [join(FRONTEND, 'src/components/console-kali.js')], bundle: true, format: 'iife', globalName: 'CK', write: false, logLevel: 'silent' });
  const css = ['src/styles/tokens.css', 'src/styles/primitives.css', 'src/styles/console-kali.css'].map((p) => readFileSync(join(FRONTEND, p), 'utf8')).join('\n');
  browser = await chromium.launch({ channel: 'chrome', headless: true });
  page = await browser.newPage({ viewport: { width: 1100, height: 820 } });
  await page.setContent(`<!doctype html><html lang="it"><head><meta charset="utf-8"><style>${css}
    html,body{margin:0;background:var(--talos-background);color:var(--talos-text);font-family:var(--talos-font-ui)}</style></head><body><main id="radice"></main></body></html>`);
  await page.addScriptTag({ content: pacco.outputFiles[0].text });
  await page.evaluate(() => {
    window.__chiamate = [];
    window.__azioni = new Proxy({}, { get: (_, k) => (...a) => { window.__chiamate.push([String(k), ...a]); } });
    window.__disegna = (d) => document.getElementById('radice').replaceChildren(window.CK.disegnaConsoleKali(document, d, window.__azioni));
  });
});
test.after(async () => { await browser?.close(); });

const disegna = async (d) => { await page.evaluate((x) => { window.__chiamate = []; window.__disegna(x); }, d); };
const chiamate = () => page.evaluate(() => window.__chiamate.map((c) => c[0] === 'consenti' ? c : [c[0]]));

for (const [nome, dati] of Object.entries(STATI)) {
  test(`stato ${nome} (${dati.stato}): i testi del bozzetto, niente «tieni premuto»`, async () => {
    await disegna(dati);
    const testo = await page.locator('#radice').innerText();
    for (const atteso of ATTESI[nome]) assert.ok(testo.includes(atteso), `${nome}: manca «${atteso}»`);
    assert.doesNotMatch(testo, /tieni premuto|pressione lunga/iu);
    assert.equal(await page.locator('.tieni, .tk-tieni').count(), 0);
    if (FOTO) { mkdirSync(FOTO, { recursive: true }); await page.screenshot({ path: join(FOTO, `${nome}.png`), fullPage: true }); }
  });
}

test('s3 produzione: «Consenti» spento finché il nome del sito non è giusto; il clic da script non manda nulla', async () => {
  await disegna(STATI.s3);
  const consenti = page.getByRole('button', { name: 'Consenti (una volta)' });
  const campo = page.getByLabel('Scrivi il nome del sito');
  assert.equal(await consenti.isDisabled(), true);
  await campo.fill('shop.esempio.com');
  assert.equal(await consenti.isDisabled(), true, 'nome sbagliato: resta spento');
  assert.equal(await page.getByText('Non è il nome del sito.').isVisible(), true);
  await campo.fill(' Shop.Esempio.it ');
  assert.equal(await consenti.isDisabled(), false);
  await page.evaluate(() => { const b = document.querySelector('[data-azione="consenti"]'); b.click(); b.dispatchEvent(new MouseEvent('click', { bubbles: true })); });
  assert.deepEqual(await chiamate(), [], 'un clic finto non consente');
  await consenti.click();
  assert.deepEqual(await chiamate(), [['consenti', carta.id, { nomeSito: ' Shop.Esempio.it ' }]]);
  assert.equal(await consenti.isDisabled(), true, 'un clic solo');
});

test('fuori produzione: un clic vero basta, senza campo del nome', async () => {
  await disegna({ ...STATI.s3, carta: { ...carta, produzione: false } });
  assert.equal(await page.locator('.tk-seconda').count(), 0);
  const consenti = page.getByRole('button', { name: 'Consenti (una volta)' });
  assert.equal(await consenti.isDisabled(), false);
  await page.evaluate(() => document.querySelector('[data-azione="consenti"]').click());
  assert.deepEqual(await chiamate(), []);
  await consenti.click();
  assert.deepEqual(await chiamate(), [['consenti', carta.id, {}]]);
});

test('s4: in produzione «Firma e attiva» chiede il nome del primo sito', async () => {
  await disegna(STATI.s4);
  const attiva = page.getByRole('button', { name: 'Firma e attiva l’ambito' });
  assert.equal(await attiva.isDisabled(), false);
  await page.locator('[data-parte="produzione"]').check({ force: true });
  assert.equal(await attiva.isDisabled(), true);
  await page.locator('[data-parte="conferma-nome"]').fill('blog.esempio.it');
  assert.equal(await attiva.isDisabled(), true, 'il primo sito è shop.esempio.it');
  await page.locator('[data-parte="conferma-nome"]').fill('shop.esempio.it');
  assert.equal(await attiva.isDisabled(), false);
});

test('montaConsoleKali: lo stato viene dal server; con una carta in attesa mostra la conferma', async () => {
  const stato = await page.evaluate(async (c) => {
    const radice = document.getElementById('radice');
    const risposte = { '/api/v1/cyber/kali/stato': { acceso: true, installata: true, ambito: null },
      '/api/v1/cyber/kali/registro': { integra: true, totale: 0, voci: [], keyId: 'k' }, '/api/v1/cyber/kali/carte': [c] };
    const m = window.CK.montaConsoleKali(radice, { api: async (_m, p) => risposte[p], doc: document, modello: 'Claude' });
    const d = await m.ricarica();
    return { stato: d.stato, carta: radice.querySelector('[data-carta]')?.getAttribute('data-carta'), spento: await (async () => {
      risposte['/api/v1/cyber/kali/stato'] = { acceso: false }; return (await m.ricarica()).stato; })() };
  }, carta);
  assert.deepEqual(stato, { stato: 'conferma', carta: carta.id, spento: 'spenta' });
});

test('montaConsoleKali (B5 cablaggio): accese ma senza chiavi, o stato in errore, la Console dice cosa manca e non si rompe', async () => {
  const esito = await page.evaluate(async () => {
    const radice = document.getElementById('radice');
    let risposta = { acceso: true, disponibile: false, mancano: ['chiavi'] };
    const api = async (_m, p) => { if (p.endsWith('/stato')) { if (risposta instanceof Error) throw risposta; return risposta; } throw new Error('non chiamata'); };
    const m = window.CK.montaConsoleKali(radice, { api, doc: document, modello: 'Claude' });
    const leggi = () => ({ stato: m.dati.stato, testo: radice.querySelector('[data-parte="non-disponibile"]')?.textContent ?? null,
      accendiFermo: radice.querySelector('[data-azione="installa"]')?.disabled === true });
    await m.ricarica();
    const senzaChiavi = leggi();
    risposta = new Error('503');
    await m.ricarica();
    const inErrore = leggi();
    risposta = { acceso: false };
    await m.ricarica();
    return { senzaChiavi, inErrore, spenta: leggi() };
  });
  assert.equal(esito.senzaChiavi.stato, 'spenta');
  assert.match(esito.senzaChiavi.testo, /receipt keys|chiavi delle ricevute/u);
  assert.equal(esito.senzaChiavi.accendiFermo, true);
  assert.equal(esito.inErrore.stato, 'spenta');
  /* Giro 2: uno stato in errore NON è «accese, manca il servizio»: la Console dice che non riesce a leggerlo, e «Accendi» resta fermo. */
  assert.match(esito.inErrore.testo, /cannot read the state|non riesce a leggere lo stato/u);
  assert.doesNotMatch(esito.inErrore.testo, /are on|sono accese/u);
  assert.equal(esito.inErrore.accendiFermo, true);
  /* Giro 2: da spente «Accendi e scarica Kali» è fermo e la frase dice dove accenderle (la riga vera di Impostazioni). */
  assert.equal(esito.spenta.stato, 'spenta');
  assert.equal(esito.spenta.accendiFermo, true);
  assert.match(esito.spenta.testo, /Security and privacy › Cyber features|Sicurezza e privacy › Funzioni cyber/u);
});

test('montaConsoleKali (B5 giro 2): spente per un collegamento, la Console dice il motivo; accese e non installata, «Accendi» è libero', async () => {
  const esito = await page.evaluate(async () => {
    const radice = document.getElementById('radice');
    let risposta = { acceso: false, motivo: 'collegamento' };
    const m = window.CK.montaConsoleKali(radice, { api: async () => risposta, doc: document, modello: 'Claude' });
    const leggi = () => ({ testo: radice.querySelector('[data-parte="non-disponibile"]')?.textContent ?? null,
      accendiFermo: radice.querySelector('[data-azione="installa"]')?.disabled === true });
    await m.ricarica();
    const collegata = leggi();
    risposta = { acceso: true, disponibile: true, mancano: [], installata: false };
    await m.ricarica();
    return { collegata, daInstallare: leggi() };
  });
  assert.match(esito.collegata.testo, /\.cyber folder is a link|cartella \.cyber è un collegamento/u);
  assert.equal(esito.collegata.accendiFermo, true);
  assert.deepEqual(esito.daInstallare, { testo: null, accendiFermo: false });
});
