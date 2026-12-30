import assert from 'node:assert/strict';
import { execFile, execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, realpathSync, writeFileSync } from 'node:fs';
import fsp, { mkdir, readdir, readFile, rm, stat, utimes, writeFile } from 'node:fs/promises';
import { syncBuiltinESMExports } from 'node:module';
import { tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import test from 'node:test';

import { creaPuntiDiRipristino } from '../src/punti-di-ripristino.mjs';
import { rimuoviCartellaDiProvaAttesa } from './aiuto/rimuovi-cartella-di-prova.mjs';

/*
 * 22/12/2026, cura 0.2.10, secondo giro — nessun file della persona perso:
 *   M1 il lavoro non salvato in git resta della persona anche dopo che TALOS ci ha scritto sopra;
 *   M2 ogni file si riguarda al massimo un lotto piccolo prima di toccarlo;
 *   M3 «Rifai» non fa diventare di TALOS un file che non lo era;
 *   5  un ripristino interrotto a metà (il computer si spegne) si dice e si recupera;
 *   6  un file scritto per ultimo da un'altra conversazione resta com'è.
 * Git è quello vero, con configurazione e casa finte.
 */
const casa = realpathSync.native(mkdtempSync(join(tmpdir(), 'talos-giro2-casa-')));
const vuota = join(casa, 'config-vuota');
writeFileSync(vuota, '');
Object.assign(process.env, {
  HOME: casa, USERPROFILE: casa, GIT_CONFIG_GLOBAL: vuota, GIT_CONFIG_SYSTEM: vuota, GIT_CONFIG_NOSYSTEM: '1', GIT_TERMINAL_PROMPT: '0', GIT_DEFAULT_HASH: 'sha1',
  GIT_AUTHOR_NAME: 'prova', GIT_AUTHOR_EMAIL: 'prova@localhost.invalid', GIT_COMMITTER_NAME: 'prova', GIT_COMMITTER_EMAIL: 'prova@localhost.invalid',
});
for (const k of ['GIT_DIR', 'GIT_WORK_TREE', 'GIT_INDEX_FILE']) delete process.env[k];
test.after(() => rimuoviCartellaDiProvaAttesa(casa));

function gitVero({ store, progetto, argomenti, indice, cwd, ingresso }) {
  const env = { ...process.env, ...(argomenti[0] === 'init' ? {} : { GIT_DIR: join(store, 'repo'), GIT_WORK_TREE: progetto }), ...(indice ? { GIT_INDEX_FILE: indice } : {}) };
  return new Promise((esci) => {
    execFile('git', ['-c', 'core.longpaths=true', '-c', 'core.autocrlf=false', '-c', 'core.fsmonitor=false', '-c', 'core.quotepath=false', ...argomenti], {
      cwd, env, encoding: 'buffer', maxBuffer: 16 * 1024 * 1024, windowsHide: true,
    }, (errore, stdout, stderr) => esci({
      codice: errore ? (typeof errore.code === 'number' ? errore.code : -1) : 0, stdout, stderr: stderr.toString('utf8'), assente: errore?.code === 'ENOENT',
    })).stdin.end(ingresso);
  });
}
const eIlRipristino = (argomenti) => argomenti.includes('restore');
const daRimettere = async (argomenti) => (await readFile(argomenti.find((x) => x.startsWith('--pathspec-from-file=')).slice(21), 'utf8')).split('\0').filter(Boolean);

async function banco() {
  const radice = realpathSync.native(mkdtempSync(join(tmpdir(), 'talos-punti-giro2-')));
  const progetto = join(radice, 'progetto');
  const dati = join(radice, 'dati');
  await mkdir(progetto, { recursive: true });
  await writeFile(join(progetto, 'a.txt'), 'uno\n');
  const quando = { git: null };
  let t = Date.now();
  const nuovi = () => creaPuntiDiRipristino({
    cartellaDelloStore: async () => dati, clock: () => (t += 1000), contaFileFn: async () => 5,
    eseguiGitFn: async (r) => (await quando.git?.(r.argomenti, r.indice)) ?? gitVero(r),
  });
  const b = {
    radice, progetto, dati, quando, punti: nuovi(),
    riavvia: () => { quando.git = null; b.punti = nuovi(); },
    metti: (rel, contenuto) => writeFile(join(progetto, rel), contenuto),
    leggi: (rel) => readFile(join(progetto, rel), 'utf8'),
    scrive: async (turno, rel, contenuto, sessionId = 's1') => {
      await b.punti.primaDiScrivere({ sessionId, turno, progetto, percorso: rel });
      await b.metti(rel, contenuto);
      await b.punti.dopoLaScrittura({ progetto, chiamante: sessionId });
    },
    annulla: (turno, includi = [], sessionId = 's1') => b.punti.ripristina({ sessionId, progetto, turno, includi }),
    rifai: () => b.punti.rifai({ sessionId: 's1', progetto }),
    resta: async (turno, sessionId = 's1') => (await b.punti.anteprima({ sessionId, progetto, turno })).salta.map((x) => `${x.percorso}:${x.motivo}`).sort(),
    suoi: async (...rel) => {
      const r = await b.punti.dellAgente({ progetto, assoluti: rel.map((x) => join(progetto, x)) });
      return { suoi: rel.filter((x) => r.includes(join(progetto, x))), altrui: rel.filter((x) => (r.altrui ?? []).includes(join(progetto, x))) };
    },
    via: async () => { quando.git = null; await b.punti.fermo(); await rimuoviCartellaDiProvaAttesa(radice); },
  };
  return b;
}
const manca = (percorso) => stat(percorso).then(() => false, (e) => e.code === 'ENOENT');
/** Il deposito git della persona dentro il progetto, coi file `rel` già salvati. */
function deposito(b, ...rel) {
  const git = (opzioni, ...a) => execFileSync('git', ['-c', 'core.autocrlf=false', ...a], { cwd: b.progetto, encoding: 'utf8', ...opzioni });
  git({}, 'init', '-q');
  git({}, 'add', ...rel);
  git({}, 'commit', '-q', '-m', 'base');
  return (a, quando) => git(quando ? { env: { ...process.env, GIT_COMMITTER_DATE: quando } } : {}, ...a);
}

test('GIRO2-M1-01 TALOS scrive sopra modifiche della persona non salvate in git: il file non è «tutto di TALOS»; un file pulito sì', async () => {
  const b = await banco();
  try {
    await b.metti('pulito.txt', 'salvato\n');
    deposito(b, 'a.txt', 'pulito.txt');
    await b.metti('a.txt', 'uno\nla persona\n');
    await b.metti('mai-aggiunto.txt', 'della persona, mai in git\n');
    await b.scrive(1, 'a.txt', 'talos\nla persona\n');
    await b.scrive(1, 'pulito.txt', 'talos\n');
    await b.scrive(1, 'mai-aggiunto.txt', 'talos\n');
    await b.scrive(1, 'nuovo.txt', 'talos\n');
    assert.deepEqual(await b.suoi('a.txt', 'pulito.txt', 'mai-aggiunto.txt', 'nuovo.txt'), { suoi: ['pulito.txt', 'nuovo.txt'], altrui: ['a.txt', 'mai-aggiunto.txt'] });
    await b.scrive(2, 'a.txt', 'talos due\nla persona\n');
    assert.deepEqual((await b.suoi('a.txt')).altrui, ['a.txt'], 'una seconda scrittura di TALOS non cancella il ricordo');
  } finally { await b.via(); }
});

test('GIRO2-M1-02 il ricordo finisce quando quel lavoro entra in git; e un file salvato con gli a capo di Windows vale come pulito', async () => {
  const b = await banco();
  try {
    await b.metti('righe.txt', 'una\ndue\n');
    const git = deposito(b, 'a.txt', 'righe.txt');
    await b.metti('righe.txt', 'una\r\ndue\r\n'); // come lo estrae Git per Windows
    await b.metti('a.txt', 'uno\nla persona\n');
    await b.scrive(1, 'righe.txt', 'talos\r\n');
    await b.scrive(1, 'a.txt', 'talos\nla persona\n');
    assert.deepEqual(await b.suoi('a.txt', 'righe.txt'), { suoi: ['righe.txt'], altrui: ['a.txt'] });
    git(['commit', '-q', '-am', 'tutto'], new Date(Date.now() + 3_600_000).toISOString());
    await b.scrive(2, 'a.txt', 'talos due\nla persona\n');
    assert.deepEqual((await b.suoi('a.txt')).suoi, ['a.txt'], 'il lavoro della persona è in git: da perdere resta solo quello di TALOS');
  } finally { await b.via(); }
});

test('GIRO2-M2 la persona salva un file mentre l\'annullo ne rimette altri: fuori dal lotto in corso i suoi byte restano, e un lotto è al massimo di 10', async () => {
  const b = await banco();
  try {
    const file = Array.from({ length: 24 }, (_, i) => `f${String(i).padStart(2, '0')}.txt`);
    for (const f of file) await b.metti(f, 'prima\n');
    for (const f of file) await b.scrive(1, f, 'talos\n');
    const lotti = [];
    b.quando.git = async (argomenti) => {
      if (!eIlRipristino(argomenti)) return undefined;
      const lotto = await daRimettere(argomenti);
      lotti.push(lotto.length);
      if (lotti.length === 1) await b.metti(file.findLast((f) => !lotto.includes(f)) ?? file.at(-1), 'la persona, adesso\n');
      return undefined;
    };
    const r = await b.annulla(1);
    assert.equal(await b.leggi('f23.txt'), 'la persona, adesso\n');
    assert.deepEqual([r.ok, r.ripristinati.length, r.saltati], [true, 23, ['f23.txt']]);
    assert.ok(Math.max(...lotti) <= 10, `lotti: ${lotti.join(', ')}`);
  } finally { await b.via(); }
});

test('GIRO2-M3 «Rifai» rimette nel registro solo ciò che c\'era: un file della persona incluso a mano resta della persona', async () => {
  const b = await banco();
  try {
    await b.metti('mio.txt', 'prima\n');
    await b.metti('ritoccato.txt', 'prima\n');
    await b.scrive(1, 'a.txt', 'talos\n');
    await b.scrive(1, 'ritoccato.txt', 'talos\n');
    await b.metti('mio.txt', 'cambiato dalla persona\n');
    await b.metti('ritoccato.txt', 'talos\ne la persona\n');
    const prima = await b.resta(1);
    assert.deepEqual(prima, ['mio.txt:non-di-talos', 'ritoccato.txt:persona']);
    const r = await b.annulla(1, ['mio.txt', 'ritoccato.txt']);
    assert.deepEqual([...r.ripristinati].sort(), ['a.txt', 'mio.txt', 'ritoccato.txt']);
    const f = await b.rifai();
    assert.deepEqual([...f.rifatti].sort(), ['a.txt', 'mio.txt', 'ritoccato.txt']);
    assert.deepEqual(await b.resta(1), prima, 'come prima dell\'annullo');
    const ancora = await b.annulla(1);
    assert.deepEqual([ancora.ripristinati, await b.leggi('mio.txt'), await b.leggi('ritoccato.txt')], [['a.txt'], 'cambiato dalla persona\n', 'talos\ne la persona\n']);
  } finally { await b.via(); }
});

/** Il computer si spegne mentre git scrive: `scrivi` mette sul disco ciò che git aveva fatto in tempo a fare, poi l'operazione non torna più. */
async function crollo(b, scrivi, includi = []) {
  const fermo = new Promise((ok) => {
    b.quando.git = async (argomenti) => {
      if (!eIlRipristino(argomenti)) return undefined;
      await scrivi();
      ok();
      return new Promise(() => {});
    };
  });
  void b.annulla(1, includi);
  await fermo;
  b.riavvia();
}

test('GIRO2-CROLLO il ripristino si interrompe a metà: i file monchi si dicono, e si recuperano sia finendo l\'annullo sia con «Rifai»', async () => {
  for (const [nome, recupera, atteso] of [
    ['finire l\'annullo', async (b) => b.annulla(1, ['monco.txt', 'sparito.txt']), 'prima, un testo abbastanza lungo\n'],
    ['rifare', async (b) => b.rifai(), 'talos\n'],
  ]) {
    const b = await banco();
    try {
      const file = ['fatto.txt', 'monco.txt', 'sparito.txt', 'intero.txt', 'persona.txt'];
      for (const f of file) await b.metti(f, 'prima, un testo abbastanza lungo\n');
      for (const f of file) await b.scrive(1, f, 'talos\n');
      await crollo(b, async () => {
        await b.metti('fatto.txt', 'prima, un testo abbastanza lungo\n');
        await b.metti('monco.txt', 'prima, un te');
        await rm(join(b.progetto, 'sparito.txt'));
      });
      await b.metti('persona.txt', 'la persona, dopo il riavvio\n');
      assert.deepEqual(await b.resta(1), ['monco.txt:interrotto', 'persona.txt:persona', 'sparito.txt:interrotto'], nome);
      const r = await recupera(b);
      assert.equal(r.ok, true, nome);
      for (const f of ['monco.txt', 'sparito.txt', 'intero.txt']) assert.equal(await b.leggi(f), atteso, `${nome}: ${f}`);
      assert.equal(await b.leggi('persona.txt'), 'la persona, dopo il riavvio\n', nome);
      assert.deepEqual(r.saltati, ['persona.txt'], nome);
    } finally { await b.via(); }
  }
});

test('GIRO2-CROLLO-2 git ucciso a metà senza che TALOS si chiuda: il file monco torna subito com\'era prima dell\'annullo', async () => {
  const b = await banco();
  try {
    await b.metti('a.txt', 'prima, un testo abbastanza lungo\n');
    await b.scrive(1, 'a.txt', 'talos\n');
    let volte = 0;
    b.quando.git = async (argomenti, indice) => {
      if (!eIlRipristino(argomenti) || volte++ > 0) return undefined;
      await b.metti('a.txt', 'prima, un te');
      await writeFile(`${indice}.lock`, ''); // un git ucciso davvero non toglie il suo lucchetto
      return { codice: -1, stdout: Buffer.alloc(0), stderr: '', assente: false };
    };
    const r = await b.annulla(1);
    assert.deepEqual([r.ok, r.motivo, r.nonRimessi, await b.leggi('a.txt')], [false, 'non-rimessi', ['a.txt'], 'talos\n']);
    const poi = await b.annulla(1);
    assert.deepEqual([poi.ok, await b.leggi('a.txt')], [true, 'prima, un testo abbastanza lungo\n'], 'con git di nuovo sano l\'annullo non resta bloccato');
  } finally { await b.via(); }
});

test('GIRO3-R1 un lucchetto rimasto sui nostri indici non ferma né le foto né l\'annullo; quello della persona e quelli di altri processi restano', async () => {
  const b = await banco();
  try {
    deposito(b, 'a.txt');
    await b.scrive(1, 'a.txt', 'talos\n');
    const daTenere = [join(b.progetto, '.git', 'index.lock'), join(b.dati, 'indici', '1-foto.index.lock'), join(b.dati, 'repo', 'index.lock')];
    for (const f of [...daTenere, ...['foto', 'anteprima', 'rimetti'].map((n) => join(b.dati, 'indici', `${process.pid}-${n}.index.lock`))]) await writeFile(f, '');
    assert.equal((await b.punti.primaDiScrivere({ sessionId: 's1', turno: 2, progetto: b.progetto, percorso: 'a.txt' })).fatto, true, 'la foto del turno dopo si fa');
    const r = await b.annulla(1);
    assert.deepEqual([r.ok, r.ripristinati, await b.leggi('a.txt')], [true, ['a.txt'], 'uno\n']);
    for (const f of daTenere) assert.equal(await manca(f), false, f);
  } finally { await b.via(); }
});

test('GIRO3-R2 dopo un crollo, i file della persona inclusi nell\'annullo tornano com\'erano con «Rifai»: il monco, il cancellato e quello già rimesso', async () => {
  const b = await banco();
  try {
    const prima = 'prima, un testo abbastanza lungo\n';
    const persona = 'talos\nLAVORO DELLA PERSONA\n';
    const file = ['cancellato.txt', 'gia-rimesso.txt', 'monco.txt'];
    for (const f of file) await b.metti(f, prima);
    for (const f of file) await b.scrive(1, f, 'talos\n');
    await b.metti('monco.txt', persona);
    await b.metti('gia-rimesso.txt', persona);
    await rm(join(b.progetto, 'cancellato.txt'));
    await crollo(b, async () => {
      await b.metti('monco.txt', 'prima, un');
      await b.metti('cancellato.txt', 'prima, un');
      await b.metti('gia-rimesso.txt', prima);
    }, file);
    assert.deepEqual(await b.resta(1), ['cancellato.txt:interrotto', 'monco.txt:interrotto']);
    /* git che non riesce a rimettere il contenuto di prima: senza la copia intera non si va avanti */
    b.quando.git = async (argomenti) => (eIlRipristino(argomenti) ? { codice: -1, stdout: Buffer.alloc(0), stderr: '', assente: false } : undefined);
    const guasto = await b.annulla(1, ['monco.txt']);
    assert.deepEqual([guasto.ok, guasto.motivo, await b.resta(1)], [false, 'copia-di-sicurezza-fallita', ['cancellato.txt:interrotto', 'monco.txt:interrotto']]);
    b.quando.git = null;
    const r = await b.annulla(1, ['cancellato.txt', 'monco.txt']);
    assert.deepEqual([r.ripristinati, await b.leggi('monco.txt'), await b.leggi('cancellato.txt')], [['cancellato.txt', 'monco.txt'], prima, prima]);
    assert.deepEqual((await b.rifai()).rifatti.sort(), ['cancellato.txt', 'monco.txt']);
    assert.deepEqual([await b.leggi('monco.txt'), await manca(join(b.progetto, 'cancellato.txt'))], [persona, true]);
    assert.deepEqual((await b.rifai()).rifatti, ['gia-rimesso.txt'], 'ciò che l\'annullo interrotto aveva già rimesso');
    assert.equal(await b.leggi('gia-rimesso.txt'), persona);
    assert.equal((await b.rifai()).motivo, 'gia-rifatto');
  } finally { await b.via(); }
});

test('GIRO3-R3 «salvato in git» vuol dire che HEAD contiene proprio quel lavoro: un commit d\'altro non basta', async () => {
  const persona = 'uno\nmezzo\nLAVORO DELLA PERSONA\n';
  const futuro = new Date(Date.now() + 3_600_000).toISOString();
  for (const [nome, prima, dopo, atteso] of [
    ['una versione vecchia già in stage', async (b, git) => { await b.metti('a.txt', 'uno\nmezzo\n'); git(['add', 'a.txt']); }, (git) => git(['commit', '-q', '-m', 'solo lo stage'], futuro), 'altrui'],
    ['amend del solo messaggio', async () => {}, (git) => git(['commit', '-q', '--amend', '-m', 'altro messaggio'], futuro), 'altrui'],
    ['proprio il lavoro, già in stage', async (b, git) => { await b.metti('a.txt', persona); git(['add', 'a.txt']); }, (git) => git(['commit', '-q', '-m', 'il lavoro']), 'suoi'],
    ['la versione di TALOS scritta sopra, salvata con gli a capo di Unix', async () => {}, (git) => git(['-c', 'core.autocrlf=true', 'commit', '-q', '-am', 'tutto']), 'suoi'],
  ]) {
    const b = await banco();
    try {
      const git = deposito(b, 'a.txt');
      await prima(b, git);
      await b.metti('a.txt', persona);
      await b.scrive(1, 'a.txt', `talos\r\n${persona}`);
      assert.deepEqual((await b.suoi('a.txt')).altrui, ['a.txt'], `${nome}: prima del commit`);
      dopo(git);
      await b.scrive(2, 'a.txt', `talos due\n${persona}`);
      assert.deepEqual((await b.suoi('a.txt'))[atteso], ['a.txt'], nome);
    } finally { await b.via(); }
  }
});

test('GIRO3-R4 annullare il turno 2 e poi l\'1 riporta davvero all\'inizio, anche se intanto TALOS ha riscritto; il lavoro della persona resta suo', async () => {
  const b = await banco();
  try {
    deposito(b, 'a.txt');
    await b.metti('mio.txt', 'prima\n');
    for (const f of ['a.txt', 'mio.txt']) await b.scrive(1, f, 'T1\n');
    await b.metti('mio.txt', 'T1\nla persona\n');
    for (const f of ['a.txt', 'mio.txt']) await b.scrive(2, f, 'T2\n');
    assert.deepEqual((await b.annulla(2)).ripristinati, ['a.txt', 'mio.txt']);
    assert.deepEqual([await b.leggi('a.txt'), await b.leggi('mio.txt'), await b.resta(1)], ['T1\n', 'T1\nla persona\n', ['mio.txt:persona']]);
    await b.scrive(3, 'a.txt', 'T3\n');
    assert.deepEqual(await b.suoi('a.txt'), { suoi: ['a.txt'], altrui: [] }, 'la persona non l\'ha mai toccato');
    /* un comando lo cambia al turno 4 e la persona include anche quello: il file torna a T3, che è ancora di TALOS */
    await b.punti.primaDiScrivere({ sessionId: 's1', turno: 4, progetto: b.progetto });
    await b.metti('a.txt', 'da un comando\n');
    assert.deepEqual((await b.annulla(4, ['a.txt'])).ripristinati, ['a.txt']);
    assert.deepEqual((await b.rifai()).rifatti, ['a.txt']);
    assert.deepEqual((await b.annulla(4, ['a.txt'])).ripristinati, ['a.txt'], 'e anche dopo «Rifai»');
    const r = await b.annulla(1);
    assert.deepEqual([r.ripristinati, r.saltati, await b.leggi('a.txt'), await b.leggi('mio.txt')], [['a.txt'], ['mio.txt'], 'uno\n', 'T1\nla persona\n']);
  } finally { await b.via(); }
});

test('GIRO3-R6 un registro o un file di sessione illeggibile si conserva da parte e si riparte dal lato prudente', async () => {
  const b = await banco();
  try {
    const registro = join(b.dati, 'registro-scritture.json');
    const sessione = join(b.dati, 'sessioni', 's1.json');
    const daParte = async (file) => {
      const nomi = (await readdir(dirname(file))).filter((x) => x.startsWith(`${basename(file)}.illeggibile-`));
      return Promise.all(nomi.map((x) => readFile(join(dirname(file), x), 'utf8')));
    };
    await b.scrive(1, 'a.txt', 'talos\n');
    const rotti = ['\0\0\0\0', '{"a.txt":', 'null', '[]', '"testo"'];
    for (const rotto of rotti) {
      await writeFile(registro, rotto);
      assert.deepEqual(await b.resta(1), ['a.txt:non-di-talos'], JSON.stringify(rotto));
    }
    assert.deepEqual((await daParte(registro)).sort(), [...rotti].sort());
    await writeFile(registro, '[]');
    await b.scrive(2, 'a.txt', 'talos due\n');
    assert.deepEqual(Object.keys(JSON.parse(await readFile(registro, 'utf8'))), ['a.txt'], 'le scritture dopo si salvano');
    for (const [i, rotto] of ['\0\0\0', 'null', '{"punti":{}}'].entries()) {
      await writeFile(sessione, rotto);
      await b.scrive(3 + i, 'a.txt', `talos ${i}\n`);
      assert.deepEqual((await b.punti.elenco({ sessionId: 's1', progetto: b.progetto })).map((x) => x.turno), [3 + i]);
    }
    assert.deepEqual((await daParte(sessione)).sort(), ['\0\0\0', 'null', '{"punti":{}}'].sort());
    assert.deepEqual([await b.punti.elenco({ sessionId: 's9', progetto: b.progetto }), (await daParte(join(b.dati, 'sessioni', 's9.json'))).length], [[], 0], 'un file che non c\'è ancora non è un guasto');
  } finally { await b.via(); }
});

test('GIRO4-N1 TALOS rimette il contenuto di HEAD sopra il lavoro della persona: quel contenuto non salva niente, il file resta suo', async () => {
  const b = await banco();
  try {
    await b.metti('pulito.txt', 'salvato\n');
    const git = deposito(b, 'a.txt', 'pulito.txt');
    const persona = 'uno\nLAVORO DELLA PERSONA\n';
    await b.metti('a.txt', persona);
    await b.scrive(1, 'a.txt', 'uno\n');
    assert.deepEqual((await b.suoi('a.txt')).altrui, ['a.txt'], 'com\'è in HEAD, senza il lavoro della persona');
    await b.scrive(2, 'a.txt', `${persona}talos\n`);
    assert.deepEqual((await b.suoi('a.txt')).altrui, ['a.txt'], 'il lavoro è tornato, ma in git non c\'è');
    for (const [i, c] of ['talos\n', 'salvato\n', 'talos due\n'].entries()) await b.scrive(3 + i, 'pulito.txt', c);
    assert.deepEqual((await b.suoi('pulito.txt')).suoi, ['pulito.txt'], 'un file pulito resta di TALOS anche se passa da HEAD');
    git(['commit', '-q', '-am', 'il lavoro con sopra TALOS']);
    assert.deepEqual((await b.suoi('a.txt')).suoi, ['a.txt'], 'salvato in git, è al sicuro');
  } finally { await b.via(); }
});

test('GIRO4-N2 oltre quaranta contenuti ricordati, quelli di partenza restano: un file pulito non diventa della persona', async () => {
  const b = await banco();
  try {
    await b.metti('righe.txt', 'una\r\ndue\r\n');
    deposito(b, 'a.txt'); // `righe.txt` è salvato con gli a capo di Unix, come fa Git per Windows
    execFileSync('git', ['-c', 'core.autocrlf=true', 'add', 'righe.txt'], { cwd: b.progetto, stdio: 'ignore' });
    execFileSync('git', ['-c', 'core.autocrlf=true', 'commit', '-q', '-m', 'righe'], { cwd: b.progetto, stdio: 'ignore' });
    for (let i = 1; i <= 42; i += 1) for (const f of ['a.txt', 'righe.txt']) await b.scrive(1, f, `talos ${i}\n`);
    assert.deepEqual(await b.suoi('a.txt', 'righe.txt'), { suoi: ['a.txt', 'righe.txt'], altrui: [] });
    const { sopra } = JSON.parse(await readFile(join(b.dati, 'registro-scritture.json'), 'utf8'))['a.txt'];
    assert.equal(sopra.id.length, 40);
  } finally { await b.via(); }
});

test('GIRO4-N10 un file accorciato dalla persona dopo un annullo interrotto finisce in una foto prima di essere rimesso intero', async () => {
  const b = await banco();
  try {
    await b.metti('a.txt', 'riga uno\nriga due\nriga tre\n');
    await b.scrive(1, 'a.txt', 'talos\n');
    await b.metti('a.txt', 'talos\nLA PERSONA\n');
    await crollo(b, () => b.metti('a.txt', 'riga uno\nriga due\nriga tre\n'), ['a.txt']);
    await b.metti('a.txt', 'riga uno\n'); // non è un pezzo lasciato da git: l'ha accorciato la persona
    const r = await b.annulla(1, ['a.txt']);
    assert.deepEqual([r.ok, await b.leggi('a.txt')], [true, 'riga uno\nriga due\nriga tre\n']);
    const git = (...a) => execFileSync('git', [`--git-dir=${join(b.dati, 'repo')}`, ...a], { encoding: 'utf8' });
    const foto = git('rev-list', '--all').trim().split('\n').map((c) => git('show', `${c}:a.txt`));
    assert.ok(foto.includes('riga uno\n'), JSON.stringify(foto));
  } finally { await b.via(); }
});

test('GIRO4-N3 un lucchetto vecchio sul riferimento del nostro archivio non ferma foto e annullo; uno appena nato si rispetta', async () => {
  const b = await banco();
  try {
    await b.scrive(1, 'a.txt', 'talos\n');
    const lucchetto = join(b.dati, 'repo', 'refs', 'talos', 'ultimo.lock');
    await writeFile(lucchetto, '');
    assert.equal((await b.annulla(1)).motivo, 'copia-di-sicurezza-fallita', 'può essere di un git che lavora adesso');
    assert.equal(await manca(lucchetto), false);
    const vecchio = new Date(Date.now() - 5 * 60_000);
    await utimes(lucchetto, vecchio, vecchio);
    const r = await b.annulla(1);
    assert.deepEqual([r.ok, r.ripristinati, await b.leggi('a.txt'), await manca(lucchetto)], [true, ['a.txt'], 'uno\n', true]);
  } finally { await b.via(); }
});

test('GIRO4-R6 un elenco messo da parte si dice insieme ai punti; una conversazione senza guasti no', async () => {
  const b = await banco();
  const elenco = (sessionId) => b.punti.elenco({ sessionId, progetto: b.progetto });
  try {
    await b.scrive(1, 'a.txt', 'talos\n');
    await b.scrive(1, 'a.txt', 'talos\n', 's1-altra');
    assert.equal(Boolean((await elenco('s1')).daParte), false);
    await writeFile(join(b.dati, 'sessioni', 's1.json'), '\0\0\0');
    for (const quando of ['chi trova il guasto', 'e anche dopo']) {
      const punti = await elenco('s1');
      assert.deepEqual([punti.length, punti.daParte], [0, true], quando);
    }
    assert.equal(Boolean((await elenco('s1-altra')).daParte), false);
    assert.equal(Boolean((await elenco('s9')).daParte), false);
  } finally { await b.via(); }
});

test('GIRO4-EBUSY un file occupato per un momento non è un file vuoto: errore, e i dati buoni restano', async (t) => {
  const b = await banco();
  try {
    const registro = join(b.dati, 'registro-scritture.json');
    const sessione = join(b.dati, 'sessioni', 's1.json');
    await b.metti('b.txt', 'prima\n');
    await b.metti('c.txt', 'prima\n');
    await b.scrive(1, 'a.txt', 'talos\n');
    await b.metti('c.txt', 'della persona, dopo la foto\n');
    const vero = fsp.readFile;
    let occupato = registro;
    let volte = Infinity;
    const finto = t.mock.method(fsp, 'readFile', async (file, ...resto) => {
      if (file === occupato && volte-- > 0) throw Object.assign(new Error('EBUSY: resource busy or locked'), { code: 'EBUSY' });
      return vero(file, ...resto);
    });
    syncBuiltinESMExports(); // il modulo legge gli export di `node:fs/promises`: seguono la finta solo così
    await b.scrive(1, 'b.txt', 'talos\n');
    await assert.rejects(b.annulla(1), /EBUSY/);
    volte = 1; // occupato solo mentre si guarda di chi è il file trovato: nel dubbio è della persona
    await b.scrive(2, 'c.txt', 'talos\n');
    assert.ok(volte <= 0);
    volte = Infinity;
    occupato = sessione;
    await b.scrive(2, 'b.txt', 'talos due\n');
    await assert.rejects(b.punti.elenco({ sessionId: 's1', progetto: b.progetto }), /EBUSY/);
    finto.mock.restore();
    syncBuiltinESMExports();
    assert.ok(finto.mock.callCount() > 0, 'la lettura finta è stata usata davvero');
    assert.ok(Object.keys(JSON.parse(await readFile(registro, 'utf8'))).includes('a.txt'), 'il registro di prima c\'è ancora');
    assert.deepEqual((await b.punti.elenco({ sessionId: 's1', progetto: b.progetto })).map((x) => x.turno), [1, 2], 'i punti di prima ci sono ancora');
    const r = await b.annulla(1);
    assert.deepEqual([r.ripristinati, r.saltati], [['a.txt'], ['b.txt', 'c.txt']], 'ciò che non si è potuto annotare resta com\'è');
  } finally { t.mock.restoreAll(); syncBuiltinESMExports(); await b.via(); }
});

test('GIRO2-6 un file scritto per ultimo da un\'altra conversazione resta com\'è, col motivo suo; includendolo a mano torna', async () => {
  const b = await banco();
  try {
    await b.metti('c.txt', 'prima\n');
    await b.scrive(1, 'a.txt', 'prima chat\n');
    await b.scrive(1, 'c.txt', 'prima chat\n');
    await b.scrive(1, 'a.txt', 'seconda chat\n', 's2');
    assert.deepEqual(await b.resta(1), ['a.txt:altra-chat']);
    const r = await b.annulla(1);
    assert.deepEqual([r.ripristinati, r.saltati, await b.leggi('a.txt')], [['c.txt'], ['a.txt'], 'seconda chat\n']);
    assert.deepEqual(await b.resta(1, 's2'), ['c.txt:non-di-talos'], 'la seconda chat può annullare il suo');
    /* e la prima chat che riscrive sopra: il suo annullo cancellerebbe anche il lavoro della seconda */
    await b.scrive(2, 'a.txt', 'prima chat, di nuovo\n');
    assert.deepEqual(await b.resta(1), ['a.txt:altra-chat']);
    assert.deepEqual(await b.resta(2), [], 'dal secondo turno torna alla versione della seconda chat');
    const scelto = await b.annulla(1, ['a.txt']);
    assert.deepEqual([scelto.ripristinati, await b.leggi('a.txt')], [['a.txt'], 'uno\n']);
  } finally { await b.via(); }
});

test('GIRO2-6-VECCHIE le voci del registro senza conversazione valgono come oggi', async () => {
  const b = await banco();
  try {
    await b.scrive(1, 'a.txt', 'talos\n');
    await b.scrive(1, 'nuovo.txt', 'talos\n');
    const registro = join(b.dati, 'registro-scritture.json');
    const voci = JSON.parse(await readFile(registro, 'utf8'));
    assert.deepEqual([voci['a.txt'].sessionId, voci['a.txt'].turno], ['s1', 1]);
    for (const [k, v] of Object.entries(voci)) voci[k] = { sha256: v.sha256, alle: v.alle };
    await writeFile(registro, JSON.stringify(voci));
    const r = await b.annulla(1);
    assert.deepEqual([[...r.ripristinati].sort(), await b.leggi('a.txt'), await manca(join(b.progetto, 'nuovo.txt'))], [['a.txt', 'nuovo.txt'], 'uno\n', true]);
  } finally { await b.via(); }
});
