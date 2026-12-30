import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { lanciaBrowserDelleProve } from '../aiuto/lancia-browser-delle-prove.mjs';

const file = nome => readFile(new URL('../../' + nome, import.meta.url), 'utf8');

test('P9 · la chat conserva il CSS del terminale senza eseguirne i tre script', async () => {
  const html = await file('index.template.html');
  assert.ok(html.includes('vendor/xterm/xterm.css'));
  assert.equal(/<script[^>]+src="[^"]*vendor\/xterm\//u.test(html), false);
});

/** Real UMD assets with no shell or external network. */
async function paginaDiProva(t, guasto) {
  const browser = await lanciaBrowserDelleProve({ headless: true });
  t.after(() => browser.close());
  const pagina = await browser.newPage();
  const chiamate = [];
  await pagina.route('**/*', async route => {
    const { pathname } = new URL(route.request().url());
    if (pathname === '/') return route.fulfill({ contentType: 'text/html', body: '<!doctype html><body></body>' });
    if (pathname === '/avvio.js') return route.fulfill({ contentType: 'text/javascript', body: await file('src/components/avvio-xterm.js') });
    const nome = pathname.split('/').pop();
    if (!['xterm.js', 'addon-fit.js', 'addon-webgl.js'].includes(nome)) return route.abort();
    chiamate.push(nome);
    if (guasto?.(nome)) return route.abort();
    await route.fulfill({ contentType: 'text/javascript', body: await file('src/assets/xterm/' + nome) });
  });
  await pagina.goto('http://127.0.0.1/');
  await pagina.evaluate(async () => {
    const { creaAvvioXterm } = await import('/avvio.js');
    window.eventi = [];
    window.avvia = creaAvvioXterm(document, () => window.eventi.push('errore')).disponibile;
  });
  return { pagina, chiamate };
}

test('P9 · due aperture caricano una volta sola e riprendono solo la scelta corrente', async t => {
  const { pagina, chiamate } = await paginaDiProva(t);
  assert.deepEqual(chiamate, []);
  const risultato = await pagina.evaluate(async () => {
    const a = window.avvia(() => true, () => window.eventi.push('vecchia'));
    const b = window.avvia(() => true, () => window.eventi.push('corrente'));
    return [a, b];
  });
  assert.deepEqual(risultato, [false, false]);
  await pagina.waitForFunction(() => window.eventi.length);
  assert.deepEqual(await pagina.evaluate(() => {
    const term = new window.Terminal();
    term.loadAddon(new window.FitAddon.FitAddon());
    term.dispose();
    return [window.eventi, typeof window.WebglAddon.WebglAddon, window.avvia(() => true, () => {})];
  }), [['corrente'], 'function', true]);
  assert.deepEqual(chiamate.sort(), ['addon-fit.js', 'addon-webgl.js', 'xterm.js']);
});

test('P9 · uscendo durante il caricamento non si monta la scheda. WebGL resta facoltativo', async t => {
  const { pagina } = await paginaDiProva(t, nome => nome === 'addon-webgl.js');
  await pagina.evaluate(() => window.avvia(() => { window.controllato = true; return false; }, () => window.eventi.push('obsoleta')));
  await pagina.waitForFunction(() => window.controllato);
  assert.deepEqual(await pagina.evaluate(() => [window.eventi, window.avvia(() => true, () => {})]), [[], true]);
});

test('P9 · se manca il componente di misura lo segnala e riprova solo quel file', async t => {
  let guasto = true;
  const { pagina, chiamate } = await paginaDiProva(t, nome => nome === 'addon-fit.js' && guasto);
  const apri = () => pagina.evaluate(() => window.avvia(() => true, () => window.eventi.push('pronta')));
  await apri();
  await pagina.waitForFunction(() => window.eventi.length);
  guasto = false;
  await apri();
  await pagina.waitForFunction(() => window.eventi.length === 2);
  assert.deepEqual(await pagina.evaluate(() => window.eventi), ['errore', 'pronta']);
  assert.deepEqual(chiamate.sort(), ['addon-fit.js', 'addon-fit.js', 'addon-webgl.js', 'xterm.js']);
});

