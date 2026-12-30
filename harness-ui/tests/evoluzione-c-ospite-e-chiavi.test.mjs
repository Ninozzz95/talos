/*
 * Evolution, 21/12/2026 (blocco C, punti 6 e 7).
 *  EVC-6: i metodi delle creazioni nel registro delle sessioni si aprono solo col VERO `true` dell'ospite. Senza ospite (Evolution
 *         spenta, CLI, telefono) sono rifiuti: prima `undefined === false` li lasciava passare.
 *  EVC-7: le chiavi rese dal TPM in questo avvio sono per cartella dei dati, come il rifiuto e la scelta del software.
 * Nessuna prova tocca il TPM vero: `esegui` è sempre finto.
 */
import assert from 'node:assert/strict'
import test from 'node:test'
import { generateKeyPairSync, sign } from 'node:crypto'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { metodiDelleCreazioni, ospiteDelleCreazioniDelGiro } from '../src/session-registry-creazioni.mjs'
import * as FIRMATORE from '../src/evoluzione/firmatore.mjs'
import * as FIRME from '../src/evoluzione/firme.mjs'

const ORIGINE = { tipo: 'creazione', id: 'crz_orologio1', versione: 1 }

/** I metodi veri con un registro finto attorno: `aperture` conta ciò che è arrivato davvero alla sessione. */
function banco(ospiteCreazioniFn) {
  const aperture = []
  const voce = { sessionId: 's', messaggiDaCreazione: new Map() }
  const metodi = metodiDelleCreazioni({ sessioni: new Map([['s', voce]]), ospiteCreazioniFn, politicaCreazione: () => ({ livelloAccesso: 'pieno' }),
    richiediApprovazione: (v) => { aperture.push('carta'); v.approvazionePendente = { requestId: 'r' }; return Promise.resolve(true) },
    broadcast() {}, nessunoDavanti: () => false, livelloDiUnAnello: () => 'pieno', permessiOraNellaCartella: () => 'pieno', chiuso: () => false })
  const registro = Object.assign(metodi, { resume: () => { aperture.push('giro'); return { runId: 'r1' } } })
  return { aperture, prova: {
    riprendi: () => registro.riprendiDaCreazione('s', 'ciao', ORIGINE),
    modifica: () => registro.modificaCreazione({ sessionId: 's', messageId: 'm' }, { testo: 'ciao' }),
    richiedi: () => registro.richiediRipresaCreazione({ sessionId: 's', messageId: 'm' }, { tipo: 'creazione.elimina', soloSuQuestoPC: true }),
  } }
}
const ospite = (operativeOra) => Object.assign(() => ({ ok: true }), { operativeOra })

const CHIUSI = [
  ['nessun ospite', undefined], ['ospite null', null], ['ospite che non è una funzione', { operativeOra: () => true }],
  ['operativeOra false', ospite(() => false)], ['operativeOra undefined', ospite(() => undefined)],
  ['operativeOra 1', ospite(() => 1)], ['operativeOra "true"', ospite(() => 'true')],
  ['operativeOra promessa', ospite(() => Promise.resolve(true))], ['operativeOra valore, non funzione', ospite(true)],
  ['operativeOra che lancia', ospite(() => { throw new Error('rotto') })],
]
for (const [nome, fn] of CHIUSI) test(`EVC-6 ${nome}: i tre metodi rifiutano e la sessione non riceve niente`, () => {
  const b = banco(fn)
  assert.deepEqual(b.prova.riprendi(), { code: 'POLITICA_CREAZIONI' })
  assert.deepEqual(b.prova.modifica(), { ok: false })
  assert.deepEqual(b.prova.richiedi(), { ok: false })
  assert.deepEqual(b.aperture, [], 'nessun giro aperto, nessuna carta')
})

test('EVC-6 al contrario: col vero true i tre metodi arrivano alla sessione', () => {
  const b = banco(ospite(() => true))
  assert.equal(b.prova.riprendi().ok, true)
  assert.equal(b.prova.modifica().ok, true)
  assert.equal(b.prova.richiedi().ok, true)
  assert.deepEqual(b.aperture, ['giro', 'giro', 'carta'])
})

