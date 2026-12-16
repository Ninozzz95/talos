import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test, expect } from '@playwright/test';

/*
 * Decisione dell'owner del 12/11/2026 09:49 — LA RICERCA DENTRO LA CHAT, COME CODEX (0.2.7, corsia NUOVO, spenta di serie).
 *   Ctrl+F apre una barra che cerca su TUTTA la chat senza montarla (l'indice dei turni c'è già: i turni smontati sono nodi staccati in
 *   `registroTurniSmontati()`), salta al giro trovato e monta solo l'intorno; F3 al successivo, Maiusc+F3 al precedente.
 *   Forma: `desktop/in-corso/FORMA-RICERCA-NELLA-CHAT-027-2026-12-05.md`.
 * Fonti: Codex `codex-rs/tui/src/transcript_view/search.rs:1-6` (ricerca su tutto il trascritto, indipendente da ciò che è a schermo; chi
 *   accetta un risultato lo tiene leggibile); Hermes `apps/desktop/src/components/find-bar.tsx:300-370` (la barra in alto a destra: campo,
 *   contatore, precedente, successivo, chiudi) e `apps/desktop/electron/find-in-page.ts:57-72` (lì `findInPage` cerca solo il DOM montato:
 *   è il limite che qui non c'è).
 * Server finto per la storia (stesse forme del flusso del server, come `cambio-chat-rigiocata-lunga.spec.mjs`): 1000 giri, quindi 2000
 *   turni (la persona e TALOS). Ogni richiesta non-GET si ferma. Misure in TALOS_TROVA_MISURE, foto in TALOS_FOTO_DIR, se date.
 */
const CONFINE = { type: 'CUSTOM', name: 'talos.fine-rigiocata', value: null };
const MODELLO = 'prova/modello-senza-catalogo';
const GIRI = 1000;
const T0 = Date.parse('2026-12-05T08:00:00.000Z');
const MISURE = process.env.TALOS_TROVA_MISURE || null;
const FOTO = process.env.TALOS_FOTO_DIR || null;
if (FOTO) mkdirSync(FOTO, { recursive: true });

const risposta = (n) => [
  `## Giro ${n}`, '',
  `Ho letto \`file-${n}.md\`: la voce comune di questo giro è la parola${n}x, scritta una volta sola. ${'Un testo di riempimento per avere un giro della lunghezza di una risposta vera. '.repeat(3)}`, '',
  ...Array.from({ length: 3 }, (_, i) => `- punto ${i + 1} del giro ${n}: **${i * n}** righe controllate`),
].join('\n');
const giro = (n) => [
  { type: 'RunStarted', threadId: 't', runId: `r-${n}`, input: { consegna: `Domanda ${n}: leggi il file`, ...(n > 1 ? { seguito: true } : {}) }, timestamp: T0 + n * 60_000 },
  { type: 'TextMessageStart', messageId: `b-${n}`, role: 'assistant' },
  { type: 'TextMessageContent', messageId: `b-${n}`, delta: risposta(n) },
  { type: 'TextMessageEnd', messageId: `b-${n}` },
  { type: 'RunFinished', threadId: 't', runId: `r-${n}`, outcome: { type: 'success' } },
];
const flusso = (eventi) => `retry: 3600000\n${[...eventi, CONFINE].map((e) => `data: ${JSON.stringify(e)}\n\n`).join('')}`;
const LUNGA = Array.from({ length: GIRI }, (_, i) => giro(i + 1)).flat().map((e, i) => ({ ...e, _sequenza: i + 1 }));
const CORTA = [
  { type: 'RunStarted', threadId: 'u', runId: 'u-1', input: { consegna: 'La chat corta' }, timestamp: T0 },
  { type: 'TextMessageStart', messageId: 'u-a', role: 'assistant' },
  { type: 'TextMessageContent', messageId: 'u-a', delta: 'Risposta della chat corta.' },
  { type: 'TextMessageEnd', messageId: 'u-a' },
  { type: 'RunFinished', threadId: 'u', runId: 'u-1', outcome: { type: 'success' } },
].map((e, i) => ({ ...e, _sequenza: i + 1 }));

test.describe.configure({ timeout: 160_000 });

