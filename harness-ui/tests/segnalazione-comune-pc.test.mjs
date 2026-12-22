/*
 * Riga 86, lotto N0: il PC usa il NUCLEO COMUNE (`src/segnalazione-comune.mjs`) senza cambiare ciò che la persona vede. La pulizia del
 *   server è una sola: `ripulisciTestoSegnalazione` passa dal nucleo, e le forme dei percorsi non hanno una seconda copia qui.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { ripulisciTestoSegnalazione, TIPI_DI_SEGNALAZIONE } from '../src/segnalazione-problema.mjs';
import * as nucleo from '../src/segnalazione-comune.mjs';

const nomi = { utente: 'mrossi', pc: 'DESKTOP-ABC', altri: ['casa-pc'] };
const CAMPIONI = [
  'C:\\Users\\mrossi\\a.js failed on DESKTOP-ABC', 'see ~/x/y and /home/u/z and file:///c/x', 'mail me: a.b@example.com',
  `key sk-proj-${'A1b2C3d4E5'.repeat(4)}`, 'Users\\Mario Rossi\\x', 'z-ai/glm-5 src/kernel/a.mjs', '', 'casa-pc ok',
];

test('la pulizia del server è quella del nucleo (stesso esito sui campioni)', () => {
  for (const c of CAMPIONI) assert.equal(ripulisciTestoSegnalazione(c, { nomi }), nucleo.ripulisciTestoComune(c, { nomi }), c);
  assert.equal(TIPI_DI_SEGNALAZIONE, nucleo.TIPI_DI_SEGNALAZIONE);
});

test('una sola sorgente: segnalazione-problema.mjs importa dal nucleo e non ridefinisce percorsi né email', () => {
  const s = readFileSync(new URL('../src/segnalazione-problema.mjs', import.meta.url), 'utf8');
  assert.match(s, /from '\.\/segnalazione-comune\.mjs'/u);
  assert.doesNotMatch(s, /const PERCORSI\s*=/u);
  assert.doesNotMatch(s, /const EMAIL\s*=/u);
});
