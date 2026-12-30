/* 0.2.10, point 1: the person's command on Evolution. The code constant is on ONLY here, passed as an argument. */
import test from 'node:test'
import assert from 'node:assert/strict'
import { Readable } from 'node:stream'
import { appendFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { registraSeAccesa } from '../src/evoluzione/avvio-desktop.mjs'
import { EVOLUZIONE_NEL_CODICE, _porteConLaCostante } from '../src/evoluzione/interruttore.mjs'
import { creaPreferenze } from '../src/evoluzione/preferenze.mjs'
import { creaRegistro } from '../src/evoluzione/registro.mjs'
import { TETTI } from '../src/evoluzione/tetti.mjs'
import { createHttpApp } from '../src/http-app.mjs'
import { ORIGINE_REMOTA } from '../src/origine-remota.mjs'
import { rimuoviCartellaDiProva } from './aiuto/rimuovi-cartella-di-prova.mjs'

const GETTONE = 'a'.repeat(64)
const ROTTA = '/api/v1/creazioni/gestione/impostazioni'

function profilo(t) {
  const cartella = mkdtempSync(join(tmpdir(), 'talos-ev-accensione-'))
  t.after(() => rimuoviCartellaDiProva(cartella))
  return cartella
}
/** One start of TALOS: what the PC shell registers for this data folder. */
async function avvio(cartella, costante = true) {
  let registrate = null
  const accesa = await registraSeAccesa({ costante, env: { TALOS_DESKTOP_DATA_DIR: cartella },
    porte: o => _porteConLaCostante(costante, o), registra: p => { registrate = p } })
  return { accesa, porte: registrate }
}
/** The person's switch, through the preferences that already exist. */
async function scegli(cartella, accesa) {
  const registro = creaRegistro({ cartellaDati: cartella })
  const p = creaPreferenze({ registro, tetti: TETTI, disponibile: () => true })
  await p.salvaPreferenze({ revisione: p.leggiPreferenze().revisione, modifiche: { accesa } }, { accesoOra: () => true })
}
const registroDi = cartella => join(cartella, 'evoluzione', 'registro.jsonl')

/** A request through the real createHttpApp, no socket. */
function app(porte) {
  const handler = createHttpApp({ senzaGettone: 'prove', staticHandler: async () => null, sessionRegistry: {},
    ...porte?.perHttp, ...(porte ? { gettoneFinestraPC: GETTONE } : {}) })
  return async (url, corpo, { method = corpo === undefined ? 'GET' : 'POST', finestra = GETTONE, remoto, origin = 'http://127.0.0.1:5182' } = {}) => {
    const req = Object.assign(Readable.from(corpo === undefined ? [] : [Buffer.from(JSON.stringify(corpo))]), { method, url,
      headers: { host: '127.0.0.1:5182', origin, 'sec-fetch-site': 'same-origin', ...(finestra && { 'x-talos-finestra-pc': finestra }), ...(corpo !== undefined && { 'content-type': 'application/json' }) },
      socket: { localPort: 5182, remoteAddress: '127.0.0.1' } })
    if (remoto) req[ORIGINE_REMOTA] = { dispositivoId: remoto }
    return new Promise((resolve, reject) => {
      let stato, testo = ''
      const res = { headersSent: false, writeHead(s) { stato = s; this.headersSent = true; return this }, setHeader() {}, getHeader() {}, removeHeader() {}, on() { return this }, once() { return this }, emit() {},
        write(c) { testo += c; return true }, end(c) { if (c) testo += c; let dati = null; try { dati = JSON.parse(testo) } catch { /* not JSON */ } resolve({ stato: stato ?? this.statusCode, dati: dati?.data, codice: dati?.error?.code }) } }
      Promise.resolve(handler(req, res)).catch(reject)
    })
  }
}

test('EVC-1 the code constant is still off', () => assert.equal(EVOLUZIONE_NEL_CODICE, false))

test('EVC-1 a new profile starts on, and starting writes nothing', async t => {
  const c = profilo(t)
  const a = await avvio(c)
  assert.equal(a.accesa, true)
  assert.equal(typeof a.porte.perNucleo.ospiteCreazioniFn, 'function')
  assert.equal(existsSync(registroDi(c)), false)
  await a.porte.ferma()
})

test('EVC-1 the switch-off survives a restart, and switching on again opens at the next start', async t => {
  const c = profilo(t)
  await scegli(c, false)
  for (let i = 0; i < 2; i++) assert.equal((await avvio(c)).accesa, false)
  const { porte } = await avvio(c)
  const chiedi = app(porte)
  const prima = await chiedi(ROTTA)
  assert.equal(prima.stato, 200)
  assert.deepEqual({ ...prima.dati, revisione: null }, { schema: 'talos.evoluzione.accensione.v1', accesa: false, avviso: null, revisione: null, finestraPC: true })
  const dopo = await chiedi(ROTTA, { revisione: prima.dati.revisione, modifiche: { accesa: true } })
  assert.equal(dopo.stato, 200)
  assert.equal(dopo.dati.accesa, true)
  assert.equal(porte.perHttp.creazioni.operativeOra(), false, 'this start stays off')
  const a = await avvio(c)
  assert.equal(a.accesa, true)
  await a.porte.ferma()
})

for (const [nome, rovina] of [
  ['a line that is not JSON', c => writeFileSync(registroDi(c), 'rotto\n')],
  ['a switch-off rewritten by hand as on', c => writeFileSync(registroDi(c), readFileSync(registroDi(c), 'utf8').replace('"accesa":false', '"accesa":true'))],
  ['a folder in place of the file', c => { rmSync(registroDi(c)); mkdirSync(registroDi(c)) }],
  ['the file gone while creations are there', c => { rmSync(registroDi(c)); mkdirSync(join(c, 'evoluzione', 'creazioni', 'crz_abcdef12'), { recursive: true }) }],
]) test('EVC-1 unreadable choice means off, with the warning: ' + nome, async t => {
  const c = profilo(t)
  await scegli(c, false)
  rovina(c)
  const righe = []
  t.mock.method(console, 'error', m => righe.push(String(m)))
  const { accesa, porte } = await avvio(c)
  assert.equal(accesa, false)
  assert.match(righe.join('\n'), /illeggibile/u)
  const chiedi = app(porte)
  const letto = await chiedi(ROTTA)
  assert.deepEqual([letto.stato, letto.dati.accesa, letto.dati.avviso, letto.dati.revisione], [200, false, 'illeggibile', null])
  const foto = readdirSync(join(c, 'evoluzione')).join()
  const salvato = await chiedi(ROTTA, { revisione: 'x', modifiche: { accesa: true } })
  assert.deepEqual([salvato.stato, salvato.codice], [503, 'REGISTRO_NON_DISPONIBILE'])
  assert.equal(readdirSync(join(c, 'evoluzione')).join(), foto)
  assert.equal((await avvio(c)).accesa, false)
})

test('EVC-1 a save cut halfway means off, and the switch repairs it', async t => {
  const c = profilo(t)
  await scegli(c, false)
  await scegli(c, true)
  appendFileSync(registroDi(c), '{"schema":"talos.evo')
  t.mock.method(console, 'error', () => {})
  const { accesa, porte } = await avvio(c)
  assert.equal(accesa, false)
  const chiedi = app(porte)
  const letto = (await chiedi(ROTTA)).dati
  assert.equal(letto.avviso, 'interrotta')
  const dopo = await chiedi(ROTTA, { revisione: letto.revisione, modifiche: { accesa: true } })
  assert.deepEqual([dopo.stato, dopo.dati.accesa, dopo.dati.avviso], [200, true, null])
  const a = await avvio(c)
  assert.equal(a.accesa, true)
  await a.porte.ferma()
})

test('EVC-1 the off door: only the PC window, only that route, only that choice', async t => {
  const c = profilo(t)
  await scegli(c, false)
  const { porte } = await avvio(c)
  assert.deepEqual(Object.keys(porte.perNucleo), ['maiScrivibili'], 'no tool for the model')
  assert.deepEqual(porte.perNucleo.maiScrivibili, [join(c, 'evoluzione')])
  assert.deepEqual(porte.perRemoto, {})
  const chiedi = app(porte)
  const { revisione } = (await chiedi(ROTTA)).dati
  const righe = readFileSync(registroDi(c), 'utf8')
  const accendi = { revisione, modifiche: { accesa: true } }
  const prova = async (atteso, url, corpo, o) => assert.equal((await chiedi(url, corpo, o)).stato, atteso, JSON.stringify([url, corpo, o]))
  await prova(403, ROTTA, undefined, { finestra: null })
  await prova(403, ROTTA, accendi, { finestra: null })
  await prova(403, ROTTA, accendi, { finestra: 'b'.repeat(64) })
  await prova(403, ROTTA, accendi, { finestra: null, remoto: 'telefono1' })
  await prova(403, ROTTA, { revisione, modifiche: { accesa: false } }, { finestra: null, remoto: 'telefono1' })
  await prova(403, ROTTA, undefined, { finestra: null, remoto: 'telefono1' })
  await prova(403, ROTTA, accendi, { origin: 'https://altro.example' })
  await prova(409, ROTTA, { ...accendi, revisione: 'sha256:' + 'a'.repeat(64) })
  await prova(400, ROTTA, { revisione, modifiche: { accesa: 'true' } })
  await prova(400, ROTTA, { revisione, modifiche: { accesa: true, proposte: true } })
  await prova(400, ROTTA, { revisione, limiteGB: 10 })
  for (const u of ['/api/v1/creazioni', '/api/v1/creazioni/crz_abcdef12', '/api/v1/creazioni/gestione', '/api/v1/creazioni/gestione/firmatore', '/api/v1/creazioni/gestione/limite'])
    await prova(404, u)
  await prova(404, '/api/v1/creazioni/gestione/firmatore', { scelta: 'software', conferma: true })
  assert.equal(readFileSync(registroDi(c), 'utf8'), righe, 'no refusal wrote anything')
})

test('EVC-1 constant off: nothing registered and the route does not exist, whatever the choice', async t => {
  const c = profilo(t)
  for (const scelta of [null, false, true]) {
    if (scelta !== null) await scegli(c, scelta)
    const { accesa, porte } = await avvio(c, false)
    assert.deepEqual([accesa, porte], [false, null])
  }
  const chiedi = app(null)
  assert.equal((await chiedi(ROTTA)).stato, 404)
  assert.equal((await chiedi(ROTTA, { revisione: 'x', modifiche: { accesa: true } })).stato, 404)
})

test('EVC-1 constant on without a data folder: nothing registered', async t => {
  const c = profilo(t)
  for (const env of [{}, { TALOS_DESKTOP_DATA_DIR: '' }, { TALOS_DESKTOP_DATA_DIR: 7 }]) {
    let registrate = null
    assert.equal(await registraSeAccesa({ costante: true, env, porte: o => _porteConLaCostante(true, o), registra: p => { registrate = p } }), false)
    assert.equal(registrate, null)
  }
  assert.equal((await avvio(join(c, 'mai-esistita'))).accesa, false)
})
