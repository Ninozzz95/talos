import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { AREE } from '../../src/i18n/testi/index.js';

/*
 * 20/12/2026, from a merge conflict in `testi/index.js`: two branches had each joined its own file to the area `errori`, and keeping
 * one side only would have left the other file imported and unused, with no red test. FLOW-LABELS-3 covers the plain imports
 * (`import name from`); the files joined to another area (`import { default as name } from`) were covered one by one, or not at all.
 */
const cartella = new URL('../../src/i18n/testi/', import.meta.url);
const indice = readFileSync(new URL('index.js', cartella), 'utf8');
const importati = [...indice.matchAll(/^import (?:(\w+)|\{ default as (\w+) \}) from '\.\/([\w-]+\.js)';/gmu)]
  .map(([, area, unito, file]) => ({ nome: area || unito, area: area || null, file }));
const moduli = await Promise.all(importati.map(async (voce) => ({ ...voce, testi: (await import(new URL(voce.file, cartella))).default })));

/** The entries of an imported file that do not reach exactly one place: its own area, or one of the areas when it is a joined file. */
function voceNonUnita(modulo, aree) {
  const fuori = [];
  for (const lingua of ['it', 'en']) {
    for (const [chiave, testo] of Object.entries(modulo.testi[lingua])) {
      const dove = modulo.area ? [aree[modulo.area]] : Object.values(aree);
      const trovate = dove.filter((area) => area?.[lingua]?.[chiave] === testo).length;
      if (trovate !== 1) fuori.push(`${modulo.file} ${lingua} ${chiave}: ${trovate}`);
    }
  }
  return fuori;
}

test('DIZ-UNITI-1: every file imported by the index is imported once, and no import escapes this reading', () => {
  assert.equal(importati.length, [...indice.matchAll(/^import\b/gmu)].length);
  assert.equal(new Set(importati.map(({ file }) => file)).size, importati.length);
});

test('DIZ-UNITI-2: every entry of every imported file reaches the dictionary, in both languages', () => {
  assert.ok(moduli.some(({ area }) => !area) && moduli.some(({ area }) => area));
  for (const modulo of moduli) assert.deepEqual(voceNonUnita(modulo, AREE), [], modulo.file);
});

test('DIZ-UNITI-3: the files joined to `errori` never write a key twice', async () => {
  const errori = (await import(new URL('errori.js', cartella))).default;
  const uniti = moduli.filter(({ file }) => file.startsWith('errori-'));
  assert.ok(uniti.length >= 2);
  for (const lingua of ['it', 'en']) {
    const somma = [errori, ...uniti.map(({ testi }) => testi)].reduce((n, testi) => n + Object.keys(testi[lingua]).length, 0);
    assert.equal(Object.keys(AREE.errori[lingua]).length, somma, lingua);
  }
});

test('DIZ-UNITI-4: the reading above sees a file imported and not joined, and an area left out', async () => {
  const errori = (await import(new URL('errori.js', cartella))).default;
  const unito = moduli.find(({ file }) => file === 'errori-browser.js');
  assert.ok(voceNonUnita(unito, { ...AREE, errori }).length > 0);
  const { browserVivo, ...senza } = AREE;
  assert.ok(browserVivo && voceNonUnita(moduli.find(({ area }) => area === 'browserVivo'), senza).length > 0);
});
