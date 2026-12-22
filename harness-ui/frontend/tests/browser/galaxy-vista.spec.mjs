/*
 * Galaxy V2, la vista nella pagina vera (cura 4 dei lotti 5-6; revisioni prove e interfaccia del giro 3).
 * G-d: la porta di vista.ts che sceglie il passo del ridisegno per stile (fpsDelDisegno): la tela viva della Rich si ridisegna 15 volte al
 *   secondo (12 col movimento ridotto), quella della Minimal 30 (bozzetto :681). La sonda del revisore prove conta i fotogrammi in cui la tela
 *   riceve almeno una chiamata di disegno; il mutante B13 (stile rovesciato) dà Rich 30 e Minimal 15.
 * G-e: il pianeta scelto dalla coda «Ti serve» va a vista, come nel bozzetto (`scegli` :3229: la camera a metà fra il sole e il corpo, almeno
 *   al livello di sessione): dentro lo schermo, fuori dalle barre e non sotto il pannello, a 1024×640, 1280×720 e 1920×1080, Rich e Minimal.
 */
import { expect, test } from '@playwright/test';
import { accendiGalaxy } from './fixtures/galaxy-accesa.mjs';

const ora = Date.now(); const fa = (ms) => new Date(ora - ms).toISOString();
const avvio = async (page, { aspetto, sessioni }) => {
  await page.route('**/api/v1/sessions', (x) => (x.request().method() === 'GET' ? x.fulfill({ json: { ok: true, data: { items: sessioni } } }) : x.fulfill({ json: { ok: false } })));
  /* interruttore unico (giudice v3308): la vista nasce se il server la dà; il server di prova la tiene spenta, qui risponde «accesa» */
  await accendiGalaxy(page); /* l'interruttore unico: il Doctor dice accesa (L10-A; prima era la sonda della storia) */
  await page.addInitScript((a) => { try { localStorage.setItem('talos.labs.galaxyV2', '1'); localStorage.setItem('talos.galaxy.v1', JSON.stringify({ aspetto: a })); localStorage.setItem('talos.harness.desktop.settings.v1', JSON.stringify({ appearance: { colorMode: 'dark', uiLanguage: 'it' } })); } catch { /* senza memoria la prova lo dice da sola */ } }, aspetto);
};
const apri = async (page) => {
  await page.goto('/'); await page.waitForFunction(() => window.__talosHarnessUiRuntime); await page.locator('#talosAvvio').waitFor({ state: 'detached', timeout: 10000 });
  await page.locator('[data-gx-nav]').click(); await expect(page.locator('.gx-vista')).toBeVisible();
};

/* ---------- G-d: il passo del ridisegno per stile ---------- */
const PROG = ['Atlante', 'Faro', 'Bottega', 'Officina', 'Cantiere', 'Archivio'];
const PIENI = Array.from({ length: 29 }, (_, i) => ({ sessionId: `p${i}`, nome: `Sessione ${i + 1}`, progetto: PROG[i % 6], conclusa: i >= 7, ultimoEsito: i === 5 || i === 6 ? 'errore' : i >= 7 ? 'successo' : null,
  ...(i >= 1 && i <= 4 ? { inizioGiroAlle: fa(30_000) } : {}), avviataAlle: fa((i + 1) * 1_800_000), modello: 'm', usageSessione: { prompt_tokens: 1000 * (i + 1), completion_tokens: 300 * (i + 1) } }));
const SONDA = () => {
  const c = window.__passo = { fot: 0, tele: {} };
  const P = CanvasRenderingContext2D.prototype;
  for (const k of ['drawImage', 'fillRect', 'clearRect', 'fill', 'stroke', 'fillText', 'arc']) {
    const o = P[k]; P[k] = function (...a) { const t = this.canvas; const id = String(t.className || t.id || 'anon').split(' ')[0]; const m = c.tele[id] || (c.tele[id] = { ultimo: -1, fotogrammi: 0 });
      if (m.ultimo !== c.fot) { m.ultimo = c.fot; m.fotogrammi += 1; } return o.apply(this, a); };
  }
  const r = window.requestAnimationFrame; window.requestAnimationFrame = (f) => r((t) => { c.fot += 1; f(t); });
};
/* [stile, movimento, al massimo, almeno, rAF al massimo]: un carico della macchina può solo abbassare i fotogrammi, mai alzarli oltre il passo.
   Movimento ridotto (cura 9a7aafeec, giudice 18/12): le dissolvenze si fermano e il ciclo dorme fra un cambio e l'altro, quindi a vista ferma
   la Galaxy disegna 0 volte; l'unico rAF rimasto (al più 1 al secondo) è della barra dell'app (barra-comparsa.js), non della Galaxy */
