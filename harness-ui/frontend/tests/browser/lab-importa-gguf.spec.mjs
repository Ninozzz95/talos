import { expect, test } from '@playwright/test';

/*
 * LAB-IMPORTA-GGUF (giudice 19/12/2026 17:40, candidata 0.2.9; difetto vecchio, c'era già nella 0.2.8).
 * In Laboratorio modelli «Importa .gguf» e «Scegli il file» (la strada «file» di «Aggiungi modello») non facevano niente:
 * `montaInstallati` (components/modelli-installati.js) mette il timbro `installatiMontato` sul pannello e
 * `ensureModelLabControls` (legacy/app.js) collegava i gestori SOLO dentro il ramo che quel timbro salta.
 * La prova clicca come un utente: deve aprirsi la scelta del file, e un .gguf finto deve partire verso
 * POST /api/v1/local-models/import (intercettato: nessuna importazione vera).
 */

async function apriLaboratorio(page) {
  await page.addInitScript(() => {
    window.localStorage.setItem('talos.harness.desktop.settings.v1', JSON.stringify({ version: 1, appearance: { uiLanguage: 'it', colorMode: 'dark' }, chat: {}, workspaces: {} }));
  });
  await page.goto('/');
  await expect(page.locator('.talos-sidebar [data-vaia="impostazioni"]')).toBeVisible({ timeout: 15_000 });
  await page.evaluate(() => {
    const voce = document.querySelector('.talos-sidebar [data-vaia="impostazioni"]');
    const gruppo = voce?.closest('.td-nav-group');
    const testata = gruppo?.id ? document.querySelector(`.talos-sidebar [aria-controls="${gruppo.id}"]`) : null;
    if (testata?.getAttribute('aria-expanded') === 'false') testata.click();
    voce?.click();
    window.__talosHarnessUiRuntime?.setSettingsSection?.('models', { persist: false });
  });
  await expect(page.locator('#schermoImpostazioni')).toBeVisible({ timeout: 10_000 });
}

/** Intercetta l'importazione e restituisce le richieste viste (metodo, intestazioni, byte). */
async function intercettaImport(page) {
  const viste = [];
  await page.route('**/api/v1/local-models/import', async (route) => {
    const r = route.request();
    viste.push({ metodo: r.method(), nome: r.headers()['x-talos-model-filename'], byte: r.headers()['x-talos-model-bytes'] });
    await route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ ok: false, error: { message: 'intercettata dalla prova' } }) });
  });
  return viste;
}

const GGUF_FINTO = { name: 'finto-piccolo.gguf', mimeType: 'application/octet-stream', buffer: Buffer.from('GGUF\u0003\u0000\u0000\u0000finto') };

/** Clicca e aspetta la scelta del file: deve aprirsi entro 5 s. */
async function cliccaEScegli(page, bersaglio) {
  const [scelta] = await Promise.all([page.waitForEvent('filechooser', { timeout: 5_000 }), bersaglio.click()]);
  expect(await scelta.element().getAttribute('id'), 'la scelta è quella del campo dei modelli').toBe('modelLabImportInput');
  await scelta.setFiles(GGUF_FINTO);
}

/*
 * Il percorso vero di un utente: nel laboratorio l'elenco degli installati non ha una scheda sua; ci si arriva da
 * «Aggiungi modello» → «Scegli il file» (`data-model-lab-go="installed"`), che preme «Importa .gguf» per conto suo.
 * Poi «Importa .gguf», ormai a vista, si preme di nuovo. Un clic = una scelta del file = una richiesta (niente doppioni).
 */
test('LAB-IMPORTA-GGUF · «Scegli il file» e «Importa .gguf» aprono la scelta del file e mandano il .gguf a /api/v1/local-models/import', async ({ page }) => {
  await apriLaboratorio(page);
  const viste = await intercettaImport(page);
  let scelte = 0; page.on('filechooser', () => { scelte += 1; });
  const aggiungi = page.locator('#schermoImpostazioni [data-settings-add-model]');
  await expect(aggiungi).toBeVisible({ timeout: 10_000 });
  await aggiungi.click();
  const modale = page.locator('#settingsAddModel');
  await expect(modale).toBeVisible();
  // 1 — «Scegli il file» della modale.
  await cliccaEScegli(page, modale.locator('[data-settings-road="file"]'));
  await expect.poll(() => viste.length, { message: '«Scegli il file»: il file scelto deve partire verso l’importazione' }).toBe(1);
  expect(viste[0]).toEqual({ metodo: 'POST', nome: 'finto-piccolo.gguf', byte: String(GGUF_FINTO.buffer.length) });
  const esito = page.locator('#modelLabImportStatus');
  await expect(esito).toHaveText('intercettata dalla prova');
  // 2 — «Importa .gguf», a vista sotto l'elenco degli installati.
  const bottone = page.locator('#modelLabImportButton');
  await expect(bottone).toBeVisible();
  await cliccaEScegli(page, bottone);
  await expect.poll(() => viste.length, { message: '«Importa .gguf»: il file scelto deve partire verso l’importazione' }).toBe(2);
  await page.waitForTimeout(300);
  expect({ scelte, richieste: viste.length }, 'un clic = una scelta del file = una richiesta').toEqual({ scelte: 2, richieste: 2 });
});
