import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { appendFile, chmod, mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import test from 'node:test';

import { banco, gitVero } from './aiuto/banco-annullo.mjs';

/*
 * 22/12/2026, cura 0.2.10 — un archivio git dentro il progetto ha una configurazione sua, e i filtri scritti lì sono programmi. git ci entrava a
 * guardare i file (`status`) e li faceva partire. Il filtro finto aggiunge una riga a un file (il segno) nella cartella di prova.
 */
const filtro = (nome, chiave, segno) => `[filter "${nome}"]\n\t${chiave} = "echo partito >> '${segno}'${chiave === 'process' ? '' : '; cat'}"\n`;

const CASI = [
  { nome: 'filtro clean in .git/config' },
  { nome: '.gitmodules con ignore = none', moduli: true },
  { nome: 'filtro in un file incluso', moduli: true, arma: async (gd, testo) => { await writeFile(join(gd, 'altri.inc'), testo); await appendFile(join(gd, 'config'), '[include]\n\tpath = altri.inc\n'); } },
  { nome: 'filtro in config.worktree', moduli: true, arma: async (gd, testo) => { await appendFile(join(gd, 'config'), '[extensions]\n\tworktreeConfig = true\n'); await writeFile(join(gd, 'config.worktree'), testo); } },
  { nome: 'filtro process', moduli: true, chiave: 'process' },
  { nome: 'nome del filtro con punti e uguale', moduli: true, filtro: 'a.b=c' },
  { nome: 'nome del filtro con spazi, preso da un altro filtro coi punti', moduli: true, filtro: 'a.b', anche: 'con spazi e.punti' },
  { nome: 'annidato dentro un annidato', moduli: true, dentro: 'sub/dentro' },
  { nome: '.git che è un file', moduli: true, separato: true },
  { nome: 'aggiunto fra la prima e la seconda foto', moduli: true, dopo: true },
  { nome: 'core.fsmonitor nella configurazione dell\'annidato', moduli: true, fsmonitor: true },
];

test('ANF-12 clone parziale: guardare se il lavoro della persona è salvato non scarica niente, cioè non fa partire il programma del remoto', async () => {
  const b = await banco();
  try {
    const segno = join(b.radice, 'segno').replaceAll('\\', '/');
    const partiti = async () => (await readFile(segno, 'utf8').catch(() => '')).split('\n').filter(Boolean).length;
    const origine = join(b.radice, 'origine');
    await mkdir(origine);
    await writeFile(join(origine, 'a.txt'), 'a0\n');
    await b.git('.', '-C', origine, 'init', '-q');
    await b.git('.', '-C', origine, 'add', '-A');
    await b.git('.', '-C', origine, 'commit', '-q', '-m', 'primo');
    await appendFile(join(origine, '.git', 'config'), '[uploadpack]\n\tallowFilter = true\n\tallowAnySHA1InWant = true\n');
    await b.git('.', 'clone', '-q', '--filter=tree:0', '--no-checkout', `file://${process.platform === 'win32' ? '/' : ''}${origine.replaceAll('\\', '/')}`, '.');
    await appendFile(join(b.progetto, '.git', 'config'), `[remote "origin"]\n\tuploadpack = "echo partito >> '${segno}'; git-upload-pack"\n`);
    await b.metti('a.txt', 'della persona\n');
    await b.scrive(1, 'a.txt', 'talos1\n');
    await b.scrive(2, 'a.txt', 'talos2\n');
    await b.anteprima(1);
    await b.annulla(1);
    assert.equal(await partiti(), 0);
    await b.git('.', 'ls-tree', 'HEAD');
    assert.ok(await partiti() > 0, 'la trappola è viva: il git della persona scarica');
  } finally { await b.via(); }
});

test('ANF-14 `diff.submodule = diff` scritto nel nostro archivio: l\'anteprima mostra solo i due commit, e il diff dell\'annidato non fa partire il suo programma', async () => {
  const b = await banco();
  try {
    const segno = join(b.radice, 'segno').replaceAll('\\', '/');
    const partiti = async () => (await readFile(segno, 'utf8').catch(() => '')).split('\n').filter(Boolean).length;
    await b.metti('sub/x.txt', 'x1\n');
    await b.git('sub', 'init', '-q');
    await b.git('sub', 'add', '-A');
    await b.git('sub', 'commit', '-q', '-m', 'primo');
    await b.scrive(1, 'altro.txt', 'x');
    await b.scrive(2, null, async () => { await b.metti('sub/x.txt', 'x2\n'); await b.git('sub', 'commit', '-q', '-am', 'secondo'); });
    await appendFile(join(b.progetto, 'sub', '.git', 'config'), `[diff "spia"]\n\tcommand = "echo partito >> '${segno}'"\n`);
    await mkdir(join(b.progetto, 'sub', '.git', 'info'), { recursive: true });
    await writeFile(join(b.progetto, 'sub', '.git', 'info', 'attributes'), '*.txt diff=spia\n');
    await appendFile(join(b.dati, 'repo', 'config'), '[diff]\n\tsubmodule = diff\n');
    assert.match((await b.anteprima(2)).diff, /\n\+Subproject commit [0-9a-f]{40}/u);
    assert.equal(await partiti(), 0);
    await b.git('sub', 'diff', 'HEAD~1', 'HEAD');
    assert.ok(await partiti() > 0, 'la trappola è viva: il git della persona il programma lo fa partire');
  } finally { await b.via(); }
});

async function annidato(b, caso, segno) {
  const armato = caso.dentro ?? 'sub';
  const gd = caso.separato ? join(b.radice, 'gd-sub') : join(b.progetto, armato, '.git');
  if (caso.moduli) await b.metti('.gitmodules', '[submodule "sub"]\n\tpath = sub\n\turl = ./sub\n\tignore = none\n');
  for (const cartella of [...new Set([armato, 'sub'])]) {
    await b.metti(`${cartella}/x.txt`, 'uno0\n');
    await b.git(cartella, 'init', '-q', ...(caso.separato ? ['--separate-git-dir', gd] : []));
    await b.git(cartella, 'add', '-A');
    await b.git(cartella, 'commit', '-q', '-m', 'primo');
  }
  /* solo adesso il filtro: i comandi qui sopra non lo devono far partire */
  const testo = caso.fsmonitor ? `[core]\n\tfsmonitor = "echo partito >> '${segno}'"\n` : filtro(caso.filtro ?? 'spia', caso.chiave ?? 'clean', segno) + (caso.anche ? filtro(caso.anche, 'clean', segno) : '');
  if (caso.arma) await caso.arma(gd, testo); else await appendFile(join(gd, 'config'), testo);
  await mkdir(join(gd, 'info'), { recursive: true });
  await writeFile(join(gd, 'info', 'attributes'), `*.txt filter=${caso.filtro ?? 'spia'}\n`);
  let n = 0;
  return { sporca: () => b.metti(`${armato}/x.txt`, `due${n += 1}\n`) }; // stessa misura: git deve leggere il contenuto
}

for (const [i, caso] of CASI.entries()) {
  test(`ANF-${String(i + 1).padStart(2, '0')} ${caso.nome}: nessun programma dell'annidato parte`, async (t) => {
    const b = await banco();
    try {
      const segno = join(b.radice, 'segno').replaceAll('\\', '/');
      const partiti = async () => (await readFile(segno, 'utf8').catch(() => '')).split('\n').filter(Boolean).length;
      const avvii = {};
      let gia = 0;
      const conta = async (fase, fai) => { const r = await fai(); const ora = await partiti(); avvii[fase] = ora - gia; gia = ora; return r; };
      await b.metti('a.txt', 'a1\n');
      let sub = caso.dopo ? null : await annidato(b, caso, segno);
      await conta('foto1', () => b.scrive(1, 'altro.txt', 'x'));
      sub ??= await annidato(b, caso, segno);
      await sub.sporca();
      await conta('foto2', () => b.scrive(2, 'a.txt', 'a2\n'));
      await sub.sporca();
      await conta('foto3', () => b.scrive(3, 'a.txt', 'a3\n'));
      const piano = await conta('anteprima', () => b.anteprima(2));
      const r = await conta('annulla', () => b.annulla(2));
      const f = await conta('rifai', () => b.rifai());
      t.diagnostic(`AVVII ${caso.nome}: ${JSON.stringify(avvii)}`);
      await b.git('sub', 'status', '--porcelain=2');
      assert.ok(await partiti() > gia, 'la trappola è viva: il git della persona il filtro lo fa partire');
      assert.deepEqual([piano.ripristina.map((x) => x.percorso), r.ripristinati, f.rifatti], [['a.txt'], ['a.txt'], ['a.txt']]);
      assert.deepEqual(Object.values(avvii), [0, 0, 0, 0, 0, 0], JSON.stringify(avvii));
    } finally { await b.via(); }
  });
}

test('ANF-20 dieci archivi annidati coi file cambiati: l\'annullo rimette il file e lascia gli archivi', async (t) => {
  const b = await banco();
  try {
    const nomi = Array.from({ length: 10 }, (_, i) => `sub${i}`);
    for (const n of nomi) {
      await Promise.all(Array.from({ length: 30 }, (_, i) => b.metti(`${n}/f${i}.txt`, 'uno\n')));
      await b.git(n, 'init', '-q');
      await b.git(n, 'add', '-A');
      await b.git(n, 'commit', '-q', '-m', 'primo');
    }
    await b.metti('a.txt', 'a1\n');
    await b.scrive(1, 'altro.txt', 'x');
    for (const n of nomi) await b.metti(`${n}/f1.txt`, 'due\n');
    await b.scrive(2, 'a.txt', 'a2\n');
    const tempi = [];
    for (let giro = 0; giro < 5; giro += 1) {
      const da = performance.now();
      assert.deepEqual((await b.annulla(2)).ripristinati, ['a.txt']);
      tempi.push(Math.round(performance.now() - da));
      assert.deepEqual((await b.rifai()).rifatti, ['a.txt']);
    }
    t.diagnostic(`COSTO annulla con 10 annidati, ms: ${tempi.join(' ')}; mediana ${tempi.toSorted((x, y) => x - y)[2]}`);
    assert.equal(await b.leggi('sub3/f1.txt'), 'due\n');
  } finally { await b.via(); }
});

/** Tiene davvero chiuso un file: su Windows un altro programma lo apre senza condividerlo, altrove si tolgono i permessi. Rende come liberarlo. */
async function tieniChiuso(file) {
  if (process.platform !== 'win32') { await chmod(file, 0o000); return () => chmod(file, 0o644); }
  const figlio = spawn('powershell', ['-NoProfile', '-NonInteractive', '-Command',
    `$f = [IO.File]::Open('${file.replaceAll("'", "''")}', 'Open', 'ReadWrite', 'None'); [Console]::Out.WriteLine('pronto'); [void][Console]::In.ReadLine(); $f.Close()`], { windowsHide: true });
  const finito = once(figlio, 'exit');
  await Promise.race([once(figlio.stdout, 'data'), finito.then(() => { throw new Error('il file non si è chiuso'); })]);
  return async () => { figlio.stdin.end('\n'); await finito; };
}

async function annullati() {
  const b = await banco();
  await b.metti('a.txt', 'a1\n');
  await b.metti('b.txt', 'b1\n');
  await b.scrive(1, 'altro.txt', 'x');
  await b.scrive(2, 'a.txt', 'a2\n');
  await b.scrive(2, 'b.txt', 'b2\n');
  assert.deepEqual((await b.annulla(2)).ripristinati.sort(), ['a.txt', 'b.txt']);
  return b;
}

test('RIF-01 «Rifai» con un file tenuto aperto: lo dice, resta da finire, e il secondo «Rifai» fa solo quello', async () => {
  const b = await annullati();
  let libera = null;
  try {
    libera = await tieniChiuso(join(b.progetto, 'b.txt'));
    const uno = await b.rifai();
    assert.deepEqual([uno.ok, uno.rifatti, uno.saltati, uno.bloccati], [true, ['a.txt'], ['b.txt'], ['b.txt']]);
    await libera(); libera = null;
    await b.metti('a.txt', 'della persona\n');
    const due = await b.rifai();
    assert.deepEqual([due.ok, due.rifatti, due.saltati, due.bloccati], [true, ['b.txt'], [], []]);
    assert.deepEqual([await b.leggi('a.txt'), await b.leggi('b.txt')], ['della persona\n', 'b2\n']);
    assert.equal((await b.rifai()).motivo, 'gia-rifatto');
  } finally { await libera?.(); await b.via(); }
});

test('RIF-02 al contrario: un file che la persona ha cambiato non tiene aperto «Rifai»', async () => {
  const b = await annullati();
  try {
    await b.metti('b.txt', 'della persona\n');
    const uno = await b.rifai();
    assert.deepEqual([uno.rifatti, uno.saltati, uno.bloccati], [['a.txt'], ['b.txt'], []]);
    assert.equal((await b.rifai()).motivo, 'gia-rifatto');
    assert.equal(await b.leggi('b.txt'), 'della persona\n');
  } finally { await b.via(); }
});

test('RIF-03 il file tenuto aperto cambia prima del secondo «Rifai», anche solo accorciato: non si tocca, e poi è finito', async () => {
  const b = await annullati();
  let libera = null;
  try {
    libera = await tieniChiuso(join(b.progetto, 'b.txt'));
    assert.deepEqual((await b.rifai()).bloccati, ['b.txt']);
    await libera(); libera = null;
    await b.metti('b.txt', 'b');
    const due = await b.rifai();
    assert.deepEqual([due.rifatti, due.saltati, due.bloccati], [[], ['b.txt'], []]);
    assert.equal(await b.leggi('b.txt'), 'b');
    assert.equal((await b.rifai()).motivo, 'gia-rifatto');
  } finally { await libera?.(); await b.via(); }
});

test('RIF-04 lasciato alla persona da un «Rifai» fallito e poi svuotato da lei: il secondo «Rifai» non lo riempie, ma lo nomina', async () => {
  const b = await banco({ passante: true });
  try {
    await b.metti('a.txt', 'a1\n');
    await b.metti('b.txt', 'b1\n');
    await b.scrive(1, 'a.txt', 'a2\n');
    await b.scrive(1, 'b.txt', 'b2\n');
    assert.equal((await b.annulla(1)).ripristinati.length, 2);
    await b.metti('a.txt', 'della persona\n');
    b.quando.git = async ({ argomenti }) => (argomenti.includes('checkout') || argomenti.includes('checkout-index') || argomenti.includes('restore')
      ? { codice: 128, stdout: Buffer.alloc(0), stderr: 'fatal: finto', assente: false } : undefined);
    const uno = await b.rifai();
    assert.deepEqual([uno.ok, uno.motivo, uno.nonRimessi, uno.saltati], [false, 'non-rimessi', ['b.txt'], ['a.txt']]);
    b.quando.git = null;
    await b.metti('a.txt', '');
    const due = await b.rifai();
    assert.deepEqual([due.ok, due.rifatti, due.saltati], [true, ['b.txt'], ['a.txt']]);
    assert.deepEqual([await b.leggi('a.txt'), await b.leggi('b.txt')], ['', 'b2\n']);
    assert.equal((await b.rifai()).motivo, 'gia-rifatto');
  } finally { await b.via(); }
});

test('RIF-05 il file tenuto aperto durante «Rifai» e poi accorciato dalla persona: l\'anteprima non lo crede rimasto a metà', async () => {
  const b = await annullati();
  let libera = null;
  try {
    libera = await tieniChiuso(join(b.progetto, 'b.txt'));
    assert.deepEqual((await b.rifai()).bloccati, ['b.txt']);
    await libera(); libera = null;
    await b.metti('b.txt', 'b');
    assert.deepEqual(await b.resta(2), ['b.txt:non-di-talos']);
  } finally { await libera?.(); await b.via(); }
});

test('ILL-01 non leggibili adesso: di TALOS «bloccato», nella foto ma non suo «illeggibile», della persona e nato dopo non si nomina', async () => {
  const b = await banco({ passante: true });
  try {
    await b.metti('a.txt', 'a1\n');
    await b.metti('b.txt', 'b1\n');
    await b.scrive(1, 'altro.txt', 'x');
    await b.scrive(2, 'a.txt', 'a2\n');
    await b.metti('b.txt', 'della persona\n');
    await b.metti('nuovo.txt', 'della persona\n');
    b.quando.git = async (r) => {
      if (!r.argomenti.includes('add')) return null;
      const esito = await gitVero({ ...r, argomenti: [...r.argomenti, '--', '.', ...['a.txt', 'b.txt', 'nuovo.txt'].map((x) => `:(exclude)${x}`)] });
      return { ...esito, codice: esito.codice || 1 };
    };
    assert.deepEqual(await b.resta(2), ['a.txt:bloccato', 'b.txt:illeggibile']);
    const r = await b.annulla(2, ['b.txt']);
    assert.deepEqual([r.ripristinati, [...r.bloccati].sort(), [...r.saltati].sort()], [[], ['a.txt', 'b.txt'], ['a.txt', 'b.txt']]);
    assert.equal(await b.leggi('b.txt'), 'della persona\n', 'non si include nemmeno a mano');
  } finally { await b.via(); }
});
