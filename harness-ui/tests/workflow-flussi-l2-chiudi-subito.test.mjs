/**
 * G1 flows, the flow card (029, 18/12/2026): the server pieces the card needs.
 *   1. workflow_control `close_now` on a program run of this root that was stopped or cancelled closes its open children by
 *      force at once, on the SAME per-run timer of the grace (the timer is cleared and its work done now); idempotent; a run
 *      already closed changes nothing; a run that is not a program run of this root is refused (the cancel's ownership check).
 *   2. The snapshot of a program child carries, only in addition, `programma: { runId, tettoUsd, spesoUsd, superato }`.
 *   3. A child closed by force ends with its own code WORKFLOW_CHILD_FORCED_CLOSE (no longer the label of a plain failure).
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import * as registro from '../src/session-registry.mjs'
import { ATTREZZI_ESTESI_OPENAI } from '../src/kernel/talosHarness.mjs'
import { attendiScritture } from '../src/session-store.mjs'
import { rimuoviCartellaDiProva } from './aiuto/rimuovi-cartella-di-prova.mjs'
import { createServer } from 'node:http'
import { createHttpApp } from '../src/http-app.mjs'

const { createSessionRegistry } = registro
const CON_TEMPO = { timeout: 60_000 }
const IMPRONTA = 'c'.repeat(64)
const GRAZIA = 54_321 // a grace that never runs out inside a test: only close_now can close the child
const pausa = (ms = 30) => new Promise((r) => setTimeout(r, ms))
const finoA = async (prova, volte = 300) => { for (let i = 0; i < volte && !prova(); i++) await pausa(10); return prova() }
const META = "export const meta = { name: 'cs', description: 'close-now probe', maxAgents: 5 }\n"
const FINE_BUONA = { ok: true, esito: { detto: 'child answer', comeFinita: 'naturale' } }
let sequenza = 0
const spesa = (usd) => ({ type: 'CUSTOM', name: 'consumo-fornitore', _sequenza: ++sequenza,
  value: { costoDichiarato: usd, usage: { prompt_tokens: 10, completion_tokens: 5, cost: usd } } })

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

/** Records the setTimeout handles armed with the grace, and which of them clearTimeout cleared. */
function spiaDeiTimer(t, ritardo) {
  const originaleSet = globalThis.setTimeout
  const originaleClear = globalThis.clearTimeout
  const armati = []
  const cancellati = new Set()
  globalThis.setTimeout = function (fn, ms, ...resto) {
    const handle = originaleSet.call(this, fn, ms, ...resto)
    if (ms === ritardo) armati.push(handle)
    return handle
  }
  globalThis.clearTimeout = function (handle) { cancellati.add(handle); return originaleClear.call(this, handle) }
  t.after(() => { globalThis.setTimeout = originaleSet; globalThis.clearTimeout = originaleClear })
  return { armati, vivi: () => armati.filter((h) => !cancellati.has(h)).length }
}

async function scena(t) {
  const cartellaStore = mkdtempSync(join(tmpdir(), 'talos-flussi-cs-'))
  const workflowDataRoot = mkdtempSync(join(tmpdir(), 'talos-flussi-cs-dati-'))
  const runtime = runtimeControllabile()
  const corse = []
  const chiamateAlServer = []
  const workflowPerIlModelloFn = async (nome, argomenti) => { chiamateAlServer.push({ nome, argomenti }); return 'from the workflow runtime' }
  const registry = createSessionRegistry({ cartellaStore, avviaSessioneFn: runtime.avviaSessioneFn,
    preparaEsecuzioneFn: () => ({ cartella: '/tmp/x', comandoProva: 'npm test', task: { id: 'task', consegna: 'delega' } }),
    modello: 'm', chiave: 'k', cartellaEsisteFn: () => true, coordinazione: true, workflowPerIlModelloFn,
    flussiDelProgramma: { workflowDataRoot, attesaChiusuraFigliMs: GRAZIA,
      eseguiProgrammaFn: (argomenti) => { corse.push(argomenti); return new Promise(() => {}) } } })
  t.after(async () => {
    await registry.chiudi?.()
    try { await attendiScritture({ cartellaStore }) } catch { /* cleanup anyway */ }
    rimuoviCartellaDiProva(cartellaStore)
    rimuoviCartellaDiProva(workflowDataRoot)
  })
  const { sessionId } = registry.avvia('task', { permessiScelto: 'Workspace write', modalitaOperativaScelta: 'normale' })
  assert.ok(await finoA(() => runtime.runs[0]), 'the session never started')
  const annunci = []
  registry.iscriviti(sessionId, (e) => { if (e?.type === 'CUSTOM' && e.name === 'talos.agenti') annunci.push(e.value) })
  return { registry, sessionId, runtime, input: runtime.runs[0].input, corse, annunci, chiamateAlServer }
}

