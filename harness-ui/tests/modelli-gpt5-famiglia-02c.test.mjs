/*
 * Coda API 02c (29/11/2026, giudice v2897-v2898): OpenAI spegne gpt-5, gpt-5-mini e gpt-5-pro l'11/12/2026
 *   (developers.openai.com/api/docs/deprecations, «Upcoming deprecations», avviso del Jun 11, 2026, riletta il 29/11/2026):
 *   «Dec 11, 2026 | gpt-5, gpt-5-2025-08-07 | Deprecated | gpt-6.1-sol»,
 *   «Dec 11, 2026 | gpt-5-mini, gpt-5-mini-2025-08-07 | Deprecated | gpt-6.1-terra»,
 *   «Dec 11, 2026 | gpt-5-pro, gpt-5-pro-2025-10-06 | Deprecated | gpt-6.1-sol (reasoning.mode: pro) in the Responses API».
 *   Come per gpt-5-nano (lavoro 02, `modelli-nano-migrazione-026.test.mjs`), un id SALVATO va al sostituto nella lettura unica
 *   dell'id (`separaFonteModello`); per il pro il modo arriva fino al corpo Responses. Monte finto locale, nessuna chiave vera.
 * Riga 289 (02/12/2026): la pagina riletta dà ora gpt-6.2-sol per gpt-5 e gpt-5-pro; le attese seguono
 *   (`modelli-ritirati-o3-62sol-289.test.mjs`). FAM-03 e FAM-05 tengono gpt-6.1-sol: lì è un modello vivo, non un sostituto.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { separaFonteModello, risolviDestinazioneModello } from '../src/model-destination.mjs';
import { destinazioneDellaSecondaria, creaFetchMultiProvider } from '../src/runtime-owner-adapter.mjs';
import { nativeProviderResponse } from '../src/native-provider-adapter.mjs';
import { chiediMiglioramentoAlProvider } from '../src/prompt-enhancer-provider.mjs';
import { createProviderCredentialStore } from '../src/provider-credential-store.mjs';
import { chiamaConRitenta } from '../src/kernel/talosHarness.mjs';

const PRO = { modoRagionamento: 'pro' };

test('FAM-01 rosso prima: i tre nomi, le loro date fisse e gli id OpenRouter escono come i sostituti ufficiali', () => {
  for (const [id, atteso] of [
    ['openai:gpt-5', { fonte: 'openai', modelloRemoto: 'gpt-6.2-sol' }],
    ['openai:gpt-5-2025-08-07', { fonte: 'openai', modelloRemoto: 'gpt-6.2-sol' }],
    ['openai:gpt-5-mini', { fonte: 'openai', modelloRemoto: 'gpt-6.1-terra' }],
    ['openai:gpt-5-mini-2025-08-07', { fonte: 'openai', modelloRemoto: 'gpt-6.1-terra' }],
    ['openai:gpt-5-pro', { fonte: 'openai', modelloRemoto: 'gpt-6.2-sol', ...PRO }],
    ['openai:gpt-5-pro-2025-10-06', { fonte: 'openai', modelloRemoto: 'gpt-6.2-sol', ...PRO }],
    ['openai/gpt-5', { fonte: 'openrouter', modelloRemoto: 'openai/gpt-6.2-sol' }],
    ['openai/gpt-5-mini', { fonte: 'openrouter', modelloRemoto: 'openai/gpt-6.1-terra' }],
    ['openai/gpt-5-pro', { fonte: 'openrouter', modelloRemoto: 'openai/gpt-6.2-sol' }],
    ['openrouter:openai/gpt-5-mini', { fonte: 'openrouter', modelloRemoto: 'openai/gpt-6.1-terra' }],
    ['openai:gpt-5-nano', { fonte: 'openai', modelloRemoto: 'gpt-6-luna' }],
  ]) assert.deepEqual(separaFonteModello(id), atteso, id);
});

test('FAM-02 la strada vera: destinazione e riassunto leggero salvati coi tre nomi vanno ai sostituti, il modo pro solo dal pro', () => {
  const dipendenze = { leggiChiave: () => 'test-only-key', leggiRuntime: () => ({ endpoint: 'http://127.0.0.1:9/v1' }) };
  const pro = risolviDestinazioneModello('openai:gpt-5-pro', dipendenze);
  assert.equal(pro.modelloRemoto, 'gpt-6.2-sol');
  assert.equal(pro.native, true);
  assert.equal(pro.modoRagionamento, 'pro');
  const sol = risolviDestinazioneModello('openai:gpt-5', dipendenze);
  assert.equal(sol.modelloRemoto, 'gpt-6.2-sol');
  assert.equal(Object.hasOwn(sol, 'modoRagionamento'), false);
  assert.deepEqual(destinazioneDellaSecondaria({ modello: 'openai:gpt-5-mini', modelloProprio: true }), { provider: 'openai', model: 'gpt-6.1-terra' });
});

const sse = (model) => [
  { type: 'response.created', response: { id: 'r1', created_at: 0, model } },
  { type: 'response.completed', response: { id: 'r1', created_at: 0, model, output: [], usage: { input_tokens: 5, output_tokens: 2 } } },
].map((e) => `data: ${JSON.stringify(e)}\n\n`).join('');

/** Il monte finto: 404 a ogni modello spento, e ricorda i corpi Responses arrivati. */
function monteFinto() {
  const corpi = [];
  const fetchFn = async (url, init) => {
    const corpo = JSON.parse(init.body);
    corpi.push({ url: String(url), corpo });
    if (/^gpt-5(?:-mini|-pro)?(?:-20\d\d-\d\d-\d\d)?$/u.test(corpo.model)) {
      return Response.json({ error: { message: `The model \`${corpo.model}\` does not exist.`, type: 'invalid_request_error', code: 'model_not_found' } }, { status: 404 });
    }
    if (corpo.stream !== true) {
      return Response.json({ id: 'resp_1', object: 'response', created_at: 1, status: 'completed', model: corpo.model,
        output: [{ type: 'message', id: 'msg_1', role: 'assistant', status: 'completed', content: [{ type: 'output_text', text: 'ok', annotations: [] }] }],
        usage: { input_tokens: 1, output_tokens: 1, total_tokens: 2 } });
    }
    return new Response(sse(corpo.model), { headers: { 'content-type': 'text/event-stream' } });
  };
  return { corpi, fetchFn };
}

