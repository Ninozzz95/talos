/*
 * Galaxy V2, le barre a finestra stretta (prova dal vivo 18/12, difetto 5): a 900x600 (la vista è larga ~620 px) la barra di sopra andava su
 * quattro righe (fino a 213 px su 600) e quella di sotto su due, e la mappa restava di ~290 px. Contratto, nella vista stretta (@container,
 * fino a 760 px): titolo, ricerca, Mappa/Elenco, movimento e «Dove sono le 8» su una riga, i filtri su una seconda riga che scorre se non ci sta;
 * sotto una riga sola. Niente si toglie: le scritte dei bottoni diventano testo nascosto alla vista (resta ai lettori di schermo, mai
 * display:none) e restano nel suggerimento (title) del bottone. Il CSS e la vista si leggono come testo: niente browser.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const css = readFileSync(new URL('../../src/styles/galaxy.css', import.meta.url), 'utf8');
const vista = readFileSync(new URL('../../src/features/galaxy/vista.ts', import.meta.url), 'utf8');
const otto = readFileSync(new URL('../../src/features/galaxy/cielo8.ts', import.meta.url), 'utf8');
/** Il blocco @container della vista stretta, dalla graffa che lo apre a quella che lo chiude. */
function bloccoStretto() {
  const i = css.indexOf('@container (max-width:760px){'); if (i < 0) return '';
  let d = 0; for (let j = css.indexOf('{', i); j < css.length; j += 1) { if (css[j] === '{') d += 1; else if (css[j] === '}') { d -= 1; if (!d) return css.slice(i, j + 1); } }
  return '';
}
const regola = (blocco, sel) => (blocco.match(new RegExp(`(^|[}\\s])${sel.replace(/[.*+?^${}()|[\]\\>]/g, '\\$&')}\\{([^}]*)\\}`, 'm')) ?? [])[2] ?? '';

test('GALAXY-BARRE-01 la vista è un contenitore e ha il suo blocco stretto', () => {
  assert.match(css, /\.gx-vista\{container-type:inline-size\}/);
  assert.ok(bloccoStretto(), 'manca @container (max-width:760px)');
});

test('GALAXY-BARRE-02 nel blocco stretto i filtri vanno su una riga loro che scorre, e la ricerca si stringe', () => {
  const b = bloccoStretto(); const f = regola(b, '.gx-filtri');
  assert.match(f, /order:2/); assert.match(f, /flex:1 1 100%/); assert.match(f, /flex-wrap:nowrap/); assert.match(f, /overflow-x:auto/);
  assert.match(regola(b, '.gx-cerca'), /width:auto/); assert.match(regola(b, '.gx-c8'), /flex-basis:auto/);
});

test('GALAXY-BARRE-03 le scritte dei bottoni si nascondono alla vista ma non si tolgono, e restano nel suggerimento', () => {
  const b = bloccoStretto();
  assert.doesNotMatch(b, /display:none/, 'niente si toglie');
  for (const sel of ['.gx-scambio button>span', '.gx-su>.gx-tondo>span', '.gx-giu>.gx-tondo>span', '.gx-indietro>.gx-tondo>span', '.gx-indietro>label', '.gx-c8>span']) {
    assert.ok(b.includes(sel), `${sel} nel testo nascosto alla vista`);
  }
  assert.match(b, /clip:rect\(0 0 0 0\)/);
  assert.match(vista, /'data-gx': k, title: testo,/, 'i bottoni tondi della barra di sotto hanno il suggerimento');
  assert.match(vista, /'data-gx': `v-\$\{v\}`, title: this\.T\(v === 'mappa' \? 'map' : 'list'\)/, 'Mappa ed Elenco hanno il suggerimento');
  assert.match(vista, /'data-gx': 'replay', title: this\.T\(this\.S\.replay \? 'pause' : 'replay'\)/, 'Riproduci ha il suggerimento');
  assert.match(otto, /'data-gx': 'otto', title: this\.T\('whatFor'\)/, 'la frase «A cosa serve» resta nel suggerimento di «Dove sono le 8»');
});

/* Prova dal vivo del giro 2 (18/12): costruito, a 900x600 la barra di sotto andava ancora su due righe (il «⋯» sotto): il blocco stretto stava
   PRIMA delle regole di base di .gx-cursore, .gx-quando e .gx-livello, che a pari specificità vincevano (cursore a 150 px invece di 96). */
test('GALAXY-BARRE-04 il blocco stretto viene dopo le regole di base che cambia, così vince a pari specificità', () => {
  const i = css.indexOf('@container (max-width:760px){');
  for (const sel of ['.gx-cursore{', '.gx-quando{', '.gx-livello{', '.gx-tondo{', '.gx-filtri{', '.gx-cerca{', '.gx-scambio button{', '.gx-c8{']) {
    const base = css.indexOf(`\n${sel}`); assert.ok(base >= 0, `${sel} di base`);
    assert.ok(base < i, `${sel} di base (car. ${base}) deve stare prima del blocco stretto (car. ${i})`);
  }
});
