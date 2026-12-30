/*
 * 0.2.10 — A CALL WHOSE ARGUMENTS ARRIVED CUT NEVER RUNS, for any tool, on network models as on local ones.
 *
 * Before: on a network model a cut JSON became `{}` and only five tools (leggi, view_image, scrivi, file_edit, shell) noticed, by call id.
 * Every other tool, connectors included, could start with empty arguments the model never wrote, whenever the answer also had text, a read
 * had already started, or the cut did not come from the output limit. A cut call without an id was not even marked.
 * Same choice as pi (`packages/agent/src/agent-loop.ts:272-281`, every call of a cut message fails) and Codex
 * (`core/src/tools/handlers/mod.rs:90-97`, the parse error goes back to the model); here the whole calls of the same answer still run.
 */
import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';

import { talosLavora } from '../src/kernel/talosHarness.mjs';
import { cartellaDiProva } from './aiuto/cartelle-di-prova.mjs';
import { rimuoviCartellaDiProva } from './aiuto/rimuovi-cartella-di-prova.mjs';

const enc = new TextEncoder();
const flusso = (fotogrammi) => new Response(new ReadableStream({ start(c) {
  for (const f of fotogrammi) c.enqueue(enc.encode(`data: ${JSON.stringify(f)}\n\n`));
  c.enqueue(enc.encode('data: [DONE]\n\n')); c.close();
} }));
const testo = (t) => ({ choices: [{ delta: { content: t } }] });
const pezzo = (index, id, name, args) => ({ choices: [{ delta: { tool_calls: [{ index, ...(id ? { id } : {}), type: 'function', function: { name, arguments: args } }] } }] });
const fine = (motivo) => ({ choices: [{ delta: {}, finish_reason: motivo }] });

const CONNETTORE = 'mcp__posta__invia';
const ALTRO = 'mcp__posta__conta';
const toolMcp = [
  { name: CONNETTORE, serverId: 'posta', nomeOriginale: 'invia', description: 'sends', inputSchema: { type: 'object', properties: { testo: { type: 'string' } } } },
  { name: ALTRO, serverId: 'posta', nomeOriginale: 'conta', description: 'counts', inputSchema: { type: 'object', properties: {} } },
];
const TAGLIATI = '{"testo":"ciao a tu';
const INCOMPLETI = /arrived INCOMPLETE/u;

/** One turn on a network model: the first answer is `fotogrammi`, the second closes. */
async function giro(t, fotogrammi, extra = {}) {
  const cartella = cartellaDiProva('talos-tagliata-');
  t.after(() => rimuoviCartellaDiProva(cartella));
  writeFileSync(join(cartella, 'segno.txt'), 'alpha');
  const corpi = []; const partite = []; const carte = []; const ganci = []; const esitiEvento = [];
  await talosLavora({
    cartella, task: { consegna: 'work' }, modello: 'fornitore/x', chiave: 'finta', toolMcp, attesaRitentaMassimaMs: 1,
    livelloAccesso: 'scrittura-progetto',
    chiamaToolMcpFn: async (nome, argomenti) => { partite.push([nome, argomenti]); return { content: [{ type: 'text', text: `ok from ${nome}` }], isError: false }; },
    chiediApprovazioneFn: async (a) => { carte.push(a); return true; },
    hookFn: async (e) => { if (e.tipo === 'pre_tool_call') ganci.push(e.azione); return undefined; },
    onDelta: () => {},
    onGiro: (e) => { if (e?.tipo === 'tool-esito') esitiEvento.push(e); },
    fetchDiRete: async (_url, opzioni) => { corpi.push(JSON.parse(opzioni.body)); return corpi.length === 1 ? flusso(fotogrammi) : flusso([testo('done'), fine('stop')]); },
    ...extra,
  });
  const dopo = corpi[1]?.messages ?? [];
  return { corpi, partite, carte, ganci, esitiEvento,
    storia: dopo.findLast((m) => m.role === 'assistant' && m.tool_calls)?.tool_calls ?? [],
    esiti: dopo.filter((m) => m.role === 'tool').map((m) => String(m.content)) };
}

test('CUT-01: text plus a cut call to a tool with no required field: the tool does not start with {}', async (t) => {
  const r = await giro(t, [testo('I look.'), pezzo(0, 'c1', 'elenca', '{"percorso":"sot'), fine('tool_calls')]);
  assert.equal(r.esiti.length, 1);
  assert.match(r.esiti[0], INCOMPLETI);
  assert.doesNotMatch(r.esiti[0], /segno\.txt/u, 'the folder was not listed');
  assert.equal(r.storia[0].function.arguments, '{}', 'the history still carries valid JSON');
  assert.equal(r.esitiEvento[0].isError, true);
});

test('CUT-02: a cut connector call opens no permission card, no hook, and never reaches the connector', async (t) => {
  const r = await giro(t, [testo('I send it.'), pezzo(0, 'c1', CONNETTORE, TAGLIATI), fine('length')]);
  assert.deepEqual(r.partite, []);
  assert.deepEqual(r.carte, []);
  assert.deepEqual(r.ganci, []);
  assert.match(r.esiti[0], INCOMPLETI);
  assert.match(r.esiti[0], /nothing (?:was run|changed)/iu, 'it says nothing was done');
  assert.match(r.esiti[0], /smaller/u, 'it says how to send it again');
});

