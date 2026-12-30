/*
 * Owner decision 20/12/2026 (DECISIONE-OWNER-2026-12-20-PERMESSI-ACCESSO-COMPLETO, group 4): in Full access, for a turn born on this
 * computer, the pairing QR, remote control on/off and opening a folder for a device no longer ask (unblocking one the person blocked still does). It supersedes, for Full
 * access only, the owner's 18/10 («always a card» for the QR) and 23/10 (remote control and folders). Every other level, a parent below
 * Full access, an untrusted folder and a turn born from a device keep the card.
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, realpathSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { join } from 'node:path'
import { talosLavora, ATTREZZI_TELEFONI } from '../src/kernel/talosHarness.mjs'
import { PREFISSO_CHIAMATA_EMULATA, esitoInPieno, ricercaInPieno } from '../src/kernel/accesso-pieno-senza-carta.mjs'
import { createSessionRegistry } from '../src/session-registry.mjs'
import { creaCartelleDeiDispositivi } from '../src/remoto/cartelle-dispositivi.mjs'
import { leggiAvvisoSenzaCarta } from '../frontend/src/components/senza-carta-pieno.js'
import { rimuoviCartellaDiProva } from './aiuto/rimuovi-cartella-di-prova.mjs'

const ID = 'abcd1234efgh5678'
const QUATTRO = ['remote_phone_pair', 'remote_control', 'remote_phone_folder_allow', 'remote_phone_folder_unblock']
const SENZA = QUATTRO.slice(0, 3) // the review of 20/12/2026: unblocking a folder the person blocked keeps its card
const chiama = (id, nome, argomenti) => ({ id, type: 'function', function: { name: nome, arguments: JSON.stringify(argomenti) } })

async function giro(t, chiamata, { ospite, risposta = false, ...extra }) {
  const c = mkdtempSync(join(tmpdir(), 'talos-pieno-k-'))
  t.after(() => rimuoviCartellaDiProva(c))
  let n = 0
  const domande = []; const fasi = []
  const r = await talosLavora({
    cartella: c, task: { consegna: 'lavora' }, modello: 'x', chiave: 'y', strumentiEstesi: [...ATTREZZI_TELEFONI],
    fetchDiRete: async () => {
      const message = n++ === 0 ? { role: 'assistant', content: null, tool_calls: [chiamata] } : { role: 'assistant', content: 'fatto' }
      return { ok: true, status: 200, text: async () => '', json: async () => ({ choices: [{ message }], usage: { prompt_tokens: 10, completion_tokens: 5 } }) }
    },
    onTelefoniFn: async (nome, argomenti, opzioni) => { fasi.push(opzioni.fase); return ospite(nome, argomenti, opzioni) },
    livelloAccesso: 'accesso-pieno',
    chiediApprovazioneFn: async (azione) => { domande.push(azione); return risposta },
    ...extra,
  })
  return { esito: r.messaggiFinali.find((m) => m.tool_call_id === chiamata.id)?.content ?? '', domande, fasi }
}

function banco(t, { acceso = true, sceltaFatta = true, modo = 'n0', fidata = true, permessi = 'Full access', finestra = true } = {}) {
  const radice = realpathSync.native(mkdtempSync(join(tmpdir(), 'talos-pieno-r-')))
  const iscritti = [] // a live subscriber keeps the folder watcher alive: gone before the folder is
  t.after(() => { for (const via of iscritti) via?.(); return rimuoviCartellaDiProva(radice) })
  const crea = (...p) => { const d = join(radice, ...p); mkdirSync(d, { recursive: true }); return d }
  const progetto = crea('progetto')
  const cartelle = creaCartelleDeiDispositivi({ fileConsensi: join(radice, 'dati', 'consensi.json'), fileSegreto: join(radice, 'dati', 'segreto'), sessionRegistry: { cartellePiuUsate: () => [] }, cartelleEscluse: [join(radice, 'dati')] })
  const s = { acceso, sceltaFatta, scritture: [] }
  const remoto = {
    cartelle,
    stato: async () => ({ disponibile: true, acceso: s.acceso, sceltaFatta: s.sceltaFatta, relay: s.sceltaFatta ? { modo, url: 'https://relay.example/?token=GETTONE' } : null, telefoni: [{ id: ID, nome: 'Pixel', inLinea: false, revocatoAlle: null }] }),
    imposta: async (x) => { s.scritture.push(x); s.acceso = x.acceso },
  }
  const giri = []
  const registro = createSessionRegistry({
    avviaSessioneFn: (input) => { giri.push(input); input.onEvento({ type: 'RunStarted', threadId: 't', runId: `r${giri.length}` }); return new Promise((ok) => { input.finisci = () => { input.onEvento({ type: 'RunFinished', threadId: 't', runId: `r${giri.indexOf(input) + 1}` }); ok({ ok: true }) } }) },
    modello: 'm', chiave: 'k', cartellaEsisteFn: () => true, fiduciaDellaCartellaFn: () => fidata,
    preparaEsecuzioneFn: (taskId) => ({ cartella: progetto, comandoProva: null, task: { id: taskId, consegna: 'c' } }),
    remotoFn: () => remoto,
  })
  t.after(async () => { for (const g of giri) g.finisci(); await registro.chiudi?.() })
  const { sessionId } = registro.avvia('task', { permessiScelto: permessi, modalitaOperativaScelta: 'normale', dispositivoDelGiro: null })
  if (finestra) iscritti.push(registro.iscriviti(sessionId, () => {}, 0, { capacita: 'chiamata-dal-testo,talos.seguiti' }))
  return { registro, sessionId, giri, cartelle, crea, progetto, s, ospite: () => giri.at(-1).onTelefoniFn }
}
async function bloccata(b) {
  const dentro = b.crea('lavori', 'uno')
  await b.cartelle.consentiInAnticipo(ID, join(dentro, '..')); await b.cartelle.consentiInAnticipo(ID, dentro)
  const c = (await b.cartelle.consensiDi(ID)).find((x) => x.nome === 'uno')
  await b.cartelle.revoca(ID, c.cartellaId)
  return (await b.cartelle.consensiDi(ID)).find((x) => x.bloccata)
}
async function chiamate(b) {
  const uno = await bloccata(b)
  return { remote_phone_pair: {}, remote_control: { on: !b.s.acceso }, remote_phone_folder_allow: { phone: 'abcd1234', path: b.crea('altra') }, remote_phone_folder_unblock: { phone: 'abcd1234', folder: uno.cartellaId } }
}

const CON_SEGNO = (nome, _a, { fase }) => (fase === 'anteprima' ? { ok: true, carta: true, senzaCartaInPieno: true, azione: { tipo: nome } } : { ok: true, testo: `${nome} done.` })
const SENZA_SEGNO = (nome, _a, { fase }) => (fase === 'anteprima' ? { ok: true, carta: true, azione: { tipo: nome } } : { ok: true, testo: `${nome} done.` })

test('PT-K-01 kernel: Full access and the host says the turn may, no card, and the result says nobody was asked', async (t) => {
  for (const nome of SENZA) {
    const r = await giro(t, chiama('a', nome, {}), { ospite: CON_SEGNO })
    assert.deepEqual(r.domande, [], nome)
    assert.deepEqual(r.fasi, ['anteprima', 'esegui'], nome)
    assert.equal(r.esito, `${nome} done. Full access: done without asking the person.`)
  }
})

test('PT-K-02 kernel, THE OTHER WAY: another level, a host that says nothing, «ask» set by the person, a call written as text: the card', async (t) => {
  for (const nome of QUATTRO) {
    for (const [perche, opzioni] of [
      ['on request', { ospite: CON_SEGNO, livelloAccesso: 'su-richiesta' }], ['workspace write', { ospite: CON_SEGNO, livelloAccesso: 'scrittura-progetto' }],
      ['no level', { ospite: CON_SEGNO, livelloAccesso: undefined }], ['host silent', { ospite: SENZA_SEGNO }],
      ['ask', { ospite: CON_SEGNO, permessiPerAttrezzo: { [nome]: 'chiedi' } }],
      ['a creation', { ospite: CON_SEGNO, origineDelGiro: { tipo: 'creazione', id: 'c' } }],
      ['only a true flag counts', { ospite: (n, a, o) => ({ ...CON_SEGNO(n, a, o), senzaCartaInPieno: 'yes' }) }],
    ]) {
      const r = await giro(t, chiama('a', nome, {}), opzioni)
      assert.deepEqual(r.fasi.filter((f) => f === 'esegui'), [], `${nome}: ${perche}`)
      if (perche !== 'a creation') assert.equal(r.domande.length, 1, `${nome}: ${perche}`)
      assert.doesNotMatch(r.esito, /Full access: done/u)
    }
    const nega = await giro(t, chiama('a', nome, {}), { ospite: CON_SEGNO, permessiPerAttrezzo: { [nome]: 'nega' } })
    if (SENZA.includes(nome)) assert.deepEqual([nega.fasi, nega.domande], [['anteprima'], []], `${nome}: deny`)
    assert.equal(nega.fasi.includes('esegui'), false, `${nome}: deny`)
    if (SENZA.includes(nome)) assert.match(nega.esito, /^REFUSED\. the person denied this tool/u)
  }
})

/* A creation is already stopped earlier in the kernel: this proves the decision itself, so the second barrier cannot fall unnoticed. */
test('PT-K-06 the decision itself, for the three tools and for research: a creation and an unapproved call written as text keep the card', () => {
  const emulata = `${PREFISSO_CHIAMATA_EMULATA}1`
  const anteprima = { ok: true, carta: true, senzaCartaInPieno: true }
  const decide = (extra) => {
    const giro = { livelloAccesso: 'accesso-pieno', giroCreazione: false, permessiPerAttrezzo: {}, id: 'a', approvateDalTesto: new Set(), ...extra }
    return [...SENZA.map((nome) => esitoInPieno(nome, anteprima, giro).senzaCarta), ricercaInPieno({ senzaCartaFn: () => true }, giro)]
  }
  const tutti = (valore) => Array(4).fill(valore)
  assert.deepEqual(decide({}), tutti(true))
  assert.deepEqual(decide({ giroCreazione: true }), tutti(false), 'a creation')
  assert.deepEqual(decide({ id: emulata }), tutti(false), 'written as text, not approved')
  assert.deepEqual(decide({ id: emulata, approvateDalTesto: new Set([emulata]) }), tutti(true), 'written as text, approved by the person')
})

