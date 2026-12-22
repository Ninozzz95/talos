/*
 * Galaxy V2, lotto 6 (forma FORMA-GALAXY-V2-CODICE-027-2026-12-06, L6; giudice v3280-v3281): la schermata nella pagina vera, headless.
 * Spenta di serie e spenta = identica a oggi; accesa: la voce della barra con la bolla, la coda «Ti serve» che porta alla carta della chat col
 * fuoco sul titolo, la pila di Esc (G1), la casella che passa dalla stessa conferma della finestra (G2) con la carta DENTRO la Galaxy (G3) e
 * Invio come Avvia (G4), 1024×640 senza tagli, e le 8 cose del Cielo raggiungibili col mouse e coi tasti veri.
 * Contratto: il bozzetto ufficiale (sha256 bb3decc3…) e lo strato Cielo8 (sha256 8e8d1231…).
 */
import { expect, test } from '@playwright/test';
import { accendiGalaxy, spegniGalaxy } from './fixtures/galaxy-accesa.mjs';

const ora = Date.now();
const fa = (ms) => new Date(ora - ms).toISOString();
const SESSIONI = [
  { sessionId: 's1', nome: 'Rifare il login', progetto: 'Atlante', conclusa: false, ultimoEsito: null, inAttesaApprovazione: true, motivoAttesa: { tipo: 'permesso', attrezzo: 'Bash', cosa: 'npm test' }, inAttesaApprovazioneDalle: ora - 120_000, avviataAlle: fa(3_600_000), modello: 'z-ai/glm-5.3-flash' },
  { sessionId: 's2', nome: 'Pagina dei prezzi', progetto: 'Atlante', conclusa: true, ultimoEsito: 'successo', avviataAlle: fa(2 * 86_400_000), modello: 'z-ai/glm-5.3-flash' },
  ...Array.from({ length: 8 }, (_, i) => ({ sessionId: `b${i}`, nome: `Lavoro ${i + 1}`, progetto: 'Bottega', conclusa: true, ultimoEsito: 'successo', avviataAlle: fa((i + 2) * 86_400_000), fineGiroAlle: fa((i + 2) * 86_400_000 - 60_000), modello: 'z-ai/glm-5.3-flash' })),
];
const CARTELLA = 'C:\\progetti\\atlante';

async function apri(page, { accesa = true, vista = null, fiducia = null, tema = null } = {}) {
  const stato = { fidata: fiducia, post: [], avvii: [] };
  await page.route('**/api/v1/sessions', (r) => {
    if (r.request().method() === 'GET') return r.fulfill({ json: { ok: true, data: { items: SESSIONI } } });
    stato.avvii.push(r.request().postDataJSON?.() ?? null); return r.fallback();
  });
  await page.route('**/api/v1/sessions/*/export', (r) => r.fulfill({ json: { ok: true, data: { eventi: [{ type: 'RunStarted', contesto: { cartella: CARTELLA } }] } } }));
  await page.route('**/api/v1/folder-trust**', (r) => {
    if (r.request().method() === 'POST') { const b = r.request().postDataJSON(); stato.post.push(b); stato.fidata = b.fidata; return r.fulfill({ json: { ok: true, data: { fidata: b.fidata } } }); }
    return r.fulfill({ json: { ok: true, data: { fidata: stato.fidata, cartella: CARTELLA } } });
  });
  /* interruttore unico (giudice v3308): la vista nasce se il server la dà; il server di prova la tiene spenta, qui risponde «accesa» */
  /* L10-B: accesa sul server = la vista per tutti, chiave o no. Dalla 0.2.9 il server di prova ha la Galaxy ACCESA di serie
     (`GALAXY_V2_ACCESO = true`, owner 18/12): «spenta» si simula con `spegniGalaxy`, come in galaxy-interruttore.spec.mjs */
  if (accesa) await accendiGalaxy(page); else await spegniGalaxy(page); /* l'interruttore unico: il Doctor dice accesa o spenta (L10-A) */
  await page.addInitScript(({ accesa: a, vista: v, tema: m }) => {
    try {
      if (a) localStorage.setItem('talos.labs.galaxyV2', '1'); else localStorage.removeItem('talos.labs.galaxyV2');
      if (v || m) localStorage.setItem('talos.harness.desktop.settings.v1', JSON.stringify({ appearance: { ...(v ? { newSessionView: v } : {}), ...(m ? { colorMode: m, uiLanguage: 'it' } : {}) } }));
    } catch { /* senza memoria la prova lo dice da sola */ }
  }, { accesa, vista, tema });
  await page.goto('/');
  await page.waitForFunction(() => window.__talosHarnessUiRuntime);
  await page.locator('#talosAvvio').waitFor({ state: 'detached', timeout: 8000 });
  return stato;
}
const vaiGalaxy = async (page) => { await page.locator('[data-gx-nav]').click(); await expect(page.locator('.gx-vista')).toBeVisible(); };
const attivo = (page) => page.evaluate(() => { const a = document.activeElement; return a ? (a.dataset?.gx ?? a.className ?? a.tagName) : null; });

