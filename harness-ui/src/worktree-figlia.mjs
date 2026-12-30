/*
 * G1 A2b (13/12/2026) — A WORKTREE PER CHILD that edits next to a sibling in the same git repository (closes D3: two children writing
 *   the same files of the same folder, which the registry could only report afterwards).
 *   - Where: `<repo>/.worktrees/talos-figlia-<id>`, branch `talos/figlia-<id>`, from the parent's HEAD; the folder goes into
 *     `.git/info/exclude` so it never shows up as untracked work of the parent. NOT under `.talos/`: `path-policy.mjs:63` makes every
 *     `.talos` segment a control path (cards and refusals on each write of the child), and the only worktree exception there is
 *     Claude Code's `.claude/worktrees` (decision 151); `.worktrees` is an ordinary folder, the one Hermes uses. Like Hermes `agent/subagents/worktree.py:1-8` and
 *     `:63-106` (`<repo>/.worktrees/subagent-<id>`, branch per child, `.gitignore` entry); the branch name is checked before use and
 *     another id is drawn when it exists (never a reuse of someone's branch).
 *   - At the child's end: ZERO commits, a CLEAN tree and no hidden index edits (all probes answered) ⇒ removed with its branch;
 *     a file git ignores is work as well (`.env`, a database, a report), but for what a command makes again (`RIGENERABILI`);
 *     anything else, or any probe that fails ⇒ KEPT and «to merge» (Hermes `worktree.py:141-211`: «Destructive cleanup requires
 *     affirmative proof»). The removal is never forced: DeepSeek `packages/experimental/worktree/src/removal.ts:87-120` refuses to
 *     remove a worktree with work; here git itself refuses too (`worktree remove` without `--force`).
 *   - Security: the worktree is created only inside the parent's repository, in `.worktrees/talos-figlia-<id>`; every command is fixed here (no
 *     git argument ever comes from the model); git runs without a shell, with the server variables removed, no prompts, no network,
 *     and with the executable keys of the folder switched off (`argomentiGitSicuri`, the same care as the reads of the Git tab).
 */
import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { appendFileSync, existsSync, mkdirSync, readFileSync } from 'node:fs';
import { percorsoVero } from './vero-percorso.mjs'; // cura 029: the 8.3 short names expanded, never invented
import path from 'node:path';

import { ambienteSenzaVariabiliDelServer } from './ambiente-solo-server.mjs';
import { ricordaWorktreeFiglia } from './fiducia-per-progetto.mjs';
import { argomentiGitSicuri } from './kernel/git-sicuro.mjs';

/** The folder of the children's worktrees, relative to the root of the parent's repository. */
export const CARTELLA_WORKTREE = '.worktrees';
const VOCE_ESCLUSA = '/.worktrees/talos-figlia-*/';
const RAMO_VALIDO = /^talos\/figlia-[0-9a-f]{4,32}$/u;
const TEMPO_MASSIMO_MS = 20_000;
/* Folders that a command makes again from the sources. `dist`, `build` and `out` are not here on purpose: a report or a build asked to the child is its work. */
const RIGENERABILI = new Set(['node_modules', '__pycache__', '.pytest_cache', '.mypy_cache', '.ruff_cache', '.venv', '.cache', '.turbo', '.next', '.gradle', 'coverage', 'target']);
/**
 * Does `git status --porcelain -z --ignored` tell of work? Anything that is not «ignored» is; an ignored entry is work too, unless it is
 * one of the folders above or stands inside one (the last segment is empty for a folder: a plain FILE named `coverage` is work), or is
 * the bytecode Python writes next to its source (`*.pyc`).
 */
function statoConLavoro(uscita) {
  const rigenerabile = (percorso) => percorso.endsWith('.pyc') || percorso.split('/').slice(0, -1).some((s) => RIGENERABILI.has(s));
  return uscita.split('\0').some((voce) => voce !== '' && !(voce.startsWith('!! ') && rigenerabile(voce.slice(3))));
}

