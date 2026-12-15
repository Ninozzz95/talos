/*
 * G1 A2 cura 3 (judge v3777-v3778, 13/12/2026) — the reviewer's guards of round 2, on the branch, so that the 20 mutants of
 *   `rev-g1-a2a-cura2/prove/muta.py` die with the branch's own tests:
 *   - REV2-O-02b: the same gruppoId in two parents with complementary indexes never closes a group mixing the parents;
 *   - G2: a gruppoId that is not a non-empty string (number, null, object, empty) means "no group": the child is delivered alone;
 *   - REV2-R-05: onDelega throwing INSIDE the start (a broken catalog) gives the member's place back, the parent wakes;
 *   - L3: list_children{childId} of another parent's child gives no text of that child;
 *   - M2: the group name is measured after trimming (200 characters with spaces around pass, and the label is trimmed).
 *   Hermes groups a batch per call and never lets a failed task hide its siblings (`tools/delegate_task_tool.py:139-182`).
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { creaSubagentOrchestrator } from '../src/subagent-orchestrator.mjs'
import { createSessionRegistry } from '../src/session-registry.mjs'
import { attendiScritture } from '../src/session-store.mjs'
import { talosLavora } from '../src/kernel/talosHarness.mjs'
import { rimuoviCartellaDiProva } from './aiuto/rimuovi-cartella-di-prova.mjs'

const CON_TEMPO = { timeout: 30_000 }
const tick = () => new Promise((r) => setImmediate(r))
const pausa = (ms) => new Promise((r) => setTimeout(r, ms))
async function finche(condizione, tetto = 5_000) {
  const fine = Date.now() + tetto
  while (!condizione()) {
    if (Date.now() > fine) return false
    await pausa(10)
  }
  return true
}

/* ── orchestrator ─────────────────────────────────────────────────────────────────────────────────────────────────── */
function vocePadre() {
  return { cartella: '/padre', profonditaDelega: 0, conclusa: false, padreId: null, modello: 'm', reasoning: 'high', permessi: null, permessiPerAttrezzo: null }
}
function orchestratore() {
  const sessioni = new Map([['padre-1', vocePadre()], ['padre-2', vocePadre()]])
  const avvii = []
  const consegne = []
  const orch = creaSubagentOrchestrator({
    sessioni, cartellaEsisteFn: () => true,
    avviaESeguiFn: (opzioni) => {
      const id = `figlio-${avvii.length}`
      avvii.push(opzioni)
      sessioni.set(id, { cartella: '/padre', padreId: opzioni.padreId, conclusa: false, eventi: [], task: opzioni.task })
      return { sessionId: id }
    },
    onFiglioConclusoFn: (payload) => consegne.push(payload),
  })
  const chiudi = (i, detto) => {
    sessioni.get(`figlio-${i}`).conclusa = true
    avvii[i].onConclusioneFn({ ok: true, esito: { detto, comeFinita: 'concluso' } })
  }
  return { orch, consegne, chiudi }
}
const membro = (id, tot, i, padre = 'padre-1') => ({ sessionPadreId: padre, task: `t-${id}-${i}`, gruppoId: id, gruppo: 'g', gruppoTotale: tot, gruppoIndice: i })

test('G1A2C3-P-01 (REV2-O-02b) — the same gruppoId in two parents, complementary indexes: no group closes mixing the parents', async () => {
  const { orch, consegne, chiudi } = orchestratore()
  assert.equal((await orch.delegaSottoTask(membro('X', 2, 0))).esito, 'avviato')
  assert.equal((await orch.delegaSottoTask(membro('X', 2, 1, 'padre-2'))).esito, 'avviato')
  chiudi(0, 'p1'); chiudi(1, 'p2'); await tick()
  assert.equal(consegne.length, 0, 'member 0 of padre-1 and member 1 of padre-2 are not one group')
})

test('G1A2C3-P-02 (G2) — a gruppoId that is not a non-empty string means no group: the child is delivered alone, at once', async () => {
  for (const gruppoId of [7, null, {}, '', undefined]) {
    const { orch, consegne, chiudi } = orchestratore()
    const r = await orch.delegaSottoTask({ sessionPadreId: 'padre-1', task: 't', gruppoId, gruppo: 'g', gruppoTotale: 2, gruppoIndice: 0 })
    assert.equal(r.esito, 'avviato')
    chiudi(0, 'solo'); await tick()
    assert.equal(consegne.length, 1, `gruppoId=${JSON.stringify(gruppoId)}: held for a sibling that will never come`)
    assert.equal(consegne[0].risultato.gruppo, undefined)
  }
})

