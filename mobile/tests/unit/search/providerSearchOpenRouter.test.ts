// La ricerca web attraverso OpenRouter (owner 31/12/2026, riga 316): solo il motore nativo del fornitore del modello, mai un terzo
// scelto da OpenRouter. Nessuna rete: le risposte hanno la forma della documentazione OpenRouter.
import { beforeEach, describe, expect, it, vi } from 'vitest'

const spie = vi.hoisted(() => ({ duck: vi.fn() }))
vi.mock('@/services/webSearchRuntime', () => ({ runTalosSearch: spie.duck }))

import { runTalosProviderSearch, type TalosProviderSearchContext } from '@/services/providerSearchRuntime'
import { talosWebFailureCode } from '@/lib/search/webTools'
import { TALOS_EN_MESSAGES } from '@/i18n/locales/en'
import { TALOS_IT_MESSAGES } from '@/i18n/locales/it'

const CHIAVE = 'sk-or-finta-0123456789abcdefXYZ'
const TESTO = 'Il ponte ha riaperto lunedì mattina. [example.org](https://example.org/ponte)'
const citazione = (url: string, altro: Record<string, unknown> = {}) => ({ type: 'url_citation', url_citation: { url, title: 'Ponte riaperto', ...altro } })
const risposta = (annotations: unknown[], altro: Record<string, unknown> = {}) => ({
    id: 'gen-1',
    choices: [{ finish_reason: 'stop', message: { role: 'assistant', content: TESTO, annotations } }],
    usage: { prompt_tokens: 900, completion_tokens: 100, total_tokens: 1000, cost: 0.0125, server_tool_use_details: { web_search_requests: 1 } },
    ...altro,
})

function contesto(esito: unknown, altro: Partial<TalosProviderSearchContext> = {}) {
    const request = vi.fn(async () => esito)
    const context = {
        provider: 'openrouter', modelId: 'anthropic/claude-sonnet-4.5', endpoint: null,
        key: async () => CHIAVE,
        transport: { request },
        ...altro,
    } as unknown as TalosProviderSearchContext
    return { context, request }
}

const errore = async (esito: unknown) => {
    const { context, request } = contesto(esito)
    const guasto = await runTalosProviderSearch(context, 'ponte riaperto', 5).then(
        () => { throw new Error('doveva fallire') },
        (error: Error) => error,
    )
    expect(guasto.message).not.toContain('sk-or-finta')
    expect(request).toHaveBeenCalledTimes(1)
    expect(spie.duck).not.toHaveBeenCalled()
    return guasto
}

beforeEach(() => {
    spie.duck.mockReset().mockResolvedValue([{ url: 'https://example.net/', title: 'Duck', snippet: '', publishedAt: null }])
})

