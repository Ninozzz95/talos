/*
 * Row 58 (owner 11/11/2026): a model download must not hang and must not start the file again. A real local HTTP server plays the CDN:
 * it stops sending halfway (connection left open) or ends the response early. The transfer reaches it through `fetchImpl`, the same
 * fetch the product uses, so the socket behaviour is the real one.
 */
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, stat } from 'node:fs/promises';
import { Writable } from 'node:stream';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { createLocalModelStore } from '../src/local-model-store.mjs';
import { createHfDirectTransfer } from '../src/hf-direct-transfer.mjs';
import { rimuoviCartellaDiProvaAttesa } from './aiuto/rimuovi-cartella-di-prova.mjs';

const dati = Buffer.alloc(256 * 1024, 7); dati.write('GGUF');
const sha = createHash('sha256').update(dati).digest('hex');
const meta = dati.length / 2;
const manifest = () => ({ id: 'org-model', repo: 'org/model', revision: 'a'.repeat(40), files: [{ path: 'model.gguf', bytes: dati.length, sha256: sha }], bytes: dati.length, sha256: sha, license: 'apache-2.0', path: 'org-model', state: 'incomplete', updatedAt: new Date().toISOString() });

/** `comportamento(n, inizio)` for the n-th request: 'blocca' (half, then silence), 'corta' (half, then a clean end), 'muto' (not even
 * the headers), 'rotto' (half, then the connection drops), 'lento' (the whole file in 8 pieces, one every 100 ms), 'lungo' (the file
 * plus 10 bytes it does not have), 'storto' (a 206 whose Content-Range starts at 0, not where it was asked), 'tutto' (the rest). */
async function prepara(t, comportamento, opzioni, ritardoHubMs = 0, porta = 0) {
  const richieste = [];
  const server = createServer((req, res) => {
    const inizio = Number(/bytes=(\d+)-/u.exec(req.headers.range ?? '')?.[1] ?? 0);
    richieste.push(req.headers.range ?? null);
    const modo = comportamento(richieste.length, inizio);
    if (modo === 'tutto') { res.writeHead(inizio ? 206 : 200, { 'content-length': dati.length - inizio, ...(inizio ? { 'content-range': `bytes ${inizio}-${dati.length - 1}/${dati.length}` } : {}) }); res.end(dati.subarray(inizio)); return; }
    if (modo === 'storto') { res.writeHead(206, { 'content-length': dati.length, 'content-range': `bytes 0-${dati.length - 1}/${dati.length}` }); res.end(dati); return; }
    if (modo === 'blocca') { res.writeHead(200, { 'content-length': dati.length }); res.write(dati.subarray(0, meta)); return; }
    if (modo === 'muto') return;
    if (modo === 'lungo') { const lungo = Buffer.concat([dati, Buffer.alloc(10, 1)]); res.writeHead(200, { 'content-length': lungo.length }); res.end(lungo); return; }
    if (modo === 'rotto') { res.writeHead(200, { 'content-length': dati.length }); res.write(dati.subarray(0, meta), () => setTimeout(() => res.destroy(), 50)); return; }
    if (modo === 'lento') {
      res.writeHead(200, { 'content-length': dati.length });
      const pezzo = dati.length / 8; let n = 0;
      const timer = setInterval(() => { res.write(dati.subarray(n * pezzo, (n + 1) * pezzo)); n += 1; if (n === 8) { clearInterval(timer); res.end(); } }, 100);
      return;
    }
    res.writeHead(200); res.write(dati.subarray(0, meta)); res.end();
  });
  await new Promise(r => server.listen(porta, '127.0.0.1', r));
  const { port } = server.address();
  const root = await mkdtemp(join(tmpdir(), 'talos-hf-58-'));
  const store = createLocalModelStore({ rootDir: root });
  const hub = { resolveDownload: async () => { await new Promise(r => setTimeout(r, ritardoHubMs)); return { url: 'https://cdn-lfs.huggingface.co/model.gguf' }; } };
  const fetchImpl = (_url, options) => fetch(`http://127.0.0.1:${port}/model.gguf`, options);
  const transfer = createHfDirectTransfer({ rootDir: root, modelStore: store, hubClient: hub, fetchImpl, ...opzioni });
  t.after(async () => { server.closeAllConnections(); await new Promise(r => server.close(r)); await rimuoviCartellaDiProvaAttesa(root); });
  return { root, transfer, richieste };
}

test('HF58-1 a server that goes silent halfway: the download resumes from the half by itself and completes', async (t) => {
  const { root, transfer, richieste } = await prepara(t, n => (n === 1 ? 'blocca' : 'tutto'), { stallMs: 300, retries: 2, retryDelayMs: 0 });
  await transfer.start(manifest());
  await t.waitFor(() => assert.equal(transfer.status('org-model').state, 'ready'), { timeout: 8000, interval: 20 });
  assert.deepEqual(richieste, [null, `bytes=${meta}-`], 'the second request asks only for the missing half');
  assert.deepEqual(await readFile(join(root, 'org-model', 'model.gguf')), dati);
});

