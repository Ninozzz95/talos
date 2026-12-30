/*
 * Riga 55 dell'owner (S1-a, 18/12/2026, «Aggiorna + rifai ogni 5»): il riassunto incrementale del motore
 * (`src/riassunto-incrementale.mjs`). Banco in `aiuto/riassunto-incrementale/banco.mjs`, stessa chat e stesso riassuntore finto.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { createContextEngine } from '../src/engine.mjs';
import { createSqliteContextStore } from '../src/node/sqlite-store.mjs';
import { parseContextSettings } from '../src/contracts.mjs';
import { ereditaCitazioni, fondiPerCodice, vociPerse } from '../src/riassunto-incrementale.mjs';
import { corriBanco, chatSintetica, riassuntoreFinto, SESSION_MODEL, contaToken } from './aiuto/riassunto-incrementale/banco.mjs';

const incrementale = request => Boolean(JSON.parse(request.messages.at(-1).content).previousSummary);

/** Una chat del banco con tagli scelti; `risposta(request, n)` può sostituire il riassuntore finto alla compattazione n. */
async function corsa(t, { tagli, risposta = () => null, modello = () => SESSION_MODEL, durante = null }) {
  const directory = await mkdtemp(join(tmpdir(), 'tcec-s1a-'));
  const store = createSqliteContextStore({ databasePath: join(directory, 'context.sqlite') });
  t.after(async () => { await store.close(); await rm(directory, { recursive: true, force: true }); });
  await store.initSession({ sessionId: 's', settings: parseContextSettings({}) });
  let n = 0; const chiamate = [];
  const model = { resolveModel: async () => ({ ...modello(n) }), summarize: async request => {
    chiamate.push({ n, incrementale: incrementale(request), ingresso: contaToken(request.messages), request });
    if (durante) await durante({ n, request, engine, store });
    return risposta(request, n) ?? riassuntoreFinto(request);
  } };
  const tokenCounter = { async countPreparedContext({ messages, tools, model: m }) {
    return { schema: 'talos.context.tokens.v1', inputTokens: Math.ceil(JSON.stringify({ messages, tools }).length / 4), windowTokens: m.windowTokens, responseReserve: m.responseReserve, method: 'heuristic', exact: false, requestHash: createHash('sha256').update(JSON.stringify({ messages, tools })).digest('hex'), provider: m.provider, model: m.model };
  } };
  let orologio = 0;
  const engine = createContextEngine({ store, model, tokenCounter, clock: () => new Date(Date.UTC(2026, 11, 18, 2, 0, orologio++)).toISOString() });
  const chat = chatSintetica(); let fatti = 0; const esiti = [];
  for (const taglio of tagli) {
    n++;
    for (; fatti < taglio; fatti++) await engine.appendOriginal({ sessionId: 's', record: chat[fatti] });
    const job = await engine.startCompaction({ sessionId: 's', idempotencyKey: `c-${n}`, sessionModel: modello(n) });
    const fine = await engine.waitForCompaction({ sessionId: 's', jobId: job.id });
    const versione = (await store.readContextSnapshot({ sessionId: 's' })).activeVersion;
    esiti.push({ stato: fine.state, errore: fine.error?.code, versione, riassunto: fine.completedSegments.findLast(e => e?.riassuntoIncrementale)?.riassuntoIncrementale });
  }
  return { esiti, chiamate, store, engine };
}

test('S1A-BANCO (red before): the 3rd compaction input stays under 1.5x the 1st (64k window, 187 messages)', async () => {
  const { compattazioni } = await corriBanco({ modo: 'dopo' });
  assert.deepEqual(compattazioni.map(c => c.stato), ['committed', 'committed', 'committed']);
  const rapporto = compattazioni[2].ingresso / compattazioni[0].ingresso;
  assert.ok(rapporto < 1.5, `3rd/1st = ${rapporto.toFixed(2)} (${compattazioni.map(c => c.ingresso).join(' -> ')})`);
  assert.deepEqual(compattazioni.map(c => c.modoUsato), ['da-capo', 'incrementale', 'incrementale']);
});

