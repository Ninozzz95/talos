/*
 * Galaxy V2, lotto 7 (forma FORMA-GALAXY-V2-CODICE-027-2026-12-06, riga 38): i 4 obblighi della B13 con TASTI VERI (page.keyboard, mai il fuoco
 * messo dal codice), più axe-core, la regione viva «Nome. Stato» e i tasti N, L, P, /, ?, Maiusc+F10. Dati: PIENI ed ENORMI del bozzetto
 * (tests/fixtures/galaxy), fatti righe dell'elenco come le manda il server. Movimento ridotto: i corpi stanno fermi mentre si misura.
 * La tela dice cosa ha disegnato nell'ultimo fotogramma: `data-gx-fuoco` (il corpo con l'anello del fuoco e il suo posto), `data-gx-nome-fuoco`
 * (il riquadro del suo nome, vuoto se il nome non c'è) e `data-gx-corpi` (quanti corpi si raggiungono): valori presi dallo stesso disegno.
 * (1) ogni corpo si raggiunge con Tab e frecce, anche «Revisione del parser» d'insieme con ENORMI;
 * (2) l'anello sparisce quando il fuoco esce dalla mappa, e un corpo col fuoco sotto il pannello o sul bordo fa spostare la camera (WCAG 2.4.11);
 * (3) Esc chiude il nome senza spostare il fuoco (WCAG 1.4.13), e la pila di Esc di oggi non cambia;
 * (4) col fuoco il nome compare per tutti i pianeti, anche quelli che senza fuoco non hanno posto (i 27 di PIENI col pannello aperto).
 */
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { expect, test } from '@playwright/test';
import { accendiGalaxy } from './fixtures/galaxy-accesa.mjs';

const require = createRequire(import.meta.url);
const AXE = readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8');
const FIX = (n) => JSON.parse(readFileSync(new URL(`../fixtures/galaxy/${n}.json`, import.meta.url), 'utf8'));
const ora = Date.now(); const fa = (min) => new Date(ora - min * 60_000).toISOString();

/** Una sessione del bozzetto come riga dell'elenco (session-registry `elenca`), con le bandierine che danno lo stesso stato. */
function riga(s, progetto, padreId = null) {
  const r = { sessionId: s.id, nome: s.it, progetto, padreId, avviataAlle: fa((s.minFa ?? 5) + 30), modello: 'z-ai/glm-5.3-flash', conclusa: true, ultimoEsito: 'successo' };
  if (typeof s.token === 'number') r.usageSessione = { prompt_tokens: Math.round(s.token * 0.8), completion_tokens: Math.round(s.token * 0.2) };
  const m = s.motivo;
  switch (s.stato) {
    case 'serve': Object.assign(r, { conclusa: false, ultimoEsito: null, inAttesaApprovazioneDalle: ora - (s.minFa ?? 1) * 60_000 },
      m?.tipo === 'permesso' ? { inAttesaApprovazione: true, motivoAttesa: { tipo: 'permesso', attrezzo: m.attrezzo ?? null, cosa: m.cosa ?? null } } : { inAttesaDomanda: true }); break;
    case 'lavoro': Object.assign(r, { conclusa: false, ultimoEsito: null, inizioGiroAlle: fa(1) }); break;
    case 'muta': Object.assign(r, { conclusa: false, ultimoEsito: null, inizioGiroAlle: fa(9), ultimoEventoAlle: ora - 5 * 60_000 }); break;
    case 'agenti': Object.assign(r, { discendentiAlLavoro: Math.max(1, (s.figlie ?? []).filter((f) => f.stato === 'lavoro').length) }); break;
    case 'pausa': Object.assign(r, { ultimoEsito: 'errore', motivoChiusura: 'in-pausa' }); break;
    case 'interrotta': Object.assign(r, { interrotta: true }); break;
    case 'fermata': Object.assign(r, { ultimoEsito: 'errore', motivoChiusura: 'fermata' }); break;
    case 'errore': Object.assign(r, { ultimoEsito: 'errore' }); break;
    case 'nuova': Object.assign(r, { primoMessaggioAtteso: true, ultimoEsito: null }); break;
    default: break;
  }
  return r;
}
const righeDi = (nome) => FIX(nome).progetti.flatMap((p) => p.sessioni.flatMap((s) => [riga(s, p.nome), ...(s.figlie ?? []).map((f) => riga({ ...f, minFa: s.minFa }, p.nome, s.id))]));
const DATI = { pieni: righeDi('pieni'), enormi: righeDi('enormi') };

