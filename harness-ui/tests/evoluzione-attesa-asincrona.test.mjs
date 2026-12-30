// Review of 2244e8877, D3: waiting for the store lock held by another process must never freeze the event loop.
// A 50 ms interval keeps beating while a write waits; two concurrent writes of the same process never overlap; a nested
// write inside the same logical flow re-enters at once (AsyncLocalStorage), a concurrent one does not.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { rimuoviCartellaDiProva } from './aiuto/rimuovi-cartella-di-prova.mjs';

import { creaMagazzino } from '../src/evoluzione/magazzino.mjs';
import { creaRegistro, esclusivaFraProcessi } from '../src/evoluzione/registro.mjs';
import { salvaV1 } from './aiuto/manifesto-v1.mjs';

const AIUTO = fileURLToPath(new URL('./aiuto/tieni-lock-quota.mjs', import.meta.url));
const dorme = (ms) => new Promise((ok) => setTimeout(ok, ms));

// One cleanup per test: the lock holders end (and their exit is awaited) before the folder goes, or Windows refuses to delete it.
const figli = new WeakMap();
function cartella(t) {
  const dati = mkdtempSync(join(tmpdir(), 'ev-attesa-'));
  figli.set(t, []);
  t.after(async () => {
    for (const figlio of figli.get(t)) {
      if (figlio.exitCode === null && figlio.signalCode === null) {
        const uscito = new Promise((ok) => figlio.once('exit', ok));
        figlio.kill();
        await uscito;
      }
    }
    rimuoviCartellaDiProva(dati);
  });
  return dati;
}

async function tieniLock(t, dati, ms) {
  const figlio = spawn(process.execPath, [AIUTO, join(dati, 'evoluzione'), String(ms)], { stdio: ['ignore', 'pipe', 'inherit'] });
  figli.get(t).push(figlio);
  await new Promise((ok, ko) => { figlio.stdout.once('data', ok); figlio.once('error', ko); });
  return figlio;
}

async function misuraIlBattito(scrivi) {
  let ultimo = performance.now(), buco = 0, battiti = 0;
  const battito = setInterval(() => { const ora = performance.now(); buco = Math.max(buco, ora - ultimo); ultimo = ora; battiti++; }, 50);
  const inizio = performance.now();
  try {
    const esito = await scrivi();
    buco = Math.max(buco, performance.now() - ultimo); // the last stretch counts too: a frozen loop beats 0 times
    return { esito, durata: performance.now() - inizio, buco, battiti };
  } finally { clearInterval(battito); }
}

// The largest gap alone misses a loop frozen in slices: blocks of 250-500 ms with a breath between them stay under half of the wait.
// Free loop: one beat every 50-62 ms, 24-28 in 1500 ms. Slices of 250 ms: at most one beat each, 6. The floor is one beat every 150 ms.
function cicloLibero({ durata, buco, battiti }) {
  assert.ok(buco < durata / 2, `largest event loop gap ${Math.round(buco)} ms of ${Math.round(durata)}, beats ${battiti}`);
  assert.ok(battiti >= durata / 150, `beats while waiting: ${battiti} in ${Math.round(durata)} ms, at least ${Math.ceil(durata / 150)}`);
}

test('EV-AA-01 (D3) a store write waiting for a lock held by another process keeps the event loop beating', async (t) => {
  const dati = cartella(t);
  const m = creaMagazzino({ cartellaDati: dati, limiteByte: () => 1e9 });
  await tieniLock(t, dati, 1500);
  const { esito, durata, buco, battiti } = await misuraIlBattito(() => m.metti('ciao'));
  assert.match(esito, /^sha256:[a-f0-9]{64}$/u);
  assert.ok(durata >= 1000, `the write waited for the other process (${Math.round(durata)} ms)`);
  // A frozen loop makes the gap as long as the whole wait and beats 0 times; here the gap is about 60 ms and the beats about 28.
  cicloLibero({ durata, buco, battiti });
  assert.equal(m.prendi(esito).toString('utf8'), 'ciao');
});

test('EV-AA-02 (D3) a ledger append waiting for the same lock keeps the event loop beating too', async (t) => {
  const dati = cartella(t);
  const registro = creaRegistro({ cartellaDati: dati });
  await tieniLock(t, dati, 1500);
  const { esito, durata, buco, battiti } = await misuraIlBattito(() => registro.aggiungi({ tipo: 'prova' }));
  assert.equal(esito.evento.tipo, 'prova');
  assert.ok(durata >= 1000, `the append waited (${Math.round(durata)} ms)`);
  cicloLibero({ durata, buco, battiti });
  assert.deepEqual(registro.verifica(), { ok: true, righe: 1, rotte: [], troncata: false });
});

test('EV-AA-03 (D3) the patience is still a cap: a lock held past it ends in a busy error, without freezing', async (t) => {
  const dati = cartella(t);
  const m = creaMagazzino({ cartellaDati: dati, limiteByte: () => 1e9, attesaLockMs: 1200 });
  await tieniLock(t, dati, 4000);
  const { esito, durata, buco, battiti } = await misuraIlBattito(() => m.metti('ciao').then(() => 'scritto', (e) => e));
  assert.match(String(esito?.message), /locked|busy/iu);
  assert.ok(durata >= 1100 && durata < 3500, `gave up after ${Math.round(durata)} ms`); // without the cap it would wait for the 4000 of the lock
  cicloLibero({ durata, buco, battiti });
});

