/**
 * EV-1 lot F3 (judge, 14/12/2026, live test `vivo-ev1`): a real model's first `creations propose` was refused with
 * «FONTE_NON_VALIDA: richiesta.sessionId is not this chat», because the tool asked the model for `richiesta.sessionId` and
 * `richiesta.messageId`, which it cannot know. Now the server fills the source from the turn: this chat, and the run id of the turn
 * (RunStarted.runId). R4 rejects model-supplied source fields, including turns of the same chat. A creation-born turn still proposes nothing.
 * The path is the real one: registry → kernel (`talosLavora`, eseguiChiamata) → the registry's host wrapper → `creaAttrezzoCreazioni`.
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { talosLavora } from '../src/kernel/talosHarness.mjs'
import { STRUMENTI_ESTESI_PREDEFINITI, createSessionRegistry } from '../src/session-registry.mjs'
import { creaServizioCreazioni } from '../src/evoluzione/servizio.mjs'
import { creaAttrezzoCreazioni, FONTE_NON_VALIDA } from '../src/evoluzione/attrezzo.mjs'
import { rimuoviCartellaDiProva } from './aiuto/rimuovi-cartella-di-prova.mjs'

const ORIGINE = Object.freeze({ tipo: 'creazione', id: 'crz_abcdef12', versione: 2 })
const SORGENTE = 'root = Pagina("Note", [m])\nm = Metriche("m1", "Stato", [{nome: "Richieste", valore: 3}, {nome: "Errori", valore: 0}])'
const PROPOSTA = Object.freeze({ action: 'propose', intento: 'a page of numbers' })
const chiama = (id, argomenti) => ({ id, type: 'function', function: { name: 'creations', arguments: JSON.stringify({ call: argomenti }) } })
const passo = () => new Promise((r) => setTimeout(r, 20))

function cartella(t, prefisso) {
  const c = mkdtempSync(join(tmpdir(), prefisso))
  t.after(() => rimuoviCartellaDiProva(c))
  return c
}

/** The registry runs the real kernel with a scripted model: each turn takes the next script of tool calls. */
function banco(t) {
  const servizio = creaServizioCreazioni({ cartellaDati: cartella(t, 'talos-ev1f3-dati-') })
  const attrezzo = creaAttrezzoCreazioni({ servizio })
  const lavoro = cartella(t, 'talos-ev1f3-lavoro-')
  const copioni = []
  const giri = []
  const esiti = new Map()
  const registro = createSessionRegistry({
    cartellaStore: cartella(t, 'talos-ev1f3-reg-'), guardaWorkspaceFn: () => () => {}, modello: 'm', chiave: 'k', cartellaEsisteFn: () => true,
    preparaEsecuzioneFn: () => ({ cartella: lavoro, comandoProva: null, task: { id: 'task', consegna: 'c' } }),
    ospiteCreazioniFn: (argomenti, contesto) => attrezzo(argomenti, contesto),
    avviaSessioneFn: async (input) => {
      const runId = `r${giri.length + 1}`
      giri.push(input)
      const risposte = copioni.shift() ?? []
      let n = 0
      input.onEvento({ type: 'RunStarted', threadId: 't', runId, input: input.task })
      const r = await talosLavora({
        cartella: lavoro, task: { consegna: 'creazioni' }, modello: 'x', chiave: 'y', strumentiEstesi: [...STRUMENTI_ESTESI_PREDEFINITI],
        onCreazioniFn: input.onCreazioniFn, ...(input.origineDelGiro ? { origineDelGiro: input.origineDelGiro } : {}),
        fetchDiRete: async () => {
          const prossima = risposte[n++]
          const message = prossima ? { role: 'assistant', content: null, tool_calls: [prossima] } : { role: 'assistant', content: 'fatto' }
          return { ok: true, status: 200, text: async () => '', json: async () => ({ choices: [{ message }], usage: { prompt_tokens: 10, completion_tokens: 5 } }) }
        },
        chiediApprovazioneFn: async () => true,
      })
      for (const m of r.messaggiFinali ?? []) if (m.tool_call_id) esiti.set(m.tool_call_id, String(m.content ?? ''))
      input.onEvento({ type: 'RunFinished', threadId: 't', runId, outcome: { type: 'success' } })
      return { ok: true, esito: { comeFinita: 'concluso', messaggiFinali: [{ role: 'user', content: 'c' }, { role: 'assistant', content: 'fatto' }] } }
    },
  })
  t.after(() => registro.chiudi?.())
  /** Opens a chat (or resumes it) with one scripted turn and waits for its end. */
  const turno = async (risposte, sessionId = null) => {
    copioni.push(risposte)
    const n = giri.length
    let id = sessionId
    if (!id) ({ sessionId: id } = registro.avvia('task', { permessiScelto: 'Full access', modalitaOperativaScelta: 'normale' }))
    else for (let i = 0; i < 100 && registro.resume(id, 'crea una pagina')?.code === 'SESSION_NOT_READY'; i += 1) await passo()
    for (let i = 0; i < 200 && (giri.length === n || !esiti.has(risposte.at(-1)?.id ?? '')); i += 1) await passo()
    await passo()
    return id
  }
  /** Freezes the draft with a card that says no, and reads the source the version keeps. */
  const fonteDi = async (testo, sessionId) => {
    const id = /crz_[0-9A-Za-z]+/u.exec(testo)?.[0]
    assert.ok(id, testo)
    const contesto = { sessionId, livelloAccesso: 'accesso-pieno' }
    await attrezzo({ action: 'write', id, source: SORGENTE }, contesto)
    const inviata = await attrezzo({ action: 'submit', id }, { ...contesto, chiediApprovazione: async () => false })
    assert.equal(inviata.ok, true, inviata.testo)
    await servizio.svuota() // the card runs in the background: its real end, quota.sqlite closed
    return (await servizio.magazzino.leggiVersione(id, 1)).manifesto.richiesta
  }
  return { registro, giri, esiti, copioni, turno, fonteDi }
}

