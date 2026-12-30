/*
 * Whose a turn is AFTER A RESTART: the device that steers it is saved with the conversation, so a turn of a phone that a restart cut and
 * that the computer, or nobody, starts again keeps the folders blocked for that phone. Only a new message from the computer takes them
 * away. Who uses only the computer has no card and no blocked folder more than before. The id stays in the journal.
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, readFileSync, readdirSync, realpathSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createSessionRegistry } from '../src/session-registry.mjs'
import { registraRigaSync } from '../src/session-store.mjs'
import { createHttpApp } from '../src/http-app.mjs'
import { creaChiamataInterna } from '../src/remoto/chiamata-interna.mjs'
import { rimuoviCartellaDiProvaAttesa } from './aiuto/rimuovi-cartella-di-prova.mjs'

const ID = 'abcd1234efgh5678'
const IGNOTO = 'gone0000gone0000' // a device that was disconnected: nothing is blocked for it any more
const PC = null
const STORIA = [{ role: 'system', content: 's' }, { role: 'user', content: 'x' }]
const attendi = async (volte = 20) => { for (let i = 0; i < volte; i += 1) await new Promise((ok) => setTimeout(ok, 5)) }

function banco(t, { nasceDa = PC } = {}) {
  const radice = realpathSync.native(mkdtempSync(join(tmpdir(), 'talos-dopo-riavvio-')))
  const [store, progetto, segreta] = ['store', 'progetto', 'segreta'].map((n) => { const d = join(radice, n); mkdirSync(d); return d })
  const b = { giri: [], segreta, guasto: null }
  const registri = []
  const nuovo = () => {
    b.registro = createSessionRegistry({
      modello: 'm', chiave: 'k', cartellaStore: store, cartellaEsisteFn: () => true, fiduciaDellaCartellaFn: () => true, guardaWorkspaceFn: () => () => {}, obiettiviNellaChat: true,
      bloccateDelDispositivoFn: async (id) => (id === ID ? [segreta] : []),
      registraRigaSyncFn: (x) => { if (b.guasto?.(x.record)) throw new Error('the disk is full'); return registraRigaSync(x) },
      preparaEsecuzioneFn: (id) => ({ cartella: progetto, comandoProva: null, task: { id, consegna: 'x' } }),
      preparaEsecuzioneLiberaFn: (_c, { cartellaLibera, consegna }) => ({ cartella: cartellaLibera, comandoProva: null, task: { consegna, consegnaCorta: consegna } }),
      avviaSessioneFn: (input) => {
        b.giri.push(input); const n = b.giri.length
        input.onEvento({ type: 'RunStarted', threadId: 't', runId: `r${n}` })
        return new Promise((ok) => {
          const storia = [...(input.messaggiIniziali ?? STORIA), { role: 'assistant', content: 'ok' }]
          input.finisci = () => { input.onEvento({ type: 'RunFinished', threadId: 't', runId: `r${n}`, outcome: { type: 'success' }, result: {} }); ok({ ok: true, esito: { detto: 'ok', comeFinita: 'concluso', messaggiFinali: storia } }) }
          input.cade = () => { input.onEvento({ type: 'RunError', threadId: 't', runId: `r${n}`, code: 'PROVIDER_REQUEST_ERROR', message: 'x' }); ok({ ok: false, esito: { detto: 'x', comeFinita: 'errore', messaggiFinali: storia }, erroreInterno: 'x', codiceErrore: 'PROVIDER_REQUEST_ERROR' }) }
        })
      },
    })
    registri.push(b.registro)
    const app = createHttpApp({ senzaGettone: 'prove', staticHandler: async () => null, sessionRegistry: b.registro, listaTaskDisponibili: () => [] })
    b.chiama = creaChiamataInterna({ httpApp: app, porta: 1 })
    b.http = (percorso, corpo, chi = PC, id = b.sessionId) => b.chiama({ metodo: 'POST', percorso: `/api/v1/sessions/${id}/${percorso}`, corpo, ...(chi === PC ? {} : { origineRemota: chi === '' ? { tipo: 'telefono' } : { tipo: 'telefono', nome: 'Pixel', dispositivoId: chi } }) })
      .then((v) => { b.risposta = v; return 'ok' }, (e) => `${e.code} ${e.message}`)
  }
  b.finisci = async (g = b.giri.at(-1)) => { g.finisci(); await b.registro.attendiAssestamento?.(b.sessionId); await attendi() }
  /** The process dies in the middle of the turn: another registry reads the same folder. `cambia` sees the journals before it does. */
  b.muore = async (cambia = null) => {
    await attendi()
    if (cambia) for (const f of b.giornali()) writeFileSync(f, cambia(readFileSync(f, 'utf8')))
    nuovo(); await b.registro.ripristina()
  }
  b.giornali = () => readdirSync(store, { recursive: true }).map(String).filter((f) => f.endsWith('.jsonl')).map((f) => join(store, f))
  b.libero = (g = b.giri.at(-1)) => g.onRicercaAvvia.senzaCartaFn()
  b.bloccate = async (g = b.giri.at(-1)) => [g.percorsiBloccatiFn.attiva(), await g.percorsiBloccatiFn()]
  b.messaggio = async (chi) => assert.equal(await b.http('resume', { messaggio: 'go' }, chi), 'ok')
  /** A second turn left open: a first one cut by a restart has no history yet, and nothing to start again. */
  b.secondo = async (chi) => { await b.finisci(); await b.messaggio(chi) }
  /** Starts again the turn that was cut: the computer with Continue, or the program by itself. */
  b.riprende = async (come = 'computer') => {
    const prima = b.giri.length
    if (come === 'computer') assert.equal(await b.http('resume', {}), 'ok'); else assert.equal(b.registro.resume(b.sessionId, null)?.erroreAvvio, undefined)
    assert.equal(b.giri.length, prima + 1)
  }
  t.after(async () => { for (const g of b.giri) g.finisci(); for (const r of registri) await r.chiudi?.({ attesaMassimaMs: 500 }); await rimuoviCartellaDiProvaAttesa(radice) })
  nuovo()
  b.sessionId = b.registro.avvia('task', { permessiScelto: 'Full access', modalitaOperativaScelta: 'normale', dispositivoDelGiro: nasceDa }).sessionId
  return b
}
const DEL_TELEFONO = (b) => [true, [b.segreta]]
const DEL_PC = [false, []]

