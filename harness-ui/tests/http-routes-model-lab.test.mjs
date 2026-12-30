import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import test from 'node:test';
import { AREE } from '../frontend/src/i18n/testi/index.js';

import { createHttpApp } from '../src/http-app.mjs';

async function listen(t, capacitaMacchinaFn, extra = {}) {
  const server = createServer(createHttpApp({ senzaGettone: 'prove', staticHandler: async () => null, capacitaMacchinaFn, ...extra }));
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve); });
  t.after(() => new Promise((resolve) => server.close(resolve)));
  return `http://127.0.0.1:${server.address().port}`;
}

test('MODEL-LAB-HTTP-CAPACITY-01 restituisce la misura nella busta API standard', async (t) => {
  const base = await listen(t, async () => ({ schema: 'talos.model-lab.capacity/1', memory: { totalBytes: 1, freeBytes: 2 }, storage: { totalBytes: 3, availableBytes: 4, reserveBytes: 5, allocatableBytes: 0 }, runtime: { status: 'unconfigured' } }));
  const response = await fetch(`${base}/api/v1/model-lab/capacity`);
  const body = await response.json();
  assert.equal(response.status, 200);
  assert.equal(body.ok, true);
  assert.equal(body.data.schema, 'talos.model-lab.capacity/1');
});

test('MODEL-LAB-HTTP-UNAVAILABLE-01 non inventa capacità quando la dipendenza manca', async (t) => {
  const base = await listen(t, null);
  const response = await fetch(`${base}/api/v1/model-lab/capacity`);
  const body = await response.json();
  assert.equal(response.status, 404);
  assert.equal(body.error.code, 'REPORT_UNAVAILABLE');
});

test('MODEL-LAB-HTTP-QUERY-01 rifiuta query non dichiarate', async (t) => {
  const base = await listen(t, async () => ({}));
  const response = await fetch(`${base}/api/v1/model-lab/capacity?refresh=1`);
  assert.equal(response.status, 400);
});

test('HTTP-LOCAL-RUNTIME-01 espone solo lo stato osservato degli adapter locali', async (t) => {
  const base = await listen(t, null, { localRuntimes: {
    ollama: {
      detect: async () => ({ provider: 'ollama', state: 'observed', baseUrl: 'http://127.0.0.1:11434' }),
      listModels: async () => [{ id: 'qwen3:8b', name: 'qwen3:8b', source: 'ollama', context: { state: 'observed', value: 65536 } }],
    },
    lmstudio: { detect: async () => ({ provider: 'lmstudio', state: 'unknown', baseUrl: 'http://127.0.0.1:1234' }) },
  } });
  const response = await fetch(`${base}/api/v1/runtime`);
  const body = await response.json();
  assert.equal(response.status, 200);
  assert.deepEqual(body.data.items.map(({ runtimeId, state }) => ({ runtimeId, state })), [
    { runtimeId: 'ollama', state: 'observed' }, { runtimeId: 'lmstudio', state: 'unknown' },
  ]);
  assert.deepEqual(body.data.items[0].models, [{ id: 'qwen3:8b', name: 'qwen3:8b', source: 'ollama', context: { state: 'observed', value: 65536 } }]);
  assert.deepEqual(body.data.items[1].models, []);
});

test('HTTP-LOCAL-RUNTIME-MODELS-ERROR-01 dichiara il fallimento catalogo senza perdere lo stato osservato', async (t) => {
  const base = await listen(t, null, { localRuntimes: {
    ollama: {
      detect: async () => ({ provider: 'ollama', state: 'observed', baseUrl: 'http://127.0.0.1:11434' }),
      listModels: async () => { const error = new Error('catalogo rotto'); error.code = 'RUNTIME_RESPONSE_INVALID'; throw error; },
    },
  } });
  const body = await (await fetch(`${base}/api/v1/runtime`)).json();
  assert.equal(body.data.items[0].state, 'observed');
  assert.deepEqual(body.data.items[0].models, []);
  assert.equal(body.data.items[0].modelsError, 'RUNTIME_RESPONSE_INVALID');
});

