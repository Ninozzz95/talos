import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { test, expect } from '@playwright/test';

/*
 * Ricerca dentro la chat (decisione dell'owner del 12/11/2026 09:49, 0.2.7 corsia NUOVO, spenta di serie) — CURA 2, i casi della
 *   revisione avversaria del primo giro (`rev-ricerca-109/REVISIONE.md`), riscritti come prove della suite:
 *   · D-1: il punto in fondo a una risposta lunga (giro 30) e a una domanda lunga (giro 20) di giri SMONTATI deve stare in vista;
 *   · il seguito si spegne solo se lo scroll si muove davvero;
 *   · D-2: «Mostra i giri successivi (ne restano N)» conta i giri come l'Indice dei giri, non i turni;
 *   · D-3: le scritte dell'interfaccia dentro i turni («Copia» dei blocchi di codice) non entrano nella ricerca;
 *   · Esc chiude da qualunque punto della barra (Hermes `apps/desktop/src/lib/find-in-page.ts:66`, `:78-79`) e alla riapertura il testo
 *     cercato c'è ancora, selezionato;
 *   · i tre percorsi che nessuna prova guardava (mutanti D3, D6, D10 del revisore): il parcheggio fra le chat pronte dopo un salto,
 *     l'Indice dei giri dopo un salto (ogni giro una volta), e due salti seguiti dai «giri successivi» fino in fondo (REV-12).
 * Server finto come `trova-nella-chat.spec.mjs` (stesse forme del flusso del server), coi giri lunghi del revisore. Foto in
 *   TALOS_FOTO_DIR, se dato.
 */
const CONFINE = { type: 'CUSTOM', name: 'talos.fine-rigiocata', value: null };
const MODELLO = 'prova/modello-senza-catalogo';
const GIRI = 1000;
const T0 = Date.parse('2026-12-05T08:00:00.000Z');
const FOTO = process.env.TALOS_FOTO_DIR || null;
if (FOTO) mkdirSync(FOTO, { recursive: true });

const risposta = (n) => {
  const base = [`## Giro ${n}`, '', `Ho letto \`file-${n}.md\`: la voce comune di questo giro è la parola${n}x, scritta una volta sola.`, ''];
  if (n === 30 || n === 985) base.push(...Array.from({ length: 40 }, (_, i) => `Paragrafo ${i} di riempimento lungo, per fare una risposta alta come quelle vere.`), '', `agoinfondoallarisposta${n}`, '');
  if (n === 10) base.push('```js', 'const regexA = /.*/; // codiceunico', '```', '', '| col | val |', '|---|---|', '| cellaunica | 1 |', '');
  return base.join('\n');
};
const LUNGA_DOMANDA = `${'Una domanda lunghissima da comprimere nella bolla. '.repeat(120)} agoinfondoallabolla`;
const giro = (n) => [
  { type: 'RunStarted', threadId: 't', runId: `r-${n}`, input: { consegna: n === 20 ? LUNGA_DOMANDA : `Domanda ${n}: leggi il file`, ...(n > 1 ? { seguito: true } : {}) }, timestamp: T0 + n * 60_000 },
  { type: 'TextMessageStart', messageId: `b-${n}`, role: 'assistant' },
  { type: 'TextMessageContent', messageId: `b-${n}`, delta: risposta(n) },
  { type: 'TextMessageEnd', messageId: `b-${n}` },
  { type: 'RunFinished', threadId: 't', runId: `r-${n}`, outcome: { type: 'success' } },
];
/* con `id:` come il server: una chat ripresa dalle pronte chiede solo gli eventi dopo l'ultima sequenza vista (`?after=`) */
const flusso = (eventi, dopo = 0) => `retry: 3600000\n${[...eventi.filter((e) => (e._sequenza ?? 0) > dopo), CONFINE].map((e) => `${e._sequenza ? `id: ${e._sequenza}\n` : ''}data: ${JSON.stringify(e)}\n\n`).join('')}`;
const LUNGA = Array.from({ length: GIRI }, (_, i) => giro(i + 1)).flat().map((e, i) => ({ ...e, _sequenza: i + 1 }));
const CORTA = [
  { type: 'RunStarted', threadId: 'u', runId: 'u-1', input: { consegna: 'La chat corta' }, timestamp: T0 },
  { type: 'TextMessageStart', messageId: 'u-a', role: 'assistant' },
  { type: 'TextMessageContent', messageId: 'u-a', delta: 'Risposta della chat corta.' },
  { type: 'TextMessageEnd', messageId: 'u-a' },
  { type: 'RunFinished', threadId: 'u', runId: 'u-1', outcome: { type: 'success' } },
].map((e, i) => ({ ...e, _sequenza: i + 1 }));

