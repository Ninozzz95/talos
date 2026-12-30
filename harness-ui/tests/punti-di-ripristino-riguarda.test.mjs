import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { realpathSync } from 'node:fs';
import { lstat, mkdir, mkdtemp, readFile, rename, rm, stat, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';

import { creaPuntiDiRipristino } from '../src/punti-di-ripristino.mjs';
import { esitoAnnullaPerIlDispositivo } from '../src/remoto/lista-bianca.mjs';
import { rimuoviCartellaDiProvaAttesa } from './aiuto/rimuovi-cartella-di-prova.mjs';

/*
 * 22/12/2026, cura 0.2.10, secondo lotto — ogni file si RIGUARDA un istante prima di toccarlo:
 *   3. la persona cambia un file fra due turni e TALOS lo riscrive: annullando dal primo turno il lavoro della persona non deve sparire;
 *   5. un file diventato cartella dopo la foto: la cartella intera (compresi gli ignorati, come `.env`) resta;
 *   7. git che si ferma a metà: l'esito dice file per file, niente si perde e «Rifai» rimette solo ciò che è cambiato davvero;
 *   8. una cartella sostituita da una giunzione non si attraversa, e un file cambiato fra il piano e l'annullo resta com'è.
 * Il git è quello vero; dove serve un guasto o un cambio «in quel momento» un passante lo mette prima di chiamarlo.
 */
function gitVero({ store, progetto, argomenti, indice, cwd, ingresso }) {
  const vuota = join(store, 'config-vuota');
  const env = {
    ...process.env, HOME: store, USERPROFILE: store,
    GIT_CONFIG_GLOBAL: vuota, GIT_CONFIG_SYSTEM: vuota, GIT_CONFIG_NOSYSTEM: '1', GIT_TERMINAL_PROMPT: '0', GIT_DEFAULT_HASH: 'sha1',
    GIT_AUTHOR_NAME: 'prova', GIT_AUTHOR_EMAIL: 'prova@localhost.invalid', GIT_COMMITTER_NAME: 'prova', GIT_COMMITTER_EMAIL: 'prova@localhost.invalid',
  };
  delete env.GIT_DIR;
  delete env.GIT_WORK_TREE;
  delete env.GIT_INDEX_FILE;
  if (argomenti[0] !== 'init') Object.assign(env, { GIT_DIR: join(store, 'repo'), GIT_WORK_TREE: progetto });
  if (indice) env.GIT_INDEX_FILE = indice;
  return new Promise((esci) => {
    execFile('git', ['-c', 'core.longpaths=true', '-c', 'core.autocrlf=false', '-c', 'core.fsmonitor=false', '-c', 'core.quotepath=false', ...argomenti], {
      cwd, env, encoding: 'buffer', maxBuffer: 16 * 1024 * 1024, windowsHide: true,
    }, (errore, stdout, stderr) => esci({
      codice: errore ? (typeof errore.code === 'number' ? errore.code : -1) : 0, stdout, stderr: stderr.toString('utf8'), assente: errore?.code === 'ENOENT',
    })).stdin.end(ingresso);
  });
}
const eIlPunto = (argomenti) => argomenti[0] === 'update-ref' && argomenti[1].startsWith('refs/talos/punti/'); // la foto di sicurezza è fatta
const eIlRipristino = (argomenti) => argomenti.includes('restore');
const guasto = { codice: 1, stdout: Buffer.alloc(0), stderr: 'error: unable to create file', assente: false };

/** `quando.piano`: dopo il piano, prima della foto. `quando.git`: prima di ogni git; se rende un esito, quel git non parte. */
async function banco({ passante = false } = {}) {
  const radice = realpathSync.native(await mkdtemp(join(tmpdir(), 'talos-punti-riguarda-')));
  const progetto = join(radice, 'progetto');
  const dati = join(radice, 'dati');
  await mkdir(join(progetto, 'src'), { recursive: true });
  await writeFile(join(progetto, 'a.txt'), 'uno\n');
  await writeFile(join(progetto, 'src', 'b.txt'), 'bi\n');
  const quando = { piano: null, git: null };
  let t = Date.parse('2026-12-22T12:00:00Z');
  const punti = creaPuntiDiRipristino({
    cartellaDelloStore: async () => dati, clock: () => (t += 1000),
    contaFileFn: async () => { await quando.piano?.(); return 5; },
    ...(passante ? { eseguiGitFn: async (r) => (await quando.git?.(r.argomenti)) ?? gitVero(r) } : {}),
  });
  const metti = (rel, contenuto) => writeFile(join(progetto, rel), contenuto);
  const scrive = async (turno, rel, contenuto) => {
    await punti.primaDiScrivere({ sessionId: 's1', turno, progetto, percorso: rel });
    await metti(rel, contenuto);
    await punti.dopoLaScrittura({ progetto, chiamante: 's1' });
  };
  return {
    radice, progetto, quando, punti, metti, scrive,
    annulla: (turno, includi) => punti.ripristina({ sessionId: 's1', progetto, turno, ...(includi ? { includi } : {}) }),
    rifai: () => punti.rifai({ sessionId: 's1', progetto }),
    resta: async (turno) => (await punti.anteprima({ sessionId: 's1', progetto, turno })).salta.map((x) => `${x.percorso}:${x.motivo}`).sort(),
    leggi: (rel) => readFile(join(progetto, rel), 'utf8'),
    via: async () => { await punti.fermo(); await rimuoviCartellaDiProvaAttesa(radice); },
  };
}
const manca = (percorso) => stat(percorso).then(() => false, (e) => e.code === 'ENOENT');
/** Un'azione che succede una volta sola. */
const unaVolta = (fai) => { let fatta = false; return async (...x) => { if (fatta) return undefined; fatta = true; return fai(...x); }; };

test('RIG-01 la persona cambia un file fra due turni e TALOS lo riscrive: dal primo turno resta, dal secondo torna la versione della persona', async () => {
  const b = await banco();
  try {
    await b.scrive(1, 'a.txt', 'talos uno\n');
    await b.metti('a.txt', 'talos uno\ne la persona\n');
    await b.scrive(2, 'a.txt', 'talos due\n');
    assert.deepEqual(await b.resta(1), ['a.txt:persona']);
    const dalPrimo = await b.annulla(1);
    assert.deepEqual([dalPrimo.ok, dalPrimo.ripristinati, dalPrimo.saltati], [true, [], ['a.txt']]);
    assert.equal(await b.leggi('a.txt'), 'talos due\n');
    const dalSecondo = await b.annulla(2);
    assert.deepEqual([dalSecondo.ok, dalSecondo.ripristinati], [true, ['a.txt']]);
    assert.equal(await b.leggi('a.txt'), 'talos uno\ne la persona\n');
  } finally { await b.via(); }
});

test('RIG-02 un file NATO dalla persona fra due turni e poi riscritto da TALOS: dal primo turno non si cancella, nemmeno se nominato', async () => {
  const b = await banco();
  try {
    await b.scrive(1, 'a.txt', 'talos uno\n');
    await b.metti('appunti.txt', 'miei\n');
    await b.scrive(2, 'appunti.txt', 'miei, riordinati\n');
    assert.deepEqual(await b.resta(1), ['appunti.txt:non-nella-foto']);
    const r = await b.annulla(1, ['appunti.txt']);
    assert.deepEqual([r.ok, r.ripristinati, r.senzaCopia], [true, ['a.txt'], ['appunti.txt']]);
    assert.equal(await b.leggi('appunti.txt'), 'miei, riordinati\n');
  } finally { await b.via(); }
});

test('RIG-03 la prova di controllo: due turni solo di TALOS tornano indietro per intero, come sempre', async () => {
  const b = await banco();
  try {
    await b.scrive(1, 'a.txt', 'talos uno\n');
    await b.scrive(1, 'nuovo.txt', 'n1\n');
    await b.scrive(2, 'a.txt', 'talos due\n');
    await b.scrive(2, 'nuovo.txt', 'n2\n');
    const r = await b.annulla(1);
    assert.deepEqual([r.ok, [...r.ripristinati].sort(), r.saltati, r.nonRimessi ?? []], [true, ['a.txt', 'nuovo.txt'], [], []]);
    assert.equal(await b.leggi('a.txt'), 'uno\n');
    assert.equal(await manca(join(b.progetto, 'nuovo.txt')), true);
  } finally { await b.via(); }
});

for (const [nome, prepara] of [
  ['fra il piano e la foto', (b, salva) => { b.quando.piano = salva; }],
  ['fra la foto e l\'annullo', (b, salva) => { b.quando.git = async (argomenti) => { if (eIlPunto(argomenti)) await salva(); return undefined; }; }],
]) {
  test(`RIG-04 la persona salva ${nome}: i suoi byte restano, gli altri file tornano`, async () => {
    const b = await banco({ passante: true });
    try {
      await b.scrive(1, 'a.txt', 'talos\n');
      await b.scrive(1, 'nuovo.txt', 'talos\n');
      await b.scrive(1, 'src/b.txt', 'talos\n');
      prepara(b, unaVolta(async () => { await b.metti('a.txt', 'salvato adesso\n'); await b.metti('nuovo.txt', 'salvato adesso\n'); }));
      const r = await b.annulla(1);
      assert.equal(await b.leggi('a.txt'), 'salvato adesso\n');
      assert.equal(await b.leggi('nuovo.txt'), 'salvato adesso\n');
      assert.deepEqual([r.ok, r.ripristinati, [...r.saltati].sort()], [true, ['src/b.txt'], ['a.txt', 'nuovo.txt']]);
      assert.equal(await b.leggi('src/b.txt'), 'bi\n');
    } finally { await b.via(); }
  });
}

test('RIG-05 un file diventato CARTELLA dopo la foto: anche nominato resta la cartella intera, col suo `.env` ignorato', async () => {
  const b = await banco();
  try {
    await b.metti('.gitignore', '.env\n');
    await b.scrive(1, 'a.txt', 'talos\n');
    await rm(join(b.progetto, 'a.txt'));
    await mkdir(join(b.progetto, 'a.txt'));
    await b.metti('a.txt/.env', 'CHIAVE=finta\n');
    await b.metti('a.txt/note.txt', 'mie\n');
    const r = await b.annulla(1, ['a.txt']);
    assert.equal(await b.leggi('a.txt/.env'), 'CHIAVE=finta\n');
    assert.equal(await b.leggi('a.txt/note.txt'), 'mie\n');
    assert.deepEqual([r.ripristinati, r.saltati.includes('a.txt')], [[], true]);
  } finally { await b.via(); }
});

test('RIG-06 una cartella sostituita da un collegamento dopo la foto: non si attraversa e non si toglie', async () => {
  const b = await banco();
  try {
    await b.scrive(1, 'src/b.txt', 'talos\n');
    await b.scrive(1, 'src/nuovo.txt', 'talos\n');
    const altrove = join(b.radice, 'altrove');
    await rename(join(b.progetto, 'src'), altrove); // stessi contenuti di TALOS: solo il posto è un altro
    await symlink(altrove, join(b.progetto, 'src'), 'junction');
    const r = await b.annulla(1);
    assert.equal(await readFile(join(altrove, 'b.txt'), 'utf8'), 'talos\n');
    assert.equal(await readFile(join(altrove, 'nuovo.txt'), 'utf8'), 'talos\n');
    assert.equal((await lstat(join(b.progetto, 'src'))).isSymbolicLink(), true);
    assert.deepEqual([r.ripristinati, r.saltati.includes('src/b.txt')], [[], true]);
  } finally { await b.via(); }
});

test('RIG-07 git non riesce a rimettere niente: ok:false detto, i file com\'erano, «Rifai» non offre un vuoto; dopo, lo stesso annullo riesce', async () => {
  const b = await banco({ passante: true });
  try {
    await b.scrive(1, 'a.txt', 'talos\n');
    b.quando.git = async (argomenti) => (eIlRipristino(argomenti) ? guasto : undefined);
    const r = await b.annulla(1);
    assert.deepEqual([r.ok, r.motivo, r.ripristinati, r.nonRimessi], [false, 'non-rimessi', [], ['a.txt']]);
    assert.equal(await b.leggi('a.txt'), 'talos\n');
    assert.deepEqual(await b.rifai(), { ok: false, motivo: 'niente-da-rifare' });
    b.quando.git = null;
    assert.deepEqual((await b.annulla(1)).ripristinati, ['a.txt']);
    assert.equal(await b.leggi('a.txt'), 'uno\n');
  } finally { await b.via(); }
});

test('RIG-08 git si ferma a metà: detto file per file, quello sparito si riprende dalla foto, e «Rifai» rimette solo ciò che era tornato', async () => {
  const b = await banco({ passante: true });
  try {
    await b.scrive(1, 'a.txt', 'talos a\n');
    await b.scrive(1, 'src/b.txt', 'talos b\n');
    const aMeta = unaVolta(async () => { await b.metti('src/b.txt', 'bi\n'); await rm(join(b.progetto, 'a.txt')); return guasto; });
    b.quando.git = async (argomenti) => (eIlRipristino(argomenti) ? aMeta() : undefined);
    const r = await b.annulla(1);
    assert.deepEqual([r.ok, r.ripristinati, r.nonRimessi], [true, ['src/b.txt'], ['a.txt']]);
    assert.equal(await b.leggi('a.txt'), 'talos a\n', 'lo sparito è ripreso dalla foto di sicurezza');
    assert.equal(await b.leggi('src/b.txt'), 'bi\n');
    assert.deepEqual(esitoAnnullaPerIlDispositivo(r).nonRimessi, ['a.txt'], 'anche il telefono lo riceve');
    const di = await b.rifai();
    assert.deepEqual([di.ok, di.rifatti, di.saltati], [true, ['src/b.txt'], []]);
    assert.equal(await b.leggi('src/b.txt'), 'talos b\n');
  } finally { await b.via(); }
});

test('RIG-09 «Rifai» non copre ciò che la persona ha scritto dopo l\'annullo', async () => {
  const b = await banco();
  try {
    await b.scrive(1, 'a.txt', 'talos a\n');
    await b.scrive(1, 'src/b.txt', 'talos b\n');
    assert.equal((await b.annulla(1)).ripristinati.length, 2);
    await b.metti('a.txt', 'della persona, dopo\n');
    const r = await b.rifai();
    assert.equal(await b.leggi('a.txt'), 'della persona, dopo\n');
    assert.deepEqual([r.ok, r.rifatti, r.saltati], [true, ['src/b.txt'], ['a.txt']]);
  } finally { await b.via(); }
});

test('RIG-10 un «Rifai» fallito lo dice e si può riprovare; uno riuscito non si ripete', async () => {
  const b = await banco({ passante: true });
  try {
    await b.scrive(1, 'a.txt', 'talos a\n');
    await b.scrive(1, 'src/b.txt', 'talos b\n');
    assert.equal((await b.annulla(1)).ripristinati.length, 2);
    await b.metti('a.txt', 'della persona, dopo\n');
    b.quando.git = async (argomenti) => (eIlRipristino(argomenti) ? guasto : undefined);
    const no = await b.rifai();
    assert.deepEqual([no.ok, no.motivo, no.nonRimessi], [false, 'non-rimessi', ['src/b.txt']]);
    b.quando.git = null;
    const si = await b.rifai();
    assert.deepEqual([si.ok, si.rifatti, si.saltati], [true, ['src/b.txt'], ['a.txt']]);
    assert.equal(await b.leggi('a.txt'), 'della persona, dopo\n');
    assert.equal(await b.leggi('src/b.txt'), 'talos b\n');
    assert.deepEqual(await b.rifai(), { ok: false, motivo: 'gia-rifatto' });
  } finally { await b.via(); }
});
