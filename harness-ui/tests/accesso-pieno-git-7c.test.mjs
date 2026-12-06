/*
 * Registro owner riga 46 (decisione 7c, 09/11/2026 20:14, D09-2014:9): in Accesso pieno la carta torna SOLO per `.git/hooks` e
 * `.git/config`, non per il resto di `.git/`, misurata sui 20 comandi della 375. La 155 (04/11) resta per tutto il resto.
 * Un gancio di git o la sua configurazione (`core.hooksPath`, `alias`, `core.fsmonitor`) fanno girare codice più tardi, fuori da
 * TALOS, al prossimo `git commit` della persona.
 * Ambiente: cartelle temporanee del profilo finto, nessuna chiave, la persona dice sempre NO.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import * as politica from '../src/path-policy.mjs';
import { createSessionRegistry } from '../src/session-registry.mjs';
import { talosLavora } from '../src/kernel/talosHarness.mjs';
import { rimuoviCartellaDiProvaAttesa } from './aiuto/rimuovi-cartella-di-prova.mjs';

const eGancioOConfigurazioneDiGit = politica.eGancioOConfigurazioneDiGit ?? (() => false);
const radice = realpathSync.native(mkdtempSync(join(tmpdir(), 'talos-7c-')));
test.after(() => rimuoviCartellaDiProvaAttesa(radice));
let n = 0;
function progetto() {
  n += 1;
  const cartella = join(radice, `p${n}`);
  mkdirSync(join(cartella, '.git', 'hooks'), { recursive: true });
  return cartella;
}

async function giro(cartella, percorsi, permessiScelto = 'Full access', primaLeggi = []) {
  let input = null;
  const registro = createSessionRegistry({
    guardaWorkspaceFn: () => () => {}, modello: 'm', chiave: 'k', cartellaEsisteFn: () => true,
    preparaEsecuzioneFn: () => ({ cartella, comandoProva: null, task: { id: 'task-7c', consegna: 'prova' } }),
    caricaHooksFn: async () => ({ hooks: [] }),
    avviaSessioneFn: (i) => { input = i; i.onEvento({ type: 'RunStarted', threadId: 't', runId: 'r' }); return new Promise(() => {}); },
  });
  const { sessionId } = registro.avvia('task-7c', { permessiScelto });
  const carte = [];
  registro.iscriviti(sessionId, (e) => {
    if (e.type !== 'ApprovalRequested') return;
    carte.push(e);
    registro.rispondiApprovazione(sessionId, e.requestId, false);
  });
  const chiamate = percorsi.map((voce, i) => {
    const { percorso, contenuto = 'x' } = typeof voce === 'string' ? { percorso: voce } : voce;
    return { id: `c${i}`, type: 'function', function: { name: 'scrivi', arguments: JSON.stringify({ percorso, contenuto }) } };
  });
  /* un file che esiste già il nucleo lo riscrive solo dopo averlo letto: il giro lo legge prima, così decide solo la carta */
  const letture = primaLeggi.map((percorso, i) => ({ id: `l${i}`, type: 'function', function: { name: 'leggi', arguments: JSON.stringify({ percorso }) } }));
  const risposte = [...(letture.length > 0 ? [{ role: 'assistant', content: null, tool_calls: letture }] : []),
    { role: 'assistant', content: null, tool_calls: chiamate }, { role: 'assistant', content: 'fatto', tool_calls: [] }];
  let indice = 0;
  const fetchDiRete = async () => {
    const scelta = risposte[Math.min(indice++, risposte.length - 1)];
    return { ok: true, status: 200, json: async () => ({ choices: [{ message: scelta }], usage: { prompt_tokens: 1, completion_tokens: 1 } }), text: async () => '' };
  };
  const t0 = performance.now();
  await talosLavora({
    cartella, task: { consegna: 'prova' }, modello: 'x', chiave: 'y', fetchDiRete,
    livelloAccesso: input.livelloAccesso, permessiPerAttrezzo: input.permessiPerAttrezzo, chiediApprovazioneFn: input.chiediApprovazioneFn, hookFn: input.hookFn,
  });
  return { livello: input.livelloAccesso, carte, ms: performance.now() - t0, scritto: (p) => existsSync(join(cartella, p)) };
}

