/*
 * Galaxy V2, interruttore UNICO (giudice v3308), nel prodotto intero. Dalla 0.2.9 il server di prova ha la Galaxy ACCESA di serie
 * (`GALAXY_V2_ACCESO = true`, owner 18/12 13:23): le prove (1) e (2) simulano un server spento con `spegniGalaxy`. La chiave delle Labs dice solo che la persona la chiede; la vista nasce se il server la dà.
 * (1) chiave delle Labs e server spento: niente vista, e la finestra lo dice; (2) senza chiave: nessuna richiesta alla Galaxy, la finestra di
 * oggi; (3) server acceso ma «Guarda indietro» assente: la barra lo dice a vista e alla regione viva, invece di tacere.
 * L10-A (A2): il client non sonda più la storia per sapere se la Galaxy c'è: chiede al Doctor (`labs.galaxyV2`), una volta. La storia vuota
 * (accesa ma nessun cambio nell'ultima ora) ha la sua frase.
 */
import { expect, test } from '@playwright/test';
import { accendiGalaxy, spegniGalaxy } from './fixtures/galaxy-accesa.mjs';

const SESSIONI = [{ sessionId: 's1', nome: 'Rifare il login', progetto: 'Atlante', conclusa: true, ultimoEsito: 'successo', avviataAlle: new Date(Date.now() - 3_600_000).toISOString(), modello: 'z-ai/glm-5.3-flash' }];

async function apri(page, { chiave }) {
  const galaxy = []; const doctor = [];
  page.on('request', (r) => { if (r.url().includes('/api/v1/galaxy')) galaxy.push(r.url()); if (new URL(r.url()).pathname === '/api/v1/doctor') doctor.push(r.url()); });
  await page.route('**/api/v1/sessions', (r) => (r.request().method() === 'GET' ? r.fulfill({ json: { ok: true, data: { items: SESSIONI } } }) : r.fallback()));
  await page.addInitScript((k) => {
    try { if (k) localStorage.setItem('talos.labs.galaxyV2', '1'); localStorage.setItem('talos.harness.desktop.settings.v1', JSON.stringify({ appearance: { uiLanguage: 'it' } })); } catch { /* la prova lo dice */ }
  }, chiave);
  await page.goto('/'); await page.waitForFunction(() => window.__talosHarnessUiRuntime);
  await page.locator('#talosAvvio').waitFor({ state: 'detached', timeout: 10000 });
  return Object.assign(galaxy, { doctor });
}

test('GALAXY-SW-WEB-01 chiave delle Labs e server spento: niente Galaxy nella barra, e la finestra dice che in questa versione non c è', async ({ page }) => {
  await spegniGalaxy(page);
  const galaxy = await apri(page, { chiave: true });
  await expect(page.getByText('La Galaxy non è disponibile in questa versione.')).toBeVisible();
  await page.waitForTimeout(500);
  await expect(page.locator('[data-gx-nav]')).toHaveCount(0);
  await expect(page.locator('.gx-vista')).toHaveCount(0);
  expect([...galaxy], 'L10-A: nessuna sonda alla Galaxy, è il Doctor a dire che è spenta').toEqual([]);
  expect(galaxy.doctor.length, 'una domanda sola al Doctor').toBe(1);
});

/* L10-B (3535cb451, giudice v3728 MEDIO 2): l'interruttore vero e' uno solo, il server; accesa = la vista per TUTTI, quindi la finestra chiede
   sempre al Doctor, con la lettura leggera `?solo=labs` (niente diagnosi). Senza la chiave: una domanda leggera sola, nessun avviso. */
test('GALAXY-SW-WEB-02 senza la chiave: nessuna richiesta alla Galaxy, nessun avviso, una sola lettura leggera del Doctor', async ({ page }) => {
  await spegniGalaxy(page);
  const galaxy = await apri(page, { chiave: false });
  await page.waitForTimeout(1500);
  expect([...galaxy], 'spenta e non chiesta: zero richieste').toEqual([]);
  expect(galaxy.doctor.map((u) => new URL(u).search), 'L10-B: una domanda sola, la lettura leggera').toEqual(['?solo=labs']);
  await expect(page.locator('[data-gx-nav]')).toHaveCount(0);
  await expect(page.getByText('La Galaxy non è disponibile in questa versione.')).toHaveCount(0);
});

test('GALAXY-SW-WEB-03 server acceso ma la storia dice «non c è» (404): «Guarda indietro» lo dice a vista e alla regione viva', async ({ page }) => {
  await accendiGalaxy(page);
  await page.route('**/api/v1/galaxy/storia**', (r) => r.fulfill({ status: 404, json: { ok: false, error: { code: 'NOT_FOUND', message: 'Not found' } } }));
  await apri(page, { chiave: true });
  await page.locator('[data-gx-nav]').click(); await expect(page.locator('.gx-vista')).toBeVisible();
  await page.locator('[data-gx="indietro"]').focus(); await page.keyboard.press('PageDown');
  await expect(page.locator('.gx-quando')).toHaveText('Guarda indietro non è disponibile in questa versione.');
  await expect(page.locator('.gx-vista > [aria-live]')).toHaveText('Guarda indietro non è disponibile in questa versione.');
  await page.keyboard.press('End'); await expect(page.locator('.gx-quando')).not.toHaveText(/non è disponibile/u);
});

test('GALAXY-SW-WEB-04 il Doctor del server dice l interruttore com è (acceso di serie dalla 0.2.9): la voce delle Labs lo legge da lì', async ({ page }) => {
  await apri(page, { chiave: true });
  const labs = await page.evaluate(async () => (await (await fetch('/api/v1/doctor', { headers: { Accept: 'application/json' } })).json())?.data?.labs ?? null);
  expect(labs, 'la voce delle Labs c è').toBeTruthy();
  expect(labs.galaxyV2, 'il server dice accesa di serie').toBe(true);
});

test('GALAXY-L10A-WEB-STORIA-VUOTA server acceso, la storia c è ma nell ultima ora non è cambiato niente: «Guarda indietro» lo dice, invece di tacere', async ({ page }) => {
  await accendiGalaxy(page);
  await page.route('**/api/v1/galaxy/storia**', (r) => r.fulfill({ json: { ok: true, data: { da: null, a: null, minuti: 60, sessioni: [] } } }));
  await apri(page, { chiave: true });
  await page.locator('[data-gx-nav]').click(); await expect(page.locator('.gx-vista')).toBeVisible();
  await page.locator('[data-gx="indietro"]').focus(); await page.keyboard.press('PageDown');
  await expect(page.locator('.gx-quando')).toHaveText('Nessun cambio registrato nell\'ultima ora: la mappa è com\'è adesso.');
  await expect(page.locator('.gx-vista > [aria-live]')).toHaveText('Nessun cambio registrato nell\'ultima ora: la mappa è com\'è adesso.');
});