test.use({ viewport: { width: 1440, height: 860 } });

test('GALAXY-WEB-01 server spento: nessuna voce, nessuna vista, e «Cielo» apre il Cielo di oggi', async ({ page }) => {
  await apri(page, { accesa: false, vista: 'sky' });
  await expect(page.locator('[data-gx-nav]')).toHaveCount(0);
  await expect(page.locator('[data-view="galaxy"]')).toHaveCount(0);
  await expect(page.locator('.gx-vista')).toHaveCount(0);
  await page.locator('#newSessionBtn').click();
  await expect(page.locator('.cielo')).toBeVisible();
  expect(await page.evaluate(() => document.querySelector('#newSessionViewSelect option[value="sky"]')?.textContent)).toBe('Cielo (Beta)');
});

test('GALAXY-WEB-R7 vista chiusa: le letture dell elenco non misurano ne dispongono la mappa, la bolla resta giusta; all apertura si rifa tutto', async ({ page }) => {
  await page.addInitScript(() => {
    const w = window; w.__gxMisure = 0; const vera = Element.prototype.getBoundingClientRect;
    Element.prototype.getBoundingClientRect = function misura() { if (this.parentElement?.classList?.contains('gx-pane')) w.__gxMisure += 1; return vera.call(this); };
  });
  const letture = []; page.on('request', (r) => { if (new URL(r.url()).pathname === '/api/v1/sessions' && r.method() === 'GET') letture.push(r.url()); });
  await apri(page);
  const voce = page.locator('[data-gx-nav]');
  await expect(voce.locator('.gx-bolla')).toHaveText('1 ti serve');
  await page.waitForTimeout(2500);
  expect(letture.length, 'l elenco e stato letto a vista chiusa').toBeGreaterThan(0);
  expect(await page.evaluate(() => window.__gxMisure), 'R7: a vista chiusa la radice della Galaxy non si misura').toBe(0);
  await vaiGalaxy(page);
  expect(await page.evaluate(() => window.__gxMisure), 'all apertura la mappa si rifa').toBeGreaterThan(0);
  await expect(page.locator('.gx-coda')).toContainText('Rifare il login');
});

test('GALAXY-WEB-02 accesa: la voce sotto Bacheca con la bolla «ti serve» apre la Galaxy, con la coda', async ({ page }) => {
  await apri(page);
  const voce = page.locator('[data-gx-nav]');
  await expect(voce).toBeVisible();
  await expect(voce.locator('.gx-bolla')).toHaveText('1 ti serve');
  expect(await page.evaluate(() => document.querySelector('[data-gx-nav]')?.previousElementSibling?.getAttribute('data-vaia'))).toBe('board');
  await voce.click();
  await expect(page.locator('[data-view="galaxy"]')).toBeVisible();
  await expect(voce).toHaveAttribute('aria-current', 'page');
  await expect(page.locator('.gx-tit h1')).toHaveText('Galaxy');
  await expect(page.locator('.gx-coda')).toContainText('Rifare il login');
  await expect(page.locator('.gx-coda')).toContainText('Bash su npm test');
});

