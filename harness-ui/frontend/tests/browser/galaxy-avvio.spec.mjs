/*
 * Galaxy V2, cura 6 dei lotti 5-6 (giudice v3302-v3303; revisione accesso giro 5: gialli G5-1, G5-2, G5-3 e la nota sul secondo Avvia), nell app
 * vera con l interruttore acceso e le risposte del server finte (page.route), come galaxy-annuncio.spec.mjs.
 * (A) «Avvio…»: entro 100 ms dal clic il pannello lo mostra, senza livello; l attesa non ferma la pagina (nessun compito lungo oltre 50 ms,
 *     la casella e i tasti rispondono); un secondo Avvia resta ignorato e «Avvio…» resta; sparisce con Esc, con l Esc sulla carta, su errore.
 * (B) G5-1: nessuna nascita entro 20 s (carta della chat senza risposta, rifiuto del server dopo i 20 s), o chat lasciata durante la POST:
 *     «Non ancora confermata: guarda nella chat.», mai «Avviata» né un livello. Il tempo vero, 20 s: nessuna strada del prodotto lo cambia.
 * (C) G5-2: un ALTRO pianeta o progetto scelto mentre si legge la fiducia è un interruzione, come Esc (g1): niente parte, niente si salva,
 *     nessuna carta, la frase torna all accesso di prima.
 * (D) G5-3: l annuncio della partenza va nella regione viva dell app (`#talosAnnunciAttivita`, components/attivita-segmento.js), che resta
 *     visibile dopo il passaggio alla chat: nel momento in cui il testo arriva la regione è nel documento e nessun antenato la nasconde.
 * Nessun `test.use` della finestra: 1024×640 e 1920×1080 le dà la configurazione della corsa.
 */
import { expect, test } from '@playwright/test';
import { accendiGalaxy } from './fixtures/galaxy-accesa.mjs';

const ora = Date.now();
const fa = (ms) => new Date(ora - ms).toISOString();
const SESSIONI = [
  { sessionId: 's1', nome: 'Rifare il login', progetto: 'Atlante', conclusa: true, ultimoEsito: 'successo', avviataAlle: fa(3_600_000), modello: 'z-ai/glm-5.3-flash' },
  { sessionId: 's2', nome: 'Pagina dei prezzi', progetto: 'Atlante', conclusa: true, ultimoEsito: 'successo', avviataAlle: fa(7_200_000), modello: 'z-ai/glm-5.3-flash' },
  { sessionId: 'b1', nome: 'Bottega uno', progetto: 'Bottega', conclusa: true, ultimoEsito: 'successo', avviataAlle: fa(9_000_000), modello: 'z-ai/glm-5.3-flash' },
];
const CARTELLE = { s1: 'C:\\progetti\\atlante', s2: 'C:\\progetti\\atlante', b1: 'C:\\progetti\\bottega' };
const ATLANTE = CARTELLE.s1;
const PIENO = 'Full access';
const NOMI = { 'Read only': 'Solo lettura', 'Workspace write': 'Scrive nel progetto', 'On request': 'Chiede prima', 'Full access': 'Accesso pieno' };
const LIVELLI = ['Read only', 'Workspace write', PIENO];
const MODELLI = [{ id: 'z-ai/glm-5.3-flash', nome: 'GLM 5.3 Flash' }];
const pausa = (ms) => new Promise((ok) => { setTimeout(ok, ms); });
const TESTO = Object.freeze({
  avvio: 'Avvio…', avvia: 'Avvia',
  pieno: 'Avviata in Accesso pieno.',
  nonConfermata: 'Non ancora confermata: guarda nella chat.',
  nonInviato: 'Non è partita: non è stato inviato niente',
});

