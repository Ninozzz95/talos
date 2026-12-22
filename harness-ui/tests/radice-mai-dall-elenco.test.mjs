/*
 * Cura 0.2.9 (giudice 19/12/2026 08:20, diagnosi M8): una conversazione aperta dall'ELENCO dei progetti (`cartellaId`, cioè
 * TALOS_HARNESS_UI_PROJECT_DIRS o il progetto di serie) in «Accesso pieno» lavorava sulla RADICE DEL DISCO, mentre la carta della
 * fiducia aveva chiesto e approvato solo la cartella del progetto. Il ramo (a) di `cartellaEffettivaPerPermessi` (03/09) allargava a
 * `parse(base).root`; la carta del «disco intero, solo per questa conversazione» (giro 3-bis) non compariva, perché la fiducia si legge
 * sulla cartella di partenza.
 * Cura: il permesso decide cosa TALOS fa DENTRO la cartella, mai QUALE cartella. Come Codex (`codex-rs/protocol/src/protocol.rs:1441`,
 * `DangerFullAccess` non sposta la cwd scelta) e Hermes (`tools/terminal_tool.py:850`, la cartella di lavoro è quella configurata, il
 * modo delle approvazioni non la cambia). Chi vuole il disco intero lo sceglie come cartella e la carta 3-bis lo dice.
 * Niente chiavi, niente dati veri: cartelle temporanee, kernel finto.
 */
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, realpathSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, parse } from 'node:path'
import test from 'node:test'

import { creaFiduciaCartelle, opzioniFiduciaPerIlRegistro } from '../src/fiducia-cartelle.mjs'
import { createSessionRegistry } from '../src/session-registry.mjs'

const temp = (p) => realpathSync(mkdtempSync(join(tmpdir(), p)))
const pausa = (ms = 60) => new Promise((r) => { setTimeout(r, ms) })

/** Registro vero con lo store della fiducia vero; `cartellaId: '0'` è il progetto dell'elenco. Ogni giro finisce subito. */
function banco(t, { progetto = temp('talos-radice-elenco-'), cartellaStore = temp('talos-radice-store-'),
  fileFiducia = join(temp('talos-radice-fid-'), 'fiducia-cartelle.json'), casa = join(temp('talos-radice-casa-'), 'nino') } = {}) {
  mkdirSync(casa, { recursive: true })
  const store = creaFiduciaCartelle({ file: fileFiducia, avvisa: () => {}, casaFn: () => casa })
  const corse = []
  const registro = createSessionRegistry({ cartellaStore, modello: 'm', chiave: 'k', guardaWorkspaceFn: () => () => {}, cartellaEsisteFn: () => true,
    ...opzioniFiduciaPerIlRegistro(store),
    preparaEsecuzioneLiberaFn: (_c, { cartellaId, cartellaLibera, consegna }) => ({ cartella: cartellaLibera ?? (cartellaId === '0' ? progetto : null), comandoProva: null, task: { consegna, consegnaCorta: consegna } }),
    avviaSessioneFn: async (input) => {
      corse.push(input)
      input.onEvento({ type: 'RunStarted', threadId: `t${corse.length}`, runId: `r${corse.length}` })
      input.onEvento({ type: 'RunFinished' })
      return { ok: true, esito: { esito: 'completato', motivo: 'fine', messaggiFinali: [{ role: 'user', content: 'x' }, { role: 'assistant', content: 'ok' }] } }
    } })
  t.after(() => registro.chiudi())
  return { progetto, cartellaStore, fileFiducia, casa, store, registro, corse }
}

test('RADICE ROSSA — progetto dell\'elenco fidato + Accesso pieno: la sessione lavora nel progetto, la cartella della carta è quella usata', async (t) => {
  const b = banco(t)
  await b.store.imposta(b.progetto, true)
  const carta = b.registro.cartellaPerLaFiducia({ cartellaId: '0' })
  assert.equal(carta.cartella, b.progetto, 'premessa: la carta chiede del progetto')
  assert.equal(carta.soloPerLaConversazione, undefined, 'premessa: un progetto si fida per sempre')
  const { sessionId } = b.registro.avviaLibero({ cartellaId: '0', consegna: 'lavora', permessi: 'Full access' })
  await pausa()
  assert.equal(b.registro.impostazioniCorrenti(sessionId)?.permessi, 'Full access', 'premessa: il progetto fidato concede l\'Accesso pieno')
  assert.equal(b.corse[0].cartella, b.progetto, 'il nucleo riceve il progetto, mai la radice del disco')
  assert.equal(b.registro.cartellaDi(sessionId), carta.cartella, 'la cartella in cui si lavora è quella che la carta ha nominato')
  assert.notEqual(b.registro.cartellaDi(sessionId), parse(b.progetto).root)
})

test('RADICE ROSSA — progetto dell\'elenco: alzare a Accesso pieno dopo non sposta la cartella sulla radice', async (t) => {
  const b = banco(t)
  await b.store.imposta(b.progetto, true)
  const { sessionId } = b.registro.avviaLibero({ cartellaId: '0', consegna: 'lavora', permessi: 'Read only' })
  await pausa()
  await b.registro.aggiornaImpostazioni(sessionId, { permessi: 'Full access' })
  await pausa(20)
  assert.equal(b.registro.impostazioniCorrenti(sessionId)?.permessi, 'Full access', 'premessa: alzata')
  assert.equal(b.registro.cartellaDi(sessionId), b.progetto, 'Accesso pieno resta nel progetto')
})

test('RADICE ROSSA — una conversazione dell\'elenco salvata prima della cura (cartellaGiaScelta:false) riprende nel progetto, non sulla radice', async (t) => {
  const b = banco(t)
  await b.store.imposta(b.progetto, true)
  const { sessionId } = b.registro.avviaLibero({ cartellaId: '0', consegna: 'lavora', permessi: 'Full access' })
  await pausa()
  await b.registro.chiudi()
  const b2 = banco(t, { progetto: b.progetto, cartellaStore: b.cartellaStore, fileFiducia: b.fileFiducia, casa: b.casa })
  await b2.registro.ripristina()
  await pausa()
  assert.equal(b2.registro.impostazioniCorrenti(sessionId)?.permessi, 'Full access', 'premessa: ripresa in Accesso pieno')
  assert.equal(b2.registro.cartellaDi(sessionId), b.progetto, 'ripresa nel progetto, mai il disco intero')
})

test('AL CONTRARIO — il disco intero scelto a mano: la carta 3-bis lo nomina («solo per questa conversazione») e la sessione lavora lì', async (t) => {
  const b = banco(t)
  const radice = parse(b.progetto).root
  const carta = b.registro.cartellaPerLaFiducia({ cartellaLibera: radice })
  assert.equal(carta.cartella, radice)
  assert.equal(carta.soloPerLaConversazione, true, 'la carta del disco intero compare ancora')
  const { sessionId } = b.registro.avviaLibero({ cartellaLibera: radice, consegna: 'lavora', permessi: 'Full access' })
  await pausa()
  assert.equal(b.registro.cartellaDi(sessionId), radice, 'chi sceglie il disco intero ci lavora, come la carta ha detto')
  assert.equal(b.registro.impostazioniCorrenti(sessionId)?.permessi, 'On request', 'senza il sì solo per questa conversazione il disco intero è trattenuto')
})
