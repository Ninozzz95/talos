/*
 * Galaxy V2, la carta «Ti fidi di questa cartella?» dentro la Galaxy (cura dei lotti 5-6 dopo le tre revisioni avversarie; giudice v3295).
 * R1: una scelta d'accesso fatta a mano mentre la carta è aperta vince sempre; l'accesso di prima torna SOLO con un Esc vero sulla carta.
 *   La sequenza dell'esempio del giudice, la REV-02 del revisore delle prove, gli scenari S7a e S7b del banco di sicurezza, e le stesse mosse
 *   partendo da ciascuno dei tre livelli di serie. L'Accesso pieno resta sempre dietro la carta.
 * R2: la carta non si stringe mai; a ogni finestra «Sì» e «No» sono interi a schermo e il clic VERO del mouse (al punto misurato, niente
 *   scorrimento automatico) li colpisce; il fuoco resta sul titolo (G3).
 * R4: il «Sì» della carta dentro la Galaxy ha lo stesso contrasto di fuori, ≥ 4,5:1 sul colore calcolato e sui pixel, chiaro e scuro.
 * G2: la fiducia data a un progetto non vale per un altro con una cartella diversa (spec rev-g2 del revisore d'interfaccia).
 */
import { expect, test } from '@playwright/test';
import { accendiGalaxy } from './fixtures/galaxy-accesa.mjs';

const ora = Date.now();
const fa = (ms) => new Date(ora - ms).toISOString();
const SESSIONI = [
  { sessionId: 's1', nome: 'Rifare il login', progetto: 'Atlante', conclusa: false, ultimoEsito: null, inAttesaApprovazione: true, motivoAttesa: { tipo: 'permesso', attrezzo: 'Bash', cosa: 'npm test' }, inAttesaApprovazioneDalle: ora - 120_000, avviataAlle: fa(3_600_000), modello: 'z-ai/glm-5.3-flash' },
  { sessionId: 's2', nome: 'Pagina dei prezzi', progetto: 'Atlante', conclusa: true, ultimoEsito: 'successo', avviataAlle: fa(2 * 86_400_000), modello: 'z-ai/glm-5.3-flash' },
];
const CARTELLA = 'C:\\progetti\\atlante';
const PIENO = 'Full access';
const NOMI = { 'Read only': 'Solo lettura', 'Workspace write': 'Scrive nel progetto', 'On request': 'Chiede prima', 'Full access': 'Accesso pieno' }; /* chat.foot.permission.* */

