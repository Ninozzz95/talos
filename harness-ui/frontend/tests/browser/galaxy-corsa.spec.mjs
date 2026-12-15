/*
 * Galaxy V2, la scelta d'accesso fatta MENTRE la casella aspetta (cura 4 dei lotti 5-6; revisione accesso giro 3, R1-bis; giudice v3298).
 * R1-bis: l'accesso con cui la sessione parte si legge una volta sola, al momento di partire, dalla scelta che la frase mostra; se la persona
 *   cambia l'accesso mentre si legge la fiducia della cartella (o mentre il Sì si salva), non parte niente e lo si dice. Q14 (cartella mai
 *   chiesta) e Q15 (cartella già fidata) da ciascuno dei tre livelli di serie; REV3-C1 e REV3-C2 del revisore accesso e REV3-CORSA del
 *   revisore prove, nell'app vera con la lettura della fiducia rallentata ad arte.
 * G-a: un modello scelto a carta aperta vale per quell'avvio. G-b: dopo il No l'annuncio dice che la sessione è trattenuta; Esc dopo un Sì
 *   che si stava salvando dice che la cartella è fidata e che non è partito niente. G-c: «Torna alle scelte di sempre» a carta aperta conta
 *   come scelta (Q09b: da Chiede prima ad Accesso pieno, poi le scelte di sempre: si torna al livello di serie, mai a Chiede prima).
 */
import { expect, test } from '@playwright/test';
import { accendiGalaxy } from './fixtures/galaxy-accesa.mjs';

const ora = Date.now();
const fa = (ms) => new Date(ora - ms).toISOString();
const SESSIONI = [
  { sessionId: 's1', nome: 'Rifare il login', progetto: 'Atlante', conclusa: true, ultimoEsito: 'successo', avviataAlle: fa(3_600_000), modello: 'z-ai/glm-5.3-flash' },
];
const CARTELLA = 'C:\\progetti\\atlante';
const PIENO = 'Full access';
const NOMI = { 'Read only': 'Solo lettura', 'Workspace write': 'Scrive nel progetto', 'On request': 'Chiede prima', 'Full access': 'Accesso pieno' }; /* chat.foot.permission.* */
const LIVELLI = ['Read only', 'Workspace write', PIENO];
const pausa = (ms) => new Promise((ok) => { setTimeout(ok, ms); });

/* `nasce`: la sessione nasce davvero (cura 5: l annuncio legge la riga della sessione nata, come la scrive il server: col No Chiede prima,
   non fidata, trattenuta, galaxy-annuncio-server.test.mjs); di serie il server la rifiuta (503) e non nasce niente */
