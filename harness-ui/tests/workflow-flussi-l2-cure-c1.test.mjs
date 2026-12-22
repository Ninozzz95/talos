/*
 * G1 flows, lot L2, cures C1 of the judge's RED re-read (17/12/2026, C:/T/cu-sb/rev-l2/REVISIONE.md points 1, 3, 4, 9):
 *   1. workflow_run (and workflow_guide with it) stays OFF by default: the server builds the program host only when
 *      TALOS_FLUSSI_DEL_PROGRAMMA=1, so without it no session gets onFlussoFn (and the kernel then offers neither tool);
 *   3. until the client sends ambito:'flusso', the workflow_run card carries sempreNonBasta (no «For this session» button);
 *      the server side of the flow scope stays;
 *   4a. the «always» key binds the arguments too (sha256 of their stable JSON): other arguments bring the card back;
 *   4b. at most one program run going per root: a second start is refused with WORKFLOW_RUN_ALREADY_RUNNING, without
 *       card and without running the program; after the first ends, or the person's Stop, it can start again;
 *   9. the failure reason cut at 600 characters never splits a surrogate pair.
 * Fake environment only: a controllable runtime, no model, a fake program runner.
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createSessionRegistry } from '../src/session-registry.mjs'
import { attendiScritture } from '../src/session-store.mjs'
import { CARTA_SEMPRE } from '../src/kernel/talosHarness.mjs'
import { chiaveSempreFlusso, sempreCopreFlusso, CAMPO_FLUSSI_SEMPRE } from '../src/workflow/flussi-sempre.mjs'
import { rimuoviCartellaDiProva } from './aiuto/rimuovi-cartella-di-prova.mjs'

const CON_TEMPO = { timeout: 30_000 }
const IMPRONTA = 'd'.repeat(64)
const STIMA = { fasi: ['uno'], agentiMin: 1, agentiMax: 1, costoStimato: { minUsd: 0.05, maxUsd: 0.1 } }
const pausa = (ms = 30) => new Promise((r) => setTimeout(r, ms))
const finoA = async (prova, volte = 300) => { for (let i = 0; i < volte && !prova(); i++) await pausa(10); return prova() }
const QUI = dirname(fileURLToPath(import.meta.url))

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

async function scena(t, { extra = {} } = {}) {
  const cartellaStore = mkdtempSync(join(tmpdir(), 'talos-flussi-l2-c1-'))
  const workflowDataRoot = mkdtempSync(join(tmpdir(), 'talos-flussi-l2-c1-dati-'))
  const runtime = runtimeControllabile()
  const corse = []
  const flussiDelProgramma = {
    workflowDataRoot,
    eseguiProgrammaFn: (argomenti) => {
      let resolve, reject
      const promise = new Promise((ok, ko) => { resolve = ok; reject = ko })
      corse.push({ argomenti, resolve, reject })
      return promise
    },
  }
  const registry = createSessionRegistry({ cartellaStore, avviaSessioneFn: runtime.avviaSessioneFn,
    preparaEsecuzioneFn: () => ({ cartella: '/tmp/x', comandoProva: 'npm test', task: { id: 'task', consegna: 'delega' } }),
    modello: 'm', chiave: 'k', cartellaEsisteFn: () => true, coordinazione: true, flussiDelProgramma, ...extra })
  t.after(async () => {
    await registry.chiudi?.()
    try { await attendiScritture({ cartellaStore }) } catch { /* cleanup anyway */ }
    rimuoviCartellaDiProva(cartellaStore)
    rimuoviCartellaDiProva(workflowDataRoot)
  })
  const { sessionId } = registry.avvia('task', { permessiScelto: 'Workspace write', modalitaOperativaScelta: 'normale' })
  assert.ok(await finoA(() => runtime.runs[0]), 'the session never started')
  return { registry, runtime, sessionId, input: runtime.runs[0].input, corse }
}

const avvio = (extra = {}) => ({ fase: 'avvio', programma: 'export const meta = { name: "x", description: "x", maxAgents: 1 }',
  argomenti: null, nome: 'C1 lot', toolCallId: 'c1', impronta: IMPRONTA, stima: STIMA, carta: 'persona', ...extra })
const anteprima = () => ({ fase: 'anteprima', programma: 'x', toolCallId: 'c9' })
const esitiInCoda = (registry, sessionId) => (registry.statoCoda(sessionId)?.voci ?? []).filter((m) => m.origine === 'workflow')

