import assert from 'node:assert/strict';
import test from 'node:test';
import { copiaCondivisione } from '../src/copia-condivisione.mjs';

const eventi = [{ type: 'RunStarted', input: { consegna: 'Esempio riservatoSoloAllaProva' } }];

test('copia per la persona · riconosce anche un valore noto senza etichetta', async () => {
  const copia = await copiaCondivisione(eventi, {
    ambiente: {}, providerStore: { segretiInMemoria: () => ['riservatoSoloAllaProva'] },
  });
  assert.equal(copia.messaggi[0].testo, '[redacted]');
});

test('la copia si ferma se la lettura delle chiavi non riesce', async () => {
  for (const opzioni of [
    { providerStore: { segretiInMemoria: () => { throw new Error('dettagli privati'); } } },
    { riapriPortachiaviSegnalazione: async () => null },
  ]) {
    await assert.rejects(copiaCondivisione(eventi, { ambiente: {}, ...opzioni }), { code: 'PROVIDER_STORE_UNAVAILABLE' });
  }
});

test('copre il valore intero prima di oscurare i singoli frammenti riconoscibili', async () => {
  const chiave = 'prefissoProva-DB_PASSWORD=Esempio123456789';
  const copia = await copiaCondivisione([{ type: 'RunStarted', input: { consegna: chiave } }], {
    ambiente: {}, providerStore: { segretiInMemoria: () => [chiave] },
  });
  assert.equal(copia.messaggi[0].testo, '[redacted]');
});
