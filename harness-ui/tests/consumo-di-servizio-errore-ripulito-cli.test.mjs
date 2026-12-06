/*
 * Giudice v3017 (01/12/2026): il nucleo dev'essere uguale fra PC e CLI. La pulizia del testo d'errore di una chiamata al modello
 * (voce g del quinto giro del computer use, commit dc4709b96 della candidata 0.2.6) vive nel costruttore unico
 * `kernel/consumo-di-servizio.mjs`: queste prove la fissano anche nella CLI, con un «Bearer sk-…» in un corpo d'errore.
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  testoDellErroreRipulito, dettaglioDellErroreDelModello, TESTO_ERRORE_MASSIMO, CAUSE_DI_ERRORE,
} from '../src/kernel/consumo-di-servizio.mjs'

const CHIAVE = 'sk-or-v1-' + 'a1b2c3d4e5f6'.repeat(5)

test('CDS-CLI-01: un «Bearer sk-…» in un corpo d errore esce mascherato', () => {
  const corpo = `401 Unauthorized: {"error":"invalid key","echo":"Authorization: Bearer ${CHIAVE}"}`
  const t = testoDellErroreRipulito(new Error(corpo))
  assert.ok(!t.includes(CHIAVE), t)
  assert.ok(!t.includes('a1b2c3d4e5f6'), t)
  assert.match(t, /redacted/u)
  assert.match(t, /401 Unauthorized/u)
})

test('CDS-CLI-02: Bearer da solo, x-api-key e una sk- corta perdono il valore', () => {
  const t = testoDellErroreRipulito(`bad request bearer ${CHIAVE} x-api-key: segreto123 key sk-ab12`)
  assert.ok(!t.includes(CHIAVE) && !t.includes('segreto123') && !t.includes('sk-ab12'), t)
})

test('CDS-CLI-03: il testo resta entro 500 caratteri dopo la pulizia', () => {
  assert.equal(TESTO_ERRORE_MASSIMO, 500)
  const t = testoDellErroreRipulito('x'.repeat(30_000))
  assert.equal([...t].length, 500)
})

test('CDS-CLI-04: stato HTTP e causa; il testo del dettaglio è già ripulito', () => {
  assert.deepEqual([...CAUSE_DI_ERRORE], ['http', 'rete', 'scadenza', 'fermato'])
  const errore = Object.assign(new Error(`Authorization: Bearer ${CHIAVE}`), { stato: 401 })
  const d = dettaglioDellErroreDelModello(errore)
  assert.equal(d.causaErrore, 'http')
  assert.equal(d.httpStatus, 401)
  assert.ok(!d.erroreTesto.includes(CHIAVE), d.erroreTesto)
  assert.equal(dettaglioDellErroreDelModello(new Error('ECONNRESET')).causaErrore, 'rete')
  assert.equal(dettaglioDellErroreDelModello(new Error('x'), { scaduto: true }).causaErrore, 'scadenza')
  assert.equal(dettaglioDellErroreDelModello(Object.assign(new Error('x'), { status: 500 }), { fermatoDallaPersona: true }).causaErrore, 'fermato')
  assert.equal(testoDellErroreRipulito(null), '')
})

test('CDS-CLI-05: un gettone opaco dopo Bearer e il valore di x-api-key si tolgono anche senza forma di chiave', () => {
  const t = testoDellErroreRipulito('upstream said: bearer OpaqueTok3n9Zq and header x-api-key=Valore0paco77 rejected')
  assert.ok(!t.includes('OpaqueTok3n9Zq'), t)
  assert.ok(!t.includes('Valore0paco77'), t)
  assert.match(t, /Bearer \[redacted\]/u)
  assert.equal(testoDellErroreRipulito(undefined), '')
})

test('CDS-CLI-06: una sk- corta da sola e le forme condivise (GitHub) si tolgono', () => {
  const corta = testoDellErroreRipulito('quota exceeded for sk-ab12 today')
  assert.ok(!corta.includes('sk-ab12'), corta)
  const gh = 'ghp_' + 'Z9y8X7w6V5u4'.repeat(3)
  const t = testoDellErroreRipulito(`forbidden ${gh} end`)
  assert.ok(!t.includes(gh), t)
})
