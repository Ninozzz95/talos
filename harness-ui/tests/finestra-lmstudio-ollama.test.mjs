/*
 * F8 L2 (riga 42, cure a-c of decision 414): the REAL window of a model served by LM Studio or Ollama. Until today `lmstudio:` and
 * `ollama:` fell on the cloud's prudent window of 128.000 (`finestra-di-ripiego.mjs`): with a model loaded at 8K TALOS never said
 * «non entra» and compacted only after the engine refused.
 * Sources: LM Studio REST `GET /api/v1/models` → `models[].loaded_instances[].config.context_length` (lmstudio.ai/docs/developer/rest/list,
 * read 06/12/2026); Ollama `GET /api/ps` → `models[].context_length` (`api/types.go:1074`, `ProcessModelResponse`), and the Modelfile's
 * `num_ctx` from `POST /api/show` capped by the trained length, as the CLI does (`cli/src/runtime/model-profile.ts`, `ollamaWindow`).
 *   FE-01 the pure readers
 *   FE-02 a fake LM Studio at 8192: the window is 8192 through the host wiring, no «memory not known» row, the «non entra» rule fires
 *   FE-03 LM Studio switched off: the last window seen stays
 *   FE-04 the same for Ollama, with the Modelfile's num_ctx when the model is not loaded
 *   FE-05 other models are not its business; a never-seen external model stays on today's road (undefined)
 *   FE-06 the real server, switched on with TALOS_FINESTRA_MOTORI_ESTERNI=1: the window card of `lmstudio:x` says 8192 from the engine
 *   FE-07 the real server without the switch: today's prudent window (off until the live proof)
 */
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { mkdirSync, mkdtempSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

import { creaFinestraDellOspite, FINESTRA_PRUDENTE } from '../src/finestra-di-ripiego.mjs';
import { creaFinestraMotoriEsterni, finestraLmStudio, finestraOllamaPs, finestraOllamaShow } from '../src/finestra-motori-esterni.mjs';
import { pesoDellaRichiestaNuova } from '../src/kernel/richiesta-troppo-grande.mjs';
import { rimuoviCartellaDiProvaQuandoLibera } from './aiuto/rimuovi-cartella-di-prova.mjs';

const radice = fileURLToPath(new URL('..', import.meta.url));
const lmBody = (ctx, { chiave = 'qwen/qwen3-8b', istanza = chiave } = {}) => ({ models: [
  { type: 'llm', key: 'altro/modello', loaded_instances: [{ id: 'altro/modello', config: { context_length: 32_768 } }], max_context_length: 131_072 },
  { type: 'llm', key: chiave, loaded_instances: ctx ? [{ id: istanza, config: { context_length: ctx, parallel: 4 } }] : [], max_context_length: 262_144 },
] });

/*
 * Every fake server listens on a port the system picks (0) and the test reads it back: fixed ports (4992-4994) flaked when
 * another process held one of them (FE-11c read null instead of 8192, 1 run in 5).
 */
async function ascolta(t, server, porta = 0) {
  await new Promise((ok, ko) => { server.once('error', ko); server.listen(porta, '127.0.0.1', ok); });
  let chiuso = false;
  const chiudi = () => (chiuso ? Promise.resolve() : new Promise((ok) => { chiuso = true; server.closeAllConnections?.(); server.close(() => ok()); }));
  t.after(chiudi);
  const { port } = server.address();
  return { chiudi, porta: port, url: `http://127.0.0.1:${port}` };
}

/** A port free right now, for the real server (its explicit TALOS_HARNESS_UI_PORT must be a real port, never 0). */
async function portaLibera() {
  const server = createServer();
  await new Promise((ok, ko) => { server.once('error', ko); server.listen(0, '127.0.0.1', ok); });
  const { port } = server.address();
  await new Promise((ok) => { server.close(() => ok()); });
  return port;
}

/** A fake engine on 127.0.0.1 (a free port, or `porta` to reopen one); `rotte[path]` gives the JSON body (or a status number). */
async function motoreFinto(t, rotte, porta = 0) {
  const server = createServer((req, res) => {
    const path = new URL(req.url, 'http://x').pathname;
    let corpo = '';
    req.on('data', (d) => { corpo += d; });
    req.on('end', () => {
      const r = typeof rotte[path] === 'function' ? rotte[path](corpo) : rotte[path];
      if (r === undefined || typeof r === 'number') { res.writeHead(r ?? 404); res.end(); return; }
      res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify(r));
    });
  });
  return ascolta(t, server, porta);
}

