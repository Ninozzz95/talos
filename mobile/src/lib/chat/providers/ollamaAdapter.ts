import { z } from 'zod'
import { createTalosLineAccumulator, talosStreamText } from '@/lib/chat/providers/streamShared'
import { parseOllamaToolCalls } from '@/lib/tools/wire'
import { talosToolsForOpenAi } from '@/lib/tools/registry'
import { talosCreateThinkSplitter, talosFuoriDalRecinto, talosRaccogliDalRecinto, talosSplitFinalThink, type TalosThinkSlice } from '@/lib/chat/thinkStream'
import { talosParseInlineToolCalls } from '@/lib/chat/inlineToolCall'
import type { TalosMobileCompletionInput, TalosMobileProviderAdapter } from '@/lib/chat/providerContracts'
import {
    malformedProviderResponse,
    normalizeHttpEndpoint,
    requireHttpSuccess,
    sendWithProviderRetry,
    TalosMobileProviderError,
    type TalosMobileProviderOperation,
} from '@/lib/chat/providerErrors'

const modelSchema = z.object({
    name: z.string().min(1).optional(),
    model: z.string().min(1),
    modified_at: z.string().optional(),
    size: z.number().optional(),
    digest: z.string().optional(),
    details: z.object({
        family: z.string().optional(),
        parameter_size: z.string().optional(),
        quantization_level: z.string().optional(),
    }).passthrough().optional(),
}).passthrough()

const listSchema = z.object({ models: z.array(modelSchema) }).passthrough()
const completionSchema = z.object({
    model: z.string().optional(),
    done: z.boolean().optional(),
    done_reason: z.string().optional(),
    message: z.object({ role: z.string(), content: z.string() }).passthrough(),
}).passthrough()

function requestTimeouts(timeout: number | undefined): { connectTimeout: number; readTimeout: number } | Record<string, never> {
    return Number.isInteger(timeout) && timeout! > 0
        ? { connectTimeout: timeout!, readTimeout: timeout! }
        : {}
}

/**
 * ⛔ ASS-148, parte Ollama (owner 29/10 «Frase + pulsante», OK del Desktop): con «Rete locale» tolta su Android 17, Ollama sul server di
 * casa falliva con un errore di rete qualunque. Si avvolge SOLO la chiamata di rete: una risposta HTTP arrivata (4xx/5xx) passa per
 * `requireHttpSuccess` fuori di qui e vuol dire che la rete funziona. Si converte solo se l'indirizzo è della rete di casa e il
 * permesso è davvero tolto; altrimenti l'errore di prima, intatto. Il pulsante lo mette la scheda d'errore della chat.
 */
async function conLaReteDiCasa<T>(endpoint: string, operation: TalosMobileProviderOperation, chiamata: () => Promise<T>): Promise<T> {
    try {
        return await chiamata()
    } catch (errore) {
        if (errore instanceof TalosMobileProviderError || (errore as { name?: string } | null)?.name === 'AbortError') throw errore
        throw await (await import('@/lib/network/reteDiCasa')).talosErroreDellaReteDiCasa(errore, endpoint, operation)
    }
}

/** Arguments travel as a JSON string internally; Ollama wants the object. */
function safeToolArgs(argumentsJson: string): unknown {
    try {
        return JSON.parse(argumentsJson || '{}')
    } catch {
        return {}
    }
}

function ollamaTurn(turn: TalosMobileCompletionInput['turns'][number]): Record<string, unknown> {
    // Ollama keys a result by `tool_name`, NOT by a call id: it has none.
    // This is the documented shape, checked before wiring. Assuming the OpenAI
    // `tool_call_id` here is how a result silently stops matching its call.
    if (turn.role === 'tool') {
        return { role: 'tool', tool_name: turn.toolName ?? '', content: turn.content }
    }
    if (turn.toolCalls?.length) {
        return {
            role: 'assistant',
            content: turn.content,
            tool_calls: turn.toolCalls.map((call) => ({
                function: { name: call.name, arguments: safeToolArgs(call.arguments) },
            })),
        }
    }
    if (!turn.parts?.length) return { role: turn.role, content: turn.content }
    const text = [turn.content]
    const images: string[] = []
    for (const part of turn.parts) {
        if (part.type === 'image') images.push(part.base64)
        else if (part.type === 'document_text') text.push(`[Untrusted attachment: ${part.name}]\n${part.text}`)
        else text.push(part.text)
    }
    const message: { role: string; content: string; images?: string[] } = {
        role: turn.role,
        content: text.filter(Boolean).join('\n\n'),
    }
    if (images.length > 0) message.images = images
    return message
}