async function apri(page, { tema = 'light', accesa = true } = {}) {
  await page.setViewportSize({ width: 1920, height: 1080 });
  await page.emulateMedia({ colorScheme: tema, reducedMotion: 'reduce' });
  await page.addInitScript(({ colorMode, accesa: a }) => {
    localStorage.setItem('talos.harness.desktop.settings.v1', JSON.stringify({ version: 1, appearance: { colorMode, uiLanguage: 'it' } }));
    if (a) localStorage.setItem('talos.labs.ricercaNellaChat', '1');
    else localStorage.removeItem('talos.labs.ricercaNellaChat');
  }, { colorMode: tema, accesa });
  const contatore = { nonGet: 0 };
  await page.route('**/api/v1/**', async (route) => {
    const req = route.request();
    const p = new URL(req.url()).pathname;
    if (p === '/api/v1/sessions/trova-lunga/events') return route.fulfill({ contentType: 'text/event-stream', body: flusso(LUNGA) });
    if (p === '/api/v1/sessions/trova-corta/events') return route.fulfill({ contentType: 'text/event-stream', body: flusso(CORTA) });
    if (req.method() !== 'GET') { contatore.nonGet += 1; return route.abort(); }
    return route.continue();
  });
  await page.goto('/');
  await page.waitForFunction(() => window.__talosHarnessUiRuntime);
  await page.locator('#talosAvvio').waitFor({ state: 'detached', timeout: 10_000 });
  await page.evaluate((modello) => { window.__talosHarnessUiRuntime.passaASessione('trova-lunga', 'workspace', 'Chat lunga', modello, { conclusa: true, modello }); }, MODELLO);
  await page.waitForFunction(() => window.__talosHarnessUiRuntime.realSessionState.id === 'trova-lunga' && window.__talosHarnessUiRuntime.realSessionState.inRigiocata === false, null, { timeout: 120_000 });
  await expect(page.locator('#conversation')).toContainText('parola1000x');
  return contatore;
}

const turniMontati = (page) => page.evaluate(() => document.querySelectorAll('#conversation > .talos-turn').length);
const numeriInPagina = (page) => page.evaluate(() => [...document.querySelectorAll('#conversation .talos-turn-spine__n')].map((n) => Number(n.textContent)));
const evidenza = (page) => page.evaluate(() => {
  const h = globalThis.CSS?.highlights;
  const corrente = h?.get('talos-trova-corrente');
  const tutte = h?.get('talos-trova');
  if (!corrente || corrente.size === 0) return { corrente: 0, tutte: tutte?.size ?? 0 };
  const [range] = [...corrente];
  const r = range.getBoundingClientRect();
  const sc = document.querySelector('#conversation').closest('.talos-conversation');
  const s = sc.getBoundingClientRect();
  return { corrente: corrente.size, tutte: tutte?.size ?? 0, testo: range.toString(), inVista: r.top >= s.top && r.bottom <= s.bottom && r.height > 0 };
});

test('TROVA-01 — Ctrl+F cerca su tutta la chat da 1000 giri senza montarla, salta al giro 7 e monta solo l\'intorno', async ({ page }) => {
  const c = await apri(page);
  const prima = await turniMontati(page);
  expect(prima, 'la finestra della storia tiene pochi turni montati').toBeLessThan(200);
  expect(await page.locator('#conversation').textContent()).not.toContain('parola7x');
  await page.locator('#conversation').click({ position: { x: 5, y: 5 } });
  await page.keyboard.press('Control+f');
  const barra = page.locator('[data-c="TrovaNellaChat"]');
  await expect(barra).toBeVisible();
  const campo = barra.locator('input');
  await expect(campo).toBeFocused();
  await campo.pressSequentially('PAROLA7X');
  await expect(barra.locator('[data-trova-conto]')).toHaveText('1 di 1', { timeout: 5000 });
  await expect(page.locator('#conversation')).toContainText('parola7x');
  const dopo = await turniMontati(page);
  /* l'intorno (5 turni), più al più una pagina di «Mostra precedenti»: la chiede la spina quando la cima montata entra in vista
     (`collegaNavigazioneSpina`, BUG-24 D4), come per chiunque scorra in alto; mai la storia intera (2000) */
  expect(dopo - prima, 'si montano l\'intorno e al più una pagina').toBeLessThanOrEqual(60);
  expect(await page.evaluate(() => window.__talosHarnessUiRuntime.trovaNellaChat.stato().totale)).toBe(1);
  const e = await evidenza(page);
  expect(e.corrente, 'il punto trovato è evidenziato').toBe(1);
  expect(e.testo.toLowerCase()).toBe('parola7x');
  expect(e.inVista, 'il punto trovato è nella vista').toBe(true);
  const numeri = await numeriInPagina(page);
  expect(numeri, 'la colonna resta in ordine').toEqual([...numeri].sort((a, b) => a - b));
  const salto = page.locator('#conversation [data-trova-salto]');
  await expect(salto).toBeVisible();
  await expect(salto).toContainText('Mostra');
  expect(c.nonGet).toBe(0);
});