function rigaDelServer(id, corpo, fidata) {
  const base = { sessionId: id, nome: corpo?.consegna ?? id, progetto: 'Atlante', conclusa: false, ultimoEsito: null, avviataAlle: new Date().toISOString(), modello: corpo?.modello ?? null };
  if (corpo?.permessi !== PIENO) return { ...base, permessi: corpo?.permessi ?? 'Workspace write' };
  if (fidata === true) return { ...base, permessi: PIENO };
  if (fidata === false) return { ...base, permessi: 'On request', cartellaNonFidata: true, pienoTrattenuto: true };
  return { ...base, permessi: 'On request', fiduciaDaChiedere: true, pienoTrattenuto: true };
}

/* I segni del tempo, presi nella pagina: il clic su Avvia, «Avvio…» scritto e dipinto, ogni testo della regione viva dell app con la sua
   visibilità in quel momento, i compiti lunghi. Tutto con performance.now(). */
function segniNellaPagina() {
  window.__m = { eventi: [], avvioOra: false, ultimo: '' };
  const visibile = (r) => {
    if (!r || !r.isConnected) return false;
    for (let e = r; e; e = e.parentElement) {
      const s = getComputedStyle(e);
      if (e.hidden || e.inert || e.getAttribute('aria-hidden') === 'true' || s.display === 'none' || s.visibility === 'hidden') return false;
    }
    return true;
  };
  const guarda = () => {
    const t = performance.now(); const m = window.__m;
    const b = document.querySelector('[data-gx="comp-avvia"]'); const avvio = b?.textContent === 'Avvio…';
    if (avvio !== m.avvioOra) { m.avvioOra = avvio; m.eventi.push({ k: avvio ? 'avvio' : 'fineAvvio', t }); if (avvio) requestAnimationFrame(() => m.eventi.push({ k: 'avvioDipinto', t: performance.now() })); }
    const r = document.getElementById('talosAnnunciAttivita'); const testo = r?.textContent ?? '';
    if (testo && testo !== m.ultimo) m.eventi.push({ k: 'annuncio', t, testo, visibile: visibile(r), vistaGalaxy: visibile(document.querySelector('.gx-vista')) });
    m.ultimo = testo;
    const loc = document.querySelector('.gx-vista > div.gx-sr[aria-live]')?.textContent ?? '';
    if (loc && loc !== m.locale) m.eventi.push({ k: 'annuncioVista', t, testo: loc });
    m.locale = loc;
    const carta = Boolean(document.querySelector('.gx-fid, #conversation [data-fiducia-cartella]'));
    if (carta && !m.cartaOra) m.eventi.push({ k: 'carta', t });
    m.cartaOra = carta;
  };
  addEventListener('DOMContentLoaded', () => {
    new MutationObserver(guarda).observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['hidden'] });
    document.addEventListener('click', (e) => { if (e.target?.closest?.('[data-gx="comp-avvia"]')) window.__m.eventi.push({ k: 'clic', t: performance.now() }); }, true);
    document.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target?.matches?.('[data-gx="comp"]')) window.__m.eventi.push({ k: 'invio', t: performance.now() }); }, true);
    try { new PerformanceObserver((l) => { for (const x of l.getEntries()) window.__m.eventi.push({ k: 'lungo', t: x.startTime, d: x.duration }); }).observe({ type: 'longtask' }); } catch { /* niente */ }
  });
}

