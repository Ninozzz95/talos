/*
 * Full access without a card, third review (20/12/2026): the mark of who steers is decided where a conversation is BORN and where the mark
 * is WRITTEN. «The computer» is only what a person did on the computer (the window, the terminal, the form of an automation) and said so;
 * whoever does not say it never gives it. What is born from a conversation takes the more severe of its mark and of the gesture's.
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, readFileSync, readdirSync, realpathSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createSessionRegistry } from '../src/session-registry.mjs'
import { collegaChat } from '../src/computer-use/chrome/chat.mjs'
import { createHttpApp } from '../src/http-app.mjs'
import { creaChiamataInterna } from '../src/remoto/chiamata-interna.mjs'
import { registraRigaSync } from '../src/session-store.mjs'
import { creaCartelleDeiDispositivi } from '../src/remoto/cartelle-dispositivi.mjs'
import { createAutomationStore } from '../src/automation-store.mjs'
import { createAutomationScheduler } from '../src/automation-scheduler.mjs'
import { creaOspiteAutomazioni } from '../src/automation-per-il-modello.mjs'
import { rimuoviCartellaDiProvaAttesa } from './aiuto/rimuovi-cartella-di-prova.mjs'

const ID = 'abcd1234efgh5678'
const QUI = { autore: 'persona', dispositivoDelGiro: null } // a person's message on the computer
const LI = { autore: 'persona', dispositivoDelGiro: ID, bolla: { testo: 'go on', allegati: [], origine: { tipo: 'telefono', nome: 'Pixel' } } }
const TELEFONI = ['remote_phone_pair', 'remote_control', 'remote_phone_folder_allow']
const pausa = (ms = 60) => new Promise((ok) => setTimeout(ok, ms))

function banco(t) {
  const radice = realpathSync.native(mkdtempSync(join(tmpdir(), 'talos-nascita-')))
  const store = join(radice, 'store'); const progetto = join(radice, 'progetto')
  mkdirSync(store); mkdirSync(progetto)
  const b = { giri: [], primi: [], store, progetto, fiducia: true, guasto: null, vie: [] }
  const registri = []
  const remoto = {
    cartelle: creaCartelleDeiDispositivi({ fileConsensi: join(radice, 'dati', 'consensi.json'), fileSegreto: join(radice, 'dati', 'segreto'), sessionRegistry: { cartellePiuUsate: () => [] }, cartelleEscluse: [join(radice, 'dati')] }),
    stato: async () => ({ disponibile: true, acceso: false, sceltaFatta: true, relay: { modo: 'n0' }, telefoni: [{ id: ID, nome: 'Pixel', inLinea: false, revocatoAlle: null }] }),
    imposta: async () => {},
  }
  b.nuovoRegistro = () => {
    b.registro = createSessionRegistry({
      modello: 'm', chiave: 'k', cartellaStore: store, cartellaEsisteFn: () => true, bloccateDelDispositivoFn: async (id) => [`blocked for ${id}`], fiduciaDellaCartellaFn: () => b.fiducia, guardaWorkspaceFn: () => () => {}, remotoFn: () => remoto,
      registraRigaSyncFn: (x) => { if (b.guasto?.(x.record)) throw new Error('the disk is full'); return registraRigaSync(x) },
      preparaEsecuzioneFn: (id) => ({ cartella: progetto, comandoProva: null, task: { id, consegna: 'x' } }),
      preparaEsecuzioneLiberaFn: (_c, { cartellaLibera, consegna }) => ({ cartella: cartellaLibera, comandoProva: null, task: { consegna, consegnaCorta: consegna } }),
      avviaSessioneFn: (input) => {
        b.giri.push(input); b.primi.push(input.percorsiBloccatiFn.attiva()); const n = `r${b.giri.length}-${registri.length}`
        input.onEvento({ type: 'RunStarted', threadId: 't', runId: n, input: input.task })
        return new Promise((ok) => { input.finisci = () => { input.onEvento({ type: 'RunFinished', threadId: 't', runId: n, outcome: { type: 'success' }, result: {} }); ok({ ok: true, esito: { detto: 'ok', comeFinita: 'concluso', messaggiFinali: [...(input.messaggiIniziali ?? [{ role: 'system', content: 's' }]), { role: 'user', content: input.task?.consegna ?? 'x' }, { role: 'assistant', content: 'ok' }] } }) } })
      },
    })
    registri.push(b.registro)
    return b.registro
  }
  b.finisci = async () => { for (const g of b.giri) g.finisci(); await pausa(150) }
  b.riavvia = async () => { await b.finisci(); await b.registro.chiudi?.({ attesaMassimaMs: 500 }); await b.nuovoRegistro().ripristina() }
  b.nasce = (opzioni = { dispositivoDelGiro: null }) => b.registro.avvia('task', { permessiScelto: 'Full access', modalitaOperativaScelta: 'normale', ...opzioni }).sessionId
  b.scrivi = async (id, opzioni) => { const r = b.registro.resume(id, 'go on', [], opzioni); assert.equal(r?.erroreAvvio, undefined, JSON.stringify(r)); await b.finisci() }
  /* The cards of a conversation, asked to the hooks its own turn received: a notice wakes it up, which never changes who steers. */
  b.libera = async (id) => { const n = b.giri.length; const r = b.registro.resume(id, 'a notice', [], {}); assert.equal(r?.erroreAvvio, undefined, JSON.stringify(r)); const si = b.ultima(); assert.equal(b.giri.length, n + 1); await b.finisci(); return si }
  b.ultima = () => b.giri.at(-1).onRicercaAvvia.senzaCartaFn()
  b.telefoni = async () => { const g = b.giri.at(-1); const esiti = []; for (const nome of TELEFONI) { const p = await g.onTelefoniFn(nome, { on: true, phone: 'abcd1234', path: progetto }, { fase: 'anteprima', toolCallId: nome }); assert.equal(p.carta, true, JSON.stringify(p)); esiti.push(p.senzaCartaInPieno === true) } return esiti }
  b.chiama = (metodo, percorso, corpo, remoto_ = true) => {
    const app = createHttpApp({ senzaGettone: 'prove', staticHandler: async () => null, sessionRegistry: b.registro, listaTaskDisponibili: () => [], fiduciaCartelle: { stato: () => b.fiducia, imposta: async (_c, f) => { b.fiducia = f; return f } } })
    return creaChiamataInterna({ httpApp: app, porta: 1 })({ metodo, percorso, corpo, ...(remoto_ ? { origineRemota: { dispositivoId: ID } } : {}) })
  }
  b.automazioni = () => createAutomationStore({ cartella: join(radice, 'automazioni') })
  b.guardata = (id) => b.vie.push(b.registro.iscriviti(id, () => {}, 0, { capacita: 'chiamata-dal-testo,talos.seguiti' }))
  t.after(async () => { for (const via of b.vie) via?.(); for (const g of b.giri) g.finisci(); for (const r of registri) await r.chiudi?.({ attesaMassimaMs: 500 }); await rimuoviCartellaDiProvaAttesa(radice) })
  b.nuovoRegistro()
  return b
}
const idDi = (r) => r?.data?.sessionId ?? r?.sessionId ?? r?.corpo?.data?.sessionId

