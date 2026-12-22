// @vitest-environment jsdom
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { effectScope } from 'vue'
import { createTalosI18n } from '@/i18n'
import TalosCodiceR4Approvazione from '@/components/codice/TalosCodiceR4Approvazione.vue'
import TalosCodiceR4CartaAutomazione from '@/components/codice/TalosCodiceR4CartaAutomazione.vue'
import { TALOS_APPROVAZIONI_R4 } from '@/lib/harness/r4/approvazioniPonte'
import { fraseSoloSulPcR4 } from '@/lib/harness/r4/approvazioniR4'
import { useConversazioneR4 } from '@/composables/useConversazioneR4'

/**
 * Decisione dell'owner 20/12/2026: quattro richieste si consentono solo dal computer; da un telefono vale solo il no. Il PC segna la
 * carta (`siSoloSulPC`) e rifiuta un sì col 403 `permission-yes-only-on-computer`. Il campo vale solo quando il server è un altro.
 */
const IT = 'Per consentire, rispondi sul computer. Da qui puoi solo negare.'
const EN = 'To allow this, answer on the computer. From here you can only deny it.'
const SEGNO = { fraseChiave: 'server.approval.onlyOnComputer', frase: EN }
const CARTELLA = { tipo: 'shell', comando: 'ls', siSoloSulPC: SEGNO }
const AUTOMAZIONE = { tipo: 'automation_create', nome: 'Report', siSoloSulPC: SEGNO }

let i18n: { locale: { value: string } }
let linguaDiPrima = 'en'
type Esito = { ok: boolean; sempreNonSalvato: boolean; soloSulPC?: true }
function carta(azione: Record<string, unknown>, o: { remoto?: boolean; esito?: Esito; figlia?: boolean; componente?: typeof TalosCodiceR4Approvazione | typeof TalosCodiceR4CartaAutomazione } = {}) {
    const rispondi = vi.fn(async () => o.esito ?? { ok: true, sempreNonSalvato: false })
    const voce = { requestId: 'q1', azione, esito: null, ...(o.figlia ? { figlia: { sessionId: 'f1', nome: 'Ada', politica: null } } : {}) }
    const w = mount((o.componente ?? TalosCodiceR4Approvazione) as typeof TalosCodiceR4Approvazione, {
        props: { voce: voce as never },
        global: { provide: { [TALOS_APPROVAZIONI_R4 as symbol]: {
            politica: () => ({ permessi: 'On request', perAttrezzo: {} }), leggiPolitica: async () => {}, rispondi, apriFiglia: () => {},
            ...(o.remoto === undefined ? {} : { pcRemoto: () => o.remoto }),
        } } },
    })
    const scelte = () => w.findAll('[data-scelta]').map((b) => b.attributes('data-scelta'))
    const frase = () => w.find('[data-parte="solo-sul-pc"]')
    return { w, rispondi, scelte, frase }
}

beforeAll(async () => {
    i18n = (await createTalosI18n()).global as unknown as typeof i18n
    linguaDiPrima = i18n.locale.value
})
beforeEach(() => { i18n.locale.value = 'it' })
afterAll(() => { i18n.locale.value = linguaDiPrima })

