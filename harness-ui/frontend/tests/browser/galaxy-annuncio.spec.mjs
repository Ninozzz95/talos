/*
 * Galaxy V2, cura 5 dei lotti 5-6 (revisione accesso giro 4: ROSSO r1 e GIALLO g1; giudice v3301, variante A), nell'app vera con l'interruttore
 * acceso. L'annuncio dopo Avvia dice SOLO ciò che il server ha deciso per la sessione nata: la porta avvia aspetta la nascita
 * (`startCustomSession` restituisce il `sessionId`) e legge la riga della sessione nell'elenco, la stessa forma dell'istantanea
 * (`permessi`, `pienoTrattenuto`, `cartellaNonFidata`: session-registry.mjs `campiDellaFiducia`, provata dal vero in
 * harness-ui/tests/galaxy-annuncio-server.test.mjs). Qui il server risponde con quella forma.
 * R4-E1 (lettura della fiducia fallita) e R4-E2 (cartella utente o disco intero): copiate dal revisore e portate qui da ciascuno dei tre
 * livelli di serie. Istantanea assente o illeggibile: mai un livello. Errore del server: «Non è partita». g1: Esc (pannello chiuso) o vista
 * nascosta MENTRE si legge la fiducia, su cartella fidata e mai chiesta: non parte niente e lo si dice.
 * Nessun `test.use` della finestra: le due misure del brief (1024×640 e 1920×1080) le dà la configurazione della corsa.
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
const MODELLI = [{ id: 'z-ai/glm-5.3-flash', nome: 'GLM 5.3 Flash' }];
const pausa = (ms) => new Promise((ok) => { setTimeout(ok, ms); });
const TESTO = Object.freeze({
  pieno: 'Avviata in Accesso pieno.',
  trattenutaNo: 'Non fidata: istruzioni spente, l’Accesso pieno chiede prima di modificare.',
  trattenutaChiede: 'Avviata: l’Accesso pieno aspetta che ti fidi della cartella nella chat, intanto chiede prima di modificare.',
  barra: 'Avviata: controlla l’accesso nella barra della chat.',
  nonInviato: 'Non è partita: non è stato inviato niente',
});

/* la riga della sessione nata come la scrive il server (elenca + campiDellaFiducia): Accesso pieno chiesto su una cartella mai chiesta o
   troppo larga ⇒ Chiede prima, trattenuta, da chiedere; col No ⇒ Chiede prima, non fidata, trattenuta; fidata ⇒ Accesso pieno */
function rigaDelServer(corpo, fidata, soloConv) {
  const base = { sessionId: 'nata', nome: corpo?.consegna ?? 'nata', progetto: 'Atlante', conclusa: false, ultimoEsito: null, avviataAlle: new Date().toISOString(), modello: corpo?.modello ?? null };
  if (corpo?.permessi !== PIENO) return { ...base, permessi: corpo?.permessi ?? 'Workspace write' };
  if (fidata === true && !soloConv) return { ...base, permessi: PIENO };
  if (fidata === false) return { ...base, permessi: 'On request', cartellaNonFidata: true, pienoTrattenuto: true };
  return { ...base, permessi: 'On request', fiduciaDaChiedere: true, pienoTrattenuto: true, ...(soloConv ? { fiduciaSoloConversazione: true } : {}) };
}

