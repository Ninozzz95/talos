/*
 * CURA-029 (LISTA 0.2.8 row 84, old defect). Test 0 of 14/12/2026, step h: OpenRouter answered 402 `in_flight_budget_exhausted` to a
 * single chat (nothing else of TALOS was running) and the person read «The budget is temporarily taken by requests in progress or just
 * finished.» — never that the credit was low, never how to add it, while OpenRouter's own message ended with «or add credits».
 * OpenRouter refuses when the credit left, minus what the requests in progress have reserved, does not cover this request's reserve:
 *   - with another TALOS request to the same provider still open (sending or streaming), the budget really is taken: the old sentence;
 *   - with nothing else open, waiting frees nothing: the credit is too low for this request, and the sentence says so and what to do.
 * The 028 mechanics stay as they are (same code, same class, same transport ladder and the kernel's single resume).
 * Fake fetch in this process only: no network, no real key.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { creaFetchMultiProvider } from '../src/runtime-owner-adapter.mjs';
import { createProviderCredentialStore } from '../src/provider-credential-store.mjs';
import { chiamaConRitenta } from '../src/kernel/talosHarness.mjs';

const inVolo = JSON.stringify({ error: { code: 402,
  message: 'This request would exceed your available credits given your current in-flight requests. Retry after in-flight requests settle, or add credits.',
  metadata: { reason: 'in_flight_budget_exhausted', limit_source: 'openrouter_in_flight_budget', remedy_hint: 'retry_after_in_flight_settles' } } });
const FRASE_BUDGET = /^The budget is temporarily taken by requests in progress or just finished\.$/u;
const FRASE_CREDITO = /^Your OpenRouter credit is too low for this request: add credit on the OpenRouter site, under Settings, Credits, or choose a cheaper model\.$/u;

/** A fake provider: the POSTs listed in `aperte` answer 200 with a stream that stays open until closed; every other POST gets the 402. */
function filoFinto() {
  const aperte = new Set();
  const flussi = [];
  let n = 0;
  const fetchFinto = async (url, init = {}) => {
    if (String(init.method ?? 'GET').toUpperCase() !== 'POST') return new Response('{"data":[]}', { status: 200, headers: { 'Content-Type': 'application/json' } });
    n += 1;
    if (aperte.has(n)) {
      let ctl;
      /* a first SSE comment right away: the wrapper's queue fills and no read stays pending, so only cancel() can free the place */
      const corpo = new ReadableStream({ start(c) { ctl = c; c.enqueue(new TextEncoder().encode(': open\n\n')); } });
      flussi.push({ chiudi: () => { ctl.enqueue(new TextEncoder().encode('data: [DONE]\n\n')); ctl.close(); } });
      return new Response(corpo, { status: 200, headers: { 'Content-Type': 'text/event-stream' } });
    }
    return new Response(inVolo, { status: 402, headers: { 'Content-Type': 'application/json' } });
  };
  const chiavi = new Map();
  const store = createProviderCredentialStore({ env: { OPENROUTER_API_KEY: 'cura029-solo-locale' },
    keyring: { get: (s, k) => chiavi.get(`${s}:${k}`), set: (s, k, v) => { chiavi.set(`${s}:${k}`, v); return true; },
      remove: (s, k) => { chiavi.delete(`${s}:${k}`); return true; } } });
  store.setRuntime('openrouter', { endpoint: 'http://127.0.0.1:5140/openrouter' });
  store.setRuntime('lmstudio', { endpoint: 'http://127.0.0.1:5140/v1' });
  store.aggiungiChiave('lmstudio', 'cura029-ponte-locale');
  const trasporto = creaFetchMultiProvider(fetchFinto, { providerStore: store,
    dipendenze: { leggiChiave: p => store.getKey(p), leggiRuntime: p => store.getRuntime(p) } });
  return { aperte, flussi, trasporto, inviate: () => n };
}

const chiama = (filo, modello) => chiamaConRitenta({ modello, chiave: 'unused-local-only', messaggi: [{ role: 'user', content: 'ciao' }],
  attrezzi: [], maxOutputTokens: 2048, fetchDiRete: filo.trasporto, dormi: async () => {}, caso: () => 0 }).then(
  () => assert.fail('the 402 must stop the call'), e => e);
const apri = (filo, modello) => filo.trasporto('https://openrouter.ai/api/v1/chat/completions', { method: 'POST',
  body: JSON.stringify({ model: modello, stream: true, messages: [{ role: 'user', content: 'altro' }] }) });

for (const modello of ['anthropic/claude-sonnet-5', 'lmstudio:anthropic/claude-sonnet-5']) {
  test(`CURA029-A1 (${modello}): nothing else open ⇒ the 402 in flight says the credit is too low and how to add it`, async () => {
    const filo = filoFinto();
    const e = await chiama(filo, modello);
    assert.match(e.message, FRASE_CREDITO, `${e.code}: ${e.message}`);
    // 028 untouched: same code, class and status for the kernel's resume and the cards
    assert.equal(e.code, 'PROVIDER_BUDGET_OCCUPIED'); assert.equal(e.classe, 'budget-occupato'); assert.equal(e.stato, 402);
    assert.equal(e.creditoBasso, true);
  });

  test(`CURA029-A2 (${modello}): another request still streaming ⇒ the budget really is taken; once it ends, the credit sentence`, async () => {
    const filo = filoFinto();
    filo.aperte.add(1);
    const prima = await apri(filo, modello);
    assert.equal(prima.status, 200);
    const e = await chiama(filo, modello);
    assert.match(e.message, FRASE_BUDGET, `${e.code}: ${e.message}`);
    assert.notEqual(e.creditoBasso, true);
    // the open stream finishes (read to the end): nothing of TALOS is in flight any more
    filo.flussi[0].chiudi();
    await prima.text();
    const dopo = await chiama(filo, modello);
    assert.match(dopo.message, FRASE_CREDITO, `${dopo.code}: ${dopo.message}`);
  });
}

test('CURA029-A3: a stream cancelled by its reader releases its place too', async () => {
  const filo = filoFinto();
  filo.aperte.add(1);
  const prima = await apri(filo, 'anthropic/claude-sonnet-5');
  assert.match((await chiama(filo, 'anthropic/claude-sonnet-5')).message, FRASE_BUDGET);
  await new Promise((fatto) => setTimeout(fatto, 0)); // the first chunk is queued, nothing is being read
  await prima.body.cancel();
  assert.match((await chiama(filo, 'anthropic/claude-sonnet-5')).message, FRASE_CREDITO);
});

test('CURA029-A4: a request to ANOTHER provider still open does not count as in flight for OpenRouter', async () => {
  const filo = filoFinto();
  filo.aperte.add(1);
  const prima = await apri(filo, 'lmstudio:anthropic/claude-sonnet-5');
  assert.equal(prima.status, 200);
  assert.match((await chiama(filo, 'anthropic/claude-sonnet-5')).message, FRASE_CREDITO);
  await prima.body.cancel();
});
