/*
 * Galaxy V2, cura dei lotti 5 e 6 (secondo giro, giudice v3287-v3295): i gialli G3-G8 nel prodotto intero (interruttore acceso, server di
 * prova, rete finta per elenco, export, fiducia e ripresa). Ogni prova è nata rossa sulla base 24e0b006a o uccide un mutante del bundle copiato
 * (G4, G5, G6, X3, X4, X6: mut/dist-mutante.mjs nella cartella dell autore).
 */
import { expect, test } from '@playwright/test';
import { accendiGalaxy } from './fixtures/galaxy-accesa.mjs';

const ora = Date.now(); const fa = (ms) => new Date(ora - ms).toISOString();
const CARTELLA = 'C:\\progetti\\atlante';
const SESSIONI = [
  { sessionId: 's1', nome: 'Rifare il login', progetto: 'Atlante', conclusa: true, ultimoEsito: 'successo', avviataAlle: fa(3_600_000), modello: 'z-ai/glm-5.3-flash' },
  { sessionId: 's2', nome: 'Pagina dei prezzi', progetto: 'Atlante', conclusa: true, ultimoEsito: 'errore', daRiprendere: 'errore', avviataAlle: fa(2 * 86_400_000), modello: 'z-ai/glm-5.3-flash' },
  { sessionId: 's3', nome: 'Revisione del parser', progetto: 'Faro', conclusa: true, ultimoEsito: 'errore', avviataAlle: fa(600_000), modello: 'openai/gpt-5.5' },
];
const CARTELLE = { s1: CARTELLA, s2: CARTELLA, s3: 'C:\\progetti\\faro' };

async function apri(page, { tema = null, ripresa = 500 } = {}) {
  const stato = { post: [], avvii: [], letture: [], riprese: [], impostazioni: [] };
  await page.route('**/api/v1/sessions', (r) => (r.request().method() === 'GET' ? r.fulfill({ json: { ok: true, data: { items: SESSIONI } } }) : r.fallback()));
  await page.route('**/api/v1/sessions/custom', (r) => { stato.avvii.push(r.request().postDataJSON?.() ?? null); return r.fulfill({ status: 503, json: { ok: false, error: { code: 'prova', message: 'prova' } } }); });
  await page.route('**/api/v1/sessions/*/export', (r) => { const id = r.request().url().split('/sessions/')[1].split('/')[0]; return r.fulfill({ json: { ok: true, data: { eventi: [{ type: 'RunStarted', contesto: { cartella: CARTELLE[id] } }] } } }); });
  await page.route('**/api/v1/sessions/*/resume', (r) => { stato.riprese.push(r.request().url().split('/sessions/')[1].split('/')[0]); return r.fulfill({ status: ripresa, json: { ok: false, error: { code: 'prova', message: 'giù' } } }); });
  await page.route('**/api/v1/sessions/*/settings', (r) => { stato.impostazioni.push(r.request().postDataJSON?.() ?? null); return r.fulfill({ json: { ok: true, data: {} } }); });
  await page.route('**/api/v1/folder-trust**', (r) => {
    if (r.request().method() === 'POST') { stato.post.push(r.request().postDataJSON()); return r.fulfill({ json: { ok: true, data: {} } }); }
    const c = new URL(r.request().url()).searchParams.get('cartellaLibera'); stato.letture.push(c); return r.fulfill({ json: { ok: true, data: { fidata: null, cartella: c } } });
  });
  /* interruttore unico (giudice v3308): la vista nasce se il server la dà; il server di prova la tiene spenta, qui risponde «accesa» */
  await accendiGalaxy(page); /* l'interruttore unico: il Doctor dice accesa (L10-A; prima era la sonda della storia) */
  await page.addInitScript((m) => {
    try {
      localStorage.setItem('talos.labs.galaxyV2', '1');
      localStorage.setItem('talos.harness.desktop.settings.v1', JSON.stringify({ appearance: { uiLanguage: 'it', ...(m ? { colorMode: m } : {}) } }));
    } catch { /* senza memoria la prova lo dice da sola */ }
  }, tema);
  await page.goto('/');
  await page.waitForFunction(() => window.__talosHarnessUiRuntime);
  await page.locator('#talosAvvio').waitFor({ state: 'detached', timeout: 8000 });
  await page.locator('[data-gx-nav]').click(); await expect(page.locator('.gx-vista')).toBeVisible();
  return stato;
}
const sessione = async (page, nome) => { await page.locator('[data-gx="v-elenco"]').click(); await page.locator('.gx-albero .gx-tr', { hasText: nome }).first().click(); await expect(page.locator('.gx-pan h2')).toHaveText(nome); };
const progetto = async (page, nome) => { await page.locator('[data-gx="v-elenco"]').click(); await page.locator('.gx-albero [data-id^="s:"] > .gx-tr', { hasText: nome }).click(); await expect(page.locator('.gx-pan h2')).toHaveText(nome); };
const pieno = async (page) => {
  await page.locator('[data-gx="comp-frase"]').click(); await page.locator('[data-gx="menu-s-accesso"]').click(); await page.locator('[data-gx="menu-s-accesso-Full access"]').click();
  await expect(page.locator('.gx-menu')).toHaveCount(0);
};
const attivo = (page) => page.evaluate(() => document.activeElement?.dataset?.gx ?? document.activeElement?.tagName ?? null);