test('FE-01 the pure readers: LM Studio loaded_instances, Ollama /api/ps and the Modelfile num_ctx', () => {
  assert.equal(finestraLmStudio(lmBody(8192), 'qwen/qwen3-8b'), 8192);
  assert.equal(finestraLmStudio(lmBody(8192, { istanza: 'qwen/qwen3-8b:2' }), 'qwen/qwen3-8b:2'), 8192, 'an instance id');
  assert.equal(finestraLmStudio(lmBody(null), 'qwen/qwen3-8b'), null, 'not loaded: never the trained maximum');
  for (const no of [null, {}, { models: 'x' }, lmBody(0), lmBody(-5), lmBody(1.5)]) assert.equal(finestraLmStudio(no, 'qwen/qwen3-8b'), null);
  const ps = { models: [{ name: 'llama3.2:latest', model: 'llama3.2:latest', context_length: 8192 }, { name: 'qwen3:8b', model: 'qwen3:8b', context_length: 40_960 }] };
  assert.equal(finestraOllamaPs(ps, 'qwen3:8b'), 40_960);
  assert.equal(finestraOllamaPs(ps, 'llama3.2:latest'), 8192);
  assert.equal(finestraOllamaPs(ps, 'llama3.2'), 8192, 'the tag «latest» is implied, as Ollama does');
  assert.equal(finestraOllamaPs(ps, 'mistral'), null);
  assert.equal(finestraOllamaPs({ models: [{ name: 'x', context_length: 0 }] }, 'x'), null);
  assert.equal(finestraOllamaShow({ parameters: 'stop "<|im_end|>"\nnum_ctx 6144\ntemperature 0.7', model_info: { 'qwen3.context_length': 40_960 } }), 6144);
  assert.equal(finestraOllamaShow({ parameters: 'num_ctx 99999', model_info: { 'qwen3.context_length': 40_960 } }), 40_960, 'capped by the trained length');
  assert.equal(finestraOllamaShow({ parameters: 'temperature 0.7', model_info: { 'qwen3.context_length': 40_960 } }), null, 'no num_ctx: the server default decides');
  assert.equal(finestraOllamaShow(null), null);
});

test('FE-02 a fake LM Studio at 8192: 8192 through the host wiring, no «memory not known» row, the «non entra» rule fires', async (t) => {
  const lm = await motoreFinto(t, { '/api/v1/models': lmBody(8192) });
  const esterni = creaFinestraMotoriEsterni({ baseUrlFn: () => `${lm.url}/v1` });
  assert.equal(esterni.get('lmstudio:qwen/qwen3-8b'), undefined, 'never seen: today\'s road until the first reading');
  assert.equal(await esterni.rinfresca('lmstudio:qwen/qwen3-8b'), 8192);
  const scelta = Object.assign(() => ({ finestra: FINESTRA_PRUDENTE, fonte: 'prudente' }), { senzaLaPersona: () => ({ finestra: FINESTRA_PRUDENTE, fonte: 'prudente' }) });
  const ospite = creaFinestraDellOspite({ scelta, finestraLocale: (m) => esterni.get(m) });
  assert.equal(ospite.finestra('lmstudio:qwen/qwen3-8b'), 8192);
  assert.equal(ospite.fonte('lmstudio:qwen/qwen3-8b'), null, 'a local engine never shows the «memory not known» row');
  assert.equal(ospite.perLaCarta('lmstudio:qwen/qwen3-8b').fonte, 'motore-locale');
  /* the kernel's «non entra»: the fixed frame alone (system + tools) at or over the window (`talosHarness.desktop-hotfix.mjs`, `tokensCornice >= linea`) */
  const messaggi = [{ role: 'system', content: 'regola del progetto. '.repeat(1800) }, { role: 'user', content: 'ciao' }];
  const peso = pesoDellaRichiestaNuova(messaggi);
  assert.ok(peso.tokensCornice >= ospite.finestra('lmstudio:qwen/qwen3-8b'), `non entra a 8192: cornice ${peso.tokensCornice}`);
  assert.ok(peso.tokensCornice < FINESTRA_PRUDENTE, 'with the old 128.000 the rule never fired');
});

