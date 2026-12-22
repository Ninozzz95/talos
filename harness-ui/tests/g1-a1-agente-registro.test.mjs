/*
 * ⭐ G1 A1-nucleo (13/12/2026) — gli agenti della delega nel REGISTRO. Chi crea il registro con `agentiDelega` (il desktop) passa al
 *   kernel `agentiDelegaFn`: TALOS, i modelli locali, i cloud accesi; con l'interruttore dell'amministratore spento nessun cloud
 *   (decisione owner 2348, mitigazione 3; prova 9 del progetto G1). Senza l'opzione (la CLI) il giro non la riceve.
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createSessionRegistry, consumoDellaFigliaInCloud } from '../src/session-registry.mjs'
import { talosLavora } from '../src/kernel/talosHarness.mjs'
import { attendiScritture } from '../src/session-store.mjs'
import { rimuoviCartellaDiProva } from './aiuto/rimuovi-cartella-di-prova.mjs'

function runtimeControllabile() {
  const runs = []
  return {
    runs,
    avviaSessioneFn(input) {
      let resolve
      const promise = new Promise((r) => { resolve = r })
      runs.push({ input, resolve })
      input.onEvento({ type: 'RunStarted', threadId: `t${runs.length}`, runId: `r${runs.length}` })
      return promise
    },
  }
}
const MODELLI = ['z-ai/glm-5.3-flash', 'chatgpt:gpt-5.5', 'local:qwen3-8b', 'ollama:qwen3', 'esterno:claude-code']
const LOCALE = { provider: 'local', runtimeId: 'llama.cpp', modelId: 'qwen3-8b' }
async function scena(t, { extra = {}, avvio = {} } = {}) {
  const cartellaStore = mkdtempSync(join(tmpdir(), 'talos-g1a1-reg-'))
  const runtime = runtimeControllabile()
  const registry = createSessionRegistry({ cartellaStore, avviaSessioneFn: runtime.avviaSessioneFn,
    preparaEsecuzioneFn: () => ({ cartella: '/tmp/x', comandoProva: 'npm test', task: { id: 'task', consegna: 'delega' } }),
    modello: 'm', chiave: 'k', cartellaEsisteFn: () => true, prontoFn: () => ({ pronto: true }),
    localRuntimes: { 'llama.cpp': { detect: async () => ({}), load: async () => {} } },
    modelliDisponibiliFn: async () => MODELLI, ...extra })
  t.after(async () => {
    await registry.chiudi?.()
    try { await attendiScritture({ cartellaStore }) } catch { /* pulizia comunque */ }
    rimuoviCartellaDiProva(cartellaStore)
  })
  const { sessionId } = registry.avvia('task', { permessiScelto: 'Workspace write', modalitaOperativaScelta: 'normale', ...avvio })
  return { registry, runtime, sessionId, input: runtime.runs[0].input, cartellaStore }
}
const CON_TEMPO = { timeout: 30_000 }

test('G1-R-01 — without the option (the CLI) the run gets no agentiDelegaFn', CON_TEMPO, async (t) => {
  const { input } = await scena(t)
  assert.equal(input.agentiDelegaFn, undefined)
})

test('G1-9 — local session, cloud switched off by the administrator: no cloud agent in the enum', CON_TEMPO, async (t) => {
  const { input } = await scena(t, { extra: { agentiDelega: { cloudSpento: true } }, avvio: LOCALE })
  assert.deepEqual(await input.agentiDelegaFn(), ['talos', 'local:qwen3-8b', 'ollama:qwen3'])
  const acceso = await scena(t, { extra: { agentiDelega: { cloudSpento: false } }, avvio: LOCALE })
  assert.deepEqual(await acceso.input.agentiDelegaFn(), ['talos', 'local:qwen3-8b', 'ollama:qwen3', 'chatgpt:gpt-5.5', 'z-ai/glm-5.3-flash'],
    'switch on: the enabled cloud agents are there (decision 2348: switching on is the consent); the ACP external never')
})

test('G1-1d — the host refuses a disabled agent too, with the enabled list; no child starts', CON_TEMPO, async (t) => {
  const { input, runtime } = await scena(t, { extra: { agentiDelega: { cloudSpento: true } }, avvio: LOCALE })
  const spento = await input.onDelega('figlia', '/tmp/x', { agente: 'chatgpt:gpt-5.5' })
  assert.equal(spento.esito, 'rifiutato')
  assert.equal(spento.codice, 'DELEGATION_AGENT_OFF')
  assert.match(spento.motivo, /Enabled agents: talos, local:qwen3-8b, ollama:qwen3\./u)
  assert.equal(runtime.runs.length, 1)
})