const TRE = ['addon-fit.js', 'addon-webgl.js', 'xterm.js'];
/** The real controls of the page, taken from the template, next to one that has nothing to do with the terminal. */
async function comandiVeri(pagina) {
  const bottoni = [...(await file('index.template.html')).matchAll(/<button[^>]*(?:id="pillTerminale"|data-vaia="(?:terminale|review)")[^>]*>/gu)]
    .map(m => m[0]);
  assert.ok(bottoni.some(b => b.includes('pillTerminale')) && bottoni.some(b => b.includes('"terminale"')) && bottoni.some(b => b.includes('"review"')));
  await pagina.evaluate(html => { document.body.innerHTML = html; }, bottoni.map(b => b + '<span>x</span></button>').join(''));
}
/** Two trips to the page: every request started by an event has reached the route by then. */
const respiro = pagina => pagina.evaluate(() => new Promise(r => setTimeout(r, 150)));
const pronti = pagina => pagina.waitForFunction(() => window.Terminal && window.FitAddon && window.WebglAddon);

for (const [come, porta] of [['hover', '#pillTerminale span'], ['focus', '#pillTerminale'],
  ['hover', '[data-vaia="terminale"] span'], ['focus', '[data-vaia="terminale"]']]) {
  test(`P12 · ${come} su ${porta} prepara gli script una volta sola e il clic li trova pronti`, async t => {
    const { pagina, chiamate } = await paginaDiProva(t);
    await comandiVeri(pagina);
    await pagina.locator('[data-vaia="review"]').first().hover();
    await pagina.locator('[data-vaia="review"]').first().focus();
    await respiro(pagina);
    assert.deepEqual(chiamate, [], 'at startup and on another control: no script');
    await pagina.locator(porta).first()[come]();
    await respiro(pagina);
    assert.deepEqual([...chiamate].sort(), TRE, `${come} alone starts the three scripts`);
    await pagina.locator('#pillTerminale').focus();
    await pronti(pagina);
    await pagina.locator('[data-vaia="terminale"]').first().hover();
    await respiro(pagina);
    assert.deepEqual([...chiamate].sort(), TRE);
    assert.deepEqual(await pagina.evaluate(() => [window.avvia(() => true, () => {}), window.eventi, document.querySelectorAll('script').length]), [true, [], 3]);
  });
}

test('P12 · un errore durante la preparazione resta muto e si riprova avvicinandosi di nuovo', async t => {
  let guasto = true;
  const { pagina, chiamate } = await paginaDiProva(t, nome => nome === 'xterm.js' && guasto);
  const cadute = [];
  pagina.on('pageerror', errore => cadute.push(String(errore)));
  await comandiVeri(pagina);
  await pagina.locator('#pillTerminale').hover();
  await pagina.waitForFunction(() => window.FitAddon && window.WebglAddon);
  await respiro(pagina);
  assert.deepEqual(await pagina.evaluate(() => [window.eventi, typeof window.Terminal]), [[], 'undefined']);
  assert.deepEqual(cadute, [], 'nessun rifiuto lasciato senza risposta');
  guasto = false;
  await pagina.locator('#pillTerminale').focus();
  await pronti(pagina);
  await respiro(pagina);
  assert.deepEqual([...chiamate].sort(), [...TRE, 'xterm.js']);
  assert.deepEqual(await pagina.evaluate(() => [window.avvia(() => true, () => {}), window.eventi]), [true, []]);
});

test('P12 · il clic durante la preparazione aspetta lo stesso carico e, se fallisce, lo dice', async t => {
  let guasto = false;
  const { pagina, chiamate } = await paginaDiProva(t, () => guasto);
  await comandiVeri(pagina);
  const clic = () => pagina.evaluate(() => {
    document.querySelector('#pillTerminale').dispatchEvent(new PointerEvent('pointerover', { bubbles: true }));
    // Count the nodes: the browser merges equal requests by itself, so the calls would hide a second load.
    return [window.avvia(() => true, () => window.eventi.push('pronta')), document.querySelectorAll('script').length];
  });
  guasto = true;
  assert.deepEqual(await clic(), [false, 3]);
  await pagina.waitForFunction(() => window.eventi.length === 1);
  guasto = false;
  assert.deepEqual(await clic(), [false, 3]);
  await pagina.waitForFunction(() => window.eventi.length === 2);
  assert.deepEqual(await pagina.evaluate(() => window.eventi), ['errore', 'pronta']);
  assert.deepEqual([...chiamate].sort(), [...TRE, ...TRE].sort());
});