test('GALAXY-WEB-03 «Portami alla richiesta» apre la chat sulla carta del permesso, col fuoco sul titolo (mai su un pulsante che concede)', async ({ page }) => {
  await apri(page); await vaiGalaxy(page);
  await page.route((url) => url.pathname === '/api/v1/sessions/s1/events', () => { /* aperto e muto */ });
  await page.locator('[data-gx="coda-p-s1"]').click();
  await expect(page.locator('[data-view="galaxy"]')).toBeHidden();
  /* come la spec A13: la fine della rigiocata (evento vero del server), il velo «Apro la cronologia…» se ne va, poi arriva la richiesta */
  await page.evaluate(() => { const r = window.__talosHarnessUiRuntime; r.handleRealEvent({ type: 'CUSTOM', name: 'talos.fine-rigiocata', value: null }, r.realSessionState.generation); });
  await page.waitForFunction(() => window.__talosHarnessUiRuntime.realSessionState.inRigiocata === false, null, { timeout: 8_000 });
  await page.waitForFunction(() => !document.querySelector('#conversation')?.classList.contains('is-restoring'), null, { timeout: 8_000 });
  await page.evaluate(() => { const r = window.__talosHarnessUiRuntime; r.handleRealEvent({ type: 'ApprovalRequested', requestId: 'gx-app', azione: { tipo: 'shell', comando: 'npm test' } }, r.realSessionState.generation); });
  await expect(page.locator('#conversation [data-c="ApprovalCard"]')).toBeVisible();
  await expect.poll(() => page.evaluate(() => document.activeElement?.classList.contains('talos-approval__head') === true)).toBe(true);
  expect(await page.evaluate(() => document.activeElement?.tagName)).not.toBe('BUTTON');
});

test('GALAXY-WEB-04 G1: Esc chiude un livello per volta, dal menu al pannello', async ({ page }) => {
  await apri(page); await vaiGalaxy(page);
  await page.locator('[data-gx="coda-n-s1"]').click();
  await expect(page.locator('.gx-pan')).toBeVisible();
  await page.locator('[data-gx="pan-altre"]').click();
  await expect(page.locator('.gx-menu')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('.gx-menu')).toHaveCount(0);
  await expect(page.locator('.gx-pan')).toBeVisible();
  expect(await attivo(page)).toBe('pan-altre');
  await page.locator('[data-gx="otto"]').click();
  await expect(page.locator('.gx-otto')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('.gx-otto')).toHaveCount(0);
  await expect(page.locator('.gx-pan')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('.gx-pan')).toHaveCount(0);
});

test('GALAXY-WEB-05 G2, G3, G4: Accesso pieno chiede la fiducia DENTRO la Galaxy col fuoco; Esc non parte; Invio passa dallo stesso cancello', async ({ page }) => {
  const stato = await apri(page); await vaiGalaxy(page);
  await page.locator('[data-gx="coda-n-s1"]').click(); await page.locator('[data-gx="pan-su"]').click();
  await expect(page.locator('.gx-pan h2')).toHaveText('Atlante');
  await page.locator('[data-gx="comp-frase"]').click();
  await page.locator('[data-gx="menu-s-accesso"]').click();
  const voci = page.locator('.gx-menu [role="menuitem"]');
  await expect(voci).toHaveCount(4);
  await expect(page.locator('[data-gx="menu-s-accesso-Full access"]')).toContainText('Accesso pieno');
  await page.locator('[data-gx="menu-s-accesso-Full access"]').click();
  await expect(page.locator('[data-gx="comp-porta"]')).toBeVisible();
  await page.locator('[data-gx="comp"]').fill('Scrivi le prove del login');
  await page.locator('[data-gx="comp"]').press('Enter');
  const carta = page.locator('.gx-pan .gx-fid[data-c="ApprovalCard"]');
  await expect(carta).toBeVisible();
  await expect.poll(() => attivo(page)).toBe('fid-tit');
  await page.keyboard.press('Escape');
  await expect(carta).toHaveCount(0);
  await expect(page.locator('.gx-pan')).toBeVisible();
  await expect(page.locator('[data-gx="comp"]')).toHaveValue('Scrivi le prove del login');
  await expect(page.locator('[data-gx="comp-porta"]')).toHaveCount(0);
  expect(stato.post).toEqual([]);
  expect(stato.avvii).toEqual([]);
  /* di nuovo, col pulsante Avvia: la stessa carta; Sì salva la fiducia di QUELLA cartella e poi la sessione parte */
  await page.locator('[data-gx="comp-frase"]').click(); await page.locator('[data-gx="menu-s-accesso"]').click(); await page.locator('[data-gx="menu-s-accesso-Full access"]').click();
  await page.locator('[data-gx="comp-avvia"]').click();
  await expect(carta).toBeVisible();
  await carta.locator('[data-fiducia-si]').click();
  await expect.poll(() => stato.post.length).toBe(1);
  expect(stato.post[0]).toEqual({ cartellaLibera: CARTELLA, fidata: true });
  await expect(page.locator('[data-view="chat"]')).toBeVisible();
  await page.waitForTimeout(800);
  await expect(page.locator('#conversation [data-fiducia-cartella]')).toHaveCount(0); /* la finestra non la chiede una seconda volta */
});

