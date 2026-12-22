/*
 * Galaxy V2, il titolo resta leggibile sopra i corpi (prova dal vivo 18/12, difetto 6): a zoom di progetto un sole e un pianeta passavano sotto
 * «4 ti servono, 4 al lavoro, 1 errore» e sotto «A cosa serve…», che non avevano fondo e si leggevano male. Contratto: il titolo e la frase hanno
 * sotto un velo del colore del cielo, con l'orlo sfumato (dove sotto non c'è niente non si vede; dove passa un corpo, lo copre). Come la mappa
 * di Hermes, che stende un velo sul centro affollato perché le scritte restino sopra (`star-map.tsx:601-603`).
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const css = readFileSync(new URL('../../src/styles/galaxy.css', import.meta.url), 'utf8');
const regola = (sel) => css.split('\n').find((l) => l.startsWith(`${sel}{`)) ?? '';

test('GALAXY-TITOLO-01 il titolo e la frase della barra hanno un velo del colore del cielo, sfumato', () => {
  for (const sel of ['.gx-tit', '.gx-c8>span']) {
    const r = regola(sel);
    assert.match(r, /background:color-mix\(in srgb,var\(--gx-cielo\) \d+%,transparent\)/, `${sel}: velo del cielo`);
    assert.match(r, /box-shadow:0 0 \d+px \d+px color-mix\(in srgb,var\(--gx-cielo\) \d+%,transparent\)/, `${sel}: orlo sfumato`);
  }
});
