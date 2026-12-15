import { mkdirSync } from 'node:fs';
import { createServer } from 'node:http';
import { join } from 'node:path';
import { test, expect } from '@playwright/test';

/*
 * Ricerca dentro la chat (decisione dell'owner del 12/11/2026 09:49, 0.2.7 corsia NUOVO, spenta di serie) — CURA 3, i casi della
 *   seconda revisione avversaria (`rev2-ricerca-109/REVISIONE.md`):
 *   · N-1: cercando mentre TALOS scrive, il ricontrollo dopo il primo fotogramma misurava un Range che lo streaming aveva rifatto
 *     (testo "", rettangolo 0,0): la vista saliva di ~390 px e il seguito si spegneva in 5 corse su 6. Qui 10 corse, 10 su 10; e
 *     mentre il turno cresce l'evidenza resta sull'ago e il contatore conta le occorrenze che arrivano;
 *   · N-2: il punto in fondo a una riga lunga di codice (giro 41) e nell'ultima cella di una tabella larga (giro 50) fuori vista DI LATO;
 *   · N-3: il punto dentro un blocco di codice compresso (giro 995): il blocco si riapre;
 *   · K03: i collegamenti a una conversazione e a un file restano cercabili; K06: dopo «Nessun risultato» nessun turno resta segnato;
 *   · K15: un turno di TALOS con due numeri della spine (un giro ripreso senza domanda nuova): il bottone conta i giri come l'Indice;
 *   · R2-06: finestra ristretta a 900×700 dopo il salto, il punto resta in vista; R2-10: riaperta col testo ricordato, la vista non si
 *     muove finché la persona non preme Invio.
 * Server finto come `trova-nella-chat-casi.spec.mjs`; lo streaming vero da un server SSE su una porta libera scelta dal sistema.
 *   Foto in TALOS_FOTO_DIR, se dato.
 */
const CONFINE = { type: 'CUSTOM', name: 'talos.fine-rigiocata', value: null };
const MODELLO = 'prova/modello-senza-catalogo';
const T0 = Date.parse('2026-12-05T08:00:00.000Z');
const FOTO = process.env.TALOS_FOTO_DIR || null;
if (FOTO) mkdirSync(FOTO, { recursive: true });

const codiceLungo = (n) => ['```js', ...Array.from({ length: 90 }, (_, i) => (i === 84 ? `const fine = 'agonelcodicelungo${n}';` : `const riga${i} = ${i}; // riempimento`)), '```'];
const rigaLunga = ['```txt', `abcdefghij${'_abcdefghij'.repeat(45)} agoinfondoallariga`, '```'];
const tabellaLarga = [
  `| ${Array.from({ length: 24 }, (_, i) => `colonna_${i}`).join(' | ')} |`,
  `|${Array.from({ length: 24 }, () => '---').join('|')}|`,
  `| ${Array.from({ length: 24 }, (_, i) => (i === 23 ? 'agocellalontana' : `cella_lunghissima_senza_spazi_numero_${i}`)).join(' | ')} |`,
];
const risposta = (n) => {
  const base = [`## Giro ${n}`, '', `Ho letto \`file-${n}.md\`: la voce comune di questo giro è la parola${n}x, scritta una volta sola.`, ''];
  if (n === 30) base.push(...Array.from({ length: 40 }, (_, i) => `Paragrafo ${i} di riempimento lungo, per fare una risposta alta come quelle vere.`), '', `agoinfondoallarisposta${n}`, '');
  if (n === 41) base.push(...rigaLunga, '');
  if (n === 50) base.push(...tabellaLarga, '');
  if (n === 60) base.push('Vedi [linkconversazioneunico](talos://conversazione/conv-60) e anche `src/linkfileunico.js:10-14` per il dettaglio.', '');
  if (n === 995) base.push(...codiceLungo(n), '');
  return base.join('\n');
};
/* `riprese`: i giri che ripartono SENZA domanda nuova (niente `seguito`), cioè un secondo numero della spine nello stesso turno di TALOS */
const giro = (n, riprese = () => false) => [
  { type: 'RunStarted', threadId: 't', runId: `r-${n}`, input: { consegna: `Domanda ${n}: leggi il file`, ...(n > 1 && !riprese(n) ? { seguito: true } : {}) }, timestamp: T0 + n * 60_000 },
  { type: 'TextMessageStart', messageId: `b-${n}`, role: 'assistant' },
  { type: 'TextMessageContent', messageId: `b-${n}`, delta: risposta(n) },
  { type: 'TextMessageEnd', messageId: `b-${n}` },
  { type: 'RunFinished', threadId: 't', runId: `r-${n}`, outcome: { type: 'success' } },
];
const conSequenza = (eventi) => eventi.map((e, i) => ({ ...e, _sequenza: i + 1 }));
const sse = (e) => `${e._sequenza ? `id: ${e._sequenza}\n` : ''}data: ${JSON.stringify(e)}\n\n`;
const flusso = (eventi, dopo = 0) => `retry: 3600000\n${[...eventi.filter((e) => (e._sequenza ?? 0) > dopo), CONFINE].map(sse).join('')}`;
const GIRI = 1000;
const LUNGA = conSequenza(Array.from({ length: GIRI }, (_, i) => giro(i + 1)).flat());
const GIRI_SPINE = 300;
const ripresa = (n) => n > 1 && n % 3 === 0;
const SPINE = conSequenza(Array.from({ length: GIRI_SPINE }, (_, i) => giro(i + 1, ripresa)).flat());
const VIVA_STORIA = conSequenza(Array.from({ length: 200 }, (_, i) => giro(i + 1)).flat());