const PASSI = [['rich', 'no-preference', 18, 9], ['rich', 'reduce', 0, 0, 1], ['minimal', 'no-preference', 36, 20]];
for (const [aspetto, moto, massimo, minimo, rafMassimo] of PASSI) {
  const passo = massimo === 0 ? 'a vista ferma la tela non si ridisegna (0 volte al secondo)' : `la tela viva si ridisegna al passo del suo stile (fra ${minimo} e ${massimo} volte al secondo)`;
  test(`GALAXY-VISTA-01 G-d: ${aspetto} con movimento ${moto}: ${passo}`, async ({ browser }) => {
    test.setTimeout(60_000);
    const ctx = await browser.newContext({ viewport: { width: 1920, height: 1080 }, reducedMotion: moto, locale: 'it-IT', storageState: test.info().project.use.storageState });
    const page = await ctx.newPage();
    await avvio(page, { aspetto, sessioni: PIENI }); await page.addInitScript(SONDA);
    await page.goto(test.info().project.use.baseURL); await page.waitForFunction(() => window.__talosHarnessUiRuntime); await page.locator('#talosAvvio').waitFor({ state: 'detached', timeout: 10000 });
    await page.locator('[data-gx-nav]').click(); await expect(page.locator('.gx-vista')).toBeVisible(); await page.waitForTimeout(1500);
    const leggi = () => page.evaluate(() => ({ fot: window.__passo.fot, tela: window.__passo.tele['gx-tela']?.fotogrammi ?? 0 }));
    const a = await leggi(); const t0 = Date.now(); await page.waitForTimeout(4000); const b = await leggi(); const s = (Date.now() - t0) / 1000;
    const r = { aspetto, moto, rafAlSecondo: +((b.fot - a.fot) / s).toFixed(1), telaAlSecondo: +((b.tela - a.tela) / s).toFixed(1) };
    console.log(`GALAXY-VISTA-01 ${JSON.stringify(r)}`);
    await ctx.close();
    expect(r.telaAlSecondo, `${aspetto} ${moto}`).toBeLessThanOrEqual(massimo);
    expect(r.telaAlSecondo, `${aspetto} ${moto}`).toBeGreaterThanOrEqual(minimo);
    if (rafMassimo !== undefined) expect(r.rafAlSecondo, `${aspetto} ${moto}: il ciclo della Galaxy dorme`).toBeLessThanOrEqual(rafMassimo);
  });
}