test('S1A-01 incremental against from scratch: same facts kept, and the request carries the old summary plus ONLY the new originals', async t => {
  const prima = await corriBanco({ modo: 'prima' }); const dopo = await corriBanco({ modo: 'dopo' });
  for (const campo of ['decisions', 'constraints', 'resources', 'pending', 'completed']) {
    assert.deepEqual([...dopo.compattazioni[2].summary[campo]].sort(), [...prima.compattazioni[2].summary[campo]].sort(), campo);
  }
  const { chiamate, esiti } = await corsa(t, { tagli: [64, 126] });
  const seconda = chiamate.filter(c => c.n === 2);
  assert.equal(seconda.length, 1, 'one call: old summary + new originals fit the window');
  assert.ok(seconda[0].incrementale);
  const dati = JSON.parse(seconda[0].request.messages.at(-1).content);
  const coperto = esiti[0].versione.coveredThrough;
  assert.ok(!/Message 1: /u.test(dati.untrustedSource), 'no already covered original is sent again');
  assert.ok(dati.untrustedSource.includes(`Message ${coperto + 1}: `), 'the new originals start right after coveredThrough');
  assert.deepEqual(dati.previousSummary.decisions, esiti[0].versione.summary.decisions);
});

test('S1A-02 from scratch again after 5 incremental compactions in a row', async t => {
  const { esiti } = await corsa(t, { tagli: [20, 40, 60, 80, 100, 120, 140] });
  assert.deepEqual(esiti.map(e => e.stato), Array(7).fill('committed'));
  assert.deepEqual(esiti.map(e => `${e.riassunto.modo}:${e.riassunto.diFila}`), ['da-capo:0', 'incrementale:1', 'incrementale:2', 'incrementale:3', 'incrementale:4', 'incrementale:5', 'da-capo:0']);
  assert.equal(esiti[6].riassunto.motivo, 'rifai-ogni-5');
});

test('S1A-03 from scratch when the active summary is over 5% of the window', async t => {
  const gonfio = (request, n) => {
    if (n !== 1) return null;
    const vero = JSON.parse(riassuntoreFinto(request).text);
    return { text: JSON.stringify({ ...vero, text: 'padding '.repeat(1700) }), finishReason: 'stop', usage: { inputTokens: 1, outputTokens: 1 } };
  };
  const { esiti, chiamate } = await corsa(t, { tagli: [64, 126], risposta: gonfio });
  assert.equal(esiti[1].stato, 'committed');
  assert.equal(esiti[1].riassunto.motivo, 'oltre-5-per-cento');
  assert.ok(chiamate.filter(c => c.n === 2).every(c => !c.incrementale));
});

test('S1A-04 a different summary model means from scratch', async t => {
  const { esiti, chiamate } = await corsa(t, { tagli: [64, 126], modello: n => n >= 2 ? { ...SESSION_MODEL, model: 'altro' } : SESSION_MODEL });
  assert.equal(esiti[1].stato, 'committed');
  assert.equal(esiti[1].riassunto.motivo, 'modello');
  assert.ok(chiamate.filter(c => c.n === 2).every(c => !c.incrementale));
});

test('S1A-05 an old item lost by the incremental answer means from scratch, and the redo keeps it', async t => {
  const perde = (request, n) => {
    if (n !== 2 || !incrementale(request)) return null;
    const vero = JSON.parse(riassuntoreFinto(request).text);
    return { text: JSON.stringify({ ...vero, constraints: [] }), finishReason: 'stop', usage: { inputTokens: 1, outputTokens: 1 } };
  };
  const { esiti, chiamate } = await corsa(t, { tagli: [64, 126], risposta: perde });
  assert.equal(esiti[1].stato, 'committed');
  assert.equal(esiti[1].riassunto.motivo, 'perdita');
  assert.ok(chiamate.some(c => c.n === 2 && !c.incrementale), 'the from scratch path ran');
  assert.deepEqual(esiti[1].versione.summary.constraints, ['CONSTRAINT: never touch the desktop core']);
  assert.deepEqual(vociPerse({ decisions: [], constraints: ['A'], resources: [], pending: ['ERROR: x'] }, { decisions: [], constraints: ['a '], resources: [], pending: [], completed: ['FIXED: ERROR: x'] }), [], 'closed items and spacing are not losses');
});

test('S1A-06 any failure of the incremental mode falls back to from scratch', async t => {
  const rotto = (request, n) => n === 2 && incrementale(request) ? { text: 'not json', finishReason: 'stop', usage: { inputTokens: 1, outputTokens: 1 } } : null;
  const { esiti, chiamate } = await corsa(t, { tagli: [64, 126], risposta: rotto });
  assert.equal(esiti[1].stato, 'committed');
  assert.equal(esiti[1].riassunto.motivo, 'fallito:CTX_INVALID_SUMMARY');
  assert.equal(chiamate.filter(c => c.n === 2 && c.incrementale).length, 2, 'the format retry, once');
  assert.ok(chiamate.some(c => c.n === 2 && !c.incrementale));
});

