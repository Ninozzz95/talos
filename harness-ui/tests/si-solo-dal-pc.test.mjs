/*
 * Owner decision 20/12/2026 (DECISIONE-OWNER-2026-12-20-PERMESSI-ACCESSO-COMPLETO): at EVERY access level the yes to four cards counts only
 * from the computer: the pairing QR, remote control on, opening a folder for a device, unblocking one the person blocked. A device still
 * says no, and still answers every other card.
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, realpathSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { talosLavora, ATTREZZI_TELEFONI, CARTA_SEMPRE } from '../src/kernel/talosHarness.mjs'
import { createSessionRegistry } from '../src/session-registry.mjs'
import { createHttpApp } from '../src/http-app.mjs'
import { creaChiamataInterna } from '../src/remoto/chiamata-interna.mjs'
import { creaCartelleDeiDispositivi } from '../src/remoto/cartelle-dispositivi.mjs'
import rifiuti from '../frontend/src/i18n/testi/errori-rifiuti.js'
import server from '../frontend/src/i18n/testi/server.js'
import { rimuoviCartellaDiProva } from './aiuto/rimuovi-cartella-di-prova.mjs'

const ID = 'abcd1234efgh5678'
const QUATTRO = ['remote_phone_pair', 'remote_control', 'remote_phone_folder_allow', 'remote_phone_folder_unblock']
const LIVELLI = ['Read only', 'On request', 'Workspace write', 'Full access']
const DEVICE = { tipo: 'dispositivo', dispositivoId: ID }
const pausa = () => new Promise((ok) => setTimeout(ok, 5))

function banco(t, { permessi = 'On request', acceso = false } = {}) {
  const radice = realpathSync.native(mkdtempSync(join(tmpdir(), 'talos-solopc-')))
  const crea = (...p) => { const d = join(radice, ...p); mkdirSync(d, { recursive: true }); return d }
  const progetto = crea('progetto')
  const cartelle = creaCartelleDeiDispositivi({ fileConsensi: join(radice, 'dati', 'consensi.json'), fileSegreto: join(radice, 'dati', 'segreto'), sessionRegistry: { cartellePiuUsate: () => [] }, cartelleEscluse: [join(radice, 'dati')] })
  const s = { acceso }
  const remoto = {
    cartelle,
    stato: async () => ({ disponibile: true, acceso: s.acceso, sceltaFatta: true, relay: { modo: 'n0' }, telefoni: [{ id: ID, nome: 'Pixel', inLinea: false, revocatoAlle: null }] }),
    imposta: async (x) => { s.acceso = x.acceso },
  }
  const giri = []; const eventi = []
  const registro = createSessionRegistry({
    avviaSessioneFn: (input) => { giri.push(input); input.onEvento({ type: 'RunStarted', threadId: 't', runId: 'r1' }); return new Promise((ok) => { input.finisci = () => { input.onEvento({ type: 'RunFinished', threadId: 't', runId: 'r1', outcome: { type: 'success' }, result: {} }); ok({ ok: true, esito: { detto: 'ok', comeFinita: 'concluso', messaggiFinali: [{ role: 'user', content: 'c' }, { role: 'assistant', content: 'ok' }] } }) } }) },
    modello: 'm', chiave: 'k', cartellaEsisteFn: () => true, fiduciaDellaCartellaFn: () => true,
    preparaEsecuzioneFn: (id) => ({ cartella: progetto, comandoProva: null, task: { id, consegna: 'c' } }),
    remotoFn: () => remoto,
  })
  const { sessionId } = registro.avvia('task', { permessiScelto: permessi, modalitaOperativaScelta: 'normale', dispositivoDelGiro: null })
  const via = registro.iscriviti(sessionId, (e) => eventi.push(e), 0, { capacita: 'chiamata-dal-testo,talos.seguiti' })
  t.after(async () => { for (const g of giri) g.finisci(); via?.(); await registro.chiudi?.(); await rimuoviCartellaDiProva(radice) })
  const app = createHttpApp({ senzaGettone: 'prove', staticHandler: async () => null, sessionRegistry: registro, listaTaskDisponibili: () => [] })
  const chiama = creaChiamataInterna({ httpApp: app, porta: 1 })
  const b = { registro, sessionId, eventi, cartelle, crea, s, input: giri[0] }
  b.rotta = (metodo, percorso, corpo, daDispositivo) => chiama({ metodo, percorso: `/api/v1/sessions/${sessionId}/${percorso}`, ...(corpo ? { corpo } : {}), ...(daDispositivo ? { origineRemota: { dispositivoId: ID } } : {}) })
  b.rispondi = (corpo, daDispositivo = true) => b.rotta('POST', 'approve', corpo, daDispositivo)
  b.domanda = () => registro.domandaInAttesa(sessionId, { capacita: 'chiamata-dal-testo' })
  b.carta = async (azione) => {
    const c = { esito: undefined }; const prima = b.domanda()?.requestId
    c.promessa = b.input.chiediApprovazioneFn({ toolCallId: 'call-1', ...azione }).then((e) => { c.esito = e; return e })
    const arrivata = () => { const id = b.domanda()?.requestId; return id !== prima ? id : undefined }
    for (const fine = Date.now() + 10_000; Date.now() < fine && c.esito === undefined && !arrivata();) await pausa() // until the NEW card is there
    c.requestId = arrivata()
    return c
  }
  return b
}
/** The card of each tool as its real host writes it, with the mark the kernel adds. */
async function azioni(b) {
  const dentro = b.crea('lavori', 'uno')
  await b.cartelle.consentiInAnticipo(ID, join(dentro, '..')); await b.cartelle.consentiInAnticipo(ID, dentro)
  await b.cartelle.revoca(ID, (await b.cartelle.consensiDi(ID)).find((x) => x.nome === 'uno').cartellaId)
  const uno = (await b.cartelle.consensiDi(ID)).find((x) => x.bloccata)
  const argomenti = { remote_phone_pair: {}, remote_control: { on: true }, remote_phone_folder_allow: { phone: 'abcd1234', path: b.crea('altra') }, remote_phone_folder_unblock: { phone: 'abcd1234', folder: uno.cartellaId } }
  const tutte = {}
  for (const nome of QUATTRO) {
    const r = await b.input.onTelefoniFn(nome, argomenti[nome], { fase: 'anteprima', toolCallId: `p-${nome}` })
    assert.equal(r.azione?.tipo, nome, JSON.stringify(r)); tutte[nome] = { ...r.azione, [CARTA_SEMPRE]: true }
  }
  return tutte
}
const rifiutata = (e) => e.code === 'APPROVAL_ANSWER_FORBIDDEN' && e.stato === 403