describe('ricerca del fornitore: OpenRouter', () => {
    it('chiede il motore nativo, manda solo la domanda, e torna i risultati nella forma di sempre', async () => {
        const uso = vi.fn()
        const { context, request } = contesto({ status: 200, data: risposta([
            citazione('https://example.org/ponte', { content: 'Il ponte è di nuovo aperto.', start_index: 37, end_index: 77 }),
            citazione('https://example.com/altra', { title: 'Altra pagina', start_index: 37, end_index: 77 }),
            citazione('https://example.org/ponte', { start_index: 37, end_index: 77 }),
        ]) }, { onUsage: uso })
        expect(await runTalosProviderSearch(context, 'ponte riaperto', 5)).toEqual([
            { url: 'https://example.org/ponte', title: 'Ponte riaperto', snippet: 'Il ponte è di nuovo aperto.', publishedAt: null },
            { url: 'https://example.com/altra', title: 'Altra pagina', snippet: 'Il ponte ha riaperto lunedì mattina.', publishedAt: null },
        ])
        expect(request).toHaveBeenCalledTimes(1)
        const inviata = (request.mock.calls as unknown as [{ url: string, headers: Record<string, string>, data: Record<string, unknown> }][])[0]![0]
        expect(inviata.url).toBe('https://openrouter.ai/api/v1/chat/completions')
        expect(inviata.headers).toMatchObject({ authorization: `Bearer ${CHIAVE}` })
        expect(inviata.data).toMatchObject({
            model: 'anthropic/claude-sonnet-4.5',
            plugins: [{ id: 'web', engine: 'native', max_results: 5, max_uses: 1 }],
        })
        const messaggi = inviata.data.messages as { role: string, content: string }[]
        expect(messaggi.map((messaggio) => messaggio.role)).toEqual(['system', 'user'])
        expect(messaggi[1]!.content).toBe('Perform a web search for the query: ponte riaperto')
        // Il costo vero lo dice OpenRouter: resta nel conto della chat.
        expect(uso).toHaveBeenCalledWith(expect.objectContaining({ total_tokens: 1000, cost: 0.0125 }), 'gen-1', 1)
    })

    it('solo pagine web pubbliche', async () => {
        const { context } = contesto({ status: 200, data: risposta([
            citazione('http://192.168.1.1/'), citazione('javascript:alert(1)'), citazione('https://example.org/ponte'),
        ]) })
        expect((await runTalosProviderSearch(context, 'ponte', 5)).map((esito) => esito.url)).toEqual(['https://example.org/ponte'])
    })

    it.each([
        ['credito finito', { status: 402, data: { error: { code: 402, message: `Insufficient credits ${CHIAVE}` } } }, 'TALOS_SEARCH_PROVIDER_CREDIT', 'HTTP 402'],
        ['chiave rifiutata', { status: 401, data: { error: { code: 401, message: 'No auth' } } }, 'TALOS_SEARCH_PROVIDER_KEY', 'HTTP 401'],
        ['troppe richieste', { status: 429, data: { error: { code: 429, message: 'Rate limited' } } }, 'TALOS_SEARCH_PROVIDER_LIMITED', 'HTTP 429'],
        ['credito finito dentro un 200', { status: 200, data: { error: { code: 402, message: `Insufficient credits ${CHIAVE}` } } }, 'TALOS_SEARCH_PROVIDER_CREDIT', 'HTTP 402'],
        ['guasto del fornitore dentro un 200', { status: 200, data: { error: { code: 502, message: 'Provider error' } } }, 'TALOS_SEARCH_PROVIDER_FAILED', 'HTTP 502'],
        ['guasto dentro la scelta', { status: 200, data: { choices: [{ error: { code: 429, message: 'x' }, message: { content: '' } }] } }, 'TALOS_SEARCH_PROVIDER_LIMITED', 'HTTP 429'],
        ['nessuna fonte', { status: 200, data: risposta([]) }, 'TALOS_SEARCH_PROVIDER_NO_SOURCES', 'does not mean that nothing exists'],
    ])('%s: errore col suo nome, mai «nessun risultato» né un cambio di fonte', async (_nome, esito, codice, frase) => {
        const guasto = await errore(esito)
        expect(talosWebFailureCode(guasto)).toBe(codice)
        expect(guasto.message).toContain(frase)
    })

    it.each([
        'openai/gpt-5.1', 'openai/gpt-4.1-mini', 'openai/o3', 'openai/o3-pro', 'openai/o4-mini', 'openai/gpt-5-mini:nitro',
        'anthropic/claude-3.5-haiku', 'anthropic/claude-3.7-sonnet', 'anthropic/claude-opus-4.1', 'anthropic/claude-sonnet-4',
        'x-ai/grok-4', 'x-ai/grok-4-fast', 'perplexity/sonar', 'perplexity/sonar-pro',
    ])('%s cerca col motore del suo fornitore', async (modelId) => {
        const { context, request } = contesto({ status: 200, data: risposta([citazione('https://example.org/ponte')]) }, { modelId })
        await runTalosProviderSearch(context, 'ponte', 5)
        expect(request).toHaveBeenCalledTimes(1)
        expect(spie.duck).not.toHaveBeenCalled()
    })

    it('`:online` si toglie: sceglierebbe OpenRouter chi riceve la domanda', async () => {
        const { context, request } = contesto(
            { status: 200, data: risposta([citazione('https://example.org/ponte')]) }, { modelId: 'openai/gpt-5.1:online' },
        )
        await runTalosProviderSearch(context, 'ponte', 5)
        expect(request).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ model: 'openai/gpt-5.1' }) }))
    })

    it.each([
        ['senza ricerca nativa', { modelId: 'z-ai/glm-5' }],
        ['troppo vecchio', { modelId: 'openai/gpt-4o' }],
        ['Claude troppo vecchio', { modelId: 'anthropic/claude-3.5-sonnet' }],
        ['pesi aperti di OpenAI', { modelId: 'openai/gpt-oss-120b' }],
        ['scelto da OpenRouter', { modelId: 'openrouter/auto' }],
        ['Gemini, che vuole i suggerimenti a schermo', { modelId: 'google/gemini-3-pro' }],
        ['ricerca approfondita, che cerca e si paga molte volte', { modelId: 'perplexity/sonar-deep-research' }],
        ['ricerca approfondita di OpenAI', { modelId: 'openai/o3-deep-research' }],
        ['un indirizzo scritto a mano', { endpoint: 'https://altro.example/api/v1' }],
    ])('%s: DuckDuckGo, senza una chiamata a pagamento', async (_nome, altro) => {
        const { context, request } = contesto({ status: 200, data: risposta([]) }, altro)
        expect((await runTalosProviderSearch(context, 'ponte', 5))[0]!.title).toBe('Duck')
        expect(request).not.toHaveBeenCalled()
    })

    it('l’avviso dice che la domanda arriva a OpenRouter e al fornitore del modello, e che si paga', () => {
        for (const testi of [TALOS_EN_MESSAGES, TALOS_IT_MESSAGES]) {
            const frase = (testi.search.providerFirstUse as Record<string, string>).openrouter
            expect(frase).toMatch(/OpenRouter.*(provider|fornitore).*(model|modello).*(paid|paga)/u)
            expect(testi.search.providerNote).toContain('OpenRouter')
        }
    })
})