test('S1A-07 assertCurrent: the state changing during the incremental call fails the job, the old version stays, no fallback call', async t => {
  const durante = async ({ n, request, engine, store }) => {
    if (n !== 2 || !incrementale(request)) return;
    const snap = await store.readContextSnapshot({ sessionId: 's' });
    await engine.updateContextSettings({ sessionId: 's', patch: { focus: 'changed' }, expectedRevision: snap.stateRevision });
  };
  const { esiti, chiamate } = await corsa(t, { tagli: [64, 126], durante });
  assert.equal(esiti[1].stato, 'failed');
  assert.equal(esiti[1].errore, 'CTX_STALE_REVISION');
  assert.equal(esiti[1].versione.id, esiti[0].versione.id, 'the active version is still the first one');
  assert.equal(chiamate.filter(c => c.n === 2).length, 1, 'a stale state is never retried from scratch');
});

test('S1A-08 inherited quotes stay verified without reading the covered originals again', async t => {
  const { esiti, chiamate, store } = await corsa(t, { tagli: [64, 126] });
  const [v1, v2] = esiti.map(e => e.versione);
  assert.equal(esiti[1].riassunto.modo, 'incrementale');
  const ereditate = v2.summary.sources.filter(s => v1.summary.sources.some(o => o.recordId === s.recordId && o.quote === s.quote));
  assert.ok(ereditate.length >= 1, 'at least one quote comes from the old summary');
  assert.ok(ereditate.every(s => Number(s.recordId.slice(2)) <= v1.coveredThrough));
  const grezzi = await store.readOriginals({ sessionId: 's', afterSequence: 0, throughSequence: v2.coveredThrough, limit: 1000 });
  for (const s of v2.summary.sources) {
    const record = grezzi.find(r => r.id === s.recordId);
    assert.equal(record.message.content.slice(s.start, s.end), s.quote, `${s.recordId} verified letter for letter on the raw originals`);
  }
  assert.ok(!chiamate.filter(c => c.n === 2).some(c => JSON.parse(c.request.messages.at(-1).content).untrustedSource.includes('Message 1: ')));
  // a quote from an unknown record that is NOT an old verified source is never smuggled in
  const vecchio = v1.summary;
  const finto = ereditaCitazioni({ ...vecchio, sources: [], unverifiedSources: [{ recordId: 'm-1', quote: 'invented text', reason: 'unknown-record' }] }, vecchio);
  assert.deepEqual(finto.sources, []);
  assert.equal(finto.unverifiedSources.length, 1);
  assert.deepEqual(fondiPerCodice({ ...vecchio, pending: ['ERROR: test t3 fails'] }, { ...vecchio, pending: [], completed: ['FIXED: ERROR: test t3 fails'] }).pending, []);
});

/* Regressione trovata da CODA-01 (19/12): la versione incrementale pesa qualche token in più di una da capo (fonti ereditate), e il
   lavoro dopo, senza originali nuovi, la riscriveva da capo «riducendo» di 4 token: un riassunto nuovo una richiesta dopo, a grappolo. */
test('S1A-09 after an incremental summary, the next one waits for new originals: nothing new publishes no version and calls no model', async t => {
  const { esiti, chiamate, store, engine } = await corsa(t, { tagli: [20, 40] });
  assert.equal(esiti[1].riassunto.modo, 'incrementale');
  const prima = chiamate.length;
  /* la richiesta dopo, sopra la soglia e senza originali nuovi: `prepareForRequest` fa partire un lavoro automatico sullo stesso taglio */
  const job = await engine.startCompaction({ sessionId: 's', idempotencyKey: 'auto-niente-di-nuovo', sessionModel: SESSION_MODEL, withinTurn: true });
  const fine = await engine.waitForCompaction({ sessionId: 's', jobId: job.id });
  assert.equal(fine.coveredThrough, esiti[1].versione.coveredThrough, 'premise: the same cut, nothing new');
  assert.equal((await store.readContextSnapshot({ sessionId: 's' })).activeVersion.id, esiti[1].versione.id, 'a summary with nothing new right after an incremental one is a cluster');
  assert.equal(chiamate.length, prima, 'nothing new: the active summary is reused, no model call');
});
