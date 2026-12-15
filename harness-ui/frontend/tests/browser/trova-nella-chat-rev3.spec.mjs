import { mkdirSync } from 'node:fs';
import { createServer } from 'node:http';
import { join } from 'node:path';
import { test, expect } from '@playwright/test';

/*
 * Ricerca dentro la chat (0.2.7, riga 109, spenta di serie): i casi della TERZA revisione avversaria portati nel ramo
 *   (rev3-ricerca-109/spec/r3.spec.mjs, 05/12/2026), che coprivano due buchi delle prove del ramo e un difetto nuovo:
 *   · R3-06  blocco ricompresso dalla persona a barra aperta (punto alla riga 85), poi la finestra cambia misura: resta compresso;
 *   · R3-06b lo stesso col punto alla riga 15, vicino alla vista: il ridimensionamento lo riapriva (`suRidimensiona` →
 *            `programmaRicontrollo` → `portaInVista` → `svelaPunto`), contro la scelta della persona; uccide anche M11;
 *   · R3-06c il punto lontano (la persona ha scorso tre finestre più su): il ridimensionamento non la riporta indietro;
 *   · R3-08  durante lo streaming l evidenza corrente è il risultato che dice il contatore (uccide M03).
 * Lo streaming vero da un server SSE su una porta libera scelta dal sistema.
 */
const CONFINE = { type: 'CUSTOM', name: 'talos.fine-rigiocata', value: null };
const MODELLO = 'prova/modello-senza-catalogo';
const T0 = Date.parse('2026-12-05T08:00:00.000Z');
const FOTO = process.env.TALOS_FOTO_DIR || null;
if (FOTO) mkdirSync(FOTO, { recursive: true });
let PORTA_SSE = 0; // porta libera scelta dal sistema in beforeAll

const codiceLargoBasso = (n) => ['```js', ...Array.from({ length: 90 }, (_, i) => (i === 84 ? `const fine = '${'w'.repeat(400)}agorigalargabassa${n}';` : `const riga${i} = ${i}; // riempimento`)), '```'];
const tabella = (ago, pref = '') => [
  `${pref}| ${Array.from({ length: 24 }, (_, i) => `colonna_${i}`).join(' | ')} |`,
  `${pref}|${Array.from({ length: 24 }, () => '---').join('|')}|`,
  `${pref}| ${Array.from({ length: 24 }, (_, i) => (i === 23 ? ago : `cella_lunghissima_senza_spazi_numero_${i}`)).join(' | ')} |`,
];
const risposta = (n) => {
  const base = [`## Giro ${n}`, '', `Ho letto \`file-${n}.md\`: la voce comune di questo giro è la parola${n}x, scritta una volta sola.`, ''];
  if (n === 40) base.push(...codiceLargoBasso(n), '');
  if (n === 45) base.push(...tabella('agotabellacitazione', '> '), '');
  if (n === 47) base.push('- primo punto con una tabella dentro:', '', ...tabella('agotabellaelenco', '    '), '');
  if (n === 52) base.push(`Un token lungo ${'parolalunghissima'.repeat(40)}agoinlinelontano nel paragrafo.`, '');
  if (n === 54) base.push(`Codice in linea \`${'k'.repeat(400)}agocodiceinline\` nel paragrafo.`, '');
  if (n === 990) base.push(...codiceLargoBasso(n), '');
  if (n === 985) base.push('```js', ...Array.from({ length: 60 }, (_, i) => (i === 14 ? `const vicino = 'agoriga15compresso';` : `const riga${i} = ${i}; // riempimento`)), '```', '');
  return base.join('\n');
};
const consegna = (n) => (n === 56 ? `Domanda ${n}: ${'z'.repeat(500)}agonelladomanda` : `Domanda ${n}: leggi il file`);
const giro = (n) => [
  { type: 'RunStarted', threadId: 't', runId: `r-${n}`, input: { consegna: consegna(n), ...(n > 1 ? { seguito: true } : {}) }, timestamp: T0 + n * 60_000 },
  { type: 'TextMessageStart', messageId: `b-${n}`, role: 'assistant' },
  { type: 'TextMessageContent', messageId: `b-${n}`, delta: risposta(n) },
  { type: 'TextMessageEnd', messageId: `b-${n}` },
  { type: 'RunFinished', threadId: 't', runId: `r-${n}`, outcome: { type: 'success' } },
];
const conSequenza = (eventi) => eventi.map((e, i) => ({ ...e, _sequenza: i + 1 }));
const sse = (e) => `${e._sequenza ? `id: ${e._sequenza}\n` : ''}data: ${JSON.stringify(e)}\n\n`;
const flusso = (eventi, dopo = 0) => `retry: 3600000\n${[...eventi.filter((e) => (e._sequenza ?? 0) > dopo), CONFINE].map(sse).join('')}`;
const LUNGA = conSequenza(Array.from({ length: 1000 }, (_, i) => giro(i + 1)).flat());
const VIVA_STORIA = conSequenza(Array.from({ length: 200 }, (_, i) => giro(i + 1)).flat());
const FRASI = 90;

