/**
 * EV-1, lotto E: il terzo gettone della finestra del PC (`desktop/finestra-pc.mjs`), il suo viaggio solo da stdin
 * (`segreti-da-stdin.mjs`, nome `TALOS_FINESTRA_PC`) e l'avvio del figlio (`desktop/runtime.mjs`). L'intestazione
 * `x-talos-finestra-pc` parte SOLO dalla cornice principale della finestra principale, verso la base.
 * Fonti: biglietto mai in argv né ambiente (`hermes-agent-2026-12-02/hermes_cli/web_routers/webapp.py:82`); campi di
 * `onBeforeSendHeaders` in `electron.d.ts:22923-22934` (Electron 44.3.0).
 */
import assert from 'node:assert/strict'
import { Readable } from 'node:stream'
import test from 'node:test'

import { INTESTAZIONE_FINESTRA_PC, creaGettoneFinestraPC, intestazioniDellaFinestraPC, posaIntestazioneFinestraPC } from '../desktop/finestra-pc.mjs'
import { leggiSegretiDaStdin } from '../src/segreti-da-stdin.mjs'
import { creaAvvioFiglio } from '../desktop/runtime.mjs'

const GETTONE = 'b'.repeat(64)
const MAIN_FRAME = { nome: 'cornice principale' }
const CONTESTO = { webContentsId: 7, mainFrame: () => MAIN_FRAME, base: () => 'http://127.0.0.1:5141', gettone: GETTONE }
const dettagli = (altro = {}) => ({ webContentsId: 7, frame: MAIN_FRAME, url: 'http://127.0.0.1:5141/api/v1/sessions/s/approve', requestHeaders: { Accept: 'x' }, ...altro })

test('EV1E-FP-01 the main frame of the main window, towards the base, gets the header', () => {
  const h = intestazioniDellaFinestraPC(dettagli(), CONTESTO)
  assert.equal(h[INTESTAZIONE_FINESTRA_PC], GETTONE)
  assert.equal(h.Accept, 'x')
})

test('EV1E-FP-02 fake details with a frame that is not the mainFrame: no header', () => {
  for (const frame of [{ nome: 'cornice principale' }, null, undefined, {}]) {
    assert.equal(INTESTAZIONE_FINESTRA_PC in intestazioniDellaFinestraPC(dettagli({ frame }), CONTESTO), false)
  }
})

test('EV1E-FP-03 another webContents, another origin or a guessed header from the page: no header', () => {
  assert.equal(INTESTAZIONE_FINESTRA_PC in intestazioniDellaFinestraPC(dettagli({ webContentsId: 8 }), CONTESTO), false)
  for (const url of ['http://localhost:5141/x', 'http://127.0.0.1:5142/x', 'https://127.0.0.1:5141/x', 'http://127.0.0.1:5141.evil.test/x', 'not a url']) {
    assert.equal(INTESTAZIONE_FINESTRA_PC in intestazioniDellaFinestraPC(dettagli({ url }), CONTESTO), false, url)
  }
  const indovinata = intestazioniDellaFinestraPC(dettagli({ frame: null, requestHeaders: { 'X-Talos-Finestra-PC': GETTONE } }), CONTESTO)
  assert.equal(Object.keys(indovinata).some((k) => k.toLowerCase() === INTESTAZIONE_FINESTRA_PC), false, 'a header set by the page is removed')
})

test('EV1E-FP-04 the listener is installed once and sealed', () => {
  let ascolto = null
  const richieste = { onBeforeSendHeaders(filtro, fn) { ascolto = fn } }
  const sessione = { webRequest: richieste }
  const finestra = { webContents: { id: 7, mainFrame: MAIN_FRAME } }
  posaIntestazioneFinestraPC({ sessione, finestra, base: () => 'http://127.0.0.1:5141', gettone: GETTONE })
  assert.equal(typeof ascolto, 'function')
  let risposta = null
  ascolto(dettagli(), (r) => { risposta = r })
  assert.equal(risposta.requestHeaders[INTESTAZIONE_FINESTRA_PC], GETTONE)
  assert.throws(() => richieste.onBeforeSendHeaders(null, () => {}), /sigillat|sealed/i)
  assert.throws(() => posaIntestazioneFinestraPC({ sessione, finestra, base: () => 'http://127.0.0.1:5141', gettone: GETTONE }), /already sealed/)
})