test('HTTP-LOCAL-MODEL-01 elenca modelli dal catalogo locale e carica con runtime scelto', async (t) => {
  let loaded;
  const base = await listen(t, null, {
    localModelStore: { list: async () => [{ id: 'qwen3', state: 'ready' }] },
    localRuntimes: { lmstudio: { load: async (modelId, options) => { loaded = { modelId, options }; return { state: 'loaded' }; } } },
  });
  const list = await (await fetch(`${base}/api/v1/local-models`)).json();
  assert.deepEqual(list.data.items, [{ id: 'qwen3', state: 'ready' }]);
  const load = await fetch(`${base}/api/v1/runtime/load`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ runtimeId: 'lmstudio', modelId: 'qwen3', contextLength: 4096 }) });
  assert.equal(load.status, 200);
  assert.deepEqual(loaded, { modelId: 'qwen3', options: { contextLength: 4096 } });
});

test('HTTP-LOCAL-CANCEL-01 delega il cancel alla sessione e rifiuta id sconosciuti', async (t) => {
  const calls = [];
  const base = await listen(t, null, { sessionRegistry: { ferma: (id) => { calls.push(id); return id === 'ok'; } } });
  const ok = await fetch(`${base}/api/v1/sessions/ok/cancel`, { method: 'POST', body: '{}' });
  assert.equal(ok.status, 200);
  assert.deepEqual(calls, ['ok']);
  const missing = await fetch(`${base}/api/v1/sessions/missing/cancel`, { method: 'POST', body: '{}' });
  assert.equal(missing.status, 404);
});

test('HTTP-LOCAL-SESSION-01 inoltra provider/runtime/model e consenso senza passare da OpenRouter', async (t) => {
  let request;
  const base = await listen(t, null, { sessionRegistry: {
    avvia: (taskId, options) => { request = { taskId, options }; return { sessionId: 'local-session' }; },
  } });
  const response = await fetch(`${base}/api/v1/sessions`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ taskId: 'task-vero', provider: 'local', runtimeId: 'ollama', modelId: 'qwen3:8b', fallbackConsent: true }) });
  assert.equal(response.status, 200);
  assert.equal(request.taskId, 'task-vero');
  assert.deepEqual(request.options, { modelloScelto: null, modelloPlannerScelto: null, reasoningScelto: null, fasciaVeloceScelta: false, mobile: false, permessiScelto: null, permessiPerAttrezzoScelto: null, modalitaOperativaScelta: null, provider: 'local', runtimeId: 'ollama', modelId: 'qwen3:8b', fallbackConsent: true, dispositivoDelGiro: null }); // null = the computer guides the turn (mano-del-dispositivo.mjs)
});

test('MODEL-LAB-HTTP-MODEL-ACTIONS-01 espone rinomina, copia percorso relativo ed eliminazione', async (t) => {
  const calls = [];
  const store = {
    list: async () => [{ id: 'qwen3', name: 'Qwen', path: 'qwen3/model.gguf', state: 'ready' }],
    rename: async (id, name) => { calls.push(['rename', id, name]); return { id, name, path: 'qwen3/model.gguf', state: 'ready' }; },
    remove: async (id) => { calls.push(['delete', id]); return true; },
    inspect: async (id) => ({ id, path: 'qwen3/model.gguf', state: 'ready' }),
  };
  const base = await listen(t, null, { localModelStore: store });
  const rename = await fetch(`${base}/api/v1/local-models/qwen3/rename`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name: 'Qwen locale' }) });
  assert.equal(rename.status, 200);
  assert.equal((await rename.json()).data.name, 'Qwen locale');
  const copy = await fetch(`${base}/api/v1/local-models/qwen3/copy-path`, { method: 'POST', body: '{}' });
  assert.equal(copy.status, 200);
  assert.equal((await copy.json()).data.path, 'qwen3/model.gguf');
  const deletion = await fetch(`${base}/api/v1/local-models/qwen3/delete`, { method: 'POST', body: '{}' });
  assert.equal(deletion.status, 200);
  assert.deepEqual(calls, [['rename', 'qwen3', 'Qwen locale'], ['delete', 'qwen3']]);
});

test('MODEL-LAB-HTTP-FIT-01 espone il probe "prima di load" (fit), busta API standard', async (t) => {
  let received;
  const base = await listen(t, null, { localRuntimeProbe: {
    fit: async (modelId, options) => { received = { modelId, options }; return { modelId, profile: 'agent', state: 'compatible', reason: 'fits' }; },
  } });
  const response = await fetch(`${base}/api/v1/local-models/qwen3/fit`);
  const body = await response.json();
  assert.equal(response.status, 200);
  assert.equal(body.ok, true);
  assert.equal(body.data.state, 'compatible');
  assert.deepEqual(received, { modelId: 'qwen3', options: {} });
});

