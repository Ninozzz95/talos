import { CapacitorHttp } from '@capacitor/core'
import {
    buildTalosSearchRequest,
    parseTalosSearchResponse,
    talosSearchSourceById,
    type TalosSearchCredential,
    type TalosSearchRequest,
    type TalosSearchResult,
    type TalosSearchSourceId,
} from '@/lib/search/searchSources'
import { looksLikeDuckDuckGoBlock } from '@/lib/search/duckduckgoSearch'
import type { TalosExtractedPage } from '@/lib/search/pageExtract'
import { readTalosSafeWebImage, readTalosSafeWebPage, type TalosSafeWebImageResponse } from '@/services/safeWebRead'
import { TALOS_RINVII_MASSIMI, talosEUnRinvio, talosIndirizzoDiReteBloccato } from '@/lib/network/indirizzoPubblico'

/**
 * The network half of F1.
 *
 * Everything goes through `CapacitorHttp`, which on device is a NATIVE request
 * and therefore not subject to CORS. That single fact is what lets TALOS read
 * the open web from a phone at all — and it is why only the query leaves the
 * device: Perplexity, ChatGPT Search and Gemini fetch and extract on their own
 * servers, we fetch here and extract in the WebView.
 *
 * The extractor is imported lazily: Readability is only needed when a page is
 * actually opened, and the chat's first paint must not carry it.
 */

const NETWORK = 'TALOS_NETWORK_UNAVAILABLE'

/** One place to decide "the network is gone" versus "the far end said no". */
function asNetworkFailure(error: unknown): Error {
    const message = error instanceof Error ? error.message : String(error)
    if (/Failed to fetch|NetworkError|ENOTFOUND|ECONNREFUSED|ERR_INTERNET|timeout/i.test(message)) {
        return new Error(NETWORK)
    }
    return error instanceof Error ? error : new Error(message)
}

/** Le intestazioni che portano una chiave: non escono mai verso un'altra origine (come `fetch` toglie `Authorization`). */
const SECRET_HEADERS = new Set(['authorization', 'x-subscription-token', 'x-api-key', 'cookie'])

function headerOf(headers: unknown, name: string): string | null {
    if (!headers || typeof headers !== 'object') return null
    for (const [key, value] of Object.entries(headers as Record<string, unknown>)) {
        if (key.toLowerCase() === name && typeof value === 'string') return value
    }
    return null
}

/**
 * ⛔ 0.1.56 (audit riga 45, cura di `d88da5720` rifatta): il trasporto nativo seguiva i rinvii da solo, senza guardarli, e la ricerca
 * era l'unica richiesta del web scelta da un contenuto esterno (la risposta del server) che non passava da un controllo. Ora i rinvii
 * li segue questa funzione, uno per uno, come il lettore nativo delle pagine (`TalosSafeWebClient.walk`): ogni destinazione dal
 * controllo unico (`talosIndirizzoDiReteBloccato`, con l'origine scritta dalla persona come sola eccezione per la rete di casa), al
 * massimo 5, mai da https a http, e le chiavi restano sull'origine a cui erano dirette. Un 303, o un 301/302 dopo un POST, diventa
 * GET senza corpo, come nei browser.
 */
async function requestWithCheckedRedirects(
    first: TalosSearchRequest,
    allowedByUser: string | null,
): Promise<{ status: number; data: unknown }> {
    const check = (url: string) => talosIndirizzoDiReteBloccato(url, { permessoDallaPersona: allowedByUser })
    const blocked = check(first.url)
    if (blocked) throw new Error(blocked)
    const origin = new URL(first.url).origin
    let current = { ...first, headers: { ...first.headers } }
    for (let redirects = 0; ; redirects += 1) {
        let response: { status: number; data: unknown; headers?: unknown }
        try {
            response = await CapacitorHttp.request({
                method: current.method,
                url: current.url,
                headers: current.headers,
                ...(current.data === undefined ? {} : { data: current.data }),
                connectTimeout: 20_000,
                readTimeout: 20_000,
                disableRedirects: true,
            })
        } catch (error) {
            throw asNetworkFailure(error)
        }
        if (!talosEUnRinvio(response.status)) return response

        const location = headerOf(response.headers, 'location')?.trim()
        if (!location) throw new Error('TALOS_WEB_REDIRECT_INVALID')
        if (redirects >= TALOS_RINVII_MASSIMI) throw new Error('TALOS_WEB_TOO_MANY_REDIRECTS')
        let next: URL
        try {
            next = new URL(location, current.url)
        } catch {
            throw new Error('TALOS_WEB_REDIRECT_INVALID')
        }
        next.hash = ''
        const stop = check(next.toString())
        if (stop) throw new Error(stop)
        if (new URL(current.url).protocol === 'https:' && next.protocol === 'http:') {
            throw new Error('TALOS_WEB_REDIRECT_DOWNGRADE')
        }
        const toGet = response.status === 303 || ((response.status === 301 || response.status === 302) && current.method === 'POST')
        const headers = next.origin === origin
            ? current.headers
            : Object.fromEntries(Object.entries(current.headers).filter(([key]) => !SECRET_HEADERS.has(key.toLowerCase())))
        current = {
            ...current,
            url: next.toString(),
            headers,
            ...(toGet ? { method: 'GET' as const, data: undefined } : {}),
        }
    }
}

