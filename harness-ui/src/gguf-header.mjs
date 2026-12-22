import { open } from 'node:fs/promises';

/*
 * Fase 5, punto 4 del piano — parser minimo del formato binario GGUF.
 * Spec ufficiale letta fresca prima di scrivere (regola vincolante del
 * progetto), verificata byte per byte contro un file REALE già presente
 * in `.local-models/` (Qwen3-0.6B.Q2_K.gguf — magic/version/tensor_count/
 * metadata_kv_count/prima chiave "general.architecture" tutti confermati
 * a mano con un hex dump prima di scrivere una riga di codice):
 * https://github.com/ggml-org/ggml/blob/master/docs/gguf.md
 *
 * Layout: uint32 magic ("GGUF") · uint32 version · uint64 tensor_count ·
 * uint64 metadata_kv_count · metadata_kv_count coppie (chiave stringa
 * length-prefixed, uint32 tipo, valore tipato). Tutto little-endian (il
 * caso reale osservato — la spec permette anche big-endian dalla v3 in
 * poi, non supportato qui: un parser "minimo" dichiarato tale, non un
 * mockup che finge di coprire tutto).
 */

export class GgufHeaderError extends Error {
  constructor(message, code = 'GGUF_HEADER_INVALID') { super(message); this.name = 'GgufHeaderError'; this.code = code; }
}
function fail(message, code = 'GGUF_HEADER_INVALID') { throw new GgufHeaderError(message, code); }

// La metadata reale osservata (inclusi vocabolari tokenizer di centinaia di
// migliaia di voci) sta ben sotto questa soglia — i TENSORI, che seguono la
// metadata e pesano i GB veri del file, restano fuori: non li leggiamo mai.
const MAX_PREFIX_BYTES = 32 * 1024 * 1024;

const VALUE_TYPE = Object.freeze({
  UINT8: 0, INT8: 1, UINT16: 2, INT16: 3, UINT32: 4, INT32: 5, FLOAT32: 6,
  BOOL: 7, STRING: 8, ARRAY: 9, UINT64: 10, INT64: 11, FLOAT64: 12,
});

class Cursor {
  constructor(buffer) { this.buffer = buffer; this.offset = 0; }
  need(bytes) { if (this.offset + bytes > this.buffer.length) fail('metadata truncated, or exceeds the read prefix', 'GGUF_HEADER_TRUNCATED'); }
  bytes(count) { this.need(count); const v = this.buffer.subarray(this.offset, this.offset + count); this.offset += count; return v; }
  u8() { this.need(1); const v = this.buffer.readUInt8(this.offset); this.offset += 1; return v; }
  i8() { this.need(1); const v = this.buffer.readInt8(this.offset); this.offset += 1; return v; }
  u16() { this.need(2); const v = this.buffer.readUInt16LE(this.offset); this.offset += 2; return v; }
  i16() { this.need(2); const v = this.buffer.readInt16LE(this.offset); this.offset += 2; return v; }
  u32() { this.need(4); const v = this.buffer.readUInt32LE(this.offset); this.offset += 4; return v; }
  i32() { this.need(4); const v = this.buffer.readInt32LE(this.offset); this.offset += 4; return v; }
  f32() { this.need(4); const v = this.buffer.readFloatLE(this.offset); this.offset += 4; return v; }
  f64() { this.need(8); const v = this.buffer.readDoubleLE(this.offset); this.offset += 8; return v; }
  u64() { this.need(8); const v = this.buffer.readBigUInt64LE(this.offset); this.offset += 8; return v; }
  i64() { this.need(8); const v = this.buffer.readBigInt64LE(this.offset); this.offset += 8; return v; }
  string() {
    const len = this.u64();
    if (len > BigInt(this.buffer.length)) fail('metadata string length exceeds the read prefix', 'GGUF_HEADER_TRUNCATED');
    return this.bytes(Number(len)).toString('utf8');
  }
}