test('SP-01 at every level a yes from a device is refused and the card stays; the device\'s no closes it; the yes from the computer opens it', async (t) => {
  for (const permessi of LIVELLI) {
    const b = banco(t, { permessi }); const tutte = await azioni(b)
    for (const nome of QUATTRO) {
      const c = await b.carta(tutte[nome]); const dove = `${permessi} ${nome}`
      await assert.rejects(b.rispondi({ requestId: c.requestId, approvato: true }), rifiutata, dove); await pausa()
      assert.equal(c.esito, undefined, `${dove}: nobody answered`)
      assert.equal(b.domanda()?.requestId, c.requestId, `${dove}: the card is still there`)
      await b.rispondi({ requestId: c.requestId, approvato: false })
      const no = await c.promessa
      assert.notEqual(no?.approvato ?? no, true, `${dove}: the no of the device counts`)
      assert.equal(b.domanda(), null)
      const d = await b.carta(tutte[nome])
      await b.rispondi({ requestId: d.requestId, approvato: true }, false)
      const si = await d.promessa
      assert.equal(si?.approvato ?? si, true, `${dove}: the yes of the computer counts`)
    }
  }
})

test('SP-02 no scope and no declared session turns the device\'s yes into one, and nothing is remembered for the next card', async (t) => {
  const b = banco(t); const tutte = await azioni(b)
  for (const nome of QUATTRO) {
    const c = await b.carta(tutte[nome])
    for (const altro of [{ ambito: 'volta' }, { ambito: 'strumento' }, { ambito: 'risposta' }, { ambito: 'cartella' }, { ambito: 'percorso' }, { ambito: 'comando' }, { ambito: 'flusso' }, { rispostoDa: b.sessionId }]) {
      await assert.rejects(b.rispondi({ requestId: c.requestId, approvato: true, ...altro }), rifiutata, `${nome} ${JSON.stringify(altro)}`)
    }
    await pausa(); assert.equal(c.esito, undefined, nome)
    await b.rispondi({ requestId: c.requestId, approvato: false }); await c.promessa
    const d = await b.carta(tutte[nome])
    assert.equal(d.esito, undefined, `${nome}: it asks again`); assert.ok(d.requestId)
    await b.rispondi({ requestId: d.requestId, approvato: false }); await d.promessa
  }
})