async function pianoPulito(b, id, remoto, giro = b.giri.at(-1)) {
  void giro.presentaPianoFn({ plan: '## Plan\n1. Search.', toolCallId: 'c1', messaggi: [{ role: 'user', content: 'x' }] }); await pausa()
  const p = b.registro.esporta(id).eventi.filter((e) => e.name === 'talos.plan').map((e) => e.value).at(-1)
  const n = b.giri.length
  await b.chiama('POST', `/api/v1/sessions/${id}/plan-decision`, { requestId: p.requestId, hash: p.hash, decisione: 'conversazione-pulita' }, remoto); await pausa()
  assert.equal(b.giri.length, n + 1, 'the new conversation started')
  return JSON.stringify(b.registro.esporta(id).eventi).match(/"nuovaSessionId":"([^"]+)"/u)?.[1]
}

test('SN-01 the plan approved with a clean conversation: born from the phone\'s yes it keeps the four cards, also after a restart; from the computer\'s it does not', async (t) => {
  for (const remoto of [true, false]) {
    const b = banco(t); const id = b.nasce()
    const nuova = await pianoPulito(b, id, remoto); assert.ok(nuova)
    b.guardata(nuova)
    assert.deepEqual([b.ultima(), ...await b.telefoni()], Array(4).fill(!remoto), `phone ${remoto}`)
    await b.riavvia(); assert.equal(await b.libera(nuova), !remoto, 'after a restart')
  }
})