/**
 * 31/12/2026 (telefono dell'owner): dopo un rifiuto il modello riformulava la domanda e DuckDuckGo rifiutava ancora, 4-5 volte nello
 * stesso turno; ogni richiesta in più allunga il blocco. Dopo un rifiuto DuckDuckGo riposa 10 minuti: chi lo chiede riceve lo stesso
 * codice, senza rete, e il riposo non si rinnova. Vale solo per lui: un'altra fonte scelta nelle Impostazioni parte subito.
 * In memoria: a app riavviata si riprova.
 */
const DUCKDUCKGO_REST_MS = 10 * 60_000
let duckDuckGoRefusal: { at: number; status: number } | null = null

function refuseWhileDuckDuckGoRests(): void {
    if (!duckDuckGoRefusal) return
    const elapsed = Date.now() - duckDuckGoRefusal.at
    // Un tempo negativo è l'orologio del telefono spostato indietro: il riposo non deve durare ore.
    if (elapsed < 0 || elapsed >= DUCKDUCKGO_REST_MS) {
        duckDuckGoRefusal = null
        return
    }
    const minutes = Math.ceil((DUCKDUCKGO_REST_MS - elapsed) / 60_000)
    throw new Error(
        `TALOS_SEARCH_BLOCKED: DuckDuckGo refused an earlier request (HTTP ${duckDuckGoRefusal.status}) and is resting: `
        + `no request was sent. It can be tried again in about ${minutes} min, or choose a keyed source.`,
    )
}

export async function runTalosSearch(
    sourceId: TalosSearchSourceId,
    credential: TalosSearchCredential,
    query: string,
    maxResults: number,
): Promise<TalosSearchResult[]> {
    if (sourceId === 'duckduckgo') refuseWhileDuckDuckGoRests()
    const source = talosSearchSourceById(sourceId)
    const request = buildTalosSearchRequest(source, { query, maxResults }, credential)

    // La sola origine permessa dalla persona è l'istanza che ha scritto, e solo per le fonti che ne hanno una.
    const response = await requestWithCheckedRedirects(request, source.needsEndpoint ? credential.endpoint ?? null : null)

    /*
     * R-03: DuckDuckGo is keyless, so "refused the key" (below) is the wrong
     * story for it — and unlike the other four sources, a block can arrive as
     * an HTTP 200 wearing a CAPTCHA page, which the generic 200-299 pass-
     * through below would otherwise hand to `parse` as if it were results.
     * `parse` itself is not allowed to throw (see `searchSources.ts`), so the
     * check has to live here, BEFORE the generic status handling, on the raw
     * body this source alone returns as HTML rather than JSON.
     */
    if (sourceId === 'duckduckgo') {
        const html = typeof response.data === 'string' ? response.data : ''
        if (looksLikeDuckDuckGoBlock(response.status, html)) {
            duckDuckGoRefusal = { at: Date.now(), status: response.status }
            throw new Error(
                `TALOS_SEARCH_BLOCKED: DuckDuckGo refused the request (HTTP ${response.status}) `
                + '— rate limit or anti-bot check. Try again later or choose a keyed source.',
            )
        }
    }
    if (response.status === 401 || response.status === 403) {
        // A refused key must never look like an empty web: one means "fix your
        // settings", the other means "nothing found", and conflating them is how
        // a user spends an afternoon believing the internet has no answer.
        throw new Error('TALOS_SEARCH_KEY_REJECTED: the search provider refused the key.')
    }
    if (response.status === 429) {
        throw new Error('TALOS_SEARCH_RATE_LIMITED: the search provider is rate limiting this key.')
    }
    if (response.status < 200 || response.status >= 300) {
        throw new Error(`TALOS_SEARCH_FAILED: the search provider answered ${response.status}.`)
    }

    return parseTalosSearchResponse(source, response.data)
}

/**
 * Fetch ONE page through the Android public-network boundary and extract it
 * here on the device.
 *
 * DNS answers and redirect hops are validated by the native adapter before the
 * bounded body crosses the bridge. The final validated URL is recorded because
 * it is the page actually read.
 */
export async function readTalosPage(url: string): Promise<TalosExtractedPage | null> {
    let response: { status: number; url: string; body: string }
    try {
        response = await readTalosSafeWebPage(url)
    } catch (error) {
        throw asNetworkFailure(error)
    }

    if (response.status < 200 || response.status >= 300) return null
    const html = response.body
    if (html.trim() === '') return null

    const [{ extractTalosPage }, { immaginiDellaPagina }] = await Promise.all([
        import('@/lib/search/pageExtract'),
        // Riga 160: quali foto, con le regole del PC (puro, senza import); la base è l'indirizzo finale, quello letto davvero.
        import('../../../harness-ui/src/kernel/immagini-della-pagina.mjs'),
    ])
    const page = extractTalosPage(html, response.url)
    return page ? { ...page, images: immaginiDellaPagina(html, response.url) } : null
}

/**
 * Riga 160: i byte di UNA foto di una pagina, SOLO dal lettore nativo protetto (DNS controllato dentro la connessione, ogni rinvio
 * rivalidato, al massimo 5, mai da https a http, niente cookie, 512 KB). Fuori da Android si chiude (`safeWebRead.ts`).
 */
export async function readTalosWebImage(url: string): Promise<TalosSafeWebImageResponse> {
    try {
        return await readTalosSafeWebImage(url)
    } catch (error) {
        throw asNetworkFailure(error)
    }
}
