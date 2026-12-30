/* 0.2.10, last round of 22/12: an old refusal does not open the software signature. What counts is the last time the chip was asked to
 * create: refused then, and only then, a missing key means «software, as you chose». */
import test from 'node:test'
import assert from 'node:assert/strict'
import { scena, SCADUTO, OCCUPATO } from './aiuto/evoluzione-chip-finto.mjs'

for (const [nome, muta] of Object.entries({ 'timed out': SCADUTO, 'busy': OCCUPATO })) {
  test(`EVC4-5 a refused creation, then a retry that ${nome}, then «no key»: the old refusal is over, no software signature`, async t => {
    const { chip, porta, software } = scena(t)
    assert.deepEqual((await porta.scegli('crea')).scelte, ['riprova', 'software'])
    chip.guasto = muta
    const seconda = await porta.scegli('riprova')
    assert.deepEqual([seconda.stato, seconda.scelte], ['tpm-errore', []], 'no answer is not a refusal: the page no longer offers the software')
    chip.guasto = null
    const r = await porta.scegli('software')
    assert.deepEqual([r.stato, r.custodia, porta.firmatore()], ['chiave-assente', null, null])
    assert.deepEqual([software(), chip.dentro], [false, null])
  })
}

test('EVC4-5 the refusal that comes back counts again: refused, timed out, refused, then «no key»: the software signature as chosen', async t => {
  const { chip, porta } = scena(t)
  const primo = chip.guasto
  await porta.scegli('crea')
  chip.guasto = SCADUTO
  await porta.scegli('riprova')
  chip.guasto = primo
  assert.deepEqual((await porta.scegli('riprova')).scelte, ['riprova', 'software'])
  chip.guasto = null
  assert.equal((await porta.scegli('software')).stato, 'firmatore-software')
})
