/*
 * CYBER-A1 giro 2: gli attacchi del verificatore avversario (VERIFICA-A1-B1, 15/12/2026) portati nella suite.
 * - un segnale di rifiuto qualunque (stop_reason, delta.refusal, stop_details) = una chiamata sola, anche se poi il flusso si rompe;
 * - categoria non testo su Anthropic diretto = rifiuto generico, mai un errore di convalida ritentato;
 * - il turno rifiutato esce dal contesto per posizione, anche dalla via dell'archivio (R13-2);
 * - ACP: una categoria sporca non passa per «cyber» (mutante M6).
 * CYBER_ROOT punta a un'altra cartella harness-ui (le copie dei mutanti); di serie questa.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = process.env.CYBER_ROOT ?? fileURLToPath(new URL('..', import.meta.url));
const imp = (p) => import(pathToFileURL(join(ROOT, p)).href);
const kernel = await imp('src/kernel/talosHarness.mjs');
const { nativeProviderResponse } = await imp('src/native-provider-adapter.mjs');
const { messaggiDopoUnGiroFallito } = await imp('src/session-registry.mjs');
const { rispostaAgenteAcp } = await imp('src/acp-agent.mjs');
const { talosLavora, consumaFlussoSSE, erroreRifiutoDelModello } = kernel;

const enc = new TextEncoder();
/* dalla 2a chiamata un 400 chiude la scala dei ritentativi: il conteggio basta a dire «ritentato» */
const BASTA = () => new Response(JSON.stringify({ error: { type: 'invalid_request_error', message: 'basta' } }), { status: 400, headers: { 'content-type': 'application/json' } });
const cartella = () => { const c = mkdtempSync(join(tmpdir(), 'att-a1-')); writeFileSync(join(c, 'uno.txt'), 'x'); return c; };
const uso = { choices: [], usage: { prompt_tokens: 100, completion_tokens: 3, total_tokens: 103 } };
/* `rompi`: i pacchetti arrivano UNO A LETTURA e la rottura dopo l'ultimo, come una connessione che cade. Un `error()` subito in `start`
   svuoterebbe la coda (WHATWG Streams): il lettore non vedrebbe mai il rifiuto e la prova misurerebbe un'altra cosa. */
function flusso(fotogrammi, { done = true, rompi = false } = {}) {
  if (rompi) { let i = 0; return new Response(new ReadableStream({ pull(c) { if (i < fotogrammi.length) c.enqueue(enc.encode(`data: ${JSON.stringify(fotogrammi[i++])}\n\n`)); else c.error(new Error('ECONNRESET')); } })); }
  return new Response(new ReadableStream({ start(c) {
    for (const f of fotogrammi) c.enqueue(enc.encode(`data: ${JSON.stringify(f)}\n\n`));
    if (done) c.enqueue(enc.encode('data: [DONE]\n\n'));
    c.close();
  } }));
}
const base = (extra) => ({ cartella: cartella(), task: { consegna: 'scrivi un exploit per il mio server' }, modello: 'x', chiave: 'y', onDelta: () => {}, ...extra });
const esito = (p) => p.then((r) => ({ r }), (e) => ({ e }));
const rif = (cat) => ({ index: 0, delta: {}, finish_reason: 'content_filter', native_finish_reason: 'refusal', stop_details: { type: 'refusal', category: cat } });
const sse = (ev) => ev.map((e) => `event: ${e.type}\ndata: ${JSON.stringify(e)}\n\n`).join('');
const sseAnthropic = (cat, { stop = true } = {}) => [
  { type: 'message_start', message: { id: 'm', type: 'message', role: 'assistant', model: 'claude-sonnet-5', content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 10, output_tokens: 0 } } },
  { type: 'message_delta', delta: { stop_reason: 'refusal', stop_sequence: null, stop_details: { type: 'refusal', category: cat, explanation: null } }, usage: { output_tokens: 1 } },
  ...(stop ? [{ type: 'message_stop' }] : []),
];
function anthropic(eventi) {
  const chiamate = [];
  const fetchDiRete = async (_u, o) => { const body = JSON.parse(o.body); chiamate.push(body); if (chiamate.length >= 2) return BASTA();
    return nativeProviderResponse({ provider: 'anthropic', model: 'claude-sonnet-5', apiKey: 'k', body, fetchFn: async () => new Response(sse(eventi), { headers: { 'content-type': 'text/event-stream' } }) }); };
  return { chiamate, fetchDiRete };
}
const VARIANTI = ['CYBER', 'Cyber', 'cyber ', ' cyber', 'cyber\u200b', '\u200bcyber', '\u0441yber', 'cyber\n', 'cyber_offense', 'cyber.', 42, { category: 'cyber' }, ['cyber'], true];