test('SN-02 a plan of a conversation a device steers, approved on the computer: the new one is the device\'s; the count goes along', async (t) => {
  const b = banco(t); const id = b.nasce({ dispositivoDelGiro: ID })
  await pianoPulito(b, id, false); assert.equal(b.ultima(), false)
  const c = banco(t); const altra = c.nasce(); c.ultima(); c.ultima(); c.ultima()
  await pianoPulito(c, altra, false); assert.equal(c.ultima(), false, 'three searches are three')
})

test('SN-03 Retry from the phone: the branch born, also the branch of a branch, keeps the cards; on the computer it does not', async (t) => {
  for (const remoto of [true, false]) {
    const b = banco(t); const a = b.nasce(); await b.finisci()
    const primo = b.registro.riprova(a, { dispositivoDelGiro: null }); assert.ok(primo.sessionId, JSON.stringify(primo)); await b.finisci()
    for (const da of [primo.sessionId, a]) {
      const r = await b.chiama('POST', `/api/v1/sessions/${da}/retry`, {}, remoto); await pausa(); b.guardata(idDi(r))
      assert.deepEqual([b.ultima(), ...await b.telefoni()], Array(4).fill(!remoto), `phone ${remoto} ${da === a ? 'direct' : 'branch'}`)
      await b.finisci()
    }
    if (remoto) continue
    /* the branch is redone from the first conversation, but the one the person retried was the device's */
    await b.scrivi(primo.sessionId, LI)
    const terzo = b.registro.forka(a, { dispositivoDelGiro: null }); assert.ok(terzo.sessionId); await b.finisci(); assert.equal(await b.libera(terzo.sessionId), true)
  }
  const b = banco(t); const a = b.nasce(); await b.finisci()
  const ramo = b.registro.riprova(a, { dispositivoDelGiro: null }).sessionId; await b.finisci(); b.registro.segnaGuida(ramo, 'dispositivo')
  assert.ok(b.registro.riprova(ramo, { dispositivoDelGiro: null }).sessionId); assert.equal(b.ultima(), false, 'the device\'s branch, retried here')
})

test('SN-04 the fork and the side chat from the phone\'s hands, and a person who says nothing', async (t) => {
  const b = banco(t); const a = b.nasce(); await b.finisci()
  for (const [opzioni, atteso] of [[{ dispositivoDelGiro: ID }, false], [{}, false], [{ dispositivoDelGiro: null }, true]]) {
    const r = b.registro.forka(a, opzioni); assert.ok(r.sessionId, JSON.stringify(r)); await b.finisci()
    assert.equal(await b.libera(r.sessionId), atteso, JSON.stringify(opzioni))
  }
})

test('SN-05 the trust given from the phone raises two conversations of the folder and marks both, also after a restart; from the computer none', async (t) => {
  for (const remoto of [true, false]) {
    const b = banco(t); b.fiducia = null
    const x = b.nasce(); const y = b.nasce(); await b.finisci()
    const r = await b.chiama('POST', '/api/v1/folder-trust', { sessionId: x, fidata: true }, remoto); await pausa()
    assert.ok(JSON.stringify(r).includes(y), 'the other conversation changed too')
    for (const id of [x, y]) assert.equal(await b.libera(id), !remoto, `phone ${remoto} ${id === x ? 'x' : 'y'}`)
    /* a restart takes the level of y back to «On request», as before this cure: raised again by nobody, only the mark decides */
    await b.riavvia(); await b.registro.aggiornaImpostazioni(y, { permessi: 'Full access' }); assert.equal(await b.libera(y), !remoto, 'after a restart')
  }
})

