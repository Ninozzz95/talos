// @vitest-environment jsdom
import { defineComponent, h, reactive, ref, shallowRef } from 'vue'
import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import type { Router } from 'vue-router'
import {
    useIngressoRiprendi,
    useMostraLaChat,
    useRipresaDellaChat,
    type IngressoRiprendi,
    type RipresaDellaChat,
} from '@/composables/useIngressoRiprendi'

/** Monta le due metà come nell'app: `App.vue` sopra, la schermata della chat sotto. */
function monta(opzioni: { uiDiRipiego?: boolean, stazione?: boolean, radice?: boolean } = {}) {
    const bloccato = ref(false)
    const introAperta = ref(false)
    const activeSession = ref<{ id: string } | null>({ id: 'aperta' })
    const state = reactive({ sending: false, persistenceStatus: 'ready' })
    const mondo = reactive({ temporanea: false, stazione: opzioni.stazione ?? false, radice: opzioni.radice ?? true, occupata: false })
    const scelte: string[] = []
    const currentRoute = shallowRef({ name: 'chat' as string | undefined })
    let ingresso!: IngressoRiprendi
    let ripresa: RipresaDellaChat | null = null
    let chatVisibile!: Readonly<{ value: boolean }>
    let mostraLaChat!: () => void

    const Schermata = defineComponent({
        setup() {
            const lato = useRipresaDellaChat({ currentRoute } as unknown as Pick<Router, 'currentRoute'>)
            ripresa = lato.ripresa
            mostraLaChat = useMostraLaChat()
            chatVisibile = lato.chatVisibile
            return () => h('div')
        },
    })
    mount(defineComponent({
        setup() {
            ingresso = useIngressoRiprendi({
                bloccato,
                introAperta,
                uiDiRipiego: opzioni.uiDiRipiego ?? false,
                chat: { activeSession, state },
                temporanea: () => mondo.temporanea,
                inStazione: () => mondo.stazione,
                allaRadice: () => mondo.radice,
                occupata: () => mondo.occupata,
                scegliChat: (id) => { scelte.push(id) },
            })
            return () => h(Schermata)
        },
    }))
    if (!ripresa) throw new Error('la schermata non ha ricevuto la ripresa')
    return { ingresso, ripresa: ripresa as RipresaDellaChat, chatVisibile, mostraLaChat, bloccato, introAperta, state, mondo, scelte, currentRoute }
}

/** Fino a Riprendi in vista: avvio deciso, chat pronta, elenchi letti. */
function inRiprendi(opzioni: Parameters<typeof monta>[0] = {}) {
    const m = monta(opzioni)
    m.ingresso.decidiAvvio(null)
    m.ripresa.pronta.value = true
    m.ingresso.apriRipresa()
    expect(m.ingresso.inRipresa.value).toBe(true)
    return m
}