function readTypedValue(cursor, type) {
  switch (type) {
    case VALUE_TYPE.UINT8: return cursor.u8();
    case VALUE_TYPE.INT8: return cursor.i8();
    case VALUE_TYPE.UINT16: return cursor.u16();
    case VALUE_TYPE.INT16: return cursor.i16();
    case VALUE_TYPE.UINT32: return cursor.u32();
    case VALUE_TYPE.INT32: return cursor.i32();
    case VALUE_TYPE.FLOAT32: return cursor.f32();
    case VALUE_TYPE.BOOL: return cursor.u8() !== 0;
    case VALUE_TYPE.STRING: return cursor.string();
    case VALUE_TYPE.UINT64: return cursor.u64();
    case VALUE_TYPE.INT64: return cursor.i64();
    case VALUE_TYPE.FLOAT64: return cursor.f64();
    case VALUE_TYPE.ARRAY: {
      const elementType = cursor.u32();
      const count = cursor.u64();
      if (count > BigInt(cursor.buffer.length)) fail('metadata array length exceeds the read prefix', 'GGUF_HEADER_TRUNCATED');
      const values = new Array(Number(count));
      for (let i = 0; i < values.length; i += 1) values[i] = readTypedValue(cursor, elementType);
      return values;
    }
    default: fail(`unknown GGUF metadata value type ${type}`, 'GGUF_HEADER_UNKNOWN_TYPE');
  }
  return undefined; // istruzione morta, solo per lint: fail() lancia sempre
}

const MAX_STRATI = 512; // llama.cpp LLAMA_MAX_LAYERS (src/llama-hparams.h:11)

function positiveSafeInteger(value, label) {
  const n = typeof value === 'bigint' ? Number(value) : value;
  if (!Number.isSafeInteger(n) || n <= 0) fail(`${label} is missing or not a positive integer`, 'GGUF_HEADER_METADATA_MISSING');
  return n;
}

/*
 * Stima dichiarata, non misurata (coerente con lo stato 'declared' che
 * local-runtime-probe.mjs assegna a estimatedWorkingBytes): pesi caricati
 * (≈ dimensione del file) + KV-cache stimata con la formula standard
 * (2 per K+V · strati · contesto · embedding · 2 byte per valore fp16).
 * ⛔ Semplificazione dichiarata: usa embedding_length INTERO anche per
 * architetture con grouped-query attention (meno teste KV della
 * dimensione piena) — sovrastima invece di sottostimare, appropriato per
 * un controllo "ci sta?" prima di caricare: meglio dire "forse non ci
 * sta" che far girare un modello che poi va in OOM davvero.
 */
/**
 * ⛔⛔⛔ 02/9 (sera) — la versione precedente moltiplicava per
 * `embeddingLength` INTERO, cioè come se ogni testa di attenzione avesse
 * la sua coppia K/V. Sulle architetture moderne non è così: la
 * **grouped-query attention** condivide le teste KV fra più teste di
 * query, e la cache si riduce dello stesso rapporto. Sul Qwen3 27B
 * dell'owner la stima usciva **340 GB** contro 15,6 GB liberi — un
 * verdetto "non compatibile" che non dice niente di utile, perché
 * sbagliato di un ordine di grandezza.
 *
 * ⭐ Ricerca 02/9 — la formula standard è
 * `2 × strati × teste_KV × head_dim × token × byte_per_valore`
 * (github.com/ggml-org/llama.cpp discussion #7949,
 * omrimallis.com/posts/techniques-for-kv-cache-optimization): il `2` sono
 * K e V, e le teste sono quelle **KV**, non quelle di query. Esempio
 * citato: Llama 3 ha 8 teste KV contro 64 di query — **8× di cache in
 * meno**.
 *
 * Qui `head_dim = embedding_length / head_count` e la dimensione KV è
 * `head_count_kv × head_dim`. ⛔ Se il file non dichiara i conteggi delle
 * teste si ricade sull'`embedding_length` intero: resta una
 * sovrastima, ma dichiarata — meglio "forse non ci sta" che un OOM vero.
 */
