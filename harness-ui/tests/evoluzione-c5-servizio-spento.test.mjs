/* 0.2.10, 22/12: the TPM service is off AND the list of the chip's keys cannot be read, or its writing was cut short. The cause shown is
 * the service, which is what the person can put right; the software stays out of reach as before. */
import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { AVVISO_TPM_REGISTRATO } from '../src/evoluzione/firmatore.mjs'
import { CAUSE_DELLA_FIRMA } from '../src/evoluzione/cause-della-firma.mjs'
import { SENZA_CHIP, SERVIZIO_SPENTO, scena } from './aiuto/evoluzione-chip-finto.mjs'

const REGISTRO = 'chiavi-tpm-di-questo-pc.json'
const CASI = { 'registro-tpm-illeggibile': [REGISTRO, '{', 'registro-illeggibile'],
  'registro-tpm-interrotto': [`${REGISTRO}.1234.tmp`, '{"versione":1', 'nessun-rifiuto'] }

for (const [motivo, [nome, contenuto, codice]] of Object.entries(CASI)) {
  for (const gesto of ['crea', 'controlla']) {
    test(`EVC5-3 ${motivo}, ${gesto}: with the service off the cause is the service, without a chip it is not`, async t => {
      const { dati, chip, porta, software } = scena(t, SERVIZIO_SPENTO)
      mkdirSync(join(dati, 'evoluzione'), { recursive: true })
      writeFileSync(join(dati, 'evoluzione', nome), contenuto)
      const r = await porta.scegli(gesto)
      assert.deepEqual([r.stato, r.motivo, r.scelte, r.avviso], ['tpm-errore', motivo, ['riprova'], AVVISO_TPM_REGISTRATO])
      assert.equal(r.causa, CAUSE_DELLA_FIRMA.servizioSpento)
      await assert.rejects(porta.scegli('software'), { codice })
      assert.equal(software(), false)
      chip.guasto = SENZA_CHIP
      assert.equal((await porta.scegli('riprova')).causa, CAUSE_DELLA_FIRMA.registrata)
    })
  }
}