test('FE-03 LM Studio switched off: the last window seen stays (and a model unloaded keeps it too)', async (t) => {
  const lm = await motoreFinto(t, { '/api/v1/models': lmBody(8192) });
  const esterni = creaFinestraMotoriEsterni({ baseUrlFn: () => lm.url, ttlMs: 0 });
  assert.equal(await esterni.rinfresca('lmstudio:qwen/qwen3-8b'), 8192);
  await lm.chiudi();
  assert.equal(await esterni.rinfresca('lmstudio:qwen/qwen3-8b'), null, 'nothing read');
  assert.equal(esterni.get('lmstudio:qwen/qwen3-8b'), 8192);
  await motoreFinto(t, { '/api/v1/models': lmBody(null) }, lm.porta);
  assert.equal(await esterni.rinfresca('lmstudio:qwen/qwen3-8b'), null);
  assert.equal(esterni.get('lmstudio:qwen/qwen3-8b'), 8192);
});

test('FE-04 Ollama: /api/ps for a loaded model, the Modelfile num_ctx otherwise, the last seen when it is off', async (t) => {
  let caricato = true;
  const ol = await motoreFinto(t, {
    '/api/ps': () => ({ models: caricato ? [{ name: 'qwen3:8b', model: 'qwen3:8b', context_length: 8192 }] : [] }),
    '/api/show': (corpo) => (JSON.parse(corpo).model === 'qwen3:8b' ? { parameters: 'num_ctx 6144', model_info: { 'qwen3.context_length': 40_960 } } : 404),
  });
  const esterni = creaFinestraMotoriEsterni({ baseUrlFn: (fonte) => (fonte === 'ollama' ? `${ol.url}/` : null), ttlMs: 0 });
  assert.equal(await esterni.rinfresca('ollama:qwen3:8b'), 8192);
  caricato = false;
  assert.equal(await esterni.rinfresca('ollama:qwen3:8b'), 6144, 'not loaded: the window Ollama will open it with');
  await ol.chiudi();
  assert.equal(await esterni.rinfresca('ollama:qwen3:8b'), null);
  assert.equal(esterni.get('ollama:qwen3:8b'), 6144);
});

test('FE-05 other models are not its business; get() starts one reading at a time in the background', async (t) => {
  let letture = 0;
  const lm = await motoreFinto(t, { '/api/v1/models': () => { letture += 1; return lmBody(8192); } });
  const esterni = creaFinestraMotoriEsterni({ baseUrlFn: () => lm.url });
  for (const m of ['local:qwen', 'openrouter:x/y', 'x/y', '', null, 'lmstudio:']) assert.equal(esterni.get(m), undefined, String(m));
  assert.equal(esterni.get('lmstudio:qwen/qwen3-8b'), undefined);
  assert.equal(esterni.get('lmstudio:qwen/qwen3-8b'), undefined, 'a second call while the first reading is in flight');
  for (let i = 0; i < 50 && esterni.get('lmstudio:qwen/qwen3-8b') === undefined; i += 1) await new Promise((r) => { setTimeout(r, 20); });
  assert.equal(esterni.get('lmstudio:qwen/qwen3-8b'), 8192);
  assert.equal(letture, 1, 'one reading, not one per call');
  const [a, b] = await Promise.all([esterni.rinfresca('lmstudio:qwen/qwen3-8b'), esterni.rinfresca('lmstudio:qwen/qwen3-8b')]);
  assert.deepEqual([a, b, letture], [8192, 8192, 2], 'two readings asked together share one request');
});

test('FE-05b a reading is stale after ttlMs, not before (one reading per model every 15 s at most)', async (t) => {
  let letture = 0; let adesso = 1_000;
  const lm = await motoreFinto(t, { '/api/v1/models': () => { letture += 1; return lmBody(8192); } });
  const esterni = creaFinestraMotoriEsterni({ baseUrlFn: () => lm.url, now: () => adesso, ttlMs: 10 });
  await esterni.rinfresca('lmstudio:qwen/qwen3-8b');
  adesso = 1_009; esterni.get('lmstudio:qwen/qwen3-8b');
  await new Promise((r) => { setTimeout(r, 150); }); // a reading started by mistake would have reached the engine by now
  assert.equal(letture, 1, '9 ms later: still fresh');
  adesso = 1_010; esterni.get('lmstudio:qwen/qwen3-8b');
  await new Promise((r) => { setTimeout(r, 150); });
  esterni.get('lmstudio:qwen/qwen3-8b');
  await new Promise((r) => { setTimeout(r, 150); });
  assert.equal(letture, 2, '10 ms later: read again, once (the clock did not move after it)');
});