/*
 * ⛔ Row 89 (16/12) — hybrid models. `head_count` and `head_count_kv` may be
 * a PER-LAYER array (gguf_writer.py:798-802 writes an int or an array), and a
 * 0 in `head_count_kv` is a layer with no attention, hence no KV cache: on
 * LFM2 the convolution layers (conversion/lfm2.py:46-47). llama.cpp reads them
 * with get_key_or_arr, `head_count_kv` defaulting to `head_count`
 * (llama-model.cpp:1696-1699), rejects an array whose length is not the layer
 * count (llama-model-loader.cpp:482-483) and sizes each layer as
 * `n_embd_head_k(il) * n_head_kv(il)` (llama-hparams.cpp:156-159). Before
 * this, an array fell back to the full embedding on EVERY layer: LFM2.5-24B-A2B
 * came out at 320 KiB per token instead of 20.
 * Returns one entry per layer, `undefined` when the key is absent, or `null`
 * when it is unusable (wrong length, negative or non-integer values).
 */
function contePerStrato(valore, blockCount) {
  if (Array.isArray(valore)) {
    if (valore.length !== blockCount) return null;
    const conte = valore.map((v) => (typeof v === 'bigint' ? Number(v) : v));
    return conte.every((n) => Number.isSafeInteger(n) && n >= 0) ? conte : null;
  }
  const n = typeof valore === 'bigint' ? Number(valore) : valore;
  // Row 89, second round: a single value stays ONE number, never an array of block_count copies (2^31 copies killed node).
  return Number.isSafeInteger(n) && n > 0 ? n : undefined;
}

const alloStrato = (conte, strato) => (Array.isArray(conte) ? conte[strato] : conte);

/*
 * Row 89, second round: the head size is `attention.key_length` (K) and
 * `attention.value_length` (V) when the file declares them, as llama.cpp
 * reads them (llama-model.cpp:1745-1749) and Hermes too (gguf.py:217-227);
 * E/H is only the default. On Qwen3, gpt-oss, Gemma or Nemotron-H the declared
 * size is larger than E/H, and E/H gave half the real cache. Never under:
 * V without value_length takes the larger of key_length and E/H (llama.cpp
 * defaults V to E/H, Hermes to key_length), and the SWA sizes, when larger,
 * count on every layer.
 */
function kvBytesPerToken({ blockCount, embeddingLength, headCount, headCountKv, keyLength, valueLength }) {
  const teste = contePerStrato(headCount, blockCount);
  const testeKvDichiarate = contePerStrato(headCountKv, blockCount);
  const testeKv = testeKvDichiarate === undefined ? teste : testeKvDichiarate;
  const piena = 2 * embeddingLength * blockCount; // K and V of the full embedding on every layer: the declared overestimate
  let valoriKv = 0;
  if (teste === null || testeKv === null || testeKv === undefined) {
    valoriKv = piena;
  } else {
    for (let strato = 0; strato < blockCount; strato += 1) {
      const kv = alloStrato(testeKv, strato);
      if (kv === 0) continue; // a layer with no attention keeps no KV cache
      const q = teste === undefined ? undefined : alloStrato(teste, strato);
      const testaDaEmbedding = q > 0 ? embeddingLength / q : undefined;
      const testaK = keyLength ?? testaDaEmbedding;
      const testaV = valueLength ?? (keyLength !== undefined && testaDaEmbedding !== undefined ? Math.max(keyLength, testaDaEmbedding) : testaK);
      // ⛔ No head size at all on a layer that keeps a cache: the full embedding, never 0.
      valoriKv += testaK !== undefined ? testaK * kv : embeddingLength;
      valoriKv += testaV !== undefined ? testaV * kv : embeddingLength;
    }
    // ⛔ No attention layer at all is not a model we know how to size: declared overestimate, never 0.
    if (!(valoriKv > 0)) valoriKv = piena;
  }
  /*
   * ⛔ 02/9 — `Math.ceil` non è cosmetico: su un modello reale (il Qwen3 27B
   * dell'owner) `embedding_length / head_count` NON è esatto e il prodotto
   * usciva frazionario — 221.866,67 byte per token. `validateHeader` in
   * `local-runtime-probe.mjs` pretende interi positivi, quindi il file
   * veniva rifiutato come `MODEL_HEADER_INVALID`: un modello leggibile
   * dichiarato illeggibile. Si arrotonda PER ECCESSO, nella stessa
   * direzione conservativa del resto della stima.
   */
  return Math.ceil(valoriKv * 2); // 2 byte per valore (fp16); valoriKv already holds K and V summed over the layers
}