test.describe.configure({ timeout: 165_000 });

async function prepara(page, { tema = 'light', lingua = 'it', elenco = false } = {}) {
  await page.setViewportSize({ width: 1920, height: 1080 });
  await page.emulateMedia({ colorScheme: tema, reducedMotion: 'reduce' });
  await page.addInitScript(({ colorMode, lingua: l }) => {
    localStorage.setItem('talos.harness.desktop.settings.v1', JSON.stringify({ version: 1, appearance: { colorMode, uiLanguage: l } }));
    localStorage.setItem('talos.labs.ricercaNellaChat', '1');
  }, { colorMode: tema, lingua });
  const errori = [];
  /* l'avviso del riquadro isolato (anteprime in un iframe senza allow-same-origin) c'era già prima della ricerca e non è suo */
  page.on('pageerror', (e) => { const m = String(e?.message || e); if (!/document is sandboxed/.test(m)) errori.push(m); });
  await page.route('**/api/v1/**', async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const p = url.pathname;
    const dopo = Number(url.searchParams.get('after') || 0);
    if (p === '/api/v1/sessions/casi-lunga/events') return route.fulfill({ contentType: 'text/event-stream', body: flusso(LUNGA, dopo) });
    if (p === '/api/v1/sessions/casi-corta/events') return route.fulfill({ contentType: 'text/event-stream', body: flusso(CORTA, dopo) });
    /* l'elenco del server conosce le due chat finte: la potatura delle pronte («una chat eliminata non resta pronta») le lascia stare,
       come in `b1-chat-pronte.spec.mjs` */
    if (elenco && p === '/api/v1/sessions' && req.method() === 'GET') {
      return route.fulfill({ json: { ok: true, data: { items: ['casi-lunga', 'casi-corta'].map((id) => ({ sessionId: id, nome: id, conclusa: true, interrotta: false, avviataAlle: '2026-12-05T08:00:00.000Z' })) }, meta: {} } });
    }
    if (req.method() !== 'GET') return route.abort();
    return route.continue();
  });
  await page.goto('/');
  await page.waitForFunction(() => window.__talosHarnessUiRuntime);
  await page.locator('#talosAvvio').waitFor({ state: 'detached', timeout: 10_000 });
  return errori;
}
async function vaiA(page, id, testo) {
  await page.evaluate(({ id: i, modello }) => { window.__talosHarnessUiRuntime.passaASessione(i, 'workspace', i, modello, { conclusa: true, modello }); }, { id, modello: MODELLO });
  await page.waitForFunction((i) => window.__talosHarnessUiRuntime.realSessionState.id === i && window.__talosHarnessUiRuntime.realSessionState.inRigiocata === false, id, { timeout: 120_000 });
  if (testo) await expect(page.locator('#conversation')).toContainText(testo, { timeout: 30_000 });
}
const barra = (page) => page.locator('[data-c="TrovaNellaChat"]');
const conto = (page) => barra(page).locator('[data-trova-conto]');
async function cerca(page, testo) {
  await barra(page).locator('input').fill(testo);
  await page.waitForTimeout(400);
  return (await conto(page).textContent()) || '';
}
/** Il punto corrente: testo, e se sta davvero nella vista dello scorrevole (e non sotto la barra della ricerca). */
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
  return { corrente: corrente.size, tutte: h?.get('talos-trova')?.size ?? 0, testo: range.toString(), inVista: r.top >= s.top && r.bottom <= s.bottom && r.height > 0 && !sottoLaBarra, top: Math.round(r.top), scrollTop: Math.round(sc.scrollTop) };
});
const numeriInPagina = (page) => page.evaluate(() => [...document.querySelectorAll('#conversation .talos-turn-spine__n')].map((n) => Number(n.textContent)));
const segue = (page) => page.evaluate(() => document.querySelector('#conversation').closest('.talos-conversation')?.dataset.segue ?? null);

