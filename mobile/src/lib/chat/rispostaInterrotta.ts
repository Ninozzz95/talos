import type { TalosTranslate } from '@/i18n/contracts'
import { stripLibrarySaveMarkers } from '@/lib/chat/librarySave'
import type { TalosConfineDelGiro } from '@/lib/chat/sequenzaDelTurno'
import type { ChatCompletionResult } from '@/stores/chat'

/**
 * Defect #5: the trace is model output like any other — it can rehearse the
 * library-save syntax, and it can be enormous. Markers are stripped and the
 * text is capped, with the truncation stated rather than hidden.
 */
const REASONING_MAX_CHARS = 64_000

export function capturedReasoning(text: string, translate: TalosTranslate): string {
    const clean = stripLibrarySaveMarkers(text)
    return clean.length <= REASONING_MAX_CHARS
        ? clean
        : `${clean.slice(0, REASONING_MAX_CHARS)}\n${translate('chat.reasoningTruncated', {
            count: REASONING_MAX_CHARS,
        })}`
}

/** Il testo che lo schermo mostra: senza i marcatori del salvataggio in Libreria (stessa regola di `streamingText`). */
export function visibile(streamed: string): string {
    return streamed.includes('[TALOS_SAVE_LIBRARY') ? stripLibrarySaveMarkers(streamed) : streamed
}

/** ⭐ N13: il modulo della sequenza si carica al primo giro di attrezzi e al salvataggio, non all'avvio (un solo punto di carico). */
export const caricaSequenza = () => import('@/lib/chat/sequenzaDelTurno')

/**
 * ⭐ N13: la sequenza ordinata da salvare nel messaggio, solo se il turno ha avuto giri di attrezzi (senza giri, `{}`: lo decide
 * `talosMetadataDellaSequenza`; il modulo è già precaricato dalla cronologia della chat).
 */
async function sequenzaDaSalvare(
    confini: readonly TalosConfineDelGiro[], streamed: string, reasoned: string, testoFinale: string, translate: TalosTranslate,
): Promise<Record<string, unknown>> {
    return (await caricaSequenza()).talosMetadataDellaSequenza(confini, visibile(streamed), reasoned, testoFinale, (testo) => capturedReasoning(testo, translate))
}

/** Ciò che resta accanto alla risposta finita: lo stesso per un invio e per il giro ripreso da un permesso. */
export async function metadatiDellaRisposta(
    reply: ChatCompletionResult, confini: readonly TalosConfineDelGiro[], streamed: string, reasoned: string, translate: TalosTranslate,
): Promise<Record<string, unknown>> {
    const rawThinking = reply.reasoning ?? (reasoned || undefined)
    return {
        ...(reply.metadata ?? {}),
        ...(reply.toolCalls?.length ? { tool_calls: reply.toolCalls, finish_reason: reply.finishReason ?? null } : {}),
        // ⛔ Salvati, o la cura dura un messaggio solo: il perché sta accanto al lettore, in `storiaConLeChiamate`.
        ...(reply.providerBlocks?.length ? { provider_blocks: reply.providerBlocks } : {}),
        // Defect #5: persisted, so it survives the session and reaches the export — a reasoning trace you cannot revisit is a demo.
        ...(rawThinking ? { reasoning: capturedReasoning(rawThinking, translate) } : {}),
        // Persisted with the message: a citation that disappears on reload is not a citation.
        ...(reply.sources?.length ? { sources: reply.sources } : {}),
        ...(await sequenzaDaSalvare(confini, streamed, reasoned, reply.text, translate)),
    }
}

/**
 * La risposta interrotta come va sul disco: la stessa da uno Stop, da un guasto e dal parziale salvato mentre arriva (riga 319).
 *
 * Sanitize at the PERSISTENCE boundary: an interrupted reply used to store raw markers, which then fed back as in-context
 * examples. The trace is kept even without text: Stop after 30s of thinking and before the first token used to discard
 * everything — exactly the case where the trace is the only artifact left.
 */
export async function rispostaInterrotta(
    confini: readonly TalosConfineDelGiro[], streamed: string, reasoned: string, translate: TalosTranslate,
): Promise<{ content: string; metadata: Record<string, unknown> }> {
    const content = stripLibrarySaveMarkers(streamed)
    return {
        content,
        metadata: {
            interrupted: true,
            ...(reasoned ? { reasoning: stripLibrarySaveMarkers(reasoned) } : {}),
            ...(await sequenzaDaSalvare(confini, streamed, reasoned, content, translate)),
        },
    }
}
