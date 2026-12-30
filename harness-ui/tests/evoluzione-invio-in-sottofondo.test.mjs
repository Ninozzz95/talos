// @ts-check
/**
 * The «Activate» card of Evolution runs in the background (`attrezzo.mjs`, `gestione.mjs`): the tool answers the model at once and the
 * card waits for the person. Since the lock on `quota.sqlite` waits asynchronously (82ad21e74), that background work lasts longer than one
 * turn of the event loop. Two declared hooks of the service wait for it, never a timer:
 * - `svuota()`: every background job finished; `svuota({ fermaAllaCarta: true })`: every job finished or waiting for the person;
 * - `ferma()`: shutdown. New sends are refused, the open cards are released as interrupted, the jobs finish, with a bound.
 * The server calls `ferma` while it shuts down, before the session store closes: no transaction on `quota.sqlite` stays open at exit.
 * Shape of Hermes: background tasks in a set with discard on done, re-drained with a bound at shutdown
 * (hermes-agent-2026-12-02/gateway/platforms/base.py:4538-4556, api_server_runs.py:924-926).
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, mkdtempSync, readdirSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL, fileURLToPath } from 'node:url'
import { creaPorteDellEvoluzione } from '../src/evoluzione/servizio.mjs'
import { _porteConLaCostante } from '../src/evoluzione/interruttore.mjs'
import { verificaCatena } from '../src/evoluzione/registro.mjs'
import { seminaGestione } from './aiuto/evoluzione-gestione-fixture.mjs'
import { rimuoviCartellaDiProva } from './aiuto/rimuovi-cartella-di-prova.mjs'

const RADICE = fileURLToPath(new URL('..', import.meta.url))
const pagina = 'root = Pagina("Server di casa", [Testo("Stato")])'

/** Every file under the data folder whose name ends with `-journal`: a transaction left open (SQLite rollback journal). */
const giornali = (cartella) => readdirSync(cartella, { recursive: true }).map(String).filter(n => n.endsWith('-journal'))

function banco(t, chiediApprovazione) {
  const cartellaDati = mkdtempSync(join(tmpdir(), 'talos-invio-'))
  const porte = creaPorteDellEvoluzione({ cartellaDati, accesoOra: () => true })
  t.after(async () => { await porte.ferma(); rimuoviCartellaDiProva(cartellaDati) })
  const ospite = porte.perNucleo.ospiteCreazioniFn
  const contesto = { livelloAccesso: 'su-richiesta', sessionId: 'qui', messaggioDelGiro: () => 'ora', chiediApprovazione }
  const invia = async () => {
    const p = await ospite({ action: 'propose', intento: 'Server di casa' }, contesto)
    assert.equal(p.ok, true, p.testo)
    assert.equal((await ospite({ action: 'write', id: p.id, source: pagina }, contesto)).ok, true)
    assert.equal((await ospite({ action: 'submit', id: p.id }, contesto)).ok, true)
    return p.id
  }
  const registro = () => readFileSync(join(cartellaDati, 'evoluzione', 'registro.jsonl'), 'utf8')
  return { cartellaDati, porte, invia, registro }
}

test('EVO-INVIO-01 shutdown during a send: the activation is written whole, no journal, the chain holds', async t => {
  const b = banco(t, async () => true)
  const id = await b.invia()
  // Before the cure the service had no `ferma` and the server did not wait: the card was still writing when the process exited.
  const esito = await b.porte.ferma({ attesaMassimaMs: 30_000 })
  assert.equal(esito.scaduta, false)
  assert.ok(esito.attesi >= 1, 'the send was in flight and was waited for')
  assert.deepEqual(giornali(b.cartellaDati), [], 'no transaction left open on quota.sqlite')
  assert.equal(b.porte.servizio.scheda(id).attiva, 1, 'the yes became an activation before the exit')
  const catena = verificaCatena(b.registro())
  assert.deepEqual([catena.ok, catena.rotte, catena.troncata], [true, [], false])
  const tipi = b.registro().split('\n').filter(Boolean).map(r => JSON.parse(r).evento?.tipo)
  assert.ok(tipi.includes('creazione.attivata'), `the activation row is in the register: ${tipi}`)
})

test('EVO-INVIO-02 shutdown while the card waits for the person: released as interrupted, recorded, nothing activated, bounded', async t => {
  let aperta = 0
  const b = banco(t, () => { aperta += 1; return new Promise(() => {}) }) // the person never answers
  const id = await b.invia()
  await b.porte.servizio.svuota({ fermaAllaCarta: true })
  assert.equal(aperta, 1, 'the card is open: nothing else is writing')
  const esito = await b.porte.ferma({ attesaMassimaMs: 30_000 })
  assert.equal(esito.scaduta, false, 'an open card does not hold the shutdown')
  assert.deepEqual(giornali(b.cartellaDati), [])
  const scheda = b.porte.servizio.scheda(id)
  assert.equal(scheda.attiva ?? null, null)
  assert.equal(scheda.erroreApprovazione, 'APPROVAZIONE_FALLITA', 'the interrupted card is told, not lost')
  assert.equal(verificaCatena(b.registro()).ok, true)
})

