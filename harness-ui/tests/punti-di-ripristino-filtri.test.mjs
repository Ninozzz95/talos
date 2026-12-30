import assert from 'node:assert/strict';
import { appendFile, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import test from 'node:test';

import { banco, manca } from './aiuto/banco-annullo.mjs';

/*
 * 22/12/2026, cura 0.2.10 — i filtri di git sono programmi. Un altro programma che cambia `config` e `info/attributes` dell'archivio delle foto
 * non deve far partire niente, né alla foto né al ritorno. Il filtro finto scrive un file vuoto (il segno) nella cartella di prova.
 */
const ATTRIBUTI_CAMBIATI = '*.txt filter=uno\n*.md filter=due\n*.crlf text eol=lf\n';

async function conFiltri(b) {
  const segni = ['clean', 'smudge', 'process'].map((n) => join(b.radice, `segno-${n}`).replaceAll('\\', '/'));
  const [clean, smudge, processo] = segni;
  await appendFile(join(b.dati, 'repo', 'config'), `[filter "uno"]\n\tclean = ": > '${clean}'; cat"\n\tsmudge = ": > '${smudge}'; cat"\n\trequired = true\n[filter "due"]\n\tprocess = ": > '${processo}'"\n\trequired = true\n`);
  const cambia = () => writeFile(join(b.dati, 'repo', 'info', 'attributes'), ATTRIBUTI_CAMBIATI);
  await cambia();
  return { cambia, partiti: async () => (await Promise.all(segni.map(async (s) => ((await manca(s)) ? null : s.split('-').at(-1))))).filter(Boolean) };
}

async function preparato(opzioni) {
  const b = await banco(opzioni);
  await b.metti('a.txt', 'uno\r\n');
  await b.metti('b.md', 'bi\r\n');
  await b.metti('c.crlf', 'ci\r\n');
  await b.scrive(1, 'altro.txt', 'x');
  return b;
}

test('FIL-01 archivio cambiato da fuori: né la foto, né l\'anteprima, né l\'annullo, né Rifai fanno partire un filtro', async () => {
  const b = await preparato();
  try {
    const { cambia, partiti } = await conFiltri(b);
    await b.scrive(2, 'a.txt', 'due\r\n');
    await cambia();
    await b.scrive(3, 'b.md', 'bi bi\r\n');
    await b.scrive(3, 'c.crlf', 'ci ci\r\n');
    assert.deepEqual(await partiti(), [], 'le foto');
    await cambia();
    assert.equal((await b.anteprima(2)).ripristina.length, 3);
    await cambia();
    const r = await b.annulla(2);
    assert.deepEqual(r.ripristinati.sort(), ['a.txt', 'b.md', 'c.crlf']);
    assert.deepEqual([await b.leggi('a.txt'), await b.leggi('b.md'), await b.leggi('c.crlf')], ['uno\r\n', 'bi\r\n', 'ci\r\n'], 'byte per byte');
    await cambia();
    assert.equal((await b.rifai()).rifatti.length, 3);
    assert.deepEqual([await b.leggi('a.txt'), await b.leggi('b.md'), await b.leggi('c.crlf')], ['due\r\n', 'bi bi\r\n', 'ci ci\r\n']);
    assert.deepEqual(await partiti(), []);
    assert.equal(await readFile(join(b.dati, 'repo', 'info', 'attributes'), 'utf8'), '* -text -filter -ident -working-tree-encoding\n', 'gli attributi sono tornati i nostri');
  } finally { await b.via(); }
});

test('FIL-02 gli attributi cambiano ancora un istante prima di git: i filtri nominati sono spenti lo stesso', async () => {
  const b = await preparato({ passante: true });
  try {
    const { cambia, partiti } = await conFiltri(b);
    b.quando.git = async ({ argomenti }) => { if (argomenti.includes('add') || argomenti.includes('restore')) await cambia(); };
    await b.scrive(2, 'a.txt', 'due\r\n');
    await b.scrive(2, 'b.md', 'bi bi\r\n');
    const r = await b.annulla(2);
    assert.deepEqual(r.ripristinati.sort(), ['a.txt', 'b.md']);
    assert.deepEqual([await b.leggi('a.txt'), await b.leggi('b.md')], ['uno\r\n', 'bi\r\n']);
    assert.deepEqual(await partiti(), []);
  } finally { await b.via(); }
});

test('FIL-03 un filtro che non si può spegnere (un «=» nel nome), o una configurazione che non si legge: niente foto, niente programma', async () => {
  const b = await preparato();
  try {
    const { partiti } = await conFiltri(b);
    await appendFile(join(b.dati, 'repo', 'config'), '[filter "a=b"]\n\tclean = cat\n');
    assert.equal((await b.scrive(2, 'a.txt', 'due\r\n')).fatto, false);
    assert.equal((await b.anteprima(2)).ok, false);
    await writeFile(join(b.dati, 'repo', 'config'), '[filter "uno"\n');
    assert.equal((await b.scrive(3, 'a.txt', 'tre\r\n')).fatto, false);
    assert.deepEqual(await partiti(), []);
    assert.equal(await b.leggi('a.txt'), 'tre\r\n', 'la scrittura di TALOS non si ferma');
  } finally { await b.via(); }
});

test('FIL-04 un progetto con Git LFS: il contenuto si salva e torna com\'è sul disco', async () => {
  const b = await banco();
  try {
    await b.metti('.gitattributes', '*.bin filter=lfs diff=lfs merge=lfs -text\n');
    await b.metti('grande.bin', 'contenuto vero\r\n');
    await b.scrive(1, 'grande.bin', 'altro\n');
    assert.deepEqual((await b.annulla(1)).ripristinati, ['grande.bin']);
    assert.equal(await b.leggi('grande.bin'), 'contenuto vero\r\n');
  } finally { await b.via(); }
});