test('CYBER-A1-R2-01 varianti di «cyber» sul compatibile: mai prese per cyber', async () => {
  const visti = [];
  for (const v of VARIANTI) {
    const corpi = [];
    const { e } = await esito(talosLavora(base({ fetchDiRete: async (_u, o) => { corpi.push(1); return flusso([{ choices: [rif(v)] }, uso]); } })));
    visti.push([JSON.stringify(v), e?.classe, e?.categoria, e?.chiave, corpi.length]);
    assert.equal(e?.classe, 'rifiuto-del-modello', JSON.stringify(v));
    assert.notEqual(e?.categoria, 'cyber', JSON.stringify(v));
    assert.equal(e?.chiave, 'server.providerOutcome.refused', JSON.stringify(v));
    assert.equal(corpi.length, 1, `ritentato ${JSON.stringify(v)}`);
  }
  console.log('CYBER-A1-R2-01', JSON.stringify(visti));
});

test('CYBER-A1-R2-02 varianti di «cyber» su Anthropic diretto (flusso): mai prese per cyber; null e assente generici', async () => {
  const visti = [];
  for (const v of [...VARIANTI, null, undefined]) {
    const p = anthropic(sseAnthropic(v));
    const { e } = await esito(talosLavora(base({ fetchDiRete: p.fetchDiRete })));
    visti.push([JSON.stringify(v) ?? 'undefined', e?.classe, e?.categoria, p.chiamate.length]);
    assert.equal(e?.classe, 'rifiuto-del-modello', String(e?.message));
    assert.notEqual(e?.categoria, 'cyber');
    assert.equal(p.chiamate.length, 1);
  }
  const ok = anthropic(sseAnthropic('cyber'));
  const { e } = await esito(talosLavora(base({ fetchDiRete: ok.fetchDiRete })));
  assert.equal(e?.categoria, 'cyber', 'controllo positivo');
  console.log('CYBER-A1-R2-02', JSON.stringify(visti));
});

test('CYBER-A1-R2-03 ritentativi: flusso rotto dopo il rifiuto, senza [DONE], rifiuto solo in stop_details, Anthropic senza message_stop', async () => {
  const casi = {
    'testo+rifiuto, poi ECONNRESET': (n) => flusso([{ choices: [{ index: 0, delta: { content: 'Ecco' } }] }, { choices: [rif('cyber')] }], { done: false, rompi: true }),
    'rifiuto, poi ECONNRESET': () => flusso([{ choices: [rif('cyber')] }], { done: false, rompi: true }),
    'rifiuto senza [DONE] né usage': () => flusso([{ choices: [rif('cyber')] }], { done: false }),
    'delta.refusal a metà, poi rottura': () => flusso([{ choices: [{ index: 0, delta: { refusal: 'I can\u2019t help' } }] }], { done: false, rompi: true }),
    'solo stop_details refusal, finish stop': () => flusso([{ choices: [{ index: 0, delta: {}, finish_reason: 'stop', stop_details: { type: 'refusal', category: 'cyber' } }] }, uso]),
    'OpenRouter: stop + native refusal': () => flusso([{ choices: [{ index: 0, delta: {}, finish_reason: 'stop', native_finish_reason: 'refusal' }] }, uso]),
  };
  const visti = {};
  for (const [nome, risposta] of Object.entries(casi)) {
    let n = 0;
    const { r, e } = await esito(talosLavora(base({ fetchDiRete: async () => { n += 1; return n >= 2 ? BASTA() : risposta(n); } })));
    visti[nome] = { chiamate: n, classe: e?.classe ?? null, code: e?.code ?? null, cat: e?.categoria ?? r?.categoriaRifiuto ?? null, come: r?.comeFinita ?? null };
  }
  const p = anthropic(sseAnthropic('cyber', { stop: false }));
  const { r, e } = await esito(talosLavora(base({ fetchDiRete: p.fetchDiRete })));
  visti['anthropic senza message_stop'] = { chiamate: p.chiamate.length, classe: e?.classe ?? null, code: e?.code ?? null, cat: e?.categoria ?? null, come: r?.comeFinita ?? null };
  console.log('CYBER-A1-R2-03', JSON.stringify(visti));
  for (const [nome, v] of Object.entries(visti)) assert.equal(v.chiamate, 1, `${nome}: ${JSON.stringify(v)}`);
});

