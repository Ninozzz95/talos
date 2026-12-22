import { fileURLToPath } from 'node:url';
import { matrice } from './manifest.mjs';
import { opzioni } from './esegui.mjs';
import { leggiFonti, verificaPin, catturaRiferimento, inContesto } from './riferimenti.mjs';
import { eseguiCaso, foglio } from './01.spec.mjs';
import { stabilizza, misura } from './confronto.mjs';
import { risorsa } from './scena-prodotto.mjs';

export const casiP02 = () => matrice().filter(c => c.n === 1 || c.n === 2);

// Dati esclusivamente di banco. In pagina la funzione non ha chiusure su Node.
export async function montaP02(c, root, doc, alAzione) {
  const browser = !doc;
  if (browser) { doc = document; root = doc.getElementById('stage'); }
  const base = browser ? 'https://cu.invalid/src/components/' : '../../src/components/';
  const { creaCentroPermessi, cornicePc } = await import(base + 'computer-use/centro-permessi.js');
  const { cartaDelCompito } = await import(base + 'computer-use/carte.js');
  const { impostaLingua } = await import(base + 'lingua.js');
  if (browser) impostaLingua(c.english ? 'en' : 'it');
  const chat = c.n === 2, state = c.state;
  const cloud = chat ? state !== 'local' && state !== 'blocked' : state === 'cloud';
  const model = { provider: cloud ? 'OpenRouter' : 'Ollama', local: !cloud };
  const tab = Number(['external','refused','revoked-off','remembered'].includes(state));
  const acceso = !tab && state !== 'default';
  const ready = ['ready','local','cloud'].includes(state);
  const stato = { acceso, model, ready, overlay: true, signature: true, armed: true,
    vision: acceso && !['failures','missing-vision'].includes(state),
    helper: acceso && !['failures','partial','missing-helper'].includes(state),
    brake: acceso && !['failures','partial','missing-stop'].includes(state),
    incident: { restored: true, name: 'Download', rejected: state === 'refused' } };
  const adesso = Date.parse('2026-12-14T12:00:00+01:00');
  const grants = [
    { kind: 'app', scope: 'chrome', rights: ['read','click','write'], revokedAt: state === 'revoked-off' ? '2026-12-14' : null,
      expiresAt: state === 'remembered' ? null : '2026-12-14T21:00:00' }, // local time: the mockup says 21:00 and the public runner is on UTC
    { kind: 'app', scope: 'Impostazioni Windows', rights: ['read'] },
    { kind: 'domain', scope: 'archivio.example', rights: ['read','click'], expiresAt: '2026-12-15T12:00:00+01:00' },
    { kind: 'folder', scope: 'Documenti / Preventivi', rights: ['read'] },
  ];
  if (state === 'remembered') grants.push({ kind: 'domain', scope: 'sonora.example', rights: ['purchase'] });
  const contenuto = chat ? cartaDelCompito({
    testo: 'Su Sonora trova le cuffie Bluetooth più economiche con almeno 30 ore di autonomia. Metti un paio nel carrello. Massimo 50 € con la consegna. Mostrami tutto prima di pagare.',
    intro: 'Confronto i modelli, preparo il carrello e mi fermo prima di pagare.',
    app: ['chrome'], domini: ['sonora.example'], tetto: { importo: 50, valuta: 'EUR' }, model,
    blocked: state === 'blocked', remember: true,
  }, { document: doc, approvata: true, scope: state === 'remember' ? 'remember' : 'once', alAzione })
    : creaCentroPermessi({ document: doc, stato, tab, grants, alAzione, adesso });
  const container = doc.createElement('div');
  container.setAttribute('data-cu-approved', '');
  container.style.height = '100%';
  container.append(cornicePc({ document: doc, contenuto, chat, device: 'PC Studio', sistema: 'Windows · Personale',
    titoloChat: 'Cuffie sotto i 50 €', sessioni: [{ id: 8, icon: 'bag', title: 'Cuffie sotto i 50 €' }, { id: 5, icon: 'mail', title: 'Preventivo audio' }] }));
  root.append(container);
  if (state === 'revoked-off') {
    const n = doc.createElement('div');
    n.id = 'alert';
    n.textContent = 'Accesso revocato · Google Chrome';
    container.append(n);
  }
}

async function cattura(browser, c) {
  return inContesto(browser, c, async page => {
    await page.route('https://cu.invalid/**', risorsa);
    await page.setContent(`<!doctype html><html lang="${c.english ? 'en' : 'it'}" data-talos-mode="${c.theme}"><head>
      <link rel="stylesheet" href="https://cu.invalid/src/styles/main.css">
      <style>body{margin:0}#stage{height:100dvh}</style></head><body><div id="stage"></div></body></html>`);
    await page.evaluate(montaP02, c);
    await stabilizza(page);
    const geometry = await misura(page,c);
    const options = { scale: 'css', animations: 'disabled', caret: 'hide' };
    return { geometry, png: await page.screenshot(options), whole: await page.screenshot({ ...options, fullPage: true }) };
  });
}

export async function eseguiP02(args) {
  const o = opzioni(args);
  const html = await leggiFonti({ originali: o.originali || o.freeze });
  await verificaPin();
  const cases = casiP02().filter(c => (!o.scene || c.n === Number(o.scene)) && (!o.state || c.state === o.state));
  if (!cases.length) throw Error('Selezione fuori P02');
  if (!o.browser) return { mode: 'offline', cases: cases.length };
  const root = fileURLToPath(new URL('../../artifacts/cu-approved/', import.meta.url));
  const { chromium } = await import('@playwright/test');
  const browser = await chromium.launch({ headless: true });
  const reports = [];
  try {
    await verificaPin(browser.version());
    for (const c of cases) {
      reports.push(await eseguiCaso(c, { root, capture: () => catturaRiferimento(browser,c,html.A),
        product: o.product ? () => cattura(browser,{ ...c, english: o.english }) : undefined,
        freeze: o.freeze, english: o.english }));
    }
    await foglio(root,reports);
  } finally { await browser.close(); }
  return { cases: cases.length, failed: reports.filter(r => !r.ok).length };
}
if (import.meta.main) {
  const result = await eseguiP02(process.argv.slice(2));
  console.log(result);
  if (result.failed) process.exitCode = 1;
}