async function apri(page, { predefinito = 'Workspace write', ritardoLeggi = 50, fidate = {}, erroreLeggi = 'mai', nascita = 'server', ritardoPost = 0 } = {}) {
  const stato = { fidate: new Map(Object.entries(fidate)), post: [], avvii: [], letture: [], nate: [], n: 0 };
  await page.route('**/api/v1/sessions', (r) => {
    if (r.request().method() !== 'GET') return r.fallback();
    return r.fulfill({ json: { ok: true, data: { items: [...SESSIONI, ...stato.nate] } } });
  });
  await page.route('**/api/v1/sessions/custom', async (r) => {
    const corpo = r.request().postDataJSON?.() ?? null; stato.avvii.push(corpo);
    if (nascita === 'errore') return r.fulfill({ status: 503, json: { ok: false, error: { code: 'prova', message: 'prova' } } });
    if (ritardoPost) await pausa(ritardoPost);
    if (nascita === 'tardiva') return r.fulfill({ status: 500, json: { ok: false, error: { code: 'INTERNAL', message: 'prova' } } }).catch(() => {});
    stato.n += 1; const id = `nata-${stato.n}`;
    stato.nate.push(rigaDelServer(id, corpo, stato.fidate.has(ATLANTE) ? stato.fidate.get(ATLANTE) : null));
    return r.fulfill({ json: { ok: true, data: { sessionId: id } } }).catch(() => {});
  });
  await page.route(/\/api\/v1\/sessions\/nata-\d+(\/|$)/u, (r) => r.fulfill({ status: 404, json: { ok: false, error: { code: 'NOT_FOUND', message: 'prova' } } }));
  await page.route('**/api/v1/sessions/*/export', (r) => {
    const id = decodeURIComponent(new URL(r.request().url()).pathname.split('/').at(-2));
    return r.fulfill({ json: { ok: true, data: { eventi: [{ type: 'RunStarted', contesto: { cartella: CARTELLE[id] ?? ATLANTE } }] } } });
  });
  await page.route('**/api/v1/models', (r) => (r.request().method() === 'GET' ? r.fulfill({ json: { ok: true, data: { modelli: MODELLI, daCache: true } } }) : r.fallback()));
  await page.route('**/api/v1/folder-trust**', async (r) => {
    if (r.request().method() === 'POST') { const b = r.request().postDataJSON(); stato.post.push(b); stato.fidate.set(b.cartellaLibera, b.fidata); return r.fulfill({ json: { ok: true, data: { fidata: b.fidata } } }); }
    const c = new URL(r.request().url()).searchParams.get('cartellaLibera'); stato.letture.push(c); if (ritardoLeggi) await pausa(ritardoLeggi);
    if (erroreLeggi === 'sempre' || (erroreLeggi === 'galaxy' && stato.letture.length === 1)) return r.fulfill({ status: 500, json: { ok: false, error: { code: 'INTERNAL', message: 'prova' } } }).catch(() => {});
    return r.fulfill({ json: { ok: true, data: { fidata: stato.fidate.has(c) ? stato.fidate.get(c) : null, cartella: c } } }).catch(() => {});
  });
  await page.addInitScript(segniNellaPagina);
  /* interruttore unico (giudice v3308): la vista nasce se il server la dà; il server di prova la tiene spenta, qui risponde «accesa» */
  await accendiGalaxy(page); /* l'interruttore unico: il Doctor dice accesa (L10-A; prima era la sonda della storia) */
  await page.addInitScript((p) => {
    localStorage.setItem('talos.labs.galaxyV2', '1');
    localStorage.setItem('talos.harness.desktop.settings.v1', JSON.stringify({ version: 1, appearance: { uiLanguage: 'it' }, chat: { permissions: p, model: 'z-ai/glm-5.3-flash' } }));
  }, predefinito);
  await page.goto('/');
  await page.waitForFunction(() => window.__talosHarnessUiRuntime);
  await page.locator('#talosAvvio').waitFor({ state: 'detached', timeout: 8000 });
  await allaStella(page, 'Atlante');
  return stato;
}
/* Galaxy dalla barra, poi il progetto dall elenco (come galaxy-annuncio.spec.mjs) */
async function allaStella(page, nome) {
  if (!(await page.locator('.gx-vista').isVisible())) { await page.locator('[data-gx-nav]').click(); await expect(page.locator('.gx-vista')).toBeVisible(); }
  await page.locator('[data-gx="v-elenco"]').click(); await page.locator('.gx-albero [data-id^="s:"] > .gx-tr', { hasText: nome }).click();
  await expect(page.locator('.gx-pan h2')).toHaveText(nome);
}
const bottone = (page) => page.locator('[data-gx="comp-avvia"]');
const cartaGx = (page) => page.locator('.gx-pan .gx-fid');
const cartaChat = (page) => page.locator('#conversation [data-fiducia-cartella]');
const accesso = async (page, valore) => {
  await page.locator('[data-gx="comp-frase"]').click(); await page.locator('[data-gx="menu-s-accesso"]').click();
  await page.locator(`[data-gx="menu-s-accesso-${valore}"]`).click(); await expect(page.locator('.gx-menu')).toHaveCount(0);
};
const versoPieno = async (page, predefinito) => { if (predefinito !== PIENO) await accesso(page, PIENO); };
const scrivi = (page, testo = 'Scrivi le prove del login') => page.locator('[data-gx="comp"]').fill(testo);
const eventi = (page) => page.evaluate(() => window.__m.eventi.slice());
const azzera = (page) => page.evaluate(() => { window.__m.eventi = []; });
const annunci = async (page) => (await eventi(page)).filter((e) => e.k === 'annuncio');
const ultimoAnnuncio = async (page) => (await annunci(page)).at(-1)?.testo ?? '';
const mediana = (a) => { const s = [...a].sort((x, y) => x - y); return s.length ? s[Math.floor((s.length - 1) / 2)] : NaN; };
const misura = (page) => `${page.viewportSize().width}x${page.viewportSize().height}`;