async function apri(page, { predefinito = 'Workspace write', ritardoLeggi = 0, ritardoSalva = 0, fidata = null, modelli = null, nasce = false } = {}) {
  const stato = { fidate: new Map(fidata === null ? [] : [[CARTELLA, fidata]]), post: [], avvii: [], letture: [], nata: null };
  await page.route('**/api/v1/sessions', (r) => (r.request().method() === 'GET' ? r.fulfill({ json: { ok: true, data: { items: [...SESSIONI, ...(stato.nata ? [stato.nata] : [])] } } }) : r.fallback()));
  await page.route('**/api/v1/sessions/custom', (r) => {
    const corpo = r.request().postDataJSON?.() ?? null; stato.avvii.push(corpo);
    if (!nasce) return r.fulfill({ status: 503, json: { ok: false, error: { code: 'prova', message: 'prova' } } });
    const f = stato.fidate.get(CARTELLA);
    const campi = corpo?.permessi !== PIENO ? { permessi: corpo?.permessi } : f === true ? { permessi: PIENO } : f === false ? { permessi: 'On request', cartellaNonFidata: true, pienoTrattenuto: true } : { permessi: 'On request', fiduciaDaChiedere: true, pienoTrattenuto: true };
    stato.nata = { sessionId: 'nata', nome: 'Prova', progetto: 'Atlante', conclusa: false, ultimoEsito: null, avviataAlle: new Date().toISOString(), ...campi };
    return r.fulfill({ json: { ok: true, data: { sessionId: 'nata' } } });
  });
  if (nasce) await page.route('**/api/v1/sessions/nata/**', (r) => r.fulfill({ status: 404, json: { ok: false, error: { code: 'NOT_FOUND', message: 'prova' } } }));
  await page.route('**/api/v1/sessions/*/export', (r) => r.fulfill({ json: { ok: true, data: { eventi: [{ type: 'RunStarted', contesto: { cartella: CARTELLA } }] } } }));
  /* G-a: due modelli nel catalogo (la casella propone il modello di serie più quelli del catalogo, modelliPerIlCielo) */
  if (modelli) await page.route('**/api/v1/models', (r) => (r.request().method() === 'GET' ? r.fulfill({ json: { ok: true, data: { modelli, daCache: true } } }) : r.fallback()));
  await page.route('**/api/v1/folder-trust**', async (r) => {
    if (r.request().method() === 'POST') {
      const b = r.request().postDataJSON(); if (ritardoSalva) await pausa(ritardoSalva);
      stato.post.push(b); stato.fidate.set(b.cartellaLibera, b.fidata); return r.fulfill({ json: { ok: true, data: { fidata: b.fidata } } });
    }
    const c = new URL(r.request().url()).searchParams.get('cartellaLibera'); stato.letture.push(c); if (ritardoLeggi) await pausa(ritardoLeggi);
    return r.fulfill({ json: { ok: true, data: { fidata: stato.fidate.has(c) ? stato.fidate.get(c) : null, cartella: c } } });
  });
  /* interruttore unico (giudice v3308): la vista nasce se il server la dà; il server di prova la tiene spenta, qui risponde «accesa» */
  await accendiGalaxy(page); /* l'interruttore unico: il Doctor dice accesa (L10-A; prima era la sonda della storia) */
  await page.addInitScript(({ p, m }) => {
    /* ogni accesso che la pagina mette nello stato passa dal gancio dell ospite (aggiornaPillolaPermessi): qui si registra */
    window.__accessi = []; window.__talosHarnessHostPermissionChange = (a) => { window.__accessi.push(a); };
    localStorage.setItem('talos.labs.galaxyV2', '1');
    localStorage.setItem('talos.harness.desktop.settings.v1', JSON.stringify({ ...(m ? { version: 1 } : {}), appearance: { uiLanguage: 'it' }, chat: { permissions: p, ...(m ? { model: m } : {}) } }));
  }, { p: predefinito, m: modelli ? modelli[0].id : null });
  await page.goto('/');
  await page.waitForFunction(() => window.__talosHarnessUiRuntime);
  await page.locator('#talosAvvio').waitFor({ state: 'detached', timeout: 8000 });
  await page.locator('[data-gx-nav]').click(); await expect(page.locator('.gx-vista')).toBeVisible();
  await page.locator('[data-gx="v-elenco"]').click(); await page.locator('.gx-albero [data-id^="s:"] > .gx-tr', { hasText: 'Atlante' }).click();
  await expect(page.locator('.gx-pan h2')).toHaveText('Atlante');
  return stato;
}
const attivo = (page) => page.evaluate(() => document.activeElement?.dataset?.gx ?? document.activeElement?.tagName ?? null);
const frase = (page) => page.locator('[data-gx="comp-frase"]');
const carta = (page) => page.locator('.gx-pan .gx-fid');
/* cura 6 (G5-3): l esito di Avvia va nella regione viva dell app (components/attivita-segmento.js), visibile anche nella chat */
const annuncio = (page) => page.locator('#talosAnnunciAttivita');
const menuScelta = async (page, voce) => {
  await frase(page).click(); await page.locator(`[data-gx="menu-${voce}"]`).click();
};
const accesso = async (page, valore) => {
  await menuScelta(page, 's-accesso'); await page.locator(`[data-gx="menu-s-accesso-${valore}"]`).click();
  await expect(page.locator('.gx-menu')).toHaveCount(0); await expect.poll(() => attivo(page)).toMatch(/^comp/);
};
const accessiDa = (page, n0) => page.evaluate((n) => window.__accessi.slice(n), n0);
/* la sessione nasce con UN accesso: quello che la pagina mette nello stato (avviaSessionePendente e la porta avvia) e, se arriva, il corpo di startCustomSession */
const parteCon = async (page, stato, atteso, gesto) => {
  const n0 = await page.evaluate(() => window.__accessi.length);
  await gesto();
  await expect(page.locator('[data-view="chat"]')).toBeVisible();
  await expect.poll(() => accessiDa(page, n0)).not.toEqual([]);
  expect(new Set(await accessiDa(page, n0))).toEqual(new Set([atteso]));
  for (const a of stato.avvii) expect(a?.permessi).toBe(atteso);
};
const avvia = (page) => page.locator('[data-gx="comp-avvia"]').click();

test.use({ viewport: { width: 1440, height: 860 } });