test('GALAXY-WEB-06 a 1024×640 niente è tagliato e niente si sovrappone fra le barre', async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 640 });
  await apri(page); await vaiGalaxy(page);
  const m = await page.evaluate(() => {
    const v = document.querySelector('.gx-vista').getBoundingClientRect(); const fuori = [];
    for (const e of document.querySelectorAll('.gx-su > *, .gx-giu > *, .gx-coda')) { const r = e.getBoundingClientRect(); if (r.width && (r.left < v.left - 1 || r.right > v.right + 1 || r.top < v.top - 1 || r.bottom > v.bottom + 1)) fuori.push(e.className); }
    const su = Math.max(...[...document.querySelectorAll('.gx-su > *')].map((e) => e.getBoundingClientRect().bottom));
    const giu = Math.min(...[...document.querySelectorAll('.gx-giu > *')].map((e) => e.getBoundingClientRect().top));
    const coda = document.querySelector('.gx-coda')?.getBoundingClientRect();
    return { fuori, su, giu, codaSu: coda?.top ?? 0, codaGiu: coda?.bottom ?? 0, larga: document.documentElement.scrollWidth <= innerWidth };
  });
  expect(m.fuori).toEqual([]); expect(m.su).toBeLessThan(m.giu); expect(m.codaSu).toBeGreaterThanOrEqual(m.su); expect(m.codaGiu).toBeLessThanOrEqual(m.giu); expect(m.larga).toBe(true);
});

