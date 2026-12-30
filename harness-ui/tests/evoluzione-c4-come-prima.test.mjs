/* 0.2.10, last round of 22/12: «not with software as before» is said only when software really signed a step. The proof is the history
 * itself (evoluzione/registro.jsonl), so it holds after a restart too. The real register signs, over a fake chip. */
import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import * as FIRMATORE from '../src/evoluzione/firmatore.mjs'
import { creaRegistro } from '../src/evoluzione/registro.mjs'
import { apriPorta, nuovoAvvio, scena } from './aiuto/evoluzione-chip-finto.mjs'

const COME_PRIMA = /as before|already signed|come prima|già firmati/iu
const registroDi = (dati, porta) => creaRegistro({ cartellaDati: dati, firmatore: () => porta.firmatore() })
async function colSoftware(t) {
  const s = scena(t)
  await s.porta.scegli('crea')
  assert.equal((await s.porta.scegli('software')).stato, 'firmatore-software')
  return s
}
const torna = chip => { chip.guasto = null; chip.dentro = chip.nuova() }

for (const riavvio of [false, true]) {
  const quando = riavvio ? 'at the next start' : 'in the same start'
  test(`EVC4-4 software chosen but nothing signed with it, the key appears ${quando}: no «as before»`, async t => {
    const { dati, chip, porta } = await colSoftware(t)
    torna(chip)
    const M = riavvio ? await nuovoAvvio() : FIRMATORE
    const r = await (riavvio ? apriPorta(dati, chip, M) : porta).scegli('controlla')
    assert.deepEqual([r.stato, r.motivo, r.softwareUsato], ['tpm', 'chiave-comparsa', false])
    assert.deepEqual(r.avviso, FIRMATORE.AVVISO_CHIAVE_COMPARSA)
  })

  test(`EVC4-4 a step was signed with software, the key appears ${quando}: «as before», and the old steps keep their signature`, async t => {
    const { dati, chip, porta } = await colSoftware(t)
    const riga = await registroDi(dati, porta).aggiungi({ tipo: 'prova.passo' })
    assert.equal(riga.firma.custodia, 'software')
    torna(chip)
    const M = riavvio ? await nuovoAvvio() : FIRMATORE
    const r = await (riavvio ? apriPorta(dati, chip, M) : porta).scegli('controlla')
    assert.deepEqual([r.stato, r.motivo, r.softwareUsato], ['tpm', 'chiave-comparsa', true])
    assert.deepEqual(r.avviso, FIRMATORE.AVVISO_CHIAVE_COMPARSA_DOPO_SOFTWARE)
  })
}

test('EVC4-4 steps without a signature, or signed by another key, are not steps signed with software', async t => {
  const { dati, chip, porta } = scena(t)
  const registro = registroDi(dati, porta)
  await registro.aggiungi({ tipo: 'prova.senzaFirma' })
  await porta.scegli('crea')
  await porta.scegli('software')
  torna(chip)
  assert.equal((await porta.scegli('controlla')).softwareUsato, false)
})

test('EVC4-4 a history that cannot be read is no proof that software never signed, nor that it did: «not known»', async t => {
  const { dati, chip, porta } = await colSoftware(t)
  mkdirSync(join(dati, 'evoluzione', 'registro.jsonl'))
  torna(chip)
  assert.equal((await porta.scegli('controlla')).softwareUsato, null)
})

test('EVC4-4 the two phrases, in both languages', () => {
  const { AVVISO_CHIAVE_COMPARSA: mai, AVVISO_CHIAVE_COMPARSA_DOPO_SOFTWARE: dopo } = FIRMATORE
  for (const l of ['en', 'it']) {
    assert.doesNotMatch(mai[l], COME_PRIMA)
    assert.match(dopo[l], COME_PRIMA)
  }
})