test('MODEL-LAB-HTTP-FIT-02 inoltra profile e contextTokens dalla query', async (t) => {
  let received;
  const base = await listen(t, null, { localRuntimeProbe: {
    fit: async (modelId, options) => { received = { modelId, options }; return { modelId, profile: options.profile, state: 'compatible' }; },
  } });
  const response = await fetch(`${base}/api/v1/local-models/qwen3/fit?profile=chat&contextTokens=8192`);
  assert.equal(response.status, 200);
  assert.deepEqual(received, { modelId: 'qwen3', options: { profile: 'chat', contextTokens: 8192 } });
});

test('MODEL-LAB-HTTP-FIT-03 propaga lo stato/motivo onesto quando il modello non ci sta (mai un "ok" travestito)', async (t) => {
  const base = await listen(t, null, { localRuntimeProbe: {
    fit: async () => ({ modelId: 'qwen3', profile: 'agent', state: 'blocked', reason: 'memory' }),
  } });
  const body = await (await fetch(`${base}/api/v1/local-models/qwen3/fit`)).json();
  assert.equal(body.data.state, 'blocked');
  assert.equal(body.data.reason, 'memory');
});

test('MODEL-LAB-HTTP-FIT-04 propaga un errore del probe (es. modello non trovato) come errore HTTP reale', async (t) => {
  const base = await listen(t, null, { localRuntimeProbe: {
    fit: async () => { const error = new Error('model x not found'); error.code = 'MODEL_NOT_FOUND'; throw error; },
  } });
  const response = await fetch(`${base}/api/v1/local-models/x/fit`);
  const body = await response.json();
  assert.equal(response.status, 404);
  assert.equal(body.error.code, 'MODEL_NOT_FOUND');
});

test('AL CONTRARIO — MODEL-LAB-HTTP-FIT-05 senza il probe configurato non finge una risposta, dichiara la dipendenza mancante', async (t) => {
  const base = await listen(t, null);
  const response = await fetch(`${base}/api/v1/local-models/qwen3/fit`);
  const body = await response.json();
  assert.equal(response.status, 503);
  assert.equal(body.error.code, 'RUNTIME_NOT_AVAILABLE');
});

test('AL CONTRARIO — MODEL-LAB-HTTP-FIT-06 un contextTokens non valido è rifiutato PRIMA di chiamare il probe', async (t) => {
  let called = false;
  const base = await listen(t, null, { localRuntimeProbe: { fit: async () => { called = true; return {}; } } });
  const response = await fetch(`${base}/api/v1/local-models/qwen3/fit?contextTokens=-4`);
  assert.equal(response.status, 400);
  assert.equal((await response.json()).error.code, 'FIT_INVALID');
  assert.equal(called, false);
});

test('AL CONTRARIO — MODEL-LAB-HTTP-FIT-07 un parametro di query sconosciuto è rifiutato, non ignorato in silenzio', async (t) => {
  const base = await listen(t, null, { localRuntimeProbe: { fit: async () => ({}) } });
  const response = await fetch(`${base}/api/v1/local-models/qwen3/fit?refresh=1`);
  assert.equal(response.status, 400);
  assert.equal((await response.json()).error.code, 'QUERY_INVALID');
});

test('MODEL-LAB-HTTP-QUALIFY-01 fa girare qualify() SOLO con consent:true esplicito nel corpo', async (t) => {
  let received;
  const base = await listen(t, null, { localRuntimeProbe: {
    qualify: async (options) => { received = options; return { modelId: options.modelId, state: 'qualified', performance: { ttftMs: { state: 'observed', value: 12 } } }; },
  } });
  const response = await fetch(`${base}/api/v1/local-models/qwen3/qualify`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ consent: true, profile: 'chat', contextTokens: 4096 }) });
  const body = await response.json();
  assert.equal(response.status, 200);
  assert.equal(body.data.state, 'qualified');
  assert.deepEqual(received, { modelId: 'qwen3', consent: true, profile: 'chat', contextTokens: 4096 });
});