describe('RIPRENDI-INGRESSO · lo stato dell’ingresso', () => {
    it('va da avvio a neutro, a ripresa, a chat: in quest’ordine e senza saltare', () => {
        const m = monta()
        // avvio: niente da mostrare, gli elenchi arrivati presto non aprono niente
        m.ripresa.pronta.value = true
        expect(m.ingresso.puoRiprendere.value).toBe(false)
        m.ingresso.apriRipresa()
        expect(m.ingresso.inRipresa.value).toBe(false)
        expect(m.chatVisibile.value).toBe(false)

        // neutro: gli elenchi si leggono, la chat sotto non è ancora guardata
        expect(m.ingresso.decidiAvvio(null)).toBeNull()
        expect(m.ingresso.puoRiprendere.value).toBe(true)
        expect(m.ingresso.inRipresa.value).toBe(false)
        expect(m.chatVisibile.value).toBe(false)

        m.ingresso.apriRipresa()
        expect(m.ingresso.inRipresa.value).toBe(true)
        expect(m.ingresso.puoRiprendere.value).toBe(true)
        expect(m.chatVisibile.value).toBe(false)

        m.ripresa.mostraChat()
        expect(m.ingresso.inRipresa.value).toBe(false)
        expect(m.ingresso.puoRiprendere.value).toBe(false)
        expect(m.chatVisibile.value).toBe(true)
    })

    it('fuori dalla radice, o con un invio in corso, l’avvio va dritto alla chat', () => {
        const altrove = monta({ radice: false })
        altrove.ingresso.decidiAvvio(null)
        expect(altrove.ripresa.coperta.value).toBe(false)

        const invio = monta()
        invio.state.sending = true
        invio.ingresso.decidiAvvio(null)
        expect(invio.ripresa.coperta.value).toBe(false)
    })

    it('non offre Riprendi finché la chat non è pronta, letta e senza blocco', () => {
        const m = monta()
        m.ingresso.decidiAvvio(null)
        expect(m.ingresso.puoRiprendere.value).toBe(false)
        m.ripresa.pronta.value = true
        expect(m.ingresso.puoRiprendere.value).toBe(true)

        m.state.persistenceStatus = 'loading'
        expect(m.ingresso.puoRiprendere.value).toBe(false)
        m.state.persistenceStatus = 'ready'
        for (const copertura of [m.bloccato, m.introAperta]) {
            copertura.value = true
            expect(m.ingresso.puoRiprendere.value).toBe(false)
            copertura.value = false
        }
        for (const caso of ['temporanea', 'stazione'] as const) {
            m.mondo[caso] = true
            expect(m.ingresso.puoRiprendere.value).toBe(false)
            m.mondo[caso] = false
        }
        m.state.sending = true
        expect(m.ingresso.puoRiprendere.value).toBe(false)
        m.state.sending = false
        expect(m.ingresso.puoRiprendere.value).toBe(true)
    })

    it.each([
        ['toccare la chat', (i: IngressoRiprendi) => i.interazioneChat()],
        ['scegliere una chat', (i: IngressoRiprendi) => i.mostraChat()],
        ['non avere niente da riprendere', (i: IngressoRiprendi) => i.nienteDaRiprendere()],
    ])('una scelta esplicita vince su una lettura lenta: %s', (_nome, scelta) => {
        const m = monta()
        m.ingresso.decidiAvvio(null)
        scelta(m.ingresso)
        // gli elenchi arrivano adesso
        m.ingresso.apriRipresa()
        expect(m.ingresso.inRipresa.value).toBe(false)
        expect(m.chatVisibile.value).toBe(true)
        // e nemmeno Indietro riporta a un Riprendi che non si è mai visto
        expect(m.ingresso.tornaARiprendi()).toBe(false)
    })

    it('una scelta fatta prima della decisione d’avvio resta', () => {
        const m = monta()
        m.ingresso.interazioneChat()
        m.ingresso.decidiAvvio(null)
        m.ingresso.apriRipresa()
        expect(m.ingresso.inRipresa.value).toBe(false)
        expect(m.chatVisibile.value).toBe(true)
    })

    it('gli elenchi arrivati mentre si è in un’altra pagina non aprono Riprendi', () => {
        const m = monta({ stazione: true })
        m.ingresso.decidiAvvio(null)
        m.ingresso.apriRipresa()
        expect(m.ingresso.inRipresa.value).toBe(false)
    })

    it('toccare la chat che sta sotto non chiude Riprendi', () => {
        const m = inRiprendi()
        m.ingresso.interazioneChat()
        expect(m.ingresso.inRipresa.value).toBe(true)
    })

    it('Indietro torna a Riprendi una volta sola', () => {
        const m = inRiprendi()
        expect(m.ingresso.tornaARiprendi()).toBe(false)
        m.ingresso.mostraChat()
        // la seconda chiamata della schermata, dopo il cambio di chat, non cancella il ritorno
        m.ripresa.mostraChat()
        expect(m.ingresso.tornaARiprendi()).toBe(true)
        expect(m.ingresso.puoRiprendere.value).toBe(true)
        expect(m.ingresso.tornaARiprendi()).toBe(false)
    })

    it('Indietro non torna a Riprendi col blocco né con una chat temporanea, e il ritorno resta buono per dopo', () => {
        const m = inRiprendi()
        m.ingresso.mostraChat()
        m.bloccato.value = true
        expect(m.ingresso.tornaARiprendi()).toBe(false)
        m.bloccato.value = false
        m.mondo.temporanea = true
        expect(m.ingresso.tornaARiprendi()).toBe(false)
        m.mondo.temporanea = false
        expect(m.ingresso.tornaARiprendi()).toBe(true)
    })

    it.each([
        ['durante una risposta', { sending: true }, { sending: false }],
        ['con l’archivio non pronto', { persistenceStatus: 'loading' }, { persistenceStatus: 'ready' }],
    ])('Indietro %s resta nella chat, non salta su Riprendi alla fine, e il ritorno resta buono per dopo', (_nome, durante, dopo) => {
        const m = inRiprendi()
        m.ingresso.mostraChat()
        Object.assign(m.state, durante)
        expect(m.ingresso.tornaARiprendi()).toBe(false)
        expect(m.chatVisibile.value).toBe(true)
        Object.assign(m.state, dopo)
        expect(m.ingresso.puoRiprendere.value).toBe(false)
        expect(m.chatVisibile.value).toBe(true)
        expect(m.ingresso.tornaARiprendi()).toBe(true)
    })

    it('chi porta alla chat senza cambiarla (un modello scelto in un’altra pagina) esce da Riprendi', () => {
        const m = inRiprendi()
        m.mostraLaChat()
        expect(m.ingresso.inRipresa.value).toBe(false)
        expect(m.chatVisibile.value).toBe(true)
    })

    it('una notifica vince sempre: all’avvio, durante la lettura, sopra Riprendi e sul ritorno', () => {
        const avvio = monta()
        expect(avvio.ingresso.decidiAvvio('/tasks')).toBe('/tasks')
        // la decisione aspetta `seguiNotifica`: intanto non si apre niente
        expect(avvio.ingresso.puoRiprendere.value).toBe(false)
        avvio.ingresso.apriRipresa()
        expect(avvio.ingresso.inRipresa.value).toBe(false)
        avvio.ingresso.seguiNotifica()
        expect(avvio.ripresa.coperta.value).toBe(false)

        const lettura = monta()
        lettura.ingresso.decidiAvvio(null)
        lettura.ingresso.seguiNotifica()
        lettura.ingresso.apriRipresa()
        expect(lettura.ingresso.inRipresa.value).toBe(false)

        const sopra = inRiprendi()
        sopra.ingresso.seguiNotifica()
        expect(sopra.ingresso.inRipresa.value).toBe(false)
        expect(sopra.ingresso.tornaARiprendi()).toBe(false)

        const ritorno = inRiprendi()
        ritorno.ingresso.mostraChat()
        ritorno.ingresso.seguiNotifica()
        expect(ritorno.ingresso.tornaARiprendi()).toBe(false)
    })

    it('la chat già aperta si mostra; un’altra passa dal cambio di chat; con un lavoro in corso non succede niente', () => {
        const m = inRiprendi()
        m.mondo.occupata = true
        m.ingresso.riprendiChat('aperta')
        m.ingresso.riprendiChat('altra')
        expect(m.scelte).toEqual([])
        expect(m.ingresso.inRipresa.value).toBe(true)

        m.mondo.occupata = false
        m.ingresso.riprendiChat('altra')
        expect(m.scelte).toEqual(['altra'])
        // la mostra la schermata, solo a cambio riuscito
        expect(m.ingresso.inRipresa.value).toBe(true)

        m.ingresso.riprendiChat('aperta')
        expect(m.scelte).toEqual(['altra'])
        expect(m.ingresso.inRipresa.value).toBe(false)
    })
})

