/*
 * Console Kali montata nel Terminale (B5-UI giro 2, 16/12/2026), bozzetto B «una colonna» alla lettera:
 * la scheda «Kali» sta nella striscia del Terminale accanto alle shell; aprirla nasconde il corpo del terminale e mostra la console;
 * lo stato si chiede al server SOLO all'apertura (mai all'avvio). Le azioni del bozzetto fanno quello che il bozzetto mostra:
 * «Non ora» richiude, «Vedi ambito» mostra l'ambito, «+ Aggiungi un sito» aggiunge una riga, «Salva bozza» la ritrova,
 * «Esporta (firmato)» scarica il file firmato, «Usa la versione normale» copia la versione normale e chiude la carta.
 * Clic veri di Chrome senza finestra (headless). Con KALI_FOTO=<cartella> salva le foto degli stati montati.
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
let browser;
let page;

const PANNELLO = `<div class="talos-terminal"><div class="talos-terminal__tabs talos-schede" role="tablist"></div>
  <div class="talos-terminal__body" id="pannelloSchedaTerminale">shell viva</div><div class="talos-terminal__foot"></div></div>`;

test.before(async () => {
  const pacco = await build({
    stdin: { contents: "export { creaSchedeTerminale } from './src/components/terminale.js'; export { montaKaliNelTerminale } from './src/components/kali-nel-terminale.js';",
      resolveDir: FRONTEND, loader: 'js' },
    bundle: true, format: 'iife', globalName: 'KT', write: false, logLevel: 'silent' });
  const css = ['src/styles/tokens.css', 'src/styles/primitives.css', 'src/styles/console-kali.css'].map((p) => readFileSync(join(FRONTEND, p), 'utf8')).join('\n');
  browser = await chromium.launch({ channel: 'chrome', headless: true });
  page = await browser.newPage({ viewport: { width: 1100, height: 820 } });
  await page.setContent(`<!doctype html><html lang="it"><head><meta charset="utf-8"><style>${css}
    html,body{margin:0;background:var(--talos-background);color:var(--talos-text);font-family:var(--talos-font-ui)}</style></head><body><main id="radice"></main></body></html>`);
  await page.addScriptTag({ content: pacco.outputFiles[0].text });
});
test.after(async () => { await browser?.close(); });

/** Monta striscia + console con un server finto; `risposte[percorso]` è il `data` dell'envelope. */
async function monta(risposte) {
  await page.evaluate(({ html, risposte: r }) => {
    /* La pagina di prova ha un origine opaca (niente localStorage): un archivio finto con la stessa interfaccia. */
    const mappa = new Map();
    window.__archivio = { getItem: (k) => (mappa.has(k) ? mappa.get(k) : null), setItem: (k, v) => { mappa.set(k, String(v)); } };
    const radice = document.getElementById('radice');
    radice.innerHTML = html;
    const pane = radice.querySelector('.talos-terminal');
    window.__chiamate = [];
    window.__scaricati = [];
    window.__appunti = [];
    window.__r = r;
    const api = async (metodo, percorso, corpo) => {
      window.__chiamate.push(`${metodo} ${percorso}`);
      const v = window.__r[percorso];
      if (v === undefined) throw new Error(`non prevista: ${percorso}`);
      return typeof v === 'function' ? v(corpo) : v;
    };
    let ui = null;
    const kali = window.KT.montaKaliNelTerminale(pane, { api, modello: 'Claude (abbonamento)',
      scarica: (nome, testo) => window.__scaricati.push([nome, testo]), copia: (x) => window.__appunti.push(x), archivio: window.__archivio,
      cambiato: (aperta) => ui?.aggiorna({ kaliAttiva: aperta }) });
    ui = window.KT.creaSchedeTerminale(pane, { root: document.body, azioni: { apriKali: () => kali.apri(), seleziona: () => kali.chiudi() } });
    ui.aggiorna({ schede: [{ terminalId: 't1', shell: 'pwsh', stato: 'live', origine: 'standalone' }], attiva: 't1' });
    window.__kali = kali;
  }, { html: PANNELLO, risposte });
}
const chiamate = () => page.evaluate(() => window.__chiamate);
const foto = async (nome) => { if (FOTO) { mkdirSync(FOTO, { recursive: true }); await page.screenshot({ path: join(FOTO, `${nome}.png`), fullPage: true }); } };

const AMBITO = { nome: 'Negozio online', produzione: true, finestra: { da: '2026-12-16T08:00:00.000Z', a: '2026-12-21T17:00:00.000Z' },
  bersagli: [{ host: 'shop.esempio.it', classe: 'attaccabile' }, { host: 'blog.esempio.it', classe: 'solo-visita' }], porte: [443] };
