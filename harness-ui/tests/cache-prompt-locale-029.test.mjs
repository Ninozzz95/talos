/*
 * VELOCITA V1, quick win 6 (owner riga 309, 18/12/2026): il motore locale (fonte `local`, il llama-server che spediamo) riusa la cache
 * KV del giro prima. Un finto llama-server su 127.0.0.1 (`tests/aiuto/cache-locale-finto-server.mjs`, rete esterna bloccata)
 * registra i corpi: due sessioni, due giri ciascuna, alternate.
 * Fonti: llama.cpp `tools/server/README.md:604-606` (`id_slot` di serie -1 = uno slot libero; `cache_prompt` di serie true),
 * `common/common.h:484` (`n_parallel = 1`), `:665` (`cache_ram_mib = 8192`: lo stato dello slot che cambia conversazione resta in RAM).
 * ⛔ `id_slot` NON si manda: il supervisore avvia llama-server con `-np 1` (UNO slot, `llama-server-supervisor.mjs`, L1 del 20/10) e
 *   il router copia gli stessi argomenti nel preset (`parallel`). Con uno slot solo `id_slot` sceglierebbe sempre lo 0. La prova S-04
 *   cade se qualcuno alza `-np`: allora serve la mappa sessione → slot.
 */
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { misura, giro, chiudi } from './aiuto/cache-locale-finto-server.mjs';

after(() => chiudi());
const m = await misura();
const SISTEMA = { role: 'system', content: 'You are TALOS. Work in the project folder.' };

test('S-01 local: cache_prompt true in ogni giro di tutte e due le sessioni', () => {
  for (const g of ['A1', 'B1', 'A2', 'B2']) assert.equal(m.local[g].cache_prompt, true, g);
});

test('S-02 Ollama e LM Studio: nessun campo di llama.cpp', () => {
  for (const f of ['ollama', 'lmstudio']) {
    assert.equal(m[f].cache_prompt, '(absent)', f);
    assert.equal(m[f].id_slot, '(absent)', f);
  }
});

test('S-03 local: la scelta del chiamante resta (cache_prompt false dei banchi)', async () => {
  const r = await giro('sess-C', 'local:LFM2.5-24B', [SISTEMA, { role: 'user', content: 'x' }], { cache_prompt: false });
  assert.equal(r.corpo.cache_prompt, false);
});

test('S-04 uno slot solo: niente id_slot, stesso slot per ogni sessione, e il supervisore resta a -np 1', () => {
  for (const g of ['A1', 'B1', 'A2', 'B2']) assert.equal(m.local[g].id_slot, '(absent)', g);
  const sorgente = readFileSync(new URL('../src/llama-server-supervisor.mjs', import.meta.url), 'utf8');
  assert.match(sorgente, /'-np', '1',/, 'con piu slot serve la mappa sessione -> slot con id_slot');
});

test('S-05 il prefisso resta uguale al byte fra due giri della stessa sessione', () => {
  for (const s of ['A', 'B']) {
    const [uguali] = m.prefisso[s].toolsMessages.split('/').map(Number);
    assert.ok(uguali >= m.prefissoAtteso[s], `${s}: ${m.prefisso[s].toolsMessages}, atteso almeno ${m.prefissoAtteso[s]}`);
  }
});