test('GALAXY-WEB-07 le 8 del Cielo col mouse e coi tasti veri', async ({ page }) => {
  await apri(page); await vaiGalaxy(page);
  /* 1, la minimappa: M la tiene, M la toglie */
  await page.locator('.gx-tela').focus(); await page.keyboard.press('m');
  await expect(page.locator('.gx-mini.gx-mini-acceso')).toBeVisible();
  /* sotto la barra in alto, mai sopra il titolo (il nome di stato «gx-su» era anche quello della barra: la minimappa finiva in alto a sinistra) */
  expect(await page.evaluate(() => document.querySelector('.gx-mini').getBoundingClientRect().top >= Math.max(...[...document.querySelectorAll('.gx-su > *')].map((e) => e.getBoundingClientRect().bottom)))).toBe(true);
  await page.keyboard.press('l'); await expect(page.locator('.gx-elenco')).toBeVisible(); await expect(page.locator('.gx-mini.gx-mini-acceso')).toHaveCount(0); /* nell Elenco no */
  /* dall Elenco si torna con Esc: nell albero «l» è la ricerca per iniziale (bozzetto `tastiAlbero`, revisione L7 del 07/12, ROSSO 1) */
  await page.keyboard.press('Escape'); await expect(page.locator('.gx-mini.gx-mini-acceso')).toBeVisible();
  await page.locator('.gx-tela').focus(); await page.keyboard.press('m'); await expect(page.locator('.gx-mini.gx-mini-acceso')).toHaveCount(0);
  /* 2 e 4, il menu del cielo: col mouse dal ⋯ dell angolo, coi tasti Maiusc+F10 sul vuoto */
  await page.locator('[data-gx="angolo"]').click();
  await expect(page.locator('[data-gx="menu-nuovo"]')).toBeVisible(); await expect(page.locator('[data-gx="menu-finestra"]')).toBeVisible();
  await page.keyboard.press('Escape'); await expect(page.locator('.gx-menu')).toHaveCount(0);
  await page.locator('.gx-tela').focus(); await page.keyboard.press('Shift+F10');
  await expect(page.locator('[data-gx="menu-nuovo"]')).toBeVisible();
  await page.keyboard.press('Escape');
  await page.locator('.gx-tela').focus(); await page.keyboard.press('ContextMenu');
  await expect(page.locator('[data-gx="menu-finestra"]')).toBeVisible();
  await page.locator('[data-gx="menu-finestra"]').click();
  await expect(page.locator('.sheet-dialog--new-session')).toBeVisible();
  await page.keyboard.press('Escape'); await expect(page.locator('.sheet-dialog--new-session')).toBeHidden();
  await page.locator('.gx-tela').focus(); await page.keyboard.press('w');
  await expect(page.locator('.sheet-dialog--new-session')).toBeVisible();
  await page.keyboard.press('Escape'); await expect(page.locator('.sheet-dialog--new-session')).toBeHidden();
  /* 5, i giorni: il ⋯ sopra il cursore, poi Ieri; Adesso torna */
  await page.locator('[data-gx="indietro"]').hover(); await page.locator('[data-gx="ind-altro"]').click();
  await page.locator('[data-gx="menu-gg1"]').click();
  await expect(page.locator('.gx-quando')).toHaveText('Ieri');
  await page.locator('[data-gx="ind-altro"]').click(); await page.locator('[data-gx="menu-gg0"]').click();
  await expect(page.locator('.gx-quando')).toHaveText('Adesso');
  /* 3 e 6: il sole col tasto destro (Maiusc+F10 sul sole col fuoco) e il ⋯ del pannello: Apri la Bacheca solo con sessioni più vecchie */
  await page.locator('[data-gx="otto"]').click(); await page.locator('[data-gx="mostra-6"]').click();
  await expect(page.locator('.gx-pan h2')).toHaveText('Bottega');
  await expect(page.locator('[data-gx="menu-bacheca"]')).toBeVisible();
  await expect(page.locator('[data-gx="menu-apri-p"]')).toHaveCount(0);
  await expect(page.locator('.gx-faro')).toBeVisible();
  await page.locator('[data-gx="menu-bacheca"]').click();
  await expect(page.locator('[data-view="dashboard"]')).toBeVisible();
  await vaiGalaxy(page);
  await page.locator('[data-gx="otto"]').click(); await page.locator('[data-gx="mostra-3"]').click();
  await expect(page.locator('[data-gx="comp-frase"]')).toBeVisible();
  const [faro, frase] = await Promise.all([page.locator('.gx-faro').boundingBox(), page.locator('[data-gx="comp-frase"]').boundingBox()]);
  expect(faro.x).toBeLessThanOrEqual(frase.x); expect(faro.x + faro.width).toBeGreaterThanOrEqual(frase.x + frase.width);
  await page.keyboard.press('Escape'); await expect(page.locator('.gx-faro')).toHaveCount(0);
  await page.keyboard.press('Escape'); await expect(page.locator('.gx-pan')).toHaveCount(0);
  await page.locator('[data-gx="coda-n-s1"]').click(); await page.locator('[data-gx="pan-su"]').click();
  await expect(page.locator('.gx-pan h2')).toHaveText('Atlante');
  await page.locator('[data-gx="pan-altre"]').click();
  await expect(page.locator('[data-gx="menu-bacheca"]')).toHaveCount(0); /* Atlante non ha sessioni più vecchie */
  await page.keyboard.press('Escape');
  /* 7 e 8: le carte */
  await page.locator('[data-gx="otto"]').click(); await page.locator('[data-gx="mostra-7"]').click();
  await expect(page.locator('.gx-carta')).toContainText('Impostazioni');
  await page.keyboard.press('Escape'); await expect(page.locator('.gx-carta')).toHaveCount(0);
  await page.locator('[data-gx="otto"]').click(); await page.locator('[data-gx="mostra-8"]').click();
  await expect(page.locator('.gx-carta .gx-menuwin')).toContainText('Apri cartella con TALOS');
  await page.keyboard.press('Escape'); await expect(page.locator('.gx-carta')).toHaveCount(0);
});

