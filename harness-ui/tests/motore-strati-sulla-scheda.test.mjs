/*
 * F8 L1 (riga 107, Atomic punto 3): how many of the model's layers llama.cpp put on the graphics card, read from its own load line
 * («load_tensors: offloaded N/M layers to GPU»). Atomic reads the same line (`src/local-llm/server/partial-offload.ts:24-34`,
 * `parseGpuOffload`): a partial offload is a model that runs at a fraction of its speed with no sign of why.
 *   ST-01 the pure reader: the line gives { sulla, totali }; anything else, null
 *   ST-02 (round 2, review point 1) TALOS passes -ngl 99: llama.cpp prints min(ngl, n+1)/(n+1) (`src/llama-model.cpp:2113-2125`) and
 *         the fitter steps aside (`common/fit.cpp:550-551` thrown, `:996` printed). Those two lines, copied from the source: the measure,
 *         never a warning (the round-1 line «30/49 with -ngl 99» could not exist)
 *   ST-03 a mixture-of-experts model left to --fit with 30/49: the warning, in the status and the log, still read after 13 lines. The
 *         experts --fit moves stay inside «layers on the card» (`fit.cpp:634-652`, `n_part` counted in `n_layer`): fewer than all means
 *         whole layers on the processor — Atomic's case (`partial-offload.ts:1-9`, `:60-70`)
 *   ST-04 switched off (the default): nothing new in the status nor in the log
 *   ST-05 every layer on the card, on either road: the measure, no warning
 *   ST-06 a dense model that does not fit whole goes to -ngl 99 (the 03/09 measure): «49/49», no warning
 */
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';

import { createLlamaServerSupervisor as creaVero, stratiSullaScheda } from '../src/llama-server-supervisor.mjs';
import { conChiaveNelSupervisore } from './aiuto/motore-con-chiave.mjs';
import { rimuoviCartellaDiProva } from './aiuto/rimuovi-cartella-di-prova.mjs';

const createLlamaServerSupervisor = conChiaveNelSupervisore(creaVero);

function gguf(cartella, { esperti = 0 } = {}) {
  const parti = [];
  const u32 = (n) => { const b = Buffer.alloc(4); b.writeUInt32LE(n); parti.push(b); };
  const u64 = (n) => { const b = Buffer.alloc(8); b.writeBigUInt64LE(BigInt(n)); parti.push(b); };
  const str = (s) => { const b = Buffer.from(s, 'utf8'); u64(b.length); parti.push(b); };
  const kv = [['general.architecture', 8, 'prova'], ['prova.context_length', 4, 262_144], ['prova.embedding_length', 4, 2048], ['prova.block_count', 4, 48]];
  if (esperti) kv.push(['prova.expert_count', 4, esperti]);
  parti.push(Buffer.from('GGUF', 'ascii')); u32(3); u64(0); u64(kv.length);
  for (const [chiave, tipo, valore] of kv) { str(chiave); u32(tipo); if (tipo === 8) str(valore); else u32(valore); }
  const percorso = join(cartella, esperti ? 'moe.gguf' : 'denso.gguf');
  writeFileSync(percorso, Buffer.concat(parti));
  return percorso;
}

/** A fake engine. `tutto`: the fitter says the whole model fits at the default window (-ngl 99); else a MoE goes to --fit. */
function banco(t, { esperti = 0, tutto = false, avvisoStrati, env, gpuLayers = 99 } = {}) {
  const cartella = mkdtempSync(join(tmpdir(), 'strati-'));
  t.after(() => rimuoviCartellaDiProva(cartella));
  if (env !== undefined) {
    const prima = process.env.TALOS_MOTORE_STRATI;
    if (env === null) delete process.env.TALOS_MOTORE_STRATI; else process.env.TALOS_MOTORE_STRATI = env;
    t.after(() => { if (prima === undefined) delete process.env.TALOS_MOTORE_STRATI; else process.env.TALOS_MOTORE_STRATI = prima; });
  }
  const modelPath = gguf(cartella, { esperti });
  const figli = []; const argomenti = []; const log = [];
  const spawnImpl = (_b, a) => {
    const c = new EventEmitter(); c.stdout = new EventEmitter(); c.stderr = new EventEmitter();
    c.kill = () => { setImmediate(() => c.emit('close', 0)); return true; };
    figli.push(c); argomenti.push(a);
    return c;
  };
  const fetchImpl = async (url) => {
    if (String(url).endsWith('/props')) return { status: 200, ok: true, json: async () => ({ default_generation_settings: { n_ctx: 65_536 } }) };
    return { status: 200, ok: true };
  };
  const fitter = (_e, a) => (a.includes('--help') ? '' : (tutto ? '-c 65536 -ngl -1' : '-c 65536 -ngl 41 -ot "blk\\.38=CPU"'));
  const supervisor = createLlamaServerSupervisor({
    binaryPath: 'C:\\talos\\llama-vulkan\\llama-server.exe', motore: { variante: 'vulkan', dispositivi: [] },
    spawnImpl, fetchImpl, portAllocator: async () => 4990, pollIntervalMs: 1, gpuLayers, sondaBinario: fitter, attesaChiusuraMs: 50,
    registro: () => {}, ...(avvisoStrati === undefined ? {} : { avvisoStrati }),
  });
  supervisor.subscribeLogs(({ text }) => log.push(text));
  t.after(() => supervisor.stop());
  const riga = (testo) => figli.at(-1).stderr.emit('data', `${testo}\n`);
  return { supervisor, modelPath, argomenti, log, riga };
}