test('FL2-C1-01 — the server builds the program host only behind TALOS_FLUSSI_DEL_PROGRAMMA=1 (off by default)', () => {
  const sorgente = readFileSync(join(QUI, '..', 'server.mjs'), 'utf8')
  assert.match(sorgente, /const flussiDelProgrammaAcceso = process\.env\.TALOS_FLUSSI_DEL_PROGRAMMA === '1'/u)
  assert.match(sorgente, /flussiDelProgramma: workflowStore && flussiDelProgrammaAcceso \? \{/u)
  assert.doesNotMatch(sorgente, /flussiDelProgramma: workflowStore \? \{/u)
})

test('FL2-C1-02 — switch off (no host) ⇒ the root gets no onFlussoFn; switch on ⇒ it does', CON_TEMPO, async (t) => {
  const { input: spento } = await scena(t, { extra: { flussiDelProgramma: null } })
  assert.equal(spento.onFlussoFn, undefined)
  const { input: acceso } = await scena(t)
  assert.equal(typeof acceso.onFlussoFn, 'function')
})

test('FL2-C1-03 — the workflow_run card hides «For this session» until the client sends ambito flusso; the server scope stays', CON_TEMPO, async (t) => {
  const { input, registry, sessionId } = await scena(t)
  const parti = { impronta: IMPRONTA, cartella: '/tmp/x', agentiMax: 1, maxUsd: 0.1, argomenti: null }
  const chiave = chiaveSempreFlusso(parti)
  const risposta = Promise.resolve(input.chiediApprovazioneFn({ tipo: 'workflow_run', toolCallId: 'c1', ...STIMA, impronta: IMPRONTA,
    sempreFlusso: chiave, [CARTA_SEMPRE]: true }))
  let carta = null
  for (let i = 0; i < 200 && !carta; i++) { carta = registry.domandaInAttesa(sessionId)?.requestId ? registry.domandaInAttesa(sessionId) : null; if (!carta) await pausa(10) }
  assert.ok(carta, 'the card never arrived')
  assert.equal(carta.azione?.sempreNonBasta, true)
  const esito = await registry.rispondiApprovazione(sessionId, carta.requestId, true, { ambito: 'flusso' })
  assert.equal(esito?.code, undefined, JSON.stringify(esito))
  assert.equal(await risposta, true)
  const consensi = registry.leggiSessioneContesto?.(sessionId)?.consensiSessione ?? input.consensiSessione
  assert.deepEqual(consensi?.[CAMPO_FLUSSI_SEMPRE], [chiave])
})

test('FL2-C1-04 — the «always» key binds the arguments: same arguments (any key order) covered, others bring the card back', () => {
  const base = { impronta: IMPRONTA, cartella: '/tmp/x', agentiMax: 2, maxUsd: 0.1 }
  const chiave = chiaveSempreFlusso({ ...base, argomenti: { a: 1, b: [1, 2] } })
  assert.equal(typeof chiave, 'string')
  const consensi = { [CAMPO_FLUSSI_SEMPRE]: [chiave] }
  assert.equal(sempreCopreFlusso(consensi, { ...base, argomenti: { b: [1, 2], a: 1 } }), true)
  assert.equal(sempreCopreFlusso(consensi, { ...base, argomenti: { a: 2, b: [1, 2] } }), false)
  assert.equal(sempreCopreFlusso(consensi, { ...base, argomenti: null }), false)
  assert.equal(sempreCopreFlusso(consensi, base), false)
  // a key written without arguments covers only a run without arguments
  const senza = { [CAMPO_FLUSSI_SEMPRE]: [chiaveSempreFlusso(base)] }
  assert.equal(sempreCopreFlusso(senza, { ...base, argomenti: null }), true)
  assert.equal(sempreCopreFlusso(senza, { ...base, argomenti: { a: 1 } }), false)
  // arguments that JSON cannot hold give no key, never a key that covers everything
  assert.equal(chiaveSempreFlusso({ ...base, argomenti: { n: 10n } }), null)
})

test('FL2-C1-05 — one program run per root: the second is refused with a code, no program runs; after the end it can start', CON_TEMPO, async (t) => {
  const { input, corse } = await scena(t)
  assert.equal((await input.onFlussoFn(avvio())).ok, true)
  const prova = await input.onFlussoFn(anteprima())
  assert.equal(prova.ok, false)
  assert.equal(prova.codice, 'WORKFLOW_RUN_ALREADY_RUNNING')
  assert.match(prova.messaggio, /WORKFLOW_RUN_ALREADY_RUNNING/u)
  assert.match(prova.messaggio, /one program run/iu)
  const doppio = await input.onFlussoFn(avvio({ toolCallId: 'c2' }))
  assert.equal(doppio.ok, false)
  assert.equal(doppio.codice, 'WORKFLOW_RUN_ALREADY_RUNNING')
  assert.equal(corse.length, 1, 'the second program must not run')
  corse[0].resolve({ outcome: 'ok', value: 'done' })
  await pausa(50)
  assert.equal((await input.onFlussoFn(anteprima())).ok, true)
  assert.equal((await input.onFlussoFn(avvio({ toolCallId: 'c3' }))).ok, true)
  assert.equal(corse.length, 2)
})

test('FL2-C1-06 — after the person\'s Stop of the root, a new program run can start', CON_TEMPO, async (t) => {
  const { input, registry, sessionId, corse } = await scena(t)
  assert.equal((await input.onFlussoFn(avvio())).ok, true)
  assert.equal((await input.onFlussoFn(anteprima())).ok, false)
  registry.ferma(sessionId)
  assert.equal(corse[0].argomenti.signal.aborted, true)
  assert.equal((await input.onFlussoFn(anteprima())).ok, true)
})

test('FL2-C1-07 — the failure reason cut at 600 characters keeps a surrogate pair whole', CON_TEMPO, async (t) => {
  const { input, registry, sessionId, corse } = await scena(t)
  assert.equal((await input.onFlussoFn(avvio())).ok, true)
  const messaggio = `${'a'.repeat(599)}\u{1F600}tail`
  corse[0].resolve({ outcome: 'error', error: { code: 'WORKFLOW_PROGRAM_THROWN', message: messaggio } })
  assert.ok(await finoA(() => esitiInCoda(registry, sessionId).length === 1), 'the failure never reached the root queue')
  const [uno] = esitiInCoda(registry, sessionId)
  assert.ok(uno.testo.includes(`${'a'.repeat(599)}\u{1F600}`), 'the emoji at the cut must stay whole')
  assert.doesNotMatch(uno.testo, /[\uD800-\uDBFF](?![\uDC00-\uDFFF])/u, 'no lone high surrogate')
  assert.doesNotMatch(uno.testo, /tail/u)
})
