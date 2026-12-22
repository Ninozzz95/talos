/*
 * CURA-028 (LISTA 0.2.8 riga 38). Prova 0 del 14/12/2026 01:49-01:50, anthropic/claude-sonnet-5 dietro il ponte dei modelli di prova:
 * OpenRouter ha risposto tre volte HTTP 402 `in_flight_budget_exhausted` (log del ponte, righe 18/21/24) e la persona ha letto la frase
 * generica «The provider did not accept the request.» (RunError PROVIDER_REQUEST_ERROR) invece di quella del budget occupato.
 * Tre buchi, una prova per ciascuno, più la guardia del credito finito:
 *   (a) un 402 `in_flight` che arriva da un filo NON OpenRouter (il ponte è un `lmstudio`, OpenAI compatibile) deve dire il budget occupato;
 *   (b) un 402 `in_flight` di OpenRouter: UNA sola ripresa, dopo un'attesa breve, con un max_tokens più basso; mai una seconda;
 *   (c) il primo invio a 16000 ha la stessa discesa, una volta sola;
 *   il 402 del credito finito (PROVIDER_PAYMENT_REQUIRED e simili) resta com'è: nessuna ripresa.
 * Il corpo del rifiuto è quello documentato da OpenRouter (docs/api/reference/limits, letto il 14/12/2026) e confermato dal ponte
 * (`metadata.reason`): il server finto è locale, nessuna chiave vera, nessuna rete fuori dal computer.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { creaFetchMultiProvider } from '../src/runtime-owner-adapter.mjs';
import { createProviderCredentialStore } from '../src/provider-credential-store.mjs';
import { chiamaConRitenta, talosLavora } from '../src/kernel/talosHarness.mjs';
import { cartellaDiProva } from './aiuto/cartelle-di-prova.mjs';
import { rimuoviCartellaDiProva } from './aiuto/rimuovi-cartella-di-prova.mjs';

// le porte concesse dal brief (4995-4999; 5005-5009 se occupate): una per server, a giro, chiuse a fine prova
const PORTA = Number(process.env.CURA028_PORTA ?? 4995);
let prossima = 0;
const MESSAGGIO_VERO = 'This request would exceed your available credits given your current in-flight requests. Retry after in-flight requests settle, or add credits.';
const inVolo = () => ({ error: { code: 402, message: MESSAGGIO_VERO,
  metadata: { reason: 'in_flight_budget_exhausted', limit_source: 'openrouter_in_flight_budget', remedy_hint: 'retry_after_in_flight_settles' } } });
const creditoFinito = () => ({ error: { code: 402, message: 'Insufficient credits. Add more using https://openrouter.ai/settings/credits' } });
// CURA-029 (LISTA 0.2.8 row 84): with no other TALOS request open the 402 in flight is the credit too low for this request,
// and the sentence says so (same code and class: the 028 resume is unchanged). With one open: cura-029-402-credito-basso.test.mjs.
const FRASE_BUDGET = /^Your OpenRouter credit is too low for this request: add credit on the OpenRouter site, under Settings, Credits, or choose a cheaper model\.$/u;

function rifiuta(res, corpo) {
  res.writeHead(402, { 'Content-Type': 'application/json', 'Retry-After': '2' });
  res.end(JSON.stringify(corpo));
}
function rispondi(res) {
  res.writeHead(200, { 'Content-Type': 'text/event-stream' });
  res.end(`data: ${JSON.stringify({ choices: [{ delta: { role: 'assistant', content: 'Fatto.' }, finish_reason: 'stop' }] })}\n\n`
    + `data: ${JSON.stringify({ choices: [], usage: { prompt_tokens: 10, completion_tokens: 2, total_tokens: 12 } })}\n\ndata: [DONE]\n\n`);
}

/** Un fornitore finto sul computer: registra il corpo di ogni POST e risponde con `risposta(res, n)` (n = numero della richiesta). */
async function banco(t, risposta) {
  const richieste = [];
  const server = createServer(async (req, res) => {
    const pezzi = [];
    for await (const c of req) pezzi.push(c);
    if (req.method !== 'POST') { res.writeHead(200, { 'Content-Type': 'application/json' }); res.end('{"data":[]}'); return; }
    richieste.push(JSON.parse(Buffer.concat(pezzi)));
    risposta(res, richieste.length);
  });
  server.listen(PORTA + (prossima++ % 5), '127.0.0.1'); await once(server, 'listening');
  t.after(() => new Promise(fine => { server.closeAllConnections(); server.close(fine); }));
  const porta = server.address().port;
  assert.ok(![4174, 4175, 4176, 4177, 4178, 4179, 4180, 4181].includes(porta));
  const chiavi = new Map();
  // Il ponte ha la sua chiave finta: un 402 in volo non la mette in panchina, o l'unica ripresa diventerebbe un errore locale.
  const store = createProviderCredentialStore({ env: { OPENROUTER_API_KEY: 'cura028-solo-locale' },
    keyring: { get: (s, k) => chiavi.get(`${s}:${k}`), set: (s, k, v) => { chiavi.set(`${s}:${k}`, v); return true; },
      remove: (s, k) => { chiavi.delete(`${s}:${k}`); return true; } } });
  store.setRuntime('openrouter', { endpoint: `http://127.0.0.1:${porta}/openrouter` });
  store.setRuntime('lmstudio', { endpoint: `http://127.0.0.1:${porta}/v1` });
  store.aggiungiChiave('lmstudio', 'cura028-ponte-locale');
  const trasporto = creaFetchMultiProvider(fetch, { providerStore: store,
    dipendenze: { leggiChiave: p => store.getKey(p), leggiRuntime: p => store.getRuntime(p) } });
  return { richieste, store, trasporto, tetti: () => richieste.map(r => r.max_tokens) };
}

