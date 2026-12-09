import { describe, expect, it } from 'vitest'
import { cartaApprovazioneR4, corpoApprovazioneR4 } from '@/lib/harness/r4/approvazioniR4'

/**
 * ⛔⛔ Decisione 220 dell'owner (05/11/2026 11:25, da R5/R5b del Tester), riga 252 del registro sul nucleo del PC 0.2.6: un comando del
 * terminale che scrive un file delle chiavi prende la chiave «scrittura»; quando il nucleo non sa dire se o dove il comando scrive,
 * mette nel segreto della carta `senzaSessione: true` (`talosHarness.mjs` della 0.2.6, `{ ...segreto, senzaSessione: true }`) e il sì
 * vale una volta sola. La carta del PC toglie «Consenti questo percorso per la sessione» (`legacy/app.js` della 0.2.6, `percorsoConsentibile`
 * con `azione.segreto.senzaSessione !== true`). Qui la stessa carta sul telefono, che risponde anche alle sessioni del PC.
 * Riga 19 del registro dell'owner, recupero di 5c64b0248 (che leggeva un campo `sessioneConsentibile` che nessun nucleo ha mai scritto).
 */
const POLITICA = { permessi: 'On request', perAttrezzo: {} }
// La forma vera della domanda del nucleo 0.2.6 per un comando che il nucleo non sa leggere fino in fondo
const conSegreto = (extra: Record<string, unknown> = {}, lingua = 'it', comando = 'echo X=2 >> .env') => cartaApprovazioneR4({
    tipo: 'shell', comando,
    segreto: { percorso: 'C:/progetti/talos/.env', classe: 'segreto', frase: 'It touches a file with secrets.', ...extra },
}, POLITICA, lingua)

describe('⛔ 220: «Consenti questo percorso per la sessione» solo quando il nucleo sa che il sì può valere per la sessione', () => {
    it('PS-01 con senzaSessione: true niente pulsante del percorso, in italiano e in inglese', () => {
        expect(conSegreto({ senzaSessione: true }, 'it').terzo).toBeNull()
        expect(conSegreto({ senzaSessione: true }, 'en').terzo).toBeNull()
    })

    it('PS-02 AL CONTRARIO: senza il campo, o con false, il pulsante del percorso resta (il nucleo sa che il comando legge)', () => {
        expect(conSegreto({}, 'it', 'cat .env').terzo?.scelta).toBe('percorso')
        expect(conSegreto({ senzaSessione: false }, 'it', 'cat .env').terzo?.scelta).toBe('percorso')
    })

    it('PS-03 il caso pericoloso resta chiuso: l\'unico sì possibile è «una volta», senza nessun ambito', () => {
        const carta = conSegreto({ senzaSessione: true })
        expect(carta.unaVolta).toBe('Consenti una volta')
        expect(corpoApprovazioneR4('r1', 'unaVolta')).toEqual({ requestId: 'r1', approvato: true })
    })

    it('PS-04 con senzaSessione la nota dice che vale solo per questa richiesta, in italiano e in inglese', () => {
        expect(conSegreto({ senzaSessione: true }, 'it').nota).toBe('Vale solo per questa richiesta')
        expect(conSegreto({ senzaSessione: true }, 'en').nota).toBe('Applies only to this request')
    })
})