async function apri(page, { dati, aspetto, w = 1920, h = 1080 }) {
  await page.setViewportSize({ width: w, height: h }); await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.route('**/api/v1/sessions', (r) => (r.request().method() === 'GET' ? r.fulfill({ json: { ok: true, data: { items: DATI[dati] } } }) : r.fulfill({ json: { ok: false } })));
  /* l'interruttore unico (giudice v3308; L10-A): la Galaxy c'è se il server la dà, e lo dice il Doctor; qui risponde «accesa» */
  await accendiGalaxy(page);
  await page.route('**/api/v1/galaxy/storia**', (r) => r.fulfill({ json: { ok: true, data: { da: null, a: null, minuti: 60, sessioni: [] } } }));
  await page.addInitScript((a) => { try { localStorage.setItem('talos.labs.galaxyV2', '1'); localStorage.setItem('talos.galaxy.v1', JSON.stringify({ aspetto: a })); localStorage.setItem('talos.harness.desktop.settings.v1', JSON.stringify({ appearance: { colorMode: 'dark', uiLanguage: 'it' } })); } catch { /* la prova lo dice da sola */ } }, aspetto);
  await page.goto('/'); await page.waitForFunction(() => window.__talosHarnessUiRuntime); await page.locator('#talosAvvio').waitFor({ state: 'detached', timeout: 10000 });
  await page.locator('[data-gx-nav]').click(); await expect(page.locator('.gx-vista')).toBeVisible(); await page.waitForTimeout(400);
}
const leggi = (page) => page.evaluate(() => {
  const t = document.querySelector('.gx-tela'); const n = (v) => (v ? v.split(' ').map(Number) : null);
  const f = t?.dataset.gxFuoco ?? null; const [id, x, y] = f ? f.split(' ') : [f, null, null];
  return { id, x: x === null ? null : Number(x), y: y === null ? null : Number(y), nome: n(t?.dataset.gxNomeFuoco ?? ''), corpi: Number(t?.dataset.gxCorpi ?? NaN),
    attiva: document.activeElement === t, viva: document.querySelector('.gx-vista > [aria-live]')?.textContent ?? '' };
});
/** Un tasto vero e il fotogramma dopo: si aspetta che la tela abbia ridisegnato il fuoco (o 400 ms, se il tasto non lo cambia). */
async function premi(page, tasto) {
  const prima = await page.evaluate(() => document.querySelector('.gx-tela')?.dataset.gxFuoco ?? null);
  await page.keyboard.press(tasto);
  await page.waitForFunction((p) => (document.querySelector('.gx-tela')?.dataset.gxFuoco ?? null) !== p, prima, { timeout: 400 }).catch(() => {});
  await page.waitForTimeout(60); return leggi(page);
}
/** Tab veri dall'inizio della pagina fino alla mappa. */
async function tabFinoAllaMappa(page) {
  await page.evaluate(() => { document.activeElement?.blur?.(); }); let n = 0;
  await page.locator('body').focus().catch(() => {});
  for (; n < 120; n += 1) { if ((await leggi(page)).attiva) return n; await page.keyboard.press('Tab'); }
  return n;
}
/** Il giro intero con →: ogni passo, chi ha il fuoco, dove sta, il suo nome e cosa dice la regione viva. */
async function giro(page, massimo = 400) {
  const passi = []; let primo = null;
  for (let i = 0; i < massimo; i += 1) {
    const s = await premi(page, 'ArrowRight');
    if (primo === null) primo = s.id; else if (s.id === primo) return { passi, chiuso: true };
    passi.push(s);
  }
  return { passi, chiuso: false };
}
/** Un giro intero con →: per ogni pianeta (una volta) se sta nell area libera e se il suo nome è a vista fuori dal pannello. */
async function giroControllato(page) {
  const fuori = []; let pianeti = 0, conNome = 0; let primo = null; const visti = new Set();
  for (let i = 0; i < 200; i += 1) {
    await premi(page, 'ArrowRight'); await page.waitForTimeout(120); const q = await leggi(page); const L = await liberaDi(page);
    if (primo === null) primo = q.id; else if (q.id === primo) break;
    if (!q.id?.startsWith('pianeta:') || visti.has(q.id)) continue; visti.add(q.id); pianeti += 1;
    const sottoMini = L.mini && q.x > L.mini.left && q.x < L.mini.right && q.y > L.mini.top && q.y < L.mini.bottom;
    const dentro = q.x >= L.l && q.x <= L.r && q.y >= L.t && q.y <= L.b && !sottoMini;
    const nomeOk = q.nome && q.nome[2] > 0 && q.nome[0] >= 0 && q.nome[0] + q.nome[2] <= L.W && (!L.pan || q.nome[0] + q.nome[2] <= L.pan.l || q.nome[1] > L.pan.b || q.nome[1] + q.nome[3] < L.pan.t);
    if (nomeOk) conNome += 1; if (!dentro || !nomeOk) fuori.push({ id: q.id, x: q.x, y: q.y, nome: q.nome, libera: L });
  }
  return { pianeti, conNome, fuori };
}
/** L'area libera della tela nelle coordinate della tela (le stesse di `data-gx-fuoco`): fra le barre, a sinistra del pannello o della coda. */
const liberaDi = (page) => page.evaluate(() => {
  const r = document.querySelector('.gx-tela').getBoundingClientRect();
  const rett = (sel) => [...document.querySelectorAll(sel)].map((e) => e.getBoundingClientRect()).filter((q) => q.width && q.height)
    .map((q) => ({ left: q.left - r.left, top: q.top - r.top, right: q.right - r.left, bottom: q.bottom - r.top }));
  const pan = rett('.gx-pan')[0] ?? rett('.gx-coda')[0] ?? null; /* il pannello, o la coda «Ti serve» */
  const su = Math.max(58, ...rett('.gx-su > *').map((q) => q.bottom)); const giu = Math.min(r.height - 52, ...rett('.gx-giu > *').map((q) => q.top));
  const mini = rett('.gx-mini.gx-mini-acceso')[0] ?? null; /* la minimappa accesa galleggia dentro l area: anche lei copre */
  return { l: 0, t: su, r: pan ? pan.left : r.width, b: giu, pan: pan ? { l: pan.left, t: pan.top, r: pan.right, b: pan.bottom } : null, mini, W: r.width, H: r.height };
});

