import { expect, test } from '@playwright/test';

import { CONFINE, attendiFineStoria, flussoConConfine } from './aiuto-confine.mjs';
import { CHIAVE_IMPOSTAZIONI, NOTA_IMPOSTAZIONI, manda, pillola, runtime } from './aiuto-p2c-025.mjs';

/*
 * Riga 43 (decisione 417, nota 11u del Tester), rifatta nella 0.2.6 dopo il revert 0a7ca3b59 della 0.2.5:
 *  (a) un RunStarted di un'ALTRA sessione (la storia ereditata del padre) non sposta la pillola del modello, anche con la bolla in attesa.
 *      La bolla in attesa si consuma come sulla base: le frecce «2 / 2» di RAMI-B1/B2 dipendono da quel percorso (il revert lo misurò).
 *  (b) «Riprova» applica le impostazioni del ramo date dal server prima del giro, e dopo l'attesa controlla la generazione: una chat
 *      aperta nel frattempo resta quella aperta (la corsa trovata dal revisore il 22/11).
 */

const A = 'p2c-rami-A'; const B = 'p2c-rami-B'; const C = 'p2c-rami-C';
const M_A = 'z-ai/glm-5.3-flash'; const M_B = 'qwen/qwen3.8-flash';
const giro = (runId, consegna, seq, modello, { seguito = seq > 1 } = {}) => [
  { type: 'RunStarted', runId, _sequenza: seq, input: { consegna, seguito }, contesto: { cartella: 'C:\\progetti\\AVM', modello } },
  { type: 'TextMessageStart', messageId: `m-${runId}`, _sequenza: seq + 1 },
  { type: 'TextMessageContent', messageId: `m-${runId}`, delta: `Risposta a «${consegna}».`, _sequenza: seq + 2 },
  { type: 'TextMessageEnd', messageId: `m-${runId}`, _sequenza: seq + 3 },
  { type: 'RunFinished', runId, _sequenza: seq + 4 },
];
const ok = (route, data) => route.fulfill({ status: 200, contentType: 'application/json', json: { ok: true, data } });

async function bancoRami(page, { conRamo = false, trattieniStoriaDiA = false, tema = 'light' } = {}) {
  const viste = { fork: [], resume: [], exportDiA: 0, elenchiDopoIlFork: 0 };
  let rilascia = () => {};
  const cancello = new Promise((r) => { rilascia = r; });
  let rilasciaElenco = () => {};
  const cancelloElenco = new Promise((r) => { rilasciaElenco = r; });
  const trattieni = { elenco: false };
  const storiaDiA = [...giro('r1', 'domanda 1', 1, M_A), ...giro('r2', 'domanda 2', 10, M_A), ...giro('r3', 'domanda 3', 20, M_A)];
  const rigaB = { sessionId: B, taskId: B, nome: 'Rami', conclusa: true, modello: M_B, avviataAlle: '2026-11-22T10:05:00Z', forkDa: A, forkPrimaDelGiro: 'r3' };
  const righe = [{ sessionId: A, taskId: A, nome: 'Rami', conclusa: true, modello: M_A, avviataAlle: '2026-11-22T10:00:00Z' },
    { sessionId: C, taskId: C, nome: 'Altra', conclusa: true, modello: M_A, avviataAlle: '2026-11-22T09:00:00Z' }];
  if (conRamo) righe.push(rigaB);
  page.errori = [];
  page.on('pageerror', (e) => page.errori.push(String(e.message)));
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.addInitScript(([chiave, modello, colore]) => {
    if (window.top !== window) return;
    try { localStorage.setItem(chiave, JSON.stringify({ version: 1, appearance: { uiLanguage: 'it', colorMode: colore }, chat: { model: modello } })); } catch { /* niente storage */ }
  }, [CHIAVE_IMPOSTAZIONI, M_A, tema]);
  await page.route('**/api/v1/sessions', async (route) => {
    if (route.request().method() !== 'GET') return route.fallback();
    if (trattieni.elenco && righe.includes(rigaB)) { viste.elenchiDopoIlFork += 1; await cancelloElenco; }
    return ok(route, { items: righe });
  });
  await page.route(`**/api/v1/sessions/${A}/events*`, (route) => route.fulfill({ status: 200, contentType: 'text/event-stream',
    body: `retry: 3600000\n${[...storiaDiA, CONFINE].map((e) => `data: ${JSON.stringify(e)}\n\n`).join('')}` }));
  await page.route(`**/api/v1/sessions/${B}/events*`, flussoConConfine);
  await page.route(`**/api/v1/sessions/${C}/events*`, flussoConConfine);
  await page.route(`**/api/v1/sessions/${A}/export`, async (route) => {
    viste.exportDiA += 1;
    if (trattieniStoriaDiA) await cancello;
    return ok(route, { sessionId: A, eventi: storiaDiA });
  });
  await page.route(`**/api/v1/sessions/${B}/export`, (route) => ok(route, { sessionId: B, eventi: [] }));
  await page.route(`**/api/v1/sessions/${C}/export`, (route) => ok(route, { sessionId: C, eventi: [] }));
  await page.route(`**/api/v1/sessions/${A}/fork`, (route) => {
    const corpo = route.request().postDataJSON(); viste.fork.push(corpo);
    rigaB.forkPrimaDelGiro = corpo.primaDelGiro;
    if (!righe.includes(rigaB)) righe.push(rigaB);
    return ok(route, { sessionId: B, forkDa: A, forkPrimaDelGiro: corpo.primaDelGiro, taglio: { primaDelGiro: corpo.primaDelGiro, messaggio: 'domanda 2' } });
  });
  await page.route('**/api/v1/sessions/*/resume', (route) => { viste.resume.push(route.request().postDataJSON()); return ok(route, { sessionId: B }); });
  await page.goto('/');
  await page.locator('#talosAvvio').waitFor({ state: 'detached', timeout: 8000 });
  await page.waitForFunction(() => window.__talosHarnessUiRuntime);
  return { viste, rilascia, rilasciaElenco, trattieni };
}
const apri = (page, id, modello) => runtime(page, ([s, m]) => window.__talosHarnessUiRuntime.passaASessione(s, s, 'Rami', m, { conclusa: true, modello: m }), [id, modello]);
const idAperto = (page) => runtime(page, () => window.__talosHarnessUiRuntime.realSessionState.id);
async function riprovaSullaSeconda(page) {
  await page.locator('#conversation .talos-message:not(.talos-message--user):has(.assistant-copy)').nth(1).click({ button: 'right' });
  await page.locator('#menuRispostaMessaggio [role="menuitem"]', { hasText: 'Riprova' }).first().click();
}

