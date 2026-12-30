import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, readFile, truncate, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import { buildProduction, controllaTettoDegliAsset } from '../../scripts/build.mjs';
import { MAX_STATIC_BYTES } from '../../../src/static-files.mjs';
import { rimuoviCartellaDiProvaAttesa } from '../../../tests/aiuto/rimuovi-cartella-di-prova.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, '../../../..');
const publicFiles = ['index.html', 'app.js', 'styles.css'];

async function digest(file) {
  return createHash('sha256').update(await readFile(file)).digest('hex');
}

async function fingerprints(output) {
  const manifest = JSON.parse(await readFile(path.join(output, 'build-manifest.json'), 'utf8'));
  return Promise.all([
    'build-manifest.json',
    ...manifest.files.map((file) => file.path),
  ].map(async (name) => [name, await digest(path.join(output, ...name.split('/')))]));
}

test('PHASE1-BUILD-PARALLEL-01 produce un bundle ESM deterministico fuori da public', async () => {
  const output = await mkdtemp(path.join(tmpdir(), 'talos-phase1-build-'));
  try {
    const publicBefore = await Promise.all(publicFiles.map((name) => digest(path.join(repoRoot, 'harness-ui/public', name))));
    await buildProduction({ outputDir: output });
    const first = await fingerprints(output);
    await buildProduction({ outputDir: output });
    const second = await fingerprints(output);
    assert.deepEqual(second, first);
    assert.deepEqual(await Promise.all(publicFiles.map((name) => digest(path.join(repoRoot, 'harness-ui/public', name)))), publicBefore);
    const html = await readFile(path.join(output, 'index.html'), 'utf8');
    assert.match(html, /<script type="module" src="\.\/app\.js"><\/script>/u);
  } finally {
    await rimuoviCartellaDiProvaAttesa(output);
  }
});

/*
 * F5 File reader (26/09/2026) — il server statico serve al massimo `MAX_STATIC_BYTES` per file: oltre, la richiesta
 *   fallisce e la pagina non lo dice (la prova browser l'ha preso sulla resa PowerPoint, 6,7 MB non minificata). Qui si
 *   chiedono al gestore VERO, sulla build vera, gli asset grossi: `app.js` e le rese Office.
 * 03/10/2026: il tetto è passato da 4 a 8 MiB (owner), perché col dizionario it+en `app.js` pesa 4,22 MB. Questa prova l'ha
 *   preso: era rossa con la corsia E della lingua, prima che il tetto si alzasse.
 */
test('F5-BUILD-TETTO: ogni asset grosso della build si serve davvero, sotto il tetto del server statico', async () => {
  const { createStaticHandler } = await import('../../../src/static-files.mjs');
  const output = await mkdtemp(path.join(tmpdir(), 'talos-phase1-build-'));
  try {
    await buildProduction({ outputDir: output });
    const serve = createStaticHandler(output);
    for (const asset of ['/app.js', '/styles.css', '/lettore-foglio.js', '/lettore-ospite-documento.js', '/lettore-ospite-presentazione.js', '/evoluzione-pezzo.js', '/evoluzione-pezzo.css', '/desktop-scenes.js', '/lingua-it.js']) {
      const risposta = await serve(asset);
      assert.equal(risposta?.statusCode, 200, `${asset} non si serve`);
      assert.match(risposta.contentType, /^text\/(?:javascript|css)/u, asset);
    }
  } finally {
    await rimuoviCartellaDiProvaAttesa(output);
  }
});

/* Il verso contrario (03/10/2026): il tetto c'è ancora. Un asset di 8 MiB esatti si serve; un byte in più no, e lo dice col
   codice. Il disco è finto (`fsAdapter`): si prova il gestore, non la build. */
test('F5-BUILD-TETTO AL CONTRARIO: oltre 8 MiB il gestore statico rifiuta con PAYLOAD_LIMIT', async () => {
  const { createStaticHandler } = await import('../../../src/static-files.mjs');
  const TETTO = 8 * 1024 * 1024;
  const serviDiTaglia = (n) => createStaticHandler('/finto', { readFile: async () => Buffer.alloc(n) });
  assert.equal((await serviDiTaglia(TETTO)('/app.js'))?.statusCode, 200);
  await assert.rejects(serviDiTaglia(TETTO + 1)('/app.js'), (errore) => errore.code === 'PAYLOAD_LIMIT');
});

test('F5-BUILD-TETTO-BUILD: an asset over MAX_STATIC_BYTES stops the build with file, bytes and cap; at the cap it passes', async () => {
  const cartella = await mkdtemp(path.join(tmpdir(), 'talos-tetto-asset-'));
  try {
    await mkdir(path.join(cartella, 'fonts'));
    await writeFile(path.join(cartella, 'fonts', 'piccolo.woff2'), 'x');
    await writeFile(path.join(cartella, 'app.js'), '');
    await truncate(path.join(cartella, 'app.js'), MAX_STATIC_BYTES);
    assert.deepEqual(await controllaTettoDegliAsset(cartella, { soglia: 1 }), { limite: MAX_STATIC_BYTES, tetto: MAX_STATIC_BYTES }, 'exactly at the cap the server still serves it');
    await truncate(path.join(cartella, 'app.js'), MAX_STATIC_BYTES + 1);
    await assert.rejects(controllaTettoDegliAsset(cartella, { soglia: 1 }), (errore) => {
      assert.equal(errore.code, 'ASSET_OLTRE_TETTO');
      assert.deepEqual(errore.oltre, [{ file: 'app.js', byte: MAX_STATIC_BYTES + 1 }]);
      assert.match(errore.message, new RegExp(`app\\.js: ${MAX_STATIC_BYTES + 1} bytes .*\\(${MAX_STATIC_BYTES} bytes\\)`, 'u'));
      assert.match(errore.message, /MAX_STATIC_BYTES = 8388608 bytes \(harness-ui\/src\/static-files\.mjs\)/u);
      return true;
    });
    // Since 0.2.10 the default threshold is 95 %, a fraction of the cap read from the server.
    await truncate(path.join(cartella, 'app.js'), Math.floor(MAX_STATIC_BYTES * 0.95) + 1);
    await assert.rejects(controllaTettoDegliAsset(cartella), { code: 'ASSET_OLTRE_TETTO' });
    await controllaTettoDegliAsset(cartella, { soglia: 1 });
    await assert.rejects(controllaTettoDegliAsset(cartella, { soglia: 0 }), TypeError);
  } finally {
    await rimuoviCartellaDiProvaAttesa(cartella);
  }
});

test('F5-BUILD-TETTO-BUILD: the build calls the check on the staging folder before the manifest, with the cap read from the server', async () => {
  const fonte = await readFile(path.resolve(here, '../../scripts/build.mjs'), 'utf8');
  const chiamata = fonte.indexOf('await controllaTettoDegliAsset(output);');
  assert.ok(chiamata > fonte.indexOf('async function costruisciIn('), 'the check runs inside costruisciIn, on the staging folder');
  assert.ok(chiamata < fonte.indexOf('return writeBuildManifest(output'), 'the check runs before the manifest and before publication');
  assert.match(fonte, /import \{ MAX_STATIC_BYTES \} from '\.\.\/\.\.\/src\/static-files\.mjs';/u);
  assert.doesNotMatch(fonte, /8_?388_?608/u, 'the cap is read from src/static-files.mjs, never copied');
});