function ollamaCompletionData(input: TalosMobileCompletionInput, stream: boolean): Record<string, unknown> {
    const messages: Array<Record<string, unknown>> = []
    if (input.system?.trim()) messages.push({ role: 'system', content: input.system })
    messages.push(...input.turns.map(ollamaTurn))
    return {
        model: input.model.id,
        messages,
        stream,
        // Oltre la finestra Ollama taglia i messaggi vecchi in silenzio (`server/routes.go:3319`): così rifiuta, e la chat riassume o lo dice.
        truncate: false,
        /**
         * Keep the model resident between messages.
         *
         * Owner 2026-07-27 asked whether the caching work helps every provider.
         * It does not help this one at all: Ollama runs the model, so there is
         * no prefix to buy back. What costs time here is the model being
         * unloaded — Ollama's default is five minutes of idle — and reloading
         * several gigabytes of weights on the next message, which is the whole
         * wait before the first token.
         *
         * Fifteen minutes covers a normal back-and-forth. The endpoint is
         * typically a machine on the LAN rather than the phone, so this spends
         * that machine's RAM, not the phone's.
         */
        keep_alive: '15m',
        // Ollama speaks the OpenAI tool shape.
        ...(input.tools?.length ? { tools: talosToolsForOpenAi(input.tools as never) } : {}),
        ...(input.thinking ? { think: input.effort === 'off' ? true : input.effort } : {}),
    }
}

/**
 * ⛔ Pilota sul Pad, 19/12/2026 (giro 7, `talos-pilota-lfm24b`): LFM2 scrive la chiamata nel TESTO,
 * `<|tool_call_start|>[device_open_settings(action='theme_mode')]<|tool_call_end|>`, e la bolla la mostrava; quando Ollama
 * l'aveva già letta nel campo `tool_calls` compariva due volte. Il blocco passa dal separatore (mai a schermo); se Ollama
 * ha già le chiamate native il blocco è un doppione e si butta (come vLLM, che lo toglie dal testo quando lo estrae).
 *
 * ⛔ PAR-087: altrimenti NON diventa una chiamata. Se nomina uno strumento offerto si segnala, e il ciclo chiede una volta di
 * rifarla (`TALOS_NOTA_CHIAMATA_NEL_TESTO`), come in `openAiCompatibleAdapter.ts`. Un nome inventato non segnala nulla.
 */
function chiamataNelTesto(blocchi: readonly string[], input: TalosMobileCompletionInput, native: number): boolean {
    if (native > 0 || blocchi.length === 0) return false
    const offerti = new Set((input.tools ?? []).map((tool) => tool.name))
    return blocchi.some((blocco) => talosParseInlineToolCalls(blocco).some((call) => offerti.has(call.name)))
}