test('HF58-2 a server that stays silent: the download stops with a clear reason, keeps the half, and Resume continues from it', async (t) => {
  let silenzio = true;
  const { root, transfer, richieste } = await prepara(t, () => (silenzio ? 'blocca' : 'tutto'), { stallMs: 300, retries: 1, retryDelayMs: 0 });
  await transfer.start(manifest());
  await t.waitFor(() => assert.equal(transfer.status('org-model').state, 'failed'), { timeout: 8000, interval: 20 });
  assert.equal(transfer.status('org-model').reason, 'HF_DOWNLOAD_STALLED');
  assert.equal(transfer.status('org-model').progress, 50, 'the progress still shows the half');
  assert.equal((await stat(join(root, 'org-model', 'model.gguf.partial'))).size, meta);
  silenzio = false;
  await transfer.resume('org-model');
  await t.waitFor(() => assert.equal(transfer.status('org-model').state, 'ready'), { timeout: 8000, interval: 20 });
  assert.equal(richieste.at(-1), `bytes=${meta}-`);
});

test('HF58-3 a response that ends early is not taken as the whole file: the half stays, nothing is downloaded twice', async (t) => {
  let corta = true;
  const { root, transfer, richieste } = await prepara(t, () => (corta ? 'corta' : 'tutto'), { stallMs: 5000, retries: 0, retryDelayMs: 0 });
  await transfer.start(manifest());
  await t.waitFor(() => assert.equal(transfer.status('org-model').state, 'failed'), { timeout: 8000, interval: 20 });
  assert.equal(transfer.status('org-model').reason, 'HF_DOWNLOAD_INCOMPLETE');
  assert.equal(existsSync(join(root, 'org-model', 'model.gguf')), false, 'the half is not published as the model');
  assert.equal((await stat(join(root, 'org-model', 'model.gguf.partial'))).size, meta);
  corta = false;
  await transfer.resume('org-model');
  await t.waitFor(() => assert.equal(transfer.status('org-model').state, 'ready'), { timeout: 8000, interval: 20 });
  assert.equal(richieste.at(-1), `bytes=${meta}-`);
  assert.deepEqual(await readFile(join(root, 'org-model', 'model.gguf')), dati);
});

test('HF58-4 a server that never answers at all is a stalled attempt too, and the next one completes', async (t) => {
  const { transfer, richieste } = await prepara(t, n => (n === 1 ? 'muto' : 'tutto'), { stallMs: 300, retries: 1, retryDelayMs: 0 });
  await transfer.start(manifest());
  await t.waitFor(() => assert.equal(transfer.status('org-model').state, 'ready'), { timeout: 8000, interval: 20 });
  assert.deepEqual(richieste, [null, null]);
});

test('HF58-5 a response that ends early is resumed by itself from the half', async (t) => {
  const { root, transfer, richieste } = await prepara(t, n => (n === 1 ? 'corta' : 'tutto'), { stallMs: 5000, retries: 1, retryDelayMs: 0 });
  await transfer.start(manifest());
  await t.waitFor(() => assert.equal(transfer.status('org-model').state, 'ready'), { timeout: 8000, interval: 20 });
  assert.deepEqual(richieste, [null, `bytes=${meta}-`]);
  assert.deepEqual(await readFile(join(root, 'org-model', 'model.gguf')), dati);
});

test('HF58-6 a slow but steady server is never cut: the limit is the silence, not the length of the download', async (t) => {
  const { transfer, richieste } = await prepara(t, () => 'lento', { stallMs: 300, retries: 2, retryDelayMs: 0 });
  await transfer.start(manifest());
  await t.waitFor(() => assert.equal(transfer.status('org-model').state, 'ready'), { timeout: 8000, interval: 20 });
  assert.deepEqual(richieste, [null], 'one request, 800 ms long, with gaps of 100 ms');
});

test('HF58-8 a connection that drops halfway is resumed by itself from the half', async (t) => {
  const { root, transfer, richieste } = await prepara(t, n => (n === 1 ? 'rotto' : 'tutto'), { stallMs: 5000, retries: 1, retryDelayMs: 0 });
  await transfer.start(manifest());
  await t.waitFor(() => assert.equal(transfer.status('org-model').state, 'ready'), { timeout: 8000, interval: 20 });
  assert.deepEqual(richieste, [null, `bytes=${meta}-`]);
  assert.deepEqual(await readFile(join(root, 'org-model', 'model.gguf')), dati);
});

test('HF58-7 a pause that arrives while the file address is being asked stops the download before it starts', async (t) => {
  const { root, transfer, richieste } = await prepara(t, () => 'tutto', { stallMs: 5000, retries: 2, retryDelayMs: 0 }, 150);
  await transfer.start(manifest());
  assert.equal(await transfer.pause('org-model'), true);
  await new Promise(r => setTimeout(r, 600));
  assert.equal(transfer.status('org-model').state, 'paused');
  assert.deepEqual(richieste, [], 'nothing was asked to the server after the pause');
  assert.equal(existsSync(join(root, 'org-model', 'model.gguf')), false);
});

