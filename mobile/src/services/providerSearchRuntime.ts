import type { TalosMobileProviderId } from '@/components/chat/mobileChatTypes'
import type { TalosMobileHttpResponse, TalosMobileHttpTransport } from '@/lib/chat/httpTransport'
import { ANTHROPIC_VERSION } from '@/lib/chat/anthropicClient'
import { talosOpenAiResponsesUsage } from '@/lib/chat/providers/openAiResponses'
import { talosFlatUsage, talosNumericUsage } from '@/lib/chat/providers/usage'
import {
    buildAnthropicSearchBody,
    buildOpenAiSearchBody,
    buildOpenRouterSearchBody,
    readAnthropicSearch,
    readOpenAiSearch,
    readOpenRouterSearch,
    talosModelLacksSearch,
    talosOpenRouterRefusal,
    talosProviderErrorWord,
    talosProviderSearchFor,
    talosProviderSearchUrl,
    talosRefusalInWords,
    type TalosProviderSearchId,
    type TalosProviderSearchReading,
} from '@/lib/search/providerSearch'
import type { TalosSearchResult } from '@/lib/search/searchSources'

/**
 * La ricerca del fornitore del modello in uso. Si carica solo quando una ricerca parte davvero (mai all'avvio).
 *
 * ⛔ Un guasto del fornitore non è mai «nessun risultato» e non cambia fonte da solo: esce col suo codice. DuckDuckGo risponde
 * soltanto quando il fornitore, o quel modello, una ricerca non ce l'ha.
 */
export interface TalosProviderSearchContext {
    provider: string | null
    modelId: string | null
    endpoint: string | null
    /** Letta al momento della ricerca: per il piano ChatGPT è il token d'accesso, che si rinnova da solo. */
    key: () => Promise<string | null>
    transport: TalosMobileHttpTransport
    signal?: AbortSignal | null
    /** Anche per una risposta arrivata dopo Stop: è già stata pagata. `searches`: quante ricerche ha fatto il fornitore. */
    onUsage?: (usage: Record<string, unknown> | null, callId: string | null, searches: number) => void
    /** L'avviso della prima volta: chi riceve la domanda, e che si paga. Un avviso, mai un blocco. */
    notice?: TalosProviderSearchNotice
}

export interface TalosProviderSearchNotice {
    settings: {
        state: { search?: { readonly provider_notices?: readonly string[] } }
        setSearchPreferences?(patch: { provider_notices: readonly string[] }): Promise<void>
    }
    push: (toast: { message: string, durationMs: number }) => unknown
    translate: (key: string) => string
}

/** Ciò che cambia da un fornitore all'altro; invio, rifiuti, conti e avviso sono gli stessi per tutti. */
interface Dialect {
    name: string
    headers: (key: string) => Record<string, string>
    body: (model: string, query: string, maxResults: number) => Record<string, unknown>
    read: (answer: unknown, maxResults: number) => TalosProviderSearchReading
    usage: (raw: unknown) => Record<string, number> | null
    /** Quante ricerche dice di aver fatto; `null` se non lo dice. */
    searches: (answer: Record<string, unknown> | null) => number | null
}

/** Il conto delle ricerche dentro `usage`: Anthropic e OpenRouter lo tengono in due campi diversi con la stessa forma. */
const countedIn = (field: string) => (answer: Record<string, unknown> | null): number | null => {
    const tools = (answer?.usage as Record<string, unknown> | null | undefined)?.[field] as Record<string, unknown> | null | undefined
    const count = tools?.web_search_requests
    return typeof count === 'number' && Number.isInteger(count) && count >= 0 ? count : null
}

/** OpenAI fa pagare le azioni `search`; aprire una pagina o cercarci dentro è un'altra azione dello stesso strumento. */
function openAiSearches(answer: Record<string, unknown> | null): number | null {
    if (!Array.isArray(answer?.output)) return null
    return answer.output.filter((item: { type?: unknown, action?: { type?: unknown } | null } | null) =>
        item?.type === 'web_search_call' && (item.action?.type ?? 'search') === 'search').length
}