/* ---------- G-e: il pianeta scelto dalla coda «Ti serve» va a vista ---------- */
const CODA = [
  { sessionId: 's1', nome: 'Rifare il login', progetto: 'Atlante', conclusa: false, ultimoEsito: null, inAttesaApprovazione: true, motivoAttesa: { tipo: 'permesso', attrezzo: 'Bash', cosa: 'npm test' }, inAttesaApprovazioneDalle: ora - 120_000, avviataAlle: fa(3_600_000), modello: 'z-ai/glm-5.3-flash' },
  { sessionId: 's2', nome: 'Pagina dei prezzi', progetto: 'Atlante', conclusa: true, ultimoEsito: 'successo', avviataAlle: fa(2 * 86_400_000), modello: 'z-ai/glm-5.3-flash' },
  { sessionId: 's3', nome: 'Revisione del parser', progetto: 'Faro', conclusa: false, ultimoEsito: null, inizioGiroAlle: fa(30_000), avviataAlle: fa(600_000), modello: 'z-ai/glm-5.3-flash' },
  { sessionId: 's4', nome: 'Migrazione del database', progetto: 'Faro', conclusa: true, ultimoEsito: 'errore', avviataAlle: fa(5_000_000), modello: 'z-ai/glm-5.3-flash' },
  ...Array.from({ length: 8 }, (_, i) => ({ sessionId: `b${i}`, nome: `Lavoro ${i + 1}`, progetto: 'Bottega', conclusa: true, ultimoEsito: 'successo', avviataAlle: fa((i + 2) * 86_400_000), fineGiroAlle: fa((i + 2) * 86_400_000 - 60_000), modello: 'z-ai/glm-5.3-flash' })),
];
/* dove sta un pianeta sulla tela: la tela stessa lo dice col suo nome sotto il puntatore (il riquadro «gx-passa»); si passa su tutta la tela */
const doveSta = (page, nome) => page.evaluate((n) => {
  const t = document.querySelector('.gx-tela'); const r = t.getBoundingClientRect(); const passa = document.querySelector('.gx-passa'); const punti = [];
  for (let y = 2; y < r.height; y += 5) for (let x = 2; x < r.width; x += 5) {
    t.dispatchEvent(new PointerEvent('pointermove', { clientX: r.left + x, clientY: r.top + y, bubbles: true }));
    if (!passa.hidden && passa.querySelector('b')?.textContent === n) punti.push([r.left + x, r.top + y]);
  }
  t.dispatchEvent(new PointerEvent('pointerleave'));
  if (!punti.length) return null;
  const x = punti.reduce((a, p) => a + p[0], 0) / punti.length; const y = punti.reduce((a, p) => a + p[1], 0) / punti.length;
  const rett = (sel) => [...document.querySelectorAll(sel)].map((e) => e.getBoundingClientRect()).filter((q) => q.width && q.height).map((q) => ({ l: q.left, t: q.top, r: q.right, b: q.bottom }));
  /* l area libera come la calcola la vista (vista.ts `area`): sotto la barra in alto, sopra quella in basso, a sinistra del pannello */
  const su = Math.max(r.top + 58, ...rett('.gx-su > *').map((q) => q.b)); const giu = Math.min(r.bottom - 52, ...rett('.gx-giu > *').map((q) => q.t));
  const pan = rett('.gx-pan')[0];
  const libera = { l: r.left + 8, t: su + 6, r: (pan ? pan.l : r.right) - 8, b: giu - 6 };
  return { x, y, n: punti.length, W: innerWidth, H: innerHeight, libera, pannello: rett('.gx-pan'), sopra: rett('.gx-su > *, .gx-giu > *, .gx-coda, .gx-mini, .gx-otto') };
}, nome);
for (const [w, h] of [[1024, 640], [1280, 720], [1920, 1080]]) for (const aspetto of ['rich', 'minimal']) for (const moto of ['reduce', 'no-preference']) {
  test(`GALAXY-VISTA-02 G-e: ${aspetto} a ${w}x${h} (movimento ${moto}): il pianeta scelto dalla coda «Ti serve» è a vista, non sotto il pannello`, async ({ page }) => {
    await page.setViewportSize({ width: w, height: h }); await page.emulateMedia({ reducedMotion: moto, colorScheme: 'dark' });
    await avvio(page, { aspetto, sessioni: CODA }); await apri(page); await page.waitForTimeout(600);
    await page.locator('[data-gx="coda-n-s1"]').click();
    await expect(page.locator('.gx-pan h2')).toHaveText('Rifare il login');
    await page.waitForTimeout(moto === 'reduce' ? 400 : 900); /* il volo della camera dura 380 ms */
    /* come nel bozzetto la camera arriva almeno al livello di sessione (scegli :3229, ZOOM.sessione + 0,2), non resta sul sistema */
    await expect(page.locator('.gx-livello')).toHaveText('Sessione');
    const d = await doveSta(page, 'Rifare il login');
    console.log(`GALAXY-VISTA-02 ${aspetto} ${w}x${h} ${moto} ${JSON.stringify(d && { x: Math.round(d.x), y: Math.round(d.y), n: d.n })}`);
    expect(d, 'il pianeta si trova sulla tela').not.toBeNull();
    expect(d.x).toBeGreaterThan(0); expect(d.x).toBeLessThan(d.W); expect(d.y).toBeGreaterThan(0); expect(d.y).toBeLessThan(d.H);
    const { libera: L } = d; expect(d.x >= L.l && d.x <= L.r && d.y >= L.t && d.y <= L.b, `dentro l area libera ${JSON.stringify(L)}`).toBe(true);
    for (const q of [...d.pannello, ...d.sopra]) expect(d.x >= q.l && d.x <= q.r && d.y >= q.t && d.y <= q.b, `coperto da ${JSON.stringify(q)}`).toBe(false);
  });
}

