/* 0.2.10, last round of 22/12: the door says WHY the chip gave no key, in plain words (`causa`), next to the notice and beside the
 * software choice for as long as it holds. Two cases may mean that someone changed something: a refused key, a chip seen before. */
import test from 'node:test'
import assert from 'node:assert/strict'
import * as FIRMATORE from '../src/evoluzione/firmatore.mjs'
import { apriPorta, nuovoAvvio, cng, scena, MANCA, OCCUPATO, RIFIUTATA, SENZA_CHIP, SERVIZIO_SPENTO } from './aiuto/evoluzione-chip-finto.mjs'

const TECNICHE = /TPM|DPAPI|BIOS|UEFI|firmware|hash|ES256|chiave-|0x[0-9a-f]+|cng|undefined|\bnull\b/iu
const CAMBIATA = { en: /someone may have/iu, it: /qualcuno potrebbe/iu }
/** Each case: how it is reached from an empty folder, and its own words. */
const CASI = {
  'chiave-tpm-rifiutata': { guasto: RIFIUTATA, async arriva(s) { await s.porta.scegli('crea') }, en: /did not confirm/iu, it: /non ha confermato/iu },
  'tpm-visto': { guasto: SENZA_CHIP, async arriva(s) { s.chip.guasto = OCCUPATO; await s.porta.scegli('crea'); s.chip.guasto = SENZA_CHIP; await s.porta.scegli('crea') },
    en: /answered before/iu, it: /aveva risposto/iu },
}
const stessaCausa = (r, caso) => { for (const l of ['en', 'it']) { assert.match(r.causa[l], caso[l]); assert.match(r.causa[l], CAMBIATA[l]); assert.doesNotMatch(r.causa[l], TECNICHE) } }

for (const [motivo, caso] of Object.entries(CASI)) {
  test(`EVC4-2 ${motivo}: the true cause, the software on offer, and the cause stays beside the choice`, async t => {
    const s = scena(t)
    s.chip.guasto = caso.guasto
    await caso.arriva(s)
    const prima = s.porta.stato()
    assert.deepEqual([prima.stato, prima.motivo, prima.scelte], ['tpm-errore', motivo, ['riprova', 'software']])
    stessaCausa(prima, caso)
    const dopo = await s.porta.scegli('software')
    assert.equal(dopo.stato, 'firmatore-software')
    stessaCausa(dopo, caso)
    stessaCausa(s.porta.stato(), caso)
  })

  test(`EVC4-2 ${motivo}: the software chosen after a clear «no key» shows the cause of now, a key not found in the chip, not the refusal of before`, async t => {
    const s = scena(t)
    s.chip.guasto = caso.guasto
    await caso.arriva(s)
    s.chip.guasto = MANCA
    const scelto = await s.porta.scegli('software')
    assert.equal(scelto.stato, 'firmatore-software')
    for (const r of [scelto, s.porta.stato()]) {
      assert.match(r.causa.en, /chip.*did not find.*key/iu)
      assert.match(r.causa.it, /chip.*non ci ha trovato.*chiave/iu)
      for (const l of ['en', 'it']) for (const no of [caso[l], CAMBIATA[l], TECNICHE]) assert.doesNotMatch(r.causa[l], no)
    }
  })

  test(`EVC4-2 ${motivo}: with a key already registered the software stays refused`, async t => {
    const s = scena(t, null)
    assert.equal((await s.porta.scegli('crea')).stato, 'tpm')
    s.chip.guasto = caso.guasto
    const M = await nuovoAvvio(), porta = apriPorta(s.dati, s.chip, M)
    const r = await porta.scegli('controlla')
    assert.deepEqual([r.stato, r.scelte, r.chiaveRegistrata], ['tpm-errore', ['riprova'], true])
    assert.ok(r.causa.en && r.causa.it)
    await assert.rejects(porta.scegli('software'), e => e instanceof M.ErroreDelFirmatore)
    assert.deepEqual([s.software(), porta.firmatore()], [false, null])
  })

  test(`EVC4-2 ${motivo}: the right key comes back: nothing changes by itself, a gesture switches and says so`, async t => {
    const s = scena(t)
    s.chip.guasto = caso.guasto
    await caso.arriva(s)
    await s.porta.scegli('software')
    const software = s.porta.firmatore()
    s.chip.guasto = null
    s.chip.dentro = s.chip.nuova()
    assert.equal(s.porta.stato().stato, 'firmatore-software')
    assert.equal(s.porta.firmatore(), software)
    const r = await s.porta.scegli('controlla')
    assert.deepEqual([r.stato, r.motivo, r.causa], ['tpm', 'chiave-comparsa', null])
    assert.deepEqual(r.avviso, FIRMATORE.AVVISO_CHIAVE_COMPARSA)
  })
}

test('EVC4-3 every stop has its own cause, in both languages, without technical codes', async t => {
  const viste = new Set()
  for (const [nome, guasto] of Object.entries({ 'no chip': SENZA_CHIP, 'busy': OCCUPATO, 'turned off': cng(FIRMATORE.HRESULT_TPM_SPENTO[0]),
    'refused': RIFIUTATA, 'test mode': { ok: false, codice: 'cng-non-consentito' } })) {
    const { porta } = scena(t, guasto)
    const r = await porta.scegli('crea')
    assert.equal(r.stato, 'tpm-errore', nome)
    for (const l of ['en', 'it']) {
      assert.ok(r.causa?.[l]?.length > 20, `${nome} ${l}`)
      assert.doesNotMatch(r.causa[l], TECNICHE, `${nome} ${l}`)
      viste.add(r.causa[l])
    }
  }
  assert.equal(viste.size, 10, 'five causes, five pairs of words')
})

test('EVC4-3 the Windows service that is off: its name, what it is for, how to turn it on, who can; TALOS never does it', async t => {
  const { porta } = scena(t, SERVIZIO_SPENTO)
  const { causa } = await porta.scegli('crea')
  for (const r of [/TPM Base Services.*TBS/u, /security chip/iu, /Services app/iu, /administrator/iu, /TALOS never/iu]) assert.match(causa.en, r)
  for (const r of [/TPM Base Services.*TBS/u, /chip di sicurezza/iu, /app Servizi/iu, /amministratore/iu, /TALOS non/iu]) assert.match(causa.it, r)
})

test('EVC4-3 no cause where nothing went wrong: not chosen, key in the chip, no key', async t => {
  const { porta, chip } = scena(t, null)
  assert.equal(porta.stato().causa, null)
  assert.equal((await porta.scegli('controlla')).causa, null)
  assert.equal((await porta.scegli('crea')).causa, null)
  assert.ok(chip.dentro)
})
