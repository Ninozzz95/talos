// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import TalosCodiceR4Approvazione from '@/components/codice/TalosCodiceR4Approvazione.vue'
import { TALOS_APPROVAZIONI_R4 } from '@/lib/harness/r4/approvazioniPonte'
import { cartaApprovazioneR4 } from '@/lib/harness/r4/approvazioniR4'

/*
 * UI-160, decisione 236 dell'owner (05/11/2026, variante A del bozzetto `in-corso/bozzetto-nota-della-carta`): la frase che dice
 * quanto vale un sì sta subito sotto il pulsante che spiega, anche col terzo pulsante. Reperto S3 del Tester sul Pad: «Vale solo
 * per questa richiesta» cadeva sotto «Per questa sessione». Il pulsante la annuncia con `aria-describedby` (WAI-ARIA 1.2).
 * Riga 19 del registro dell'owner, recupero di 5743f087c; in più la carta del segreto senza sì di sessione (220).
 */
const POLITICA = { permessi: null, perAttrezzo: {} }
const SCRIVI = { tipo: 'scrivi', percorso: 'note.md' }
const SEGRETO = { tipo: 'leggi', percorso: 'C:/u/.ssh/id_ed25519', segreto: { percorso: 'C:/u/.ssh/id_ed25519' } }
const WSL = { tipo: 'shell', comando: 'apt-get install jq', wslRoot: true }
const SEGRETO_UNA_VOLTA = { tipo: 'shell', comando: 'echo X=2 >> .env', segreto: { percorso: 'C:/p/.env', senzaSessione: true } }

function monta(azione: Record<string, unknown>) {
    return mount(TalosCodiceR4Approvazione, {
        props: { voce: { requestId: 'q1', azione, esito: null } as never },
        global: { provide: { [TALOS_APPROVAZIONI_R4 as symbol]: { politica: () => POLITICA, leggiPolitica: async () => {}, rispondi: vi.fn(async () => ({ ok: true, sempreNonSalvato: false })) } } },
    })
}

function legata(azione: Record<string, unknown>) {
    const w = monta(azione)
    const nota = w.get('[data-parte="nota"]')
    const gruppo = nota.element.parentElement!
    const pulsante = gruppo.querySelector('[data-scelta]')!
    return { w, nota, gruppo, pulsante }
}

describe('UI-160 la frase della carta sta sotto il pulsante che spiega', () => {
    it('NC-01 il modello dice quale pulsante spiega la frase: «Consenti una volta» di solito, il terzo col percorso del segreto', () => {
        expect(cartaApprovazioneR4(SCRIVI, POLITICA, 'it').notaDi).toBe('unaVolta')
        expect(cartaApprovazioneR4(SEGRETO, POLITICA, 'it').notaDi).toBe('terzo')
        expect(cartaApprovazioneR4(WSL, POLITICA, 'it').notaDi).toBe('unaVolta')
        expect(cartaApprovazioneR4(SEGRETO_UNA_VOLTA, POLITICA, 'en').notaDi).toBe('unaVolta')
    })

    it('NC-02 carta di tutti i giorni: la frase è nel gruppo di «Consenti una volta», non sotto «Per questa sessione»', () => {
        const { gruppo, pulsante, w } = legata(SCRIVI)
        expect(pulsante.getAttribute('data-scelta')).toBe('unaVolta')
        expect(gruppo.querySelector('[data-scelta="sessione"]')).toBeNull()
        expect(w.find('[data-scelta="sessione"]').exists()).toBe(true)
    })

    it('NC-03 file con segreti: la frase è nel gruppo del terzo pulsante', () => {
        const { pulsante } = legata(SEGRETO)
        expect(pulsante.getAttribute('data-scelta')).toBe('percorso')
    })

    it('NC-04 un solo sì (amministratore in WSL, o segreto che il nucleo non sa leggere, 220): la frase è nel gruppo dell’unico sì', () => {
        for (const azione of [WSL, SEGRETO_UNA_VOLTA]) {
            const { pulsante, w } = legata(azione)
            expect(pulsante.getAttribute('data-scelta')).toBe('unaVolta')
            expect(w.findAll('[data-scelta]').map((b) => b.attributes('data-scelta'))).toEqual(['nega', 'unaVolta'])
        }
    })

    it('NC-05 il pulsante annuncia la sua frase (aria-describedby), gli altri no', () => {
        for (const azione of [SCRIVI, SEGRETO, WSL, SEGRETO_UNA_VOLTA]) {
            const { nota, pulsante, w } = legata(azione)
            const id = nota.attributes('id')
            expect(id).toBeTruthy()
            expect(pulsante.getAttribute('aria-describedby')).toBe(id)
            expect(w.findAll(`[aria-describedby="${id}"]`)).toHaveLength(1)
        }
    })

    it('NC-06 due carte nella stessa pagina hanno frasi con id diversi', () => {
        const a = monta(SCRIVI).get('[data-parte="nota"]').attributes('id')
        const b = monta(SCRIVI).get('[data-parte="nota"]').attributes('id')
        expect(a).not.toBe(b)
    })

    it('NC-08 un segreto su una carta che toglie il pulsante del percorso (chiamata dal testo): la frase torna «una volta», sotto l’unico sì', () => {
        const azione = { tipo: 'chiamata-dal-testo', toolCallId: 'c1', nome: 'leggi', segreto: { percorso: 'C:/p/.env' } }
        for (const [lingua, frase] of [['it', 'Vale solo per questa richiesta'], ['en', 'Applies only to this request']] as const) {
            const carta = cartaApprovazioneR4(azione, POLITICA, lingua)
            expect(carta.terzo).toBeNull()
            expect(carta.nota).toBe(frase)
            expect(carta.notaDi).toBe('unaVolta')
        }
    })

    it('NC-07 il foglio di stile: pulsante e frase in colonna, a destra sotto «Consenti una volta», a tutta larghezza sotto il terzo', () => {
        const css = readFileSync(resolve(__dirname, '..', '..', '..', 'src', 'components', 'codice', 'codiceR4.css'), 'utf8')
        expect(css).toMatch(/\.talos-codice-r4-approvazione__coppia\s*\{[^}]*flex-direction:\s*column;[^}]*align-items:\s*flex-end;/u)
        expect(css).toMatch(/\.talos-codice-r4-approvazione__terzo\s*\{[^}]*flex-basis:\s*100%;[^}]*align-items:\s*stretch;/u)
    })
})