test.describe('riga 43 · 11u, la pillola del modello (0.2.6)', () => {
  test('P2C-43a un RunStarted di un\'altra sessione (la storia del padre) con la bolla in attesa non sposta la pillola', async ({ page }) => {
    const { viste, rilascia } = await bancoRami(page, { conRamo: true, trattieniStoriaDiA: true });
    await runtime(page, () => window.__talosHarnessUiRuntime.aggiornaElencoSessioniReali?.());
    await apri(page, B, M_B);
    await expect.poll(() => viste.exportDiA, { message: 'il ramo chiede la storia del padre' }).toBe(1);
    const prima = await pillola(page).textContent();
    await runtime(page, () => { window.__talosHarnessUiRuntime.realSessionState.followUpBubbleInAttesa = true; });
    rilascia();
    await attendiFineStoria(page);
    await expect(page.locator('#conversation')).toContainText('Risposta a «domanda 2»');
    await expect(pillola(page)).toHaveText(prima);
    await expect(page.locator('#conversation')).not.toContainText(NOTA_IMPOSTAZIONI);
    expect(page.errori).toEqual([]);
  });

  test('P2C-43a al contrario: il RunStarted della sessione APERTA, con la bolla in attesa, allinea ancora la pillola e lo dice', async ({ page }) => {
    await bancoRami(page);
    await apri(page, A, M_A);
    await attendiFineStoria(page);
    const prima = await pillola(page).textContent();
    await runtime(page, () => { window.__talosHarnessUiRuntime.realSessionState.followUpBubbleInAttesa = true; });
    await manda(page, [{ type: 'RunStarted', runId: 'r4', _sequenza: 40, input: { consegna: 'domanda 4', seguito: true }, contesto: { cartella: 'C:\\progetti\\AVM', modello: M_B } }]);
    await expect(pillola(page)).not.toHaveText(prima);
    await expect(page.locator('#conversation')).toContainText(NOTA_IMPOSTAZIONI);
    expect(page.errori).toEqual([]);
  });

  test('P2C-43b «Riprova» applica le impostazioni del ramo date dal server: la pillola è già quella del ramo, e nessuna nota «cambiate fuori»', async ({ page }) => {
    const { viste } = await bancoRami(page);
    await apri(page, A, M_A);
    await attendiFineStoria(page);
    const diA = await pillola(page).textContent();
    await riprovaSullaSeconda(page);
    await expect.poll(() => viste.resume.length).toBe(1);
    expect(viste.fork).toEqual([{ primaDelGiro: 'r2' }]);
    await expect(pillola(page), 'la pillola dice il modello del ramo prima del suo giro').not.toHaveText(diA);
    const delRamo = await pillola(page).textContent();
    await manda(page, giro('b1', 'domanda 2', 101, M_B, { seguito: true }).slice(0, 1));
    await expect(pillola(page)).toHaveText(delRamo);
    await page.waitForTimeout(200);
    await expect(page.locator('#conversation')).not.toContainText(NOTA_IMPOSTAZIONI);
    expect(page.errori).toEqual([]);
  });

  test('P2C-43c «Riprova»: la risposta ereditata dal padre si scrive una volta sola (foto 43 del controllore)', async ({ page }) => {
    const { viste } = await bancoRami(page);
    await apri(page, A, M_A);
    await attendiFineStoria(page);
    await riprovaSullaSeconda(page);
    await expect.poll(() => viste.resume.length).toBe(1);
    await expect(page.locator('#conversation')).toContainText('Risposta a «domanda 1»');
    await page.waitForTimeout(800);
    const testo = await page.locator('#conversation').innerText();
    expect(testo.split('Risposta a «domanda 1»').length - 1, 'la ripresa del ramo non ridisegna la storia già a schermo').toBe(1);
    expect(page.errori).toEqual([]);
  });

  test('P2C-43e il ramo lasciato e riaperto ridisegna la storia del padre, una volta sola', async ({ page }) => {
    const { viste } = await bancoRami(page);
    await apri(page, A, M_A);
    await attendiFineStoria(page);
    await riprovaSullaSeconda(page);
    await expect.poll(() => viste.resume.length).toBe(1);
    await expect(page.locator('#conversation')).toContainText('Risposta a «domanda 1»');
    await apri(page, C, M_A);
    await expect(page.locator('#conversation')).not.toContainText('Risposta a «domanda 1»');
    await apri(page, B, M_B);
    await expect(page.locator('#conversation')).toContainText('Risposta a «domanda 1»');
    await page.waitForTimeout(800);
    const testo = await page.locator('#conversation').innerText();
    expect(testo.split('Risposta a «domanda 1»').length - 1, 'la storia del padre torna con la pagina nuova del ramo').toBe(1);
    expect(page.errori).toEqual([]);
  });

  test('P2C-43d «Riprova»: la testa del turno in attesa del ramo dice il modello del ramo, non quello della madre', async ({ page }) => {
    const { viste } = await bancoRami(page);
    await apri(page, A, M_A);
    await attendiFineStoria(page);
    await riprovaSullaSeconda(page);
    await expect.poll(() => viste.resume.length).toBe(1);
    const testa = page.locator('#conversation .talos-message:not(.talos-message--user) .talos-message__meta').last();
    /* 03/12 (suite della 0.2.6): a schermo il modello si dice col nome del catalogo, mai con l'id che riceve il fornitore (regola dei nomi
       tecnici; `nomeModelloUmano`, components/chat-foot.js:307-319, «Qwen3.8 Flash»); senza catalogo letto resta l'ultimo pezzo dell'id
       («qwen3.8-flash»). La prova chiede il modello del ramo in tutte e due le forme, e nessuna forma di quello della madre. */
    await expect(testa).toContainText(/qwen3\.8[ -]flash/iu);
    await expect(testa).not.toContainText(/glm[ -]?5\.3/iu);
    expect(page.errori).toEqual([]);
  });

  test('P2C-43b la corsa: una chat aperta mentre il ramo legge le sue impostazioni resta quella aperta, e il ramo non manda niente', async ({ page }) => {
    const { viste, rilasciaElenco, trattieni } = await bancoRami(page);
    await apri(page, A, M_A);
    await attendiFineStoria(page);
    trattieni.elenco = true;
    await riprovaSullaSeconda(page);
    await expect.poll(() => viste.fork.length).toBe(1);
    await expect.poll(() => viste.elenchiDopoIlFork, { message: 'il ramo aspetta la sua riga dal server' }).toBeGreaterThan(0);
    await apri(page, C, M_A);
    await expect.poll(() => idAperto(page)).toBe(C);
    rilasciaElenco();
    await page.waitForTimeout(500);
    expect(await idAperto(page), 'la chat aperta durante l\'attesa resta aperta').toBe(C);
    expect(viste.resume, 'il ramo lasciato non manda la domanda sotto la chat C').toEqual([]);
    expect(page.errori).toEqual([]);
  });

  for (const tema of ['light', 'dark']) {
    test(`P2C-43-FOTO la pillola del ramo dopo «Riprova» (${tema})`, async ({ page }) => {
      test.skip(!process.env.TALOS_FOTO_DIR, 'solo su richiesta: TALOS_FOTO_DIR');
      const { viste } = await bancoRami(page, { tema });
      await page.setViewportSize({ width: 1920, height: 1080 });
      await apri(page, A, M_A);
      await attendiFineStoria(page);
      const diA = await pillola(page).textContent();
      await riprovaSullaSeconda(page);
      await expect.poll(() => viste.resume.length).toBe(1);
      await expect(pillola(page)).not.toHaveText(diA);
      await page.waitForTimeout(400);
      await page.screenshot({ path: `${process.env.TALOS_FOTO_DIR}/43-pillola-del-ramo-${tema}.png` });
    });
  }
});
