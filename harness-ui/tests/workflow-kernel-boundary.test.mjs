import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { rimuoviCartellaDiProva } from './aiuto/rimuovi-cartella-di-prova.mjs';

/* 20/12/2026: the guard read one file and only `from '…'`, so `import './workflow/x.mjs'` and an import through another module passed. */
const STATICO = /(?:\bfrom|(?:^|[;/}])\s*import)\s*(['"])([^'"\n]+)\1/gmu; // import … from, export … from, import '…'
const DINAMICO = /\bimport\s*\(\s*(['"`])([^'"`\n]+)\1/gu;
const inWorkflow = (nome) => /(?:^|[\\/])workflow[\\/]/u.test(nome);

/** The static imports from `radice`, with and without `from`, through every module: the ways into workflow/, and how many files were read. */
function viePerWorkflow(radice) {
  const visti = new Map([[radice, [radice]]]);
  const vie = [];
  for (const [file, via] of visti) {
    if (!existsSync(file)) continue; // a specifier inside a comment or a string
    const testo = readFileSync(file, 'utf8');
    const nomi = [...testo.matchAll(STATICO), ...(file === radice ? testo.matchAll(DINAMICO) : [])].map((m) => m[2]);
    for (const nome of nomi) {
      if (inWorkflow(nome)) vie.push([...via, nome].join(' -> '));
      else if (nome.startsWith('.') && !visti.has(join(dirname(file), nome))) visti.set(join(dirname(file), nome), [...via, nome]);
    }
  }
  return { vie, letti: visti.size };
}

test('KERNEL-BOUNDARY — Workflow Phase 1 stays server-side and outside shared kernel/Ask', async () => {
  const nucleo = viePerWorkflow(fileURLToPath(new URL('../src/kernel/talosHarness.mjs', import.meta.url)));
  assert.deepEqual(nucleo.vie, []);
  assert.ok(nucleo.letti > 50, `the kernel has many modules, read ${nucleo.letti}`);
  assert.deepEqual(viePerWorkflow(fileURLToPath(new URL('../src/user-question-contract.mjs', import.meta.url))).vie, []);
  const modules = await Promise.all([
    import('../src/workflow/canonical-json.mjs'),
    import('../src/workflow/contract.mjs'),
    import('../src/workflow/indexes.mjs'),
    import('../src/workflow/run.mjs'),
  ]);
  assert.equal(modules.every((entry) => typeof entry === 'object'), true);
});

test('KERNEL-BOUNDARY-02 — the guard sees an import without from and one through other modules', (t) => {
  const cartella = mkdtempSync(join(tmpdir(), 'talos-confine-'));
  t.after(() => rimuoviCartellaDiProva(cartella));
  const casi = [
    ["import './workflow/x.mjs';", 1], ['const a = 1; import"./workflow/x.mjs"', 1], ["/* c */ import './workflow/x.mjs';", 1],
    ["import { a,\n  b } from './workflow/x.mjs';", 1], ["export * from './workflow/x.mjs';", 1], ["await import('./workflow/x.mjs');", 1],
    ["import { a } from './uno.mjs';", 1], ["import './uno.mjs';", 1], ["import './workflow-nome.mjs';\nimport 'node:fs';", 0], ["import './giro.mjs';", 0],
  ];
  const scrivi = (nome, testo) => { mkdirSync(dirname(join(cartella, nome)), { recursive: true }); writeFileSync(join(cartella, nome), testo); };
  scrivi('uno.mjs', "export * from './due/due.mjs';");
  scrivi('due/due.mjs', "import '../workflow/x.mjs';");
  scrivi('giro.mjs', "import './radice.mjs';");
  for (const [testo, attese] of casi) {
    scrivi('radice.mjs', testo);
    assert.equal(viePerWorkflow(join(cartella, 'radice.mjs')).vie.length, attese, testo);
  }
});
