import { fileURLToPath } from 'node:url';
import { matrice } from './manifest.mjs';
import { opzioni } from './esegui.mjs';
import { leggiFonti, verificaPin, catturaRiferimento, inContesto } from './riferimenti.mjs';
import { eseguiCaso, foglio } from './01.spec.mjs';
import { stabilizza, misura } from './confronto.mjs';
import { risorsa } from './scena-prodotto.mjs';

export const casiP05 = () => matrice().filter(c => c.n === 4 || (c.n === 8 && !['limit-extended','stop'].includes(c.state)));

// Dati del negozio e passaggio alla scena 05 confinati al banco P01.
export async function montaP05(c,root,doc) {
  const browser = !doc;
  if (browser) { doc = document; root = doc.getElementById('stage'); }
  const base = browser ? 'https://cu.invalid/src/components/' : '../../src/components/';
  const { creaBarraSupervisione } = await import(base + 'computer-use/barra-supervisione.js');
  const { segnoHud } = await import(base + 'computer-use/segno.js');
  const { elementi } = await import(base + 'computer-use/centro-permessi.js');
  const { impostaLingua } = await import(base + 'lingua.js');
  const { width,height,state,english: en } = c;
  const lingua = en ? 'en' : 'it';
  impostaLingua(lingua);
  const rec = c.n === 8, ack = state === 'acknowledged', clarify = state === 'ambiguity';
  const issue = ({ click: 'noEffect',limit: 'limit',origin: 'origin' })[state.split('-')[0]] || 'window';
  const checked = state.endsWith('-checked');
  const text = en ? 'Standard delivery only, no extras.' : 'Solo consegna standard, niente extra.';
  const rect = a => a && ({ x: a[0], y: a[1], w: a[2] - a[0], h: a[3] - a[1] });
  const stato = { phase: rec ? 'recovery' : ack || state === 'default' ? 'working' : 'paused',
    liveSteering: true, app: 'chrome', origin: rec && issue === 'origin' && !checked ? null : 'https://sonora.example',
    elapsedMs: rec ? issue === 'limit' ? 600000 : 51000 : ack || clarify ? 43000 : 38000,
    step: rec ? 6 : ack || clarify ? 5 : 4, totalSteps: 7, modelCost: 0.03,
    stretta: width <= 600, larga: width >= 970, compatta: width >= 821 && height <= 850, bassa: height <= 560,
    finestra: { x: 0, y: 0, w: width, h: height }, bersaglio: rect(c.target),
    punto: c.cursor ? { x: c.cursor[0] + 4, y: c.cursor[1] + 2 } : { x: 200, y: 150 },
    micLabel: en ? 'Simulate the microphone without recording' : 'Simula il microfono senza registrare',
    actionLabel: ack ? (en ? 'Selecting' : 'Seleziono') : en ? 'Comparing delivery costs' : 'Confronto i costi di consegna',
    target: ack ? (en ? 'Standard · €3.90' : 'Standard · 3,90 €') : en ? 'Express · €8.90' : 'Rapida · 8,90 €',
    receipt: ack || clarify ? { text: clarify ? 'Forse la seconda' : text, revision: 2, commandId: 'c' } : null,
    clarify, espansa: rec, issue: rec ? issue : undefined, checked, limitMs: 600000 };
  if (ack) stato.quote = 42.90;
  if (!en) {
    if (clarify) stato.detail = 'Il clic è sospeso. Il bozzetto accetta la correzione di esempio. Puoi riscriverla con il microfono.';
    if (rec) {
      stato.retained = 'Modello e prezzo salvati · nessuna richiesta di pagamento inviata.';
      const testi = {
        window: [null,'Porta davanti la finestra Sonora su questo PC, poi ricontrolla.','Chrome è davanti · sito e carrello riconosciuti.'],
        noEffect: ['Dopo il clic su «Aggiungi» il carrello è ancora vuoto. Ho interrotto i tentativi.',
          'Rileggo il carrello prima di proporti un altro clic.','Carrello vuoto verificato. Posso aggiungere un solo paio.'],
        limit: ['Hai raggiunto i 10 minuti di lavoro dell’esempio. Il tempo passato ad aspettare la tua risposta è escluso.',
          'Puoi concedere altri 2 minuti. Il tetto di 50 € resta invariato.'],
        origin: [null,null,null],
      };
      stato.detail = testi[issue][checked ? 2 : 0];
      stato.direction = testi[issue][1];
    }
  }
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
    name.textContent = ack ? 'Standard' : 'Rapida';
    when.textContent = ack ? 'Entro il 17 dic' : 'Domani, 15 dic';
    row.append(name, ack ? '3,90 €' : '8,90 €');
    card.append(row, when);
    target.prepend(card);
  }
  const bar = creaBarraSupervisione({ document: doc, stato, alAzione() {} });
  const campo = bar.nodo.querySelector('input');
  if (!rec && ['default','pause'].includes(state)) {
    campo.value = text;
    campo.dispatchEvent(new Event('input'));
  }
  if (ack) {
    const { btn } = elementi(doc);
    const children = [...bar.nodo.children];
    children.splice(3,0,btn('go4',en ? 'Review payment' : 'Rivedi il pagamento','card','primary'));
    bar.nodo.replaceChildren(...children);
  }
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
    await page.evaluate(montaP05,{ ...c, target: edges('target'), cursor: edges('cursor') });
    await stabilizza(page);
    const geometry = await misura(page,c);
    const options = { scale: 'css', animations: 'disabled', caret: 'hide' };
    return { geometry, png: await page.screenshot(options), whole: await page.screenshot({ ...options, fullPage: true }) };
  });
}
export async function eseguiP05(args) {
  const o = opzioni(args);
  const html = await leggiFonti({ originali: o.originali || o.freeze });
  await verificaPin();
  const cases = casiP05().filter(c => (!o.scene || c.n === Number(o.scene)) && (!o.state || c.state === o.state));
  if (!cases.length) throw Error('Selezione fuori P05');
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
  const result = await eseguiP05(process.argv.slice(2));
  console.log(result);
  if (result.failed) process.exitCode = 1;
}
