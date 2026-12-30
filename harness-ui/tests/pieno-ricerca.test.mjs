/*
 * Owner decision 20/12/2026 (DECISIONE-OWNER-2026-12-20-PERMESSI-ACCESSO-COMPLETO, group 3): in Full access a deep research asked for in
 * the chat starts at once; the notice carries the question, the estimated price (or that it is not known) and «Stop». It supersedes, for
 * Full access only, D4 (02/11/2026) and decisions 57 and 144. Everywhere else the card with the cost stays.
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { talosLavora } from '../src/kernel/talosHarness.mjs'
import { createSessionRegistry } from '../src/session-registry.mjs'
import { toolCallResult } from '../src/agui-events.mjs'
import { rimuoviCartellaDiProva } from './aiuto/rimuovi-cartella-di-prova.mjs'

async function ricerca(t, { porta = true, argomenti = { question: 'Come fanno gli altri?', depth: 'quick' }, idChiamata = 'c1', ok = true, ...extra } = {}) {
  const cartella = mkdtempSync(join(tmpdir(), 'talos-pieno-ric-'))
  t.after(() => rimuoviCartellaDiProva(cartella))
  let n = 0
  const carte = []; const avviate = []; const eventi = []
  const avvia = async (a) => { avviate.push(a); return ok ? { ok: true, esito: 'Started.', id: 'ric-1' } : { ok: false, esito: 'No.' } }
  if (porta !== null) avvia.senzaCartaFn = () => porta
  const r = await talosLavora({ cartella, task: { consegna: 'x' }, modello: 'f', chiave: 'k', livelloAccesso: 'accesso-pieno', strumentiEstesi: ['research_start'],
    fetchDiRete: async () => {
      const message = n++ === 0 ? { role: 'assistant', content: null, tool_calls: [{ id: idChiamata, type: 'function', function: { name: 'research_start', arguments: JSON.stringify(argomenti) } }] } : { role: 'assistant', content: 'ok' }
      return { ok: true, status: 200, text: async () => '', json: async () => ({ choices: [{ message }], usage: { prompt_tokens: 1, completion_tokens: 1 } }) }
    },
    onGiro: (e) => { if (e.tipo === 'tool-esito') eventi.push(e) },
    chiediApprovazioneFn: async (azione) => { carte.push(azione); return false }, onRicercaAvvia: avvia, ...extra })
  return { carte, avviate, evento: eventi[0], esito: r.messaggiFinali.find((m) => m.tool_call_id === idChiamata)?.content ?? '' }
}

test('PR-01 Full access: it starts without a card, and the event carries question, work and that the price is not known', async (t) => {
  const { carte, avviate, evento, esito } = await ricerca(t)
  assert.deepEqual(carte, [])
  assert.deepEqual(avviate, [{ question: 'Come fanno gli altri?', depth: 'quick' }])
  assert.match(esito, /^Started\. Full access: done without asking the person\. The person sees a notice with the question, the cost and a Stop button\./u)
  const { ricerca: r } = evento.senzaCarta
  assert.equal(r.id, 'ric-1'); assert.equal(r.domanda, 'Come fanno gli altri?')
  assert.equal(r.fraseChiave, 'server.approval.research.quick'); assert.equal(r.prezzoNoto, false)
  assert.equal(typeof r.fraseParams.minuti, 'number')
})

test('PR-02 a known price reaches the notice', async (t) => {
  const { evento } = await ricerca(t, { prezzoDelModelloFn: async () => ({ in: 1, out: 2 }) })
  assert.equal(evento.senzaCarta.ricerca.prezzoNoto, true, JSON.stringify(evento.senzaCarta))
  assert.match(evento.senzaCarta.ricerca.fraseChiave, /Priced$/u)
  assert.ok(evento.senzaCarta.ricerca.fraseParams.dollari)
})

test('PR-03 THE OTHER WAY: another level, the registry that says no or says nothing, «ask»: the card, and a no starts nothing', async (t) => {
  for (const [perche, opzioni] of [['on request', { livelloAccesso: 'su-richiesta' }], ['workspace write', { livelloAccesso: 'scrittura-progetto' }], ['no level', { livelloAccesso: undefined, permessiPerAttrezzo: { research_start: 'sempre' } }],
    ['chain or device', { porta: false }], ['silent host', { porta: null }], ['a truthy that is not true', { porta: 'yes' }],
    ['ask', { permessiPerAttrezzo: { research_start: 'chiedi' } }]]) {
    const r = await ricerca(t, opzioni)
    assert.equal(r.carte.length, 1, perche)
    assert.deepEqual(r.avviate, [], perche)
    assert.equal(r.evento.senzaCarta, undefined, perche)
  }
})

test('PR-04 denied, nobody in front, or without a question: refused as before, nothing starts', async (t) => {
  for (const opzioni of [{ permessiPerAttrezzo: { research_start: 'nega' } }, { nessunoDavanti: true }, { agentRole: 'child' }, { argomenti: { question: ' ' } }]) {
    const r = await ricerca(t, opzioni)
    assert.deepEqual([r.carte, r.avviate], [[], []], JSON.stringify(opzioni))
    assert.match(r.esito, /^REFUSED/u)
  }
})

test('PR-05 a research that did not start has no notice', async (t) => {
  const r = await ricerca(t, { ok: false })
  assert.equal(r.evento.senzaCarta, undefined)
  assert.equal(r.esito, 'No.')
})

test('PR-06 the event to the window: only the known fields travel; without them it is byte for byte the one of before', () => {
  const base = { messageId: 'm', toolCallId: 'c', content: 'x' }
  const buona = { id: 'ric-1', domanda: 'q', fraseChiave: 'server.approval.research.quick', fraseParams: { pagine: 10, altro: {} }, prezzoNoto: false, chiave: 'SEGRETO' }
  assert.deepEqual(toolCallResult({ ...base, unasked: { ricerca: buona } }).unasked, { oltre: [], minacce: [], research: { id: 'ric-1', question: 'q', costKey: 'server.approval.research.quick', costParams: { pagine: 10 }, priced: false } })
  const { timestamp: _a, ...senza } = toolCallResult({ ...base, unasked: { ricerca: { id: '../x', domanda: 'q' } } })
  const { timestamp: _b, ...prima } = toolCallResult(base)
  assert.deepEqual(senza, prima)
})

async function porta(t, { permessi = 'Full access', fidata = true, dispositivo = false, rami = false } = {}) {
  const giri = []
  const registro = createSessionRegistry({ modello: 'm', chiave: 'k', cartellaEsisteFn: () => true, fiduciaDellaCartellaFn: () => fidata,
    preparaEsecuzioneFn: (id) => ({ cartella: tmpdir(), comandoProva: null, task: { id, consegna: 'x' } }),
    avviaSessioneFn: (input) => { giri.push(input); input.onEvento({ type: 'RunStarted', threadId: 't', runId: 'r' }); return new Promise((ok) => { input.finisci = () => { input.onEvento({ type: 'RunFinished', threadId: 't', runId: 'r' }); ok({ ok: true }) } }) } })
  t.after(async () => { for (const g of giri) g.finisci(); await registro.chiudi?.() })
  const { sessionId } = registro.avvia('task', { permessiScelto: permessi, modalitaOperativaScelta: 'normale', dispositivoDelGiro: null })
  if (dispositivo) await registro.reindirizza(sessionId, 'from the tablet', { dispositivoDelGiro: 'abcd1234efgh5678' })
  return giri[0].onRicercaAvvia.senzaCartaFn()
}
test('PR-07 registry: only the whole chain in Full access, in a trusted folder, for a turn born on this computer', async (t) => {
  assert.equal(await porta(t), true)
  assert.equal(await porta(t, { permessi: 'On request' }), false)
  assert.equal(await porta(t, { fidata: false }), false)
  assert.equal(await porta(t, { dispositivo: true }), false)
})

test('PR-08 a research refused before it starts does not use up one of the three', async (t) => {
  for (const [opzioni, attese] of [[{ argomenti: { question: '' } }, 0], [{ chiediApprovazioneFn: undefined }, 0], [{}, 1]]) {
    let contate = 0
    const onRicercaAvvia = Object.assign(async () => ({ ok: true, esito: 'Started.', id: 'ric-1' }), { senzaCartaFn: () => { contate += 1; return true } })
    await ricerca(t, { onRicercaAvvia, ...opzioni })
    assert.equal(contate, attese, JSON.stringify(opzioni))
  }
})