test('AL CONTRARIO — MODEL-LAB-HTTP-QUALIFY-02 senza consent:true nel corpo, il consenso mandato al probe è false, non un default ottimista', async (t) => {
  let received;
  const base = await listen(t, null, { localRuntimeProbe: {
    qualify: async (options) => { received = options; const error = new Error('consent required'); error.code = 'PROBE_CONSENT_REQUIRED'; throw error; },
  } });
  const response = await fetch(`${base}/api/v1/local-models/qwen3/qualify`, { method: 'POST', body: '{}' });
  assert.equal(response.status, 400);
  assert.equal((await response.json()).error.code, 'PROBE_CONSENT_REQUIRED');
  assert.equal(received.consent, false);
});

test('AL CONTRARIO — MODEL-LAB-HTTP-QUALIFY-03 senza il probe configurato non finge una risposta', async (t) => {
  const base = await listen(t, null);
  const response = await fetch(`${base}/api/v1/local-models/qwen3/qualify`, { method: 'POST', body: '{"consent":true}' });
  assert.equal(response.status, 503);
  assert.equal((await response.json()).error.code, 'RUNTIME_NOT_AVAILABLE');
});

test('AL CONTRARIO — MODEL-LAB-HTTP-QUALIFY-04 propaga un fit incompatibile come errore reale, non un successo travestito', async (t) => {
  const base = await listen(t, null, { localRuntimeProbe: {
    qualify: async () => { const error = new Error('model fit is blocked'); error.code = 'MODEL_NOT_COMPATIBLE'; throw error; },
  } });
  const response = await fetch(`${base}/api/v1/local-models/qwen3/qualify`, { method: 'POST', body: '{"consent":true}' });
  assert.equal(response.status, 409);
  assert.equal((await response.json()).error.code, 'MODEL_NOT_COMPATIBLE');
});

test('MODEL-LAB-HTTP-HF-QUERY-01 inoltra filtri e cursore al client Hub', async (t) => {
  let received;
  const base = await listen(t, null, { hfHubClient: { searchModels: async (options) => { received = options; return { items: [], nextCursor: 'next' }; } } });
  const response = await fetch(`${base}/api/v1/huggingface/search?query=qwen&limit=10&cursor=abc&sort=likes&direction=1&author=org&filter=q4&filter=text-generation`);
  assert.equal(response.status, 200);
  assert.deepEqual(received, { query: 'qwen', limit: 10, cursor: 'abc', sort: 'likes', direction: '1', author: 'org', filters: ['q4', 'text-generation'] });
});

test('MODEL-LAB-HTTP-IMPORT-01 inoltra uno stream binario e metadata senza esporre percorsi locali', async (t) => {
  let received;
  const base = await listen(t, null, { localModelTransfer: {
    importStream: async (stream, metadata) => { const chunks = []; for await (const chunk of stream) chunks.push(Buffer.from(chunk)); received = { bytes: Buffer.concat(chunks), metadata }; return { id: metadata.id, state: 'ready' }; },
  } });
  const response = await fetch(`${base}/api/v1/local-models/import`, { method: 'POST', headers: { 'content-type': 'application/octet-stream', 'x-talos-model-id': 'local-gguf', 'x-talos-model-filename': 'model.gguf', 'x-talos-model-bytes': '4', 'x-talos-model-name': 'Modello locale' }, body: Buffer.from('GGUF') });
  assert.equal(response.status, 200);
  assert.deepEqual(received, { bytes: Buffer.from('GGUF'), metadata: { id: 'local-gguf', filename: 'model.gguf', expectedBytes: 4, name: 'Modello locale' } });
});

test('MODEL-LAB-HTTP-IMPORT-02 rifiuta il vecchio JSON con sourcePath', async (t) => {
  const base = await listen(t, null, { localModelTransfer: { importStream: async () => ({}) } });
  const response = await fetch(`${base}/api/v1/local-models/import`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ sourcePath: 'C:\\\\segreto\\\\model.gguf' }) });
  assert.equal(response.status, 422);
  const body = await response.json();
  assert.equal(body.error.code, 'LOCAL_IMPORT_INVALID');
});