/* ---------- (A) e (D): 25 partenze per finestra, i tempi e la regione viva in quel momento ---------- */
test('GALAXY-AVVIO-WEB-01 (A, D) 25 partenze: «Avvio…» entro 100 ms dal clic, poi l annuncio vero nella regione viva dell app, visibile', async ({ page }) => {
  test.setTimeout(160_000);
  const stato = await apri(page, { predefinito: PIENO, fidate: { [ATLANTE]: true } });
  const avvio = []; const annuncio = []; let visibili = 0; let nascosteVista = 0;
  for (let i = 1; i <= 25; i += 1) {
    if (i > 1) await allaStella(page, 'Atlante');
    await scrivi(page, `Prova numero ${i}`); await azzera(page);
    await bottone(page).click();
    await expect.poll(async () => (await annunci(page)).length, { timeout: 8000 }).toBeGreaterThan(0);
    const ev = await eventi(page); const clic = ev.find((e) => e.k === 'clic')?.t;
    const dipinto = ev.find((e) => e.k === 'avvioDipinto')?.t; const ann = ev.find((e) => e.k === 'annuncio');
    avvio.push(dipinto - clic); annuncio.push(ann.t - clic); if (ann.visibile) visibili += 1; if (!ann.vistaGalaxy) nascosteVista += 1;
    console.log(`MISURA-A ${misura(page)} partenza ${i} clic→Avvio ${(dipinto - clic).toFixed(1)} ms, clic→annuncio ${(ann.t - clic).toFixed(1)} ms «${ann.testo}» regione visibile=${ann.visibile} vista Galaxy visibile=${ann.vistaGalaxy}`);
    expect(ann.testo).toBe(TESTO.pieno); expect(ann.visibile).toBe(true);
    expect(ev.some((e) => e.k === 'annuncioVista')).toBe(false); /* nessun doppione nella regione della vista */
    expect(stato.avvii.length).toBe(i);
  }
  console.log(`MISURA-A ${misura(page)} 25 partenze: clic→«Avvio…» mediana ${mediana(avvio).toFixed(1)} ms, massimo ${Math.max(...avvio).toFixed(1)} ms; clic→annuncio mediana ${mediana(annuncio).toFixed(1)} ms, massimo ${Math.max(...annuncio).toFixed(1)} ms; D regione visibile ${visibili}/25, vista Galaxy già nascosta ${nascosteVista}/25`);
  expect(Math.max(...avvio)).toBeLessThan(100);
  expect(visibili).toBe(25);
});

