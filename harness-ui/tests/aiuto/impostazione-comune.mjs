/*
 * Item 49 (owner decision 8c, option B, 0.2.6): the COMMON SETUP of the test files, loaded before any test module
 * (`node --test --import=./tests/aiuto/impostazione-comune.mjs`, see `verify:all`), plus the GUARD that fails the run when a test skips it.
 *
 * 1. Fake folders for everyone. `createSessionRegistry` and `createHttpApp` default their seven GLOBAL stores to folders beside the
 *    code (`../.memory-store/` … `../.plugin-trust/`, src/session-registry.mjs:3238-3456, src/http-app.mjs:3643-3645); in the folder
 *    of a running TALOS they hold the person's real memories (decision 381, tests/aiuto/cartelle-globali-di-prova.mjs). 253 test
 *    files still build registries without fake folders. Here every `node:fs` call that names a path inside those seven folders goes
 *    to the same path under one temp folder of THIS process (created at the first such call, removed at exit): an absent store
 *    reads as empty, as in a fresh install, and nothing beside the code is read or written. The path strings the product keeps do
 *    not change, so a test of the product default still sees the default. Children that inherit the environment load this file too
 *    (NODE_OPTIONS).
 * 2. The guard, in the process that runs the tests (`node --test`, not a test file): it notes what the seven folders hold when the
 *    run starts and compares at the end. A change means some process wrote there without this setup (a child started with its own
 *    environment, a file run without `--import`): the run ends with exit code 1 and names the folder. Reads that skip the setup
 *    leave no trace a guard can see; the redirect of point 1 is what keeps them away.
 * Hermes does the same for its home: «Sandbox HERMES_HOME before ANY test module is imported» (hermes-agent-2026-11-27 tests/conftest.py:57).
 * `TALOS_PROVA_RADICE_DEL_CODICE` moves the root of the seven folders: only for the test of this file (tests/impostazione-comune.test.mjs).
 */
