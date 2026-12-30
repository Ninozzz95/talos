/*
 * The build stops before an asset reaches the static server cap (0.2.10, giudice 19/12 14:08): after the Evolution merge
 * `app.js` went over MAX_STATIC_BYTES, the server answered 413 and the app did not start. The build now fails at 95% of
 * the cap, read from `src/static-files.mjs` itself (never a copy), naming the file, its bytes and the cap.
 */
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';

import { SOGLIA_DEL_TETTO, controllaTettoDegliAsset } from '../../scripts/build.mjs';
import { rimuoviCartellaDiProvaAttesa } from '../../../tests/aiuto/rimuovi-cartella-di-prova.mjs';
import { MAX_STATIC_BYTES } from '../../../src/static-files.mjs';

async function cartellaCon(file) {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'tetto-asset-'));
  for (const [nome, byte] of Object.entries(file)) {
    await mkdir(path.dirname(path.join(dir, nome)), { recursive: true });
    await writeFile(path.join(dir, nome), Buffer.alloc(byte, 0x61));
  }
  return dir;
}

test('TETTO-95 the threshold is 95% of the cap the server really applies', () => {
  assert.equal(SOGLIA_DEL_TETTO, 0.95);
  assert.equal(MAX_STATIC_BYTES, 8_388_608);
});

test('TETTO-95 the real build runs the check on the output, before the manifest is written', async () => {
  const { readFile } = await import('node:fs/promises');
  const sorgente = await readFile(new URL('../../scripts/build.mjs', import.meta.url), 'utf8');
  const controllo = sorgente.indexOf('await controllaTettoDegliAsset(output);');
  assert.ok(controllo > 0, 'the build calls the check on its output folder');
  assert.ok(controllo < sorgente.indexOf('return writeBuildManifest(output'), 'and before the manifest');
  assert.match(sorgente, /import \{ MAX_STATIC_BYTES \} from '\.\.\/\.\.\/src\/static-files\.mjs';/);
});

test('TETTO-95 a fake asset one byte over 95% stops the build, with file, bytes and cap in the message', async () => {
  const limite = Math.floor(MAX_STATIC_BYTES * 0.95);
  const dir = await cartellaCon({ 'app.js': 10, 'vendor/troppo.js': limite + 1 });
  try {
    await assert.rejects(controllaTettoDegliAsset(dir), (errore) => {
      assert.match(errore.message, /vendor[\\/]troppo\.js/);
      assert.match(errore.message, new RegExp(`${limite + 1} bytes`));
      assert.match(errore.message, new RegExp(`MAX_STATIC_BYTES = ${MAX_STATIC_BYTES}`));
      assert.match(errore.message, new RegExp(`\\(${limite} bytes\\)`));
      return true;
    });
  } finally { await rimuoviCartellaDiProvaAttesa(dir); }
});

test('TETTO-95 AL CONTRARIO exactly at 95% passes, and a small cap moves the line with it', async () => {
  const limite = Math.floor(MAX_STATIC_BYTES * 0.95);
  const dir = await cartellaCon({ 'app.js': limite, 'styles.css': 3 });
  try {
    await controllaTettoDegliAsset(dir);
    await controllaTettoDegliAsset(dir, { tetto: Math.ceil(limite / 0.95) + 1 });
    await assert.rejects(controllaTettoDegliAsset(dir, { tetto: 1000 }), /app\.js/);
  } finally { await rimuoviCartellaDiProvaAttesa(dir); }
  const piccola = await cartellaCon({ 'a.js': 950, 'b.js': 951 });
  try {
    await assert.rejects(controllaTettoDegliAsset(piccola, { tetto: 1000 }), /b\.js: 951 bytes/);
  } finally { await rimuoviCartellaDiProvaAttesa(piccola); }
});
