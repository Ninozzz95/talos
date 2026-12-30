/*
 * 22/12/2026, cura 0.2.10 — la shell del modello può scrivere nella vista `$TALOS_ALLEGATI`. Un collegamento a una cartella messo lì (o al
 * posto della vista) si stacca, mai si attraversa: la cartella puntata è della persona. Le giunzioni qui puntano solo a cartelle finte.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { chmodSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { costruisciVista, togliVista } from '../src/vista-allegati.mjs';
import { rimuoviCartellaDiProva } from './aiuto/rimuovi-cartella-di-prova.mjs';

const S = 'chat-1';
const scrivibile = (percorso) => (statSync(percorso).mode & 0o200) !== 0;

function banco(t) {
  const radice = realpathSync.native(mkdtempSync(join(tmpdir(), 'talos-vista-coll-')));
  const archivio = join(radice, 'allegati');
  const viste = join(radice, 'viste-allegati');
  const persona = join(radice, 'della-persona');
  for (const d of [archivio, viste, join(persona, 'sotto')]) mkdirSync(d, { recursive: true });
  writeFileSync(join(persona, 'tesi.txt'), 'la mia tesi\n');
  writeFileSync(join(persona, 'sotto', 'foto.txt'), 'una foto\n');
  chmodSync(join(persona, 'tesi.txt'), 0o444);
  const originale = join(archivio, 'nota.txt');
  writeFileSync(originale, 'nota\n');
  t.after(() => {
    for (const f of [join(persona, 'tesi.txt'), originale]) if (existsSync(f)) chmodSync(f, 0o666);
    rimuoviCartellaDiProva(radice);
  });
  const allegati = [{ allegatoId: 'a1', nome: 'nota.txt', percorso: originale, sha256: createHash('sha256').update('nota\n').digest('hex') }];
  return {
    viste, persona, originale, vista: join(viste, S),
    costruisci: () => costruisciVista({ radiceViste: viste, sessionId: S, allegati }),
    togli: () => togliVista({ radiceViste: viste, sessionId: S }),
    collega: (dove) => symlinkSync(persona, dove, 'junction'),
    personaIntatta: () => {
      assert.deepEqual(readdirSync(persona).sort(), ['sotto', 'tesi.txt'], 'niente in più e niente in meno');
      assert.equal(readFileSync(join(persona, 'tesi.txt'), 'utf8'), 'la mia tesi\n');
      assert.equal(readFileSync(join(persona, 'sotto', 'foto.txt'), 'utf8'), 'una foto\n');
      assert.equal(scrivibile(join(persona, 'tesi.txt')), false, 'nemmeno gli attributi cambiano');
      assert.equal(scrivibile(join(persona, 'sotto', 'foto.txt')), true);
    },
  };
}
const vistaGiusta = (b, r) => {
  assert.deepEqual(r.voci.map((v) => v.nome), ['nota.txt']);
  assert.equal(lstatSync(b.vista).isSymbolicLink(), false);
  assert.deepEqual(readdirSync(b.vista), ['nota.txt']);
  assert.equal(readFileSync(join(b.vista, 'nota.txt'), 'utf8'), 'nota\n');
};

test('VISTA-COLL-01 un collegamento DENTRO la vista: ricostruendo e togliendo si stacca, la cartella della persona resta', async (t) => {
  const b = banco(t);
  await b.costruisci();
  b.collega(join(b.vista, 'documenti'));
  vistaGiusta(b, await b.costruisci());
  b.personaIntatta();
  b.collega(join(b.vista, 'documenti'));
  await b.togli();
  assert.equal(existsSync(b.vista), false);
  b.personaIntatta();
});

test('VISTA-COLL-02 un collegamento più in dentro, in una sottocartella vera: lo stesso', async (t) => {
  const b = banco(t);
  const semina = () => { mkdirSync(join(b.vista, 'cart')); b.collega(join(b.vista, 'cart', 'documenti')); };
  await b.costruisci();
  semina();
  vistaGiusta(b, await b.costruisci());
  b.personaIntatta();
  semina();
  await b.togli();
  assert.equal(existsSync(b.vista), false);
  b.personaIntatta();
});

test('VISTA-COLL-03 la vista STESSA è un collegamento: si ricostruisce al suo posto, niente si scrive né si toglie dall\'altra parte', async (t) => {
  const b = banco(t);
  b.collega(b.vista);
  const r = await b.costruisci();
  b.personaIntatta();
  vistaGiusta(b, r);
});

test('VISTA-COLL-04 la vista stessa è un collegamento e la chat si cancella: va via il collegamento, non la cartella puntata', async (t) => {
  const b = banco(t);
  b.collega(b.vista);
  await b.togli();
  assert.equal(lstatSync(b.vista, { throwIfNoEntry: false }), undefined);
  b.personaIntatta();
});

test('VISTA-COLL-05 la prova di controllo: una vista normale se ne va per intero e il file dell\'archivio resta', async (t) => {
  const b = banco(t);
  vistaGiusta(b, await b.costruisci());
  await b.togli();
  assert.equal(existsSync(b.vista), false);
  assert.equal(readFileSync(b.originale, 'utf8'), 'nota\n');
  await b.togli(); // una vista che non c'è: niente da fare, nessun errore
  b.personaIntatta();
});