const avvio = () => ({ fase: 'avvio', programma: META + 'return 1', argomenti: null, nome: 'Close-now lot', toolCallId: 'cs1',
  impronta: IMPRONTA, stima: { fasi: ['uno'], agentiMin: 1, agentiMax: 2, costoStimato: { minUsd: 0.5, maxUsd: 1 } }, carta: 'persona' })
const idDelFiglio = (annunci, n) => [...new Set(annunci.filter((a) => a.reason === 'created').map((a) => a.childId))][n]
const finiDi = (annunci, childId) => annunci.filter((a) => a.childId === childId && a.reason === 'completed')
const segnali = (input) => Object.values(input).filter((v) => v instanceof AbortSignal)
const controllo = (input, runId, azione) => input.onWorkflowFn('workflow_control', { runId, azione }).then(String)

async function conFiglioBloccato(t) {
  const s = await scena(t)
  const avviato = await s.input.onFlussoFn(avvio())
  assert.equal(avviato.ok, true)
  const fine = s.corse[0].host.agent('stuck child', {}, {}).then(() => null, (errore) => errore)
  assert.ok(await finoA(() => s.runtime.runs[1]), 'the child never started')
  assert.ok(await finoA(() => idDelFiglio(s.annunci, 0)), 'the child was never announced')
  return { ...s, runId: avviato.runId, fine, childId: idDelFiglio(s.annunci, 0) }
}

test('FL2-CS-01 — close_now after a cancel closes the stuck child at once, on the run\'s own timer, with the forced-close code', CON_TEMPO, async (t) => {
  const spia = spiaDeiTimer(t, GRAZIA)
  const { input, runId, fine, childId, annunci, chiamateAlServer, runtime } = await conFiglioBloccato(t)
  assert.match(await controllo(input, runId, 'cancel'), /cancel accepted/)
  assert.equal(spia.armati.length, 1, 'the cancel arms the grace timer')
  const inizio = Date.now()
  const testo = await controllo(input, runId, 'close_now')
  assert.match(testo, /close_now accepted/, testo)
  assert.match(testo, /1 /, `the answer says how many agents it closed: ${testo}`)
  assert.equal(chiamateAlServer.length, 0, 'close_now on a program run never reaches the workflow runtime')
  assert.equal(spia.vivi(), 0, 'close_now clears the run\'s grace timer: it does the timer\'s work now')
  assert.equal(spia.armati.length, 1, 'close_now must not arm a second timer')
  assert.ok(await finoA(() => finiDi(annunci, childId).length === 1), 'the stuck child was not closed at once')
  assert.ok(Date.now() - inizio < 2_000, 'closed now, never after the grace')
  const riga = finiDi(annunci, childId)[0]
  assert.equal(riga.operation?.status, 'failed', 'the status stays failed for the clients that know only that')
  assert.equal(riga.operation?.code, 'WORKFLOW_CHILD_FORCED_CLOSE', 'the forced end has its own code')
  const errore = await fine
  assert.equal(errore?.code, 'WORKFLOW_CHILD_FORCED_CLOSE', `the program gets the forced-close code: ${errore?.code}`)
  assert.ok(segnali(runtime.runs[1].input).some((s) => s.aborted), 'the child\'s run was not aborted')
  // idempotent: a second close_now changes nothing
  const ancora = await controllo(input, runId, 'close_now')
  assert.match(ancora, /nothing/i, ancora)
  await pausa(50)
  assert.equal(finiDi(annunci, childId).length, 1, 'a second close_now must not end the child twice')
  const nuova = await input.onFlussoFn({ fase: 'anteprima', programma: META + 'return 1', toolCallId: 'cs-anteprima' })
  assert.equal(nuova.ok, true, `the root place stays taken after close_now: ${nuova.messaggio}`)
})

