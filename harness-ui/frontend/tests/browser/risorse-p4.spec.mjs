import { expect, test } from '@playwright/test';

test('P4-PRIVACY — le letture di spazio e preferenze seguono la scheda, anche al rientro', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/');
  await page.waitForFunction(() => window.__talosHarnessUiRuntime && !document.querySelector('#talosAvvio'));
  await page.locator('button[data-vaia="impostazioni"]:visible').first().click();
  await expect(page.locator('#setting-panel-appearance')).toBeVisible();
  await expect(page.locator('[data-settings-card="privacy-attachments"]')).toHaveCount(1);
  await page.evaluate(() => {
    const chiave = 'talos.prova.privacy';
    localStorage.setItem(chiave, 'prova');
    window.lettureProva = { spazio: 0, preferenze: 0, telefoni: 0 };
    const leggi = Storage.prototype.getItem;
    Storage.prototype.getItem = function (k) {
      if (k === chiave) window.lettureProva.preferenze++;
      return leggi.call(this, k);
    };
    const richiedi = window.fetch;
    window.fetch = function (risorsa, ...opzioni) {
      const percorso = new URL(risorsa.url ?? risorsa, location.href).pathname;
      if (percorso === '/api/v1/attachments/usage') window.lettureProva.spazio++;
      if (percorso === '/api/v1/remote') window.lettureProva.telefoni++;
      return richiedi.call(this, risorsa, ...opzioni);
    };
  });
  const vai = async nome => {
    await page.locator('[data-settings-tab="' + nome + '"]:visible').click();
    await expect(page.locator('#setting-panel-' + nome)).toBeVisible();
  };
  const letture = () => page.evaluate(() => window.lettureProva);
  await vai('chat');
  await vai('account');
  expect.soft(await letture()).toMatchObject({ spazio: 0, preferenze: 0 });
  for (const n of [1, 2]) {
    const risposta = page.waitForResponse(r => r.url().endsWith('/api/v1/attachments/usage') && r.ok());
    await vai('privacy');
    await risposta;
    await expect(page.locator('[data-allegati-spazio-corpo] [role="meter"]')).toBeVisible();
    await expect(page.locator('#settingsPrivacyList [data-dato-locale]').first()).toBeVisible();
    expect.soft(await letture()).toMatchObject({ spazio: n, preferenze: n });
    await vai('chat');
  }
  const prima = await letture();
  const remoto = page.waitForResponse(r => r.url().endsWith('/api/v1/remote') && r.ok());
  await vai('telefoni');
  await remoto;
  await expect(page.locator('#settingsTelefoni')).not.toBeEmpty();
  await vai('account');
  expect(await letture()).toEqual({ spazio: 2, preferenze: 2, telefoni: prima.telefoni + 1 });
});