test.describe.configure({ timeout: 165_000 });

/* due streaming veri: /frasi (una frase ogni 150 ms, come l'autore) e /pezzi (4 lettere ogni 25 ms) */
let server = null;
test.beforeAll(async () => {
  server = createServer((req, res) => {
    res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-cache' });
    res.write(`retry: 3600000\n${VIVA_STORIA.map(sse).join('')}${sse(CONFINE)}`);
    let seq = VIVA_STORIA.length;
    const vivo = (e) => { seq += 1; res.write(sse({ ...e, _sequenza: seq })); };
    vivo({ type: 'RunStarted', threadId: 't', runId: 'r-vivo', input: { consegna: 'Domanda viva: scrivi a lungo', seguito: true }, timestamp: T0 + 999 * 60_000 });
    vivo({ type: 'TextMessageStart', messageId: 'b-vivo', role: 'assistant' });
    const pezzi = req.url.includes('pezzi');
    const testo = Array.from({ length: FRASI }, (_, i) => `Frase viva ${i} con la vocestream dentro, e altro testo per farla crescere.\n\n`);
    const unita = pezzi ? testo.join('').match(/[\s\S]{1,4}/g) : testo;
    let i = 0;
    const passo = setInterval(() => {
      if (res.destroyed) { clearInterval(passo); return; }
      if (i < unita.length) { vivo({ type: 'TextMessageContent', messageId: 'b-vivo', delta: unita[i] }); i += 1; return; }
      clearInterval(passo);
      vivo({ type: 'TextMessageEnd', messageId: 'b-vivo' });
      vivo({ type: 'RunFinished', threadId: 't', runId: 'r-vivo', outcome: { type: 'success' } });
      res.end();
    }, pezzi ? 25 : 150);
    req.on('close', () => clearInterval(passo));
  });
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
  PORTA_SSE = server.address().port;
});
test.afterAll(async () => { await new Promise((ok) => server?.close(() => ok())); server = null; });