test('GALAXY-AVVIO-WEB-02 (A) l attesa non ferma la pagina: la casella e i tasti rispondono, nessun compito lungo, un secondo Avvia resta ignorato con «Avvio…» a vista', async ({ page }) => {
  const stato = await apri(page, { predefinito: PIENO, fidate: { [ATLANTE]: true }, ritardoLeggi: 1500 });
  await scrivi(page); await azzera(page);
  await bottone(page).click();
  await expect(bottone(page)).toHaveText(TESTO.avvio, { timeout: 1000 });
  await expect(bottone(page)).toHaveAttribute('aria-busy', 'true');
  const t0 = await page.evaluate(() => performance.now());
  /* durante l attesa: si scrive, si preme di nuovo Avvia e Invio, si contano i fotogrammi */
  await page.locator('[data-gx="comp"]').pressSequentially(' e altro', { delay: 10 });
  await expect(page.locator('[data-gx="comp"]')).toHaveValue('Scrivi le prove del login e altro');
  await bottone(page).click(); await page.locator('[data-gx="comp"]').press('Enter');
  await expect(bottone(page)).toHaveText(TESTO.avvio);
  const fotogrammi = await page.evaluate(() => new Promise((ok) => { let n = 0; const fine = performance.now() + 500; const passo = () => { n += 1; if (performance.now() < fine) requestAnimationFrame(passo); else ok(n); }; requestAnimationFrame(passo); }));
  await expect.poll(async () => (await annunci(page)).length, { timeout: 8000 }).toBeGreaterThan(0);
  const ev = await eventi(page); const t1 = ev.find((e) => e.k === 'annuncio').t;
  const lunghi = ev.filter((e) => e.k === 'lungo' && e.t >= t0 && e.t < t0 + 1300 && e.d > 50);
  console.log(`MISURA-A-ATTESA ${misura(page)} fotogrammi in 500 ms ${fotogrammi}, compiti lunghi oltre 50 ms nell attesa ${lunghi.length} ${JSON.stringify(lunghi)}, letture ${stato.letture.length}, partenze ${stato.avvii.length}, clic→annuncio ${(t1 - ev.find((e) => e.k === 'clic').t).toFixed(0)} ms`);
  expect(lunghi).toEqual([]); expect(fotogrammi).toBeGreaterThan(20);
  expect(stato.letture.length).toBe(2); /* la Galaxy una volta, la chat una volta (chiediFiduciaDellaCartella): il secondo Avvia non ha letto */
  expect(stato.avvii.length).toBe(1); expect(stato.avvii[0].consegna).toBe('Scrivi le prove del login');
  expect(await ultimoAnnuncio(page)).toBe(TESTO.pieno);
});

const SPARISCE = {
  /* Esc durante la lettura: il pannello si chiude; riaperto, Avvia è di nuovo Avvia e non parte niente */
  'Esc durante la lettura': [{ predefinito: PIENO, fidate: { [ATLANTE]: true }, ritardoLeggi: 4000 }, async (page, stato, t0) => {
    await page.keyboard.press('Escape'); await expect(page.locator('.gx-pan')).toHaveCount(0);
    await allaStella(page, 'Atlante');
    const subito = await bottone(page).evaluate((b) => `${b.textContent}|${b.getAttribute('aria-busy')}`); /* letto una volta, prima della fine della lettura */
    expect(Date.now() - t0, 'riaperto prima della fine della lettura').toBeLessThan(4000); expect(subito).toBe(`${TESTO.avvia}|null`);
    await pausa(4500); expect(stato.avvii).toEqual([]); await expect(bottone(page)).toHaveText(TESTO.avvia);
  }],
  /* la carta (cartella mai chiesta): «Avvio…» resta durante la carta, Esc la chiude e torna Avvia */
  'Esc sulla carta': [{ predefinito: PIENO }, async (page, stato) => {
    await expect(cartaGx(page)).toHaveCount(1); await expect(bottone(page)).toHaveText(TESTO.avvio);
    await page.keyboard.press('Escape'); await expect(cartaGx(page)).toHaveCount(0);
    await expect(bottone(page)).toHaveText(TESTO.avvia); expect(stato.avvii).toEqual([]);
  }],
  /* errore del server alla nascita: «Non è partita», e tornati alla Galaxy Avvia è Avvia */
  'errore del server': [{ predefinito: PIENO, fidate: { [ATLANTE]: true }, nascita: 'errore' }, async (page) => {
    await expect.poll(() => ultimoAnnuncio(page), { timeout: 8000 }).toBe(TESTO.nonInviato);
    await allaStella(page, 'Atlante'); await expect(bottone(page)).toHaveText(TESTO.avvia);
  }],
};
for (const [caso, [opz, dopo]] of Object.entries(SPARISCE)) {
  test(`GALAXY-AVVIO-WEB-03 (A) «Avvio…» sparisce: ${caso}`, async ({ page }) => {
    const stato = await apri(page, opz);
    await scrivi(page); await bottone(page).click(); const t0 = Date.now(); await expect(bottone(page)).toHaveText(TESTO.avvio, { timeout: 1000 });
    await dopo(page, stato, t0);
  });
}

