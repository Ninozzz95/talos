import type { TemporaryExitTarget } from '@/composables/useTalosTemporaryExit'
import type { Router } from 'vue-router'
import type { TalosTranslate } from '@/i18n/contracts'
import { talosDaIntitolare } from '@/stores/chat'
import type { ChatController } from '@/stores/chatController'
import { talosLeggiRottaNotifica } from './rottaNotifica'

/**
 * Riga 343: che cosa succede quando si tocca una notifica. Sta fuori dal pezzo d'avvio: `App.vue` lo carica al primo tocco.
 *
 * Tre regole. Col PIN chiuso non si apre e non si legge niente: la destinazione aspetta lo sblocco. Ad app appena partita
 * l'elenco delle chat non c'è ancora: si aspetta. Una chat temporanea non si lascia senza la domanda di sempre.
 */
export interface TalosPortaDelTocco {
    bloccata(): boolean
    /** L'elenco delle chat caricato, o il tentativo finito. */
    pronta(): Promise<unknown>
    /** Le chat che la persona vede nell'elenco. */
    chat(): readonly { readonly id: string, readonly title: string, readonly metadata?: Readonly<Record<string, unknown>> }[]
    chiediUscita(meta: TemporaryExitTarget & { kind: 'open' }, prosegui: () => void, resta?: () => void): void
    senzaTitolo(): string
    scegli(id: string): Promise<unknown>
    /** Chiude ciò che copre la pagina: l'ingresso «Riprendi» e il menu. */
    entra(): void
    vai(path: string, query: Record<string, string>): Promise<unknown>
}

export interface TalosToccoNotifica {
    segui(indirizzo: string): Promise<void>
    sbloccata(): Promise<void>
}

/** Le strade vere dell'app. Stanno qui e non in `App.vue`, che pesa sul pezzo d'avvio. */
export function talosToccoDellaApp(
    controllore: Pick<ChatController, 'init' | 'archivio' | 'chat' | 'sessionLifecycle'>,
    chiediUscita: TalosPortaDelTocco['chiediUscita'],
    t: TalosTranslate,
    router: Pick<Router, 'push'>,
    bloccata: () => boolean,
    entra: () => void,
): TalosToccoNotifica {
    const { chat } = controllore
    return createTalosToccoNotifica({
        bloccata,
        // Solo l'archivio: `init` finisce dopo gli elenchi dei modelli di ogni fornitore, cioè dopo la rete, e un fornitore muto
        // terrebbe fermo il tocco o sposterebbe la persona molto dopo.
        pronta: async () => {
            void controllore.init().catch(() => undefined)
            await controllore.archivio
            if (chat.state.persistenceStatus !== 'ready') await chat.retryPersistence()
        },
        chat: () => chat.history,
        chiediUscita,
        senzaTitolo: () => t('chat.newChat'),
        scegli: (id) => controllore.sessionLifecycle.selectSession(id),
        entra,
        vai: (path, query) => router.push({ path, query }),
    })
}

export function createTalosToccoNotifica(porta: TalosPortaDelTocco): TalosToccoNotifica {
    let attesa: string | null = null
    let ultimo = 0
    let domanda = false

    async function segui(indirizzo: string): Promise<void> {
        const rotta = talosLeggiRottaNotifica(indirizzo)
        if (!rotta) return
        // La domanda della chat temporanea è a schermo: vale quella, e un altro tocco non deve lasciarne a metà la risposta.
        if (domanda && !porta.bloccata()) return
        const mio = ++ultimo
        attesa = indirizzo
        if (porta.bloccata()) return
        if (rotta.chat) {
            await porta.pronta().catch(() => undefined)
            // Un tocco più nuovo ha già deciso, o il blocco è scattato durante l'attesa: la destinazione resta per lo sblocco.
            if (mio !== ultimo || porta.bloccata()) return
        }
        attesa = null
        // Le sessioni del Codice stanno nello stesso archivio ma hanno la loro pagina; una chat cancellata non c'è più.
        const chat = porta.chat().find((voce) => voce.id === rotta.chat && voce.metadata?.codice !== true)
        if (chat) {
            const title = chat.title && !talosDaIntitolare(chat.title) ? chat.title : porta.senzaTitolo()
            domanda = true
            const lascia = await new Promise<boolean>((risposta) => {
                porta.chiediUscita({ kind: 'open', id: chat.id, title }, () => risposta(true), () => risposta(false))
            }).finally(() => { domanda = false })
            if (!lascia) {
                // Se a chiudere la domanda è stato il blocco, la persona non ha scelto: si richiede dopo lo sblocco.
                if (porta.bloccata() && mio === ultimo) attesa = indirizzo
                return
            }
            porta.entra()
            await porta.scegli(chat.id).catch(() => undefined)
            // Tornando nell'app il blocco può arrivare un attimo dopo il tocco e chiudere l'archivio a metà: si rifà allo sblocco.
            if (mio !== ultimo) return
            if (porta.bloccata()) {
                attesa = indirizzo
                return
            }
        } else {
            porta.entra()
        }
        await porta.vai(rotta.path, rotta.query).catch(() => undefined)
    }

    return {
        segui,
        async sbloccata() {
            if (attesa !== null && !porta.bloccata()) await segui(attesa)
        },
    }
}
