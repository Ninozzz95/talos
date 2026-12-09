import { describe, expect, it } from 'vitest'
import { cartaApprovazioneR4 } from '@/lib/harness/r4/approvazioniR4'

/**
 * ⛔ D5 della revisione E1 (Desktop 05/11/2026 13:13, decisione 121, scelta C): la carta della chiamata che un modello ha scritto nel
 * testo (`tipo: 'chiamata-dal-testo'`, `verificaChiamataDalTesto` del nucleo, che chiede SEMPRE, anche in Accesso pieno) offriva
 * «Per questa sessione»: il telefono scriveva `sempre` su un tipo che non è un attrezzo e che il nucleo non guarda, quindi la chiamata
 * dopo chiedeva di nuovo. Una promessa falsa. Il PC toglie quel pulsante sulla carta dal testo (`legacy/app.js`, `sessioneBtn.remove()`
 * per `dalTesto`); quella emulata del PC ha «Per questo strumento in questa sessione» (`ambito: 'strumento'`), che il telefono non sa
 * ancora mandare: finché non c'è, il pulsante sparisce anche lì. Riga 19 del registro dell'owner, recupero di 2302519cc.
 */
const POLITICA = { permessi: 'On request', perAttrezzo: {} }

describe('⛔ D5/121: niente «Per questa sessione» sulla chiamata scritta nel testo', () => {
    it('CT-01 la carta di una chiamata dal testo non ha il terzo pulsante, emulata o no, in italiano e in inglese', () => {
        const emulata = { tipo: 'chiamata-dal-testo', emulata: true, semprePersona: true, toolCallId: 'c1', nome: 'scrivi', argomenti: { percorso: 'note.md' } }
        const testo = { tipo: 'chiamata-dal-testo', semprePersona: true, toolCallId: 'c2', nome: 'shell', argomenti: { comando: 'ls' } }
        for (const azione of [emulata, testo]) {
            expect(cartaApprovazioneR4(azione, POLITICA, 'it').terzo).toBeNull()
            expect(cartaApprovazioneR4(azione, POLITICA, 'en').terzo).toBeNull()
        }
    })

    it('CT-02 AL CONTRARIO: un attrezzo vero tiene «Per questa sessione»', () => {
        expect(cartaApprovazioneR4({ tipo: 'scrivi', percorso: 'note.md' }, POLITICA, 'it').terzo?.scelta).toBe('sessione')
    })

    it('CT-03 il sì resta uno solo: la nota dice che vale solo per questa richiesta, anche in Accesso pieno', () => {
        const azione = { tipo: 'chiamata-dal-testo', toolCallId: 'c3', nome: 'shell' }
        expect(cartaApprovazioneR4(azione, POLITICA, 'it').nota).toBe('Vale solo per questa richiesta')
        expect(cartaApprovazioneR4(azione, { permessi: 'Full access', perAttrezzo: { 'chiamata-dal-testo': 'sempre' } }, 'en').terzo).toBeNull()
        expect(cartaApprovazioneR4(azione, POLITICA, 'en').unaVolta).toBe('Allow once')
    })
})