for (const tema of ['light', 'dark']) {
  test(`TROVA-C-01 ${tema} — il punto in fondo a una risposta lunga di un giro smontato (30) sta in vista, e ci resta`, async ({ page }) => {
    await prepara(page, { tema });
    await vaiA(page, 'casi-lunga', 'parola1000x');
    await page.keyboard.press('Control+f');
    expect(await cerca(page, 'agoinfondoallarisposta30')).toBe('1 di 1');
    await page.waitForTimeout(600);
    const subito = await evidenza(page);
    await page.waitForTimeout(1200);
    const dopo = await evidenza(page);
    if (FOTO) await page.screenshot({ path: join(FOTO, `trova-risposta-lunga-30-${tema}.png`) });
    console.log(`[casi-01 ${tema}] subito=${JSON.stringify(subito)} dopo=${JSON.stringify(dopo)}`);
    expect(subito.testo).toBe('agoinfondoallarisposta30');
    expect(subito.inVista, 'il punto trovato è nella vista').toBe(true);
    expect(dopo.inVista, 'e ci resta dopo il disegno dei vicini').toBe(true);
    /* lo stesso su un giro montato (985) e sul secondo risultato di un ago che sta in due risposte lunghe */
    expect(await cerca(page, 'agoinfondoallarisposta985')).toBe('1 di 1');
    await page.waitForTimeout(400);
    expect((await evidenza(page)).inVista, 'giro 985, montato').toBe(true);
    /* impaginato per intero è solo il turno del risultato corrente: quello di prima torna come gli altri */
    expect(await page.locator('#conversation > .talos-turn[data-trova-corrente]').count(), 'un solo turno segnato').toBe(1);
    expect(await cerca(page, 'paragrafo 39 di')).toBe('2 di 2');
    await page.keyboard.press('Shift+F3');
    await expect(conto(page)).toHaveText('1 di 2');
    await page.waitForTimeout(600);
    expect((await evidenza(page)).inVista, 'il paragrafo 39 del giro 30, dopo un salto indietro').toBe(true);
  });
}

test('TROVA-C-02 — il punto in fondo a una domanda lunga (giro 20) sta in vista', async ({ page }) => {
  await prepara(page);
  await vaiA(page, 'casi-lunga', 'parola1000x');
  await page.keyboard.press('Control+f');
  expect(await cerca(page, 'agoinfondoallabolla')).toBe('1 di 1');
  await page.waitForTimeout(1000);
  const e = await evidenza(page);
  console.log(`[casi-02] ${JSON.stringify(e)}`);
  expect(e.testo).toBe('agoinfondoallabolla');
  expect(e.inVista).toBe(true);
});

