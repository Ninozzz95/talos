/*
 * Riga 311, X della pillola (prova dal vivo del 21/12 notte, `giudice/velocita/PROVA-DAL-VIVO-TELA-STREAMING.md`, sezione Tela): nel Chromium vero.
 * 1. Il fotogramma d'entrata `tela-entra` sostituiva il `translateX(-50%)` della pillola: la pillola entrava scivolando da destra di ~142 px.
 * 2. Col mouse FERMO sul punto dove la X finisce, lo `:hover` non arrivava mai e `x-sopra` non partiva (neanche ridisegnando):
 *    nel guscio la finestra del segno restava passante e il clic cadeva sull'app sotto.
 * La pagina del segno si costruisce dai SORGENTI (esbuild in memoria, niente build della pagina) e si serve su 127.0.0.1, porta casuale.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { build } from 'esbuild';
import { lanciaBrowserDelleProve } from '../aiuto/lancia-browser-delle-prove.mjs';
import { CANALE_BOLLA, INDIRIZZO_X_FUORI, INDIRIZZO_X_SOPRA } from '../../src/components/computer-use/bolla-messaggi.js';
import { EVENTO_TELA } from '../../src/components/computer-use/tela.js';

const FRONTEND = fileURLToPath(new URL('../..', import.meta.url));
const forma = (id) => ({ id, tipo: 'cerchio', rettangolo: { x: 200, y: 200, w: 120, h: 30 }, frase: 'Qui', nome: { ruolo: 'pulsante', nome: 'Elimina' }, restanti: 30_000 });

async function pagina() {
  const r = await build({
    absWorkingDir: FRONTEND, entryPoints: { segno: 'src/segno.js', 'segno-stile': 'src/styles/segno.css' }, outdir: 'virtuale', entryNames: '[name]',
    bundle: true, format: 'esm', loader: { '.html': 'text' }, platform: 'browser', target: ['chrome120'], charset: 'utf8', external: ['./fonts/*', '/talos/*'],
    write: false, logLevel: 'silent',
  });
  const file = new Map(r.outputFiles.map((f) => [`/${path.basename(f.path)}`, f.contents]));
  file.set('/segno.html', readFileSync(path.join(FRONTEND, 'segno.template.html')));
  const tipi = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' };
  const server = http.createServer((req, res) => {
    const p = new URL(req.url, 'http://x').pathname;
    if (!file.has(p)) { res.writeHead(404).end(); return; }
    res.writeHead(200, { 'content-type': tipi[path.extname(p)] }).end(file.get(p));
  });
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
  return { server, indirizzo: `http://127.0.0.1:${server.address().port}/segno.html?fx=0&fy=0&fw=1280&fh=720&scala=1` };
}

/** Apre la pagina del segno con un guscio finto (`talosTela` e `window.open` registrati), torna come mandare la tela e come sondare la X. */
async function apri(browser, indirizzo, { ridotto = false } = {}) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 }, reducedMotion: ridotto ? 'reduce' : 'no-preference' });
  const page = await ctx.newPage();
  const errori = []; page.on('pageerror', (e) => errori.push(e.message));
  await page.addInitScript(() => {
    window.__aperte = [];
    window.open = (u) => { window.__aperte.push(String(u)); return null; };
    window.talosTela = { togli: () => {} };
  });
  await page.goto(indirizzo);
  const manda = (forme) => page.evaluate(([c, n, v]) => { const ch = new BroadcastChannel(c); ch.postMessage({ tipo: 'evento', evento: { name: n, value: v } }); ch.close(); }, [CANALE_BOLLA, EVENTO_TELA, { forme }]);
  /* la sonda: appena una X NUOVA entra nella pagina, la sua x all'inizio dell'animazione, poi a ogni fotogramma hover e segnali, e la x a fine animazione */
  const sonda = () => page.evaluate(([sopra, fuori]) => new Promise((ok) => {
    const vecchia = document.querySelector('.pillola__x'); const prima = window.__aperte.length;
    const segnali = () => window.__aperte.slice(prima).filter((u) => u === sopra || u === fuori); // il battito passa anche lui da `window.open`
    const centro = (b) => { const r = b.getBoundingClientRect(); return Math.round(r.x + r.width / 2); };
    const parti = (b) => {
      const x0 = centro(b); const fotogrammi = [];
      const giro = () => {
        fotogrammi.push({ hover: b.matches(':hover'), sopra: segnali().includes(sopra) });
        if (fotogrammi.length < 40) requestAnimationFrame(giro); else ok({ x0, x1: centro(b), fotogrammi, dopo: segnali() });
      };
      requestAnimationFrame(giro);
    };
    const oss = new MutationObserver(() => { const b = document.querySelector('.pillola__x'); if (b && b !== vecchia) { oss.disconnect(); parti(b); } });
    oss.observe(document.body, { childList: true, subtree: true });
  }), [INDIRIZZO_X_SOPRA, INDIRIZZO_X_FUORI]);
  return { ctx, page, manda, sonda, errori };
}