const bearer = (key: string) => ({ authorization: `Bearer ${key}` })

/** Anthropic non manda il totale: senza, la ricerca approfondita conterebbe zero gettoni. */
function anthropicUsage(raw: unknown): Record<string, number> | null {
    const usage = talosNumericUsage(raw as Record<string, unknown> | null)
    if (!usage) return null
    const total = ['input_tokens', 'cache_creation_input_tokens', 'cache_read_input_tokens', 'output_tokens']
        .reduce((sum, field) => sum + (usage[field] ?? 0), 0)
    return { ...usage, total_tokens: total }
}

const OPENAI: Dialect = {
    name: 'OpenAI', headers: bearer, body: buildOpenAiSearchBody, read: readOpenAiSearch, usage: talosOpenAiResponsesUsage,
    searches: openAiSearches,
}
const DIALECTS: Record<TalosProviderSearchId, Dialect> = {
    openai: OPENAI,
    chatgpt: { ...OPENAI, name: 'ChatGPT' },
    anthropic: {
        name: 'Anthropic',
        headers: (key) => ({ 'x-api-key': key, 'anthropic-version': ANTHROPIC_VERSION }),
        body: buildAnthropicSearchBody,
        read: readAnthropicSearch,
        usage: anthropicUsage,
        searches: countedIn('server_tool_use'),
    },
    openrouter: {
        name: 'OpenRouter',
        headers: bearer,
        body: buildOpenRouterSearchBody,
        read: readOpenRouterSearch,
        // Tiene anche `cost`: è il costo vero, ricerca compresa.
        usage: (raw) => talosFlatUsage(raw as Record<string, unknown> | null),
        searches: countedIn('server_tool_use_details'),
    },
}

const CONNECT_TIMEOUT_MS = 20_000
const READ_TIMEOUT_MS = 120_000

const stopped = () => new DOMException('The search was stopped.', 'AbortError')

/**
 * Il ponte nativo non sa annullare una richiesta: con Stop si smette di aspettarla. Il lavoro partito però arriva in fondo da solo,
 * perché una risposta tardiva è già stata pagata e va contata; i suoi risultati non arrivano a nessuno.
 */
function untilStopped<T>(work: () => Promise<T>, signal: AbortSignal | null | undefined): Promise<T> {
    if (!signal) return work()
    if (signal.aborted) return Promise.reject(stopped())
    return new Promise<T>((resolve, reject) => {
        const onAbort = () => reject(stopped())
        signal.addEventListener('abort', onAbort, { once: true })
        work().then(resolve, reject).finally(() => signal.removeEventListener('abort', onAbort))
    })
}

function failure(code: string, text: string): Error {
    return Object.assign(new Error(`${code}: ${text}`), { code })
}

function refusal(name: string, status: number, payload: unknown): Error {
    const word = talosProviderErrorWord(payload)
    const said = talosRefusalInWords(status, payload)
    const why = `HTTP ${status}${word ? `, ${word}` : ''}`
    if (said === 'disabled') {
        return failure('TALOS_SEARCH_PROVIDER_DENIED', `an administrator has turned web search off for this ${name} account (${why}).`)
    }
    if (status === 402 || said === 'credit' || word === 'insufficient_quota' || word === 'billing_not_active' || word === 'billing_hard_limit_reached') {
        return failure('TALOS_SEARCH_PROVIDER_CREDIT', `${name} refused the search because the account has no credit left (${why}).`)
    }
    if (status === 401) return failure('TALOS_SEARCH_PROVIDER_KEY', `${name} did not accept the key (${why}).`)
    if (status === 403) return failure('TALOS_SEARCH_PROVIDER_DENIED', `${name} does not allow web search for this account (${why}).`)
    if (status === 429) return failure('TALOS_SEARCH_PROVIDER_LIMITED', `${name} is limiting requests right now (${why}).`)
    return failure('TALOS_SEARCH_PROVIDER_FAILED', `${name} did not complete the search (${why}).`)
}