test('FAM-03 il filo Responses: gpt-6.1-sol col modo pro solo quando è chiesto, il resto del ragionamento intatto', async () => {
  const m = monteFinto();
  const corpo = { messages: [{ role: 'user', content: 'Ciao.' }], stream: true, reasoning_effort: 'high' };
  await (await nativeProviderResponse({ provider: 'openai', model: 'gpt-6.1-sol', modoRagionamento: 'pro', apiKey: 'test-only-key', body: corpo, fetchFn: m.fetchFn })).text();
  await (await nativeProviderResponse({ provider: 'openai', model: 'gpt-6.1-sol', apiKey: 'test-only-key', body: corpo, fetchFn: m.fetchFn })).text();
  assert.equal(m.corpi.length, 2);
  assert.match(m.corpi[0].url, /\/responses$/u);
  assert.equal(m.corpi[0].corpo.model, 'gpt-6.1-sol');
  assert.equal(m.corpi[0].corpo.reasoning.mode, 'pro');
  assert.equal(m.corpi[0].corpo.reasoning.effort, 'high', 'lo sforzo chiesto resta');
  assert.equal(Object.hasOwn(m.corpi[1].corpo.reasoning ?? {}, 'mode'), false, 'senza pro nessun modo');
});

/** Un archivio delle chiavi come quello dell'app, col portachiavi in memoria e una chiave finta: la chiamata passa da `eseguiConFallback`. */
function archivioFinto() {
  const custodia = new Map();
  const store = createProviderCredentialStore({
    env: { OPENAI_API_KEY: 'test-only-key', OPENROUTER_API_KEY: 'test-only-key' },
    keyring: { get: (s, k) => custodia.get(`${s}:${k}`) ?? null, set: (s, k, v) => { custodia.set(`${s}:${k}`, v); return true; }, remove: (s, k) => { custodia.delete(`${s}:${k}`); return true; } },
  });
  store.setRuntime('openai', { endpoint: 'http://127.0.0.1:9/v1' });
  store.setRuntime('openrouter', { endpoint: 'http://127.0.0.1:9/openrouter/v1' });
  return store;
}

