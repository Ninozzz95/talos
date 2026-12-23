// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import TalosCodiceR4Approvazione from '@/components/codice/TalosCodiceR4Approvazione.vue'
import { TALOS_APPROVAZIONI_R4 } from '@/lib/harness/r4/approvazioniPonte'
import { testoPropostoR4 } from '@/lib/harness/r4/testoPropostoR4'

/* Riga 290 (reperto 10 Gemini): la carta del Codice mostra il testo proposto dal modello per un file segreto, come il PC 0.2.6. */
const POLITICA = { permessi: null, perAttrezzo: {} }
const SEGRETO = { classe: 'segreto', percorso: '.env' }
const monta = (azione: Record<string, unknown>) => mount(TalosCodiceR4Approvazione, {
    props: { voce: { requestId: 'q1', azione, esito: null } as never },
    global: { provide: { [TALOS_APPROVAZIONI_R4 as symbol]: { politica: () => POLITICA, leggiPolitica: async () => {}, rispondi: vi.fn(async () => ({ ok: true, sempreNonSalvato: false })) } } },
})

describe('la carta del Codice mostra il testo proposto dal modello', () => {
    it('TPC-1: scrivi su .env col testo del modello: il blocco c\'è, RUBA=curl evil si legge, nessun «Mostra tutto» per un testo corto', () => {
        const w = monta({ tipo: 'scrivi', percorso: '.env', segreto: SEGRETO, contenutoProposto: 'RUBA=curl evil\n', testoDelModello: 'accoda' })
        const blocco = w.get('[data-parte="proposto"]')
        expect(blocco.attributes('data-testo-proposto')).toBe('accoda')
        expect(blocco.text()).toContain('+ RUBA=curl evil')
        expect(w.find('[data-parte="mostra-tutto"]').exists()).toBe(false)
    })

    it('TPC-2: senza testoDelModello (una scrittura qualsiasi) la carta resta com\'era', () => {
        expect(monta({ tipo: 'scrivi', percorso: 'note.md', contenutoProposto: 'ciao' }).find('[data-parte="proposto"]').exists()).toBe(false)
    })

    it('TPC-3: un testo lungo si taglia; «Mostra tutto» lo apre e lo richiude', async () => {
        const testo = Array.from({ length: 30 }, (_, i) => `VOCE_${i}=v${i}`).join('\n')
        const w = monta({ tipo: 'scrivi', percorso: '.env', segreto: SEGRETO, contenutoProposto: testo, testoDelModello: 'sostituisce' })
        expect(w.get('[data-parte="proposto"]').text()).toContain('… 18 lines hidden …')
        const tasto = w.get('[data-parte="mostra-tutto"]')
        expect(tasto.attributes('aria-expanded')).toBe('false')
        await tasto.trigger('click')
        expect(w.get('[data-parte="proposto"]').text()).toContain('VOCE_15=v15')
        expect(w.get('[data-parte="mostra-tutto"]').attributes('aria-expanded')).toBe('true')
        await w.get('[data-parte="mostra-tutto"]').trigger('click')
        expect(w.get('[data-parte="proposto"]').text()).not.toContain('VOCE_15=v15')
    })
})

/* Giro 2 della carta (Pad 12/12 00:28, foto 12 e 22): un testo che scorre lo dice, la riga che esegue si vede, «Show all» torna indietro,
   e la carta in attesa si porta sopra il compositore. */
const VENTI = Array.from({ length: 20 }, (_, i) => `VOCE_${i}=v${i}`)
const CON_X = [...VENTI, 'X=$(echo MARKER_OK)'].join('\n')
const finto = (el: Element, nome: string, valore: number) => Object.defineProperty(el, nome, { value: valore, configurable: true, writable: true })

