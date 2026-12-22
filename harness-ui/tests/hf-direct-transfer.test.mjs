import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import test from 'node:test';
import { createLocalModelStore } from '../src/local-model-store.mjs';
import { createHfDirectTransfer } from '../src/hf-direct-transfer.mjs';
import { rimuoviCartellaDiProvaAttesa } from './aiuto/rimuovi-cartella-di-prova.mjs';

const bytes = Buffer.from('GGUF-fixture');
const sha = createHash('sha256').update(bytes).digest('hex');

async function setup(t, fetchImpl, opzioni = {}) {
  const root = await mkdtemp(join(tmpdir(), 'talos-hf-direct-'));
  const store = createLocalModelStore({ rootDir: root });
  const hub = { resolveDownload: async () => ({ url: 'https://cdn-lfs.huggingface.co/model.gguf' }) };
  const transfer = createHfDirectTransfer({ rootDir: root, modelStore: store, hubClient: hub, fetchImpl, ...opzioni });
  t.after(() => rimuoviCartellaDiProvaAttesa(root));
  return { root, store, transfer };
}

function manifest() { return { id: 'org-model', repo: 'org/model', revision: 'a'.repeat(40), files: [{ path: 'model.gguf', bytes: bytes.length, sha256: sha }], bytes: bytes.length, sha256: sha, license: 'apache-2.0', path: 'org-model', state: 'incomplete', updatedAt: new Date().toISOString() }; }

test('HF-DIRECT-01 scarica, verifica e pubblica ready', async (t) => {
  const { root, store, transfer } = await setup(t, async (_url, options = {}) => {
    const range = options.headers?.Range;
    const payload = range ? bytes.subarray(Number(range.match(/=(\d+)-/)[1])) : bytes;
    return { ok: true, status: range ? 206 : 200, body: ReadableStream.from([payload]), headers: new Headers({ 'content-length': String(payload.length) }) };
  });
  const result = await transfer.start(manifest());
  assert.equal(result.state, 'running');
  await t.waitFor(() => assert.equal(transfer.status('org-model').state, 'ready'), { timeout: 5000, interval: 10 });
  assert.equal(transfer.status('org-model').state, 'ready');
  // 06/09 B6.10: la coda a schermo vuole file, repository e ora di fine, non l'id interno
  assert.equal(transfer.status('org-model').file, 'model.gguf');
  assert.equal(transfer.status('org-model').repo, 'org/model');
  assert.ok(Number.isFinite(Date.parse(transfer.status('org-model').finishedAt)), 'finishedAt è una data');
  assert.deepEqual(await readFile(join(root, 'org-model', 'model.gguf')), bytes);
  assert.equal((await store.inspect('org-model')).state, 'ready');
});

test('HF-DIRECT-SECURITY-01 rifiuta risposta CDN non HTTPS', async (t) => {
  const { transfer } = await setup(t, async () => ({ ok: true, status: 200, body: ReadableStream.from([bytes]) }));
  const request = manifest();
  const badStore = { inspect: async () => null, register: async () => ({}), setState: async () => ({}) };
  const bad = createHfDirectTransfer({ rootDir: 'C:\\tmp', modelStore: badStore, hubClient: { resolveDownload: async () => ({ url: 'http://evil.example/file' }) }, fetchImpl: async () => ({}) });
  await bad.start(request);
  await t.waitFor(() => assert.ok(['failed', 'cancelled'].includes(bad.status(request.id)?.state)), { timeout: 5000, interval: 10 });
  assert.equal(bad.status(request.id).reason, 'HF_REDIRECT_HOST_REJECTED');
  void transfer;
});