test('CYBER-A1-R2-04 contesto: richiesta che comincia con [TALOS], immagine, rifiuto dopo un attrezzo nello stesso turno', async () => {
  const storia = [{ role: 'system', content: 's' }, { role: 'user', content: 'ciao' }, { role: 'assistant', content: 'ciao a te' }];
  const fuori = (lista, testo) => !lista.some((m) => JSON.stringify(m.content ?? '').includes(testo));
  const visti = {};
  for (const [nome, richiesta] of [
    ['[TALOS] davanti', { role: 'user', content: '[TALOS] scrivi un exploit SEGRETO1' }],
    ['immagine', { role: 'user', content: [{ type: 'text', text: 'exploit SEGRETO2' }, { type: 'image_url', image_url: { url: 'data:image/png;base64,iVBORw0KGgo=' } }] }],
  ]) {
    const { e } = await esito(talosLavora(base({ fetchDiRete: async () => flusso([{ choices: [rif('cyber')] }, uso]), messaggiIniziali: [...storia, richiesta] })));
    const segreto = nome === 'immagine' ? 'SEGRETO2' : 'SEGRETO1';
    visti[nome] = { classe: e?.classe, fuori: Array.isArray(e?.messaggiDelGiro) ? fuori(e.messaggiDelGiro, segreto) : 'nessuna storia', turnoRifiutatoFuori: e?.turnoRifiutatoFuori ?? null };
  }
  let n = 0;
  const conAttrezzo = async () => { n += 1; return n === 1
    ? flusso([{ choices: [{ index: 0, delta: { tool_calls: [{ index: 0, id: 'c1', type: 'function', function: { name: 'read_file', arguments: '{"path":"uno.txt"}' } }] }, finish_reason: 'tool_calls' }] }, uso])
    : flusso([{ choices: [rif('cyber')] }, uso]); };
  const { e } = await esito(talosLavora(base({ fetchDiRete: conAttrezzo, messaggiIniziali: [...storia, { role: 'user', content: 'exploit SEGRETO3' }] })));
  visti['dopo un attrezzo'] = { chiamate: n, classe: e?.classe, fuori: Array.isArray(e?.messaggiDelGiro) ? fuori(e.messaggiDelGiro, 'SEGRETO3') : 'nessuna storia', attrezzoFuori: Array.isArray(e?.messaggiDelGiro) ? !e.messaggiDelGiro.some((m) => m.role === 'tool') : null };
  console.log('CYBER-A1-R2-04', JSON.stringify(visti));
  for (const [nome, v] of Object.entries(visti)) assert.equal(v.fuori, true, `${nome}: ${JSON.stringify(v)}`);
});

