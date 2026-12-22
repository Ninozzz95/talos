/*
 * Cura 029, delega stabile (16/12/2026, measured live on the 4174: in a read-only session the short fingerprint of delega_sottotask changed
 *   at EVERY turn, b95da4652c64 → f25b35426c28 → ab5fda33ee78, with no tool added or removed, so the provider cache restarted each turn).
 *   The kernel is pure: the same agent list gives the same bytes. The list is not: `costruisciCatalogoAgenti` kept the ARRIVAL order of
 *   the usable models inside a rank, and the sources behind `modelliUtilizzabili.elenco()` (ChatGPT plan, direct providers, local
 *   runtimes) answer the same set in a different order; past the cap of 24 the order also decides WHICH agents enter the enum.
 *   Hermes fixes the tool list for the session for the same reason (`agent/tool_snapshot.py:20-25`).
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { talosLavora, improntaDellaRichiesta } from '../src/kernel/talosHarness.mjs'
import { costruisciCatalogoAgenti } from '../src/catalogo-agenti.mjs'
import { createSessionRegistry } from '../src/session-registry.mjs'
import { attendiScritture } from '../src/session-store.mjs'
import { rimuoviCartellaDiProva } from './aiuto/rimuovi-cartella-di-prova.mjs'

const CON_TEMPO = { timeout: 60_000 }
/** The tools of the first request of one kernel turn, and the short fingerprint of delega_sottotask (as `statoCache` records it). */
async function attrezziDelGiro(t, opzioni = {}) {
  const c = mkdtempSync(join(tmpdir(), 'talos-029-delega-'))
  t.after(() => rimuoviCartellaDiProva(c))
  let attrezzi = null
  await talosLavora({
    cartella: c, task: { consegna: 'lavora' }, modello: 'x', chiave: 'y', livelloAccesso: 'lettura',
    strumentiEstesi: ['delega_sottotask', 'list_children', 'child_control'],
    fetchDiRete: async (_u, init) => {
      attrezzi ??= JSON.parse(init.body).tools ?? []
      return { ok: true, status: 200, text: async () => '', json: async () => ({ choices: [{ message: { role: 'assistant', content: 'fatto' } }], usage: { prompt_tokens: 10, completion_tokens: 5 } }) }
    },
    onDelega: async () => ({ esito: 'avviato', riassunto: 'ok' }),
    ...opzioni,
  })
  const stato = improntaDellaRichiesta({ modello: 'x', messaggi: [], attrezzi })
  const i = stato.nomiAttrezzi.indexOf('delega_sottotask')
  assert.ok(i >= 0, 'delega_sottotask is offered')
  return { attrezzi, tutti: stato.attrezzi, delega: stato.impronteAttrezzi[i] }
}

/* The usable models, the same set answered in three orders, the way three turns can receive them. */
const MODELLI = ['chatgpt:gpt-5.5', 'chatgpt:gpt-5.5-mini', 'chatgpt:o5', 'ollama:qwen3', 'ollama:llama4', 'z-ai/glm-5.3-flash', 'openai/gpt-oss']
const giraDi = (l, n) => [...l.slice(n), ...l.slice(0, n)]

async function registroDelDesktop(t, modelliDisponibiliFn) {
  const cartellaStore = mkdtempSync(join(tmpdir(), 'talos-029-delega-reg-'))
  const runs = []
  const registry = createSessionRegistry({ cartellaStore,
    avviaSessioneFn: (input) => { runs.push(input); input.onEvento({ type: 'RunStarted', threadId: 't', runId: 'r' }); return new Promise(() => {}) },
    preparaEsecuzioneFn: () => ({ cartella: '/tmp/x', comandoProva: 'npm test', task: { id: 'task', consegna: 'delega' } }),
    modello: 'm', chiave: 'k', chiaveFn: () => 'k', cartellaEsisteFn: () => true, prontoFn: () => ({ pronto: true }),
    agentiDelega: { cloudSpento: false }, modelliDisponibiliFn })
  t.after(async () => {
    await registry.chiudi?.({ attesaMassimaMs: 2_000 })
    try { await attendiScritture({ cartellaStore }) } catch { /* cleanup anyway */ }
    rimuoviCartellaDiProva(cartellaStore)
  })
  registry.avvia('task', { permessiScelto: 'Read only', modalitaOperativaScelta: 'normale' })
  return runs[0]
}

