/*
 * ⛔ Cura 0.2.9 (rilettura avversaria del giudice, 19/12/2026, R3) — il pannello Processi del PC prendeva il comando dagli argomenti
 *   grezzi della chiamata (`comandoDagliArgomenti`) e lo mostrava intero nel title, nell'aria-label e nel testo: `curl -H
 *   "Authorization: Bearer sk-…" … &` faceva vedere il token. Ora `processiDagliEventi` dà il comando con la maschera della coda
 *   (`comandoSfondoPerLoSchermo`, una sola regola), e lo stesso vale per il terminale dell'agente che legge la stessa lista.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { documento } from './aiuto-dom-blocchi.mjs';
import { impostaLingua } from '../../src/components/lingua.js';
import { processiDagliEventi } from '../../src/components/inspector.js';
import { disegnaProcessiV2 } from '../../src/components/pannello/processi.js';

const TOKEN = 'sk-test-abcdefghijklmnopqrstuvwxyz0123';
const BEARER = `curl -H "Authorization: Bearer ${TOKEN}" https://x.example &`;
const ADESSO = Date.parse('2026-12-19T10:00:00Z');

function eventi() {
  const lista = [];
  let seq = 1;
  for (const [id, descrizione] of [['bg-desc', 'avvia il server'], ['bg-nuda', null]]) {
    lista.push({ type: 'ToolCallStart', toolCallId: id, toolCallName: 'shell', ricevutoA: ADESSO - 5000, _sequenza: seq++ });
    lista.push({ type: 'ToolCallArgs', toolCallId: id, delta: JSON.stringify({ comando: BEARER, ...(descrizione ? { descrizione } : {}) }), _sequenza: seq++ });
    lista.push({ type: 'ToolCallEnd', toolCallId: id, _sequenza: seq++ });
    lista.push({ type: 'ToolCallResult', toolCallId: id, content: `IN BACKGROUND: ${BEARER}`, inSfondo: true, comando: BEARER, ricevutoA: ADESSO - 4000, _sequenza: seq++ });
  }
  return lista;
}

function banco() {
  const doc = documento();
  doc.querySelector = (s) => doc.body.querySelector(s);
  doc.querySelectorAll = (s) => doc.body.querySelectorAll(s);
  doc.documentElement = doc.body;
  doc.defaultView = { Node: doc.body.constructor, getComputedStyle: () => ({}) };
  const contenitore = doc.createElement('div');
  doc.body.append(contenitore);
  const prima = { document: globalThis.document, setInterval: globalThis.setInterval, clearInterval: globalThis.clearInterval };
  globalThis.document = doc;
  globalThis.setInterval = () => 0;
  globalThis.clearInterval = () => {};
  return { contenitore, chiudi: () => { Object.assign(globalThis, prima); } };
}

test('PSM-01 (R3): the process list built from the events carries the covered command, never the token', () => {
  const processi = processiDagliEventi(eventi(), { adesso: ADESSO });
  assert.equal(processi.length, 2, 'premise: both background shells are listed');
  for (const p of processi) {
    assert.equal(p.stato, 'in-sfondo');
    assert.ok(!p.comando.includes(TOKEN), p.comando);
    assert.ok(p.comando.includes('Bearer [redacted]'), p.comando);
  }
  const innocuo = processiDagliEventi([
    { type: 'ToolCallStart', toolCallId: 'x', toolCallName: 'shell', _sequenza: 1 },
    { type: 'ToolCallArgs', toolCallId: 'x', delta: '{"comando":"npm test"}', _sequenza: 2 },
  ], { adesso: ADESSO });
  assert.equal(innocuo[0].comando, 'npm test');
});

test('PSM-02 (R3): the Processes panel shows no token in title, aria-label or text', () => {
  impostaLingua('it');
  const b = banco();
  try {
    const processi = processiDagliEventi(eventi(), { adesso: ADESSO });
    disegnaProcessiV2(b.contenitore, { processi, risorse: new Map(), storiaCpu: new Map(), porte: new Map(), sessione: 's1', inCaricamento: false }, { apriMenu: () => {}, ferma: async () => ({ ok: true }) });
    const nodi = [...b.contenitore.querySelectorAll('*')];
    assert.ok(nodi.length > 0, 'premise: the panel drew something');
    const titolo = (n) => n.getAttribute('title') || (typeof n.title === 'string' ? n.title : ''); // `sotto.title = …` (processi.js)
    const conTitolo = nodi.filter((n) => titolo(n));
    const conAria = nodi.filter((n) => n.getAttribute('aria-label'));
    assert.ok(conTitolo.some((n) => titolo(n).includes('Bearer')), 'premise: the command is in a title');
    assert.ok(conAria.some((n) => n.getAttribute('aria-label').includes('Bearer')), 'premise: the command is in an aria-label');
    for (const n of conTitolo) assert.ok(!titolo(n).includes(TOKEN), titolo(n));
    for (const n of conAria) assert.ok(!n.getAttribute('aria-label').includes(TOKEN), n.getAttribute('aria-label'));
    assert.ok(!b.contenitore.textContent.includes(TOKEN), 'no text of the panel carries the token');
  } finally { b.chiudi(); }
});