test('G1-R-02 — an enabled agent starts the child on that model; talos keeps the parent model', CON_TEMPO, async (t) => {
  const { input, registry, sessionId } = await scena(t, { extra: { agentiDelega: { cloudSpento: false } } })
  const cloud = await input.onDelega('figlia cloud', '/tmp/x', { agente: 'chatgpt:gpt-5.5' })
  assert.equal(cloud.esito, 'avviato', JSON.stringify(cloud))
  const talos = await input.onDelega('figlia talos', '/tmp/x', { agente: 'talos' })
  assert.equal(talos.esito, 'avviato', JSON.stringify(talos))
  const figlie = registry.elenca().filter((s) => s.padreId === sessionId)
  assert.deepEqual(figlie.map((f) => f.modello).sort(), ['chatgpt:gpt-5.5', 'm'])
})

test('G1-R-03 — a child on a cloud agent leaves the cloud line in the parent chat; a talos child does not', CON_TEMPO, async (t) => {
  const { input, registry, sessionId } = await scena(t, { extra: { agentiDelega: { cloudSpento: false } } })
  const eventi = []
  registry.iscriviti(sessionId, (e) => eventi.push(e))
  const righe = () => eventi.filter((e) => e.type === 'CUSTOM' && e.name === 'talos.agente-in-cloud')
  assert.equal((await input.onDelega('figlia talos', '/tmp/x', { agente: 'talos' })).esito, 'avviato')
  await new Promise((r) => setTimeout(r, 50))
  assert.equal(righe().length, 0)
  assert.equal((await input.onDelega('figlia cloud', '/tmp/x', { agente: 'chatgpt:gpt-5.5' })).esito, 'avviato')
  await new Promise((r) => setTimeout(r, 50))
  assert.equal(righe().length, 1, JSON.stringify(eventi.map((e) => e.name ?? e.type)))
  assert.deepEqual(righe()[0].value, { version: 2, fase: 'partito', childId: righe()[0].value.childId, agente: 'chatgpt:gpt-5.5', etichetta: 'ChatGPT plan' },
    'data, never a fixed sentence: the app writes the line in the person\'s language')
  assert.equal(typeof righe()[0].value.childId, 'string')
  assert.equal(righe()[0].value.agente, 'chatgpt:gpt-5.5')
  /* G1 A2a: the server sends data only (version 2); the UI draws the line through tr() */
  assert.equal(righe()[0].value.version, 2)
  assert.equal(righe()[0].value.testo, undefined)
})

/* ⭐ Cura G1 A1 (13/12/2026 sera). La figlia di un agente in cloud che finisce: la stessa riga dice token e costo (dal consumo che il
   fornitore ha dichiarato), solo token se il costo non c'è; mai uno «0 $» inventato. La riga è durevole: torna a una nuova iscrizione
   (cambio di sessione) e dopo un riavvio del registro (ricarica). */
const consumo = (usage, costoDichiarato = null, esito = 'completato') => ({ type: 'CUSTOM', name: 'consumo-fornitore',
  value: { tipo: 'consumo-fornitore', fonte: 'chatgpt', usage, costoDichiarato, esito } })
const finisci = (run) => run.resolve({ ok: true, esito: { detto: 'ok', comeFinita: 'concluso', messaggiFinali: [{ role: 'user', content: 'x' }, { role: 'assistant', content: 'ok' }] } })
const attendi = async (cond, ms = 5000) => {
  const fine = Date.now() + ms
  while (!cond() && Date.now() < fine) await new Promise((r) => setTimeout(r, 20))
}

