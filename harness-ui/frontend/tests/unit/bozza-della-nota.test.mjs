/*
 * Riga 63 (a): la bozza della nota nuova sopravvive alla ricarica. Si salva con un ritardo mentre si scrive, subito quando la pagina se ne va,
 * torna alla riapertura e si cancella al salvataggio. Chiave sua, mai quella delle bozze della chat.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { CHIAVE_BOZZA_NOTA, bozzaDelloSchermo, cancellaBozzaNota, creaSalvataggioBozza, leggiBozzaNota, scriviBozzaNota } from '../../src/components/bozza-della-nota.js';
import { CHIAVE_BOZZE_SALVATE } from '../../src/components/bozze-salvate.js';

function spazio() {
  const m = new Map();
  return { m, getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) };
}
function orologio() {
  let n = 0; const attese = new Map();
  return { setTimeout: (f) => { n += 1; attese.set(n, f); return n; }, clearTimeout: (id) => attese.delete(id), scorri: () => { const f = [...attese.values()]; attese.clear(); f.forEach((x) => x()); }, quante: () => attese.size };
}

test('BOZZA-NOTA-01 si salva col ritardo, torna alla riapertura, si cancella al salvataggio', () => {
  const s = spazio(); const o = orologio();
  const b = creaSalvataggioBozza({ storage: s, orologio: o });
  b.cambia({ titolo: 'Bozza riga 63', contenuto: 'testo' });
  assert.equal(s.getItem(CHIAVE_BOZZA_NOTA), null, 'non a ogni tasto');
  b.cambia({ titolo: 'Bozza riga 63 titolo', contenuto: 'testo' });
  assert.equal(o.quante(), 1, 'un ritardo solo');
  o.scorri();
  assert.deepEqual(leggiBozzaNota(s), { titolo: 'Bozza riga 63 titolo', contenuto: 'testo' });
  const dopo = creaSalvataggioBozza({ storage: s, orologio: orologio() });
  assert.deepEqual(dopo.leggi(), { titolo: 'Bozza riga 63 titolo', contenuto: 'testo' }, 'dopo la ricarica torna');
  dopo.cancella();
  assert.equal(s.getItem(CHIAVE_BOZZA_NOTA), null);
  assert.equal(dopo.leggi(), null);
});

test('BOZZA-NOTA-02 la pagina che se ne va scrive subito; cancellare toglie anche quella in attesa', () => {
  const s = spazio(); const o = orologio();
  const finestra = new EventTarget();
  const b = creaSalvataggioBozza({ storage: s, orologio: o, finestra });
  b.cambia({ titolo: 'ultima parola', contenuto: '' });
  finestra.dispatchEvent(new Event('pagehide'));
  assert.deepEqual(leggiBozzaNota(s), { titolo: 'ultima parola', contenuto: '' });
  b.cambia({ titolo: 'ancora', contenuto: '' });
  b.cancella();
  o.scorri();
  assert.equal(s.getItem(CHIAVE_BOZZA_NOTA), null, 'la scrittura in attesa non la rimette');
  finestra.dispatchEvent(new Event('pagehide'));
  assert.equal(s.getItem(CHIAVE_BOZZA_NOTA), null, 'e nemmeno la pagina che se ne va');
});

test('BOZZA-NOTA-03 forma controllata: vuota, rotta, altra versione o spazio pieno non rompono niente; chiave sua', () => {
  const s = spazio();
  assert.equal(scriviBozzaNota(s, { titolo: '  ', contenuto: '' }), true);
  assert.equal(s.getItem(CHIAVE_BOZZA_NOTA), null, 'una bozza vuota non si tiene');
  s.setItem(CHIAVE_BOZZA_NOTA, '{rotta');
  assert.equal(leggiBozzaNota(s), null);
  s.setItem(CHIAVE_BOZZA_NOTA, JSON.stringify({ version: 9, valori: { titolo: 'x' } }));
  assert.equal(leggiBozzaNota(s), null);
  s.setItem(CHIAVE_BOZZA_NOTA, JSON.stringify({ version: 1, valori: { titolo: 'x', altro: { male: 1 }, lista: ['a'] } }));
  assert.deepEqual(leggiBozzaNota(s), { titolo: 'x' }, 'solo testi');
  const pieno = { ...spazio(), setItem: () => { throw new Error('QuotaExceededError'); } };
  assert.equal(scriviBozzaNota(pieno, { titolo: 'x' }), false);
  assert.equal(leggiBozzaNota(null), null);
  assert.equal(cancellaBozzaNota(null), false);
  assert.notEqual(CHIAVE_BOZZA_NOTA, CHIAVE_BOZZE_SALVATE, 'le bozze della chat si riscrivono intere: due scrittori si cancellerebbero');
});

test('BOZZA-NOTA-04 la nota è collegata: rimessa all\'apertura, salvata mentre si scrive, cancellata alla chiusura senza tenerla', () => {
  const src = readFileSync(new URL('../../src/components/sezioni-adattatori.js', import.meta.url), 'utf8');
  assert.match(src, /bozzaSalvata\?\.leggi\(\)/u);
  assert.match(src, /if \(mod\.modo === 'crea'\) bozzaSalvata\?\.cambia\(mod\.valori\)/u);
  assert.match(src, /if \(!tieniBozza\) bozzaSalvata\?\.cancella\(\)/u);
  assert.match(src, /const bozzaSalvata = bozzaDelloSchermo\(m, schema\.chiave, opzioni\.storage, doc\)/u);
  const magazzino = {}; const spazio = new Map();
  const storage = { getItem: (k) => spazio.get(k) ?? null, setItem: (k, v) => spazio.set(k, v), removeItem: (k) => spazio.delete(k) };
  assert.equal(bozzaDelloSchermo(magazzino, 'attivita', storage, null), null, 'solo le Note hanno la bozza salvata');
  const prima = bozzaDelloSchermo(magazzino, 'note', storage, null);
  assert.ok(prima && typeof prima.cambia === 'function');
  assert.equal(bozzaDelloSchermo(magazzino, 'note', storage, null), prima, 'una per schermo, mai rifatta a ogni ridisegno');
});
