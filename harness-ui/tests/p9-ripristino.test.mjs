import assert from 'node:assert/strict';
import fs from 'node:fs';
import { syncBuiltinESMExports } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { leggiRegistro, leggiRegistroAStream } from '../src/session-store.mjs';
import { rimuoviCartellaDiProva } from './aiuto/rimuovi-cartella-di-prova.mjs';

function diario(t, testo) {
  const cartellaStore = fs.mkdtempSync(join(tmpdir(), 'talos-p9-ripristino-'));
  t.after(() => rimuoviCartellaDiProva(cartellaStore));
  const file = join(cartellaStore, 'uno.jsonl');
  fs.writeFileSync(file, testo);
  return { file, opzioni: { cartellaStore, sessionId: 'uno' } };
}

// Conta le aperture di questo solo file, con I/O reale. Ripristina i binding ESM anche in caso di errore.
function contaAperture(t, file) {
  const aperture = [];
  for (const nome of ['openSync', 'createReadStream']) {
    const originale = fs[nome];
    t.mock.method(fs, nome, (percorso, ...args) => {
      if (percorso === file) aperture.push(nome);
      return originale(percorso, ...args);
    });
  }
  osservaIlFile(t, file, () => aperture.push('open'));
  syncBuiltinESMExports();
  t.after(() => { t.mock.restoreAll(); syncBuiltinESMExports(); });
  return aperture;
}

// The asynchronous opening of this one file: `quando` sees the real handle. The store asks `fs.promises` at every call, so nothing else to sync.
function osservaIlFile(t, file, quando) {
  const originale = fs.promises.open;
  t.mock.method(fs.promises, 'open', async (percorso, ...args) => {
    const fh = await originale(percorso, ...args);
    if (percorso === file) quando(fh);
    return fh;
  });
  t.after(() => t.mock.restoreAll());
}

test('P9 · una sola apertura fino a un blocco, anche con una riga di esattamente 64 KiB', async t => {
  const testo = JSON.stringify('a'.repeat(65533)) + '\n';
  const { file, opzioni } = diario(t, testo);
  const aperture = contaAperture(t, file);
  assert.deepEqual(await leggiRegistro(opzioni), [JSON.parse(testo)]);
  assert.deepEqual(aperture, ['open'], 'one opening, and never a synchronous one');
});

test('P9 · oltre il limite resta lo stream con arresto anticipato', async t => {
  const { file, opzioni } = diario(t, '1\n' + JSON.stringify('a'.repeat(65530)) + '\n2\n');
  const aperture = contaAperture(t, file);
  const esito = await leggiRegistroAStream({ ...opzioni, perRiga: () => false });
  assert.equal(esito.interrotta, true);
  assert.equal(esito.record, 1);
  assert.ok(aperture.includes('createReadStream'));
});

test('P9 · byte, indici, CRLF e caratteri multibyte coincidono con lo stream a frammenti', async t => {
  const testo = '\r\n"città 🐈\u2028qui"\r\n{"n":1}\n';
  const { opzioni } = diario(t, testo);
  async function acquisisci(deps) {
    const righe = [];
    const esito = await leggiRegistroAStream({ ...opzioni, perRiga: (r, info) => righe.push([r, info]) }, deps);
    return { esito, righe };
  }
  let aperto = false;
  const riferimento = await acquisisci({ createReadStreamFn(path, opts) {
    aperto = true;
    return fs.createReadStream(path, { ...opts, highWaterMark: 1 });
  } });
  assert.ok(aperto);
  assert.equal(riferimento.righe.length, 2);
  assert.deepEqual(await acquisisci(), riferimento);
});

test('P9 · l’append durante il replay resta fuori dalla fotografia e la fermata è immediata', async t => {
  const { file, opzioni } = diario(t, '1\n2\n');
  const esito = await leggiRegistroAStream({ ...opzioni, perRiga(r) {
    fs.appendFileSync(file, '3\n');
    assert.equal(r, 1);
    return false;
  } });
  assert.deepEqual(esito, { record: 1, byte: 4, interrotta: true, riparazione: null });
  assert.deepEqual(await leggiRegistro(opzioni), [1, 2, 3]);
});

test('P9 · un errore del consumatore lascia intatta la coda spezzata fino alla lettura successiva', async t => {
  const { file, opzioni } = diario(t, '1\n{"n":');
  const errore = new Error('prova');
  await assert.rejects(leggiRegistroAStream({ ...opzioni, perRiga() { throw errore; } }), e => e === errore);
  assert.equal(fs.readFileSync(file, 'utf8'), '1\n{"n":');
  assert.deepEqual(await leggiRegistro(opzioni), [1]);
  assert.equal(fs.readFileSync(file, 'utf8'), '1\n');
});

test('P9 · una lettura corta prosegue dal byte giusto senza includere i byte aggiunti dopo lo stat', async t => {
  const { file, opzioni } = diario(t, '"è"\n2\n');
  const posizioni = [];
  osservaIlFile(t, file, (fh) => {
    const originale = fh.read.bind(fh);
    fh.read = (buffer, inizio, quanti, posizione) => {
      posizioni.push(posizione);
      if (posizione === 0) fs.appendFileSync(file, '3\n');
      return originale(buffer, inizio, Math.min(2, quanti), posizione);
    };
  });
  assert.deepEqual(await leggiRegistro(opzioni), ['è', 2]);
  assert.deepEqual(posizioni, [0, 2, 4, 6]);
  assert.equal(fs.readFileSync(file, 'utf8'), '"è"\n2\n3\n');
});

test('P9 · alla fine anticipata del file chiude il descrittore e non ripara una fotografia incompleta', async t => {
  const { file, opzioni } = diario(t, '1\n2\n');
  let aperto; let aperture = 0;
  osservaIlFile(t, file, (fh) => { aperture += 1; aperto = fh; fh.read = async (buffer) => ({ bytesRead: 0, buffer }); });
  await assert.rejects(leggiRegistro(opzioni), { code: 'SESSION_STORE_READ_FAILED' });
  assert.equal(aperto?.fd, -1, 'the handle is closed');
  assert.equal(aperture, 2, 'read again once, never more');
  assert.equal(fs.readFileSync(file, 'utf8'), '1\n2\n');
});

test('P9 · a journal shortened between its size and the read is read again, and nothing is repaired', async t => {
  const { file, opzioni } = diario(t, '1\n2\n3\n');
  let aperture = 0;
  osservaIlFile(t, file, () => { aperture += 1; if (aperture === 1) fs.writeFileSync(file, '9\n'); });
  const righe = [];
  const esito = await leggiRegistroAStream({ ...opzioni, perRiga: (r) => righe.push(r) });
  assert.deepEqual(righe, [9], 'only the records of the new file, each one once');
  assert.deepEqual(esito, { record: 1, byte: 2, interrotta: false, riparazione: null });
  assert.equal(aperture, 2);
  assert.equal(fs.readFileSync(file, 'utf8'), '9\n');
});