test('SN-06 the settings a conversation changes by itself: the trust it gives has the hand of that conversation', async (t) => {
  for (const guidata of [true, false]) {
    const b = banco(t); b.fiducia = null
    const x = b.nasce(); const y = b.nasce(); await b.finisci(); if (guidata) b.registro.segnaGuida(x, 'dispositivo')
    b.fiducia = true; assert.ok(b.registro.riapplicaFiducia(null, { chiesta: x }).cambiate.includes(y))
    assert.equal(await b.libera(y), !guidata)
    b.fiducia = false; b.registro.riapplicaFiducia(null, {}); b.fiducia = true; b.registro.riapplicaFiducia()
    assert.equal(await b.libera(y), false, 'nobody said who')
  }
})

test('SN-07 whoever does not say where the gesture comes from never gives the computer\'s mark, at birth or later', async (t) => {
  const b = banco(t); const muta = b.nasce({}); await b.finisci(); assert.equal(await b.libera(muta), false, 'a birth')
  b.registro.avviaLibero({ cartellaLibera: b.progetto, consegna: 'x', permessi: 'Full access', modalitaOperativa: 'normale' }); assert.equal(b.ultima(), false, 'a free birth')
  await b.finisci(); const viva = b.nasce({})
  b.registro.accodaMessaggio(viva, 'from nobody'); assert.equal(b.ultima(), false, 'a queue')
  b.registro.reindirizza(viva, 'from nobody'); assert.equal(b.ultima(), false, 'a redirect')
  b.registro.accodaMessaggio(viva, 'here', [], { dispositivoDelGiro: null }); assert.equal(b.ultima(), false, 'the person, here, but the message still waits')
  await b.finisci(); assert.ok(coda(b)); assert.equal(b.ultima(), false, 'nobody'); assert.ok(coda(b)); assert.equal(b.ultima(), true, 'the person, delivered')
  /* a turn of the phone stays the phone's until it ends, also the first one; the next one from here does not */
  await b.finisci(); await b.finisci(); const sua = b.nasce({ dispositivoDelGiro: ID }); b.registro.accodaMessaggio(sua, 'here', [], { dispositivoDelGiro: null }); assert.equal(b.ultima(), false, 'the turn of the phone')
  await b.finisci(); await b.finisci(); await b.scrivi(sua, QUI); assert.equal(await b.libera(sua), true, 'the turn after it')
})

test('SN-08 a save that fails leaves the more severe mark, now and after a restart; the next one that works saves it', async (t) => {
  const b = banco(t); const id = b.nasce(); await b.finisci()
  b.guasto = (r) => r?.tipo === 'mano'
  await b.scrivi(id, LI); assert.equal(await b.libera(id), false)
  await b.riavvia(); assert.equal(await b.libera(id), false, 'after a restart: the message of the phone is in the history')
  await b.scrivi(id, QUI); assert.equal(await b.libera(id), false, 'the computer\'s mark was not saved')
  b.guasto = null; await b.scrivi(id, QUI); assert.equal(await b.libera(id), true)
  await b.riavvia(); assert.equal(await b.libera(id), true, 'and stays')
  const c = banco(t); const altra = c.nasce(); await c.finisci()
  c.guasto = (r) => r?.tipo === 'mano'; c.registro.segnaGuida(altra, 'dispositivo'); c.guasto = null; c.registro.segnaGuida(altra, 'dispositivo')
  await c.riavvia(); assert.equal(await c.libera(altra), false, 'the second try writes the row')
})

test('SN-09 writing in a child from the phone marks the conversation it comes from', async (t) => {
  const { creaMano } = await import('../src/remoto/mano-del-dispositivo.mjs')
  const pc = () => ({ guida: 'pc', ricerche: 0 })
  const sessioni = new Map([['m', { sessionId: 'm', mano: pc() }], ['f', { sessionId: 'f', padreId: 'm', mano: pc() }], ['n', { sessionId: 'n', padreId: 'f', mano: pc() }]])
  const righe = []; const mano = creaMano({ sessioni, dispositivoDelGiroDi: () => null, scriviRiga: (v, r) => righe.push([v.sessionId, r.mano.guida]) })
  mano.segna(sessioni.get('n'), 'dispositivo')
  assert.deepEqual(righe, [['n', 'dispositivo'], ['m', 'dispositivo']]); assert.equal(mano.delDispositivo(sessioni.get('m')), true)
})

