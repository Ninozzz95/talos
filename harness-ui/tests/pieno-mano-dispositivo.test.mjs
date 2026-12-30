/*
 * Full access without a card, the cures of the adversarial review of 20/12/2026: the mark «a device steers this conversation» is saved
 * with the conversation and set by EVERY route a device can steer with; a person writing on the computer clears it; three researches in a
 * row at most; a folder that holds passwords, a whole disk, the home or the network keeps its card.
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { appendFileSync, mkdtempSync, mkdirSync, readFileSync, readdirSync, realpathSync, writeFileSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { join, parse } from 'node:path'
import { createSessionRegistry } from '../src/session-registry.mjs'
import { createHttpApp } from '../src/http-app.mjs'
import { creaChiamataInterna } from '../src/remoto/chiamata-interna.mjs'
import { OPERAZIONI_HTTP } from '../src/remoto/operazioni.mjs'
import { rimuoviCartellaDiProvaAttesa } from './aiuto/rimuovi-cartella-di-prova.mjs'

const ID = 'abcd1234efgh5678'
const PERSONA = { autore: 'persona', dispositivoDelGiro: null }

function banco(t, { permessi = 'Full access' } = {}) {
  const radice = realpathSync.native(mkdtempSync(join(tmpdir(), 'talos-mano-')))
  const store = join(radice, 'store'); const progetto = join(radice, 'progetto')
  mkdirSync(store); mkdirSync(progetto)
  const b = { giri: [], registro: null, sessionId: null, store }
  const registri = []
  b.nuovoRegistro = () => {
    const r = createSessionRegistry({
      modello: 'm', chiave: 'k', cartellaStore: store, cartellaEsisteFn: () => true, fiduciaDellaCartellaFn: () => true, guardaWorkspaceFn: () => () => {},
      preparaEsecuzioneFn: (id) => ({ cartella: progetto, comandoProva: null, task: { id, consegna: 'x' } }),
      preparaEsecuzioneLiberaFn: (_c, { cartellaLibera, consegna }) => ({ cartella: cartellaLibera, comandoProva: null, task: { consegna, consegnaCorta: consegna } }),
      avviaSessioneFn: (input) => { b.giri.push(input); const n = b.giri.length; input.onEvento({ type: 'RunStarted', threadId: 't', runId: `r${n}` })
        return new Promise((ok) => { input.finisci = () => { input.onEvento({ type: 'RunFinished', threadId: 't', runId: `r${n}`, outcome: { type: 'success' }, result: {} }); ok({ ok: true, esito: { detto: 'ok', comeFinita: 'concluso', messaggiFinali: [{ role: 'user', content: 'x' }, { role: 'assistant', content: 'ok' }] } }) } }) },
    })
    registri.push(r); b.registro = r
    return r
  }
  b.finisci = async () => { for (const g of b.giri) g.finisci(); await b.registro.attendiAssestamento?.(b.sessionId); for (let i = 0; i < 20; i += 1) await new Promise((ok) => setTimeout(ok, 5)) }
  b.riavvia = async (cambia = null) => { await b.finisci(); await b.registro.chiudi?.({ attesaMassimaMs: 500 }); cambia?.(); await b.nuovoRegistro().ripristina() }
  b.riprendi = (opzioni = {}, testo = 'go on') => { const r = b.registro.resume(b.sessionId, testo, [], opzioni); assert.equal(r?.erroreAvvio, undefined, JSON.stringify(r)) }
  b.libero = () => b.giri.at(-1).onRicercaAvvia.senzaCartaFn()
  b.righe = () => readdirSync(store, { recursive: true }).filter((f) => String(f).endsWith('.jsonl') && String(f).includes(b.sessionId)).map((f) => join(store, String(f)))
  t.after(async () => { for (const g of b.giri) g.finisci(); for (const r of registri) await r.chiudi?.({ attesaMassimaMs: 500 }); await rimuoviCartellaDiProvaAttesa(radice) })
  b.nuovoRegistro()
  b.sessionId = b.registro.avvia('task', { permessiScelto: permessi, modalitaOperativaScelta: 'normale', dispositivoDelGiro: null }).sessionId
  return b
}

test('PM-01 after a restart the answer to a question goes on as the device\'s turn; a message from the computer clears it, and that too is remembered', async (t) => {
  const b = banco(t)
  assert.equal(b.libero(), true, 'born on the computer')
  await b.finisci(); b.riprendi({ dispositivoDelGiro: ID, autore: 'persona' }); assert.equal(b.libero(), false)
  await b.riavvia(); b.riprendi()
  assert.equal(b.libero(), false, 'restart: the saved mark')
  await b.finisci(); b.riprendi(PERSONA); assert.equal(b.libero(), true, 'the person wrote on the computer')
  await b.riavvia(); b.riprendi()
  assert.equal(b.libero(), true, 'restart: born and steered from the computer')
})

test('PM-02 a conversation of before, without the field, or with a broken one, counts as a device\'s until the person writes here', async (t) => {
  for (const rotta of [false, true]) {
    const b = banco(t)
    await b.riavvia(() => {
      const file = b.righe(); assert.ok(file.length > 0)
      for (const f of file) {
        writeFileSync(f, readFileSync(f, 'utf8').split('\n').map((r) => r.replace(/"mano":\{[^}]*\},?/u, '')).join('\n'))
        if (rotta) appendFileSync(f, `${JSON.stringify({ tipo: 'mano', mano: { guida: 'me' } })}\n`)
      }
    })
    b.riprendi(); assert.equal(b.libero(), false, `broken ${rotta}`)
    await b.finisci(); b.riprendi(PERSONA); assert.equal(b.libero(), true)
  }
})

test('PM-03 what is not a person on the computer never clears the mark: a notice, a goal, a delivery from the queue', async (t) => {
  const b = banco(t)
  b.registro.segnaGuida(b.sessionId, 'dispositivo'); assert.equal(b.libero(), false)
  for (const opzioni of [{}, { dispositivoDelGiro: null }, { ...PERSONA, notificaObiettivo: true }, { ...PERSONA, consegnaCoda: true }, { ...PERSONA, notificaDelega: true }]) {
    await b.finisci(); b.registro.resume(b.sessionId, 'go on', [], opzioni)
    assert.equal(b.libero(), false, JSON.stringify(opzioni))
  }
})

test('PM-04 research: three in a row for the conversation, then the card; only a person\'s message starts the count again', async (t) => {
  const b = banco(t)
  assert.deepEqual([b.libero(), b.libero(), b.libero(), b.libero()], [true, true, true, false])
  await b.finisci(); b.riprendi(); assert.equal(b.libero(), false, 'an automatic follow-up')
  await b.riavvia(); b.riprendi(); assert.equal(b.libero(), false, 'a restart')
  await b.finisci(); b.riprendi(PERSONA); assert.equal(b.libero(), true)
  for (const [permessi] of [['On request'], ['Workspace write']]) assert.equal(banco(t, { permessi }).libero(), false, permessi)
})

test('PM-05 a fork keeps the mark and the count of the conversation it comes from', async (t) => {
  const b = banco(t)
  b.libero(); b.libero(); b.libero(); await b.finisci()
  const f = await b.registro.forka(b.sessionId, { dispositivoDelGiro: null })
  assert.ok(f?.sessionId, JSON.stringify(f))
  const prima = b.sessionId
  b.sessionId = f.sessionId; assert.equal(b.giri.length, 2, 'a fork starts its own turn'); assert.equal(b.libero(), false, 'the count')
  await b.finisci(); b.sessionId = prima; b.riprendi(PERSONA); b.registro.segnaGuida(prima, 'dispositivo'); await b.finisci()
  b.sessionId = (await b.registro.forka(prima, { dispositivoDelGiro: null })).sessionId; assert.equal(b.giri.length, 4); assert.equal(b.libero(), false, 'the mark')
})

function ponte(t, b) {
  const app = createHttpApp({ senzaGettone: 'prove', staticHandler: async () => null, sessionRegistry: b.registro, listaTaskDisponibili: () => [] })
  const chiama = creaChiamataInterna({ httpApp: app, porta: 1 })
  return (metodo, percorso, corpo, remoto = true) => chiama({ metodo, percorso, corpo, ...(remoto ? { origineRemota: { dispositivoId: ID } } : {}) }).then((v) => v, (e) => ({ errore: e.code }))
}

/* Every operation of the bridge that writes on a conversation is either here or it steers: a new one is asked to choose. */
const NON_GUIDANO = ['session.rename', 'session.pin', 'session.delete', 'session.undo', 'session.undo.redo', 'session.mcp.test', 'session.process.remove', 'session.process.background']
const FERMANO = ['session.stop', 'session.close', 'session.process.stop', 'session.delegation.pause', 'session.context.job.cancel']
test('PM-06 every operation a device can steer with marks the conversation: from the real list of the bridge', async (t) => {
  const b = banco(t); const visti = []
  const finto = { ...b.registro, segnaGuida: (id, guida) => visti.push([id, guida]) }
  const chiama = ponte(t, { ...b, registro: finto })
  const argomenti = { sessionId: 'x1', processId: 'p1', messageId: 'm1', turno: '1', turnId: '1', serverId: 's1', compactionId: 'c1', compattazioneId: 'c1', azione: 'pause', action: 'pause', jobId: 'j1', versionId: 'v1', factId: 'f1', runId: 'r1', researchId: 'r1', id: 'x1', epochId: 'e1' }
  let provate = 0
  for (const [nome, op] of Object.entries(OPERAZIONI_HTTP)) {
    if (!/^session\.(?!library|git)/u.test(nome) || op.metodo === 'GET') continue
    let percorso; try { percorso = op.percorso(argomenti) } catch { continue }
    if (!percorso.startsWith('/api/v1/sessions/x1/')) continue
    if (percorso.includes('/git/') || percorso.includes('/context/jobs') && op.metodo === 'DELETE') continue
    visti.length = 0; provate += 1
    await chiama(op.metodo, percorso, {})
    const atteso = NON_GUIDANO.includes(nome) || FERMANO.includes(nome) ? [] : [['x1', nome === 'session.settings' ? 'livello' : 'dispositivo']]
    assert.deepEqual(visti, atteso, `${nome} ${percorso}`)
    visti.length = 0; await chiama(op.metodo, percorso, {}, false)
    assert.deepEqual(visti, [], `${nome} from the computer`)
  }
  assert.ok(provate >= 25, `${provate} operations`)
})

