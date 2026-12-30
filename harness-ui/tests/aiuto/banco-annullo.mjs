import { execFile } from 'node:child_process';
import { realpathSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

import { creaPuntiDiRipristino } from '../../src/punti-di-ripristino.mjs';
import { senzaProgrammi } from '../../src/punti-di-ripristino-foto.mjs';
import { rimuoviCartellaDiProvaAttesa } from './rimuovi-cartella-di-prova.mjs';

/** L'ambiente di un git di prova: niente configurazione della persona, HOME finta, identità finta. */
export function ambienteFinto(casa, vuota) {
  const env = {
    ...process.env, HOME: casa, USERPROFILE: casa, XDG_CONFIG_HOME: casa,
    GIT_CONFIG_GLOBAL: vuota, GIT_CONFIG_SYSTEM: vuota, GIT_CONFIG_NOSYSTEM: '1', GIT_TERMINAL_PROMPT: '0', GIT_DEFAULT_HASH: 'sha1',
    GIT_AUTHOR_NAME: 'prova', GIT_AUTHOR_EMAIL: 'prova@localhost.invalid', GIT_COMMITTER_NAME: 'prova', GIT_COMMITTER_EMAIL: 'prova@localhost.invalid',
  };
  for (const k of ['GIT_DIR', 'GIT_WORK_TREE', 'GIT_INDEX_FILE']) delete env[k];
  return env;
}

/** Il git vero, come lo lancia `punti-di-ripristino.mjs`: serve ai passanti. */
export function gitVero({ store, progetto, argomenti, indice, cwd, ingresso }) {
  const env = ambienteFinto(store, join(store, 'config-vuota'));
  if (argomenti[0] !== 'init') Object.assign(env, { GIT_DIR: join(store, 'repo'), GIT_WORK_TREE: progetto });
  if (indice) env.GIT_INDEX_FILE = indice;
  return new Promise((esci) => {
    const figlio = execFile('git', ['-c', 'core.longpaths=true', '-c', 'core.autocrlf=false', '-c', 'core.fsmonitor=false', '-c', 'core.quotepath=false', ...senzaProgrammi(store), ...argomenti], {
      cwd, env, encoding: 'buffer', maxBuffer: 16 * 1024 * 1024, windowsHide: true,
    }, (errore, stdout, stderr) => esci({
      codice: errore ? (typeof errore.code === 'number' ? errore.code : -1) : 0, stdout, stderr: stderr.toString('utf8'), assente: errore?.code === 'ENOENT',
    }));
    figlio.stdin.on('error', () => {});
    if (ingresso !== null && ingresso !== undefined) figlio.stdin.end(ingresso);
  });
}

/**
 * Un progetto finto col suo archivio. `quando.git` (solo con `passante`): prima di ogni git, riceve la richiesta; se rende un esito, quel git
 * non parte. `comandi`: gli argomenti di ogni git passato di lì. `fermo`: l'orologio non avanza mai.
 */
export async function banco({ passante = false, fermo = false } = {}) {
  const radice = realpathSync.native(await mkdtemp(join(tmpdir(), 'talos-resti-annullo-')));
  const progetto = join(radice, 'progetto');
  const dati = join(radice, 'dati');
  await mkdir(progetto, { recursive: true });
  const quando = { git: null };
  const comandi = [];
  let t = Date.parse('2026-12-22T12:00:00Z');
  const punti = creaPuntiDiRipristino({
    cartellaDelloStore: async () => dati, clock: () => (t += fermo ? 0 : 1000),
    ...(passante ? { eseguiGitFn: async (r) => { comandi.push(r.argomenti); return (await quando.git?.(r)) ?? gitVero(r); } } : {}),
  });
  const metti = async (rel, contenuto) => { await mkdir(dirname(join(progetto, rel)), { recursive: true }); await writeFile(join(progetto, rel), contenuto); };
  const vuota = join(radice, 'config-vuota');
  await writeFile(vuota, '');
  return {
    radice, progetto, dati, quando, comandi, punti, metti,
    /** TALOS scrive un file dentro il turno; `rel` nullo: un comando della shell, fatto da `contenuto()`. */
    scrive: async (turno, rel, contenuto) => {
      const esito = await punti.primaDiScrivere({ sessionId: 's1', turno, progetto, percorso: rel });
      if (rel === null) await contenuto(); else await metti(rel, contenuto);
      await punti.dopoLaScrittura({ progetto, chiamante: 's1' });
      return esito;
    },
    /** Il git della persona, in una cartella del progetto. */
    git: (cartella, ...argomenti) => new Promise((ok, no) => {
      execFile('git', argomenti, { cwd: join(progetto, cartella), env: ambienteFinto(radice, vuota), windowsHide: true }, (e, out) => (e ? no(e) : ok(out)));
    }),
    anteprima: (turno) => punti.anteprima({ sessionId: 's1', progetto, turno }),
    annulla: (turno, includi) => punti.ripristina({ sessionId: 's1', progetto, turno, ...(includi ? { includi } : {}) }),
    rifai: () => punti.rifai({ sessionId: 's1', progetto }),
    resta: async (turno) => (await punti.anteprima({ sessionId: 's1', progetto, turno })).salta.map((x) => `${x.percorso}:${x.motivo}`).sort(),
    leggi: (rel) => readFile(join(progetto, rel), 'utf8'),
    punto: async (turno) => JSON.parse(await readFile(join(dati, 'sessioni', 's1.json'), 'utf8')).punti.find((p) => p.turno === turno),
    via: async () => { await punti.fermo(); await rimuoviCartellaDiProvaAttesa(radice); },
  };
}

export const manca = (percorso) => stat(percorso).then(() => false, (e) => e.code === 'ENOENT');