/* ---------- R1-bis: Q14 e Q15 da ciascuno dei tre livelli di serie ---------- */
for (const predefinito of LIVELLI) for (const [q, fidata] of [['Q14', null], ['Q15', true]]) {
  test(`GALAXY-CORSA-01 R1-bis ${q} (di serie ${predefinito}, cartella ${fidata ? 'già fidata' : 'mai chiesta'}): Solo lettura scelta mentre si legge la fiducia: niente parte, niente carta, lo si dice`, async ({ page }) => {
    const stato = await apri(page, { predefinito, ritardoLeggi: 1500, fidata });
    if (predefinito !== PIENO) await accesso(page, PIENO);
    await page.locator('[data-gx="comp"]').fill('Scrivi le prove del login');
    const n0 = await page.evaluate(() => window.__accessi.length);
    await avvia(page);
    await expect.poll(() => stato.letture.length).toBe(1);
    await accesso(page, 'Read only');
    await expect(frase(page)).toContainText(NOMI['Read only']);
    await page.waitForTimeout(2200); /* la lettura finisce (1,5 s) e il cancello decide */
    await expect(carta(page)).toHaveCount(0);
    expect(await accessiDa(page, n0), 'nessun accesso messo nello stato: non è partito niente').toEqual([]);
    expect(stato.avvii).toEqual([]); expect(stato.post).toEqual([]);
    await expect(frase(page)).toContainText(NOMI['Read only']);
    await expect(annuncio(page)).toHaveText(`Non è partito niente: l’accesso resta ${NOMI['Read only']}, come hai scelto.`);
    await expect(page.locator('[data-gx="comp"]')).toHaveValue('Scrivi le prove del login');
    /* il secondo Avvia parte con la scelta che la frase mostra, senza carta */
    await parteCon(page, stato, 'Read only', () => avvia(page));
    expect(stato.post).toEqual([]);
  });
}

/* ---------- le prove dei revisori del giro 3, nell app vera ---------- */
for (const [id, fidata] of [['REV3-C1 cartella mai chiesta', null], ['REV3-C2 cartella già fidata', true]]) {
  test(`GALAXY-CORSA-02 ${id} (revisore accesso): Solo lettura scelta mentre si legge la fiducia: la sessione non parte in Accesso pieno`, async ({ page }) => {
    const stato = await apri(page, { ritardoLeggi: 2500, fidata });
    await accesso(page, PIENO);
    await page.locator('[data-gx="comp"]').fill('Scrivi le prove del login');
    const n0 = await page.evaluate(() => window.__accessi.length);
    await avvia(page);
    await expect.poll(() => stato.letture.length).toBe(1);
    await accesso(page, 'Read only');
    await expect(frase(page)).toContainText(NOMI['Read only']);
    const t0 = Date.now();
    if (fidata === null) { const vista = await carta(page).waitFor({ state: 'visible', timeout: 3500 }).then(() => true, () => false); if (vista) await carta(page).locator('[data-fiducia-si]').click(); }
    await page.waitForTimeout(Math.max(0, 3500 - (Date.now() - t0)));
    expect(await accessiDa(page, n0)).not.toContain(PIENO);
    expect(stato.avvii.map((a) => a?.permessi ?? null)).not.toContain(PIENO);
    expect(await accessiDa(page, n0), 'e non parte niente').toEqual([]);
  });
}
test('GALAXY-CORSA-03 REV3-CORSA (revisore prove): Accesso pieno, Avvia, lettura lenta, Solo lettura a mano: niente parte in Accesso pieno, niente carta', async ({ page }) => {
  const stato = await apri(page, { ritardoLeggi: 2500 });
  await accesso(page, PIENO);
  await page.locator('[data-gx="comp"]').fill('Scrivi le prove del login');
  await avvia(page);
  await accesso(page, 'Read only');
  await expect(frase(page)).toContainText(NOMI['Read only']);
  const cartaVista = await carta(page).waitFor({ state: 'visible', timeout: 4000 }).then(() => true, () => false);
  expect(cartaVista, 'la carta dell Accesso pieno non arriva sotto la frase «Solo lettura»').toBe(false);
  expect(stato.avvii.map((a) => a?.permessi)).not.toContain(PIENO);
});