/* ---------- (B) G5-1: nessuna nascita entro il tempo vero (20 s) ---------- */
for (const predefinito of LIVELLI) {
  test(`GALAXY-AVVIO-WEB-04 (B) strada 21 oltre il tempo (di serie ${predefinito}): la carta della chat senza risposta, «Non ancora confermata», mai «Avviata»; poi il Sì fa nascere la sessione`, async ({ page }) => {
    test.setTimeout(60_000);
    const stato = await apri(page, { predefinito, erroreLeggi: 'galaxy' });
    await versoPieno(page, predefinito); await scrivi(page); await bottone(page).click();
    await expect(cartaChat(page).first()).toBeVisible({ timeout: 8000 });
    await expect.poll(() => ultimoAnnuncio(page), { timeout: 26_000, intervals: [500] }).toBe(TESTO.nonConfermata);
    const tutti = (await annunci(page)).map((a) => a.testo);
    console.log(`B-21 ${predefinito} ${misura(page)} PARTENZE ${stato.avvii.length} ANNUNCI ${JSON.stringify(tutti)}`);
    expect(stato.avvii).toEqual([]); expect(tutti.some((a) => /Avviata|Accesso pieno|Solo lettura|Chiede prima/u.test(a))).toBe(false);
    await page.locator('#conversation [data-fiducia-si]').first().click();
    await expect.poll(() => stato.avvii.length, { timeout: 8000 }).toBe(1);
    expect(stato.avvii[0].permessi).toBe(PIENO); await pausa(500);
    expect((await annunci(page)).map((a) => a.testo).some((a) => /Avviata/u.test(a))).toBe(false);
  });
  test(`GALAXY-AVVIO-WEB-05 (B) rifiuto del server dopo i 20 s (di serie ${predefinito}): «Non ancora confermata», mai «Avviata» né «Non è partita» prima del tempo`, async ({ page }) => {
    test.setTimeout(60_000);
    const stato = await apri(page, { predefinito, fidate: { [ATLANTE]: true }, nascita: 'tardiva', ritardoPost: 22_000 });
    await scrivi(page); await bottone(page).click();
    await expect.poll(() => stato.avvii.length, { timeout: 8000 }).toBe(1);
    await expect.poll(() => ultimoAnnuncio(page), { timeout: 26_000, intervals: [500] }).toBe(TESTO.nonConfermata);
    const tutti = (await annunci(page)).map((a) => a.testo);
    console.log(`B-TARDIVO ${predefinito} ${misura(page)} CORPO ${stato.avvii[0]?.permessi} ANNUNCI ${JSON.stringify(tutti)}`);
    expect(tutti).toEqual([TESTO.nonConfermata]);
  });
  test(`GALAXY-AVVIO-WEB-06 (B) chat lasciata durante la POST (di serie ${predefinito}): startCustomSession torna vuota, «Non ancora confermata», mai un livello`, async ({ page }) => {
    const stato = await apri(page, { predefinito, fidate: { [ATLANTE]: true }, ritardoPost: 3000 });
    await scrivi(page); await bottone(page).click();
    await expect.poll(() => stato.avvii.length, { timeout: 8000 }).toBe(1);
    /* un altra sessione aperta dalla Galaxy mentre la POST aspetta: la chat cambia (generazione nuova) */
    await page.locator('[data-gx-nav]').click(); await expect(page.locator('.gx-vista')).toBeVisible();
    await page.locator('[data-gx="v-elenco"]').click(); await page.locator('.gx-albero [data-id="c:s1"] > .gx-tr').click();
    await page.locator('[data-gx="pan-apri"]').click();
    await expect.poll(() => ultimoAnnuncio(page), { timeout: 8000 }).toBe(TESTO.nonConfermata);
    const tutti = (await annunci(page)).map((a) => a.testo);
    console.log(`B-LASCIATA ${predefinito} ${misura(page)} NATE ${stato.nate.length} ANNUNCI ${JSON.stringify(tutti)}`);
    expect(tutti).toEqual([TESTO.nonConfermata]);
  });
}

