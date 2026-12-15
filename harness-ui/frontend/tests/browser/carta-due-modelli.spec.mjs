/*
 * Riga 62 (13/12/2026, D1 + G1 + G2): la carta dei due modelli nel Laboratorio, nel browser vero (headless).
 * Bozzetto: giudice/bozzetti/carta-due-modelli-2026-12-13.html. Il server è finto: `POST /api/v1/runtime/load` risponde 409
 * come il server vero (LOCAL_MODEL_CHOICE_REQUIRED, poi LOCAL_MODEL_IN_USE) e la prova conta le chiamate.
 * ⛔ «Annulla» non chiama niente: dopo il clic le chiamate restano quelle di prima e la prova non parte.
 */
import { test, expect } from '@playwright/test';

const modelli = ['locale-a', 'locale-b'].map(id => ({ id, name: id, repo: 'local-upload', state: 'ready', bytes: 1024,
  files: [{ path: id + '.gguf', bytes: 1024 }], path: 'C:/modelli/' + id, license: 'unknown' }));
const busta = data => ({ json: { ok: true, data } });
const errore = (code, params) => ({ status: 409, json: { ok: false, error: { code, message: code, params } } });

async function prepara(page, risposte) {
  const stato = { caricamenti: [], sessioni: 0, altre: [] };
  await page.route('**/api/v1/**', route => {
    if (route.request().method() !== 'GET') { stato.altre.push(route.request().url()); return route.abort(); }
    return route.fallback();
  });
  await page.route('**/api/v1/runtime', route => route.fulfill(busta({ items: [{
    runtimeId: 'llama.cpp', state: 'observed', runtimeState: 'ready', modelId: 'locale-a',
    models: modelli.map(m => ({ id: m.id, name: m.name })),
  }] })));
  await page.route('**/api/v1/local-models', route => route.fulfill(busta({ items: modelli })));
  await page.route('**/api/v1/model-lab/capacity**', route => route.fulfill(busta({ memory: {}, storage: {} })));
  await page.route('**/api/v1/tasks', route => route.fulfill(busta({ items: [{ id: 'compito-1' }] })));
  // Solo il POST avvia la prova; il GET dell'elenco delle conversazioni all'avvio non conta.
  await page.route('**/api/v1/sessions', route => {
    if (route.request().method() !== 'POST') return route.fallback();
    stato.sessioni += 1; return route.abort();
  });
  await page.route('**/api/v1/runtime/load', route => {
    stato.caricamenti.push(route.request().postDataJSON());
    return route.fulfill(risposte[stato.caricamenti.length - 1] ?? errore('INTERNAL', {}));
  });
  await page.addInitScript(() => { try { localStorage.setItem('talos.harness.desktop.settings.v1', JSON.stringify({
    version: 1, appearance: { colorMode: 'dark', themePreset: 'calm', themePresetVersione: 2, uiLanguage: 'it' } })); } catch {} });
  return stato;
}

async function provaIlSecondoModello(page) {
  await page.goto('/');
  await expect(page.locator('#talosAvvio')).toHaveCount(0);
  const voce = page.locator('.talos-sidebar [data-vaia="impostazioni"]');
  const gruppo = await voce.evaluate(e => e.closest('.td-nav-group')?.id);
  if (gruppo) { const t = page.locator(`.talos-sidebar [aria-controls="${gruppo}"]`); if (await t.getAttribute('aria-expanded') === 'false') await t.click(); }
  await voce.click();
  await page.locator('#setting-tab-models').click();
  await page.locator('#labSchedaSystem').click();
  await expect(page.locator('#modelLabOverviewPanel')).toBeVisible();
  const scelta = page.locator('#modelLabModelSelect');
  await expect(scelta).toBeEnabled();
  // Il select vero è vestito da «calm» (nascosto, `data-calm-source`): si sceglie sul nodo che app.js legge, come lab-faccette.
  await scelta.selectOption('locale-b', { force: true });
  await page.locator('#modelLabRunButton').click();
}

for (const width of [1024, 1440]) test(`CDM-BROWSER-SCELTA ${width} — carta col modello aperto, niente «Tienili», Annulla non chiama`, async ({ page }, info) => {
  await page.setViewportSize({ width, height: 900 });
  const stato = await prepara(page, [errore('LOCAL_MODEL_CHOICE_REQUIRED', { aperto: 'locale-a', memoriaBytes: 5 * 1024 ** 3, tieniPossibile: 0 })]);
  await provaIlSecondoModello(page);
  const carta = page.locator('#modelLabDueModelli [data-due-modelli="scelta"]');
  await expect(carta).toBeVisible();
  await expect(carta).toContainText('Un altro modello è aperto');
  await expect(carta).toContainText('locale-a è già in memoria. Per aprire questo modello va chiuso.');
  await expect(carta).toContainText('5.0 GB');
  await expect(carta.locator('[data-due-modelli-azione="chiudi"]')).toHaveText('Chiudi e apri');
  await expect(carta.locator('[data-due-modelli-azione="tieni"]')).toHaveCount(0);
  const limiti = await carta.boundingBox(); expect(limiti.x + limiti.width).toBeLessThanOrEqual(width);
  await page.screenshot({ path: info.outputPath(`carta-due-modelli-${width}.png`), fullPage: true });
  await carta.locator('[data-due-modelli-azione="annulla"]').click();
  await expect(page.locator('#modelLabDueModelli [data-due-modelli]')).toHaveCount(0);
  await expect(page.locator('#modelLabRunButton')).toBeEnabled();
  await expect(page.locator('#modelLabCancelButton')).toBeHidden();
  expect(stato.caricamenti).toEqual([{ runtimeId: 'llama.cpp', modelId: 'locale-b' }]);
  expect(stato.sessioni).toBe(0); expect(stato.altre).toEqual([]);
});

test('CDM-BROWSER-IN-USO — «Chiudi e apri» col modello aperto in uso: la carta lo dice e non chiude', async ({ page }) => {
  const stato = await prepara(page, [
    errore('LOCAL_MODEL_CHOICE_REQUIRED', { aperto: 'locale-a', tieniPossibile: 1 }),
    errore('LOCAL_MODEL_IN_USE', { aperto: 'locale-a' }),
  ]);
  await provaIlSecondoModello(page);
  const carta = page.locator('#modelLabDueModelli [data-due-modelli="scelta"]');
  await expect(carta.locator('[data-due-modelli-azione="tieni"]')).toHaveText('Tienili tutti e due');
  await carta.locator('[data-due-modelli-azione="chiudi"]').click();
  const inUso = page.locator('#modelLabDueModelli [data-due-modelli="in-uso"]');
  await expect(inUso).toContainText('Il modello aperto è in uso');
  await expect(inUso.locator('[role="status"]')).toContainText("locale-a sta ancora rispondendo in un'altra conversazione");
  await expect(inUso.locator('[data-due-modelli-azione="chiudi"]')).toHaveCount(0);
  await inUso.locator('[data-due-modelli-azione="annulla"]').click();
  await expect(page.locator('#modelLabDueModelli [data-due-modelli]')).toHaveCount(0);
  expect(stato.caricamenti).toEqual([
    { runtimeId: 'llama.cpp', modelId: 'locale-b' },
    { runtimeId: 'llama.cpp', modelId: 'locale-b', scelta: 'chiudi' },
  ]);
  expect(stato.sessioni).toBe(0); expect(stato.altre).toEqual([]);
});