/* every way a turn becomes of whom writes, with the turn left open */
const MODI = {
  message: (b, chi) => b.secondo(chi),
  'queue, delivered in the turn': async (b, chi) => { await b.secondo(PC); assert.equal(await b.http('queue', { messaggio: 'later' }, chi), 'ok'); assert.ok(b.giri.at(-1).codaMessaggiFn()) },
  redirect: async (b, chi) => { await b.secondo(PC); assert.equal(await b.http('redirect', { messaggio: 'left' }, chi), 'ok', JSON.stringify(b.risposta)) },
}

test('DR-01 a phone\'s turn cut by a restart and started again by the computer, or by itself, keeps the folders blocked for that phone', async (t) => {
  for (const [modo, fai] of Object.entries(MODI)) for (const come of ['computer', 'itself']) {
    const b = banco(t)
    await fai(b, ID); assert.deepEqual(await b.bloccate(), DEL_TELEFONO(b), `${modo}: before`)
    await b.muore(); await b.riprende(come)
    assert.deepEqual(await b.bloccate(), DEL_TELEFONO(b), `${modo}, ${come}`); assert.equal(b.libero(), false, `${modo}, ${come}`)
    await b.muore(); await b.riprende(come); assert.deepEqual(await b.bloccate(), DEL_TELEFONO(b), `${modo}, ${come}: a second restart`)
  }
  /* the birth: the next turn is of a message nobody signs, a notice of the program */
  const b = banco(t, { nasceDa: ID }); await b.finisci(); await b.muore()
  assert.equal(b.registro.resume(b.sessionId, 'a notice')?.erroreAvvio, undefined); assert.deepEqual(await b.bloccate(), DEL_TELEFONO(b), 'birth')
})

test('DR-02 a new message from the computer takes them away, and that is remembered too', async (t) => {
  const b = banco(t); await b.secondo(ID)
  await b.muore(); await b.messaggio(PC); assert.deepEqual(await b.bloccate(), DEL_PC); assert.equal(b.libero(), true)
  await b.muore(); await b.riprende(); assert.deepEqual(await b.bloccate(), DEL_PC); assert.equal(b.libero(), true)
  await b.finisci(); await b.messaggio(ID); await b.muore(); await b.riprende(); assert.deepEqual(await b.bloccate(), DEL_TELEFONO(b), 'the phone again')
})