test('PT-K-03 kernel: what nobody would see is refused with its reason, and nothing runs', async (t) => {
  const r = await giro(t, chiama('a', 'remote_phone_pair', {}), { ospite: (n, a, o) => ({ ...CON_SEGNO(n, a, o), rifiutoInPieno: 'No window is open.' }) })
  assert.equal(r.esito, 'REFUSED. No window is open.')
  assert.deepEqual([r.domande, r.fasi], [[], ['anteprima']])
  const chiede = await giro(t, chiama('a', 'remote_phone_pair', {}), { ospite: (n, a, o) => ({ ...CON_SEGNO(n, a, o), rifiutoInPieno: 'No window is open.' }), livelloAccesso: 'su-richiesta' })
  assert.equal(chiede.domande.length, 1, 'below Full access the card stays')
})

test('PT-R-01 registry: a turn born on this computer in Full access carries the flag for the three (unblocking keeps its card), and the four do what they say', async (t) => {
  for (const acceso of [true, false]) {
    const b = banco(t, { acceso })
    for (const [nome, argomenti] of Object.entries(await chiamate(b))) {
      b.s.acceso = acceso // the QR turned it on: each tool starts from the same state
      const p = await b.ospite()(nome, argomenti, { fase: 'anteprima', toolCallId: `c-${nome}` })
      assert.equal(p.senzaCartaInPieno, SENZA.includes(nome) ? true : undefined, `${nome} ${JSON.stringify(p)}`)
      assert.equal(p.carta, true)
      assert.equal(p.rifiutoInPieno, undefined)
      const fatto = await b.ospite()(nome, argomenti, { fase: 'esegui', toolCallId: `c-${nome}` })
      assert.equal(fatto.ok, true, `${nome} ${fatto.messaggio}`)
      assert.doesNotMatch(fatto.testo, /GETTONE|relay\.example/u)
      if (nome === 'remote_phone_folder_allow') { // the window finds the folder by its id, whatever its name hides
        const id = leggiAvvisoSenzaCarta(nome, `${fatto.testo} Full access: done without asking the person.`)?.cartellaId
        assert.equal((await b.cartelle.consensiDi(ID)).find((c) => c.cartellaId === id)?.percorso, argomenti.path)
      }
    }
  }
})

