/*
 * 0.2.10 (20/12/2026): a conversation on the ChatGPT plan never uses the OpenAI API key on its own. Measured on the CLI: the list of the agents a
 * conversation can call is read at every turn, and with both accesses present it sent the key to api.openai.com/v1/models and offered
 * `openai:…` children that the key would have paid, with no question (decision 2348: an enabled agent is the consent).
 */
import assert from 'node:assert/strict'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { creaModelliUtilizzabili, modelliPerLaConversazione } from '../src/modelli-utilizzabili.mjs'
import { createSessionRegistry } from '../src/session-registry.mjs'
import { attendiScritture } from '../src/session-store.mjs'
import { rimuoviCartellaDiProva } from './aiuto/rimuovi-cartella-di-prova.mjs'

const PIANO = 'chatgpt:gpt-5.5'
const A_CHIAVE = 'openai:gpt-5.5'
const ALTRO = 'anthropic:claude-opus-5-5'

/** The real list over fake sources: which providers were asked with their key is written down. */
function elencoVero() {
  const chiesti = []
  const { elenco } = creaModelliUtilizzabili({
    accessoChatgpt: { stato: () => ({ collegato: true }) }, catalogoChatgpt: { elenca: async () => [{ id: PIANO }] },
    fornitoriDiretti: ['openai', 'anthropic'], leggiChiave: () => 'a-key',
    elencaFornitore: async (f) => { chiesti.push(f); return { modelli: [{ id: f === 'openai' ? A_CHIAVE : ALTRO }] } },
  })
  return { chiesti, elenco }
}
async function scena(t, modello, modelliDisponibiliFn) {
  const cartellaStore = mkdtempSync(join(tmpdir(), 'talos-piano-chiave-'))
  const runs = []
  const registry = createSessionRegistry({ cartellaStore, modello, chiave: 'k', cartellaEsisteFn: () => true, prontoFn: () => ({ pronto: true }),
    preparaEsecuzioneFn: () => ({ cartella: '/tmp/x', comandoProva: 'npm test', task: { id: 'task', consegna: 'delega' } }),
    avviaSessioneFn: (input) => { runs.push(input); input.onEvento({ type: 'RunStarted', threadId: `t${runs.length}`, runId: `r${runs.length}` }); return new Promise(() => {}) },
    agentiDelega: { cloudSpento: false }, modelliDisponibiliFn })
  t.after(async () => {
    await registry.chiudi?.()
    try { await attendiScritture({ cartellaStore }) } catch { /* the folder goes anyway */ }
    rimuoviCartellaDiProva(cartellaStore)
  })
  registry.avvia('task', { permessiScelto: 'Workspace write', modalitaOperativaScelta: 'normale' })
  return { registry, runs, input: runs[0] }
}
const CON_TEMPO = { timeout: 30_000 }

test('PLAN-KEY-1: on the plan the turn reads the agents without the OpenAI key, and offers none that the key would pay', CON_TEMPO, async (t) => {
  const { chiesti, elenco } = elencoVero()
  const { input } = await scena(t, PIANO, elenco)
  assert.deepEqual(await input.agentiDelegaFn(), ['talos', ALTRO, PIANO])
  assert.deepEqual(chiesti, ['anthropic'], 'the OpenAI key was not used')
})

test('PLAN-KEY-2 the other way round: on the API key the OpenAI models are read and offered as before', CON_TEMPO, async (t) => {
  const { chiesti, elenco } = elencoVero()
  const { input, registry } = await scena(t, A_CHIAVE, elenco)
  assert.deepEqual(await input.agentiDelegaFn(), ['talos', ALTRO, PIANO, A_CHIAVE])
  assert.deepEqual(chiesti, ['openai', 'anthropic'])
  assert.equal((await input.onDelega('child', '/tmp/x', { modello: A_CHIAVE })).esito, 'avviato')
  assert.equal(registry.elenca().some((s) => s.padreId && s.modello === A_CHIAVE), true)
})

test('PLAN-KEY-3: on the plan no child starts on the key, neither as an agent nor as a model, and a child of the plan keeps the rule', CON_TEMPO, async (t) => {
  /* a host that ignores the option: the registry holds the rule by itself */
  const { input, runs } = await scena(t, PIANO, async () => [PIANO, A_CHIAVE, ALTRO])
  const agente = await input.onDelega('child', '/tmp/x', { agente: A_CHIAVE })
  assert.equal(agente.codice, 'DELEGATION_AGENT_OFF')
  const modello = await input.onDelega('child', '/tmp/x', { modello: A_CHIAVE })
  assert.equal(modello.codice, 'DELEGATION_MODEL_NOT_AVAILABLE')
  assert.match(modello.motivo, /uses the ChatGPT plan, and openai:gpt-5\.5 would be paid with the OpenAI API key/u)
  assert.equal(runs.length, 1, 'no child started')
  /* another provider is still offered: its child belongs to a conversation on the plan, so it cannot reach the key either */
  assert.equal((await input.onDelega('child', '/tmp/x', { modello: ALTRO })).esito, 'avviato')
  assert.equal(runs.length, 2)
  assert.deepEqual(await runs[1].agentiDelegaFn(), ['talos', ALTRO, PIANO])
})

test('PLAN-KEY-4: the door gets the rule, filters by itself, and leaves «not available» as it is', async () => {
  const viste = []
  const chiedi = async (opzioni) => { viste.push(opzioni); return [PIANO, A_CHIAVE, 'openai/gpt-6', ALTRO] }
  assert.deepEqual(await modelliPerLaConversazione(chiedi, [PIANO]), [PIANO, 'openai/gpt-6', ALTRO], 'openai/… is OpenRouter, not the OpenAI key')
  assert.deepEqual(await modelliPerLaConversazione(chiedi, [A_CHIAVE, null]), [PIANO, A_CHIAVE, 'openai/gpt-6', ALTRO])
  assert.deepEqual(viste, [{ fornitoriEsclusi: ['openai'] }, { fornitoriEsclusi: [] }])
  assert.equal(await modelliPerLaConversazione(async () => null, [PIANO]), null)
})
