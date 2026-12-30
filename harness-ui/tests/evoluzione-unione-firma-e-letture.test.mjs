/* 0.2.10, 22/12: the signature work (C) and the internal reads (B1) meet in `creaServizioCreazioni`. Here both run together on the real
 * Evolution ports: a merge that keeps only one side turns these red. Names and folders are made up; the signer is a fake one. */
import test from 'node:test'
import assert from 'node:assert/strict'
import { generateKeyPairSync } from 'node:crypto'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { CODICI_DELLE_CREAZIONI } from '../src/creazioni-http.mjs'
import { chiaveDelDispositivo } from '../src/evoluzione/firme.mjs'
import { creaPorteDellEvoluzione } from '../src/evoluzione/servizio.mjs'
import { TETTI_LETTURE } from '../src/evoluzione/tetti.mjs'
import { rimuoviCartellaDiProva } from './aiuto/rimuovi-cartella-di-prova.mjs'

/** The real ports with one creation on. `firma.usa` is null (no signer chosen) until a test sets the function that signs. */
async function avvio(t) {
  const cartellaDati = mkdtempSync(join(tmpdir(), 'talos-ev-unione-'))
  const firma = { usa: null, tentate: 0 }
  const fine = []
  const finto = { chiave: chiaveDelDispositivo(generateKeyPairSync('ec', { namedCurve: 'P-256' }).publicKey), custodia: 'software',
    firma: () => { firma.tentate += 1; return firma.usa() } }
  const porta = { stato: () => ({ stato: 'tpm', avviso: null, motivo: null, scelte: [], custodia: 'tpm', chiaveRegistrata: true }),
    scegli: async () => {}, avvia: async () => {}, firmatore: () => (firma.usa ? finto : null) }
  const evoluzione = creaPorteDellEvoluzione({ cartellaDati, accesoOra: () => true, firmatore: porta })
  t.after(async () => {
    for (const f of fine) f()
    await evoluzione.ferma({ attesaMassimaMs: 5_000 })
    rimuoviCartellaDiProva(cartellaDati)
  })
  const ospite = evoluzione.perNucleo.ospiteCreazioniFn
  const { prefisso, rispondi } = evoluzione.perHttp.creazioni
  const politicaCreazione = () => ({ livelloAccesso: 'accesso-pieno' })
  const chiedi = (resto, corpo) => rispondi({ method: corpo ? 'POST' : 'GET', percorso: prefisso + resto, corpo, politicaCreazione, daFinestraPC: true, fontiLetture: {} })
  async function invia(nome, chiediApprovazione) {
    const contesto = { livelloAccesso: 'su-richiesta', sessionId: 'qui', messaggioDelGiro: () => 'ora', chiediApprovazione }
    const { id } = await ospite({ action: 'propose', intento: nome }, contesto)
    await ospite({ action: 'write', id, source: `root = Pagina("${nome}", [Testo("Stato")])` }, contesto)
    assert.equal((await ospite({ action: 'submit', id }, contesto)).ok, true)
    return id
  }
  const id = await invia('Server di casa', async () => true)
  await evoluzione.servizio.svuota()
  const { creazione } = (await chiedi(`/${id}`)).dati
  const { impronta } = creazione.versioni.find(v => v.versione === creazione.attiva)
  return { evoluzione, firma, fine, chiedi, invia, leggiIgnota: () => chiedi(`/${id}/letture`, { impronta, id: 'ignota' }),
    rifiuti: () => evoluzione.servizio.registro.leggi().righe.filter(r => r.evento.tipo === 'lettura.rifiutata') }
}

test('EVU-1 a refused read with a chip that stopped signing: the row is there without a signature, and the state says it', async t => {
  const s = await avvio(t)
  s.firma.usa = async () => { throw new Error('chip') }
  const r = await s.leggiIgnota()
  assert.deepEqual([r.stato, r.errore.code], [403, 'LETTURA_NON_DICHIARATA'])
  assert.equal(s.firma.tentate, 1, 'the signer of the person was asked')
  assert.deepEqual(s.rifiuti().map(x => [x.evento.codice, x.firma]), [['LETTURA_NON_DICHIARATA', null]])
  assert.equal((await s.chiedi('/gestione/firmatore')).dati.firmaMancata, true)
  assert.equal(s.evoluzione.servizio.registro.verifica().ok, true)
})

