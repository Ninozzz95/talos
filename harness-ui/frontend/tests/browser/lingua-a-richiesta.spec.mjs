import { expect, test } from '@playwright/test';
import path from 'node:path';

/*
 * Languages on request (0.2.10, weight of `app.js`): `app.js` carries English whole and the Italian the code recognises; the rest
 *   of the Italian is the piece `/lingua-it.js`, fetched by address. Here, on the real build:
 *   · EN→IT→EN live, from the real control (`#setting-uiLanguageSelect`), with no reload and no raw key on screen; the piece
 *     is fetched once, only when Italian is asked for;
 *   · a start in Italian fetches the piece BEFORE the monolith draws (`main.js`, `preparaLinguaDiAvvio`) and shows no raw key.
 * The settings label «Lingua dei menu» / «Menu language» (`impostazioni.field.uiLanguageSelect.title`) is one of the entries
 *   that leave `app.js`: seeing it in Italian proves the piece arrived and was applied.
 */
const CARTELLA_FOTO = process.env.TALOS_FOTO_LINGUA_A_RICHIESTA || '';
const AREE = 'kernel|app|chat|agenti|processi|modelli|sezioni|github|varie|errori|comandi|home|impostazioni|modello|server|remoto|annulla|segnala|pannello|appSettings|blocchi|computer|galaxy|seguiti|consumo|cyber|flussi|evoluzione|trascritto|passi|utenteWsl|browserVivo';

async function apri(page, uiLanguage) {
  const pezzi = [];
  page.on('request', (r) => { if (new URL(r.url()).pathname === '/lingua-it.js') pezzi.push(r.url()); });
  await page.addInitScript((lingua) => {
    localStorage.setItem('talos.harness.desktop.settings.v1', JSON.stringify({ version: 1, appearance: { uiLanguage: lingua } }));
    const quando = () => { if (window.__talosHarnessUiRuntime) { window.__runtimeAlle = performance.now(); return; } requestAnimationFrame(quando); };
    requestAnimationFrame(quando);
  }, uiLanguage);
  await page.goto('/');
  await page.waitForFunction(() => window.__talosHarnessUiRuntime);
  await page.locator('#talosAvvio').waitFor({ state: 'detached', timeout: 15_000 });
  await page.evaluate(() => { window.__nessunaRicarica = true; });
  return pezzi;
}

const etichettaDellaLingua = (page) => page.evaluate(() => {
  const sel = document.querySelector('#setting-uiLanguageSelect');
  const riga = sel?.closest('.talos-setting');
  return riga?.querySelector('.talos-setting__label')?.textContent || '';
});

const chiaviGrezze = (page) => page.evaluate((aree) => {
  const forma = new RegExp(`^(?:${aree})\\.[A-Za-z0-9_.]+$`, 'u');
  const trovate = [];
  const giro = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  while (giro.nextNode()) { const testo = giro.currentNode.data.trim(); if (forma.test(testo)) trovate.push(testo); }
  for (const el of document.body.querySelectorAll('[title], [aria-label], [placeholder]')) {
    for (const nome of ['title', 'aria-label', 'placeholder']) { const v = (el.getAttribute(nome) || '').trim(); if (forma.test(v)) trovate.push(`${nome}=${v}`); }
  }
  return trovate;
}, AREE);

/* Every element drawn from the template with a stable key (`data-t`): its text, in document order. */
const testiDelModello = (page) => page.evaluate(() => [...document.querySelectorAll('[data-t]')].map((el) => el.textContent.trim()));
const diversi = (a, b) => a.filter((x, i) => x !== b[i]).length;

const cambia = (page, lingua) => page.evaluate((l) => {
  const sel = document.querySelector('#setting-uiLanguageSelect');
  sel.value = l;
  sel.dispatchEvent(new Event('change', { bubbles: true }));
}, lingua);

for (const modo of ['light', 'dark']) {
  test.describe(`lingua a richiesta, tema ${modo}`, () => {
    test.use({ colorScheme: modo, viewport: { width: 1920, height: 1080 }, locale: 'en-US' });

    test(`LINGUA-A-RICHIESTA-1 (${modo}): EN→IT→EN live, the Italian piece fetched once and only when asked, no raw keys`, async ({ page }) => {
      const pezzi = await apri(page, 'en');
      await expect(page.locator('html')).toHaveAttribute('lang', 'en');
      expect(pezzi, 'an English start does not fetch the Italian piece').toHaveLength(0);
      expect(await etichettaDellaLingua(page)).toContain('Menu language');
      expect(await chiaviGrezze(page)).toEqual([]);
      const inglese = await testiDelModello(page);

      await cambia(page, 'it');
      await expect(page.locator('html')).toHaveAttribute('lang', 'it');
      /* The settings rows keep the text they were drawn with: `impostazioni.js:28` stores the TRANSLATED title in
         `data-testo-it`, so after an English start the label cannot find its way back to Italian (old defect, also with the
         whole dictionary in `app.js`; an Italian start translates it, see test 2). The live switch is proven on the template. */
      await expect.poll(async () => diversi(await testiDelModello(page), inglese), { timeout: 10_000 }).toBeGreaterThan(20);
      expect(pezzi).toHaveLength(1);
      expect(await chiaviGrezze(page)).toEqual([]);
      if (CARTELLA_FOTO) await page.screenshot({ path: path.join(CARTELLA_FOTO, `lingua-it-${modo}.png`) });

      await cambia(page, 'en');
      await expect(page.locator('html')).toHaveAttribute('lang', 'en');
      await expect.poll(async () => diversi(await testiDelModello(page), inglese)).toBe(0);
      expect(await etichettaDellaLingua(page)).toContain('Menu language');
      expect(await chiaviGrezze(page)).toEqual([]);
      expect(pezzi, 'back to English and to Italian again: never a second download').toHaveLength(1);
      expect(await page.evaluate(() => window.__nessunaRicarica)).toBe(true);
      if (CARTELLA_FOTO) await page.screenshot({ path: path.join(CARTELLA_FOTO, `lingua-en-${modo}.png`) });
    });

    test(`LINGUA-A-RICHIESTA-2 (${modo}): a start in Italian has the piece before the monolith, Italian from the first paint`, async ({ page }) => {
      const pezzi = await apri(page, 'it');
      expect(pezzi).toHaveLength(1);
      await expect(page.locator('html')).toHaveAttribute('lang', 'it');
      expect(await etichettaDellaLingua(page)).toContain('Lingua dei menu');
      expect(await chiaviGrezze(page)).toEqual([]);
      const [fineDelPezzo, runtime] = await page.evaluate(() => [performance.getEntriesByType('resource').find((e) => e.name.endsWith('/lingua-it.js'))?.responseEnd, window.__runtimeAlle]);
      expect(fineDelPezzo).toBeGreaterThan(0);
      expect(fineDelPezzo, 'the piece arrived before the monolith started').toBeLessThan(runtime);
      if (CARTELLA_FOTO) await page.screenshot({ path: path.join(CARTELLA_FOTO, `avvio-it-${modo}.png`) });
    });
  });
}