test('HF58-9 a body LONGER than the file is never published as the model, is not downloaded again, and leaves no partial', async (t) => {
  const { root, transfer, richieste } = await prepara(t, () => 'lungo', { stallMs: 5000, retries: 2, retryDelayMs: 0 });
  await transfer.start(manifest());
  await t.waitFor(() => assert.equal(transfer.status('org-model').state, 'failed'), { timeout: 8000, interval: 20 });
  assert.equal(transfer.status('org-model').reason, 'CHECKSUM_MISMATCH', 'not «interrupted»: the server sent a different file');
  assert.equal(richieste.length, 1, 'a wrong file is not fetched again');
  assert.equal(existsSync(join(root, 'org-model', 'model.gguf')), false);
  assert.equal(existsSync(join(root, 'org-model', 'model.gguf.partial')), false);
});

test('HF58-10 a connection that drops at every attempt: once the attempts are over the reason is still HF_DOWNLOAD_INCOMPLETE, the half stays', async (t) => {
  const { root, transfer, richieste } = await prepara(t, () => 'rotto', { stallMs: 5000, retries: 1, retryDelayMs: 0 });
  await transfer.start(manifest());
  await t.waitFor(() => assert.equal(transfer.status('org-model').state, 'failed'), { timeout: 8000, interval: 20 });
  assert.equal(transfer.status('org-model').reason, 'HF_DOWNLOAD_INCOMPLETE');
  assert.equal(richieste.length, 2);
  assert.ok((await stat(join(root, 'org-model', 'model.gguf.partial'))).size >= meta, 'the partial stays for Resume');
  assert.equal(existsSync(join(root, 'org-model', 'model.gguf')), false);
});

/* Row 58, giudice 11/12/2026 (STABILE, cure 3): a disk error while the `.partial` is written (it cannot be opened, or the disk fills up
   halfway) is a failed download with its reason, never an uncaught 'error' event that takes the whole server down. */
test('HF58-11 the partial cannot be opened on disk: the download fails with HF_DISK_WRITE_FAILED and the process stays alive', async (t) => {
  const { root, transfer } = await prepara(t, () => 'tutto', { retries: 0, retryDelayMs: 0 });
  await mkdir(join(root, 'org-model', 'model.gguf.partial'), { recursive: true });
  await transfer.start(manifest());
  await t.waitFor(() => assert.equal(transfer.status('org-model').state, 'failed'), { timeout: 8000, interval: 20 });
  assert.equal(transfer.status('org-model').reason, 'HF_DISK_WRITE_FAILED');
  assert.equal(existsSync(join(root, 'org-model', 'model.gguf')), false, 'nothing is published as the model');
});

test('HF58-12 the disk fills up halfway (ENOSPC on a write): the download fails with HF_DISK_WRITE_FAILED, no retry, the process stays alive', async (t) => {
  const scritture = [];
  const createWriteStreamImpl = () => {
    let n = 0;
    return new Writable({ highWaterMark: 1, write(chunk, _enc, done) {
      n += 1; scritture.push(chunk.length);
      if (n === 2) { const e = new Error('ENOSPC: no space left on device, write'); e.code = 'ENOSPC'; done(e); return; }
      setTimeout(done, 5);
    } });
  };
  const { root, transfer, richieste } = await prepara(t, () => 'lento', { retries: 2, retryDelayMs: 0, createWriteStreamImpl });
  await transfer.start(manifest());
  await t.waitFor(() => assert.equal(transfer.status('org-model').state, 'failed'), { timeout: 8000, interval: 20 });
  assert.equal(transfer.status('org-model').reason, 'HF_DISK_WRITE_FAILED');
  assert.equal(richieste.length, 1, 'a full disk is not retried: the next attempt would fail the same way');
  assert.equal(existsSync(join(root, 'org-model', 'model.gguf')), false);
});

/* Row 58 (judgement of 11/12/2026, point 3): a 206 must say it starts where it was asked. Hermes checks it before writing a byte
   (`pm/downloader.py:127`, Content-Range `bytes a-b/total`); a wrong one deletes the piece and the next attempt starts from 0. */
test('R58-2b a 206 whose Content-Range does not start at the saved half is not appended: the piece goes, the next attempt starts from 0', async (t) => {
  const { root, transfer, richieste } = await prepara(t, n => (n === 1 ? 'corta' : n === 2 ? 'storto' : 'tutto'), { stallMs: 5000, retries: 2, retryDelayMs: 0 });
  await transfer.start(manifest());
  await t.waitFor(() => assert.ok(['ready', 'failed'].includes(transfer.status('org-model').state)), { timeout: 8000, interval: 20 });
  assert.equal(transfer.status('org-model').state, 'ready', `reason: ${transfer.status('org-model').reason}`);
  assert.deepEqual(richieste, [null, `bytes=${meta}-`, null]);
  assert.deepEqual(await readFile(join(root, 'org-model', 'model.gguf')), dati);
});