for (const aspetto of ['minimal', 'rich']) {
  test(`GALAXY-L7-WEB-01 (${aspetto}) ENORMI d'insieme: Tab porta alla mappa, → passa da OGNI corpo (anche «Revisione del parser»), la regione viva dice «Nome. Stato», ogni pianeta col fuoco ha il nome`, async ({ page }) => {
    test.setTimeout(150_000);
    await apri(page, { dati: 'enormi', aspetto });
    const tab = await tabFinoAllaMappa(page); expect(tab, 'la mappa è una fermata del Tab').toBeLessThan(120);
    const { passi, chiuso } = await giro(page);
    const pianeti = passi.filter((p) => p.id?.startsWith('pianeta:')); const conNome = pianeti.filter((p) => p.nome && p.nome[2] > 0);
    const parser = passi.find((p) => /^Revisione del parser\. \S/u.test(p.viva));
    console.log(`GALAXY-L7-WEB-01 ${aspetto} ${JSON.stringify({ tab, passi: passi.length, distinti: new Set(passi.map((p) => p.id)).size, corpi: passi[0]?.corpi, pianeti: pianeti.length, conNome: conNome.length, parser: parser?.id ?? null, senzaNome: pianeti.filter((p) => !(p.nome && p.nome[2] > 0)).slice(0, 6).map((p) => [p.id, p.x, p.y]) })}`);
    expect(chiuso, 'il giro torna al primo').toBe(true);
    expect(new Set(passi.map((p) => p.id)).size, 'ogni corpo disegnato una volta').toBe(passi[0].corpi);
    expect(parser, '«Revisione del parser» si raggiunge coi tasti e la regione viva lo dice').toBeTruthy();
    expect(parser.nome, 'col fuoco il suo nome compare').toBeTruthy();
    expect(conNome.length, 'col fuoco compare il nome di ogni pianeta').toBe(pianeti.length);
  });

  test(`GALAXY-L7-WEB-02 (${aspetto}) PIENI: d insieme ogni pianeta col fuoco ha il nome a vista; col pannello aperto un corpo sotto il pannello o sul bordo fa spostare la camera (WCAG 2.4.11)`, async ({ page }) => {
    test.setTimeout(150_000);
    await apri(page, { dati: 'pieni', aspetto });
    await tabFinoAllaMappa(page);
    const insieme = await giroControllato(page);
    await page.keyboard.press('Enter'); await expect(page.locator('.gx-pan')).toBeVisible(); await page.waitForTimeout(500);
    for (let n = 0; n < 60 && !(await leggi(page)).attiva; n += 1) await page.keyboard.press('Shift+Tab');
    expect((await leggi(page)).attiva, 'Maiusc+Tab torna alla mappa col pannello aperto').toBe(true);
    const pannello = await giroControllato(page);
    console.log(`GALAXY-L7-WEB-02 ${aspetto} ${JSON.stringify({ insieme: { pianeti: insieme.pianeti, conNome: insieme.conNome, fuori: insieme.fuori.slice(0, 3) },
      pannello: { pianeti: pannello.pianeti, conNome: pannello.conNome, fuori: pannello.fuori.slice(0, 3) } })}`);
    expect(insieme.pianeti, 'd insieme i pianeti di PIENI (24 sessioni; le finite vecchie stanno nelle cinture, corpi del giro anche loro)').toBeGreaterThanOrEqual(20);
    expect(pannello.pianeti, 'col pannello aperto si gira il sistema avvicinato').toBeGreaterThan(3);
    expect(insieme.fuori, 'd insieme nessun pianeta col fuoco sotto le barre o senza nome').toEqual([]);
    expect(pannello.fuori, 'nessun pianeta col fuoco sotto il pannello, sotto le barre o senza nome').toEqual([]);
  });
}