test('PM-07 the answer, the plan and the settings from a device keep the card; the level changed back on the computer clears only its own mark', async (t) => {
  for (const percorso of ['question', 'plan-decision', 'approve', 'queue', 'goal', 'retry']) {
    const b = banco(t); const chiama = ponte(t, b)
    await chiama('POST', `/api/v1/sessions/${b.sessionId}/${percorso}`, {})
    assert.equal(b.libero(), false, percorso)
    await chiama('POST', `/api/v1/sessions/${b.sessionId}/settings`, { permessi: 'Full access' }, false)
    assert.equal(b.libero(), false, `${percorso}: the level is not a message`)
  }
  const b = banco(t, { permessi: 'On request' }); const chiama = ponte(t, b)
  const su = await chiama('POST', `/api/v1/sessions/${b.sessionId}/settings`, { permessi: 'Full access' })
  assert.equal(su?.errore, undefined, JSON.stringify(su))
  assert.equal(b.libero(), false, 'raised from a device')
  await b.registro.aggiornaImpostazioni(b.sessionId, { permessi: 'Full access' }, { origine: { tipo: 'modello' } })
  assert.equal(b.libero(), false, 'the model is not the person')
  await b.riavvia(); b.riprendi(); assert.equal(b.libero(), false, 'also after a restart')
  await ponte(t, b)('POST', `/api/v1/sessions/${b.sessionId}/settings`, { permessi: 'Full access' }, false)
  assert.equal(b.libero(), true, 'the person chose the level on the computer')
})