async function apri(page, { predefinito = null, tema = null, sessioni = SESSIONI, cartelle = null } = {}) {
  const stato = { fidate: new Map(), post: [], avvii: [], letture: [] };
  await page.route('**/api/v1/sessions', (r) => (r.request().method() === 'GET' ? r.fulfill({ json: { ok: true, data: { items: sessioni } } }) : r.fallback()));
  /* la nascita si ferma qui: basta sapere con quale accesso partiva (il corpo di startCustomSession) */
  await page.route('**/api/v1/sessions/custom', (r) => { stato.avvii.push(r.request().postDataJSON?.() ?? null); return r.fulfill({ status: 503, json: { ok: false, error: { code: 'prova', message: 'prova' } } }); });
  await page.route('**/api/v1/sessions/*/export', (r) => {
    const id = r.request().url().split('/sessions/')[1].split('/')[0];
    return r.fulfill({ json: { ok: true, data: { eventi: [{ type: 'RunStarted', contesto: { cartella: cartelle?.[id] ?? CARTELLA } }] } } });
  });
  await page.route('**/api/v1/folder-trust**', (r) => {
    if (r.request().method() === 'POST') { const b = r.request().postDataJSON(); stato.post.push(b); stato.fidate.set(b.cartellaLibera, b.fidata); return r.fulfill({ json: { ok: true, data: { fidata: b.fidata } } }); }
    const c = new URL(r.request().url()).searchParams.get('cartellaLibera'); stato.letture.push(c);
    return r.fulfill({ json: { ok: true, data: { fidata: stato.fidate.has(c) ? stato.fidate.get(c) : null, cartella: c } } });
  });
  /* interruttore unico (giudice v3308): la vista nasce se il server la dà; il server di prova la tiene spenta, qui risponde «accesa» */
  await accendiGalaxy(page); /* l'interruttore unico: il Doctor dice accesa (L10-A; prima era la sonda della storia) */
  await page.addInitScript(({ predefinito: p, tema: m }) => {
    /* ogni accesso che la pagina mette nello stato passa dal gancio dell ospite (aggiornaPillolaPermessi): qui si registra */
    window.__accessi = []; window.__talosHarnessHostPermissionChange = (a) => { window.__accessi.push(a); };
    try {
      localStorage.setItem('talos.labs.galaxyV2', '1');
      localStorage.setItem('talos.harness.desktop.settings.v1', JSON.stringify({ appearance: { uiLanguage: 'it', ...(m ? { colorMode: m } : {}) }, ...(p ? { chat: { permissions: p } } : {}) }));
    } catch { /* senza memoria la prova lo dice da sola */ }
  }, { predefinito, tema });
  await page.goto('/');
  await page.waitForFunction(() => window.__talosHarnessUiRuntime);
  await page.locator('#talosAvvio').waitFor({ state: 'detached', timeout: 8000 });
  return stato;
}
const vaiGalaxy = async (page) => { await page.locator('[data-gx-nav]').click(); await expect(page.locator('.gx-vista')).toBeVisible(); };
const atlante = async (page) => { await page.locator('[data-gx="coda-n-s1"]').click(); await page.locator('[data-gx="pan-su"]').click(); await expect(page.locator('.gx-pan h2')).toHaveText('Atlante'); };
const accesso = async (page, valore) => {
  await page.locator('[data-gx="comp-frase"]').click(); await page.locator('[data-gx="menu-s-accesso"]').click();
  await page.locator(`[data-gx="menu-s-accesso-${valore}"]`).click();
  await expect(page.locator('.gx-menu')).toHaveCount(0); await expect.poll(() => attivo(page)).toMatch(/^comp/); /* come una persona: si scrive dopo che il menu si è chiuso e il fuoco è tornato nella casella */
};
const carta = (page) => page.locator('.gx-pan .gx-fid');
/* Avvia e la nascita: senza chiavi il primo messaggio si ferma prima del server (il velo del modello), ma l accesso con cui nasce la sessione
   lo dicono l avviaSessionePendente e la porta avvia (state.permissions, dal gancio dell ospite) e, se arriva, il corpo di startCustomSession */
const parteCon = async (page, stato, atteso, gesto) => {
  const n0 = await page.evaluate(() => window.__accessi.length);
  await gesto();
  await expect(page.locator('[data-view="chat"]')).toBeVisible();
  await expect.poll(() => page.evaluate((n) => window.__accessi.slice(n), n0)).not.toEqual([]);
  expect(new Set(await page.evaluate((n) => window.__accessi.slice(n), n0))).toEqual(new Set([atteso]));
  for (const a of stato.avvii) expect(a?.permessi).toBe(atteso);
};
const attivo = (page) => page.evaluate(() => document.activeElement?.dataset?.gx ?? document.activeElement?.tagName ?? null);

test.use({ viewport: { width: 1440, height: 860 } });

/* ---------- R1 ---------- */
test('GALAXY-FID-01 R1, l esempio del giudice: Workspace write di serie, Accesso pieno, Avvia, carta, Sola lettura dal menu: parte in Sola lettura', async ({ page }) => {
  const stato = await apri(page, { predefinito: 'Workspace write' }); await vaiGalaxy(page); await atlante(page);
  await accesso(page, PIENO);
  await page.locator('[data-gx="comp"]').fill('Scrivi le prove del login');
  await page.locator('[data-gx="comp-avvia"]').click();
  await expect(carta(page)).toBeVisible();
  await accesso(page, 'Read only');
  await expect(carta(page)).toHaveCount(0);
  await page.waitForTimeout(300); /* la promessa della carta chiusa si scioglie dopo il clic: la scelta deve restare */
  await expect(page.locator('[data-gx="comp-frase"]')).toContainText(NOMI['Read only']);
  await expect(page.locator('[data-gx="comp-porta"]')).toHaveCount(0);
  expect(stato.avvii).toEqual([]); expect(stato.post).toEqual([]);
  await parteCon(page, stato, 'Read only', () => page.locator('[data-gx="comp-avvia"]').click());
  expect(stato.post).toEqual([]);
});