/** The real server with fake data folders, no key, the network closed, LM Studio at `motore`; `extra` is added to its environment. */
async function serverVero(t, motore, extra) {
  const dir = mkdtempSync(join(tmpdir(), 'talos-fe-'));
  const workspace = join(dir, 'workspace'); mkdirSync(workspace);
  const token = randomBytes(24).toString('hex');
  const porta = await portaLibera();
  const env = { ...process.env, TALOS_HARNESS_UI_PORT: String(porta), TALOS_HARNESS_UI_SEGRETI_DA: 'stdin', TALOS_HARNESS_UI_KEYRING: 'memoria',
    TALOS_CREDENTIAL_STORE: 'memory', TALOS_SCRATCH_DIR: join(dir, 'scratch'), TALOS_HARNESS_UI_SESSIONS_DIR: dir, TALOS_HARNESS_UI_PROJECT_DIRS: workspace,
    TALOS_DESKTOP_DATA_DIR: join(dir, 'desktop'), APPDATA: join(dir, 'AppData'), LOCALAPPDATA: join(dir, 'LocalAppData'), ...extra };
  for (const k of ['OPENROUTER_API_KEY', 'OPENAI_API_KEY', 'ANTHROPIC_API_KEY', 'GEMINI_API_KEY', 'HF_TOKEN', 'TALOS_FINESTRA_MOTORI_ESTERNI']) if (!(k in extra)) delete env[k];
  const figlio = spawn(process.execPath, ['--import', pathToFileURL(join(radice, 'tests', 'aiuto', 'rete-chiusa.mjs')).href, 'server.mjs'], { cwd: radice, windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'], env });
  t.after(async () => { if (figlio.exitCode === null && figlio.signalCode === null) { const fine = new Promise((r) => { figlio.once('exit', r); }); figlio.kill(); await fine; } await rimuoviCartellaDiProvaQuandoLibera(dir); }); // a child of the server can hold the folder a little longer
  figlio.stdin.end(`TALOS_HARNESS_UI_TOKEN=${token}\n`);
  figlio.stdout.resume(); figlio.stderr.resume();
  const headers = { Cookie: `talos_token=${token}`, 'Content-Type': 'application/json' };
  const base = `http://127.0.0.1:${porta}/api/v1`;
  let pronto = false;
  for (let i = 0; i < 300 && !pronto; i += 1) {
    if (figlio.exitCode !== null) throw new Error(`il server è uscito con ${figlio.exitCode}`);
    try { pronto = (await fetch(`${base}/providers/lmstudio/runtime`, { headers, signal: AbortSignal.timeout(500) })).status === 200; } catch { /* non ancora */ }
    if (!pronto) await new Promise((r) => { setTimeout(r, 100); });
  }
  assert.ok(pronto, 'il server di prova risponde');
  const r = await fetch(`${base}/providers/lmstudio/runtime`, { method: 'POST', headers, body: JSON.stringify({ endpoint: motore }) });
  assert.equal(r.status, 200, await r.text());
  const carta = async (modello) => (await (await fetch(`${base}/context-settings/model-window?model=${encodeURIComponent(modello)}`, { headers })).json()).data;
  return { carta, base, headers };
}

test('FE-06 the real server with TALOS_FINESTRA_MOTORI_ESTERNI=1: the window card of an LM Studio model says 8192 from the engine', { timeout: 90_000 }, async (t) => {
  const lm = await motoreFinto(t, { '/api/v1/models': lmBody(8192) });
  const s = await serverVero(t, lm.url, { TALOS_FINESTRA_MOTORI_ESTERNI: '1' });
  let c = await s.carta('lmstudio:qwen/qwen3-8b');
  for (let i = 0; i < 50 && c.finestra !== 8192; i += 1) { await new Promise((r) => { setTimeout(r, 100); }); c = await s.carta('lmstudio:qwen/qwen3-8b'); }
  assert.deepEqual({ finestra: c.finestra, fonte: c.fonte }, { finestra: 8192, fonte: 'motore-locale' });
});

test('FE-07 the real server without the switch: today\'s prudent window, unchanged until the live proof', { timeout: 90_000 }, async (t) => {
  const lm = await motoreFinto(t, { '/api/v1/models': lmBody(8192) });
  const s = await serverVero(t, lm.url, {});
  await new Promise((r) => { setTimeout(r, 500); });
  const c = await s.carta('lmstudio:qwen/qwen3-8b');
  assert.deepEqual({ finestra: c.finestra, fonte: c.fonte }, { finestra: FINESTRA_PRUDENTE, fonte: 'prudente' });
});

/*
 * Round 2 (review points 6 and 7): the holes the review's mutants found (R15, R23, R24, R25), and LM Studio's key.
 *   FE-08 a body over 4 MB is never parsed (R23)          FE-09 a redirect is never followed, even to a real engine (R24)
 *   FE-10 an address that is not http(s) is never fetched (R25)
 *   FE-11 LM Studio with «Require authentication»: the key TALOS keeps for it goes as a Bearer header (`auth` of the registry,
 *         `provider-registry.mjs`); without it the window stays on today's road, never a wrong number
 *   FE-06b the real server sends the key saved in its keychain (the wiring in `server.mjs`)
 */
test('FE-01b the model key finds its first loaded instance when the instance has its own id (R15)', () => {
  assert.equal(finestraLmStudio(lmBody(8192, { istanza: 'qwen/qwen3-8b:2' }), 'qwen/qwen3-8b'), 8192);
  assert.equal(finestraLmStudio(lmBody(8192, { istanza: 'qwen/qwen3-8b:2' }), 'qwen/qwen3-8b:3'), null, 'another instance id: nothing');
});

test('FE-08 a body over 4 MB is dropped before parsing: nothing read, the window stays unknown (R23)', async (t) => {
  const grande = { ...lmBody(8192), riempitivo: 'x'.repeat(4 * 1024 * 1024 + 16) };
  const lm = await motoreFinto(t, { '/api/v1/models': grande });
  const esterni = creaFinestraMotoriEsterni({ baseUrlFn: () => lm.url });
  assert.equal(await esterni.rinfresca('lmstudio:qwen/qwen3-8b'), null);
  assert.equal(esterni.get('lmstudio:qwen/qwen3-8b'), undefined);
});

test('FE-09 a redirect is never followed, even when it points at an engine that answers (R24)', async (t) => {
  const vero = await motoreFinto(t, { '/api/v1/models': lmBody(4096) });
  const rimando = await ascolta(t, createServer((req, res) => { res.writeHead(302, { Location: `${vero.url}/api/v1/models` }); res.end(); }));
  const esterni = creaFinestraMotoriEsterni({ baseUrlFn: () => rimando.url });
  assert.equal(await esterni.rinfresca('lmstudio:qwen/qwen3-8b'), null);
});

test('FE-10 an address that is not http(s) is never fetched (R25)', async () => {
  for (const indirizzo of ['ftp://127.0.0.1:4993', 'file:///C:/finto', '127.0.0.1:4993', 'javascript:alert(1)', '']) {
    let chiamate = 0;
    const esterni = creaFinestraMotoriEsterni({ baseUrlFn: () => indirizzo, fetchImpl: async () => { chiamate += 1; return new Response(JSON.stringify(lmBody(8192))); } });
    assert.equal(await esterni.rinfresca('lmstudio:qwen/qwen3-8b'), null, indirizzo);
    assert.equal(chiamate, 0, indirizzo);
  }
});

const conChiave = (atteso, corpo) => (req, res) => {
  if (req.headers.authorization !== `Bearer ${atteso}`) { res.writeHead(401); res.end(); return; }
  res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify(corpo));
};
const lmStudioConChiave = (t, chiave) => ascolta(t, createServer((req, res) => conChiave(chiave, lmBody(8192))(req, res)));

test('FE-11 LM Studio asking for a key: the key goes as Bearer; without it nothing is read and the prudent road stays', async (t) => {
  const lm = await lmStudioConChiave(t, 'sk-lm-prova-0123456789');
  const senza = creaFinestraMotoriEsterni({ baseUrlFn: () => lm.url });
  assert.equal(await senza.rinfresca('lmstudio:qwen/qwen3-8b'), null);
  const chieste = [];
  const con = creaFinestraMotoriEsterni({ baseUrlFn: () => lm.url, chiaveFn: (fonte) => { chieste.push(fonte); return fonte === 'lmstudio' ? 'sk-lm-prova-0123456789' : null; } });
  assert.equal(await con.rinfresca('lmstudio:qwen/qwen3-8b'), 8192);
  assert.deepEqual(chieste, ['lmstudio']);
  const rotta = creaFinestraMotoriEsterni({ baseUrlFn: () => lm.url, chiaveFn: () => { throw new Error('portachiavi chiuso'); } });
  assert.equal(await rotta.rinfresca('lmstudio:qwen/qwen3-8b'), null, 'a keychain that throws: read without a key, refused, never a crash');
});

test('FE-11b a keychain that throws reads without a key (an engine that asks none still answers); Ollama gets the key too', async (t) => {
  const lm = await motoreFinto(t, { '/api/v1/models': lmBody(8192) });
  const rotta = creaFinestraMotoriEsterni({ baseUrlFn: () => lm.url, chiaveFn: () => { throw new Error('portachiavi chiuso'); } });
  assert.equal(await rotta.rinfresca('lmstudio:qwen/qwen3-8b'), 8192);
  const server = createServer((req, res) => {
    if (req.headers.authorization !== 'Bearer ol-prova') { res.writeHead(401); res.end(); return; }
    const path = new URL(req.url, 'http://x').pathname;
    let corpo = ''; req.on('data', (d) => { corpo += d; });
    req.on('end', () => {
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify(path === '/api/ps' ? { models: [{ name: 'qwen3:8b', model: 'qwen3:8b', context_length: 8192 }] } : { parameters: 'num_ctx 6144', model_info: { 'qwen3.context_length': 40_960 } }));
    });
  });
  const motoreOl = await ascolta(t, server);
  const ol = creaFinestraMotoriEsterni({ baseUrlFn: () => motoreOl.url, chiaveFn: () => 'ol-prova' });
  assert.equal(await ol.rinfresca('ollama:qwen3:8b'), 8192, '/api/ps carries the key');
  assert.equal(await ol.rinfresca('ollama:llama3:8b'), 6144, '/api/show carries the key (a model that is not loaded)');
});