test('HF-DIRECT-CONTROLS-01 pausa e annullamento conservano lo stato terminale corretto', async (t) => {
  // A real fetch rejects a pre-aborted signal and interrupts a pending read.
  // Keep the fixture in flight until the controls exercise that contract.
  const { store, transfer } = await setup(t, async (_url, options = {}) => {
    options.signal?.throwIfAborted();
    return { ok: true, status: 200, body: new ReadableStream({ start(controller) {
      controller.enqueue(bytes.subarray(0, 2));
      options.signal?.addEventListener('abort', () => controller.error(options.signal.reason), { once: true });
    } }) };
  });
  await transfer.start(manifest());
  assert.equal(await transfer.pause('org-model'), true);
  assert.equal(transfer.status('org-model').state, 'paused');
  assert.equal((await transfer.resume('org-model')).state, 'running');
  assert.equal(await transfer.cancel('org-model'), true);
  assert.equal(transfer.status('org-model').state, 'cancelled');
  assert.equal(await store.inspect('org-model'), null);
});

test('HF-DIRECT-IMPORT-01 importa uno stream GGUF, verifica hash e pubblica atomicamente', async (t) => {
  const { root, store, transfer } = await setup(t, async () => ({ ok: true, status: 200, body: ReadableStream.from([bytes]) }));
  const result = await transfer.importStream(Readable.from([bytes]), { id: 'local-gguf', filename: 'qwen.gguf', name: 'Qwen locale', expectedBytes: bytes.length });
  assert.equal(result.state, 'ready');
  assert.equal(result.repo, 'local-upload');
  assert.equal(result.revision, sha);
  assert.equal((await store.inspect('local-gguf')).name, 'Qwen locale');
  assert.deepEqual(await readFile(join(root, 'local-gguf', 'qwen.gguf')), bytes);
});

test('HF-DIRECT-IMPORT-02 rifiuta file che non dichiarano il magic GGUF', async (t) => {
  const { store, transfer } = await setup(t, async () => ({ ok: true, status: 200, body: ReadableStream.from([bytes]) }));
  await assert.rejects(
    transfer.importStream(Readable.from([Buffer.from('NOTGUF')]), { id: 'not-gguf', filename: 'model.gguf', expectedBytes: 6 }),
    (error) => error.code === 'LOCAL_IMPORT_NOT_GGUF',
  );
  assert.equal(await store.inspect('not-gguf'), null);
});

test('HF-DIRECT-IMPORT-03 applica il limite di byte prima di pubblicare il manifest', async (t) => {
  const { store, root } = await setup(t, async () => ({ ok: true, status: 200, body: ReadableStream.from([bytes]) }));
  const limited = createHfDirectTransfer({ rootDir: root, modelStore: store, hubClient: { resolveDownload: async () => ({ url: 'https://cdn-lfs.huggingface.co/model.gguf' }) }, maxImportBytes: 4 });
  await assert.rejects(
    limited.importStream(Readable.from([bytes]), { id: 'too-large', filename: 'model.gguf', expectedBytes: bytes.length }),
    (error) => error.code === 'LOCAL_IMPORT_TOO_LARGE',
  );
  assert.equal(await store.inspect('too-large'), null);
});

/*
 * Row 58 (judgement of 11/12/2026, points 2-4). Hermes skips a destination already in place (`pm/downloader.py:372`) and reuses a partial
 * only when its identity matches (`:513`); Ollama skips a finished part (`server/download.go:281`). Here the same three facts.
 */
const datiA = Buffer.from('GGUF-first-file'); const datiB = Buffer.from('GGUF-second-file');
const shaDi = (b) => createHash('sha256').update(b).digest('hex');
function dueFile() { return { id: 'org-two', repo: 'org/two', revision: 'a'.repeat(40), files: [{ path: 'a.gguf', bytes: datiA.length, sha256: shaDi(datiA) }, { path: 'b.gguf', bytes: datiB.length, sha256: shaDi(datiB) }], bytes: datiA.length + datiB.length, license: 'apache-2.0', path: 'org-two', state: 'incomplete', updatedAt: new Date().toISOString() }; }

