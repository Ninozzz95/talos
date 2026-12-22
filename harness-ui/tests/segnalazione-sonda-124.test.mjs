/*
 * Riga 86, cura 3, pezzo B: la SONDA 124. Le 124 forme della terza verifica avversaria (65 su 124 uscivano in chiaro col nascosto di
 *   serie) messe dentro la CONVERSAZIONE, in ogni modo in cui un ospite vecchio o nuovo la puo mandare: `estratto` come elenco o come
 *   spunta, `messaggi`, `sessionId` con una sessione che le contiene, `rivela`. Il corpo pubblico (anteprima, indirizzo decodificato,
 *   file) non deve portarne NESSUNA: atteso «0 su 124». Valori finti, spezzati nel sorgente (tests/aiuto/sonda-124-forme.mjs).
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { preparaSegnalazione } from '../src/segnalazione-comune.mjs';
import { preparaPerLaFinestra } from '../src/segnalazione-prepara.mjs';
import { FORME_124 } from './aiuto/sonda-124-forme.mjs';

const DIAGNOSTICA = { versione: '0.2.8', sistema: { piattaforma: 'windows', arch: 'x64' }, sessione: { fornitore: 'anthropic', modello: 'claude-opus' } };
const pubblico = (r) => [r.anteprima ?? '', r.url ? decodeURIComponent(r.url) : '', r.url ?? '', r.file?.testo ?? '', r.titolo ?? ''].join('\n');
const usciti = (testo, sent) => sent.filter((x) => x && testo.includes(x));

test('SEGN-S124-00 la sonda e intera: 124 forme, 122 con sentinelle, ognuna presente nel proprio testo', () => {
  assert.equal(FORME_124.length, 124);
  assert.equal(new Set(FORME_124.map((c) => c.id)).size, 124);
  assert.equal(FORME_124.filter((c) => c.sent.length).length, 122);
  for (const c of FORME_124) for (const s of c.sent) assert.ok(c.testo.includes(s) || /​|🔑/u.test(c.testo), c.id);
});

test('SEGN-S124-01 nucleo: le 124 forme nella conversazione (estratto come elenco, rivela) ⇒ 0 su 124 nel corpo pubblico', () => {
  const fuori = [];
  for (const c of FORME_124) {
    const estratto = [{ ruolo: 'user', testo: c.testo }, { ruolo: 'assistant', testo: `ok: ${c.testo}` }];
    const r = preparaSegnalazione({ prodotto: 'desktop', tipo: 'bug', titolo: 'The chat froze', descrizione: 'It stopped.',
      diagnostica: DIAGNOSTICA, estratto, rivela: [1, 2, 3], messaggi: estratto, adesso: new Date(0) });
    assert.equal(r.stato, 'pronta', c.id);
    if (usciti(pubblico(r), c.sent).length) fuori.push(c.id);
  }
  assert.deepEqual(fuori, [], `forme in chiaro nel corpo pubblico ${fuori.length} su 124`);
});

test('SEGN-S124-02 rotta: le 124 forme in messaggi, estratto e sessione ⇒ la sessione non si legge e 0 su 124 escono', () => {
  let letture = 0;
  const fuori = [];
  for (const c of FORME_124) {
    const leggiSessione = () => { letture += 1; return { eventi: [{ tipo: 'messaggio', ruolo: 'user', testo: c.testo }] }; };
    for (const estratto of [true, [{ ruolo: 'user', testo: c.testo }]]) {
      const r = preparaPerLaFinestra({ tipo: 'bug', titolo: 'The chat froze', descrizione: 'It stopped.', diagnostica: DIAGNOSTICA,
        estratto, sessionId: 'S1', messaggi: [{ ruolo: 'user', testo: c.testo }], rivela: [1] }, { leggiSessione, codiciNoti: [] });
      assert.equal(r.stato, 'pronta', c.id);
      if (usciti(pubblico(r), c.sent).length || usciti(JSON.stringify(r), c.sent).length) fuori.push(c.id);
    }
  }
  assert.equal(letture, 0);
  assert.deepEqual(fuori, [], `forme in chiaro nella risposta ${fuori.length} su 124`);
});