/*
 * Round 3 (review V2-17, V2-18, V2-19): each engine is asked its OWN key; a key with spaces goes trimmed; a key that is not a
 * string never becomes a header.
 */
test('FE-11c Ollama never gets the key of LM Studio; a key with spaces goes trimmed, one that is not a string goes nowhere', async (t) => {
  const visti = [];
  const server = createServer((req, res) => {
    visti.push(req.headers.authorization ?? null);
    const path = new URL(req.url, 'http://x').pathname;
    req.resume();
    req.on('end', () => {
      if (path === '/api/v1/models') { res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify(lmBody(8192))); return; }
      res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify({ models: [{ name: 'qwen3:8b', model: 'qwen3:8b', context_length: 8192 }] }));
    });
  });
  const s4 = await ascolta(t, server);
  const chieste = [];
  const perFonte = creaFinestraMotoriEsterni({ baseUrlFn: () => s4.url, chiaveFn: (fonte) => { chieste.push(fonte); return fonte === 'lmstudio' ? 'sk-lm-prova-0123456789' : null; } });
  assert.equal(await perFonte.rinfresca('ollama:qwen3:8b'), 8192);
  assert.deepEqual({ chieste, visti }, { chieste: ['ollama'], visti: [null] }, 'Ollama is asked its own key, and gets none');
  visti.length = 0;
  const spazi = creaFinestraMotoriEsterni({ baseUrlFn: () => s4.url, chiaveFn: () => '  sk-lm-prova  ' });
  assert.equal(await spazi.rinfresca('lmstudio:qwen/qwen3-8b'), 8192);
  assert.deepEqual(visti, ['Bearer sk-lm-prova'], 'trimmed (V2-17)');
  for (const strana of [42, { chiave: 'x' }, ['sk'], true, '   ']) {
    visti.length = 0;
    const altra = creaFinestraMotoriEsterni({ baseUrlFn: () => s4.url, chiaveFn: () => strana });
    assert.equal(await altra.rinfresca('lmstudio:qwen/qwen3-8b'), 8192, String(strana));
    assert.deepEqual(visti, [null], `no header for ${JSON.stringify(strana)} (V2-18)`);
  }
});

test('FE-06b the real server sends the LM Studio key of its keychain to read the window', { timeout: 90_000 }, async (t) => {
  const lm = await lmStudioConChiave(t, 'sk-lm-prova-0123456789');
  const s = await serverVero(t, lm.url, { TALOS_FINESTRA_MOTORI_ESTERNI: '1' });
  const r = await fetch(`${s.base}/providers/lmstudio/key`, { method: 'POST', headers: s.headers, body: JSON.stringify({ key: 'sk-lm-prova-0123456789' }) });
  assert.equal(r.status, 200, await r.text());
  let c = await s.carta('lmstudio:qwen/qwen3-8b');
  for (let i = 0; i < 50 && c.finestra !== 8192; i += 1) { await new Promise((ok) => { setTimeout(ok, 100); }); c = await s.carta('lmstudio:qwen/qwen3-8b'); }
  assert.deepEqual({ finestra: c.finestra, fonte: c.fonte }, { finestra: 8192, fonte: 'motore-locale' });
});
