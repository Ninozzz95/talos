/**
 * Riga 286 dell'owner (02/12/2026): Tencent Hy nel registro dei fornitori del PC.
 * Fonti: Hermes hermes-agent-2026-12-02/hermes_cli/auth.py:229 (base TokenHub, TOKENHUB_API_KEY),
 * plugins/model-providers/tencent-tokenhub/__init__.py:1-4 (compatibile OpenAI, reasoning_effort in cima),
 * hermes_cli/models_catalog_static.py:207 (hy4-preview, hy3). Nessuna chiamata di rete: il server finto vive su 127.0.0.1.
 */
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import test from 'node:test';

import {
  REGISTRO_FORNITORI, ID_CON_CREDENZIALE, ID_DESTINAZIONE_CHAT, ID_CATALOGO_IN_UI, ID_ADATTI_AL_TELEFONO, verificaRegistro, fornitore,
} from '../src/provider-registry.mjs';
import { createProviderCredentialStore } from '../src/provider-credential-store.mjs';
import { creaFetchMultiProvider } from '../src/runtime-owner-adapter.mjs';

test('TC-01 il registro ha Tencent Hy diretto: base TokenHub, chiave TOKENHUB_API_KEY, modelli Hy4 e Hy3', () => {
  const r = fornitore('tencent');
  assert.equal(r, REGISTRO_FORNITORI.tencent);
  assert.equal(r.etichetta, 'Tencent Hy');
  assert.equal(r.wire, 'openai-chat');
  assert.equal(r.baseUrl, 'https://tokenhub.tencentmaas.com/v1');
  assert.deepEqual([...r.auth.nomeVariabile], ['TOKENHUB_API_KEY']);
  assert.deepEqual([...r.envIndirizzo], ['TOKENHUB_BASE_URL']);
  assert.deepEqual(r.modelliDiRiserva.map((m) => m.id), ['hy4-preview', 'hy3']);
  assert.equal(r.modelloAusiliario, 'hy4-preview');
  assert.equal(r.richiestaCompatibile.ragionamento, 'effort');
  for (const elenco of [ID_CON_CREDENZIALE, ID_DESTINAZIONE_CHAT, ID_CATALOGO_IN_UI]) assert.ok(elenco.includes('tencent'));
  // il telefono arriva dopo: il segno resta spento finché il telefono non porta il record
  assert.equal(ID_ADATTI_AL_TELEFONO.includes('tencent'), false);
  assert.equal(verificaRegistro(), true);
});

test('TC-02 la richiesta verso Tencent ha la forma OpenAI: POST /chat/completions, Bearer, nome del modello senza prefisso', async (t) => {
  const ricevute = [];
  const server = createServer(async (req, res) => {
    const blocchi = []; for await (const b of req) blocchi.push(b);
    ricevute.push({ metodo: req.method, percorso: req.url, auth: req.headers.authorization, corpo: JSON.parse(Buffer.concat(blocchi).toString()) });
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ choices: [{ message: { role: 'assistant', content: 'fatto' }, finish_reason: 'stop' }],
      usage: { prompt_tokens: 5, completion_tokens: 1, total_tokens: 6 } }));
  });
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve); });
  t.after(() => new Promise((resolve) => { server.close(resolve); server.closeAllConnections(); }));
  assert.notEqual(server.address().port, 4174);
  const store = createProviderCredentialStore({ env: { TOKENHUB_API_KEY: 'credenziale-del-server-finto' } });
  store.setRuntime('tencent', { endpoint: `http://127.0.0.1:${server.address().port}` });
  const richiesta = creaFetchMultiProvider(fetch, { dipendenze: { leggiChiave: store.getKey, leggiRuntime: store.getRuntime } });
  const risposta = await richiesta('https://openrouter.ai/api/v1/chat/completions', { method: 'POST',
    body: JSON.stringify({ model: 'tencent:hy4-preview', messages: [{ role: 'user', content: 'Ciao' }], stream: false }) });
  assert.equal(risposta.status, 200);
  assert.equal(ricevute.length, 1);
  const [una] = ricevute;
  assert.equal(una.metodo, 'POST');
  assert.equal(una.percorso, '/chat/completions');
  assert.equal(una.auth, 'Bearer credenziale-del-server-finto');
  assert.equal(una.corpo.model, 'hy4-preview');
  assert.deepEqual(una.corpo.messages.at(-1), { role: 'user', content: 'Ciao' });
});

/* Cura della rilettura (19/12/2026): TokenHub accetta solo low, medium e high, e col ragionamento spento il campo non parte.
   Fonti: hermes-agent-2026-12-02/agent/reasoning_effort.py:243-247 (tokenhub_effort, clamp a low/medium/high) e
   plugins/model-providers/tencent-tokenhub/__init__.py:32-33 (enabled False: nessun campo). */
async function corpiVersoTencent(t, corpi) {
  const ricevuti = [];
  const server = createServer(async (req, res) => {
    const blocchi = []; for await (const b of req) blocchi.push(b);
    ricevuti.push(JSON.parse(Buffer.concat(blocchi).toString()));
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ choices: [{ message: { role: 'assistant', content: 'fatto' }, finish_reason: 'stop' }] }));
  });
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve); });
  t.after(() => new Promise((resolve) => { server.close(resolve); server.closeAllConnections(); }));
  const store = createProviderCredentialStore({ env: { TOKENHUB_API_KEY: 'credenziale-del-server-finto' } });
  store.setRuntime('tencent', { endpoint: `http://127.0.0.1:${server.address().port}` });
  const richiesta = creaFetchMultiProvider(fetch, { dipendenze: { leggiChiave: store.getKey, leggiRuntime: store.getRuntime } });
  for (const extra of corpi) {
    const risposta = await richiesta('https://openrouter.ai/api/v1/chat/completions', { method: 'POST',
      body: JSON.stringify({ model: extra.model ?? 'tencent:hy4-preview', messages: [{ role: 'user', content: 'Ciao' }], stream: false, ...extra }) });
    assert.equal(risposta.status, 200);
  }
  return ricevuti;
}

test('TC-03 max e xhigh partono come high, su Hy4 e su Hy3', async (t) => {
  const corpi = await corpiVersoTencent(t, [
    { reasoning_effort: 'max' }, { reasoning_effort: 'xhigh' },
    { model: 'tencent:hy3', reasoning_effort: 'max' }, { model: 'tencent:hy3', reasoning: { effort: 'xhigh' } },
  ]);
  assert.deepEqual(corpi.map((c) => c.reasoning_effort), ['high', 'high', 'high', 'high']);
});

test('TC-04 col ragionamento spento il corpo non porta reasoning_effort', async (t) => {
  const corpi = await corpiVersoTencent(t, [
    { reasoning_effort: 'none' }, { reasoning: { enabled: false } }, { model: 'tencent:hy3', reasoning_effort: 'none' },
  ]);
  for (const c of corpi) {
    assert.equal(Object.hasOwn(c, 'reasoning_effort'), false);
    assert.equal(Object.hasOwn(c, 'reasoning'), false);
  }
});

test('TC-05 low, medium e high partono come sono', async (t) => {
  const corpi = await corpiVersoTencent(t, [
    { reasoning_effort: 'low' }, { reasoning_effort: 'medium' }, { model: 'tencent:hy3', reasoning_effort: 'high' },
  ]);
  assert.deepEqual(corpi.map((c) => c.reasoning_effort), ['low', 'medium', 'high']);
});
