/*
 * CURA-028, second round (LISTA 0.2.8 row 38; judge, 14/12/2026 09:28). On OpenRouter the 402 `in_flight_budget_exhausted` is transient
 * for the transport: its retry ladder sends 1 + ritentativiDiSerie() requests at the same cap. After the ladder the kernel resumes ONCE at
 * half the cap; that resume must be ONE request, never a second ladder (first round, measured: 11 + 11 without Retry-After).
 * Bound from the judge: after the first 402, at most 1 + 10 + 1 requests on OpenRouter and 1 + 1 on the bridge (`lmstudio`, where the
 * transport does not retry). This file COUNTS the requests that reach a fake fetch, with and without Retry-After, on both wires.
 * The ladder's real waits (500 ms doubled, up to 32 s) run on node:test mock timers, so a ladder takes milliseconds, not minutes:
 * the kernel imports `setTimeout` from node:timers/promises, and `syncBuiltinESMExports` carries the mock into that live binding.
 * No network, no real key: the fake fetch lives in this process.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { syncBuiltinESMExports } from 'node:module';
import { creaFetchMultiProvider } from '../src/runtime-owner-adapter.mjs';
import { createProviderCredentialStore } from '../src/provider-credential-store.mjs';
import { RITENTATIVI_DI_SERIE, ritentativiDiSerie, talosLavora } from '../src/kernel/talosHarness.mjs';
import { cartellaDiProva } from './aiuto/cartelle-di-prova.mjs';

const inVolo = JSON.stringify({ error: { code: 402,
  message: 'This request would exceed your available credits given your current in-flight requests. Retry after in-flight requests settle, or add credits.',
  metadata: { reason: 'in_flight_budget_exhausted', limit_source: 'openrouter_in_flight_budget', remedy_hint: 'retry_after_in_flight_settles' } } });
// CURA-029 (LISTA 0.2.8 row 84): with no other TALOS request open the 402 in flight is the credit too low for this request,
// and the sentence says so (same code and class: the 028 resume is unchanged). With one open: cura-029-402-credito-basso.test.mjs.
const FRASE_BUDGET = /^Your OpenRouter credit is too low for this request: add credit on the OpenRouter site, under Settings, Credits, or choose a cheaper model\.$/u;

/** A fake provider that refuses every POST with the in-flight 402, counting the `max_tokens` of each request that reached it. */
function filoFinto(retryAfter, copione = () => null) {
  const tetti = [];
  const fetchFinto = async (url, init = {}) => {
    if (String(init.method ?? 'GET').toUpperCase() !== 'POST') return new Response('{"data":[]}', { status: 200, headers: { 'Content-Type': 'application/json' } });
    tetti.push(JSON.parse(String(init.body)).max_tokens);
    const scritta = copione(tetti.length, tetti.at(-1));
    if (scritta) return scritta;
    return new Response(inVolo, { status: 402, headers: { 'Content-Type': 'application/json', ...(retryAfter === null ? {} : { 'Retry-After': retryAfter }) } });
  };
  const chiavi = new Map();
  const store = createProviderCredentialStore({ env: { OPENROUTER_API_KEY: 'cura028-solo-locale' },
    keyring: { get: (s, k) => chiavi.get(`${s}:${k}`), set: (s, k, v) => { chiavi.set(`${s}:${k}`, v); return true; },
      remove: (s, k) => { chiavi.delete(`${s}:${k}`); return true; } } });
  store.setRuntime('openrouter', { endpoint: 'http://127.0.0.1:4995/openrouter' });
  store.setRuntime('lmstudio', { endpoint: 'http://127.0.0.1:4995/v1' });
  store.aggiungiChiave('lmstudio', 'cura028-ponte-locale');
  const trasporto = creaFetchMultiProvider(fetchFinto, { providerStore: store,
    dipendenze: { leggiChiave: p => store.getKey(p), leggiRuntime: p => store.getRuntime(p) } });
  return { tetti, trasporto };
}

/** One real kernel turn; the mocked clock is pumped from real `setImmediate` turns until the turn settles. */
async function turnoContato(t, { modello, retryAfter, riserva = 8192, copione }) {
  const filo = filoFinto(retryAfter, copione);
  const cartella = cartellaDiProva('talos-cura028-conta-');
  t.mock.timers.enable({ apis: ['setTimeout'] });
  syncBuiltinESMExports();
  t.after(() => { t.mock.timers.reset(); syncBuiltinESMExports(); });
  let finito = false; let errore = null; const eventi = [];
  const giro = talosLavora({ cartella, task: { consegna: 'rispondi soltanto: fatto' }, modello, chiave: 'unused-local-only',
    fetchDiRete: filo.trasporto, contextHooks: { prepare: async ({ messages }) => ({ messages, measurement: { responseReserve: riserva } }) },
    onDelta: () => {}, onGiro: e => { eventi.push(e); } }).catch(e => { errore = e; }).finally(() => { finito = true; });
  for (let passi = 0; !finito && passi < 20_000; passi += 1) { await new Promise(r => setImmediate(r)); t.mock.timers.tick(1_000); }
  await giro;
  return { errore, tetti: filo.tetti, eventi };
}
/** Third round: the resume waits at most 2 s, even when the provider asks for 30 (judge, 14/12: kills the reviewer's R4). */
const attesaDellaRipresa = g => g.eventi.filter(e => e.tipo === 'provider-retry' && e.fase === 'attesa' && e.tentativiMassimi === 2).map(e => e.attesaMs);