/* Controllo 02c (ALTO e MEDIO, 02/12/2026): la FAM-04 di prima creava il trasporto SENZA archivio, prendeva la strada corta
   (`creaFetchInstradata`) e non vedeva che sulla strada dell'app il ripiego ricostruiva l'id come `openai:gpt-6.1-sol` e perdeva il modo pro. */
for (const [salvato, modello, modo] of [['openai:gpt-5-pro', 'gpt-6.2-sol', 'pro'], ['openai:gpt-5-mini', 'gpt-6.1-terra', null]]) {
  for (const [strada, extra, sessione] of [['giro', {}, salvato], ['secondaria', { secondaria: true }, salvato],
    ['secondaria propria', { secondaria: true, modelloProprio: true }, salvato], ['giro senza modello di sessione', {}, null]]) {
    test(`FAM-04 la strada dell app (kernel e archivio delle chiavi), ${strada}: ${salvato} salvato arriva a ${modello}${modo ? ' in modo pro' : ' senza modo'}`, async () => {
      const m = monteFinto();
      const store = archivioFinto();
      const trasporto = creaFetchMultiProvider(m.fetchFn, { providerStore: store, modelloSessione: sessione, onConsumoFornitore: async () => {},
        dipendenze: { leggiChiave: (p) => store.getKey(p), leggiRuntime: (p) => store.getRuntime(p) } });
      assert.equal(typeof trasporto.eseguiConFallback, 'function', 'la strada col ripiego, come nell app');
      const esito = await chiamaConRitenta({ modello: salvato, chiave: 'unused-local-only', messaggi: [{ role: 'user', content: 'Ciao.' }],
        attrezzi: [], maxOutputTokens: 64, fetchDiRete: trasporto, dormi: async () => {}, caso: () => 0, tentativiMassimi: 1, ...extra });
      assert.deepEqual(m.corpi.map((c) => [c.corpo.model, c.corpo.reasoning?.mode ?? null]), [[modello, modo]]);
      assert.equal(esito.modelloEffettivo, modello, 'a schermo e nel conto il modello che ha risposto davvero');
    });
  }
}

test('FAM-04c al contrario: una riserva della catena resta il SUO modello, senza modo pro, anche sullo stesso fornitore e nella secondaria dopo', async () => {
  const m = monteFinto();
  const fetchFn = async (url, init) => {
    const corpo = JSON.parse(init.body);
    if (String(url).includes('/openrouter/') || corpo.model === 'gpt-6.2-sol') {
      m.corpi.push({ url: String(url), corpo });
      return new Response('Service unavailable', { status: 503 });
    }
    return m.fetchFn(url, init);
  };
  const store = archivioFinto();
  const cambi = [];
  const trasporto = creaFetchMultiProvider(fetchFn, { providerStore: store, modelloSessione: 'openai:gpt-5-pro', onConsumoFornitore: async () => {},
    onCambioFornitore: async (e) => { cambi.push(`${e.effettivo.provider}:${e.effettivo.model}`); },
    /* la prima riserva ha lo STESSO nome del sostituto su un altro fornitore: resta sul suo fornitore, non torna all'id salvato */
    fallbackProviders: [{ provider: 'openrouter', model: 'gpt-6.2-sol' }, { provider: 'openai', model: 'gpt-6-luna' }],
    dipendenze: { leggiChiave: (p) => store.getKey(p), leggiRuntime: (p) => store.getRuntime(p) } });
  const chiamata = { modello: 'openai:gpt-5-pro', chiave: 'unused-local-only', messaggi: [{ role: 'user', content: 'Ciao.' }],
    attrezzi: [], maxOutputTokens: 64, fetchDiRete: trasporto, dormi: async () => {}, caso: () => 0, tentativiMassimi: 1 };
  const esito = await chiamaConRitenta(chiamata);
  assert.deepEqual(cambi, ['openrouter:gpt-6.2-sol', 'openai:gpt-6-luna']);
  assert.deepEqual(m.corpi.map((c) => [c.url.includes('/openrouter/') ? 'openrouter' : 'openai', c.corpo.model, c.corpo.reasoning?.mode ?? null]),
    [['openai', 'gpt-6.2-sol', 'pro'], ['openrouter', 'gpt-6.2-sol', null], ['openai', 'gpt-6-luna', null]], 'ogni tentativo sul suo fornitore');
  assert.equal(esito.modelloEffettivo, 'gpt-6-luna');
  const ultimo = m.corpi.at(-1).corpo;
  assert.deepEqual([ultimo.model, ultimo.reasoning?.mode ?? null], ['gpt-6-luna', null], 'la riserva sullo stesso fornitore non eredita il modo pro');
  await chiamaConRitenta({ ...chiamata, secondaria: true });
  const secondaria = m.corpi.at(-1).corpo;
  assert.deepEqual([secondaria.model, secondaria.reasoning?.mode ?? null], ['gpt-6-luna', null], 'la secondaria va al fornitore attivo, col suo modello');
});