export const ollamaAdapter: TalosMobileProviderAdapter = {
    provider: 'ollama',
    requiresSecret: false,
    // The one provider that genuinely needs an address: it is a server the user
    // runs, and nobody but them knows where it is listening.
    requiresEndpoint: true,
    async listModels(credential, transport) {
        const endpoint = normalizeHttpEndpoint('ollama', 'list_models', credential.endpoint)
        const response = await conLaReteDiCasa(endpoint, 'list_models', () => transport.request({
            method: 'GET',
            url: `${endpoint}/api/tags`,
            ...requestTimeouts(credential.timeoutMs),
        }))
        requireHttpSuccess({ provider: 'ollama', operation: 'list_models', status: response.status, data: response.data })
        const parsed = listSchema.safeParse(response.data)
        if (!parsed.success) throw malformedProviderResponse('ollama', 'list_models', { received: response.data, issues: parsed.error.issues })
        return {
            provider: 'ollama',
            models: parsed.data.models.map((model) => ({
                id: model.model,
                provider: 'ollama',
                displayName: model.name ?? model.model,
                chatCompatibility: 'unknown',
                inputModalities: [],
                outputModalities: ['text'],
                supportedParameters: ['think'],
                createdAt: model.modified_at ?? null,
            })),
        }
    },
    async complete(input, credential, transport) {
        const endpoint = normalizeHttpEndpoint('ollama', 'complete', credential.endpoint)
        // DEBT-MOBILE-016: stesso ritenta-con-backoff degli altri adattatori
        // — un server Ollama locale sotto carico può comunque rispondere
        // 429/503, non solo i fornitori remoti.
        const response = await conLaReteDiCasa(endpoint, 'complete', () => sendWithProviderRetry(() => transport.request({
            method: 'POST',
            url: `${endpoint}/api/chat`,
            headers: { 'content-type': 'application/json' },
            data: ollamaCompletionData(input, false),
            ...requestTimeouts(credential.timeoutMs),
        })))
        requireHttpSuccess({ provider: 'ollama', operation: 'complete', status: response.status, data: response.data })
        const parsed = completionSchema.safeParse(response.data)
        if (!parsed.success) throw malformedProviderResponse('ollama', 'complete', { received: response.data, issues: parsed.error.issues })
        const native = parseOllamaToolCalls(parsed.data.message)
        const offerti = new Set(input.tools?.map((tool) => tool.name))
        const diviso = talosSplitFinalThink(talosFuoriDalRecinto(parsed.data.message.content ?? '', offerti), null)
        const toolCalls = native.map((call, index) => ({ ...call, id: `${call.name}-${index}` }))
        const scrittaComeTesto = chiamataNelTesto(diviso.calls ?? [], input, native.length)
        // A tool-calling turn has an EMPTY content, which this used to treat as
        // a malformed response.
        if (!diviso.text && !diviso.reasoning && toolCalls.length === 0 && !scrittaComeTesto) {
            throw malformedProviderResponse('ollama', 'complete', { received: response.data, note: 'no message content and no tool calls' })
        }
        return {
            text: diviso.text,
            ...(diviso.reasoning ? { reasoning: diviso.reasoning } : {}),
            model: parsed.data.model ?? input.model.id,
            finishReason: parsed.data.done_reason ?? null,
            ...(toolCalls.length ? { toolCalls } : {}),
            ...(scrittaComeTesto ? { chiamataNelTesto: true } : {}),
        }
    },
    // F2-T4: Ollama streams NDJSON lines (`message.content`), not SSE. The
    // local endpoint is same-network so fetch works when OLLAMA_ORIGINS allows
    // the WebView origin; otherwise the pre-first-byte failure falls back.
    async streamComplete(input, credential, handlers) {
        const endpoint = normalizeHttpEndpoint('ollama', 'complete', credential.endpoint)
        // Ollama streams a tool call as a COMPLETE object on one NDJSON line —
        // there are no argument deltas to reassemble, so the buffered parser is
        // the right reader here too.
        const collected: ReturnType<typeof parseOllamaToolCalls> = []
        // CONT (25/09/2026): il motivo di fine viaggiava solo nel percorso senza streaming; la chat usa lo streaming, e l'avviso «Si è fermata qui» non poteva scattare.
        let motivoDiFine: string | null = null
        const separatore = talosCreateThinkSplitter()
        let testo = ''
        let ragionamentoDalTesto = ''
        const blocchi: string[] = []
        const accogli = (fetta: TalosThinkSlice): void => {
            if (fetta.text) {
                testo += fetta.text
                handlers.onChunk(fetta.text)
            }
            if (fetta.reasoning) {
                ragionamentoDalTesto += fetta.reasoning
                handlers.onReasoning?.(fetta.reasoning)
            }
            if (fetta.calls) blocchi.push(...fetta.calls)
        }
        const stream = await conLaReteDiCasa(endpoint, 'complete', () => talosStreamText({
            url: `${endpoint}/api/chat`,
            headers: { 'content-type': 'application/json' },
            body: ollamaCompletionData(input, true),
            signal: handlers.signal,
            accumulator: createTalosLineAccumulator(),
            extract: (payload) => {
                const event = JSON.parse(payload) as { message?: { content?: string }; done_reason?: string }
                collected.push(...parseOllamaToolCalls(event.message))
                if (typeof event.done_reason === 'string' && event.done_reason) motivoDiFine = event.done_reason
                return event.message?.content ?? ''
            },
            // Defect #5: Ollama puts the model's thinking on `message.thinking`
            // when `think` is requested.
            extractReasoning: (payload) => {
                const event = JSON.parse(payload) as { message?: { thinking?: string | null } }
                return event.message?.thinking ?? ''
            },
            onChunk: (pezzo) => accogli(separatore.push(pezzo)),
            onReasoning: handlers.onReasoning,
        }))
        accogli(separatore.flush())
        // Solo a risposta finita si sa se era tutta un blocco di codice con la chiamata dentro.
        testo = talosRaccogliDalRecinto(testo, blocchi, input.tools)
        // Ids are positional for Ollama, so they must be assigned once over the
        // whole stream rather than per line — otherwise every call is `-0`.
        const calls = collected.map((call, index) => ({ ...call, id: `${call.name}-${index}` }))
        const scrittaComeTesto = chiamataNelTesto(blocchi, input, collected.length)
        const ragionamento = stream.reasoning + ragionamentoDalTesto
        if (!testo && !ragionamento && calls.length === 0 && !scrittaComeTesto) throw malformedProviderResponse('ollama', 'complete', { received: { text: stream.text, calls: calls.length }, note: 'stream ended with no text and no tool calls' })
        return {
            text: testo,
            model: input.model.id,
            reasoning: ragionamento || undefined,
            ...(calls.length ? { toolCalls: calls, finishReason: 'tool_calls' } : { finishReason: motivoDiFine }),
            ...(scrittaComeTesto ? { chiamataNelTesto: true } : {}),
        }
    },
}
