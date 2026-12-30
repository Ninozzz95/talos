// M5 di Evolution: una versione in quarantena non si attiva da nessuna porta.
// Magazzino (segnaAttiva, segnaBuona, ripristinaVersione), servizio (submit,
// anche con la quarantena arrivata mentre la carta aspetta il sì) e rotta
// «Torna a questa». In ogni caso la versione attiva resta quella di prima.
import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, realpathSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { creaMagazzino, ErroreDelMagazzino } from '../src/evoluzione/magazzino.mjs'
import { creaRegistro } from '../src/evoluzione/registro.mjs'
import { ripristinaVersione } from '../src/evoluzione/versioni.mjs'
import { salvaV1 } from './aiuto/manifesto-v1.mjs'
import { seminaGestione } from './aiuto/evoluzione-gestione-fixture.mjs'
import { rimuoviCartellaDiProvaAttesa } from './aiuto/rimuovi-cartella-di-prova.mjs'

const id = 'crz_deploy01'
const base = id + '/gestione'
const inQuarantena = e => e instanceof ErroreDelMagazzino && e.codice === 'versioneInQuarantena'
const identita = ({ versione, impronta }) => ({ versione, impronta })
const dettaglio = async f => (await f(base)).dati.creazione

function magazzinoDiProva(t) {
  const cartellaDati = realpathSync(mkdtempSync(join(tmpdir(), 'talos-ev-quarantena-')))
  t.after(() => rimuoviCartellaDiProvaAttesa(cartellaDati))
  const registro = creaRegistro({ cartellaDati })
  return { m: creaMagazzino({ cartellaDati, registro }), registro }
}
const aggiungi = (m, n) => salvaV1(m, id, { manifesto: { nome: 'Pagina ' + n, descrizione: 'Nota' }, documento: { n } })

test('M5 magazzino: segnaAttiva e segnaBuona rifiutano la versione in quarantena', async t => {
  const { m } = magazzinoDiProva(t)
  await aggiungi(m, 1)
  await aggiungi(m, 2)
  await m.segnaAttiva(id, 1)
  await m.quarantena(id, 2, 'prova')
  assert.deepEqual(m.puntatori(id).quarantena, [2])
  await assert.rejects(m.segnaAttiva(id, 2), inQuarantena)
  await assert.rejects(m.segnaAttiva(id, 2, { origine: 'ritorno', da: 1 }), inQuarantena)
  await assert.rejects(m.segnaBuona(id, 2), inQuarantena)
  assert.equal(m.puntatori(id).attiva, 1)
  assert.equal(m.storia(id).voci.some(v => v.versione === 2 && ['attiva', 'buona'].includes(v.tipo)), false)
})

test('M5 magazzino: ripristinaVersione verso la quarantena si ferma prima del registro', async t => {
  const { m, registro } = magazzinoDiProva(t)
  await aggiungi(m, 1)
  await aggiungi(m, 2)
  await m.segnaAttiva(id, 2)
  await m.quarantena(id, 1, 'prova')
  const righe = registro.leggi().righe.length
  const v = { versione: 1, impronta: 'sha256:' + '0'.repeat(64), hashRicevuta: 'h', ricevuta: { improntaPolitica: null } }
  await assert.rejects(ripristinaVersione({ id, da: 2, v, origine: 'ritorno', foto: registro.fotografia(), registro,
    segnaAttiva: m.segnaAttiva }), inQuarantena)
  assert.equal(registro.leggi().righe.length, righe)
  assert.equal(m.puntatori(id).attiva, 2)
})

test('M5 servizio: submit di una versione in quarantena non apre la carta e non attiva', async t => {
  const b = await seminaGestione(t, { vuota: true })
  await b.aggiungi(id, { intento: 'Deploy 1' })
  b.avanza(1000)
  await b.aggiungi(id, { intento: 'Deploy 2' }, false)
  const s = b.servizio
  await s.magazzino.quarantena(id, 2, 'prova')
  let chiesto = false
  const r = await s.submit({ idCreazione: id, versione: 2, chiediApprovazioneFn: async () => { chiesto = true; return true } })
  assert.equal(r.ok, false)
  assert.equal(chiesto, false)
  assert.equal(s.magazzino.puntatori(id).attiva, 1)
})

test('M5 servizio: la quarantena arrivata durante la carta blocca il sì', async t => {
  const b = await seminaGestione(t, { vuota: true })
  await b.aggiungi(id, { intento: 'Deploy 1' })
  b.avanza(1000)
  await b.aggiungi(id, { intento: 'Deploy 2' }, false)
  const s = b.servizio
  const r = await s.submit({ idCreazione: id, versione: 2, chiediApprovazioneFn: async () => {
    await s.magazzino.quarantena(id, 2, 'prova'); return true } })
  assert.deepEqual([r.ok, r.codice], [false, 'VERSIONE_NON_VALIDA'])
  assert.equal(s.magazzino.puntatori(id).attiva, 1)
  assert.equal(s.registro.leggi().righe.some(x => x.evento.tipo === 'creazione.attivata' && x.evento.versione === 2), false)
})

test('M5 rotta «Torna a questa»: la versione in quarantena resta ferma, l’attiva non cambia', async t => {
  const b = await seminaGestione(t, { vuota: true })
  for (const n of [1, 2]) { await b.aggiungi(id, { intento: 'Deploy ' + n }); b.avanza(1000) }
  const s = b.servizio
  const f = b.api()
  const prima = await dettaglio(f)
  assert.equal(prima.versioni[0].puoTornare, true)
  await s.magazzino.quarantena(id, 1, 'prova')
  const c = await dettaglio(f)
  assert.equal(c.versioni[0].puoTornare, false)
  const corpo = { versione: c.versione, impronta: c.impronta, revisione: c.revisione, destinazione: identita(prima.versioni[0]) }
  const r = await f(base + '/torna', corpo)
  assert.equal(r.stato, 409)
  assert.match(JSON.stringify(r), /STATO_NON_VALIDO/)
  assert.equal((await dettaglio(f)).attiva, 2)
  assert.equal(s.magazzino.puntatori(id).attiva, 2)
  assert.equal(s.magazzino.storia(id).voci.some(v => v.tipo === 'attiva' && v.versione === 1 && v.origine === 'ritorno'), false)
})
