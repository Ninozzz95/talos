/* VELOCITA V1 (owner line 309, 21/12/2026), after the review of 3e917b949: the RAM cap, the texts kept in node, Stop, useless yields, a stolen state. */
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import test from 'node:test';
import { createLlamaServerSupervisor } from '../src/llama-server-supervisor.mjs';
import * as scheda from '../src/scheda-in-ram.mjs';
import { banco } from './aiuto/motore-finto-una-scheda.mjs';

const { creaSchedaInRam, testoDellaRichiesta } = scheda;
const GB = 1024 ** 3;
const MB = 1024 ** 2;
const conBanco = async (opzioni, lavoro) => { const b = await banco(opzioni); try { await lavoro(b); } finally { await b.chiudi(); } };
const due = async (b, n = 12000) => { for (const c of ['A', 'B']) { await b.passo(c, n); await b.fine(c); } };
const testo = (...righe) => testoDellaRichiesta({ tools: [{ n: 1 }], messages: righe.map((r) => ({ role: 'user', content: r })) });
const foto = { bytes: 1024 * 1000, chiave: '1000' };

test('RC-1 the cap follows the free RAM: a quarter, never under 512 MiB nor over the engine default; unreadable = the lowest', () => {
  assert.deepEqual([8, 16, 32, 64].map((g) => scheda.tettoDellaRam(g * GB) / MB), [2048, 4096, 8192, 8192]);
  assert.deepEqual([1 * GB, 0, -1, NaN, undefined, null, 'x', Infinity].map((g) => scheda.tettoDellaRam(g) / MB), Array(8).fill(512));
});

test('RC-2 the engine gets that cap when it starts, and the state says it; the RAM is read again at the next start', async () => {
  const ambienti = [], argomenti = [];
  let libera = () => 16 * GB;
  const sup = createLlamaServerSupervisor({ binaryPath: 'C:\\talos\\llama-server.exe', ramLiberaFn: () => libera(), portAllocator: async () => 18090, pollIntervalMs: 1,
    spawnImpl: (p, a, o) => { ambienti.push(o.env); argomenti.push(a); const c = new EventEmitter(); c.stdout = new EventEmitter(); c.stderr = new EventEmitter(); c.kill = (s) => { c.emit('close', 0, s); return true; }; return c; },
    fetchImpl: async (url, o) => (url.endsWith('/health') || new Headers(o?.headers).get('Authorization') === `Bearer ${ambienti.at(-1)?.LLAMA_API_KEY}` ? { status: 200, ok: true } : { status: 401, ok: false }) });
  await sup.start({ modelPath: 'C:\\models\\tiny.gguf' });
  assert.equal(ambienti[0].LLAMA_ARG_CACHE_RAM, '4096');
  assert.equal(sup.status().ramDellaCache, 4096 * MB);
  assert.ok(!argomenti[0].includes('--cache-ram'), 'an older engine dies on an unknown flag: the environment only');
  await sup.stop();
  libera = () => { throw new Error('not readable'); };
  await sup.start({ modelPath: 'C:\\models\\tiny.gguf' });
  assert.equal(ambienti[1].LLAMA_ARG_CACHE_RAM, '512');
  assert.equal(sup.status().ramDellaCache, 512 * MB);
  await sup.stop();
});

test('RC-3 with little free RAM nothing is yielded: the snapshot as before', async () => {
  for (const [libera, cede] of [[1 * GB, false], [NaN, false], [12 * GB, true]]) {
    await conBanco({ ramLibera: () => libera }, async (b) => {
      await due(b); await b.passo('A');
      const n = b.motore.chiamate.length;
      await b.passo('B');
      assert.equal(b.motore.chiamate.slice(n).includes('/completion'), cede, `free ${libera}`);
      await b.passo('A');
      assert.equal(b.esiti.at(-1), cede ? 'A:nella-ram-del-motore' : 'A:rimessa');
    });
  }
});