const REGISTRO = { integra: true, totale: 1, keyId: 'k1', voci: [{ n: 1, ora: '14:02', chi: 'persona', comando: 'nmap -sT shop.esempio.it', esito: 'finito (0)' }] };

test('la scheda «Kali» sta nella striscia del Terminale; lo stato si chiede solo quando la persona la apre', async () => {
  await monta({ '/api/v1/cyber/kali/stato': { acceso: false } });
  const scheda = page.locator('[data-terminale-kali]');
  assert.equal(await scheda.count(), 1);
  assert.equal((await scheda.innerText()).trim(), 'Kali');
  assert.deepEqual(await chiamate(), [], 'all avvio nessuna domanda al server (e quindi nessun WSL)');
  assert.equal(await page.locator('.talos-kali').count(), 0);
  await scheda.click();
  await page.locator('.talos-kali[data-stato="spenta"]').waitFor();
  assert.deepEqual(await chiamate(), ['GET /api/v1/cyber/kali/stato']);
  assert.equal(await page.locator('#pannelloSchedaTerminale').isVisible(), false, 'il corpo della shell lascia il posto alla console');
  assert.equal(await scheda.getAttribute('aria-pressed'), 'true');
  const testo = await page.locator('.talos-kali').innerText();
  assert.match(testo, /Funzioni cyber: spente/u);
  assert.match(testo, /accendile in Impostazioni › Sicurezza e privacy › Funzioni cyber/u, 'spente: la scheda dice come accenderle');
  assert.equal(await page.locator('[data-azione="installa"]').isDisabled(), true);
  await foto('m1-spente');
  // «Non ora» (bozzetto s1): torna alla shell
  await page.getByRole('button', { name: 'Non ora' }).click();
  assert.equal(await page.locator('#pannelloSchedaTerminale').isVisible(), true);
  assert.equal(await page.locator('.talos-kali').isVisible(), false);
  assert.equal(await scheda.getAttribute('aria-pressed'), 'false');
});

test('senza apriKali la striscia non ha la scheda Kali (nessun bottone morto)', async () => {
  const n = await page.evaluate(() => {
    const d = document.createElement('div');
    d.innerHTML = '<div class="talos-terminal"><div class="talos-terminal__tabs talos-schede" role="tablist"></div></div>';
    const ui = window.KT.creaSchedeTerminale(d.firstChild, { root: document.body, azioni: {} });
    ui.aggiorna({ schede: [], attiva: null });
    return d.querySelectorAll('[data-terminale-kali]').length;
  });
  assert.equal(n, 0);
});

test('«Vedi ambito» mostra siti, porte e scadenza dell ambito firmato; un secondo clic lo richiude', async () => {
  await monta({ '/api/v1/cyber/kali/stato': { acceso: true, disponibile: true, installata: true, ambito: AMBITO },
    '/api/v1/cyber/kali/registro': REGISTRO, '/api/v1/cyber/kali/carte': [] });
  await page.locator('[data-terminale-kali]').click();
  await page.locator('.talos-kali[data-stato="ambito"]').waitFor();
  assert.equal(await page.locator('.talos-kali .tk-topbar [role="tab"]').count(), 0, 'montata: le schede sono quelle vere del Terminale, non copie morte');
  await page.getByRole('button', { name: 'Vedi ambito' }).click();
  const d = page.locator('[data-parte="ambito-dettagli"]');
  await d.waitFor();
  const testo = await d.innerText();
  for (const atteso of ['shop.esempio.it', 'blog.esempio.it', '443']) assert.ok(testo.includes(atteso), atteso);
  await foto('m2-vedi-ambito');
  await page.getByRole('button', { name: 'Nascondi ambito' }).click();
  assert.equal(await d.count(), 0);
});

test('«Esporta (firmato)» scarica il file firmato del server, con la chiave pubblica accanto', async () => {
  await monta({ '/api/v1/cyber/kali/stato': { acceso: true, disponibile: true, installata: true, ambito: null },
    '/api/v1/cyber/kali/registro': REGISTRO, '/api/v1/cyber/kali/carte': [],
    '/api/v1/cyber/kali/registro/esporta': { nome: 'talos-kali-registro-20261216-1402.jsonl', testo: '{"n":1,"firma":"abc"}\n', keyId: 'k1', chiavePubblica: 'PUB', integra: true } });
  await page.locator('[data-terminale-kali]').click();
  await page.locator('.talos-kali[data-stato="lab"]').waitFor();
  await page.locator('details.tk-registro-dettagli, .talos-kali details').first().evaluate((x) => { x.open = true; });
  await page.getByRole('button', { name: 'Esporta (firmato)' }).click();
  await page.waitForFunction(() => window.__scaricati.length === 2);
  const s = await page.evaluate(() => window.__scaricati);
  assert.deepEqual(s[0], ['talos-kali-registro-20261216-1402.jsonl', '{"n":1,"firma":"abc"}\n']);
  assert.equal(s[1][0], 'talos-kali-registro-20261216-1402.chiave-pubblica.txt');
  assert.match(s[1][1], /k1[\s\S]*PUB/u);
  assert.ok((await chiamate()).includes('GET /api/v1/cyber/kali/registro/esporta'));
});

