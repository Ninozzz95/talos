import { createServer } from 'node:http';
import { readFile, mkdir } from 'node:fs/promises';
import { extname, join, normalize, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { test, expect } from '@playwright/test';

/*
 * Carta dei flussi · the mockup shots (owner 18/12/2026 09:39): five states × PC and phone × light and dark, reduced motion on,
 * PC at 1920×1080, phone at 412×915 (card + action sheet, then the graph as a full sheet). A tiny static server over `frontend/`
 * serves the lab page with the REAL product modules and CSS; no TALOS server, no keys, no APPDATA. NOT RUN in the 18/12 build:
 * run it alone with `npx playwright test -c lab/carta-flussi/playwright.config.mjs` from harness-ui/frontend.
 */
const RADICE = resolve(fileURLToPath(new URL('.', import.meta.url)), '..', '..');
const FOTO = resolve(RADICE, '..', '..', 'docs', 'foto-carta-flussi');
const TIPI = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.woff2': 'font/woff2' };
const STATI = ['corso', 'tetto', 'chiusura', 'forzato', 'finito'];
const TEMI = ['light', 'dark'];

let server, base;
test.beforeAll(async () => {
  await mkdir(FOTO, { recursive: true });
  server = createServer(async (req, res) => {
    const percorso = normalize(join(RADICE, decodeURIComponent(new URL(req.url, 'http://x').pathname)));
    if (!percorso.startsWith(RADICE)) { res.writeHead(403).end(); return; }
    // read first, then answer: a missing file (a font the CSS names) is a 404, not a second writeHead after the 200
    let corpo; try { corpo = await readFile(percorso); } catch { res.writeHead(404).end(); return; }
    res.writeHead(200, { 'content-type': TIPI[extname(percorso)] ?? 'application/octet-stream' }).end(corpo);
  });
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
  base = `http://127.0.0.1:${server.address().port}/lab/carta-flussi/index.html`;
});
test.afterAll(async () => { await new Promise((ok) => server.close(ok)); });

for (const tema of TEMI) {
  for (const stato of STATI) {
    test(`PC · ${stato} · ${tema}`, async ({ browser }) => {
      const page = await browser.newPage({ viewport: { width: 1920, height: 1080 }, reducedMotion: 'reduce', colorScheme: tema });
      const errori = []; page.on('pageerror', (e) => errori.push(e.message));
      await page.goto(`${base}?stato=${stato}&vista=pc&tema=${tema}&lingua=en`);
      await expect(page.locator('body[data-pronto="1"]')).toHaveCount(1);
      await expect(page.locator(`.cf-flow[data-stato="${stato}"]`)).toBeVisible();
      // the command above the card (user bubble, then TALOS's line), as in the mockup
      await expect(page.locator('#chat > .talos-message--user + .talos-message + .cf-host')).toHaveCount(1);
      // the EXISTING graph in the panel, top to bottom, with the four helpers
      await expect(page.locator('aside .talos-grafo[data-orientamento="verticale"] [data-sessione]')).toHaveCount(4);
      expect(errori).toEqual([]);
      await page.screenshot({ path: join(FOTO, `pc-${stato}-${tema}.png`), fullPage: true });
      await page.close();
    });
    test(`phone · ${stato} · ${tema}`, async ({ browser }) => {
      const page = await browser.newPage({ viewport: { width: 412, height: 915 }, deviceScaleFactor: 2.625, isMobile: true, hasTouch: true, reducedMotion: 'reduce', colorScheme: tema });
      const errori = []; page.on('pageerror', (e) => errori.push(e.message));
      await page.goto(`${base}?stato=${stato}&vista=telefono&tema=${tema}&lingua=en`);
      await expect(page.locator(`.cf-flow--mobile[data-stato="${stato}"]`)).toBeVisible();
      await expect(page.locator('.cf-sheet [data-azione="apriGrafo"]')).toBeVisible();
      await page.screenshot({ path: join(FOTO, `telefono-${stato}-${tema}.png`) });
      await page.goto(`${base}?stato=${stato}&vista=telefono&tema=${tema}&lingua=en&grafo=1`);
      // the sheet is 412 px tall-and-narrow: the canvas draws only the cards in view, so the four helpers are read off the header
      const foglio = page.locator('.cf-foglio-grafo .talos-grafo[data-orientamento="verticale"]');
      await expect(foglio.locator('[data-sessione]').first()).toBeVisible();
      await expect(foglio.locator(':scope > header')).toContainText(/4 agents/u);
      expect(errori).toEqual([]);
      await page.screenshot({ path: join(FOTO, `telefono-grafo-${stato}-${tema}.png`), fullPage: true });
      await page.close();
    });
  }
}