test('TROVA-C-03 — un punto già in vista non muove niente e non spegne il seguito; un salto vero lo spegne', async ({ page }) => {
  await prepara(page);
  await vaiA(page, 'casi-lunga', 'parola1000x');
  expect(await segue(page)).toBe('si');
  await page.keyboard.press('Control+f');
  /* la barra ha la sua riga sopra la conversazione: lo scorrevole si accorcia e il seguito ripinna il fondo; si misura dopo */
  await expect(barra(page)).toBeVisible();
  await page.waitForTimeout(300);
  expect(await segue(page)).toBe('si');
  const prima = await page.evaluate(() => document.querySelector('#conversation').closest('.talos-conversation').scrollTop);
  expect(await cerca(page, 'parola1000x')).toBe('1 di 1');
  await page.waitForTimeout(300);
  const e = await evidenza(page);
  const dopo = await page.evaluate(() => document.querySelector('#conversation').closest('.talos-conversation').scrollTop);
  console.log(`[casi-03] prima=${prima} dopo=${dopo} segue=${await segue(page)} ${JSON.stringify(e)}`);
  expect(e.inVista).toBe(true);
  /* col seguito acceso il fondo si ripinna da solo di qualche pixel (il contatore che compare nella barra): il salto, invece, porterebbe
     il punto a un terzo della vista, centinaia di pixel più su (misurato: 9 px in una corsa su tre) */
  expect(Math.abs(dopo - prima), 'lo scroll resta dov\'era').toBeLessThanOrEqual(40);
  expect(await segue(page), 'il seguito resta acceso').toBe('si');
  expect(await cerca(page, 'parola300x')).toBe('1 di 1');
  await page.waitForTimeout(300);
  expect((await evidenza(page)).inVista).toBe(true);
  expect(await segue(page), 'il salto ha mosso lo scroll: il seguito si spegne').toBe('no');
});

for (const lingua of ['it', 'en']) {
  test(`TROVA-C-04 ${lingua} — «giri successivi» conta i giri come l'Indice dei giri, non i turni`, async ({ page }) => {
    await prepara(page, { lingua });
    await vaiA(page, 'casi-lunga', 'parola1000x');
    await page.keyboard.press('Control+f');
    expect(await cerca(page, 'parola30x')).toBe(lingua === 'it' ? '1 di 1' : '1 of 1');
    const salto = page.locator('#conversation [data-trova-salto]');
    await expect(salto).toBeVisible();
    const testo = (await salto.textContent()) || '';
    const n = Number(testo.match(/\d+/)?.[0]);
    /* sopra il bottone l'intorno del giro 30, sotto la coda montata: restano staccati i turni fra i due. I giri sono i numeri della
       spine dei turni di TALOS (l'Indice dei giri: «1000 giri · 1000 messaggi»), qui quelli con la parità dei turni di TALOS montati */
    const atteso = await page.evaluate(() => {
      const colonna = document.querySelector('#conversation');
      const b = colonna.querySelector(':scope > [data-trova-salto]');
      const prima = []; const dopo = []; let oltre = false;
      for (const f of colonna.children) {
        if (f === b) { oltre = true; continue; }
        for (const x of f.querySelectorAll('.talos-turn-spine__n')) (oltre ? dopo : prima).push(Number(x.textContent));
      }
      const pari = Number(colonna.querySelector('.talos-turn:not([data-turno="utente"]) .talos-turn-spine__n')?.textContent) % 2;
      let n = 0;
      for (let k = Math.max(...prima) + 1; k < Math.min(...dopo); k += 1) if (k % 2 === pari) n += 1;
      return n;
    });
    console.log(`[casi-04 ${lingua}] "${testo}" n=${n} atteso=${atteso}`);
    expect(testo).toContain(lingua === 'it' ? 'Mostra i giri successivi' : 'Show later turns');
    expect(n).toBe(atteso);
    expect(n).toBeLessThan(GIRI);
  });
}

