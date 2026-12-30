/*
 * 20/12/2026, fast startup: the addresses of the server's own modules, answered from one reading of their folder while the server starts
 * (`src/risolutore-di-avvio.mjs`). What has to stay true: the same modules, the same instances, the same errors as plain Node.
 */
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';
import test from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

import { creaRisolutore, rispondiPerNode } from '../src/risolutore-di-avvio.mjs';
import { cartellaDiProva } from './aiuto/cartelle-di-prova.mjs';

const SRC = resolve('/una cartella/src'); const CHI = pathToFileURL(join(SRC, 'a.mjs')).href;
const contesto = (altro = {}) => ({ parentURL: CHI, conditions: ['node', 'import'], importAttributes: {}, ...altro });
const DA_NODE = { url: 'node' };
/** A disk with `b.mjs`, a link `legame.mjs` and a folder `dir.mjs`; it counts the readings. */
function disco({ vera = (dir) => dir.replace(/[\\/]$/u, ''), elenca } = {}) {
  const lette = []; const voce = (name, file) => ({ name, isFile: () => file });
  return { lette, risolvi: creaRisolutore({ vera, elenca: elenca ?? ((dir) => { lette.push(dir); return [voce('b.mjs', true), voce('b.js', true), voce('b.json', true), voce('c.mjs', true), voce('legame.mjs', false), voce('dir.mjs', false)]; }) }) };
}

test('the files of one folder cost one reading, whoever asks, and the address is the one of Node', () => {
  const { lette, risolvi } = disco(); const mai = () => assert.fail('Node is not needed');
  const b = { url: pathToFileURL(join(SRC, 'b.mjs')).href, format: 'module', shortCircuit: true };
  assert.deepEqual(risolvi('./b.mjs', contesto(), mai), b);
  assert.deepEqual(risolvi('../src/b.mjs', contesto({ parentURL: pathToFileURL(resolve(SRC, '../altro/c.mjs')).href }), mai), b);
  assert.deepEqual(risolvi(b.url, contesto(), mai), b, 'a whole address too: the pieces are asked that way');
  assert.equal(risolvi('./c.mjs', contesto(), mai).url, pathToFileURL(join(SRC, 'c.mjs')).href);
  assert.equal(lette.length, 1);
});

test('whatever is not a plain relative .mjs, there as a plain file, goes to Node as it was asked', () => {
  for (const [nome, altro] of [
    ['node:fs', {}], ['b.mjs', {}], ['#b.mjs', {}], ['/b.mjs', {}], [`${pathToFileURL(join(SRC, 'b.mjs')).href}?v=1`, {}], [pathToFileURL(join(SRC, 'legame.mjs')).href, {}], ['https://example.test/src/b.mjs', {}], ['./b.js', {}], ['./b.json', {}], ['./b', {}], ['./b.mjs?v=1', {}], ['./b.mjs#x', {}],
    ['./%62.mjs', {}], ['.\\b.mjs', {}], ['./b.mjs/', {}], ['./B.mjs', {}], ['./assente.mjs', {}], ['./legame.mjs', {}], ['./dir.mjs', {}],
    ['./b.mjs', { parentURL: undefined }], ['./b.mjs', { parentURL: 'data:text/javascript,1' }], ['./b.mjs', { parentURL: 'https://example.test/a.mjs' }],
    ['./b.mjs', { conditions: ['node', 'require'] }], ['./b.mjs', { conditions: undefined }], ['./b.mjs', { importAttributes: { type: 'json' } }],
  ]) {
    const { risolvi } = disco(); const chiesto = contesto(altro); let visto;
    assert.equal(risolvi(nome, chiesto, (...a) => { visto = a; return DA_NODE; }), DA_NODE, `${nome} ${JSON.stringify(altro)}`);
    assert.deepEqual(visto, [nome, chiesto]);
  }
});

