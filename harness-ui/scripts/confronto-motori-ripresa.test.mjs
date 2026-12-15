// Judge v3331 (08/12, day run of M4 by the owner's order of 10:41): the first day run measured Qwen3-8B on ours and Ollama only.
// LM Studio never found the hard-linked file («chiave del modello non trovata» after 20 s), gemma's Ollama failed and the RAM had not
// come back (2.5 GB) when the guard looked, so ours and LM Studio were stopped; the end-of-model cleanup threw EPERM on D: and the
// script exited. These tests hold the three cures: the model key read from LM Studio's own CLI after `lms import --hard-link`, the RAM
// waited for and written in the row after every engine, every removal retried.
// Run: node --test confronto-motori-ripresa.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import * as calcoli from './confronto-motori-calcoli.mjs';

const sorgente = readFileSync(fileURLToPath(new URL('./confronto-motori.mjs', import.meta.url)), 'utf8');

test('RIPRESA-01 chiaveLmStudio: the key of the file this run imported under talos-m4, from the list LM Studio gives', () => {
  assert.equal(typeof calcoli.chiaveLmStudio, 'function', 'chiaveLmStudio exists');
  const voci = [
    { type: 'llm', modelKey: 'qwen/qwen3-8b', path: 'qwen/Qwen3-8B-GGUF/Qwen3-8B-Q4_K_M.gguf' }, // the same file name, not ours
    { type: 'llm', modelKey: 'talos-m4/gemma-4-26b', path: 'talos-m4/gemma-4-26b/gemma-4-26B-A4B-it-UD-Q3_K_XL.gguf' }, // ours, another file
    { type: 'llm', modelKey: 'talos-m4/qwen3-8b-q4_k_m', path: 'talos-m4/qwen3-8b-q4_k_m/Qwen3-8B-Q4_K_M.gguf' },
  ];
  assert.equal(calcoli.chiaveLmStudio(voci, 'C:/x/Qwen3-8B-Q4_K_M.gguf'), 'talos-m4/qwen3-8b-q4_k_m');
  assert.equal(calcoli.chiaveLmStudio({ models: voci }, 'Qwen3-8B-Q4_K_M.gguf'), 'talos-m4/qwen3-8b-q4_k_m', 'the REST shape { models }');
  assert.equal(calcoli.chiaveLmStudio({ data: [{ id: 'talos-m4/gemma', path: 'talos-m4/gemma/gemma-4-26B.gguf' }] }, 'gemma-4-26B.gguf'), 'talos-m4/gemma');
  assert.equal(calcoli.chiaveLmStudio([voci[0]], 'Qwen3-8B-Q4_K_M.gguf'), null, 'never the owner\'s copy of the same model');
  assert.equal(calcoli.chiaveLmStudio(null, 'a.gguf'), null);
  assert.equal(calcoli.chiaveLmStudio('not json', 'a.gguf'), null);
});

test('RIPRESA-02 attendiRamLibera: waits until the free RAM is back over the threshold, or says it did not come back', async () => {
  assert.equal(typeof calcoli.attendiRamLibera, 'function', 'attendiRamLibera exists');
  const letture = [2.5, 6, 11.2]; let dormite = 0;
  const ok = await calcoli.attendiRamLibera({ leggiGB: () => letture.shift() ?? 11.2, soglia: 10, tettoMs: 10_000, passoMs: 1000, dorme: async () => { dormite += 1; } });
  assert.deepEqual(ok, { liberaGB: 11.2, attesaS: 2, tornata: true });
  assert.equal(dormite, 2);
  const no = await calcoli.attendiRamLibera({ leggiGB: () => 2.5, soglia: 10, tettoMs: 5000, passoMs: 1000, dorme: async () => {} });
  assert.deepEqual(no, { liberaGB: 2.5, attesaS: 5, tornata: false });
  const subito = await calcoli.attendiRamLibera({ leggiGB: () => 14.4, soglia: 10, tettoMs: 5000, passoMs: 1000, dorme: async () => { throw new Error('no wait'); } });
  assert.deepEqual(subito, { liberaGB: 14.4, attesaS: 0, tornata: true });
});

