// Cure 6: the store refuses, at save time, a manifest whose schema or step
// («gradino») the v1 manifest schema would refuse. Nothing is written then.
import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtempSync, readdirSync, realpathSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { creaMagazzino } from '../src/evoluzione/magazzino.mjs';
import { GRADINI, SCHEMA_DEL_MANIFESTO, validaManifesto } from '../src/evoluzione/schema.mjs';
import { rimuoviCartellaDiProvaAttesa } from './aiuto/rimuovi-cartella-di-prova.mjs';
import { manifestoV1 } from './aiuto/manifesto-v1.mjs';
import { MESSAGGIO_CREAZIONE_VECCHIA } from '../src/evoluzione/schema.mjs';

const ID = 'crz_manif001';
function magazzino(t) {
  const dati = realpathSync(mkdtempSync(join(tmpdir(), 'talos-ev-mm-')));
  t.after(() => rimuoviCartellaDiProvaAttesa(dati));
  return { dati, m: creaMagazzino({ cartellaDati: dati }) };
}
const oggetti = (dati) => existsSync(join(dati, 'evoluzione', 'oggetti')) ? readdirSync(join(dati, 'evoluzione', 'oggetti')).length : 0;
const rifiutato = (e) => e?.codice === 'manifestoNonValido' && /gradino|schema/u.test(e.message);

test('EV-MM-01: a manifest with a step outside L0-L3 is refused at save and nothing is written', async (t) => {
  const { dati, m } = magazzino(t);
  for (const gradino of ['L9', 'l1', '', 3, null]) {
    await assert.rejects(async () => await m.aggiungiVersione(ID, { manifesto: manifestoV1({ id: ID, gradino }), documento: { a: 1 } }), rifiutato, String(gradino));
  }
  assert.equal(oggetti(dati), 0, 'no object written');
  assert.equal(m.storia(ID).voci.length, 0, 'no history line');
  // the same refusal the v1 schema gives
  assert.equal(validaManifesto({ schema: SCHEMA_DEL_MANIFESTO, gradino: 'L9' }).ok, false);
});

test('EV-MM-02: a manifest that names another schema is refused at save', async (t) => {
  const { dati, m } = magazzino(t);
  for (const schema of ['talos.evoluzione.creazione.v2', '', null, 1]) {
    await assert.rejects(async () => await m.aggiungiVersione(ID, { manifesto: manifestoV1({ id: ID, schema, gradino: 'L0' }) }), rifiutato, String(schema));
  }
  assert.equal(oggetti(dati), 0);
});

test('EV-MM-03: every valid step and the v1 schema still save', async (t) => {
  const { m } = magazzino(t);
  for (const [i, gradino] of GRADINI.entries()) {
    const v = await m.aggiungiVersione(ID, { manifesto: manifestoV1({ id: ID, schema: SCHEMA_DEL_MANIFESTO, gradino }), documento: { n: i } });
    assert.equal(v.versione, i + 1);
  }
  // a record without schema (an older version) is refused, fail closed, with the plain message
  await assert.rejects(async () => await m.aggiungiVersione(ID, { manifesto: { id: ID } }),
    (e) => e?.codice === 'creazioneVecchia' && e.message === MESSAGGIO_CREAZIONE_VECCHIA);
  assert.equal(m.storia(ID).voci.length, GRADINI.length, 'nothing written for the old record');
});
