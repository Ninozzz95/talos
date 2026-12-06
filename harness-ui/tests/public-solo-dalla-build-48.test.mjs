/*
 * Row 48 (owner 09/11, sheet 8a, choice B): the PC package ships in `harness-ui/public/` only what the frontend build produces.
 *  - the two files the build stopped producing are gone from the repo;
 *  - both workflows that build the package empty `public/` before copying the build in, and run the guard right after;
 *  - the guard (`scripts/controlla-public.mjs`) names a file that is not in the build, and stays quiet when there is none.
 */
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import { fileFuoriDallaBuild } from '../scripts/controlla-public.mjs';

const HARNESS = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const REPO = resolve(HARNESS, '..');
const WORKFLOWS = ['.github/workflows/release.yml', '.github/workflows/desktop-pretag-installer.yml'];
const COPIA = 'Copy-Item -Path harness-ui/frontend/dist/* -Destination harness-ui/public/ -Recurse -Force';

test('P48-1 the two files the build no longer produces are not in harness-ui/public', () => {
  for (const morto of ['lettore-documento.js', 'lettore-presentazione.js']) {
    assert.equal(existsSync(join(HARNESS, 'public', morto)), false, `${morto} still ships`);
  }
  /* the other way round: the guest readers that the server does serve stay */
  for (const vivo of ['lettore-ospite-documento.js', 'lettore-ospite-presentazione.js', 'lettore-foglio.js']) {
    assert.equal(existsSync(join(HARNESS, 'public', vivo)), true, `${vivo} is served and must stay`);
  }
});

for (const percorso of WORKFLOWS) {
  test(`P48-2 ${percorso}: public/ is emptied before the copy and checked after it`, () => {
    const testo = readFileSync(join(REPO, percorso), 'utf8');
    const copia = testo.indexOf(COPIA);
    assert.ok(copia > 0, 'the copy of the build is still there');
    const svuota = testo.lastIndexOf('Remove-Item -Path harness-ui/public/* -Recurse -Force', copia);
    assert.ok(svuota > 0, 'public/ is emptied before the copy');
    assert.equal(testo.slice(svuota, copia).includes('\n      - '), false, 'emptied in the same step as the copy');
    const controllo = testo.indexOf('node harness-ui/scripts/controlla-public.mjs', copia);
    assert.ok(controllo > copia, 'the guard runs after the copy');
    assert.equal(testo.slice(copia, controllo).includes('\n      - '), false, 'the guard runs in the same step as the copy');
  });
}

test('P48-3 the guard names a file that is not in the build, and is quiet when there is none', async () => {
  const radice = mkdtempSync(join(tmpdir(), 'talos-p48-'));
  const pub = join(radice, 'public'); const dist = join(radice, 'dist');
  for (const cartella of [join(pub, 'vendor'), join(dist, 'vendor')]) mkdirSync(cartella, { recursive: true });
  for (const base of [pub, dist]) { writeFileSync(join(base, 'app.js'), 'a'); writeFileSync(join(base, 'vendor', 'x.js'), 'x'); }
  assert.deepEqual(await fileFuoriDallaBuild({ publicDir: pub, distDir: dist }), []);
  writeFileSync(join(pub, 'lettore-presentazione.js'), 'old');
  writeFileSync(join(pub, 'vendor', 'vecchio.js'), 'old');
  assert.deepEqual(await fileFuoriDallaBuild({ publicDir: pub, distDir: dist }), ['lettore-presentazione.js', 'vendor/vecchio.js']);
  /* the other way round: a file only the build has (a new one) is not a fault of the package */
  writeFileSync(join(dist, 'nuovo.js'), 'n');
  assert.deepEqual(await fileFuoriDallaBuild({ publicDir: pub, distDir: dist }), ['lettore-presentazione.js', 'vendor/vecchio.js']);
});

test('P48-4 run as the workflows run it, the guard fails the job (exit 1) on a file not in the build, and passes (exit 0) without', () => {
  const radice = mkdtempSync(join(tmpdir(), 'talos-p48-uscita-'));
  const pub = join(radice, 'public'); const dist = join(radice, 'dist');
  for (const cartella of [pub, dist]) { mkdirSync(cartella, { recursive: true }); writeFileSync(join(cartella, 'app.js'), 'a'); }
  const guardia = () => spawnSync(process.execPath, [join(HARNESS, 'scripts', 'controlla-public.mjs'), pub, dist], { encoding: 'utf8', windowsHide: true });
  const pulito = guardia();
  assert.equal(pulito.status, 0, pulito.stderr);
  writeFileSync(join(pub, 'lettore-documento.js'), 'old');
  const sporco = guardia();
  assert.equal(sporco.status, 1, 'the release step must stop when public/ holds a file the build does not produce');
  assert.match(sporco.stderr, /lettore-documento\.js/);
});
