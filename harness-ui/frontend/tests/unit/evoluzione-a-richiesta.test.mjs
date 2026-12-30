/*
 * Evolution on request (0.2.10, giudice 19/12 14:08): the Evolution modules are the piece `/evoluzione-pezzo.js` (+ its
 * `/evoluzione-pezzo.css`), downloaded with an `import()` only when the session list says `evoluzione: true`. With Evolution
 * off the page never asks for it; the piece shares the app's modules through the bridge, never through copies.
 */
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import * as esbuild from 'esbuild';

import { CHIAVE_PONTE, PEZZO_EVOLUZIONE, condivisiDelPonte, creaCaricatoreEvoluzione } from '../../src/legacy/evoluzione-a-richiesta.js';

const FRONTEND = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

function documentoFinto() {
  const head = { figli: [], append(n) { this.figli.push(n); } };
  return { head, createElement: (tag) => ({ tag, dataset: {} }), querySelector: (sel) => (sel === 'link[data-evoluzione-pezzo]' ? head.figli.find((n) => 'evoluzionePezzo' in n.dataset) ?? null : null) };
}

function pezzoFinto() {
  const chiamate = [];
  const modulo = { sincronizzaEvoluzioneDaElenco: (risposta) => chiamate.push(risposta), creaEvoluzioneUiDelMonolite: () => ({}), sintesiSessione: () => '' };
  return { modulo, chiamate };
}

test('EVO-A-RICHIESTA SPENTA: with Evolution off the piece is never imported and no stylesheet is linked', async () => {
  const richiesti = [];
  const documento = documentoFinto();
  const caricatore = creaCaricatoreEvoluzione({ importa: async (u) => { richiesti.push(u); return pezzoFinto().modulo; }, documento, radice: {} });
  for (const risposta of [{ evoluzione: false }, {}, { evoluzione: 'true' }, { evoluzione: 1 }, null]) {
    await caricatore.sincronizza(risposta, { viva: () => null });
  }
  assert.deepEqual(richiesti, []);
  assert.equal(documento.head.figli.length, 0);
  assert.equal(caricatore.pronto(), null);
});

test('EVO-A-RICHIESTA ACCESA: on, the piece arrives once with its styles, the bridge lives only during the import', async () => {
  const richiesti = [];
  const radice = {};
  const documento = documentoFinto();
  const { modulo, chiamate } = pezzoFinto();
  let ponteDurante = null;
  const caricatore = creaCaricatoreEvoluzione({ importa: async (u) => { richiesti.push(u); ponteDurante = radice[CHIAVE_PONTE]; return modulo; }, documento, radice });
  await caricatore.sincronizza({ evoluzione: true }, { viva: () => null });
  await caricatore.sincronizza({ evoluzione: true }, { viva: () => null });
  assert.deepEqual(richiesti, [PEZZO_EVOLUZIONE.script]);
  assert.equal(PEZZO_EVOLUZIONE.script, '/evoluzione-pezzo.js');
  assert.deepEqual(documento.head.figli.map((n) => [n.rel, n.href]), [['stylesheet', '/evoluzione-pezzo.css']]);
  assert.equal(chiamate.length, 2);
  assert.equal(caricatore.pronto(), modulo);
  assert.equal(typeof ponteDurante?.t, 'function', 'the bridge is there while the piece is evaluated');
  assert.equal(CHIAVE_PONTE in radice, false, 'and gone right after');
  // switched off after being on: the piece (already here) is told, nothing new is downloaded
  await caricatore.sincronizza({ evoluzione: false }, { viva: () => ({}) });
  assert.equal(chiamate.length, 3);
  assert.equal(richiesti.length, 1);
});

test('EVO-A-RICHIESTA RIPROVA: a failed download is not kept, the next list tries again', async () => {
  let volte = 0;
  const radice = {};
  const caricatore = creaCaricatoreEvoluzione({ importa: async () => { volte += 1; if (volte === 1) throw new Error('rete giù'); return pezzoFinto().modulo; }, documento: documentoFinto(), radice });
  await caricatore.sincronizza({ evoluzione: true }, { viva: () => null });
  assert.equal(caricatore.pronto(), null);
  assert.equal(CHIAVE_PONTE in radice, false);
  await caricatore.sincronizza({ evoluzione: true }, { viva: () => null });
  assert.equal(volte, 2);
  assert.notEqual(caricatore.pronto(), null);
});