test('a .js is answered only after Node said "module" for a .js of the same folder', () => {
  const chiedi = (risposta) => {
    const risolvi = creaRisolutore({ vera: (dir) => dir.replace(/[\\/]$/u, ''), elenca: () => ['b.js', 'c.js', 'd.mjs'].map((name) => ({ name, isFile: () => true })) }); const chieste = [];
    const aNode = (nome, c) => { chieste.push(nome); return risposta(new URL(nome, c.parentURL).href); };
    const ultima = ['./d.mjs', './b.js', './c.js', './b.js', './sotto/c.js'].map((nome) => risolvi(nome, contesto(), aNode)).at(2);
    return { chieste, ultima };
  };
  const moduli = chiedi((url) => ({ url, format: 'module' }));
  assert.deepEqual(moduli.chieste, ['./b.js', './sotto/c.js'], 'another folder is another question');
  assert.deepEqual(moduli.ultima, { url: pathToFileURL(join(SRC, 'c.js')).href, format: 'module', shortCircuit: true });
  for (const altro of [(url) => ({ url, format: 'commonjs' }), (url) => ({ url, format: null }), (url) => ({ url: `${url}x`, format: 'module' }), () => undefined]) {
    assert.deepEqual(chiedi(altro).chieste, ['./b.js', './c.js', './b.js', './sotto/c.js']);
  }
});

test('a folder reached by a link, or that cannot be read, is left to Node, and is not tried twice', () => {
  const altrove = disco({ vera: () => resolve('/altrove/src') });
  assert.equal(altrove.risolvi('./b.mjs', contesto(), () => DA_NODE), DA_NODE); assert.equal(altrove.lette.length, 0);
  let volte = 0; const chiusa = disco({ elenca: () => { volte += 1; throw new Error('EACCES'); } });
  for (let i = 0; i < 2; i += 1) assert.equal(chiusa.risolvi('./b.mjs', contesto(), () => DA_NODE), DA_NODE);
  assert.equal(volte, 1);
  const guasto = () => { throw Object.assign(new Error('not there'), { code: 'ERR_MODULE_NOT_FOUND' }); };
  assert.throws(() => disco().risolvi('./assente.mjs', contesto(), guasto), { code: 'ERR_MODULE_NOT_FOUND' });
});

test('a Node without the door changes nothing; with it the hook is taken away at the end', () => {
  assert.doesNotThrow(() => rispondiPerNode({})());
  const fatti = []; const basta = rispondiPerNode({ registerHooks: (ganci) => { fatti.push(Object.keys(ganci).join()); return { deregister: () => fatti.push('via') }; } });
  assert.deepEqual(fatti, ['resolve']); basta(); assert.deepEqual(fatti, ['resolve', 'via']);
});