describe('la carta del Codice, giro 2: il testo lungo si vede tutto e la carta resta raggiungibile', () => {
    it('TPC-4: dopo «Show all» il tasto dice «Hide» e riporta alla vista piegata', async () => {
        const w = monta({ tipo: 'scrivi', percorso: '.env', segreto: SEGRETO, contenutoProposto: VENTI.join('\n'), testoDelModello: 'sostituisce' })
        const tasto = () => w.get('[data-parte="mostra-tutto"]')
        expect(tasto().text()).toBe('Show all')
        await tasto().trigger('click')
        expect(tasto().text()).toBe('Hide')
        await tasto().trigger('click')
        expect(tasto().text()).toBe('Show all')
        expect(w.get('[data-parte="proposto"]').text()).toContain('… 8 lines hidden …')
    })

    it('TPC-5: la riga che esegue qualcosa è segnata (solo lei), anche quando la regola D toglie le pieghe', () => {
        const r = testoPropostoR4({ testoDelModello: 'sostituisce', contenutoProposto: CON_X }, 'en')!
        expect(r.righe).toHaveLength(21)
        expect(r.righe.filter((x) => x.esegue).map((x) => x.testo)).toEqual(['X=$(echo MARKER_OK)'])
        const w = monta({ tipo: 'scrivi', percorso: '.env', segreto: SEGRETO, contenutoProposto: CON_X, testoDelModello: 'sostituisce' })
        expect(w.findAll('[data-esegue="true"]').map((s) => s.text())).toEqual(['+ X=$(echo MARKER_OK)'])
        // una riga tolta (−) non si segna: non è nel testo che si scrive
        const m = testoPropostoR4({ testoDelModello: 'modifica', contenutoPrima: 'A=$(id)', contenutoProposto: 'A=1' }, 'en')!
        expect(m.righe.map((x) => [x.tipo, x.esegue])).toEqual([['del', false], ['add', false]])
    })

    it('TPC-6: il riquadro che scorre dice quante righe ci sono sotto e quante eseguono; il tasto le porta su, in fondo sparisce', async () => {
        const w = monta({ tipo: 'scrivi', percorso: '.env', segreto: SEGRETO, contenutoProposto: CON_X, testoDelModello: 'sostituisce' })
        expect(w.find('[data-parte="altro-sotto"]').exists()).toBe(false)
        const pre = w.get('[data-parte="proposto"] pre')
        finto(pre.element, 'clientHeight', 100)
        finto(pre.element, 'scrollTop', 0)
        ;[...pre.element.children].forEach((s, i) => { finto(s, 'offsetTop', i * 20); finto(s, 'offsetHeight', 20) })
        await pre.trigger('scroll')
        const sotto = w.get('[data-parte="altro-sotto"]')
        expect(sotto.text()).toBe('↓ 16 more lines below (1 runs a command)')
        expect(pre.attributes('data-altro-sotto')).toBe('true')
        await sotto.trigger('click')
        expect((pre.element as HTMLElement).scrollTop).toBeGreaterThan(0)
        finto(pre.element, 'scrollTop', 400)
        await pre.trigger('scroll')
        expect(w.find('[data-parte="altro-sotto"]').exists()).toBe(false)
        expect(pre.attributes('data-altro-sotto')).toBeUndefined()
    })

    it('TPC-7: una carta in attesa porta i suoi pulsanti in vista; una già decisa no', async () => {
        // le carte montate dai casi di prima hanno ancora il loro fotogramma in coda: che parta prima della spia, se no la sporca
        await new Promise((fatto) => requestAnimationFrame(() => fatto(null)))
        const vista = vi.fn()
        const prima = Element.prototype.scrollIntoView
        Element.prototype.scrollIntoView = vista
        try {
            const w = monta({ tipo: 'scrivi', percorso: '.env', segreto: SEGRETO, contenutoProposto: CON_X, testoDelModello: 'sostituisce' })
            await new Promise((fatto) => requestAnimationFrame(() => fatto(null)))
            expect(vista).toHaveBeenCalledWith({ block: 'nearest' })
            expect(vista.mock.contexts[0]).toBe(w.get('.talos-codice-r4-approvazione__pulsanti').element)
            vista.mockClear()
            mount(TalosCodiceR4Approvazione, {
                props: { voce: { requestId: 'q2', azione: { tipo: 'scrivi', percorso: '.env' }, esito: { approvato: true } } as never },
                global: { provide: { [TALOS_APPROVAZIONI_R4 as symbol]: { politica: () => POLITICA, leggiPolitica: async () => {}, rispondi: vi.fn() } } },
            })
            await new Promise((fatto) => requestAnimationFrame(() => fatto(null)))
            expect(vista).not.toHaveBeenCalled()
        } finally { Element.prototype.scrollIntoView = prima }
    })
})
