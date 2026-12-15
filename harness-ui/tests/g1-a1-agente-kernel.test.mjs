/*
 * ⭐ G1 A1-nucleo (13/12/2026) — il campo `agente` di `delega_sottotask` nel KERNEL. Chi ospita passa `agentiDelegaFn` (gli agenti
 *   abilitati); il kernel la legge UNA volta all'inizio del giro e l'enum resta quello fino al giro dopo (Hermes
 *   `agent/delegation_backends.py:1-9`: lo schema è fissato per sessione, cambia al turno dopo, una sola rottura della cache).
 *   Senza la funzione (la CLI, il telefono) lo schema e la delega restano byte per byte quelli di prima.
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { talosLavora } from '../src/kernel/talosHarness.mjs'
import { rimuoviCartellaDiProva } from './aiuto/rimuovi-cartella-di-prova.mjs'

function cartella(t) {
  const c = mkdtempSync(join(tmpdir(), 'talos-g1a1-'))
  t.after(() => rimuoviCartellaDiProva(c))
  return c
}
const chiama = (id, argomenti) => ({ id, type: 'function', function: { name: 'delega_sottotask', arguments: JSON.stringify(argomenti) } })
async function giro(c, risposte, opzioni = {}) {
  let n = 0
  const deleghe = []
  const schemi = []
  const r = await talosLavora({
    cartella: c, task: { consegna: 'lavora' }, modello: 'x', chiave: 'y', strumentiEstesi: ['delega_sottotask'],
    fetchDiRete: async (_u, init) => {
      const corpo = JSON.parse(init.body)
      schemi.push((corpo.tools ?? []).find((a) => a.function?.name === 'delega_sottotask')?.function?.parameters ?? null)
      const prossima = risposte[n++]
      const message = prossima ? { role: 'assistant', content: null, tool_calls: [prossima] } : { role: 'assistant', content: 'fatto' }
      return { ok: true, status: 200, text: async () => '', json: async () => ({ choices: [{ message }], usage: { prompt_tokens: 10, completion_tokens: 5 } }) }
    },
    onDelega: async (task, dove, opzioniDelega) => { deleghe.push({ task, opzioni: opzioniDelega }); return { esito: 'avviato', riassunto: `avviato: ${task}` } },
    ...opzioni,
  })
  return { esito: (id) => r.messaggiFinali.find((m) => m.tool_call_id === id)?.content ?? '', deleghe, schemi }
}
const ACCESI = ['talos', 'local:qwen3-4b', 'ollama:qwen3', 'chatgpt:gpt-5.5']

test('G1-K-01 — without agentiDelegaFn (CLI, phone) the schema has no agente and the delegation is byte for byte the old one', async (t) => {
  const { schemi, deleghe } = await giro(cartella(t), [chiama('a', { task: 't', agente: 'chatgpt:gpt-5.5' })])
  assert.ok(schemi[0], 'delega_sottotask is offered')
  assert.equal(schemi[0].properties.agente, undefined)
  assert.deepEqual(Object.keys(schemi[0].properties), ['task', 'cartella', 'modalita', 'modello', 'allegati'])
  assert.deepEqual(deleghe, [{ task: 't', opzioni: { modalita: undefined } }])
})

test('G1-K-02 — with agentiDelegaFn the enum lists ONLY the enabled agents, read once for the whole turn', async (t) => {
  let letture = 0
  const elenchi = [ACCESI, ['talos']]
  const { schemi } = await giro(cartella(t), [chiama('a', { task: 'uno' }), chiama('b', { task: 'due' })], { agentiDelegaFn: async () => elenchi[letture++] })
  assert.equal(letture, 1, 'read once, at the start of the turn')
  assert.equal(schemi.length, 3)
  for (const schema of schemi) {
    assert.equal(schema.properties.agente.type, 'string')
    assert.deepEqual(schema.properties.agente.enum, ACCESI)
  }
  assert.equal(JSON.stringify(schemi[0]), JSON.stringify(schemi[2]), 'the same bytes at every request of the turn: the cached prefix stays')
  assert.deepEqual(schemi[0].required, [], 'agente stays optional; task or compiti (G1 A2a)')
})

test('G1-ENUM — the enum is fixed for the turn and changes only at the next one', async (t) => {
  const c = cartella(t)
  const elenco = { attuale: ACCESI }
  const fn = () => elenco.attuale
  const primo = await giro(c, [chiama('a', { task: 'uno' })], { agentiDelegaFn: () => { const l = fn(); elenco.attuale = ['talos']; return l } })
  assert.deepEqual(primo.schemi.map((s) => s.properties.agente.enum), [ACCESI, ACCESI], 'switched off mid-turn: this turn keeps its enum')
  const secondo = await giro(c, [], { agentiDelegaFn: fn })
  assert.deepEqual(secondo.schemi[0].properties.agente.enum, ['talos'], 'the next turn sees the change')
})

test('G1-1b — a disabled agent (claude-code) is refused with the enabled list; no child starts', async (t) => {
  const { esito, deleghe } = await giro(cartella(t), [chiama('a', { task: 't', agente: 'claude-code' })], { agentiDelegaFn: () => ACCESI })
  assert.deepEqual(deleghe, [])
  assert.match(esito('a'), /^REFUSED \[DELEGATION_AGENT_OFF\]\. the agent "claude-code" is not enabled in this app\. Enabled agents: talos, local:qwen3-4b, ollama:qwen3, chatgpt:gpt-5\.5\./u)
  assert.match(esito('a'), /No child was started\.$/u)
})

test('G1-1c — command or arguments passed by the model are ignored: only the agent name reaches the host', async (t) => {
  const { esito, deleghe } = await giro(cartella(t), [chiama('a', {
    task: 't', agente: 'ollama:qwen3', comando: 'claude', argomenti: ['--dangerously-skip-permissions'], acp_command: 'rm', acp_args: ['-rf', '/'],
  })], { agentiDelegaFn: () => ACCESI })
  assert.equal(esito('a'), 'avviato: t')
  assert.deepEqual(deleghe, [{ task: 't', opzioni: { modalita: undefined, agente: 'ollama:qwen3' } }])
})

test('G1-K-03 — agente and a different modello together are refused; a broken agentiDelegaFn is like no catalog', async (t) => {
  const c = cartella(t)
  const doppio = await giro(c, [chiama('a', { task: 't', agente: 'ollama:qwen3', modello: 'z-ai/glm-5.3-flash' })], { agentiDelegaFn: () => ACCESI })
  assert.deepEqual(doppio.deleghe, [])
  assert.match(doppio.esito('a'), /^INVALID\. Pass agente or modello, not both\./u)
  const nonStringa = await giro(c, [chiama('b', { task: 't', agente: 7 })], { agentiDelegaFn: () => ACCESI })
  assert.deepEqual(nonStringa.deleghe, [])
  assert.match(nonStringa.esito('b'), /^REFUSED \[DELEGATION_AGENT_INVALID\]\./u)
  for (const rotta of [() => { throw new Error('boom') }, async () => null, () => [], () => ['', 3]]) {
    const r = await giro(c, [], { agentiDelegaFn: rotta })
    assert.equal(r.schemi[0].properties.agente, undefined)
  }
})

/* Cura G1 A1 (13/12/2026 sera), R03 del revisore: `modello` uguale al nome di un agente acceso resta sulla via del MODELLO, dove BC-76
   chiede il consenso per una madre locale. Il mutante `agenteChiesto = agente ?? modello` lo farebbe passare per la via `agente`. */
