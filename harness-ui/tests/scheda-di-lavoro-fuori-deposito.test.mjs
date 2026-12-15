/*
 * Riga 51, P2 della linea Performance (PC 0.2.7, 06/12/2026): niente `git` fuori da un deposito.
 * Misurato l'11/11 (RAPPORTO-AGENTE-VELOCITA-PASSO-1): 63,5 ms su 72,7 del primo messaggio di una chat nuova erano il preambolo,
 * quasi tutto l'avvio di `git` su Windows. Fuori da un deposito la scheda di lavoro lanciava lo stesso quattro `git`
 * (`rev-parse` e `config` di `statoGit`, poi `config` e `log -3` in fila in `ultimiCommit`) per scoprire che non c'era niente.
 * Come i concorrenti, prima si guarda il disco: un `.git` (cartella o file) risalendo fino alla radice, oppure la cartella stessa
 * che è un deposito senza albero (HEAD, objects, refs). Codex `codex-rs/git-utils/src/info.rs:763-780`; Hermes
 * `agent/coding_context.py:208-210`; pi `packages/coding-agent/src/core/footer-data-provider.ts:17-48`.
 * Il controllo è PRUDENTE: dice «fuori» solo quando git non potrebbe trovare niente; nel dubbio si lancia git come prima.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import cp, { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { syncBuiltinESMExports } from 'node:module';
import * as moduloScheda from '../src/scheda-di-lavoro.mjs';
import { rimuoviCartellaDiProva } from './aiuto/rimuovi-cartella-di-prova.mjs';

/* per nome dal modulo: prima della cura `forseDentroUnDeposito` non esiste, e la prova rossa deve dire QUALE git parte, non un import mancante */
const { schedaDiLavoro } = moduloScheda;
const forseDentroUnDeposito = (...a) => moduloScheda.forseDentroUnDeposito(...a);