/* ---------- (C) G5-2: altro pianeta o altro progetto scelto DURANTE la lettura della fiducia ---------- */
const GESTI = {
  altroPianeta: async (page) => { await page.locator('[data-gx="pan-s-s2"]').click(); await expect(page.locator('.gx-pan h2')).toHaveText('Pagina dei prezzi'); },
  altroProgetto: async (page) => { await page.locator('[data-gx="v-elenco"]').click(); await page.locator('.gx-albero [data-id^="s:"] > .gx-tr', { hasText: 'Bottega' }).click(); await expect(page.locator('.gx-pan h2')).toHaveText('Bottega'); },
};
for (const predefinito of LIVELLI) for (const [cartella, fidata] of [['fidata', true], ['mai chiesta', null]]) for (const gesto of Object.keys(GESTI)) {
  test(`GALAXY-AVVIO-WEB-07 (C) ${gesto} durante la lettura (di serie ${predefinito}, cartella ${cartella}): non parte niente, niente si salva, nessuna carta, lo si dice`, async ({ page }) => {
    const stato = await apri(page, { predefinito, ritardoLeggi: 4000, fidate: fidata === null ? {} : { [ATLANTE]: fidata } });
    await versoPieno(page, predefinito); await scrivi(page); await bottone(page).click(); const t0 = Date.now();
    await expect.poll(() => stato.letture.length).toBe(1);
    await GESTI[gesto](page);
    /* tornati al progetto mentre la lettura è ancora in corso: l avvio interrotto non dice più «Avvio…» */
    await allaStella(page, 'Atlante');
    const subito = await bottone(page).evaluate((b) => `${b.textContent}|${b.getAttribute('aria-busy')}`); /* letto una volta, senza riprovare fino alla fine della lettura */
    expect(Date.now() - t0, 'ritorno al progetto prima della fine della lettura').toBeLessThan(4000);
    expect(subito).toBe(`${TESTO.avvia}|null`);
    await pausa(6000);
    const tutti = (await annunci(page)).map((a) => a.testo); const carte = (await eventi(page)).filter((e) => e.k === 'carta').length;
    const tornato = NOMI[predefinito];
    console.log(`C ${gesto} ${predefinito} ${cartella} ${misura(page)} PARTENZE ${stato.avvii.length} SALVATI ${stato.post.length} LETTURE ${stato.letture.length} CARTE ${carte} ANNUNCI ${JSON.stringify(tutti)}`);
    expect(stato.avvii).toEqual([]); expect(stato.post).toEqual([]); expect(stato.letture.length).toBe(1); expect(carte).toBe(0);
    expect(tutti).toEqual([`Non è partito niente: l’accesso è tornato a ${tornato}.`]);
    /* riaperto il progetto: la frase dice l accesso di prima (l avviso dell Accesso pieno solo se era quello di serie) */
    await allaStella(page, 'Atlante');
    await expect(page.locator('[data-gx="comp-porta"]')).toHaveCount(predefinito === PIENO ? 1 : 0);
    await expect(bottone(page)).toHaveText(TESTO.avvia);
  });
}