test('SN-10 who uses only the computer sees no more cards: an old conversation, retry, fork, a Workflow step, its automations', async (t) => {
  const b = banco(t); const id = b.nasce(); await b.finisci(); await b.registro.chiudi?.({ attesaMassimaMs: 500 })
  for (const f of readdirSync(b.store, { recursive: true }).map(String).filter((x) => x.endsWith('.jsonl'))) writeFileSync(join(b.store, f), readFileSync(join(b.store, f), 'utf8').replace(/"mano":\{[^}]*\},?/gu, ''))
  await b.nuovoRegistro().ripristina()
  await b.scrivi(id, QUI); assert.equal(await b.libera(id), true, 'an old one: one message here is enough')
  const ramo = b.registro.forka(id, { dispositivoDelGiro: null }); assert.ok(ramo.sessionId, JSON.stringify(ramo)); await b.finisci(); assert.equal(await b.libera(ramo.sessionId), true, 'fork')
  const nuova = b.nasce(); await b.finisci(); const rifatta = b.registro.riprova(nuova, { dispositivoDelGiro: null }); assert.ok(rifatta.sessionId, JSON.stringify(rifatta)); assert.equal(b.ultima(), true, 'retry'); await b.finisci()
  const uuid = '11111111-1111-4111-8111-111111111111'
  const passo = b.registro.avviaSessioneDiPasso({ rootSessionId: id, consegna: 'do', legame: { runId: uuid, nodeId: 'n1', activityExecutionId: uuid, attempt: 1, leaseId: uuid, leaseEpoch: 0 } }); assert.ok(passo.sessionId, JSON.stringify(passo)); passo.fine.catch(() => {}); await b.finisci()
  const scritto = readdirSync(b.store, { recursive: true }).map(String).find((x) => x.includes(passo.sessionId) && x.endsWith('.jsonl'))
  assert.match(readFileSync(join(b.store, scritto), 'utf8').split('\n')[0], /"mano":\{"guida":"pc"/u, 'the step of a conversation of the computer (always Read only)')
  const store = createAutomationStore({ cartella: join(b.store, '..', 'automazioni') })
  const scheduler = createAutomationScheduler({ store, sessionRegistry: b.registro })
  const pianificazione = { tipo: 'ogni-n-minuti', minuti: 60 }
  const crea = (origine) => store.crea({ nome: 'a', istruzioni: 'do it', cartella: b.progetto, permessi: 'Full access', pianificazione, ...(origine ? { origine } : {}) })
  const qui = { tipo: 'interfaccia', daDispositivo: false } // without the mark (0.2.9 and before) nobody can say who wrote it: it counts as a device's
  for (const [origine, atteso] of [[qui, true], [{ tipo: 'chat', sessionId: 'gone', daDispositivo: false }, true], [{ tipo: 'chat', sessionId: id, daDispositivo: true }, false], [null, false], [{ tipo: 'chat', sessionId: id }, false]]) {
    const voce = await crea(origine); const n = b.giri.length
    await scheduler.eseguiOra(voce.id); await pausa(); assert.equal(b.giri.length, n + 1, 'the run started')
    assert.equal(b.ultima(), atteso, JSON.stringify(origine))
    assert.equal(b.giri.at(-1).senzaPersona, true, 'nobody in front, whatever the mark: a research is refused, never asked'); await b.finisci()
  }
  const sua = await crea(qui); await store.modifica(sua.id, { istruzioni: 'else' }, { daDispositivo: true }); await store.modifica(sua.id, { nome: 'b' })
  await scheduler.eseguiOra(sua.id); await pausa(); assert.equal(b.ultima(), false, 'changed by a conversation a device steers')
})

