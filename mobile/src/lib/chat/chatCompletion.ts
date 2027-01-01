import { adaptTurnsForTextOnlyModel } from '@/lib/chat/visionFallback'
import type { TalosMessageParameters } from '@/i18n/contracts'
import { talosModelSupportsToolCalling } from '@/lib/chat/modelToolCapabilities'
import type { TalosMobileModelProfileView } from '@/components/chat/mobileChatTypes'
import type { TalosMobileProviderModel } from '@/lib/chat/providerContracts'
import { talosMobileHttpTransport, type TalosMobileHttpTransport } from '@/lib/chat/httpTransport'
import { providerAdapterFor } from '@/lib/chat/providerRegistry'
import { leggiLaChiave } from '@/lib/chat/providers/letturaChiave'
import { eRimando } from '@/lib/chat/rimandoNucleo'
import type { ChatCompletion, ChatCompletionResult, ChatTurn, TalosStreamHandlers } from '@/stores/chat'

/** T1. The one point every request of the chat crosses, whatever its adapter: a saved chat brings its old blocks here too. */
function rimandiSoloAChiLiHaScritti(turni: ChatTurn[], fornitore: string): ChatTurn[] {
    const estraneo = (b: unknown): boolean => eRimando(b) && (b as { provider?: unknown }).provider !== fornitore
    return turni.map((turno) => {
        if (!turno.providerBlocks?.some(estraneo)) return turno
        const { providerBlocks, ...resto } = turno
        const restano = providerBlocks.filter((b) => !estraneo(b))
        return restano.length ? { ...resto, providerBlocks: restano } : resto
    })
}

export class ChatConfigError extends Error {
    readonly uiMessageKey: string
    readonly uiMessageParameters?: TalosMessageParameters

    constructor(code: string, uiMessageKey: string, uiMessageParameters?: TalosMessageParameters) {
        super(code)
        this.name = 'ChatConfigError'
        this.uiMessageKey = uiMessageKey
        this.uiMessageParameters = uiMessageParameters
    }
}

export interface CompletionContext {
    profile: TalosMobileModelProfileView | null
    providerModel?: TalosMobileProviderModel | null
    apiKey: string | null
    /** Vedi providerContracts. */
    rileggiChiave?: () => Promise<string | null>
    endpoint?: string | null
    timeoutMs?: number
    effort: string
    thinking: boolean
    system?: string
    /** La lingua scelta dalla persona nell'interfaccia. Vedi providerContracts. */
    locale?: string | null
    /** Vedi providerContracts: i nomi eseguibili, non solo gli esposti. */
    executableToolNames?: readonly string[]
}

/**
 * WHERE the image is decides what happens to it.
 *
 * Owner 2026-07-27: switching a live conversation from Opus 5 to
 * DeepSeek killed every further message, because the guard fired on any
 * image anywhere in the history. One photo sent an hour earlier
 * poisoned the chat for good.
 *
 * In the message being sent NOW, refusing is right: the user just
 * attached something this model cannot see and deserves to know before
 * paying for a reply about nothing. Further back, the image is dropped
 * with a line in its place — you cannot un-send a photo, and a model
 * handed a conversation with a silent hole in it answers as though it
 * had seen something.
 */
function turnsTheModelCanSee(turns: ChatTurn[], model: TalosMobileProviderModel, displayName: string): ChatTurn[] {
    const supportsImageInput = model.inputModalities.some((modality) =>
        ['image', 'images'].includes(modality.toLowerCase()),
    )
    if (supportsImageInput) return turns
    const last = turns[turns.length - 1]
    if (last?.parts?.some((part) => part.type === 'image')) {
        throw new ChatConfigError(
            'TALOS_CHAT_IMAGE_INPUT_UNSUPPORTED',
            'chat.modelCannotReadImages',
            { model: displayName },
        )
    }
    return adaptTurnsForTextOnlyModel(turns).turns
}

