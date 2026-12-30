/* 0.2.10, 22/12: `crea` refused, the software chosen but the chip silent, the software chosen again and the chip says a clear «no key».
 * The refusal of `crea` still holds: the silence took the choice back, not the refusal. The code was already so; this keeps it. */
import test from 'node:test'
import assert from 'node:assert/strict'
import { CAUSE_DELLA_FIRMA } from '../src/evoluzione/cause-della-firma.mjs'
import { MANCA, RIFIUTATA, SCADUTO, scena } from './aiuto/evoluzione-chip-finto.mjs'

test('EVC5-4 crea refused, software timed out, software again with a clear «no key»: software signs, and the chip was never asked to create', async t => {
  const { chip, porta, software } = scena(t, RIFIUTATA)
  assert.equal((await porta.scegli('crea')).motivo, 'chiave-tpm-rifiutata')
  chip.chiamate.length = 0
  chip.guasto = SCADUTO
  const muto = await porta.scegli('software')
  assert.deepEqual([muto.stato, muto.causa, software()], ['tpm-errore', CAUSE_DELLA_FIRMA.muto, false])
  chip.guasto = MANCA
  const r = await porta.scegli('software')
  assert.deepEqual([r.stato, r.motivo, r.custodia, software()], ['firmatore-software', 'ripiego-scelto', 'software', true])
  assert.equal(chip.chiamate.includes('crea'), false)
})