async function apri(page, { predefinito = 'Workspace write', ritardoLeggi = 50, fidata = null, errore = false, soloConv = false, nascita = 'server', istantanea = 'riga' } = {}) {
  const stato = { fidate: new Map(fidata === null ? [] : [[CARTELLA, fidata]]), post: [], avvii: [], letture: [], nata: null };
  await page.route('**/api/v1/sessions', (r) => {
    if (r.request().method() !== 'GET') return r.fallback();
    if (stato.nata && istantanea === 'elencoFallito') return r.fulfill({ status: 500, json: { ok: false, error: { code: 'INTERNAL', message: 'prova' } } });
    const nata = stato.nata && istantanea === 'riga' ? [stato.nata] : stato.nata && istantanea === 'rotta' ? [{ ...stato.nata, permessi: 'Tutto' }] : [];
    return r.fulfill({ json: { ok: true, data: { items: [...SESSIONI, ...nata] } } });
  });
  await page.route('**/api/v1/sessions/custom', (r) => {
    const corpo = r.request().postDataJSON?.() ?? null; stato.avvii.push(corpo);
    if (nascita === 'errore') return r.fulfill({ status: 503, json: { ok: false, error: { code: 'prova', message: 'prova' } } });
    stato.nata = rigaDelServer(corpo, stato.fidate.has(CARTELLA) ? stato.fidate.get(CARTELLA) : null, soloConv);
    return r.fulfill({ json: { ok: true, data: { sessionId: 'nata' } } });
  });
  await page.route('**/api/v1/sessions/nata/**', (r) => r.fulfill({ status: 404, json: { ok: false, error: { code: 'NOT_FOUND', message: 'prova' } } }));
  await page.route('**/api/v1/sessions/*/export', (r) => r.fulfill({ json: { ok: true, data: { eventi: [{ type: 'RunStarted', contesto: { cartella: CARTELLA } }] } } }));
  await page.route('**/api/v1/models', (r) => (r.request().method() === 'GET' ? r.fulfill({ json: { ok: true, data: { modelli: MODELLI, daCache: true } } }) : r.fallback()));
  await page.route('**/api/v1/folder-trust**', async (r) => {
    if (r.request().method() === 'POST') { const b = r.request().postDataJSON(); stato.post.push(b); stato.fidate.set(b.cartellaLibera, b.fidata); return r.fulfill({ json: { ok: true, data: { fidata: b.fidata } } }); }
    const c = new URL(r.request().url()).searchParams.get('cartellaLibera'); stato.letture.push(c); if (ritardoLeggi) await pausa(ritardoLeggi);
    if (errore) return r.fulfill({ status: 500, json: { ok: false, error: { code: 'INTERNAL', message: 'prova' } } });
    return r.fulfill({ json: { ok: true, data: { fidata: soloConv ? null : (stato.fidate.has(c) ? stato.fidate.get(c) : null), cartella: c, ...(soloConv ? { soloPerLaConversazione: true } : {}) } } });
  });
  /* interruttore unico (giudice v3308): la vista nasce se il server la dà; il server di prova la tiene spenta, qui risponde «accesa» */
  await accendiGalaxy(page); /* l'interruttore unico: il Doctor dice accesa (L10-A; prima era la sonda della storia) */
  await page.addInitScript((p) => {
    window.__accessi = []; window.__talosHarnessHostPermissionChange = (a) => { window.__accessi.push(a); };
    localStorage.setItem('talos.labs.galaxyV2', '1');
    localStorage.setItem('talos.harness.desktop.settings.v1', JSON.stringify({ version: 1, appearance: { uiLanguage: 'it' }, chat: { permissions: p, model: 'z-ai/glm-5.3-flash' } }));
  }, predefinito);
  await page.goto('/');
  await page.waitForFunction(() => window.__talosHarnessUiRuntime);
  await page.locator('#talosAvvio').waitFor({ state: 'detached', timeout: 8000 });
  await page.locator('[data-gx-nav]').click(); await expect(page.locator('.gx-vista')).toBeVisible();
  await page.locator('[data-gx="v-elenco"]').click(); await page.locator('.gx-albero [data-id^="s:"] > .gx-tr', { hasText: 'Atlante' }).click();
  await expect(page.locator('.gx-pan h2')).toHaveText('Atlante');
  return stato;
}
/* cura 6 (G5-3): l esito di Avvia va nella regione viva dell app (components/attivita-segmento.js), visibile anche nella chat */
const annuncio = (page) => page.locator('#talosAnnunciAttivita');
const carta = (page) => page.locator('.gx-pan .gx-fid');
const accesso = async (page, valore) => {
  await page.locator('[data-gx="comp-frase"]').click(); await page.locator('[data-gx="menu-s-accesso"]').click();
  await page.locator(`[data-gx="menu-s-accesso-${valore}"]`).click(); await expect(page.locator('.gx-menu')).toHaveCount(0);
};
/* da ciascuno dei tre livelli di serie si arriva ad Accesso pieno (RO e WW lo scelgono a mano) */
const versoPieno = async (page, predefinito) => { if (predefinito !== PIENO) await accesso(page, PIENO); };
const avvia = async (page, testo = 'Scrivi le prove del login') => { await page.locator('[data-gx="comp"]').fill(testo); await page.locator('[data-gx="comp-avvia"]').click(); };
const misura = (page) => page.viewportSize();

/* ---------- r1: le due strade senza carta, dai tre livelli ---------- */
for (const predefinito of LIVELLI) for (const [id, opz] of [['R4-E1 lettura della fiducia fallita', { errore: true }], ['R4-E2 disco intero o cartella utente', { soloConv: true }]]) {
  test(`GALAXY-ANN-WEB-01 ${id} (di serie ${predefinito}): Accesso pieno senza carta, il server trattiene: l annuncio lo dice, mai «Avviata in Accesso pieno.»`, async ({ page }) => {
    const stato = await apri(page, { predefinito, ...opz });
    await versoPieno(page, predefinito); await avvia(page);
    await expect.poll(() => stato.avvii.length).toBe(1);
    await expect(annuncio(page)).toHaveText(TESTO.trattenutaChiede);
    console.log(`ANN-WEB-01 ${id} ${predefinito} ${misura(page).width}x${misura(page).height} CORPO ${stato.avvii[0]?.permessi} RIGA ${JSON.stringify(stato.nata)} ANNUNCIO «${await annuncio(page).textContent()}»`);
    expect(stato.avvii[0]?.permessi).toBe(PIENO); expect(await carta(page).count()).toBe(0); expect(stato.post).toEqual([]);
  });
}

