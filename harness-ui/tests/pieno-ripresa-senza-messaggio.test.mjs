/*
 * Whose a turn is when it starts again WITHOUT a message («continue», an answer or a plan after a restart, «Send now», a sub-agent started
 * again): the device that asks for it, with its blocked folders and its cards. The computer that does the same changes nothing: the turn
 * stays whose it was, and who only uses the computer has no card and no blocked folder more than before.
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, realpathSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createSessionRegistry } from '../src/session-registry.mjs'
import { createHttpApp } from '../src/http-app.mjs'
import { talosLavora } from '../src/kernel/talosHarness.mjs'
import { creaChiamataInterna } from '../src/remoto/chiamata-interna.mjs'
import { creaCartelleDeiDispositivi } from '../src/remoto/cartelle-dispositivi.mjs'
import { rimuoviCartellaDiProvaAttesa } from './aiuto/rimuovi-cartella-di-prova.mjs'

const ID = 'abcd1234efgh5678'
const ALTRO = 'zzzz9999zzzz9999'
const PC = null
const STORIA = [{ role: 'system', content: 's' }, { role: 'user', content: 'x' }]
const chiamata = (name) => ({ role: 'assistant', content: null, tool_calls: [{ id: 'c1', type: 'function', function: { name, arguments: '{}' } }] })
const DOMANDE = [{ id: 'q', question: 'Which way?', why: 'It decides the file.', options: [{ label: 'A', description: 'one', recommended: true }, { label: 'B', description: 'two' }] }]
const attendi = async (volte = 20) => { for (let i = 0; i < volte; i += 1) await new Promise((ok) => setTimeout(ok, 5)) }

function banco(t, { modalita = 'normale' } = {}) {
  const radice = realpathSync.native(mkdtempSync(join(tmpdir(), 'talos-ripresa-')))
  const [store, progetto, segreta] = ['store', 'progetto', 'segreta'].map((n) => { const d = join(radice, n); mkdirSync(d); return d })
  writeFileSync(join(segreta, 'nota.txt'), 'CONTENUTO-PRIVATO')
  const remoto = {
    cartelle: creaCartelleDeiDispositivi({ fileConsensi: join(radice, 'dati', 'consensi.json'), fileSegreto: join(radice, 'dati', 'segreto'), sessionRegistry: { cartellePiuUsate: () => [] }, cartelleEscluse: [join(radice, 'dati')] }),
    imposta: async () => {},
    stato: async () => ({ disponibile: true, acceso: true, sceltaFatta: true, relay: { modo: 'n0' }, telefoni: [{ id: ID, nome: 'Pixel', inLinea: false, revocatoAlle: null }] }),
  }
  const b = { giri: [], progetto, segreta, registro: null, sessionId: null }
  const registri = []
  const nuovo = () => {
    b.registro = createSessionRegistry({
      modello: 'm', chiave: 'k', cartellaStore: store, cartellaEsisteFn: () => true, fiduciaDellaCartellaFn: () => true, guardaWorkspaceFn: () => () => {},
      bloccateDelDispositivoFn: async (id) => (id === ID ? [segreta] : []), remotoFn: () => remoto,
      preparaEsecuzioneFn: (id) => ({ cartella: progetto, comandoProva: null, task: { id, consegna: 'x' } }),
      preparaEsecuzioneLiberaFn: (_c, { cartellaLibera, consegna }) => ({ cartella: cartellaLibera, comandoProva: null, task: { consegna, consegnaCorta: consegna } }),
      avviaSessioneFn: (input) => {
        b.giri.push(input); const n = b.giri.length
        input.onEvento({ type: 'RunStarted', threadId: 't', runId: `r${n}` })
        return new Promise((ok) => {
          const storia = [...(input.messaggiIniziali ?? STORIA), { role: 'assistant', content: 'ok' }]
          input.finisci = () => { input.onEvento({ type: 'RunFinished', threadId: 't', runId: `r${n}`, outcome: { type: 'success' }, result: {} }); ok({ ok: true, esito: { detto: 'ok', comeFinita: 'concluso', messaggiFinali: storia } }) }
          input.chiudi = (code) => { input.onEvento({ type: 'RunError', threadId: 't', runId: `r${n}`, code, message: code }); ok({ ok: false, esito: { detto: code, comeFinita: code === 'fermato' ? 'fermato' : 'errore', messaggiFinali: storia }, erroreInterno: code, codiceErrore: code }) }
        })
      },
    })
    registri.push(b.registro)
    const app = createHttpApp({ senzaGettone: 'prove', staticHandler: async () => null, sessionRegistry: b.registro, listaTaskDisponibili: () => [] })
    const chiama = creaChiamataInterna({ httpApp: app, porta: 1 })
    b.http = (percorso, corpo, chi = PC, id = b.sessionId) => chiama({ metodo: 'POST', percorso: `/api/v1/sessions/${id}/${percorso}`, corpo, ...(chi === PC ? {} : { origineRemota: chi === '' ? {} : { dispositivoId: chi } }) })
      .then((v) => { b.risposta = v; return 'ok' }, (e) => `${e.code} ${e.message}`)
  }
  b.ultimo = () => b.giri.at(-1)
  b.chiudi = async (code) => { b.ultimo().chiudi(code); await b.registro.attendiAssestamento?.(b.sessionId); await attendi() }
  b.finisci = async () => { b.ultimo().finisci(); await b.registro.attendiAssestamento?.(b.sessionId); await attendi() }
  /** The process dies: nobody closes the turn, another registry reads the same folder. */
  b.muore = async () => { await attendi(); nuovo(); await b.registro.ripristina() }
  b.libero = () => b.ultimo().onRicercaAvvia.senzaCartaFn()
  b.bloccate = async (g = b.ultimo()) => [g.percorsiBloccatiFn.attiva(), await g.percorsiBloccatiFn()]
  /** A `leggi` of the private file by the real kernel, with the gate the registry gave to that turn. */
  b.legge = async () => {
    let n = 0
    const r = await talosLavora({ cartella: progetto, task: { consegna: 'x' }, modello: 'f', chiave: 'k', livelloAccesso: 'accesso-pieno', percorsiBloccatiFn: b.ultimo().percorsiBloccatiFn,
      fetchDiRete: async () => {
        const message = n++ === 0 ? { role: 'assistant', content: null, tool_calls: [{ id: 'l1', type: 'function', function: { name: 'leggi', arguments: JSON.stringify({ percorso: join(segreta, 'nota.txt') }) } }] } : { role: 'assistant', content: 'ok' }
        return { ok: true, status: 200, text: async () => '', json: async () => ({ choices: [{ message }], usage: { prompt_tokens: 1, completion_tokens: 1 } }) }
      } })
    return r.messaggiFinali.find((m) => m.tool_call_id === 'l1')?.content ?? ''
  }
  b.telefoni = async () => {
    const esiti = {}
    const dentro = join(radice, 'lavori', 'uno'); mkdirSync(dentro, { recursive: true })
    for (const d of [join(radice, 'lavori'), dentro]) await remoto.cartelle.consentiInAnticipo(ID, d)
    const { cartellaId } = (await remoto.cartelle.consensiDi(ID)).find((x) => x.nome === 'uno')
    await remoto.cartelle.revoca(ID, cartellaId)
    for (const [nome, argomenti] of [['remote_phone_pair', {}], ['remote_control', { on: false }], ['remote_phone_folder_allow', { phone: 'abcd1234', path: progetto }], ['remote_phone_folder_unblock', { phone: 'abcd1234', folder: cartellaId }]]) {
      esiti[nome] = await b.ultimo().onTelefoniFn(nome, argomenti, { fase: 'anteprima', toolCallId: 'c' })
    }
    return esiti
  }
  t.after(async () => { for (const g of b.giri) g.finisci(); for (const r of registri) await r.chiudi?.({ attesaMassimaMs: 500 }); await rimuoviCartellaDiProvaAttesa(radice) })
  nuovo()
  b.sessionId = b.registro.avvia('task', { permessiScelto: 'Full access', modalitaOperativaScelta: modalita, dispositivoDelGiro: PC }).sessionId
  return b
}