/**
 * Stima dichiarata, non misurata: pesi caricati (≈ dimensione del file) +
 * KV-cache per il numero di token indicato.
 * ⛔ `contextLength` è quello per cui si vuole la stima: chi chiama passa
 * il contesto RICHIESTO dal profilo, non quello addestrato. La versione
 * precedente usava sempre quello addestrato — sul 27B, 262.144 token
 * invece dei 65.536 richiesti: un fattore 4 di sovrastima sopra a quello
 * della GQA.
 */
function estimateWorkingBytes({ fileBytes, contextLength, ...forma }) {
  return fileBytes + kvBytesPerToken(forma) * contextLength;
}


export async function readGgufHeader(path) {
  if (typeof path !== 'string' || !path) fail('path is required', 'GGUF_HEADER_MISCONFIGURED');
  const handle = await open(path, 'r');
  try {
    const { size: fileBytes } = await handle.stat();
    const prefixSize = Math.min(fileBytes, MAX_PREFIX_BYTES);
    const buffer = Buffer.alloc(prefixSize);
    const { bytesRead } = await handle.read(buffer, 0, prefixSize, 0);
    const cursor = new Cursor(buffer.subarray(0, bytesRead));

    const magic = cursor.bytes(4).toString('ascii');
    const version = cursor.u32();
    if (magic !== 'GGUF') fail('not a GGUF file (magic mismatch)', 'GGUF_HEADER_MAGIC_MISMATCH');
    if (version !== 3) fail(`unsupported GGUF version ${version} (only 3 is supported)`, 'GGUF_HEADER_VERSION_UNSUPPORTED');
    cursor.u64(); // tensor_count — non serve per questa stima, letto solo per avanzare correttamente
    const metadataCount = cursor.u64();
    if (metadataCount > 1_000_000n) fail('metadata_kv_count is implausibly large', 'GGUF_HEADER_INVALID');

    const metadata = new Map();
    for (let i = 0n; i < metadataCount; i += 1n) {
      const key = cursor.string();
      const type = cursor.u32();
      metadata.set(key, readTypedValue(cursor, type));
    }

    const architecture = metadata.get('general.architecture');
    if (typeof architecture !== 'string' || !architecture) fail('general.architecture metadata key is missing', 'GGUF_HEADER_ARCHITECTURE_MISSING');
    const contextLength = positiveSafeInteger(metadata.get(`${architecture}.context_length`), `${architecture}.context_length`);
    const embeddingLength = positiveSafeInteger(metadata.get(`${architecture}.embedding_length`), `${architecture}.embedding_length`);
    const blockCount = positiveSafeInteger(metadata.get(`${architecture}.block_count`), `${architecture}.block_count`);
    // Row 89, second round: llama.cpp refuses more than LLAMA_MAX_LAYERS = 512 (llama-hparams.h:11, llama-model.cpp:1621); a hostile 2^31 ran node out of memory.
    if (blockCount > MAX_STRATI) fail(`${architecture}.block_count ${blockCount} is above ${MAX_STRATI} layers`, 'GGUF_HEADER_INVALID');
    /*
     * ⛔ I conteggi delle teste sono OPZIONALI, a differenza dei tre
     * sopra: un file che non li dichiara resta leggibile e si stima con
     * l'embedding intero (sovrastima dichiarata, vedi kvBytesPerToken).
     * Per questo NON passano da `positiveSafeInteger`, che lancerebbe.
     */
    const numeroInteroOpzionale = (valore) => {
      const n = typeof valore === 'bigint' ? Number(valore) : valore;
      return Number.isSafeInteger(n) && n > 0 ? n : undefined;
    };
    // Row 89: the head counts go through raw, scalar or per-layer array; kvBytesPerToken reads both shapes.
    const headCount = metadata.get(`${architecture}.attention.head_count`);
    const headCountKv = metadata.get(`${architecture}.attention.head_count_kv`);
    // Row 89, second round: declared head sizes; the SWA one counts when larger (Hermes gguf.py:135-142 reads both).
    const piuGrande = (...valori) => { const noti = valori.map(numeroInteroOpzionale).filter((n) => n !== undefined); return noti.length ? Math.max(...noti) : undefined; };
    const keyLength = piuGrande(metadata.get(`${architecture}.attention.key_length`), metadata.get(`${architecture}.attention.key_length_swa`));
    const valueLength = piuGrande(metadata.get(`${architecture}.attention.value_length`), metadata.get(`${architecture}.attention.value_length_swa`));
    const forma = { blockCount, embeddingLength, headCount, headCountKv, keyLength, valueLength };
    // L1-d (20/10/2026): quanti esperti (MoE). Facoltativo come le teste: un modello denso non lo dichiara.
    const expertCount = numeroInteroOpzionale(metadata.get(`${architecture}.expert_count`));

    return {
      magic,
      version,
      trainedContext: contextLength,
      ...(expertCount !== undefined ? { expertCount } : {}),
      /** ⭐ 02/9 — il costo per TOKEN, così chi chiama può stimare sul contesto che gli serve invece che su quello addestrato. */
      kvCacheBytesPerToken: kvBytesPerToken(forma),
      estimatedWorkingBytes: estimateWorkingBytes({ fileBytes, contextLength, ...forma }),
    };
  } finally {
    await handle.close();
  }
}