test('EVU-2 the 1.5 s of the shutdown hold for the sends and for the counts of the refused reads together', { timeout: 30_000 }, async t => {
  const attesaMassimaMs = 1_500 // what server.mjs gives; EVC4-7 runs that line as it is
  assert.ok(attesaMassimaMs < TETTI_LETTURE.msDiChiusuraDeiConti, 'the bound of the counts alone is longer: the shorter one must win')
  const s = await avvio(t)
  for (let i = 0; i < 3; i += 1) assert.equal((await s.leggiIgnota()).stato, 403)
  assert.equal(s.rifiuti().length, 1, 'one row, two counted')
  // a signature that never comes: the send holds the registry, so the counts cannot be written either
  const mai = new Promise((_, rifiuta) => { s.fine.push(() => rifiuta(new Error('end of the test'))) })
  mai.catch(() => {})
  await s.invia('Orari treni', async () => { s.firma.usa = () => mai; return true })
  while (!s.firma.tentate) await new Promise(r => setImmediate(r))

  const detti = []
  t.mock.method(console, 'error', (...a) => { detti.push(a.join(' ')) })
  // no real time: the timers move only with `tick`, and `performance.now`, which the counts subtract, stands still. `setImmediate` stays real
  const giro = () => new Promise(r => setImmediate(r))
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const adesso = t.mock.method(performance, 'now', () => 0)
  let esito = 'still waiting'
  s.evoluzione.ferma({ attesaMassimaMs }).then(e => { esito = e })
  await giro()
  t.mock.timers.tick(attesaMassimaMs - 1)
  await giro()
  const unMsPrima = esito
  t.mock.timers.tick(1)
  await giro()
  const allaScadenza = esito
  t.mock.timers.reset()
  adesso.mock.restore()
  assert.equal(unMsPrima, 'still waiting', 'at 1,499 ms the shutdown is not over')
  assert.notEqual(allaScadenza, 'still waiting', 'at 1,500 ms it is over, for the sends and for the counts')
  assert.deepEqual([allaScadenza.scaduta, allaScadenza.rimasti, allaScadenza.contiNonScritti], [true, 1, 1])
  assert.match(detti.join('\n'), /shutdown: 1 count of refused refreshes not written/u)
  // the signature fails at last: the send ends, the late count arrives once and the ledger is whole
  for (const f of s.fine) f()
  await s.evoluzione.servizio.svuota()
  const limite = performance.now() + 10_000
  while (s.rifiuti().length < 2 && performance.now() < limite) await new Promise(r => setTimeout(r, 25))
  assert.deepEqual(s.rifiuti().map(r => [r.evento.ripetuti, r.evento.soloConto]), [[undefined, undefined], [2, true]])
  assert.equal(s.evoluzione.servizio.registro.verifica().ok, true)
})

test('EVU-3 the codes of the signer and those of the reads all reach the screen with their own name', () => {
  const firmatore = ['FIRMATORE_ASSENTE', 'FIRMATORE_NON_DISPONIBILE', 'SCELTA_NON_VALIDA', 'CONFERMA_MANCANTE', 'NESSUN_RIFIUTO', 'CHIAVE_REGISTRATA',
    'REGISTRO_ILLEGGIBILE', 'TPM_ERRORE', 'TPM_ASSENTE', 'CHIAVE_TPM_RIFIUTATA', 'DPAPI_MUTO', 'CHIAVE_SOFTWARE_DIVERSA']
  const letture = ['LETTURA_NON_DICHIARATA', 'LETTURA_SENZA_ESECUTORE', 'LETTURA_SCARTATA', 'LETTURA_NON_RIUSCITA', 'LETTURA_SOLO_SUL_PC',
    'CHAT_ORIGINE_ASSENTE', 'CREAZIONE_SPENTA', 'TROPPE_LETTURE']
  assert.deepEqual([...firmatore, ...letture].filter(c => !CODICI_DELLE_CREAZIONI.has(c)), [])
})