const DEL_TELEFONO = (b) => [true, [b.segreta]]
const DEL_PC = [false, []]
/* every way a conversation is left with something to continue, and what the window sends then */
const FERME = {
  stopped: [(b) => b.chiudi('fermato'), {}],
  'provider error': [(b) => b.chiudi('PROVIDER_HTTP_ERROR'), {}],
  'network back': [(b) => b.chiudi('PROVIDER_HTTP_ERROR'), { ripresaDopo: 'rete-tornata' }],
  'access renewed': [(b) => b.chiudi('PROVIDER_HTTP_ERROR'), { ripresaDopo: 'accesso-rifatto' }],
  'restart in the middle of a turn': [async (b) => { await b.finisci(); assert.equal(await b.http('resume', { messaggio: 'go' }), 'ok'); await b.muore() }, {}],
}

test('RM-01 a phone that continues without a message a turn of the computer: its blocked folder is refused, research and the four actions keep their card', async (t) => {
  for (const [come, [ferma, corpo]] of Object.entries(FERME)) {
    const b = banco(t)
    await ferma(b); const prima = b.giri.length
    assert.equal(await b.http('resume', corpo, ID), 'ok', come)
    assert.equal(b.giri.length, prima + 1, come)
    assert.equal(b.libero(), false, come)
    const p = await b.telefoni()
    for (const [nome, esito] of Object.entries(p)) assert.equal(esito.senzaCartaInPieno, undefined, `${come} ${nome}`)
    assert.equal(p.remote_phone_pair.carta, true, come)
    assert.match(p.remote_phone_folder_unblock.messaggio, /not from a device's turn/u, come)
    assert.doesNotMatch(await b.legge(), /CONTENUTO-PRIVATO/u, come)
    assert.deepEqual(await b.bloccate(), DEL_TELEFONO(b), come)
  }
})

test('RM-02 THE OTHER WAY: who only uses the computer continues as before, no card more and no blocked folder', async (t) => {
  for (const [come, [ferma, corpo]] of Object.entries(FERME)) {
    const b = banco(t)
    await ferma(b)
    assert.equal(await b.http('resume', corpo), 'ok', come)
    assert.deepEqual(await b.bloccate(), DEL_PC, come)
    assert.match(await b.legge(), /CONTENUTO-PRIVATO/u, come)
    assert.equal(b.libero(), true, come)
    const p = await b.telefoni()
    for (const nome of ['remote_phone_pair', 'remote_control', 'remote_phone_folder_allow']) assert.equal(p[nome].senzaCartaInPieno, true, `${come} ${nome} ${JSON.stringify(p[nome])}`)
    assert.equal(p.remote_phone_folder_unblock.carta, true, `${come}: the computer can unblock, always with its card`)
  }
})

test('RM-03 the computer that continues a phone\'s turn without a message takes nothing away; its message does', async (t) => {
  const b = banco(t)
  await b.finisci(); assert.equal(await b.http('resume', { messaggio: 'go' }, ID), 'ok'); await b.chiudi('fermato')
  assert.equal(await b.http('resume', {}), 'ok')
  assert.deepEqual(await b.bloccate(), DEL_TELEFONO(b)); assert.equal(b.libero(), false)
  await b.chiudi('fermato'); assert.equal(await b.http('resume', { messaggio: 'go' }), 'ok')
  assert.deepEqual(await b.bloccate(), DEL_PC); assert.equal(b.libero(), true)
})

test('RM-04 a device without an id is a device: it marks the conversation and never frees the turn of another one', async (t) => {
  for (const corpo of [{}, { messaggio: 'go' }]) {
    const b = banco(t)
    await b.chiudi('fermato'); assert.equal(await b.http('resume', corpo, ''), 'ok'); assert.equal(b.libero(), false)
    await b.chiudi('fermato'); assert.equal(await b.http('resume', { messaggio: 'go' }, ID), 'ok'); await b.chiudi('fermato')
    assert.equal(await b.http('resume', corpo, ''), 'ok')
    assert.deepEqual(await b.bloccate(), DEL_TELEFONO(b), JSON.stringify(corpo)); assert.equal(b.libero(), false)
  }
})

test('RM-05 the registry alone, without the mark the route sets: a device without an id still marks the conversation', async (t) => {
  const b = banco(t)
  await b.chiudi('fermato'); b.registro.resume(b.sessionId, null, [], { dispositivoDelGiro: '' })
  assert.equal(b.giri.length, 2); assert.equal(b.libero(), false)
})

test('RM-06 a refused continue changes nothing: a turn that ended well has nothing to resume', async (t) => {
  const b = banco(t)
  await b.finisci()
  assert.match(await b.http('resume', {}, ID), /^SESSION_NOT_READY/u); assert.equal(b.giri.length, 1)
  assert.equal(await b.http('resume', { messaggio: 'go' }), 'ok'); assert.deepEqual(await b.bloccate(), DEL_PC)
})

test('RM-07 the answer to a question after a restart: the turn is of the device that answers; the computer adds nothing', async (t) => {
  for (const chi of [ID, ALTRO, PC]) {
    const b = banco(t)
    void b.ultimo().chiediDomandaFn(DOMANDE, { toolCallId: 'c1', messaggi: [...STORIA, chiamata('ask_user_question')] })
    const { requestId } = b.registro.esporta(b.sessionId).eventi.find((e) => e.type === 'UserQuestionRequested')
    await b.muore()
    assert.equal(await b.http('question', { requestId, status: 'answered', answers: { q: 'A' } }, chi), 'ok')
    assert.equal(b.giri.length, 2)
    assert.deepEqual(await b.bloccate(), chi === ID ? DEL_TELEFONO(b) : [chi === ALTRO, []], `${chi}`); assert.equal(b.libero(), chi === PC)
  }
})

test('RM-08 the decision on a plan after a restart: the same', async (t) => {
  for (const chi of [ID, PC]) {
    const b = banco(t, { modalita: 'piano' })
    void b.ultimo().presentaPianoFn({ plan: '# Plan\n\n1. Do it.', toolCallId: 'c1', messaggi: [...STORIA, chiamata('exit_plan_mode')] })
    const { requestId, hash } = b.registro.esporta(b.sessionId).eventi.find((e) => e.name === 'talos.plan').value
    await b.muore()
    assert.equal(await b.http('plan-decision', { requestId, hash, decisione: 'continua-a-pianificare', feedback: 'More tests.' }, chi), 'ok')
    assert.equal(b.giri.length, 2)
    assert.deepEqual(await b.bloccate(), chi === PC ? DEL_PC : DEL_TELEFONO(b), `${chi}`)
  }
})

test('RM-09 «Send now» from a phone on a message queued on the computer: the phone\'s turn, stopped or running; from the computer it stays as it was', async (t) => {
  for (const fermo of [true, false]) for (const chi of [ID, PC]) {
    const b = banco(t)
    assert.equal(await b.http('queue', { messaggio: 'later' }), 'ok')
    const id = /"id":"([^"]+)"/u.exec(JSON.stringify(b.risposta))?.[1]
    assert.ok(id, JSON.stringify(b.risposta))
    if (fermo) await b.chiudi('fermato')
    const prima = b.giri.length
    assert.equal(await b.http('queue/invia', { id }, chi), 'ok')
    if (!fermo) await b.chiudi('fermato')
    assert.equal(b.giri.length, prima + 1, `${fermo} ${chi}`)
    assert.deepEqual(await b.bloccate(), chi === PC ? DEL_PC : DEL_TELEFONO(b), `${fermo} ${chi}`)
  }
})

test('RM-10 a sub-agent of the computer started again from a phone is the phone\'s; from the computer it stays as it was', async (t) => {
  for (const chi of [ID, PC]) {
    const b = banco(t)
    const { childId } = await b.ultimo().onDelega('read it', undefined, { modalita: 'lettura' })
    assert.equal(b.giri.length, 2); b.ultimo().chiudi('PROVIDER_REQUEST_ERROR'); await attendi()
    assert.equal(await b.http('delegation/retry', undefined, chi, childId), 'ok')
    assert.equal(b.giri.length, 3)
    assert.deepEqual(await b.bloccate(), chi === PC ? DEL_PC : DEL_TELEFONO(b), `${chi}`)
  }
})
