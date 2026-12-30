/*
 * Owner decision 20/12/2026 (Full access, group 4): the QR no longer asks, so the 6-digit code is what identifies the device. The person
 * confirms it; the model must not reach that button through computer use (TALOS opened in an ordinary browser is a window like the others).
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { creaRotteRemoto } from '../src/remoto/rotte.mjs'
import { segnaComputerInUso, computerInUso, CODA_DOPO_IL_PASSO_MS } from '../src/remoto/computer-in-uso.mjs'

const CONFERMA = { method: 'POST', percorso: '/api/v1/remote/pair/abcdefgh12345678/confirm', corpo: {} }
function rotte() {
  const confermati = []
  const rotta = creaRotteRemoto({ remoto: { conferma: async (id) => { confermati.push(id); return { nome: 'Pixel' } }, rifiuta: async () => ({}),
    cartelle: { blocca: async (d, p) => { confermati.push([d, p]); return { bloccata: true } }, consentiInAnticipo: async () => ({ consentita: true }) } } })
  return { rotta, confermati }
}

test('PC-01 while computer use works, and just after its last step, the code cannot be confirmed; then it can', async () => {
  let ora = 1_000_000
  const { rotta, confermati } = rotte()
  let durante
  const ospite = segnaComputerInUso(async () => { durante = await rotta(CONFERMA); return { ok: true } }, { orologio: () => ora })
  await ospite('computer_use', {}, { fase: 'anteprima' })
  assert.equal(durante.stato, 200, 'a preview touches nothing')
  assert.equal(computerInUso(ora), false)
  await ospite('computer_use', {}, { fase: 'esegui' })
  assert.equal(durante.stato, 409)
  assert.equal(durante.errore.code, 'PAIR_COMPUTER_IN_USE')
  assert.equal(confermati.length, 1)
  assert.equal(computerInUso(ora + CODA_DOPO_IL_PASSO_MS - 1), true, 'the click of the last step may still be arriving')
  assert.equal(computerInUso(ora + CODA_DOPO_IL_PASSO_MS), false)
})

test('PC-02 a step that fails frees the confirmation too, and two at once count as two', async () => {
  const ora = 1
  let libera
  const lungo = segnaComputerInUso(() => new Promise((ok) => { libera = ok }), { orologio: () => ora })('computer_use', {}, { fase: 'esegui' })
  await assert.rejects(segnaComputerInUso(async () => { throw new Error('x') }, { orologio: () => ora })('computer_use', {}, { fase: 'esegui' }), /x/u)
  assert.equal(computerInUso(ora + 10 * CODA_DOPO_IL_PASSO_MS), true, 'the long one is still working')
  libera({ ok: true }); await lungo
  assert.equal(computerInUso(ora + 10 * CODA_DOPO_IL_PASSO_MS), false)
})

test('PC-03 rejecting the device is always possible', async () => {
  const { rotta } = rotte()
  let r
  await segnaComputerInUso(async () => { r = await rotta({ ...CONFERMA, percorso: CONFERMA.percorso.replace('confirm', 'reject') }) }, { orologio: () => 1 })('computer_use', {}, { fase: 'esegui' })
  assert.equal(r.stato, 200)
})

test('PC-04 the folder route only opens: «blocca» is gone with its button, and nothing is opened by mistake', async () => {
  const { rotta, confermati } = rotte()
  const percorso = '/api/v1/remote/phones/abcdefgh12345678/folders'
  for (const blocca of [true, 'si']) assert.equal((await rotta({ method: 'POST', percorso, corpo: { percorso: 'C:/x', blocca } })).stato, 400)
  assert.deepEqual(confermati, [])
  assert.deepEqual((await rotta({ method: 'POST', percorso, corpo: { percorso: 'C:/x' } })).dati, { consentita: true })
})