/* ---------- l annuncio dall istantanea anche dove il client sa già: fidata, No già dato ---------- */
for (const predefinito of LIVELLI) {
  test(`GALAXY-ANN-WEB-02 (di serie ${predefinito}) cartella fidata: «Avviata in Accesso pieno.» perché lo dice il server; col No già dato: trattenuta`, async ({ page }) => {
    const stato = await apri(page, { predefinito, fidata: true });
    await versoPieno(page, predefinito); await avvia(page);
    await expect.poll(() => stato.avvii.length).toBe(1);
    await expect(annuncio(page)).toHaveText(TESTO.pieno);
    expect(stato.nata?.permessi).toBe(PIENO);
  });
  test(`GALAXY-ANN-WEB-03 (di serie ${predefinito}) istantanea assente o illeggibile: l annuncio non dice nessun livello`, async ({ page }) => {
    for (const istantanea of ['assente', 'rotta', 'elencoFallito']) {
      const stato = await apri(page, { predefinito, fidata: true, istantanea });
      await versoPieno(page, predefinito); await avvia(page);
      await expect.poll(() => stato.avvii.length).toBe(1);
      await expect(annuncio(page)).toHaveText(TESTO.barra);
      console.log(`ANN-WEB-03 ${predefinito} ${istantanea} ANNUNCIO «${await annuncio(page).textContent()}»`);
      await page.unrouteAll({ behavior: 'ignoreErrors' });
    }
  });
}
test('GALAXY-ANN-WEB-04 No già dato e istantanea assente: il ripiego va verso il basso (trattenuta), mai Accesso pieno', async ({ page }) => {
  const stato = await apri(page, { fidata: false, istantanea: 'assente' });
  await accesso(page, PIENO); await avvia(page);
  await expect.poll(() => stato.avvii.length).toBe(1);
  await expect(annuncio(page)).toHaveText(TESTO.trattenutaNo);
});
test('GALAXY-ANN-WEB-05 errore del server alla nascita: «Non è partita», mai «Avviata»', async ({ page }) => {
  const stato = await apri(page, { fidata: true, nascita: 'errore' });
  await accesso(page, PIENO); await avvia(page);
  await expect.poll(() => stato.avvii.length).toBe(1);
  await expect(annuncio(page)).toHaveText(TESTO.nonInviato);
});
test('GALAXY-ANN-WEB-06 un livello non pieno: nessun annuncio se il server dice lo stesso livello (come oggi)', async ({ page }) => {
  const stato = await apri(page, { fidata: true });
  await accesso(page, 'Read only'); await avvia(page);
  await expect.poll(() => stato.avvii.length).toBe(1); await expect(page.locator('[data-view="chat"]')).toBeVisible(); await pausa(800);
  expect(stato.avvii[0]?.permessi).toBe('Read only'); expect(await page.evaluate(() => document.getElementById('talosAnnunciAttivita')?.textContent ?? '')).toBe('');
});

/* ---------- g1: Esc (pannello chiuso) o vista nascosta MENTRE si legge la fiducia ---------- */
const GESTI = {
  esc: async (page) => { await page.keyboard.press('Escape'); await expect(page.locator('.gx-pan')).toHaveCount(0); },
  nascosta: async (page) => { await page.locator('#sessionsPanel .talos-nav-item[data-vaia="board"]').first().click(); await expect(page.locator('.gx-vista')).toBeHidden(); },
};
for (const predefinito of LIVELLI) for (const [cartella, fidata] of [['fidata', true], ['mai chiesta', null]]) for (const gesto of Object.keys(GESTI)) {
  test(`GALAXY-ANN-WEB-07 g1 ${gesto} durante la lettura (di serie ${predefinito}, cartella ${cartella}): non parte niente, niente si salva, lo si dice`, async ({ page }) => {
    const stato = await apri(page, { predefinito, fidata, ritardoLeggi: 2500 });
    await versoPieno(page, predefinito); await avvia(page);
    await expect.poll(() => stato.letture.length).toBe(1);
    await GESTI[gesto](page);
    /* la chat rilegge la fiducia prima di far nascere la sessione (chiediFiduciaDellaCartella, 2,5 s qui): 6 s bastano a vederla partire */
    await pausa(6000);
    const a = (await annuncio(page).textContent()) ?? '';
    const tornato = NOMI[predefinito]; /* l accesso di prima: il livello di serie (Esc vero sulla carta fa lo stesso) */
    console.log(`ANN-WEB-07 g1 ${gesto} ${predefinito} ${cartella} ${misura(page).width}x${misura(page).height} AVVII ${stato.avvii.length} SALVATI ${stato.post.length} ANNUNCIO «${a}»`);
    expect(stato.avvii).toEqual([]); expect(stato.post).toEqual([]); expect(stato.letture.length).toBe(1); expect(await carta(page).count()).toBe(0);
    expect(a).toBe(`Non è partito niente: l’accesso è tornato a ${tornato}.`);
  });
}