/** What the parent reads about a copy that stayed. With no commits the branch is empty: the files are only in the folder. */
export function notaDaUnire({ ramo, percorso, commit }) {
  if (commit === 0) return ` The work is NOT merged: branch ${ramo} has no commits, the child's files are only in the worktree ${percorso}. Copy them from that folder before removing it, or tell the person.`;
  return ` The work is NOT merged: it stays on branch ${ramo}, in the worktree ${percorso}. Review it and merge it into the parent's branch, or tell the person.`;
}

/**
 * Which isolation a child gets. Rules in order:
 *   1. a read-only child never gets a worktree (it writes nothing);
 *   2. the model asked for `cartella` ⇒ the folder (its choice, e.g. children that must see each other's files);
 *   3. the folder cannot be isolated (not git, no commit yet) ⇒ the folder, with the reason;
 *   4. the model asked for `worktree` ⇒ worktree;
 *   5. AUTOMATIC: at least two children of the same call edit (`gruppoInModifica`), or an editing sibling is still alive in the same
 *      repository ⇒ worktree (Claude Code `CHANGELOG.md:10658`: worktree isolation for agents that run in parallel);
 *   6. otherwise the folder: one editing child alone works where the parent works, as before.
 * ⇒ `{ scelto: 'cartella'|'worktree', motivo }`
 */
export function sceltaIsolamento({ modalita, chiesto, sonda, gruppoInModifica = 0, sorelleInModifica = 0 } = {}) {
  if (modalita !== 'modifica') return { scelto: 'cartella', motivo: 'a read-only child writes nothing: it works in the parent folder' };
  if (chiesto === 'cartella') return { scelto: 'cartella', motivo: 'asked: the parent folder' };
  if (!sonda?.ok) return { scelto: 'cartella', motivo: sonda?.motivo ?? 'the folder cannot be isolated' };
  if (chiesto === 'worktree') return { scelto: 'worktree', motivo: 'asked: its own worktree' };
  if (Number(gruppoInModifica) >= 2) return { scelto: 'worktree', motivo: 'more children of the same call edit this repository' };
  if (Number(sorelleInModifica) >= 1) return { scelto: 'worktree', motivo: 'another child is editing this repository' };
  return { scelto: 'cartella', motivo: 'the only child editing here: it works in the parent folder' };
}

/** Git without a shell; `{ codice, uscita }`, or `null` when it does not start or answer in time (never an exception). */
function eseguiGitReale(argomenti, cartella) {
  return new Promise((risolvi) => {
    let figlio;
    try {
      figlio = spawn('git', argomenti, {
        cwd: cartella, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'],
        env: { ...ambienteSenzaVariabiliDelServer(), GIT_OPTIONAL_LOCKS: '0', GIT_TERMINAL_PROMPT: '0', GIT_NO_LAZY_FETCH: '1', GIT_ALLOW_PROTOCOL: '' },
      });
    } catch { risolvi(null); return; }
    const pezzi = [];
    const orologio = setTimeout(() => { try { figlio.kill(); } catch { /* already out */ } }, TEMPO_MASSIMO_MS);
    figlio.stdout.on('error', () => {});
    figlio.stderr.on('error', () => {});
    figlio.stdout.on('data', (d) => pezzi.push(d));
    figlio.stderr.on('data', () => {});
    figlio.once('error', () => { clearTimeout(orologio); risolvi(null); });
    figlio.once('close', (codice) => { clearTimeout(orologio); risolvi({ codice, uscita: Buffer.concat(pezzi).toString('utf8') }); });
  });
}

function dentro(radice, percorso) {
  const relativo = path.relative(path.resolve(radice), path.resolve(percorso));
  return relativo === '' || (!relativo.startsWith('..') && !path.isAbsolute(relativo));
}
function veroPercorso(p) {
  try { return percorsoVero(p); } catch { return path.resolve(p); }
}