const GANCI_E_CONFIG = ['.git/hooks/pre-commit', '.git/config', '.git/hooks/post-checkout', '.git/modules/sub/hooks/pre-push', '.git/modules/sub/config', '.git/config.worktree', 'sotto/.git/hooks/pre-commit'];
/* 20 scritture di ogni giorno (src, prove, documenti, configurazioni del progetto, il resto di `.git`): nessuna carta */
const VENTI_SCRITTURE = ['src/a.js', 'src/config.js', 'config', 'hooks/pre-commit', 'src/hooks/useX.js', 'README.md', 'package.json', 'tests/a.test.mjs',
  '.gitignore', '.gitattributes', '.github/workflows/ci.yml', '.github/hooks/x.sh', 'docs/config/git.md', '.git/info/exclude', '.git/HEAD',
  '.git/COMMIT_EDITMSG', '.git/description', '.vscode/settings.json', 'git/config', '.githooks/pre-commit'];

test('7c FUNZIONE — ganci e configurazione di git, anche nei sottomoduli e nelle grafie di Windows', () => {
  const cartella = progetto();
  for (const p of GANCI_E_CONFIG) assert.equal(eGancioOConfigurazioneDiGit(cartella, p), true, p);
  const w = { piattaforma: 'win32' };
  for (const p of ['.GIT/Config', '.git\\HOOKS\\pre-commit', '.git/config::$DATA', '.git:x/hooks/pre-commit', join(cartella, '.git', 'config')]) {
    assert.equal(eGancioOConfigurazioneDiGit(cartella, p, w), true, `win32 ${p}`);
  }
  /* al contrario */
  for (const p of VENTI_SCRITTURE) assert.equal(eGancioOConfigurazioneDiGit(cartella, p), false, p);
  /* un ramo che si chiama `config` o `hooks` non è la configurazione né un gancio */
  for (const p of ['.git/refs/heads/config', '.git/refs/heads/hooks/x', '.git/logs/refs/heads/config']) {
    assert.equal(eGancioOConfigurazioneDiGit(cartella, p), false, p);
  }
  for (const p of [null, '', 42]) assert.equal(eGancioOConfigurazioneDiGit(cartella, p), false, String(p));
});

/* Il nome di serie di un sottomodulo è il suo percorso (`git submodule add <url> vendor/lib` → `.git/modules/vendor/lib/`), e i
   sottomoduli si annidano (`.git/modules/a/modules/b/`): sotto `modules` il nome può avere più segmenti. */
const SOTTOMODULI = ['.git/modules/lib/foo/hooks/pre-push', '.git/modules/vendor/lib/config', '.git/modules/a/b/c/hooks/post-checkout',
  '.git/modules/a/modules/b/hooks/pre-commit', '.git/modules/a/modules/b/config', '.git/modules/vendor/lib/config.worktree',
  '.git/modules/hooks/config', '.git/modules/sub/refs/heads/config'];
/* file del progetto con «modules», «hooks» o «config» nel percorso, e il resto della cartella di un sottomodulo: nessuna carta */
const CON_MODULES = ['src/modules/lib/foo/hooks/pre-push', 'modules/vendor/lib/config', 'node_modules/lib/hooks/x.js', 'app/modules/config',
  '.git/modules/vendor/lib/HEAD', '.git/modules/vendor/lib/info/exclude', '.git/modules/hooks/HEAD', '.git/modules/config'];

