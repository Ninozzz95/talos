/*
 * F8 L3 (riga 62, owner decision of 11/11/2026 13:08, point 1, item 15): the server speaks English; the interface translates from the
 * code (`frontend/src/i18n/testi/errori.js`, the contract at its head). Two Italian sentences were left in the server:
 *   R62-15a Hugging Face's 429 (`hf-hub-client.mjs`): «Limite richieste Hugging Face raggiunto»
 *   R62-15b the local engine that is not configured (`server.mjs`, `avviaLocale`): «Il motore locale non è configurato su questo server.»
 * The interface still recognises the old Italian sentence (sessions written before stay readable), and now the English one too.
 *
 * Round 2 (review point 3): `hf-hub-client.mjs`, `http-app.mjs` and `server.mjs` are the SHARED CORE (`scripts/cancello/
 * nucleo-condiviso.json`: CLI and phone carry them). The two sentences of `hf-hub-client.mjs` and `server.mjs` stay behind
 * TALOS_MOTORE_TESTI_F8=1, off by default, until Mobile, CLI and Performance say OK; off, each says what it said before F8.
 * The 64 GB sentence of `http-app.mjs` cannot: the interface dictionary carries the server's exact English (ERRORI-DIZ-01) and the
 * browser never reads the server's environment. It stays on and is in the notices to CLI and Mobile (AVVISO-MOTORE-F8-L2-L3).
 *   R62-15c switched off (the default): the two sentences of before; on: the two new ones; the 64 GB sentence on in both cases
 *   R62-15d the interface recognises the English sentence by itself, with no code at all (mutant R33 of the review)
 * Round 3 (core check v3252, nit; review V2-21): the cap is 64 GiB (`hf-direct-transfer.mjs`, MAX_LOCAL_IMPORT_BYTES_DEFAULT), so
 * the sentence reads its number from that cap and says GiB; `testiF8: false` wins over TALOS_MOTORE_TESTI_F8=1 too.
 * Row 62 (scheda 4 of 11/12/2026, 13/12): the switch is ON by default; TALOS_MOTORE_TESTI_F8=0 brings back the sentences of before.
 *   R62-17 the free disk for the models is measured on the data folder (where `.local-models/` lives), never on `public/`.
 *   R62-2M-e the llama.cpp runtime says which model is open and whether two can stay open (the card of the two models, `http-app.mjs`).
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import { MAX_LOCAL_IMPORT_BYTES_DEFAULT } from '../src/hf-direct-transfer.mjs';
import { createHfHubClient } from '../src/hf-hub-client.mjs';
import { MESSAGE_BY_CODE } from '../src/http-app.mjs';
import { spiegaErrore } from '../frontend/src/components/errori.js';

const CHIAVE = 'TALOS_MOTORE_TESTI_F8';
function conInterruttore(t, valore) {
  const prima = process.env[CHIAVE];
  if (valore === null) delete process.env[CHIAVE]; else process.env[CHIAVE] = valore;
  t.after(() => { if (prima === undefined) delete process.env[CHIAVE]; else process.env[CHIAVE] = prima; });
}
const quattrocentoventinove = async (opzioni = {}) => {
  const hub = createHfHubClient({ fetchImpl: async () => new Response('{}', { status: 429 }), ...opzioni });
  return hub.searchModels({ query: 'qwen' }).catch((e) => e);
};

test('R62-15a Hugging Face\'s 429, switched on: said in English by the server, with its stable code', async (t) => {
  conInterruttore(t, '1');
  const errore = await quattrocentoventinove();
  assert.equal(errore.code, 'HF_RATE_LIMITED');
  assert.equal(errore.message, 'Hugging Face rate limit reached');
});

test('R62-15b the local engine that is not configured: the English sentence behind the switch, the same card in the interface', () => {
  const server = readFileSync(new URL('../server.mjs', import.meta.url), 'utf8');
  assert.ok(server.includes("new Error(process.env.TALOS_MOTORE_TESTI_F8 !== '0' ? 'The local engine is not configured on this server.' : 'Il motore locale non è configurato su questo server.')"));
  for (const testo of ['The local engine is not configured on this server.', 'Il motore locale non è configurato su questo server.']) {
    assert.equal(spiegaErrore(testo, 'LOCAL_RUNTIME_NOT_CONFIGURED').id, 'motore-locale-assente', testo);
  }
});

test('R62-15c the shared core, switched on by default, says the new sentences; switched off with «0», the ones of before', async (t) => {
  conInterruttore(t, null);
  assert.equal((await quattrocentoventinove()).message, 'Hugging Face rate limit reached', '429 on with no variable');
  assert.equal((await quattrocentoventinove({ testiF8: true })).message, 'Hugging Face rate limit reached', 'the option wins over the environment');
  assert.equal((await quattrocentoventinove({ testiF8: false })).message, 'Limite richieste Hugging Face raggiunto', 'false wins too');
  process.env[CHIAVE] = '1';
  assert.equal((await quattrocentoventinove({ testiF8: false })).message, 'Limite richieste Hugging Face raggiunto', 'false wins over «1» (V2-21)');
  process.env[CHIAVE] = '0';
  assert.equal((await quattrocentoventinove()).message, 'Limite richieste Hugging Face raggiunto', 'only «0» switches it off');
  assert.equal((await quattrocentoventinove({ testiF8: true })).message, 'Hugging Face rate limit reached', 'true wins over «0»');
  process.env[CHIAVE] = '';
  assert.equal((await quattrocentoventinove()).message, 'Hugging Face rate limit reached', 'an empty variable keeps it on');
  /* the 64 GB sentence: on in both cases, so the dictionary keeps the server's English (ERRORI-DIZ-01); in the notices */
  assert.equal(MESSAGE_BY_CODE.LOCAL_IMPORT_TOO_LARGE, 'The chosen model is larger than 64 GiB, the most TALOS imports from a file');
  const server = readFileSync(new URL('../server.mjs', import.meta.url), 'utf8');
  assert.equal(server.includes("new Error('The local engine is not configured on this server.')"), false, 'never unconditional in the shared core');
});

