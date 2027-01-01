import { talosRottaDellaChat } from '@/lib/notifications/rottaNotifica'
import { talosFraseDelGiro, talosTitoloChatPerNotifica, type TalosTraduttoreNotifica } from '@/lib/notifications/testoNotifica'
import { createTalosRunKeeper, type TalosRunKeeper } from '@/services/longRunKeeper'

export interface TalosCustodeDellaChat extends TalosRunKeeper {
    /** Un giro di strumenti comincia: la notifica dice cosa fa, in parole. */
    strumenti(chiamate: readonly { readonly name: string }[]): void
    /** Il modello scrive: prima del primo strumento, e di nuovo dopo l'ultimo. */
    risponde(): void
}

/** Il custode di UN giro di chat: titolo, passo in corso e chat da riaprire. Riga 343. */
export function talosCustodeDellaChat(
    chat: { id: string; titolo: string | null | undefined; daIntitolare: boolean },
    t: TalosTraduttoreNotifica,
): TalosCustodeDellaChat {
    const custode = createTalosRunKeeper(talosTitoloChatPerNotifica(chat, t), {
        testo: t('workNotification.answering'),
        rotta: talosRottaDellaChat(chat.id),
    })
    return {
        ...custode,
        strumenti: (chiamate) => custode.engage(talosFraseDelGiro(chiamate.map((c) => c.name), t)),
        risponde: () => custode.describe(t('workNotification.answering')),
    }
}