for (const aspetto of ['minimal', 'rich']) {
  test(`GALAXY-L7-WEB-07 (${aspetto}) ENORMI d insieme a 1024×640: i corpi sotto la coda «Ti serve» o sul bordo, col fuoco, fanno spostare la camera e mostrano il nome (WCAG 2.4.11)`, async ({ page }) => {
    test.setTimeout(150_000);
    await apri(page, { dati: 'enormi', aspetto, w: 1024, h: 640 });
    await expect(page.locator('.gx-coda > *').first()).toBeVisible();
    await tabFinoAllaMappa(page);
    const g = await giroControllato(page);
    console.log(`GALAXY-L7-WEB-07 ${aspetto} ${JSON.stringify({ pianeti: g.pianeti, conNome: g.conNome, fuori: g.fuori.slice(0, 3) })}`);
    expect(g.pianeti, 'gli stessi 94 pianeti della vista d insieme a 1920 (WEB-01): nessuno resta fuori dal giro quando la camera si sposta').toBe(94);
    expect(g.fuori, 'nessun corpo col fuoco sotto la coda, sotto le barre o senza nome').toEqual([]);
  });
}

test('GALAXY-L7-WEB-03 l anello del fuoco sparisce quando il fuoco esce dalla mappa, e torna sullo stesso corpo', async ({ page }) => {
  await apri(page, { dati: 'pieni', aspetto: 'minimal' });
  await tabFinoAllaMappa(page); await premi(page, 'ArrowRight'); const a = await premi(page, 'ArrowRight');
  expect(a.id).toMatch(/^(pianeta|stella|cintura):/u);
  await page.keyboard.press('Tab'); await page.waitForTimeout(250);
  const fuori = await leggi(page); expect(fuori.attiva).toBe(false); expect(fuori.id, 'fuori dalla mappa niente anello').toBe('');
  await page.keyboard.press('Shift+Tab'); await page.waitForTimeout(250);
  const dentro = await leggi(page); expect(dentro.attiva).toBe(true); expect(dentro.id, 'tornati, il fuoco è dove stava').toBe(a.id);
});