test('DR-11 the computer\'s message that waited: the turn it starts is the computer\'s, inside the phone\'s turn it frees nothing; with a restart or without', async (t) => {
  const inCoda = async (b) => { await b.secondo(ID); return b.registro.accodaMessaggio(b.sessionId, 'here', [], { dispositivoDelGiro: PC }).coda.voci[0].id }
  for (const riavvio of [false, true]) {
    const b = banco(t); await inCoda(b); if (riavvio) { await b.muore(); await b.riprende(); b.registro.accodaMessaggio(b.sessionId, 'a notice') } // after a restart the queue waits for someone
    assert.ok(b.giri.at(-1).codaMessaggiFn()); assert.deepEqual(await b.bloccate(), DEL_TELEFONO(b), `delivered inside, restart ${riavvio}`); assert.equal(b.libero(), false, `delivered inside, restart ${riavvio}`)
    for (const via of ['send now', 'redirect']) for (const ultimo of ['the computer', 'the phone']) {
      const c = banco(t)
      if (via === 'redirect') { await c.secondo(ID); assert.equal(await c.http('redirect', { messaggio: 'here' }, PC), 'ok') } else {
        assert.equal((await c.registro.inviaDallaCoda(c.sessionId, await inCoda(c))).ok, true)
      }
      assert.deepEqual(await c.bloccate(), DEL_TELEFONO(c), `${via}: until the phone's turn ends`)
      if (ultimo === 'the phone') c.registro.segnaGuida(c.sessionId, 'dispositivo') // it acts after the message was written: the last word is its own
      const [bloccate, libero] = ultimo === 'the phone' ? [DEL_TELEFONO(c), false] : [DEL_PC, true]
      const n = c.giri.length; await c.finisci(); await attendi(); assert.equal(c.giri.length, n + 1, via)
      assert.deepEqual(await c.bloccate(), bloccate, `${via}, ${ultimo}`); assert.equal(c.libero(), libero, `${via}, ${ultimo}`)
      if (riavvio) { await c.muore(); await c.riprende(); assert.deepEqual(await c.bloccate(), bloccate, `${via}, ${ultimo}, after a restart`); assert.equal(c.libero(), libero, `${via}, ${ultimo}`) }
    }
  }
})

/* the phone's turn, with a message of the computer already delivered inside it: the mark is the computer's, the turn is not */
const conUnoConsegnato = async (b) => {
  await b.secondo(ID); assert.equal(await b.http('queue', { messaggio: 'first' }, PC), 'ok'); assert.ok(b.giri.at(-1).codaMessaggiFn())
  assert.deepEqual(await b.bloccate(), DEL_TELEFONO(b), 'delivered inside')
}
const metti = (b, testo) => { const r = b.registro.accodaMessaggio(b.sessionId, testo, [], { dispositivoDelGiro: PC }); return r.coda.voci.at(-1).id }
const invia = async (b, id, chi = PC) => assert.equal(await b.http('queue/invia', { id }, chi), 'ok', JSON.stringify(b.risposta))
const segue = async (b) => { const n = b.giri.length; await b.finisci(); await attendi(); assert.equal(b.giri.length, n + 1, 'a turn follows') }

test('DR-12 the computer\'s redirect and Send now start a turn of the computer, also after a message of its own went into the phone\'s turn; a phone that acts after keeps it', async (t) => {
  for (const via of ['redirect', 'send now']) for (const ultimo of ['the computer', 'the phone']) {
    const b = banco(t); await conUnoConsegnato(b); const detto = `${via}, ${ultimo}`
    if (via === 'redirect') assert.equal(await b.http('redirect', { messaggio: 'second' }, PC), 'ok'); else await invia(b, metti(b, 'second'))
    assert.deepEqual(await b.bloccate(), DEL_TELEFONO(b), `${detto}: until the phone's turn ends`)
    if (ultimo === 'the phone') b.registro.segnaGuida(b.sessionId, 'dispositivo')
    const [bloccate, libero] = ultimo === 'the phone' ? [DEL_TELEFONO(b), false] : [DEL_PC, true]
    await segue(b); assert.deepEqual(await b.bloccate(), bloccate, detto); assert.equal(b.libero(), libero, detto)
    await b.muore(); await b.riprende(); assert.deepEqual(await b.bloccate(), bloccate, `${detto}, after a restart`); assert.equal(b.libero(), libero, `${detto}, after a restart`)
  }
})