test('CURA028-CONTA: the default ladder is the one the bound is written for (1 + 10)', () => {
  assert.equal(RITENTATIVI_DI_SERIE, 10);
  assert.equal(ritentativiDiSerie(), 10, 'TALOS_MAX_RETRIES must not be set while these tests run');
});

for (const retryAfter of [null, '1', '30']) {
  const conOSenza = retryAfter === null ? 'without Retry-After' : `with Retry-After ${retryAfter}`;

  test(`CURA028-CONTA OpenRouter ${conOSenza}: one ladder at the same cap, then ONE request at half the cap — at most 12`, async t => {
    const g = await turnoContato(t, { modello: 'anthropic/claude-sonnet-5', retryAfter });
    assert.equal(g.errore?.code, 'PROVIDER_BUDGET_OCCUPIED', String(g.errore?.message));
    assert.match(String(g.errore?.message), FRASE_BUDGET);
    assert.ok(g.tetti.length <= 1 + 10 + 1, `${g.tetti.length} requests after the first 402: ${g.tetti}`);
    assert.deepEqual(g.tetti, [...Array(1 + ritentativiDiSerie()).fill(8192), 4096]);
    assert.deepEqual(attesaDellaRipresa(g), [2_000]);
  });

  test(`CURA028-CONTA bridge (lmstudio) ${conOSenza}: one request, then ONE at half the cap — at most 2`, async t => {
    const g = await turnoContato(t, { modello: 'lmstudio:anthropic/claude-sonnet-5', retryAfter, riserva: 16_000 });
    assert.equal(g.errore?.code, 'PROVIDER_BUDGET_OCCUPIED', String(g.errore?.message));
    assert.match(String(g.errore?.message), FRASE_BUDGET);
    assert.ok(g.tetti.length <= 2, `${g.tetti.length} requests after the first 402: ${g.tetti}`);
    assert.deepEqual(g.tetti, [16_000, 8_000]);
    assert.deepEqual(attesaDellaRipresa(g), [2_000]);
  });
}

/** An answer in the stream, as OpenRouter sends it (`text/event-stream`, `[DONE]` at the end). */
const flusso = testo => new Response(`data: ${JSON.stringify({ choices: [{ delta: { role: 'assistant', content: testo }, finish_reason: 'stop' }] })}\n\n`
  + `data: ${JSON.stringify({ choices: [], usage: { prompt_tokens: 10, completion_tokens: 2, total_tokens: 12 } })}\n\ndata: [DONE]\n\n`,
{ status: 200, headers: { 'Content-Type': 'text/event-stream' } });
const limite429 = () => new Response(JSON.stringify({ error: { code: 429, message: 'Rate limit exceeded' } }), { status: 429, headers: { 'Content-Type': 'application/json' } });

test('CURA028-CONTA OpenRouter: the single-shot resume is for that ONE request — the next request of the turn has its ladder back', async t => {
  const resa = 1 + ritentativiDiSerie() + 1; // the resume at half the cap
  const g = await turnoContato(t, { modello: 'anthropic/claude-sonnet-5', retryAfter: null,
    copione: n => n < resa ? null : n === resa ? flusso('') : n === resa + 1 ? limite429() : flusso('Fatto.') });
  assert.equal(g.errore, null, String(g.errore?.message));
  assert.equal(g.tetti.length, resa + 2, `requests: ${g.tetti}`);
});

/** An empty answer cut by the cap (`finish_reason: length`): the output-cap ladder RAISES the cap for the next request. */
const tagliataVuota = tetto => new Response(`data: ${JSON.stringify({ choices: [{ delta: { role: 'assistant', content: '' }, finish_reason: 'length' }] })}\n\n`
  + `data: ${JSON.stringify({ choices: [], usage: { prompt_tokens: 10, completion_tokens: tetto, total_tokens: 10 + tetto } })}\n\ndata: [DONE]\n\n`,
{ status: 200, headers: { 'Content-Type': 'text/event-stream' } });

/* Third round (reviewer of round 2, 14/12): a 402 in flight right after the output-cap ladder raised the cap was taken by the credit
   branch (back to the cap before, motive 'credito', with the whole ladder): 23 requests after the first 402 on OpenRouter, 3 on the bridge. */
for (const [filoNome, modello, riserva, attesi] of [
  ['OpenRouter', 'anthropic/claude-sonnet-5', 8192, [8192, ...Array(1 + ritentativiDiSerie()).fill(32_000), 16_000]],
  ['bridge (lmstudio)', 'lmstudio:anthropic/claude-sonnet-5', 16_000, [16_000, 32_000, 16_000]],
]) {
  test(`CURA028-CONTA ${filoNome}: cap raised by the output-cap ladder, then a 402 in flight — the in-flight resume, never the credit step`, async t => {
    const g = await turnoContato(t, { modello, retryAfter: null, riserva, copione: (n, tetto) => n === 1 ? tagliataVuota(tetto) : null });
    assert.equal(g.errore?.code, 'PROVIDER_BUDGET_OCCUPIED', String(g.errore?.message));
    assert.ok(g.tetti.length - 1 <= (filoNome === 'OpenRouter' ? 1 + 10 + 1 : 2), `${g.tetti.length - 1} requests after the first 402: ${g.tetti}`);
    assert.deepEqual(g.tetti, attesi);
    assert.equal(g.eventi.some(e => e.tipo === 'provider-retry' && e.motivo === 'credito'), false, 'an in-flight 402 is not the credit step');
  });
}
