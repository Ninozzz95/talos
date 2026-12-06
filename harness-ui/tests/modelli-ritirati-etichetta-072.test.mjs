/*
 * CLI 0.7.2, giudice v2998 condizione 1 (prova da utente 01/12/2026, punto 5): con `"model": "openai:gpt-5-nano"` il filo portava già
 *   gpt-6-luna (1eb2f48cb, `separaFonteModello`) ma `RunStarted.contesto.modello` diceva ancora `openai:gpt-5-nano`. L'etichetta legge
 *   `modelloSulFilo`: lo STESSO ripiego, sull'id intero, fonte tenuta. Come Hermes (`hermes_cli/model_normalize.py:95`).
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { modelloSulFilo } from '../src/modelli-ritirati.mjs';
import { separaFonteModello } from '../src/model-destination.mjs';
import { avviaSessione } from '../src/agent-service.mjs';

test('MRE-01 un id ritirato diventa il sostituto, con la sua fonte', () => {
  assert.equal(modelloSulFilo('openai:gpt-5-nano'), 'openai:gpt-6-luna');
  assert.equal(modelloSulFilo('openai:gpt-5-nano-2025-08-07'), 'openai:gpt-6-luna');
  assert.equal(modelloSulFilo('openrouter:openai/gpt-5-nano'), 'openrouter:openai/gpt-6-luna');
  assert.equal(modelloSulFilo('openai/gpt-5-nano'), 'openai/gpt-6-luna', 'id nudo = OpenRouter');
  // Coda API 02c (giudice v2897): gpt-5, gpt-5-mini e gpt-5-pro si spengono lo stesso giorno; l'etichetta dice il sostituto
  // (riga 289, 02/12/2026: gpt-6.2-sol per gpt-5 e gpt-5-pro).
  assert.equal(modelloSulFilo('openai:gpt-5'), 'openai:gpt-6.2-sol');
  assert.equal(modelloSulFilo('openai:gpt-5-mini'), 'openai:gpt-6.1-terra');
  assert.equal(modelloSulFilo('openai:gpt-5-pro'), 'openai:gpt-6.2-sol');
  assert.equal(modelloSulFilo('openai/gpt-5-mini'), 'openai/gpt-6.1-terra', 'id nudo = OpenRouter');
});

test('MRE-02 ogni altro id resta com\'è (esatto, maiuscole, per fornitore, niente prefissi), e così i non-stringa', () => {
  for (const id of ['openai:gpt-6.1-terra', 'openai:GPT-5-NANO', 'OPENAI:gpt-5-nano', 'deepseek:gpt-5-nano', 'openai:gpt-5-nano-x',
    'openai:openai/gpt-5-nano', 'openrouter:gpt-5-nano', 'foo:openai/gpt-5-nano', 'gpt-5-nano', 'openai:', ':gpt-5-nano', '']) {
    assert.equal(modelloSulFilo(id), id, id);
  }
  for (const v of [null, undefined, 42]) assert.equal(modelloSulFilo(v), v);
});

test('MRE-03 l\'etichetta e il filo dicono la stessa cosa: rispaccato, l\'id dell\'etichetta va dove va quello salvato', () => {
  for (const id of ['openai:gpt-5-nano', 'openai:gpt-5-nano-2025-08-07', 'openrouter:openai/gpt-5-nano', 'openai/gpt-5-nano',
    'openai:gpt-5-mini', 'OPENAI:gpt-5-nano', 'foo:openai/gpt-5-nano', 'anthropic:claude-sonnet-4-5']) {
    assert.deepEqual(separaFonteModello(modelloSulFilo(id)), separaFonteModello(id), id);
  }
});

test('MRE-04 RunStarted.contesto.modello è il modello del filo; un modello qualunque passa com\'è', async () => {
  for (const [salvato, atteso] of [['openai:gpt-5-nano', 'openai:gpt-6-luna'], ['openai:gpt-5-mini', 'openai:gpt-6.1-terra'], ['openai:gpt-6.1-terra', 'openai:gpt-6.1-terra']]) {
    const eventi = [];
    await avviaSessione({
      cartella: process.cwd(), task: { progetto: 'p' }, modello: salvato, chiave: null,
      onEvento: (e) => { eventi.push(e); },
      leggiContestoWorkspaceFn: () => ({ progetto: 'p', cartella: process.cwd(), branch: null, worktree: null, repoAnnidati: [] }),
      contestoDelProgettoFn: async () => { throw new Error('fermo qui (prova)'); },
      talosLavoraFn: async () => { throw new Error('fermo qui (prova)'); },
    }).catch(() => {});
    const partito = eventi.find((e) => e?.type === 'RunStarted');
    assert.ok(partito, JSON.stringify(eventi.map((e) => e?.type)));
    assert.equal(partito.contesto.modello, atteso, salvato);
  }
});
