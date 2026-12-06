/*
 * Coda API 02 (29/11/2026, registro 169 e decisione del giudice v2229): OpenAI spegne gpt-5-nano l'11/12/2026 e indica gpt-6-luna come
 *   sostituto (developers.openai.com/api/docs/deprecations: «Dec 11, 2026 | gpt-5-nano, gpt-5-nano-2025-08-07 | Deprecated | gpt-6-luna»).
 *   La 0.2.4 ha cambiato solo l'elenco incorporato: un id SALVATO dalla persona (sessione, impostazioni, flusso, telefono, CLI) restava
 *   `openai:gpt-5-nano` e dall'11/12 avrebbe preso un 404 `model_not_found`. Come Hermes (`hermes_cli/model_normalize.py:95`, gli alias
 *   ritirati di DeepSeek ripiegati sul sostituto prima del filo), la lettura unica dell'id (`separaFonteModello`) lo porta su gpt-6-luna.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { createOpenAI } from '@ai-sdk/openai';
import { generateText } from 'ai';

import { separaFonteModello, risolviDestinazioneModello } from '../src/model-destination.mjs';
import { destinazioneDellaSecondaria } from '../src/runtime-owner-adapter.mjs';

test('NANO-MIG-01 rosso prima: un id salvato con gpt-5-nano esce verso il fornitore come gpt-6-luna (OpenAI e OpenRouter)', () => {
  assert.deepEqual(separaFonteModello('openai:gpt-5-nano'), { fonte: 'openai', modelloRemoto: 'gpt-6-luna' });
  assert.deepEqual(separaFonteModello('openai:gpt-5-nano-2025-08-07'), { fonte: 'openai', modelloRemoto: 'gpt-6-luna' }, 'anche la data fissa');
  assert.deepEqual(separaFonteModello('openai/gpt-5-nano'), { fonte: 'openrouter', modelloRemoto: 'openai/gpt-6-luna' }, 'id nudo = OpenRouter');
  assert.deepEqual(separaFonteModello('openrouter:openai/gpt-5-nano'), { fonte: 'openrouter', modelloRemoto: 'openai/gpt-6-luna' });
});

test('NANO-MIG-02 la strada vera: la destinazione e il riassunto leggero salvati con nano vanno a luna', () => {
  const dest = risolviDestinazioneModello('openai:gpt-5-nano', { leggiChiave: () => 'test-only-key', leggiRuntime: () => ({ endpoint: 'http://127.0.0.1:9/v1' }) });
  assert.equal(dest.fonte, 'openai');
  assert.equal(dest.modelloRemoto, 'gpt-6-luna');
  assert.deepEqual(destinazioneDellaSecondaria({ modello: 'openai:gpt-5-nano', modelloProprio: true }), { provider: 'openai', model: 'gpt-6-luna' });
});

test('NANO-MIG-03 senza errori: col monte finto che risponde 404 a nano, la chiamata di un utente con nano salvato riesce su luna', async () => {
  const visti = [];
  const fetch = async (_url, init) => {
    const corpo = JSON.parse(init.body);
    visti.push(corpo.model);
    if (corpo.model !== 'gpt-6-luna') {
      return Response.json({ error: { message: `The model \`${corpo.model}\` does not exist.`, type: 'invalid_request_error', code: 'model_not_found' } }, { status: 404 });
    }
    return Response.json({ id: 'resp_1', object: 'response', created_at: 1, status: 'completed', model: 'gpt-6-luna',
      output: [{ type: 'message', id: 'msg_1', role: 'assistant', status: 'completed', content: [{ type: 'output_text', text: 'ok', annotations: [] }] }],
      usage: { input_tokens: 1, output_tokens: 1, total_tokens: 2 } });
  };
  const { modelloRemoto } = separaFonteModello('openai:gpt-5-nano');
  const risposta = await generateText({ model: createOpenAI({ apiKey: 'test-only-key', fetch }).responses(modelloRemoto), prompt: 'Ciao.', maxRetries: 0 });
  assert.equal(risposta.text, 'ok');
  assert.deepEqual(visti, ['gpt-6-luna']);
});

test('NANO-MIG-04 al contrario: gli altri id restano come scritti', () => {
  for (const [id, atteso] of [
    ['openai:gpt-6-luna', { fonte: 'openai', modelloRemoto: 'gpt-6-luna' }],
    ['openai:gpt-5.4-mini', { fonte: 'openai', modelloRemoto: 'gpt-5.4-mini' }],
    ['openai:gpt-5-nano-x', { fonte: 'openai', modelloRemoto: 'gpt-5-nano-x' }],
    ['openai:GPT-5-NANO', { fonte: 'openai', modelloRemoto: 'GPT-5-NANO' }],
    ['openai/gpt-5-nano-2025-08-07', { fonte: 'openrouter', modelloRemoto: 'openai/gpt-5-nano-2025-08-07' }],
    ['gpt-5-nano', { fonte: 'openrouter', modelloRemoto: 'gpt-5-nano' }],
    ['openrouter:gpt-5-nano', { fonte: 'openrouter', modelloRemoto: 'gpt-5-nano' }],
    ['deepinfra:openai/gpt-5-nano', { fonte: 'deepinfra', modelloRemoto: 'openai/gpt-5-nano' }],
    ['local:gpt-5-nano', { fonte: 'local', modelloRemoto: 'gpt-5-nano' }],
    ['openai:constructor', { fonte: 'openai', modelloRemoto: 'constructor' }],
    ['toString', { fonte: 'openrouter', modelloRemoto: 'toString' }],
  ]) assert.deepEqual(separaFonteModello(id), atteso, id);
  assert.throws(() => separaFonteModello(''), { code: 'MODEL_DESTINATION_INVALID' });
});
