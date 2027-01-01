import { TALOS_RESEARCH_NO_DOSSIERS } from '@/lib/research/researchRun'
import { talosWebFailureCode } from '@/lib/search/webTools'
import { talosFraseDelMotivo, type TalosTraduttore } from '@/lib/tools/avvisoDiTool'

/**
 * WHY a step failed, in words a person can use.
 *
 * It translates when DRAWING: the journal keeps the raw message, because the
 * completion gate reads it and because a dossier saved last month has to be
 * readable too.
 *
 * Search and web refusals go through the chat's own table (`talosFraseDelMotivo`),
 * not a second one: seen on the Pad on 2026-12-28, the chat said «the search
 * engine refused the request» while the research printed the machine's
 * «TALOS_SEARCH_BLOCKED: DuckDuckGo refused…» for the very same refusal.
 *
 * ⛔ Only OUR codes take that road. `talosWebFailureCode` also reads Android's
 * own words for a site that does not resolve or times out, and here the same
 * words can come from the MODEL's provider: «that site may be gone» would be
 * false. An error nobody has read yet stays raw — a friendly sentence invented
 * for it would hide the only clue there is.
 */
export function talosResearchReason(message: string, t: TalosTraduttore): string {
    if (message === 'TALOS_RESEARCH_NO_SEARCH_SOURCE') return t('research.noSearchSource')
    /*
     * Il prompt piu' lungo del contesto NON e' «non ha tenuto il formato».
     *
     * Misurato il 2026-08-04: con l'autore locale il passo falliva, e la frase
     * qui sotto dava la colpa al formato mandando a cambiare modello — mentre
     * il motore aveva rifiutato 11009 token in un contesto da 4096, e nessun
     * modello piu' capace avrebbe cambiato niente. Il rimedio vero e' un'altra
     * cosa, quindi e' un'altra frase.
     */
    if (message.startsWith('TALOS_LOCAL_PROMPT_TOO_LONG')) return t('research.promptTooLong')
    if (message.startsWith('TALOS_RESEARCH_NO_CLAIMS')) {
        // Il rifiuto porta con se' cosa e' arrivato: se c'e', si mostra, perche'
        // «non ha risposto niente» e «ha risposto un'altra cosa» mandano a fare
        // due cose diverse.
        const detto = message.slice('TALOS_RESEARCH_NO_CLAIMS:'.length).trim()
        return detto.length > 0
            ? `${t('research.noClaims')} ${t('research.modelSaid', { detail: detto })}`
            : t('research.noClaims')
    }
    if (message === 'TALOS_RESEARCH_AUTHOR_UNAVAILABLE') return t('research.authorUnavailable')
    if (message === TALOS_RESEARCH_NO_DOSSIERS) return t('research.noSourcesFound')
    // Prefix, not equality: the storage layer's own message is appended, and it
    // is the only clue about WHY the write failed.
    if (message.startsWith('TALOS_RESEARCH_REPORT_NOT_SAVED')) return t('research.reportNotSaved')

    // `CHATGPT_` is ours too: the codes of the ChatGPT plan, which can answer the search.
    if (!/^(?:TALOS|CHATGPT)_[A-Z]/u.test(message)) return message
    return talosFraseDelMotivo(talosWebFailureCode(message), t)
        ?? t('research.unknownReason', { code: message })
}

/** The same, for whatever a `catch` received. */
export function talosResearchFailureText(failure: unknown, t: TalosTraduttore): string {
    return talosResearchReason(failure instanceof Error ? failure.message : String(failure), t)
}