test('SP-03 what the device is shown: the card, the sentence that the yes is given on the computer, in both languages; no approval without opening it', async (t) => {
  const b = banco(t); const tutte = await azioni(b)
  for (const nome of QUATTRO) {
    const c = await b.carta(tutte[nome])
    const { dati } = await b.rotta('GET', 'pending?capacita=chiamata-dal-testo', undefined, true)
    const evento = b.eventi.find((e) => e.type === 'ApprovalRequested' && e.requestId === c.requestId)
    for (const azione of [dati.pending.azione, JSON.parse(JSON.stringify(evento)).azione]) {
      assert.equal(azione.tipo, nome)
      assert.deepEqual(Object.keys(azione.siSoloSulPC).sort(), ['frase', 'fraseChiave'])
      const chiave = azione.siSoloSulPC.fraseChiave.replace(/^server\./u, '')
      assert.equal(server.en[chiave], azione.siSoloSulPC.frase); assert.match(server.it[chiave], /computer.*negare/u)
      assert.equal(azione.sempreNonBasta, true, 'the phones of before already hide «for this session» with this')
    }
    assert.equal(evento.approvabileFuori, undefined, nome) // left out of the event when false
    const errore = await b.rispondi({ requestId: c.requestId, approvato: true }).then(() => null, (e) => e)
    assert.match(`${errore.message} ${JSON.stringify(errore)}`, /on the computer/u, 'the old phone reads why')
    await b.rispondi({ requestId: c.requestId, approvato: false }); await c.promessa
  }
  const { erroreAvvio, reason } = await (async () => { const c = await b.carta(tutte.remote_phone_pair); return b.registro.rispondiApprovazione(b.sessionId, c.requestId, true, { confermatoDa: DEVICE }) })()
  const chiave = `APPROVAL_ANSWER_FORBIDDEN.${reason.replaceAll('-', '_')}`
  assert.equal(rifiuti.en[chiave], erroreAvvio); assert.match(rifiuti.it[chiave], /computer.*negare/u)
})

test('SP-04 THE OTHER WAY: every other card is answered from the device as before, turning remote control off and disconnecting a device too', async (t) => {
  const b = banco(t, { acceso: true })
  const spegni = (await b.input.onTelefoniFn('remote_control', { on: false }, { fase: 'anteprima', toolCallId: 'p-off' })).azione
  const scollega = (await b.input.onTelefoniFn('remote_phone_revoke', { phone: 'abcd1234' }, { fase: 'anteprima', toolCallId: 'p-rev' })).azione
  assert.equal(spegni.acceso, false); assert.equal(scollega.tipo, 'remote_phone_revoke')
  for (const azione of [{ ...spegni, [CARTA_SEMPRE]: true }, scollega, { tipo: 'shell', comando: 'npm test' }, { tipo: 'scrivi', percorso: 'a.txt' }, { tipo: 'research_start', question: 'q' }]) {
    const c = await b.carta(azione)
    assert.equal(b.domanda().azione.siSoloSulPC, undefined, azione.tipo)
    await b.rispondi({ requestId: c.requestId, approvato: true })
    const si = await c.promessa
    assert.equal(si?.approvato ?? si, true, azione.tipo)
  }
})

test('SP-05 a caller inside the process without an origin is the person at the computer\'s terminal; an origin nobody knows is not', async (t) => {
  const b = banco(t); const tutte = await azioni(b)
  for (const nome of QUATTRO) {
    const c = await b.carta(tutte[nome])
    for (const confermatoDa of [null, {}, 'finestra-pc', { tipo: 'altro' }, DEVICE]) {
      const r = b.registro.rispondiApprovazione(b.sessionId, c.requestId, true, { confermatoDa })
      assert.equal(r.code, 'APPROVAL_ANSWER_FORBIDDEN', `${nome} ${JSON.stringify(confermatoDa)}`)
    }
    assert.deepEqual(b.registro.rispondiApprovazione(b.sessionId, c.requestId, true), { ok: true }, nome)
    const si = await c.promessa; assert.equal(si?.approvato ?? si, true, nome)
  }
  /* a card that does not say whether it turns on or off is a card that turns on */
  const c = await b.carta({ tipo: 'remote_control', [CARTA_SEMPRE]: true })
  await assert.rejects(b.rispondi({ requestId: c.requestId, approvato: true }), rifiutata)
})

