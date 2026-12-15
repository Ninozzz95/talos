/*
 * G1 A2b (13/12/2026) — in the KERNEL:
 *   - `child_control` gains `steer` (a correction queued for a LIVE child, seen at its next turn, it is not stopped: Hermes
 *     `tools/delegate_task_tool.py:186-194`, Codex `send_input` `codex-rs/core/src/tools/handlers/multi_agents_spec.rs:199`) and
 *     `continue` (a finished child's OWN conversation resumes with a new message: Claude Code SendMessage, `CHANGELOG.md:6511`);
 *   - `delega_sottotask` gains `isolamento` (cartella | worktree: Hermes `agent/subagents/worktree.py:1-8`);
 *   - agent profiles join the `agente` enum with a one-line purpose (pi `examples/extensions/subagent/agents.ts:10-18`).
 *   Only when the host passes the new channels (the desktop): the CLI and the phone see every tool byte for byte as before.
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { talosLavora } from '../src/kernel/talosHarness.mjs'
import { rimuoviCartellaDiProva } from './aiuto/rimuovi-cartella-di-prova.mjs'

function cartella(t) {
  const c = mkdtempSync(join(tmpdir(), 'talos-g1a2b-k-'))
  t.after(() => rimuoviCartellaDiProva(c))
  return c
}
const chiamata = (nome) => (id, argomenti) => ({ id, type: 'function', function: { name: nome, arguments: JSON.stringify(argomenti) } })
const controllo = chiamata('child_control')
const delega = chiamata('delega_sottotask')
async function giro(c, risposte, opzioni = {}) {
  let n = 0
  const deleghe = []
  const attrezzi = []
  const r = await talosLavora({
    cartella: c, task: { consegna: 'lavora' }, modello: 'x', chiave: 'y', strumentiEstesi: ['delega_sottotask', 'list_children', 'child_control'],
    listChildrenFn: async () => ({ testo: '' }),
    fetchDiRete: async (_u, init) => {
      attrezzi.push(JSON.parse(init.body).tools ?? [])
      const prossima = risposte[n++]
      const message = prossima ? { role: 'assistant', content: null, tool_calls: [prossima] } : { role: 'assistant', content: 'fatto' }
      return { ok: true, status: 200, text: async () => '', json: async () => ({ choices: [{ message }], usage: { prompt_tokens: 10, completion_tokens: 5 } }) }
    },
    onDelega: async (task, dove, opzioniDelega) => { deleghe.push({ task, opzioni: opzioniDelega }); return { esito: 'avviato', riassunto: `started: ${task}` } },
    ...opzioni,
  })
  const schema = (i, nome) => attrezzi[i].find((a) => a.function?.name === nome)?.function ?? null
  return { esito: (id) => r.messaggiFinali.find((m) => m.tool_call_id === id)?.content ?? '', deleghe, attrezzi, schema }
}
const CANALI_DI_PRIMA = {
  stopChildFn: async () => ({ status: 'stopped' }), pauseChildFn: async () => ({}), resumeChildFn: async () => ({}), retryChildFn: async () => ({}),
}
const DESKTOP = { agentiDelegaFn: async () => ['talos', 'chatgpt:gpt-5.5'] }
const hash = (x) => createHash('sha256').update(JSON.stringify(x)).digest('hex')

test('G1A2B-K-01 — without the new channels (CLI, phone) child_control and every other tool stay byte for byte those of 356466525', async (t) => {
  const { attrezzi } = await giro(cartella(t), [], CANALI_DI_PRIMA)
  assert.equal(hash(attrezzi[0]), 'b64a7c333dcf5dd2191e11d26eb1dce3a3df926d733b7c4c693e392ecdc2ff6f')
  const cc = attrezzi[0].find((a) => a.function.name === 'child_control').function
  assert.deepEqual(cc.parameters.properties.action.enum, ['stop', 'pause', 'resume', 'retry'])
  assert.equal('message' in cc.parameters.properties, false)
})

test('G1A2B-K-02 — with steer and continue the action enum grows and a message field appears', async (t) => {
  const { schema } = await giro(cartella(t), [], { ...CANALI_DI_PRIMA, steerChildFn: async () => ({}), continueChildFn: async () => ({}) })
  const cc = schema(0, 'child_control')
  assert.deepEqual(cc.parameters.properties.action.enum, ['stop', 'pause', 'resume', 'retry', 'steer', 'continue'])
  assert.equal(cc.parameters.properties.message.type, 'string')
  assert.match(cc.description, /steer/u)
  assert.match(cc.description, /continue/u)
})

test('G1A2B-K-03 — steer and continue reach the host with the childId and the message', async (t) => {
  const visti = []
  const { esito } = await giro(cartella(t), [
    controllo('s', { childId: 'f1', action: 'steer', message: 'use the v2 API' }),
    controllo('c', { childId: 'f2', action: 'continue', message: 'now add the tests' }),
  ], {
    ...CANALI_DI_PRIMA,
    steerChildFn: async (input) => { visti.push(['steer', input]); return { childId: input.childId, previous: 'running', steered: true } },
    continueChildFn: async (input) => { visti.push(['continue', input]); return { childId: input.childId, previous: 'completed', continued: true } },
  })
  assert.deepEqual(visti, [['steer', { childId: 'f1', message: 'use the v2 API' }], ['continue', { childId: 'f2', message: 'now add the tests' }]])
  assert.match(esito('s'), /"steered":true/u)
  assert.match(esito('c'), /"continued":true/u)
})

test('G1A2B-K-04 — steer or continue without a message is refused and nothing reaches the host', async (t) => {
  const visti = []
  const { esito } = await giro(cartella(t), [controllo('s', { childId: 'f1', action: 'steer' }), controllo('c', { childId: 'f1', action: 'continue', message: '   ' })], {
    ...CANALI_DI_PRIMA, steerChildFn: async (i) => visti.push(i), continueChildFn: async (i) => visti.push(i),
  })
  assert.deepEqual(visti, [])
  assert.match(esito('s'), /^REFUSED\. .*message/u)
  assert.match(esito('c'), /^REFUSED\. .*message/u)
})

test('G1A2B-K-05 — without the new channels steer gets the refusal of before, word for word', async (t) => {
  const { esito } = await giro(cartella(t), [controllo('s', { childId: 'f1', action: 'steer', message: 'x' })], CANALI_DI_PRIMA)
  assert.equal(esito('s'), 'REFUSED. child_control needs action "stop", "pause", "resume" or "retry" (got "steer"). Nothing was done.')
})

test('G1A2B-K-06 — in Plan mode continue is refused (it restarts work), steer is allowed (it restarts nothing)', async (t) => {
  const visti = []
  const { esito } = await giro(cartella(t), [controllo('c', { childId: 'f1', action: 'continue', message: 'x' }), controllo('s', { childId: 'f1', action: 'steer', message: 'y' })], {
    ...CANALI_DI_PRIMA, modalitaOperativa: 'piano', figliViviAllAvvio: true,
    steerChildFn: async (i) => { visti.push(['steer', i]); return { steered: true } }, continueChildFn: async (i) => { visti.push(['continue', i]); return {} },
  })
  assert.match(esito('c'), /^REFUSED\. In Plan mode/u)
  assert.deepEqual(visti.map((v) => v[0]), ['steer'])
})

test('G1A2B-K-07 — isolamento in delega_sottotask (desktop only): offered, validated, passed on; a group says how many edit', async (t) => {
  const { schema, deleghe, esito } = await giro(cartella(t), [
    delega('a', { task: 'uno', isolamento: 'worktree' }),
    delega('b', { task: 'due', isolamento: 'nowhere' }),
    delega('c', { compiti: [{ task: 'x', modalita: 'modifica' }, { task: 'y' }, { task: 'z', modalita: 'lettura' }] }),
  ], DESKTOP)
  const p = schema(0, 'delega_sottotask').parameters.properties
  assert.deepEqual(p.isolamento.enum, ['cartella', 'worktree'])
  assert.deepEqual(p.compiti.items.properties.isolamento.enum, ['cartella', 'worktree'])
  assert.equal(deleghe[0].opzioni.isolamento, 'worktree')
  assert.match(esito('b'), /DELEGATION_INVALID/u)
  assert.equal(deleghe.length, 4)
  assert.deepEqual(deleghe.slice(1).map((d) => d.opzioni.gruppoInModifica), [2, 2, 2], 'members not in read mode are counted')
  const cli = await giro(cartella(t), [delega('a', { task: 'uno', isolamento: 'worktree' })])
  assert.equal('isolamento' in cli.deleghe[0].opzioni, false, 'the CLI never sends it')
  assert.equal('gruppoInModifica' in cli.deleghe[0].opzioni, false)
})

test('G1A2B-K-08 — profiles join the agente enum with their purpose; a list of plain names keeps the description of before', async (t) => {
  const prima = await giro(cartella(t), [], DESKTOP)
  const conProfili = await giro(cartella(t), [], { agentiDelegaFn: async () => ['talos', 'chatgpt:gpt-5.5', { id: 'revisore', scopo: 'Reviews the code for bugs.' }] })
  const a0 = prima.schema(0, 'delega_sottotask').parameters.properties.agente
  const a1 = conProfili.schema(0, 'delega_sottotask').parameters.properties.agente
  assert.deepEqual(a1.enum, ['talos', 'chatgpt:gpt-5.5', 'revisore'])
  assert.ok(a1.description.startsWith(a0.description))
  assert.match(a1.description, /revisore: Reviews the code for bugs\./u)
})

test('G1A2B-K-09 — in a group each member carries its OWN isolamento to the host; a member without one sends none', async (t) => {
  const { deleghe } = await giro(cartella(t), [
    delega('a', { compiti: [{ task: 'x', modalita: 'modifica', isolamento: 'cartella' }, { task: 'y', modalita: 'modifica' }] }),
  ], DESKTOP)
  assert.equal(deleghe.length, 2)
  assert.equal(deleghe[0].opzioni.isolamento, 'cartella')
  assert.equal('isolamento' in deleghe[1].opzioni, false)
})
