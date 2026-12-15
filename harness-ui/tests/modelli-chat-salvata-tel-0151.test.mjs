/*
 * Telefono 0.1.51.1 (giudice v3081-v3082, 02/12/2026): OpenAI spegne gpt-5-nano, gpt-5, gpt-5-mini e gpt-5-pro l'11/12/2026
 *   (developers.openai.com/api/docs/deprecations, riletta il 29/11/2026 e citata in `modelli-gpt5-famiglia-02c.test.mjs:3`).
 *   Una chat SALVATA prima di quel giorno porta nella sua testata l'id scelto allora. Questa prova segue la strada di una chat
 *   riaperta: la voce ripristinata (`provider: 'cloud'`, `modello` dalla testata) → `modelloDiSessionePerRete` (la lettura che ogni
 *   giro fa prima della rete) → il giro del nucleo (`chiamaConRitenta`) → il trasporto multi-fornitore del server
 *   (`creaFetchMultiProvider`) → un monte finto che risponde 404 `model_not_found` a ogni modello spento, come farà OpenAI.
 *   Il telefono fa girare lo stesso server (pacchetto r4 da `harness-ui/src`, `mobile/scripts/kernel-r4/copia-r4.mjs:24`).
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { modelloDiSessionePerRete } from '../src/session-registry.mjs';
import { chiamaConRitenta } from '../src/kernel/talosHarness.mjs';
import { creaFetchMultiProvider } from '../src/runtime-owner-adapter.mjs';
import { createProviderCredentialStore } from '../src/provider-credential-store.mjs';

const SPENTO = /^(?:openai\/)?gpt-5(?:-nano|-mini|-pro)?(?:-20\d\d-\d\d-\d\d)?$/u;

const sse = (model) => [
  { type: 'response.created', response: { id: 'r1', created_at: 0, model } },
  { type: 'response.output_item.added', output_index: 0, item: { type: 'message', id: 'msg_1', role: 'assistant', status: 'in_progress', content: [] } },
  { type: 'response.output_text.delta', item_id: 'msg_1', output_index: 0, content_index: 0, delta: 'ok' },
  { type: 'response.output_item.done', output_index: 0, item: { type: 'message', id: 'msg_1', role: 'assistant', status: 'completed', content: [{ type: 'output_text', text: 'ok', annotations: [] }] } },
  { type: 'response.completed', response: { id: 'r1', created_at: 0, model, output: [], usage: { input_tokens: 5, output_tokens: 2 } } },
].map((e) => `data: ${JSON.stringify(e)}\n\n`).join('');

function monteFinto() {
  const modelli = [];
  const fetchFn = async (url, init) => {
    const corpo = JSON.parse(init.body);
    modelli.push(corpo.model);
    if (SPENTO.test(corpo.model)) {
      return Response.json({ error: { message: `The model \`${corpo.model}\` does not exist.`, type: 'invalid_request_error', code: 'model_not_found' } }, { status: 404 });
    }
    if (/\/responses$/u.test(String(url))) {
      if (corpo.stream !== true) {
        return Response.json({ id: 'resp_1', object: 'response', created_at: 1, status: 'completed', model: corpo.model,
          output: [{ type: 'message', id: 'msg_1', role: 'assistant', status: 'completed', content: [{ type: 'output_text', text: 'ok', annotations: [] }] }],
          usage: { input_tokens: 1, output_tokens: 1, total_tokens: 2 } });
      }
      return new Response(sse(corpo.model), { headers: { 'content-type': 'text/event-stream' } });
    }
    return Response.json({ id: 'c1', object: 'chat.completion', model: corpo.model,
      choices: [{ index: 0, message: { role: 'assistant', content: 'ok' }, finish_reason: 'stop' }], usage: { prompt_tokens: 1, completion_tokens: 1 } });
  };
  return { modelli, fetchFn };
}

async function riapriEManda(modelloSalvato) {
  const voceRipristinata = { provider: 'cloud', modello: modelloSalvato };
  const perRete = modelloDiSessionePerRete(voceRipristinata);
  assert.equal(perRete, modelloSalvato, 'la testata salvata arriva intera alla lettura del giro');
  const m = monteFinto();
  /* Il trasporto si compone come nel server (`runtime-owner-adapter.mjs`, `creaFetchMultiProvider(fetchResiliente, { providerStore, … })`):
   * con il portachiavi dei fornitori OpenRouter passa da `instradaOpenRouter`, che riscrive il modello. Chiavi finte, mai vere. */
  const store = createProviderCredentialStore({ env: { OPENAI_API_KEY: 'local-fixture', OPENROUTER_API_KEY: 'local-fixture' } });
  for (const p of ['openai', 'openrouter']) store.setRuntime(p, { endpoint: `http://127.0.0.1:9/${p}` });
  const trasporto = creaFetchMultiProvider(m.fetchFn, {
    providerStore: store,
    dipendenze: { leggiChiave: (p) => store.getKey(p), leggiRuntime: (p) => store.getRuntime(p) },
  });
  await chiamaConRitenta({ modello: perRete, chiave: 'unused', messaggi: [{ role: 'user', content: 'Ciao.' }], attrezzi: [],
    tentativiMassimi: 1, fetchDiRete: trasporto, dormi: async () => {} });
  return m.modelli;
}

for (const [salvato, atteso] of [
  ['openai:gpt-5-mini', 'gpt-6.1-terra'],
  ['openai:gpt-5-nano', 'gpt-6-luna'],
  ['openai:gpt-5', 'gpt-6.2-sol'],
  ['openai/gpt-5-mini', 'openai/gpt-6.1-terra'],
]) {
  test(`TEL-0151-SALVATA ${salvato}: la chat salvata si riapre e va sul filo come ${atteso}, senza 404`, async () => {
    assert.deepEqual(await riapriEManda(salvato), [atteso]);
  });
}

test('TEL-0151-SALVATA al contrario: una chat salvata con un modello vivo va sul filo come scritta', async () => {
  assert.deepEqual(await riapriEManda('openai:gpt-6.1-terra'), ['gpt-6.1-terra']);
  assert.deepEqual(await riapriEManda('openai:gpt-5.4-mini'), ['gpt-5.4-mini']);
});
