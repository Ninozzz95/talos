/*
 * Item 49: the common setup of the test files (tests/aiuto/impostazione-comune.mjs) and its guard, proved on fake test files written in a
 * temp folder, with a fake code root (`TALOS_PROVA_RADICE_DEL_CODICE`): the seven global folders these runs could touch are fake too.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { cartellaDiProva } from './aiuto/cartelle-di-prova.mjs';

const IMPOSTAZIONE = fileURLToPath(new URL('./aiuto/impostazione-comune.mjs', import.meta.url));

const SCRIVE = `import test from 'node:test';
import assert from 'node:assert/strict';
import { writeFileSync, readFileSync, existsSync, mkdirSync } from 'node:fs';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
const radice = process.env.TALOS_PROVA_RADICE_DEL_CODICE;
test('forgets the fake folders', async () => {
  mkdirSync(join(radice, '.memory-store'), { recursive: true });
  writeFileSync(join(radice, '.memory-store', 'a.md'), 'one');
  assert.equal(readFileSync(join(radice, '.memory-store', 'a.md'), 'utf8'), 'one');
  await mkdir(join(radice, '.notes-store'), { recursive: true });
  await writeFile(pathToFileURL(join(radice, '.notes-store', 'b.md')), 'two');
  assert.equal(await readFile(join(radice, '.notes-store', 'b.md'), 'utf8'), 'two');
  assert.equal(existsSync(join(radice, '.memory-store', 'a.md')), true);
});
`;

const FIGLIO = `import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
const cartella = join(process.env.TALOS_PROVA_RADICE_DEL_CODICE, '.memory-store');
mkdirSync(cartella, { recursive: true });
writeFileSync(join(cartella, 'from-the-child.md'), 'written without the setup');
`;

const SALTA = `import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
test('a child with its own environment skips the setup', () => {
  const r = spawnSync(process.execPath, [fileURLToPath(new URL('./figlio.mjs', import.meta.url))], { env: { ...process.env, NODE_OPTIONS: '' }, encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
});
`;

/** One `node --test` run of a fake file, with or without the common setup, in its own fake code root. */
function corsa(file, { conImpostazione = true } = {}) {
  const cartella = cartellaDiProva('talos-impostazione-comune-');
  const radice = join(cartella, 'radice');
  mkdirSync(radice);
  writeFileSync(join(cartella, 'scrive.test.mjs'), SCRIVE);
  writeFileSync(join(cartella, 'figlio.mjs'), FIGLIO);
  writeFileSync(join(cartella, 'salta.test.mjs'), SALTA);
  const env = { ...process.env, TALOS_PROVA_RADICE_DEL_CODICE: radice, TEMP: cartella, TMP: cartella, TMPDIR: cartella };
  for (const nome of ['NODE_TEST_CONTEXT', 'NODE_TEST_WORKER_ID', 'NODE_OPTIONS']) delete env[nome];
  const argomenti = ['--test', ...(conImpostazione ? ['--test-global-setup=' + IMPOSTAZIONE] : []), join(cartella, file)];
  const esito = spawnSync(process.execPath, argomenti, { cwd: cartella, env, encoding: 'utf8', timeout: 60_000 });
  return { ...esito, radice, cartella };
}

test('IMPOSTAZIONE-COMUNE-1: a test that forgets the fake folders writes and reads them under the temp folder, never beside the code', () => {
  const r = corsa('scrive.test.mjs');
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.match(r.stdout, /pass 1/);
  assert.equal(existsSync(join(r.radice, '.memory-store')), false, 'the memory folder beside the code was created');
  assert.equal(existsSync(join(r.radice, '.notes-store')), false, 'the notes folder beside the code was created');
});

test('IMPOSTAZIONE-COMUNE-1 the other way: without the setup the same file writes beside the code (what the setup prevents)', () => {
  const r = corsa('scrive.test.mjs', { conImpostazione: false });
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.equal(existsSync(join(r.radice, '.memory-store', 'a.md')), true);
});

test('IMPOSTAZIONE-COMUNE-2: the guard fails the run when a test skips the setup and writes beside the code, and names the folder', () => {
  const r = corsa('salta.test.mjs');
  assert.match(r.stdout, /pass 1/, 'the test itself passes: only the guard can see it');
  assert.equal(r.status, 1, r.stdout + r.stderr);
  assert.match(r.stdout + r.stderr, /TALOS-GUARDIA-IMPOSTAZIONE-COMUNE: a test skipped the common setup/);
  assert.match(r.stdout + r.stderr, /from-the-child\.md/);
});

test('IMPOSTAZIONE-COMUNE-2 the other way: the same file without the guard ends green (the run alone does not see it)', () => {
  const r = corsa('salta.test.mjs', { conImpostazione: false });
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.doesNotMatch(r.stdout + r.stderr, /TALOS-GUARDIA-IMPOSTAZIONE-COMUNE/);
});
