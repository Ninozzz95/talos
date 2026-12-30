/* 0.2.10, points 1 and 3: the cases of the off door and of the signer route that a changed line could break in silence.
   The code constant is on ONLY here, passed as an argument. The chip is ALWAYS a fake: no real key, no Windows helper. */
import test from 'node:test'
import assert from 'node:assert/strict'
import fs, { appendFileSync, mkdirSync, mkdtempSync, readFileSync } from 'node:fs'
import { syncBuiltinESMExports } from 'node:module'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { Readable } from 'node:stream'
import { registraSeAccesa } from '../src/evoluzione/avvio-desktop.mjs'
import { creaPortaDelFirmatore } from '../src/evoluzione/firmatore.mjs'
import { _porteConLaCostante } from '../src/evoluzione/interruttore.mjs'
import { creaPreferenze } from '../src/evoluzione/preferenze.mjs'
import { creaRegistro } from '../src/evoluzione/registro.mjs'
import { TETTI } from '../src/evoluzione/tetti.mjs'
import { createHttpApp } from '../src/http-app.mjs'
import { ORIGINE_REMOTA } from '../src/origine-remota.mjs'
import { rimuoviCartellaDiProva } from './aiuto/rimuovi-cartella-di-prova.mjs'

const GETTONE = 'a'.repeat(64)
const ROTTA = '/api/v1/creazioni/gestione/impostazioni'
const FIRMATORE = '/api/v1/creazioni/gestione/firmatore'

function profilo(t) {
  const cartella = mkdtempSync(join(tmpdir(), 'talos-ev-porta-'))
  t.after(() => rimuoviCartellaDiProva(cartella))
  return cartella
}
/** One start of TALOS on this data folder, with a chip that only counts the calls. */
async function avvio(t, cartella) {
  const chip = []
  const creaFirmatore = o => creaPortaDelFirmatore({ ...o, piattaforma: 'win32', attesaMs: 1,
    esegui: async azione => { chip.push(azione); return { ok: false, codice: 'errore' } } })
  let porte = null
  const accesa = await registraSeAccesa({ costante: true, env: { TALOS_DESKTOP_DATA_DIR: cartella },
    porte: o => _porteConLaCostante(true, { ...o, creaFirmatore }), registra: p => { porte = p } })
  t.after(() => porte.ferma?.())
  return { accesa, porte, chip, chiedi: app(porte) }
}
/** The person's switch, through the preferences that already exist. */
async function scegli(cartella, accesa) {
  const p = creaPreferenze({ registro: creaRegistro({ cartellaDati: cartella }), tetti: TETTI, disponibile: () => true })
  await p.salvaPreferenze({ revisione: p.leggiPreferenze().revisione, modifiche: { accesa } }, { accesoOra: () => true })
}
const registroDi = cartella => join(cartella, 'evoluzione', 'registro.jsonl')