/** Is `cartella` inside the repository whose root is `radice` (the real paths, so a short name or a link compare right)? */
export function cartellaNelRepo(radice, cartella) {
  return typeof radice === 'string' && typeof cartella === 'string' && cartella !== '' && dentro(veroPercorso(radice), veroPercorso(cartella));
}

/**
 * The manager of the children's worktrees. `eseguiGit(argomenti, cartella)` ⇒ `{ codice, uscita } | null` (tests can inject it);
 * `idCasuale()` ⇒ the hex id of a new worktree; `tentativi` ids are tried before giving up.
 */
export function creaWorktreeFiglie({ eseguiGit = eseguiGitReale, idCasuale = () => randomBytes(4).toString('hex'), tentativi = 5 } = {}) {
  /* the executable keys of the folder (hooks, fsmonitor, filters of the repo) are off for every command: `worktree add` would run
     `post-checkout`, `branch -D` the reference hooks (Hermes `worktree.py:197`: «`branch -D` runs configured hooks») */
  async function git(argomenti, cartella) {
    const sicuri = await argomentiGitSicuri(cartella, {
      eseguiGit: async (a, c) => { const r = await eseguiGit(a, c); return r && (r.codice === 0 || r.codice === 1) ? r.uscita : null; },
    });
    if (sicuri === null) return null;
    return eseguiGit([...sicuri, ...argomenti], cartella);
  }
  const riuscito = (r) => r !== null && r !== undefined && r.codice === 0;

  /** Can the folder be isolated? ⇒ `{ ok:true, radice, head }` or `{ ok:false, motivo }`. */
  async function sonda(cartella) {
    if (typeof cartella !== 'string' || !cartella || !existsSync(cartella)) return { ok: false, motivo: 'the folder does not exist' };
    const top = await git(['rev-parse', '--show-toplevel'], cartella);
    if (!riuscito(top) || !top.uscita.trim()) return { ok: false, motivo: 'not a git repository' };
    const head = await git(['rev-parse', '--verify', '--quiet', 'HEAD^{commit}'], cartella);
    if (!riuscito(head) || !head.uscita.trim()) return { ok: false, motivo: 'the repository has no commit yet' };
    return { ok: true, radice: path.resolve(veroPercorso(top.uscita.trim())), head: head.uscita.trim() };
  }

  /** The worktrees folder stays out of `git status` of the parent: one line in `<common-dir>/info/exclude`, never `.gitignore`. */
  async function escludi(radice) {
    const comune = await git(['rev-parse', '--git-common-dir'], radice);
    if (!riuscito(comune) || !comune.uscita.trim()) return;
    const cartellaComune = path.resolve(radice, comune.uscita.trim());
    const file = path.join(cartellaComune, 'info', 'exclude');
    try {
      const prima = existsSync(file) ? readFileSync(file, 'utf8') : '';
      if (prima.split(/\r?\n/u).some((r) => r.trim() === VOCE_ESCLUSA)) return;
      mkdirSync(path.dirname(file), { recursive: true });
      appendFileSync(file, `${prima && !prima.endsWith('\n') ? '\n' : ''}${VOCE_ESCLUSA}\n`);
    } catch { /* the worktree still works: the parent only sees the folder as untracked */ }
  }

  /**
   * A new worktree from `head` inside `<radice>/.worktrees`, for a child that would have worked in `dove` (a folder inside the
   * repository). ⇒ `{ ok:true, percorso, ramo, base, radice, cartella }` (`cartella`: the same sub-folder in the copy) or `{ ok:false, motivo }`.
   */
  async function crea({ radice, head, dove } = {}) {
    if (typeof radice !== 'string' || typeof head !== 'string' || !/^[0-9a-f]{7,64}$/u.test(head)) return { ok: false, motivo: 'no repository to isolate' };
    const doveVero = veroPercorso(dove ?? radice);
    if (!dentro(radice, doveVero)) return { ok: false, motivo: 'the folder is not inside the parent repository' };
    const base = path.join(radice, ...CARTELLA_WORKTREE.split('/'));
    try { mkdirSync(base, { recursive: true }); } catch { return { ok: false, motivo: 'the worktrees folder cannot be created' }; }
    await escludi(radice);
    for (let i = 0; i < tentativi; i += 1) {
      const id = String(idCasuale() ?? '').toLowerCase();
      const ramo = `talos/figlia-${id}`;
      if (!RAMO_VALIDO.test(ramo)) continue;
      const percorso = path.join(base, `talos-figlia-${id}`);
      if (existsSync(percorso)) continue;
      const esiste = await git(['show-ref', '--verify', '--quiet', `refs/heads/${ramo}`], radice);
      if (esiste === null) return { ok: false, motivo: 'git did not answer' };
      if (esiste.codice === 0) continue; // a branch with that name exists: never reuse it
      const fatto = await git(['worktree', 'add', '--quiet', '-b', ramo, percorso, head], radice);
      if (!riuscito(fatto)) return { ok: false, motivo: 'git could not create the worktree' };
      try { ricordaWorktreeFiglia(percorso, radice); } catch { /* a folder that cannot be read back has no yes: its items stay off */ }
      return { ok: true, percorso, ramo, base: head, radice, cartella: path.join(percorso, path.relative(radice, doveVero)) };
    }
    return { ok: false, motivo: 'no free name for the worktree' };
  }

  /**
   * At the child's end. Removed ONLY with proof of no work (0 commits, clean tree, no hidden index edits); otherwise, or when a
   * probe fails, kept: `{ stato:'da-unire', commit, sporco }`. A path that is not one of ours is never touched.
   */
  async function concludi({ percorso, ramo, base, radice } = {}) {
    const tieni = (extra = {}) => ({ stato: 'da-unire', commit: null, sporco: null, ...extra });
    if (typeof ramo !== 'string' || !RAMO_VALIDO.test(ramo) || typeof radice !== 'string' || typeof percorso !== 'string'
      || typeof base !== 'string' || !/^[0-9a-f]{7,64}$/u.test(base)) return tieni();
    const cartellaNostra = path.join(path.resolve(radice), ...CARTELLA_WORKTREE.split('/'));
    /* `.worktrees` may hold other tools' copies (Hermes): only the folder named after OUR branch, directly inside, is ours */
    if (!dentro(cartellaNostra, percorso) || path.resolve(path.dirname(path.resolve(percorso))) !== path.resolve(cartellaNostra)
      || path.basename(percorso) !== `talos-${ramo.slice('talos/'.length)}`) return tieni();
    if (!existsSync(percorso)) return { stato: 'rimosso', commit: 0, sporco: false };
    const conto = await git(['rev-list', '--count', `${base}..HEAD`], percorso);
    /* 22/12/2026: the ignored files too (`worktree remove` deletes them without a word); `traditional` gives an ignored folder as one entry */
    const stato = await git(['status', '--porcelain', '-z', '--untracked-files=normal', '--ignored=traditional'], percorso);
    const nascosti = await git(['ls-files', '-v'], percorso);
    if (!riuscito(conto) || !riuscito(stato) || !riuscito(nascosti)) return tieni();
    const commit = Number.parseInt(conto.uscita.trim(), 10);
    if (!Number.isSafeInteger(commit)) return tieni();
    /* `status` trusts skip-worktree / assume-unchanged: edits behind them are invisible to it (Hermes `worktree.py:187-195`) */
    const indiceNascosto = nascosti.uscita.split(/\r?\n/u).some((r) => /^(?:[a-z]|S)\s/u.test(r));
    const sporco = statoConLavoro(stato.uscita) || indiceNascosto;
    if (commit > 0 || sporco) return { stato: 'da-unire', commit, sporco };
    const via = await git(['worktree', 'remove', percorso], radice);
    if (!riuscito(via)) return { stato: 'da-unire', commit, sporco };
    await git(['branch', '-D', ramo], radice);
    return { stato: 'rimosso', commit: 0, sporco: false };
  }

  return Object.freeze({ sonda, crea, concludi });
}
