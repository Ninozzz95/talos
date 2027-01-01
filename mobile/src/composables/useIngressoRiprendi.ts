import { computed, inject, provide, ref, type ComputedRef, type InjectionKey, type Ref } from 'vue'
import type { Router } from 'vue-router'
import { TALOS_MOBILE_ROUTES } from '@/lib/mobileRoutes'

/**
 * L'ingresso di TALOS: «Riprendi» oppure la chat. Una sola apertura neutra per avvio. Il compositore resta montato,
 * nel proprio ambito di bozza. Una scelta esplicita vince anche su una lettura lenta.
 *
 * `avvio` (non si sa ancora dove si va) → `neutro` (aperto su «/», gli elenchi si leggono) → `ripresa` (Riprendi si
 * vede) → `chat`. Ogni strada esplicita porta a `chat`; solo Indietro dalla chat aperta da Riprendi torna a `neutro`.
 */
export type StatoIngresso = 'avvio' | 'neutro' | 'ripresa' | 'chat'

/** Ciò che la schermata della chat dice a `App.vue` e ciò che ne riceve. */
export interface RipresaDellaChat {
    /** La schermata ha letto la sua chat e la bozza. */
    readonly pronta: Ref<boolean>
    /** Qualcosa copre la chat: chi la tiene montata sotto non la sta guardando. */
    readonly coperta: Readonly<Ref<boolean>>
    mostraChat(): void
}

const RIPRESA_DELLA_CHAT: InjectionKey<RipresaDellaChat> = Symbol('talos-riprendi')

export interface FontiIngresso {
    readonly bloccato: Readonly<Ref<boolean>>
    readonly introAperta: Readonly<Ref<boolean>>
    /** `ui` spenta: niente Riprendi, e la chat non è mai coperta. */
    readonly uiDiRipiego: boolean
    readonly chat: {
        readonly activeSession: Readonly<Ref<{ readonly id: string } | null>>
        readonly state: { readonly sending: boolean, readonly persistenceStatus: string }
    }
    /** `App.vue` calcola queste più in basso: si leggono solo quando servono. */
    temporanea(): boolean
    inStazione(): boolean
    allaRadice(): boolean
    occupata(): boolean
    scegliChat(id: string): void
}

export interface IngressoRiprendi {
    readonly inRipresa: ComputedRef<boolean>
    readonly puoRiprendere: ComputedRef<boolean>
    mostraChat(): void
    interazioneChat(): void
    apriRipresa(): void
    nienteDaRiprendere(): void
    riprendiChat(id: string): void
    decidiAvvio(notifica: string | null): string | null
    seguiNotifica(): void
    tornaARiprendi(): boolean
}

export function useIngressoRiprendi(fonti: FontiIngresso): IngressoRiprendi {
    const pronta = ref(false)
    const ingresso = ref<StatoIngresso>('avvio')
    const inRipresa = computed(() => ingresso.value === 'ripresa')
    let ritornoAllaRipresa = false

    // Una chat già montata non va segnata letta prima di sapere se verrà aperta.
    const coperta = computed(() => fonti.bloccato.value || fonti.introAperta.value
        || (!fonti.uiDiRipiego && ingresso.value !== 'chat' && !fonti.temporanea()))
    const puoRiprendere = computed(() => pronta.value && !fonti.bloccato.value && !fonti.introAperta.value
        && fonti.chat.state.persistenceStatus === 'ready' && !fonti.temporanea()
        && (inRipresa.value || (ingresso.value === 'neutro' && !fonti.inStazione() && !fonti.chat.state.sending)))

    function mostraChat(): void {
        if (ingresso.value === 'chat') return
        ritornoAllaRipresa = inRipresa.value
        ingresso.value = 'chat'
    }

    provide(RIPRESA_DELLA_CHAT, { pronta, coperta, mostraChat })

    return {
        inRipresa,
        puoRiprendere,
        mostraChat,
        /** Toccare o scrivere nella chat mentre gli elenchi si leggono è già una scelta. */
        interazioneChat() {
            if (ingresso.value === 'avvio' || ingresso.value === 'neutro') ingresso.value = 'chat'
        },
        apriRipresa() {
            if (ingresso.value === 'neutro' && !fonti.inStazione()) ingresso.value = 'ripresa'
        },
        nienteDaRiprendere() {
            ingresso.value = 'chat'
        },
        riprendiChat(id) {
            if (fonti.occupata()) return
            if (id === fonti.chat.activeSession.value?.id) mostraChat()
            else fonti.scegliChat(id)
        },
        /** Una notifica toccata ad app chiusa decide lei: qui passa intatta, e `seguiNotifica` chiude l'ingresso. */
        decidiAvvio(notifica) {
            if (!notifica && ingresso.value === 'avvio') {
                ingresso.value = fonti.allaRadice() && !fonti.chat.state.sending ? 'neutro' : 'chat'
            }
            return notifica
        },
        seguiNotifica() {
            ingresso.value = 'chat'
            ritornoAllaRipresa = false
        },
        /**
         * Indietro dalla chat aperta da Riprendi: vero una volta sola, mai col blocco o con una chat temporanea.
         * Durante una risposta, o con l'archivio non pronto, Riprendi non può mostrarsi: si resta nella chat, e il ritorno
         * vale per dopo. Prima Indietro non faceva niente e la schermata saltava su Riprendi a fine risposta.
         */
        tornaARiprendi() {
            if (!ritornoAllaRipresa || fonti.bloccato.value || fonti.temporanea()
                || fonti.chat.state.sending || fonti.chat.state.persistenceStatus !== 'ready') return false
            ritornoAllaRipresa = false
            ingresso.value = 'neutro'
            return true
        },
    }
}

/** Per chi porta alla chat senza cambiarla (una scelta in un'altra pagina): senza, sotto resterebbe Riprendi. */
export function useMostraLaChat(): () => void {
    const ripresa = inject(RIPRESA_DELLA_CHAT, null)
    return () => ripresa?.mostraChat()
}

/**
 * Il lato della schermata della chat. `ripresa` manca quando la schermata è montata da sola (prove).
 *
 * ⛔ GUARDA-REG-01: questa schermata resta montata sotto le altre pagine; la chat si «guarda» solo quando è la pagina
 * aperta — la stessa regola di `activeRoute` in `App.vue` (un nome che non è una pagina conosciuta è la chat).
 * Dal router che la schermata usa già; senza una rotta nota (prove, avvio) la chat è la pagina.
 */
export function useRipresaDellaChat(router: Pick<Router, 'currentRoute'>): {
    ripresa: RipresaDellaChat | null
    chatVisibile: ComputedRef<boolean>
} {
    const ripresa = inject(RIPRESA_DELLA_CHAT, null)
    const chatVisibile = computed(() => {
        if (ripresa?.coperta.value) return false
        const nome = router.currentRoute?.value?.name
        return !TALOS_MOBILE_ROUTES.some((voce) => voce.name === nome && voce.name !== 'chat')
    })
    return { ripresa, chatVisibile }
}
