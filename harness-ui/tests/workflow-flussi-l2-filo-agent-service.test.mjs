/*
 * G1 flows L2, card 029 round 4 (18/12/2026, judge 12:59, point 1, BLOCKER of the live test): the whole wire
 * registry → agent-service (avviaSessione, the REAL one) → kernel (talosLavora, the REAL one) with a fake network.
 * The live test measured 0 offers of workflow_run on a server with TALOS_FLUSSI_DEL_PROGRAMMA=1, because
 * agent-service.mjs forwarded onWorkflowFn but never onFlussoFn, and the registry never named the two flow tools.
 *   ON  (the server passes flussiDelProgramma, as server.mjs does with the switch at 1): workflow_run and workflow_guide are
 *       offered, the call reaches the host, the card asks, «yes» starts the program and the model reads the run id.
 *   OFF (flussiDelProgramma null, the default): identical to before, neither tool offered and a forced call is refused.
 * Fake environment only: fake APPDATA, keyring in memory, no key, no real model.
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const APPDATA_FINTO = mkdtempSync(join(tmpdir(), 'talos-fl2-filo-appdata-'))
process.env.APPDATA = APPDATA_FINTO
process.env.LOCALAPPDATA = APPDATA_FINTO
process.env.TALOS_HARNESS_UI_KEYRING = 'memoria'
process.env.TALOS_CREDENTIAL_STORE = 'memory'

const { createSessionRegistry } = await import('../src/session-registry.mjs')
const { attendiScritture } = await import('../src/session-store.mjs')
const { avviaSessione } = await import('../src/agent-service.mjs')
const { talosLavora } = await import('../src/kernel/talosHarness.mjs')
const { rimuoviCartellaDiProva } = await import('./aiuto/rimuovi-cartella-di-prova.mjs')

test.after(() => rimuoviCartellaDiProva(APPDATA_FINTO))

const CON_TEMPO = { timeout: 60_000 }
const FLUSSI = ['workflow_run', 'workflow_guide']
const PROGRAMMA = "export const meta = { name: 'tre', description: 'tre letture', maxAgents: 3 }\nawait parallel([() => agent('a'), () => agent('b')])"
const pausa = (ms = 20) => new Promise((r) => setTimeout(r, ms))
const finoA = async (prova, volte = 1500) => { for (let i = 0; i < volte && !prova(); i++) await pausa(); return prova() }

// the stream shape of tests/aiuto/fornitore-finto-registra.mjs (what agent-service really reads); a non-stream call (title) gets a text
const enc = new TextEncoder()
const flusso = (fotogrammi) => new Response(new ReadableStream({ start(ctl) {
  for (const x of fotogrammi) ctl.enqueue(enc.encode(`data: ${JSON.stringify(x)}\n\n`))
  ctl.enqueue(enc.encode('data: [DONE]\n\n'))
  ctl.close()
} }), { status: 200, headers: { 'Content-Type': 'text/event-stream' } })
const USO = { prompt_tokens: 10, completion_tokens: 5, total_tokens: 15 }

function rete() {
  const chiamate = []
  return {
    chiamate,
    fetch: async (_url, opzioni) => {
      const corpo = JSON.parse(typeof opzioni?.body === 'string' ? opzioni.body : '{}')
      if (corpo.stream !== true) return Response.json({ id: 'f', choices: [{ index: 0, message: { role: 'assistant', content: 'Titolo' }, finish_reason: 'stop' }], usage: USO })
      chiamate.push(corpo)
      if (chiamate.length === 1) {
        return flusso([{ choices: [{ index: 0, delta: { tool_calls: [{ index: 0, id: 'call_fl', type: 'function', function: { name: 'workflow_run', arguments: JSON.stringify({ programma: PROGRAMMA, nome: 'Tre letture' }) } }] } }] },
          { choices: [{ index: 0, delta: {}, finish_reason: 'tool_calls' }], usage: USO }])
      }
      return flusso([{ choices: [{ index: 0, delta: { content: 'Fatto.' } }] }, { choices: [{ index: 0, delta: {}, finish_reason: 'stop' }], usage: USO }])
    },
  }
}

async function scena(t, { acceso }) {
  const cartellaStore = mkdtempSync(join(tmpdir(), 'talos-fl2-filo-store-'))
  const progetto = mkdtempSync(join(tmpdir(), 'talos-fl2-filo-progetto-'))
  const workflowDataRoot = mkdtempSync(join(tmpdir(), 'talos-fl2-filo-dati-'))
  const r = rete()
  const corse = []
  const finiti = []
  const registry = createSessionRegistry({
    cartellaStore,
    avviaSessioneFn: async (input) => { const esito = await avviaSessione({ ...input, talosLavoraFn: (o) => talosLavora({ ...o, fetchDiRete: r.fetch }) }); finiti.push(esito); return esito },
    preparaEsecuzioneFn: () => ({ cartella: progetto, comandoProva: 'npm test', task: { id: 'task', consegna: 'lancia tre letture in parallelo' } }),
    modello: 'm', chiave: 'k', cartellaEsisteFn: () => true,
    flussiDelProgramma: acceso ? { workflowDataRoot, eseguiProgrammaFn: (argomenti) => { corse.push(argomenti); return new Promise(() => {}) } } : null,
  })
  t.after(async () => {
    await registry.chiudi?.()
    try { await attendiScritture({ cartellaStore }) } catch { /* cleanup anyway */ }
    for (const c of [cartellaStore, progetto, workflowDataRoot]) rimuoviCartellaDiProva(c)
  })
  const { sessionId } = registry.avvia('task', { permessiScelto: 'Workspace write', modalitaOperativaScelta: 'normale' })
  return { registry, sessionId, rete: r, corse, finiti }
}

