import assert from 'node:assert/strict';
import { appendFile, chmod, mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import test from 'node:test';

import { banco, manca } from './aiuto/banco-annullo.mjs';

/*
 * 22/12/2026, cura 0.2.10 — altri programmi che la configurazione dell'archivio delle foto può nominare: i ganci (una cartella, o git 2.54+
 * direttamente nella configurazione) e `textconv`. Un altro programma che cambia `config` non deve far partire niente. Ogni programma finto
 * scrive solo un file vuoto (il segno) nella cartella di prova.
 */
const GANCI = ['post-index-change', 'reference-transaction', 'post-checkout'];

async function conSegni(b, nomi) {
  const segno = (n) => join(b.radice, `segno-${n}`).replaceAll('\\', '/');
  return { segno, partiti: async () => { const v = []; for (const n of nomi) if (!(await manca(segno(n)))) v.push(n); return v; } };
}

async function giroIntero(b) {
  await b.scrive(2, 'a.txt', 'due\n');
  await b.scrive(3, 'nato.txt', 'nato\n');
  assert.equal((await b.anteprima(2)).ripristina.length, 2);
  assert.deepEqual((await b.annulla(2)).ripristinati.sort(), ['a.txt', 'nato.txt']);
  assert.equal(await b.leggi('a.txt'), 'uno\n');
  assert.equal((await b.rifai()).rifatti.length, 2);
  assert.equal(await b.leggi('a.txt'), 'due\n');
}

async function preparato() {
  const b = await banco();
  await b.metti('a.txt', 'uno\n');
  await b.scrive(1, 'altro.txt', 'x');
  return b;
}

const mettiGanci = async (cartella, segno) => {
  await mkdir(cartella, { recursive: true });
  for (const n of GANCI) { await writeFile(join(cartella, n), `#!/bin/sh\n: > '${segno(n)}'\n`); await chmod(join(cartella, n), 0o755); }
};

for (const [nome, prepara] of [
  ['GAN-01 una cartella di ganci nominata dalla configurazione', async (b, segno) => {
    const ganci = join(b.radice, 'ganci');
    await mettiGanci(ganci, segno);
    await appendFile(join(b.dati, 'repo', 'config'), `[core]\n\thooksPath = "${ganci.replaceAll('\\', '/')}"\n`);
  }],
  ['GAN-02 i ganci messi nella cartella dell\'archivio', (b, segno) => mettiGanci(join(b.dati, 'repo', 'hooks'), segno)],
  ['GAN-03 i ganci scritti nella configurazione (git 2.54+)', (b, segno) => appendFile(join(b.dati, 'repo', 'config'),
    GANCI.map((n, i) => `[hook "g${i}"]\n\tevent = ${n}\n\tcommand = ": > '${segno(n)}'"\n`).join(''))],
]) {
  test(`${nome}: non ne parte nessuno`, async () => {
    const b = await preparato();
    try {
      const { segno, partiti } = await conSegni(b, GANCI);
      await prepara(b, segno);
      await giroIntero(b);
      assert.deepEqual(await partiti(), []);
    } finally { await b.via(); }
  });
}

test('GAN-04 il testo mostrato non passa da un textconv nominato dalla configurazione', async () => {
  const b = await preparato();
  try {
    const { segno, partiti } = await conSegni(b, ['textconv']);
    await appendFile(join(b.dati, 'repo', 'config'), `[diff "finto"]\n\ttextconv = ": > '${segno('textconv')}'; cat"\n`);
    await b.metti('.gitattributes', '*.txt diff=finto\n');
    await b.scrive(2, 'a.txt', 'due\n');
    const { diff } = await b.anteprima(2);
    assert.match(diff, /^-uno$/mu);
    assert.match(diff, /^\+due$/mu);
    assert.deepEqual(await partiti(), []);
  } finally { await b.via(); }
});