describe('il sì solo dal computer (owner 20/12/2026)', () => {
    it.each([['principale', {}], ['di una figlia', { figlia: true }], ['automazione', { componente: TalosCodiceR4CartaAutomazione }]])('SSP-01 sul PC remoto la carta %s tiene solo «Nega» e la frase', async (_n, o) => {
        const { w, rispondi, scelte, frase } = carta('componente' in o ? AUTOMAZIONE : CARTELLA, { remoto: true, ...o })
        expect(scelte()).toEqual(['nega'])
        expect(frase().text()).toBe(IT)
        expect(w.find('[data-parte="pulsanti"] [data-parte="nota"]').exists()).toBe(false)
        expect(w.get('[data-scelta="nega"]').attributes('aria-describedby')).toBe(frase().attributes('id'))
        await w.get('[data-scelta="nega"]').trigger('click')
        await flushPromises()
        expect(rispondi).toHaveBeenCalledTimes(1)
        expect((rispondi.mock.calls[0] as unknown[]).slice(0, 2)).toEqual(['q1', 'nega'])
    })

    it('SSP-02 in inglese le parole del PC', () => {
        i18n.locale.value = 'en'
        expect(carta(CARTELLA, { remoto: true }).frase().text()).toBe(EN)
    })

    it('SSP-03 il telefono è il server (o un ponte che non lo dice): il campo non toglie niente', () => {
        for (const remoto of [false, undefined]) {
            const { scelte, frase } = carta(CARTELLA, { remoto })
            expect(scelte()).toEqual(['nega', 'unaVolta', 'sessione'])
            expect(frase().exists()).toBe(false)
        }
        expect(carta(AUTOMAZIONE, { remoto: false, componente: TalosCodiceR4CartaAutomazione }).scelte()).toEqual(['nega', 'unaVolta'])
    })

    it('SSP-04 un PC di ieri senza il campo: tutto come prima', () => {
        const { scelte, frase } = carta({ tipo: 'shell', comando: 'ls' }, { remoto: true })
        expect(scelte()).toEqual(['nega', 'unaVolta', 'sessione'])
        expect(frase().exists()).toBe(false)
    })

    it('SSP-05 una chiave che il telefono non conosce: la frase del PC, testo semplice, una riga, tagliata', () => {
        const { w, frase, scelte } = carta({ ...CARTELLA, siSoloSulPC: { fraseChiave: 'server.approval.domani', frase: '<b>Solo\n\n lì</b>' } }, { remoto: true })
        expect(scelte()).toEqual(['nega'])
        expect(frase().text()).toBe('<b>Solo lì</b>')
        expect(w.find('[data-parte="solo-sul-pc"] b').exists()).toBe(false)
        const lunga = fraseSoloSulPcR4({ siSoloSulPC: { fraseChiave: 'server.approval.domani', frase: 'x'.repeat(5000) } }, 'it')!
        expect([...lunga]).toHaveLength(240)
        expect(lunga.endsWith('…')).toBe(true)
    })

    it('SSP-06 un segno senza parole utili toglie lo stesso il sì, con la frase di casa; nessun segno: niente', () => {
        for (const siSoloSulPC of [{}, true, { frase: 7 }, { fraseChiave: 'server.approval.domani', frase: '  ' }]) expect(fraseSoloSulPcR4({ siSoloSulPC }, 'it')).toBe(IT)
        for (const a of [{}, { siSoloSulPC: null }, { siSoloSulPC: false }, null]) expect(fraseSoloSulPcR4(a, 'it')).toBeNull()
    })

    it.each([['principale', {}], ['automazione', { componente: TalosCodiceR4CartaAutomazione }]])('SSP-07 il 403 su una carta %s non segnata: la frase, la carta aperta, «Nega» vivo, nessun errore', async (_n, o) => {
        const { siSoloSulPC: _via, ...azione } = 'componente' in o ? AUTOMAZIONE : CARTELLA
        const { w, rispondi, scelte, frase } = carta(azione, { remoto: true, esito: { ok: false, sempreNonSalvato: false, soloSulPC: true }, ...o })
        await w.get('[data-scelta="unaVolta"]').trigger('click')
        await flushPromises()
        expect(scelte()).toEqual(['nega'])
        expect(frase().text()).toBe(IT)
        expect(frase().attributes('role')).toBe('alert')
        expect(w.find('[data-parte="non-inviata"]').exists()).toBe(false)
        expect(w.attributes('data-tono')).toBe('attesa')
        expect(w.get('[data-scelta="nega"]').attributes('disabled')).toBeUndefined()
        await w.get('[data-scelta="nega"]').trigger('click')
        expect(rispondi).toHaveBeenCalledTimes(2)
        // la risposta arriva dal PC: la carta si chiude e dice da dove
        await w.setProps({ voce: { requestId: 'q1', azione, esito: { approvato: true } } as never })
        expect(scelte()).toEqual([])
        expect(frase().exists()).toBe(false)
        expect(w.get('[data-parte="esito"]').exists()).toBe(true)
    })

    it('SSP-08 la risposta dal PC chiude la carta segnata, e dice «da un\'altra finestra»', async () => {
        i18n.locale.value = 'en'
        const { w, scelte, frase } = carta(CARTELLA, { remoto: true })
        await w.setProps({ voce: { requestId: 'q1', azione: CARTELLA, esito: { approvato: true } } as never })
        expect(scelte()).toEqual([])
        expect(frase().exists()).toBe(false)
        expect(w.get('[data-parte="esito"]').text()).toBe('Approved from another window')
    })
})

describe('il 403 del PC nella conversazione', () => {
    const scope = effectScope()
    afterEach(() => scope.stop())
    it('SSP-09 il motivo noto torna alla carta e non diventa un errore; un altro 403 resta un errore', async () => {
        let reason = 'permission-yes-only-on-computer'
        const cliente = {
            richiesta: async () => ({ stato: 403, corpo: JSON.stringify({ ok: false, error: { code: 'APPROVAL_ANSWER_FORBIDDEN', message: 'grezzo', reason } }) }),
            apriFlusso: async () => undefined, chiudiFlusso: async () => undefined, addListener: async () => ({ remove: async () => undefined }),
        }
        const conv = scope.run(() => useConversazioneR4({ cliente: cliente as never, cartella: '/w', sessioneId: 's1', attesaRiapertura: () => 0 }))!
        expect(await conv.rispondiApprovazione('q1', 'unaVolta', 'shell')).toEqual({ ok: false, sempreNonSalvato: false, soloSulPC: true })
        expect(conv.errore.value).toBeNull()
        reason = 'other'
        expect(await conv.rispondiApprovazione('q1', 'unaVolta', 'shell')).toEqual({ ok: false, sempreNonSalvato: false })
        expect(conv.errore.value).toMatchObject({ code: 'APPROVAL_ANSWER_FORBIDDEN' })
    })
})
