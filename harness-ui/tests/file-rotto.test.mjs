/*
 * `src/file-rotto.mjs`: il file rotto si mette da parte col suo nome più `.rotto-<data>`, mai cancellato, mai sopra un altro.
 * Solo cartelle temporanee.
 */
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';

import { mettiDaParte, prontoDaRiscrivere } from '../src/file-rotto.mjs';
import { cartellaDiProva } from './aiuto/cartelle-di-prova.mjs';
import { rimuoviCartellaDiProva } from './aiuto/rimuovi-cartella-di-prova.mjs';

const ORA = Date.parse('2026-12-22T10:11:12.345Z');
const NOME = 'dati.json.rotto-2026-12-22T10-11-12-345Z';
function banco(t) {
  const cartella = cartellaDiProva('talos-file-rotto-');
  mkdirSync(cartella, { recursive: true });
  t.after(() => rimuoviCartellaDiProva(cartella));
  return { cartella, file: join(cartella, 'dati.json') };
}

test('ROTTO-01: the damaged file keeps its content under a dated name', (t) => {
  const { cartella, file } = banco(t);
  writeFileSync(file, '\0\0\0');
  assert.equal(mettiDaParte(file, { adesso: () => ORA }), join(cartella, NOME));
  assert.equal(existsSync(file), false);
  assert.equal(readFileSync(join(cartella, NOME), 'utf8'), '\0\0\0');
});

test('ROTTO-02: an older .rotto with the same name is never overwritten', (t) => {
  const { cartella, file } = banco(t);
  writeFileSync(join(cartella, NOME), 'primo');
  writeFileSync(join(cartella, `${NOME}-2`), 'secondo');
  writeFileSync(file, 'terzo');
  assert.equal(mettiDaParte(file, { adesso: () => ORA }), join(cartella, `${NOME}-3`));
  assert.deepEqual([NOME, `${NOME}-2`, `${NOME}-3`].map((n) => readFileSync(join(cartella, n), 'utf8')), ['primo', 'secondo', 'terzo']);
});

test('ROTTO-03: ready to write only when nothing is lost', (t) => {
  const { cartella, file } = banco(t);
  const avvisi = [];
  const avvisa = (m) => avvisi.push(m);
  writeFileSync(file, 'intero');
  prontoDaRiscrivere(file, null, avvisa);
  assert.deepEqual(readdirSync(cartella), ['dati.json'], 'a healthy file stays');

  const negato = Object.assign(new Error('no'), { code: 'EACCES' });
  assert.throws(() => prontoDaRiscrivere(file, negato, avvisa), (e) => e === negato);
  assert.deepEqual(readdirSync(cartella), ['dati.json'], 'an unreadable file is not a damaged file');

  const bloccato = () => { throw Object.assign(new Error('busy'), { code: 'EPERM' }); };
  assert.throws(() => prontoDaRiscrivere(file, 'rotto', avvisa, { rinomina: bloccato }), { code: 'EPERM' });
  assert.equal(readFileSync(file, 'utf8'), 'intero');
  assert.deepEqual(avvisi, []);

  prontoDaRiscrivere(file, 'rotto', avvisa, { adesso: () => ORA });
  assert.deepEqual(readdirSync(cartella), [NOME]);
  assert.equal(avvisi.length, 1);
  assert.match(avvisi[0], /damaged.*\.rotto-2026-12-22/u);
  prontoDaRiscrivere(file, 'rotto', avvisa);
  assert.equal(avvisi.length, 1, 'a file that is gone has nothing to keep');
});