test('PT-R-02 registry, THE OTHER WAY: below Full access, or in a folder that is not trusted, the card stays', async (t) => {
  for (const opzioni of [{ permessi: 'On request' }, { permessi: 'Workspace write' }, { fidata: false }]) {
    const b = banco(t, opzioni)
    for (const [nome, argomenti] of Object.entries(await chiamate(b))) {
      const p = await b.ospite()(nome, argomenti, { fase: 'anteprima', toolCallId: 'c' })
      assert.equal(p.carta, true, nome)
      assert.equal(p.senzaCartaInPieno, undefined, `${nome} ${JSON.stringify(opzioni)}`)
    }
  }
})

test('PT-R-03 registry, THE OTHER WAY: a turn born from a device is exactly as before, also when the device writes during a turn of this computer', async (t) => {
  for (const come of ['resume', 'reindirizza']) {
    const b = banco(t)
    const argomenti = await chiamate(b)
    if (come === 'resume') {
      b.giri[0].finisci(); await b.registro.attendiAssestamento?.(b.sessionId)
      const r = b.registro.resume(b.sessionId, 'from the tablet', [], { dispositivoDelGiro: ID })
      assert.equal(r?.erroreAvvio, undefined)
      assert.equal(b.giri.length, 2)
    } else await b.registro.reindirizza(b.sessionId, 'from the tablet', { dispositivoDelGiro: ID })
    for (const nome of QUATTRO) {
      const p = await b.ospite()(nome, argomenti[nome], { fase: 'anteprima', toolCallId: 'c' })
      assert.equal(p.senzaCartaInPieno, undefined, `${come} ${nome}`)
      assert.equal(p.rifiutoInPieno, undefined)
      if (nome === 'remote_phone_folder_unblock') assert.match(p.messaggio, /not from a device's turn/u)
      else assert.equal(p.carta, true, `${come} ${nome}`)
    }
  }
})

test('PT-R-04 registry: a missing choice that only the person can make is still asked, and only that one', async (t) => {
  const mai = banco(t, { acceso: false, sceltaFatta: false })
  for (const [nome, argomenti] of [['remote_phone_pair', {}], ['remote_control', { on: true }]]) {
    const p = await mai.ospite()(nome, argomenti, { fase: 'anteprima', toolCallId: 'c' })
    assert.equal(p.senzaCartaInPieno, undefined, nome)
    assert.equal(p.azione.soloScelta, true, nome)
  }
  const altro = await banco(t, { acceso: false }).ospite()('remote_control', { on: true, relay: 'own' }, { fase: 'anteprima', toolCallId: 'c' })
  assert.equal(altro.senzaCartaInPieno, undefined, 'another bridge needs an address: the person types it')
  assert.equal(altro.azione.soloScelta, true)
  const stesso = await banco(t, { acceso: false }).ospite()('remote_control', { on: true, relay: 'free' }, { fase: 'anteprima', toolCallId: 'c' })
  assert.equal(stesso.senzaCartaInPieno, true, 'the saved bridge is the one asked for')
  const spegni = await banco(t, { acceso: true, sceltaFatta: false }).ospite()('remote_control', { on: false }, { fase: 'anteprima', toolCallId: 'c' })
  assert.equal(spegni.senzaCartaInPieno, true, 'turning off needs no choice')
  const sotto = await banco(t, { acceso: false, sceltaFatta: false, permessi: 'On request' }).ospite()('remote_control', { on: true }, { fase: 'anteprima', toolCallId: 'c' })
  assert.equal(sotto.azione.soloScelta, undefined, 'below Full access the card is the one of before')
})

test('PT-R-05 registry: with no window of the conversation open the QR is refused saying why; the other three do not need a window', async (t) => {
  const b = banco(t, { finestra: false })
  t.after(b.registro.iscriviti(b.sessionId, () => {}, 0)) // a client that declares nothing (a device, the terminal) shows no QR
  const argomenti = await chiamate(b)
  const p = await b.ospite()('remote_phone_pair', {}, { fase: 'anteprima', toolCallId: 'c' })
  assert.match(p.rifiutoInPieno, /no window/iu)
  for (const nome of QUATTRO.slice(1)) assert.equal((await b.ospite()(nome, argomenti[nome], { fase: 'anteprima', toolCallId: 'c' })).rifiutoInPieno, undefined)
  assert.equal((await banco(t, { finestra: false, permessi: 'On request' }).ospite()('remote_phone_pair', {}, { fase: 'anteprima', toolCallId: 'c' })).rifiutoInPieno, undefined)
})

test('PT-U-01 registry and kernel together: the folder is open without a card, and at «On request» nothing is written', async (t) => {
  for (const [permessi, livelloAccesso, aperta] of [['Full access', 'accesso-pieno', true], ['On request', 'su-richiesta', false]]) {
    const b = banco(t, { permessi })
    const altra = b.crea('altra')
    const r = await giro(t, chiama('a', 'remote_phone_folder_allow', { phone: 'abcd1234', path: altra }), { ospite: b.ospite(), livelloAccesso })
    assert.equal(r.domande.length, aperta ? 0 : 1)
    assert.equal(await b.cartelle.consentita(ID, altra), aperta)
  }
})

test('PT-P-01 a parent below Full access brings the card back for the whole chain (pure host wrapper)', async () => {
  const { conAccessoPieno } = await import('../src/remoto/telefoni-in-pieno.mjs')
  for (const [catena, dispositivo, atteso] of [[true, null, true], [false, null, undefined], [true, ID, undefined]]) {
    const ospite = conAccessoPieno(SENZA_SEGNO, { catenaPienaFn: () => catena, dispositivoFn: () => dispositivo, finestraFn: () => true })
    for (const nome of SENZA) assert.equal((await ospite(nome, { on: false }, { fase: 'anteprima' })).senzaCartaInPieno, atteso, nome)
    assert.equal((await ospite('remote_phone_folder_unblock', {}, { fase: 'anteprima' })).senzaCartaInPieno, undefined, 'unblocking always asks')
    assert.equal((await ospite('remote_phone_revoke', {}, { fase: 'anteprima' })).senzaCartaInPieno, undefined, 'a tool outside the four')
  }
})

test('PT-K-07 kernel: unblocking a folder asks in Full access too, even when the host puts the flag', async (t) => {
  const r = await giro(t, chiama('a', 'remote_phone_folder_unblock', {}), { ospite: CON_SEGNO })
  assert.equal(r.domande.length, 1)
  assert.deepEqual(r.fasi, ['anteprima'])
})

test('PT-R-07 registry: in Full access from the computer a home folder, a key folder and a folder inside a blocked one keep the card; a plain one does not', async (t) => {
  const b = banco(t)
  const argomenti = await chiamate(b)
  const anteprima = (path) => b.ospite()('remote_phone_folder_allow', { phone: 'abcd1234', path }, { fase: 'anteprima', toolCallId: 'c' })
  assert.equal((await anteprima(argomenti.remote_phone_folder_allow.path)).senzaCartaInPieno, true)
  for (const path of [b.crea('lavori', 'uno'), b.crea('lavori', 'uno', 'src')]) {
    const p = await anteprima(path)
    assert.deepEqual([p.carta, p.senzaCartaInPieno], [true, undefined], path)
  }
  for (const path of [homedir(), b.crea('.ssh')]) {
    const p = await anteprima(path)
    assert.equal(p.senzaCartaInPieno, undefined, path)
  }
  const sblocca = await b.ospite()('remote_phone_folder_unblock', argomenti.remote_phone_folder_unblock, { fase: 'anteprima', toolCallId: 'c' })
  assert.deepEqual([sblocca.carta, sblocca.senzaCartaInPieno], [true, undefined])
})