const nomi = (corpo) => (corpo?.tools ?? []).map((a) => a.function?.name ?? a.name)
const esitoDelTool = (corpo) => corpo?.messages?.find((m) => m.role === 'tool' && m.tool_call_id === 'call_fl')?.content ?? ''

test('FL2-FILO-01 — switch ON: through agent-service the root is offered workflow_run, the call is accepted and the run starts', CON_TEMPO, async (t) => {
  const s = await scena(t, { acceso: true })
  assert.ok(await finoA(() => s.rete.chiamate.length >= 1), 'the model was never called')
  const offerti = nomi(s.rete.chiamate[0])
  for (const n of FLUSSI) assert.ok(offerti.includes(n), `${n} offered: ${offerti.filter((x) => x.startsWith('workflow')).join(',')}`)
  let carta = null
  await finoA(() => { const d = s.registry.domandaInAttesa(s.sessionId); carta = d?.requestId && d.azione?.tipo === 'workflow_run' ? d : null; return carta || s.rete.chiamate.length >= 2 })
  assert.ok(carta, `the card of workflow_run never arrived; tool result: ${esitoDelTool(s.rete.chiamate[1]).slice(0, 300)}`)
  const esito = await s.registry.rispondiApprovazione(s.sessionId, carta.requestId, true)
  assert.equal(esito?.code, undefined, JSON.stringify(esito))
  assert.ok(await finoA(() => s.rete.chiamate.length >= 2), 'the model never heard the result')
  const risultato = esitoDelTool(s.rete.chiamate[1])
  assert.doesNotMatch(risultato, /REFUSED/, risultato)
  assert.match(risultato, /"runId":"[^"]+"/, risultato)
  assert.equal(s.corse.length, 1, 'the program host ran the program once')
})

test('FL2-FILO-02 — switch OFF: identical to before, neither tool offered and a forced call is refused', CON_TEMPO, async (t) => {
  const s = await scena(t, { acceso: false })
  assert.ok(await finoA(() => s.rete.chiamate.length >= 2), `the turn never ended: ${s.rete.chiamate.length} calls, ${JSON.stringify(s.finiti).slice(0, 400)}`)
  const offerti = nomi(s.rete.chiamate[0])
  for (const n of FLUSSI) assert.equal(offerti.includes(n), false, `${n} not offered`)
  assert.match(esitoDelTool(s.rete.chiamate[1]), /REFUSED\. workflow_run requires the root agent with a workflow program host/)
  assert.equal(s.corse.length, 0)
})