test('GALAXY-L7-WEB-04 Esc chiude il nome del corpo col fuoco senza spostare il fuoco (WCAG 1.4.13); la seconda Esc fa ciò che fa oggi', async ({ page }) => {
  test.setTimeout(150_000);
  await apri(page, { dati: 'enormi', aspetto: 'minimal' });
  await tabFinoAllaMappa(page); let s = null;
  for (let i = 0; i < 400; i += 1) { s = await premi(page, 'ArrowRight'); if (/^Revisione del parser\./u.test(s.viva)) break; }
  expect(s.viva).toMatch(/^Revisione del parser\./u); expect(s.nome, 'col fuoco il nome c è').toBeTruthy();
  const dopo = await premi(page, 'Escape'); await page.waitForTimeout(150); const q = await leggi(page);
  expect(q.attiva, 'il fuoco resta sulla mappa').toBe(true); expect(q.id, 'il fuoco resta sullo stesso corpo').toBe(s.id); expect(q.nome, 'il nome è chiuso').toBeNull(); void dopo;
  const avanti = await premi(page, 'ArrowRight'); expect(avanti.id).not.toBe(s.id); expect(avanti.nome, 'sul corpo dopo il nome torna').toBeTruthy();
  const indietro = await premi(page, 'ArrowLeft'); expect(indietro.id, '← riporta al corpo di prima: il fuoco non si era spostato').toBe(s.id);
  await premi(page, 'Escape'); await premi(page, 'Escape'); await page.waitForTimeout(150);
  expect((await leggi(page)).id, 'la seconda Esc toglie il fuoco dal corpo, come oggi').toBe('');
});

