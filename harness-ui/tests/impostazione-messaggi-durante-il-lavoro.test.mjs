// @ts-check
/*
 * Riga 316, T4: l'impostazione `messageDuringRun` è un file solo per due programmi (il PC e il terminale). Il modulo rilegge quando il
 * file è cambiato, senza rileggerlo a ogni sguardo; un file rotto o a metà lascia l'ultimo valore buono.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { creaImpostazioneMessaggiDuranteIlLavoro } from '../src/impostazione-messaggi-durante-il-lavoro.mjs';
import { rimuoviCartellaDiProva } from './aiuto/rimuovi-cartella-di-prova.mjs';

/** @param {any} t */
function banco(t) {
  const cartella = mkdtempSync(join(tmpdir(), 'talos-316-t4-imp-'));
  t.after(() => rimuoviCartellaDiProva(cartella));
  const file = join(cartella, 'm.json');
  /** @type {string[]} */
  const avvisi = [];
  let letture = 0;
  const apri = () => creaImpostazioneMessaggiDuranteIlLavoro({ file, avvisa: (a) => avvisi.push(a), leggiTesto: (f) => { letture += 1; return readFileSync(f, 'utf8'); } });
  return { file, avvisi, apri, letture: () => letture };
}

test('T4-M1 — due programmi aperti: ciò che uno salva l’altro lo legge senza riavvio, nei due versi', async (t) => {
  const { apri, avvisi } = banco(t);
  const pc = apri();
  const terminale = apri();
  assert.equal(pc.valore(), 'subito');
  assert.equal(terminale.valore(), 'subito');
  await terminale.scrivi({ messageDuringRun: 'fine' });
  assert.equal(pc.valore(), 'fine');
  assert.deepEqual(await pc.leggi(), { messageDuringRun: 'fine' });
  await pc.scrivi({ messageDuringRun: 'subito' });
  assert.equal(terminale.valore(), 'subito');
  assert.deepEqual(avvisi, []);
});

test('T4-M2 — mille sguardi a un file fermo sono una lettura sola', async (t) => {
  const { file, apri, letture } = banco(t);
  writeFileSync(file, '{"messageDuringRun":"fine"}');
  const una = apri();
  for (let i = 0; i < 1000; i += 1) assert.equal(una.valore(), 'fine');
  assert.equal(letture(), 1);
});

test('T4-M3 — file rotto, a metà o con un valore ignoto: resta l’ultimo valore buono, si dice una volta, e il file riparato vale', (t) => {
  const { file, apri, avvisi, letture } = banco(t);
  writeFileSync(file, '{"messageDuringRun":"fine"}');
  const una = apri();
  assert.equal(una.valore(), 'fine');
  writeFileSync(file, '{"messageDuri');
  for (let i = 0; i < 50; i += 1) assert.equal(una.valore(), 'fine');
  assert.equal(avvisi.length, 1);
  assert.equal(letture(), 2, 'un file rotto non si rilegge finché non cambia');
  /* lungo diverso da «subito»: due scritture sul posto nello stesso scatto d'orologio hanno uguali data, ctime e inode; i due valori veri sono lunghi diversi */
  writeFileSync(file, '{"messageDuringRun":"domattina"}');
  assert.equal(una.valore(), 'fine');
  assert.equal(avvisi.length, 2);
  writeFileSync(file, '{"messageDuringRun":"subito"}');
  assert.equal(una.valore(), 'subito');
});

test('T4-M4 — un file che un altro programma tiene chiuso: ultimo valore buono, e si rilegge allo sguardo dopo', (t) => {
  const { file } = banco(t);
  writeFileSync(file, '{"messageDuringRun":"fine"}');
  let chiuso = false;
  /** @type {string[]} */
  const avvisi = [];
  const una = creaImpostazioneMessaggiDuranteIlLavoro({ file, avvisa: (a) => avvisi.push(a), leggiTesto: (f) => {
    if (chiuso) throw Object.assign(new Error('busy'), { code: 'EBUSY' });
    return readFileSync(f, 'utf8');
  } });
  assert.equal(una.valore(), 'fine');
  writeFileSync(file, '{"messageDuringRun":"subito"}');
  chiuso = true;
  assert.equal(una.valore(), 'fine');
  assert.equal(una.valore(), 'fine');
  assert.equal(avvisi.length, 1);
  chiuso = false;
  assert.equal(una.valore(), 'subito');
});

test('T4-M5 — il file tolto riporta alla scelta di serie, senza avvisi', (t) => {
  const { file, apri, avvisi } = banco(t);
  writeFileSync(file, '{"messageDuringRun":"fine"}');
  const una = apri();
  assert.equal(una.valore(), 'fine');
  rmSync(file);
  assert.equal(una.valore(), 'subito');
  assert.deepEqual(avvisi, []);
});