test('RC-4 snapshots off or engine without them: no text stays in node; and never more than 16 conversations', async () => {
  let tetto = 8 * GB;
  await conBanco({ tettoConversazioni: () => tetto }, async (b) => {
    await due(b); await b.passo('A'); await b.passo('B');
    assert.ok(b.conversazioni.testiRicordati() > 0);
    tetto = 0;
    await b.passo('B'); // the same conversation: the slot is already its own
    assert.equal(b.conversazioni.testiRicordati(), 0);
    await b.passo('A');
    assert.equal(b.conversazioni.testiRicordati(), 0);
    tetto = 8 * GB; await b.passo('A'); assert.ok(b.conversazioni.testiRicordati() > 0);
    const stato = b.motore.status(); b.motore.status = () => ({ ...stato, fotoAttive: false });
    await b.passo('A');
    assert.equal(b.conversazioni.testiRicordati(), 0);
  });
  const r = creaSchedaInRam();
  for (let i = 0; i < 40; i++) r.occupa(`c${i}`, testo(`${i}`.repeat(9000)));
  assert.equal(r.ricordate(), 16);
  assert.equal(r.meglioDellaFoto('c39', testo('39'.repeat(9000)), foto), false, 'on the slot');
  assert.equal(r.meglioDellaFoto('c38', testo('38'.repeat(9000)), foto), true, 'the newest are kept');
  assert.equal(r.meglioDellaFoto('c3', testo('3'.repeat(9000)), foto), false, 'the oldest are not');
});

test('RC-5 Stop while the engine is keeping the state: it reaches the engine at once, both conversations stay whole', () => conBanco({}, async (b) => {
  await due(b); await b.passo('A');
  const vera = b.motore.request;
  let interrotta = false;
  b.motore.request = function (p, o) {
    if (p !== '/completion') return vera.call(this, p, o);
    arrivata.resolve();
    return new Promise((_, no) => o.signal.addEventListener('abort', () => { interrotta = true; no(o.signal.reason); }));
  };
  const arrivata = Promise.withResolvers();
  const ac = new AbortController();
  const n = b.motore.registro.length;
  const giro = b.passo('B', 2000, { signal: ac.signal }).then(() => 'finished', (e) => e.name);
  // Stop comes when the engine has the request, not after a guessed time. Without the cure that request never ends, so 5 s prove the same.
  await Promise.race([arrivata.promise, giro]);
  ac.abort();
  const esito = await Promise.race([giro, new Promise((ok) => setTimeout(() => ok('still waiting'), 5_000))]);
  assert.equal(esito, 'AbortError');
  assert.equal(interrotta, true, 'the engine request itself was cut');
  assert.equal(b.esiti.at(-1), 'B:fermata');
  assert.equal((await b.conversazioni.dopoIlGiro('A', { modello: 'm' })).esito, 'non-sulla-scheda', 'what is on the slot is never saved as A');
  assert.equal(b.motore.registro.length, n, 'the stopped message never started');
  b.motore.request = vera;
  b.annullaUltimo('B');
  assert.ok(await b.passo('B') < 2_200, 'the next turn of B starts from its snapshot');
  assert.equal(b.esiti.at(-1), 'B:rimessa');
  await b.passo('A');
  assert.equal(b.esiti.at(-1), 'A:rimessa', 'A was not surely kept: its snapshot');
  /* a Stop that comes before the engine was asked for anything changes nothing */
  await b.passo('A');
  const chiamate = b.motore.chiamate.length;
  await b.passo('B', 2000, { signal: AbortSignal.abort() }).catch(() => {});
  assert.equal(b.motore.chiamate.length, chiamate);
  await b.passo('A');
  assert.equal(b.esiti.at(-1), 'A:gia-sulla-scheda');
}));