test('DR-13 Send now is a gesture of its own: pressed on the computer after a phone acted it is the last word; pressed on the phone it frees nothing', async (t) => {
  for (const consegnato of [false, true]) for (const chi of [PC, ID, '']) {
    const b = banco(t); if (consegnato) await conUnoConsegnato(b); else await b.secondo(ID)
    const id = metti(b, 'second'); b.registro.segnaGuida(b.sessionId, 'dispositivo'); await invia(b, id, chi); await segue(b)
    const detto = `${chi}, delivered ${consegnato}`
    assert.deepEqual(await b.bloccate(), chi === PC ? DEL_PC : DEL_TELEFONO(b), detto); assert.equal(b.libero(), chi === PC, detto)
  }
  /* refused because a phone's redirect waits: the phone's turn comes after, and nothing comes back inside it */
  const b = banco(t); await b.secondo(ID); const id = metti(b, 'second'); b.registro.segnaGuida(b.sessionId, 'dispositivo')
  assert.equal(await b.http('redirect', { messaggio: 'from the phone' }, ID), 'ok'); assert.notEqual(await b.http('queue/invia', { id }, PC), 'ok', 'a redirect waits already')
  await segue(b); assert.ok(b.giri.at(-1).codaMessaggiFn()); assert.deepEqual(await b.bloccate(), DEL_TELEFONO(b), 'refused'); assert.equal(b.libero(), false, 'refused')
  /* the turn is over: the message that waited starts one */
  for (const chi of [PC, ID]) {
    const c = banco(t); await c.secondo(ID); const voce = metti(c, 'second'); c.registro.segnaGuida(c.sessionId, 'dispositivo')
    await c.muore(); await invia(c, voce, chi); assert.deepEqual(await c.bloccate(), chi === PC ? DEL_PC : DEL_TELEFONO(c), `at rest, ${chi}`); assert.equal(c.libero(), chi === PC, `at rest, ${chi}`)
  }
})

test('DR-14 a phone acts after the computer\'s message that waits in its turn: nothing comes back, and who uses only the computer sees no change', async (t) => {
  const b = banco(t); await conUnoConsegnato(b); metti(b, 'second'); b.registro.segnaGuida(b.sessionId, 'dispositivo')
  assert.ok(b.giri.at(-1).codaMessaggiFn()); assert.deepEqual(await b.bloccate(), DEL_TELEFONO(b)); assert.equal(b.libero(), false)
  const c = banco(t); await c.secondo(PC); await invia(c, metti(c, 'one')); await segue(c); assert.deepEqual(await c.bloccate(), DEL_PC); assert.equal(c.libero(), true)
  assert.equal(await c.http('redirect', { messaggio: 'two' }, PC), 'ok'); await segue(c); assert.deepEqual(await c.bloccate(), DEL_PC); assert.equal(c.libero(), true)
})

test('DR-03 THE OTHER WAY: who uses only the computer has no blocked folder and no card more, after any restart', async (t) => {
  for (const [modo, fai] of Object.entries(MODI)) for (const come of ['computer', 'itself']) {
    const b = banco(t); await fai(b, PC)
    for (const volta of [1, 2]) {
      await b.muore(); await b.riprende(come)
      assert.deepEqual(await b.bloccate(), DEL_PC, `${modo}, ${come}, ${volta}`); assert.equal(b.libero(), true, `${modo}, ${come}, ${volta}`)
    }
  }
})

test('DR-04 a device nobody knows any more does not stop the conversation, and its cards stay until the computer writes', async (t) => {
  const b = banco(t); await b.secondo(IGNOTO)
  await b.muore(); await b.riprende(); assert.deepEqual((await b.bloccate())[1], []); assert.equal(b.libero(), false)
  await b.finisci(); await b.messaggio(PC); assert.deepEqual(await b.bloccate(), DEL_PC); assert.equal(b.libero(), true)
})

test('DR-05 a save that fails leaves the more severe one, now and after a restart; the next one that works saves it', async (t) => {
  const b = banco(t, { nasceDa: ID }); await b.finisci()
  b.guasto = (r) => r?.tipo === 'mano'
  await b.messaggio(PC); assert.deepEqual(await b.bloccate(), DEL_TELEFONO(b), 'the computer\'s message was not saved as such')
  await b.muore(); await b.riprende(); assert.deepEqual(await b.bloccate(), DEL_TELEFONO(b), 'after a restart')
  await b.finisci(); b.guasto = null; await b.messaggio(PC); assert.deepEqual(await b.bloccate(), DEL_PC); assert.equal(b.libero(), true)
  await b.muore(); await b.riprende(); assert.deepEqual(await b.bloccate(), DEL_PC, 'and stays')
  const c = banco(t); await c.finisci(); c.guasto = (r) => r?.tipo === 'mano'
  await c.messaggio(ID); assert.deepEqual(await c.bloccate(), DEL_TELEFONO(c), 'the phone holds at once')
  c.guasto = null; await c.finisci(); assert.equal(await c.http('resume', { messaggio: 'go' }, ID), 'ok')
  await c.muore(); await c.riprende(); assert.deepEqual(await c.bloccate(), DEL_TELEFONO(c), 'the second try writes the row')
})

