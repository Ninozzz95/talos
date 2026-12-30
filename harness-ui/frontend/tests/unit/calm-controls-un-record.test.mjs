/* 0.2.10, fast start: a value set by a card concerns one control; the others are not read again. Real Chromium, real component. */
import assert from 'node:assert/strict';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { lanciaBrowserDelleProve } from '../aiuto/lancia-browser-delle-prove.mjs';
import { build } from 'esbuild';

const pacchetto = (await build({ entryPoints: [fileURLToPath(new URL('../../src/components/calm-controls.js', import.meta.url))], bundle: true, format: 'iife', globalName: '__calm', write: false, logLevel: 'silent' })).outputFiles[0].text;
const RIGHE = Array.from({ length: 12 }, (_, i) => `<label> Voce ${i} <b>forte</b><span data-calm-ui>finta</span><input type="checkbox" id="c${i}"><output>7</output></label>`).join('');
let browser;
test.before(async () => { browser = await lanciaBrowserDelleProve({ headless: true }); });
test.after(() => browser?.close());

/** Mounts the component and runs `corpo`; `letti()` says which controls had their name read since the last `letti()`. */
async function prova(t, corpo, scope = '#ambito') {
  const page = await browser.newPage(); t.after(() => page.close());
  await page.route('**/*', (route) => route.abort());
  await page.setContent(`<!doctype html><html lang="it"><body><section id="ambito">${RIGHE}<label for="s">Scelta</label><select id="s"><option value="a">Uno</option><option value="b">Due</option></select><label for="c0">Altra etichetta</label></section></body></html>`);
  await page.addScriptTag({ content: pacchetto });
  return page.evaluate(async ([testo, scope]) => {
    const d = document; const $ = (id) => d.getElementById(id); const calm = (id) => $(`${id}--calm`);
    const lette = new Set(); const vero = Element.prototype.getAttribute;
    Element.prototype.getAttribute = function getAttribute(n) { if (n === 'aria-label' && this.matches('input,select')) lette.add(this.id); return vero.call(this, n); };
    window.__calm.mountCalmControls(d, { scope });
    const passa = () => new Promise((ok) => setTimeout(ok, 30)); await passa();
    const letti = () => { const v = [...lette].sort(); lette.clear(); return v; }; letti();
    return new Function('d', '$', 'calm', 'letti', 'passa', `return (async () => { ${testo} })()`)(d, $, calm, letti, passa);
  }, [corpo, scope]);
}

test('the name of a control is the words of its labels, in page order, without the controls inside', async (t) => {
  const nomi = await prova(t, "return ['c0', 'c3', 's'].map((id) => calm(id).getAttribute('aria-label'))");
  assert.deepEqual(nomi, ['Voce 0 forte Altra etichetta', 'Voce 3 forte', 'Scelta']);
});
test('a value set by the app updates that control and reads only that one', async (t) => {
  const r = await prova(t, "$('c3').checked = true; $('s').value = 'b'; await passa(); return { letti: letti(), tre: calm('c3').getAttribute('aria-checked'), due: calm('c2').getAttribute('aria-checked'), s: calm('s').textContent }");
  assert.deepEqual(r.letti, ['c3', 's']); assert.deepEqual([r.tre, r.due], ['true', 'false']); assert.match(r.s, /Due/u);
});
test('a change of the page in the same moment still reads them all', async (t) => {
  const r = await prova(t, "$('c3').checked = true; $('c5').setAttribute('disabled', ''); await passa(); return { n: letti().length, cinque: calm('c5').getAttribute('aria-disabled'), tre: calm('c3').getAttribute('aria-checked') }");
  assert.deepEqual(r, { n: 13, cinque: 'true', tre: 'true' });
});
test('a control moved away and changed is put right by the whole round', async (t) => {
  const r = await prova(t, "const c = $('c3'); c.remove(); c.checked = true; await passa(); return { resta: Boolean(calm('c3')), n: letti().length }");
  assert.equal(r.resta, false); assert.ok(r.n >= 12);
});
test('with a list open every change is followed as before', async (t) => {
  const r = await prova(t, "calm('s').click(); await passa(); letti(); $('c3').checked = true; await passa(); return { aperta: calm('s').getAttribute('aria-expanded'), n: letti().length }");
  assert.deepEqual(r, { aperta: 'true', n: 13 });
});

test('P9 · mostrare e nascondere la vista evita il giro globale, senza perdere cambi dei singoli controlli', async (t) => {
  const r = await prova(t, `
    $('ambito').hidden = true; $('c4').checked = true; await passa();
    const nascosti = letti();
    $('ambito').hidden = false; await passa();
    return { nascosti, visibili: letti(), attivo: calm('c4').getAttribute('aria-checked') };
  `, '#ambito, .td-theme-studio, [data-calm-controls]');
  assert.deepEqual(r, { nascosti: ['c4'], visibili: [], attivo: 'true' });
});

test('P9 · un refresh identico non riscrive gli attributi, anche con sorgenti nascoste, disabilitate o obbligatorie', async (t) => {
  const r = await prova(t, `
    $('c1').required = true; $('s').disabled = true; $('c2').hidden = true; await passa();
    const observer = new MutationObserver(() => {});
    observer.observe($('ambito'), { subtree: true, attributes: true });
    window.__calm.mountCalmControls(d).refresh();
    const scritture = observer.takeRecords().map(m => m.attributeName);
    observer.disconnect();
    return { scritture, obbligo: calm('c1').getAttribute('aria-required'), disabilitato: calm('s').disabled,
      nascosto: calm('c2').parentElement.hidden, tab: calm('c2').tabIndex };
  `);
  assert.deepEqual(r, { scritture: [], obbligo: 'true', disabilitato: true, nascosto: true, tab: -1 });
});

test('P9 · nascondere la vista chiude la lista aperta', async (t) => {
  const stato = await prova(t, `
    calm('s').click(); await passa();
    const prima = calm('s').getAttribute('aria-expanded');
    $('ambito').hidden = true; await passa();
    return [prima, calm('s').getAttribute('aria-expanded'), Boolean(d.querySelector('[data-calm-popup]'))];
  `);
  assert.deepEqual(stato, ['true', 'false', false]);
});

test('P9 · hidden può escludere un controllo da un ambito personalizzato', async (t) => {
  const stato = await prova(t, `
    const prima = Boolean(calm('s'));
    $('ambito').hidden = true; await passa();
    return [prima, Boolean(calm('s')), $('s').hasAttribute('data-calm-source')];
  `, '#ambito:not([hidden])');
  assert.deepEqual(stato, [true, false, false]);
});