import fs from 'node:fs';
import { syncBuiltinESMExports } from 'node:module';
import { tmpdir } from 'node:os';
import { join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { rimuoviCartellaDiProva } from './rimuovi-cartella-di-prova.mjs';

const INSTALLATA = Symbol.for('talos.prova.impostazioneComune');
export const URL_IMPOSTAZIONE = import.meta.url;
export const RADICE_DEL_CODICE = resolve(process.env.TALOS_PROVA_RADICE_DEL_CODICE || fileURLToPath(new URL('../../', import.meta.url)));
export const NOMI_DELLE_CARTELLE_GLOBALI = Object.freeze(['.memory-store', '.notes-store', '.tasks-store', '.tool-forge-store', '.hooks-trust', '.mcp-trust', '.plugin-trust']);
export const CARTELLE_VERE = Object.freeze(NOMI_DELLE_CARTELLE_GLOBALI.map((nome) => join(RADICE_DEL_CODICE, nome)));
export const SEGNO_DELLA_GUARDIA = 'TALOS-GUARDIA-IMPOSTAZIONE-COMUNE';

const vero = { mkdtempSync: fs.mkdtempSync, rmSync: fs.rmSync, readdirSync: fs.readdirSync, statSync: fs.statSync };
const confronta = process.platform === 'win32' ? (p) => p.toLowerCase() : (p) => p;
let sabbia = null;

/** The path under the temp folder when `cosa` names a path inside one of the seven folders; `cosa` itself otherwise. */
export function deviaPercorso(cosa) {
  let percorso;
  if (typeof cosa === 'string') percorso = cosa;
  else if (cosa instanceof URL && cosa.protocol === 'file:') percorso = fileURLToPath(cosa);
  else if (Buffer.isBuffer(cosa)) percorso = cosa.toString();
  else return cosa;
  const assoluto = resolve(percorso);
  const chiave = confronta(assoluto);
  if (!CARTELLE_VERE.some((c) => chiave === confronta(c) || chiave.startsWith(confronta(c) + sep))) return cosa;
  sabbia ??= vero.mkdtempSync(join(tmpdir(), 'talos-comune-'));
  return join(sabbia, relative(RADICE_DEL_CODICE, assoluto));
}

const UN_PERCORSO = ['access', 'appendFile', 'chmod', 'chown', 'lchown', 'lutimes', 'mkdir', 'open', 'opendir', 'readdir', 'readFile',
  'readlink', 'realpath', 'rm', 'rmdir', 'stat', 'lstat', 'statfs', 'truncate', 'unlink', 'utimes', 'writeFile', 'exists'];
const DUE_PERCORSI = ['copyFile', 'cp', 'link', 'rename', 'symlink'];
const ALTRE = ['createReadStream', 'createWriteStream', 'watch', 'watchFile', 'unwatchFile'];

function avvolgi(oggetto, nome, quanti) {
  const originale = oggetto[nome];
  if (typeof originale !== 'function') return;
  const nuova = function (...argomenti) {
    for (let i = 0; i < quanti && i < argomenti.length; i += 1) argomenti[i] = deviaPercorso(argomenti[i]);
    return originale.apply(this, argomenti);
  };
  Object.defineProperties(nuova, Object.getOwnPropertyDescriptors(originale));
  oggetto[nome] = nuova;
}

/** What the seven folders hold: one `path size mtime` line per entry, sorted. Absent folders hold nothing. */
export function improntaDelleCartelle(cartelle = CARTELLE_VERE) {
  const righe = [];
  const visita = (cartella) => {
    let voci;
    try { voci = vero.readdirSync(cartella, { withFileTypes: true }); } catch (errore) { if (errore.code === 'ENOENT' || errore.code === 'ENOTDIR') return; throw errore; }
    for (const voce of voci) {
      const percorso = join(cartella, voce.name);
      if (voce.isDirectory()) { righe.push(percorso + sep); visita(percorso); continue; }
      const info = vero.statSync(percorso, { throwIfNoEntry: false });
      righe.push(`${percorso} ${info?.size ?? '?'} ${info?.mtimeMs ?? '?'}`);
    }
  };
  for (const cartella of cartelle) {
    if (vero.statSync(cartella, { throwIfNoEntry: false })) righe.push(cartella + sep);
    visita(cartella);
  }
  return righe.sort();
}

function installa() {
  globalThis[INSTALLATA] = true;
  for (const nome of UN_PERCORSO) { avvolgi(fs, nome, 1); avvolgi(fs, nome + 'Sync', 1); avvolgi(fs.promises, nome, 1); }
  for (const nome of DUE_PERCORSI) { avvolgi(fs, nome, 2); avvolgi(fs, nome + 'Sync', 2); avvolgi(fs.promises, nome, 2); }
  for (const nome of ALTRE) avvolgi(fs, nome, 1);
  syncBuiltinESMExports();
  const opzione = '--import=' + URL_IMPOSTAZIONE;
  if (!String(process.env.NODE_OPTIONS ?? '').split(/\s+/).includes(opzione)) process.env.NODE_OPTIONS = `${process.env.NODE_OPTIONS ?? ''} ${opzione}`.trim();
  process.on('exit', () => { if (sabbia) { try { rimuoviCartellaDiProva(sabbia, { rimuovi: vero.rmSync }); } catch {} } });
}

if (!globalThis[INSTALLATA]) installa();

/* The guard runs in the runner: `--import` reaches only the test files' processes, `--test-global-setup` (Node >= 24.0, test.md
   «Global setup and teardown») runs once in the runner, before all tests and after them. Loading this file there installs point 1 in
   the runner too, so NODE_OPTIONS carries it to every test file. */
let improntaIniziale = null;

export function globalSetup() {
  improntaIniziale = improntaDelleCartelle();
}

export function globalTeardown() {
  if (!improntaIniziale) return;
  const dopo = improntaDelleCartelle();
  const prima = improntaIniziale;
  improntaIniziale = null;
  const cambiate = [...dopo.filter((r) => !prima.includes(r)), ...prima.filter((r) => !dopo.includes(r))];
  if (!cambiate.length) return;
  const testo = `${SEGNO_DELLA_GUARDIA}: a test skipped the common setup (tests/aiuto/impostazione-comune.mjs) and changed the global folders beside the code:\n${cambiate.map((r) => '  ' + r).join('\n')}`;
  // Node 24.18 does not print an error thrown here and called this twice (measured 30/11): the text goes to stderr once, the exit code says it
  process.stderr.write(testo + '\n');
  process.exitCode = 1;
  throw new Error(testo);
}