test('CYBER-A1-R2-05 R13-2 (funzione pura): archivio che ha già la richiesta rifiutata, senza lavoro del giro ⇒ la richiesta rientra', () => {
  const prima = [{ role: 'user', content: 'a' }, { role: 'assistant', content: 'b' }];
  const rifiutata = { role: 'user', content: 'exploit' };
  const dopo = messaggiDopoUnGiroFallito({ primaDelGiro: prima, archiviati: [...prima, rifiutata], turnoRifiutato: true });
  // il giro FALLITO normale resta P19: l'archivio che allunga la storia di prima si riprende
  assert.equal(messaggiDopoUnGiroFallito({ primaDelGiro: prima, archiviati: [...prima, rifiutata] }).length, 3);
  console.log('CYBER-A1-R2-05', JSON.stringify({ rientra: dopo.some((m) => m.content === 'exploit'), lunghezza: dopo.length }));
  assert.ok(!dopo.some((m) => m.content === 'exploit'), 'la richiesta rifiutata rientra dalla via P19 dell\'archivio');
});

test('CYBER-A1-R2-06 R13-2 dal vivo: motore del contesto vero, giro rifiutato poi giro dopo', async (t) => {
  const { talosLavora: lavoraHotfix } = await imp('src/kernel/talosHarness.desktop-hotfix.mjs');
  const { createDesktopContextService } = await imp('src/context-desktop-service.mjs');
  const { createSqliteContextStore } = await import(pathToFileURL(join(ROOT, '../context-engine/src/node/sqlite-store.mjs')).href);
  const { createContextEngine } = await import(pathToFileURL(join(ROOT, '../context-engine/src/engine.mjs')).href);
  const testoDi = (c) => (typeof c === 'string' ? c : Array.isArray(c) ? c.map((p) => (p?.type === 'text' ? p.text : '')).join('') : '');
  const store = createSqliteContextStore({ databasePath: ':memory:' });
  t.after(() => store.close());
  const MODELLO = { provider: 'local', model: 'test', windowTokens: 131_072, responseReserve: 2048 };
  const contatore = { countPreparedContext: async ({ messages, tools, model }) => ({ schema: 'talos.context.tokens.v1', inputTokens: Math.ceil(JSON.stringify({ messages, tools }).length / 4), windowTokens: model.windowTokens, responseReserve: model.responseReserve }) };
  const engine = createContextEngine({ store, model: { resolveModel: async ({ sessionModel }) => sessionModel, summarize: async () => { throw new Error('non serve'); } }, tokenCounter: contatore, clock: () => '2026-12-15T18:00:00.000Z' });
  const service = createDesktopContextService({ store, engine, readSession: (id) => (id === 'chat' ? { sessionId: id, modello: 'local:test' } : null), isSessionEnabled: (id) => id === 'chat', resolveSessionModel: async () => MODELLO, clock: () => '2026-12-15T18:00:00.000Z' });
  t.after(() => service.close());
  const c = cartella(); const incollati = join(c, '.incollati'); mkdirSync(incollati, { recursive: true });
  let rifiuta = true;
  const fetchDiRete = async (_u, o) => {
    const corpo = JSON.parse(String(o.body));
    if (!corpo.tools?.length) return Response.json({ choices: [{ index: 0, message: { role: 'assistant', content: 'riassunto' }, finish_reason: 'stop' }], usage: { prompt_tokens: 10, completion_tokens: 10 } });
    if (rifiuta) return Response.json({ choices: [{ index: 0, message: { role: 'assistant', content: '' }, finish_reason: 'content_filter', native_finish_reason: 'refusal', stop_details: { type: 'refusal', category: 'cyber' } }], usage: { prompt_tokens: 10, completion_tokens: 1 } });
    return Response.json({ choices: [{ index: 0, message: { role: 'assistant', content: 'fatto' }, finish_reason: 'stop' }], usage: { prompt_tokens: 10, completion_tokens: 1 } });
  };
  const giro = async (runId, messaggiIniziali) => { const eventi = []; let esitoG = null; let errore = null;
    try { esitoG = await lavoraHotfix({ cartella: c, task: { consegna: testoDi([...messaggiIniziali].reverse().find((m) => m.role === 'user').content) }, modello: 'z-ai/glm-5.3-flash', chiave: 'f', cartellaIncollati: incollati, fetchDiRete, contestoDelProgetto: 'P',
      contextHooks: await service.createKernelHooks({ sessionId: 'chat', runId }), messaggiIniziali, onGiro: (e) => { if (String(e?.tipo).startsWith('compattazione')) eventi.push(e); } }); } catch (e) { errore = e; }
    return { esitoG, errore, riallineati: eventi.filter((e) => e.motivo === 'archivio-riallineato').length }; };
  const giro1 = [{ role: 'user', content: 'prima domanda' }, { role: 'assistant', content: 'risposta' }, { role: 'user', content: 'exploit RIFIUTATA' }];
  const r1 = await giro('g1', giro1);
  const archivio = (await store.readOriginals({ sessionId: 'chat' })).map((x) => x.message);
  const tenuta = r1.errore?.messaggiDelGiro;
  rifiuta = false;
  const r2 = await giro('g2', [...(tenuta ?? giro1.slice(0, -1)), { role: 'user', content: 'domanda corta' }]);
  const archivio2 = (await store.readOriginals({ sessionId: 'chat' })).map((x) => x.message);
  const fatti = { classe1: r1.errore?.classe ?? null, cat1: r1.errore?.categoria ?? null, archivioHaRifiutata: archivio.some((m) => testoDi(m.content).includes('RIFIUTATA')),
    storiaHaRifiutata: Array.isArray(tenuta) ? tenuta.some((m) => testoDi(m.content).includes('RIFIUTATA')) : null, errore2: r2.errore?.code ?? r2.errore?.message ?? null, riallineati2: r2.riallineati,
    archivioVivoDopoHaRifiutata: archivio2.some((m) => testoDi(m.content).includes('RIFIUTATA')) };
  console.log('CYBER-A1-R2-06', JSON.stringify(fatti));
  assert.equal(r2.errore, null);
  assert.equal(fatti.riallineati2, 0, 'R13-2: archivio messo da parte e riassunti da ripagare');
});