async function prepara(page, { tema = 'light', larghezza = 1920, altezza = 1080 } = {}) {
  await page.setViewportSize({ width: larghezza, height: altezza });
  await page.emulateMedia({ colorScheme: tema, reducedMotion: 'reduce' });
  await page.addInitScript(({ colorMode }) => {
    localStorage.setItem('talos.harness.desktop.settings.v1', JSON.stringify({ version: 1, appearance: { colorMode, uiLanguage: 'it' } }));
    localStorage.setItem('talos.labs.ricercaNellaChat', '1');
  }, { colorMode: tema });
  const errori = [];
  page.on('pageerror', (e) => { const m = String(e?.message || e); if (!/document is sandboxed/.test(m)) errori.push(m); });
  await page.route('**/api/v1/**', async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const p = url.pathname;
    const dopo = Number(url.searchParams.get('after') || 0);
    if (p === '/api/v1/sessions/r3-lunga/events') return route.fulfill({ contentType: 'text/event-stream', body: flusso(LUNGA, dopo) });
    if (p === '/api/v1/sessions/r3-frasi/events') return route.continue({ url: `http://127.0.0.1:${PORTA_SSE}/frasi` });
    if (p === '/api/v1/sessions/r3-pezzi/events') return route.continue({ url: `http://127.0.0.1:${PORTA_SSE}/pezzi` });
    if (req.method() !== 'GET') return route.abort();
    return route.continue();
  });
  await page.goto('/');
  await page.waitForFunction(() => window.__talosHarnessUiRuntime);
  await page.locator('#talosAvvio').waitFor({ state: 'detached', timeout: 10_000 });
  return errori;
}
async function vaiA(page, id, testo, { conclusa = true } = {}) {
  await page.evaluate(({ id: i, modello, c }) => { window.__talosHarnessUiRuntime.passaASessione(i, 'workspace', i, modello, { conclusa: c, modello }); }, { id, modello: MODELLO, c: conclusa });
  await page.waitForFunction((i) => window.__talosHarnessUiRuntime.realSessionState.id === i && window.__talosHarnessUiRuntime.realSessionState.inRigiocata === false, id, { timeout: 140_000 });
  if (testo) await expect(page.locator('#conversation')).toContainText(testo, { timeout: 30_000 });
}
const barra = (page) => page.locator('[data-c="TrovaNellaChat"]');
const conto = (page) => barra(page).locator('[data-trova-conto]');
async function cerca(page, testo) {
  await barra(page).locator('input').fill(testo);
  await page.waitForTimeout(400);
  return (await conto(page).textContent()) || '';
}
/* il punto corrente: in vista nello scorrevole in verticale E in orizzontale, dentro ogni antenato che taglia */
const evidenza = (page) => page.evaluate(() => {
  const h = globalThis.CSS?.highlights;
  const corrente = h?.get('talos-trova-corrente');
  if (!corrente || corrente.size === 0) return { corrente: 0, tutte: h?.get('talos-trova')?.size ?? 0 };
  const [range] = [...corrente];
  const r = range.getBoundingClientRect();
  const sc = document.querySelector('#conversation').closest('.talos-conversation');
  const s = sc.getBoundingClientRect();
  const b = document.querySelector('[data-c="TrovaNellaChat"]:not([hidden])')?.getBoundingClientRect() ?? null;
  const sottoLaBarra = Boolean(b && r.top < b.bottom && r.bottom > b.top && r.left < b.right && r.right > b.left);
  const tagli = [];
  const catena = [];
  for (let el = range.startContainer.parentElement; el && el !== sc; el = el.parentElement) {
    const cs = getComputedStyle(el);
    if (cs.overflowX !== 'visible' || cs.overflowY !== 'visible') {
      const e = el.getBoundingClientRect();
      catena.push(`${el.tagName.toLowerCase()}.${String(el.className).split(' ')[0]}(${cs.overflowX}/${cs.overflowY} sl=${Math.round(el.scrollLeft)} st=${Math.round(el.scrollTop)})`);
      const dentro = r.left >= e.left - 1 && r.right <= e.right + 1 && r.top >= e.top - 1 && r.bottom <= e.bottom + 1;
      if (!dentro) tagli.push(`${el.tagName.toLowerCase()}.${String(el.className).split(' ')[0]} punto=${Math.round(r.left)},${Math.round(r.top)} box=${Math.round(e.left)}-${Math.round(e.right)},${Math.round(e.top)}-${Math.round(e.bottom)}`);
    }
  }
  return {
    corrente: corrente.size, tutte: h.get('talos-trova')?.size ?? 0, testo: range.toString(), tagli, catena,
    inVista: r.top >= s.top && r.bottom <= s.bottom && r.height > 0 && !sottoLaBarra,
    diLato: r.left >= s.left && r.right <= s.right && r.width > 0,
    top: Math.round(r.top), left: Math.round(r.left), scrollTop: Math.round(sc.scrollTop),
  };
});
const scorrevole = (page) => page.evaluate(() => {
  const sc = document.querySelector('#conversation').closest('.talos-conversation');
  return { st: Math.round(sc.scrollTop), dalFondo: Math.round(sc.scrollHeight - sc.scrollTop - sc.clientHeight), segue: sc.dataset.segue ?? null };
});
/* ogni elemento FUORI dallo scorrevole della chat che ha scrollTop/scrollLeft diverso da zero (e la pagina) */
const scrollFuori = (page) => page.evaluate(() => {
  const sc = document.querySelector('#conversation').closest('.talos-conversation');
  const fuori = [];
  const se = document.scrollingElement;
  if (se && (se.scrollTop || se.scrollLeft)) fuori.push(`pagina ${se.scrollLeft},${se.scrollTop}`);
  for (const el of document.querySelectorAll('body *')) {
    if (el === sc || sc.contains(el)) continue;
    if (el.scrollTop || el.scrollLeft) fuori.push(`${el.tagName.toLowerCase()}#${el.id}.${String(el.className).split(' ')[0]} ${Math.round(el.scrollLeft)},${Math.round(el.scrollTop)}`);
  }
  return fuori;
});
const foto = async (page, nome) => { if (FOTO) await page.screenshot({ path: join(FOTO, `${nome}.png`) }); };
const totaleDi = async (page) => Number(String(await conto(page).textContent()).match(/di (\d+)/)?.[1] ?? 0);
const ordinaleDi = async (page) => Number(String(await conto(page).textContent()).match(/^(\d+) di/)?.[1] ?? 0);

