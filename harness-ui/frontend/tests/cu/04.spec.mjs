import { fileURLToPath } from 'node:url';
import { matrice } from './manifest.mjs';
import { opzioni } from './esegui.mjs';
import { leggiFonti, verificaPin, catturaRiferimento, inContesto } from './riferimenti.mjs';
import { eseguiCaso, foglio } from './01.spec.mjs';
import { stabilizza, misura } from './confronto.mjs';
import { risorsa } from './scena-prodotto.mjs';

export const casiP04 = () => matrice().filter(c => c.n === 7 ? ['default','mail-private','review'].includes(c.state)
  : c.n === 16 && ['default','mouse','keyboard','idle','review','repeated'].includes(c.state));

export async function montaP04(c,root,doc) {
  const browser = !doc;
  if (browser) { doc = document; root = doc.getElementById('stage'); }
  const base = browser ? 'https://cu.invalid/src/components/' : '../../src/components/';
  const { creaBarraSupervisione } = await import(base + 'computer-use/barra-supervisione.js');
  const { segnoHud } = await import(base + 'computer-use/segno.js');
  const { impostaLingua } = await import(base + 'lingua.js');
  const lingua = c.english ? 'en' : 'it';
  impostaLingua(lingua);
  const { width,height,state } = c;
  const manuale = c.n === 7, mail = state === 'mail-private', riesame = state === 'review';
  const stato = { phase: riesame ? 'review' : 'private', reason: manuale ? 'barra' : state === 'keyboard' ? 'tastiera' : 'mouse',
    app: mail ? 'Posta' : 'chrome', origin: mail ? 'posta.example' : 'sonora.example', canReturn: true,
    step: 6, totalSteps: 7, locale: !manuale, modelCost: manuale ? 0.03 : 0, elapsedMs: state === 'idle' ? 98000 : manuale && riesame ? 64000 : 38000,
    stretta: width <= 600, larga: width >= 970, compatta: width >= 821 && height <= 850, bassa: height <= 560,
    finestra: { x: 0, y: 0, w: width, h: height },
    review: riesame ? { titleChanged: manuale, contentChanged: true,
      title: manuale ? 'sonora.example · ' + (c.english ? 'Cart' : 'Carrello') : 'Sonora · Aria S1',
      summary: manuale ? (c.english ? 'You moved from the product page to the cart. One pair remains, with standard delivery.'
        : 'Sei passato dalla scheda prodotto al carrello. Resta un solo paio, con consegna standard.')
        : (c.english ? 'The authorized window is in front. Standard delivery is now selected.'
          : 'La finestra autorizzata è in primo piano. Ora è selezionata la consegna standard.'), payment: true } : null,
    micLabel: c.english ? 'Simulate the microphone without recording' : 'Simula il microfono senza registrare',
    cancelledClick: c.english ? 'express delivery' : 'consegna rapida' };
  const n = doc.createElement('div');
  n.setAttribute('data-cu-approved','');
  n.style.background = 'transparent';
  const segno = segnoHud({ document: doc, stato, schermo: { fx: 0, fy: 0, fw: width, fh: height, scala: 1 }, lingua, ridotto: true });
  const screen = segno.querySelector('.screen');
  if (!riesame) {
    const { avvisoPrivato } = await import(base + 'computer-use/passaggio-controllo.js');
    const card = avvisoPrivato(doc,stato);
    card.style.top = (c.top || 0) + 'px';
    screen.append(card);
  }
  const bar = creaBarraSupervisione({ document: doc, stato, alAzione() {} });
  bar.nodo.style.pointerEvents = 'auto';
  screen.append(bar.nodo);
  n.append(segno);
  root.append(n);
}
async function cattura(browser, c, base) {
  return inContesto(browser, c, async page => {
    await page.route('https://cu.invalid/**',risorsa);
    await page.setContent(`<!doctype html><html lang="${c.english ? 'en' : 'it'}" data-talos-mode="${c.theme}"><head>
      <link rel="stylesheet" href="https://cu.invalid/src/styles/main.css">
      <style>body{margin:0;background:url(data:image/png;base64,${base.backdrop.toString('base64')}) no-repeat}
      #stage{position:fixed;inset:0}</style></head><body><div id="stage"></div></body></html>`);
    await page.evaluate(montaP04,{ ...c, top: base.frame?.top });
    await stabilizza(page);
    const geometry = await misura(page,c);
    const options = { scale: 'css', animations: 'disabled', caret: 'hide' };
    return { geometry, png: await page.screenshot(options), whole: await page.screenshot({ ...options, fullPage: true }) };
  });
}
export async function eseguiP04(args) {
  const o = opzioni(args);
  const html = await leggiFonti({ originali: o.originali || o.freeze });
  await verificaPin();
  const cases = casiP04().filter(c => (!o.scene || c.n === Number(o.scene)) && (!o.state || c.state === o.state));
  if (!cases.length) throw Error('Selezione fuori P04');
  if (!o.browser) return { mode: 'offline', cases: cases.length };
  const root = fileURLToPath(new URL('../../artifacts/cu-approved/', import.meta.url));
  const { chromium } = await import('@playwright/test');
  const browser = await chromium.launch({ headless: true });
  const reports = [];
  try {
    await verificaPin(browser.version());
    for (const c of cases) reports.push(await eseguiCaso(c, { root,
      capture: () => catturaRiferimento(browser,c,html[c.source],{ fondale: o.product }),
      product: o.product ? base => cattura(browser,{ ...c, english: o.english },base) : undefined,
      freeze: o.freeze, english: o.english }));
    await foglio(root,reports);
  } finally { await browser.close(); }
  return { cases: cases.length, failed: reports.filter(r => !r.ok).length };
}
if (import.meta.main) {
  const result = await eseguiP04(process.argv.slice(2));
  console.log(result);
  if (result.failed) process.exitCode = 1;
}
