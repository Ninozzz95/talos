/*
 * Row 61 (0.2.10): the core already knows that a refused turn is a full context window and says it on the event
 * (`classificazione: 'contesto-pieno'`, `contestoPieno.numeri`). The chat card read only the sentence, and knew one form out of the
 * nine the core recognises: for the other eight it said «not translated yet» and advised to retry the same turn.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { spiegaErrore } from '../frontend/src/components/errori.js';
import { classificaErroreFornitore } from '../src/kernel/compattazione-desktop.mjs';

const corpo = (m) => `HTTP 400 after 1 attempt: {"error":{"message":"${m}"}}`;
const FORME = [
  'context_length_exceeded',
  "This model's maximum context length is 8192 tokens. However, you requested 9000 tokens",
  'prompt is too long: 210000 tokens > 200000 maximum',
  'Prompt exceeds max length',
  'Input is too long for requested model.',
  'The input token count (9000) exceeds the maximum number of tokens allowed (8192).',
  'maximum prompt length is 131072 but the request contains 140000 tokens',
  'Please reduce the length of the messages',
  'Too many tokens',
];
const PIENO = { classificazione: 'contesto-pieno' };

test('CPS-01: every form the core calls a full window gets the full-window card', () => {
  for (const forma of FORME) {
    assert.equal(classificaErroreFornitore({ message: corpo(forma) }), 'contesto-pieno', forma);
    const s = spiegaErrore(corpo(forma), 'internal-error', PIENO);
    assert.equal(s.id, 'contesto-pieno', forma);
    assert.equal(s.riconosciuto, true);
    assert.ok(!s.cosa.includes('HTTP') && !s.perche.includes('{'), 'no raw text outside the technical details');
    assert.ok(s.tecnico.includes(forma), 'the raw text stays in the technical details');
  }
});

test('CPS-02: the numbers measured by the provider are on the card', () => {
  const s = spiegaErrore(corpo(FORME[2]), 'internal-error', { ...PIENO, contestoPieno: { scalino: 1, numeri: { richiesti: 210000, massimo: 200000 } } });
  assert.match(s.perche, /210[.,\s]?000/u);
  assert.match(s.perche, /200[.,\s]?000/u);
});

test('CPS-03: the classification never hides a more precise code, nor turns traffic into a full window', () => {
  assert.equal(spiegaErrore('x', 'REQUEST_TOO_LARGE', PIENO).id, 'richiesta-troppo-grande');
  assert.equal(spiegaErrore('HTTP 429: Too many tokens, please wait', 'internal-error').famiglia, spiegaErrore('HTTP 429 rate limit', 'internal-error').famiglia);
  assert.notEqual(spiegaErrore('HTTP 429: Too many tokens, please wait', 'internal-error').id, 'contesto-pieno');
  assert.equal(spiegaErrore('anything', 'internal-error', { classificazione: 'unknown-class' }).id, 'sconosciuto');
  assert.equal(spiegaErrore('anything', 'internal-error', { classificazione: '', contestoPieno: null }).id, 'sconosciuto');
});

test('CPS-04: the chat passes what the event carries', () => {
  const app = readFileSync(new URL('../frontend/src/legacy/app.js', import.meta.url), 'utf8');
  const chiamata = app.slice(app.indexOf("spiegaErrore(testoDelCampo(evento, 'message')"));
  const blocco = chiamata.slice(0, chiamata.indexOf('});'));
  assert.match(blocco, /classificazione: evento\.classificazione/u);
  assert.match(blocco, /contestoPieno: evento\.contestoPieno/u);
});