const MISURE = [[1920, 1080], [1280, 720], [900, 700]];
test('R3-06 — la persona ricomprime il blocco a barra aperta, poi la finestra cambia misura: il blocco resta compresso', async ({ page }) => {
  await prepara(page);
  await vaiA(page, 'r3-lunga', 'parola1000x');
  const blocco = page.locator('#conversation .code-block').filter({ hasText: 'agorigalargabassa990' });
  await blocco.scrollIntoViewIfNeeded();
  await blocco.locator('.code-block-more').click();
  await page.getByRole('menuitem', { name: 'Comprimi' }).click();
  await expect(blocco).toHaveClass(/code-block--compresso/);
  await page.keyboard.press('Control+f');
  expect(await cerca(page, 'agorigalargabassa990')).toBe('1 di 1');
  await page.waitForTimeout(800);
  await expect(blocco).not.toHaveClass(/code-block--compresso/);
  /* la persona lo richiude a mano, la barra resta aperta */
  await blocco.locator('.code-block-more').click();
  await page.getByRole('menuitem', { name: 'Comprimi' }).click();
  await expect(blocco).toHaveClass(/code-block--compresso/);
  const st0 = await scorrevole(page);
  await page.setViewportSize({ width: 1900, height: 1060 });
  await page.waitForTimeout(800);
  const compresso = await blocco.evaluate((b) => b.classList.contains('code-block--compresso'));
  const st1 = await scorrevole(page);
  console.log(`[r3-06] compressoDopoRidimensiona=${compresso} prima=${JSON.stringify(st0)} dopo=${JSON.stringify(st1)}`);
  expect(compresso, 'la scelta della persona (compresso) resta dopo un ridimensionamento').toBe(true);
});