describe('RIPRENDI-INGRESSO · quando la chat è guardata', () => {
    it('blocco e presentazione la coprono anche a chat aperta', () => {
        const m = monta()
        m.ingresso.mostraChat()
        expect(m.chatVisibile.value).toBe(true)
        for (const copertura of [m.bloccato, m.introAperta]) {
            copertura.value = true
            expect(m.chatVisibile.value).toBe(false)
            copertura.value = false
        }
    })

    it('con la `ui` spenta o una chat temporanea Riprendi non copre niente', () => {
        expect(monta({ uiDiRipiego: true }).chatVisibile.value).toBe(true)
        const m = monta()
        expect(m.chatVisibile.value).toBe(false)
        m.mondo.temporanea = true
        expect(m.chatVisibile.value).toBe(true)
    })

    it('sotto un’altra pagina non è guardata; un nome sconosciuto è la chat', () => {
        const m = monta()
        m.ingresso.mostraChat()
        m.currentRoute.value = { name: 'settings' }
        expect(m.chatVisibile.value).toBe(false)
        m.currentRoute.value = { name: 'pagina-che-non-esiste' }
        expect(m.chatVisibile.value).toBe(true)
        m.currentRoute.value = { name: undefined }
        expect(m.chatVisibile.value).toBe(true)
    })

    it('montata da sola la schermata non ha la ripresa e la chat è guardata', () => {
        let lato!: ReturnType<typeof useRipresaDellaChat>
        mount(defineComponent({
            setup() {
                lato = useRipresaDellaChat({} as unknown as Pick<Router, 'currentRoute'>)
                return () => h('div')
            },
        }))
        expect(lato.ripresa).toBeNull()
        expect(lato.chatVisibile.value).toBe(true)
    })
})