test('DR-06 a journal of before, or a broken field, goes on as it did: no blocked folder, and the card stays', async (t) => {
  for (const messo of ['"other":0', '"dispositivo":42', '"dispositivo":""', '"dispositivo":{}']) {
    const b = banco(t); await b.secondo(ID)
    await b.muore((testo) => { const senza = testo.replace(/"dispositivo":"[^"]*"/gu, messo); assert.notEqual(senza, testo, 'the field was there'); return senza })
    await b.riprende(); assert.deepEqual(await b.bloccate(), DEL_PC, messo); assert.equal(b.libero(), false, messo)
    await b.finisci(); await b.messaggio(PC); assert.equal(b.libero(), true, messo)
  }
})

test('DR-07 a sub-agent keeps after a restart the device it was born with, whoever wrote to its parent since', async (t) => {
  for (const [nasce, poi, atteso] of [[ID, PC, DEL_TELEFONO], [PC, ID, () => DEL_PC]]) {
    const b = banco(t, { nasceDa: nasce }); const padre = b.giri[0]
    const { childId } = await padre.onDelega('read it', undefined, { modalita: 'lettura' })
    b.giri.at(-1).cade(); await attendi(); await b.finisci(padre); for (const g of b.giri) g.finisci(); await attendi()
    await b.messaggio(poi); await b.muore()
    const prima = b.giri.length
    assert.equal(await b.http('delegation/retry', undefined, PC, childId), 'ok'); assert.equal(b.giri.length, prima + 1)
    assert.deepEqual(await b.bloccate(), atteso(b), `born ${nasce}`)
  }
})

test('DR-08 the id is in the journal only: not in the export, in the list, or in what the model gets', async (t) => {
  const b = banco(t); await b.secondo(ID); await b.muore(); await b.riprende()
  assert.ok(b.giornali().some((f) => readFileSync(f, 'utf8').includes(ID)), 'it is saved')
  const lista = await b.chiama({ metodo: 'GET', percorso: '/api/v1/sessions' })
  const { messaggiIniziali, task } = b.giri.at(-1)
  for (const [dove, cosa] of Object.entries({ export: b.registro.esporta(b.sessionId), list: lista, model: { messaggiIniziali, task } })) {
    assert.ok(JSON.stringify(cosa)?.length > 2, dove); assert.equal(JSON.stringify(cosa).includes(ID), false, dove)
  }
})

/* sets a goal nobody reached yet and starts it again, from `chi`: the goal itself starts the next turn */
async function conObiettivo(b, chi) {
  await b.finisci(); const prima = b.giri.length
  const criteri = [{ testo: 'written', verifica: { tipo: 'file', percorso: 'missing.txt', fatto: 'esiste' } }]
  for (const [via, corpo] of [['goal', { testo: 'Write missing.txt', criteri }], ['goal/pausa', {}], ['goal/riprendi', {}]]) assert.equal(await b.http(via, corpo, chi), 'ok', via)
  for (let i = 0; i < 200 && b.giri.length === prima; i += 1) await attendi(2)
  assert.equal(b.giri.length, prima + 1, 'the goal started a turn')
}

test('DR-09 a goal from a device without an id: its turns keep the card and free nobody\'s folders; after a restart too', async (t) => {
  for (const nasce of [PC, ID]) {
    const b = banco(t, { nasceDa: nasce }); await conObiettivo(b, '')
    const atteso = nasce === PC ? DEL_PC : DEL_TELEFONO(b)
    assert.deepEqual(await b.bloccate(), atteso, `${nasce}`); assert.equal(b.libero(), false, `${nasce}`)
    await b.muore(); await b.riprende(); assert.deepEqual(await b.bloccate(), atteso, `${nasce}: after a restart`); assert.equal(b.libero(), false, `${nasce}: after a restart`)
  }
})

test('DR-10 a turn of the goal is whose the goal is, after a restart as before: the phone\'s, or the computer\'s', async (t) => {
  for (const [nasce, chi] of [[PC, ID], [ID, PC], [PC, PC]]) {
    const b = banco(t, { nasceDa: nasce }); await conObiettivo(b, chi)
    const atteso = chi === PC ? DEL_PC : DEL_TELEFONO(b)
    assert.deepEqual(await b.bloccate(), atteso, `${nasce} ${chi}`)
    await b.muore(); await b.riprende(); assert.deepEqual(await b.bloccate(), atteso, `${nasce} ${chi}: after a restart`)
    assert.equal(b.libero(), nasce === PC && chi === PC, `${nasce} ${chi}`)
  }
})
