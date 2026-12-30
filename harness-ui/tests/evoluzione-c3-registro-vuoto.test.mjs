/* 0.2.10, repair 1: a register that is there but has no byte left has lost the person's choice, exactly like a register that is gone.
 * The code constant is on ONLY here, passed as an argument. */
import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, mkdirSync, mkdtempSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { leggiAccensione } from '../src/evoluzione/accensione.mjs'
import { registraSeAccesa } from '../src/evoluzione/avvio-desktop.mjs'
import { _porteConLaCostante } from '../src/evoluzione/interruttore.mjs'
import { creaPreferenze } from '../src/evoluzione/preferenze.mjs'
import { creaRegistro } from '../src/evoluzione/registro.mjs'
import { TETTI } from '../src/evoluzione/tetti.mjs'
import { rimuoviCartellaDiProva } from './aiuto/rimuovi-cartella-di-prova.mjs'

function profilo(t) {
  const cartella = mkdtempSync(join(tmpdir(), 'talos-ev-vuoto-'))
  t.after(() => rimuoviCartellaDiProva(cartella))
  return cartella
}
const registroDi = c => join(c, 'evoluzione', 'registro.jsonl')
async function spegni(c) {
  const registro = creaRegistro({ cartellaDati: c })
  const p = creaPreferenze({ registro, tetti: TETTI, disponibile: () => true })
  await p.salvaPreferenze({ revisione: p.leggiPreferenze().revisione, modifiche: { accesa: false } }, { accesoOra: () => true })
}
async function avvio(c) {
  let registrate = null
  const accesa = await registraSeAccesa({ costante: true, env: { TALOS_DESKTOP_DATA_DIR: c },
    porte: o => _porteConLaCostante(true, o), registra: p => { registrate = p } })
  await registrate?.ferma?.()
  return accesa
}

for (const resto of ['creazioni', 'oggetti']) test(`EVC3-1 an emptied register with something in «${resto}» means off, with the warning`, async t => {
  const c = profilo(t)
  await spegni(c)
  mkdirSync(join(c, 'evoluzione', resto, 'crz_abcdef12'), { recursive: true })
  writeFileSync(registroDi(c), '')
  assert.deepEqual(leggiAccensione(c), { accesa: false, avviso: 'illeggibile', revisione: null })
  assert.equal(await avvio(c), false)
  assert.equal(statSync(registroDi(c)).size, 0, 'reading repairs nothing')
})

test('EVC3-1 an empty register without creations is a new profile, like no register at all', async t => {
  const nuovo = profilo(t), vuoto = profilo(t)
  mkdirSync(join(vuoto, 'evoluzione'))
  for (const nome of ['creazioni', 'oggetti']) mkdirSync(join(vuoto, 'evoluzione', nome))
  writeFileSync(registroDi(vuoto), '')
  assert.equal(leggiAccensione(nuovo).accesa, true)
  assert.deepEqual(leggiAccensione(vuoto), leggiAccensione(nuovo))
  assert.equal(await avvio(vuoto), true)
})

// Why the case above stays on: TALOS itself leaves that file behind when its very first write stops halfway.
test('EVC3-1 the product makes an empty register when the first write does not finish', async t => {
  const c = profilo(t)
  const registro = creaRegistro({ cartellaDati: c, firmatore: () => { throw new Error('closed halfway') } })
  await assert.rejects(registro.aggiungi({ tipo: 'prova' }), /closed halfway/u)
  assert.equal(existsSync(registroDi(c)), true)
  assert.equal(statSync(registroDi(c)).size, 0)
  assert.equal(leggiAccensione(c).accesa, true)
})
