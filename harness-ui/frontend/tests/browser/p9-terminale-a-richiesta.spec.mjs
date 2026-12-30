import { test, expect } from '@playwright/test';

test('P9 · tornare alla chat mentre arrivano gli script non apre una shell in ritardo', async ({ page }) => {
  const script = [];
  let aperture = 0;
  let sblocca;
  const attesa = new Promise(resolve => { sblocca = resolve; });
  page.on('request', req => {
    const path = new URL(req.url()).pathname;
    if (path.startsWith('/vendor/xterm/') && path.endsWith('.js')) script.push(path.split('/').pop());
    if (req.method() === 'POST' && path.endsWith('/terminals')) aperture++;
  });
  await page.route('**/vendor/xterm/xterm.js', async route => { await attesa; await route.continue(); });
  await page.goto('/');
  await page.locator('#talosAvvio').waitFor({ state: 'detached', timeout: 15_000 });
  await page.locator('.talos-nav-item[data-vaia="chat"]').click();
  await expect(page.locator('#schermoChat')).toBeVisible();
  expect(script).toEqual([]);

  try {
    await page.keyboard.press('Control+`');
    await expect(page.locator('#schermoTerminale')).toBeVisible();
    await expect.poll(() => script.length).toBe(3);
    await page.keyboard.press('Control+`');
    await expect(page.locator('#schermoChat')).toBeVisible();
  } finally { sblocca(); }

  await page.waitForFunction(() => window.Terminal && window.FitAddon && window.WebglAddon);
  await expect(page.locator('#schermoTerminale .xterm')).toHaveCount(0);
  expect(aperture).toBe(0);
  await page.keyboard.press('Control+`');
  await expect(page.locator('#schermoTerminale .xterm').first()).toBeVisible({ timeout: 15_000 });
  expect(script.sort()).toEqual(['addon-fit.js', 'addon-webgl.js', 'xterm.js']);
  expect(aperture).toBeLessThanOrEqual(1);
});


async function sessione(page) {
  const sid = 'p9-prova';
  const azioni = [];
  let sblocca;
  const attesa = new Promise(resolve => { sblocca = resolve; });
  await page.route('**/vendor/xterm/xterm.js', async route => { await attesa; await route.continue(); });
  await page.routeWebSocket('**/api/v1/terminal/ws**', () => {});
  await page.route('**/api/v1/sessions/' + sid + '/events*', route => route.fulfill({
    contentType: 'text/event-stream',
    body: 'retry: 3600000\ndata: {"type":"CUSTOM","name":"talos.fine-rigiocata","value":null}\n\n',
  }));
  await page.route('**/api/v1/sessions/' + sid + '/terminals', route => {
    azioni.push(route.request().method());
    const data = route.request().method() === 'GET'
      ? { items: [{ terminalId: sid, origine: 'prima-scheda' }] }
      : { terminalId: 'p9-nuova', origine: 'shell' };
    return route.fulfill({ json: { ok: true, data } });
  });
  await page.goto('/');
  await page.locator('#talosAvvio').waitFor({ state: 'detached', timeout: 15_000 });
  await page.evaluate(id => window.__talosHarnessUiRuntime.passaASessione(id, 'workspace', 'P9', 'z-ai/glm-5.3-flash'), sid);
  await page.waitForFunction(() => window.__talosHarnessUiRuntime.realSessionState.inRigiocata === false);
  return { azioni, sblocca };
}

test('P9 · Ctrl+Shift+backquote a freddo ripristina le schede prima di aggiungerne una', async ({ page }) => {
  const { azioni, sblocca } = await sessione(page);
  try {
    await page.keyboard.press('Control+Shift+Backquote');
    await expect(page.locator('#schermoTerminale')).toBeVisible();
    await expect(page.locator('script[src$="/xterm.js"]')).toHaveCount(1);
    expect(azioni).toEqual([]);
  } finally { sblocca(); }
  await expect(page.locator('#schermoTerminale .xterm:visible')).toHaveCount(1);
  await expect.poll(() => page.evaluate(() => window.__talosHarnessUiRuntime.statoTerminale().attiva)).toBe('p9-nuova');
  expect(azioni).toEqual(['GET', 'POST']);
});

test('P9 · riaprire il pannello durante il caricamento richiede una sola shell', async ({ page }) => {
  const { azioni, sblocca } = await sessione(page);
  const apri = page.locator('#pillTerminale');
  try {
    await apri.click();
    await expect(page.locator('#pannelloTerminale')).toBeVisible();
    await apri.click();
    await expect(page.locator('#pannelloTerminale')).toBeHidden();
    await apri.click();
    await expect(page.locator('#pannelloTerminale')).toBeVisible();
    expect(azioni).toEqual([]);
  } finally { sblocca(); }
  await expect(page.locator('#pannelloTerminale .xterm:visible')).toHaveCount(1);
  expect(azioni).toEqual(['POST']);
});
