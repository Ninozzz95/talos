import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmdirSync } from 'node:fs';
import { join } from 'node:path';
import { talosLavora, ATTREZZI_OPENAI, ATTREZZI_ESTESI_OPENAI } from '../src/kernel/talosHarness.mjs';
import { compileToolParameters } from '../src/context-tool-catalog.mjs';
import { risolviChiamataDelPonte } from '../src/kernel/ponte-attrezzi.mjs';

const parameters = { type: 'object', additionalProperties: false, properties: {
  entries: { type: 'array', minItems: 1, items: { type: 'object', properties: {
    level: { type: 'integer', minimum: 1, maximum: 3 }, mode: { type: 'string', enum: ['a', 'b'] },
  }, required: ['level', 'mode'] } },
}, required: ['entries'] };
const tools = [{ type: 'function', function: { name: 'store', parameters } }];
test('029-C1 bridge enforces nested schema without coercion and still honors the live catalog', () => {
  const resolve = (args, list = tools) => risolviChiamataDelPonte({ name: 'store', arguments: args }, list, { motoreLocale: true });
  const good = { entries: [{ level: 2, mode: 'a' }] };
  assert.deepEqual(resolve(good), { nome: 'store', argomenti: good });
  for (const entry of [{ level: '2', mode: 'a' }, { level: 4, mode: 'a' }, { level: 2, mode: 'c' }, { mode: 'a' }])
    assert.match(resolve({ entries: [entry] }).rifiuto ?? '', /REFUSED/);
  assert.ok(resolve({ ...good, extra: true }).rifiuto);
  assert.ok(resolve({ entries: [] }).rifiuto);
  assert.ok(resolve(good, []).rifiuto);
  const withDefault = { type: 'object', properties: { x: { type: 'number', default: 1 } }, required: ['x'] };
  assert.ok(resolve({}, [{ function: { name: 'store', parameters: withDefault } }]).rifiuto);
  assert.ok(resolve(null, [{ function: { name: 'store', parameters: { type: 'object' } } }]).rifiuto);
});

const call = (id, name, args) => ({ id, type: 'function', function: { name, arguments: args } });
function stream(deltas, finish_reason) {
  const chunks = [...deltas.map(delta => ({ choices: [{ delta }] })), { choices: [{ delta: {}, finish_reason }] }];
  return new Response(chunks.map(x => 'data: ' + JSON.stringify(x) + '\n\n').join('') + 'data: [DONE]\n\n',
    { headers: { 'Content-Type': 'text/event-stream' } });
}
async function run(t, first, { streaming = false, finish = 'tool_calls', content = '', bridge = false, retry, reasoning, ...options } = {}) {
  const cartella = mkdtempSync(join(import.meta.dirname, '029-call-'));
  t.after(() => rmdirSync(cartella));
  const reads = [], hooks = [], requests = [], notes = [];
  const result = await talosLavora({
    cartella, modello: 'local:fixture', task: { consegna: 'Read once' }, chiave: 'fixture', reasoning,
    attrezziDifferiti: bridge, strumentiEstesi: ['web_search', 'notes_create'],
    livelloAccesso: 'accesso-pieno', chiediApprovazioneFn: async () => true,
    onNoteCrea: async data => { notes.push(data); return { ok: true, esito: 'saved' }; },
    ricercaWeb: { provider: 'fixture' }, cacheWeb: { async around({ query }) { reads.push(query); return { value: 'fixture' }; } },
    richiediRicercaFn: async () => { throw new Error('unexpected search'); },
    hookFn: async e => { if (e.tipo === 'pre_tool_call') hooks.push(e.azione); },
    ...options,
    ...(streaming ? { onDelta() {} } : {}),
    fetchDiRete: async (_, o) => {
      requests.push(JSON.parse(o.body));
      const initial = requests.length === 1;
      if (streaming) return initial ? stream(first, finish) : stream([{ content: 'done' }], 'stop');
      const calls = initial ? first : requests.length === 2 ? retry : null;
      const message = calls ? { role: 'assistant', content, tool_calls: calls } : { role: 'assistant', content: 'done' };
      return Response.json({ choices: [{ message, finish_reason: initial ? finish : calls ? 'tool_calls' : 'stop' }] });
    },
  });
  return { reads, hooks, requests, notes, outcomes: result.messaggiFinali.filter(m => m.role === 'tool') };
}

test('029-C2 malformed JSON with visible text and non-objects cannot execute even an optional-argument tool', async t => {
  const bad = ['{"depth":', '{"depth":"2"}', 'null', '[]', 'false', '42', null, { depth: 2 }];
  const { hooks, outcomes, requests } = await run(t, bad.map((a, i) => call(String(i), 'elenca', a)), { content: 'looking' });
  assert.deepEqual(hooks, []);
  assert.equal(outcomes.length, bad.length);
  for (const m of outcomes) assert.match(m.content, /REFUSED|INCOMPLETE/);
  assert.equal(requests.length, 2);
  assert.equal(requests[1].messages.find(m => m.tool_calls).tool_calls[0].function.arguments, '{}');
});

