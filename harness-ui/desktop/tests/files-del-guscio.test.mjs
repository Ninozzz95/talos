import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

/* Revisione della fusione 029, punto 7 (16/12/2026): electron-builder mette nell'app.asar SOLO i file elencati in `build.files`
   del package.json del guscio. Un modulo che main.mjs importa staticamente e che manca dall'elenco fa morire l'app installata
   all'avvio (ERR_MODULE_NOT_FOUND), mentre in sviluppo tutto parte: `finestra-pc.mjs` era in questo caso. Si segue ogni import
   statico relativo, anche indiretto, a partire da main.mjs. */
const desktop = fileURLToPath(new URL('..', import.meta.url));

function importStaticiRelativi(file) {
  const testo = readFileSync(file, 'utf8');
  const trovati = new Set();
  for (const m of testo.matchAll(/(?:^|\n)\s*(?:import|export)\s[^;]*?from\s*['"](\.{1,2}\/[^'"]+)['"]/g)) trovati.add(m[1]);
  for (const m of testo.matchAll(/(?:^|\n)\s*import\s*['"](\.{1,2}\/[^'"]+)['"]/g)) trovati.add(m[1]);
  return [...trovati].map((r) => join(dirname(file), r));
}

function chiusura(inizio) {
  const visti = new Set();
  const coda = [inizio];
  while (coda.length) {
    const f = coda.pop();
    if (visti.has(f)) continue;
    visti.add(f);
    for (const g of importStaticiRelativi(f)) coda.push(g);
  }
  return [...visti].map((f) => relative(desktop, f).split('\\').join('/')).sort();
}

test('FILES-01 every module main.mjs loads statically (also through other modules) is in build.files of the shell package', () => {
  const elenco = new Set(JSON.parse(readFileSync(join(desktop, 'package.json'), 'utf8')).build.files);
  const caricati = chiusura(join(desktop, 'main.mjs'));
  assert.ok(caricati.includes('runtime.mjs') && caricati.length > 15, 'the walk finds the real imports: ' + caricati.join(', '));
  assert.deepEqual(caricati.filter((f) => !elenco.has(f)), [], 'missing from build.files: the installed app would not start');
});
