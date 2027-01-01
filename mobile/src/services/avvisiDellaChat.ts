import { stripLibrarySaveMarkers } from '@/lib/chat/librarySave'
import { talosSenzaEnvelopeToolResult } from '@/lib/chat/toolResultEnvelope'
import {
    talosAnteprimaPerNotifica, talosTitoloChatPerNotifica, type TalosTraduttoreNotifica,
} from '@/lib/notifications/testoNotifica'
import { extractToneSuggestion } from '@/lib/tone'
import { talosDaIntitolare } from '@/stores/chat'
import { talosNotify } from '@/stores/notificationCentre'

/*
 * Gli avvisi di una chat che si è fermata: la risposta c'è, oppure non è arrivata. Owner 06/08/2026: «se chiudo la chat e
 * finisce in bg deve spuntare una notifica con il messaggio, o un riassunto in poche parole».
 *
 * Peso `away`: mai un toast, chi guarda la chat l'ha già davanti. La chiave è la CHAT e non il messaggio: la notizia nuova
 * sostituisce la vecchia. Il modulo si carica solo a cose fatte: un avviso non ritarda e non rompe mai una risposta.
 */
interface ChatDellAvviso {
    id: string
    /** Le chat note: il titolo si legge adesso, perché può essere nato durante la risposta. */
    sessioni: ReadonlyArray<{ id: string; title: string }>
}

function avvisa(chat: ChatDellAvviso, body: string, t: TalosTraduttoreNotifica): void {
    const titolo = chat.sessioni.find((sessione) => sessione.id === chat.id)?.title ?? ''
    talosNotify({
        key: `chat:${chat.id}`,
        channel: 'chat',
        weight: 'away',
        // La conversazione dell'evento: chi la sta guardando non viene interrotto, chi ne guarda un'altra sì.
        surface: `chat:${chat.id}`,
        title: talosTitoloChatPerNotifica({ id: chat.id, titolo, daIntitolare: talosDaIntitolare(titolo) }, t),
        body,
        at: Date.now(),
    })
}

/**
 * La risposta è arrivata. `finale` è il testo del solo ultimo giro: `testo` unisce anche ciò che il modello ha scritto prima di
 * ogni strumento («Let me call…»), che nella chat sta sopra la riga dello strumento e in una notifica sembra la risposta.
 */
export async function talosAvvisaRispostaPronta(
    risposta: ChatDellAvviso & { testo: string; finale?: string; strumenti: readonly string[] },
    t: TalosTraduttoreNotifica,
): Promise<void> {
    if (stripLibrarySaveMarkers(risposta.testo).trim() === '') return
    const detto = risposta.finale === undefined
        ? risposta.testo
        : extractToneSuggestion(talosSenzaEnvelopeToolResult(risposta.finale)).text
    avvisa(risposta, await talosAnteprimaPerNotifica(risposta.id, stripLibrarySaveMarkers(detto), t, risposta.strumenti), t)
}

const SENZA_RETE = /Unable to resolve host|No address associated with hostname|ENETUNREACH|ERR_INTERNET_DISCONNECTED/i

/**
 * La risposta non è arrivata. Mai il codice o le parole del fornitore: quelle stanno nella chat, dove il tocco porta. «La rete non
 * c'è» solo quando lo dice il dispositivo, e mai per un modello che ci gira sopra. `salvo`: c'è un pezzo di risposta scritto davvero.
 */
export function talosAvvisaRispostaFallita(
    fallita: ChatDellAvviso & { errore: unknown; modello: string | null; salvo: boolean },
    t: TalosTraduttoreNotifica,
): void {
    const messaggio = fallita.errore instanceof Error ? fallita.errore.message : ''
    const senzaRete = !fallita.modello?.startsWith('local:')
        && ((typeof navigator !== 'undefined' && navigator.onLine === false) || SENZA_RETE.test(messaggio))
    const frase = t(senzaRete ? 'workNotification.replyOffline' : 'workNotification.replyFailed')
    avvisa(fallita, fallita.salvo ? `${frase} ${t('workNotification.replySaved')}` : frase, t)
}