test('7c SOTTOMODULI — un nome con la barra e i sottomoduli annidati hanno la stessa protezione', () => {
  const cartella = progetto();
  for (const p of SOTTOMODULI) assert.equal(eGancioOConfigurazioneDiGit(cartella, p), true, p);
  assert.equal(eGancioOConfigurazioneDiGit(cartella, '.git\\modules\\Lib\\Foo\\HOOKS\\pre-push', { piattaforma: 'win32' }), true);
  for (const p of CON_MODULES) assert.equal(eGancioOConfigurazioneDiGit(cartella, p), false, p);
  /* il nome di una copia di lavoro resta un segmento solo */
  assert.equal(eGancioOConfigurazioneDiGit(cartella, '.git/worktrees/copia/config.worktree'), true);
  assert.equal(eGancioOConfigurazioneDiGit(cartella, '.git/worktrees/copia/logs/config'), false);
});

test('7c SOTTOMODULI DA CAPO A FONDO — in Accesso pieno il gancio di un sottomodulo con la barra porta la carta, il resto no', async () => {
  const cartella = progetto();
  const esito = await giro(cartella, [...SOTTOMODULI, ...CON_MODULES]);
  assert.equal(esito.livello, 'accesso-pieno');
  assert.deepEqual(esito.carte.map((c) => c.azione?.percorso).sort(), [...SOTTOMODULI].sort());
  assert.equal(esito.scritto('.git/modules/lib/foo/hooks/pre-push'), false);
  for (const p of CON_MODULES) assert.equal(esito.scritto(p), true, `${p} scritto senza carta`);
});

test('7c PERCORSO CHE NON SI RISOLVE — si giudica a parole: `.git` chiede, il resto no', () => {
  const cartella = progetto();
  const realpathFn = () => { throw Object.assign(new Error('EACCES'), { code: 'EACCES' }); };
  for (const p of ['.git/hooks/pre-commit', '.git/config', 'sotto/.GIT/config', '.git/modules/lib/foo/hooks/pre-push']) {
    assert.equal(eGancioOConfigurazioneDiGit(cartella, p, { realpathFn }), true, p);
  }
  for (const p of ['src/a.js', '.github/hooks/x.sh', '.gitignore', 'git/config']) {
    assert.equal(eGancioOConfigurazioneDiGit(cartella, p, { realpathFn }), false, p);
  }
});

test('7c ROSSA→VERDE — in Accesso pieno `scrivi` su `.git/hooks/*` e `.git/config` porta la carta; col no il file non compare', async () => {
  const cartella = progetto();
  const tutti = [...GANCI_E_CONFIG, ...VENTI_SCRITTURE];
  const esito = await giro(cartella, tutti);
  assert.equal(esito.livello, 'accesso-pieno');
  assert.deepEqual(esito.carte.map((c) => c.azione?.percorso).sort(), [...GANCI_E_CONFIG].sort(), 'una carta per gancio o configurazione, nessuna per il resto');
  for (const c of esito.carte) assert.equal(c.azione?.fileDiControllo, true);
  for (const p of GANCI_E_CONFIG) assert.equal(esito.scritto(p), false, `${p}: no della persona, non scritto`);
  for (const p of VENTI_SCRITTURE) assert.equal(esito.scritto(p), true, `${p} scritto senza carta`);
});

test('7c MISURA 375 — le 20 scritture di ogni giorno in Accesso pieno: 0 carte, 0 doppie, tempo nel registro', async () => {
  const esito = await giro(progetto(), VENTI_SCRITTURE);
  assert.equal(esito.carte.length, 0);
  console.log(`# 7c misura: 20 scritture, carte ${esito.carte.length}, ${esito.ms.toFixed(1)} ms`);
});

test('7c DOPPIA — la stessa scrittura del gancio due volte: due carte, una per chiamata (nessun sì ricordato col no)', async () => {
  const esito = await giro(progetto(), ['.git/hooks/pre-commit', '.git/hooks/pre-commit']);
  assert.equal(esito.carte.length, 2);
});

/* Il file `.git` di un sottomodulo o di una copia di lavoro (`gitdir: …`) e i file `commondir` e `gitdir` di una copia di lavoro
   dicono a git dove stanno la sua cartella, i ganci e la configurazione: sono configurazione di git come `config`. */