/**
 * ⭐ 27/09/2026 — SOLO l'architettura (`general.architecture`), per sapere prima di avviare il motore se sa leggere il modello
 * (`motore-architetture.mjs`). Si ferma alla chiave e legge al più 4 MiB: di solito è la prima (spec GGUF: «general.architecture»
 * è obbligatoria; nel file Spark-X2.5 misurato il 27/09 è la chiave 0). `null` se il file non è un GGUF v3 leggibile o la chiave
 * non arriva nel prefisso: chi chiama tratta `null` come «non lo so», mai come «non la conosce».
 */
export async function leggiArchitetturaGguf(path) {
  let handle;
  try {
    handle = await open(path, 'r');
    const { size } = await handle.stat();
    const buffer = Buffer.alloc(Math.min(size, 4 * 1024 * 1024));
    const { bytesRead } = await handle.read(buffer, 0, buffer.length, 0);
    const cursor = new Cursor(buffer.subarray(0, bytesRead));
    if (cursor.bytes(4).toString('ascii') !== 'GGUF' || cursor.u32() !== 3) return null;
    cursor.u64();
    const quante = cursor.u64();
    for (let i = 0n; i < quante; i += 1n) {
      const chiave = cursor.string();
      const valore = readTypedValue(cursor, cursor.u32());
      if (chiave === 'general.architecture') return typeof valore === 'string' && valore ? valore : null;
    }
    return null;
  } catch {
    return null;
  } finally {
    await handle?.close().catch(() => {});
  }
}
