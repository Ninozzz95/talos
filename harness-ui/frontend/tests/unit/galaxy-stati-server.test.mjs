/*
 * Galaxy V2, lotto 9: la funzione del lotto 1 ha UNA fonte (`harness-ui/src/galaxy-stati.mjs`). Qui si prova che:
 * - `stati.ts` (la finestra) riesporta proprio quella, non una copia;
 * - la classe che il server calcola per una riga (`classeDellaRiga`) è quella di `statoSessione` della Bacheca (session-item.js), su tutte le
 *   combinazioni delle bandierine che la decidono; quindi la mappa e `conversation_search` dicono lo stesso stato.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import * as fonte from '../../../src/galaxy-stati.mjs';
import * as stati from '../../src/features/galaxy/stati.ts';
import { statoSessione } from '../../src/components/session-item.js';

test('GALAXY-L9-F01 stati.ts riesporta la fonte del server: stesse funzioni e stessa tabella, non copie', () => {
  for (const k of ['DA_BOARD', 'SILENZIO_MS', 'STATO_DI_RIPIEGO', 'statoDaChiave', 'motivoDa']) assert.equal(stati[k], fonte[k], k);
});

test('GALAXY-L9-F02 la classe del server è quella della Bacheca su ogni combinazione delle bandierine', () => {
  const VALORI = {
    inAttesaApprovazione: [undefined, true], inAttesaDomanda: [undefined, true], inAttesaPiano: [undefined, true], inAttesaRichiestaMcp: [undefined, true], inAttesaDiscendente: [undefined, true],
    interrotta: [false, true], conclusa: [false, true], discendentiAlLavoro: [0, 2], primoMessaggioAtteso: [false, true],
    ultimoEsito: [null, 'successo', 'errore'], motivoChiusura: [null, 'fermata', 'in-pausa', 'errore'],
  };
  const chiavi = Object.keys(VALORI); let n = 0;
  const giro = (i, r) => {
    if (i === chiavi.length) { n += 1; assert.equal(fonte.classeDellaRiga(r), statoSessione({ sessionId: 'x', ...r }).classe, JSON.stringify(r)); return; }
    for (const v of VALORI[chiavi[i]]) giro(i + 1, { ...r, [chiavi[i]]: v });
  };
  giro(0, {});
  assert.ok(n >= 3000, `${n} combinazioni`);
});
