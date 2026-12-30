/* 0.2.10, last round of 22/12: the software chosen after a clear «no key» is a choice of the whole start. When the chip refuses
 * again the choice holds, exactly as when it was made during the refusal (mutant 10 of the review: `SOFTWARE_SCELTO.add` left out). */
import test from 'node:test'
import assert from 'node:assert/strict'
import { scena, RIFIUTATA, SENZA_CHIP } from './aiuto/evoluzione-chip-finto.mjs'

for (const [nome, rifiuto] of Object.entries({ 'no chip': SENZA_CHIP, 'refused key': RIFIUTATA })) {
  test(`EVC4-6 software chosen after a clear «no key», then the chip refuses again (${nome}): the choice stays`, async t => {
    const { chip, porta } = scena(t)
    await porta.scegli('crea')
    chip.guasto = null
    const scelta = await porta.scegli('software')
    assert.deepEqual([scelta.stato, scelta.motivo, chip.dentro], ['firmatore-software', 'ripiego-scelto', null])
    const { chiave } = porta.firmatore()
    chip.guasto = rifiuto
    await porta.avvia()
    const dopo = porta.stato()
    assert.deepEqual([dopo.stato, dopo.motivo, dopo.scelte], ['firmatore-software', 'ripiego-scelto', []])
    assert.equal(porta.firmatore().chiave, chiave, 'the same software key, not a second one')
    chip.guasto = null
    const ancora = await porta.scegli('software')
    assert.deepEqual([ancora.stato, ancora.motivo, chip.dentro], ['firmatore-software', 'ripiego-scelto', null], 'chosen again after a clear «no key»: the last creation was refused')
    assert.equal(porta.firmatore().chiave, chiave)
  })
}
