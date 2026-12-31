import assert from 'node:assert/strict';
import test from 'node:test';
import { build } from 'esbuild';
import { lanciaBrowserDelleProve } from '../aiuto/lancia-browser-delle-prove.mjs';

test('la copia mostra testo inerte, è modificabile e si salva solo su conferma', async t => {
  const browser = await lanciaBrowserDelleProve({ channel: 'chrome', headless: true });
  t.after(() => browser.close());
  const pagina = await browser.newPage();
  const js = await build({
    stdin: { contents: `
      import { preparaCopia } from './src/components/copia-condivisione.js';
      import { apriModale } from './src/components/modale-td.js';
      window.file = [];
      window.url = [];
      window.prova = (dati) => preparaCopia('chat', {
        tr: k => k, document, apriModale,
        apiGet: async path => { window.url.push(path); return dati; },
        scaricaTesto: (...args) => window.file.push(args),
      });
    `, resolveDir: process.cwd() },
    bundle: true, write: false,
  });
  await pagina.addScriptTag({ content: js.outputFiles[0].text });
  const copia = { schema: 'talos.desktop.share.v1', messaggi: [{ ruolo: 'model', testo: '<b>testo</b>' }] };
  await pagina.evaluate(dati => window.prova(dati), copia);
  assert.equal(await pagina.locator('dialog b').count(), 0);
  assert.equal(await pagina.locator('textarea').inputValue(), 'TALOS\n<b>testo</b>');
  await pagina.keyboard.press('Escape');
  await pagina.locator('dialog').waitFor({ state: 'hidden' });
  assert.deepEqual(await pagina.evaluate(() => window.file), []);
  await assert.rejects(pagina.evaluate(() => window.prova({ eventi: ['privato'] })), /exportEmpty/);
  await pagina.evaluate(dati => window.prova(dati), copia);
  await pagina.locator('textarea').fill('versione controllata');
  await pagina.locator('button.talos-button--primary').click();
  assert.deepEqual(await pagina.evaluate(() => window.file), [['versione controllata', 'TALOS-chat.txt', 'text/plain;charset=utf-8']]);
  assert.deepEqual(await pagina.evaluate(() => window.url), Array(3).fill('/api/v1/sessions/chat/share'));
});
