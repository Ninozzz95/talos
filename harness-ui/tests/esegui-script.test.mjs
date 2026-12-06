import assert from 'node:assert/strict';
import test from 'node:test';

import { eseguiScript, moduloQuickJS } from '../src/kernel/esegui-script.mjs';

/*
 * CodeMode D10 (owner 30/10/2026 «Sì: passo 0, poi prototipo e prova», PROPOSTA-CODEMODE-2026-10-30.md) — il motore degli script, da
 * solo: QuickJS in WebAssembly. Le chiamate agli attrezzi sono finte qui; nel kernel passeranno da `eseguiChiamata`. Condizioni delle tre
 * sessioni provate qui: chiamate IN FILA anche con `Promise.all` (Desktop), errori come testo e mai eccezioni (CLI), tetti di memoria e di
 * tempo (Mobile), niente file/processi/rete, lo stop entra nello script.
 */
function finto({ ritardoMs = 5, fallisce = null } = {}) {
  const fatte = [];
  let dentro = 0;
  let maxDentro = 0;
  const chiama = async (nome, argomenti) => {
    dentro += 1; maxDentro = Math.max(maxDentro, dentro);
    fatte.push([nome, argomenti]);
    await new Promise((r) => setTimeout(r, ritardoMs));
    dentro -= 1;
    if (fallisce && fallisce(nome, argomenti)) throw new Error(`${nome} non trovato`);
    return `contenuto di ${argomenti?.percorso ?? nome}`;
  };
  return { chiama, fatte, get maxDentro() { return maxDentro; } };
}

test('ES-01 tre letture con Promise.all: tutte fatte, IN FILA (mai due insieme), al modello torna solo ciò che lo script stampa', async () => {
  const f = finto();
  const r = await eseguiScript(`
    const [a, b, c] = await Promise.all(['a.txt', 'b.txt', 'c.txt'].map((p) => tools.leggi({ percorso: p })));
    console.log(a); console.log(b, c.length);
  `, { attrezzi: ['leggi'], chiama: f.chiama });
  assert.equal(r.ok, true, r.errore);
  assert.equal(r.uscita, 'contenuto di a.txt\ncontenuto di b.txt 18\n');
  assert.equal(r.chiamate, 3);
  assert.deepEqual(f.fatte.map((x) => x[1].percorso), ['a.txt', 'b.txt', 'c.txt']);
  assert.equal(f.maxDentro, 1, 'le chiamate dello script vanno una alla volta');
});

test('ES-02 un ciclo infinito si ferma al tetto di tempo e torna come testo, senza eccezioni', async () => {
  const t0 = Date.now();
  const r = await eseguiScript('while (true) {}', { attrezzi: [], chiama: async () => '', tettoCalcoloMs: 200 });
  assert.equal(r.ok, false);
  assert.match(r.errore, /interrupt|time|tempo/iu);
  assert.ok(Date.now() - t0 < 3_000, 'fermato in tempo');
});

/* 0.2.6: sotto Emscripten QuickJS conta 0 byte per allocazione (recinto-lavoratore.mjs, MEMORY): solo la memoria WebAssembly col suo massimo
   ferma una crescita lenta. Il tetto di calcolo qui è largo apposta: a fermarla deve essere la MEMORIA, non il tempo. */
test('ES-03b una crescita lenta la ferma la memoria (massimo della memoria WebAssembly), non il tempo', async () => {
  const lenta = await eseguiScript('const a = []; let n = 0; for (;;) a.push(new Array(5000).fill(n++))', { attrezzi: [], chiama: async () => '', tettoMemoria: 8 * 1024 * 1024, tettoCalcoloMs: 60_000 });
  assert.equal(lenta.ok, false);
  assert.match(lenta.errore, /ran out of memory \(limit 8 MB\)/u);
  assert.ok(lenta.ms < 20_000, `fermata dalla memoria: ${lenta.ms} ms`);
});

test('ES-03 la memoria ha un tetto: un\'allocazione oltre il tetto fallisce subito; una crescita lenta la ferma il tempo (misurato: vicino al tetto QuickJS raccoglie a ogni allocazione)', async () => {
  const subito = await eseguiScript('const b = new ArrayBuffer(64 * 1024 * 1024); console.log(b.byteLength)', { attrezzi: [], chiama: async () => '', tettoMemoria: 8 * 1024 * 1024 });
  assert.equal(subito.ok, false);
  assert.match(subito.errore, /out of memory/iu);
  assert.equal(subito.uscita, '');
  const lenta = await eseguiScript('const a = []; let n = 0; for (;;) a.push(new Array(10000).fill(n++))', { attrezzi: [], chiama: async () => '', tettoMemoria: 8 * 1024 * 1024, tettoCalcoloMs: 500 });
  assert.equal(lenta.ok, false);
  assert.match(lenta.errore, /memory|compute time/iu);
  assert.ok(lenta.ms < 5_000, `contenuta in tempo: ${lenta.ms} ms`);
});