test('TROVA-C-05 — le scritte dell\'interfaccia nei turni non si cercano; il testo del codice e della tabella sì', async ({ page }) => {
  const errori = await prepara(page);
  await vaiA(page, 'casi-lunga', 'parola1000x');
  await page.keyboard.press('Control+f');
  expect(await cerca(page, 'codiceunico')).toBe('1 di 1');
  await page.waitForTimeout(300);
  const e = await evidenza(page);
  expect(e.testo).toBe('codiceunico');
  expect(e.inVista).toBe(true);
  expect(await cerca(page, 'cellaunica')).toBe('1 di 1');
  /* «Copia» è il bottone della barra del blocco di codice del giro 10, che adesso è montato */
  await expect(page.locator('#conversation .code-block-copy').first()).toHaveText('Copia');
  const lingua = ((await page.locator('#conversation .code-block-lang').first().textContent()) || '').trim();
  expect(await cerca(page, 'copia'), 'il bottone «Copia» non è testo della chat').toBe('Nessun risultato');
  expect(lingua.length).toBeGreaterThan(0);
  expect(await cerca(page, `${lingua}`), `nemmeno l'etichetta della lingua «${lingua}»`).toBe('Nessun risultato');
  expect(errori).toEqual([]);
});

test('TROVA-C-06 — Esc chiude da un bottone della barra; alla riapertura il testo c\'è ancora, selezionato, e la ricerca è rifatta', async ({ page }) => {
  await prepara(page);
  await vaiA(page, 'casi-lunga', 'parola1000x');
  await page.keyboard.press('Control+f');
  expect(await cerca(page, 'parola100x')).toBe('1 di 1');
  await barra(page).locator('[data-trova="successivo"]').focus();
  await page.keyboard.press('Escape');
  await expect(barra(page)).toBeHidden();
  expect((await evidenza(page)).corrente).toBe(0);
  expect(await page.locator('#conversation [data-trova-corrente]').count(), 'chiusa la barra, nessun turno resta segnato').toBe(0);
  await page.keyboard.press('Control+f');
  await expect(barra(page)).toBeVisible();
  const campo = barra(page).locator('input');
  await expect(campo).toBeFocused();
  const sel = await campo.evaluate((i) => ({ valore: i.value, da: i.selectionStart, a: i.selectionEnd }));
  expect(sel).toEqual({ valore: 'parola100x', da: 0, a: 10 });
  await expect(conto(page)).toHaveText('1 di 1');
  /* un tasto sostituisce il testo selezionato */
  await page.keyboard.type('parola200x');
  await expect(conto(page)).toHaveText('1 di 1');
  expect(await campo.inputValue()).toBe('parola200x');
  /* Esc dal contatore (un punto della barra che non è il campo né un bottone) */
  await barra(page).locator('[data-trova-conto]').evaluate((c) => { c.tabIndex = -1; c.focus(); });
  await page.keyboard.press('Escape');
  await expect(barra(page)).toBeHidden();
});

test('TROVA-C-07 — dopo un salto l\'Indice dei giri ha ogni giro una volta sola', async ({ page }) => {
  await prepara(page);
  await vaiA(page, 'casi-lunga', 'parola1000x');
  const prima = await page.evaluate(() => window.__talosHarnessUiRuntime.numeriIndiceGiri());
  await page.keyboard.press('Control+f');
  expect(await cerca(page, 'parola300x')).toBe('1 di 1');
  const dopo = await page.evaluate(() => window.__talosHarnessUiRuntime.numeriIndiceGiri());
  console.log(`[casi-07] prima=${prima.length} dopo=${dopo.length} unici=${new Set(dopo).size}`);
  expect(prima.length).toBe(GIRI * 2);
  expect(dopo).toEqual(prima);
});

