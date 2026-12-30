/* 0.2.10, last round of 22/12: the Windows service that talks to the chip is turned off (0x80284010). That says nothing about the chip,
 * so TALOS stops and only offers «try again»: no software signature, not even when it was already chosen in this same start. */
import test from 'node:test'
import assert from 'node:assert/strict'
import * as FIRMATORE from '../src/evoluzione/firmatore.mjs'
import { CAUSE_DELLA_FIRMA } from '../src/evoluzione/cause-della-firma.mjs'
import { apriPorta, nuovoAvvio, scena, OCCUPATO, SENZA_CHIP, SERVIZIO_SPENTO } from './aiuto/evoluzione-chip-finto.mjs'

const FERMO = ['tpm-errore', 'tpm-servizio-spento', ['riprova'], null]
const breve = d => [d.stato, d.motivo, d.scelte, d.custodia]
const rifiutato = e => e?.codice === 'nessun-rifiuto'
/** A start where the software was chosen because there was no chip, and then the service went off. */
async function sceltoPoiSpento(t) {
  const s = scena(t, SENZA_CHIP)
  await s.porta.scegli('crea')
  assert.equal((await s.porta.scegli('software')).stato, 'firmatore-software')
  s.chip.guasto = SERVIZIO_SPENTO
  await s.porta.avvia()
  assert.deepEqual(breve(s.porta.stato()), FERMO)
  assert.equal(s.porta.firmatore(), null)
  return s
}

for (const gesto of ['controlla', 'crea']) {
  test(`EVC4-1 service off, ${gesto}: only «try again», and the software gesture is refused`, async t => {
    const { chip, porta, software } = scena(t, SERVIZIO_SPENTO)
    assert.deepEqual(breve(await porta.scegli(gesto)), FERMO)
    await assert.rejects(() => porta.scegli('software'), rifiutato)
    assert.deepEqual(breve(await porta.scegli('riprova')), FERMO)
    assert.equal(software(), false)
    assert.deepEqual(chip.chiamate.filter(a => a === 'proteggi' || a === 'svela'), [])
  })
}

test('EVC4-1 software chosen, service off, service on with a good chip: the chip signs', async t => {
  const { chip, porta } = await sceltoPoiSpento(t)
  await assert.rejects(() => porta.scegli('software'), rifiutato, 'the refusal from before the service went off is over')
  chip.guasto = null
  const r = await porta.scegli('riprova')
  assert.deepEqual([r.stato, r.custodia, porta.firmatore().custodia], ['tpm', 'tpm', 'tpm'])
})

test('EVC4-1 software chosen, service off, service on with no chip: the old choice is gone, it takes a new gesture', async t => {
  const { chip, porta } = await sceltoPoiSpento(t)
  chip.guasto = SENZA_CHIP
  const r = await porta.scegli('riprova')
  assert.deepEqual(breve(r), ['tpm-errore', 'tpm-assente', ['riprova', 'software'], null])
  assert.equal(porta.firmatore(), null)
  assert.equal((await porta.scegli('software')).custodia, 'software')
})

test('EVC4-1 the service goes off between the question and the software gesture: no software signature', async t => {
  const { chip, porta, software } = scena(t, SENZA_CHIP)
  await porta.scegli('crea')
  chip.guasto = SERVIZIO_SPENTO
  assert.deepEqual(breve(await porta.scegli('software')), FERMO)
  assert.equal(software(), false)
})

test('EVC4-1 a chip that answered before, then the service off: the service is the cause, and only «try again»', async t => {
  const { chip, porta } = scena(t, OCCUPATO)
  await porta.scegli('crea')
  chip.guasto = SERVIZIO_SPENTO
  assert.deepEqual(breve(await porta.scegli('crea')), FERMO)
})

test('EVC4-1 the service is on again: «try again» makes the key and signs with the chip', async t => {
  const { chip, porta } = scena(t, SERVIZIO_SPENTO)
  await porta.scegli('crea')
  chip.guasto = null
  assert.equal((await porta.scegli('riprova')).stato, 'tpm')
})

test('EVC4-1 a key already listed on this PC and the service off: the cause is the service, all the rest stays, and no «try again» makes a key', async t => {
  const { dati, chip, porta, software } = scena(t, null)
  assert.equal((await porta.scegli('crea')).stato, 'tpm')
  const M = await nuovoAvvio(), dopo = apriPorta(dati, chip, M)
  chip.guasto = SERVIZIO_SPENTO
  chip.chiamate.length = 0
  for (const gesto of ['controlla', 'riprova']) {
    const r = await dopo.scegli(gesto)
    assert.deepEqual([...breve(r), r.chiaveRegistrata], ['tpm-errore', 'chiave-tpm-registrata', ['riprova'], null, true], gesto)
    assert.deepEqual(r.avviso, M.AVVISO_TPM_REGISTRATO, gesto)
    assert.deepEqual(r.causa, CAUSE_DELLA_FIRMA.servizioSpento, gesto)
  }
  await assert.rejects(() => dopo.scegli('software'), e => e?.codice === 'chiave-registrata')
  assert.equal(software(), false)
  assert.deepEqual([...new Set(chip.chiamate)], ['apri'])
  chip.guasto = SENZA_CHIP
  assert.deepEqual((await dopo.scegli('riprova')).causa, CAUSE_DELLA_FIRMA.registrata, 'the chip that is really missing keeps its own cause')
})

test('EVC4-1 the notice no longer offers the software; it and the cause say what to check if the service is not in the list', async t => {
  const { en, it } = FIRMATORE.AVVISO_TPM_SERVIZIO_SPENTO
  assert.doesNotMatch(en, /use the software|software signer/iu)
  assert.doesNotMatch(it, /usare il firmatore|firmatore software/iu)
  const { causa } = await scena(t, SERVIZIO_SPENTO).porta.scegli('crea')
  for (const testo of [en, causa.en]) assert.ok(testo.includes('If you do not find it in the Services app, check that the chip is turned on in the startup settings of the PC.'))
  for (const testo of [it, causa.it]) assert.ok(testo.includes('Se nell’app Servizi non lo trovi, controlla che il chip sia acceso nelle impostazioni di avvio del PC.'))
})