test('G1-CONSUMO — the pure sum: tokens of every call, cost only when every call declared one, a replay never doubles', () => {
  assert.equal(consumoDellaFigliaInCloud([]), null)
  assert.equal(consumoDellaFigliaInCloud(null), null)
  assert.deepEqual(consumoDellaFigliaInCloud([consumo({ prompt_tokens: 1000, completion_tokens: 200, cost: 0.003 }, 0.003), { ...consumo({ prompt_tokens: 500, completion_tokens: 50 }, 0.001) }]),
    { token: { ingresso: 1500, uscita: 250 }, costoUsd: 0.004 })
  assert.deepEqual(consumoDellaFigliaInCloud([consumo({ prompt_tokens: 1000, completion_tokens: 200 }), consumo({ prompt_tokens: 10, completion_tokens: 1, cost: 0.5 })]),
    { token: { ingresso: 1010, uscita: 201 }, costoUsd: null }, 'one call without a cost: no total cost, never a partial one')
  assert.deepEqual(consumoDellaFigliaInCloud([consumo({ prompt_tokens: 7, completion_tokens: 3, cost: 0.25 })]), { token: { ingresso: 7, uscita: 3 }, costoUsd: 0.25 }, 'usage.cost when costoDichiarato is missing')
  assert.deepEqual(consumoDellaFigliaInCloud([consumo({ prompt_tokens: 7, completion_tokens: 3 }, -1)]), { token: { ingresso: 7, uscita: 3 }, costoUsd: null })
  const doppio = { ...consumo({ prompt_tokens: 100, completion_tokens: 10 }, 0.01), _sequenza: 4 }
  assert.deepEqual(consumoDellaFigliaInCloud([doppio, { ...doppio }]), { token: { ingresso: 100, uscita: 10 }, costoUsd: 0.01 })
  assert.deepEqual(consumoDellaFigliaInCloud([consumo(null, null, 'fermato')]), { token: null, costoUsd: null }, 'a stopped call: neither tokens nor cost')
  assert.deepEqual(consumoDellaFigliaInCloud([{ type: 'CUSTOM', name: 'altro', value: {} }]), null)
})

test('G1-FINE — a cloud child that ends updates the line with tokens and cost; without a cost, tokens only', CON_TEMPO, async (t) => {
  const { input, registry, sessionId, runtime } = await scena(t, { extra: { agentiDelega: { cloudSpento: false } } })
  const eventi = []
  registry.iscriviti(sessionId, (e) => eventi.push(e))
  const righe = () => eventi.filter((e) => e.type === 'CUSTOM' && e.name === 'talos.agente-in-cloud')
  assert.equal((await input.onDelega('uno', '/tmp/x', { agente: 'chatgpt:gpt-5.5' })).esito, 'avviato')
  assert.equal((await input.onDelega('due', '/tmp/x', { agente: 'chatgpt:gpt-5.5' })).esito, 'avviato')
  await attendi(() => runtime.runs.length === 3)
  runtime.runs[1].input.onEvento(consumo({ prompt_tokens: 1200, completion_tokens: 300, cost: 0.0042 }, 0.0042), { durable: true })
  runtime.runs[2].input.onEvento(consumo({ prompt_tokens: 800, completion_tokens: 90 }), { durable: true })
  finisci(runtime.runs[1])
  finisci(runtime.runs[2])
  await attendi(() => righe().length === 4)
  const partite = righe().filter((e) => e.value.fase === 'partito').map((e) => e.value.childId)
  const [uno, due] = partite.map((id) => righe().find((e) => e.value.fase === 'concluso' && e.value.childId === id)?.value)
  assert.ok(uno && due, JSON.stringify(righe().map((e) => e.value)))
  assert.deepEqual(uno, { version: 2, fase: 'concluso', childId: uno.childId, agente: 'chatgpt:gpt-5.5', etichetta: 'ChatGPT plan', esito: 'concluso', token: { ingresso: 1200, uscita: 300 }, costoUsd: 0.0042 })
  assert.deepEqual(due.token, { ingresso: 800, uscita: 90 })
  assert.equal(due.costoUsd, null, 'no declared cost: null, never 0')
})

/* Cure C5b (judge 17/12/2026 22:47): the C5 rule on a declared 0 is for the children of a workflow program only. A normal cloud
   child (delegated by the root) that declares 0 (a real free model, e.g. OpenRouter `:free`) keeps 0 on its line, as before C5. */
