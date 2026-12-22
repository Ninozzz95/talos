import test from 'node:test';
import assert from 'node:assert/strict';
import { creaRipresaFlusso, ATTESE_RIPRESA_MS } from '../../src/components/ripresa-flusso.js';

// Riga 309, VELOCITÀ V1 (18/12/2026): un EventSource finto che cade, una finestra e un documento finti; il tempo è finto anche lui.

function bersaglio() {
  const ascolti = new Map();
  return {
    visibilityState: 'visible',
    addEventListener(tipo, fn) { ascolti.set(tipo, fn); },
    removeEventListener(tipo) { ascolti.delete(tipo); },
    lancia(tipo) { ascolti.get(tipo)?.(); },
    ascolta(tipo) { return ascolti.has(tipo); },
  };
}

function banco() {
  const finestra = bersaglio();
  const documento = bersaglio();
  const timer = [];
  const flusso = { readyState: 0, chiuso: false, aperture: 0 };
  const riaperture = [];
  const ripresa = creaRipresaFlusso({
    finestra, documento,
    daRiaprire: () => flusso.readyState !== 1,
    riapri: () => { riaperture.push(performance.now()); flusso.readyState = 0; flusso.aperture += 1; },
    pianifica: (fn, ms) => { timer.push({ fn, ms, vivo: true }); return timer.length; },
    annulla: (id) => { if (timer[id - 1]) timer[id - 1].vivo = false; },
  });
  return { finestra, documento, timer, flusso, riaperture, ripresa };
}

test('RIPRESA-01: back online, a dropped stream reopens at once (under 100 ms), without waiting for the rest timer', () => {
  const b = banco();
  b.ripresa.caduto(() => {});
  b.ripresa.caduto(() => { b.flusso.readyState = 2; });
  assert.equal(b.timer.at(-1).ms, ATTESE_RIPRESA_MS[0]);
  const t0 = performance.now();
  b.finestra.lancia('online');
  assert.equal(b.riaperture.length, 1);
  assert.ok(b.riaperture[0] - t0 < 100, `reopened after ${b.riaperture[0] - t0} ms`);
  assert.equal(b.timer.at(-1).vivo, false, 'the rest timer is cancelled');
});

test('RIPRESA-02: the tab coming back visible reopens a dropped stream; a hidden tab and an open stream do nothing', () => {
  const b = banco();
  b.documento.visibilityState = 'hidden';
  b.documento.lancia('visibilitychange');
  assert.equal(b.riaperture.length, 0);
  b.documento.visibilityState = 'visible';
  b.documento.lancia('visibilitychange');
  assert.equal(b.riaperture.length, 1);
  b.flusso.readyState = 1;
  b.documento.lancia('visibilitychange');
  b.finestra.lancia('online');
  assert.equal(b.riaperture.length, 1, 'an open stream is left alone');
});

test('RIPRESA-03: the first drop is left to EventSource (server retry); drops in a row close and rest 1, 2, 4, 8, 10, 10 s; an open resets', () => {
  const b = banco();
  let chiusure = 0;
  assert.equal(b.ripresa.caduto(() => { chiusure += 1; }), 0);
  assert.equal(chiusure, 0);
  const riposi = [];
  for (let i = 0; i < 6; i += 1) riposi.push(b.ripresa.caduto(() => { chiusure += 1; }));
  assert.deepEqual(riposi, [1000, 2000, 4000, 8000, 10000, 10000]);
  assert.equal(chiusure, 6);
  b.timer.at(-1).fn();
  assert.equal(b.riaperture.length, 1, 'the timer reopens');
  b.ripresa.aperto();
  assert.equal(b.ripresa.caduto(() => {}), 0, 'after an open, the next drop is a first drop again');
});

test('RIPRESA-04: unmounting removes the listeners and the timer', () => {
  const b = banco();
  b.ripresa.caduto(() => {}); b.ripresa.caduto(() => {});
  b.ripresa.smonta();
  assert.equal(b.finestra.ascolta('online'), false);
  assert.equal(b.documento.ascolta('visibilitychange'), false);
  assert.equal(b.timer.at(-1).vivo, false);
});
