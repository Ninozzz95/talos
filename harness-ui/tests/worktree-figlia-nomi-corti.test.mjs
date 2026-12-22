/**
 * Cura 029, rows 94 and 96 of list 0.2.9: the worktree of a child reached through an 8.3 SHORT name. `worktree-figlia.mjs`
 * reads every folder through `percorsoVero` (native realpath, `vero-percorso.mjs:33`), so a parent working in
 * `...\PROGET~1\sotto` gets its worktree in `...\Progetto Con Nome Lungo\.worktrees\…` and the child is told the long folder.
 * With the JavaScript resolve the short and the long spelling were two folders: the child fell back to the parent folder
 * («the folder is not inside the parent repository») or was given a short path that no screen shows.
 *
 * The repository is a real one, in a temporary folder with a LONG name with spaces. Its short name is asked to Windows
 * (`for %I in (...) do @echo %~sI`); when the volume does not make 8.3 names, `fsutil file setshortname` is tried on that
 * folder only (it needs the restore privilege). When there is still no short name, or this is not Windows, every test here
 * is SKIPPED with its reason: never green in silence.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, realpathSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { cartellaNelRepo, creaWorktreeFiglie } from '../src/worktree-figlia.mjs';
import { rimuoviCartellaDiProva } from './aiuto/rimuovi-cartella-di-prova.mjs';

const CON_TEMPO = { timeout: 60_000 };
const NOME_LUNGO = 'Progetto Con Nome Lungo';
const SEGMENTO_CORTO = /~\d/u;
const git = (cwd, ...argomenti) => execFileSync('git', argomenti, { cwd, encoding: 'utf8', windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] }).trim();
const minuscolo = (p) => p.toLowerCase();

/** The short spelling Windows gives for `percorso` (cmd's `%~sI`), or null. */
export function nomeCortoDi(percorso) {
  const r = spawnSync('cmd.exe', ['/d', '/s', '/c', `"for %I in ("${percorso}") do @echo %~sI"`], {
    windowsVerbatimArguments: true, encoding: 'utf8', windowsHide: true, timeout: 15_000,
  });
  const uscita = r.status === 0 ? String(r.stdout ?? '').trim() : '';
  return uscita === '' ? null : uscita;
}

/**
 * A real repository at `<tmp>/<NOME_LUNGO>` with one commit and a sub-folder `sotto`. ⇒ `{ lungo, corto, motivoSalto }`:
 * `motivoSalto` is set when the folder has no short spelling (the test must skip).
 */
function repoConNomeLungo(t) {
  if (process.platform !== 'win32') return { motivoSalto: '8.3 short names exist only on Windows' };
  const contenitore = realpathSync.native(mkdtempSync(join(tmpdir(), 'talos-wt-corti-')));
  t.after(() => rimuoviCartellaDiProva(contenitore));
  const lungo = join(contenitore, NOME_LUNGO);
  mkdirSync(join(lungo, 'sotto'), { recursive: true });
  let corto = nomeCortoDi(lungo);
  if (!corto || minuscolo(corto) === minuscolo(lungo)) {
    /* the volume does not make 8.3 names for new folders: give this one folder its short name, when the privilege allows it */
    spawnSync('fsutil', ['file', 'setshortname', lungo, 'PROGET~1'], { encoding: 'utf8', windowsHide: true, timeout: 15_000 });
    corto = nomeCortoDi(lungo);
  }
  if (!corto || minuscolo(corto) === minuscolo(lungo) || !SEGMENTO_CORTO.test(corto)) {
    return { motivoSalto: `no 8.3 short name for «${lungo}» on this volume (8.3 off, setshortname refused)` };
  }
  git(lungo, 'init', '-q', '-b', 'main');
  git(lungo, 'config', 'user.email', 'prova@example.invalid');
  git(lungo, 'config', 'user.name', 'prova');
  git(lungo, 'config', 'commit.gpgsign', 'false');
  writeFileSync(join(lungo, 'sotto', 'a.txt'), 'uno\n');
  git(lungo, 'add', '.');
  git(lungo, 'commit', '-q', '-m', 'base');
  return { lungo, corto, motivoSalto: null };
}

const conIlNomeLungo = (p, lungo) => minuscolo(p).startsWith(minuscolo(lungo)) && !SEGMENTO_CORTO.test(p.slice(lungo.length - NOME_LUNGO.length));

test('short name: the probe from the short folder gives the LONG repository root', CON_TEMPO, async (t) => {
  const r = repoConNomeLungo(t);
  if (r.motivoSalto) { t.skip(r.motivoSalto); return; }
  const gestore = creaWorktreeFiglie();
  const sonda = await gestore.sonda(join(r.corto, 'sotto'));
  assert.equal(sonda.ok, true, `probe refused: ${sonda.motivo}`);
  assert.equal(minuscolo(sonda.radice), minuscolo(r.lungo), `root «${sonda.radice}» is not the long «${r.lungo}» (short «${r.corto}»)`);
});

test('short name: the child started in the short folder GETS its worktree, under the long name, and is told the long folder', CON_TEMPO, async (t) => {
  const r = repoConNomeLungo(t);
  if (r.motivoSalto) { t.skip(r.motivoSalto); return; }
  const gestore = creaWorktreeFiglie();
  const doveCorto = join(r.corto, 'sotto');
  const sonda = await gestore.sonda(doveCorto);
  assert.equal(sonda.ok, true, `probe refused: ${sonda.motivo}`);
  const creato = await gestore.crea({ radice: sonda.radice, head: sonda.head, dove: doveCorto });
  assert.equal(creato.ok, true, `no worktree (fall back to the parent folder): ${creato.motivo}`);
  t.after(() => gestore.concludi(creato));
  /* `percorso` is what the registry keeps; `cartella` is the folder the child works in and the one shown for it */
  assert.ok(conIlNomeLungo(creato.percorso, r.lungo), `worktree «${creato.percorso}» is not under the long «${r.lungo}»`);
  assert.ok(conIlNomeLungo(creato.cartella, r.lungo), `child folder «${creato.cartella}» is not under the long «${r.lungo}»`);
  assert.equal(minuscolo(creato.cartella), minuscolo(join(creato.percorso, 'sotto')));
  assert.ok(existsSync(join(creato.cartella, 'a.txt')), 'the child folder in the worktree holds the committed file');
  const fine = await gestore.concludi(creato);
  assert.equal(fine.stato, 'rimosso');
});

test('short name: root found by the long name, child asked by the short one ⇒ still inside the repository, worktree given', CON_TEMPO, async (t) => {
  const r = repoConNomeLungo(t);
  if (r.motivoSalto) { t.skip(r.motivoSalto); return; }
  const gestore = creaWorktreeFiglie();
  const sonda = await gestore.sonda(r.lungo);
  assert.equal(sonda.ok, true, `probe refused: ${sonda.motivo}`);
  const doveCorto = join(r.corto, 'sotto');
  assert.equal(cartellaNelRepo(sonda.radice, doveCorto), true, `«${doveCorto}» is not seen inside «${sonda.radice}»`);
  const creato = await gestore.crea({ radice: sonda.radice, head: sonda.head, dove: doveCorto });
  assert.equal(creato.ok, true, `no worktree (fall back to the parent folder): ${creato.motivo}`);
  t.after(() => gestore.concludi(creato));
  assert.ok(conIlNomeLungo(creato.cartella, r.lungo), `child folder «${creato.cartella}» is not under the long «${r.lungo}»`);
});
