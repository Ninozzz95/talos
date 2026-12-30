import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { chmod } from 'node:fs/promises';
import { join } from 'node:path';
import test from 'node:test';

import { esitoAnnullaPerIlDispositivo } from '../src/remoto/lista-bianca.mjs';
import { banco, gitVero, manca } from './aiuto/banco-annullo.mjs';

/*
 * 22/12/2026, cura 0.2.10 — un file che un altro programma tiene aperto senza condividerlo (Excel, un database). git non lo legge e `add -A`
 * esce con 1: prima un solo file così toglieva «Annulla» a tutti gli altri. `blocca(b, nomi, dal)`: dalla `add` numero `dal` in poi i nomi
 * restano davvero fuori dall'indice, e git esce con 1.
 */
function blocca(b, nomi, dal = 1) {
  let n = 0;
  b.quando.git = async (r) => {
    if (!r.argomenti.includes('add')) return null;
    n += 1;
    if (n < dal) return null;
    const esito = await gitVero({ ...r, argomenti: [...r.argomenti, '--', '.', ...nomi.map((x) => `:(exclude)${x}`)] });
    return { ...esito, codice: esito.codice || 1 };
  };
}
const libera = (b) => { b.quando.git = null; };

async function preparato(opzioni = {}) {
  const b = await banco({ passante: true, ...opzioni });
  await b.metti('a.txt', 'a1\n');
  await b.metti('b.txt', 'b1\n');
  await b.scrive(1, 'altro.txt', 'x');
  return b;
}

test('BLO-01 bloccato alla foto del turno: la foto c\'è, quel file si dice «non nella foto» e gli altri tornano', async () => {
  const b = await preparato();
  try {
    await b.metti('a.txt', 'della persona\n');
    blocca(b, ['a.txt']);
    assert.equal((await b.scrive(2, 'b.txt', 'b2\n')).fatto, true);
    assert.deepEqual((await b.punto(2)).illeggibili, ['a.txt']);
    libera(b);
    await b.scrive(2, 'a.txt', 'a2\n');
    assert.deepEqual(await b.resta(2), ['a.txt:non-nella-foto']);
    const r = await b.annulla(2, ['a.txt']);
    assert.deepEqual([r.ripristinati, r.senzaCopia], [['b.txt'], ['a.txt']]);
    assert.equal(await b.leggi('a.txt'), 'a2\n', 'la copia di prima è più vecchia del lavoro della persona: non si rimette');
  } finally { await b.via(); }
});

test('BLO-02 lo stesso con la foto presa in anticipo', async () => {
  const b = await preparato();
  try {
    await b.metti('a.txt', 'della persona\n');
    blocca(b, ['a.txt']);
    await b.punti.anticipa({ sessionId: 's1', turno: 2, progetto: b.progetto }).pronta;
    libera(b);
    assert.equal((await b.scrive(2, 'b.txt', 'b2\n')).fatto, true);
    assert.deepEqual((await b.punto(2)).illeggibili, ['a.txt']);
  } finally { await b.via(); }
});

test('BLO-03 bloccato adesso: mai toccato né includibile; chiuso il programma si annulla, e «Rifai» rifà tutti e due', async () => {
  const b = await preparato();
  try {
    await b.scrive(2, 'a.txt', 'a2\n');
    await b.scrive(2, 'b.txt', 'b2\n');
    blocca(b, ['a.txt']);
    const piano = await b.anteprima(2);
    assert.deepEqual([piano.ripristina.map((x) => x.percorso), piano.salta], [['b.txt'], [{ stato: 'M', percorso: 'a.txt', motivo: 'bloccato' }]]);
    const r = await b.annulla(2, ['a.txt']);
    assert.deepEqual([r.ripristinati, r.bloccati, r.saltati], [['b.txt'], ['a.txt'], ['a.txt']]);
    assert.deepEqual(esitoAnnullaPerIlDispositivo(r).bloccati, ['a.txt'], 'il telefono riceve lo stesso elenco');
    assert.equal(await b.leggi('a.txt'), 'a2\n');
    libera(b);
    assert.deepEqual((await b.annulla(2)).ripristinati, ['a.txt']);
    assert.deepEqual([await b.leggi('a.txt'), await b.leggi('b.txt')], ['a1\n', 'b1\n']);
    assert.deepEqual((await b.rifai()).rifatti.sort(), ['a.txt', 'b.txt']);
    assert.deepEqual([await b.leggi('a.txt'), await b.leggi('b.txt')], ['a2\n', 'b2\n']);
    assert.equal((await b.rifai()).motivo, 'gia-rifatto');
  } finally { await b.via(); }
});

