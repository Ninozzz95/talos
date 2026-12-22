/*
 * Galaxy V2, la scheda di passaggio segue il corpo sotto il puntatore (prova dal vivo 18/12, difetto 2): dopo un clic su un sole, Esc e «0» la
 * camera si sposta col puntatore fermo, e la scheda «Atlante» restava sul cielo vuoto. Contratto: dopo ogni fotogramma la vista ripesca il corpo
 * sotto l'ultimo posto del puntatore (Hermes `star-map.tsx:836-846` ripesca a ogni mossa); se non è più quello della scheda, la scheda va via.
 * Sbircia (Spazio) resta del fuoco e non si tocca. DOM finto: niente browser.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { passaDaTogliere } from '../../src/features/galaxy/vista.ts';

const stella = { k: 'stella', id: 'p:Atlante', x: 10, y: 10, r: 8 };
const pianeta = { k: 'pianeta', id: 'a1', x: 40, y: 40, r: 6 };

test('GALAXY-PASSA-01 la scheda resta solo se sotto il puntatore c\'è ancora il suo corpo', () => {
  assert.equal(passaDaTogliere('stella:p:Atlante', stella), false, 'stesso corpo: resta');
  assert.equal(passaDaTogliere('stella:p:Atlante', null), true, 'cielo vuoto sotto il puntatore: via');
  assert.equal(passaDaTogliere('stella:p:Atlante', pianeta), true, 'un altro corpo: via (la prossima mossa la riscrive)');
  assert.equal(passaDaTogliere('', null), true, 'nessuna scheda scritta: via');
});

test('GALAXY-PASSA-02 la vista ricorda il puntatore e controlla la scheda dopo ogni disegno, Sbircia esclusa', () => {
  const vista = readFileSync(new URL('../../src/features/galaxy/vista.ts', import.meta.url), 'utf8');
  assert.match(vista, /this\.puntatore = \[x, y\]/, 'pointermove ricorda il posto');
  assert.match(vista, /'pointerleave', \(\) => \{ this\.puntatore = null;/, 'uscito il puntatore, niente posto');
  assert.match(vista, /this\.otto\.dopoDisegno\(\); this\.scriviFuoco\(fuoco, nomeFuoco\); this\.seguiPassa\(\);/, 'dopo ogni fotogramma');
  assert.match(vista, /private seguiPassa\(\): void \{\s*if \(this\.S\.sbircia \|\| this\.passa\.hidden\) return;/, 'Sbircia e scheda chiusa non si toccano');
  assert.match(vista, /bersaglioIn\(this\.bersagli, p\[0\], p\[1\]\)/, 'il corpo ripescato dai bersagli dell\'ultimo disegno');
});