test('029-C3 streaming fragments, interleaved calls and no dispatch on invalid early reads', async t => {
  const part = (index, fn, id) => ({ tool_calls: [{ index, id, type: 'function', function: fn }] });
  const result = await run(t, [
    part(0, { name: 'web_search', arguments: '{"query":"bad","maxResults":"3"}' }, 'a'),
    part(1, { name: 'web_', arguments: '{"qu' }, 'b'),
    part(2, { name: 'web_search', arguments: '{"query":' }, 'c'),
    part(1, { name: 'search', arguments: 'ery":"good"}' }),
  ], { streaming: true });
  assert.deepEqual(result.reads, ['good']);
  assert.deepEqual(result.hooks, ['web_search']);
  assert.equal(result.outcomes.length, 3);
  assert.equal(result.requests.length, 2);
});

test('029-C4 optional empty call remains valid, truncated sibling cannot dispatch or trigger a replay', async t => {
  const { hooks, outcomes, requests } = await run(t, [call('a', 'elenca', '{}'), call('b', 'elenca', '{"depth":')], { content: 'one', finish: 'length' });
  assert.deepEqual(hooks, ['elenca']);
  assert.equal(outcomes.length, 2);
  assert.match(outcomes[1].content, /INCOMPLETE/);
  assert.equal(requests.length, 2);
});

test('029-C5 invalid target behind tool_call never reaches the pre-hook or early reads', async t => {
  const { hooks, reads, outcomes } = await run(t, [call('x', 'tool_call', JSON.stringify({ name: 'web_search', arguments: { query: 'x', maxResults: '3' } }))], { bridge: true });
  assert.deepEqual(reads, []);
  assert.deepEqual(hooks, []);
  assert.match(outcomes[0].content, /REFUSED/);
});

test('029-C6 a later fragment invalidates an apparently complete read, a non-string fragment is never an empty call', async t => {
  const result = await run(t, [
    { tool_calls: [{ index: 0, ...call('a', 'web_search', '{"query":"early"}') }] },
    { tool_calls: [{ index: 1, ...call('b', 'elenca', false) }] },
    { tool_calls: [{ index: 0, function: { arguments: 'junk' } }] },
  ], { streaming: true });
  assert.deepEqual(result.reads, []);
  assert.deepEqual(result.hooks, []);
});

test('029-C7 established file aliases still reach the existing permission checks', async t => {
  const { hooks } = await run(t, [call('a', 'leggi', '{"path":"absent.txt"}')]);
  assert.deepEqual(hooks, ['leggi']);
});

test('029-C8 invalid note then corrected note, only one write and no replay of the failed call', async t => {
  const note = { title: 'T', content: 'C' };
  const { requests, notes, outcomes } = await run(t,
    [call('a', 'notes_create', '{"title":1,"content":"bad"}')],
    { bridge: true, retry: [call('b', 'tool_call', JSON.stringify({ arguments: { name: 'notes_create', arguments: note } }))] });
  assert.deepEqual(notes, [note]);
  assert.equal(requests.length, 3);
  assert.match(outcomes[0].content, /REFUSED/);
  assert.match(outcomes[1].content, /saved/);
});

test('029-C9 a name-only stream cut by the cap is not an optional-argument call', async t => {
  const complete = await run(t, [call('a', 'elenca', '')]);
  assert.deepEqual(complete.hooks, ['elenca']);
  const result = await run(t, [{ content: 'checking' }, { tool_calls: [{ index: 0, ...call('a', 'elenca', '') }] }],
    { streaming: true, finish: 'length' });
  assert.deepEqual(result.hooks, []);
  assert.match(result.outcomes[0].content, /INCOMPLETE/);
});

test('029-C10 bundled tool schemas remain usable with the pinned validator', () => {
  const unsupported = [...ATTREZZI_OPENAI, ...ATTREZZI_ESTESI_OPENAI].filter(t => {
    try { compileToolParameters(t.function.parameters); return false; } catch { return true; }
  });
  assert.deepEqual(unsupported.map(t => t.function.name), []);
});

test('029-C11 safe cap retry sends no broken history and executes the corrected call once', async t => {
  const { requests, hooks, outcomes } = await run(t, [call('a', 'elenca', '{"depth":')], {
    finish: 'length', reasoning: { effort: 'high' }, retry: [call('b', 'elenca', '{"depth":1}')],
  });
  assert.equal(requests.length, 3);
  assert.equal(requests[1].messages.some(m => m.tool_calls), false);
  assert.deepEqual(hooks, ['elenca']);
  assert.deepEqual(outcomes.map(m => m.tool_call_id), ['b']);
});