/** A request through the real createHttpApp, no socket. */
function app(porte) {
  const handler = createHttpApp({ senzaGettone: 'prove', staticHandler: async () => null, sessionRegistry: {}, ...porte.perHttp, gettoneFinestraPC: GETTONE })
  return (url, corpo, { finestra = GETTONE, remoto } = {}) => {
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
}

/** The disk refuses to say what is at ONE path; every other path answers as always. */
async function discoCheRifiuta(percorso, code, fai) {
  const vera = fs.lstatSync
  fs.lstatSync = (p, ...altro) => {
    if (p === percorso) throw Object.assign(new Error(code), { code })
    return vera(p, ...altro)
  }
  syncBuiltinESMExports()
  try { return await fai() } finally { fs.lstatSync = vera; syncBuiltinESMExports() }
}

test('EVC-1 a phone never passes the off door, not even with the key of the PC window in its request', async t => {
  const c = profilo(t)
  await scegli(c, false)
  const { porte, chiedi } = await avvio(t, c)
  const { revisione } = (await chiedi(ROTTA)).dati
  const righe = readFileSync(registroDi(c), 'utf8')
  const accendi = { revisione, modifiche: { accesa: true } }
  for (const corpo of [undefined, accendi]) {
    const r = await chiedi(ROTTA, corpo, { remoto: 'telefono-1' })
    assert.deepEqual([r.stato, r.codice, r.dati], [403, 'SOLO_SU_QUESTO_PC', undefined])
  }
  // The route itself refuses a device too: it does not lean on what the server decided before calling it.
  for (const method of ['GET', 'POST']) {
    const r = await porte.perHttp.creazioni.rispondi({ method, percorso: ROTTA, corpo: accendi, daFinestraPC: true, dispositivoId: 'telefono-1' })
    assert.deepEqual([r.stato, r.errore?.code, r.dati], [403, 'SOLO_SU_QUESTO_PC', undefined], method)
  }
  assert.equal(readFileSync(registroDi(c), 'utf8'), righe)
})

for (const [nome, code, prepara, file] of [
  ['creations are there without their ledger, and their folder cannot be read', 'EACCES',
    async c => mkdirSync(join(c, 'evoluzione', 'creazioni', 'crz_abcdef12'), { recursive: true }), 'creazioni'],
  ['the ledger cannot be read', 'EIO', async c => scegli(c, false), 'registro.jsonl'],
]) test('EVC-1 a disk error is never taken for a new profile: ' + nome, async t => {
  const c = profilo(t)
  await prepara(c)
  const avvisi = []
  t.mock.method(console, 'error', m => avvisi.push(String(m)))
  await discoCheRifiuta(join(c, 'evoluzione', file), code, async () => {
    const { accesa, chiedi } = await avvio(t, c)
    assert.equal(accesa, false)
    assert.match(avvisi.join('\n'), /illeggibile/u)
    const { stato, dati } = await chiedi(ROTTA)
    assert.deepEqual([stato, dati.accesa, dati.avviso, dati.revisione], [200, false, 'illeggibile', null])
    const r = await chiedi(ROTTA, { revisione: 'x', modifiche: { accesa: true } })
    assert.deepEqual([r.stato, r.codice], [503, 'REGISTRO_NON_DISPONIBILE'])
  })
})

test('EVC-1 an old revision is refused even when it asks for what is already there', async t => {
  const c = profilo(t)
  await scegli(c, false)
  const { chiedi } = await avvio(t, c)
  const r = await chiedi(ROTTA, { revisione: 'sha256:' + 'b'.repeat(64), modifiche: { accesa: false } })
  assert.deepEqual([r.stato, r.codice, r.dati], [409, 'VERSIONE_CAMBIATA', undefined])
})

test('EVC-1 after a save cut halfway, choosing off writes it down and the warning goes away', async t => {
  const c = profilo(t)
  await scegli(c, false)
  await scegli(c, true)
  appendFileSync(registroDi(c), '{"schema":"talos.evo')
  t.mock.method(console, 'error', () => {})
  const { chiedi } = await avvio(t, c)
  const letto = (await chiedi(ROTTA)).dati
  assert.deepEqual([letto.accesa, letto.avviso], [false, 'interrotta'])
  const dopo = await chiedi(ROTTA, { revisione: letto.revisione, modifiche: { accesa: false } })
  assert.deepEqual([dopo.stato, dopo.dati.accesa, dopo.dati.avviso], [200, false, null])
  const righe = readFileSync(registroDi(c), 'utf8').trimEnd().split('\n').map(r => JSON.parse(r))
  assert.equal(righe.length, 3, 'the half line is gone and the choice has its own whole line')
  const scritta = creaPreferenze({ registro: creaRegistro({ cartellaDati: c }), tetti: TETTI, disponibile: () => true }).leggiPreferenze()
  assert.equal(scritta.accesa, false)
  assert.equal((await avvio(t, c)).accesa, false)
})

test('EVC2-1 switched off while TALOS is open: the state of the signer can still be read, without the chip', async t => {
  const { chiedi, chip } = await avvio(t, profilo(t))
  const { revisione } = (await chiedi(ROTTA)).dati
  assert.equal((await chiedi(ROTTA, { revisione, modifiche: { accesa: false } })).stato, 200)
  const r = await chiedi(FIRMATORE)
  assert.deepEqual([r.stato, r.dati?.stato], [200, 'non-scelto'])
  assert.deepEqual(chip, [])
})
