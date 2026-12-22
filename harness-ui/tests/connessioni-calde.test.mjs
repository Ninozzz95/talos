/*
 * VELOCITA V1.2, prima meta (riga 309 dell owner, 18/12/2026): connessioni calde verso i fornitori.
 *
 * Un finto fornitore HTTP su 127.0.0.1 conta le connessioni TCP nuove. Cinque giri della stessa
 * sessione, con una pausa da utente vero (4,5 s, sopra i 4 s di keep-alive di serie di undici):
 *  · prima della cura: 5 connessioni (DNS + TCP + TLS a ogni giro);
 *  · dopo: 1 sola, perche il dispatcher dei fornitori e condiviso e tiene il socket 60 s.
 * La preconnessione apre la connessione PRIMA del giro, senza corpo, senza chiavi, senza token.
 *
 * Rete esterna bloccata: ogni fetch verso un host che non sia 127.0.0.1 fa cadere la prova.
 */
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { after, before, test } from 'node:test';
import { createHttpApp } from '../src/http-app.mjs';
import { dispatcherDiGenerazione, KEEP_ALIVE_FORNITORI_MS } from '../src/generation-idle.mjs';
import { creaOrigineConsentita, creaPreconnessione, origineDelFornitore } from '../src/preconnessione-fornitori.mjs';

const fetchVero = globalThis.fetch;
const fetchSoloLocale = (url, init) => {
  const host = new URL(typeof url === 'string' || url instanceof URL ? url : url.url).hostname;
  if (host !== '127.0.0.1') throw new Error(`rete esterna bloccata nella prova: ${host}`);
  return fetchVero(url, init);
};

let server;
let origine;
let connessioni = 0;
const richieste = [];

before(async () => {
  server = createServer((req, res) => {
    let corpo = '';
    req.on('data', (c) => { corpo += c; });
    req.on('end', () => {
      richieste.push({ metodo: req.method, percorso: req.url, corpo, autorizzazione: req.headers.authorization ?? null, chiave: req.headers['x-api-key'] ?? null });
      if (req.method === 'OPTIONS') { res.writeHead(204); res.end(); return; }
      res.writeHead(200, { 'content-type': 'text/event-stream' });
      res.end('data: {"ok":true}\n\ndata: [DONE]\n\n');
    });
  });
  /* Come i fornitori veri dietro i CDN: nessun `Keep-Alive: timeout=N`, cosi conta il keep-alive del cliente. */
  server.keepAliveTimeout = 0;
  server.on('connection', () => { connessioni += 1; });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  origine = `http://127.0.0.1:${server.address().port}`;
});

after(() => {
  server.closeAllConnections?.();
  server.close();
});

const pausa = (ms) => new Promise((r) => setTimeout(r, ms));

async function giro(dispatcher) {
  const risposta = await fetchSoloLocale(`${origine}/v1/chat/completions`, {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: '{"model":"finto","messages":[]}', dispatcher,
  });
  await risposta.text();
}

test('il dispatcher dei fornitori tiene il socket almeno 60 s', () => {
  assert.ok(KEEP_ALIVE_FORNITORI_MS >= 60_000, `keep-alive ${KEEP_ALIVE_FORNITORI_MS}`);
});

test('5 giri della stessa sessione con la pausa di un utente aprono UNA connessione', { timeout: 60_000 }, async () => {
  connessioni = 0;
  for (let i = 0; i < 5; i += 1) {
    if (i > 0) await pausa(4_500);
    /* Ogni giro chiede il dispatcher come lo chiede il nucleo: per il tetto della sessione. */
    await giro(dispatcherDiGenerazione({ limiteMs: 333_000 }));
  }
  assert.equal(connessioni, 1, `connessioni TCP nuove su 5 giri: ${connessioni}`);
});