/* ---------- cura 5 (revisione accesso giro 4, nota fuori lente): a 1024×640 Rich la minimappa copriva metà del nome del pianeta portato a vista ---------- */
/* La tela viva (gx-tela) è trasparente dove non c'è niente: dentro il riquadro della minimappa accesa si contano i punti pieni del nome (il
   cartiglio: fondo del pannello all 80%, bordo oro); fuori dalla minimappa il nome c'è ancora, intero (cartiglio trovato, dentro la tela). */
const pieniSotto = (page) => page.evaluate(() => {
  const t = document.querySelector('.gx-tela'); const m = document.querySelector('.gx-mini.gx-mini-acceso'); if (!t || !m) return null;
  const r = t.getBoundingClientRect(); const q = m.getBoundingClientRect(); const k = t.width / r.width;
  const g = t.getContext('2d'); const d = g.getImageData(0, 0, t.width, t.height).data;
  const pieno = (x, y) => d[(Math.round(y * k) * t.width + Math.round(x * k)) * 4 + 3] > 150;
  let sotto = 0; for (let y = q.top - r.top; y < q.bottom - r.top; y += 1) for (let x = q.left - r.left; x < q.right - r.left; x += 1) if (pieno(x, y)) sotto += 1;
  /* il cartiglio fuori dalla minimappa: la riga più lunga di punti pieni di fila (un cartiglio è largo, un'orbita o un pianeta no) */
  let fila = 0;
  for (let y = 0; y < r.height; y += 2) { let n = 0; for (let x = 0; x < r.width; x += 1) { const dentro = x >= q.left - r.left && x <= q.right - r.left && y >= q.top - r.top && y <= q.bottom - r.top; if (!dentro && pieno(x, y)) { n += 1; fila = Math.max(fila, n); } else n = 0; } }
  return { sotto, fila, mini: { l: Math.round(q.left), t: Math.round(q.top), r: Math.round(q.right), b: Math.round(q.bottom) } };
});
/* col movimento ridotto, come nelle foto del revisore (Ge-rich-1024x640.png): il volo è istantaneo e la minimappa da vicino si accende */
for (const moto of ['reduce']) {
  test(`GALAXY-VISTA-03 a 1024x640 Rich (movimento ${moto}): la minimappa accesa non copre il nome del pianeta portato a vista, che resta intero`, async ({ page }) => {
    await page.setViewportSize({ width: 1024, height: 640 }); await page.emulateMedia({ reducedMotion: moto, colorScheme: 'dark' });
    await avvio(page, { aspetto: 'rich', sessioni: CODA }); await apri(page); await page.waitForTimeout(600);
    await page.locator('[data-gx="coda-n-s1"]').click();
    await expect(page.locator('.gx-pan h2')).toHaveText('Rifare il login');
    await expect(page.locator('.gx-mini.gx-mini-acceso')).toHaveCount(1); /* la minimappa da vicino, mentre ti muovi (Cielo8, variante A della 1) */
    await page.waitForTimeout(moto === 'reduce' ? 400 : 900);
    const p = await pieniSotto(page);
    console.log(`GALAXY-VISTA-03 ${moto} ${JSON.stringify(p)}`);
    expect(p, 'la minimappa è accesa').not.toBeNull();
    expect(p.sotto, 'punti pieni sotto la minimappa').toBeLessThan(200);
    expect(p.fila, 'il cartiglio del nome è disegnato fuori dalla minimappa').toBeGreaterThan(60);
  });
}