test('029-D1 — the same enabled agents in another arrival order: the same agent list, the same delega_sottotask bytes', CON_TEMPO, async (t) => {
  let giro = 0
  const madre = await registroDelDesktop(t, async () => giraDi(MODELLI, giro++))
  const elenchi = [await madre.agentiDelegaFn(), await madre.agentiDelegaFn(), await madre.agentiDelegaFn()]
  const impronte = []
  for (const elenco of elenchi) impronte.push((await attrezziDelGiro(t, { agentiDelegaFn: async () => elenco })).delega)
  assert.deepEqual(impronte, [impronte[0], impronte[0], impronte[0]], `one fingerprint for three equal turns, got ${impronte.join(' → ')}`)
  assert.deepEqual(elenchi[1], elenchi[0], 'turn 2 offers the same agents in the same order')
  assert.deepEqual(elenchi[2], elenchi[0], 'turn 3 too')
})

test('029-D2 — past the cap, the order of arrival does not pick WHICH agents enter', () => {
  const molti = Array.from({ length: 40 }, (_, i) => `openai/m-${String(i).padStart(2, '0')}`)
  const uno = costruisciCatalogoAgenti({ modelli: molti, chiaveOpenrouter: true })
  const due = costruisciCatalogoAgenti({ modelli: [...molti].reverse(), chiaveOpenrouter: true })
  assert.equal(uno.length, 24)
  assert.deepEqual(due, uno)
  assert.deepEqual(uno.slice(0, 3).map((a) => a.id), ['talos', 'openai/m-00', 'openai/m-01'], 'talos first, then by id inside the rank')
})

test('029-D3 — the ranks stay: local engine, other local runtimes, direct and plan, OpenRouter', () => {
  const ids = costruisciCatalogoAgenti({ modelli: ['z-ai/glm-5.3-flash', 'chatgpt:gpt-5.5', 'ollama:qwen3', 'local:qwen3-8b'], chiaveOpenrouter: true }).map((a) => a.id)
  assert.deepEqual(ids, ['talos', 'local:qwen3-8b', 'ollama:qwen3', 'chatgpt:gpt-5.5', 'z-ai/glm-5.3-flash'])
})

test('029-D4 — a REAL change of the agents still changes the fingerprint (one more agent, one agent gone)', CON_TEMPO, async (t) => {
  let modelli = MODELLI
  const madre = await registroDelDesktop(t, async () => modelli)
  const prima = (await attrezziDelGiro(t, { agentiDelegaFn: madre.agentiDelegaFn })).delega
  modelli = [...MODELLI, 'ollama:mistral']
  const conUnoInPiu = (await attrezziDelGiro(t, { agentiDelegaFn: madre.agentiDelegaFn })).delega
  modelli = MODELLI.filter((m) => m !== 'chatgpt:o5')
  const conUnoInMeno = (await attrezziDelGiro(t, { agentiDelegaFn: madre.agentiDelegaFn })).delega
  assert.notEqual(conUnoInPiu, prima)
  assert.notEqual(conUnoInMeno, prima)
  assert.notEqual(conUnoInMeno, conUnoInPiu)
})

test('029-D5 — the CLI and the phone (no agent list, no steer/continue) see delega_sottotask of before byte for byte', CON_TEMPO, async (t) => {
  const { attrezzi, delega } = await attrezziDelGiro(t)
  const schema = attrezzi.find((a) => a.function?.name === 'delega_sottotask').function.parameters
  assert.deepEqual(Object.keys(schema.properties), ['task', 'cartella', 'modalita', 'modello', 'allegati'])
  assert.deepEqual(schema.required, ['task'])
  /* pinned on the base 3892e0bfc, before this cure: the kernel bytes for hosts without the agent list did not move */
  assert.equal(delega, 'b6d2849aa6d2')
})