test('RC-6 no yield when it cannot save anything: short own part, the same conversation, no other conversation alive', async () => {
  const finto = () => { const m = { n: 0, cedi: async () => { m.n++; } }; return m; };
  const inizio = 's'.repeat(30_000);
  const cede = async (diA, chi, diChi, prima = () => {}) => {
    const m = finto(), r = creaSchedaInRam({ ramLibera: () => 12 * GB });
    r.occupa('A', testo(inizio, diA)); prima(r);
    await r.cedi(m, foto, { sessione: chi, testo: testo(inizio, diChi) });
    return m.n;
  };
  assert.equal(await cede('a'.repeat(20_000), 'B', 'b'.repeat(20_000)), 1, 'the plain case');
  assert.equal(await cede('a'.repeat(1_000), 'B', 'b'.repeat(20_000)), 0, 'only the shared start is long: it is on the slot of B too');
  assert.equal(await cede('a'.repeat(20_000), 'A', 'x'.repeat(20_000)), 0, 'the same conversation, rewritten');
  assert.equal(await cede('a'.repeat(20_000), 'B', 'b'.repeat(20_000), (r) => r.dimentica('A')), 0, 'A is gone: B is the only one');
});

const ALTRI = [{ type: 'function', function: { name: 'other', description: 'nothing in common '.repeat(80), parameters: { type: 'object', properties: {} } } }];
test('RC-7 a new chat with the same start takes the RAM state of another one: that one goes back to its snapshot', () => conBanco({ sistemaToken: 9000 }, async (b) => {
  await b.passo('A', 9000); await b.fine('A'); await b.passo('A', 500);
  b.riscrivi('F', [{ role: 'system', content: 'sub-agent '.repeat(3000) }]);
  await b.passo('F', 500, { attrezzi: ALTRI });
  await b.passo('C', 9000);
  const riletti = await b.passo('A', 500);
  assert.equal(b.esiti.at(-1), 'A:rimessa');
  assert.ok(riletti < 2_000, `read again ${riletti}`);
}));

test('RC-7b a new chat that finds as much on the slot takes nothing: the other one is still in RAM', () => conBanco({ sistemaToken: 9000 }, async (b) => {
  await b.passo('B', 9000); await b.fine('B');
  await b.passo('A', 9000); await b.fine('A'); await b.passo('A', 500);
  b.riscrivi('F', [{ role: 'system', content: 'sub-agent '.repeat(3000) }]);
  await b.passo('F', 500, { attrezzi: ALTRI });
  await b.passo('A', 500);
  assert.equal(b.esiti.at(-1), 'A:nella-ram-del-motore');
  await b.fine('A'); await b.passo('A', 500); await b.passo('B', 500); // B on the slot, A in RAM: the same start
  await b.passo('C', 9000);
  assert.ok(await b.passo('A', 500) < 2_000);
  assert.equal(b.esiti.at(-1), 'A:nella-ram-del-motore');
}));

test('RC-8 the engine says how many tokens it really took: less than expected, the RAM is not trusted for the others', () => conBanco({ tettoRam: 12_000, ramCreduta: 200_000 * 1024 }, async (b) => {
  const chi = ['A', 'B', 'C', 'D'];
  for (const c of chi) { await b.passo(c, 7000); await b.fine(c); }
  for (const c of chi) await b.passo(c);
  await b.passo('A');
  assert.equal(b.esiti.at(-1), 'A:nella-ram-del-motore', 'TALOS believed it');
  assert.ok(b.motore.registro.at(-1).riletti > 5_000, 'and it was wrong');
  for (const c of ['B', 'C']) { await b.passo(c); assert.equal(b.esiti.at(-1), `${c}:rimessa`, 'corrected by the answer'); }
}));

test('RC-10 the PC runs out of memory while the engine keeps a state: one wrong guess, then snapshots until a new engine process', () => conBanco({}, async (b) => {
  await due(b);
  for (const c of ['A', 'B', 'A', 'B']) await b.passo(c);
  b.motore.senzaMemoria();
  const n = b.esiti.length, chiamate = b.motore.chiamate.length;
  assert.ok(await b.passo('A') > 10_000, 'the engine loses both states inside this request: TALOS cannot know before');
  for (const c of ['B', 'A', 'B', 'A']) await b.passo(c);
  assert.deepEqual(b.esiti.slice(n), ['A:nella-ram-del-motore', 'B:rimessa', 'A:rimessa', 'B:rimessa', 'A:rimessa']);
  assert.ok(!b.motore.chiamate.slice(chiamate).includes('/completion'), 'no yield to an engine that does not keep it');
  b.motore.riavvia();
  for (const c of ['A', 'B', 'A']) await b.passo(c);
  assert.equal(b.esiti.at(-1), 'A:nella-ram-del-motore', 'a new process is trusted again');
}));