test('EV-AA-04 (D3) two concurrent writes of the same process never overlap; a nested one in the same flow re-enters', async (t) => {
  const dati = join(cartella(t), 'evoluzione');
  const dentro = [];
  let insieme = 0, massimo = 0;
  const lavoro = (nome) => esclusivaFraProcessi(dati, 5000, async () => {
    insieme++; massimo = Math.max(massimo, insieme); dentro.push(`${nome}+`);
    await dorme(150);
    // Same logical flow: re-enters at once instead of waiting for itself until the patience ends.
    const annidato = await esclusivaFraProcessi(dati, 300, async () => { await dorme(10); return `${nome}-annidato`; });
    await dorme(150);
    dentro.push(`${nome}-`); insieme--;
    return annidato;
  });
  const esiti = await Promise.all([lavoro('a'), lavoro('b'), lavoro('c')]);
  assert.deepEqual(esiti, ['a-annidato', 'b-annidato', 'c-annidato']);
  assert.equal(massimo, 1, `bodies inside the lock at once: ${massimo} (${dentro.join(' ')})`);
});

test('EV-AA-05 (review of 82ad21e74, R2) a timer born inside the lock does not re-enter after the release while another flow holds it', async (t) => {
  const dati = join(cartella(t), 'evoluzione');
  let insieme = 0, massimo = 0;
  const corpo = async (nome, ms) => { insieme++; massimo = Math.max(massimo, insieme); await dorme(ms); insieme--; return nome; };
  let fuga;
  // The timer inherits the AsyncLocalStorage context of the first body, but fires 60 ms after that body has let go.
  await esclusivaFraProcessi(dati, 5000, async () => {
    fuga = new Promise((ok) => { setTimeout(() => ok(esclusivaFraProcessi(dati, 5000, () => corpo('fuga', 50))), 60); });
  });
  const altro = esclusivaFraProcessi(dati, 5000, () => corpo('altro', 250));
  assert.deepEqual(await Promise.all([fuga, altro]), ['fuga', 'altro']);
  assert.equal(massimo, 1, `bodies inside the lock at once: ${massimo}`);
});

test('EV-AA-06 (review of 82ad21e74, R4) a ledger line that fails inside the quarantine fails the quarantine, and no ledger line follows it', async (t) => {
  const dati = cartella(t);
  const reale = creaRegistro({ cartellaDati: dati });
  const registro = { ...reale, async aggiungi(evento, foto) {
    if (evento?.tipo === 'creazione.quarantena') throw Object.assign(new Error('ledger refused the quarantine line'), { code: 'PROVA_REGISTRO' });
    return reale.aggiungi(evento, foto);
  } };
  const m = creaMagazzino({ cartellaDati: dati, registro, limiteByte: () => 1e9 });
  const id = 'crz_attesa06';
  for (const n of [1, 2]) await salvaV1(m, id, { manifesto: { nome: `Page ${n}`, descrizione: 'Note '.repeat(20) }, documento: { n } });
  await m.segnaBuona(id, 1);
  await m.segnaAttiva(id, 2);
  const righePrima = reale.leggi().righe.length;
  await assert.rejects(m.quarantena(id, 2, 'prova'), (e) => e.code === 'PROVA_REGISTRO');
  await dorme(100); // a detached ledger write or restore would land here
  assert.equal(reale.leggi().righe.length, righePrima, 'no ledger line after the failed quarantine line');
  assert.ok(reale.verifica().ok);
});

// Counts the BEGIN IMMEDIATE attempts of this process (the lock holder is another process, so it is not counted).
async function tentativiConCaso(t, caso, ms) {
  const dati = cartella(t);
  const m = creaMagazzino({ cartellaDati: dati, limiteByte: () => 1e9 });
  await tieniLock(t, dati, ms);
  const exec = DatabaseSync.prototype.exec, random = Math.random;
  let tentativi = 0;
  DatabaseSync.prototype.exec = function (sql) { if (sql === 'BEGIN IMMEDIATE') tentativi++; return exec.call(this, sql); };
  Math.random = () => caso;
  try { await m.metti(`caso ${caso}`); } finally { DatabaseSync.prototype.exec = exec; Math.random = random; }
  return tentativi;
}

test('EV-AA-07 (review of 82ad21e74, M02) the retry waits a random 20-150 ms between attempts: no spinning, and the jitter is used', async (t) => {
  // A loaded computer can only lose attempts: up to three measures, one good one is enough. Without the jitter the two counts are always alike.
  let lenti = 0, veloci = 0;
  for (let giro = 0; giro < 3 && (lenti < 3 || veloci < 2 * lenti); giro++) {
    lenti = await tentativiConCaso(t, 1, 1200);   // 150 ms each: about 8 attempts
    veloci = await tentativiConCaso(t, 0, 1200);  // 20 ms each (timer granularity allowing): many more
  }
  assert.ok(lenti >= 3 && lenti <= 16, `attempts with the longest jitter: ${lenti}`);
  assert.ok(veloci >= 2 * lenti, `attempts with the shortest jitter (${veloci}) against the longest (${lenti})`);
});

test('EV-AA-08 (review of 82ad21e74, M07) an SQLite error that is not "busy" fails at once instead of waiting for the patience', async (t) => {
  const dati = cartella(t);
  mkdirSync(join(dati, 'evoluzione'), { recursive: true });
  writeFileSync(join(dati, 'evoluzione', 'quota.sqlite'), 'not a database '.repeat(300));
  const m = creaMagazzino({ cartellaDati: dati, limiteByte: () => 1e9, attesaLockMs: 4000 });
  const inizio = performance.now();
  const esito = await m.metti('ciao').then(() => 'scritto', (e) => e);
  const durata = performance.now() - inizio;
  assert.match(String(esito?.message), /not a database|malformed/iu);
  assert.ok(durata < 3000, `gave up after ${Math.round(durata)} ms, the patience was 4000 ms`);
});