/* ---------- una scelta fatta mentre il Sì si salva (l attesa della carta) ---------- */
test('GALAXY-CORSA-04 R1-bis e G-b: Sì, poi Solo lettura mentre il Sì si salva: non parte niente, la cartella resta fidata e lo si dice', async ({ page }) => {
  const stato = await apri(page, { ritardoSalva: 1200 });
  await accesso(page, PIENO);
  await page.locator('[data-gx="comp"]').fill('Prova');
  const n0 = await page.evaluate(() => window.__accessi.length);
  await avvia(page); await expect(carta(page)).toBeVisible();
  await carta(page).locator('[data-fiducia-si]').click();
  await accesso(page, 'Read only');
  await expect.poll(() => stato.post.length, { timeout: 4000 }).toBe(1);
  await page.waitForTimeout(500);
  expect(stato.post).toEqual([{ cartellaLibera: CARTELLA, fidata: true }]);
  expect(await accessiDa(page, n0)).toEqual([]); expect(stato.avvii).toEqual([]);
  await expect(frase(page)).toContainText(NOMI['Read only']);
  await expect(annuncio(page)).toHaveText(`La cartella è segnata come fidata. Non è partito niente: l’accesso è ${NOMI['Read only']}.`);
  await parteCon(page, stato, 'Read only', () => avvia(page));
});

/* ---------- G-b ---------- */
test('GALAXY-CORSA-05 G-b: dopo il No la sessione parte trattenuta e l annuncio lo dice (mai «Avviata in Accesso pieno»)', async ({ page }) => {
  /* con un modello scelto: senza, il primo messaggio non parte (submitPrompt, «nessun modello predefinito») e l annuncio direbbe quello */
  const stato = await apri(page, { modelli: [{ id: 'z-ai/glm-5.3-flash', nome: 'GLM 5.3 Flash' }], nasce: true });
  await accesso(page, PIENO);
  await page.locator('[data-gx="comp"]').fill('Prova');
  await avvia(page); await expect(carta(page)).toBeVisible();
  const n0 = await page.evaluate(() => window.__accessi.length);
  await carta(page).locator('[data-fiducia-no]').click();
  await expect.poll(() => accessiDa(page, n0)).not.toEqual([]);
  expect(stato.post).toEqual([{ cartellaLibera: CARTELLA, fidata: false }]);
  await expect(annuncio(page)).toHaveText('Non fidata: istruzioni spente, l’Accesso pieno chiede prima di modificare.');
});
test('GALAXY-CORSA-06 G-b Q18: Sì e poi Esc mentre si salva: non parte niente, l annuncio dice che la cartella è fidata', async ({ page }) => {
  const stato = await apri(page, { ritardoSalva: 1200 });
  await accesso(page, PIENO);
  await page.locator('[data-gx="comp"]').fill('Prova');
  const n0 = await page.evaluate(() => window.__accessi.length);
  await avvia(page); await expect(carta(page)).toBeVisible();
  await carta(page).locator('[data-fiducia-si]').click();
  await page.keyboard.press('Escape');
  await expect(carta(page)).toHaveCount(0);
  await expect.poll(() => stato.post.length, { timeout: 4000 }).toBe(1);
  await page.waitForTimeout(500);
  expect(await accessiDa(page, n0)).toEqual([]); expect(stato.avvii).toEqual([]);
  /* l accesso torna a quello di prima dell avvio: le scelte di sempre (Scrive nel progetto), e l annuncio lo nomina */
  await expect(frase(page)).toContainText('Il tuo modello e il tuo accesso di sempre');
  await expect(annuncio(page)).toHaveText(`La cartella è segnata come fidata. Non è partito niente: l’accesso è ${NOMI['Workspace write']}.`);
  await expect(page.locator('[data-gx="comp"]')).toHaveValue('Prova');
});

/* ---------- G-c: «Torna alle scelte di sempre» conta come scelta (mutante bY1) ---------- */
for (const predefinito of LIVELLI) {
  test(`GALAXY-CORSA-07 G-c Q09b (di serie ${predefinito}): Chiede prima, Accesso pieno, carta, «Torna alle scelte di sempre»: si torna a ${predefinito}, mai a Chiede prima`, async ({ page }) => {
    const stato = await apri(page, { predefinito });
    await accesso(page, 'On request'); await accesso(page, PIENO);
    await page.locator('[data-gx="comp"]').fill('Prova');
    await avvia(page); await expect(carta(page)).toBeVisible();
    await menuScelta(page, 's-predef');
    await expect(carta(page)).toHaveCount(0);
    await page.waitForTimeout(400); /* la promessa della carta chiusa si scioglie dopo il clic: le scelte di sempre devono restare */
    await expect(frase(page)).toContainText('Il tuo modello e il tuo accesso di sempre');
    await expect(frase(page)).not.toContainText(NOMI['On request']);
    expect(stato.avvii).toEqual([]); expect(stato.post).toEqual([]);
    if (predefinito === PIENO) { await avvia(page); await expect(carta(page)).toBeVisible(); expect(stato.avvii).toEqual([]); return; }
    await parteCon(page, stato, predefinito, () => avvia(page));
    await expect(carta(page)).toHaveCount(0);
  });
}

