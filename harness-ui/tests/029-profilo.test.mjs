import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmdirSync } from 'node:fs';
import { join } from 'node:path';
import { createSessionRegistry, STRUMENTI_ESTESI_PREDEFINITI } from '../src/session-registry.mjs';
import { talosLavora } from '../src/kernel/talosHarness.mjs';
import { createResumeRecorder } from '../src/local-resume-diagnostics.mjs';
import { byteComparison } from '../src/local-resume-prefix.mjs';

// A deterministic stand-in for a Jinja tools header. Compare bytes from actual kernel requests.
const header = body => '<tools>\n' + body.tools.map(t => JSON.stringify(t.function)).join('\n') + '\n</tools>';
test('029-P1 unknown → 64K, five real tool steps across resumes, reorder, catalog change and independent session', async t => {
  const cartella = mkdtempSync(join(import.meta.dirname, '029-profile-'));
  t.after(() => rmdirSync(cartella));
  let window = null;
  const profiles = [], budgets = [], results = [];
  const registry = createSessionRegistry({
    modello: 'local:fixture', chiave: 'fixture', attrezziDifferiti: true, finestraTokenFn: () => window,
    cartellaEsisteFn: () => true, preparaEsecuzioneFn: () => ({ cartella, task: { id: 'task', consegna: 'List files' } }),
    avviaSessioneFn: async input => {
      const n = profiles.length;
      const run = { threadId: 't', runId: 'r' + n };
      input.onEvento({ type: 'RunStarted', ...run });
      budgets.push(input.finestraPerGliAttrezzi);
      const names = n === 5 ? ['new_tool'] : n % 2 ? ['mcp_a', 'mcp_z'] : ['mcp_z', 'mcp_a'];
      const calls = [];
      const esito = await talosLavora({
        cartella, modello: input.modello, task: input.task, chiave: 'fixture', messaggiIniziali: input.messaggiIniziali,
        attrezziDifferiti: input.attrezziDifferiti, finestraPerGliAttrezzi: input.finestraPerGliAttrezzi,
        strumentiEstesi: STRUMENTI_ESTESI_PREDEFINITI, toolMcp: names.map(name => ({ name, description: 'fixture' })),
        fetchDiRete: async (_, o) => {
          calls.push(header(JSON.parse(o.body)));
          window = 65_536;
          const message = calls.length === 1 ? { role: 'assistant', content: '', tool_calls: [
            { id: 'c' + n, type: 'function', function: { name: 'elenca', arguments: '{}' } },
          ] } : { role: 'assistant', content: 'done' };
          return Response.json({ choices: [{ message }] });
        },
      });
      profiles.push(calls);
      results.push(esito.messaggiFinali.some(m => m.role === 'tool' && m.tool_call_id === 'c' + n));
      input.onEvento({ type: 'RunFinished', ...run, outcome: { type: 'success' }, result: { detto: 'done' } });
      return { ok: true, esito };
    },
  });
  t.after(() => registry.chiudi());
  const { sessionId } = registry.avvia('task');
  await registry.attendiAssestamento(sessionId);
  for (let i = 1; i <= 5; i++) {
    assert.equal(registry.resume(sessionId, 'check again ' + i).erroreAvvio, undefined);
    await registry.attendiAssestamento(sessionId);
  }
  await registry.attendiAssestamento(registry.avvia('task').sessionId);
  assert.deepEqual(results, Array(7).fill(true));
  for (const pair of profiles.slice(0, 5)) {
    assert.equal(pair.length, 2);
    for (const now of pair) assert.equal(byteComparison(profiles[0][0], now).firstDifferentByte, null);
  }
  assert.deepEqual(budgets, [...Array(6).fill(16_384), 65_536]);
  assert.match(profiles[5][0], /new_tool/);
  assert.doesNotMatch(profiles[5][0], /mcp_z/);
  assert.notEqual(profiles[6][0], profiles[0][0]);
});

test('029-P4 a smaller resolved window tightens the active budget even after the window grows again', async t => {
  const budgets = [];
  let window = 65_536;
  const registry = createSessionRegistry({
    modello: 'local:fixture', chiave: 'fixture', attrezziDifferiti: true, finestraTokenFn: () => window,
    cartellaEsisteFn: () => true, preparaEsecuzioneFn: () => ({ cartella: import.meta.dirname, task: { id: 'task', consegna: 'List files' } }),
    avviaSessioneFn: async input => {
      budgets.push(input.finestraPerGliAttrezzi);
      const run = { threadId: 't', runId: 'r' + budgets.length };
      input.onEvento({ type: 'RunStarted', ...run });
      input.onEvento({ type: 'RunFinished', ...run, outcome: { type: 'success' }, result: { detto: 'done' } });
      return { ok: true, esito: { messaggiFinali: [{ role: 'assistant', content: 'done' }] } };
    },
  });
  t.after(() => registry.chiudi());
  const { sessionId } = registry.avvia('task');
  await registry.attendiAssestamento(sessionId);
  for (window of [8192, null, 65_536]) {
    assert.equal(registry.resume(sessionId, 'check again').erroreAvvio, undefined);
    await registry.attendiAssestamento(sessionId);
  }
  assert.deepEqual(budgets, [65_536, 8192, 8192, 8192]);
});

const path = '/v1/chat/completions';
const body = { model: 'fixture', messages: [{ role: 'user', content: 'private fixture' }], chat_template_kwargs: { enable_thinking: false },
  stream: true, tools: [{ type: 'function', function: { name: 'read' } }], tool_choice: 'auto' };
async function record(answers, id = 'selected', request = body) {
  const records = [], sent = [];
  const diag = createResumeRecorder({ sessionId: 'selected', sink: { record: e => records.push(e) } });
  const supervisor = diag.wrapSupervisor({ status: () => ({ modelId: 'fixture' }), async request(route, o) {
    sent.push([route, JSON.parse(o.body)]);
    if (route === path) return new Response('ok');
    const next = answers.shift();
    if (next instanceof Error) throw next;
    return Response.json({ input_tokens: next });
  } });
  const registry = diag.wrapRegistry({ resume: () => diag.withRoute('owner-transport', () => supervisor.request(path, { method: 'POST', body: JSON.stringify(request) })) });
  assert.equal(await (await registry.resume(id)).text(), 'ok');
  assert.ok(!JSON.stringify(records).includes('private fixture'));
  return { sent, counts: records.find(e => e.type === 'request-start').snapshot.toolTokens };
}

test('029-P2 counts use the same final body twice except tools and tool_choice, no change to dispatch', async () => {
  const { sent, counts } = await record([931, 711]);
  const { tools, tool_choice, ...without } = body;
  assert.deepEqual(counts, { exact: true, withTools: 931, withoutTools: 711, delta: 220 });
  assert.deepEqual(sent, [[path + '/input_tokens', body], [path + '/input_tokens', without], [path, body]]);
  assert.equal((await record([], 'other')).sent.length, 1);
  assert.equal((await record([], 'selected', without)).sent.length, 1);
  assert.equal((await record([], 'selected', null)).sent.length, 1);
});

test('029-P3 bad or unavailable counts stay unknown, never estimates or a failed chat', async () => {
  for (const values of [[10, '5'], [10, -1], [1.5, 5], [10, new Error('offline')]]) {
    const { counts } = await record(values);
    assert.deepEqual(counts, { exact: false, delta: null });
  }
});
