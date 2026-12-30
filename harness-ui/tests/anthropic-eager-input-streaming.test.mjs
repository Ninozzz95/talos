/*
 * 0.2.10 — `eager_input_streaming: true` on every tool of the REAL body sent on the native Anthropic wire while streaming.
 * TALOS does not write it: `@ai-sdk/anthropic` adds it (4.0.49, `dist/index.js:1697`, default on when `stream` is true, `:4266`). With it the
 * arguments of a long call arrive while they are written, instead of all together at the end. Nothing noticed if an SDK update, or an option
 * of ours, dropped it. Fake fetch, no network.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { nativeProviderResponse } from '../src/native-provider-adapter.mjs';

const attrezzo = (name) => ({ type: 'function', function: { name, description: name, parameters: { type: 'object', properties: { percorso: { type: 'string' } } } } });
const evento = (tipo, dati) => `event: ${tipo}\ndata: ${JSON.stringify({ type: tipo, ...dati })}\n\n`;
const FLUSSO = [
  evento('message_start', { message: { id: 'msg_test', type: 'message', role: 'assistant', model: 'claude-opus-5-5', content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 5, output_tokens: 1 } } }),
  evento('content_block_start', { index: 0, content_block: { type: 'text', text: '' } }),
  evento('content_block_delta', { index: 0, delta: { type: 'text_delta', text: 'pronto' } }),
  evento('content_block_stop', { index: 0 }),
  evento('message_delta', { delta: { stop_reason: 'end_turn', stop_sequence: null }, usage: { output_tokens: 2 } }),
  evento('message_stop', {}),
].join('');

test('EAGER-01: streaming on the native Anthropic wire, every tool of the body carries eager_input_streaming: true', async () => {
  for (const model of ['claude-opus-5-5', 'claude-haiku-5-5', 'claude-sonnet-4-6']) {
    let corpo;
    const risposta = await nativeProviderResponse({
      provider: 'anthropic', model, apiKey: 'test-only-key',
      body: { stream: true, messages: [{ role: 'user', content: 'ciao' }], tools: [attrezzo('scrivi'), attrezzo('mcp__posta__invia')] },
      fetchFn: async (_url, init) => { corpo = JSON.parse(init.body); return new Response(FLUSSO, { headers: { 'content-type': 'text/event-stream' } }); },
    });
    assert.match(await risposta.text(), /pronto/u);
    assert.equal(corpo.stream, true);
    assert.deepEqual(corpo.tools.map((a) => [a.name, a.eager_input_streaming]), [['scrivi', true], ['mcp__posta__invia', true]], model);
  }
});