/* The blocked folders of a device hold from the very first turn, whatever makes the conversation: read when the turn STARTS, then asked. */
test('SN-12 born from a device\'s gesture, the first turn already has that device\'s blocked folders; from the computer\'s it has none', async (t) => {
  for (const remoto of [true, false]) {
    const b = banco(t); const atteso = remoto ? [`blocked for ${ID}`] : []
    const guarda = async (nome, da) => { assert.equal(b.giri.length, da + 1, `${nome}: one turn`); assert.equal(b.primi.at(-1), remoto, `${nome}: when it starts`); assert.deepEqual(await b.giri.at(-1).percorsiBloccatiFn(), atteso, nome); await b.finisci() }
    const a = b.nasce(); await b.finisci()
    const prova = async (nome, percorso, corpo) => { const n = b.giri.length; const r = await b.chiama('POST', percorso, corpo, remoto); await pausa(); await guarda(`${nome} ${JSON.stringify(r).slice(0, 200)}`, n) }
    await prova('a task', '/api/v1/sessions', { taskId: 'task' })
    const libere = b.giri.length; b.registro.avviaLibero({ cartellaLibera: b.progetto, consegna: 'do it', dispositivoDelGiro: remoto ? ID : null }); await guarda('a free conversation', libere)
    await prova('fork', `/api/v1/sessions/${a}/fork`, {})
    await prova('retry', `/api/v1/sessions/${a}/retry`, {})
    const c = b.nasce(); const n = b.giri.length; assert.ok(await pianoPulito(b, c, remoto)); await guarda('plan', n)
    const ospite = creaOspiteAutomazioni({ store: b.automazioni(), scheduler: {} })({ sessionId: a, cartella: b.progetto, contestoChatFn: () => ({ permessi: 'Full access', guidataDaDispositivo: remoto, dispositivo: remoto ? ID : null }) })
    assert.equal((await ospite('automation_create', { nome: 'a', istruzioni: 'do it', pianificazione: { tipo: 'giornaliera', ora: '09:00' } }, { fase: 'esegui' })).ok, true)
    const store = b.automazioni(); const scheduler = createAutomationScheduler({ store, sessionRegistry: b.registro })
    const [voce] = await store.elenca(); const m = b.giri.length; await scheduler.eseguiOra(voce.id); await pausa(); await guarda('automation', m)
    /* a change nobody can name keeps the device already known */
    await store.modifica(voce.id, { istruzioni: 'else' }, { daDispositivo: true }); const k = b.giri.length
    /* the scheduler closes the run before this one on its own time (it writes the history): until then the start is refused */
    let r; const fine = Date.now() + 5000
    do { r = await scheduler.eseguiOra(voce.id); if (!r.ok) await pausa(10) } while (!r.ok && Date.now() < fine)
    assert.equal(r.ok, true, r.code); await pausa(); assert.equal(b.giri.length, k + 1); assert.deepEqual(await b.giri.at(-1).percorsiBloccatiFn(), atteso, 'changed')
  }
})

/* Fourth review (20/12/2026): a message of the computer that waits is not yet the last word; the turn a restart resumes is still the phone's. */
const coda = (b) => b.giri.at(-1).codaMessaggiFn()
const cade = async (b) => { await b.registro.chiudi?.({ attesaMassimaMs: 50 }); await b.nuovoRegistro().ripristina() }
/* after a restart the queue waits for someone: a voice that says nothing about who it is sets it going, and gives nothing */
const riprendi = (b, id) => { const n = b.giri.length; const r = b.registro.resume(id); assert.equal(r?.erroreAvvio, undefined, JSON.stringify(r)); assert.equal(b.giri.length, n + 1); b.registro.accodaMessaggio(id, 'a notice') }
test('SN-13 the phone\'s turn, a message queued on the computer, a restart: resumed, it keeps the four cards to its end, also once that message is delivered in it; the computer\'s next message frees it', async (t) => {
  for (const via of ['queue', 'redirect']) {
    const b = banco(t); const id = b.nasce(); await b.finisci()
    assert.equal(b.registro.resume(id, 'from the phone', [], LI)?.erroreAvvio, undefined); assert.equal(b.ultima(), false)
    if (via === 'queue') b.registro.accodaMessaggio(id, 'here', [], { dispositivoDelGiro: null })
    else assert.equal(b.registro.reindirizza(id, 'here', { dispositivoDelGiro: null }).ok, true)
    await cade(b); riprendi(b, id)
    assert.deepEqual([b.ultima(), ...await b.telefoni()], Array(4).fill(false), `${via}: the phone's turn again`)
    if (via === 'redirect') continue
    assert.ok(coda(b), 'the message is still there'); assert.deepEqual([b.ultima(), ...await b.telefoni()], Array(4).fill(false), 'delivered inside the phone\'s turn, which is now saved: as without a restart')
    await b.finisci(); await b.scrivi(id, QUI); assert.deepEqual([b.ultima(), ...await b.telefoni()], Array(4).fill(true), 'the computer\'s turn')
    await b.riavvia(); assert.equal(await b.libera(id), true, 'and stays')
  }
})