test('Nuovo ambito: «+ Aggiungi un sito» aggiunge una riga da scrivere; «Salva bozza» la ritrova alla prossima apertura', async () => {
  await monta({ '/api/v1/cyber/kali/stato': { acceso: true, disponibile: true, installata: true, ambito: null },
    '/api/v1/cyber/kali/registro': REGISTRO, '/api/v1/cyber/kali/carte': [] });
  await page.locator('[data-terminale-kali]').click();
  await page.getByRole('button', { name: 'Crea un ambito' }).click();
  await page.locator('.talos-kali[data-stato="nuovoAmbito"]').waitFor();
  await page.locator('#tk-nome-ambito').fill('Negozio online');
  await page.getByRole('button', { name: '+ Aggiungi un sito' }).click();
  const campo = page.locator('[data-parte="sito-nuovo"]').last();
  await campo.waitFor();
  assert.equal(await page.locator('#tk-nome-ambito').inputValue(), 'Negozio online', 'aggiungere un sito non cancella il nome');
  await campo.fill('shop.esempio.it');
  await foto('m3-aggiungi-sito');
  await page.getByRole('button', { name: 'Salva bozza' }).click();
  await page.locator('[data-parte="bozza-salvata"]').waitFor();
  // la persona chiude e riapre: la bozza torna
  await page.evaluate(() => { window.__kali.chiudi(); });
  await page.locator('[data-terminale-kali]').click();
  await page.locator('.talos-kali[data-stato="lab"]').waitFor();
  await page.getByRole('button', { name: 'Crea un ambito' }).click();
  assert.equal(await page.locator('#tk-nome-ambito').inputValue(), 'Negozio online');
  assert.equal(await page.locator('[data-parte="sito-nuovo"]').last().inputValue(), 'shop.esempio.it');
});

test('Comando rifiutato: «Usa la versione normale» copia la versione normale e chiude la carta; «Ho capito» chiude la sua', async () => {
  await monta({ '/api/v1/cyber/kali/stato': { acceso: true, disponibile: true, installata: true, ambito: null },
    '/api/v1/cyber/kali/registro': REGISTRO, '/api/v1/cyber/kali/carte': [] });
  await page.locator('[data-terminale-kali]').click();
  await page.locator('.talos-kali[data-stato="lab"]').waitFor();
  await page.evaluate(() => window.__kali.mostraRifiuti([{ tipo: 'admin', comando: 'sudo nmap -sS shop.esempio.it', alternativa: 'nmap -sT shop.esempio.it', voce: 15 },
    { tipo: 'pacchetti', comando: 'masscan -p1-65535 203.0.113.0/24', voce: 16 }]));
  await page.locator('[data-rifiuto]').first().waitFor();
  await foto('m4-rifiuti');
  await page.getByRole('button', { name: 'Usa la versione normale' }).click();
  assert.deepEqual(await page.evaluate(() => window.__appunti), ['nmap -sT shop.esempio.it']);
  assert.equal(await page.locator('[data-rifiuto="admin"]').count(), 0);
  assert.match(await page.locator('.talos-kali').innerText(), /nmap -sT shop\.esempio\.it/u, 'la riga copiata si vede nel terminale');
  await page.getByRole('button', { name: 'Ho capito' }).click();
  assert.equal(await page.locator('[data-rifiuto]').count(), 0);
});

test('un clic da script su «Kali» o «Non ora» non fa nulla (solo clic veri)', async () => {
  await monta({ '/api/v1/cyber/kali/stato': { acceso: false } });
  await page.evaluate(() => document.querySelector('[data-terminale-kali]').click());
  await page.waitForTimeout(150);
  assert.deepEqual(await page.evaluate(() => window.__chiamate), [], 'un clic da script sulla scheda «Kali» non apre la console');
  assert.equal(await page.locator('[data-terminale-kali]').getAttribute('aria-pressed'), 'false');
  await page.locator('[data-terminale-kali]').click();
  await page.locator('.talos-kali[data-stato="spenta"]').waitFor();
  await page.evaluate(() => [...document.querySelectorAll('.talos-kali button')].find((b) => b.textContent === 'Non ora').click());
  assert.equal(await page.locator('.talos-kali').isVisible(), true);
});