test('EVO-A-RICHIESTA CARTA: a creation card before the piece is drawn when it arrives, only in the same session', async () => {
  const sessione = { generation: 1, approvazioniPendenti: new Map(), carteDelleFiglie: new Map() };
  let aggiornate = 0;
  const caricatore = creaCaricatoreEvoluzione({ importa: async () => pezzoFinto().modulo, documento: documentoFinto(), radice: {} });
  const carta = { dataset: { requestId: 'r1' }, isConnected: true };
  assert.equal(caricatore.rimanda({ sessione: () => sessione, requestId: 'r1', figlia: null, disegna: () => carta, aggiorna: () => { aggiornate += 1; } }), null);
  await caricatore.carica();
  await new Promise((r) => setImmediate(r));
  assert.equal(sessione.approvazioniPendenti.get('r1'), carta);
  assert.equal(aggiornate, 1);
  // another session in between: nothing is drawn
  const altra = creaCaricatoreEvoluzione({ importa: async () => pezzoFinto().modulo, documento: documentoFinto(), radice: {} });
  let disegnate = 0;
  altra.rimanda({ sessione: () => sessione, requestId: 'r2', figlia: { sessionId: 'f' }, disegna: () => { disegnate += 1; return carta; }, aggiorna: () => {} });
  sessione.generation = 2;
  await altra.carica();
  await new Promise((r) => setImmediate(r));
  assert.equal(disegnate, 0);
  assert.equal(sessione.carteDelleFiglie.has('r2'), false);
});

test('EVO-A-RICHIESTA PONTE: the app gives the piece exactly the names the bridge reads', async () => {
  const ponte = await readFile(path.join(FRONTEND, 'src/legacy/evoluzione-ponte.js'), 'utf8');
  const esportati = ponte.match(/export const \{([^}]+)\}/)[1].split(',').map((n) => n.trim()).filter(Boolean).sort();
  const controllati = ponte.match(/const mancanti = \[([^\]]+)\]/)[1].match(/'([^']+)'/g).map((n) => n.slice(1, -1)).sort();
  const dati = condivisiDelPonte();
  assert.deepEqual(Object.keys(dati).sort(), esportati);
  assert.deepEqual(controllati, esportati);
  for (const nome of esportati) assert.notEqual(dati[nome], undefined, nome);
});

test('EVO-A-RICHIESTA SERVITO: the static server serves the piece and its styles by address, from the build', async () => {
  const { createStaticHandler } = await import('../../../src/static-files.mjs');
  const letti = [];
  const gestore = createStaticHandler('C:/finto/public', { readFile: async (f) => { letti.push(f.replace(/\\/g, '/')); return Buffer.from('x'); } });
  const tipi = [];
  for (const indirizzo of [PEZZO_EVOLUZIONE.script, PEZZO_EVOLUZIONE.stile]) {
    const servito = await gestore(indirizzo);
    assert.equal(servito?.statusCode, 200, indirizzo);
    tipi.push(servito.contentType.split(';')[0]);
  }
  assert.deepEqual(tipi, ['text/javascript', 'text/css']);
  assert.deepEqual(letti.map((f) => f.split('/').pop()), ['evoluzione-pezzo.js', 'evoluzione-pezzo.css']);
});

test('EVO-A-RICHIESTA BUNDLE: app.js carries no Evolution module; the piece carries nothing but Evolution and the bridge', async () => {
  const { pianoDelPonteDiEvoluzione } = await import('../../scripts/build.mjs');
  const comune = { absWorkingDir: FRONTEND, bundle: true, format: 'esm', loader: { '.html': 'text' }, platform: 'browser', target: ['chrome120'], external: ['./fonts/*', '/talos/*', '@napi-rs/canvas'], metafile: true, write: false, outdir: 'non-scritto', logLevel: 'silent' };
  const app = await esbuild.build({ ...comune, entryPoints: { app: 'src/main.js' } });
  const ingressiApp = Object.keys(app.metafile.inputs);
  assert.deepEqual(ingressiApp.filter((k) => /components\/evoluzione[-a-z]*\.js$|evoluzione-nel-monolite|evoluzione-pezzo|evoluzione-ponte/.test(k)), []);
  assert.ok(ingressiApp.includes('src/legacy/evoluzione-a-richiesta.js'));
  const pezzo = await esbuild.build({ ...comune, entryPoints: { 'evoluzione-pezzo': 'src/evoluzione-pezzo.js' }, plugins: [pianoDelPonteDiEvoluzione] });
  const ingressiPezzo = Object.keys(pezzo.metafile.inputs);
  assert.deepEqual(ingressiPezzo.filter((k) => !/evoluzione/.test(k)), []);
  assert.ok(ingressiPezzo.includes('src/legacy/evoluzione-ponte.js'));
  assert.ok(ingressiPezzo.includes('src/components/evoluzione.js'));
});