test('SN-14 «Send now» and the redirect give the mark back when the turn of that message starts', async (t) => {
  for (const via of ['send now, live', 'send now, after a restart', 'redirect']) {
    const b = banco(t); const id = b.nasce(); await b.finisci(); b.registro.resume(id, 'from the phone', [], LI); const n = b.giri.length
    if (via === 'redirect') b.registro.reindirizza(id, 'here', { dispositivoDelGiro: null })
    else {
      const messo = b.registro.accodaMessaggio(id, 'here', [], { dispositivoDelGiro: null }); if (via.endsWith('restart')) await cade(b)
      const r = await b.registro.inviaDallaCoda(id, messo.coda.voci[0].id); assert.equal(r.ok, true, JSON.stringify(r))
    }
    if (!via.endsWith('restart')) { assert.equal(b.ultima(), false, via); b.giri.at(-1).finisci(); await pausa(150) }
    assert.equal(b.giri.length, n + 1, via); await b.riavvia(); assert.equal(await b.libera(id), true, via)
  }
})

test('SN-15 a device that acts after the message was queued has the last word: its delivery gives nothing back, also after a restart', async (t) => {
  for (const riavvio of [false, true]) for (const guida of ['livello', 'dispositivo']) {
    const b = banco(t); const id = b.nasce(); await b.finisci(); b.registro.resume(id, 'from the phone', [], LI)
    b.registro.accodaMessaggio(id, 'here', [], { dispositivoDelGiro: null }); b.registro.segnaGuida(id, guida)
    if (riavvio) { await cade(b); riprendi(b, id) }
    assert.ok(coda(b)); assert.equal(b.ultima(), false); await b.riavvia(); assert.equal(await b.libera(id), false, `${guida}, restart ${riavvio}`)
  }
})

test('SN-16 who uses only the computer: a queued message never brings a card, waiting, delivered or after a restart, and starts the count again', async (t) => {
  const b = banco(t); const id = b.nasce(); await b.finisci(); b.registro.resume(id, 'go on', [], QUI); b.ultima(); b.ultima(); b.ultima(); assert.equal(b.ultima(), false, 'three searches')
  b.registro.accodaMessaggio(id, 'here', [], { dispositivoDelGiro: null }); assert.deepEqual([b.ultima(), b.ultima(), ...await b.telefoni()], Array(5).fill(true), 'waiting')
  await cade(b); riprendi(b, id); assert.equal(b.ultima(), true, 'resumed'); assert.ok(coda(b)); assert.equal(b.ultima(), false, 'delivered: the count started when the person wrote'); assert.deepEqual(await b.telefoni(), Array(3).fill(true))
})