test('GALAXY-L7-WEB-05 i tasti del bozzetto: N, L (e la ricerca per iniziale dell albero), P, /, ?, Maiusc+F10', async ({ page }) => {
  await apri(page, { dati: 'pieni', aspetto: 'rich' });
  await tabFinoAllaMappa(page);
  const primaInCoda = (await page.locator('.gx-coda [data-gx^="coda-n-"]').first().textContent()).trim();
  await page.keyboard.press('n'); await expect(page.locator('.gx-pan')).toBeVisible();
  await expect(page.locator('.gx-pan h2')).toHaveText(primaInCoda);
  await page.keyboard.press('Escape'); await expect(page.locator('.gx-pan')).toHaveCount(0);
  await page.keyboard.press('l'); await expect(page.locator('.gx-albero')).toBeVisible();
  await expect.poll(() => page.evaluate(() => document.activeElement?.getAttribute('role'))).toBe('treeitem');
  const voce = () => page.evaluate(() => document.activeElement?.querySelector('b')?.textContent ?? '');
  await page.keyboard.press('r'); await expect.poll(voce).toMatch(/^R/u);
  /* il bozzetto ricorda le lettere battute entro 600 ms: fra una ricerca e l altra si aspetta */
  await page.waitForTimeout(700);
  /* N e L sono anche tasti della schermata: nell albero una lettera che trova una voce è la ricerca per iniziale (APG), non il tasto */
  await page.keyboard.press('n'); await expect.poll(voce).toMatch(/^N/u);
  await page.waitForTimeout(700); await page.keyboard.press('l'); await expect.poll(voce).toMatch(/^L/u);
  /* l elenco si rifà a ogni lettura (ogni 2 s se qualcosa lavora): la voce col fuoco resta col fuoco nel nodo nuovo */
  await page.evaluate(() => { window.__gxVoce = document.activeElement; });
  await expect.poll(() => page.evaluate(() => window.__gxVoce.isConnected), { timeout: 10_000, message: 'l elenco si è rifatto' }).toBe(false);
  await expect.poll(voce).toMatch(/^L/u); expect(await page.evaluate(() => document.activeElement?.getAttribute('role'))).toBe('treeitem');
  await expect(page.locator('.gx-albero'), 'l elenco resta aperto').toBeVisible(); await expect(page.locator('.gx-pan')).toHaveCount(0);
  await page.keyboard.press('Escape'); await page.locator('[data-gx="v-mappa"]').click(); await expect(page.locator('.gx-albero')).toHaveCount(0);
  await page.locator('.gx-tela').focus();
  await page.keyboard.press('p'); await expect(page.locator('[data-gx="movimento"]')).toHaveAttribute('aria-pressed', 'true');
  await page.keyboard.press('p'); await expect(page.locator('[data-gx="movimento"]')).toHaveAttribute('aria-pressed', 'false');
  await page.keyboard.press('/'); await expect.poll(() => page.evaluate(() => document.activeElement?.dataset?.gx)).toBe('cerca');
  await page.keyboard.press('Escape'); await page.locator('.gx-tela').focus();
  await page.keyboard.press('?'); await expect(page.locator('.gx-foglio')).toBeVisible(); await page.keyboard.press('Escape'); await expect(page.locator('.gx-foglio')).toHaveCount(0);
  await page.locator('.gx-tela').focus(); let s = null;
  for (let i = 0; i < 10; i += 1) { s = await premi(page, 'ArrowRight'); if (s.id?.startsWith('pianeta:')) break; }
  await page.keyboard.press('Shift+F10'); await expect(page.locator('.gx-menu')).toBeVisible();
  await page.keyboard.press('Escape'); await expect(page.locator('.gx-menu')).toHaveCount(0);
  expect((await leggi(page)).attiva, 'il menu chiuso ridà il fuoco alla mappa').toBe(true);
});

for (const stato of ['mappa', 'pannello', 'elenco']) {
  test(`GALAXY-L7-WEB-06 axe-core: 0 violazioni sulla schermata (${stato})`, async ({ page }) => {
    await apri(page, { dati: 'pieni', aspetto: 'rich' });
    if (stato === 'pannello') { await page.locator('.gx-coda [data-gx^="coda-n-"]').first().click(); await expect(page.locator('.gx-pan')).toBeVisible(); }
    if (stato === 'elenco') { await page.locator('[data-gx="v-elenco"]').click(); await expect(page.locator('.gx-albero')).toBeVisible(); }
    /* axe dentro la pagina dal protocollo del browser: un <script> aggiunto passa dalla CSP della app (nel rosso, una volta su tre, cadeva lì) */
    await page.evaluate(`${AXE}
;void 0`);
    const v = await page.evaluate(async () => (await window.axe.run(document.querySelector('.gx-pane'), { resultTypes: ['violations'] })).violations.map((x) => ({ id: x.id, impact: x.impact, nodi: x.nodes.map((n) => n.target.join(' ')).slice(0, 4) })));
    console.log(`GALAXY-L7-WEB-06 ${stato} ${JSON.stringify(v)}`);
    expect(v).toEqual([]);
  });
}