test('PM-08 a person who queues or redirects on the computer has written; a device that does it marks, also when its message is delivered later', async (t) => {
  const b = banco(t); const guida = () => b.libero()
  b.registro.segnaGuida(b.sessionId, 'dispositivo')
  await b.registro.reindirizza(b.sessionId, 'left', { dispositivoDelGiro: null }); assert.equal(guida(), false, 'redirect here: it still waits for the old turn to end')
  await b.finisci(); assert.equal(b.giri.length, 2, 'the redirected turn'); assert.equal(guida(), true)
  assert.equal((await b.registro.reindirizza(b.sessionId, 'right', { dispositivoDelGiro: ID })).ok, true); await b.finisci(); await b.riavvia(); b.riprendi()
  assert.equal(guida(), false, 'redirect from a device, after a restart')
  await b.registro.accodaMessaggio(b.sessionId, 'here', [], { dispositivoDelGiro: null }); assert.equal(guida(), false, 'queue here: it still waits')
  assert.ok(b.giri.at(-1).codaMessaggiFn()); assert.equal(guida(), false, 'delivered inside the turn of that device: still its turn')
  await b.finisci(); b.riprendi(PERSONA); assert.equal(guida(), true, 'a turn of the computer')
  await b.registro.accodaMessaggio(b.sessionId, 'there', [], { dispositivoDelGiro: ID }); assert.equal(guida(), false, 'queue from a device')
})