test('CUT-03: the same without text and without the output limit', async (t) => {
  const r = await giro(t, [pezzo(0, 'c1', CONNETTORE, TAGLIATI), fine('tool_calls')]);
  assert.deepEqual(r.partite, []);
  assert.match(r.esiti[0], INCOMPLETI);
});

test('CUT-04: a cut call WITHOUT an id does not run, and does not mark the whole call without an id next to it', async (t) => {
  const r = await giro(t, [testo('x'), pezzo(0, null, CONNETTORE, TAGLIATI), pezzo(1, null, ALTRO, '{}'), fine('tool_calls')]);
  assert.deepEqual(r.partite.map(([nome]) => nome), [ALTRO]);
  assert.match(r.esiti[0], INCOMPLETI);
  assert.match(r.esiti[1], /ok from mcp__posta__conta/u);
});

test('CUT-05: a read already started during the stream keeps its result, and the cut call after it does not run', async (t) => {
  const r = await giro(t, [pezzo(0, 'c1', 'elenca', '{}'), pezzo(1, 'c2', CONNETTORE, TAGLIATI), fine('length')]);
  assert.equal(r.corpi.length, 2, 'no resend: a read had started');
  assert.deepEqual(r.partite, []);
  assert.match(r.esiti[0], /segno\.txt/u);
  assert.match(r.esiti[1], INCOMPLETI);
});

for (const [ordine, tagliataPrima] of [['the cut one first', true], ['the cut one last', false]]) {
  test(`CUT-06: two calls of the same connector, one cut (${ordine}): only the whole one runs, with its own arguments`, async (t) => {
    const intera = '{"testo":"intera"}';
    const r = await giro(t, [testo('x'), pezzo(0, 'c1', CONNETTORE, tagliataPrima ? TAGLIATI : intera), pezzo(1, 'c2', CONNETTORE, tagliataPrima ? intera : TAGLIATI), fine('tool_calls')]);
    assert.deepEqual(r.partite, [[CONNETTORE, { testo: 'intera' }]]);
    assert.match(r.esiti[tagliataPrima ? 0 : 1], INCOMPLETI);
    assert.match(r.esiti[tagliataPrima ? 1 : 0], /ok from/u);
  });
}

test('CUT-07: two calls with the SAME id, one cut: the whole one is not taken for the cut one', async (t) => {
  const message = { role: 'assistant', content: 'x', tool_calls: [
    { id: 'same', type: 'function', function: { name: 'elenca', arguments: '{"percorso":"so' } },
    { id: 'same', type: 'function', function: { name: 'leggi', arguments: '{}' } }] };
  let n = 0; const corpi = [];
  await giro(t, [], { onDelta: undefined, fetchDiRete: async (_u, o) => { corpi.push(JSON.parse(o.body)); n += 1;
    return { ok: true, status: 200, json: async () => ({ choices: [{ message: n === 1 ? message : { role: 'assistant', content: 'done' } }] }), text: async () => '' }; } });
  const esiti = corpi[1].messages.filter((m) => m.role === 'tool').map((m) => String(m.content));
  assert.match(esiti[0], INCOMPLETI);
  assert.match(esiti[1], /no file path was given/u, 'the whole call reads its own mistake');
});

test('CUT-08: really empty arguments still run, as before', async (t) => {
  for (const vuoti of ['', '{}']) {
    const r = await giro(t, [testo('x'), pezzo(0, 'c1', ALTRO, vuoti), fine('tool_calls')]);
    assert.deepEqual(r.partite, [[ALTRO, {}]], JSON.stringify(vuoti));
  }
});

test('CUT-09: at the output limit, zero argument bytes on the LAST call are a cut; an empty call before another one is whole', async (t) => {
  const solo = await giro(t, [testo('x'), pezzo(0, 'c1', CONNETTORE, ''), fine('length')]);
  assert.deepEqual(solo.partite, []);
  assert.match(solo.esiti[0], INCOMPLETI);
  const due = await giro(t, [testo('x'), pezzo(0, 'c1', ALTRO, ''), pezzo(1, 'c2', CONNETTORE, TAGLIATI), fine('length')]);
  assert.deepEqual(due.partite, [[ALTRO, {}]]);
  assert.match(due.esiti[1], INCOMPLETI);
  const interi = await giro(t, [testo('x'), pezzo(0, 'c1', ALTRO, '{}'), fine('length')]);
  assert.deepEqual(interi.partite, [[ALTRO, {}]], 'a written {} is whole even at the limit');
});

test('CUT-10: the five tools keep their own words', async (t) => {
  const attesi = {
    leggi: /`leggi` did nothing\. Send the call again\. Nothing was read and nothing changed\.$/u,
    view_image: /`view_image` did nothing\. Send the call again\. Nothing was read and nothing changed\.$/u,
    shell: /`shell` did nothing\. Send the call again\. Nothing was read and nothing changed\.$/u,
    scrivi: /send a first part now and add each next part with mode:"append" on the SAME `percorso`/u,
    file_edit: /Send `percorso`, `old_string` and `new_string` again\. Nothing was changed\./u,
  };
  for (const [nome, atteso] of Object.entries(attesi)) {
    const r = await giro(t, [testo('x'), pezzo(0, 'c1', nome, '{"percorso":"a.tx'), fine('tool_calls')]);
    assert.match(r.esiti[0], INCOMPLETI, nome);
    assert.match(r.esiti[0].trimEnd(), atteso, nome);
    assert.deepEqual(r.carte, [], nome);
  }
});