async function planRefusal(status: number | null, payload: unknown): Promise<Error> {
    const { erroreDelPiano } = await import('@/lib/chatgpt/richiesta')
    const error = erroreDelPiano({ status, data: payload }) as { code: string, message: string }
    return failure(error.code, error.message)
}

const parsed = (data: unknown): unknown => {
    if (typeof data !== 'string') return data
    try { return JSON.parse(data) } catch { return null }
}

async function send(
    id: TalosProviderSearchId,
    context: TalosProviderSearchContext,
    key: string,
    body: Record<string, unknown>,
): Promise<TalosMobileHttpResponse> {
    // Stop premuto mentre si leggeva la chiave: la richiesta, che si pagherebbe, non parte.
    if (context.signal?.aborted) throw stopped()
    try {
        return await context.transport.request({
            method: 'POST',
            url: talosProviderSearchUrl(id, context.endpoint),
            headers: {
                ...DIALECTS[id].headers(key),
                'content-type': 'application/json',
                ...(id === 'chatgpt' ? { accept: 'text/event-stream' } : {}),
            },
            data: body,
            connectTimeout: CONNECT_TIMEOUT_MS,
            readTimeout: READ_TIMEOUT_MS,
        })
    } catch (error) {
        const message = error instanceof Error ? error.message : String(error)
        // Il testo nativo non si riporta: solo quale dei due guasti è.
        if (/timeout|timed out/iu.test(message)) throw failure('TALOS_WEB_TIMEOUT', 'the search provider did not answer in time.')
        throw failure('TALOS_NETWORK_UNAVAILABLE', 'the search provider could not be reached.')
    }
}

/** `null`: questo modello non ha la ricerca del fornitore. */
async function askProvider(
    id: TalosProviderSearchId,
    context: TalosProviderSearchContext & { modelId: string },
    query: string,
    maxResults: number,
): Promise<TalosSearchResult[] | null> {
    const plan = id === 'chatgpt'
    const dialect = DIALECTS[id]
    const name = dialect.name
    const key = await context.key()
    if (!key) {
        throw plan
            ? failure('CHATGPT_ACCESSO_NON_VALIDO', 'The ChatGPT connection is not available.')
            : failure('TALOS_SEARCH_PROVIDER_KEY', `there is no saved key for ${name}.`)
    }
    let body = dialect.body(context.modelId, query, maxResults)
    if (plan) body = (await import('@/lib/chatgpt/richiesta')).adattaCorpoAlPiano(body).corpo

    // ⛔ Un solo invio: ogni ricerca si paga, e un rifiuto non si ritenta di nascosto.
    const response = await send(id, context, key, body)
    if (response.status < 200 || response.status >= 300) {
        const payload = parsed(response.data)
        if (talosModelLacksSearch(response.status, payload)) return null
        throw plan ? await planRefusal(response.status, payload) : refusal(name, response.status, payload)
    }

    let answer = parsed(response.data) as Record<string, unknown> | null
    if (plan) {
        const { eventoFinaleDelFlusso } = await import('@/lib/chatgpt/richiesta')
        const last = await eventoFinaleDelFlusso(typeof response.data === 'string' ? response.data : JSON.stringify(response.data ?? ''))
        if (last?.tipo !== 'response.completed' || !last.risposta) throw await planRefusal(null, last?.risposta ?? null)
        answer = last.risposta
    }
    // Pagata comunque: l'uso si conta prima di guardare se la risposta serve a qualcosa.
    const usage = dialect.usage(answer?.usage)
    const inside = id === 'openrouter' ? talosOpenRouterRefusal(answer) : null
    if (usage || !inside) {
        const searches = dialect.searches(answer) ?? (!inside && dialect.read(answer, maxResults).searched ? 1 : 0)
        context.onUsage?.(usage, typeof answer?.id === 'string' ? answer.id : null, searches)
    }
    if (inside) {
        throw inside.status !== null
            ? refusal(name, inside.status, inside)
            : failure('TALOS_SEARCH_PROVIDER_FAILED', `${name} did not complete the search (${talosProviderErrorWord(inside) ?? 'failed'}).`)
    }
    if (plan) {
        void import('@/services/chatgptConsumi')
            .then((module) => module.talosConsumiChatgpt().registra(usage?.total_tokens ?? null))
            .catch(() => undefined)
    }
    if (answer?.status === 'failed') {
        throw failure('TALOS_SEARCH_PROVIDER_FAILED', `${name} did not complete the search (${talosProviderErrorWord(answer) ?? 'failed'}).`)
    }

    const reading = dialect.read(answer, maxResults)
    if (reading.results.length === 0 && reading.error) {
        throw reading.error === 'too_many_requests'
            ? failure('TALOS_SEARCH_PROVIDER_LIMITED', `${name} is limiting searches right now (${reading.error}).`)
            : failure('TALOS_SEARCH_PROVIDER_FAILED', `${name} did not complete the search (${reading.error}).`)
    }
    // Solo adesso, e solo se ha cercato: un rifiuto, un guasto, un modello senza ricerca o che risponde a memoria non hanno speso
    // niente per cercare, e l'avviso direbbe il falso.
    if (reading.searched || reading.results.length > 0) announce(id, context.notice)
    if (reading.results.length === 0 && !reading.empty) {
        throw failure('TALOS_SEARCH_PROVIDER_NO_SOURCES', reading.searched
            ? `${name} searched the web but named no source. This does not mean that nothing exists.`
            : `${name} answered without searching the web. This does not mean that nothing exists.`)
    }
    return reading.results
}