/*
 * Il modello dei numeri della spine della chat SPINE: il primo giro e ogni seguito aprono il turno della persona (un numero) e quello
 *   di TALOS (il numero dopo); un giro ripreso aggiunge un numero al turno di TALOS di prima. Si controlla sui turni montati.
 */
function modelloSpine() {
  const turni = []; let n = 0;
  for (let g = 1; g <= GIRI_SPINE; g += 1) {
    if (ripresa(g)) { n += 1; turni.at(-1).numeri.push(n); continue; }
    n += 1; turni.push({ tipo: 'utente', numeri: [n] });
    n += 1; turni.push({ tipo: 'talos', numeri: [n] });
  }
  return turni;
}

test.describe.configure({ timeout: 165_000 });

/* lo streaming vero: la rotta della chat viva gira la richiesta a questo server, e la risposta cresce di una frase ogni 150 ms */
let server = null;
let portaSse = 0;
test.beforeAll(async () => {
  server = createServer((req, res) => {
    res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-cache' });
    res.write(`retry: 3600000\n${VIVA_STORIA.map(sse).join('')}${sse(CONFINE)}`);
    let seq = VIVA_STORIA.length;
    const vivo = (e) => { seq += 1; res.write(sse({ ...e, _sequenza: seq })); };
    vivo({ type: 'RunStarted', threadId: 't', runId: 'r-vivo', input: { consegna: 'Domanda viva: scrivi a lungo', seguito: true }, timestamp: T0 + 999 * 60_000 });
    vivo({ type: 'TextMessageStart', messageId: 'b-vivo', role: 'assistant' });
    let i = 0;
    const passo = setInterval(() => {
      if (res.destroyed) { clearInterval(passo); return; }
      if (i < 90) { vivo({ type: 'TextMessageContent', messageId: 'b-vivo', delta: `Frase viva ${i} con la vocestream dentro, e altro testo per farla crescere.\n\n` }); i += 1; return; }
      clearInterval(passo);
      vivo({ type: 'TextMessageEnd', messageId: 'b-vivo' });
      vivo({ type: 'RunFinished', threadId: 't', runId: 'r-vivo', outcome: { type: 'success' } });
      res.end();
    }, 150);
    req.on('close', () => clearInterval(passo));
  });
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
  portaSse = server.address().port;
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
  /* l'avviso del riquadro isolato (anteprime in un iframe senza allow-same-origin) c'era già prima della ricerca e non è suo */
  page.on('pageerror', (e) => { const m = String(e?.message || e); if (!/document is sandboxed/.test(m)) errori.push(m); });
  await page.route('**/api/v1/**', async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const p = url.pathname;
    const dopo = Number(url.searchParams.get('after') || 0);
    if (p === '/api/v1/sessions/cura3-lunga/events') return route.fulfill({ contentType: 'text/event-stream', body: flusso(LUNGA, dopo) });
    if (p === '/api/v1/sessions/cura3-spine/events') return route.fulfill({ contentType: 'text/event-stream', body: flusso(SPINE, dopo) });
    if (p === '/api/v1/sessions/cura3-viva/events') return route.continue({ url: `http://127.0.0.1:${portaSse}/ev` });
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
/* il punto corrente: in vista nello scorrevole (non sotto la barra), e dentro OGNI antenato che taglia (pre, tabella, blocco compresso) */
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
  for (let el = range.startContainer.parentElement; el && el !== sc; el = el.parentElement) {
    const cs = getComputedStyle(el);
    if (cs.overflowX !== 'visible' || cs.overflowY !== 'visible') {
      const e = el.getBoundingClientRect();
      const dentro = r.left >= e.left - 1 && r.right <= e.right + 1 && r.top >= e.top - 1 && r.bottom <= e.bottom + 1;
      if (!dentro) tagli.push(`${el.tagName.toLowerCase()}.${String(el.className).split(' ')[0]} punto=${Math.round(r.left)},${Math.round(r.top)} box=${Math.round(e.left)}-${Math.round(e.right)},${Math.round(e.top)}-${Math.round(e.bottom)}`);
    }
  }
  const dentroDi = (sel) => Boolean(range.startContainer.parentElement?.closest(sel));
  return {
    corrente: corrente.size, testo: range.toString(), tagli,
    inVista: r.top >= s.top && r.bottom <= s.bottom && r.height > 0 && !sottoLaBarra,
    top: Math.round(r.top), left: Math.round(r.left), scrollTop: Math.round(sc.scrollTop),
    inLinkConversazione: dentroDi('.talos-link-conversazione'), inLinkFile: dentroDi('.talos-link-file'),
  };
});
const scorrevole = (page) => page.evaluate(() => {
  const sc = document.querySelector('#conversation').closest('.talos-conversation');
  return { st: Math.round(sc.scrollTop), dalFondo: Math.round(sc.scrollHeight - sc.scrollTop - sc.clientHeight), segue: sc.dataset.segue ?? null };
});
const foto = async (page, nome) => { if (FOTO) await page.screenshot({ path: join(FOTO, `${nome}.png`) }); };

/* N-1, dieci volte (chiaro e scuro a turno): il punto più recente di «vocestream» è in fondo, già in vista; niente deve muoversi */
for (let k = 0; k < 10; k += 1) {
  const tema = k % 2 === 0 ? 'light' : 'dark';
  test(`TROVA-K-01.${k} ${tema} — cercare mentre TALOS scrive: il seguito resta acceso e lo scroll resta in fondo`, async ({ page }) => {
    const errori = await prepara(page, { tema });
    await vaiA(page, 'cura3-viva', 'parola200x', { conclusa: false });
    await expect(page.locator('#conversation')).toContainText(`Frase viva ${3 + (k % 6) * 4}`, { timeout: 30_000 });
    await page.keyboard.press('Control+f');
    await expect(barra(page)).toBeVisible();
    await page.waitForTimeout(300);
    const prima = await scorrevole(page);
    await barra(page).locator('input').fill('vocestream');
    await expect(conto(page)).toHaveText(/^\d+ di \d+$/);
    const totale = () => conto(page).textContent().then((s) => Number(String(s).match(/di (\d+)/)?.[1] ?? 0));
    const primoConto = await totale();
    await page.waitForTimeout(900);
    const dopo = await scorrevole(page);
    /* l'evidenza resta sul turno che cresce (si rilegge a ogni fotogramma in cui cambia), e il contatore conta ciò che arriva */
    await expect.poll(async () => (await evidenza(page)).testo, { timeout: 3000 }).toBe('vocestream');
    await expect.poll(totale, { timeout: 4000 }).toBeGreaterThan(primoConto);
    const fine = await scorrevole(page);
    if (k < 2) await foto(page, `trova-streaming-${tema}`);
    console.log(`[cura3-01.${k}] prima=${JSON.stringify(prima)} dopo=${JSON.stringify(dopo)} fine=${JSON.stringify(fine)} conto=${primoConto}→${await conto(page).textContent()}`);
    expect(prima.segue, 'prima della ricerca il seguito è acceso').toBe('si');
    expect(dopo.segue, 'il seguito resta acceso').toBe('si');
    expect(dopo.st, 'la vista non sale').toBeGreaterThanOrEqual(prima.st - 40);
    expect(dopo.dalFondo, 'e resta in fondo').toBeLessThanOrEqual(150);
    expect(fine.segue, 'anche dopo, mentre il turno cresce').toBe('si');
    expect(errori).toEqual([]);
  });
}

test('TROVA-K-02 — il punto in fondo a una riga lunga di codice (giro 41, smontato) è in vista anche di lato', async ({ page }) => {
  await prepara(page);
  await vaiA(page, 'cura3-lunga', 'parola1000x');
  await page.keyboard.press('Control+f');
  expect(await cerca(page, 'agoinfondoallariga')).toBe('1 di 1');
  await page.waitForTimeout(1000);
  const e = await evidenza(page);
  console.log(`[cura3-02] ${JSON.stringify(e)}`);
  expect(e.testo).toBe('agoinfondoallariga');
  expect(e.inVista, 'in vista in verticale').toBe(true);
  expect(e.tagli, 'nessun contenitore che scorre lo taglia').toEqual([]);
});

for (const tema of ['light', 'dark']) {
  test(`TROVA-K-03 ${tema} — il punto nell'ultima cella di una tabella larga (giro 50, smontato) è in vista anche di lato`, async ({ page }) => {
    await prepara(page, { tema });
    await vaiA(page, 'cura3-lunga', 'parola1000x');
    await page.keyboard.press('Control+f');
    expect(await cerca(page, 'agocellalontana')).toBe('1 di 1');
    await page.waitForTimeout(1000);
    const e = await evidenza(page);
    await foto(page, `trova-tabella-larga-50-${tema}`);
    console.log(`[cura3-03 ${tema}] ${JSON.stringify(e)}`);
    expect(e.testo).toBe('agocellalontana');
    expect(e.inVista, 'in vista in verticale').toBe(true);
    expect(e.tagli, 'la tabella non lo taglia').toEqual([]);
    /* tornando a un punto senza contenitori larghi la tabella resta dov'è: niente si rimette a zero da solo */
    expect(await cerca(page, 'parola50x')).toBe('1 di 1');
    await page.waitForTimeout(300);
    expect((await evidenza(page)).inVista).toBe(true);
  });
}

test('TROVA-K-04 — il punto dentro un blocco di codice compresso (giro 995): il blocco si riapre e il punto è in vista', async ({ page }) => {
  await prepara(page);
  await vaiA(page, 'cura3-lunga', 'parola1000x');
  const blocco = page.locator('#conversation .code-block').filter({ hasText: 'agonelcodicelungo995' });
  await blocco.scrollIntoViewIfNeeded();
  await blocco.locator('.code-block-more').click();
  await page.getByRole('menuitem', { name: 'Comprimi' }).click();
  await expect(blocco).toHaveClass(/code-block--compresso/);
  await page.keyboard.press('Control+f');
  expect(await cerca(page, 'agonelcodicelungo995')).toBe('1 di 1');
  await page.waitForTimeout(800);
  const e = await evidenza(page);
  const compresso = await blocco.evaluate((b) => b.classList.contains('code-block--compresso'));
  console.log(`[cura3-04] ${JSON.stringify(e)} compresso=${compresso}`);
  expect(compresso, 'il blocco si è riaperto').toBe(false);
  expect(e.inVista).toBe(true);
  expect(e.tagli, 'niente lo taglia').toEqual([]);
  await expect(barra(page).locator('input'), 'il fuoco resta nel campo della ricerca').toBeFocused();
});

test('TROVA-K-05 — i collegamenti a una conversazione e a un file restano cercabili (K03)', async ({ page }) => {
  const errori = await prepara(page);
  await vaiA(page, 'cura3-lunga', 'parola1000x');
  await page.keyboard.press('Control+f');
  expect(await cerca(page, 'linkconversazioneunico')).toBe('1 di 1');
  await page.waitForTimeout(400);
  const c = await evidenza(page);
  expect(c.testo).toBe('linkconversazioneunico');
  expect(c.inLinkConversazione, 'il punto sta nel bottone del collegamento alla conversazione').toBe(true);
  expect(c.inVista).toBe(true);
  expect(await cerca(page, 'linkfileunico')).toBe('1 di 1');
  await page.waitForTimeout(400);
  const f = await evidenza(page);
  console.log(`[cura3-05] conv=${JSON.stringify(c)} file=${JSON.stringify(f)}`);
  expect(f.testo).toBe('linkfileunico');
  expect(f.inLinkFile, 'il punto sta nel bottone del collegamento al file').toBe(true);
  expect(f.inVista).toBe(true);
  expect(errori).toEqual([]);
});

test('TROVA-K-06 — dopo «Nessun risultato» nessun turno resta segnato né evidenziato (K06)', async ({ page }) => {
  await prepara(page);
  await vaiA(page, 'cura3-lunga', 'parola1000x');
  await page.keyboard.press('Control+f');
  expect(await cerca(page, 'parola300x')).toBe('1 di 1');
  await expect(page.locator('#conversation [data-trova-corrente]')).toHaveCount(1);
  expect(await cerca(page, 'zzzquestononcenessuno')).toBe('Nessun risultato');
  await expect(page.locator('#conversation [data-trova-corrente]')).toHaveCount(0);
  expect((await evidenza(page)).corrente).toBe(0);
});

test('TROVA-K-10 — il turno corrente rifatto prima del fotogramma senza più l\'ago: niente si muove, il seguito resta (N-1)', async ({ page }) => {
  /* il caso estremo dello streaming: i nodi del punto trovato spariscono e il testo nuovo non lo contiene più. Il Range collassa
     (rettangolo 0,0) e non si può ricostruire: il ricontrollo dopo il primo fotogramma non deve misurarlo */
  await prepara(page);
  await vaiA(page, 'cura3-lunga', 'parola1000x');
  await page.keyboard.press('Control+f');
  await expect(barra(page)).toBeVisible();
  await page.waitForTimeout(300);
  const prima = await scorrevole(page);
  const subito = await page.evaluate(() => {
    const t = window.__talosHarnessUiRuntime.trovaNellaChat;
    const esito = t.cerca('parola1000x');
    const turno = document.querySelector('#conversation [data-trova-corrente]');
    const [range] = [...(CSS.highlights.get('talos-trova-corrente') || [])];
    const parte = range?.startContainer?.parentElement?.closest('p, li, div');
    if (parte) parte.textContent = 'Testo rifatto dallo streaming, senza più la parola cercata.';
    return { totale: esito.totale, turno: Boolean(turno), rifatto: Boolean(parte) };
  });
  await page.waitForTimeout(500);
  const dopo = await scorrevole(page);
  console.log(`[cura3-10] prima=${JSON.stringify(prima)} subito=${JSON.stringify(subito)} dopo=${JSON.stringify(dopo)}`);
  expect(subito).toEqual({ totale: 1, turno: true, rifatto: true });
  expect(Math.abs(dopo.st - prima.st), 'lo scroll resta dov\'era').toBeLessThanOrEqual(40);
  expect(dopo.segue, 'il seguito resta acceso').toBe(prima.segue);
});

test('TROVA-K-07 — turni di TALOS con due numeri della spine: «giri successivi» conta i giri come l\'Indice (K15)', async ({ page }) => {
  await prepara(page);
  await vaiA(page, 'cura3-spine', `parola${GIRI_SPINE}x`);
  const modello = modelloSpine();
  /* il modello si controlla sui turni montati prima del salto: tipo e numeri di ogni turno */
  const montati = await page.evaluate(() => [...document.querySelectorAll('#conversation > .talos-turn')].map((t) => ({ tipo: t.dataset.turno === 'utente' ? 'utente' : 'talos', numeri: [...t.querySelectorAll('.talos-turn-spine__n')].map((n) => Number(n.textContent)) })));
  expect(montati.length).toBeGreaterThan(4);
  expect(montati, 'i turni montati sono quelli del modello').toEqual(modello.slice(-montati.length));
  expect(montati.some((t) => t.tipo === 'talos' && t.numeri.length === 2), 'nella coda montata c\'è un turno di TALOS con due numeri').toBe(true);
  await page.keyboard.press('Control+f');
  expect(await cerca(page, 'parola30x')).toBe('1 di 1');
  const salto = page.locator('#conversation [data-trova-salto]');
  await expect(salto).toBeVisible();
  const testo = (await salto.textContent()) || '';
  const n = Number(testo.match(/\d+/)?.[0]);
  const confini = await page.evaluate(() => {
    const colonna = document.querySelector('#conversation');
    const b = colonna.querySelector(':scope > [data-trova-salto]');
    const prima = []; const dopo = []; let oltre = false;
    for (const f of colonna.children) {
      if (f === b) { oltre = true; continue; }
      for (const x of f.querySelectorAll('.talos-turn-spine__n')) (oltre ? dopo : prima).push(Number(x.textContent));
    }
    return { ultimoPrima: Math.max(...prima), primoDopo: Math.min(...dopo) };
  });
  const atteso = modello.filter((t) => t.tipo === 'talos').flatMap((t) => t.numeri).filter((x) => x > confini.ultimoPrima && x < confini.primoDopo).length;
  const turniInMezzo = modello.filter((t) => t.tipo === 'talos' && t.numeri[0] > confini.ultimoPrima && t.numeri[0] < confini.primoDopo).length;
  console.log(`[cura3-07] "${testo}" n=${n} atteso=${atteso} turniTalosInMezzo=${turniInMezzo} confini=${JSON.stringify(confini)}`);
  expect(n).toBe(atteso);
  expect(atteso, 'più giri che turni di TALOS: la prova distingue i due conti').toBeGreaterThan(turniInMezzo);
});

test('TROVA-K-08 — finestra ristretta dopo il salto (1280×720, poi 900×700): il punto resta in vista (R2-06)', async ({ page }) => {
  await prepara(page);
  await vaiA(page, 'cura3-lunga', 'parola1000x');
  await page.keyboard.press('Control+f');
  expect(await cerca(page, 'agoinfondoallarisposta30')).toBe('1 di 1');
  await page.waitForTimeout(1000);
  expect((await evidenza(page)).inVista).toBe(true);
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.waitForTimeout(1200);
  const piccola = await evidenza(page);
  await page.setViewportSize({ width: 900, height: 700 });
  await page.waitForTimeout(1200);
  const stretta = await evidenza(page);
  console.log(`[cura3-08] piccola=${JSON.stringify(piccola)} stretta=${JSON.stringify(stretta)}`);
  expect(piccola.inVista, '1280×720').toBe(true);
  expect(stretta.inVista, '900×700').toBe(true);
});

test('TROVA-K-09 — riaperta col testo ricordato, la vista resta in fondo finché la persona non preme Invio (R2-10)', async ({ page }) => {
  await prepara(page);
  await vaiA(page, 'cura3-lunga', 'parola1000x');
  await page.keyboard.press('Control+f');
  expect(await cerca(page, 'parola998x')).toBe('1 di 1');
  await page.keyboard.press('Escape');
  await expect(barra(page)).toBeHidden();
  await page.evaluate(() => { const sc = document.querySelector('#conversation').closest('.talos-conversation'); sc.scrollTop = sc.scrollHeight; });
  await page.waitForTimeout(500);
  const fondo = await scorrevole(page);
  await page.keyboard.press('Control+f');
  await expect(barra(page)).toBeVisible();
  await page.waitForTimeout(600);
  const riaperta = await scorrevole(page);
  await expect(conto(page), 'il testo ricordato è contato di nuovo').toHaveText('1 di 1');
  await page.keyboard.press('Enter');
  await page.waitForTimeout(600);
  const e = await evidenza(page);
  console.log(`[cura3-09] fondo=${JSON.stringify(fondo)} riaperta=${JSON.stringify(riaperta)} dopoInvio=${JSON.stringify(e)} conto=${await conto(page).textContent()}`);
  expect(fondo.dalFondo).toBeLessThanOrEqual(2);
  expect(riaperta.dalFondo, 'alla riapertura la vista non lascia il fondo (la riga della barra accorcia lo scorrevole)').toBeLessThanOrEqual(80);
  expect(e.testo, 'Invio porta al risultato contato').toBe('parola998x');
  expect(e.inVista).toBe(true);
  await expect(conto(page)).toHaveText('1 di 1');
  /* con molti risultati il primo Invio (e così F3) dopo la riapertura mostra il risultato contato, il più recente: non salta al dopo */
  expect(await cerca(page, 'voce comune')).toBe('1000 di 1000');
  await page.keyboard.press('Escape');
  await expect(barra(page)).toBeHidden();
  await page.keyboard.press('Control+f');
  await expect(conto(page)).toHaveText('1000 di 1000');
  await page.keyboard.press('F3');
  await expect(conto(page), 'F3 mostra il risultato contato').toHaveText('1000 di 1000');
  await page.waitForTimeout(400);
  expect((await evidenza(page)).inVista).toBe(true);
  await page.keyboard.press('F3');
  await expect(conto(page), 'il secondo F3 avanza, ripartendo dall\'altro capo').toHaveText('1 di 1000');
});