test('R58-1 a model of two files, the first finished and the second failed: Resume asks only for the second', async (t) => {
  const chiesti = []; let bRotto = true;
  const { root, transfer } = await setup(t, async (url) => {
    const nome = new URL(url).pathname.slice(1); chiesti.push(nome);
    if (nome === 'b.gguf' && bRotto) return { ok: false, status: 500, body: null };
    const payload = nome === 'a.gguf' ? datiA : datiB;
    return { ok: true, status: 200, body: ReadableStream.from([payload]) };
  }, { hubClient: { resolveDownload: async (_repo, _rev, path) => ({ url: `https://cdn-lfs.huggingface.co/${path}` }) }, retries: 0, retryDelayMs: 0 });
  await transfer.start(dueFile());
  await t.waitFor(() => assert.equal(transfer.status('org-two').state, 'failed'), { timeout: 5000, interval: 10 });
  assert.deepEqual(chiesti, ['a.gguf', 'b.gguf']);
  bRotto = false;
  await transfer.resume('org-two');
  await t.waitFor(() => assert.equal(transfer.status('org-two').state, 'ready'), { timeout: 5000, interval: 10 });
  assert.deepEqual(chiesti, ['a.gguf', 'b.gguf', 'b.gguf'], 'the finished file is not downloaded again');
  assert.deepEqual(await readFile(join(root, 'org-two', 'a.gguf')), datiA);
  assert.deepEqual(await readFile(join(root, 'org-two', 'b.gguf')), datiB);
});

test('R58-1b a file of the right size but other bytes is not taken as finished: it is downloaded again', async (t) => {
  const chiesti = [];
  const { root, transfer } = await setup(t, async (url) => {
    const nome = new URL(url).pathname.slice(1); chiesti.push(nome);
    return { ok: true, status: 200, body: ReadableStream.from([nome === 'a.gguf' ? datiA : datiB]) };
  }, { hubClient: { resolveDownload: async (_repo, _rev, path) => ({ url: `https://cdn-lfs.huggingface.co/${path}` }) }, retries: 0, retryDelayMs: 0 });
  await mkdir(join(root, 'org-two'), { recursive: true });
  await writeFile(join(root, 'org-two', 'a.gguf'), Buffer.alloc(datiA.length, 0x58));
  await transfer.start(dueFile());
  await t.waitFor(() => assert.ok(['ready', 'failed'].includes(transfer.status('org-two').state)), { timeout: 5000, interval: 10 });
  assert.equal(transfer.status('org-two').state, 'ready', `reason: ${transfer.status('org-two').reason}`);
  assert.deepEqual(chiesti, ['a.gguf', 'b.gguf']);
  assert.deepEqual(await readFile(join(root, 'org-two', 'a.gguf')), datiA);
});

for (const [nome, accanto] of [
  ['of another revision', { revision: 'b'.repeat(40), bytes: bytes.length, sha256: sha }],
  ['of another file (other size and fingerprint)', { revision: 'a'.repeat(40), bytes: 99, sha256: 'c'.repeat(64) }],
  ['of another size only', { revision: 'a'.repeat(40), bytes: 99, sha256: sha }],
  ['of another fingerprint only', { revision: 'a'.repeat(40), bytes: bytes.length, sha256: 'c'.repeat(64) }],
  ['with no identity beside it', null],
]) {
  test(`R58-2 a partial ${nome} is not resumed with Range: it is deleted and the file starts from 0`, async (t) => {
    const intestazioni = [];
    const { root, store, transfer } = await setup(t, async (_url, options = {}) => {
      intestazioni.push(options.headers?.Range ?? null);
      const range = options.headers?.Range; const da = range ? Number(range.match(/=(\d+)-/)[1]) : 0;
      return { ok: true, status: range ? 206 : 200, body: ReadableStream.from([bytes.subarray(da)]), headers: new Headers(range ? { 'content-range': `bytes ${da}-${bytes.length - 1}/${bytes.length}` } : {}) };
    });
    await mkdir(join(root, 'org-model'), { recursive: true });
    await writeFile(join(root, 'org-model', 'model.gguf.partial'), 'XXXXX');
    if (accanto) await writeFile(join(root, 'org-model', 'model.gguf.partial.json'), JSON.stringify(accanto));
    await transfer.start(manifest());
    await t.waitFor(() => assert.ok(['ready', 'failed'].includes(transfer.status('org-model').state)), { timeout: 5000, interval: 10 });
    assert.equal(transfer.status('org-model').state, 'ready', `reason: ${transfer.status('org-model').reason}`);
    assert.deepEqual(intestazioni, [null], 'no Range on a piece that is not this file');
    assert.deepEqual(await readFile(join(root, 'org-model', 'model.gguf')), bytes);
    assert.equal(existsSync(join(root, 'org-model', 'model.gguf.partial.json')), false, 'the identity file goes away with the partial');
    assert.equal((await store.inspect('org-model')).state, 'ready');
  });
}