test('R62-15d the interface recognises the server\'s English sentence with no code (review mutant R33)', () => {
  for (const codice of [undefined, null, 'internal-error']) {
    assert.equal(spiegaErrore('The local engine is not configured on this server.', codice).id, 'motore-locale-assente', String(codice));
  }
});

test('R62-14b the cap sentence reads its number from the real cap, in GiB (core check v3252)', () => {
  const gib = MAX_LOCAL_IMPORT_BYTES_DEFAULT / 1024 ** 3;
  assert.equal(gib, 64);
  assert.equal(MESSAGE_BY_CODE.LOCAL_IMPORT_TOO_LARGE, `The chosen model is larger than ${gib} GiB, the most TALOS imports from a file`);
  const fonte = readFileSync(new URL('../src/http-app.mjs', import.meta.url), 'utf8');
  assert.ok(fonte.includes('${MAX_LOCAL_IMPORT_BYTES_DEFAULT / 1024 ** 3} GiB'), 'the number comes from the cap, never written by hand');
});

test('R62-17 the models disk is measured on the data folder through one function, never on public/', () => {
  const server = readFileSync(new URL('../server.mjs', import.meta.url), 'utf8');
  assert.equal(server.includes('storagePath: config.publicDir'), false, 'no disk measure on the public folder');
  assert.ok(server.includes("const misuraDelPcDeiModelli = () => misuraCapacitaMacchina({ storagePath: percorsoDatiDesktop('.') });"), 'one function on the data folder');
  const usi = server.split('misuraCapacitaMacchina(').length - 1;
  assert.equal(usi, 1, 'every machine measure goes through that one function');
  assert.ok((server.split('misuraDelPcDeiModelli(').length - 1) >= 5, 'the five measures use it');
});

test('R62-2M-e the llama.cpp runtime tells the load route which model is open (with its memory) and whether two can stay open', () => {
  const server = readFileSync(new URL('../server.mjs', import.meta.url), 'utf8');
  const inizio = server.indexOf("localRuntimes['llama.cpp'] = {");
  const fine = server.indexOf('generateStream: (options) => llama.generateStream(options)', inizio);
  assert.ok(inizio > 0 && fine > inizio, 'the llama.cpp runtime is where it was');
  const runtime = server.slice(inizio, fine);
  assert.ok(runtime.includes("if (!(s?.state === 'ready' || s?.state === 'loading') || !s.modelId) return null;"), 'open means ready or loading');
  assert.ok(runtime.includes('memoriaBytes: Number.isSafeInteger(s.memoriaBytes) ? s.memoriaBytes : null'), 'the memory of the open model is said');
  assert.ok(runtime.includes('insiemePossibile: () => localiInsieme(),'), 'keeping both only where the router can');
});