test('FL2-CS-02 — close_now on a run still going is refused: nothing is stopped and no timer is armed', CON_TEMPO, async (t) => {
  const spia = spiaDeiTimer(t, GRAZIA)
  const { input, runId, childId, annunci, runtime, corse } = await conFiglioBloccato(t)
  const testo = await controllo(input, runId, 'close_now')
  assert.match(testo, /still running/i, testo)
  assert.match(testo, /Nothing was changed/, testo)
  assert.equal(corse[0].signal.aborted, false, 'close_now must not stop a run that is going')
  assert.equal(spia.armati.length, 0)
  await pausa(50)
  assert.equal(finiDi(annunci, childId).length, 0)
  assert.ok(!segnali(runtime.runs[1].input).some((s) => s.aborted))
})

test('FL2-CS-03 — close_now on a run that is not a program run of this root is refused without reaching the runtime', CON_TEMPO, async (t) => {
  const { input, chiamateAlServer } = await scena(t)
  const testo = await controllo(input, 'run-of-someone-else', 'close_now')
  assert.match(testo, /not a program run of this conversation/i, testo)
  assert.match(testo, /Nothing was changed/, testo)
  assert.equal(chiamateAlServer.length, 0)
  // the cancel of a foreign run still goes to the workflow runtime, as before
  assert.equal(await controllo(input, 'run-of-someone-else', 'cancel'), 'from the workflow runtime')
})

test('FL2-CS-04 — close_now on a stopped run whose children already closed changes nothing', CON_TEMPO, async (t) => {
  const spia = spiaDeiTimer(t, GRAZIA)
  const { input, runId, fine, childId, annunci, runtime } = await conFiglioBloccato(t)
  await controllo(input, runId, 'cancel')
  runtime.runs[1].resolve(FINE_BUONA)
  await fine
  assert.ok(await finoA(() => spia.vivi() === 0), 'B1 clears the timer when the child closes')
  const prima = finiDi(annunci, childId).length
  const testo = await controllo(input, runId, 'close_now')
  assert.match(testo, /nothing/i, testo)
  await pausa(50)
  assert.equal(finiDi(annunci, childId).length, prima)
  assert.ok(!finiDi(annunci, childId).some((a) => a.operation?.code === 'WORKFLOW_CHILD_FORCED_CLOSE'))
})

test('FL2-CS-05 — the workflow_control tool offers close_now to the model, with what it does', () => {
  const attrezzo = ATTREZZI_ESTESI_OPENAI.find((a) => a.function.name === 'workflow_control')
  assert.ok(attrezzo)
  assert.deepEqual(attrezzo.function.parameters.properties.azione.enum, ['pause', 'resume', 'cancel', 'close_now'])
  assert.match(attrezzo.function.description, /close_now/)
  assert.match(attrezzo.function.description, /by force/)
})

test('FL2-CS-06 — a program child\'s snapshot carries programma {runId, tettoUsd, spesoUsd, superato}, only in addition', CON_TEMPO, async (t) => {
  const { input, runId, childId, annunci, runtime, registry, sessionId } = await conFiglioBloccato(t)
  await pausa(50)
  // the spend rides on the child's next announced step (a tool call), as every other field of the snapshot
  const passo = (n) => ({ type: 'ToolCallStart', toolCallId: `tc${n}`, toolCallName: 'read_file' })
  runtime.runs[1].input.onEvento(spesa(0.1))
  runtime.runs[1].input.onEvento(passo(1))
  const conProgramma = () => annunci.filter((a) => a.childId === childId && a.agent?.programma).at(-1)?.agent?.programma
  assert.ok(await finoA(() => conProgramma()?.spesoUsd > 0), `no announcement carries the program block: ${JSON.stringify(annunci.at(-1)?.agent?.programma)}`)
  const p = conProgramma()
  assert.deepEqual(Object.keys(p).sort(), ['agentiMax', 'avviataAlle', 'runId', 'spesoUsd', 'superato', 'tettoRunUsd', 'tettoUsd'])
  // card 029 round 4 (live 18/12, «0,00 $ di —»): the run's approved top, its most agents and its start, so the card shows cap and time
  assert.equal(p.tettoRunUsd, 1)
  assert.equal(p.agentiMax, 2)
  assert.ok(Number.isFinite(p.avviataAlle) && p.avviataAlle > 0, `start ${p.avviataAlle}`)
  assert.equal(p.runId, runId)
  assert.equal(p.tettoUsd, 0.5, 'the child\'s cap = the run\'s cap / its most agents (1 / 2)')
  assert.ok(Math.abs(p.spesoUsd - 0.1) < 1e-9, `spent ${p.spesoUsd}`)
  assert.equal(p.superato, false)
  // the list of children (the clients' snapshot) carries the same block
  const elenco = await registry.elencaFigli(sessionId)
  const figlio = elenco.figli.find((f) => f.sessionId === childId)
  assert.equal(figlio?.programma?.runId, runId)
  // over the cap: superato says why
  runtime.runs[1].input.onEvento(spesa(0.5))
  runtime.runs[1].input.onEvento(passo(2))
  assert.ok(await finoA(() => conProgramma()?.superato === 'spesa'), `superato: ${JSON.stringify(conProgramma())}`)
  void input
})

