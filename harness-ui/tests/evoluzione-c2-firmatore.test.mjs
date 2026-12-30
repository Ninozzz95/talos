/* 0.2.10, point 3: the signer port is wired to the lit service. The chip is ALWAYS a fake here: no real key, no Windows helper. */
import test from 'node:test'
import assert from 'node:assert/strict'
import { generateKeyPairSync, sign } from 'node:crypto'
import { existsSync, mkdtempSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { Readable } from 'node:stream'
import { creaPortaDelFirmatore } from '../src/evoluzione/firmatore.mjs'
import { _porteConLaCostante } from '../src/evoluzione/interruttore.mjs'
import { creaRegistro } from '../src/evoluzione/registro.mjs'
import { CODICI_DELLE_CREAZIONI } from '../src/creazioni-http.mjs'
import { createHttpApp } from '../src/http-app.mjs'
import { ORIGINE_REMOTA } from '../src/origine-remota.mjs'
import { rimuoviCartellaDiProva } from './aiuto/rimuovi-cartella-di-prova.mjs'

const GETTONE = 'a'.repeat(64)
const ROTTA = '/api/v1/creazioni/gestione/firmatore'
const IMPOSTAZIONI = '/api/v1/creazioni/gestione/impostazioni'
const RIFIUTO = { ok: false, codice: 'chiave-non-nel-tpm' }

function blobDi(publicKey) {
  const jwk = publicKey.export({ format: 'jwk' })
  return Buffer.concat([Buffer.from([0x45, 0x43, 0x53, 0x31, 32, 0, 0, 0]), Buffer.from(jwk.x, 'base64url'), Buffer.from(jwk.y, 'base64url')]).toString('base64')
}
/** A fake chip: queued answers for «crea», real P-256 signatures, `rotto.firma` makes it stop signing. */
function chipFinto(errori = []) {
  const coppia = generateKeyPairSync('ec', { namedCurve: 'P-256' })
  const chiamate = [], rotto = { firma: false }, coda = [...errori]
  const esegui = async (azione, o = {}) => {
    chiamate.push(azione)
    if (azione === 'proteggi') return { ok: true, valore: Buffer.from(`P:${o.ingresso}`).toString('base64') }
    if (azione === 'svela') return { ok: true, valore: Buffer.from(o.ingresso, 'base64').toString().slice(2) }
    if (azione === 'firma') return rotto.firma ? { ok: false, codice: 'tempo-scaduto' }
      : { ok: true, valore: sign('sha256', Buffer.from(o.ingresso, 'base64'), { key: coppia.privateKey, dsaEncoding: 'ieee-p1363' }).toString('base64') }
    if (azione === 'crea' || azione === 'apri') return coda.length ? coda.shift() : { ok: true, creata: true, pubblica: blobDi(coppia.publicKey) }
    return { ok: false, codice: 'errore' }
  }
  return { esegui, chiamate, rotto }
}

/** One lit start of TALOS with the fake chip, and a request through the real createHttpApp. */
async function avvio(t, chip, { cartella = mkdtempSync(join(tmpdir(), 'talos-ev-c2-')), acceso = () => true } = {}) {
  t.after(() => rimuoviCartellaDiProva(cartella))
  const create = []
  const porte = await _porteConLaCostante(true, { acceso, env: { TALOS_DESKTOP_DATA_DIR: cartella },
    creaFirmatore: o => { create.push(o); return creaPortaDelFirmatore({ ...o, esegui: chip.esegui, piattaforma: 'win32', attesaMs: 1 }) } })
  t.after(() => porte.ferma?.())
  const handler = createHttpApp({ senzaGettone: 'prove', staticHandler: async () => null, sessionRegistry: {}, ...porte.perHttp, gettoneFinestraPC: GETTONE })
  const chiedi = (url, corpo, { finestra = GETTONE, remoto } = {}) => {
    const req = Object.assign(Readable.from(corpo === undefined ? [] : [Buffer.from(JSON.stringify(corpo))]), { method: corpo === undefined ? 'GET' : 'POST', url,
      headers: { host: '127.0.0.1:5182', origin: 'http://127.0.0.1:5182', 'sec-fetch-site': 'same-origin', ...(finestra && { 'x-talos-finestra-pc': finestra }),
        ...(corpo !== undefined && { 'content-type': 'application/json' }) }, socket: { localPort: 5182, remoteAddress: '127.0.0.1' } })
    if (remoto) req[ORIGINE_REMOTA] = { dispositivoId: remoto }
    return new Promise((resolve, reject) => {
      let stato, testo = ''
      const res = { headersSent: false, writeHead(s) { stato = s; this.headersSent = true; return this }, setHeader() {}, getHeader() {}, removeHeader() {},
        on() { return this }, once() { return this }, emit() {}, write(c) { testo += c; return true },
        end(c) { if (c) testo += c; const j = testo ? JSON.parse(testo) : null; resolve({ stato, dati: j?.data, codice: j?.error?.code }) } }
      Promise.resolve(handler(req, res)).catch(reject)
    })
  }
  const righe = () => readFileSync(join(cartella, 'evoluzione', 'registro.jsonl'), 'utf8').trim().split('\n').map(r => JSON.parse(r))
  const salva = async modifiche => chiedi(IMPOSTAZIONI, { revisione: (await chiedi(IMPOSTAZIONI)).dati.revisione, modifiche })
  return { cartella, porte, create, chiedi, righe, salva }
}
const gesto = scelta => ({ scelta, conferma: true })

test('EVC2-1 lit: the port is created for THIS data folder, and neither the start nor a look touches the chip', async t => {
  const chip = chipFinto()
  const { cartella, create, chiedi } = await avvio(t, chip)
  assert.deepEqual(create, [{ cartellaDati: cartella }])
  const r = await chiedi(ROTTA)
  assert.equal(r.stato, 200)
  assert.equal(r.dati.stato, 'non-scelto')
  assert.deepEqual(chip.chiamate, [])
  assert.equal(existsSync(join(cartella, 'evoluzione')), false)
})

test('EVC2-1 off: the port is not even created', async t => {
  const chip = chipFinto()
  const { create, porte, chiedi } = await avvio(t, chip, { acceso: () => false })
  assert.equal(porte.acceso, false)
  assert.deepEqual(create, [])
  assert.equal((await chiedi(ROTTA)).stato, 404)
  assert.deepEqual(chip.chiamate, [])
})

test('EVC2-1 the switch turned off while TALOS is open: the gesture is refused and the chip stays untouched', async t => {
  const chip = chipFinto()
  const { chiedi, salva } = await avvio(t, chip)
  assert.equal((await salva({ accesa: false })).stato, 200)
  const r = await chiedi(ROTTA, gesto('riprova'))
  assert.deepEqual([r.stato, r.codice], [403, 'POLITICA_CREAZIONI'])
  assert.deepEqual(chip.chiamate, [])
})

test('EVC2-2 the gesture signs: rows before it have no signature, rows after it carry the one of the chip', async t => {
  const chip = chipFinto()
  const { cartella, chiedi, righe, salva } = await avvio(t, chip)
  await salva({ proposte: false })
  assert.deepEqual(chip.chiamate, [], 'the ledger never wakes the chip by itself')
  const r = await chiedi(ROTTA, gesto('crea'))
  assert.deepEqual([r.stato, r.dati.stato, r.dati.custodia], [200, 'tpm', 'tpm'])
  await salva({ proposte: true })
  const [prima, dopo] = righe()
  assert.equal(prima.firma, null)
  assert.equal(dopo.firma.custodia, 'tpm')
  const registro = creaRegistro({ cartellaDati: cartella })
  assert.equal(registro.verifica({ [dopo.firma.chiave]: true }).ok, true)
})

test('EVC2-2 a chip that refuses never becomes software by itself; the software gesture does, and says so', async t => {
  const chip = chipFinto([RIFIUTO, RIFIUTO])
  const { chiedi, righe, salva } = await avvio(t, chip)
  const r = await chiedi(ROTTA, gesto('crea'))
  assert.deepEqual([r.dati.stato, r.dati.scelte, r.dati.custodia], ['tpm-errore', ['riprova', 'software'], null])
  await salva({ proposte: false })
  assert.equal(righe()[0].firma, null)
  assert.equal(chip.chiamate.includes('proteggi'), false)
  assert.equal((await chiedi(ROTTA, gesto('software'))).dati.stato, 'firmatore-software')
  await salva({ proposte: true })
  assert.equal(righe()[1].firma.custodia, 'software')
})

test('EVC2-2 a chip that stops signing never blocks the off switch: the row says «no signature», and the state says it too', async t => {
  const chip = chipFinto()
  const { chiedi, righe, salva } = await avvio(t, chip)
  await chiedi(ROTTA, gesto('crea'))
  chip.rotto.firma = true
  assert.equal((await salva({ proposte: false })).stato, 200)
  assert.equal((await chiedi(ROTTA)).dati.firmaMancata, true)
  const tentate = chip.chiamate.length
  assert.equal((await salva({ accesa: false })).stato, 200)
  assert.equal(chip.chiamate.length, tentate, 'no second wait on a chip that does not answer')
  assert.deepEqual(righe().map(r => r.firma), [null, null])
  chip.rotto.firma = false
  await salva({ accesa: true })
  const r = await chiedi(ROTTA, gesto('controlla'))
  assert.deepEqual([r.dati.stato, r.dati.firmaMancata], ['tpm', undefined])
  await salva({ proposte: true })
  assert.equal(righe().at(-1).firma.custodia, 'tpm')
})

test('EVC2-2 a ledger with a fixed signer and nobody listening still fails out loud', async t => {
  const cartella = mkdtempSync(join(tmpdir(), 'talos-ev-c2-'))
  t.after(() => rimuoviCartellaDiProva(cartella))
  const porta = creaPortaDelFirmatore({ cartellaDati: cartella, esegui: chipFinto().esegui, piattaforma: 'win32', attesaMs: 1 })
  const { firmatore } = await porta.avvia()
  const registro = creaRegistro({ cartellaDati: cartella, firmatore: { ...firmatore, firma: async () => { throw new Error('chip') } } })
  await assert.rejects(registro.aggiungi({ tipo: 'prova', idCreazione: 'x' }), /chip/u)
  assert.deepEqual(registro.leggi().righe, [])
})

test('EVC2-3 the signer answers arrive with their own code, never as an internal error', async t => {
  const { chiedi } = await avvio(t, chipFinto([RIFIUTO]))
  const casi = [[undefined, { finestra: null, remoto: 'telefono-1' }, 403, 'SOLO_SU_QUESTO_PC'], [undefined, {}, 200, undefined],[gesto('riprova'), { finestra: null, remoto: 'telefono-1' }, 403, 'SOLO_SU_QUESTO_PC'],
    [gesto('altro'), {}, 400, 'SCELTA_NON_VALIDA'], [{ scelta: 'software' }, {}, 400, 'SCELTA_NON_VALIDA'], [gesto('software'), {}, 409, 'NESSUN_RIFIUTO']]
  for (const [corpo, chi, stato, codice] of casi) {
    const r = await chiedi(ROTTA, corpo, chi)
    assert.deepEqual([r.stato, r.codice], [stato, codice], JSON.stringify([corpo, chi]))
  }
  for (const c of ['FIRMATORE_ASSENTE', 'FIRMATORE_NON_DISPONIBILE', 'SCELTA_NON_VALIDA', 'CONFERMA_MANCANTE', 'NESSUN_RIFIUTO', 'CHIAVE_REGISTRATA', 'REGISTRO_ILLEGGIBILE',
    'TPM_ERRORE', 'TPM_ASSENTE', 'CHIAVE_TPM_RIFIUTATA', 'DPAPI_MUTO', 'CHIAVE_SOFTWARE_DIVERSA']) assert.ok(CODICI_DELLE_CREAZIONI.has(c), c)
})