test('ST-01 the pure reader: «offloaded N/M layers to GPU» gives { sulla, totali }; anything else is null', () => {
  assert.deepEqual(stratiSullaScheda('load_tensors: offloaded 30/49 layers to GPU'), { sulla: 30, totali: 49 });
  assert.deepEqual(stratiSullaScheda('llm_load_tensors: offloaded 49/49 layers to GPU\r'), { sulla: 49, totali: 49 });
  assert.deepEqual(stratiSullaScheda('load_tensors: offloaded 0/49 layers to GPU'), { sulla: 0, totali: 49 });
  for (const no of ['', 'offloaded 3/0 layers to GPU', 'offloaded 0/0 layers to GPU', 'offloaded 50/49 layers to GPU', 'offloaded x/49 layers to GPU',
    'load_tensors: CPU_Mapped model buffer size', null, undefined, 42]) assert.equal(stratiSullaScheda(no), null, String(no));
});

/* The lines llama.cpp b12359 prints, built from the source formats: `LOG_WRN("%s: failed to fit params to free device memory: %s\n")`
   with the exception of `fit.cpp:551`, and `LLAMA_LOG_INFO("%s: offloaded %d/%d layers to GPU\n")` of `llama-model.cpp:2125`. */
const FIT_SI_RITIRA = 'common_fit_params: failed to fit params to free device memory: n_gpu_layers already set by user to 99, abort';
const caricate = (n, m) => `load_tensors: offloaded ${n}/${m} layers to GPU`;

test('ST-02 -ngl 99 given: llama.cpp\'s own lines (the fitter steps aside, «49/49») give the measure and never a warning', async (t) => {
  const b = banco(t, { tutto: true, avvisoStrati: true });
  await b.supervisor.start({ modelPath: b.modelPath });
  assert.ok(b.argomenti[0].includes('-ngl'), 'premise: the model is asked whole on the card');
  b.riga(FIT_SI_RITIRA);
  b.riga(caricate(49, 49));
  const s = b.supervisor.status();
  assert.deepEqual(s.stratiSullaScheda, { sulla: 49, totali: 49 });
  assert.equal('avvisoStrati' in s, false);
  assert.equal(b.log.some((r) => r.includes('[talos] GPU layers:')), false, b.log.join(''));
});

test('ST-03 a mixture-of-experts model left to --fit with 30/49: the warning reaches the status and the log, still after 13 lines', async (t) => {
  const b = banco(t, { esperti: 64, avvisoStrati: true });
  await b.supervisor.start({ modelPath: b.modelPath });
  assert.equal(b.argomenti[0].includes('-ngl'), false, 'premise: --fit decides the layers');
  b.riga(caricate(30, 49));
  for (let i = 0; i < 13; i++) b.riga(`srv  log line ${i}`);
  const s = b.supervisor.status();
  assert.deepEqual(s.stratiSullaScheda, { sulla: 30, totali: 49 });
  assert.deepEqual(s.avvisoStrati, { sulla: 30, totali: 49 });
  const avvisi = b.log.filter((r) => r.includes('[talos] GPU layers: 30 of 49 on the card, chosen by --fit'));
  assert.equal(avvisi.length, 1, b.log.join(''));
});

test('ST-04 switched off by default: no new field in the status and no new log line', async (t) => {
  const b = banco(t, { esperti: 64, env: null });
  await b.supervisor.start({ modelPath: b.modelPath });
  b.riga(caricate(30, 49));
  const s = b.supervisor.status();
  assert.equal('stratiSullaScheda' in s, false);
  assert.equal('avvisoStrati' in s, false);
  assert.equal(b.log.some((r) => r.includes('[talos] GPU layers: 30 of 49')), false);
});

test('ST-04b TALOS_MOTORE_STRATI=1 in the environment switches it on', async (t) => {
  const b = banco(t, { esperti: 64, env: '1' });
  await b.supervisor.start({ modelPath: b.modelPath });
  b.riga(caricate(30, 49));
  assert.deepEqual(b.supervisor.status().avvisoStrati, { sulla: 30, totali: 49 });
});

test('ST-05 every layer on the card on the -ngl road: the measure, no warning', async (t) => {
  const b = banco(t, { tutto: true, avvisoStrati: true });
  await b.supervisor.start({ modelPath: b.modelPath });
  b.riga(caricate(49, 49));
  const s = b.supervisor.status();
  assert.deepEqual(s.stratiSullaScheda, { sulla: 49, totali: 49 });
  assert.equal('avvisoStrati' in s, false);
  assert.equal(b.log.some((r) => r.includes('[talos] GPU layers:')), false);
});

