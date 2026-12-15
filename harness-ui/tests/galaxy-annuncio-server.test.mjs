/*
 * Galaxy V2, cura 5 dei lotti 5-6 (revisione accesso giro 4, ROSSO r1; giudice v3301): cosa decide DAVVERO il server per la sessione che la
 * Galaxy fa nascere in Accesso pieno senza carta, e cosa legge il client per l'annuncio. Copiata da `server-casa.test.mjs` del revisore
 * (REV4-E1, REV4-E2) e allargata alla riga dell'elenco `GET /api/v1/sessions`, la fonte da cui la porta avvia della Galaxy (legacy/app.js)
 * prende l'istantanea della sessione nata: `permessi`, `pienoTrattenuto`, `cartellaNonFidata`, `fiduciaDaChiedere`.
 * Stesso banco di tests/fiducia-cartella-giro-3-bis.test.mjs: casa finta, store in una cartella temporanea, registro e rotta veri; niente
 * chiavi, niente dati veri.
 */
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, realpathSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'

import { creaFiduciaCartelle, opzioniFiduciaPerIlRegistro } from '../src/fiducia-cartelle.mjs'
import { createSessionRegistry } from '../src/session-registry.mjs'
import { createHttpApp } from '../src/http-app.mjs'
import { creaChiamataInterna } from '../src/remoto/chiamata-interna.mjs'

const temp = (p) => realpathSync(mkdtempSync(join(tmpdir(), p)))
const pausa = (ms = 80) => new Promise((r) => { setTimeout(r, ms) })
function banco(t) {
  const dati = temp('gx-ann-casa-'); const casa = join(dati, 'nino'); mkdirSync(casa, { recursive: true })
  const progetto = join(dati, 'progetto'); mkdirSync(progetto, { recursive: true })
  const store = creaFiduciaCartelle({ file: join(temp('gx-ann-fid-'), 'fiducia-cartelle.json'), avvisa: () => {}, casaFn: () => casa })
  const registro = createSessionRegistry({ cartellaStore: temp('gx-ann-store-'), modello: 'm', chiave: 'k', guardaWorkspaceFn: () => () => {}, cartellaEsisteFn: () => true,
    ...opzioniFiduciaPerIlRegistro(store),
    preparaEsecuzioneLiberaFn: (_c, { cartellaLibera, consegna }) => ({ cartella: cartellaLibera, comandoProva: null, task: { consegna, consegnaCorta: consegna } }),
    avviaSessioneFn: async (input) => { input.onEvento({ type: 'RunStarted', threadId: 't1', runId: 'r1' }); return new Promise(() => {}) } })
  t.after(() => registro.chiudi())
  const httpApp = createHttpApp({ senzaGettone: 'prove', staticHandler: async () => null, sessionRegistry: registro, fiduciaCartelle: store })
  const chiama = creaChiamataInterna({ httpApp, porta: 4983 })
  const leggiLibera = (cartellaLibera) => chiama({ metodo: 'GET', percorso: `/api/v1/folder-trust?${new URLSearchParams({ cartellaLibera })}` }).then((r) => r.dati)
  const salva = (cartellaLibera, fidata) => chiama({ metodo: 'POST', percorso: '/api/v1/folder-trust', corpo: { cartellaLibera, fidata } }).then((r) => r.dati)
  const riga = async (sessionId) => (await chiama({ metodo: 'GET', percorso: '/api/v1/sessions' })).dati?.items?.find((x) => x.sessionId === sessionId) ?? null
  return { casa, progetto, registro, leggiLibera, salva, riga }
}
/* ciò che la porta avvia della Galaxy prende dalla riga (legacy/app.js, `istantaneaDellaNata`) */
const campi = (r) => ({ permessi: r?.permessi, pienoTrattenuto: r?.pienoTrattenuto === true, cartellaNonFidata: r?.cartellaNonFidata === true })

test('GALAXY-ANN-SRV-01 (REV4-E2) cartella utente: la rotta dice soloPerLaConversazione e la sessione nata in Accesso pieno è trattenuta, anche nella riga dell elenco', async (t) => {
  const b = banco(t)
  const letta = await b.leggiLibera(b.casa)
  assert.equal(letta.fidata, null); assert.equal(letta.soloPerLaConversazione, true)
  const { sessionId } = b.registro.avviaLibero({ cartellaLibera: b.casa, consegna: 'ciao', permessi: 'Full access' })
  await pausa()
  const ist = b.registro.impostazioniCorrenti(sessionId)
  assert.equal(ist.permessi, 'On request'); assert.equal(ist.pienoTrattenuto, true); assert.equal(ist.fiduciaDaChiedere, true)
  assert.deepEqual(campi(await b.riga(sessionId)), { permessi: 'On request', pienoTrattenuto: true, cartellaNonFidata: false })
})
test('GALAXY-ANN-SRV-02 (REV4-E1) cartella mai chiesta (la lettura della Galaxy è fallita): nata in Accesso pieno = trattenuta; la riga lo dice', async (t) => {
  const b = banco(t)
  const { sessionId } = b.registro.avviaLibero({ cartellaLibera: b.progetto, consegna: 'ciao', permessi: 'Full access' })
  await pausa()
  assert.equal(b.registro.impostazioniCorrenti(sessionId).permessi, 'On request')
  assert.deepEqual(campi(await b.riga(sessionId)), { permessi: 'On request', pienoTrattenuto: true, cartellaNonFidata: false })
})
test('GALAXY-ANN-SRV-03 cartella fidata: Accesso pieno, non trattenuta; col No: Chiede prima, non fidata, trattenuta (la riga come l istantanea)', async (t) => {
  const b = banco(t)
  await b.salva(b.progetto, true)
  const si = b.registro.avviaLibero({ cartellaLibera: b.progetto, consegna: 'ciao', permessi: 'Full access' }).sessionId
  await pausa()
  assert.deepEqual(campi(await b.riga(si)), { permessi: 'Full access', pienoTrattenuto: false, cartellaNonFidata: false })
  const altra = join(b.progetto, '..', 'altra'); mkdirSync(altra, { recursive: true })
  await b.salva(altra, false)
  const no = b.registro.avviaLibero({ cartellaLibera: altra, consegna: 'ciao', permessi: 'Full access' }).sessionId
  await pausa()
  assert.deepEqual(campi(await b.riga(no)), { permessi: 'On request', pienoTrattenuto: true, cartellaNonFidata: true })
  const ist = b.registro.impostazioniCorrenti(no)
  assert.deepEqual(campi(ist), campi(await b.riga(no)))
})
