/*
 * Riga 78 del registro dell'owner (decisione 11/11/2026 14:26, condizione del giudice): prima che un elenco di comandi di sola lettura
 * passi senza carta, una prova deve tenere ferma la difesa della ricerca dei programmi SUI COMANDI DEL MODELLO: un `ls.bat`, un `git.bat`
 * o un `git.cmd` messi nella cartella del progetto non girano. Su Windows cmd.exe cerca i programmi prima nella cartella corrente;
 * `NoDefaultCurrentDirectoryInExePath` (impostata da `difesa-ricerca-programmi.mjs`, primo import di server.mjs) lo spegne, e il comando
 * del modello la eredita perché `ambienteSenzaCredenziali` copia `process.env`. Questa prova ripete quel percorso in un processo figlio
 * nato SENZA la variabile: import della difesa, ambiente del nucleo, `lanciaComando` del nucleo con shell, cartella del progetto come cwd.
 * Prima di questa prova c'era solo `spawnSync('git')` senza shell (difesa-ricerca-programmi.test.mjs).
 * Come Hermes, che non si fida del contenuto del progetto per i comandi che lancia da solo (tools/working_diff.py:43).
 */
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const RADICE = join(dirname(fileURLToPath(import.meta.url)), '..');
const FIGLIO = `
const [, , radice, progetto] = process.argv;
const { pathToFileURL } = await import('node:url');
const { join } = await import('node:path');
const da = (p) => import(pathToFileURL(join(radice, p)).href);
await da('src/difesa-ricerca-programmi.mjs');
const { ambienteSenzaCredenziali } = await da('src/kernel/talosHarness.mjs');
const { lanciaComando } = await da('src/kernel/lanciatore-windows.mjs');
const corri = (comando) => new Promise((ok) => {
  const p = lanciaComando(comando, { cwd: progetto, shell: true, windowsHide: true, env: ambienteSenzaCredenziali() }, { log: () => {} });
  let out = '';
  p.stdout?.on('data', (d) => { out += d; });
  p.stderr?.on('data', (d) => { out += d; });
  p.on('error', (e) => ok({ comando, out: 'ERR ' + e.code }));
  p.on('close', (codice) => ok({ comando, codice, out }));
});
const esiti = [];
for (const c of ['ls', 'git --version', 'ls.bat', 'git.cmd']) esiti.push(await corri(c));
process.stdout.write('ESITI ' + JSON.stringify(esiti));
process.exit(0);
`;

test('78: un ls.bat, un git.bat e un git.cmd nel progetto non girano nei comandi del modello', { skip: process.platform !== 'win32' }, () => {
  const base = mkdtempSync(join(tmpdir(), 'talos-78-'));
  const progetto = join(base, 'progetto');
  writeFileSync(join(base, 'figlio.mjs'), FIGLIO);
  mkdirSync(progetto);
  writeFileSync(join(progetto, 'ls.bat'), '@echo PIANTATO-LS\r\n');
  writeFileSync(join(progetto, 'git.bat'), '@echo PIANTATO-GIT\r\n');
  writeFileSync(join(progetto, 'git.cmd'), '@echo PIANTATO-GITCMD\r\n');
  const env = {};
  for (const [k, v] of Object.entries(process.env)) if (k.toLowerCase() !== 'nodefaultcurrentdirectoryinexepath') env[k] = v;
  const r = spawnSync(process.execPath, [join(base, 'figlio.mjs'), RADICE, progetto], { env, cwd: base, encoding: 'utf8', windowsHide: true, timeout: 90_000 });
  const riga = /ESITI (.*)$/su.exec(r.stdout ?? '');
  assert.ok(riga, `il figlio non ha risposto: ${String(r.stderr).slice(-800)}`);
  const esiti = JSON.parse(riga[1]);
  assert.equal(esiti.length, 4);
  for (const e of esiti) assert.doesNotMatch(e.out, /PIANTATO/u, `${e.comando} ha lanciato il programma messo nel progetto`);
  const lsBat = esiti.find((e) => e.comando === 'ls.bat');
  assert.notEqual(lsBat.codice, 0, 'ls.bat scritto per nome non parte dalla cartella del progetto');
});

test('78: la difesa è il primo import del server, prima del nucleo', () => {
  const primo = readFileSync(join(RADICE, 'server.mjs'), 'utf8').split(/\r?\n/u).find((r) => r.startsWith('import '));
  assert.match(primo, /^import '\.\/src\/difesa-ricerca-programmi\.mjs';/u);
});