test('ST-05b the --fit road with every layer on the card (only the experts moved): the measure, no warning', async (t) => {
  const b = banco(t, { esperti: 64, avvisoStrati: true });
  await b.supervisor.start({ modelPath: b.modelPath });
  b.riga(caricate(49, 49));
  const s = b.supervisor.status();
  assert.deepEqual(s.stratiSullaScheda, { sulla: 49, totali: 49 });
  assert.equal('avvisoStrati' in s, false);
  assert.equal(b.log.some((r) => r.includes('[talos] GPU layers: 49')), false, 'only today\'s «chosen by --fit» line, no warning');
});

test('ST-06 a dense model that does not fit whole goes to -ngl 99 (03/09 measure): llama.cpp says 49/49, no warning', async (t) => {
  const b = banco(t, { avvisoStrati: true });
  await b.supervisor.start({ modelPath: b.modelPath });
  assert.ok(b.argomenti[0].includes('-ngl'), 'premise: a dense model keeps -ngl 99');
  b.riga(FIT_SI_RITIRA);
  b.riga(caricate(49, 49));
  assert.equal('avvisoStrati' in b.supervisor.status(), false);
});

test('ST-07 the last load line counts, as in Atomic (`parseGpuOffload` keeps the last match): 49/49 then 30/49 gives 30/49', async (t) => {
  const b = banco(t, { esperti: 64, avvisoStrati: true });
  await b.supervisor.start({ modelPath: b.modelPath });
  b.riga(caricate(49, 49));
  b.riga(caricate(30, 49));
  assert.deepEqual(b.supervisor.status().stratiSullaScheda, { sulla: 30, totali: 49 });
});

test('ST-08 a smaller -ngl the person chose (20): llama.cpp prints min(20, 49)/49 = 20/49 on purpose, the measure and no warning', async (t) => {
  const b = banco(t, { esperti: 64, tutto: true, avvisoStrati: true, gpuLayers: 20 });
  await b.supervisor.start({ modelPath: b.modelPath });
  assert.ok(b.argomenti[0].join(' ').includes('-ngl 20'), 'premise: -ngl 20 given');
  b.riga(caricate(20, 49));
  const s = b.supervisor.status();
  assert.deepEqual(s.stratiSullaScheda, { sulla: 20, totali: 49 });
  assert.equal('avvisoStrati' in s, false);
  assert.equal(b.log.some((r) => r.includes('[talos] GPU layers: 20 of 49')), false);
});

test('ST-09 the processor road (no card asked, gpuLayers 0): «0/49» is the choice, never a warning', async (t) => {
  const b = banco(t, { esperti: 64, avvisoStrati: true, gpuLayers: 0 });
  await b.supervisor.start({ modelPath: b.modelPath });
  b.riga(caricate(0, 49));
  assert.equal('avvisoStrati' in b.supervisor.status(), false);
  assert.equal(b.log.some((r) => r.includes('[talos] GPU layers: 0 of 49')), false);
});

/*
 * ST-10 (round 2, live): llama.cpp b12359 prints «offloaded N/M layers to GPU» only at verbosity 4. libllama's INFO maps to TRACE
 * (`common/log.cpp:551`) and the default threshold is 3 (`common/common.h:563`): the real engine started with TALOS's arguments
 * never printed it (measured 06/12, `misura` folder of round 2: 10 lines at load, no «offloaded»; with `-lv 4`, «offloaded 17/17»
 * with -ngl 99 and «offloaded 3/17» with --fit and a high --fit-target). So the switch asks for `-lv 4`; off, nothing changes.
 */
test('ST-10 switched on, the engine is started with -lv 4 (the only verbosity that prints the load line); off, never', async (t) => {
  const acceso = banco(t, { esperti: 64, avvisoStrati: true });
  await acceso.supervisor.start({ modelPath: acceso.modelPath });
  const a = acceso.argomenti[0];
  assert.equal(a[a.indexOf('-lv') + 1], '4', a.join(' '));
  const spento = banco(t, { esperti: 64, avvisoStrati: false });
  await spento.supervisor.start({ modelPath: spento.modelPath });
  assert.equal(spento.argomenti[0].includes('-lv'), false);
});

test('ST-11 the REAL lines of b12359 at -lv 4 (copied from the live log): --fit 3/17 warns, -ngl 99 17/17 does not', async (t) => {
  const fit = banco(t, { esperti: 64, avvisoStrati: true });
  await fit.supervisor.start({ modelPath: fit.modelPath });
  fit.riga('0.00.413.150 I common_fit_params: successfully fit params to free device memory');
  fit.riga('0.00.500.185 I load_tensors: offloaded 3/17 layers to GPU');
  assert.deepEqual(fit.supervisor.status().avvisoStrati, { sulla: 3, totali: 17 });
  const ngl = banco(t, { tutto: true, avvisoStrati: true });
  await ngl.supervisor.start({ modelPath: ngl.modelPath });
  ngl.riga('0.00.151.899 I common_fit_params: successfully fit params to free device memory');
  ngl.riga('0.00.282.645 I load_tensors: offloaded 17/17 layers to GPU');
  assert.equal('avvisoStrati' in ngl.supervisor.status(), false);
});