test('R3-06b — punto alla riga 15 di un blocco compresso: la persona lo ricomprime a barra aperta, poi la finestra cambia misura', async ({ page }) => {
  await prepara(page);
  await vaiA(page, 'r3-lunga', 'parola1000x');
  const blocco = page.locator('#conversation .code-block').filter({ hasText: 'agoriga15compresso' });
  await blocco.scrollIntoViewIfNeeded();
  await blocco.locator('.code-block-more').click();
  await page.getByRole('menuitem', { name: 'Comprimi' }).click();
  await expect(blocco).toHaveClass(/code-block--compresso/);
  await page.keyboard.press('Control+f');
  expect(await cerca(page, 'agoriga15compresso')).toBe('1 di 1');
  await page.waitForTimeout(800);
  await expect(blocco).not.toHaveClass(/code-block--compresso/);
  await blocco.locator('.code-block-more').click();
  await page.getByRole('menuitem', { name: 'Comprimi' }).click();
  await expect(blocco).toHaveClass(/code-block--compresso/);
  await page.waitForTimeout(300);
  const st0 = await scorrevole(page);
  const e0 = await evidenza(page);
  await page.setViewportSize({ width: 1900, height: 1060 });
  await page.waitForTimeout(800);
  const compresso = await blocco.evaluate((b) => b.classList.contains('code-block--compresso'));
  const st1 = await scorrevole(page);
  console.log(`[r3-06b] compressoDopoRidimensiona=${compresso} e0=${JSON.stringify({ t: e0.testo, top: e0.top })} prima=${JSON.stringify(st0)} dopo=${JSON.stringify(st1)}`);
  expect(compresso, 'la scelta della persona (compresso) resta dopo un ridimensionamento').toBe(true);
});


test('R3-06c — dopo il salto la persona scorre lontano (tre finestre più su), poi la finestra cambia misura: la vista resta dove l ha messa lei', async ({ page }) => {
  await prepara(page);
  await vaiA(page, 'r3-lunga', 'parola1000x');
  await page.keyboard.press('Control+f');
  expect(await cerca(page, 'agorigalargabassa990')).toBe('1 di 1');
  await page.waitForTimeout(800);
  const alta = await page.evaluate(() => {
    const sc = document.querySelector('#conversation').closest('.talos-conversation');
    sc.scrollTop = Math.max(0, sc.scrollTop - 3 * sc.clientHeight);
    return sc.clientHeight;
  });
  await page.waitForTimeout(500);
  const st0 = await scorrevole(page);
  await page.setViewportSize({ width: 1900, height: 1060 });
  await page.waitForTimeout(800);
  const st1 = await scorrevole(page);
  console.log(`[r3-06c] prima=${JSON.stringify(st0)} dopo=${JSON.stringify(st1)} alta=${alta}`);
  expect(Math.abs(st1.st - st0.st), 'il ridimensionamento non riporta la vista al punto lontano').toBeLessThan(alta / 2);
});

test('R3-08 — durante lo streaming l\'evidenza corrente è il risultato che dice il contatore («n di N» = la frase n-1)', async ({ page }) => {
  const errori = await prepara(page);
  await vaiA(page, 'r3-frasi', 'parola200x', { conclusa: false });
  await expect(page.locator('#conversation')).toContainText('Frase viva 6', { timeout: 30_000 });
  await page.keyboard.press('Control+f');
  await barra(page).locator('input').fill('vocestream');
  await expect(conto(page)).toHaveText(/^\d+ di \d+$/);
  const campioni = [];
  for (let i = 0; i < 8; i += 1) {
    await page.waitForTimeout(350);
    campioni.push(await page.evaluate(() => {
      const [range] = [...(CSS.highlights.get('talos-trova-corrente') || [])];
      const p = range?.startContainer?.parentElement?.closest('p');
      return { conto: document.querySelector('[data-trova-conto]')?.textContent, frase: p?.textContent.match(/^Frase viva (\d+) /)?.[1] ?? null, testo: range?.toString() ?? null };
    }));
  }
  console.log(`[r3-08] ${JSON.stringify(campioni)}`);
  for (const c of campioni.filter((x) => x.testo === 'vocestream')) expect(Number(c.frase) + 1, `contatore ${c.conto}`).toBe(Number(c.conto.match(/^(\d+)/)[1]));
  expect(campioni.filter((x) => x.testo === 'vocestream').length, 'evidenza valida nella maggior parte dei campioni').toBeGreaterThanOrEqual(6);
  expect(errori).toEqual([]);
});
