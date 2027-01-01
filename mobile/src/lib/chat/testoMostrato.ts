/**
 * What a person reads of a message, in one place: the bubble, copy, select text, voice, share, library, export and Codice all ask here.
 * A model without a native tool format writes the call as text; that text is never shown, so no copy of the message may bring it back.
 */
import { talosT } from '@/i18n'
import { talosEraSoloUnaChiamata, talosSplitFinalThink, type TalosThinkSlice } from '@/lib/chat/thinkStream'

/**
 * `assistant`: the final reply; when it was only a call to a tool, the sentence that says so takes its place.
 * `passi`: the reply that leads the step cards; the cards already say what the tool did, so nothing takes the place of the call.
 * Any other role: words of the person or of the app, returned as they are.
 */
export function talosTestoMostrato(content: string, ruolo: string | undefined, mancata: string = talosT('chat.toolCallMissed')): TalosThinkSlice {
    if (ruolo !== 'assistant' && ruolo !== 'passi') return { text: content, reasoning: '' }
    if (ruolo === 'assistant' && talosEraSoloUnaChiamata(content)) return { text: mancata, reasoning: '' }
    return talosSplitFinalThink(content, null)
}

export function talosRuoloMostrato(message: { role: string; metadata?: Record<string, unknown> | null }): string {
    return message.role === 'assistant' && message.metadata?.cards ? 'passi' : message.role
}

/** The same for a saved message. A reply that is all reasoning is shown as reasoning: that is the text to take away. */
export function talosMessaggioMostrato(message: { role: string; content: string; metadata?: Record<string, unknown> | null }): string {
    const { text, reasoning } = talosTestoMostrato(message.content, talosRuoloMostrato(message))
    return text || reasoning
}