test('PM-09 the folders whose card stays: the home and what holds it, a disk, credentials, browsers, the network, a blocked one', async () => {
  const { cartellaConLaCarta } = await import('../src/remoto/telefoni-in-pieno.mjs')
  const casa = homedir(); const dentro = join(casa, 'progetti', 'app')
  for (const p of [casa, join(casa, '..'), parse(casa).root, join(casa, '.ssh'), join(casa, '.ssh', 'keys'), join(casa, '.aws'), '\\\\server\\share\\app', '//server/share', '\\\\?\\UNC\\server\\share', '\\\\wsl.localhost\\Ubuntu\\home\\x',
    ...(process.platform === 'win32' ? [join(casa, 'AppData'), join(casa, 'AppData', 'Roaming', 'Mozilla', 'Firefox'), casa.toUpperCase()] : [])]) assert.equal(cartellaConLaCarta(p, []), true, p)
  for (const p of [dentro, join(casa, 'Desktop', 'x'), join(tmpdir(), 'x')]) assert.equal(cartellaConLaCarta(p, []), false, p)
  const blocco = (percorso) => [{ percorso, bloccata: true }]
  for (const p of [dentro, join(dentro, 'src'), join(dentro, '..')]) assert.equal(cartellaConLaCarta(p, blocco(dentro)), true, p)
  assert.equal(cartellaConLaCarta(dentro, [{ percorso: dentro, bloccata: false }]), false, 'allowed, not blocked')
  assert.equal(cartellaConLaCarta(`${dentro}-2`, blocco(dentro)), false, 'a neighbour with a longer name')
  for (const strano of [undefined, null, '']) assert.equal(cartellaConLaCarta(strano, []), true, 'unknown: the card')
})

test('PM-10 a yes to the folder\'s trust from a device marks the conversation, a no or one from the computer does not', async (t) => {
  for (const [fidata, remoto, libero] of [[true, true, false], [false, true, true], [true, false, true]]) {
    const b = banco(t)
    const fiduciaCartelle = { stato: () => null, imposta: async (_c, f) => f }
    const registro = { ...b.registro, cartellaPerLaFiducia: () => ({ ok: true, cartella: 'C:/x' }), riapplicaFiducia: () => ({}), fidaSkillDellaCartella: async () => {} }
    const app = createHttpApp({ senzaGettone: 'prove', staticHandler: async () => null, sessionRegistry: registro, listaTaskDisponibili: () => [], fiduciaCartelle })
    const r = await creaChiamataInterna({ httpApp: app, porta: 1 })({ metodo: 'POST', percorso: '/api/v1/folder-trust', corpo: { sessionId: b.sessionId, fidata }, ...(remoto ? { origineRemota: { dispositivoId: ID } } : {}) })
    assert.ok(r, 'the route answered')
    assert.equal(b.libero(), libero, `${fidata} ${remoto}`)
  }
})