test('029-C12 an explicit wrong type cannot hide behind an otherwise valid path alias', async t => {
  const { hooks } = await run(t, [call('a', 'leggi', '{"percorso":null,"path":"absent.txt"}')]);
  assert.deepEqual(hooks, []);
});

// A legal conditional schema that the pinned Zod importer cannot compile.
const conditional = { type: 'object', properties: { title: { type: 'string' } },
  if: { required: ['title'] }, then: { properties: { title: { minLength: 1 } } } };
async function forge(t, modello, schema, calls) {
  const cards = [], executed = [];
  const result = await run(t, calls, {
    modello, bridge: true, livelloAccesso: 'su-richiesta',
    toolForge: [{ name: 'forge_note', description: 'fixture', inputSchema: schema }],
    chiediApprovazioneFn: async card => { cards.push(card); return { approvato: true, perTutteLeChiamate: true }; },
    eseguiToolForgeFn: async (name, args) => { executed.push(args); return { status: 'succeeded', output: 'saved' }; },
  });
  return { ...result, cards, executed };
}
const direct = (id, title) => call(id, 'forge_note', JSON.stringify({ title }));
const deferred = (id, title) => call(id, 'tool_call', JSON.stringify({ name: 'forge_note', arguments: { title } }));

test('029-C13 local unsupported schemas fail closed before approval, directly and through the bridge', async t => {
  assert.throws(() => compileToolParameters(conditional), /Conditional schemas/);
  const { hooks, cards, executed, outcomes } = await forge(t, 'local:fixture', conditional, [direct('a', 'one'), deferred('b', 'two')]);
  assert.deepEqual([hooks, cards, executed], [[], [], []]);
  assert.deepEqual(outcomes.map(m => m.tool_call_id), ['a', 'b']);
  for (const m of outcomes) assert.match(m.content, /REFUSED/);
});

test('029-C14 only valid local calls are shown on the shared approval card and executed', async t => {
  const schema = { type: 'object', properties: conditional.properties, required: ['title'] };
  const { cards, executed, outcomes } = await forge(t, 'local:fixture', schema,
    [direct('a', 'one'), direct('b', 42), deferred('c', false), deferred('d', 'two')]);
  assert.deepEqual(cards.map(card => card.gruppo?.chiamate.map(c => c.toolCallId)), [['a', 'd']]);
  assert.deepEqual(executed, [{ title: 'one' }, { title: 'two' }]);
  assert.deepEqual(outcomes.filter(m => /REFUSED/.test(m.content)).map(m => m.tool_call_id), ['b', 'c']);
});

test('029-C15 cloud deferred calls with a valid conditional schema keep their approval group', async t => {
  const { cards, executed } = await forge(t, 'cloud-fixture', conditional, [deferred('a', 'one'), deferred('b', 'two')]);
  assert.deepEqual(cards.map(card => card.gruppo?.chiamate.map(c => c.toolCallId)), [['a', 'b']]);
  assert.deepEqual(executed, [{ title: 'one' }, { title: 'two' }]);
});

test('029-C16 cloud repairs broken JSON only in the history, keeps non-object history and the missing inner arguments fallback', async t => {
  const { hooks, requests, outcomes } = await run(t, [
    call('a', 'elenca', '{"depth":'), call('b', 'elenca', '[]'), call('c', 'tool_call', '{"name":"elenca"}'),
    call('d', 'leggi', '{"percorso":'),
  ], { modello: 'cloud-fixture', bridge: true, content: 'looking' });
  assert.deepEqual(hooks, ['elenca', 'elenca'], 'the two cut calls (a, d) never start');
  const history = requests[1].messages.find(m => m.tool_calls).tool_calls;
  assert.deepEqual(history.map(c => c.function.arguments), ['{}', '[]', '{"name":"elenca"}', '{}']);
  assert.deepEqual(outcomes.map(o => /INCOMPLETE/.test(o.content)), [true, false, false, true]);
});

test('029-C17 cloud stream ignores a null placeholder before the real arguments', async t => {
  const { hooks, requests } = await run(t, [
    { tool_calls: [{ index: 0, ...call('a', 'elenca', null) }] },
    { tool_calls: [{ index: 0, function: { arguments: '{"depth":1}' } }] },
  ], { modello: 'cloud-fixture', streaming: true });
  assert.deepEqual(hooks, ['elenca']);
  assert.equal(requests[1].messages.find(m => m.tool_calls).tool_calls[0].function.arguments, '{"depth":1}');
});