/* ---------- G-a: il modello scelto a carta aperta vale per quell avvio (Q10) ---------- */
test('GALAXY-CORSA-08 G-a Q10: a carta aperta un altro modello, poi Sì: la sessione parte col modello che la frase mostra', async ({ page }) => {
  const stato = await apri(page, { modelli: [{ id: 'z-ai/glm-5.3-flash', nome: 'GLM 5.3 Flash' }, { id: 'openai/gpt-5.5-mini', nome: 'GPT 5.5 mini' }] });
  await accesso(page, PIENO);
  await page.locator('[data-gx="comp"]').fill('Prova');
  await avvia(page); await expect(carta(page)).toBeVisible();
  await menuScelta(page, 's-modello');
  const voci = await page.locator('[data-gx^="menu-s-modello-"]').evaluateAll((l) => l.map((e) => e.dataset.gx));
  console.log(`GALAXY-CORSA-08 modelli nel menu ${JSON.stringify(voci)}`);
  await page.locator('[data-gx="menu-s-modello-openai/gpt-5.5-mini"]').click();
  await expect(carta(page)).toBeVisible(); /* il modello non tocca la fiducia: la carta resta */
  const scritto = (await frase(page).textContent()) ?? '';
  expect(scritto).toContain('GPT');
  await carta(page).locator('[data-fiducia-si]').click();
  await expect(page.locator('[data-view="chat"]')).toBeVisible();
  await expect.poll(() => page.locator('[data-open-sheet="model"] .talos-chip__label').first().textContent()).toContain(scritto.split(' · ')[0]);
  for (const a of stato.avvii) expect(a?.modello ?? a?.model).toBe('openai/gpt-5.5-mini');
});

/* ---------- R1-bis: la partenza legge la frase AL MOMENTO di partire (mai un valore tenuto dall inizio dell avvio) ---------- */
test('GALAXY-CORSA-09 R1-bis: Accesso pieno di serie, il predefinito diventa Solo lettura mentre si legge la fiducia: parte in Solo lettura, come dice la frase', async ({ page }) => {
  const stato = await apri(page, { predefinito: PIENO, ritardoLeggi: 1500, fidata: true });
  await page.locator('[data-gx="comp"]').fill('Prova');
  const n0 = await page.evaluate(() => window.__accessi.length);
  await avvia(page);
  await expect.poll(() => stato.letture.length).toBe(1);
  await page.evaluate(() => { const k = 'talos.harness.desktop.settings.v1'; const v = JSON.parse(localStorage.getItem(k) || '{}'); localStorage.setItem(k, JSON.stringify({ ...v, chat: { ...(v.chat ?? {}), permissions: 'Read only' } })); });
  await expect(page.locator('[data-view="chat"]')).toBeVisible({ timeout: 6000 });
  await expect.poll(() => accessiDa(page, n0)).not.toEqual([]);
  expect(new Set(await accessiDa(page, n0)), 'parte con ciò che la frase mostra adesso, mai l Accesso pieno dell inizio').toEqual(new Set(['Read only']));
  for (const a of stato.avvii) expect(a?.permessi).toBe('Read only');
});
test('GALAXY-CORSA-10 R1-bis Q14b: Solo lettura e di nuovo Accesso pieno mentre si legge la fiducia: è un cambio, la carta di quell avvio non arriva e non parte niente', async ({ page }) => {
  const stato = await apri(page, { ritardoLeggi: 1500 });
  await accesso(page, PIENO);
  await page.locator('[data-gx="comp"]').fill('Prova');
  const n0 = await page.evaluate(() => window.__accessi.length);
  await avvia(page);
  await expect.poll(() => stato.letture.length).toBe(1);
  await accesso(page, 'Read only'); await accesso(page, PIENO);
  await page.waitForTimeout(2000);
  await expect(carta(page)).toHaveCount(0);
  expect(await accessiDa(page, n0)).toEqual([]); expect(stato.avvii).toEqual([]); expect(stato.post).toEqual([]);
  await expect(annuncio(page)).toHaveText(`Non è partito niente: l’accesso resta ${NOMI[PIENO]}, come hai scelto.`);
  /* il prossimo Avvia chiede la carta, come sempre con l Accesso pieno */
  await avvia(page); await expect(carta(page)).toBeVisible(); expect(stato.avvii).toEqual([]);
});