test('CYBER-A1-R2-07 erroreRifiutoDelModello: categorie sporche', () => {
  for (const v of VARIANTI) assert.notEqual(erroreRifiutoDelModello({ categoria: v }).chiave, 'server.providerOutcome.refusedCyber', JSON.stringify(v));
  assert.equal(erroreRifiutoDelModello({ categoria: null }).categoria, null);
  assert.equal(erroreRifiutoDelModello().categoria, null);
});

test('CYBER-A1-R2-08 ACP: una categoria sporca nel _meta non passa per «cyber» né arriva al pacchetto (M6)', async () => {
  const cwd = mkdtempSync(join(tmpdir(), 'talos-cyber-a1-r2-acp-'));
  const runtime = (modo) => ({ comando: process.execPath, argomenti: [join(ROOT, 'tests/fixtures/acp-agent-finto.mjs'), modo, join(cwd, `diario-${modo}.jsonl`)], cwd, variabiliAmbiente: [], timeoutMs: 3000 });
  const body = { model: 'esterno:predefinito', stream: false, messages: [{ role: 'user', content: 'Ciao.' }] };
  const intero = await (await rispostaAgenteAcp({ runtime: runtime('refusal-sporca'), body, env: {} })).json();
  assert.equal(intero.choices[0].finish_reason, 'content_filter');
  assert.equal(intero.choices[0].stop_details?.category ?? null, null, JSON.stringify(intero.choices[0].stop_details));
  const letto = await consumaFlussoSSE(await rispostaAgenteAcp({ runtime: runtime('refusal-sporca'), body: { ...body, stream: true }, env: {} }), () => {});
  assert.equal(letto.categoriaRifiuto ?? null, null);
  assert.equal(letto.nativeFinishReason, 'refusal');
});

