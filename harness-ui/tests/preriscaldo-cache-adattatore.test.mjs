/**
 * VELOCITA V1.2 (riga 309), giro di cura del 18/12/2026: l aggancio del preriscaldo nell adattatore (`runtime-owner-adapter.mjs`).
 * Solo Anthropic con la chiave API ricorda il prefisso; OpenRouter, un altro fornitore nativo e il piano (token) mai. E `rifai`, al momento
 * del preriscaldo, risolve di nuovo la destinazione: se nel frattempo non e piu Anthropic con la chiave, non rifa niente.
 * Nessuna rete: la fetch e finta, l indirizzo e 127.0.0.1.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { creaFetchMultiProvider } from '../src/runtime-owner-adapter.mjs';

const BASE = 'http://127.0.0.1:9/v1';
const ANTHROPIC = { fonte: 'anthropic', modelloRemoto: 'claude-finto-1', native: true, baseURL: BASE, apiKey: 'chiave-finta' };

async function giro(destinazione, { dipendenzeExtra = {} } = {}) {
  const agganci = [];
  let attuale = destinazione;
  const dipendenze = {
    preriscaldoCache: { avvolgi: (f, opzioni) => { agganci.push(opzioni); return f; } },
    leggiTokenDelPiano: async () => 'token-finto',
    ...dipendenzeExtra,
  };
  const rete = async () => new Response('{"type":"error","error":{"type":"invalid_request_error","message":"finto"}}', { status: 400, headers: { 'content-type': 'application/json' } });
  const f = creaFetchMultiProvider(rete, { dipendenze, risolvi: () => attuale, sessioneDelGiro: 'sessione-1' });
  try {
    const r = await f('https://openrouter.ai/api/v1/chat/completions', { method: 'POST',
      body: JSON.stringify({ model: 'anthropic/claude-finto-1', max_tokens: 10, messages: [{ role: 'user', content: 'ciao' }] }) });
    await r?.text?.().catch(() => {});
  } catch { /* conta solo l aggancio */ }
  return { agganci, cambia: (d) => { attuale = d; } };
}

test('aggancio: Anthropic con la chiave API ricorda il prefisso, con la sessione del giro', async () => {
  const { agganci } = await giro(ANTHROPIC);
  assert.equal(agganci.length, 1);
  assert.equal(agganci[0].sessione, 'sessione-1');
  assert.equal(typeof agganci[0].rifai, 'function');
});

test('aggancio: un altro fornitore nativo, OpenRouter e il piano mai', async () => {
  assert.equal((await giro({ ...ANTHROPIC, fonte: 'openai', modelloRemoto: 'gpt-finto' })).agganci.length, 0);
  assert.equal((await giro({ fonte: 'openrouter', modelloRemoto: 'anthropic/claude-finto-1', url: `${BASE}/chat/completions`, headers: {} })).agganci.length, 0);
  assert.equal((await giro({ ...ANTHROPIC, apiKey: null, tokenDelPiano: true })).agganci.length, 0);
});

test('rifai: con la destinazione ancora Anthropic e la chiave rifa intestazioni e indirizzo; altrimenti niente', async () => {
  const { agganci, cambia } = await giro(ANTHROPIC);
  const filo = await agganci[0].rifai();
  assert.ok(filo && filo.url.startsWith(BASE) && filo.url.endsWith('/messages'), JSON.stringify(filo?.url));
  cambia({ ...ANTHROPIC, apiKey: null, tokenDelPiano: true });
  assert.equal(await agganci[0].rifai(), null);
  cambia({ ...ANTHROPIC, fonte: 'openai' });
  assert.equal(await agganci[0].rifai(), null);
});