test('TROVA-C-08 — un salto, poi la chat parcheggiata fra le pronte e ripresa: la storia è intera, in ordine, senza il bottone del salto', async ({ page }) => {
  const errori = await prepara(page, { elenco: true });
  await vaiA(page, 'casi-lunga', 'parola1000x');
  await page.keyboard.press('Control+f');
  expect(await cerca(page, 'parola300x')).toBe('1 di 1');
  await expect(page.locator('#conversation [data-trova-salto]')).toHaveCount(1);
  await vaiA(page, 'casi-corta', 'Risposta della chat corta.');
  const pronte = await page.evaluate(() => window.__talosHarnessUiRuntime.chatPronte());
  console.log(`[casi-08] parcheggio=${JSON.stringify(pronte)}`);
  expect(pronte.ultimoEsito?.esito, 'la chat lunga è stata parcheggiata fra le pronte').toBe('pronta');
  expect(pronte.ids, 'e resta fra le pronte (l\'elenco del server la conosce)').toContain('casi-lunga');
  await vaiA(page, 'casi-lunga', 'parola1000x');
  expect((await page.evaluate(() => window.__talosHarnessUiRuntime.chatPronte())).ids, 'ripresa dalle pronte, senza rigiocata').not.toContain('casi-lunga');
  await expect(page.locator('#conversation [data-trova-salto]')).toHaveCount(0);
  const montati = await numeriInPagina(page);
  expect(montati, 'la colonna ripresa è contigua e finisce in fondo').toEqual(Array.from({ length: montati.length }, (_, i) => GIRI * 2 - montati.length + 1 + i));
  const numeri = await page.evaluate(() => window.__talosHarnessUiRuntime.numeriIndiceGiri());
  expect(numeri, 'ogni giro una volta, in ordine').toEqual(Array.from({ length: GIRI * 2 }, (_, i) => i + 1));
  /* la barra si riapre col testo di prima e lo ricerca (un salto nuovo); poi tutti i 1000 giri sono raggiungibili */
  await page.keyboard.press('Control+f');
  await expect(conto(page)).toHaveText('1 di 1');
  expect(await cerca(page, 'voce comune')).toBe('1000 di 1000');
  const dopo = await numeriInPagina(page);
  expect(dopo, 'in ordine, senza doppioni').toEqual([...new Set(dopo)].sort((a, b) => a - b));
  expect(errori).toEqual([]);
});

test('TROVA-C-10 — col mouse sul bottone «successivo» il salto a un giro smontato resta lì: il custode del fondo si fa da parte', async ({ page }) => {
  /* il primo risultato è in vista (nessuno scroll, il custode che segue l'altezza dopo la rigiocata è ancora acceso); il clic sul
     bottone è un pointerdown, che chiude l'intento del trova (A1): lo scroll del salto, senza il custode fermato, era «di layout» e il
     custode riportava al fondo */
  await prepara(page);
  await vaiA(page, 'casi-lunga', 'parola1000x');
  await page.keyboard.press('Control+f');
  expect(await cerca(page, 'voce comune')).toBe('1000 di 1000');
  await barra(page).locator('[data-trova="successivo"]').click();
  await expect(conto(page)).toHaveText('1 di 1000');
  await page.waitForTimeout(1200);
  const e = await evidenza(page);
  console.log(`[casi-10] ${JSON.stringify(e)}`);
  expect(e.testo).toBe('voce comune');
  expect(e.inVista, 'il giro 1, smontato, resta in vista dopo il clic').toBe(true);
  await expect(page.locator('#conversation')).toContainText('parola1x');
});

test('TROVA-C-09 — due salti, poi «giri successivi» fino in fondo: la chat torna contigua e in ordine (REV-12)', async ({ page }) => {
  await prepara(page);
  await vaiA(page, 'casi-lunga', 'parola1000x');
  await page.keyboard.press('Control+f');
  expect(await cerca(page, 'parola300x')).toBe('1 di 1');
  expect(await cerca(page, 'parola100x')).toBe('1 di 1');
  await barra(page).locator('input').press('Escape');
  const salto = page.locator('#conversation [data-trova-salto]');
  for (let i = 0; i < 600 && await salto.count(); i += 1) await salto.click();
  await expect(salto).toHaveCount(0);
  const n = await numeriInPagina(page);
  console.log(`[casi-09] montati=${n.length} primo=${n[0]} ultimo=${n.at(-1)}`);
  expect(n).toEqual(Array.from({ length: n.length }, (_, i) => n[0] + i));
  expect(n.at(-1)).toBe(GIRI * 2);
});
