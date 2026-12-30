import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { test, expect } from '@playwright/test';

/*
 * F0210-L (21/12/2026): where the card's pieces really land, in a real browser with the REAL product modules and CSS served from
 * source (no build, no TALOS server, no keys, no photos). The live reds of 0.2.9: the program panel measured 0×0, and on the phone
 * the «⋯» sheet opened under the composer. Run alone from harness-ui/frontend:
 *   npx playwright test -c lab/carta-flussi/playwright.config.mjs luoghi
 */
const RADICE = resolve(fileURLToPath(new URL('.', import.meta.url)), '..', '..');
const TIPI = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml' };

let server, base;
test.beforeAll(async () => {
  server = createServer(async (req, res) => {
    const percorso = normalize(join(RADICE, decodeURIComponent(new URL(req.url, 'http://x').pathname)));
    if (!percorso.startsWith(RADICE)) { res.writeHead(403).end(); return; }
    let corpo; try { corpo = await readFile(percorso); } catch { res.writeHead(404).end(); return; }
    res.writeHead(200, { 'content-type': TIPI[extname(percorso)] ?? 'application/octet-stream' }).end(corpo);
  });
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
  base = `http://127.0.0.1:${server.address().port}/lab/carta-flussi/index.html?stato=corso&vista=pc&tema=dark&lingua=en`;
});
test.afterAll(async () => { await new Promise((ok) => server.close(ok)); });

/** The chat of the app in small: an isolated screen, a closed turn that holds the card, later turns, the composer after them. */
async function scena(page, telefono) {
  await page.goto(base);
  await page.evaluate(async (tel) => {
    const { montaCarteFlussi, hostDelPannello } = await import('/src/components/carta-flussi/monta.js');
    document.body.innerHTML = `
      <section id="schermoChat" style="position:fixed;inset:0;isolation:isolate;display:flex;flex-direction:column">
        <div id="conversation" style="flex:1;min-height:0;overflow:auto">${'<div class="talos-turn" data-disegnato="1"><p>turn</p></div>'.repeat(6)}</div>
        <div id="composer" style="position:relative;z-index:5;height:160px;background:#444"><textarea style="width:100%;height:100%"></textarea></div>
      </section>
      <aside id="colonna" style="position:fixed;right:0;top:0;width:420px;height:900px;display:flex;flex-direction:column">
        <section id="railAgenti" class="inspector-section"><p>agents</p></section></aside>
      <div hidden><section id="inspector-agents"></section></div>`;
    if (tel) document.getElementById('colonna').remove();
    else document.getElementById('schermoChat').style.right = '420px'; // the column stands beside the chat, not over it
    const turno = document.querySelector('.talos-turn');
    const carte = montaCarteFlussi({
      client: { comando: async () => ({ ok: true }) }, telefono: tel,
      creaHost: () => Object.assign(document.createElement('div'), { className: 'cf-host' }),
      nellaChat: (h) => turno.append(h),
      hostPannello: () => hostDelPannello(document.getElementById('railAgenti')),
      montaGrafo: (nodo) => { nodo.innerHTML = '<div class="talos-grafo">graph</div>'; return { distruggi() { window.spenti = (window.spenti ?? 0) + 1; } }; },
    });
    window.figlio = (id) => carte.riceviAgenti({ version: 1, childId: id, parentId: 'r', agent: { sessionId: id, padreId: 'r', nome: id, conclusa: false, interrotta: false, programma: { runId: 'run-1', tettoUsd: 0.25, spesoUsd: 0, superato: null } } });
    window.figlio('a');
  }, telefono);
}
/** What the person touches at the middle of every item of `selettore`: true when it is that item. */
const toccabili = (page, selettore) => page.locator(selettore).evaluateAll((voci) => voci.map((v) => {
  const r = v.getBoundingClientRect();
  return r.width > 0 && v.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
}));
const TELEFONO = { viewport: { width: 412, height: 915 }, hasTouch: true, reducedMotion: 'reduce' };

test('F0210-L-01: on the phone every item of the «⋯» sheet is above the composer and can be touched', async ({ browser }) => {
  const page = await browser.newPage(TELEFONO);
  await scena(page, true);
  expect(await page.locator('.talos-turn').first().evaluate((n) => getComputedStyle(n).contentVisibility), 'the product rule that traps a fixed sheet').toBe('auto');
  await page.locator('[data-azione="menu"]').click();
  const voci = await toccabili(page, '.cf-sheet .cf-menu__voce');
  expect(voci.length).toBeGreaterThan(1);
  expect(voci).toEqual(voci.map(() => true));
  const foglio = await page.locator('.cf-sheet').boundingBox();
  expect(Math.round(foglio.y + foglio.height)).toBe(915);
  expect(Math.round(foglio.width)).toBe(412);
  await page.close();
});