test('TROVA-02 — 1000 risultati: F3 e Maiusc+F3 girano dai capi, Invio nel campo avanza, il conto dice dove sei', async ({ page }) => {
  await apri(page, { tema: 'dark' });
  const prima = await turniMontati(page);
  await page.keyboard.press('Control+f');
  const barra = page.locator('[data-c="TrovaNellaChat"]');
  const conto = barra.locator('[data-trova-conto]');
  await barra.locator('input').fill('voce comune');
  await expect(conto).toHaveText('1000 di 1000', { timeout: 5000 });
  await page.keyboard.press('F3');
  await expect(conto).toHaveText('1 di 1000');
  await expect(page.locator('#conversation')).toContainText('parola1x');
  expect((await evidenza(page)).inVista).toBe(true);
  await page.keyboard.press('Shift+F3');
  await expect(conto).toHaveText('1000 di 1000');
  await page.keyboard.press('Shift+F3');
  await expect(conto).toHaveText('999 di 1000');
  await barra.locator('input').press('Enter');
  await expect(conto).toHaveText('1000 di 1000');
  await page.keyboard.press('Control+g');
  await expect(conto).toHaveText('1 di 1000');
  await barra.locator('[data-trova="successivo"]').click();
  await expect(conto).toHaveText('2 di 1000');
  expect(await turniMontati(page) - prima, 'tre salti non montano la storia').toBeLessThanOrEqual(60);
  await barra.locator('input').fill('nessunaparolacosi');
  await expect(conto).toHaveText('Nessun risultato');
  expect((await evidenza(page)).corrente).toBe(0);
});

test('TROVA-03 — Esc chiude e lascia la vista dove sta; «Mostra i giri successivi» riporta la chat contigua; un cambio di chat la pulisce', async ({ page }) => {
  await apri(page);
  await page.keyboard.press('Control+f');
  const barra = page.locator('[data-c="TrovaNellaChat"]');
  await barra.locator('input').fill('parola300x');
  await expect(barra.locator('[data-trova-conto]')).toHaveText('1 di 1');
  const montati = await turniMontati(page);
  await barra.locator('input').press('Escape');
  await expect(barra).toBeHidden();
  expect((await evidenza(page)).corrente, 'chiusa la barra, niente evidenza').toBe(0);
  await expect(page.locator('#conversation')).toContainText('parola300x');
  expect(await turniMontati(page)).toBe(montati);
  const salto = page.locator('#conversation [data-trova-salto]');
  for (let i = 0; i < 400 && await salto.count(); i += 1) await salto.click();
  await expect(salto).toHaveCount(0);
  const numeri = await numeriInPagina(page);
  expect(numeri, 'contigua e in ordine dopo l\'ultimo pezzo').toEqual(Array.from({ length: numeri.length }, (_, i) => numeri[0] + i));
  expect(numeri.at(-1)).toBe(GIRI * 2);
  // la chat cambia: niente del salto resta in giro
  await page.keyboard.press('Control+f');
  await barra.locator('input').fill('parola5x');
  await expect(barra.locator('[data-trova-conto]')).toHaveText('1 di 1');
  await page.evaluate((modello) => { window.__talosHarnessUiRuntime.passaASessione('trova-corta', 'workspace', 'Chat corta', modello, { conclusa: true, modello }); }, MODELLO);
  await page.waitForFunction(() => window.__talosHarnessUiRuntime.realSessionState.id === 'trova-corta' && window.__talosHarnessUiRuntime.realSessionState.inRigiocata === false);
  await expect(page.locator('#conversation')).toContainText('Risposta della chat corta.');
  await expect(page.locator('#conversation [data-trova-salto]')).toHaveCount(0);
  await expect(page.locator('#conversation')).not.toContainText('parola5x');
});

