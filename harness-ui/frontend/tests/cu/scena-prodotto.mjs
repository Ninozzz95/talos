import { readFile } from 'node:fs/promises';
import { inContesto } from './riferimenti.mjs';
import { misura, stabilizza } from './confronto.mjs';

// Solo superfici effettivamente montabili in 348dd07a9. I pacchetti successivi
// estenderanno questo elenco insieme ai loro adapter, senza esiti verdi fittizi.
export function supporta(c) {
  return ([1, 2, 3, 5].includes(c.n) && c.state === 'default') ||
    (c.n === 5 && c.state === 'over-cap');
}

// La stessa funzione viene passata a page.evaluate e provata in Node con il
// DOM delle unit. Nessun server, canale di sistema, profilo o evento fisico.
export async function montaProdotto(c, root, modules, doc = document, finestra = window) {
  const browser = !modules;
  if (browser) {
    root = doc.getElementById('stage');
    const base = 'https://cu.invalid/src/components/';
    const files = ['lingua', 'computer-use-impostazione', 'computer-use/carte', 'computer-use/bolla', 'computer-use/segno'];
    modules = Object.assign({}, ...await Promise.all(files.map(file => import(base + file + '.js'))));
    modules.impostaLingua(c.english ? 'en' : 'it');
  }
  if (c.n === 1) {
    const panel = doc.createElement('div');
    panel.id = 'setting-panel-tools';
    root.append(panel);
    const settings = modules.montaComputerUseImpostazione({ documento: doc, fetchFn: async (url, opts) => {
      if (url !== '/api/v1/computer-use/settings' || opts.method !== 'GET') throw new Error('Richiesta fuori prova');
      return { ok: true, json: async () => ({ data: { acceso: false } }) };
    } });
    await settings.leggi();
    return;
  }
  if (c.n === 2) {
    root.append(modules.cartaDelCompito({
      obiettivo: 'Cuffie sotto i 50 €', domini: [{ nome: 'sonora.example' }], app: [{ nome: 'Google Chrome' }],
    }, { document: doc }));
    return;
  }
  if (![3, 5].includes(c.n)) throw new Error('Componente prodotto non disponibile');
  const canale = { postMessage() {} };
  const bolla = modules.creaBolla({ document: doc, finestra, canale });
  root.append(bolla.nodo);
  const pagamento = c.n === 5;
  canale.onmessage({ data: { tipo: 'evento', evento: { name: 'talos.computer-use-passo', value: {
    fase: 'annuncio', n: pagamento ? 6 : 4, bersaglio: pagamento ? 'Sonora' : 'Rapida · 8,90 €',
  } } } });
  if (pagamento) {
    const over = c.state === 'over-cap';
    canale.onmessage({ data: { tipo: 'domanda', id: 'cu-48', porta: 'conferma', dati: {
      protezione: 'pagamento', dominio: 'sonora.example', metodo: 'Visa •• 42',
      articoli: ['1 × Cuffie Aria S1 · 39,00 €'], spedizione: over ? '12,90 €' : '3,90 €',
      totale: { importo: over ? 51.90 : 42.90, valuta: 'EUR' }, tetto: { importo: 50, valuta: 'EUR' }, resta: 50,
    } } });
  } else {
    const port = { postMessage() {} };
    const segno = modules.creaSegno({ document: doc, canale: port, ridotto: true,
      schermo: { fx: 0, fy: 0, fw: c.width, fh: c.height, scala: 1 }, timer: globalThis, adesso: Date.now });
    root.append(segno.nodo);
    const target = c.target;
    port.onmessage({ data: { tipo: 'evento', evento: { name: 'talos.computer-use-annuncio', value: {
      t0: Date.now() - 1500, punto: { x: target[0] + 4, y: target[1] + 2 },
      finestra: { x: 0, y: 0, w: c.width, h: c.height },
    } } } });
  }
  if (!browser) return bolla;
}

// Intercettazione in memoria di risorse statiche del checkout. Ogni altro
// URL resta bloccato dal contesto, compresi i WebSocket. Nessuna build.
export async function risorsa(route) {
  const request = route.request();
  const url = new URL(request.url());
  const path = url.pathname;
  const mime = { js: 'text/javascript', css: 'text/css', woff2: 'font/woff2' };
  const ext = path.split('.').at(-1);
  if (request.method() !== 'GET' || url.origin !== 'https://cu.invalid' ||
      !/^\/src\/(components|i18n|styles|design-system)\/(?:[\w-]+\/)*[\w-]+(?:\.[\w-]+)*\.(js|css|woff2)$/.test(path)) {
    return route.abort();
  }
  try {
    const local = path.replace('/src/styles/fonts/', '/src/assets/fonts/');
    const body = await readFile(new URL('../..' + local, import.meta.url));
    return await route.fulfill({ contentType: mime[ext], body, headers: { 'Access-Control-Allow-Origin': '*' } });
  } catch (err) {
    await route.abort();
    throw new Error('Risorsa prodotto illeggibile ' + path, { cause: err });
  }
}

export async function catturaProdotto(browser, c, base) {
  if (!supporta(c) || !base.backdrop) throw new Error('Superficie P01 non disponibile · ' + c.n + '/' + c.state);
  return inContesto(browser, c, async page => {
    await page.route('https://cu.invalid/**', risorsa);
    const frame = base.frame;
    const css = ['main', ...(frame ? ['computer-use'] : ['segno', 'bolla'])];
    const layout = frame
      ? `left:${frame.left}px;top:${frame.top}px;width:${frame.width}px;height:${frame.height}px;overflow:auto`
      : 'inset:0;display:grid;place-items:end center';
    await page.setContent(`<!doctype html><html lang="${c.english ? 'en' : 'it'}" data-talos-mode="${c.theme}">
      <head>${css.map(s => '<link rel="stylesheet" href="https://cu.invalid/src/styles/' + s + '.css">').join('')}
      <style>html,body{width:100%;height:100%;margin:0;pointer-events:auto}
      body{background:url(data:image/png;base64,${base.backdrop.toString('base64')}) no-repeat}
      #stage{position:fixed;${layout}}</style></head><body><div id="stage"></div></body></html>`);
    const target = base.geometry.regions.find(r => r.name === 'cursor')?.edges;
    await page.evaluate(montaProdotto, { ...c, target });
    await stabilizza(page);
    const geometry = await misura(page, c);
    const options = { scale: 'css', animations: 'disabled', caret: 'hide' };
    const png = await page.screenshot(options);
    const whole = await page.screenshot({ ...options, fullPage: true });
    return { png, whole, geometry };
  });
}