test('EVC-6 le altre due porte seguono la stessa regola: l ospite del giro e il ripristino dal menu', async () => {
  const giro = (fn) => ospiteDelleCreazioniDelGiro({ ospiteCreazioniFn: fn, voce: { sessionId: 's' }, nessunoDavanti: () => false })
  for (const [nome, fn] of CHIUSI) {
    assert.deepEqual(giro(fn), {}, nome)
    const voce = { sessionId: 's' }
    let chiamato = false
    const spia = typeof fn === 'function' ? Object.assign(() => { chiamato = true; return { ok: true } }, { operativeOra: fn.operativeOra }) : fn
    const m = metodiDelleCreazioni({ sessioni: new Map([['s', voce]]), ospiteCreazioniFn: spia, nessunoDavanti: () => false, chiuso: () => false,
      livelloDiUnAnello: () => 'pieno', permessiOraNellaCartella: () => 'pieno' })
    assert.deepEqual(await m.richiediRipristinoCreazione('s', { id: 'orologio', versione: 1, impronta: 'i' }), { ok: false }, nome)
    assert.equal(chiamato, false, nome)
  }
  assert.equal(typeof giro(ospite(() => true)).onCreazioniFn, 'function')
})

// ------------------------------------------------------------------------------------------------ EVC-7
const cartella = () => mkdtempSync(join(tmpdir(), 'evc7-'))
function tpmFinto() {
  const coppia = generateKeyPairSync('ec', { namedCurve: 'P-256' })
  const jwk = coppia.publicKey.export({ format: 'jwk' })
  const pubblica = Buffer.concat([Buffer.from([0x45, 0x43, 0x53, 0x31, 32, 0, 0, 0]), Buffer.from(jwk.x, 'base64url'), Buffer.from(jwk.y, 'base64url')]).toString('base64')
  return async (azione, o = {}) => azione === 'firma'
    ? { ok: true, valore: sign('sha256', Buffer.from(o.ingresso, 'base64'), { key: coppia.privateKey, dsaEncoding: 'ieee-p1363' }).toString('base64') }
    : { ok: true, creata: true, pubblica }
}
const ROTTO = async () => ({ ok: false, codice: 'chiave-non-nel-tpm' })
const crea = (cartellaDati, esegui) => FIRMATORE.creaFirmatoreTpm({ nome: 'TALOS-PROVA-EV-evc7', cartellaDati, esegui, attesaMs: 1 })
const provate = (dati) => FIRMATORE.chiaviTpmProvateInQuestoAvvio(dati)

test('EVC-7 due cartelle: ognuna vede solo la sua chiave, e il guasto di una non cancella la prova dell altra', async () => {
  const [a, b] = [cartella(), cartella()]
  const [fa, fb] = [await crea(a, tpmFinto()), await crea(b, tpmFinto())]
  assert.deepEqual([provate(a), provate(b)], [[fa.chiave], [fb.chiave]])
  assert.ok(Object.isFrozen(provate(a)))
  await assert.rejects(crea(a, ROTTO), { codice: 'chiave-tpm-rifiutata', causa: 'chiave-non-nel-tpm' })
  assert.deepEqual([provate(a), provate(b)], [[], [fb.chiave]], 'il guasto di A resta in A')
  assert.deepEqual(provate(join(b, 'x', '..')), [fb.chiave], 'la stessa cartella scritta in un altro modo')
})

test('EVC-7 la custodia mostrata: una chiave provata in A non è «trovata» in B', async () => {
  const [a, b] = [cartella(), cartella()]
  const f = await crea(a, tpmFinto())
  const byte = Buffer.from('creazione')
  const firma = await FIRME.firmaDiByteAsincrona(byte, f)
  const esito = FIRME.verificaFirmaDiByte(byte, firma, { chiaviDiQuestoPC: [f.chiave] })
  assert.equal(FIRMATORE.descriviCustodiaDiQuestoPC(firma, { esito, cartellaDati: a }).livello, 'tpm-trovata')
  assert.equal(FIRMATORE.descriviCustodiaDiQuestoPC(firma, { esito, cartellaDati: b }).livello, 'dichiarata')
  for (const storta of [null, undefined, '', 7]) assert.equal(FIRMATORE.descriviCustodiaDiQuestoPC(firma, { esito, cartellaDati: storta }).livello, 'dichiarata', String(storta))
})

test('EVC-7 senza cartella: la chiave non vale per nessuna cartella, e un guasto toglie ogni prova (lato prudente)', async () => {
  const a = cartella()
  const fa = await crea(a, tpmFinto())
  const senza = await crea(null, tpmFinto())
  assert.deepEqual(provate(a), [fa.chiave])
  for (const storta of [null, undefined, '', 7]) assert.deepEqual(provate(storta), [], String(storta))
  assert.ok(!FIRMATORE.chiaviTpmProvateInQuestoAvvio().includes(senza.chiave), 'non provata per nessuna cartella')
  await assert.rejects(crea(null, ROTTO), { codice: 'chiave-tpm-rifiutata', causa: 'chiave-non-nel-tpm' })
  assert.deepEqual(provate(a), [], 'non si sa di chi è il guasto: nessuno resta «trovata»')
})
