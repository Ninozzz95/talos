import { createHash } from 'node:crypto';
import { createWriteStream } from 'node:fs';
import { once } from 'node:events';
import { mkdir, readFile, stat, rm, writeFile } from 'node:fs/promises';
import { basename, isAbsolute, join, relative, resolve } from 'node:path';
import { eProiettore } from './proiettore-visione.mjs';
import { LOCAL_MODEL_MISSING } from './local-model-store.mjs';

const HOST_OK = (host) => host === 'huggingface.co' || host.endsWith('.huggingface.co') || host.endsWith('.hf.co');

export class HfDirectTransferError extends Error {
  constructor(message, code = 'HF_TRANSFER_FAILED') { super(message); this.name = 'HfDirectTransferError'; this.code = code; }
}

function fail(message, code = 'HF_TRANSFER_INVALID') { throw new HfDirectTransferError(message, code); }
const LOCAL_ID = /^[a-z0-9][a-z0-9._-]{0,127}$/iu;
const LOCAL_NAME = /^.{1,160}$/su;
export const MAX_LOCAL_IMPORT_BYTES_DEFAULT = 64 * 1024 ** 3; // F8 round 3: http-app reads its number from here
function inside(root, value) { const absolute = resolve(root, value); const rel = relative(resolve(root), absolute); if (rel === '..' || rel.startsWith(`..${'\\'}`) || isAbsolute(rel)) fail('model path escapes root', 'HF_PATH_REJECTED'); return absolute; }
function validateManifest(value) {
  if (!value || typeof value !== 'object' || typeof value.id !== 'string' || typeof value.repo !== 'string' || typeof value.revision !== 'string' || !/^[a-f0-9]{40,64}$/iu.test(value.revision) || !Array.isArray(value.files) || value.files.length === 0 || !Number.isSafeInteger(value.bytes) || value.bytes <= 0 || typeof value.path !== 'string' || isAbsolute(value.path)) fail('download manifest is invalid');
  const files = value.files.map((file) => {
    if (!file || typeof file.path !== 'string' || !file.path || file.path.startsWith('/') || file.path.split('/').some((part) => !part || part === '.' || part === '..') || !Number.isSafeInteger(file.bytes) || file.bytes <= 0 || !/^[a-f0-9]{64}$/iu.test(file.sha256)) fail('download file is invalid');
    return { path: file.path, bytes: file.bytes, sha256: file.sha256.toLowerCase() };
  });
  if (files.reduce((sum, file) => sum + file.bytes, 0) !== value.bytes) fail('download byte total is invalid');
  return { ...value, files, sha256: typeof value.sha256 === 'string' ? value.sha256.toLowerCase() : files[0].sha256, state: 'incomplete' };
}

async function digest(path) { const hash = createHash('sha256'); let bytes = 0; const stream = (await import('node:fs')).createReadStream(path); for await (const chunk of stream) { hash.update(chunk); bytes += chunk.length; } return { bytes, sha256: hash.digest('hex') }; }

async function giaFinito(target, file) {
  let info; try { info = await stat(target); } catch { return false; }
  if (!info.isFile() || info.size !== file.bytes) return false;
  try { return (await digest(target)).sha256 === file.sha256; } catch { return false; }
}
async function stessaIdentita(path, attesa) {
  try { const letta = JSON.parse(await readFile(path, 'utf8')); return letta?.revision === attesa.revision && letta?.bytes === attesa.bytes && letta?.sha256 === attesa.sha256; } catch { return false; }
}

/*
 * Row 58 (owner 11/11/2026): no byte for `stallMs` stops the attempt (HF_DOWNLOAD_STALLED); a body shorter than the file keeps its
 * `.partial` (HF_DOWNLOAD_INCOMPLETE) instead of publishing it. Both, and a dropped connection, retry `retries` times from the bytes
 * already on disk, as Hermes' PM downloader resumes its partials (`tools/transcription_whisper_cpp.py:79-81`).
 */