test('RIPRESA-03 every removal of the script retries (EPERM while Ollama still holds its files), and the end-of-model cleanup never ends the run', () => {
  assert.deepEqual(calcoli.RIMOZIONE_CON_RIPROVA, { recursive: true, force: true, maxRetries: 10, retryDelay: 500 });
  const rimozioni = sorgente.match(/rmSync\([^)]*\)/gu) ?? [];
  assert.ok(rimozioni.length >= 3, 'the three removals are still there');
  for (const r of rimozioni) assert.match(r, /RIMOZIONE_CON_RIPROVA/u, `${r} retries`);
  assert.match(sorgente, /try \{ await ollama\.pulisci\(\); \}/u, 'the end-of-model cleanup is inside a try: a failure is a row, never the end of the run');
});

test('RIPRESA-04 LM Studio gets the file through its own import (hard link), and the key is waited for from its CLI list', () => {
  assert.doesNotMatch(sorgente, /linkSync\(/u, 'no hand-made link LM Studio does not index');
  assert.match(sorgente, /\['import', file, '--hard-link', '--user-repo', `talos-m4\/\$\{slug\}`, '-y'\]/u);
  assert.match(sorgente, /\['ls', '--json'\]/u);
  assert.match(sorgente, /chiaveLmStudio\(/u);
});

test('RIPRESA-05 after every engine the RAM is waited for and written in the row, before the next guard', () => {
  const ciclo = sorgente.slice(sorgente.indexOf('for (const [posizione, m] of ordine.entries())'), sorgente.indexOf('scrivi(riga);'));
  assert.match(ciclo, /await m\.chiudi\(\)[\s\S]*attendiRamLibera\(/u, 'after the close');
  assert.match(ciclo, /riga\.ramDopoGB = /u);
  assert.match(ciclo, /riga\.ramAttesaS = /u);
});

// Judge v3332 (owner: «rifalla»): Ollama took more than 300 s to open gemma-4-26B and the run wrote «fetch failed
// (UND_ERR_HEADERS_TIMEOUT)»: undici's headers timeout, not Ollama's failure, and our 600 s AbortSignal never got a say. Then LM Studio
// opening gemma took the machine so low on memory that Claude Code stopped the run. The open requests go through an agent without
// undici's two timeouts; a model opens only with the RAM asked by --ram-apertura (18 GB for gemma), else the row says it cannot be measured.
test('RIPRESA-06 the open requests of Ollama and LM Studio go through an undici agent without its timeouts, so the 600 s signal decides', () => {
  assert.deepEqual(calcoli.AGENTE_APERTURA, { headersTimeout: 0, bodyTimeout: 0 });
  assert.ok(Object.isFrozen(calcoli.AGENTE_APERTURA));
  assert.match(sorgente, /import \{ Agent, fetch as fetchSenzaTetto \} from 'undici';/u);
  assert.match(sorgente, /new Agent\(AGENTE_APERTURA\)/u);
  assert.match(sorgente, /await apertura\(`\$\{base\}\/api\/generate`/u, 'Ollama\'s load');
  assert.match(sorgente, /await apertura\(`\$\{base\}\/api\/v1\/models\/load`/u, 'LM Studio\'s load');
});

test('RIPRESA-07 leggiSogliaRam: --ram-apertura in GB, never under the 10 GB of the guard', () => {
  assert.equal(typeof calcoli.leggiSogliaRam, 'function', 'leggiSogliaRam exists');
  assert.deepEqual(calcoli.leggiSogliaRam(null), { soglia: 10 });
  assert.deepEqual(calcoli.leggiSogliaRam('18'), { soglia: 18 });
  assert.ok(calcoli.leggiSogliaRam('5').errore, 'under the guard');
  assert.ok(calcoli.leggiSogliaRam('x').errore);
  assert.ok(calcoli.leggiSogliaRam('').errore);
});

test('RIPRESA-08 a model opens only with the RAM asked, waited up to 180 s; otherwise the row says it cannot be measured on this PC', () => {
  assert.equal(calcoli.nonMisurabileRam(12.34, 18, 180), 'non misurabile su questo PC: RAM libera 12.3 GB dopo 180 s di attesa, ne servono 18 per aprire il modello');
  const ciclo = sorgente.slice(sorgente.indexOf('for (const [posizione, m] of ordine.entries())'), sorgente.indexOf('await m.prepara?.(file);'));
  assert.match(ciclo, /attendiRamLibera\(\{ leggiGB: [^}]*soglia: RAM_APERTURA, tettoMs: 180_000/u, 'the wait before the open');
  assert.match(ciclo, /nonMisurabileRam\(/u);
});
