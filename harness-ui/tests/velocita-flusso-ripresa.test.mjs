import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { EventSource } from 'eventsource';

import { createHttpApp } from '../src/http-app.mjs';
import { createSseSession, RIPRESA_SSE_MS } from '../src/http-lifecycle.mjs';

/*
 * Riga 309, VELOCITÀ V1 (18/12/2026), quick win 5 «flusso verso il client»: una caduta del flusso degli eventi di una sessione si
 *   riprende sotto il secondo, da `Last-Event-ID`, senza buchi né doppioni. Il client è il polyfill `eventsource`, lo stesso che il
 *   telefono usa attraverso il tunnel (`mobile/src/lib/harness/harnessUiSegreto.ts`). Il registro è finto ma tiene il contratto di
 *   `iscriviti`: rigioca le sequenze dopo `daSequenza`, poi il vivo. Misura completa: harness-ui/benchmarks/velocita/risultati/
 *   2026-12-18-flusso-client.md.
 */
const SESSIONE = '0f0f0f0f-0000-4000-8000-00000000f105';
const pausa = (ms) => new Promise((ok) => setTimeout(ok, ms));

async function banco(t) {
  const storia = [];
  const ascoltatori = new Set();
  let seq = 0;
  const registro = {
    esiste: () => true,
    iscriviti(_id, ascolta, daSequenza = 0) {
      for (const e of storia) if (e._sequenza > daSequenza) ascolta(e);
      ascolta({ type: 'CUSTOM', name: 'talos.fine-rigiocata', value: {} });
      ascoltatori.add(ascolta);
      return () => ascoltatori.delete(ascolta);
    },
  };
  const risposte = new Set();
  const app = createHttpApp({ senzaGettone: 'prove', staticHandler: async () => null, sessionRegistry: registro });
  const server = createServer((req, res) => {
    if (req.url.includes('/events')) { risposte.add(res); res.once('close', () => risposte.delete(res)); }
    return app(req, res);
  });
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
  t.after(() => new Promise((ok) => { server.closeAllConnections?.(); server.close(ok); }));
  return {
    url: `http://127.0.0.1:${server.address().port}/api/v1/sessions/${SESSIONE}/events`,
    emetti() {
      seq += 1;
      const e = { type: 'TextMessageContent', messageId: `m${seq}`, delta: 'x', _sequenza: seq };
      storia.push(e);
      for (const a of ascoltatori) a(e);
    },
    taglia() { for (const r of risposte) r.socket?.destroy(); },
    get emessi() { return seq; },
  };
}

test('FLUSSO-01: a drop while the server is sending resumes under 1 s, with 0 lost and 0 duplicate events', async (t) => {
  const b = await banco(t);
  const ricevute = [];
  let svegliaAlPrimo = null;
  const es = new EventSource(b.url);
  t.after(() => es.close());
  es.onmessage = (m) => {
    const e = JSON.parse(m.data);
    if (typeof e._sequenza !== 'number') return;
    ricevute.push(e._sequenza);
    if (svegliaAlPrimo) { const f = svegliaAlPrimo; svegliaAlPrimo = null; f(); }
  };
  await new Promise((ok) => { es.onopen = ok; });
  const produttore = setInterval(() => b.emetti(), 5);
  t.after(() => clearInterval(produttore));
  const tempi = [];
  for (let i = 0; i < 3; i += 1) {
    await pausa(50);
    b.taglia();
    const t0 = performance.now();
    await pausa(0);
    ricevute.length && await new Promise((ok) => { svegliaAlPrimo = ok; });
    tempi.push(performance.now() - t0);
  }
  clearInterval(produttore);
  await pausa(150);
  const viste = new Map();
  for (const s of ricevute) viste.set(s, (viste.get(s) || 0) + 1);
  const persi = Array.from({ length: b.emessi }, (_, i) => i + 1).filter((s) => !viste.has(s));
  const doppi = [...viste].filter(([, n]) => n > 1).map(([s]) => s);
  assert.deepEqual(persi, [], 'no event lost across the drops');
  assert.deepEqual(doppi, [], 'no event delivered twice: the resume starts from Last-Event-ID');
  for (const ms of tempi) assert.ok(ms < 1000, `resume took ${ms.toFixed(0)} ms, over 1 s`);
});

test('FLUSSO-02: the stream tells the client to retry after RIPRESA_SSE_MS, and the heartbeat writes a comment every interval', () => {
  const scritti = [];
  const intervalli = [];
  const risposta = { writeHead() {}, write: (s) => { scritti.push(s); return true; }, once() {}, removeListener() {}, socket: { setNoDelay() {} } };
  const sse = createSseSession({ response: risposta, setIntervalFn: (fn, ms) => { intervalli.push({ fn, ms }); return 1; }, clearIntervalFn() {} });
  sse.start();
  assert.ok(RIPRESA_SSE_MS > 0 && RIPRESA_SSE_MS < 1000);
  assert.equal(scritti[0], `:ok\nretry: ${RIPRESA_SSE_MS}\n\n`, `frames: ${JSON.stringify(scritti)}`);
  assert.equal(intervalli.length, 1);
  assert.equal(intervalli[0].ms, 15_000, 'the heartbeat keeps proxies and the phone tunnel from closing an idle stream');
  intervalli[0].fn();
  assert.equal(scritti.at(-1), ':battito\n\n');
  sse.send({ type: 'X', _sequenza: 7 });
  assert.deepEqual(scritti.slice(-2), ['id: 7\n', `data: ${JSON.stringify({ type: 'X', _sequenza: 7 })}\n\n`], 'every event is written at once, with its id');
});

test('FLUSSO-03: the retry field makes no event for a hand-written reader that skips comment blocks', () => {
  const scritti = [];
  const risposta = { writeHead() {}, write: (s) => { scritti.push(s); return true; }, once() {}, removeListener() {}, socket: { setNoDelay() {} } };
  const sse = createSseSession({ response: risposta, setIntervalFn: () => 1, clearIntervalFn() {} });
  sse.start();
  sse.send({ type: 'A', _sequenza: 1 });
  sse.send({ type: 'B', _sequenza: 2 });
  const grezzo = scritti.join('');
  const blocchi = grezzo.split('\n\n').map((b) => b.trim()).filter(Boolean);
  // the reader of http-routes-sessions, timeout-generazione-p0 and the other route tests: skip blocks that start with ':'
  const eventi = blocchi.filter((b) => !b.startsWith(':')).map((b) => JSON.parse(b.split('\n').find((r) => r.startsWith('data: ')).slice('data: '.length)));
  assert.deepEqual(eventi.map((e) => e.type), ['A', 'B'], `blocks: ${JSON.stringify(blocchi)}`);
  // the SSE standard: a block with no data line dispatches nothing; every such block opens with a comment
  for (const b of blocchi.filter((x) => !x.split('\n').some((r) => r.startsWith('data:')))) assert.ok(b.startsWith(':'), `a dataless block outside a comment block: ${JSON.stringify(b)}`);
  assert.match(grezzo, new RegExp(`^:ok\\nretry: ${RIPRESA_SSE_MS}\\n\\n`, 'u'), 'the retry field rides in the opening comment block');
});