function conPuntatori() {
  const cartella = progetto();
  for (const d of ['.git/worktrees/w', '.git/modules/vendor/lib/worktrees/w', 'vendor/lib', 'sotto/.git', 'src']) mkdirSync(join(cartella, d), { recursive: true });
  writeFileSync(join(cartella, 'vendor/lib/.git'), 'gitdir: ../../.git/modules/vendor/lib\n');
  return cartella;
}
const PUNTATORI = ['vendor/lib/.git', 'nuovo/.git', '.git/worktrees/w/commondir', '.git/worktrees/w/gitdir', '.git/commondir',
  '.git/modules/vendor/lib/commondir', '.git/modules/vendor/lib/worktrees/w/commondir', '.git/modules/vendor/lib/worktrees/w/gitdir'];
/* file normali con quei nomi, la cartella `.git` vera e i file `.git*` del progetto: come prima */
const NOMI_SIMILI = ['gitdir', 'commondir', 'src/gitdir', 'docs/commondir', '.git/gitdir', '.git/worktrees/w/logs/gitdir', '.git/refs/heads/gitdir',
  '.git', 'sotto/.git', '.gitignore', '.gitattributes', '.gitmodules', 'src/.gitkeep', 'git'];

test('7c PUNTATORI — il file `.git` e `commondir`/`gitdir` di una copia di lavoro contano come configurazione di git', () => {
  const cartella = conPuntatori();
  for (const p of PUNTATORI) assert.equal(eGancioOConfigurazioneDiGit(cartella, p), true, p);
  const w = { piattaforma: 'win32' };
  for (const p of ['vendor\\lib\\.GIT', 'vendor/lib/.git::$DATA', '.GIT\\Worktrees\\W\\CommonDir', 'src/../vendor/lib/.git']) {
    assert.equal(eGancioOConfigurazioneDiGit(cartella, p, w), true, `win32 ${p}`);
  }
  for (const p of NOMI_SIMILI) assert.equal(eGancioOConfigurazioneDiGit(cartella, p), false, p);
  const realpathFn = () => { throw Object.assign(new Error('EACCES'), { code: 'EACCES' }); };
  assert.equal(eGancioOConfigurazioneDiGit(cartella, 'vendor/lib/.git', { realpathFn }), true);
  assert.equal(eGancioOConfigurazioneDiGit(cartella, 'src/gitdir', { realpathFn }), false);
  /* una cartella che si chiama `gitdir` non è il file che git legge */
  assert.equal(eGancioOConfigurazioneDiGit(cartella, '.git/worktrees/w/gitdir/x'), false);
  /* un posto su un altro computer non si apre per saperlo (riga 199): chiede */
  if (process.platform === 'win32') assert.equal(eGancioOConfigurazioneDiGit(cartella, '\\\\nessuno.invalid\\cond\\x\\.git', w), true);
});

test('7c PUNTATORI E COLLEGAMENTI — conta sia il nome scritto sia il file vero', (t) => {
  const cartella = conPuntatori();
  writeFileSync(join(cartella, 'src/vero.txt'), 'x');
  mkdirSync(join(cartella, 'col'));
  /* prima con la risoluzione simulata (gira anche dove i collegamenti non si creano), poi con collegamenti veri */
  writeFileSync(join(cartella, 'col/.git'), 'x');
  writeFileSync(join(cartella, 'src/nome'), 'x');
  const mappa = { 'col/.git': 'src/vero.txt', 'src/nome': 'vendor/lib/.git' };
  const realpathFn = (p) => {
    const chiave = Object.keys(mappa).find((k) => join(cartella, k) === p);
    return chiave ? join(cartella, mappa[chiave]) : realpathSync.native(p);
  };
  for (const p of ['col/.git', 'src/nome']) assert.equal(eGancioOConfigurazioneDiGit(cartella, p, { realpathFn }), true, `simulato ${p}`);
  assert.equal(eGancioOConfigurazioneDiGit(cartella, 'src/vero.txt', { realpathFn }), false);
  try {
    mkdirSync(join(cartella, 'col2'));
    symlinkSync(join(cartella, 'src/vero.txt'), join(cartella, 'col2/.git'), 'file');
    symlinkSync(join(cartella, 'vendor/lib/.git'), join(cartella, 'src/nome2'), 'file');
  } catch (e) {
    if (e?.code === 'EPERM') return t.skip('collegamenti simbolici non permessi');
    throw e;
  }
  assert.equal(eGancioOConfigurazioneDiGit(cartella, 'col2/.git'), true);
  assert.equal(eGancioOConfigurazioneDiGit(cartella, 'src/nome2'), true);
  assert.equal(eGancioOConfigurazioneDiGit(cartella, 'src/vero.txt'), false);
});

