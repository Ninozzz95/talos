import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { mkdtemp, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';

import { GgufHeaderError, readGgufHeader } from '../src/gguf-header.mjs';
import { rimuoviCartellaDiProvaAttesa } from './aiuto/rimuovi-cartella-di-prova.mjs';

const VALUE_TYPE = { UINT8: 0, UINT32: 4, FLOAT32: 6, STRING: 8, ARRAY: 9, UINT64: 10 };

function u32le(n) { const b = Buffer.alloc(4); b.writeUInt32LE(n, 0); return b; }
function u64le(n) { const b = Buffer.alloc(8); b.writeBigUInt64LE(BigInt(n), 0); return b; }
function ggufString(s) { const body = Buffer.from(s, 'utf8'); return Buffer.concat([u64le(body.length), body]); }
function kvUint32(key, value) { return Buffer.concat([ggufString(key), u32le(VALUE_TYPE.UINT32), u32le(value)]); }
function kvString(key, value) { return Buffer.concat([ggufString(key), u32le(VALUE_TYPE.STRING), ggufString(value)]); }
function kvStringArray(key, values) {
  const elements = values.map((v) => ggufString(v));
  return Buffer.concat([ggufString(key), u32le(VALUE_TYPE.ARRAY), u32le(VALUE_TYPE.STRING), u64le(values.length), ...elements]);
}

// Real converters write per-layer head counts as an INT32 array (gguf-py constants.py get_type: int -> INT32).
function i32le(n) { const b = Buffer.alloc(4); b.writeInt32LE(n, 0); return b; }
function kvInt32Array(key, values) {
  return Buffer.concat([ggufString(key), u32le(VALUE_TYPE.ARRAY), u32le(5), u64le(values.length), ...values.map((v) => i32le(v))]);
}

function buildGguf({ version = 3, tensorCount = 0, entries = [] } = {}) {
  return Buffer.concat([
    Buffer.from('GGUF', 'ascii'),
    u32le(version),
    u64le(tensorCount),
    u64le(entries.length),
    ...entries,
  ]);
}

async function withFixture(buffer, run) {
  const dir = await mkdtemp(join(tmpdir(), 'gguf-header-test-'));
  const path = join(dir, 'model.gguf');
  await writeFile(path, buffer);
  try { return await run(path); } finally { await rimuoviCartellaDiProvaAttesa(dir); }
}

const VALID_ENTRIES = [
  kvString('general.architecture', 'testarch'),
  // Un array PRIMA delle chiavi che servono: prova che il cursore avanza
  // correttamente attraverso un valore composito, non solo attraverso scalari.
  kvStringArray('tokenizer.ggml.tokens', ['<pad>', '<eos>', 'ciao']),
  kvUint32('testarch.context_length', 4096),
  kvUint32('testarch.embedding_length', 64),
  kvUint32('testarch.block_count', 8),
];

test('legge un file GGUF minimo valido, costruito a mano byte per byte', async () => {
  const buffer = buildGguf({ entries: VALID_ENTRIES });
  await withFixture(buffer, async (path) => {
    const header = await readGgufHeader(path);
    assert.equal(header.magic, 'GGUF');
    assert.equal(header.version, 3);
    assert.equal(header.trainedContext, 4096);
    // pesi (dimensione file) + KV cache: 2 * blockCount(8) * ctx(4096) * embd(64) * 2 = 8_388_608
    assert.equal(header.estimatedWorkingBytes, buffer.length + 8_388_608);
  });
});

test('l\'ordine delle chiavi non conta — le stesse chiavi in un ordine diverso danno lo stesso risultato', async () => {
  const shuffled = [VALID_ENTRIES[2], VALID_ENTRIES[0], VALID_ENTRIES[3], VALID_ENTRIES[1], VALID_ENTRIES[4]];
  const buffer = buildGguf({ entries: shuffled });
  await withFixture(buffer, async (path) => {
    const header = await readGgufHeader(path);
    assert.equal(header.trainedContext, 4096);
  });
});

test('AL CONTRARIO — magic sbagliato viene rifiutato, mai interpretato come GGUF', async () => {
  const buffer = Buffer.concat([Buffer.from('FAKE', 'ascii'), u32le(3), u64le(0), u64le(0)]);
  await withFixture(buffer, async (path) => {
    await assert.rejects(() => readGgufHeader(path), (error) => {
      assert.ok(error instanceof GgufHeaderError);
      assert.equal(error.code, 'GGUF_HEADER_MAGIC_MISMATCH');
      return true;
    });
  });
});

test('AL CONTRARIO — una versione diversa da 3 viene rifiutata esplicitamente, non ignorata', async () => {
  const buffer = buildGguf({ version: 2, entries: VALID_ENTRIES });
  await withFixture(buffer, async (path) => {
    await assert.rejects(() => readGgufHeader(path), (error) => {
      assert.equal(error.code, 'GGUF_HEADER_VERSION_UNSUPPORTED');
      return true;
    });
  });
});

test('AL CONTRARIO — un file troncato a metà metadata fallisce onestamente, non legge byte a caso', async () => {
  const buffer = buildGguf({ entries: VALID_ENTRIES });
  const truncated = buffer.subarray(0, buffer.length - 5);
  await withFixture(truncated, async (path) => {
    await assert.rejects(() => readGgufHeader(path), (error) => {
      assert.equal(error.code, 'GGUF_HEADER_TRUNCATED');
      return true;
    });
  });
});

test('AL CONTRARIO — general.architecture mancante fallisce esplicitamente, mai un\'architettura inventata', async () => {
  const buffer = buildGguf({ entries: [kvUint32('qualcosa.altro', 1)] });
  await withFixture(buffer, async (path) => {
    await assert.rejects(() => readGgufHeader(path), (error) => {
      assert.equal(error.code, 'GGUF_HEADER_ARCHITECTURE_MISSING');
      return true;
    });
  });
});

test('AL CONTRARIO — context_length mancante per l\'architettura dichiarata fallisce, mai un numero a caso', async () => {
  const buffer = buildGguf({ entries: [kvString('general.architecture', 'testarch')] });
  await withFixture(buffer, async (path) => {
    await assert.rejects(() => readGgufHeader(path), (error) => {
      assert.equal(error.code, 'GGUF_HEADER_METADATA_MISSING');
      return true;
    });
  });
});

test('AL CONTRARIO — un tipo di valore metadata sconosciuto fallisce invece di corrompere la lettura successiva', async () => {
  const bogus = Buffer.concat([ggufString('chiave.strana'), u32le(99), u32le(0)]);
  const buffer = buildGguf({ entries: [bogus] });
  await withFixture(buffer, async (path) => {
    await assert.rejects(() => readGgufHeader(path), (error) => {
      assert.equal(error.code, 'GGUF_HEADER_UNKNOWN_TYPE');
      return true;
    });
  });
});

test('AL CONTRARIO — path non stringa o vuoto viene rifiutato prima di toccare il filesystem', async () => {
  await assert.rejects(() => readGgufHeader(''), (error) => { assert.equal(error.code, 'GGUF_HEADER_MISCONFIGURED'); return true; });
  await assert.rejects(() => readGgufHeader(null), (error) => { assert.equal(error.code, 'GGUF_HEADER_MISCONFIGURED'); return true; });
});

test('un file inesistente fallisce con l\'errore reale del filesystem, non un errore GGUF fuorviante', async () => {
  await assert.rejects(() => readGgufHeader(join(tmpdir(), 'questo-file-non-esiste-mai-1234567.gguf')), (error) => {
    assert.equal(error.code, 'ENOENT');
    return true;
  });
});

test('file GGUF reali del sottomodulo llama.cpp — non un mock, il formato vero, riproducibile ovunque il sottomodulo sia inizializzato', async (t) => {
  // ⛔ Solo il sottomodulo `mobile/third_party/llama.cpp` (tracciato, pin
  // riproducibile): mai un file sotto `.local-models/` (gitignored, un
  // modello scaricato a mano su QUESTA macchina — verificato: `git
  // check-ignore` lo conferma) — un test che dipende da un file assente
  // altrove fallirebbe ovunque tranne qui, il contrario di un test.
  const reali = [
    '../mobile/third_party/llama.cpp/models/ggml-vocab-llama-bpe.gguf',
    '../mobile/third_party/llama.cpp/models/ggml-vocab-falcon.gguf',
  ];
  for (const relativo of reali) {
    const path = join(import.meta.dirname, '..', relativo);
    if (!existsSync(path)) { t.skip(`sottomodulo llama.cpp non inizializzato qui: ${relativo}`); continue; }
    const header = await readGgufHeader(path);
    assert.equal(header.magic, 'GGUF');
    assert.equal(header.version, 3);
    assert.ok(Number.isSafeInteger(header.trainedContext) && header.trainedContext > 0, `trainedContext non valido per ${relativo}`);
    assert.ok(Number.isSafeInteger(header.estimatedWorkingBytes) && header.estimatedWorkingBytes > 0, `estimatedWorkingBytes non valido per ${relativo}`);
  }
});

test('file GGUF reale, scaricato per davvero da Hugging Face (locale, gitignored — salta se assente altrove)', async (t) => {
  const path = join(import.meta.dirname, '..', '.local-models/qwen3-0.6b-q2-k-16d75108d73a/Qwen3-0.6B.Q2_K.gguf');
  if (!existsSync(path)) { t.skip('modello locale non presente su questa macchina (.local-models/ è gitignored)'); return; }
  const header = await readGgufHeader(path);
  assert.equal(header.magic, 'GGUF');
  assert.equal(header.version, 3);
  assert.ok(Number.isSafeInteger(header.trainedContext) && header.trainedContext > 0);
  assert.ok(Number.isSafeInteger(header.estimatedWorkingBytes) && header.estimatedWorkingBytes > 0);
});

/*
 * ⛔⛔⛔ 02/9 (sera) — questi tre test mancavano, ed è per questo che una
 * formula sbagliata è vissuta a lungo: nessuno FISSAVA il valore stimato,
 * quindi moltiplicare per l'embedding intero (come se ogni testa avesse la
 * sua coppia K/V) passava inosservato. Sul Qwen3 27B dell'owner la stima
 * usciva 340 GB contro 15,6 GB liberi.
 * ⭐ Formula corretta (ricerca 02/9: llama.cpp discussion #7949,
 * omrimallis.com): `2 × strati × teste_KV × head_dim × token × byte`.
 */
test('GGUF-KV-GQA-01 — la cache KV segue le teste KV, non tutte le teste di query', async () => {
  const conGqa = buildGguf({ entries: [
    kvString('general.architecture', 'testarch'),
    kvUint32('testarch.context_length', 4096),
    kvUint32('testarch.embedding_length', 64),
    kvUint32('testarch.block_count', 8),
    kvUint32('testarch.attention.head_count', 8),
    kvUint32('testarch.attention.head_count_kv', 2), // 4 teste di query per ogni testa KV
  ] });
  await withFixture(conGqa, async (path) => {
    const header = await readGgufHeader(path);
    // head_dim = 64/8 = 8; dimensione KV = 2 teste × 8 = 16
    // per token = 2 (K+V) × 8 strati × 16 × 2 byte = 512
    assert.equal(header.kvCacheBytesPerToken, 512);
  });
});

test('GGUF-KV-GQA-02 — AL CONTRARIO: senza i conteggi delle teste si SOVRASTIMA, non si indovina', async () => {
  /*
   * ⛔ Un file che non dichiara le teste resta leggibile: si ricade
   * sull'embedding intero. È una sovrastima DICHIARATA — davanti a "ci
   * sta?" è meglio un "forse no" che un OOM vero. Qui si prova che il
   * ripiego è esattamente 4× (il rapporto GQA del test sopra), non un
   * errore silenzioso.
   */
  const senzaTeste = buildGguf({ entries: VALID_ENTRIES });
  await withFixture(senzaTeste, async (path) => {
    const header = await readGgufHeader(path);
    // dimensione KV = embedding intero 64 → 2 × 8 × 64 × 2 = 2048
    assert.equal(header.kvCacheBytesPerToken, 2048);
  });
});

test('GGUF-KV-CONTESTO-03 — la stima di lavoro scala col contesto, e parte dal peso del file', async () => {
  const buffer = buildGguf({ entries: VALID_ENTRIES });
  await withFixture(buffer, async (path) => {
    const header = await readGgufHeader(path);
    const { size } = await stat(path);
    // stima al contesto ADDESTRATO = file + per-token × 4096
    assert.equal(header.estimatedWorkingBytes, size + 2048 * 4096);
    // ⭐ e il per-token permette a chi chiama di rifare il conto sul
    // contesto che gli serve davvero, senza rileggere il file.
    assert.ok(header.estimatedWorkingBytes > size, 'la stima deve includere i pesi caricati');
  });
});

test('GGUF-KV-INTERO-04 — AL CONTRARIO: una divisione non esatta non produce un numero frazionario', async () => {
  /*
   * ⛔⛔⛔ 02/9 (sera) — regressione VERA introdotta e presa in mezz'ora:
   * su un modello reale (Qwen3 27B) `embedding_length / head_count` NON è
   * esatto e la stima usciva 221.866,67 byte per token. `validateHeader`
   * in `local-runtime-probe.mjs` pretende interi positivi, quindi il file
   * veniva rifiutato come `MODEL_HEADER_INVALID`: un modello perfettamente
   * leggibile dichiarato illeggibile. Si arrotonda per ECCESSO, nella
   * stessa direzione conservativa del resto della stima.
   */
  const buffer = buildGguf({ entries: [
    kvString('general.architecture', 'testarch'),
    kvUint32('testarch.context_length', 4096),
    kvUint32('testarch.embedding_length', 100), // 100/3 non è intero
    kvUint32('testarch.block_count', 8),
    kvUint32('testarch.attention.head_count', 3),
    kvUint32('testarch.attention.head_count_kv', 1),
  ] });
  await withFixture(buffer, async (path) => {
    const header = await readGgufHeader(path);
    assert.ok(Number.isSafeInteger(header.kvCacheBytesPerToken), `per-token deve essere intero, era ${header.kvCacheBytesPerToken}`);
    assert.ok(Number.isSafeInteger(header.estimatedWorkingBytes), 'la stima deve essere intera');
    // 100/3 × 1 = 33,33; × 2 (K+V) × 8 strati × 2 byte = 1066,67 → 1067 per eccesso
    assert.equal(header.kvCacheBytesPerToken, 1067);
  });
});

/*
 * GGUF-KV-IBRIDO (row 89): hybrid models such as LFM2 declare
 * `<arch>.attention.head_count_kv` PER LAYER, with 0 on the convolution
 * layers (llama.cpp conversion/lfm2.py:46-47). llama.cpp reads it with
 * get_key_or_arr and sizes the cache per layer (llama-hparams.cpp:156-159).
 * The shape below is LFM2.5-24B-A2B's: 40 blocks, embedding 2048, 32 query
 * heads, 8 KV heads on 10 attention layers and 0 on the other 30.
 */
const STRATI_LFM2 = Array.from({ length: 40 }, (_, i) => ((i % 4) === 2 ? 8 : 0));

function lfm2Ibrido({ headCount = kvUint32('lfm2moe.attention.head_count', 32), headCountKv = kvInt32Array('lfm2moe.attention.head_count_kv', STRATI_LFM2) } = {}) {
  return buildGguf({ entries: [
    kvString('general.architecture', 'lfm2moe'),
    kvUint32('lfm2moe.context_length', 128000),
    kvUint32('lfm2moe.embedding_length', 2048),
    kvUint32('lfm2moe.block_count', 40),
    headCount,
    headCountKv,
  ].filter(Boolean) });
}

test('GGUF-KV-IBRIDO-05 — per-layer head_count_kv: only attention layers hold a KV cache (LFM2 about 20 KiB/token, not 320)', async () => {
  assert.equal(STRATI_LFM2.filter((n) => n > 0).length, 10);
  await withFixture(lfm2Ibrido(), async (path) => {
    const header = await readGgufHeader(path);
    // head_dim = 2048/32 = 64; 10 layers x 8 KV heads x 64 = 5120; x2 (K+V) x2 bytes = 20480
    assert.equal(header.kvCacheBytesPerToken, 20480);
    assert.equal(header.estimatedWorkingBytes, lfm2Ibrido().length + 20480 * 128000);
  });
});

test('GGUF-KV-IBRIDO-06 — a per-layer head_count array is read per layer too', async () => {
  const perStrato = lfm2Ibrido({ headCount: kvInt32Array('lfm2moe.attention.head_count', Array(40).fill(32)) });
  await withFixture(perStrato, async (path) => {
    assert.equal((await readGgufHeader(path)).kvCacheBytesPerToken, 20480);
  });
  // A scalar head_count_kv with a per-layer head_count: every layer counts.
  const kvScalare = lfm2Ibrido({ headCount: kvInt32Array('lfm2moe.attention.head_count', Array(40).fill(32)), headCountKv: kvUint32('lfm2moe.attention.head_count_kv', 8) });
  await withFixture(kvScalare, async (path) => {
    assert.equal((await readGgufHeader(path)).kvCacheBytesPerToken, 4 * 40 * 512);
  });
});

test('GGUF-KV-IBRIDO-06b — no head_count_kv: it defaults to the per-layer head_count, zeros included (llama-model.cpp:1696-1699)', async () => {
  const soloTeste = lfm2Ibrido({ headCount: kvInt32Array('lfm2moe.attention.head_count', STRATI_LFM2.map((n) => (n > 0 ? 32 : 0))), headCountKv: null });
  await withFixture(soloTeste, async (path) => {
    // 10 attention layers x 32 heads x 64 = 20480 values; x2 (K+V) x2 bytes
    assert.equal((await readGgufHeader(path)).kvCacheBytesPerToken, 4 * 10 * 2048);
  });
});

test('GGUF-KV-IBRIDO-07 — AL CONTRARIO: an array of the wrong length, or with no attention layer, falls back to the declared overestimate', async () => {
  const corto = lfm2Ibrido({ headCountKv: kvInt32Array('lfm2moe.attention.head_count_kv', STRATI_LFM2.slice(0, 39)) });
  await withFixture(corto, async (path) => {
    assert.equal((await readGgufHeader(path)).kvCacheBytesPerToken, 4 * 40 * 2048);
  });
  const negativo = lfm2Ibrido({ headCountKv: kvInt32Array('lfm2moe.attention.head_count_kv', STRATI_LFM2.map((n, i) => (i === 0 ? -8 : n))) });
  await withFixture(negativo, async (path) => {
    assert.equal((await readGgufHeader(path)).kvCacheBytesPerToken, 4 * 40 * 2048);
  });
  const tuttiZero = lfm2Ibrido({ headCountKv: kvInt32Array('lfm2moe.attention.head_count_kv', Array(40).fill(0)) });
  await withFixture(tuttiZero, async (path) => {
    assert.equal((await readGgufHeader(path)).kvCacheBytesPerToken, 4 * 40 * 2048);
  });
});

/*
 * GGUF-KV-GIRO2 (row 89, second round, after the adversarial review):
 * - a hostile block_count (2^31) made the per-layer reader build a 2^31
 *   array and node died out of memory; llama.cpp refuses more than
 *   LLAMA_MAX_LAYERS = 512 layers (llama-hparams.h:11, llama-model.cpp:1621);
 * - the head size is attention.key_length / value_length when declared
 *   (llama-model.cpp:1745-1749, llama-hparams.cpp:156-159), so the estimate
 *   is never under what llama.cpp allocates.
 */
function kvUint64Array(key, values) {
  return Buffer.concat([ggufString(key), u32le(VALUE_TYPE.ARRAY), u32le(VALUE_TYPE.UINT64), u64le(values.length), ...values.map((v) => u64le(v))]);
}
function testata(arch, { strati, embedding, teste, testeKv, chiave, valore, altre = [] }) {
  return buildGguf({ entries: [
    kvString('general.architecture', arch),
    kvUint32(`${arch}.context_length`, 4096),
    kvUint32(`${arch}.embedding_length`, embedding),
    kvUint32(`${arch}.block_count`, strati),
    teste,
    testeKv,
    chiave === undefined ? null : kvUint32(`${arch}.attention.key_length`, chiave),
    valore === undefined ? null : kvUint32(`${arch}.attention.value_length`, valore),
    ...altre,
  ].filter(Boolean) });
}
async function perToken(buffer) { return withFixture(buffer, async (path) => (await readGgufHeader(path)).kvCacheBytesPerToken); }

test('GGUF-KV-STRATI-08 — AL CONTRARIO: more than 512 layers (llama.cpp LLAMA_MAX_LAYERS) is an invalid header, refused at once and never sized', async () => {
  for (const strati of [513, 2 ** 31]) {
    const ostile = testata('x', { strati, embedding: 64, teste: kvUint32('x.attention.head_count', 16), testeKv: kvInt32Array('x.attention.head_count_kv', [4, 0, 4, 0]) });
    const inizio = performance.now();
    await withFixture(ostile, (path) => assert.rejects(readGgufHeader(path), (error) => error instanceof GgufHeaderError && error.code === 'GGUF_HEADER_INVALID' && /block_count/.test(error.message)));
    assert.ok(performance.now() - inizio < 2000, `refused in ${performance.now() - inizio} ms`);
  }
  const scalare = testata('x', { strati: 2 ** 31, embedding: 64, teste: kvUint32('x.attention.head_count', 16), testeKv: kvUint32('x.attention.head_count_kv', 4) });
  await withFixture(scalare, (path) => assert.rejects(readGgufHeader(path), (error) => error.code === 'GGUF_HEADER_INVALID'));
  // 512 is still a valid model: 512 x (16 x 4 heads... ) = 512 x (4 x 4 x 2) x 2 bytes
  assert.equal(await perToken(testata('x', { strati: 512, embedding: 64, teste: kvUint32('x.attention.head_count', 16), testeKv: kvUint32('x.attention.head_count_kv', 4) })), 512 * 4 * 4 * 2 * 2);
});

test('GGUF-KV-TESTA-09 — attention.key_length / value_length size the head when declared: never under llama.cpp (Nemotron-3-Nano 6144, Qwen3-0.6B 114688)', async () => {
  const nemo = Array.from({ length: 52 }, (_, i) => ([5, 12, 19, 26, 33, 42].includes(i) ? 2 : 0));
  // 6 attention layers x 2 KV heads x (128 K + 128 V) x 2 bytes = 6144 (E/H = 84 gave 4032)
  assert.equal(await perToken(testata('nemotron_h_moe', { strati: 52, embedding: 2688, teste: kvUint32('nemotron_h_moe.attention.head_count', 32), testeKv: kvInt32Array('nemotron_h_moe.attention.head_count_kv', nemo), chiave: 128, valore: 128 })), 6144);
  // Qwen3-0.6B: 28 layers x 8 KV heads x (128 + 128) x 2 bytes = 114688 (E/H = 64 gave half)
  assert.equal(await perToken(testata('qwen3', { strati: 28, embedding: 1024, teste: kvUint32('qwen3.attention.head_count', 16), testeKv: kvUint32('qwen3.attention.head_count_kv', 8), chiave: 128, valore: 128 })), 114688);
  // K and V of different sizes (MLA-style 192/128): each counts its own
  assert.equal(await perToken(testata('y', { strati: 4, embedding: 1024, teste: kvUint32('y.attention.head_count', 16), testeKv: kvUint32('y.attention.head_count_kv', 2), chiave: 192, valore: 128 })), 4 * 2 * (192 + 128) * 2);
  // key_length alone: V takes the larger of key_length and E/H, so it is never under either reading
  assert.equal(await perToken(testata('y', { strati: 4, embedding: 1024, teste: kvUint32('y.attention.head_count', 16), testeKv: kvUint32('y.attention.head_count_kv', 2), chiave: 32 })), 4 * 2 * (32 + 64) * 2);
  assert.equal(await perToken(testata('y', { strati: 4, embedding: 1024, teste: kvUint32('y.attention.head_count', 16), testeKv: kvUint32('y.attention.head_count_kv', 2), chiave: 192 })), 4 * 2 * (192 + 192) * 2);
  // SWA head sizes: the larger one counts on every layer
  assert.equal(await perToken(testata('g', { strati: 4, embedding: 1024, teste: kvUint32('g.attention.head_count', 16), testeKv: kvUint32('g.attention.head_count_kv', 2), chiave: 128, valore: 128, altre: [kvUint32('g.attention.key_length_swa', 256), kvUint32('g.attention.value_length_swa', 256)] })), 4 * 2 * (256 + 256) * 2);
});

test('GGUF-KV-STRATO-10 — AL CONTRARIO: a layer with KV heads and no query heads counts the full embedding, never 0; arrays of the wrong length or in uint64 behave', async () => {
  // LFM2 shape with head_count 0 on every layer: the 10 attention layers count E for K and E for V
  const senzaQ = lfm2Ibrido({ headCount: kvInt32Array('lfm2moe.attention.head_count', Array(40).fill(0)) });
  assert.equal(await perToken(senzaQ), 10 * 2048 * 2 * 2);
  // an array one entry too long is as unusable as one too short
  const lungo = lfm2Ibrido({ headCountKv: kvInt32Array('lfm2moe.attention.head_count_kv', [...STRATI_LFM2, 8]) });
  assert.equal(await perToken(lungo), 4 * 40 * 2048);
  // a head_count array of the wrong length falls back too, even when head_count_kv is fine
  const testeCorte = lfm2Ibrido({ headCount: kvInt32Array('lfm2moe.attention.head_count', Array(39).fill(32)) });
  assert.equal(await perToken(testeCorte), 4 * 40 * 2048);
  // uint64 arrays read as numbers
  const largo = lfm2Ibrido({ headCountKv: kvUint64Array('lfm2moe.attention.head_count_kv', STRATI_LFM2) });
  assert.equal(await perToken(largo), 20480);
});

test('GGUF-KV-TESTA-11 — AL CONTRARIO: key_length / value_length of 0 are not a head size: they read as undeclared (E/H), never a cache of 0', async () => {
  const senza = 4 * 2 * (64 + 64) * 2;
  const forma = { strati: 4, embedding: 1024, teste: kvUint32('z.attention.head_count', 16), testeKv: kvUint32('z.attention.head_count_kv', 2) };
  assert.equal(await perToken(testata('z', forma)), senza);
  assert.equal(await perToken(testata('z', { ...forma, chiave: 0, valore: 0 })), senza);
  assert.equal(await perToken(testata('z', { ...forma, chiave: 0 })), senza);
  // a 0 SWA size never wins over a real one, nor stands in for a missing one
  assert.equal(await perToken(testata('z', { ...forma, altre: [kvUint32('z.attention.key_length_swa', 0), kvUint32('z.attention.value_length_swa', 0)] })), senza);
});
