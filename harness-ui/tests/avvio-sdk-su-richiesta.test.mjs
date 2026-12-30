import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import test from 'node:test';

test('P3-SDK — il registro si apre senza SDK e il primo invio carica solo il trasporto scelto', async (t) => {
  const caricati = new Set();
  const gancio = registerHooks({
    resolve(nome, contesto, continua) {
      if (['ai', '@ai-sdk/anthropic', '@ai-sdk/google', '@ai-sdk/openai'].includes(nome)) caricati.add(nome);
      return continua(nome, contesto);
    },
  });
  t.after(() => gancio.deregister());
  const { nativeProviderResponse } = await import('../src/native-provider-adapter.mjs');
  assert.deepEqual([...caricati], []);
  let richieste = 0;
  const opzioni = {
    provider: 'anthropic', model: 'claude-sonnet-5', apiKey: 'test-only',
    body: { messages: [{ role: 'user', content: 'Prova' }] },
    fetchFn: async () => {
      richieste += 1;
      return Response.json({
        id: 'msg_1', type: 'message', role: 'assistant', model: 'claude-sonnet-5',
        content: [{ type: 'text', text: 'Ricevuto' }], stop_reason: 'end_turn', stop_sequence: null,
        usage: { input_tokens: 4, output_tokens: 1 },
      });
    },
  };
  await assert.rejects(nativeProviderResponse({ ...opzioni, apiKey: '' }), { code: 'PROVIDER_KEY_MISSING' });
  await assert.rejects(nativeProviderResponse({ ...opzioni, provider: 'ignoto' }), /Native provider not recognized/);
  await assert.rejects(nativeProviderResponse({ ...opzioni, signal: AbortSignal.abort() }), { name: 'AbortError' });
  assert.deepEqual([...caricati], []);
  const stop = new AbortController();
  const interrotto = nativeProviderResponse({ ...opzioni, signal: stop.signal });
  stop.abort();
  await assert.rejects(interrotto, { name: 'AbortError' });
  assert.equal(richieste, 0);
  const risposta = await nativeProviderResponse(opzioni);
  assert.equal((await risposta.json()).choices[0].message.content, 'Ricevuto');
  assert.equal(richieste, 1);
  assert.deepEqual([...caricati].sort(), ['@ai-sdk/anthropic', 'ai']);
});