test('BLO-04 bloccato fra il piano e la foto di sicurezza: fuori dai bersagli e dal punto, e detto', async () => {
  const b = await preparato();
  try {
    await b.scrive(2, 'a.txt', 'a2\n');
    await b.scrive(2, 'b.txt', 'b2\n');
    await b.scrive(2, 'nato.txt', 'nato\n');
    blocca(b, ['a.txt', 'nato.txt'], 2); // la prima `add` è quella del piano
    const r = await b.annulla(2);
    assert.deepEqual([r.ripristinati, r.bloccati?.sort(), r.saltati.sort()], [['b.txt'], ['a.txt', 'nato.txt'], ['a.txt', 'nato.txt']]);
    assert.deepEqual([await b.leggi('a.txt'), await b.leggi('nato.txt')], ['a2\n', 'nato\n'], 'nessuna copia di com\'è adesso: non si tocca');
    libera(b);
    assert.deepEqual((await b.rifai()).rifatti, ['b.txt']);
  } finally { await b.via(); }
});

test('BLO-05 un errore che non si capisce resta «niente foto»: codice 128, codice 1 senza nomi, più di cento nomi', async () => {
  const b = await preparato();
  try {
    await b.metti('a.txt', 'cambiato\n');
    const esito = (codice, stdout = '') => ({ codice, stdout: Buffer.from(stdout), stderr: '' });
    let turno = 2;
    for (const [codice, nomi] of [[128, 'a.txt\0'], [-1, 'a.txt\0'], [1, ''], [1, Array.from({ length: 101 }, (_, i) => `f${i}\0`).join('')]]) {
      b.quando.git = (r) => (r.argomenti.includes('add') ? esito(codice) : r.argomenti.includes('--others') ? esito(0, nomi) : null);
      assert.deepEqual(await b.scrive(turno, 'b.txt', `b${turno}\n`), { fatto: false, motivo: 'git' }, `${codice}, ${nomi.length}`);
      assert.equal((await b.punto(turno)).commit, null);
      turno += 1;
    }
  } finally { await b.via(); }
});

test('BLO-06 a orologio fermo due annulli hanno la stessa chiave: «Rifai» finisce e rifà tutti e due', async () => {
  const b = await preparato({ fermo: true });
  try {
    await b.scrive(2, 'a.txt', 'a2\n');
    await b.scrive(2, 'b.txt', 'b2\n');
    blocca(b, ['a.txt']);
    await b.annulla(2);
    libera(b);
    await b.annulla(2);
    assert.deepEqual((await b.rifai()).rifatti.sort(), ['a.txt', 'b.txt']);
    assert.deepEqual([await b.leggi('a.txt'), await b.leggi('b.txt')], ['a2\n', 'b2\n']);
  } finally { await b.via(); }
});

/** Un altro programma che tiene davvero chiuso il file: su Windows un processo che lo apre senza condividerlo, altrove i permessi. */
async function chiudiDavvero(file) {
  if (process.platform !== 'win32') { await chmod(file, 0o000); return () => chmod(file, 0o644); }
  const codice = "$f=[IO.File]::Open($env:TALOS_PROVA_FILE,'Open','Read','None'); [Console]::Out.WriteLine('pronto'); [void][Console]::In.ReadLine(); $f.Close()";
  const figlio = spawn('powershell', ['-NoProfile', '-NonInteractive', '-Command', codice], { env: { ...process.env, TALOS_PROVA_FILE: file }, windowsHide: true, stdio: ['pipe', 'pipe', 'inherit'] });
  await Promise.race([once(figlio.stdout, 'data'), once(figlio, 'exit').then(() => { throw new Error('the locking process ended'); })]);
  return async () => { const uscito = once(figlio, 'exit'); figlio.stdin.end('\n'); await uscito; };
}

test('BLO-07 un file bloccato davvero, col git vero: la foto si fa, l\'annullo lascia lui e rimette gli altri', { skip: process.getuid?.() === 0 && 'root legge tutto' }, async () => {
  const b = await banco();
  try {
    await b.metti('a.txt', 'a1\n');
    await b.metti('chiuso.dat', 'x');
    const apri = await chiudiDavvero(join(b.progetto, 'chiuso.dat'));
    try {
      assert.equal((await b.scrive(1, 'b.txt', 'b1\n')).fatto, true);
      assert.deepEqual((await b.punto(1)).illeggibili, ['chiuso.dat']);
    } finally { await apri(); }
    await b.scrive(2, 'a.txt', 'a2\n');
    await b.scrive(2, 'nato.txt', 'nato\n');
    const riapri = await chiudiDavvero(join(b.progetto, 'a.txt'));
    try {
      const r = await b.annulla(2, ['a.txt']);
      assert.deepEqual([r.ripristinati, r.bloccati], [['nato.txt'], ['a.txt']]);
    } finally { await riapri(); }
    assert.deepEqual([await b.leggi('a.txt'), await manca(join(b.progetto, 'nato.txt'))], ['a2\n', true]);
    assert.deepEqual((await b.annulla(2)).ripristinati, ['a.txt']);
    assert.deepEqual((await b.rifai()).rifatti.sort(), ['a.txt', 'nato.txt']);
  } finally { await b.via(); }
});
