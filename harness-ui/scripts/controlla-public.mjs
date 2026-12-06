/*
 * Row 48 (owner 09/11, sheet 8a, choice B): what ships in `harness-ui/public/` is only what the frontend build produces.
 * Two files the build stopped producing (`lettore-documento.js`, `lettore-presentazione.js`, 3.2 MB) kept shipping because
 * the release copy (`Copy-Item … -Force`) overwrites and never removes. The release workflows now empty `public/` before the
 * copy, and this guard, run right after it, fails the job if `public/` holds a file that is not in `frontend/dist/`.
 *
 * Usage: node harness-ui/scripts/controlla-public.mjs [publicDir] [distDir]
 */
import { readdir } from 'node:fs/promises';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');

async function fileIn(radice, cartella = radice) {
  const voci = await readdir(cartella, { withFileTypes: true });
  const file = [];
  for (const voce of voci) {
    const assoluto = join(cartella, voce.name);
    if (voce.isDirectory()) file.push(...await fileIn(radice, assoluto));
    else file.push(relative(radice, assoluto).split('\\').join('/'));
  }
  return file;
}

/** The files of `publicDir` that `distDir` does not have, sorted: empty when the package is only the build. */
export async function fileFuoriDallaBuild({ publicDir = join(ROOT, 'public'), distDir = join(ROOT, 'frontend', 'dist') } = {}) {
  const dallaBuild = new Set(await fileIn(resolve(distDir)));
  return (await fileIn(resolve(publicDir))).filter((file) => !dallaBuild.has(file)).sort();
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [publicDir, distDir] = process.argv.slice(2);
  fileFuoriDallaBuild({ ...(publicDir ? { publicDir } : {}), ...(distDir ? { distDir } : {}) }).then((fuori) => {
    if (fuori.length === 0) { console.log('public/ holds only files of the frontend build'); return; }
    console.error(`public/ holds ${fuori.length} file(s) the frontend build does not produce:\n${fuori.map((f) => `  ${f}`).join('\n')}`);
    process.exitCode = 1;
  }).catch((error) => { console.error(error.message); process.exitCode = 1; });
}
