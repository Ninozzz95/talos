/*
 * Row 133 (22/12/2026): the trust file of a connector, hook or extension now holds the yes of EVERY project, so writing one more yes must
 * not lose the others: a damaged file is set aside, one that cannot be read is left alone and refused, two yeses at once both stay.
 * Temporary folders only.
 */
import assert from 'node:assert/strict';
import { mkdirSync, readdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';

import { consensiSalvati, consensoPer, salvaConsenso } from '../src/fiducia-per-progetto.mjs';
import { cartellaDiProva } from './aiuto/cartelle-di-prova.mjs';
import { rimuoviCartellaDiProva } from './aiuto/rimuovi-cartella-di-prova.mjs';

const consenso = (hash) => ({ hash, fidatoIl: '2026-12-22T10:00:00.000Z' });
function banco(t) {
  const base = realpathSync.native(cartellaDiProva('talos-fiducia-rovinata-'));
  t.after(() => rimuoviCartellaDiProva(base));
  const progetto = (nome) => { mkdirSync(join(base, nome), { recursive: true }); return join(base, nome); };
  const trust = join(base, 'trust');
  const file = join(trust, 'banco.json');
  const hashDi = async (cartella) => consensoPer(await consensiSalvati(file), cartella)?.hash;
  return { uno: progetto('uno'), due: progetto('due'), tre: progetto('tre'), trust, file, hashDi };
}
const occupato = (code) => () => Promise.reject(Object.assign(new Error('in use'), { code }));

test('FR-01: a truncated file is kept as .rotto- before the third yes is written', async (t) => {
  const { uno, due, tre, trust, file, hashDi } = banco(t);
  await salvaConsenso(file, consenso('a'), uno);
  await salvaConsenso(file, consenso('b'), due);
  const troncato = readFileSync(file, 'utf8').slice(0, -10);
  writeFileSync(file, troncato);
  await salvaConsenso(file, consenso('c'), tre);
  const accanto = readdirSync(trust).filter((n) => n.startsWith('banco.json.rotto-'));
  assert.equal(accanto.length, 1);
  assert.equal(readFileSync(join(trust, accanto[0]), 'utf8'), troncato);
  assert.equal(await hashDi(tre), 'c');
  assert.equal(await hashDi(uno), undefined, 'a damaged file is no yes: it is asked again');
});

test('FR-02: null bytes and a shape that is not ours are set aside too', async (t) => {
  for (const contenuto of ['\0\0\0\0', '', '[]', '{}', '{"hash":3}', '{"hash":"a","progetti":[]}']) {
    const { uno, trust, file, hashDi } = banco(t);
    mkdirSync(trust);
    writeFileSync(file, contenuto);
    await salvaConsenso(file, consenso('c'), uno);
    const accanto = readdirSync(trust).filter((n) => n.includes('.rotto-'));
    assert.equal(accanto.length, 1, JSON.stringify(contenuto));
    assert.equal(readFileSync(join(trust, accanto[0]), 'utf8'), contenuto);
    assert.equal(await hashDi(uno), 'c');
  }
});

test('FR-03: a file that cannot be read is refused with its own code and stays as it is, byte for byte', async (t) => {
  const { uno, due, trust, file, hashDi } = banco(t);
  await salvaConsenso(file, consenso('a'), uno);
  const prima = readFileSync(file);
  for (const code of ['EBUSY', 'EPERM', 'EACCES']) {
    await assert.rejects(salvaConsenso(file, consenso('b'), due, { readFileFn: occupato(code) }), { code: 'TRUST_FILE_UNAVAILABLE' });
    assert.deepEqual(readFileSync(file), prima);
  }
  assert.deepEqual(readdirSync(trust), ['banco.json']);
  await salvaConsenso(file, consenso('b'), due);
  assert.deepEqual([await hashDi(uno), await hashDi(due)], ['a', 'b'], 'a refusal does not stop the next yes');
});

test('FR-04: a file that cannot be replaced is refused with the same code and stays as it is', async (t) => {
  const { uno, due, file } = banco(t);
  await salvaConsenso(file, consenso('a'), uno);
  const prima = readFileSync(file);
  await assert.rejects(salvaConsenso(file, consenso('b'), due, { renameFn: occupato('EPERM'), attendiFn: async () => {} }), { code: 'TRUST_FILE_UNAVAILABLE' });
  assert.deepEqual(readFileSync(file), prima);
});

test('FR-05: two yeses at once in two projects both stay, and no temporary file is left', async (t) => {
  const { uno, due, tre, trust, file, hashDi } = banco(t);
  await Promise.all([salvaConsenso(file, consenso('a'), uno), salvaConsenso(file, consenso('b'), due), salvaConsenso(file, consenso('c'), tre)]);
  assert.deepEqual([await hashDi(uno), await hashDi(due), await hashDi(tre)], ['a', 'b', 'c']);
  assert.deepEqual(readdirSync(trust), ['banco.json']);
});

test('FR-06: the file of 0.2.9, one yes with no project, is healthy: it stays inside the new one', async (t) => {
  const { uno, trust, file, hashDi } = banco(t);
  mkdirSync(trust);
  writeFileSync(file, JSON.stringify({ schema: 'x', ...consenso('vecchio') }));
  await salvaConsenso(file, consenso('a'), uno);
  assert.deepEqual(readdirSync(trust), ['banco.json']);
  assert.equal((await consensiSalvati(file)).hash, 'vecchio');
  assert.equal(await hashDi(uno), 'a');
});

test('FR-07: for the reading a damaged or unreadable file is still no yes, never an error', async (t) => {
  const { trust, file } = banco(t);
  mkdirSync(trust);
  writeFileSync(file, '{"hash":');
  assert.deepEqual(await consensiSalvati(file), { progetti: {} });
  assert.deepEqual(await consensiSalvati(file, { readFileFn: occupato('EBUSY') }), { progetti: {} });
  assert.deepEqual(readdirSync(trust), ['banco.json'], 'a reading moves nothing');
});