test('EV1F3-01 a real model\'s propose with no richiesta is accepted: the server fills this chat and the turn\'s run id', async (t) => {
  const b = banco(t)
  const sessionId = await b.turno([chiama('p1', PROPOSTA)])
  const p = JSON.parse(b.esiti.get('p1'))
  assert.match(p.id, /^crz_/u)
  assert.equal(p.next, 'write')
  assert.ok(p.starter)
  assert.deepEqual(await b.fonteDi(b.esiti.get('p1'), sessionId), { sessionId, messageId: 'r1' })
  // Even an earlier turn in this chat is not model-selectable.
  await b.turno([chiama('p2', { ...PROPOSTA, richiesta: { sessionId, messageId: 'r1' } }), chiama('p3', PROPOSTA)], sessionId)
  assert.equal(JSON.parse(b.esiti.get('p2')).errors[0].code, FONTE_NON_VALIDA)
  assert.deepEqual(await b.fonteDi(b.esiti.get('p3'), sessionId), { sessionId, messageId: 'r2' })
})

test('EV1F3-02 the source is always this chat: a sessionId of another chat, or a messageId that is no turn of this chat, is refused', async (t) => {
  const b = banco(t)
  const a = await b.turno([chiama('a1', PROPOSTA)]) // chat A, turn r1
  const altra = await b.turno([chiama('b1', { ...PROPOSTA, richiesta: { sessionId: a } })]) // chat B, turn r2
  assert.notEqual(a, altra)
  await b.turno([
    chiama('b2', { ...PROPOSTA, richiesta: { messageId: 'r1' } }), // A's turn, from chat B
    chiama('b3', { ...PROPOSTA, richiesta: { sessionId: altra, messageId: 'r1' } }),
    chiama('b4', { ...PROPOSTA, richiesta: { messageId: 'm-inventato' } }),
    chiama('b5', { ...PROPOSTA, richiesta: { sessionId: '' } }),
    chiama('b6', { ...PROPOSTA, richiesta: { messageId: 'r2' } }), // B's own earlier turn
  ], altra)
  for (const id of ['b1', 'b2', 'b3', 'b4', 'b5', 'b6']) {
    const r = JSON.parse(b.esiti.get(id))
    assert.equal(r.ok, false, id)
    assert.equal(r.errors[0].code, FONTE_NON_VALIDA)
  }
})

test('EV1F3-03 a creation-born turn proposes nothing: the kernel gate of lot F is unchanged, and the host sees the turn is a creation\'s', async (t) => {
  const b = banco(t)
  const sessionId = await b.turno([chiama('a1', PROPOSTA)])
  b.copioni.push([chiama('c1', PROPOSTA)])
  for (let i = 0; i < 50 && b.registro.riprendiDaCreazione(sessionId, 'crea una pagina', ORIGINE)?.code === 'SESSION_NOT_READY'; i += 1) await passo()
  for (let i = 0; i < 200 && !b.esiti.has('c1'); i += 1) await passo()
  assert.deepEqual(b.giri.at(-1).origineDelGiro, ORIGINE)
  assert.match(b.esiti.get('c1'), /^REFUSED\. This turn was started by a message from a creation/u)
  // past the kernel, the source filled from a creation turn is a creation's: FONTE_NON_VALIDA, as in lot F
  const diretto = await b.giri.at(-1).onCreazioniFn({ ...PROPOSTA }, { toolCallId: 'x1' })
  assert.equal(diretto.ok, false)
  assert.match(diretto.testo, new RegExp(`${FONTE_NON_VALIDA}: that message was sent by a creation`, 'u'))
})

test('EV1-POLICY-01 registry', async (t) => {
  const b = banco(t)
  const sessionId = await b.turno([chiama('p1', PROPOSTA)])
  const id = /crz_\w+/u.exec(b.esiti.get('p1'))[0]
  assert.ok(sessionId)
  const r = await b.giri[0].onCreazioniFn({ action: 'write', id, source: SORGENTE }, { livelloAccesso: 'lettura' })
  assert.match(r.testo, /REFUSED. POLITICA_CREAZIONI/u)
})