/* The guard: a new place where a conversation is born, a person writes or a level is raised is asked to say who does it. */
/* A resume may also say that no person writes: a message of the queue, a notice, an answer carries its own mark. */
const DICHIARA = /dispositivoDelGiro|guidaDellaNascita|voceEsistente|delDispositivo|\borigine\s*:\s*(?:req|\{)|\bchiesta\b|\bconsegnaCoda\b|\.\.\.diChi\b|\bopzioniDelMessaggio\b|\bthisPerson\b|\.\.\.(?:delCapo|input|args)\b/u
const PUNTI = /(?<!function )\bavviaESegui(?:Fn)?\(|\b(?:sessionRegistry|registry|registryApi|this|r)!?\.(?:avvia|avviaLibero|forka|riprova|accodaMessaggio|reindirizza|riapplicaFiducia|fiduciaSoloPerQuestaConversazione|rispondiPiano|avviaGiroAutomazione|resume|inviaDallaCoda)!?(?:\?\.)?\(/gu
/* The resumes that say nothing on purpose: no person writes, and the turn stays whose it was. A new one is looked at, then written here. */
const SENZA_PERSONA = [
  'this.resume(sessionId, testo.slice(0, 4_000))', 'this.resume(richiesta.sessionId, testo)', // a creation of the program
  'registryApi.resume(childId, consegna, [], opzioni)', // a sub-agent again: the orchestrator passes the device in `opzioni`
  'registryApi.resume(sessionId, consegna, [], { onConclusioneFn:', // a step of a Workflow
]
export function puntiMuti(testo) {
  const codice = testo.replace(/\/\*[\s\S]*?\*\//gu, (c) => c.replace(/[^\n]/gu, ' ')).replace(/(^|\s)\/\/[^\n]*/gmu, '$1')
  const muti = []; let visti = 0
  for (const m of codice.matchAll(PUNTI)) {
    let aperte = 0; let i = m.index + m[0].length - 1
    do { if (codice[i] === '(') aperte += 1; else if (codice[i] === ')') aperte -= 1; i += 1 } while (aperte > 0 && i < codice.length)
    visti += 1
    const chiamata = codice.slice(m.index, i)
    if (!DICHIARA.test(chiamata) && !SENZA_PERSONA.some((x) => chiamata.startsWith(x))) muti.push(`${codice.slice(0, m.index).split('\n').length}: ${codice.slice(m.index, m.index + 90).replace(/\s+/gu, ' ')}`)
  }
  return { visti, muti }
}
test('SN-17 a message typed in the Chrome panel is the computer\'s: after a phone\'s turn it takes cards and folders back, also after a restart', async (t) => {
  const b = banco(t); const id = b.nasce(); await b.finisci(); await b.scrivi(id, LI); assert.equal(await b.libera(id), false, 'the phone steers')
  const chat = collegaChat({ registry: b.registro, send() {}, share: async () => null }); t.after(() => chat.close())
  await chat.receive('select', { id }); const n = b.giri.length; await chat.receive('send', { text: 'typed on the computer' })
  assert.equal(b.giri.length, n + 1); assert.equal(b.ultima(), true, 'no card in its turn'); assert.equal(b.primi.at(-1), false, 'no blocked folder')
  await b.finisci(); chat.close(); assert.equal(await b.libera(id), true, 'nor after it'); await b.riavvia(); assert.equal(await b.libera(id), true, 'nor after a restart')
})

test('SN-11 the guard: every call that starts, continues or raises a conversation says who does it', () => {
  assert.equal(puntiMuti('const a = sessionRegistry.forka(id)').muti.length, 1, 'it sees a silent one')
  assert.equal(puntiMuti('registry.resume(id, text, images, { senzaInterfacciaNelGiro: false })').muti.length, 1, 'a silent resume too')
  const radice = new URL('../../', import.meta.url); let visti = 0; const muti = []
  for (const [cartella, estensione] of [['harness-ui/src/', '.mjs'], ['cli/src/', '.ts']]) {
    for (const f of readdirSync(new URL(cartella, radice), { recursive: true }).map(String).filter((x) => x.endsWith(estensione))) {
      const r = puntiMuti(readFileSync(new URL(cartella + f.replaceAll('\\', '/'), radice), 'utf8')); visti += r.visti; muti.push(...r.muti.map((x) => `${cartella}${f}:${x}`))
    }
  }
  assert.deepEqual(muti, []); assert.ok(visti >= 30, `${visti} places`)
})