test('GALAXY-WEB-08 Impostazioni: «Nuova sessione si apre in: Finestra · Galaxy», l aspetto e le 4 opzioni; con Galaxy il + apre la Galaxy', async ({ page }) => {
  await apri(page, { vista: 'sky' });
  await page.locator('#newSessionBtn').click();
  await expect(page.locator('[data-view="galaxy"]')).toBeVisible();
  await expect(page.locator('.cielo')).toHaveCount(0);
  await page.evaluate(() => {
    const voce = document.querySelector('.talos-sidebar [data-vaia="impostazioni"]'); const gruppo = voce?.closest('.td-nav-group');
    const testata = gruppo?.id ? document.querySelector(`.talos-sidebar [aria-controls="${gruppo.id}"]`) : null;
    if (testata?.getAttribute('aria-expanded') === 'false') testata.click();
    voce?.click(); window.__talosHarnessUiRuntime?.setSettingsSection?.('chat', { persist: false });
  });
  await expect(page.locator('[data-view="galaxy"]')).toBeHidden();
  await expect.poll(() => page.evaluate(() => document.querySelector('#newSessionViewSelect option[value="sky"]')?.textContent)).toBe('Galaxy');
  await expect(page.locator('[data-gx-impo] .settings-segmented__option')).toHaveCount(3);
  await expect(page.locator('[data-gx-impo] input[type="checkbox"]')).toHaveCount(4);
  await page.locator('[data-gx-impo] .settings-segmented__option[data-value="minimal"]').click();
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('talos.galaxy.v1')).aspetto)).toBe('minimal');
});

/* Le foto (1920×1080, chiaro e scuro, movimento ridotto): solo con TALOS_GALAXY_FOTO=<cartella>, mai nella corsa normale. */
const FOTO = process.env.TALOS_GALAXY_FOTO || '';
for (const tema of ['dark', 'light']) {
  test(`GALAXY-FOTO ${tema}`, async ({ page }) => {
    test.skip(!FOTO, 'foto solo a richiesta');
    await page.setViewportSize({ width: 1920, height: 1080 }); await page.emulateMedia({ reducedMotion: 'reduce', colorScheme: tema });
    await apri(page, { tema }); await vaiGalaxy(page);
    await page.waitForTimeout(600); await page.screenshot({ path: `${FOTO}/galaxy-mappa-${tema}.png` });
    await page.locator('[data-gx="coda-n-s1"]').click(); await page.locator('[data-gx="pan-su"]').click();
    await page.locator('[data-gx="comp-frase"]').click(); await page.locator('[data-gx="menu-s-accesso"]').click(); await page.locator('[data-gx="menu-s-accesso-Full access"]').click();
    await page.locator('[data-gx="comp"]').fill('Scrivi le prove del login'); await page.locator('[data-gx="comp"]').press('Enter');
    await expect(page.locator('.gx-fid')).toBeVisible(); await page.waitForTimeout(300);
    await page.screenshot({ path: `${FOTO}/galaxy-fiducia-${tema}.png` });
    await page.keyboard.press('Escape'); await page.keyboard.press('Escape');
    await page.locator('[data-gx="otto"]').click(); await page.waitForTimeout(300);
    await page.screenshot({ path: `${FOTO}/galaxy-otto-${tema}.png` });
    await page.locator('[data-gx="mostra-3"]').click(); await expect(page.locator('.gx-faro')).toBeVisible(); await page.waitForTimeout(300);
    await page.screenshot({ path: `${FOTO}/galaxy-mostrami-${tema}.png` });
    await page.keyboard.press('Escape'); await page.keyboard.press('Escape');
    await page.locator('[data-gx="v-elenco"]').click(); await page.waitForTimeout(300);
    await page.screenshot({ path: `${FOTO}/galaxy-elenco-${tema}.png` });
  });
}
