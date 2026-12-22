import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

test('KERNEL-BOUNDARY — Workflow Phase 1 stays server-side and outside shared kernel/Ask', async () => {
  const [kernel, ask] = await Promise.all([
    readFile(new URL('../src/kernel/talosHarness.mjs', import.meta.url), 'utf8'),
    readFile(new URL('../src/user-question-contract.mjs', import.meta.url), 'utf8'),
  ]);
  // Since 1ba1ea45a the kernel asks before a flow starts and reads two pure rule modules for that card: exactly these two, nothing of the engine.
  const deiFlussi = [...kernel.matchAll(/(?:from|import\()\s*['"]([^'"]*workflow\/[^'"]*)['"]/gu)].map((m) => m[1]).sort();
  assert.deepEqual(deiFlussi, ['../workflow/flussi-prova.mjs', '../workflow/flussi-sempre.mjs']);
  // They must not become a side door to the engine: what they import is listed too.
  const importati = async (nome) => {
    const sorgente = await readFile(new URL(`../src/workflow/${nome}`, import.meta.url), 'utf8');
    return [...sorgente.matchAll(/(?:\bfrom|\bimport\(|(?:^|;)\s*import)\s*['"]([^'"]+)['"]/gmu)].map((m) => m[1]).sort();
  };
  assert.deepEqual(await importati('flussi-sempre.mjs'), ['./json-stabile.mjs', 'node:crypto', 'node:path']);
  assert.deepEqual(await importati('flussi-prova.mjs'), ['./recinto.mjs', 'node:crypto']);
  assert.doesNotMatch(ask, /(?:from|import\()\s*['"][^'"]*workflow\//u);
  const modules = await Promise.all([
    import('../src/workflow/canonical-json.mjs'),
    import('../src/workflow/contract.mjs'),
    import('../src/workflow/indexes.mjs'),
    import('../src/workflow/run.mjs'),
  ]);
  assert.equal(modules.every((entry) => typeof entry === 'object'), true);
});