test('MODEL-LAB-HTTP-IMPORT-03 considera facoltativo il nome visualizzato', async (t) => {
  let metadata;
  const base = await listen(t, null, { localModelTransfer: { importStream: async (_stream, value) => { metadata = value; return { id: value.id, state: 'ready' }; } } });
  const response = await fetch(`${base}/api/v1/local-models/import`, { method: 'POST', headers: { 'content-type': 'application/octet-stream', 'x-talos-model-id': 'local-gguf', 'x-talos-model-filename': 'model.gguf', 'x-talos-model-bytes': '4' }, body: Buffer.from('GGUF') });
  assert.equal(response.status, 200);
  assert.deepEqual(metadata, { id: 'local-gguf', filename: 'model.gguf', expectedBytes: 4 });
});

/*
 * ⛔⛔⛔ 02/9 (notte) — questa rotta NON aveva un test, ed è per questo che
 * un'incoerenza vera è sopravvissuta: pretendeva `modelId` obbligatorio,
 * ma `unload()` in `local-runtime-llama-server.mjs` non prende argomenti e
 * fa `supervisor.stop()`. Peggio: il server non espone da nessuna parte
 * QUALE modello sia caricato (`status()` dà stato, porta e baseUrl), quindi
 * un chiamante onesto non poteva procurarselo — la rotta chiedeva un dato
 * inesistente e rispondeva sempre QUERY_INVALID.
 * Trovato provando dal vivo il pulsante «Libera la memoria» con un modello
 * VERAMENTE caricato.
 */
test('HTTP-RUNTIME-UNLOAD-01 — basta runtimeId: modelId è opzionale perché l’implementazione lo ignora', async (t) => {
  const chiamate = [];
  const base = await listen(t, null, {
    localRuntimes: { 'llama.cpp': { unload: async (modelId) => { chiamate.push(modelId); return { state: 'unavailable' }; } } },
  });
  const risposta = await fetch(`${base}/api/v1/runtime/unload`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ runtimeId: 'llama.cpp' }) });
  assert.equal(risposta.status, 200);
  assert.deepEqual((await risposta.json()).data, { state: 'unavailable' });
  assert.deepEqual(chiamate, [undefined], 'unload viene chiamata anche senza modelId');
});

test('HTTP-RUNTIME-UNLOAD-02 — AL CONTRARIO: senza runtimeId si rifiuta, e un modelId non stringa pure', async (t) => {
  // ⛔ `runtimeId` resta obbligatorio: è quello che sceglie su chi agire.
  const base = await listen(t, null, {
    localRuntimes: { 'llama.cpp': { unload: async () => ({ state: 'unavailable' }) } },
  });
  const senzaRuntime = await fetch(`${base}/api/v1/runtime/unload`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' });
  assert.equal(senzaRuntime.status, 400);
  const modelIdSbagliato = await fetch(`${base}/api/v1/runtime/unload`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ runtimeId: 'llama.cpp', modelId: 42 }) });
  assert.equal(modelIdSbagliato.status, 400, 'un modelId presente ma non stringa resta un errore');
});

test('HTTP-RUNTIME-UNLOAD-03 — un runtime sconosciuto non viene inventato', async (t) => {
  const base = await listen(t, null, { localRuntimes: { 'llama.cpp': { unload: async () => ({ state: 'unavailable' }) } } });
  const risposta = await fetch(`${base}/api/v1/runtime/unload`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ runtimeId: 'inesistente' }) });
  assert.notEqual(risposta.status, 200);
});

/*
 * ⭐⭐ 02/9 — DUE COLLISIONI che rispondevano `500 INTERNAL_ERROR`, cioè
 * «si è verificato un problema imprevisto»: falso, è previstissimo — è la
 * stessa cosa chiesta due volte. Il supervisor lanciava già
 * `RUNTIME_ALREADY_RUNNING`, ma il codice non era registrato e veniva
 * degradato; `HF_TRANSFER_COLLISION` era registrato ma senza status.
 * ⭐ Ricerca (http.dev/409, RFC 9110): 409 è «a conflict with the current
 * state of the target resource» — dice il perché ed è risolvibile.
 */
