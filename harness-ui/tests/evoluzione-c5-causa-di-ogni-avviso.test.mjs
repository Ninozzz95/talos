/* 0.2.10, 22/12: every notice with which the signer stops has its own cause in plain words. The list is the real one, read from the
 * module and from its source: a new notice without a cause, or one that is not exported, makes this fall. The notices that are not a
 * refusal are named here one by one, so that leaving one out is a choice and not a slip. */
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import * as FIRMATORE from '../src/evoluzione/firmatore.mjs'
import { CAUSE_DELLA_FIRMA } from '../src/evoluzione/cause-della-firma.mjs'
import { OCCUPATO, RIFIUTATA, scena } from './aiuto/evoluzione-chip-finto.mjs'

const NON_RIFIUTI = ['AVVISO_FIRMATORE_SOFTWARE', 'AVVISO_SENZA_FIRMA', 'AVVISO_SOFTWARE_SCELTO',
  'AVVISO_CHIAVE_COMPARSA', 'AVVISO_CHIAVE_COMPARSA_DOPO_SOFTWARE', 'AVVISO_CHIAVE_COMPARSA_STORIA_INCERTA']
const avvisi = Object.keys(FIRMATORE).filter(nome => nome.startsWith('AVVISO_'))
const rifiuti = avvisi.filter(nome => !NON_RIFIUTI.includes(nome))

test('EVC5-2 the list is the real one: every notice in the source is exported, and the exceptions exist', () => {
  const sorgente = readFileSync(new URL('../src/evoluzione/firmatore.mjs', import.meta.url), 'utf8')
  const scritti = [...sorgente.matchAll(/\bconst (AVVISO_[A-Z0-9_]+) =/gu)].map(m => m[1])
  assert.deepEqual([...scritti].sort(), [...avvisi].sort())
  assert.deepEqual(NON_RIFIUTI.filter(nome => !avvisi.includes(nome)), [])
  assert.ok(rifiuti.length > 0)
})

test('EVC5-2 every notice of a refusal has a cause, and no two share it', () => {
  const cause = rifiuti.map(nome => [nome, FIRMATORE.causaDellAvviso(FIRMATORE[nome])])
  assert.deepEqual(cause.filter(([, causa]) => !causa?.en || !causa?.it).map(([nome]) => nome), [], 'notices without a cause')
  assert.equal(new Set(cause.map(([, causa]) => causa)).size, rifiuti.length, 'one cause each')
  assert.deepEqual(Object.entries(CAUSE_DELLA_FIRMA).filter(([, causa]) => !cause.some(([, c]) => c === causa)).map(([nome]) => nome), [], 'causes nobody shows')
})

test('EVC5-2 what is not a refusal has no cause', () => {
  for (const nome of NON_RIFIUTI) assert.equal(FIRMATORE.causaDellAvviso(FIRMATORE[nome]), null, nome)
  assert.equal(FIRMATORE.causaDellAvviso(null), null)
})

test('EVC5-2 an uncertain answer to the software choice reaches the door with its own cause', async t => {
  const { chip, porta } = scena(t, RIFIUTATA)
  await porta.scegli('crea')
  let volte = 0
  chip.guasto = () => (volte += 1) === 1 ? OCCUPATO : null // busy, then «no key»: neither a clear no nor a key
  const r = await porta.scegli('software')
  assert.deepEqual([r.stato, r.motivo, r.causa], ['tpm-errore', 'risposta-incerta', CAUSE_DELLA_FIRMA.incerta])
  assert.equal(r.avviso, FIRMATORE.AVVISO_RISPOSTA_INCERTA)
})