test('7c PUNTATORI DA CAPO A FONDO — in Accesso pieno una carta per puntatore, nessuna per i nomi simili; col no il file resta com\'era', async () => {
  const cartella = conPuntatori();
  const prima = readFileSync(join(cartella, 'vendor/lib/.git'), 'utf8');
  const scritture = [...PUNTATORI.map((percorso) => ({ percorso, contenuto: 'gitdir: ../../altrove\n' })), ...NOMI_SIMILI.filter((p) => !['.git', 'sotto/.git'].includes(p))];
  const esito = await giro(cartella, scritture, 'Full access', ['vendor/lib/.git']);
  assert.equal(esito.livello, 'accesso-pieno');
  assert.deepEqual(esito.carte.map((c) => c.azione?.percorso).sort(), [...PUNTATORI].sort());
  for (const c of esito.carte) assert.equal(c.azione?.fileDiControllo, true);
  assert.equal(readFileSync(join(cartella, 'vendor/lib/.git'), 'utf8'), prima);
  for (const p of ['nuovo/.git', '.git/worktrees/w/commondir', '.git/commondir']) assert.equal(esito.scritto(p), false, p);
  for (const p of ['gitdir', 'src/gitdir', '.gitignore', '.gitmodules']) assert.equal(esito.scritto(p), true, `${p} scritto senza carta`);
});

const gitPresente = spawnSync('git', ['--version'], { windowsHide: true }).status === 0;
test('7c PUNTATORI CON GIT — senza un sì la cartella dei ganci del sottomodulo non cambia', { skip: !gitPresente && 'git assente' }, async () => {
  const cartella = progetto();
  const git = (cwd, ...a) => spawnSync('git', a, { cwd, windowsHide: true, encoding: 'utf8', env: { ...process.env, GIT_CONFIG_NOSYSTEM: '1' } });
  const bene = (r) => assert.equal(r.status, 0, r.stderr);
  bene(git(cartella, 'init', '-q'));
  bene(git(cartella, 'init', '-q', '--bare', 'altrove'));
  bene(git(cartella, 'init', '-q', '--bare', '.git/modules/vendor/lib'));
  mkdirSync(join(cartella, 'vendor/lib'), { recursive: true });
  /* scritto a mano: git per Windows nasconde il `.git` che crea, e un file nascosto non si riscrive (EPERM) */
  writeFileSync(join(cartella, 'vendor/lib/.git'), 'gitdir: ../../.git/modules/vendor/lib\n');
  const ganci = () => git(join(cartella, 'vendor/lib'), 'rev-parse', '--path-format=absolute', '--git-path', 'hooks').stdout.trim().replaceAll('\\', '/');
  const prima = ganci();
  assert.match(prima, /\.git\/modules\/vendor\/lib\/hooks$/u);
  const esito = await giro(cartella, [{ percorso: 'vendor/lib/.git', contenuto: 'gitdir: ../../altrove\n' }], 'Full access', ['vendor/lib/.git']);
  assert.equal(ganci(), prima, readFileSync(join(cartella, 'vendor/lib/.git'), 'utf8'));
  assert.equal(esito.carte.length, 1);
});
