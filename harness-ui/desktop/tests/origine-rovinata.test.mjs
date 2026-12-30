/*
 * Riga 121 (22/12/2026): il file dell'origine rovinato non impedisce più l'avvio. Si mette da parte e vale l'ultima porta del registro,
 * così le preferenze restano quelle; un file che non si legge non si sposta e non si riscrive.
 */
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';

import { mettiDaParte } from '../../src/file-rotto.mjs';
import { rendiNonLeggibile, rendiNonSpostabile } from '../../tests/aiuto/file-non-leggibile.mjs';
import { scegliPortaPersistente } from '../runtime.mjs';

const VECCHIA = 49502;
function banco(t) {
  const dir = mkdtempSync(join(tmpdir(), 'talos-origine-rovinata-'));
  t.after(() => rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 }));
  const file = join(dir, 'desktop-origin.json');
  writeFileSync(join(dir, 'registro.log'), `2026-12-21T10:00:00.000Z Servizio locale avviato: pid 123, porta ${VECCHIA}, generazione 1.\n`);
  const righe = [];
  const tentate = [];
  return { dir, file, righe, tentate, daParte: () => readdirSync(dir).filter((n) => n.startsWith('desktop-origin.json.rotto-')),
    scegli: () => scegliPortaPersistente(file, { tentaLegameFn: async (p) => { tentate.push(p); }, registro: (r) => righe.push(r) }) };
}

for (const [caso, testo] of [['null bytes', '\0'.repeat(30)], ['truncated JSON', '{"version":1,"po'], ['empty', ''], ['a port out of range', '{"version":1,"port":80}'], ['null', 'null'], ['over 256 bytes', ' '.repeat(300)]]) {
  test(`ORIGINE-01: ${caso}: kept aside, the last port of the log comes back`, async (t) => {
    const b = banco(t);
    writeFileSync(b.file, testo);
    assert.equal(await b.scegli(), VECCHIA);
    assert.deepEqual(JSON.parse(readFileSync(b.file, 'utf8')), { version: 1, port: VECCHIA });
    assert.equal(b.daParte().length, 1);
    assert.equal(readFileSync(join(b.dir, b.daParte()[0]), 'utf8'), testo);
    assert.equal(b.righe.length, 1);
    assert.ok(b.righe[0].includes(b.daParte()[0]), b.righe[0]);
    assert.equal(await b.scegli(), VECCHIA);
    assert.equal(b.daParte().length, 1, 'a healed file is not moved again');
  });
}

test('ORIGINE-02: a folder or a link in its place is moved as it is, never followed', async (t) => {
  const b = banco(t);
  mkdirSync(b.file);
  writeFileSync(join(b.file, 'dentro.txt'), 'resta');
  assert.equal(await b.scegli(), VECCHIA);
  assert.equal(readFileSync(join(b.dir, b.daParte()[0], 'dentro.txt'), 'utf8'), 'resta');

  const c = banco(t);
  const altrove = join(c.dir, 'altrove');
  mkdirSync(altrove);
  writeFileSync(join(altrove, 'dentro.txt'), 'resta');
  symlinkSync(altrove, c.file, 'junction');
  assert.equal(await c.scegli(), VECCHIA);
  assert.equal(readFileSync(join(altrove, 'dentro.txt'), 'utf8'), 'resta');
  assert.equal(c.daParte().length, 1);
});

test('ORIGINE-03: a file that cannot be read is neither moved nor rewritten; readable again, its port is back', async (t) => {
  const b = banco(t);
  const testo = JSON.stringify({ version: 1, port: 49600 });
  writeFileSync(b.file, testo);
  const ridai = rendiNonLeggibile(b.file);
  try { await assert.rejects(b.scegli(), /origine/u); } finally { ridai(); }
  assert.deepEqual([b.tentate, b.daParte()], [[], []]);
  assert.equal(readFileSync(b.file, 'utf8'), testo);
  assert.equal(await b.scegli(), 49600);
});

test('ORIGINE-04: a damaged file that cannot be moved is not rewritten', async (t) => {
  const b = banco(t);
  writeFileSync(b.file, '{');
  const ridai = rendiNonSpostabile(b.file);
  try { await assert.rejects(b.scegli(), (e) => ['EPERM', 'EACCES', 'EBUSY'].includes(e.code)); } finally { ridai(); }
  assert.deepEqual(b.tentate, [], 'the start stops before choosing a port');
  assert.equal(readFileSync(b.file, 'utf8'), '{');
});

/* Il guscio non può importare da `src` (sta fuori dal suo pacchetto) e ne ha una copia: stesso nome, stessa regola. */
test('ORIGINE-05: the shell names the kept file as the server does, and never overwrites one', async (t) => {
  const b = banco(t);
  const vero = Date.now;
  t.after(() => { Date.now = vero; });
  const adesso = vero();
  Date.now = () => adesso;
  writeFileSync(b.file, '1');
  await b.scegli();
  writeFileSync(b.file, '2');
  await b.scegli();
  const delServer = join(b.dir, 'server');
  mkdirSync(delServer);
  const gemello = join(delServer, 'desktop-origin.json');
  for (const testo of ['1', '2']) { writeFileSync(gemello, testo); mettiDaParte(gemello); }
  assert.equal(existsSync(gemello), false);
  assert.deepEqual(b.daParte(), readdirSync(delServer));
  assert.deepEqual(b.daParte().map((n) => readFileSync(join(b.dir, n), 'utf8')), ['1', '2']);
});

test('ORIGINE-06: damaged origin and a log that cannot be read: the start stops, nothing moves, and the next start finds the old port', async (t) => {
  const b = banco(t);
  writeFileSync(b.file, '{');
  const ridai = rendiNonLeggibile(join(b.dir, 'registro.log'));
  try { await assert.rejects(b.scegli(), /[Rr]egistro/u); } finally { ridai(); }
  assert.deepEqual([b.tentate, b.daParte(), b.righe], [[], [], []]);
  assert.equal(readFileSync(b.file, 'utf8'), '{', 'still there: the next start knows it was damaged');
  assert.equal(await b.scegli(), VECCHIA);
  assert.equal(b.daParte().length, 1);
});

test('ORIGINE-07: an older log that cannot be read does not stop the start when the current one has the port', async (t) => {
  const b = banco(t);
  writeFileSync(b.file, '{');
  writeFileSync(join(b.dir, 'registro.log.precedente'), 'x');
  const ridai = rendiNonLeggibile(join(b.dir, 'registro.log.precedente'));
  try { assert.equal(await b.scegli(), VECCHIA); } finally { ridai(); }
});