/* The person's door (two doors, always): the card's «Close now» posts to the run's close-now route, which does what the model's
   close_now does — same refusals, same timer, same code — guarded like every Workflow command by the window's origin. */
test('FL2-CS-07 — POST …/workflows/:runId/close-now: the person closes the stopped run\'s stuck child at once', CON_TEMPO, async (t) => {
  const spia = spiaDeiTimer(t, GRAZIA)
  const { registry, sessionId, input, runId, fine, childId, annunci } = await conFiglioBloccato(t)
  const server = createServer(createHttpApp({ senzaGettone: 'prove', staticHandler: async () => null, sessionRegistry: registry }))
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  t.after(() => new Promise((r) => server.close(r)))
  const porta = server.address().port
  const chiudi = (sessione, run, origine = `http://127.0.0.1:${porta}`) => fetch(
    `http://127.0.0.1:${porta}/api/v1/sessions/${encodeURIComponent(sessione)}/workflows/${encodeURIComponent(run)}/close-now`,
    { method: 'POST', headers: { 'content-type': 'application/json', origin: origine }, body: JSON.stringify({ commandId: 'c1' }) })
  const leggi = async (r) => ({ status: r.status, corpo: await r.json().catch(() => null) })
  const ancoraInCorso = await leggi(await chiudi(sessionId, runId))
  assert.equal(ancoraInCorso.status, 409, `a run still going is refused: ${JSON.stringify(ancoraInCorso)}`)
  assert.equal(ancoraInCorso.corpo?.error?.code, 'WORKFLOW_RUN_STATE_CONFLICT')
  assert.equal(finiDi(annunci, childId).length, 0)
  assert.match(await controllo(input, runId, 'cancel'), /cancel accepted/)
  assert.equal((await leggi(await chiudi(sessionId, runId, 'http://evil.example'))).status, 403, 'another window is refused')
  assert.equal(finiDi(annunci, childId).length, 0, 'a refused request closes nothing')
  const ok = await leggi(await chiudi(sessionId, runId))
  assert.equal(ok.status, 200, JSON.stringify(ok))
  assert.equal(ok.corpo?.data?.closed, 1)
  assert.equal(spia.vivi(), 0, 'the run\'s own grace timer is cleared')
  assert.ok(await finoA(() => finiDi(annunci, childId).length === 1), 'the stuck child was not closed at once')
  assert.equal(finiDi(annunci, childId)[0].operation?.code, 'WORKFLOW_CHILD_FORCED_CLOSE')
  assert.equal((await fine)?.code, 'WORKFLOW_CHILD_FORCED_CLOSE')
  const ancora = await leggi(await chiudi(sessionId, runId))
  assert.deepEqual([ancora.status, ancora.corpo?.data?.closed], [200, 0], 'idempotent: the second press closes nothing')
  assert.equal((await leggi(await chiudi(sessionId, 'run-of-someone-else'))).status, 404, 'a run that is not this root\'s program run')
  assert.equal((await leggi(await chiudi('no-such-session', runId))).status, 404)
})