test('GALAXY-FID-02 REV-02 del revisore: carta aperta, poi Sola lettura scelta a mano: la scelta resta Sola lettura (anche con Invio)', async ({ page }) => {
  const stato = await apri(page); await vaiGalaxy(page); await atlante(page);
  await accesso(page, PIENO);
  await page.locator('[data-gx="comp"]').fill('Scrivi le prove del login'); await page.locator('[data-gx="comp"]').press('Enter');
  await expect(carta(page)).toBeVisible();
  await accesso(page, 'Read only');
  await expect(carta(page)).toHaveCount(0);
  await page.waitForTimeout(400);
  await expect(page.locator('[data-gx="comp-frase"]')).toContainText(NOMI['Read only']);
  await parteCon(page, stato, 'Read only', () => page.locator('[data-gx="comp"]').press('Enter'));
});

/* S7a e S7b del banco, poi le stesse mosse da ognuno dei tre livelli di serie (con l Accesso pieno di serie la prima scelta non serve) */
const CASI = [];
for (const predefinito of ['Read only', 'Workspace write', PIENO]) for (const scelto of ['Read only', 'Workspace write']) CASI.push({ predefinito, scelto });
for (const { predefinito, scelto } of CASI) {
  const nome = predefinito === 'Workspace write' && scelto === 'Read only' ? 'S7a' : predefinito === PIENO && scelto === 'Workspace write' ? 'S7b' : 'da-serie';
  test(`GALAXY-FID-03 R1 ${nome}: di serie ${predefinito}, carta aperta, ${scelto} a mano: il secondo Avvia parte in ${scelto}, senza carta`, async ({ page }) => {
    const stato = await apri(page, { predefinito }); await vaiGalaxy(page); await atlante(page);
    if (predefinito !== PIENO) await accesso(page, PIENO);
    await page.locator('[data-gx="comp"]').fill('Prova sette');
    await page.locator('[data-gx="comp-avvia"]').click();
    await expect(carta(page)).toBeVisible();
    expect(stato.avvii).toEqual([]);
    await accesso(page, scelto);
    await expect(carta(page)).toHaveCount(0);
    await page.waitForTimeout(400);
    await expect(page.locator('[data-gx="comp-frase"]')).toContainText(NOMI[scelto]);
    await expect(page.locator('[data-gx="comp-porta"]')).toHaveCount(0); /* l avviso dell Accesso pieno non c è più */
    await parteCon(page, stato, scelto, () => page.locator('[data-gx="comp-avvia"]').click());
    await expect(carta(page)).toHaveCount(0);
    expect(stato.post).toEqual([]);
  });
}

test('GALAXY-FID-04 R1: un Esc VERO sulla carta rimette l accesso di prima (la scelta di prima, non il predefinito) e niente parte', async ({ page }) => {
  const stato = await apri(page, { predefinito: 'Workspace write' }); await vaiGalaxy(page); await atlante(page);
  await accesso(page, 'Read only'); await accesso(page, PIENO);
  await page.locator('[data-gx="comp"]').fill('Prova'); await page.locator('[data-gx="comp"]').press('Enter');
  await expect(carta(page)).toBeVisible();
  await expect.poll(() => attivo(page)).toBe('fid-tit');
  await page.keyboard.press('Escape');
  await expect(carta(page)).toHaveCount(0);
  await expect(page.locator('[data-gx="comp-frase"]')).toContainText(NOMI['Read only']);
  expect(stato.avvii).toEqual([]); expect(stato.post).toEqual([]);
  /* e di nuovo Accesso pieno: la carta torna, sempre (l Accesso pieno non scavalca mai la conferma) */
  await accesso(page, PIENO); await page.locator('[data-gx="comp-avvia"]').click();
  await expect(carta(page)).toBeVisible(); expect(stato.avvii).toEqual([]);
});

