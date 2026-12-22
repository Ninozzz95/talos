/*
 * 18/12/2026, 0.2.9: a local `npm run prepara`/`dist` copied `harness-ui/public/` as it was in the checkout (the git copy of 14/10)
 * while `frontend/dist/` held today's build, so the package shipped the old interface. prepara-pacchetto now refuses a `public/`
 * that is not byte for byte the frontend build; release.yml (build, empty public, copy dist, controlla-public) still passes.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { controllaPublicFresco } from '../scripts/prepara-pacchetto.mjs';

function cartelle(file) {
  const radice = mkdtempSync(join(tmpdir(), 'public-fresco-'));
  for (const [lato, voci] of Object.entries(file)) {
    for (const [nome, testo] of Object.entries(voci)) {
      mkdirSync(join(radice, lato, nome, '..'), { recursive: true });
      writeFileSync(join(radice, lato, nome), testo);
    }
  }
  return { publicDir: join(radice, 'public'), distDir: join(radice, 'dist'), radice };
}

const BUILD = { 'app.js': 'build di oggi', 'index.html': '<html></html>', 'css/stile.css': 'a{}' };

test('public/ identical to frontend/dist passes', async () => {
  const c = cartelle({ public: BUILD, dist: BUILD });
  await controllaPublicFresco(c);
  rmSync(c.radice, { recursive: true, force: true });
});

test('a stale public/app.js (the 14/10 git copy) is refused with the build instruction', async () => {
  const c = cartelle({ public: { ...BUILD, 'app.js': 'copia git del 14/10' }, dist: BUILD });
  await assert.rejects(controllaPublicFresco(c), (e) => /does not match the frontend build/.test(e.message) && /app\.js/.test(e.message) && /scripts\/build\.mjs/.test(e.message) && /cutover\.mjs/.test(e.message));
  rmSync(c.radice, { recursive: true, force: true });
});

test('a stale nested file is refused too', async () => {
  const c = cartelle({ public: { ...BUILD, 'css/stile.css': 'b{}' }, dist: BUILD });
  await assert.rejects(controllaPublicFresco(c), /css\/stile\.css/);
  rmSync(c.radice, { recursive: true, force: true });
});

test('a missing frontend/dist is refused', async () => {
  const c = cartelle({ public: BUILD });
  await assert.rejects(controllaPublicFresco(c), /does not match the frontend build/);
  rmSync(c.radice, { recursive: true, force: true });
});

test('a file the build does not produce, or a build file missing from public/, is refused', async () => {
  const extra = cartelle({ public: { ...BUILD, 'lettore-documento.js': 'vecchio' }, dist: BUILD });
  await assert.rejects(controllaPublicFresco(extra), /lettore-documento\.js/);
  rmSync(extra.radice, { recursive: true, force: true });
  const manca = cartelle({ public: { 'app.js': BUILD['app.js'], 'index.html': BUILD['index.html'] }, dist: BUILD });
  await assert.rejects(controllaPublicFresco(manca), /css\/stile\.css/);
  rmSync(manca.radice, { recursive: true, force: true });
});

test('preparaPacchetto runs the check before copying public/', async () => {
  const { readFile } = await import('node:fs/promises');
  const testo = await readFile(new URL('../scripts/prepara-pacchetto.mjs', import.meta.url), 'utf8');
  const controllo = testo.indexOf('await controllaPublicFresco()');
  const copia = testo.indexOf("for (const nome of ['src', 'public'])");
  assert.ok(controllo > 0 && copia > controllo, 'the check must run before public/ is copied');
});