test('GALAXY-L7-WEB-08 l albero come nel bozzetto (tastiAlbero): ogni lettera resta nell elenco, con giro a capo e 600 ms di memoria; Esc torna alla mappa', async ({ page }) => {
  await apri(page, { dati: 'pieni', aspetto: 'rich' });
  await page.locator('[data-gx="v-elenco"]').click(); await expect(page.locator('.gx-albero')).toBeVisible();
  await expect.poll(() => page.evaluate(() => document.activeElement?.getAttribute('role'))).toBe('treeitem');
  const voce = () => page.evaluate(() => document.activeElement?.querySelector('b')?.textContent ?? '');
  /* giro a capo: dall ultima voce una lettera cerca anche dall inizio */
  const nomi = await page.evaluate(() => [...document.querySelectorAll('.gx-albero [role=treeitem] b')].map((x) => x.textContent ?? ''));
  await page.keyboard.press('End'); await expect.poll(voce).toBe(nomi[nomi.length - 1]);
  await page.keyboard.press(nomi[0][0].toLowerCase()); await expect.poll(voce).toBe(nomi[0]);
  /* due lettere entro 600 ms sono una parola sola */
  await page.waitForTimeout(700); await page.keyboard.press('r'); await page.keyboard.press('e'); await expect.poll(voce).toMatch(/^Re/u);
  await page.waitForTimeout(700); await page.keyboard.press('e'); await expect.poll(voce).toMatch(/^E/u);
  /* una lettera senza voce resta nell albero: W (nuova finestra) e L (cambia vista) non scappano ai tasti della schermata */
  const prima = await voce();
  await page.waitForTimeout(700); await page.keyboard.press('w'); await page.waitForTimeout(300);
  await expect(page.locator('.sheet-dialog--new-session')).toHaveCount(0); await expect(page.locator('.gx-albero')).toBeVisible(); expect(await voce()).toBe(prima);
  await page.waitForTimeout(700); await page.keyboard.press('l'); await expect.poll(voce).toMatch(/^L/u); await expect(page.locator('.gx-albero')).toBeVisible();
  /* Esc dall elenco torna alla mappa, col fuoco sulla mappa */
  await page.keyboard.press('Escape'); await expect(page.locator('.gx-albero')).toHaveCount(0);
  expect((await leggi(page)).attiva).toBe(true);
});

/* ---- L10-A (BRIEF-GALAXY-L10A-2026-12-13): i tasti che mancavano, con tasti veri ---- */
const cercaTipo = async (page, tipo, massimo = 200) => { let s = null; for (let i = 0; i < massimo; i += 1) { s = await premi(page, 'ArrowRight'); if (s.id?.startsWith(`${tipo}:`)) return s; } return s; };

test('GALAXY-L10A-WEB-A1 sopra un sole o una cintura non c è un nome da chiudere: la PRIMA Esc toglie già il fuoco (prima non faceva niente)', async ({ page }) => {
  await apri(page, { dati: 'pieni', aspetto: 'minimal' });
  await tabFinoAllaMappa(page);
  for (const tipo of ['stella', 'cintura']) {
    const s = await cercaTipo(page, tipo);
    expect(s.id, `il giro arriva a una ${tipo}`).toMatch(new RegExp(`^${tipo}:`, 'u')); expect(s.nome, `una ${tipo} col fuoco non ha il nome da chiudere`).toBeNull();
    await premi(page, 'Escape'); await page.waitForTimeout(150); const q = await leggi(page);
    expect(q.attiva, 'il fuoco resta sulla mappa').toBe(true);
    expect(q.id, `la prima Esc su una ${tipo} toglie il fuoco dal corpo`).toBe('');
    expect(q.viva).toBe('Niente col fuoco. Maiusc+F10 apre il menu del cielo; le frecce riprendono una stella.');
  }
  /* su un pianeta resta il passo di L7: la prima Esc chiude il nome (WEB-04 lo prova per intero) */
  const p = await cercaTipo(page, 'pianeta'); expect(p.nome).toBeTruthy();
  await premi(page, 'Escape'); await page.waitForTimeout(150); expect((await leggi(page)).id, 'sul pianeta la prima Esc lascia il fuoco').toBe(p.id);
});