test('HTTP-COLLISIONE-409-01 — un runtime già acceso risponde 409, non 500', async (t) => {
  const base = await listen(t, null, {
    localRuntimes: { 'llama.cpp': { load: async () => { const e = new Error('runtime is already active'); e.code = 'RUNTIME_ALREADY_RUNNING'; throw e; } } },
  });
  const risposta = await fetch(`${base}/api/v1/runtime/load`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ runtimeId: 'llama.cpp', modelId: 'qwen3' }) });
  assert.equal(risposta.status, 409);
  const corpo = await risposta.json();
  assert.equal(corpo.error.code, 'RUNTIME_ALREADY_RUNNING');
  // ⛔ E il messaggio dice cosa fare, non «problema imprevisto».
  assert.match(corpo.error.message, /release it before/);
  assert.match(AREE.errori.it['RUNTIME_ALREADY_RUNNING.message'], /liberalo prima/, 'e in italiano lo dice il dizionario, dal codice');
});

test('HTTP-COLLISIONE-409-02 — AL CONTRARIO: un guasto VERO del runtime resta 500', async (t) => {
  // ⛔ Una collisione non è un guasto, ma un guasto non deve diventare una
  // collisione: un errore senza codice noto resta un errore del server.
  const base = await listen(t, null, {
    localRuntimes: { 'llama.cpp': { load: async () => { throw new Error('disco esploso'); } } },
  });
  const risposta = await fetch(`${base}/api/v1/runtime/load`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ runtimeId: 'llama.cpp', modelId: 'qwen3' }) });
  assert.equal(risposta.status, 500);
});

test('R62-12b the delete route answers MODEL_FILES_IN_USE (409) when the weights stayed on disk, never «deleted»', async (t) => {
  const store = {
    list: async () => [{ id: 'qwen3', name: 'Qwen', path: 'qwen3/model.gguf', state: 'ready' }],
    remove: async () => ({ tolto: false, motivo: 'EBUSY' }),
    inspect: async (id) => ({ id, path: 'qwen3/model.gguf', state: 'ready' }),
  };
  const base = await listen(t, null, { localModelStore: store });
  const deletion = await fetch(`${base}/api/v1/local-models/qwen3/delete`, { method: 'POST', body: '{}' });
  const body = await deletion.json();
  assert.equal(deletion.status, 409);
  assert.equal(body.ok, false);
  assert.equal(body.error.code, 'MODEL_FILES_IN_USE');
  assert.equal(body.data?.deleted, undefined);
});

/*
 * Row 62, the card of the two models (scheda 4, «come pi»: pi docs/llama-cpp.md:100). Opening a second model while another is open
 * asks «close the open one or keep both?», with the open model and its memory said; never a silent close, never
 * `RUNTIME_ALREADY_RUNNING`. «Keep both» only where the engine can hold two (the router); the choice travels back as `scelta`.
 */
function runtimeConUnoAperto({ aperto = { id: 'gemma', nome: 'Gemma 4', memoriaBytes: 5_000_000_000 }, insieme = false, inUso = [] } = {}) {
  const passi = [];
  const runtime = {
    inUso: () => inUso,
    load: async (modelId) => { passi.push(`load:${modelId}`); return { state: 'ready', modelId }; },
    apri: async (modelId) => { passi.push(`apri:${modelId}`); return { state: 'ready', modelId }; },
    unload: async () => { passi.push('unload'); return { state: 'idle' }; },
    aperto: () => aperto,
    insiemePossibile: () => insieme,
  };
  return { runtime, passi };
}
const caricaModello = (base, corpo) => fetch(`${base}/api/v1/runtime/load`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ runtimeId: 'llama.cpp', ...corpo }) });

test('R62-2M-a a second model with one open answers the choice card (open model and memory said), not RUNTIME_ALREADY_RUNNING, and closes nothing', async (t) => {
  const { runtime, passi } = runtimeConUnoAperto();
  const base = await listen(t, null, { localRuntimes: { 'llama.cpp': runtime } });
  const risposta = await caricaModello(base, { modelId: 'qwen3' });
  const corpo = await risposta.json();
  assert.equal(risposta.status, 409);
  assert.equal(corpo.error.code, 'LOCAL_MODEL_CHOICE_REQUIRED');
  assert.deepEqual(corpo.error.params, { aperto: 'Gemma 4', apertoId: 'gemma', memoriaBytes: 5_000_000_000, tieniPossibile: 0 });
  assert.deepEqual(passi, [], 'nothing closed and nothing opened before the person chooses');
  assert.match(AREE.errori.it['LOCAL_MODEL_CHOICE_REQUIRED.message'], /tutti e due/u);
});

