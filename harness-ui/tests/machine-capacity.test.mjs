import assert from 'node:assert/strict';
import test from 'node:test';

import { MACHINE_CAPACITY_SCHEMA, misuraCapacitaMacchina } from '../src/machine-capacity.mjs';

const statfs = (stats) => async () => stats;

test('MODEL-LAB-CAPACITY-01 calcola RAM e storage con le API iniettate', async () => {
  const result = await misuraCapacitaMacchina({
    totalmemFn: () => 16_000,
    freememFn: () => 4_000,
    statfsFn: statfs({ bsize: 100n, bavail: 90n, blocks: 200n }),
    platformFn: () => 'win32',
    archFn: () => 'x64',
    reserveBytes: 1_000,
    commitFn: () => 3_000,
  });
  assert.equal(result.schema, MACHINE_CAPACITY_SCHEMA);
  assert.deepEqual(result.memory, { totalBytes: 16_000, freeBytes: 4_000, commitAvailableBytes: 3_000 });
  assert.deepEqual(result.storage, { totalBytes: 20_000, availableBytes: 9_000, reserveBytes: 1_000, allocatableBytes: 8_000 });
  assert.deepEqual(result.runtime, { status: 'unconfigured', reason: 'Local desktop runtime not chosen' });
});

test('MODEL-LAB-CAPACITY-RESERVE-01 non produce storage allocabile negativo', async () => {
  const result = await misuraCapacitaMacchina({
    totalmemFn: () => 2_000,
    freememFn: () => 1_000,
    statfsFn: statfs({ bsize: 1n, bavail: 10n, blocks: 20n }),
    reserveBytes: 100,
  });
  assert.equal(result.storage.allocatableBytes, 0);
});

test('MODEL-LAB-CAPACITY-ERROR-01 espone un errore controllato se statfs fallisce', async () => {
  await assert.rejects(
    misuraCapacitaMacchina({ statfsFn: async () => { throw new Error('permesso negato'); } }),
    (error) => error.code === 'MACHINE_CAPACITY_UNAVAILABLE',
  );
});

test('R58-4b the measure carries the commit still available (Windows), and a commit that cannot be read is null, never an error', async () => {
  const base = { totalmemFn: () => 16_000, freememFn: () => 4_000, statfsFn: statfs({ bsize: 1n, bavail: 10n, blocks: 20n }), platformFn: () => 'win32' };
  assert.equal((await misuraCapacitaMacchina({ ...base, commitFn: () => 2_500 })).memory.commitAvailableBytes, 2_500);
  assert.equal((await misuraCapacitaMacchina({ ...base, commitFn: async () => { throw new Error('no powershell'); } })).memory.commitAvailableBytes, null);
  assert.equal((await misuraCapacitaMacchina({ ...base, commitFn: () => -1 })).memory.commitAvailableBytes, null);
});

test('R58-4c the Windows reader asks PowerShell in the background at most once a minute and never makes the measure wait', async () => {
  const { creaLettoreImpegnoWindows } = await import('../src/machine-capacity.mjs');
  const chiamate = []; let adesso = 0; let rispondi;
  const execFileFn = (cmd, args, opzioni, cb) => { chiamate.push({ cmd, args, opzioni }); rispondi = cb; return null; };
  const leggi = creaLettoreImpegnoWindows({ execFileFn, adessoMs: () => adesso });
  assert.equal(leggi(), null, 'the first measure does not wait for PowerShell');
  assert.equal(leggi(), null);
  assert.equal(chiamate.length, 1, 'one reading at a time');
  assert.match(chiamate[0].args.join(' '), /FreeVirtualMemory/u);
  assert.equal(chiamate[0].opzioni.windowsHide, true);
  rispondi(null, '2048\r\n');
  assert.equal(leggi(), 2048 * 1024, 'kilobytes become bytes');
  adesso = 59_999; leggi(); assert.equal(chiamate.length, 1, 'not again within the minute');
  adesso = 60_000; leggi(); assert.equal(chiamate.length, 2);
  rispondi(new Error('timeout'), '');
  assert.equal(leggi(), null, 'a failed reading is not an old number passed off as new');
  adesso = 120_000; leggi(); assert.equal(chiamate.length, 3);
  rispondi(new Error('timeout'), '4096\r\n');
  assert.equal(leggi(), null, 'a reading that failed is null even when it printed a number');
});
