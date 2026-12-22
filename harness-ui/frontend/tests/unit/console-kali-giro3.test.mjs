/*
 * TALOS Cyber B5-UI giro 3 (16/12/2026), lato pagina. Bozzetto approvato `kali-variante-B.html`, alla lettera:
 *   F2 il badge del modello e «Ferma tutto» stanno nella STRISCIA del Terminale (non in una barra della console);
 *   F3 le carte dei rifiuti (s5) arrivano dal server (GET kali/rifiuti); «Ho capito» non le fa tornare;
 *   F4 «Nuovo ambito» (s4): scritto un sito nuovo, la console chiede il codice di prova al server e lo mostra; il sito entra
 *      nell'ambito solo dopo «Controlla» trovato; in produzione serve il nome del sito scritto.
 * ATT_FRONTEND: la radice da provare (i mutanti girano su una COPIA). KALI_FOTO: cartella delle foto senza finestra.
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
      (window.__corpi ??= []).push([percorso, corpo]);
      const v = window.__r[percorso];
      if (v === undefined) throw new Error(`non prevista: ${percorso}`);
      return typeof v === 'function' ? v(corpo) : v;
    };
    let ui = null;
    const kali = window.KT.montaKaliNelTerminale(pane, { api, modello: 'Claude (abbonamento)',
      scarica: (nome, testo) => window.__scaricati.push([nome, testo]), copia: (x) => window.__appunti.push(x), archivio: window.__archivio,
      cambiato: (aperta, info) => ui?.aggiorna({ kaliAttiva: aperta, kaliModello: info?.modello }) });
    ui = window.KT.creaSchedeTerminale(pane, { root: document.body, azioni: { apriKali: () => kali.apri(), seleziona: () => kali.chiudi(), fermaKali: () => kali.fermaTutto?.() } });
    ui.aggiorna({ schede: [{ terminalId: 't1', shell: 'pwsh', stato: 'live', origine: 'standalone' }], attiva: 't1' });
    window.__kali = kali;
  }, { html: PANNELLO, risposte });
}
const chiamate = () => page.evaluate(() => window.__chiamate);
const foto = async (nome) => { if (FOTO) { mkdirSync(FOTO, { recursive: true }); await page.screenshot({ path: join(FOTO, `${nome}.png`), fullPage: true }); } };

const REGISTRO = { integra: true, totale: 1, keyId: 'k1', voci: [{ n: 1, ora: '14:02', chi: 'persona', comando: 'nmap -sT shop.esempio.it', esito: 'finito (0)' }] };
const AMBITO = { nome: 'Negozio online', produzione: true, finestra: { da: '2026-12-16T08:00:00.000Z', a: '2026-12-21T17:00:00.000Z' },
  bersagli: [{ host: 'shop.esempio.it', classe: 'attaccabile' }], porte: [443] };
const BASE = (extra = {}) => ({ '/api/v1/cyber/kali/stato': { acceso: true, disponibile: true, installata: true, ambito: AMBITO },
  '/api/v1/cyber/kali/registro': REGISTRO, '/api/v1/cyber/kali/carte': [], '/api/v1/cyber/kali/ferma': { fermate: 0 }, ...extra });
const RIFIUTI = [{ voce: 15, tipo: 'admin', comando: 'sudo nmap -sS shop.esempio.it', alternativa: 'nmap -sT shop.esempio.it', bersaglio: 'shop.esempio.it' },
  { voce: 16, tipo: 'pacchetti', comando: 'masscan -p1-65535 203.0.113.0/24', alternativa: null, bersaglio: '203.0.113.0/24' }];

test('F2 badge del modello e «Ferma tutto» nella striscia, non nella console; «Ferma tutto» chiama il server', async () => {
  await monta(BASE({ '/api/v1/cyber/kali/rifiuti': [] }));
  await page.locator('[data-terminale-kali]').click();
  await page.locator('.talos-kali[data-stato="ambito"]').waitFor();
  const striscia = page.locator('.talos-terminal__tabs');
  assert.equal(await striscia.locator('[data-azione="ferma-tutto"]').count(), 1, 'Ferma tutto nella striscia');
  assert.match(await striscia.innerText(), /Modello: Claude \(abbonamento\)/u);
  assert.equal(await page.locator('.talos-kali [data-azione="ferma-tutto"]').count(), 0, 'non ripetuto nella console');
  assert.doesNotMatch(await page.locator('.talos-kali').innerText(), /Modello:/u);
  await foto('g3-striscia-ambito');
  // come nel bozzetto: bottone rosso del design system (talos-button--danger), non un bottone senza stile
  assert.match(await striscia.locator('[data-azione="ferma-tutto"]').getAttribute('class'), /\btalos-button\b.*\btalos-button--danger\b/u);
  // un clic da script (non della persona) non ferma niente
  await page.evaluate(() => document.querySelector('.talos-terminal__tabs [data-azione="ferma-tutto"]').click());
  await page.evaluate(() => new Promise((r) => setTimeout(r, 50)));
  assert.equal((await chiamate()).includes('POST /api/v1/cyber/kali/ferma'), false, 'clic da script ignorato');
  await striscia.locator('[data-azione="ferma-tutto"]').click();
  await page.waitForFunction(() => window.__chiamate.includes('POST /api/v1/cyber/kali/ferma'));
  await page.evaluate(() => window.__kali.chiudi());
  assert.equal(await striscia.locator('[data-azione="ferma-tutto"]').count(), 0, 'chiusa Kali, la striscia torna quella delle shell');
});

test('F3 le carte dei rifiuti arrivano dal server; «Ho capito» non la fa tornare al giro dopo', async () => {
  await monta(BASE({ '/api/v1/cyber/kali/rifiuti': RIFIUTI }));
  await page.locator('[data-terminale-kali]').click();
  await page.locator('.talos-kali[data-stato="rifiuti"]').waitFor();
  assert.ok((await chiamate()).includes('GET /api/v1/cyber/kali/rifiuti'));
  assert.equal(await page.locator('[data-rifiuto]').count(), 2);
  assert.match(await page.locator('[data-rifiuto="admin"]').innerText(), /voce 15/u);
  await foto('g3-rifiuti');
  await page.getByRole('button', { name: 'Ho capito' }).click();
  assert.equal(await page.locator('[data-rifiuto="pacchetti"]').count(), 0);
  await page.evaluate(() => window.__kali.ricarica());
  assert.equal(await page.locator('[data-rifiuto="pacchetti"]').count(), 0, 'la carta chiusa non torna');
  assert.equal(await page.locator('[data-rifiuto="admin"]').count(), 1);
});

test('F4 nuovo ambito: la console chiede la prova del sito nuovo; il sito entra solo dopo «Controlla»; in produzione il nome scritto', async () => {
  await monta(BASE({ '/api/v1/cyber/kali/stato': { acceso: true, disponibile: true, installata: true, ambito: null }, '/api/v1/cyber/kali/rifiuti': [],
    '/api/v1/cyber/kali/ambito/prova': ({ dominio: 'blog.esempio.it', scadenza: '2026-12-23T10:00:00.000Z',
      txt: { nome: `_talos.blog.esempio.it`, valore: `talos-verify=blog.esempio.it/Qm7xL2pV9aT0kR4sN8wY1cE6hJ3uB5dF` },
      wellKnown: { url: `https://blog.esempio.it/.well-known/talos-Qm7.txt`, contenuto: `talos-verify=blog.esempio.it/Qm7` } }),
    '/api/v1/cyber/kali/ambito/controlla': ({ dominio: 'blog.esempio.it', provata: true, controllatoAlle: '2026-12-16T13:21:00.000Z' }),
    '/api/v1/cyber/kali/ambito': { nome: 'Negozio online' } }));
  await page.locator('[data-terminale-kali]').click();
  await page.getByRole('button', { name: 'Crea un ambito' }).click();
  await page.locator('#tk-nome-ambito').fill('Negozio online');
  await page.getByRole('button', { name: '+ Aggiungi un sito' }).click();
  await page.locator('[data-parte="sito-nuovo"]').last().fill('blog.esempio.it');
  await page.locator('[data-parte="sito-nuovo"]').last().press('Tab');
  await page.getByText('_talos.blog.esempio.it').waitFor();
  assert.ok((await chiamate()).includes('POST /api/v1/cyber/kali/ambito/prova'));
  assert.match(await page.locator('.talos-kali').innerText(), /Dimostra che blog\.esempio\.it è tuo/u);
  await foto('g3-nuovo-ambito');
  await page.locator('.tk-interruttore').click();
  assert.equal(await page.locator('[data-parte="produzione"]').isChecked(), true);
  const attiva = page.getByRole('button', { name: 'Firma e attiva l’ambito' });
  assert.equal(await attiva.isDisabled(), true, 'in produzione senza il nome scritto non si firma');
  await page.locator('[data-parte="conferma-nome"]').fill('blog.esempio.it');
  await page.locator('[data-azione="controlla"]').click();
  await page.locator('.tk-badge--ok').filter({ hasText: /\d\d:\d\d/u }).first().waitFor();
  await page.locator('[data-parte="conferma-nome"]').fill('blog.esempio.it');
  await attiva.click();
  await page.waitForFunction(() => (window.__corpi ?? []).some(([p]) => p === '/api/v1/cyber/kali/ambito'));
  const corpo = await page.evaluate(() => window.__corpi.find(([p]) => p === '/api/v1/cyber/kali/ambito')[1]);
  assert.deepEqual(await page.evaluate(() => window.__corpi.find(([p]) => p === '/api/v1/cyber/kali/ambito/prova')[1]), { dominio: 'blog.esempio.it' });
  assert.deepEqual(corpo.bersagli.map((b) => b.host), ['blog.esempio.it'], 'provato ⇒ entra');
  assert.equal(corpo.confermaNome, 'blog.esempio.it');
});

test('F5 scritto un sito, il clic diretto su «Salva bozza» non si perde e la prova chiesta resta a schermo', async () => {
  await monta(BASE({ '/api/v1/cyber/kali/stato': { acceso: true, disponibile: true, installata: true, ambito: null }, '/api/v1/cyber/kali/rifiuti': [],
    '/api/v1/cyber/kali/ambito/prova': ({ dominio: 'blog.esempio.it', scadenza: '2026-12-23T10:00:00.000Z',
      txt: { nome: '_talos.blog.esempio.it', valore: 'talos-verify=blog.esempio.it/F5' }, wellKnown: { url: 'https://blog.esempio.it/.well-known/talos-F5.txt', contenuto: 'talos-verify=F5' } }) }));
  await page.locator('[data-terminale-kali]').click();
  await page.getByRole('button', { name: 'Crea un ambito' }).click();
  await page.locator('#tk-nome-ambito').fill('Negozio online');
  await page.getByRole('button', { name: '+ Aggiungi un sito' }).click();
  await page.locator('[data-parte="sito-nuovo"]').last().fill('blog.esempio.it');
  // niente Tab: la persona clicca subito «Salva bozza» (il campo perde il fuoco proprio su quel clic)
  await page.getByRole('button', { name: 'Salva bozza' }).click();
  await page.locator('[data-parte="bozza-salvata"]').waitFor({ timeout: 3000 });
  await page.getByText('talos-verify=blog.esempio.it/F5').first().waitFor({ timeout: 3000 });
  await foto('g3-salva-bozza-con-prova');
  assert.ok((await chiamate()).includes('POST /api/v1/cyber/kali/ambito/prova'));
  assert.equal(await page.locator('#tk-nome-ambito').inputValue(), 'Negozio online');
  assert.equal(await page.locator('[data-parte="sito-nuovo"]').last().inputValue(), 'blog.esempio.it');
});