const IDENTITA = ['-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'commit.gpgsign=false'];
const git = (cwd, args) => execFileSync('git', [...IDENTITA, ...args], { cwd, stdio: ['ignore', 'pipe', 'pipe'] }).toString();

/** Conta i `git` lanciati da qui in poi (tutte le strade del servizio passano da `child_process.spawn`). */
function spiaGit(t) {
  const vero = cp.spawn;
  const chiamate = [];
  cp.spawn = function spawnSpiato(comando, ...resto) {
    if (/^git(?:\.exe)?$/iu.test(path.basename(String(comando)))) chiamate.push(Array.isArray(resto[0]) ? resto[0].join(' ') : '');
    return vero.call(this, comando, ...resto);
  };
  syncBuiltinESMExports();
  t.after(() => { cp.spawn = vero; syncBuiltinESMExports(); });
  return chiamate;
}

function cartellaTemporanea(t, prefisso) {
  const radice = fs.mkdtempSync(path.join(os.tmpdir(), prefisso));
  t.after(() => rimuoviCartellaDiProva(radice));
  return radice;
}

/** CONTROLLO: sopra la cartella temporanea non c'è un deposito (altrimenti la prova non dice niente su questa macchina). */
function fuoriDaOgniDeposito(dir) {
  try { execFileSync('git', ['rev-parse', '--git-dir'], { cwd: dir, stdio: 'ignore' }); return false; } catch { return true; }
}

function depositoConUnCommit(t, prefisso = 'talos-p2-dep-') {
  const dir = path.join(cartellaTemporanea(t, prefisso), 'progetto');
  fs.mkdirSync(dir);
  git(dir, ['init', '-q']);
  fs.writeFileSync(path.join(dir, 'a.txt'), 'uno\n');
  git(dir, ['add', 'a.txt']);
  git(dir, ['commit', '-q', '-m', 'primo commit della prova']);
  return dir;
}

test('P2-FUORI-01 outside a repository the work sheet launches no git at all, and still says it is not a repository', async (t) => {
  const dir = path.join(cartellaTemporanea(t, 'talos-p2-fuori-'), 'progetto');
  fs.mkdirSync(dir);
  fs.writeFileSync(path.join(dir, 'package.json'), '{"name":"x","scripts":{"test":"node --test"}}');
  if (!fuoriDaOgniDeposito(dir)) { t.skip('a repository sits above the temp folder on this machine'); return; }
  const chiamate = spiaGit(t);
  const scheda = await schedaDiLavoro({ cartella: dir });
  assert.deepEqual(chiamate, [], 'no git process outside a repository');
  assert.equal(scheda.git, null);
  assert.deepEqual(scheda.commit, []);
  assert.match(scheda.testo, /Git: this folder is not a repository\./u);
  assert.doesNotMatch(scheda.testo, /Ultimi commit/u);
  assert.match(scheda.testo, /Verifica: /u, 'the rest of the sheet is still built');
});

test('P2-FUORI-02 inside a repository nothing changes: branch, state and the last commits are still read with git', async (t) => {
  const dir = depositoConUnCommit(t);
  const chiamate = spiaGit(t);
  const scheda = await schedaDiLavoro({ cartella: dir });
  assert.ok(chiamate.some((c) => c.includes('log -3')), `git log ran (${chiamate.join(' ; ')})`);
  assert.ok(chiamate.some((c) => c.includes('rev-parse --is-inside-work-tree')));
  assert.ok(scheda.git && scheda.git.ramo, 'the branch is read');
  assert.equal(scheda.git.nonSalvate, 0);
  assert.equal(scheda.commit.length, 1);
  assert.match(scheda.commit[0], /primo commit della prova/u);
});

test('P2-FUORI-03 a subfolder deep inside a repository is inside: git still runs', async (t) => {
  const dir = depositoConUnCommit(t);
  const sotto = path.join(dir, 'a', 'b', 'c');
  fs.mkdirSync(sotto, { recursive: true });
  const chiamate = spiaGit(t);
  const scheda = await schedaDiLavoro({ cartella: sotto });
  assert.ok(chiamate.length > 0);
  assert.equal(scheda.commit.length, 1);
  assert.equal(await forseDentroUnDeposito(sotto), true);
});

test('P2-FUORI-04 a linked worktree (.git is a FILE) is inside: git still runs and reads its commits', async (t) => {
  const dir = depositoConUnCommit(t);
  const albero = path.join(path.dirname(dir), 'albero');
  git(dir, ['worktree', 'add', '-q', '-b', 'altro', albero]);
  assert.ok(fs.statSync(path.join(albero, '.git')).isFile(), 'CONTROLLO: in a worktree .git is a file');
  const chiamate = spiaGit(t);
  const scheda = await schedaDiLavoro({ cartella: albero });
  assert.ok(chiamate.some((c) => c.includes('log -3')));
  assert.equal(scheda.git?.ramo, 'altro');
  assert.equal(scheda.commit.length, 1);
});

test('P2-FUORI-05 a bare repository (the folder IS a git dir, no .git inside) counts as inside: git decides, as before', async (t) => {
  const dir = depositoConUnCommit(t);
  const nudo = path.join(path.dirname(dir), 'nudo.git');
  execFileSync('git', ['clone', '-q', '--bare', dir, nudo], { stdio: 'ignore' });
  assert.equal(fs.existsSync(path.join(nudo, '.git')), false, 'CONTROLLO: no .git entry in a bare repository');
  assert.equal(await forseDentroUnDeposito(nudo), true);
  assert.equal(await forseDentroUnDeposito(path.join(nudo, 'refs')), true, 'inside the git dir of a bare repository too');
  /* git lo apre (un `git log` qui risponde); la scheda di oggi ne legge zero commit — misurato prima della cura sul codice
     di 67a8e671d — e la cura non cambia questo: chiede a git come prima, non decide il disco */
  const chiamate = spiaGit(t);
  await schedaDiLavoro({ cartella: nudo });
  assert.ok(chiamate.some((c) => c.includes('rev-parse --is-inside-work-tree')), 'git is still asked');
});

test('P2-FUORI-06 GIT_DIR in the environment makes every folder a possible repository: git runs as before', async (t) => {
  const dir = path.join(cartellaTemporanea(t, 'talos-p2-gitdir-'), 'progetto');
  fs.mkdirSync(dir);
  if (!fuoriDaOgniDeposito(dir)) { t.skip('a repository sits above the temp folder on this machine'); return; }
  const prima = process.env.GIT_DIR;
  process.env.GIT_DIR = path.join(dir, 'altrove.git');
  t.after(() => { if (prima === undefined) delete process.env.GIT_DIR; else process.env.GIT_DIR = prima; });
  assert.equal(await forseDentroUnDeposito(dir), true);
});

test('P2-FUORI-07 the disk check alone: no .git anywhere up the tree is outside, a .git folder or file at any level is inside', async (t) => {
  const radice = cartellaTemporanea(t, 'talos-p2-disco-');
  const fuori = path.join(radice, 'x', 'y');
  fs.mkdirSync(fuori, { recursive: true });
  if (!fuoriDaOgniDeposito(fuori)) { t.skip('a repository sits above the temp folder on this machine'); return; }
  assert.equal(await forseDentroUnDeposito(fuori), false);
  /* un `.git` vuoto o rotto: git lo scarterebbe e salirebbe, qui si resta prudenti e si lascia decidere a git */
  fs.mkdirSync(path.join(radice, 'x', '.git'));
  assert.equal(await forseDentroUnDeposito(fuori), true, 'a .git folder two levels up');
  /* BC-09 classe A: `.git` è la cartella vuota creata due righe sopra, nessuno la tiene aperta */
  rimuoviCartellaDiProva(path.join(radice, 'x', '.git'));
  fs.writeFileSync(path.join(radice, '.git'), 'gitdir: altrove\n');
  assert.equal(await forseDentroUnDeposito(fuori), true, 'a .git file three levels up');
  assert.equal(await forseDentroUnDeposito(''), false);
  assert.equal(await forseDentroUnDeposito(path.join(radice, 'non-esiste', 'davvero')), true, 'a .git above a missing folder still counts');
});

test('P2-FUORI-08 an injected git executor (tests, CLI) is never short-circuited by the disk check', async () => {
  const visti = [];
  const eseguiGit = async (argomenti) => {
    visti.push(argomenti.join(' '));
    if (argomenti[0] === 'rev-parse' && argomenti[1] === '--is-inside-work-tree') return 'true\n';
    if (argomenti[0] === 'rev-parse') return 'finto\n';
    if (argomenti[0] === 'status') return '';
    if (argomenti[0] === 'log') return 'abc1234 commit finto\n';
    return '';
  };
  const scheda = await schedaDiLavoro({ cartella: path.join(os.tmpdir(), 'talos-p2-non-esiste-mai'), eseguiGit });
  assert.ok(visti.some((v) => v.startsWith('log')), 'the injected executor is asked for the log');
  assert.deepEqual(scheda.commit, ['abc1234 commit finto']);
});

test('P2-FUORI-09 a git dir made by hand (HEAD, objects, refs) is inside, two of the three are not; variables from the given environment count', async (t) => {
  const radice = cartellaTemporanea(t, 'talos-p2-amano-');
  const nudo = path.join(radice, 'nudo');
  if (!fuoriDaOgniDeposito(radice)) { t.skip('a repository sits above the temp folder on this machine'); return; }
  fs.mkdirSync(path.join(nudo, 'objects'), { recursive: true });
  fs.writeFileSync(path.join(nudo, 'HEAD'), 'ref: refs/heads/main\n');
  assert.equal(await forseDentroUnDeposito(nudo, { ambiente: {} }), false, 'HEAD and objects without refs: not a git dir');
  fs.mkdirSync(path.join(nudo, 'refs'));
  assert.equal(await forseDentroUnDeposito(nudo, { ambiente: {} }), true, 'HEAD, objects and refs: a git dir');
  assert.equal(await forseDentroUnDeposito(path.join(nudo, 'refs'), { ambiente: {} }), true, 'and below it');
  assert.equal(await forseDentroUnDeposito(radice, { ambiente: {} }), false, 'its parent is not');
  assert.equal(await forseDentroUnDeposito(radice, { ambiente: { GIT_WORK_TREE: radice } }), true, 'GIT_WORK_TREE');
  assert.equal(await forseDentroUnDeposito(radice, { ambiente: { GIT_COMMON_DIR: nudo } }), true, 'GIT_COMMON_DIR');
  assert.equal(await forseDentroUnDeposito(null), false);
  assert.equal(await forseDentroUnDeposito('   '), false);
});

test('P2-FUORI-10 the whole preamble of a new chat outside a repository launches no git; with an injected executor git is still asked', async (t) => {
  const { contestoDelProgetto } = await import('../src/contesto-del-progetto.mjs');
  const dir = path.join(cartellaTemporanea(t, 'talos-p2-preambolo-'), 'progetto');
  fs.mkdirSync(path.join(dir, 'src'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'src', 'a.mjs'), 'export const a = 1;\n');
  if (!fuoriDaOgniDeposito(dir)) { t.skip('a repository sits above the temp folder on this machine'); return; }
  const chiamate = spiaGit(t);
  const preambolo = await contestoDelProgetto({ cartella: dir, permesso: 'ask', modello: `p2-fuori-${Date.now()}` });
  assert.deepEqual(chiamate, [], 'no git process for the preamble of a new chat outside a repository');
  assert.match(preambolo.testo, /Git: this folder is not a repository\./u);
  const visti = [];
  const eseguiGit = async (argomenti) => { visti.push(argomenti[0]); return null; };
  await schedaDiLavoro({ cartella: dir, eseguiGit });
  assert.ok(visti.includes('rev-parse') && visti.includes('log'), `the injected executor decides (${visti.join(',')})`);
});

/*
 * Giro 2 della P2 (revisione avversaria del 06/12, giudice/corsie/REVISIONE-PERF027-P2-2026-12-06.md): git risale dal percorso
 * VERO (Git for Windows prende la cartella corrente già sciolta; su Linux, macOS e Android `getcwd()` è fisico), la risalita del
 * controllo dal percorso SCRITTO. Una giunzione, un link simbolico o un'unità subst che punta a una SOTTOCARTELLA di un deposito
 * dava un falso «fuori»: la scheda perdeva ramo, stato e commit. E un permesso negato valeva «non c'è».
 */

/** Una cartella temporanea fuori da ogni deposito con dentro una giunzione verso `bersaglio` (tipo 'junction': niente privilegi). */
function giunzioneVerso(t, bersaglio) {
  const radice = fs.mkdtempSync(path.join(os.tmpdir(), 'talos-p2-giunzione-'));
  const link = path.join(radice, 'collegamento');
  fs.symlinkSync(bersaglio, link, 'junction');
  /* prima il collegamento, poi la cartella: la pulizia non deve mai attraversare la giunzione e toccare il deposito */
  t.after(() => { try { fs.unlinkSync(link); } catch { /* già tolto */ } rimuoviCartellaDiProva(radice); });
  return { radice, link };
}

const erroreDelDisco = (code) => async () => { throw Object.assign(new Error(`${code}: prova`), { code }); };

test('P2-FUORI-11 a junction outside any repository that points INSIDE a repository is inside, and the sheet reads the commit as git does', { skip: process.platform !== 'win32' && 'junctions are a Windows thing; the symlink case is the same code path' }, async (t) => {
  const deposito = depositoConUnCommit(t, 'talos-p2-giu-dep-');
  const dentro = path.join(deposito, 'a', 'b');
  fs.mkdirSync(dentro, { recursive: true });
  const { radice, link } = giunzioneVerso(t, dentro);
  if (!fuoriDaOgniDeposito(radice)) { t.skip('a repository sits above the temp folder on this machine'); return; }
  assert.equal(git(link, ['rev-parse', '--is-inside-work-tree']).trim(), 'true', 'CONTROL: git, started from the junction, finds the repository');
  assert.equal(await forseDentroUnDeposito(link, { ambiente: {} }), true, 'the check must see what git sees');
  assert.equal(await forseDentroUnDeposito(path.join(radice), { ambiente: {} }), false, 'the folder that holds the junction is still outside');
  const chiamate = spiaGit(t);
  const scheda = await schedaDiLavoro({ cartella: link });
  assert.ok(chiamate.some((c) => c.startsWith('rev-parse')), 'git is asked from the junction');
  assert.ok(scheda.commit.some((c) => c.endsWith('primo commit della prova')), `the sheet reads the commit (${JSON.stringify(scheda.commit)})`);
  assert.doesNotMatch(scheda.testo, /not a repository/u);
});

/** Una lettera di unità libera per subst, o null. */
function letteraLibera() {
  for (const lettera of 'ZYXWVUTSRQP') if (!fs.existsSync(`${lettera}:/`)) return lettera;
  return null;
}

test('P2-FUORI-12 a subst drive on a subfolder of a repository is inside, at its root and below it', { skip: process.platform !== 'win32' && 'subst is a Windows thing' }, async (t) => {
  const deposito = depositoConUnCommit(t, 'talos-p2-subst-dep-');
  fs.mkdirSync(path.join(deposito, 'a', 'b', 'c'), { recursive: true });
  const lettera = letteraLibera();
  if (!lettera) { t.skip('no free drive letter for subst'); return; }
  try { execFileSync('subst', [`${lettera}:`, path.join(deposito, 'a')], { stdio: 'ignore' }); } catch { t.skip('subst is not available here'); return; }
  t.after(() => { try { execFileSync('subst', [`${lettera}:`, '/D'], { stdio: 'ignore' }); } catch { /* già tolta */ } });
  const radiceUnita = `${lettera}:/`;
  const sotto = `${lettera}:/b/c`;
  assert.equal(git(sotto, ['rev-parse', '--is-inside-work-tree']).trim(), 'true', 'CONTROL: git, started from the subst drive, finds the repository');
  assert.equal(await forseDentroUnDeposito(radiceUnita, { ambiente: {} }), true, 'root of the subst drive');
  assert.equal(await forseDentroUnDeposito(sotto, { ambiente: {} }), true, 'below it');
  const scheda = await schedaDiLavoro({ cartella: sotto });
  assert.ok(scheda.commit.some((c) => c.endsWith('primo commit della prova')), `the sheet reads the commit (${JSON.stringify(scheda.commit)})`);
});

test('P2-FUORI-13 a denied permission (EPERM, EACCES) means "maybe inside", so git runs as before; only ENOENT and ENOTDIR mean "not there"', async (t) => {
  const dir = path.join(cartellaTemporanea(t, 'talos-p2-permesso-'), 'progetto');
  fs.mkdirSync(dir);
  const nientePercorsoVero = async (p) => p;
  for (const code of ['EPERM', 'EACCES', 'EBUSY']) {
    assert.equal(await forseDentroUnDeposito(dir, { ambiente: {}, disco: { stat: erroreDelDisco(code), realpath: nientePercorsoVero } }), true, `${code} on stat`);
  }
  for (const code of ['ENOENT', 'ENOTDIR']) {
    assert.equal(await forseDentroUnDeposito(dir, { ambiente: {}, disco: { stat: erroreDelDisco(code), realpath: nientePercorsoVero } }), false, `${code} on stat keeps the gain`);
  }
  /* il percorso vero illeggibile: nel dubbio git; inesistente: fuori come prima (git stesso non ci entra) */
  assert.equal(await forseDentroUnDeposito(dir, { ambiente: {}, disco: { stat: erroreDelDisco('ENOENT'), realpath: erroreDelDisco('EPERM') } }), true, 'EPERM on realpath');
  assert.equal(await forseDentroUnDeposito(dir, { ambiente: {}, disco: { stat: erroreDelDisco('ENOENT'), realpath: erroreDelDisco('ENOENT') } }), false, 'ENOENT on realpath');
});