test('ES-09 a script finito per un errore, le chiamate rimaste in coda NON partono (niente attrezzi fantasma dopo la fine)', async () => {
  const f = finto({ ritardoMs: 20 });
  const r = await eseguiScript(`
    const p = ['a', 'b', 'c', 'd'].map((x) => tools.leggi({ percorso: x }));
    throw new Error('basta così')
  `, { attrezzi: ['leggi'], chiama: f.chiama });
  assert.equal(r.ok, false);
  assert.match(r.errore, /basta così/u);
  assert.ok(f.fatte.length <= 1, `chiamate partite dopo la fine: ${f.fatte.length}`);
  await new Promise((ok) => setTimeout(ok, 120));
  assert.ok(f.fatte.length <= 1, `chiamate partite più tardi: ${f.fatte.length}`);
});

test('ES-04 errori: un attrezzo che fallisce si può prendere nello script; un errore non preso torna come testo', async () => {
  const f = finto({ fallisce: (n, a) => a.percorso === 'manca.txt' });
  const r = await eseguiScript(`
    try { await tools.leggi({ percorso: 'manca.txt' }) } catch (e) { console.log('preso:', e.message) }
    throw new Error('fine voluta')
  `, { attrezzi: ['leggi'], chiama: f.chiama });
  assert.equal(r.ok, false);
  assert.equal(r.uscita, 'preso: leggi non trovato\n');
  assert.match(r.errore, /fine voluta/u);
});

test('ES-05 lo stop entra nello script: dopo lo stop nessuna chiamata nuova parte', async () => {
  const f = finto({ ritardoMs: 30 });
  const ac = new AbortController();
  setTimeout(() => ac.abort(), 50);
  const r = await eseguiScript(`for (let i = 0; i < 20; i++) await tools.leggi({ percorso: 'f' + i })`, { attrezzi: ['leggi'], chiama: f.chiama, segnale: ac.signal });
  assert.equal(r.ok, false);
  assert.equal(r.fermato, true);
  assert.ok(f.fatte.length <= 3, `chiamate dopo lo stop: ${f.fatte.length}`);
});

test('ES-06 niente porte di uscita: require, process, fetch, import, setTimeout non esistono nello script', async () => {
  const r = await eseguiScript(`console.log([typeof require, typeof process, typeof fetch, typeof setTimeout, typeof globalThis.os].join(','))`, { attrezzi: [], chiama: async () => '' });
  assert.equal(r.ok, true, r.errore);
  assert.equal(r.uscita, 'undefined,undefined,undefined,undefined,undefined\n');
  const imp = await eseguiScript(`await import('node:fs')`, { attrezzi: [], chiama: async () => '' });
  assert.equal(imp.ok, false);
});

test('ES-07 solo gli attrezzi dati esistono, e l\'uscita ha un tetto dichiarato', async () => {
  const r = await eseguiScript(`console.log(Object.keys(tools).join(',')); console.log('y'.repeat(5000))`, { attrezzi: ['leggi', 'cerca'], chiama: async () => '', tettoUscita: 1000 });
  assert.equal(r.ok, true, r.errore);
  assert.ok(r.uscita.startsWith('leggi,cerca\n'));
  assert.ok(r.uscita.length <= 1000 + 200);
  assert.equal(r.uscitaTagliata, true);
});

test('ES-08 ogni script ha il suo ambiente pulito e la sua memoria, col massimo dichiarato', async () => {
  const m1 = await moduloQuickJS(8 * 1024 * 1024);
  const m2 = await moduloQuickJS(8 * 1024 * 1024);
  assert.notEqual(m1.memoria, m2.memoria);
  assert.equal(m1.modulo.getWasmMemory(), m1.memoria, 'il modulo usa la memoria col tetto');
  assert.throws(() => m1.memoria.grow(256 + 128 + 1), RangeError, 'oltre il massimo la memoria non cresce');
  assert.equal(m1.stato.rifiutata, true);
  await eseguiScript('globalThis.x = 41', { attrezzi: [], chiama: async () => '' });
  const r = await eseguiScript('console.log(typeof globalThis.x)', { attrezzi: [], chiama: async () => '' });
  assert.equal(r.uscita, 'undefined\n');
});

test('ES-11 lo stop arrivato prima che lo script cominci (macchina carica): fermato, e nessuna chiamata parte', async () => {
  const f = finto({});
  const ac = new AbortController();
  ac.abort();
  const r = await eseguiScript(`await tools.leggi({ percorso: 'a' })`, { attrezzi: ['leggi'], chiama: f.chiama, segnale: ac.signal });
  assert.equal(r.ok, false);
  assert.equal(r.fermato, true);
  assert.equal(f.fatte.length, 0);
});

test('ES-10 lo stop con molte chiamate GIÀ in coda (Promise.all): quelle non ancora partite non partono', async () => {
  const f = finto({ ritardoMs: 30 });
  const ac = new AbortController();
  setTimeout(() => ac.abort(), 50);
  const r = await eseguiScript(`await Promise.all(Array.from({ length: 20 }, (_, i) => tools.leggi({ percorso: 'f' + i })))`, { attrezzi: ['leggi'], chiama: f.chiama, segnale: ac.signal });
  assert.equal(r.fermato, true);
  assert.ok(f.fatte.length <= 3, `chiamate partite dopo lo stop: ${f.fatte.length}`);
});
