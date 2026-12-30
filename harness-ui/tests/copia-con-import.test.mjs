import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

import { copiaConGliImport, gemelloDiLinux, importDi } from './aiuto/copia-con-import.mjs';
import { rimuoviCartellaDiProvaAttesa } from './aiuto/rimuovi-cartella-di-prova.mjs';

function banco(t, file) {
  const base = realpathSync.native(mkdtempSync(join(tmpdir(), 'talos-copia-import-')));
  t.after(() => rimuoviCartellaDiProvaAttesa(base));
  const radice = join(base, 'src');
  for (const [nome, testo] of Object.entries(file)) {
    mkdirSync(dirname(join(radice, nome)), { recursive: true });
    writeFileSync(join(radice, nome), testo);
  }
  return { radice, ingresso: 'a.mjs', destinazione: join(base, 'copia') };
}

test('COPIA-1: every form of relative import is followed, down the tree, around a cycle, and nothing else is copied', (t) => {
  const b = banco(t, {
    'a.mjs': "import { b } from './b.mjs';\nimport {\n  c,\n  d,\n} from './sotto/c.mjs';\nimport './effetto.mjs';\nexport { e } from './e.mjs';\nexport * from \"./f.mjs\";\nexport const g = () => import('./g.mjs');\n",
    'b.mjs': "import './a.mjs';\nimport { join } from 'node:path';\nexport const b = join;\n", 'sotto/c.mjs': "import '../h.mjs';\nexport const c = 1, d = 2;\n",
    'effetto.mjs': '', 'e.mjs': 'export const e = 1;', 'f.mjs': 'export const f = 1;', 'g.mjs': '', 'h.mjs': '', 'mai-importato.mjs': '',
  });
  assert.deepEqual(copiaConGliImport(b), ['a.mjs', 'b.mjs', 'e.mjs', 'effetto.mjs', 'f.mjs', 'g.mjs', 'h.mjs', 'sotto/c.mjs']);
  assert.equal(readFileSync(join(b.destinazione, 'sotto/c.mjs'), 'utf8'), readFileSync(join(b.radice, 'sotto/c.mjs'), 'utf8'));
});

test('COPIA-2: words that look like an import, in a comment or a string, are not followed', () => {
  assert.deepEqual(importDi("// taken from './x.mjs'\n/* the rule comes\n * from './y.mjs' */\nconst s = \"from './z.mjs'\";\nexport const k = 1;\nconst w = 'q';\n"), []);
});

test('COPIA-3: a missing file, a package and a file outside the root stop the copy by name', (t) => {
  assert.throws(() => copiaConGliImport(banco(t, { 'a.mjs': "import './manca.mjs';" })), /manca\.mjs/u);
  assert.throws(() => copiaConGliImport(banco(t, { 'a.mjs': "import x from 'pacchetto';" })), /«pacchetto»/u);
  assert.throws(() => copiaConGliImport(banco(t, { 'a.mjs': "import '../fuori.mjs';" })), /Import outside/u);
});

test('COPIA-4: the Linux twin gets POSIX paths and the platform, and refuses a node:path it could not rewrite', (t) => {
  const b = banco(t, { 'a.mjs': "import { sep } from 'node:path';\nexport const r = [sep, process.platform];\n" });
  gemelloDiLinux(b);
  assert.equal(readFileSync(join(b.destinazione, 'a.mjs'), 'utf8'), "import { sep } from 'node:path/posix';\nexport const r = [sep, 'linux'];\n");
  assert.throws(() => gemelloDiLinux(banco(t, { 'a.mjs': 'import { sep } from "node:path";\n' })), /a\.mjs: an import of node:path/u);
});