/* ---------- R2 e G3 ---------- */
for (const [w, h] of [[1024, 640], [1280, 720], [1366, 768], [1440, 860], [1920, 1080]]) for (const tema of ['light', 'dark']) {
  test(`GALAXY-FID-05 R2: a ${w}x${h} ${tema} la carta è intera, Sì e No a schermo e colpiti dal clic vero del mouse`, async ({ page }) => {
    await page.setViewportSize({ width: w, height: h }); await page.emulateMedia({ colorScheme: tema, reducedMotion: 'reduce' });
    const stato = await apri(page, { tema }); await vaiGalaxy(page); await atlante(page);
    await accesso(page, PIENO);
    await page.locator('[data-gx="comp"]').fill('Prova'); await page.locator('[data-gx="comp"]').press('Enter');
    await expect(carta(page)).toBeVisible();
    await expect.poll(() => attivo(page)).toBe('fid-tit');
    await page.waitForTimeout(250);
    const m = await page.evaluate(() => {
      const c = document.querySelector('.gx-pan .gx-fid'); const r = c.getBoundingClientRect(); const pan = document.querySelector('.gx-pan').getBoundingClientRect();
      const b = (sel) => { const e = c.querySelector(sel); const x = e.getBoundingClientRect(); const cx = x.left + x.width / 2, cy = x.top + x.height / 2; const s = document.elementFromPoint(cx, cy);
        return { cx, cy, dentro: x.top >= Math.max(0, pan.top) - 0.5 && x.bottom <= Math.min(innerHeight, pan.bottom) + 0.5 && x.left >= 0 && x.right <= innerWidth, colpito: s === e || e.contains(s), alto: x.height }; };
      return { alta: r.height, serve: c.scrollHeight, cliente: c.clientHeight, si: b('[data-fiducia-si]'), no: b('[data-fiducia-no]'), fuoco: document.activeElement?.dataset?.gx ?? null };
    });
    expect(m.alta, 'la carta non si stringe').toBeGreaterThanOrEqual(m.serve - 1);
    expect(m.cliente).toBeGreaterThanOrEqual(m.serve - 1);
    for (const k of ['si', 'no']) { expect(m[k].dentro, `${k} intero a schermo`).toBe(true); expect(m[k].colpito, `${k} colpito nel suo centro`).toBe(true); expect(m[k].alto).toBeGreaterThan(20); }
    expect(m.fuoco).toBe('fid-tit');
    const scelta = tema === 'light' ? 'si' : 'no';
    await page.mouse.click(m[scelta].cx, m[scelta].cy); /* il clic vero, al punto misurato prima: niente scorrimento di Playwright */
    await expect.poll(() => stato.post.length).toBe(1);
    expect(stato.post[0]).toEqual({ cartellaLibera: CARTELLA, fidata: scelta === 'si' });
  });
}