export function buildChatCompletion(
    getContext: () => CompletionContext,
    transport: TalosMobileHttpTransport = talosMobileHttpTransport,
): ChatCompletion {
    // The tools travel as a third argument rather than through the context, so
    // a caller that has no tool suite (tests, the enhancer) is unchanged.
    return async (
        turns: ChatTurn[],
        stream?: TalosStreamHandlers,
        tools?: readonly import('@/lib/tools/registry').TalosToolDefinition<never>[],
    ): Promise<ChatCompletionResult> => {
        const context = getContext()
        if (!context.profile) {
            throw new ChatConfigError('TALOS_CHAT_MODEL_REQUIRED', 'chat.selectModelBeforeSending')
        }

        const adapter = providerAdapterFor(context.profile.provider)
        // read at every round: the person may remove or replace the key while the tools are working
        const apiKey = context.rileggiChiave
            ? await leggiLaChiave(context.profile.provider, 'complete', context.rileggiChiave)
            : context.apiKey
        if (adapter.requiresSecret && !apiKey) {
            throw new ChatConfigError(
                'TALOS_CHAT_PROVIDER_KEY_REQUIRED',
                'chat.addProviderKeyToChat',
                { provider: context.profile.provider },
            )
        }
        if (!context.providerModel) {
            throw new ChatConfigError(
                'TALOS_CHAT_PROVIDER_CATALOG_REQUIRED',
                'chat.refreshProviderBeforeSending',
                { provider: context.profile.provider },
            )
        }
        if (context.providerModel.provider !== context.profile.provider) {
            throw new ChatConfigError(
                'TALOS_CHAT_PROVIDER_MODEL_MISMATCH',
                'chat.modelProviderMismatch',
            )
        }

        const model = context.providerModel.id === context.profile.model
            ? context.providerModel
            : { ...context.providerModel, id: context.profile.model }
        const compatibleTools = talosModelSupportsToolCalling(model) ? tools : undefined
        const outbound = turnsTheModelCanSee(turns, model, context.profile.display_name)
        const input = {
            model,
            // T1: the opaque reasoning of the engine goes back only to the provider that wrote it, whatever adapter this is.
            turns: rimandiSoloAChiLiHaScritti(outbound, context.profile.provider),
            system: context.system,
            effort: context.effort,
            thinking: context.thinking,
            locale: context.locale,
            executableToolNames: context.executableToolNames,
            ...(compatibleTools?.length ? { tools: compatibleTools } : {}),
        }
        const credential = {
            apiKey, endpoint: context.endpoint, timeoutMs: context.timeoutMs,
            ...(context.rileggiChiave ? { rileggiChiave: context.rileggiChiave } : {}),
        }
        // ⛔ Owner 20/10/2026: una richiesta nuova non ha ancora chiamate in scrittura; quelle della richiesta prima non restano a schermo.
        stream?.onBozzeAttrezzi?.([])

        // F2-T4 attempt-and-fallback: try the native streaming path first; any
        // PRE-first-byte failure (CORS, HTTP error, unsupported) retries the
        // buffered transport transparently. Once partial text was delivered the
        // error propagates so the store persists the honest interrupted partial
        // instead of silently re-fetching a diverging answer. A user abort never
        // falls back — that would fire a second request the user just cancelled.
        // ⛔ N15-RITARDO-01 (owner 13/10/2026: «molto delay da quando invio a quando ricevo la risposta»). MISURATO sul Pad:
        // col piano ChatGPT il flusso dalla pagina falliva sempre dopo 1,8 s (OpenAI rifiuta le origini di pagina) e solo
        // dopo partiva la richiesta vera. Chi dichiara che quel flusso non è raggiungibile va subito dal trasporto nativo.
        if (stream && adapter.streamComplete && adapter.flussoNonRaggiungibileDallaPagina !== true) {
            let sawChunk = false
            try {
                const streamed = await adapter.streamComplete(input, credential, {
                    onChunk: (text) => {
                        sawChunk = true
                        stream.onChunk(text)
                    },
                    // Defect #5: reasoning flows on its own channel. It must NOT
                    // set sawChunk — a stream that only ever produced thinking
                    // and then failed should still fall back to the buffered
                    // transport rather than being persisted as an empty answer.
                    onReasoning: (text) => stream.onReasoning?.(text),
                    // Owner 20/10/2026: il nome dell'attrezzo e la crescita degli argomenti. Come il ragionamento, non è testo:
                    // non segna `sawChunk`.
                    onBozzeAttrezzi: stream.onBozzeAttrezzi,
                    signal: stream.signal,
                })
                return {
                    text: streamed.text,
                    finishReason: streamed.finishReason ?? null,
                    reasoning: streamed.reasoning,
                    toolCalls: streamed.toolCalls,
                    toolCallMissed: streamed.toolCallMissed,
                    // PAR-087: senza questa riga in diretta la chiamata scritta come testo lasciava una bolla vuota e nessuna ripresa.
                    chiamataNelTesto: streamed.chiamataNelTesto,
                    // ⛔ Anche qui: sono DUE le strade che tornano un risultato,
                    // e curarne una sola vuol dire che il difetto resta per chi
                    // usa lo streaming — cioè per quasi tutti.
                    providerBlocks: streamed.providerBlocks,
                    usage: streamed.usage ?? null,
                    callId: streamed.callId ?? null,
                }
            } catch (error) {
                // A reader implementation may wrap cancellation in a generic
                // Error. The signal is the authoritative user intent: never
                // turn Stop into a second, buffered inference.
                if (stream.signal?.aborted) {
                    throw talosAbortError()
                }
                const aborted = error instanceof Error && error.name === 'AbortError'
                // R1-SF-M3: a STALL means the server DID answer (or accepted
                // the request) and then went silent — a transparent buffered
                // re-request would double the inference and the bill. Surface
                // it honestly instead of silently re-asking.
                const stalled = error instanceof Error && /stream stalled|first byte/.test(error.message)
                // N15-FORN-06: un RIFIUTO del piano ChatGPT (limite d'uso, piano non abilitato…) non è un inciampo del
                // trasporto. Rifare la richiesta dall'altra strada sarebbe un secondo invio contro lo stesso rifiuto.
                const rifiutoDelPiano = (error as { provider?: unknown } | null)?.provider === 'chatgpt'
                if (sawChunk || aborted || stalled || rifiutoDelPiano) throw error
                // SF-MAJOR: the buffered path is a SECOND generation. Whatever
                // reasoning the failed stream produced belongs to an answer
                // that will never be shown, and pairing it with the new one is
                // a lie the export would carry. It also leaves the live header
                // up with no loader behind it.
                stream.onReasoningReset?.()
                stream.onBozzeAttrezzi?.([])
            }
        }
        // The buffered transport is CapacitorHttp (native — not AbortSignal-aware),
        // so Stop can't cancel the in-flight native request server-side. Race it
        // against the abort signal so Stop still frees the UI immediately (the store
        // treats the AbortError as a user abort and drops the result).
        const result = await Promise.race([
            adapter.complete(input, credential, transport),
            abortSignalRejection(stream?.signal),
        ])
        // Debt A1: finishReason used to be produced by every adapter and thrown
        // away here — it is exactly what an agent loop dispatches on.
        return {
            text: result.text,
            finishReason: result.finishReason ?? null,
            reasoning: result.reasoning,
            toolCalls: result.toolCalls,
            /*
             * ⛔ Copiato QUI, dove il commento sotto avverte che il typecheck non
             * se ne accorgerebbe. Il segnale dice che il modello ha nominato uno
             * strumento inesistente; senza, il testo resta vuoto e la persona
             * vede una risposta bianca senza sapere perche'.
             */
            toolCallMissed: result.toolCallMissed,
            // PAR-087: stesso rischio, un oggetto costruito campo per campo; senza, la ripresa non scatterebbe mai e la bolla resterebbe vuota
            chiamataNelTesto: result.chiamataNelTesto,
            /*
             * ⛔ Copiato A MANO, e il typecheck NON poteva accorgersene.
             *
             * Questo è un oggetto costruito campo per campo: un campo
             * opzionale che nessuno copia resta `undefined`, e resta valido.
             * Cioè il valore sarebbe arrivato fin qui — attraversando il
             * contratto dell'adattatore e il tipo del negozio, entrambi
             * dichiarati — per sparire nell'ultima riga senza un errore.
             *
             * È letteralmente il difetto «il valore che muore all'ultimo
             * ponte», e l'unico modo di trovarlo era seguire il dato a mano
             * fino a qui invece di fidarsi del compilatore.
             */
            providerBlocks: result.providerBlocks,
            usage: result.usage ?? null,
            callId: result.callId ?? null,
        }
    }
}

function abortSignalRejection(signal?: AbortSignal): Promise<never> {
    return new Promise<never>((_resolve, reject) => {
        if (!signal) return // never settles → Promise.race resolves on the completion
        if (signal.aborted) { reject(talosAbortError()); return }
        signal.addEventListener('abort', () => reject(talosAbortError()), { once: true })
    })
}

function talosAbortError(): Error {
    const error = new Error('Aborted')
    error.name = 'AbortError'
    return error
}
