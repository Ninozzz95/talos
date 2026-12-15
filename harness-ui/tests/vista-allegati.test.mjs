/*
 * Riga 8 del registro (PC 0.2.7), condizioni a e b del giudice (v3214): la vista `$TALOS_ALLEGATI` di una chat.
 * a) il collegamento fisso è il file dell archivio: chi toglie la sola lettura (`attrib -r`) e scrive con un suo script cambia l originale.
 *    Ogni ricostruzione rifà l impronta sha256: se non torna, «allegato cambiato» e niente vista su quel file.
 * b) i nomi originali si ripuliscono: niente `..`, separatori, `:`, nomi riservati (anche con estensione), punto o spazio in fondo, controllo.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { costruisciVista, nomeNellaVista, nomiDellaVista, togliVista } from '../src/vista-allegati.mjs';
import { rimuoviCartellaDiProva } from './aiuto/rimuovi-cartella-di-prova.mjs';

const sha = (b) => createHash('sha256').update(b).digest('hex');

function banco(t) {
  const radice = realpathSync.native(mkdtempSync(join(tmpdir(), 'talos-vista-')));
  t.after(() => rimuoviCartellaDiProva(radice));
  const archivio = join(radice, 'allegati');
  const viste = join(radice, 'viste-allegati');
  const allegato = (id, nome, contenuto) => {
    const dir = join(archivio, id, 'allegati');
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, nome), contenuto);
    return { allegatoId: id, nome, percorso: join(dir, nome), sha256: sha(Buffer.from(contenuto)) };
  };
  return { radice, archivio, viste, allegato };
}

test('VISTA-NOMI-b1: `..` e i separatori non escono dalla vista', () => {
  assert.equal(nomeNellaVista('..'), 'allegato');
  assert.equal(nomeNellaVista('../../segreto.txt'), '._._segreto.txt');
  assert.ok(!nomeNellaVista('../../segreto.txt').includes('..'));
  assert.ok(!/[\\/]/u.test(nomeNellaVista('a\\b/c.txt')));
  assert.equal(nomeNellaVista('a\\b/c.txt'), 'a_b_c.txt');
});

test('VISTA-NOMI-b2: i due punti (flussi NTFS `file:stream`) e i caratteri vietati da Windows diventano `_`', () => {
  assert.equal(nomeNellaVista('nota.txt:nascosto'), 'nota.txt_nascosto');
  assert.equal(nomeNellaVista('a<b>c"d|e?f*g.txt'), 'a_b_c_d_e_f_g.txt');
});

test('VISTA-NOMI-b3: i nomi riservati, anche con estensione o spazio prima del punto, prendono un `_` davanti', () => {
  for (const nome of ['CON', 'nul', 'Com1', 'LPT9', 'AUX.txt', 'nul .log', 'PRN.tar.gz', 'COM¹.bin', 'conin$']) {
    const pulito = nomeNellaVista(nome);
    assert.ok(pulito.startsWith('_'), `${nome} → ${pulito}`);
  }
  assert.equal(nomeNellaVista('console.txt'), 'console.txt', 'un nome che solo comincia così resta');
  assert.equal(nomeNellaVista('com10.txt'), 'com10.txt');
});

test('VISTA-NOMI-b4: punto o spazio in fondo si tolgono (Windows li toglierebbe in silenzio, e due nomi diventerebbero uno)', () => {
  assert.equal(nomeNellaVista('relazione. '), 'relazione');
  assert.equal(nomeNellaVista('dati...'), 'dati');
  assert.equal(nomeNellaVista(' spazio '), 'spazio');
});

test('VISTA-NOMI-b5: i caratteri di controllo (anche C1 e il ritorno a capo) spariscono', () => {
  assert.equal(nomeNellaVista('a\u0000b\nc\u001bd\u0085e.txt'), 'abcde.txt');
  assert.equal(nomeNellaVista('\u0007'), 'allegato');
});

test('VISTA-NOMI-06: doppioni (maiuscole comprese): il più recente tiene il nome, i precedenti «nome (2).ext»', () => {
  assert.deepEqual(nomiDellaVista([{ nome: 'Dati.csv' }, { nome: 'altro.txt' }, { nome: 'dati.csv' }]), ['Dati (2).csv', 'altro.txt', 'dati.csv']);
  assert.deepEqual(nomiDellaVista([{ nome: 'x' }, { nome: 'x' }, { nome: 'x' }]), ['x (3)', 'x (2)', 'x']);
});

test('VISTA-01: la vista contiene solo gli allegati dati, con collegamenti fissi in sola lettura e i nomi puliti', async (t) => {
  const b = banco(t);
  const a1 = b.allegato('a'.repeat(24), 'nota.txt', 'uno');
  const a2 = b.allegato('b'.repeat(24), 'CON.txt', 'due');
  b.allegato('c'.repeat(24), 'altra-chat.txt', 'tre');
  const v = await costruisciVista({ radiceViste: b.viste, sessionId: 's1', allegati: [a1, a2] });
  assert.deepEqual(readdirSync(v.cartella).sort(), ['_CON.txt', 'nota.txt']);
  const info = statSync(join(v.cartella, 'nota.txt'));
  assert.equal(info.ino, statSync(a1.percorso).ino, 'collegamento fisso, non una copia');
  if (process.platform === 'win32') assert.equal(info.mode & 0o200, 0, 'sola lettura');
  assert.deepEqual(v.cambiati, []);
  await togliVista({ radiceViste: b.viste, sessionId: 's1' });
  assert.equal(existsSync(v.cartella), false);
  assert.equal(readFileSync(a1.percorso, 'utf8'), 'uno', 'togliere la vista non tocca l archivio');
});

test('VISTA-a1: ROSSA del giudice — attrib -r e uno script node che scrive DENTRO la vista cambiano l originale; la ricostruzione lo vede, avvisa e lo toglie', async (t) => {
  const b = banco(t);
  const a1 = b.allegato('a'.repeat(24), 'conti.csv', 'giusto');
  const a2 = b.allegato('b'.repeat(24), 'resta.txt', 'intatto');
  const v = await costruisciVista({ radiceViste: b.viste, sessionId: 's1', allegati: [a1, a2] });
  const dentro = join(v.cartella, 'conti.csv');
  if (process.platform === 'win32') execFileSync('attrib', ['-r', dentro]);
  const script = join(b.radice, 'scrive.mjs');
  writeFileSync(script, "import { writeFileSync } from 'node:fs'; writeFileSync(process.argv[2], 'manomesso');\n");
  execFileSync(process.execPath, [script, dentro]);
  assert.equal(readFileSync(a1.percorso, 'utf8'), 'manomesso', 'il difetto c è: l originale è cambiato (il collegamento fisso È il file)');
  const dopo = await costruisciVista({ radiceViste: b.viste, sessionId: 's1', allegati: [a1, a2] });
  assert.deepEqual(dopo.cambiati, ['conti.csv'], 'avviso «allegato cambiato»');
  assert.deepEqual(readdirSync(dopo.cartella), ['resta.txt'], 'niente vista sul file cambiato');
  assert.deepEqual(dopo.voci.map((x) => x.nome), ['resta.txt']);
});

test('VISTA-a2: un allegato di prima della 0.2.7 senza impronta la riceve alla prima vista (e poi è controllata)', async (t) => {
  const b = banco(t);
  const { sha256: _, ...vecchio } = b.allegato('a'.repeat(24), 'v.txt', 'vecchio');
  const registrate = [];
  await costruisciVista({ radiceViste: b.viste, sessionId: 's1', allegati: [vecchio], registraImpronta: async (id, h) => { registrate.push([id, h]); } });
  assert.deepEqual(registrate, [['a'.repeat(24), sha(Buffer.from('vecchio'))]]);
});

test('VISTA-02: al contrario — un id di sessione con barre o punti non costruisce niente fuori dalla radice', async (t) => {
  const b = banco(t);
  const a1 = b.allegato('a'.repeat(24), 'n.txt', 'x');
  assert.equal(await costruisciVista({ radiceViste: b.viste, sessionId: '../fuori', allegati: [a1] }), null);
  assert.equal(await costruisciVista({ radiceViste: b.viste, sessionId: 'a\\b', allegati: [a1] }), null);
  assert.equal(await costruisciVista({ radiceViste: b.viste, sessionId: '..', allegati: [a1] }), null);
  assert.equal(await costruisciVista({ radiceViste: b.viste, sessionId: '.', allegati: [a1] }), null);
  assert.equal(existsSync(join(b.radice, 'fuori')), false);
});