/* ---------- R4 ---------- */
for (const tema of ['light', 'dark']) {
  test(`GALAXY-FID-06 R4: il Sì della carta dentro la Galaxy ≥ 4,5:1 sul colore calcolato e sui pixel, tema ${tema}`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: tema, reducedMotion: 'reduce' });
    await apri(page, { tema }); await vaiGalaxy(page); await atlante(page);
    await accesso(page, PIENO);
    await page.locator('[data-gx="comp"]').fill('Prova'); await page.locator('[data-gx="comp"]').press('Enter');
    await expect(carta(page)).toBeVisible(); await page.waitForTimeout(300);
    const calcolato = await page.evaluate(() => {
      /* rgb()/rgba() e color(srgb …) (il colore-mix dei temi esce così: letto male, il fondo sembrava trasparente) */
      const rgba = (s) => {
        const c = /color\(srgb ([^)]+)\)/u.exec(s || ''); if (c) { const p = c[1].split(/[\s/]+/u).filter(Boolean).map(Number); return [p[0] * 255, p[1] * 255, p[2] * 255, p.length > 3 ? p[3] : 1]; }
        const m = /rgba?\(([^)]+)\)/u.exec(s || ''); if (!m) return null; const p = m[1].split(/[\s,/]+/u).filter(Boolean).map(Number); return [p[0], p[1], p[2], p.length > 3 ? p[3] : 1];
      };
      const sopra = (f, b) => [0, 1, 2].map((i) => f[i] * f[3] + b[i] * (1 - f[3]));
      const fondo = (el) => { const pila = []; for (let e = el; e; e = e.parentElement) { const c = rgba(getComputedStyle(e).backgroundColor); if (c && c[3] > 0) pila.push(c); if (c && c[3] >= 1) break; } let b = [255, 255, 255]; for (const c of pila.reverse()) b = sopra(c, b); return b; };
      const lum = (c) => { const [r, g, b] = c.map((x) => { const v = x / 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
      const cr = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
      const out = {};
      for (const [nome, sel] of [['si', '[data-fiducia-si]'], ['no', '[data-fiducia-no]'], ['titolo', '.talos-approval__head']]) {
        const el = document.querySelector(`.gx-pan .gx-fid ${sel}`); const b = fondo(el); const col = rgba(getComputedStyle(el).color);
        out[nome] = Math.round(cr(sopra(col, b), b) * 100) / 100;
      }
      return out;
    });
    console.log(`GALAXY-FID-06 ${tema} calcolato ${JSON.stringify(calcolato)}`);
    for (const [nome, v] of Object.entries(calcolato)) expect(v, `${tema} ${nome} calcolato`).toBeGreaterThanOrEqual(4.5);
    /* i pixel del pulsante vero: la fascia centrale (niente angoli tondi né bordo), il fondo è il colore più frequente, la scritta il pixel più lontano da lui */
    await page.mouse.move(2, 2);
    const si = carta(page).locator('[data-fiducia-si]'); const box = await si.boundingBox();
    const png = await page.screenshot({ clip: { x: box.x + 12, y: box.y + box.height * 0.3, width: box.width - 24, height: box.height * 0.4 } });
    const pixel = await page.evaluate(async (b64) => {
      const img = new Image(); img.src = `data:image/png;base64,${b64}`; await img.decode();
      const c = document.createElement('canvas'); c.width = img.width; c.height = img.height; const g = c.getContext('2d'); g.drawImage(img, 0, 0);
      const d = g.getImageData(0, 0, c.width, c.height).data; const conta = new Map();
      for (let i = 0; i < d.length; i += 4) { const k = `${d[i]},${d[i + 1]},${d[i + 2]}`; conta.set(k, (conta.get(k) ?? 0) + 1); }
      const fondo = [...conta.entries()].sort((a, b) => b[1] - a[1])[0][0].split(',').map(Number);
      const lum = (x) => { const [r, gg, bb] = x.map((v) => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * gg + 0.0722 * bb; };
      const cr = (a, b2) => { const [x, y] = [lum(a), lum(b2)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
      let best = 1; for (const k of conta.keys()) best = Math.max(best, cr(k.split(',').map(Number), fondo));
      return Math.round(best * 100) / 100;
    }, png.toString('base64'));
    console.log(`GALAXY-FID-06 ${tema} pixel ${pixel}`);
    expect(pixel, `${tema} Sì sui pixel`).toBeGreaterThanOrEqual(4.5);
  });
}

/* ---------- G2: due progetti, due cartelle ---------- */
test('GALAXY-FID-07 G2: il Sì dato ad Atlante non vale per Faro (due cartelle diverse): su Faro la carta torna', async ({ page }) => {
  const sessioni = [
    { sessionId: 's1', nome: 'Rifare il login', progetto: 'Atlante', conclusa: true, ultimoEsito: 'successo', avviataAlle: fa(3_600_000), modello: 'm' },
    { sessionId: 's3', nome: 'Revisione del parser', progetto: 'Faro', conclusa: true, ultimoEsito: 'successo', avviataAlle: fa(600_000), modello: 'm' },
  ];
  const cartelle = { s1: CARTELLA, s3: 'C:\\progetti\\faro' };
  const stato = await apri(page, { sessioni, cartelle }); await vaiGalaxy(page);
  const progetto = async (nome) => { await page.locator('[data-gx="v-elenco"]').click(); await page.locator('.gx-albero [data-id^="s:"] > .gx-tr', { hasText: nome }).click(); await expect(page.locator('.gx-pan h2')).toHaveText(nome); };
  /* Atlante: la carta (la sua cartella entra fra quelle note della pagina), Esc; poi la cartella di Atlante diventa fidata sul server */
  await progetto('Atlante'); await accesso(page, PIENO); await page.locator('[data-gx="comp"]').fill('A'); await page.locator('[data-gx="comp-avvia"]').click();
  await expect(carta(page)).toBeVisible(); expect(stato.letture.at(-1)).toBe(CARTELLA);
  await page.keyboard.press('Escape'); await expect(carta(page)).toHaveCount(0);
  stato.fidate.set(CARTELLA, true);
  /* Faro: la SUA cartella, mai chiesta: la carta torna (se la fiducia passasse da un progetto all altro, Faro partirebbe senza carta) */
  await page.keyboard.press('Escape'); await expect(page.locator('.gx-pan')).toHaveCount(0);
  await progetto('Faro'); await accesso(page, PIENO); await page.locator('[data-gx="comp"]').fill('F'); await page.locator('[data-gx="comp-avvia"]').click();
  await expect(carta(page)).toBeVisible();
  expect(stato.letture.at(-1)).toBe('C:\\progetti\\faro');
  expect(stato.avvii).toEqual([]); expect(stato.post).toEqual([]);
});