test('G1-FINE-ZERO — a normal cloud child that declares a cost of 0 shows 0 on its line, never an unknown cost', CON_TEMPO, async (t) => {
  const { input, registry, sessionId, runtime } = await scena(t, { extra: { agentiDelega: { cloudSpento: false } } })
  const eventi = []
  registry.iscriviti(sessionId, (e) => eventi.push(e))
  const righe = () => eventi.filter((e) => e.type === 'CUSTOM' && e.name === 'talos.agente-in-cloud')
  assert.equal((await input.onDelega('uno', '/tmp/x', { agente: 'chatgpt:gpt-5.5' })).esito, 'avviato')
  await attendi(() => runtime.runs.length === 2)
  runtime.runs[1].input.onEvento(consumo({ prompt_tokens: 400, completion_tokens: 40, cost: 0 }, 0), { durable: true })
  finisci(runtime.runs[1])
  await attendi(() => righe().some((e) => e.value.fase === 'concluso'))
  const fine = righe().find((e) => e.value.fase === 'concluso')?.value
  assert.ok(fine, JSON.stringify(righe().map((e) => e.value)))
  assert.deepEqual(fine.token, { ingresso: 400, uscita: 40 })
  assert.equal(fine.costoUsd, 0, 'a declared 0 on a normal child stays 0')
})

test('G1-DUREVOLE — the line comes back on a new subscription (session switch) and after the registry restarts (reload)', CON_TEMPO, async (t) => {
  const { input, registry, sessionId, runtime, cartellaStore } = await scena(t, { extra: { agentiDelega: { cloudSpento: false } } })
  assert.equal((await input.onDelega('uno', '/tmp/x', { agente: 'chatgpt:gpt-5.5' })).esito, 'avviato')
  await attendi(() => runtime.runs.length === 2)
  runtime.runs[1].input.onEvento(consumo({ prompt_tokens: 1200, completion_tokens: 300 }, 0.0042), { durable: true })
  finisci(runtime.runs[1])
  const righeDi = (reg) => { const v = []; reg.iscriviti(sessionId, (e) => { if (e.type === 'CUSTOM' && e.name === 'talos.agente-in-cloud') v.push(e.value) })(); return v }
  await attendi(() => righeDi(registry).length === 2)
  assert.deepEqual(righeDi(registry).map((v) => v.fase), ['partito', 'concluso'], 'switching back to the chat replays both')
  const prima = righeDi(registry)
  await attendiScritture({ cartellaStore })
  await registry.chiudi?.()
  const riaperto = createSessionRegistry({ cartellaStore, avviaSessioneFn: async () => ({ ok: true }), guardaWorkspaceFn: () => () => {}, modello: 'm', chiave: 'k' })
  try {
    await riaperto.ripristina()
    assert.deepEqual(righeDi(riaperto), prima, 'after a reload the same two lines, with the same tokens and cost')
    assert.deepEqual(prima[1].token, { ingresso: 1200, uscita: 300 })
    assert.equal(prima[1].costoUsd, 0.0042)
  } finally {
    await riaperto.chiudi?.()
    try { await attendiScritture({ cartellaStore }) } catch { /* pulizia comunque */ }
  }
})

/* ⭐ Cura G1 A1: «Riprova» su una figlia in cloud fallita. La nota sulla voce della figlia se ne va alla prima fine; la seconda fine
   ritrova la partenza nel giornale della madre (la stessa strada di dopo un riavvio) e aggiorna la riga con il consumo di tutta la figlia */
test('G1-RIPROVA — a retried cloud child ends again: the row is updated from the parent journal, with the whole child usage', CON_TEMPO, async (t) => {
  const { input, registry, sessionId, runtime } = await scena(t, { extra: { agentiDelega: { cloudSpento: false } } })
  const eventi = []
  registry.iscriviti(sessionId, (e) => eventi.push(e))
  const righe = () => eventi.filter((e) => e.type === 'CUSTOM' && e.name === 'talos.agente-in-cloud').map((e) => e.value)
  const { childId, esito } = await input.onDelega('uno', '/tmp/x', { agente: 'chatgpt:gpt-5.5' })
  assert.equal(esito, 'avviato')
  await attendi(() => runtime.runs.length === 2)
  runtime.runs[1].input.onEvento(consumo({ prompt_tokens: 100, completion_tokens: 10 }, 0.001), { durable: true })
  runtime.runs[1].input.onEvento({ type: 'RunError', message: 'refused', code: 'PROVIDER_REQUEST_ERROR' })
  runtime.runs[1].resolve({ ok: false, esito: { detto: 'refused', comeFinita: 'errore' }, erroreInterno: 'refused', codiceErrore: 'PROVIDER_REQUEST_ERROR' })
  await attendi(() => righe().length === 2)
  assert.equal(righe()[1].esito, 'fallito', JSON.stringify(righe()))
  assert.deepEqual(registry.riprendiDelega(childId, 'retry'), { esito: 'ripresa', childId })
  await attendi(() => runtime.runs.length === 3)
  runtime.runs[2].input.onEvento(consumo({ prompt_tokens: 50, completion_tokens: 5 }, 0.002), { durable: true })
  finisci(runtime.runs[2])
  await attendi(() => righe().length === 3)
  const ultima = righe()[2]
  assert.deepEqual(ultima, { version: 2, fase: 'concluso', childId, agente: 'chatgpt:gpt-5.5', etichetta: 'ChatGPT plan', esito: 'concluso',
    token: { ingresso: 150, uscita: 15 }, costoUsd: 0.003 }, JSON.stringify(righe()))
})