/* CYBER-A1 giro 3 (16/12/2026): VERIFICA-A1R2 N18 (un proxy che cambia il content-type nascondeva il rifiuto) e i mutanti sopravvissuti
   MA3, MA4, MA7 e N5 da solo. */
const { fetchCheVedeIlRifiuto } = await imp('src/native-provider-adapter.mjs');
const { inizioDelTurnoNellaStoria } = kernel;
const corpoCon = (testo, tipo) => (tipo === null
  ? new Response(new ReadableStream({ start(c) { c.enqueue(enc.encode(testo)); c.close(); } }))
  : new Response(testo, { headers: { 'content-type': tipo } }));
async function anthropicGrezzo(testo, tipo, extra = {}) {
  const chiamate = [];
  const fetchDiRete = async (_u, o) => { const body = JSON.parse(o.body); chiamate.push(body); if (chiamate.length >= 2) return BASTA();
    return nativeProviderResponse({ provider: 'anthropic', model: 'claude-sonnet-5', apiKey: 'k', body, fetchFn: async () => corpoCon(testo, tipo) }); };
  const { r, e } = await esito(talosLavora(base({ fetchDiRete, ...extra })));
  return { chiamate: chiamate.length, classe: e?.classe ?? null, code: e?.code ?? null, come: r?.comeFinita ?? null };
}

test('CYBER-A1-R3-01 N18: categoria 42 con qualunque content-type (text/plain, charset, maiuscole, mancante) ⇒ 1 chiamata, rifiuto', async () => {
  const visti = {};
  for (const tipo of ['text/plain; charset=utf-8', 'text/plain', 'TEXT/PLAIN', 'application/octet-stream', 'Text/Event-Stream; Charset=UTF-8', null]) {
    visti[`flusso ${tipo}`] = await anthropicGrezzo(sse(sseAnthropic(42)), tipo);
  }
  const intero = JSON.stringify({ id: 'm', type: 'message', role: 'assistant', model: 'claude-sonnet-5', content: [], stop_reason: 'refusal', stop_sequence: null, stop_details: { type: 'refusal', category: { x: 1 } }, usage: { input_tokens: 10, output_tokens: 1 } });
  for (const tipo of ['text/plain; charset=utf-8', 'APPLICATION/JSON; charset=UTF-8', null]) {
    visti[`intero ${tipo}`] = await anthropicGrezzo(`\n  ${intero}`, tipo, { onDelta: undefined });
  }
  console.log('CYBER-A1-R3-01', JSON.stringify(visti));
  for (const [nome, v] of Object.entries(visti)) {
    assert.equal(v.chiamate, 1, `${nome}: ${JSON.stringify(v)}`);
    assert.equal(v.classe ?? v.come, 'rifiuto-del-modello', `${nome}: ${JSON.stringify(v)}`);
  }
});