test('G1-R03 — modello equal to an enabled cloud agent stays a modello: the host gets modello, never agente', async (t) => {
  const { esito, deleghe } = await giro(cartella(t), [chiama('a', { task: 't', modello: 'chatgpt:gpt-5.5' })], { agentiDelegaFn: () => ACCESI })
  assert.equal(esito('a'), 'avviato: t')
  assert.deepEqual(deleghe, [{ task: 't', opzioni: { modalita: undefined, modello: 'chatgpt:gpt-5.5' } }])
})

/* R06 del revisore: la carta d'approvazione dell'avvio nomina l'agente cloud scelto, così la persona sa dove va il compito. */
test('G1-R06 — the approval card names the chosen cloud agent; for talos it names no model', async (t) => {
  const c = cartella(t)
  const carte = []
  const opzioni = { agentiDelegaFn: () => ACCESI, coordinazioneFn: () => ({ modo: 'chiedi', motivo: 'spenta' }), chiediApprovazioneFn: async (a) => { carte.push(a); return true } }
  const cloud = await giro(c, [chiama('a', { task: 't', agente: 'chatgpt:gpt-5.5' })], opzioni)
  assert.equal(cloud.esito('a'), 'avviato: t')
  assert.equal(carte.length, 1)
  assert.equal(carte[0].tipo, 'delega_sottotask')
  assert.equal(carte[0].modello, 'chatgpt:gpt-5.5')
  assert.deepEqual(cloud.deleghe, [{ task: 't', opzioni: { modalita: undefined, agente: 'chatgpt:gpt-5.5', avvio: 'consentito' } }])
  const talos = await giro(c, [chiama('b', { task: 't', agente: 'talos' })], opzioni)
  assert.equal(talos.esito('b'), 'avviato: t')
  assert.equal(carte.length, 2)
  assert.equal(Object.hasOwn(carte[1], 'modello'), false)
})