test('la preconnessione apre il socket prima del giro: OPTIONS senza corpo, senza chiavi, e il giro lo riusa', { timeout: 30_000 }, async () => {
  connessioni = 0;
  richieste.length = 0;
  const dispatcher = dispatcherDiGenerazione({ limiteMs: 444_000 });
  const preconnetti = creaPreconnessione({ fetchDiRete: fetchSoloLocale, dispatcherFn: () => dispatcher, origineFn: () => origine });
  assert.equal(await preconnetti('openrouter/finto'), true);
  assert.equal(connessioni, 1);
  await giro(dispatcher);
  assert.equal(connessioni, 1, 'il giro ha riusato la connessione calda');
  assert.deepEqual(richieste[0], { metodo: 'OPTIONS', percorso: '/', corpo: '', autorizzazione: null, chiave: null });
  /* Una seconda apertura ravvicinata verso la stessa origine non manda niente. */
  assert.equal(await preconnetti('openrouter/finto'), false);
  assert.equal(richieste.length, 2);
});

test('origine del fornitore dal registro, e nessuna preconnessione per un modello sconosciuto', async () => {
  assert.equal(origineDelFornitore('anthropic:claude-finto'), 'https://api.anthropic.com');
  assert.equal(origineDelFornitore('qualcuno/finto'), 'https://openrouter.ai');
  assert.equal(origineDelFornitore(42), null);
  assert.equal(origineDelFornitore(''), null);
  let chiamate = 0;
  const preconnetti = creaPreconnessione({ fetchDiRete: () => { chiamate += 1; }, dispatcherFn: () => null, origineFn: () => null });
  assert.equal(await preconnetti('nessuno/finto'), false);
  assert.equal(chiamate, 0);
});

test('si scalda solo un fornitore in cloud, con la chiave, e senza un indirizzo scelto dalla persona', () => {
  const chiavi = new Set(['openrouter', 'anthropic', 'ollama', 'deepseek']);
  const origine = creaOrigineConsentita({
    haChiave: (fonte) => chiavi.has(fonte),
    runtimeDi: (fonte) => (fonte === 'deepseek' ? { endpointConfigured: true } : { endpointConfigured: false }),
    ambiente: {},
  });
  assert.equal(origine('qualcuno/finto'), 'https://openrouter.ai');
  assert.equal(origine('anthropic:claude-finto'), 'https://api.anthropic.com');
  assert.equal(origine('ollama:finto'), null, 'un motore locale non si preconnette');
  assert.equal(origine('deepseek:finto'), null, 'un indirizzo della persona: l origine del registro non e quella del giro');
  assert.equal(origine('groq:finto'), null, 'senza chiave nessuna rete');
  const conAmbiente = creaOrigineConsentita({ haChiave: () => true, ambiente: { MOONSHOT_BASE_URL: 'https://altrove.example' } });
  assert.equal(conAmbiente('kimi:finto'), null);
});

test('POST /sessions e /sessions/custom chiamano la preconnessione col modello scelto; senza la dipendenza nessuna rete', { timeout: 30_000 }, async (t) => {
  for (const conPreconnessione of [true, false]) {
    const chiesti = [];
    const app = createHttpApp({
      senzaGettone: 'prove', staticHandler: async () => null,
      sessionRegistry: { avvia: () => ({ sessionId: 's1' }), avviaLibero: () => ({ sessionId: 's2' }) },
      ...(conPreconnessione ? { preconnessioneFornitori: async (modello) => { chiesti.push(modello); return true; } } : {}),
    });
    const s = createServer(app);
    await new Promise((r) => s.listen(0, '127.0.0.1', r));
    const indirizzo = `http://127.0.0.1:${s.address().port}`;
    try {
      for (const [percorso, corpo] of [
        ['/api/v1/sessions', { taskId: 'sconto-a-scaglioni' }],
        ['/api/v1/sessions/custom', { cartellaLibera: 'C:/workspace', consegna: 'prova', permessi: 'Full access' }],
      ]) {
        const r = await fetchSoloLocale(indirizzo + percorso, {
          method: 'POST', headers: { origin: indirizzo, 'sec-fetch-site': 'same-origin', 'content-type': 'application/json' },
          body: JSON.stringify({ ...corpo, modello: 'anthropic:claude-finto' }),
        });
        assert.equal(r.status, 200, `${percorso} ${await r.text()}`);
      }
      assert.deepEqual(chiesti, conPreconnessione ? ['anthropic:claude-finto', 'anthropic:claude-finto'] : []);
    } finally {
      s.closeAllConnections?.();
      await new Promise((r) => s.close(r));
    }
  }
});