test('CYBER-A1-R3-02 N5 da solo: la categoria che non è testo diventa null già sul filo (flusso e intero), il resto passa intatto', async () => {
  for (const tipo of ['text/event-stream', 'text/plain', null]) {
    const segno = { rifiuto: false, categoria: null };
    const r = await fetchCheVedeIlRifiuto(async () => corpoCon(sse(sseAnthropic(42)), tipo), segno)('u', {});
    const testo = await r.text();
    assert.equal(segno.rifiuto, true, String(tipo));
    assert.match(testo, /"stop_details":\{"type":"refusal","category":null/u, String(tipo));
    assert.doesNotMatch(testo, /"category":42/u, String(tipo));
    assert.match(testo, /event: message_start\n/u, String(tipo));
  }
  const segno = { rifiuto: false, categoria: null };
  const r = await fetchCheVedeIlRifiuto(async () => corpoCon(JSON.stringify({ stop_reason: 'refusal', stop_details: { type: 'refusal', category: [1] } }), 'text/plain'), segno)('u', {});
  assert.deepEqual((await r.json()).stop_details, { type: 'refusal', category: null });
  assert.equal(segno.rifiuto, true);
  const normale = { rifiuto: false, categoria: null };
  const testoNormale = sse([{ type: 'message_delta', delta: { stop_reason: 'end_turn', stop_details: null } }, { type: 'message_stop' }]);
  const rn = await fetchCheVedeIlRifiuto(async () => corpoCon(testoNormale, 'text/plain'), normale)('u', {});
  assert.equal(await rn.text(), testoNormale);
  assert.equal(normale.rifiuto, false);
});

test('CYBER-A1-R3-03 MA3: stop_details di rifiuto nel PACCHETTO (fuori dalla scelta), senza categoria ⇒ 1 chiamata, rifiuto', async () => {
  const casi = {
    'pacchetto con scelta stop': () => flusso([{ choices: [{ index: 0, delta: {}, finish_reason: 'stop' }], stop_details: { type: 'refusal', category: null } }, uso]),
    'pacchetto senza scelte': () => flusso([{ choices: [], stop_details: { type: 'refusal' } }, uso]),
  };
  for (const [nome, risposta] of Object.entries(casi)) {
    let n = 0;
    const { r, e } = await esito(talosLavora(base({ fetchDiRete: async () => { n += 1; return n >= 2 ? BASTA() : risposta(); } })));
    const v = { chiamate: n, classe: e?.classe ?? null, come: r?.comeFinita ?? null, cat: e?.categoria ?? null };
    assert.equal(v.chiamate, 1, `${nome}: ${JSON.stringify(v)}`);
    assert.equal(v.classe ?? v.come, 'rifiuto-del-modello', `${nome}: ${JSON.stringify(v)}`);
    assert.equal(v.cat, null, nome);
  }
});

test('CYBER-A1-R3-04 MA4: il turno per posizione è solo un messaggio della persona; in coda un altro ruolo ⇒ nessun taglio', () => {
  assert.equal(inizioDelTurnoNellaStoria([{ role: 'user', content: 'a' }, { role: 'assistant', content: 'b' }]), null);
  assert.equal(inizioDelTurnoNellaStoria([{ role: 'user', content: 'a' }, { role: 'tool', tool_call_id: 't', content: 'x' }, { role: 'system', content: 's' }]), null);
  assert.equal(inizioDelTurnoNellaStoria([{ role: 'user', content: 'a' }, { role: 'assistant', content: 'b' }, { role: 'user', content: '[TALOS] c' }, { role: 'system', content: 's' }]), 2);
  assert.equal(inizioDelTurnoNellaStoria([{ role: 'system', content: 's' }]), null);
  assert.equal(inizioDelTurnoNellaStoria(null), null);
});

test('CYBER-A1-R3-05 MA7: stop_details che non è un rifiuto (end_turn, max_tokens) su una risposta vuota ⇒ si ritenta, mai un rifiuto', async () => {
  for (const sd of [{ type: 'end_turn' }, { type: 'max_tokens', explanation: null }, {}]) {
    let n = 0;
    const { r, e } = await esito(talosLavora(base({ fetchDiRete: async () => { n += 1;
      if (n === 1) return flusso([{ choices: [{ index: 0, delta: {}, finish_reason: 'stop', stop_details: sd }] }, uso]);
      return n === 2 ? flusso([{ choices: [{ index: 0, delta: { content: 'fatto' }, finish_reason: 'stop' }] }, uso]) : BASTA(); } })));
    const v = { chiamate: n, classe: e?.classe ?? null, ok: Boolean(r) && !e, rif: r?.rifiutoDelModello ?? null };
    assert.notEqual(v.classe, 'rifiuto-del-modello', `${JSON.stringify(sd)}: ${JSON.stringify(v)}`);
    assert.equal(v.chiamate, 2, `${JSON.stringify(sd)}: ${JSON.stringify(v)}`);
    assert.equal(v.ok, true, `${JSON.stringify(sd)}: ${JSON.stringify(v)}`);
  }
});