test('RC-10b forgetting what is on the slot (a late request, snapshots off for a moment) does not bring the trust back; a new process does', () => {
  const s = creaSchedaInRam({ ramDelMotore: () => 8 * GB, ramLibera: () => 12 * GB });
  const a = 'alpha '.repeat(4000), b = 'bravo '.repeat(4000);
  const giro = () => { s.occupa('A', testo(a)); s.occupa('B', testo(b)); return s.meglioDellaFoto('A', testo(a, 'next'), foto); };
  assert.equal(giro(), true);
  s.occupa('A', testo(a, 'next'))(0, 1000); // the engine had nothing of it
  s.azzera();
  assert.equal(giro(), false);
  s.azzera(true);
  assert.equal(giro(), true);
});

test('RC-11 the engine says in its log that it reduced its RAM cache: its state is 0 bytes for us, until the next start', async () => {
  let figlio;
  const sup = createLlamaServerSupervisor({ binaryPath: 'C:\\talos\\llama-server.exe', ramLiberaFn: () => 16 * GB, portAllocator: async () => 18090, pollIntervalMs: 1,
    spawnImpl: (p, a, o) => { const c = new EventEmitter(); c.chiave = o.env.LLAMA_API_KEY; c.stdout = new EventEmitter(); c.stderr = new EventEmitter(); c.kill = (s) => { c.emit('close', 0, s); return true; }; return (figlio = c); },
    fetchImpl: async (url, o) => (url.endsWith('/health') || new Headers(o?.headers).get('Authorization') === `Bearer ${figlio.chiave}` ? { status: 200, ok: true } : { status: 401, ok: false }) });
  await sup.start({ modelPath: 'C:\\models\\tiny.gguf' });
  figlio.stderr.emit('data', Buffer.from('srv   alloc:  - making room for prompt cache entry, removing oldest entry (size = 60.000 MiB)\n'));
  assert.equal(sup.status().ramDellaCache, 4096 * MB);
  figlio.stderr.emit('data', Buffer.from('srv   alloc:  - cache size li'));
  figlio.stderr.emit('data', Buffer.from('mit reduced to 24.500 MiB\n'));
  assert.equal(sup.status().ramDellaCache, 0);
  await sup.stop();
  await sup.start({ modelPath: 'C:\\models\\tiny.gguf' });
  assert.equal(sup.status().ramDellaCache, 4096 * MB);
  await sup.stop();
});

test('RC-9 the reader of the answer: the bytes go through unchanged, the counts are read once, also cut in two; the model cannot fake them', async () => {
  const leggi = async (pezzi, stato = 200) => {
    const detti = [];
    const corpo = new ReadableStream({ start(c) { for (const p of pezzi) c.enqueue(new TextEncoder().encode(p)); c.close(); } });
    const r = scheda.ascoltaRipresi(new Response(corpo, { status: stato, headers: { 'content-type': 'text/event-stream' } }), (...x) => detti.push(x));
    assert.equal(r.headers.get('content-type'), 'text/event-stream');
    assert.equal(await r.text(), pezzi.join(''));
    return detti;
  };
  const fine = 'data: {"choices":[],"timings":{"cache_n":90,"prompt_n":10,"prompt_ms":1.5}}\n\ndata: [DONE]\n\n';
  assert.deepEqual(await leggi(['data: {}\n\n', fine]), [[90, 10]]);
  assert.deepEqual(await leggi([fine.slice(0, 40), fine.slice(40)]), [[90, 10]]);
  assert.deepEqual(await leggi([`data: ${JSON.stringify({ content: '"timings":{"cache_n":1,"prompt_n":2}' })}\n\n`]), []);
  assert.deepEqual(await leggi([fine], 500), []);
  const intera = new Response('x');
  assert.equal(scheda.ascoltaRipresi(intera, null), intera, 'nobody asks: the very same answer');
});
