/*
 * Riga 86, lotto N0: la finestra del PC prende dal NUCLEO COMUNE (`src/segnalazione-comune.mjs`) indirizzo, modello, tetto, etichette e
 *   l accorciamento; prima di aprire ricontrolla l indirizzo. Ciò che la persona vede non cambia (le prove di oggi restano verdi).
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  INDIRIZZO_NUOVA_SEGNALAZIONE, MODELLO_GITHUB, TETTO_INDIRIZZO, ETICHETTE_DEL_TIPO, TIPI, indirizzoSegnalazione, apriSeAmmesso,
} from '../../src/components/segnala-problema.js';
import * as nucleo from '../../../src/segnalazione-comune.mjs';

test('costanti dal nucleo', () => {
  assert.equal(INDIRIZZO_NUOVA_SEGNALAZIONE, nucleo.INDIRIZZO_NUOVA_SEGNALAZIONE);
  assert.equal(MODELLO_GITHUB, nucleo.modelloDelProdotto('desktop'));
  assert.equal(TETTO_INDIRIZZO, nucleo.TETTO_INDIRIZZO);
  assert.equal(ETICHETTE_DEL_TIPO, nucleo.ETICHETTE_DEL_TIPO);
  assert.equal(TIPI, nucleo.TIPI_DI_SEGNALAZIONE);
  const s = readFileSync(new URL('../../src/components/segnala-problema.js', import.meta.url), 'utf8');
  assert.match(s, /from '\.\.\/\.\.\/\.\.\/src\/segnalazione-comune\.mjs'/u);
});

test('l accorciamento è quello del nucleo, e l indirizzo è sempre ammesso', () => {
  for (const [descrizione, diagnostica, tetto] of [['breve', 'diag', 6000], ['x'.repeat(9000), 'd'.repeat(800), 6000], ['y'.repeat(700), 'e'.repeat(5000), 6000], ['z'.repeat(50), null, 300]]) {
    const r = indirizzoSegnalazione({ tipo: 'idea', titolo: 'T', descrizione, diagnostica, tetto });
    const n = nucleo.indirizzoAccorciato({ prodotto: 'desktop', title: '[Idea] T', descrizione, diagnostica, tetto });
    assert.deepEqual(r, { url: n.url, tagliata: n.tagliata, diagnosticaFuori: n.diagnosticaFuori });
    assert.equal(nucleo.indirizzoAmmesso(r.url), true);
  }
});

test('prima di aprire la finestra ricontrolla l indirizzo: uno estraneo non si apre', () => {
  const aperti = [];
  const apri = (u) => aperti.push(u);
  assert.equal(apriSeAmmesso('https://evil.example/?template=desktop.yml', apri), false);
  assert.equal(apriSeAmmesso('https://github.com/other/talos/issues/new?template=desktop.yml', apri), false);
  const buono = indirizzoSegnalazione({ tipo: 'bug', titolo: 'x' }).url;
  assert.equal(apriSeAmmesso(buono, apri), true);
  assert.deepEqual(aperti, [buono]);
});