/** Un turno vero del kernel con la riserva della risposta data (il primo tetto), come `tetto-uscita.test.mjs`. */
async function turno(t, b, { modello, riserva }) {
  const cartella = cartellaDiProva('talos-cura028-');
  t.after(() => rimuoviCartellaDiProva(cartella));
  const eventi = [];
  let errore = null; let esito = null;
  try {
    esito = await talosLavora({ cartella, task: { consegna: 'rispondi soltanto: fatto' }, modello, chiave: 'unused-local-only',
      fetchDiRete: b.trasporto, contextHooks: { prepare: async ({ messages }) => ({ messages, measurement: { responseReserve: riserva } }) },
      attesaRitentaMassimaMs: 1, onDelta: () => {}, onGiro: e => { if (e?.tipo === 'provider-retry') eventi.push(e); } });
  } catch (e) { errore = e; }
  return { errore, esito, eventi };
}

test('CURA028-A (ponte, filo lmstudio): il 402 in volo dice il budget occupato, non «did not accept»; una richiesta sola', async t => {
  const b = await banco(t, res => rifiuta(res, inVolo()));
  await assert.rejects(chiamaConRitenta({ modello: 'lmstudio:anthropic/claude-sonnet-5', chiave: 'unused-local-only',
    messaggi: [{ role: 'user', content: 'ciao' }], attrezzi: [], maxOutputTokens: 2048, fetchDiRete: b.trasporto,
    dormi: async () => {}, caso: () => 0 }), e => {
    assert.equal(e.code, 'PROVIDER_BUDGET_OCCUPIED', `codice ${e.code}: ${e.message}`);
    assert.equal(e.classe, 'budget-occupato'); assert.equal(e.stato, 402);
    assert.match(e.message, FRASE_BUDGET); assert.doesNotMatch(e.message, /did not accept/u);
    return true;
  });
  assert.equal(b.richieste.length, 1, 'il filo non OpenRouter non entra nel giro dei ritentativi del trasporto');
});

test('CURA028-B (OpenRouter): una sola ripresa a metà del tetto dopo il 402 in volo, e la risposta arriva', async t => {
  const b = await banco(t, (res, n) => (n === 1 ? rifiuta(res, inVolo()) : rispondi(res)));
  const g = await turno(t, b, { modello: 'anthropic/claude-sonnet-5', riserva: 8192 });
  assert.equal(g.errore, null, String(g.errore?.message));
  assert.deepEqual(b.tetti(), [8192, 4096]);
  const attese = g.eventi.filter(e => e.fase === 'attesa' && e.httpStatus === 402 && e.motivo === 'budget-occupato');
  assert.equal(attese.length, 1); assert.ok(attese[0].attesaMs >= 0 && attese[0].attesaMs <= 2_000);
});

test('CURA028-B2 (OpenRouter): mai una seconda ripresa — al secondo 402 in volo il turno esce col budget occupato', async t => {
  // il fornitore finto cede solo alla sesta richiesta: un ciclo di riprese arriverebbe alla risposta, una ripresa sola no
  const b = await banco(t, (res, n) => (n <= 5 ? rifiuta(res, inVolo()) : rispondi(res)));
  const g = await turno(t, b, { modello: 'anthropic/claude-sonnet-5', riserva: 8192 });
  assert.equal(g.errore?.code, 'PROVIDER_BUDGET_OCCUPIED', String(g.errore?.message));
  assert.deepEqual(b.tetti(), [8192, 4096]);
});

test('CURA028-C (primo invio a 16000, il caso della Prova 0 sul ponte): una discesa sola a 8000, poi l\'errore giusto', async t => {
  const b = await banco(t, (res, n) => (n <= 5 ? rifiuta(res, inVolo()) : rispondi(res)));
  const g = await turno(t, b, { modello: 'lmstudio:anthropic/claude-sonnet-5', riserva: 16_000 });
  assert.equal(g.errore?.code, 'PROVIDER_BUDGET_OCCUPIED', String(g.errore?.message));
  assert.match(String(g.errore?.message), FRASE_BUDGET);
  assert.deepEqual(b.tetti(), [16_000, 8_000]);
  // Il budget occupato non dice niente della chiave del ponte: resta disponibile per il turno dopo.
  assert.deepEqual(b.store.elencaPool('lmstudio').map(v => v.stato), ['disponibile']);
  const ok = await banco(t, (res, n) => (n === 1 ? rifiuta(res, inVolo()) : rispondi(res)));
  const h = await turno(t, ok, { modello: 'lmstudio:anthropic/claude-sonnet-5', riserva: 16_000 });
  assert.equal(h.errore, null, String(h.errore?.message));
  assert.deepEqual(ok.tetti(), [16_000, 8_000]);
});

test('CURA028-PAGAMENTO: il 402 del credito finito resta com\'è — nessuna ripresa, nessuna discesa del tetto', async t => {
  for (const modello of ['anthropic/claude-sonnet-5', 'lmstudio:anthropic/claude-sonnet-5']) {
    const b = await banco(t, (res, n) => (n <= 5 ? rifiuta(res, creditoFinito()) : rispondi(res)));
    const g = await turno(t, b, { modello, riserva: 16_000 });
    assert.ok(g.errore, `${modello}: il credito finito deve fermare il turno`);
    assert.notEqual(g.errore.code, 'PROVIDER_BUDGET_OCCUPIED');
    assert.deepEqual(b.tetti(), [16_000], `${modello}: ${b.tetti()}`);
  }
});
