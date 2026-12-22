import { fileURLToPath } from 'node:url';
import { matrice } from './manifest.mjs';
import { opzioni } from './esegui.mjs';
import { leggiFonti, verificaPin, catturaRiferimento, inContesto } from './riferimenti.mjs';
import { eseguiCaso, foglio } from './01.spec.mjs';
import { stabilizza, misura } from './confronto.mjs';
import { risorsa } from './scena-prodotto.mjs';

export const casiP03 = () => matrice().filter(c => c.n === 3 && ['default','high','steps','paused','draft'].includes(c.state));

// Solo nel banco. Il fondale P01 è un PNG senza cursore, alone, bersaglio
// o HUD. I due rettangoli sono gli input fisici che darebbe l'aiutante.
export async function montaP03(c, root, doc) {
  const browser = !doc;
  if (browser) { doc = document; root = doc.getElementById('stage'); }
  const base = browser ? 'https://cu.invalid/src/components/' : '../../src/components/';
  const { creaBarraSupervisione } = await import(base + 'computer-use/barra-supervisione.js');
  const { segnoHud } = await import(base + 'computer-use/segno.js');
  const { impostaLingua } = await import(base + 'lingua.js');
  impostaLingua(c.english ? 'en' : 'it');
  const { width, height, state } = c;
  const rect = a => a && ({ x: a[0], y: a[1], w: a[2] - a[0], h: a[3] - a[1] });
  const stato = { phase: state === 'paused' ? 'paused' : 'active', app: 'chrome', origin: 'sonora.example',
    elapsedMs: 38000, modelCost: 0.03, step: 4, totalSteps: 7, alto: state === 'high', passi: state === 'steps',
    stretta: width <= 600, larga: width >= 970, compatta: width >= 821 && height <= 850, bassa: height <= 560,
    actionLabel: c.english ? 'Comparing delivery costs' : 'Confronto i costi di consegna', target: c.english ? 'Express · €8.90' : 'Rapida · 8,90 €',
    micLabel: c.english ? 'Simulate the microphone without recording' : 'Simula il microfono senza registrare',
    storia: c.english ? [
      { elapsedMs: 5000, actionLabel: 'Chrome in the foreground', target: 'sonora.example', icon: 'chrome', color: '' },
      { elapsedMs: 19000, actionLabel: 'Three models compared', target: 'Aria S1 · 36 hours of battery life' },
      { elapsedMs: 31000, actionLabel: 'Price checked', target: '€39.00 · one pair in graphite' },
      { elapsedMs: 38000, actionLabel: 'Choose delivery', target: 'Standard €3.90 · express €8.90', icon: 'clock', color: 'amber' },
    ] : [
      { elapsedMs: 5000, actionLabel: 'Chrome in primo piano', target: 'sonora.example', icon: 'chrome', color: '' },
      { elapsedMs: 19000, actionLabel: 'Tre modelli confrontati', target: 'Aria S1 · 36 ore di autonomia' },
      { elapsedMs: 31000, actionLabel: 'Prezzo letto', target: '39,00 € · un paio in grafite' },
      { elapsedMs: 38000, actionLabel: 'Consegna da scegliere', target: 'Standard 3,90 € · rapida 8,90 €', icon: 'clock', color: 'amber' },
    ],
    finestra: { x: 0, y: 0, w: width, h: height }, bersaglio: rect(c.target),
    punto: c.cursor ? { x: c.cursor[0] + 4, y: c.cursor[1] + 2 } : { x: 200, y: 150 } };
  const n = doc.createElement('div');
  n.setAttribute('data-cu-approved','');
  n.style.background = 'transparent';
  const segno = segnoHud({ document: doc, stato, schermo: { fx: 0, fy: 0, fw: width, fh: height, scala: 1 },
    lingua: c.english ? 'en' : 'it', ridotto: true });
  // A:538,552. La scheda del negozio rimane visibile e misurabile
  // dentro il contorno effettivo. Il cursore appartiene al prodotto.
  const target = segno.querySelector('.target');
  if (target) {
    const card = doc.createElement('div'), row = doc.createElement('div');
    card.className = 'shop-option';
    row.className = 'spread';
    const name = doc.createElement('b'), when = doc.createElement('small');
    name.textContent = 'Rapida';
    when.textContent = 'Domani, 15 dic';
    row.append(name, '8,90 €');
    card.append(row, when);
    target.prepend(card);
  }
  const bar = creaBarraSupervisione({ document: doc, stato, alAzione() {} });
  if (state === 'draft') bar.nodo.querySelector('input').value = c.actions[0].value;
  bar.nodo.style.pointerEvents = 'auto';
  segno.querySelector('.screen').append(bar.nodo);
  n.append(segno);
  root.append(n);
}
async function cattura(browser, c, base) {
  return inContesto(browser, c, async page => {
    await page.route('https://cu.invalid/**',risorsa);
    const edges = name => base.geometry.regions.find(r => r.name === name)?.edges;
    await page.setContent(`<!doctype html><html lang="${c.english ? 'en' : 'it'}" data-talos-mode="${c.theme}"><head>
      <link rel="stylesheet" href="https://cu.invalid/src/styles/main.css">
      <style>body{margin:0;background:url(data:image/png;base64,${base.backdrop.toString('base64')}) no-repeat}
      #stage{position:fixed;inset:0}
      .shop-option{position:absolute;inset:0;padding:11px 13px;border:1px solid var(--sline);background:var(--s2);color:var(--hi);border-radius:11px}
      .shop-option small{display:block;color:var(--low);margin-top:4px;font-size:12px}
      @media(max-width:850px){.shop-option{padding:9px}}</style></head><body><div id="stage"></div></body></html>`);
    await page.evaluate(montaP03,{ ...c, target: edges('target'), cursor: edges('cursor') });
    await stabilizza(page);
    const geometry = await misura(page,c);
    const options = { scale: 'css', animations: 'disabled', caret: 'hide' };
    return { geometry, png: await page.screenshot(options), whole: await page.screenshot({ ...options, fullPage: true }) };
  });
}
export async function eseguiP03(args) {
  const o = opzioni(args);
  const html = await leggiFonti({ originali: o.originali || o.freeze });
  await verificaPin();
  const cases = casiP03().filter(c => (!o.scene || c.n === Number(o.scene)) && (!o.state || c.state === o.state));
  if (!cases.length) throw Error('Selezione fuori P03');
  if (!o.browser) return { mode: 'offline', cases: cases.length };
  const root = fileURLToPath(new URL('../../artifacts/cu-approved/', import.meta.url));
  const { chromium } = await import('@playwright/test');
  const browser = await chromium.launch({ headless: true });
  const reports = [];
  try {
    await verificaPin(browser.version());
    for (const c of cases) reports.push(await eseguiCaso(c, { root,
      capture: () => catturaRiferimento(browser,c,html.A,{ fondale: o.product }),
      product: o.product ? base => cattura(browser,{ ...c, english: o.english },base) : undefined,
      freeze: o.freeze, english: o.english }));
    await foglio(root,reports);
  } finally { await browser.close(); }
  return { cases: cases.length, failed: reports.filter(r => !r.ok).length };
}
if (import.meta.main) {
  const result = await eseguiP03(process.argv.slice(2));
  console.log(result);
  if (result.failed) process.exitCode = 1;
}