test('F0210-L-02: the sheet keeps the focus, survives a new helper and gives the focus back', async ({ browser }) => {
  const page = await browser.newPage(TELEFONO);
  await scena(page, true);
  await page.locator('[data-azione="menu"]').click();
  await page.evaluate(() => { window.voce = document.querySelector('.cf-sheet .cf-menu__voce'); window.figlio('b'); });
  expect(await page.evaluate(() => window.voce.isConnected), 'a helper that arrives does not take the sheet from under the finger').toBe(true);
  const voci = await page.locator('.cf-sheet .cf-menu__voce').count();
  for (let i = 0; i < voci; i += 1) await page.keyboard.press('Tab');
  expect(await page.evaluate(() => document.activeElement === window.voce), 'Tab goes round inside the sheet').toBe(true);
  await page.keyboard.press('Shift+Tab');
  expect(await page.evaluate(() => document.activeElement?.dataset.azione)).toBe('annulla');
  await page.keyboard.press('Escape');
  await expect(page.locator('.cf-velo')).toHaveCount(0);
  expect(await page.evaluate(() => document.activeElement?.dataset.azione)).toBe('menu');
  await page.locator('[data-azione="menu"]').click();
  await page.mouse.click(200, 60);
  await expect(page.locator('.cf-velo')).toHaveCount(0);
  await page.close();
});

test('F0210-L-03: the phone graph sheet covers the page, survives a new helper and closes', async ({ browser }) => {
  const page = await browser.newPage(TELEFONO);
  await scena(page, true);
  await page.locator('[data-azione="menu"]').click();
  await page.locator('.cf-sheet [data-azione="apriGrafo"]').click();
  const foglio = await page.locator('.cf-foglio-grafo').boundingBox();
  expect([foglio.x, foglio.y, foglio.width, foglio.height].map(Math.round)).toEqual([0, 0, 412, 915]);
  const grafo = await page.locator('.cf-foglio-grafo .talos-grafo').boundingBox();
  expect(grafo.width).toBeGreaterThan(300);
  expect(grafo.height).toBeGreaterThan(500);
  await page.evaluate(() => window.figlio('b'));
  expect(await page.evaluate(() => window.spenti ?? 0), 'the live graph is not rebuilt').toBe(0);
  expect(await toccabili(page, '[data-azione="chiudiFoglio"]')).toEqual([true]);
  await page.locator('[data-azione="chiudiFoglio"]').click();
  await expect(page.locator('.cf-velo')).toHaveCount(0);
  expect(await page.evaluate(() => window.spenti)).toBe(1);
  await page.close();
});

/*
 * F0210-V-L: real clicks after a new message and on the way back to a ready chat. The lines that decide what happens to the cards
 * are the ones of legacy/app.js, read from the served source: without them the test would only prove its own copy.
 */
async function scenaDellaChat(page, telefono) {
  await scena(page, telefono);
  await page.evaluate(async (tel) => {
    const { montaCarteFlussi, hostDelPannello } = await import('/src/components/carta-flussi/monta.js');
    const app = await (await fetch('/src/legacy/app.js')).text();
    const pezzo = (da, a) => { const i = app.indexOf(da); const f = app.indexOf(a, i); if (i < 0 || f < 0) throw new Error(`app.js lost ${da}`); return app.slice(i, f); };
    const w = { comandi: [], spenti: 0, state: { realSession: { id: 's1', generation: 1 } }, pronta: null };
    const colonna = document.getElementById('conversation');
    for (const h of colonna.querySelectorAll('.cf-host')) h.remove();
    const ambiente = {
      state: w.state, hostDelPannello, API: '', creaClientGrafo: ({ sessionId }) => ({
        comando: async (s, c) => { w.comandi.push(`${sessionId}/${s.runId}/${c}`); return { ok: true, dati: { closed: 0 } }; },
        panoramica: async (s) => ({ data: { runId: s.runId, status: 'running' } }),
      }),
      montaCarteFlussi: (o) => montaCarteFlussi({ ...o, telefono: tel }),
      $: (s) => document.querySelector(s), nellaChat: (h) => colonna.querySelector('.talos-turn').append(h), markMotionEnter() {},
      pannelloFlottante: () => false, appShell: document.body, openPanel() {}, toggleDesktopInspector() {}, setInspectorTab() {},
      grafoDelFlusso: (nodo) => { nodo.innerHTML = '<div class="talos-grafo">graph</div>'; return { distruggi() { w.spenti += 1; } }; },
    };
    const tenuta = `${pezzo('let carteFlussi = null;', '    return carteFlussi;\n  }\n')} return carteFlussi; }`;
    const ritorno = pezzo('function rimettiChatPronta(voce) {', '\n  }\n').split('\n').filter((r) => /carteFlussi/.test(r)).join('\n');
    const righe = new Function('ambiente', `with (ambiente) { ${tenuta}
      return { carte: () => carteFlussiDellaSessione(),
        nuova(continua) { ${pezzo('const generation = (state.realSession.generation += 1);', '\n')}
          return generation; },
        parcheggia(registro, rs, voce, colonna, frammento) { ${pezzo('const tenuta = registro.parcheggia(rs.id, voce);', 'registro.ultimoEsito = { sessionId: rs.id')} },
        rimetti(voce) { ${ritorno}
        } }; }`)(ambiente);
    w.figlio = (id) => righe.carte().riceviAgenti({ version: 1, childId: id, parentId: 's1', agent: { sessionId: id, padreId: 's1', nome: id, conclusa: false, interrotta: false, programma: { runId: 'run-1', tettoUsd: 0.25, spesoUsd: 0, superato: null } } });
    w.messaggio = () => { righe.nuova(true); };
    w.lascia = () => {
      const frammento = document.createDocumentFragment(); frammento.append(...colonna.childNodes);
      w.pronta = { sessionId: 's1', frammento, moduli: {} };
      righe.parcheggia({ parcheggia: () => true }, w.state.realSession, w.pronta, colonna, frammento);
      righe.nuova(false); w.state.realSession.id = 's2';
    };
    w.torna = () => { righe.nuova(false); colonna.replaceChildren(w.pronta.frammento); righe.rimetti(w.pronta); w.state.realSession.id = 's1'; };
    window.chat = w;
    w.figlio('a');
  }, telefono);
}