test('EV1E-FP-05 the token is 32 random bytes in hex', () => {
  const a = creaGettoneFinestraPC()
  assert.match(a, /^[a-f0-9]{64}$/)
  assert.notEqual(a, creaGettoneFinestraPC())
})

const stdin = (testo) => Object.assign(Readable.from([Buffer.from(testo)]), { isTTY: false })
const env = { TALOS_HARNESS_UI_SEGRETI_DA: 'stdin' }

test('EV1E-FP-06 TALOS_FINESTRA_PC comes only from stdin, never into the keychain', async () => { // second merge review 029: only with Evolution on (off: tests/evoluzione-segreti-spenti.test.mjs)
  const s = await leggiSegretiDaStdin({ env, evoluzione: true, stdin: stdin(`TALOS_HARNESS_UI_TOKEN=${'a'.repeat(64)}\nTALOS_FINESTRA_PC=${GETTONE}\n`) })
  assert.equal(s.finestraPC, GETTONE)
  assert.equal('TALOS_FINESTRA_PC' in s.perIlPortachiavi, false)
  assert.equal('TALOS_FINESTRA_PC' in s.perR4, false)
  const senza = await leggiSegretiDaStdin({ env, evoluzione: true, stdin: stdin(`TALOS_HARNESS_UI_TOKEN=${'a'.repeat(64)}\n`) })
  assert.deepEqual(Object.keys(senza).sort(), ['perIlPortachiavi', 'perR4'], 'without it, the same shape as before')
  await assert.rejects(leggiSegretiDaStdin({ env, evoluzione: true, stdin: stdin(`TALOS_HARNESS_UI_TOKEN=${'a'.repeat(64)}\nTALOS_FINESTRA_PC=corto\n`) }), { code: 'SECRETS_STDIN_MALFORMED' })
  await assert.rejects(leggiSegretiDaStdin({ env, evoluzione: true, stdin: stdin(`TALOS_HARNESS_UI_TOKEN=${'a'.repeat(64)}\nTALOS_HARNESS_UI_ALTRO=x\n`) }), { code: 'SECRETS_STDIN_UNKNOWN_NAME' })
})

test('EV1E-FP-07 the child gets the third token on stdin only; an inherited one is stripped from the environment', () => {
  const percorsi = { root: 'C:/talos', bootstrap: 'C:/talos/desktop/child-bootstrap.mjs', server: 'C:/talos/server.mjs' }
  const base = { execPath: 'C:/talos/node.exe', percorsi, port: 5143, token: 'a'.repeat(64), reportFile: 'C:/t/r.json', dataDir: 'C:/t/d', scratchDir: 'C:/t/s', env: { TALOS_FINESTRA_PC: 'eredita', PATH: 'x' }, evoluzione: true } // merge review 029, point 2: only with Evolution on (off: EVV-D3)
  const prima = creaAvvioFiglio(base)
  assert.equal(prima.segreti, `TALOS_HARNESS_UI_TOKEN=${'a'.repeat(64)}\n`, 'without the third token: the same bytes as before')
  assert.equal('TALOS_FINESTRA_PC' in prima.options.env, false)
  const dopo = creaAvvioFiglio({ ...base, gettoneFinestraPC: GETTONE })
  assert.equal(dopo.segreti, `TALOS_HARNESS_UI_TOKEN=${'a'.repeat(64)}\nTALOS_FINESTRA_PC=${GETTONE}\n`)
  assert.equal(dopo.args.join(' ').includes(GETTONE), false, 'never in argv')
  assert.throws(() => creaAvvioFiglio({ ...base, gettoneFinestraPC: 'corto' }), /Gettone della finestra del PC non valido/)
})