test('EVO-INVIO-03 after ferma a new send is refused and writes nothing', async t => {
  const b = banco(t, async () => true)
  await b.porte.ferma()
  const prima = existsSync(join(b.cartellaDati, 'evoluzione', 'registro.jsonl')) ? b.registro() : ''
  const esito = await b.porte.servizio.submit({ idCreazione: 'crz_abcdef', versione: 1, chiediApprovazioneFn: async () => true })
  assert.deepEqual(esito, { ok: false, codice: 'SPEGNIMENTO' })
  assert.equal(existsSync(join(b.cartellaDati, 'evoluzione', 'registro.jsonl')) ? b.registro() : '', prima)
})

test('EVO-INVIO-04 svuota waits for the real end of a background send (no timer)', async t => {
  let risposta = /** @type {(v: boolean) => void} */ (() => {})
  const b = banco(t, () => new Promise(r => { risposta = r }))
  const id = await b.invia()
  await b.porte.servizio.svuota({ fermaAllaCarta: true })
  let finito = false
  const tutto = b.porte.servizio.svuota().then(() => { finito = true })
  await new Promise(r => setImmediate(r))
  assert.equal(finito, false, 'svuota() waits for the job parked on the card')
  risposta(true)
  await tutto
  assert.equal(b.porte.servizio.scheda(id).attiva, 1)
  assert.deepEqual(giornali(b.cartellaDati), [])
})

test('EVO-INVIO-05 the hook reaches the server: the switch keeps ferma, the port registers it, the shutdown awaits it', async () => {
  const cartella = mkdtempSync(join(tmpdir(), 'talos-invio-porte-'))
  try {
    const porte = await _porteConLaCostante(true, { acceso: () => true, env: { TALOS_DESKTOP_DATA_DIR: cartella } })
    assert.equal(typeof porte.ferma, 'function', 'interruttore.mjs passes ferma on')
    const porta = await import(`${pathToFileURL(join(RADICE, 'src', 'porta-evoluzione.mjs')).href}?invio=1`)
    porta.registraPorteEvoluzione(porte)
    assert.equal(porta.porteEvoluzione().ferma, porte.ferma, 'porta-evoluzione.mjs keeps ferma')
    await porte.ferma()
  } finally { rimuoviCartellaDiProva(cartella) }
  const server = readFileSync(join(RADICE, 'server.mjs'), 'utf8')
  const spegnimento = server.slice(server.indexOf('const shutdown = async ('), server.indexOf("process.once('SIGINT', shutdown)"))
  const ferma = spegnimento.indexOf('await evoluzione.ferma?.(')
  assert.ok(ferma > 0, 'the shutdown awaits Evolution')
  assert.ok(ferma < spegnimento.indexOf('sessionRegistry.chiudi('), 'before the session store closes, so the last events are flushed')
})

test('EVO-INVIO-06 the restore card from management is tracked too: svuota waits for the answer, ferma counts it', async t => {
  const id = 'crz_deploy01'
  const base = id + '/gestione'
  const identita = ({ versione, impronta }) => ({ versione, impronta })
  const altra = { politicaCreazione: () => ({ livelloAccesso: 'su-richiesta' }) }
  const b = await seminaGestione(t, { vuota: true })
  for (let i = 1; i <= 2; i++) { await b.aggiungi(id, { intento: 'Deploy ' + i }); b.avanza(1000) }
  const f = b.api(), s = b.servizio
  const c = (await f(base, undefined, altra)).dati.creazione
  assert.equal(c.versioni[0].richiedeCarta, true, 'the older version needs a new card under the changed policy')
  const gate = Promise.withResolvers()
  const r = await f(base + '/torna', { ...identita(c), revisione: c.revisione, destinazione: identita(c.versioni[0]) },
    { ...altra, richiediRipresaCreazione: () => ({ ok: true, risposta: gate.promise }) })
  assert.equal(r.stato, 202)
  let finito = false
  const tutto = s.svuota().then(() => { finito = true })
  await s.svuota({ fermaAllaCarta: true })
  assert.equal(finito, false, 'the restore job is declared: svuota() is still waiting for the person')
  gate.resolve({ approvato: true, si: true })
  await tutto
  assert.equal(s.scheda(id).attiva, 1)
  const esito = await s.ferma()
  assert.equal(esito.attesi, 1, 'exactly the restore card went through the hook')
  assert.equal(esito.scaduta, false)
})