test.use({ viewport: { width: 1440, height: 860 } });

test('GALAXY-CURA-G3 il pannello del pianeta mostra il nome del modello come la Board, mai la targa', async ({ page }) => {
  await apri(page); await sessione(page, 'Rifare il login');
  const modello = page.locator('.gx-pan .gx-numeri b').first();
  await expect(modello).toHaveText('glm-5.3-flash');
  await expect(page.locator('.gx-pan')).not.toContainText('z-ai/');
});

test('GALAXY-CURA-G4 minimappa fissata e pannello aperto dopo: una mossa della camera non la riporta in cima, il primo Esc chiude il pannello', async ({ page }) => {
  await apri(page);
  await page.locator('.gx-tela').focus(); await page.keyboard.press('m');
  await expect(page.locator('.gx-mini [data-gx="mini-x"]')).toBeVisible();
  await sessione(page, 'Rifare il login'); await page.locator('[data-gx="v-mappa"]').click();
  await expect(page.locator('.gx-pan')).toBeVisible();
  /* la mossa della camera da un gesto vero: la rotella sulla mappa */
  const tela = await page.locator('.gx-tela').boundingBox();
  await page.mouse.move(tela.x + tela.width * 0.35, tela.y + tela.height * 0.5);
  for (let i = 0; i < 4; i += 1) { await page.mouse.wheel(0, -240); await page.waitForTimeout(120); }
  await page.waitForTimeout(500);
  await page.locator('.gx-tela').focus();
  await page.keyboard.press('Escape');
  await expect(page.locator('.gx-pan')).toHaveCount(0);
  await expect(page.locator('.gx-mini [data-gx="mini-x"]')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('.gx-mini [data-gx="mini-x"]')).toBeHidden();
});

test('GALAXY-CURA-G5 Riprendi dalla mappa: lo stesso cancello del ▶ di oggi, la lingua allineata, l errore di ripresa (mai quello dello Stop)', async ({ page }) => {
  const stato = await apri(page);
  /* s2 ha un giro da riprendere (daRiprendere del server): la ripresa parte da resumeSession, che prima allinea la lingua */
  await sessione(page, 'Pagina dei prezzi');
  await page.locator('[data-gx="pan-riprendi"]').click();
  await expect.poll(() => stato.riprese).toEqual(['s2']);
  expect(stato.impostazioni.some((c) => c && 'linguaInterfaccia' in c)).toBe(true);
  const toast = page.locator('#regioneToast [data-c="Toast"]');
  await expect(toast.filter({ hasText: 'Resume non riuscito' })).toHaveCount(1);
  await expect(toast.filter({ hasText: 'Stop non riuscito' })).toHaveCount(0);
  /* s3: errore ma niente da riprendere secondo il server: il ▶ di oggi è spento, e qui niente parte */
  await page.locator('[data-gx-nav]').click(); await expect(page.locator('.gx-vista')).toBeVisible();
  await sessione(page, 'Revisione del parser');
  await page.locator('[data-gx="pan-riprendi"]').click();
  await expect(toast.filter({ hasText: 'Niente da riprendere' })).toHaveCount(1);
  await page.waitForTimeout(400);
  expect(stato.riprese).toEqual(['s2']);
});

test('GALAXY-CURA-G6 un messaggio che la chat non manda (comando /settings sbagliato): la Galaxy dice «Non è partita», mai partita', async ({ page }) => {
  await apri(page); await progetto(page, 'Atlante');
  await page.locator('[data-gx="comp"]').fill('/settings vocechenonesiste=1');
  await page.locator('[data-gx="comp-avvia"]').click();
  await expect(page.locator('#talosAnnunciAttivita')).toHaveText(/Non è partita: non è stato inviato niente/u); /* cura 6 (G5-3): la regione viva dell app */
});

