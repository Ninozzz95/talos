/*
 * Galaxy V2, L10-C (prova dal vivo del 13/12): la pagina ha `style-src 'self' 'nonce-…'` senza 'unsafe-inline', quindi un attributo
 * `style="…"` messo con setAttribute viene RIFIUTATO dal browser (errore in console a ogni disegno della barra «Guarda indietro», e il
 * `--k` iniziale perso). Le proprietà messe dal CSSOM (`element.style.setProperty`) invece passano: `el` deve usare quella strada.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { el, ico, segnoEl } from '../../src/features/galaxy/dom.ts';
import { STATI } from '../../src/features/galaxy/stati.ts';

const finto = () => {
  const fatti = { attr: [], prop: [] };
  const doc = {
    createElement: (tag) => ({
      tag, figli: [], style: { setProperty: (k, v) => fatti.prop.push([k, v]) },
      setAttribute: (k, v) => fatti.attr.push([k, v]), addEventListener() {}, append(f) { this.figli.push(f); },
    }),
    createTextNode: (t) => ({ t }),
  };
  return { doc, fatti };
};

test('GALAXY-L10C-CSP01 `style` passa dal CSSOM, mai come attributo (CSP senza unsafe-inline)', () => {
  const { doc, fatti } = finto();
  el(doc, 'div', { class: 'gx-indietro', style: '--k:0.5; opacity: .8 ;; background:url(data:image/png;base64,AA)' });
  assert.deepEqual(fatti.attr.filter(([k]) => k === 'style'), [], 'nessun attributo style');
  assert.deepEqual(fatti.prop, [['--k', '0.5'], ['opacity', '.8'], ['background', 'url(data:image/png;base64,AA)']]);
  assert.deepEqual(fatti.attr, [['class', 'gx-indietro']]);
});

/* L10-D: CSP02 guardava 5 file col solo `setAttribute('style'`, e non vedeva il generico `e.setAttribute(k, …)` con k = 'style' (il mutante
 * dom-base.ts, che toglie la strada del CSSOM, restava vivo). Ora: TUTTI i file della cartella; ogni setAttribute col nome non scritto è in
 * un elenco chiuso (i tre di dom.ts) e quei tre si provano col comportamento, su un documento finto che registra ogni attributo. */
const CARTELLA = new URL('../../src/features/galaxy/', import.meta.url);
const fileGalaxy = () => readdirSync(fileURLToPath(CARTELLA)).filter((f) => f.endsWith('.ts')).sort();
const leggiG = (f) => readFileSync(fileURLToPath(new URL(f, CARTELLA)), 'utf8');
/** Il documento finto delle tre porte di dom.ts: elementi HTML e SVG, ogni setAttribute (anche NS) registrato col suo nome. */
const registra = () => {
  const attr = [];
  const nodo = (tag) => ({ tag, figli: [], style: { setProperty() {} }, setAttribute: (k, v) => attr.push([tag, k, v]), setAttributeNS: (_ns, k, v) => attr.push([tag, k, v]),
    addEventListener() {}, append(...f) { this.figli.push(...f); } });
  return { attr, doc: { createElement: nodo, createElementNS: (_ns, tag) => nodo(tag), createTextNode: (t) => ({ t }) } };
};

test('GALAXY-L10C-CSP02 nessun file della Galaxy scrive un attributo style, nemmeno col nome in una variabile (tutti i file, e le porte di dom.ts provate)', () => {
  const files = fileGalaxy();
  assert.ok(files.length >= 23, `tutti i file della cartella (${files.length})`);
  const variabili = [];
  for (const f of files) {
    const src = leggiG(f);
    assert.doesNotMatch(src, /setAttribute(?:NS)?\(\s*(?:[^,()]*,\s*)?['"`]style['"`]/u, `${f}: attributo style scritto`);
    assert.doesNotMatch(src, /cssText|\.innerHTML\s*=|insertAdjacentHTML|outerHTML\s*=|\bstyle=\\?["'`]/u, `${f}: stile in linea per un'altra strada`);
    for (const m of src.matchAll(/\b(\w+)\.setAttribute(NS)?\(\s*(?!['"`])([^,)]*)/gu)) variabili.push(`${f}:${m[1]}.setAttribute${m[2] ?? ''}(${m[3].trim()}`);
  }
  assert.deepEqual(variabili, ['dom.ts:e.setAttribute(k', 'dom.ts:p.setAttribute(k', 'dom.ts:p.setAttribute(k'],
    'un setAttribute col nome in una variabile fuori da el/ico/segnoEl: va provato qui col comportamento (CSP senza unsafe-inline)');
  /* el: ogni sorta di proprietà, con lo stile in mezzo */
  const r = registra();
  el(r.doc, 'div', { class: 'a', id: 'b', 'data-gx': 'c', 'aria-label': 'd', hidden: true, tabindex: 0, style: '--k:1; opacity:.5', title: 'e', onclick: () => {} }, 'testo');
  assert.deepEqual(r.attr.map(([, k]) => k), ['class', 'id', 'data-gx', 'aria-label', 'hidden', 'tabindex', 'title']);
  /* ico: ogni icona del bozzetto (i nomi letti da ICONE) e una che non c'è */
  const dom = leggiG('dom.ts'); const icone = [...dom.slice(dom.indexOf('const ICONE'), dom.indexOf('});', dom.indexOf('const ICONE'))).matchAll(/^\s+(\w+): \[\[/gmu)].map((m) => m[1]);
  assert.ok(icone.length >= 10, `icone lette: ${icone.length}`);
  /* segnoEl: ogni stato (e uno sconosciuto, che cade sulla spunta) */
  for (const fai of [...icone, 'nessuna'].map((n) => (d) => ico(d, n)).concat([...Object.keys(STATI), 'sconosciuto'].map((st) => (d) => segnoEl(d, st, 16)))) {
    const q = registra(); fai(q.doc);
    assert.ok(q.attr.length > 0); assert.deepEqual(q.attr.filter(([, k]) => String(k).toLowerCase() === 'style'), []);
  }
});

test('GALAXY-L10D-CSP03 una dichiarazione senza nome (`:x`) non diventa una proprietà vuota', () => {
  const { doc, fatti } = finto();
  el(doc, 'div', { style: ':x; --k:1' });
  assert.deepEqual(fatti.prop, [['--k', '1']]);
});
