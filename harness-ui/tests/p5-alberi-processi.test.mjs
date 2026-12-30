import test from 'node:test';
import assert from 'node:assert/strict';
import { creaCampionatoreRisorse, pidDellAlbero, sommaAlbero, tabellaDaRighe } from '../src/risorse-processi.mjs';
import { pidDellAlbero as pidServer, porteLinuxPerRadice, porteWindowsPerRadice } from '../src/server-locali.mjs';

// Two nested roots, a separate one and a child born before its apparent parent.
const righe = [[10, 1, 1, 0, 100], [11, 10, 2, 0, 110], [12, 11, 3, 0, 120],
  [13, 10, 4, 0, 130], [14, 10, 5, 0, 90], [20, 1, 6, 0, 100]];
const radici = [10, 11, 20, 99, 10];
function proc(tick = 0, processi = righe) {
  const file = new Map(processi.map(([pid, padre, rss, , nato]) => [
    `/proc/${pid}/stat`, `${pid} (sh) S ${padre} 0 0 0 -1 0 0 0 0 0 ${tick} 0 0 0 20 0 1 0 ${nato} 0 ${rss} 0`,
  ]));
  file.set('/proc/net/tcp', 'header\n0: 0100007F:1F90 0 0A 0 0 0 0 0 88\n');
  return {
    readdirSync: p => p === '/proc' ? processi.map(([pid]) => String(pid)) : p === '/proc/12/fd' ? ['3'] : [],
    readFileSync: p => file.get(p) ?? '',
    readlinkSync: () => 'socket:[88]',
  };
}

// Count full table traversals, ignoring unrelated Maps in the sampler and test runner.
async function scansioni(leggi) {
  const iteratore = Map.prototype[Symbol.iterator];
  let n = 0;
  Map.prototype[Symbol.iterator] = function () {
    if (this.get(10)?.ppid === 1 && this.get(11)?.ppid === 10) n++;
    return iteratore.call(this);
  };
  try {
    const valore = await leggi();
    return { valore, n };
  } finally { Map.prototype[Symbol.iterator] = iteratore; }
}

test('P5-ALB una scansione per campione, condivisa da CPU, memoria e porte', async t => {
  let istante = 0;
  let dati = proc();
  const lettore = creaCampionatoreRisorse({ piattaforma: 'linux', core: 2, ora: () => istante,
    ...dati, readFileSync: p => dati.readFileSync(p) });
  t.after(() => lettore.chiudi());
  const misura = () => lettore.misura({ pid: radici });
  const { valore, n } = await scansioni(misura);
  assert.equal(n, 1);
  assert.deepEqual([...valore.perPid], [
    [10, { cpuPercento: null, memoriaByte: 10 * 4096, processi: 4, porte: [8080] }],
    [11, { cpuPercento: null, memoriaByte: 5 * 4096, processi: 2, porte: [8080] }],
    [20, { cpuPercento: null, memoriaByte: 6 * 4096, processi: 1, porte: [] }],
    [99, null],
  ]);
  istante = 1000;
  dati = proc(10);
  const dopo = await misura();
  assert.deepEqual([...dopo.perPid.values()].map(v => v?.cpuPercento), [20, 10, 5, undefined]);
  assert.equal((await scansioni(() => lettore.misura({ pid: [99] }))).n, 0);
});

test('P5-ALB le porte Windows e Linux condividono la scansione tra radici sovrapposte', async () => {
  const windows = () => porteWindowsPerRadice({ p: righe, l: [[8080, 12], [8080, 12], [3000, 14]] }, radici);
  for (const leggi of [windows, () => porteLinuxPerRadice(proc(), radici)]) {
    const { valore, n } = await scansioni(leggi);
    assert.equal(n, 1);
    assert.deepEqual([...valore], [[10, [8080]], [11, [8080]], [20, []], [99, null]]);
  }
});

test('P5-ALB ordine per livelli, cicli, PID riusati e radici assenti', () => {
  const tabella = tabellaDaRighe([...righe, [30, 31, 1, 2, 0], [31, 30, 3, 4, 1], [32, 32, 5, 6, 0]]);
  for (const visita of [pidDellAlbero, pidServer]) {
    assert.deepEqual([...visita(tabella, 10)], [10, 11, 13, 12]);
    assert.deepEqual([...visita(tabella, 30)], [30, 31]);
    assert.deepEqual([...visita(tabella, 32)], [32]);
  }
  assert.deepEqual(sommaAlbero(tabella, 30), { processi: 2, memoria: 4, cpu100ns: 6 });
  assert.equal(pidDellAlbero(tabella, 99), null);
  assert.equal(sommaAlbero(tabella, 99), null);
  assert.deepEqual(pidServer(tabella, 99), new Set());
});

test('P5-ALB un PID passa a un altro albero, le porte non leggibili restano ignote', async t => {
  let dati = proc();
  const lettore = creaCampionatoreRisorse({ piattaforma: 'linux', core: 1, ora: () => 0,
    ...dati, readFileSync: p => dati.readFileSync(p) });
  t.after(() => lettore.chiudi());
  const misura = async () => (await lettore.misura({ pid: [10, 20] })).perPid;
  assert.deepEqual((await misura()).get(10).porte, [8080]);
  dati = proc(0, righe.map(r => r[0] === 12 ? [12, 20, 3, 0, 200] : r));
  const spostati = await misura();
  assert.deepEqual(spostati.get(10).porte, []);
  assert.deepEqual(spostati.get(20).porte, [8080]);
  assert.equal(spostati.get(20).processi, 2);
  const leggi = dati.readFileSync;
  dati.readFileSync = p => {
    if (p.startsWith('/proc/net/')) throw new Error('EACCES');
    return leggi(p);
  };
  assert.equal((await misura()).get(20).porte, null);
  assert.throws(() => porteLinuxPerRadice(dati, radici), /not readable/);
});
