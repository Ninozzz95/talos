/**
 * Giudice 10/12/2026: il controllo delle chiavi negli indirizzi vive in un modulo puro del nucleo, lo stesso che usa il telefono
 * (riga 160: foto delle pagine web nella Chat). Queste prove fissano tre cose: il modulo non importa niente e non tocca Node;
 * `talosHarness.mjs` riesporta le STESSE funzioni (chi importava da lì non cambia); il comportamento è quello di prima.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as puro from '../src/kernel/chiavi-negli-indirizzi.mjs';
import * as nucleo from '../src/kernel/talosHarness.mjs';

const CHIAVE = 'sk-or-v1-0123456789abcdefABCDEF';
const VALORI = new Set([CHIAVE]);
const NOMI = ['LUNGHEZZA_MINIMA_CHIAVE', 'decodificaPercentoSenzaLanciare', 'PASSATE_DI_DECODIFICA', 'indirizzoConUnaChiave', 'SEGNO_CHIAVE_NASCOSTA', 'testoSenzaChiavi'];

test('CIP-01 — the module is pure: no import at all, no Node globals', () => {
  const sorgente = readFileSync(new URL('../src/kernel/chiavi-negli-indirizzi.mjs', import.meta.url), 'utf8');
  const codice = sorgente.replace(/\/\*[\s\S]*?\*\//gu, '').replace(/\/\/[^\n]*/gu, '');
  assert.doesNotMatch(codice, /^\s*import\b|\bimport\s*\(|\brequire\s*\(/mu, 'a phone bundle must not pull anything with it');
  assert.doesNotMatch(codice, /\b(?:process|Buffer|globalThis|__dirname|setTimeout|fetch)\b/u, 'only URL, Set, Map and strings');
});

test('CIP-02 — talosHarness re-exports the very same bindings', () => {
  for (const nome of NOMI) {
    assert.ok(nome in puro, `${nome} missing from the pure module`);
    assert.equal(nucleo[nome], puro[nome], `${nome} is a different object in talosHarness.mjs`);
  }
});

test('CIP-03 — same answers as before: plain, in a parameter, in user info, encoded once and three times', () => {
  const { indirizzoConUnaChiave } = puro;
  const una = encodeURIComponent(CHIAVE).replace(/-/gu, '%2D');
  const tre = encodeURIComponent(encodeURIComponent(una));
  assert.equal(indirizzoConUnaChiave([`https://example.com/?q=${CHIAVE}`], VALORI), true);
  assert.equal(indirizzoConUnaChiave([`https://user:${CHIAVE}@example.com/`], VALORI), true);
  assert.equal(indirizzoConUnaChiave([`https://example.com/a?k=${una}`], VALORI), true);
  assert.equal(indirizzoConUnaChiave([`https://example.com/a?k=${tre}`], VALORI), true);
  assert.equal(indirizzoConUnaChiave(['https://example.com/?q=news'], VALORI), false);
  assert.equal(indirizzoConUnaChiave([`https://example.com/?q=${CHIAVE}`], new Set()), false, 'no values, no block');
  assert.equal(indirizzoConUnaChiave(['https://example.com/%E0%A4%A?x=%ZZ%'], VALORI), false, 'broken encodings never throw');
});

test('CIP-04 — the text cleaner keeps its shape', () => {
  const { testoSenzaChiavi, SEGNO_CHIAVE_NASCOSTA, LUNGHEZZA_MINIMA_CHIAVE } = puro;
  assert.equal(LUNGHEZZA_MINIMA_CHIAVE, 16);
  assert.equal(testoSenzaChiavi(`key ${CHIAVE} here`, VALORI), `key ${SEGNO_CHIAVE_NASCOSTA} here`);
  assert.equal(testoSenzaChiavi('nothing here', VALORI), 'nothing here');
  assert.equal(testoSenzaChiavi(`x ${encodeURIComponent(CHIAVE).replace(/-/gu, '%2D')} y`, VALORI), SEGNO_CHIAVE_NASCOSTA);
});