let browser; let servito;
test.before(async () => { servito = await pagina(); browser = await lanciaBrowserDelleProve({ headless: true }); });
test.after(async () => { await browser?.close(); servito?.server.close(); });

for (const ridotto of [false, true]) {
  test(`X col mouse fermo${ridotto ? ' (moto ridotto)' : ''}: la pillola non scivola, :hover e x-sopra al fotogramma dopo, anche ridisegnando`, async () => {
    const { ctx, page, manda, sonda, errori } = await apri(browser, servito.indirizzo, { ridotto });
    try {
      // dove la X sta a riposo
      await manda([forma('t1')]); await page.waitForSelector('.pillola__x'); await page.waitForTimeout(500);
      const riposo = await page.evaluate(() => { const r = document.querySelector('.pillola__x').getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; });
      await manda([]); await page.waitForFunction(() => !document.querySelector('.pillola__x'));
      // il mouse si ferma lì PRIMA che la X compaia, e non si muove più
      await page.mouse.move(riposo.x, riposo.y); await page.waitForTimeout(300);
      let attesa = sonda(); await manda([forma('t1')]); const entra = await attesa;
      assert.ok(Math.abs(entra.x0 - entra.x1) <= 1, `la pillola non scivola: x all'inizio ${entra.x0}, alla fine ${entra.x1}`);
      assert.ok(Math.abs(entra.x1 - riposo.x) <= 1, `la X finisce dove stava: ${entra.x1} contro ${riposo.x}`);
      const primoHover = entra.fotogrammi.findIndex((f) => f.hover); const primoSopra = entra.fotogrammi.findIndex((f) => f.sopra);
      assert.ok(primoHover >= 0 && primoHover <= 1, `:hover al fotogramma dopo (fotogramma ${primoHover})`);
      assert.ok(primoSopra >= 0 && primoSopra <= 1, `x-sopra al fotogramma dopo (fotogramma ${primoSopra}): ${JSON.stringify(entra.dopo)}`);
      assert.equal(entra.dopo.filter((u) => u === INDIRIZZO_X_SOPRA).length, 1, 'un solo x-sopra');
      // si ridisegna (una seconda forma), il mouse sempre fermo: prima passanti, poi di nuovo sopra
      attesa = sonda(); await manda([forma('t1'), forma('t2')]); const ridisegno = await attesa;
      assert.deepEqual(ridisegno.dopo, [INDIRIZZO_X_FUORI, INDIRIZZO_X_SOPRA], 'ridisegnata sotto il mouse fermo');
      assert.ok(ridisegno.fotogrammi.findIndex((f) => f.sopra) <= 1);
      // il mouse esce di un salto (un solo movimento): la finestra torna passante
      await page.mouse.move(10, 700); await page.waitForTimeout(100);
      const ultimo = await page.evaluate(([a, b]) => window.__aperte.filter((u) => u === a || u === b).at(-1), [INDIRIZZO_X_SOPRA, INDIRIZZO_X_FUORI]);
      assert.equal(ultimo, INDIRIZZO_X_FUORI, 'uscendo dalla X si torna passanti');
      assert.deepEqual(errori, []);
    } finally { await ctx.close(); }
  });
}

test('X che arriva sotto il mouse fermo MUOVENDOSI (il vecchio fotogramma, rimesso apposta): x-sopra parte lo stesso a fine animazione', async () => {
  const { ctx, page, manda, sonda, errori } = await apri(browser, servito.indirizzo);
  try {
    await manda([forma('t1')]); await page.waitForSelector('.pillola__x'); await page.waitForTimeout(500);
    const riposo = await page.evaluate(() => { const r = document.querySelector('.pillola__x').getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; });
    await manda([]); await page.waitForFunction(() => !document.querySelector('.pillola__x'));
    // Chromium non ricalcola lo :hover quando un'animazione porta la X sotto il mouse fermo: è il caso che solo la pagina può salvare
    await page.addStyleTag({ content: '.tela-strato .pillola.entra{animation:prova-scivola .22s ease-out both}@keyframes prova-scivola{from{opacity:0;transform:translateY(4px)}}' });
    await page.mouse.move(riposo.x, riposo.y); await page.waitForTimeout(300);
    const attesa = sonda(); await manda([forma('t1')]); const entra = await attesa;
    assert.ok(entra.x0 - entra.x1 > 50, `la X arriva davvero muovendosi: ${entra.x0} -> ${entra.x1}`);
    assert.deepEqual(entra.dopo, [INDIRIZZO_X_SOPRA], 'x-sopra a fine animazione, una volta sola');
    assert.deepEqual(errori, []);
  } finally { await ctx.close(); }
});