/* ⭐ Cura G1 A1: senza la chiave di OpenRouter nessun agente di OpenRouter è offerto né accettato (sonda sulla base: tre offerti, la
   figlia si fermava con PROVIDER_KEY_MISSING). Con la chiave c'è. Una chiave vuota o una lettura che si rompe valgono «nessuna chiave». */
test('G1-KEY-R — no OpenRouter key: no OpenRouter agent in the list nor in the choice; with the key it is there', CON_TEMPO, async (t) => {
  for (const extra of [{ chiave: null }, { chiave: null, chiaveFn: () => '   ' }, { chiave: 'k', chiaveFn: () => null }]) {
    const { input, runtime } = await scena(t, { extra: { agentiDelega: { cloudSpento: false }, ...extra } })
    const elenco = await input.agentiDelegaFn()
    assert.deepEqual(elenco, ['talos', 'local:qwen3-8b', 'ollama:qwen3', 'chatgpt:gpt-5.5'], Object.keys(extra).join('+'))
    const rifiuto = await input.onDelega('figlia', '/tmp/x', { agente: 'z-ai/glm-5.3-flash' })
    assert.equal(rifiuto.codice, 'DELEGATION_AGENT_OFF')
    assert.equal(runtime.runs.length, 1, 'no child starts')
  }
  const conChiave = await scena(t, { extra: { agentiDelega: { cloudSpento: false }, chiave: null, chiaveFn: () => 'sk-or-prova' } })
  assert.ok((await conChiave.input.agentiDelegaFn()).includes('z-ai/glm-5.3-flash'))
})

/* ⭐ Cura G1 A1 (R03 del revisore): da una madre LOCALE, `modello` uguale a un agente in cloud acceso resta la via `modello`, e BC-76
   chiede ancora il consenso: nessuna figlia parte. Se il kernel trattasse `modello` come `agente`, la figlia partirebbe senza consenso. */
test('G1-R03-E2E — local parent, kernel turn: modello = an enabled cloud agent still meets BC-76, no child starts', CON_TEMPO, async (t) => {
  const { input, runtime } = await scena(t, { extra: { agentiDelega: { cloudSpento: false } }, avvio: LOCALE })
  assert.ok((await input.agentiDelegaFn()).includes('chatgpt:gpt-5.5'), 'the cloud agent is enabled')
  const c = mkdtempSync(join(tmpdir(), 'talos-g1a1-r03-'))
  t.after(() => rimuoviCartellaDiProva(c))
  let n = 0
  const chiamata = { id: 'a', type: 'function', function: { name: 'delega_sottotask', arguments: JSON.stringify({ task: 't', modello: 'chatgpt:gpt-5.5' }) } }
  const r = await talosLavora({
    cartella: c, task: { consegna: 'lavora' }, modello: 'x', chiave: 'y', strumentiEstesi: ['delega_sottotask'],
    fetchDiRete: async () => {
      const message = n++ === 0 ? { role: 'assistant', content: null, tool_calls: [chiamata] } : { role: 'assistant', content: 'fatto' }
      return { ok: true, status: 200, text: async () => '', json: async () => ({ choices: [{ message }], usage: { prompt_tokens: 10, completion_tokens: 5 } }) }
    },
    onDelega: input.onDelega, agentiDelegaFn: input.agentiDelegaFn,
  })
  const esito = r.messaggiFinali.find((m) => m.tool_call_id === 'a')?.content ?? ''
  assert.match(esito, /consent to leave this computer|DELEGATION_MODEL_NOT_AVAILABLE/u, esito)
  assert.equal(runtime.runs.length, 1, 'no child starts without the consent')
})