test('REAL NODE: for every module of this project the address is the one Node gives', () => {
  const radice = fileURLToPath(new URL('..', import.meta.url)); const risolvi = creaRisolutore(); const visti = new Set(); let archi = 0;
  const visita = (url) => {
    if (visti.has(url)) return; visti.add(url);
    const testo = readFileSync(new URL(url), 'utf8'); const diNode = createRequire(url);
    for (const [, nome] of testo.matchAll(/^(?:import|export)\s(?:[^'";]*?\sfrom\s)?'(\.\.?\/[^']+\.mjs)'/gmu)) {
      const vero = pathToFileURL(realpathSync(diNode.resolve(nome))).href; archi += 1;
      assert.equal(risolvi(nome, contesto({ parentURL: url }), () => assert.fail(`${nome} from ${url} went to Node`)).url, vero);
      visita(vero);
    }
  };
  visita(pathToFileURL(join(radice, 'server.mjs')).href);
  assert.ok(visti.size > 400 && archi > 900, `${visti.size} modules, ${archi} imports`);
});

test('REAL NODE: same instances with and without it, through a linked folder too, and a file that goes away is the error of Node', async () => {
  const dir = realpathSync.native(cartellaDiProva('risolutore di avvio-')); const file = (nome) => pathToFileURL(join(dir, nome)).href;
  mkdirSync(join(dir, 'vera')); symlinkSync(join(dir, 'vera'), join(dir, 'legata'), 'junction');
  writeFileSync(join(dir, 'vera', 'comune.mjs'), 'export const chi = {};'); writeFileSync(join(dir, 'fugge.mjs'), '');
  for (const [n, da] of [[1, 'vera'], [2, 'legata'], [3, 'vera'], [4, 'legata']]) writeFileSync(join(dir, `u${n}.mjs`), `export { chi } from './${da}/comune.mjs';`);
  for (const n of [1, 2]) writeFileSync(join(dir, `rotto${n}.mjs`), "import './assente.mjs';");
  for (const n of [1, 2]) writeFileSync(join(dir, `senza${n}.mjs`), "import './fugge.mjs';");
  writeFileSync(join(dir, 'primo.mjs'), "import './u1.mjs';");
  const importa = (nome) => import(file(nome)).catch((e) => e);
  const basta = rispondiPerNode(); let prima;
  try {
    await importa('primo.mjs'); rmSync(join(dir, 'fugge.mjs')); // its folder is already read: the list says it is there
    prima = [await importa('u1.mjs'), await importa('u2.mjs'), await importa('rotto1.mjs'), await importa('senza1.mjs')];
  } finally { basta(); }
  const dopo = [await importa('u3.mjs'), await importa('u4.mjs'), await importa('rotto2.mjs'), await importa('senza2.mjs')];
  assert.ok(prima[0].chi); for (const altro of [prima[1], dopo[0], dopo[1]]) assert.equal(altro.chi, prima[0].chi);
  assert.equal(prima[2].code, 'ERR_MODULE_NOT_FOUND'); assert.equal(prima[2].message, dopo[2].message.replace('rotto2', 'rotto1'));
  assert.ok(prima[3] instanceof Error); assert.equal(dopo[3].code, 'ERR_MODULE_NOT_FOUND', 'asked again by the server, the answer is the one of Node');
});

test('REAL NODE: a .js keeps the format its package.json gives it, module next to commonjs', async () => {
  const dir = realpathSync.native(cartellaDiProva('risolutore-di-avvio-')); const scrivi = (nome, testo) => writeFileSync(join(dir, nome), testo);
  for (const n of ['m', 'c', 'm/dentro']) mkdirSync(join(dir, n));
  scrivi('m/package.json', '{"type":"module"}'); scrivi('c/package.json', '{"type":"commonjs"}'); scrivi('m/dentro/package.json', '{"type":"commonjs"}');
  for (const n of ['x', 'y']) { scrivi(`m/${n}.js`, `export const n = '${n}'; export const sono = typeof module;`); for (const d of ['c', 'm/dentro']) scrivi(`${d}/${n}.js`, `module.exports = { n: '${n}', sono: typeof module };`); }
  scrivi('tutti.mjs', ['m', 'c', 'm/dentro'].flatMap((d, i) => ['x', 'y'].map((n) => `export { default as d${i}${n} } from './${d}/${n}.js';`)).filter((r) => !r.includes("'./m/x") && !r.includes("'./m/y")).join('\n') + "\nexport { n as mx, sono as sx } from './m/x.js'; export { n as my, sono as sy } from './m/y.js';");
  const basta = rispondiPerNode(); let t;
  try { t = await import(pathToFileURL(join(dir, 'tutti.mjs')).href); } finally { basta(); }
  assert.deepEqual([t.mx, t.sx, t.my, t.sy], ['x', 'undefined', 'y', 'undefined']);
  for (const k of ['d1x', 'd1y', 'd2x', 'd2y']) assert.deepEqual(t[k], { n: k[2], sono: 'object' });
});

test('only the start of the server does it, and it stops at the turn after the last piece, even when a piece fails', () => {
  const testo = readFileSync(fileURLToPath(new URL('../src/guardia-portachiavi-prove.avvio.mjs', import.meta.url)), 'utf8');
  assert.match(testo, /rispondiPerNode\(\);\s+try \{ await caricaAPezzi\([^;]+; \} finally \{ setImmediate\(basta\); \}/u);
});