test('GALAXY-CURA-X3 carta aperta su Atlante, poi un altro progetto: la carta si chiude e niente parte', async ({ page }) => {
  const stato = await apri(page); await progetto(page, 'Atlante'); await pieno(page);
  await page.locator('[data-gx="comp"]').fill('A'); await page.locator('[data-gx="comp-avvia"]').click();
  await expect(page.locator('.gx-fid')).toBeVisible();
  await progetto(page, 'Faro');
  await expect(page.locator('.gx-fid')).toHaveCount(0);
  await page.waitForTimeout(300);
  expect(stato.post).toEqual([]); expect(stato.avvii).toEqual([]);
  /* la carta di Atlante è chiusa davvero, non solo tolta dallo schermo: su Faro Avvia chiede per la SUA cartella, e Atlante non la ritrova */
  await pieno(page); await page.locator('[data-gx="comp"]').fill('F'); await page.locator('[data-gx="comp-avvia"]').click();
  await expect(page.locator('.gx-fid')).toBeVisible();
  expect(stato.letture).toEqual([CARTELLA, CARTELLE.s3]);
  await page.keyboard.press('Escape'); await expect(page.locator('.gx-fid')).toHaveCount(0);
  await progetto(page, 'Atlante');
  await expect(page.locator('.gx-fid')).toHaveCount(0);
});

test('GALAXY-CURA-X4 doppio clic su Avvia: una sola carta e una sola domanda al server', async ({ page }) => {
  const stato = await apri(page); await progetto(page, 'Atlante'); await pieno(page);
  await page.locator('[data-gx="comp"]').fill('A');
  await page.locator('[data-gx="comp-avvia"]').dblclick();
  await expect(page.locator('.gx-fid')).toBeVisible(); await page.waitForTimeout(400);
  await expect(page.locator('.gx-fid')).toHaveCount(1);
  expect(stato.letture).toEqual([CARTELLA]);
});

test('GALAXY-CURA-X6 carta aperta, poi un altra schermata e ritorno: la carta non resta, niente parte', async ({ page }) => {
  const stato = await apri(page); await progetto(page, 'Atlante'); await pieno(page);
  await page.locator('[data-gx="comp"]').fill('A'); await page.locator('[data-gx="comp-avvia"]').click();
  await expect(page.locator('.gx-fid')).toBeVisible();
  await page.locator('.talos-sidebar [data-vaia="board"]').click();
  await expect(page.locator('[data-view="galaxy"]')).toBeHidden();
  await page.locator('[data-gx-nav]').click(); await expect(page.locator('.gx-vista')).toBeVisible();
  await expect(page.locator('.gx-fid')).toHaveCount(0);
  await page.waitForTimeout(300);
  expect(stato.post).toEqual([]); expect(stato.avvii).toEqual([]);
});

test('GALAXY-CURA-G8a il campo di ricerca senza la × nativa', async ({ page }) => {
  await apri(page);
  await page.locator('[data-gx="cerca"]').fill('zzz');
  /* la pseudo-parte nativa non si legge con getComputedStyle (risponde col display del campo): si legge la regola che la toglie, nel CSS servito */
  const regola = await page.evaluate(() => { for (const f of document.styleSheets) { let r; try { r = [...f.cssRules]; } catch { continue; }
    for (const x of r) if (x.selectorText?.includes('.gx-cerca input::-webkit-search-cancel-button')) return { display: x.style.display, aspetto: x.style.appearance }; } return null; });
  expect(regola).toEqual({ display: 'none', aspetto: 'none' });
});

test('GALAXY-CURA-G8b le 4 opzioni in Impostazioni sono interruttori come le altre righe (talos-switch con etichetta)', async ({ page }) => {
  await apri(page);
  await page.evaluate(() => {
    const voce = document.querySelector('.talos-sidebar [data-vaia="impostazioni"]'); const gruppo = voce?.closest('.td-nav-group');
    const testata = gruppo?.id ? document.querySelector(`.talos-sidebar [aria-controls="${gruppo.id}"]`) : null;
    if (testata?.getAttribute('aria-expanded') === 'false') testata.click(); voce?.click(); window.__talosHarnessUiRuntime?.setSettingsSection?.('chat', { persist: false });
  });
  await expect(page.locator('[data-gx-impo] input[type="checkbox"]')).toHaveCount(4);
  const righe = await page.locator('[data-gx-impo] input[type="checkbox"]').evaluateAll((l) => l.map((c) => ({
    switch: c.classList.contains('talos-switch'), ruolo: c.getAttribute('role'), etichetta: c.labels?.[0]?.textContent?.trim() || '', riga: !!c.closest('.talos-setting') })));
  expect(righe).toHaveLength(4);
  for (const r of righe) { expect(r.switch).toBe(true); expect(r.ruolo).toBe('switch'); expect(r.riga).toBe(true); expect(r.etichetta.length).toBeGreaterThan(2); }
});

test('GALAXY-CURA-G8c «Mostrami 7» dal foglio, poi Esc sulla carta: il fuoco torna al bottone del foglio, mai sul corpo della pagina', async ({ page }) => {
  await apri(page);
  await page.locator('[data-gx="otto"]').click(); await expect(page.locator('.gx-otto')).toBeVisible();
  await page.locator('[data-gx="mostra-7"]').focus(); await page.keyboard.press('Enter');
  await expect(page.locator('.gx-carta')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('.gx-carta')).toHaveCount(0);
  await expect.poll(() => attivo(page)).toBe('otto');
});
