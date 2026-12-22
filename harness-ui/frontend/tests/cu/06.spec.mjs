import { fileURLToPath } from 'node:url';
import { matrice } from './manifest.mjs';
import { opzioni } from './esegui.mjs';
import { leggiFonti, verificaPin, catturaRiferimento, inContesto } from './riferimenti.mjs';
import { eseguiCaso, foglio } from './01.spec.mjs';
import { stabilizza, misura } from './confronto.mjs';
import { risorsa } from './scena-prodotto.mjs';

export const casiP06 = () => matrice().filter(c => c.n === 5 &&
  ['default','over-cap','chat','chat-over-cap','approved','before-dispatch','sent','correction-after'].includes(c.state));

export async function montaP06(c,root,doc) {
  const browser = !doc;
  if (browser) { doc = document; root = doc.getElementById('stage'); }
  const base = browser ? 'https://cu.invalid/src/components/' : '../../src/components/';
  const { creaBarraSupervisione } = await import(base + 'computer-use/barra-supervisione.js');
  const { chatPagamento } = await import(base + 'computer-use/scontrino.js');
  const { segnoHud } = await import(base + 'computer-use/segno.js');
  const { cornicePc } = await import(base + 'computer-use/centro-permessi.js');
  const { impostaLingua } = await import(base + 'lingua.js');
  const { width,height,state,english: en } = c;
  const lingua = en ? 'en' : 'it';
  impostaLingua(lingua);
  const over = state.endsWith('over-cap'), chat = state.startsWith('chat');
  const status = ['sent','correction-after'].includes(state) ? 'dispatched' : ['approved','before-dispatch'].includes(state) ? 'authorized' : 'requested';
  const stato = { phase:'payment', revision:3, requestId:status === 'requested' ? '48' : undefined,
    payment:{ status,revision:3,origin:'https://sonora.example',method:'Visa •• 42',merchant:'Sonora',
      items:[{ name:'Cuffie Aria S1',quantity:1,amount:3900,detail:'Sonora · Grafite · 36 ore' }],
      shipping:{ name:'Spedizione standard',amount:over ? 1290 : 390 },currency:'EUR',total:over ? 5190 : 4290,
      cap:5000,remaining:over ? -190 : 710,blocked:over,changed:over,taxIncluded:true,review:true,number:48 },
    liveSteering:true, phone:true, app:'chrome',origin:'https://sonora.example', elapsedMs:64000,
    step:6,totalSteps:7,modelCost:0.03,espansa:true,
    stretta:width <= 600, larga:width >= 970, compatta:width >= 821 && height <= 850, bassa:height <= 560,
    finestra:{ x:0, y:0, w:width,h:height }, paymentStatus:status,
    micLabel:en ? 'Simulate the microphone without recording' : 'Simula il microfono senza registrare' };
  const n = doc.createElement('div');
  n.setAttribute('data-cu-approved','');
  if (chat) {
    const contenuto = chatPagamento(doc,stato,async () => {});
    n.style.height = '100%';
    n.append(cornicePc({ document:doc,contenuto,chat,device:'PC Studio',sistema:'Windows · Personale',
    titoloChat:'Conferma in chat',sessioni:[{ id:8,icon:'bag',title:'Cuffie sotto i 50 €' },{ id:5,icon:'mail',title:'Preventivo audio' }] }));
  } else {
    n.style.background = 'transparent';
    const segno = segnoHud({ document:doc,stato,schermo:{ fx:0,fy:0,fw:width,fh:height,scala:1 },lingua,ridotto:true });
    const bar = creaBarraSupervisione({ document:doc,stato,alAzione() {} });
    bar.nodo.style.pointerEvents = 'auto';
    segno.querySelector('.screen').append(bar.nodo);
    n.append(segno);
    if (state === 'correction-after') {
      bar.nodo.querySelector('input').value = en ? 'Wait' : 'Aspetta';
      bar.nodo.querySelector('[data-a="submit"]').dispatchEvent(new Event('click',{ bubbles:true }));
    }
  }
  root.append(n);
}
async function cattura(browser, c, base) {
  return inContesto(browser, c, async page => {
    await page.route('https://cu.invalid/**',risorsa);
    await page.setContent(`<!doctype html><html lang="${c.english ? 'en' : 'it'}" data-talos-mode="${c.theme}"><head>
      <link rel="stylesheet" href="https://cu.invalid/src/styles/main.css">
      <style>body{margin:0;background:url(data:image/png;base64,${base.backdrop?.toString('base64') ?? ''}) no-repeat}
      #stage{position:fixed;inset:0}
      </style></head><body><div id="stage"></div></body></html>`);
    await page.evaluate(montaP06,c);
    await stabilizza(page);
    const geometry = await misura(page,c);
    const options = { scale: 'css', animations: 'disabled', caret: 'hide' };
    return { geometry, png: await page.screenshot(options), whole: await page.screenshot({ ...options, fullPage: true }) };
  });
}
export async function eseguiP06(args) {
  const o = opzioni(args);
  const html = await leggiFonti({ originali: o.originali || o.freeze });
  await verificaPin();
  const cases = casiP06().filter(c => (!o.scene || c.n === Number(o.scene)) && (!o.state || c.state === o.state));
  if (!cases.length) throw Error('Selezione fuori P06');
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
  const result = await eseguiP06(process.argv.slice(2));
  console.log(result);
  if (result.failed) process.exitCode = 1;
}
