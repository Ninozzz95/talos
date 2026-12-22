/**
 * VELOCITA V1.2 (riga 309, 18/12/2026): le due rotte del preriscaldo della cache, coi punti di sicurezza del giudice.
 *  · la stessa protezione delle altre scritture: il gettone del server (cookie `talos_token`) e la guardia d origine;
 *  · `sessionId` obbligatorio e di una sessione di questo server, se no 404;
 *  · 100 chiamate, un preriscaldo (tetto di 4 minuti e mezzo); interruttore spento, nessuno; le impostazioni vogliono un booleano.
 * Tutto su 127.0.0.1 col finto Anthropic: nessuna rete esterna, nessuna chiave vera.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createHttpApp } from '../src/http-app.mjs';
import { creaPreriscaldoCache, creaImpostazionePreriscaldo, intestazioniDalFilo } from '../src/preriscaldo-cache.mjs';
import { nativeProviderResponse } from '../src/native-provider-adapter.mjs';
import { avviaFintoAnthropic } from './aiuto/finto-anthropic-cache.mjs';

const TOKEN = 'gettone-di-prova-preriscaldo-0123456789';
const SISTEMA = `Sei TALOS. ${'Regole del progetto. '.repeat(900)}`;

async function ambiente() {
  const cartella = mkdtempSync(join(tmpdir(), 'talos-preriscaldo-rotte-'));
  const finto = await avviaFintoAnthropic({ senzaCacheMs: 1, conCacheMs: 1 });
  const impostazione = creaImpostazionePreriscaldo({ file: join(cartella, 'imp.json') });
  await impostazione.leggi();
  const consumi = [];
  const pre = creaPreriscaldoCache({ accesoFn: () => impostazione.acceso(), registraConsumo: (s, v) => consumi.push({ s, v }) });
  const sessionRegistry = { esiste: (id) => id === 'sessione-vera' };
  const srv = createServer(createHttpApp({ senzaGettone: 'prove', staticHandler: () => {}, token: TOKEN, sessionRegistry,
    preriscaldoCache: pre, impostazionePreriscaldo: impostazione }));
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${srv.address().port}`;
  const rifai = () => intestazioniDalFilo({ apiKey: 'chiave-finta-di-prova', baseURL: finto.baseURL, model: 'claude-finto-1' });
  /* un giro vero della sessione, dalla fetch avvolta: cosi c e un prefisso ricordato */
  const risposta = await nativeProviderResponse({ provider: 'anthropic', model: 'claude-finto-1', apiKey: 'chiave-finta-di-prova', baseURL: finto.baseURL,
    fetchFn: pre.avvolgi(fetch, { sessione: 'sessione-vera', rifai }),
    body: { stream: true, max_tokens: 64, messages: [{ role: 'system', content: [{ type: 'text', text: SISTEMA, cache_control: { type: 'ephemeral' } }] }, { role: 'user', content: 'ciao' }] } });
  await risposta.text();
  const h = { Origin: base, 'Sec-Fetch-Site': 'same-origin', Cookie: `talos_token=${TOKEN}`, 'Content-Type': 'application/json' };
  const chiudi = async () => { await new Promise((r) => srv.close(r)); await finto.chiudi(); rmSync(cartella, { recursive: true, force: true }); };
  return { base, h, finto, consumi, chiudi };
}

const caldi = (finto) => finto.corpi.filter((c) => c.corpo.max_tokens === 0).length;

test('cache-prewarm: senza gettone 401, da un altra finestra 403, sessione inesistente 404, 100 chiamate un preriscaldo', async () => {
  const a = await ambiente();
  try {
    const url = `${a.base}/api/v1/cache-prewarm`;
    const corpo = JSON.stringify({ sessionId: 'sessione-vera', modello: 'anthropic/claude-finto-1' });
    const senza = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: corpo });
    assert.ok([401, 403].includes(senza.status), `senza gettone: ${senza.status}`);
    const altra = await fetch(url, { method: 'POST', headers: { ...a.h, Origin: 'https://evil.example', 'Sec-Fetch-Site': 'cross-site' }, body: corpo });
    assert.equal(altra.status, 403);
    const ignota = await fetch(url, { method: 'POST', headers: a.h, body: JSON.stringify({ sessionId: 'sessione-di-nessuno', modello: 'anthropic/claude-finto-1' }) });
    assert.equal(ignota.status, 404);
    const soloModello = await fetch(url, { method: 'POST', headers: a.h, body: JSON.stringify({ modello: 'anthropic/claude-finto-1' }) });
    assert.equal(soloModello.status, 400);
    assert.equal(caldi(a.finto), 0, 'nessun preriscaldo dalle chiamate rifiutate');

    const esiti = await Promise.all(Array.from({ length: 100 }, () => fetch(url, { method: 'POST', headers: a.h, body: corpo }).then(async (r) => [r.status, (await r.json()).data?.esito])));
    assert.ok(esiti.every(([s]) => s === 200));
    const inviati = esiti.filter(([, e]) => e === 'inviato').length;
    /* il giro vero ha appena scaldato lo stesso prefisso: nessun preriscaldo serve, e nessuno parte */
    assert.equal(inviati, 0);
    assert.equal(caldi(a.finto), 0);
    assert.equal(a.consumi.length, 0);
  } finally { await a.chiudi(); }
});

test('cache-prewarm: 100 chiamate su un prefisso freddo danno UN preriscaldo; interruttore spento zero; impostazioni solo booleane', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.now() });
  const a = await ambiente();
  try {
    const url = `${a.base}/api/v1/cache-prewarm`;
    const corpo = JSON.stringify({ sessionId: 'sessione-vera' });
    t.mock.timers.tick(280_000); // la cache del giro vero e quasi scaduta
    const esiti = await Promise.all(Array.from({ length: 100 }, () => fetch(url, { method: 'POST', headers: a.h, body: corpo }).then(async (r) => (await r.json()).data?.esito)));
    assert.equal(esiti.filter((e) => e === 'inviato').length, 1, JSON.stringify([...new Set(esiti)]));
    assert.equal(esiti.filter((e) => e === 'tetto').length, 99);
    assert.equal(caldi(a.finto), 1);
    assert.equal(a.consumi.length, 1);
    assert.equal(a.consumi[0].v.scopo, 'preriscaldo');

    const imp = `${a.base}/api/v1/cache-prewarm-settings`;
    for (const sbagliato of [{ acceso: 'no' }, { acceso: 0 }, { acceso: false, altro: 1 }, {}]) {
      const r = await fetch(imp, { method: 'POST', headers: a.h, body: JSON.stringify(sbagliato) });
      assert.equal(r.status, 400, JSON.stringify(sbagliato));
    }
    const senzaGettone = await fetch(imp, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ acceso: false }) });
    assert.ok([401, 403].includes(senzaGettone.status));
    const spegni = await fetch(imp, { method: 'POST', headers: a.h, body: JSON.stringify({ acceso: false }) });
    assert.equal(spegni.status, 200);
    assert.deepEqual((await (await fetch(imp, { headers: a.h })).json()).data, { acceso: false });
    t.mock.timers.tick(600_000);
    const spenti = await Promise.all(Array.from({ length: 100 }, () => fetch(url, { method: 'POST', headers: a.h, body: corpo }).then(async (r) => (await r.json()).data?.esito)));
    assert.ok(spenti.every((e) => e === 'spento'));
    assert.equal(caldi(a.finto), 1, 'interruttore spento: zero preriscaldi');
  } finally { await a.chiudi(); }
});