function announce(id: TalosProviderSearchId, notice: TalosProviderSearchNotice | undefined): void {
    if (!notice) return
    const seen = notice.settings.state.search?.provider_notices ?? []
    if (seen.includes(id)) return
    notice.push({ message: notice.translate(`search.providerFirstUse.${id}`), durationMs: 12_000 })
    void notice.settings.setSearchPreferences?.({ provider_notices: [...seen, id] }).catch(() => undefined)
}

/** Quello che la Chat ha già in mano: la stessa porta per il giro e per la ricerca approfondita. */
export interface TalosProviderSearchHost {
    getKey(provider: TalosMobileProviderId): Promise<string | null>
    getEndpoint(provider: TalosMobileProviderId): Promise<string | null>
    transport: TalosMobileHttpTransport
    settings: TalosProviderSearchNotice['settings']
    translate: TalosProviderSearchNotice['translate']
}

export async function searchWithTalosModelProvider(
    host: TalosProviderSearchHost,
    push: TalosProviderSearchNotice['push'],
    model: { provider: TalosMobileProviderId | null | undefined, id: string | null | undefined },
    extras: Pick<TalosProviderSearchContext, 'signal' | 'onUsage'>,
    query: string,
    maxResults: number,
): Promise<TalosSearchResult[]> {
    const provider = model.provider ?? null
    return runTalosProviderSearch({
        ...extras,
        provider,
        modelId: model.id ?? null,
        endpoint: provider ? await host.getEndpoint(provider) : null,
        key: async () => provider ? host.getKey(provider) : null,
        transport: host.transport,
        notice: { settings: host.settings, push, translate: host.translate },
    }, query, maxResults)
}

export async function runTalosProviderSearch(
    context: TalosProviderSearchContext,
    query: string,
    maxResults: number,
): Promise<TalosSearchResult[]> {
    if (context.signal?.aborted) throw stopped()
    const id = talosProviderSearchFor(context.provider, context.endpoint, context.modelId)
    const { modelId } = context
    if (id && modelId) {
        const results = await untilStopped(() => askProvider(id, { ...context, modelId }, query, maxResults), context.signal)
        if (results) return results
    }
    const { runTalosSearch } = await import('@/services/webSearchRuntime')
    return untilStopped(() => runTalosSearch('duckduckgo', {}, query, maxResults), context.signal)
}
