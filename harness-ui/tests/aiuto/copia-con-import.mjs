/*
 * A copy of a source module TOGETHER with everything it imports by relative path, found by reading the imports instead of a list
 * kept by hand (20/12/2026). The lists went stale in silence: `path-policy.mjs` started to import `path-policy-mai-scrivibili.mjs`
 * on 19/12 and three permission files, the only ones that ask the path policy its Linux answers, stopped loading; the packaged
 * launcher copy (LNP-07) had lost `forme-di-segreto.mjs` the same way.
 * Only builtins and relative files are allowed: a bare package is not resolvable from a temporary folder, so it stops here, by name.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';

/* `import … from 'x'`, `export … from 'x'` and `import 'x'` open a statement at the start of a line; `import('x')` can be anywhere. */
const STATICI = /^[ \t]*(?:import|export)\b[^'"`;]*?\bfrom\s*(['"])([^'"\n]+)\1|^[ \t]*import\s*(['"])([^'"\n]+)\3/gmu;
const DINAMICI = /\bimport\(\s*(['"])(\.{1,2}\/[^'"\n]+)\1\s*\)/gu;

/** The specifiers a module loads, in order: every static one, and the dynamic ones written as a relative literal. */
export function importDi(testo) {
  return [...[...testo.matchAll(STATICI)].map((m) => m[2] ?? m[4]), ...[...testo.matchAll(DINAMICI)].map((m) => m[2])];
}

/** Copies `ingresso` (relative to `radice`) and its relative imports, all the way down, under `destinazione` with the same paths.
 *  `trasforma(testo, nome)` may rewrite each module. Returns the copied names, with forward slashes. */
export function copiaConGliImport({ radice, ingresso, destinazione, trasforma = (testo) => testo }) {
  const copiati = new Set();
  const coda = [resolve(radice, ingresso)];
  while (coda.length) {
    const file = coda.pop();
    const nome = relative(radice, file);
    if (nome.startsWith('..') || isAbsolute(nome)) throw new Error(`Import outside ${radice}: ${file}`);
    if (copiati.has(nome)) continue;
    copiati.add(nome);
    const testo = readFileSync(file, 'utf8');
    for (const specificatore of importDi(testo)) {
      if (specificatore.startsWith('./') || specificatore.startsWith('../')) coda.push(resolve(dirname(file), specificatore));
      else if (!specificatore.startsWith('node:')) throw new Error(`${nome} imports the package «${specificatore}»: a temporary copy cannot resolve it`);
    }
    const copia = join(destinazione, nome);
    mkdirSync(dirname(copia), { recursive: true });
    writeFileSync(copia, trasforma(testo, nome));
  }
  return [...copiati].map((nome) => nome.split(sep).join('/')).sort();
}

/** The Linux twin of a module of `src`: the same source, with the POSIX paths and the platform written in. */
export function gemelloDiLinux({ radice, ingresso, destinazione }) {
  return copiaConGliImport({
    radice, ingresso, destinazione,
    trasforma(testo, nome) {
      const gemello = testo.replaceAll("from 'node:path'", () => "from 'node:path/posix'").replaceAll('process.platform', () => "'linux'");
      /* a path module that keeps the rules of the PC running the test would make the twin answer for Windows without saying so */
      if (importDi(gemello).includes('node:path')) throw new Error(`${nome}: an import of node:path was not rewritten for the Linux twin`);
      return gemello;
    },
  });
}