test('FAM-04b la strada corta senza archivio: col monte che risponde 404 ai modelli spenti, chi ha salvato gpt-5-pro o gpt-5-mini riesce', async () => {
  for (const [salvato, modello, modo] of [['openai:gpt-5-pro', 'gpt-6.2-sol', 'pro'], ['openai:gpt-5-mini', 'gpt-6.1-terra', undefined]]) {
    const m = monteFinto();
    const trasporto = creaFetchMultiProvider(m.fetchFn, { dipendenze: { leggiChiave: () => 'test-only-key', leggiRuntime: () => ({ endpoint: 'http://127.0.0.1:9/v1' }) } });
    const risposta = await trasporto('http://127.0.0.1:9/v1/chat/completions', { method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ model: salvato, messages: [{ role: 'user', content: 'Ciao.' }], stream: true }) });
    assert.equal(risposta.status, 200, salvato);
    await risposta.text();
    assert.deepEqual(m.corpi.map((c) => c.corpo.model), [modello], salvato);
    assert.equal(m.corpi[0].corpo.reasoning?.mode, modo, salvato);
  }
});

test('FAM-06 l\'altra porta nativa, il riscrittore della richiesta: gpt-5-pro salvato va a gpt-6.2-sol in modo pro', async () => {
  const m = monteFinto();
  const providerStore = { getKey: () => 'test-only-key', getRuntime: () => ({ endpoint: 'http://127.0.0.1:9/v1' }) };
  await chiediMiglioramentoAlProvider({ modello: 'openai:gpt-5-pro', messaggi: [{ role: 'user', content: 'Ciao.' }], providerStore, fetchFn: m.fetchFn });
  assert.deepEqual(m.corpi.map((c) => [c.corpo.model, c.corpo.reasoning?.mode]), [['gpt-6.2-sol', 'pro']]);
});

test('FAM-05 al contrario: gli id fuori dalla lista restano come scritti', () => {
  for (const [id, atteso] of [
    ['openai:gpt-6.1-sol', { fonte: 'openai', modelloRemoto: 'gpt-6.1-sol' }],
    ['openai:gpt-5.1', { fonte: 'openai', modelloRemoto: 'gpt-5.1' }],
    ['openai:gpt-5-mini-x', { fonte: 'openai', modelloRemoto: 'gpt-5-mini-x' }],
    ['openai:gpt-5-pro-2025-08-07', { fonte: 'openai', modelloRemoto: 'gpt-5-pro-2025-08-07' }],
    ['openai:GPT-5', { fonte: 'openai', modelloRemoto: 'GPT-5' }],
    ['openai:gpt-5-chat-latest', { fonte: 'openai', modelloRemoto: 'gpt-5-chat-latest' }],
    ['openai/gpt-5-2025-08-07', { fonte: 'openrouter', modelloRemoto: 'openai/gpt-5-2025-08-07' }],
    ['openai/gpt-5.1', { fonte: 'openrouter', modelloRemoto: 'openai/gpt-5.1' }],
    ['gpt-5', { fonte: 'openrouter', modelloRemoto: 'gpt-5' }],
    ['openrouter:gpt-5-pro', { fonte: 'openrouter', modelloRemoto: 'gpt-5-pro' }],
    ['deepinfra:openai/gpt-5', { fonte: 'deepinfra', modelloRemoto: 'openai/gpt-5' }],
    ['local:gpt-5-mini', { fonte: 'local', modelloRemoto: 'gpt-5-mini' }],
  ]) assert.deepEqual(separaFonteModello(id), atteso, id);
});