test('GALAXY-L10A-WEB-A3 Spazio sbircia il corpo col fuoco (bozzetto tastiTela): la scheda resta e segue le frecce, Spazio o Esc la chiudono, il fuoco resta', async ({ page }) => {
  await apri(page, { dati: 'pieni', aspetto: 'rich' });
  await tabFinoAllaMappa(page);
  const passa = page.locator('.gx-passa');
  const p = await cercaTipo(page, 'pianeta'); const titolo = p.viva.split('. ')[0];
  await expect(passa).toBeHidden();
  await page.keyboard.press('Space'); await expect(passa, 'Spazio apre la scheda del corpo col fuoco').toBeVisible();
  await expect(passa.locator('b')).toHaveText(titolo);
  expect((await leggi(page)).id, 'Spazio non sposta il fuoco').toBe(p.id);
  /* con la scheda aperta le frecce la portano sul corpo nuovo: un sole dice il progetto e le sessioni */
  const s = await cercaTipo(page, 'stella'); expect(s.id).toMatch(/^stella:/u);
  await expect(passa).toBeVisible(); await expect(passa.locator('small')).toHaveText(/^(1 sessione|\d+ sessioni)/u);
  const c = await cercaTipo(page, 'cintura'); expect(c.id).toMatch(/^cintura:/u);
  await expect(passa.locator('b')).toHaveText(/^altre \d+ finite$/u); await expect(passa.locator('small')).toHaveText('Clic per vederle tutte');
  await page.keyboard.press('Space'); await expect(passa, 'un altro Spazio la chiude').toBeHidden();
  await page.keyboard.press('Space'); await expect(passa).toBeVisible();
  await page.keyboard.press('Escape'); await expect(passa, 'Esc chiude la scheda: è un livello della pila').toBeHidden();
  expect((await leggi(page)).id, 'e il fuoco resta lì').toBe(c.id);
  await page.keyboard.press('Space'); await expect(passa).toBeVisible();
  await page.keyboard.press('Tab'); await expect(passa, 'il fuoco esce dalla mappa: la scheda si chiude').toBeHidden();
  await page.keyboard.press('Shift+Tab'); await page.keyboard.press('?'); await expect(page.locator('.gx-foglio')).toContainText('Sbircia quello col fuoco');
});

test('GALAXY-L10A-WEB-A5 la regione viva dice cosa è un sole (progetto e sessioni) e una cintura (le sessioni finite), non il nome nudo', async ({ page }) => {
  await apri(page, { dati: 'pieni', aspetto: 'minimal' });
  await tabFinoAllaMappa(page);
  const s = await cercaTipo(page, 'stella'); expect(s.viva).toMatch(/^.+, progetto, (1 sessione|\d+ sessioni)$/u);
  const c = await cercaTipo(page, 'cintura'); expect(c.viva).toMatch(/^.+, cintura delle sessioni finite: altre \d+ finite$/u);
});

test('GALAXY-L10A-WEB-A8 Esc nell Elenco chiede UNA volta se c è una finestra sopra (prima due), e con una finestra sopra l Elenco resta', async ({ page }) => {
  await apri(page, { dati: 'pieni', aspetto: 'rich' });
  await page.locator('[data-gx="v-elenco"]').click(); await expect(page.locator('.gx-albero')).toBeVisible();
  await expect.poll(() => page.evaluate(() => document.activeElement?.getAttribute('role'))).toBe('treeitem');
  /* le domande «c è una finestra sopra?» (porte.finestraSopra: `dialog[open]`) fatte dai tasti della schermata */
  await page.evaluate(() => {
    const prima = Document.prototype.querySelector; window.__gxSopra = 0;
    Document.prototype.querySelector = function (sel) { if (sel === 'dialog[open]' && /tastiRadice/u.test(new Error().stack ?? '')) window.__gxSopra += 1; return prima.call(this, sel); };
  });
  const d = await page.evaluateHandle(() => { const x = document.createElement('dialog'); x.textContent = 'sopra'; document.body.append(x); x.show(); return x; });
  await page.locator('.gx-albero [role=treeitem]').first().focus();
  await page.keyboard.press('Escape'); await page.waitForTimeout(200);
  await expect(page.locator('.gx-albero'), 'una finestra sopra: la sua Esc vince, l Elenco resta').toBeVisible();
  await d.evaluate((x) => x.remove()); await page.evaluate(() => { window.__gxSopra = 0; });
  await page.locator('.gx-albero [role=treeitem]').first().focus();
  await page.keyboard.press('Escape'); await expect(page.locator('.gx-albero')).toHaveCount(0);
  expect(await page.evaluate(() => window.__gxSopra), 'una domanda sola per Esc').toBe(1);
});
