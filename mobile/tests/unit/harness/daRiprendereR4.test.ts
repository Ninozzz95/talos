import { describe, expect, it } from 'vitest'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import {
    MOTIVI_DA_RIPRENDERE_R4,
    passoDaRiprendereR4,
    STATO_INIZIALE_DA_RIPRENDERE_R4,
    statoDaRiprendereDallaRigaR4,
    tastoRiprendiAccesoR4,
    type StatoDaRiprendereR4,
} from '@/lib/harness/r4/daRiprendereR4'

/**
 * Decisions 198-199, row 19 of the 0.1.53 audit: the ▶ Resume of Code follows the same rule as the server and the PC. The cases
 * file is the PC's, copied byte for byte: its sha is pinned, so a change on the PC shows up here.
 */
const CASI = resolve(__dirname, '..', '..', 'fixtures', 'r4', 'da-riprendere.casi.json')
const testo = readFileSync(CASI)
const casi = (JSON.parse(testo.toString('utf8')) as { casi: { nome: string; eventi: Record<string, unknown>[]; atteso: string | null }[] }).casi

describe('the ▶ Resume rule on the phone (198-199)', () => {
    it('DR-01 the shared cases are the PC copy, byte for byte, and they all pass through the phone rule', () => {
        expect(createHash('sha256').update(testo).digest('hex')).toBe('aa74f3431fe1a94654683038c1622a22baa310ddf461f88a087d587166e5d93f')
        expect(casi.length).toBeGreaterThanOrEqual(10)
        for (const caso of casi) {
            const stato = caso.eventi.reduce<StatoDaRiprendereR4>(passoDaRiprendereR4, STATO_INIZIALE_DA_RIPRENDERE_R4)
            expect(stato.valore, caso.nome).toBe(caso.atteso)
        }
    })

    it('DR-02 the row: the four reasons pass, an unknown value is «nothing», a row without the field (older PC) is unknown', () => {
        expect([...MOTIVI_DA_RIPRENDERE_R4]).toEqual(['fermata', 'errore', 'giri-finiti', 'interrotta'])
        for (const valore of MOTIVI_DA_RIPRENDERE_R4) expect(statoDaRiprendereDallaRigaR4({ daRiprendere: valore })).toEqual({ valore, nonInviata: false })
        for (const valore of [null, 'in-pausa', 'qualcosa', 3]) expect(statoDaRiprendereDallaRigaR4({ daRiprendere: valore })).toEqual({ valore: null, nonInviata: false })
        for (const riga of [{}, { conclusa: true }, null, undefined, 'riga']) expect(statoDaRiprendereDallaRigaR4(riga)).toBeNull()
    })

    it('DR-03 the button: on only with something to resume; off with a turn running, the contact lost, the session gone', () => {
        for (const valore of MOTIVI_DA_RIPRENDERE_R4) {
            const stato = { valore, nonInviata: false }
            expect(tastoRiprendiAccesoR4({ stato }), valore).toBe(true)
            expect(tastoRiprendiAccesoR4({ stato, giroAttivo: true }), valore).toBe(false)
            expect(tastoRiprendiAccesoR4({ stato, contattoPerso: true }), valore).toBe(false)
            expect(tastoRiprendiAccesoR4({ stato, rigaPresente: false }), valore).toBe(false)
            expect(tastoRiprendiAccesoR4({ stato, rigaPresente: true }), valore).toBe(true)
        }
        expect(tastoRiprendiAccesoR4({ stato: { valore: null, nonInviata: false } })).toBe(false)
        expect(tastoRiprendiAccesoR4({ stato: { valore: 'qualcosa', nonInviata: false } as unknown as StatoDaRiprendereR4 })).toBe(false)
        // unknown (older PC, or the list not read yet): as before, on; the other guards still hold
        expect(tastoRiprendiAccesoR4({ stato: null })).toBe(true)
        expect(tastoRiprendiAccesoR4({ stato: null, giroAttivo: true })).toBe(false)
    })

    it('DR-04 live: Stop turns it on, a new turn turns it off, a good end keeps it off, a request back to the composer is not resumable', () => {
        let s = passoDaRiprendereR4({ valore: null, nonInviata: false }, { type: 'RunStarted' })
        s = passoDaRiprendereR4(s, { type: 'RunError', code: 'fermato' })
        expect(s.valore).toBe('fermata')
        s = passoDaRiprendereR4(s, { type: 'CUSTOM', name: 'talos.fine-rigiocata' })
        expect(s.valore).toBe('fermata')
        s = passoDaRiprendereR4(s, { type: 'TextMessageContent' })
        expect(s.valore).toBe('fermata')
        s = passoDaRiprendereR4(s, { type: 'RunStarted' })
        expect(s).toEqual({ valore: null, nonInviata: false })
        s = passoDaRiprendereR4(s, { type: 'RunError', code: 'giri-esauriti' })
        expect(s.valore).toBe('giri-finiti')
        expect(passoDaRiprendereR4(s, { type: 'RunFinished' })).toEqual({ valore: null, nonInviata: false })
        const nonInviata = passoDaRiprendereR4(passoDaRiprendereR4(null, { type: 'RunStarted' }), { type: 'CUSTOM', name: 'talos.richiesta-non-inviata' })
        expect(passoDaRiprendereR4(nonInviata, { type: 'RunError', code: 'PROVIDER_ERROR' })).toEqual({ valore: null, nonInviata: true })
        for (const code of ['in-pausa', 'rifiuto-del-modello']) expect(passoDaRiprendereR4(null, { type: 'RunError', code }).valore).toBeNull()
        expect(passoDaRiprendereR4(null, { type: 'RunError', code: 'PROVIDER_EMPTY_RESPONSE', classe: 'rifiuto-del-modello' }).valore).toBeNull()
        expect(passoDaRiprendereR4(null, { type: 'RunError', code: 'PROVIDER_EMPTY_RESPONSE' }).valore).toBe('errore')
        expect(passoDaRiprendereR4(null, { type: 'RunError' }).valore).toBe('errore')
    })
})