test('F0210-V-L-01: on the PC the clicks answer after a new message and after the return to a ready chat', async ({ browser }) => {
  const page = await browser.newPage({ viewport: { width: 1920, height: 1080 }, reducedMotion: 'reduce' });
  await scenaDellaChat(page, false);
  await page.locator('.cf-host [data-azione="menu"]').click();
  await page.locator('.cf-menu [data-azione="apriGrafo"]').click();
  await expect(page.locator('#colonna .talos-grafo')).toBeVisible();
  await page.evaluate(() => { window.nodoVivo = document.querySelector('#colonna .cf-grafo-vivo'); window.chat.messaggio(); window.chat.figlio('b'); });
  await expect(page.locator('.cf-host')).toHaveCount(1);
  expect(await page.evaluate(() => [window.nodoVivo.isConnected, window.chat.spenti]), 'the open graph is the same one').toEqual([true, 0]);
  await page.locator('#colonna [data-scheda="aiutanti"]').click();
  await expect(page.locator('#colonna .cf-panel-host')).toContainText('b');
  await page.locator('.cf-host [data-azione="menu"]').click();
  await page.evaluate(() => window.chat.lascia());
  await expect(page.locator('.cf-host')).toHaveCount(0);
  await expect(page.locator('#colonna .cf-panel-host')).toBeEmpty();
  await page.evaluate(() => window.chat.torna());
  await expect(page.locator('.cf-host')).toHaveCount(1);
  await expect(page.locator('.cf-menu')).toHaveCount(0);
  await page.locator('.cf-host [data-azione="menu"]').click();
  await page.locator('.cf-menu [data-azione="apriGrafo"]').click();
  await expect(page.locator('#colonna .talos-grafo')).toBeVisible();
  await page.locator('.cf-host [data-azione="ferma"]').click();
  expect(await page.evaluate(() => window.chat.comandi)).toEqual(['s1/run-1/cancel']);
  await page.close();
});

test('F0210-V-L-02: on the phone the open sheet stays after a message, leaves with the chat and opens again on return', async ({ browser }) => {
  const page = await browser.newPage(TELEFONO);
  await scenaDellaChat(page, true);
  await page.locator('.cf-host [data-azione="menu"]').click();
  await page.evaluate(() => { window.voce = document.querySelector('.cf-sheet .cf-menu__voce'); window.chat.messaggio(); window.chat.figlio('b'); });
  expect(await page.evaluate(() => window.voce.isConnected), 'the sheet under the finger is the same').toBe(true);
  await page.locator('.cf-sheet [data-azione="apriGrafo"]').click();
  await expect(page.locator('.cf-foglio-grafo .talos-grafo')).toBeVisible();
  await page.evaluate(() => window.chat.lascia());
  expect(await page.evaluate(() => document.querySelectorAll('.cf-velo').length), 'gone at once, not a frame later').toBe(0);
  expect(await page.evaluate(() => window.chat.spenti)).toBe(1);
  await page.evaluate(() => window.chat.torna());
  await page.locator('.cf-host [data-azione="menu"]').click();
  await page.locator('.cf-sheet [data-azione="apriGrafo"]').click();
  await expect(page.locator('.cf-foglio-grafo .talos-grafo')).toBeVisible();
  await page.close();
});

test('F0210-L-04: on the PC the graph has a real size in the visible column and leaves with the Agents section', async ({ browser }) => {
  const page = await browser.newPage({ viewport: { width: 1920, height: 1080 }, reducedMotion: 'reduce' });
  await scena(page, false);
  await page.locator('[data-azione="menu"]').click();
  await page.locator('.cf-menu [data-azione="apriGrafo"]').click();
  const grafo = await page.locator('#colonna .cf-grafo-vivo').boundingBox();
  expect(grafo.width).toBeGreaterThan(300);
  expect(grafo.height).toBeGreaterThanOrEqual(300);
  await page.evaluate(() => document.getElementById('railAgenti').replaceChildren('redrawn'));
  await expect(page.locator('#colonna .cf-grafo-vivo')).toBeVisible();
  await page.evaluate(() => { document.getElementById('railAgenti').hidden = true; });
  await expect(page.locator('#colonna .cf-panel-host')).toBeHidden();
  await page.close();
});
