// «Delete permanently» on the server: the card is asked in full access too, and nothing is touched without a yes.
// The request crosses the real HTTP app and the real session registry; no socket is opened.
import test from 'node:test'
import assert from 'node:assert/strict'
import { Readable } from 'node:stream'
import { mkdtempSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { createHttpApp } from '../src/http-app.mjs'
import { ORIGINE_REMOTA } from '../src/origine-remota.mjs'
import { createSessionRegistry } from '../src/session-registry.mjs'
import { creaPorteDellEvoluzione } from '../src/evoluzione/servizio.mjs'
import { salvaV1 } from './aiuto/manifesto-v1.mjs'
import { rimuoviCartellaDiProva } from './aiuto/rimuovi-cartella-di-prova.mjs'

const pc = 'a'.repeat(64)
const passo = () => new Promise(resolve => setImmediate(resolve))
const finche = async quando => {
  for (let i = 0; i < 500 && !quando(); i++) await new Promise(r => setTimeout(r, 2))
  return quando()
}

/** Every file of the store with its content, so that «untouched» means byte by byte. */
function fotografia(cartella) {
  const file = readdirSync(cartella, { recursive: true, withFileTypes: true }).filter(x => x.isFile())
  return Object.fromEntries(file.map(x => join(x.parentPath, x.name)).sort().map(p => [p, readFileSync(p, 'base64')]))
}

/** A creation called «Casa mia», archived, in a chat with full access. */
async function archiviata(t) {
  const cartellaDati = mkdtempSync(join(tmpdir(), 'talos-elimina-'))
  const p = creaPorteDellEvoluzione({ cartellaDati, accesoOra: () => true })
  let run
  const sessionRegistry = createSessionRegistry({ ...p.perNucleo, cartellaStore: join(cartellaDati, 'sessioni'),
    guardaWorkspaceFn: () => () => {}, modello: 'finto', chiave: 'finta', cartellaEsisteFn: () => true,
    preparaEsecuzioneFn: () => ({ cartella: cartellaDati, comandoProva: null, task: { id: 'task', consegna: 'Crea la pagina' } }),
    avviaSessioneFn: input => {
      run = input
      input.onEvento({ type: 'RunStarted', threadId: 't', runId: 'giro1' })
      return new Promise(() => {})
    } })
  t.after(async () => { await p.servizio.ferma(); await sessionRegistry.chiudi?.(); rimuoviCartellaDiProva(cartellaDati) })
  const { sessionId } = sessionRegistry.avvia('task', { permessiScelto: 'Full access', modalitaOperativaScelta: 'normale' })
  const handler = createHttpApp({ senzaGettone: 'prove', staticHandler: async () => null, sessionRegistry, ...p.perHttp, gettoneFinestraPC: pc })
  const http = async (path, corpo, { remoto } = {}) => {
    const body = corpo && JSON.stringify(corpo)
    const req = Object.assign(Readable.from(body ? [Buffer.from(body)] : []), {
      method: body ? 'POST' : 'GET', url: '/api/v1/' + path, socket: { localPort: 5182, remoteAddress: '127.0.0.1' },
      headers: { host: '127.0.0.1:5182', origin: 'http://127.0.0.1:5182', 'sec-fetch-site': 'same-origin',
        'x-talos-finestra-pc': pc, 'content-type': 'application/json', 'content-length': String(Buffer.byteLength(body ?? '')) },
    })
    if (remoto) req[ORIGINE_REMOTA] = { dispositivoId: 'telefono' }
    const fine = Promise.withResolvers()
    handler(req, { setHeader() {}, writeHead(status) { this.status = status }, end(b) { fine.resolve({ status: this.status, ...JSON.parse(String(b)) }) } })
    return fine.promise
  }
  const crea = args => run.onCreazioniFn(args)
  const { id } = await crea({ action: 'propose', intento: 'Una pagina per la casa' })
  assert.equal((await crea({ action: 'write', id, source: 'root = Pagina("Casa mia", [Testo("Stato")])' })).ok, true)
  assert.equal((await crea({ action: 'submit', id })).ok, true)
  const pending = () => sessionRegistry.domandaInAttesa(sessionId, { daFinestraPC: true })
  const approva = approvato => http('sessions/' + sessionId + '/approve', { requestId: pending().requestId, approvato })
  assert.ok(await finche(() => pending()?.requestId))
  assert.equal((await approva(true)).status, 200)
  await passo()
  const gestione = 'creazioni/' + id + '/gestione'
  const leggi = async () => (await http(gestione)).data?.creazione
  const comando = async (nome, extra) => {
    const { versione, impronta, revisione } = await leggi()
    return http(gestione + '/' + nome, { versione, impronta, revisione }, extra)
  }
  assert.equal((await comando('archivia')).status, 200)
  const { magazzino } = p.servizio
  const eventi = []
  t.after(sessionRegistry.iscriviti(sessionId, e => eventi.push(e.name), 0, { daFinestraPC: true }))
  return { id, http, gestione, leggi, comando, pending, approva, sessionRegistry, sessionId, magazzino, eventi,
    ferma: () => p.servizio.ferma(), file: () => fotografia(magazzino.cartella) }
}

test('DELETE-FULL-01 full access still waits for the person, and the card names the creation', async t => {
  const b = await archiviata(t)
  const prima = b.file()
  assert.equal((await b.comando('elimina-per-sempre')).status, 202)
  for (let i = 0; i < 20; i++) await passo()
  const { azione } = b.pending()
  assert.equal(azione.tipo, 'creazione.elimina')
  assert.equal(azione.nome, 'Casa mia')
  assert.equal(azione.soloSuQuestoPC, true)
  assert.equal(azione.cancellazioneCritica, true)
  assert.deepEqual(b.file(), prima)
  assert.equal((await b.approva(true)).status, 200)
  assert.ok(await finche(() => !b.magazzino.storia(b.id).versioni?.length && Object.keys(b.file()).length < Object.keys(prima).length))
  assert.equal((await b.http(b.gestione)).status, 404)
})

test('DELETE-NO-01 a refused card leaves every file as it was', async t => {
  const b = await archiviata(t)
  const prima = b.file()
  assert.equal((await b.comando('elimina-per-sempre')).status, 202)
  assert.equal((await b.approva(false)).status, 200)
  for (let i = 0; i < 20; i++) await passo()
  assert.deepEqual(b.file(), prima)
  assert.equal((await b.leggi()).stato, 'ARCHIVIATA')
  assert.equal(b.pending(), null)
})

test('DELETE-CLOSED-01 closing the chat with the card open deletes nothing', async t => {
  const b = await archiviata(t)
  const prima = b.file()
  assert.equal((await b.comando('elimina-per-sempre')).status, 202)
  assert.ok(b.pending()?.requestId)
  assert.equal(b.sessionRegistry.chiudiSessione(b.sessionId).ok, true)
  for (let i = 0; i < 20; i++) await passo()
  assert.deepEqual(b.file(), prima)
  assert.equal((await b.leggi()).stato, 'ARCHIVIATA')
  assert.equal(b.pending(), null)
})

test('DELETE-STOP-01 stopping the server with the card open deletes nothing', async t => {
  const b = await archiviata(t)
  const prima = b.file()
  assert.equal((await b.comando('elimina-per-sempre')).status, 202)
  await b.ferma()
  for (let i = 0; i < 20; i++) await passo()
  assert.deepEqual(b.file(), prima)
})

test('DELETE-SHARED-01 an object another creation names stays, the rest goes', async t => {
  const b = await archiviata(t)
  const { magazzino: m, id } = b
  const [{ documento, manifesto }] = m.puntatori(id).versioni
  const altra = 'crz_condivisa'
  const suo = { createSurface: { ...m.prendiJson(documento).createSurface, surfaceId: altra + '.principale.1.pagina.1' } }
  await salvaV1(m, altra, { manifesto: { prove: { fascicolo: documento, esito: 'verde', controlli: 0 } }, documento: suo })
  const condiviso = m.prendi(documento)
  assert.equal((await b.comando('elimina-per-sempre')).status, 202)
  assert.equal((await b.approva(true)).status, 200)
  const esiti = ['talos.creazione.eliminata', 'talos.creazione.approvazioneFallita']
  assert.ok(await finche(() => b.eventi.some(x => esiti.includes(x))))
  assert.deepEqual(b.eventi.filter(x => esiti.includes(x)), ['talos.creazione.eliminata'])
  assert.throws(() => m.prendi(manifesto), { code: 'oggettoMancante' })
  assert.deepEqual(m.prendi(documento), condiviso)
  assert.deepEqual(m.ispezionaVersione(altra, 1).documento, suo)
})

test('DELETE-PHONE-01 a phone cannot start the delete', async t => {
  const b = await archiviata(t)
  const prima = b.file()
  assert.equal((await b.comando('elimina-per-sempre', { remoto: true })).status, 403)
  await passo()
  assert.equal(b.pending(), null)
  assert.deepEqual(b.file(), prima)
})
