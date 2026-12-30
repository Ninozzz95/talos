/* The real door of the Evolution signer over a fake chip: no real key, no Windows helper. Same chip as in
 * evoluzione-c3-software-non-crea.test.mjs, shared by the tests of the round of 22/12. */
import { generateKeyPairSync } from 'node:crypto'
import { existsSync, mkdtempSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import * as FIRMATORE from '../../src/evoluzione/firmatore.mjs'
import { rimuoviCartellaDiProva } from './rimuovi-cartella-di-prova.mjs'

export const cng = hresult => ({ ok: false, codice: 'cng', hresult })
export const SENZA_CHIP = cng('0x8028400F'), ESISTE = cng('0x8009000F'), OCCUPATO = cng('0x80090030'), SERVIZIO_SPENTO = cng('0x80284010')
export const MANCA = { ok: false, codice: 'chiave-assente' }, SCADUTO = { ok: false, codice: 'tempo-scaduto' }
export const RIFIUTATA = { ok: false, codice: 'chiave-non-nel-tpm' }

function blobDi(publicKey) {
  const jwk = publicKey.export({ format: 'jwk' })
  return Buffer.concat([Buffer.from([0x45, 0x43, 0x53, 0x31, 32, 0, 0, 0]), Buffer.from(jwk.x, 'base64url'), Buffer.from(jwk.y, 'base64url')]).toString('base64')
}

/** `guasto` answers every key request (null: a healthy chip); `dentro` is the key it holds: only «crea» makes one. */
export function chipFinto(guasto = SENZA_CHIP) {
  const nuova = () => generateKeyPairSync('ec', { namedCurve: 'P-256' }).publicKey
  const chip = { guasto, dentro: null, chiamate: [], nuova,
    async esegui(azione, o = {}) {
      chip.chiamate.push(azione)
      if (azione === 'proteggi') return { ok: true, valore: Buffer.from(`P:${o.ingresso}`).toString('base64') }
      if (azione === 'svela') return { ok: true, valore: Buffer.from(o.ingresso, 'base64').toString().slice(2) }
      const r = typeof chip.guasto === 'function' ? chip.guasto(azione) : chip.guasto
      if (r) return r
      if (azione === 'crea') chip.dentro ??= nuova()
      return chip.dentro ? { ok: true, creata: false, pubblica: blobDi(chip.dentro) } : MANCA
    } }
  return chip
}

export const apriPorta = (cartellaDati, chip, M = FIRMATORE) => M.creaPortaDelFirmatore({ cartellaDati, esegui: chip.esegui, piattaforma: 'win32', attesaMs: 1 })

/** A data folder of its own, a chip and the door. `software()`: is there a software key on the disk? */
export function scena(t, guasto) {
  const dati = mkdtempSync(join(tmpdir(), 'talos-ev-c4-'))
  t.after(() => rimuoviCartellaDiProva(dati))
  const chip = chipFinto(guasto)
  return { dati, chip, porta: apriPorta(dati, chip), software: () => existsSync(join(dati, 'evoluzione', 'firmatore-software.json')) }
}

let avvii = 0
/** The module of the signer as a new start of TALOS sees it: nothing remembered in memory. */
export const nuovoAvvio = () => import(`../../src/evoluzione/firmatore.mjs?avvioC4=${(avvii += 1)}`)