test('R62-2M-b «close the open one»: unload first, then the new model opens', async (t) => {
  const { runtime, passi } = runtimeConUnoAperto();
  const base = await listen(t, null, { localRuntimes: { 'llama.cpp': runtime } });
  const risposta = await caricaModello(base, { modelId: 'qwen3', scelta: 'chiudi' });
  assert.equal(risposta.status, 200);
  assert.deepEqual(passi, ['unload', 'apri:qwen3']);
});

test('R62-2M-c «keep both» opens without closing where the engine can hold two; where it cannot, the card comes back and nothing moves', async (t) => {
  const conRouter = runtimeConUnoAperto({ insieme: true });
  const base = await listen(t, null, { localRuntimes: { 'llama.cpp': conRouter.runtime } });
  const tieni = await caricaModello(base, { modelId: 'qwen3', scelta: 'tieni' });
  assert.equal(tieni.status, 200);
  assert.deepEqual(conRouter.passi, ['apri:qwen3']);
  const prima = await caricaModello(base, { modelId: 'qwen3' });
  assert.equal((await prima.json()).error.params.tieniPossibile, 1);

  const singolo = runtimeConUnoAperto({ insieme: false });
  const base2 = await listen(t, null, { localRuntimes: { 'llama.cpp': singolo.runtime } });
  const rifiuto = await caricaModello(base2, { modelId: 'qwen3', scelta: 'tieni' });
  assert.equal(rifiuto.status, 409);
  assert.equal((await rifiuto.json()).error.code, 'LOCAL_MODEL_CHOICE_REQUIRED');
  assert.deepEqual(singolo.passi, []);
});

test('R62-2M-d AL CONTRARIO: no card when nothing is open or when the same model is asked again', async (t) => {
  const vuoto = runtimeConUnoAperto({ aperto: null });
  const base = await listen(t, null, { localRuntimes: { 'llama.cpp': vuoto.runtime } });
  assert.equal((await caricaModello(base, { modelId: 'qwen3' })).status, 200);
  assert.deepEqual(vuoto.passi, ['apri:qwen3']);

  const stesso = runtimeConUnoAperto({ aperto: { id: 'qwen3', nome: 'Qwen 3', memoriaBytes: null } });
  const base2 = await listen(t, null, { localRuntimes: { 'llama.cpp': stesso.runtime } });
  assert.equal((await caricaModello(base2, { modelId: 'qwen3' })).status, 200);
  assert.deepEqual(stesso.passi, ['apri:qwen3']);
});

/* 13/12/2026, the card of the two models (G2): «close and open» never closes a model that is still answering elsewhere, as `local_model`
   «free» already refuses (`fornitori-per-il-modello.mjs`); the card says so and the open model stays. */
test('CDM-c «chiudi» with the open model in use: 409 LOCAL_MODEL_IN_USE, nothing closed, nothing opened', async (t) => {
  const { runtime, passi } = runtimeConUnoAperto({ insieme: true, inUso: ['sessione-1'] });
  const base = await listen(t, null, { localRuntimes: { 'llama.cpp': runtime } });
  const risposta = await caricaModello(base, { modelId: 'qwen3', scelta: 'chiudi' });
  const corpo = await risposta.json();
  assert.equal(risposta.status, 409);
  assert.equal(corpo.error.code, 'LOCAL_MODEL_IN_USE');
  assert.deepEqual(corpo.error.params, { aperto: 'Gemma 4', apertoId: 'gemma', tieniPossibile: 1 });
  assert.deepEqual(passi, [], 'the open model stays and the new one is not opened');
  assert.match(AREE.errori.it['LOCAL_MODEL_IN_USE.message'], /in uso|sta ancora rispondendo/u);
  assert.match(AREE.errori.en['LOCAL_MODEL_IN_USE.message'], /still answering|in use/u);
  const libero = runtimeConUnoAperto({ inUso: [] });
  const base2 = await listen(t, null, { localRuntimes: { 'llama.cpp': libero.runtime } });
  assert.equal((await caricaModello(base2, { modelId: 'qwen3', scelta: 'chiudi' })).status, 200);
  assert.deepEqual(libero.passi, ['unload', 'apri:qwen3']);
});