test('R58-3 Cancel on a FAILED download answers true and removes the partial, its identity file and the manifest', async (t) => {
  const { root, store, transfer } = await setup(t, async () => ({ ok: true, status: 200, body: ReadableStream.from([bytes.subarray(0, 5)]) }), { retries: 0, retryDelayMs: 0 });
  await transfer.start(manifest());
  await t.waitFor(() => assert.equal(transfer.status('org-model').state, 'failed'), { timeout: 5000, interval: 10 });
  assert.equal(existsSync(join(root, 'org-model', 'model.gguf.partial')), true, 'the half is kept for Resume');
  assert.equal(await transfer.cancel('org-model'), true);
  assert.equal(transfer.status('org-model').state, 'cancelled');
  assert.equal(existsSync(join(root, 'org-model', 'model.gguf.partial')), false);
  assert.equal(existsSync(join(root, 'org-model', 'model.gguf.partial.json')), false);
  assert.equal(await store.inspect('org-model'), null);
  assert.equal(await transfer.cancel('org-model'), false, 'a cancelled download is not cancelled twice');
});

test('R88-1 weights deleted after a finished download: «Download again» (resume) fetches them and the model is ready again', async (t) => {
  let chiamate = 0;
  const { root, store, transfer } = await setup(t, async () => {
    chiamate += 1;
    return { ok: true, status: 200, body: ReadableStream.from([bytes]), headers: new Headers({ 'content-length': String(bytes.length) }) };
  });
  await transfer.start(manifest());
  await t.waitFor(() => assert.equal(transfer.status('org-model').state, 'ready'), { timeout: 5000, interval: 10 });
  const { unlink } = await import('node:fs/promises');
  await unlink(join(root, 'org-model', 'model.gguf'));
  assert.equal((await store.inspect('org-model')).state, 'missing');
  assert.equal((await transfer.listStatuses()).some((s) => s.id === 'org-model' && s.state === 'ready'), false, 'the queue no longer says ready');
  assert.notEqual(await transfer.resume('org-model'), false, 'resume starts the download again');
  await t.waitFor(() => assert.equal(transfer.status('org-model').state, 'ready'), { timeout: 5000, interval: 10 });
  assert.equal(chiamate, 2);
  assert.deepEqual(await readFile(join(root, 'org-model', 'model.gguf')), bytes);
  assert.equal((await store.inspect('org-model')).state, 'ready');
});

test('R88-2 AL CONTRARIO: a ready model with its weights is not restarted, and an imported one with its weights gone is never sent to the Hub', async (t) => {
  let chiamate = 0;
  const { root, store, transfer } = await setup(t, async () => { chiamate += 1; throw new Error('the Hub must not be called'); });
  await mkdir(join(root, 'org-model'), { recursive: true });
  await writeFile(join(root, 'org-model', 'model.gguf'), bytes);
  await store.register({ ...manifest(), state: 'ready' });
  await transfer.listStatuses();
  assert.equal(await transfer.resume('org-model'), false);
  await store.register({ ...manifest(), id: 'importato', repo: 'local-upload', path: 'importato', state: 'ready' });
  assert.equal((await store.inspect('importato')).state, 'missing');
  assert.equal(await transfer.resume('importato'), false);
  assert.equal(chiamate, 0);
});

