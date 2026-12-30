import assert from 'node:assert/strict';
import { mkdir, rename } from 'node:fs/promises';
import { join } from 'node:path';
import test from 'node:test';

import { esitoAnnullaPerIlDispositivo } from '../src/remoto/lista-bianca.mjs';
import { banco } from './aiuto/banco-annullo.mjs';

/*
 * 22/12/2026, cura 0.2.10 — un altro archivio git dentro il progetto (clonato lì, o un submodulo): la foto ne tiene solo il commit, mai i
 * file. Prima ciò che TALOS ci scriveva spariva in silenzio dall'anteprima. Adesso si dice, non si include e non si cancella.
 */
async function conArchivio({ separato = false } = {}) {
  const b = await banco();
  await b.metti('a.txt', 'a1\n');
  await b.metti('sub/x.txt', 'x1\n');
  await b.git('sub', 'init', '--quiet', ...(separato ? ['--separate-git-dir', join(b.radice, 'moduli-sub')] : []));
  await b.git('sub', 'add', 'x.txt');
  await b.git('sub', 'commit', '--quiet', '-m', 'uno');
  await b.scrive(1, 'altro.txt', 'x');
  return b;
}

for (const separato of [false, true]) {
  test(`ARC-01 TALOS scrive dentro ${separato ? 'un submodulo (`.git` è un file)' : 'un archivio annidato'}: si dice e non si tocca`, async () => {
    const b = await conArchivio({ separato });
    try {
      await b.scrive(2, 'sub/x.txt', 'x2\n');
      await b.scrive(2, 'sub/nuovo.txt', 'n\n');
      await b.scrive(2, 'a.txt', 'a2\n');
      assert.deepEqual(await b.resta(2), ['sub/nuovo.txt:altro-archivio', 'sub/x.txt:altro-archivio']);
      await b.scrive(3, 'altro.txt', 'y');
      assert.deepEqual(await b.resta(3), [], 'solo dal turno scelto in poi');
      const r = await b.annulla(2, ['sub/x.txt', 'sub/nuovo.txt']);
      assert.deepEqual([r.ripristinati.sort(), r.altroArchivio?.sort()], [['a.txt', 'altro.txt'], ['sub/nuovo.txt', 'sub/x.txt']]);
      assert.deepEqual(esitoAnnullaPerIlDispositivo(r).altroArchivio, r.altroArchivio, 'il telefono riceve lo stesso elenco');
      assert.deepEqual([await b.leggi('sub/x.txt'), await b.leggi('sub/nuovo.txt')], ['x2\n', 'n\n']);
    } finally { await b.via(); }
  });
}

test('ARC-02 un commit nuovo nell\'archivio annidato si dice, anche se `.gitmodules` chiede di ignorarlo, e non si include', async () => {
  const b = await conArchivio();
  try {
    await b.metti('.gitmodules', '[submodule "sub"]\n\tpath = sub\n\turl = ./sub\n\tignore = all\n');
    await b.scrive(2, null, async () => {
      await b.metti('sub/x.txt', 'x2\n');
      await b.git('sub', 'commit', '--quiet', '-am', 'due');
    });
    const testa = await b.git('sub', 'rev-parse', 'HEAD');
    assert.deepEqual(await b.resta(2), ['sub:altro-archivio']);
    const r = await b.annulla(2, ['sub']);
    assert.deepEqual([r.ripristinati, r.altroArchivio], [[], ['sub']]);
    assert.deepEqual([await b.git('sub', 'rev-parse', 'HEAD'), await b.leggi('sub/x.txt')], [testa, 'x2\n']);
  } finally { await b.via(); }
});

/* misurato con git 2.55: senza `.git` l'indice tiene ancora il collegamento all'archivio, e di `sub` non segna nessun cambiamento */
test('ARC-03 `.git` tolto dopo la foto: ciò che TALOS ha scritto in quella cartella si dice, e non si cancella', async () => {
  const b = await conArchivio();
  try {
    await b.scrive(2, null, () => rename(join(b.progetto, 'sub', '.git'), join(b.radice, 'git-di-sub')));
    await b.scrive(2, 'sub/x.txt', 'x2\n');
    await b.scrive(2, 'a.txt', 'a2\n');
    assert.deepEqual(await b.resta(2), ['sub/x.txt:altro-archivio']);
    assert.deepEqual((await b.annulla(2, ['sub/x.txt', 'sub'])).ripristinati, ['a.txt']);
    assert.equal(await b.leggi('sub/x.txt'), 'x2\n');
  } finally { await b.via(); }
});

test('ARC-04 un archivio annidato senza commit non toglie «Annulla» al progetto', async () => {
  const b = await banco();
  try {
    await b.metti('a.txt', 'a1\n');
    await mkdir(join(b.progetto, 'vuoto'));
    await b.git('vuoto', 'init', '--quiet');
    await b.metti('vuoto/y.txt', 'y1\n');
    assert.equal((await b.scrive(1, 'a.txt', 'a2\n')).fatto, true);
    await b.scrive(1, 'vuoto/y.txt', 'y2\n');
    assert.deepEqual(await b.resta(1), ['vuoto/y.txt:altro-archivio']);
    const r = await b.annulla(1, ['vuoto/y.txt']);
    assert.deepEqual([r.ripristinati, r.altroArchivio], [['a.txt'], ['vuoto/y.txt']]);
    assert.equal(await b.leggi('vuoto/y.txt'), 'y2\n');
    assert.deepEqual((await b.rifai()).rifatti, ['a.txt']);
    /* l'archivio se ne va: quei file sembrano nati dopo, ma nella foto non c'erano perché git non poteva leggerli */
    await rename(join(b.progetto, 'vuoto', '.git'), join(b.radice, 'git-di-vuoto'));
    assert.deepEqual(await b.resta(1), ['vuoto/y.txt:non-nella-foto']);
  } finally { await b.via(); }
});
