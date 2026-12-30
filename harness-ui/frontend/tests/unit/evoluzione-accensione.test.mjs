/* 0.2.10, point 1: the Settings panel while creations are off since the start of TALOS (small schema from the off door). */
import test from 'node:test'
import assert from 'node:assert/strict'
import { documento, clic } from './aiuto-dom-blocchi.mjs'
import { impostaLingua, linguaCorrenteDiT } from '../../src/components/lingua.js'
import { creaImpostazioniCreazioni } from '../../src/components/evoluzione-impostazioni.js'

const url = '/api/v1/creazioni/gestione/impostazioni'
const poi = () => new Promise(resolve => setImmediate(resolve))

async function banco(t, stato, { lingua = 'en', post, telefono = false } = {}) {
  const d = documento(), prima = linguaCorrenteDiT()
  impostaLingua(lingua)
  t.after(() => impostaLingua(prima))
  for (const [k, v] of Object.entries({ document: d, matchMedia: () => ({ matches: telefono }) })) {
    const vecchio = globalThis[k]
    globalThis[k] = v
    t.after(() => { if (vecchio === undefined) delete globalThis[k]; else globalThis[k] = vecchio })
  }
  const dati = { schema: 'talos.evoluzione.accensione.v1', accesa: false, avviso: null, revisione: 'sha256:' + 'a'.repeat(64), finestraPC: true, ...stato }
  const richieste = [], risvegli = []
  const ui = creaImpostazioniCreazioni({ contenitore: d.body, aggiornate: x => risvegli.push(x), apiGet: async () => structuredClone(dati),
    apiPost: async (s, p) => { richieste.push([s, p]); if (post) return post(); Object.assign(dati, p.modifiche); return structuredClone(dati) } })
  t.after(() => ui.smontaImpostazioni())
  await ui.aggiornaImpostazioni()
  const q = s => d.body.querySelector(s)
  return { dati, richieste, risvegli, q, testo: () => q('[data-evo-pannello]')?.textContent ?? '' }
}

for (const telefono of [false, true]) test('EVC-1P one switch: it saves the choice, says when it counts, and wakes nothing up now' + (telefono ? ' (narrow window)' : ''), async t => {
  const { dati, richieste, risvegli, q, testo } = await banco(t, {}, { telefono })
  const revisione = dati.revisione
  assert.equal(q('[data-sw=ev]').getAttribute('aria-checked'), 'false')
  assert.match(testo(), /next time you open TALOS/u)
  for (const s of ['[data-sw=prop]', '[data-azione=limite]', 'fieldset', '[role=alert]']) assert.equal(q(s), null, s)
  clic(q('[data-sw=ev]'))
  await poi()
  assert.deepEqual(richieste, [[url, { revisione, modifiche: { accesa: true } }]])
  assert.equal(q('[data-sw=ev]').getAttribute('aria-checked'), 'true')
  assert.match(testo(), /Close and reopen TALOS/u)
  assert.deepEqual(risvegli, [])
})

test('EVC-1P damaged choice: a clear warning and a switch that cannot promise anything', async t => {
  const { richieste, q } = await banco(t, { avviso: 'illeggibile', revisione: null }, { lingua: 'it' })
  assert.match(q('[role=alert]').textContent, /il file è rovinato/u)
  assert.equal(q('[data-sw=ev]').disabled, true)
  assert.deepEqual(richieste, [])
})

test('EVC-1P a save cut halfway: the warning, with the switch still usable', async t => {
  const { q } = await banco(t, { avviso: 'interrotta' })
  assert.match(q('[role=alert]').textContent, /stopped halfway/u)
  assert.equal(q('[data-sw=ev]').disabled, false)
})

test('EVC-1P a refused save leaves the switch off and says so', async t => {
  const { q } = await banco(t, {}, { post: async () => { throw new Error('409') } })
  clic(q('[data-sw=ev]'))
  await poi()
  assert.equal(q('[data-sw=ev]').getAttribute('aria-checked'), 'false')
  assert.match(q('[role=alert]').textContent, /Could not save settings/u)
})

for (const [nome, stato] of [['no revision', { revisione: null }], ['choice that is not yes or no', { accesa: 'true' }],
  ['unknown warning', { avviso: 'altro' }], ['not the PC window', { finestraPC: false }]])
  test('EVC-1P a malformed answer draws no switch: ' + nome, async t => {
    const { q } = await banco(t, stato)
    assert.equal(q('[data-sw=ev]'), null)
    assert.ok(q('[role=alert]'))
  })