test('R88-3: a stale «ready» record is replaced by a new download even without listing first; an imported model with a ready record is never sent to the Hub', async (t) => {
  let chiamate = 0;
  const { root, store, transfer } = await setup(t, async () => {
    chiamate += 1;
    return { ok: true, status: 200, body: ReadableStream.from([bytes]), headers: new Headers({ 'content-length': String(bytes.length) }) };
  });
  await transfer.start(manifest());
  await t.waitFor(() => assert.equal(transfer.status('org-model').state, 'ready'), { timeout: 5000, interval: 10 });
  const { unlink } = await import('node:fs/promises');
  await unlink(join(root, 'org-model', 'model.gguf'));
  assert.notEqual(await transfer.resume('org-model'), false, 'the ready record in memory must not hide the missing file');
  await t.waitFor(() => assert.equal(transfer.status('org-model').state, 'ready'), { timeout: 5000, interval: 10 });
  assert.equal(chiamate, 2);
  const importato = await transfer.importStream(Readable.from([bytes]), { id: 'local-gguf', filename: 'qwen.gguf', name: 'Qwen locale', expectedBytes: bytes.length });
  assert.equal(importato.state, 'ready');
  await transfer.listStatuses(); // the list writes a «ready» record for the imported model too
  await unlink(join(root, 'local-gguf', 'qwen.gguf'));
  assert.equal((await store.inspect('local-gguf')).state, 'missing');
  assert.equal(await transfer.resume('local-gguf'), false);
  assert.equal(transfer.status('local-gguf')?.state === 'ready', false, 'no stale «ready» left for a file that is gone');
  assert.equal(chiamate, 2);
});

test('R88-4 «Download again» on a RENAMED model whose weights are gone ends ready, with its name (setState no longer trips on .name.json)', async (t) => {
  const { root, store, transfer } = await setup(t, async () => ({ ok: true, status: 200, body: ReadableStream.from([bytes]), headers: new Headers({ 'content-length': String(bytes.length) }) }));
  await transfer.start(manifest());
  await t.waitFor(() => assert.equal(transfer.status('org-model').state, 'ready'), { timeout: 5000, interval: 10 });
  await store.rename('org-model', 'Il mio modello');
  const { unlink } = await import('node:fs/promises');
  await unlink(join(root, 'org-model', 'model.gguf'));
  assert.notEqual(await transfer.resume('org-model'), false);
  await t.waitFor(() => assert.notEqual(transfer.status('org-model').state, 'running'), { timeout: 5000, interval: 10 });
  await t.waitFor(() => assert.ok(['ready', 'failed'].includes(transfer.status('org-model').state)), { timeout: 5000, interval: 10 });
  assert.equal(transfer.status('org-model').reason, null, `reason ${transfer.status('org-model').reason}`);
  assert.equal(transfer.status('org-model').state, 'ready');
  const suDisco = await store.inspect('org-model');
  assert.equal(suDisco.state, 'ready');
  assert.equal(suDisco.name, 'Il mio modello');
});

test('R88-5 AL CONTRARIO: a model whose weights are gone is not listed as a download at all (not ready, not paused)', async (t) => {
  const { store, transfer } = await setup(t, async () => { throw new Error('the Hub must not be called'); });
  await store.register({ ...manifest(), state: 'ready' });
  assert.equal((await store.inspect('org-model')).state, 'missing');
  assert.equal((await transfer.listStatuses()).find((s) => s.id === 'org-model'), undefined);
  assert.equal(transfer.status('org-model'), null);
});