/* ── registry ─────────────────────────────────────────────────────────────────────────────────────────────────────── */
function runtimeControllabile() {
  const runs = []
  return {
    runs,
    avviaSessioneFn(input) {
      let resolve
      const promise = new Promise((r) => { resolve = r })
      const index = runs.length
      runs.push({ input, resolve })
      input.onEvento({ type: 'RunStarted', threadId: `t${index}`, runId: `r${index}` })
      return promise
    },
    fine(index, detto = `risposta ${index}`) {
      const run = runs[index]
      run.input.onEvento({ type: 'RunFinished', threadId: `t${index}`, runId: `r${index}`, result: { detto } })
      run.resolve({ ok: true, esito: { detto, comeFinita: 'concluso',
        messaggiFinali: index === 0 ? [{ role: 'user', content: 'avvia le figlie' }, { role: 'assistant', content: 'in attesa' }] : [] } })
    },
  }
}
async function registro(t, extra = {}) {
  const cartellaStore = mkdtempSync(join(tmpdir(), 'talos-g1a2c3-porte-'))
  const runtime = runtimeControllabile()
  const registry = createSessionRegistry({ cartellaStore, avviaSessioneFn: runtime.avviaSessioneFn,
    preparaEsecuzioneFn: () => ({ cartella: '/tmp/x', comandoProva: 'npm test', task: { id: 'task', consegna: 'avvia le figlie' } }),
    modello: 'm', chiave: 'k', cartellaEsisteFn: () => true, modelliDisponibiliFn: async () => ['m', 'chatgpt:gpt-5.5'], ...extra })
  t.after(async () => {
    await registry.chiudi?.()
    try { await attendiScritture({ cartellaStore }) } catch { /* cleanup anyway */ }
    rimuoviCartellaDiProva(cartellaStore)
  })
  const { sessionId } = registry.avvia('task')
  return { registry, runtime, sessionId, input: runtime.runs[0].input }
}

test('G1A2C3-P-03 (REV2-R-05) — onDelega throwing inside the start (broken catalog): the member gives its place back, the parent wakes', CON_TEMPO, async (t) => {
  let rompi = false
  const agentiDelega = { get cloudSpento() { if (rompi) throw new Error('catalogo rotto'); return false } }
  const { registry, runtime, sessionId, input } = await registro(t, { agentiDelega })
  assert.equal((await input.onDelega('uno', '/tmp/x', { gruppoId: 'k5', gruppo: 'g', gruppoTotale: 2, gruppoIndice: 0 })).esito, 'avviato')
  rompi = true
  await assert.rejects(input.onDelega('due', '/tmp/x', { gruppoId: 'k5', gruppo: 'g', gruppoTotale: 2, gruppoIndice: 1, agente: 'qualunque' }), /catalogo rotto/u)
  rompi = false
  runtime.fine(0)
  await registry.attendiAssestamento(sessionId)
  runtime.fine(1)
  assert.ok(await finche(() => runtime.runs.length >= 3), `the parent is woken by the only member that started (runs=${runtime.runs.length})`)
})

test('G1A2C3-P-04 (L3) — list_children{childId} of another parent\'s child, or of no child: no text of that child', CON_TEMPO, async (t) => {
  const { registry, runtime, input } = await registro(t, { agentiDelega: { cloudSpento: false } })
  assert.equal((await input.onDelega('mia', '/tmp/x')).esito, 'avviato')
  const childId = runtime.runs[1].input.checkpointSessionId
  runtime.fine(1, 'SEGRETO-DELLA-FIGLIA')
  assert.ok(await finche(() => (input.listChildrenFn({}).testo ?? '').includes('finished')))
  assert.match((await input.listChildrenFn({ childId })).testo, /SEGRETO-DELLA-FIGLIA/u, 'the parent itself reads it')
  registry.avvia('task')
  const estranea = await runtime.runs.at(-1).input.listChildrenFn({ childId })
  assert.ok(!estranea.testo.includes('SEGRETO'), estranea.testo)
  assert.match(estranea.testo, /No direct child/u)
  assert.match((await input.listChildrenFn({ childId: 'non-esiste' })).testo, /No direct child/u)
})

/* ── kernel ───────────────────────────────────────────────────────────────────────────────────────────────────────── */
test('G1A2C3-P-05 (M2) — the group name is measured after trimming: 200 characters with spaces around pass, trimmed', async (t) => {
  const c = mkdtempSync(join(tmpdir(), 'talos-g1a2c3-ker-'))
  t.after(() => rimuoviCartellaDiProva(c))
  const deleghe = []
  let n = 0
  const chiamata = { id: 'a', type: 'function', function: { name: 'delega_sottotask',
    arguments: JSON.stringify({ compiti: [{ task: 'uno' }, { task: 'due' }], gruppo: `  ${'g'.repeat(200)}  ` }) } }
  await talosLavora({
    cartella: c, task: { consegna: 'lavora' }, modello: 'x', chiave: 'y', strumentiEstesi: ['delega_sottotask', 'list_children'],
    listChildrenFn: async () => ({ testo: '' }), agentiDelegaFn: async () => ['talos', 'chatgpt:gpt-5.5'],
    fetchDiRete: async () => {
      const message = n++ === 0 ? { role: 'assistant', content: null, tool_calls: [chiamata] } : { role: 'assistant', content: 'fatto' }
      return { ok: true, status: 200, text: async () => '', json: async () => ({ choices: [{ message }], usage: { prompt_tokens: 10, completion_tokens: 5 } }) }
    },
    onDelega: async (task, _dove, opzioni) => { deleghe.push({ task, opzioni }); return { esito: 'avviato', riassunto: `started: ${task}` } },
  })
  assert.equal(deleghe.length, 2, 'the spaces around the name do not count toward the 200')
  assert.ok(deleghe.every((d) => d.opzioni.gruppo === 'g'.repeat(200)), JSON.stringify(deleghe.map((d) => d.opzioni.gruppo?.length)))
})