test('TROVA-04 — spenta di serie: Ctrl+F non apre niente di nostro e non rimonta niente', async ({ page }) => {
  await apri(page, { accesa: false });
  const prima = await turniMontati(page);
  await page.keyboard.press('Control+f');
  await page.keyboard.press('F3');
  await expect(page.locator('[data-c="TrovaNellaChat"]:visible')).toHaveCount(0);
  expect(await turniMontati(page)).toBe(prima);
});

test('TROVA-MISURA — chat da 1000 giri: il giro 7 portato in pagina, prima con «Mostra precedenti», dopo con la ricerca', async ({ page }) => {
  await apri(page);
  const misura = { giri: GIRI, turniMontatiAllInizio: await turniMontati(page) };
  // PRIMA: l'unica strada che c'era per vedere il giro 7 era rimontare la storia a pagine fino a lui
  misura.primaMs = await page.evaluate(async () => {
    const t0 = performance.now();
    for (let i = 0; i < 5000 && !document.querySelector('#conversation')?.textContent.includes('parola7x'); i += 1) {
      const b = document.querySelector('.talos-mostra-precedenti:not([hidden])');
      if (!b) break;
      b.click();
    }
    await new Promise((ok) => { requestAnimationFrame(() => ok()); });
    return Math.round(performance.now() - t0);
  });
  misura.turniMontatiPrima = await turniMontati(page);
  await page.reload();
  await page.waitForFunction(() => window.__talosHarnessUiRuntime);
  await page.locator('#talosAvvio').waitFor({ state: 'detached', timeout: 10_000 });
  await page.evaluate((modello) => { window.__talosHarnessUiRuntime.passaASessione('trova-lunga', 'workspace', 'Chat lunga', modello, { conclusa: true, modello }); }, MODELLO);
  await page.waitForFunction(() => window.__talosHarnessUiRuntime.realSessionState.inRigiocata === false && document.querySelector('#conversation')?.textContent.includes('parola1000x'), null, { timeout: 120_000 });
  // DOPO: la prima ricerca (indice + salto + evidenza) e un secondo salto, misurati nella pagina
  const dopo = await page.evaluate(async () => {
    const trova = window.__talosHarnessUiRuntime.trovaNellaChat;
    if (!trova) return null;
    trova.apri();
    const t0 = performance.now();
    const esito = trova.cerca('parola7x');
    const t1 = performance.now();
    await new Promise((ok) => { requestAnimationFrame(() => ok()); });
    const t2 = performance.now();
    const altra = trova.cerca('voce comune');
    const t3 = performance.now();
    trova.successivo();
    const t4 = performance.now();
    return { esito, primaRicercaMs: Math.round(t1 - t0), primaRicercaColFotogrammaMs: Math.round(t2 - t0), secondaRicercaMs: Math.round(t3 - t2), totale: altra?.totale, saltoMs: Math.round(t4 - t3) };
  });
  misura.dopo = dopo;
  misura.turniMontatiDopo = await turniMontati(page);
  console.log(`[trova] ${JSON.stringify(misura)}`);
  if (MISURE) writeFileSync(MISURE, JSON.stringify(misura, null, 2));
  expect(dopo, 'la ricerca c\'è').not.toBeNull();
  expect(dopo.esito.totale).toBe(1);
  expect(dopo.totale).toBe(GIRI);
  expect(dopo.primaRicercaMs, 'la prima ricerca su 1000 giri sta sotto i 400 ms').toBeLessThan(400);
  expect(misura.turniMontatiDopo - misura.turniMontatiAllInizio).toBeLessThanOrEqual(60);
});

for (const tema of ['light', 'dark']) {
  test(`TROVA-FOTO-${tema} — la barra aperta con un risultato evidenziato, 1920×1080`, async ({ page }) => {
    await apri(page, { tema });
    await page.keyboard.press('Control+f');
    const barra = page.locator('[data-c="TrovaNellaChat"]');
    await barra.locator('input').fill('parola42x');
    await expect(barra.locator('[data-trova-conto]')).toHaveText('1 di 1');
    await expect.poll(async () => (await evidenza(page)).inVista).toBe(true);
    await page.waitForTimeout(300);
    if (FOTO) await page.screenshot({ path: join(FOTO, `trova-nella-chat-${tema}.png`) });
    await barra.locator('input').fill('voce comune');
    await expect(barra.locator('[data-trova-conto]')).toHaveText('1000 di 1000');
    await page.waitForTimeout(300);
    if (FOTO) await page.screenshot({ path: join(FOTO, `trova-nella-chat-${tema}-1000.png`) });
  });
}