const flusso = (testo) => new Response(`data: ${JSON.stringify({ choices: [{ delta: { content: testo } }] })}\n\ndata: ${JSON.stringify({ choices: [{ delta: {}, finish_reason: 'stop' }] })}\n\ndata: [DONE]\n\n`)

/* Kernel and registry together: the device says yes to everything it can. `testo`: the call is written as text, so a first card asks for it (local model and an option that is off by default). */
async function lavora(t, b, nome, argomenti, { testo = false, livelloAccesso = 'su-richiesta', ...extra } = {}) {
  let n = 0; const viste = []; const rifiutate = []
  const scritta = `Apro la cartella.\n<tool_call>\n${JSON.stringify({ name: nome, arguments: argomenti })}\n</tool_call>`
  const giro = talosLavora({
    cartella: b.crea('progetto'), task: { consegna: 'lavora' }, modello: testo ? 'ollama:llama3' : 'x', chiave: 'y', promuoviDalTesto: testo, strumentiEstesi: [...ATTREZZI_TELEFONI], livelloAccesso,
    ...(testo ? { onDelta: () => {} } : {}),
    fetchDiRete: async () => {
      if (testo) return flusso(n++ > 0 ? 'fatto' : scritta)
      const message = n++ > 0 ? { role: 'assistant', content: 'fatto' }
        : { role: 'assistant', content: null, tool_calls: [{ id: 'a', type: 'function', function: { name: nome, arguments: JSON.stringify(argomenti) } }] }
      return { ok: true, status: 200, text: async () => '', json: async () => ({ choices: [{ message }], usage: { prompt_tokens: 10, completion_tokens: 5 } }) }
    },
    onTelefoniFn: b.input.onTelefoniFn, chiediApprovazioneFn: b.input.chiediApprovazioneFn, personaPresenteFn: () => true, ...extra,
  })
  let finito = false; giro.finally(() => { finito = true }).catch(() => {})
  for (const fine = Date.now() + 15_000; !finito && Date.now() < fine; await pausa()) {
    const d = b.domanda(); if (!d || viste.includes(d.requestId)) continue
    viste.push(d.requestId); viste[d.requestId] = d.azione.tipo
    await b.rispondi({ requestId: d.requestId, approvato: true }).catch(async (e) => { rifiutate.push(`${d.azione.tipo} ${e.code}`); await b.rispondi({ requestId: d.requestId, approvato: false }) })
  }
  await giro
  return { carte: viste.map((id) => viste[id]), rifiutate }
}

test('SP-06 kernel and registry: the device\'s yes to a call written as text does not cover the real card, nor does an «allow» rule; nothing opens', async (t) => {
  for (const [permessi, livelloAccesso] of [['On request', 'su-richiesta'], ['Full access', 'accesso-pieno']]) {
    const b = banco(t, { permessi }); const altra = b.crea('altra')
    await b.rotta('POST', 'settings', { permessi }, true) // the device steers this conversation
    const scritta = await lavora(t, b, 'remote_phone_folder_allow', { phone: 'abcd1234', path: altra }, { livelloAccesso, testo: true })
    assert.deepEqual(scritta.carte, ['chiamata-dal-testo', 'remote_phone_folder_allow'], permessi)
    assert.deepEqual(scritta.rifiutate, ['remote_phone_folder_allow APPROVAL_ANSWER_FORBIDDEN'])
    const regola = await lavora(t, b, 'remote_phone_folder_allow', { phone: 'abcd1234', path: altra }, { livelloAccesso, permessiPerAttrezzo: { remote_phone_folder_allow: 'consenti' } })
    assert.deepEqual(regola.rifiutate, ['remote_phone_folder_allow APPROVAL_ANSWER_FORBIDDEN'], permessi)
    assert.equal(await b.cartelle.consentita(ID, altra), false, 'nothing was opened')
  }
})