const RIPROVABILE = (error) => ['HF_DOWNLOAD_STALLED', 'HF_DOWNLOAD_INCOMPLETE'].includes(error?.code) || error?.name === 'TypeError';
export function createHfDirectTransfer({ rootDir, modelStore, hubClient, fetchImpl = fetch, now = () => new Date(), maxConcurrent = 2, maxImportBytes = MAX_LOCAL_IMPORT_BYTES_DEFAULT, stallMs = 60_000, retries = 3, retryDelayMs = 2_000, createWriteStreamImpl = createWriteStream } = {}) {
  if (typeof rootDir !== 'string' || !isAbsolute(rootDir) || !modelStore || typeof modelStore.inspect !== 'function' || typeof modelStore.register !== 'function' || typeof modelStore.setState !== 'function' || !hubClient || typeof hubClient.resolveDownload !== 'function') fail('direct transfer dependencies are invalid', 'HF_TRANSFER_MISCONFIGURED');
  const records = new Map(); const queue = []; let active = 0;
  if (!Number.isSafeInteger(maxImportBytes) || maxImportBytes <= 0) fail('local import limit is invalid', 'HF_TRANSFER_MISCONFIGURED');
  async function verify(request) {
    for (const file of request.files) {
      const target = inside(rootDir, join(request.path, file.path));
      let actual; try { actual = await digest(target); } catch { fail(`cannot read ${file.path}`, 'MODEL_FILE_UNREADABLE'); }
      if (actual.bytes !== file.bytes || actual.sha256 !== file.sha256) fail(`checksum mismatch for ${file.path}`, 'CHECKSUM_MISMATCH');
    }
    return modelStore.setState(request.id, 'ready');
  }
  async function downloadFile(record, file) {
    const { request } = record;
    if (record.abort.signal.aborted) throw new HfDirectTransferError('download cancelled', 'CANCELLED_BY_OWNER');
    const target = inside(rootDir, join(request.path, file.path)); await mkdir(resolve(target, '..'), { recursive: true });
    /* row 58, 12/12/2026: a file already finished (its size and its sha256) is not downloaded again when Resume restarts the model, as
       Hermes rehashes a pinned destination before skipping it (pm/downloader.py:283, used at :372 and :432) and Ollama skips a finished
       part (server/download.go:281). */
    if (await giaFinito(target, file)) { record.baseBytes += file.bytes; record.bytes = record.baseBytes; return; }
    const identita = `${target}.partial.json`;
    const attesa = { revision: request.revision, bytes: file.bytes, sha256: file.sha256 };
    let offset = 0; try { offset = (await stat(`${target}.partial`)).size; } catch {}
    /* row 58: a `.partial` is resumed with Range only when the identity beside it (revision, size, sha256) is the one expected; another
       file, another revision or no identity at all starts from 0, as Hermes compares total, etag and sha256 (pm/downloader.py:513). */
    if (offset > 0 && offset < file.bytes && !(await stessaIdentita(identita, attesa))) { await rm(`${target}.partial`, { force: true }); await rm(identita, { force: true }); offset = 0; }
    const signed = await hubClient.resolveDownload(request.repo, request.revision, file.path);
    const parsed = new URL(signed.url); if (parsed.protocol !== 'https:' || !HOST_OK(parsed.hostname)) fail('download host is not official', 'HF_REDIRECT_HOST_REJECTED');
    const headers = offset > 0 && offset < file.bytes ? { Range: `bytes=${offset}-` } : {};
    if (offset >= file.bytes) offset = 0;
    let timer; const attempt = new AbortController(); const signal = AbortSignal.any([record.abort.signal, attempt.signal]);
    const watch = () => { clearTimeout(timer); timer = setTimeout(() => attempt.abort(new HfDirectTransferError(`no data from Hugging Face for ${stallMs} ms`, 'HF_DOWNLOAD_STALLED')), stallMs); };
    let output; watch();
    try {
      const response = await fetchImpl(signed.url, { headers, signal });
      if (!response.ok || !response.body) fail(`Hugging Face download HTTP ${response.status}`, 'HF_DOWNLOAD_FAILED');
      if (offset > 0 && response.status !== 206) { await rm(`${target}.partial`, { force: true }); offset = 0; }
      /* row 58: a 206 is appended only when its Content-Range starts at the saved half and ends at the file size, as Hermes' _validate_range
         (pm/downloader.py:127); otherwise the piece and its identity go and the retry starts from 0. */
      if (offset > 0 && response.headers?.get?.('content-range') !== `bytes ${offset}-${file.bytes - 1}/${file.bytes}`) { await rm(`${target}.partial`, { force: true }); await rm(identita, { force: true }); fail(`Hugging Face answered another range for ${file.path}`, 'HF_DOWNLOAD_INCOMPLETE'); }
      if (offset === 0) await writeFile(identita, JSON.stringify(attesa)).catch((e) => fail(`cannot write ${file.path} on this disk: ${e?.code ?? e?.message}`, 'HF_DISK_WRITE_FAILED'));
      /* row 58, giudice 11/12/2026: a disk error (EISDIR, EACCES, ENOSPC...) on the `.partial` is a failed download with its reason, never an
         uncaught 'error' event that takes the server down, nor a wait for a 'drain' that never comes. It is not retried. */
      let erroreDelDisco = null; let alDisco = null;
      output = createWriteStreamImpl(`${target}.partial`, { flags: offset > 0 ? 'a' : 'w' });
      output.on('error', (e) => { if (erroreDelDisco) return; erroreDelDisco = new HfDirectTransferError(`cannot write ${file.path} on this disk: ${e?.code ?? e?.message}`, 'HF_DISK_WRITE_FAILED'); alDisco?.(erroreDelDisco); attempt.abort(erroreDelDisco); });
      let received = offset; const reader = response.body.getReader ? response.body.getReader() : null;
      // a body longer than the file is another file: it stops at the first extra byte, before writing it (review 01/12, G2)
      const piece = async (bytes) => { watch(); if (received + bytes.length > file.bytes) fail(`download is longer than ${file.bytes} bytes`, 'CHECKSUM_MISMATCH'); if (!output.write(bytes)) { await new Promise((resolveWrite, rejectWrite) => { alDisco = rejectWrite; output.once('drain', resolveWrite); }); alDisco = null; } received += bytes.length; record.bytes = record.baseBytes + received; record.progress = Math.min(99, Math.round((record.bytes / request.bytes) * 100)); };
      if (reader) { while (true) { const { value, done } = await reader.read(); if (done) break; if (value?.byteLength) await piece(Buffer.from(value)); } } else { for await (const chunk of response.body) await piece(Buffer.from(chunk)); }
      await new Promise((resolveClose, rejectClose) => { if (erroreDelDisco) { rejectClose(erroreDelDisco); return; } alDisco = rejectClose; output.once('close', resolveClose); output.end(); });
      if (received !== file.bytes) fail(`download ended at ${received} of ${file.bytes} bytes`, 'HF_DOWNLOAD_INCOMPLETE');
    } catch (error) {
      attempt.abort(error);
      if (output && !output.closed) await new Promise((resolveClose) => { output.once('close', resolveClose); output.destroy(); });
      if (error?.code === 'CHECKSUM_MISMATCH') await rm(`${target}.partial`, { force: true }); // nothing of another file is worth resuming
      throw error; // Node's fetch rejects with the abort reason, so a stall arrives here as HF_DOWNLOAD_STALLED
    } finally { clearTimeout(timer); }
    await (await import('node:fs/promises')).rename(`${target}.partial`, target); await rm(identita, { force: true }); record.baseBytes += file.bytes;
  }
  async function download(record) {
    const { request } = record;
    for (const file of request.files) {
      for (let tentativo = 0; ; tentativo += 1) {
        try { await downloadFile(record, file); break; } catch (error) {
          if (record.abort.signal.aborted || !RIPROVABILE(error)) throw error;
          if (tentativo >= retries) throw error.code ? error : new HfDirectTransferError('download interrupted', 'HF_DOWNLOAD_INCOMPLETE');
          await new Promise((resolveWait) => setTimeout(resolveWait, retryDelayMs));
        }
      }
    }
    record.state = 'verifying'; await verify(request); record.state = 'ready'; record.progress = 100; record.bytes = request.bytes; record.finishedAt = now().toISOString();
  }
  function pump() { while (active < maxConcurrent && queue.length) { const record = queue.shift(); active += 1; if (record.state === 'queued') record.state = 'running'; download(record).catch((error) => { if (!['paused', 'cancelled'].includes(record.state)) { record.state = 'failed'; record.reason = error.code || 'HF_DOWNLOAD_FAILED'; } }).finally(() => { active -= 1; pump(); }); } }
  async function start(value) {
    const request = validateManifest(value); const existing = await modelStore.inspect(request.id); if (existing && (existing.repo !== request.repo || existing.revision !== request.revision)) fail('existing transfer has different revision', 'HF_TRANSFER_COLLISION');
    if (existing?.state === 'ready') {
      const ready = { id: request.id, request: existing, state: 'ready', progress: 100, bytes: existing.bytes, baseBytes: existing.bytes, reason: null, startedAt: existing.updatedAt, abort: new AbortController() };
      records.set(request.id, ready);
      return status(request.id);
    }
    if (!existing) await modelStore.register({ ...request, state: 'incomplete', updatedAt: now().toISOString() });
    const previous = records.get(request.id); if (previous && ['queued', 'running', 'verifying'].includes(previous.state)) return status(request.id);
    const record = { id: request.id, request, state: 'queued', progress: 0, bytes: 0, baseBytes: 0, reason: null, startedAt: now().toISOString(), abort: new AbortController() }; records.set(request.id, record); queue.push(record); pump();
    return status(request.id);
  }
  // 06/09 B6.10: la coda a schermo dice il FILE e il repository, non l'id interno (`repo`, `file`, `name`, `finishedAt`)
  function status(id) { const record = records.get(id); return record ? { id: record.id, state: record.state, progress: record.progress, bytes: record.bytes, totalBytes: record.request.bytes, reason: record.reason, startedAt: record.startedAt, repo: record.request.repo ?? null, file: record.request.files?.[0]?.path ?? null, name: record.request.name ?? null, finishedAt: record.finishedAt ?? (record.state === 'ready' ? record.request.updatedAt ?? null : null) } : null; }
  async function pause(id) { const record = records.get(id); if (!record || !['queued', 'running'].includes(record.state)) return false; record.state = 'paused'; record.reason = 'PAUSED_BY_OWNER'; record.abort.abort(); return true; }
  async function resume(id) {
    /*
     * Row 88: «Download again» on a model whose weights are gone. The store says
     * `missing` while the record kept here may still say `ready`: the disk wins,
     * the stale record goes and the download starts over (`giaFinito` re-hashes
     * what is still there). A model imported from the computer has no repository
     * to download from: it is never restarted from here.
     */
    if (records.get(id)?.state === 'ready') {
      const suDisco = await modelStore.inspect(id);
      if (suDisco?.state !== LOCAL_MODEL_MISSING) return false; // the stale record goes; an imported model stops at the guard below
      records.delete(id);
    }
    const record = records.get(id);
    if (!record) {
      const manifest = await modelStore.inspect(id);
      if (!manifest || manifest.state === 'ready' || (manifest.state === LOCAL_MODEL_MISSING && manifest.repo === 'local-upload')) return false;
      return start(manifest);
    }
    if (!['paused', 'failed'].includes(record.state)) return false;
    return start(record.request);
  }
  async function cancel(id) {
    // row 58: a FAILED download can be removed too (its pieces, their identity, the manifest); before it answered false and stayed forever
    const record = records.get(id); if (!record || ['ready', 'cancelled'].includes(record.state)) return false;
    record.state = 'cancelled'; record.reason = 'CANCELLED_BY_OWNER'; record.abort.abort();
    await Promise.all(record.request.files.flatMap((file) => { const target = inside(rootDir, join(record.request.path, file.path)); return [rm(`${target}.partial`, { force: true }), rm(`${target}.partial.json`, { force: true })]; }));
    await modelStore.remove(record.id).catch(() => {});
    return true;
  }
  async function verifyById(id) { const record = records.get(id); const manifest = record?.request || await modelStore.inspect(id); if (!manifest) fail('model manifest not found', 'MODEL_NOT_FOUND'); return verify(manifest); }
  function validateImportMetadata(value) {
    if (!value || typeof value !== 'object' || Array.isArray(value) || typeof value.id !== 'string' || !LOCAL_ID.test(value.id)) fail('local model id is invalid', 'LOCAL_IMPORT_INVALID');
    if (typeof value.filename !== 'string' || value.filename.trim() === '' || value.filename.length > 240 || basename(value.filename) !== value.filename || value.filename.includes('\\') || value.filename.includes('/') || !/\.gguf$/iu.test(value.filename)) fail('local model filename is invalid', 'LOCAL_IMPORT_INVALID');
    /* 01/11/2026, condition of the Mobile on local vision: a projector is never a model (on the phone it got chosen alone, first in the list) */
    if (eProiettore(value.filename)) fail('this file is the image part of a model (mmproj), not a model', 'LOCAL_IMPORT_INVALID');
    if (value.expectedBytes !== undefined && (!Number.isSafeInteger(value.expectedBytes) || value.expectedBytes <= 0)) fail('local model size is invalid', 'LOCAL_IMPORT_INVALID');
    if (value.expectedBytes !== undefined && value.expectedBytes > maxImportBytes) fail('local model is too large', 'LOCAL_IMPORT_TOO_LARGE');
    if (value.name !== undefined && (typeof value.name !== 'string' || !LOCAL_NAME.test(value.name.trim()))) fail('local model name is invalid', 'LOCAL_IMPORT_INVALID');
    return { id: value.id, filename: value.filename, expectedBytes: value.expectedBytes ?? null, name: value.name?.trim() || null };
  }
  async function importStream(readable, metadata) {
    if (!readable || typeof readable[Symbol.asyncIterator] !== 'function') fail('local import stream is invalid', 'LOCAL_IMPORT_INVALID');
    const request = validateImportMetadata(metadata);
    if (await modelStore.inspect(request.id)) fail(`model ${request.id} already exists`, 'HF_TRANSFER_COLLISION');
    const target = inside(rootDir, join(request.id, request.filename));
    await mkdir(resolve(target, '..'), { recursive: true });
    const temporary = `${target}.partial-upload-${process.pid}-${Date.now()}`;
    const output = createWriteStream(temporary, { flags: 'wx' });
    const hash = createHash('sha256');
    let total = 0;
    let prefix = Buffer.alloc(0);
    let registered = false;
    try {
      for await (const chunk of readable) {
        const value = Buffer.from(chunk);
        if (!value.length) continue;
        total += value.length;
        if (total > maxImportBytes) fail('local model is too large', 'LOCAL_IMPORT_TOO_LARGE');
        if (request.expectedBytes !== null && total > request.expectedBytes) fail('local model size does not match', 'LOCAL_IMPORT_SIZE_MISMATCH');
        if (prefix.length < 4) prefix = Buffer.concat([prefix, value.subarray(0, 4 - prefix.length)]);
        hash.update(value);
        if (!output.write(value)) await once(output, 'drain');
      }
      await new Promise((resolveClose, rejectClose) => output.end((error) => error ? rejectClose(error) : resolveClose()));
      if (total === 0) fail('local model is empty', 'LOCAL_IMPORT_EMPTY');
      if (request.expectedBytes !== null && total !== request.expectedBytes) fail('local model size does not match', 'LOCAL_IMPORT_SIZE_MISMATCH');
      if (prefix.toString('ascii') !== 'GGUF') fail('local file is not a GGUF model', 'LOCAL_IMPORT_NOT_GGUF');
      const sha256 = hash.digest('hex');
      await (await import('node:fs/promises')).rename(temporary, target);
      const manifest = { id: request.id, repo: 'local-upload', revision: sha256, files: [{ path: request.filename, bytes: total, sha256 }], bytes: total, sha256, license: 'unknown', path: request.id, state: 'ready', updatedAt: now().toISOString() };
      try {
        await modelStore.register(manifest);
        registered = true;
        if (request.name && typeof modelStore.rename === 'function') await modelStore.rename(request.id, request.name);
      } catch (error) {
        await rm(target, { force: true }).catch(() => {});
        if (registered) await modelStore.remove?.(request.id).catch?.(() => {});
        throw error;
      }
      return (await modelStore.inspect(request.id)) || manifest;
    } catch (error) {
      output.destroy();
      await rm(temporary, { force: true }).catch(() => {});
      throw error;
    }
  }
  async function listStatuses() {
    for (const manifest of await modelStore.list()) {
      // Row 88: weights gone from a ready model is not a download to resume; the installed list offers «Download again».
      if (manifest.state === LOCAL_MODEL_MISSING) { if (records.get(manifest.id)?.state === 'ready') records.delete(manifest.id); continue; }
      if (records.has(manifest.id)) continue;
      if (manifest.state === 'ready') {
        records.set(manifest.id, { id: manifest.id, request: manifest, state: 'ready', progress: 100, bytes: manifest.bytes, baseBytes: manifest.bytes, reason: null, startedAt: manifest.updatedAt, abort: new AbortController() });
      } else {
        let bytes = 0;
        for (const file of manifest.files) { try { bytes += (await stat(`${inside(rootDir, join(manifest.path, file.path))}.partial`)).size; } catch {} }
        records.set(manifest.id, { id: manifest.id, request: manifest, state: 'paused', progress: Math.min(99, Math.round((bytes / manifest.bytes) * 100)), bytes, baseBytes: 0, reason: 'RECOVERED_AFTER_RESTART', startedAt: manifest.updatedAt, abort: new AbortController() });
      }
    }
    return [...records.keys()].map((id) => status(id)).filter(Boolean);
  }
  return Object.freeze({ start, status, listStatuses, pause, resume, cancel, verify: verifyById, importStream });
}
