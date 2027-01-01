// La ricerca web del fornitore del modello (owner 31/12/2026, riga 316): una chiamata ausiliaria che porta SOLO la domanda, i
// risultati nella forma di sempre, ogni rifiuto col suo nome. Nessuna rete: le risposte hanno la forma della documentazione OpenAI.
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { reactive } from 'vue'

const spie = vi.hoisted(() => ({ duck: vi.fn(), registra: vi.fn() }))
vi.mock('@/services/webSearchRuntime', () => ({ runTalosSearch: spie.duck }))
vi.mock('@/services/chatgptConsumi', () => ({ talosConsumiChatgpt: () => ({ registra: spie.registra }) }))

import { runTalosProviderSearch, type TalosProviderSearchContext } from '@/services/providerSearchRuntime'
import { talosWebFailureCode } from '@/lib/search/webTools'
import { talosFraseDelMotivo } from '@/lib/tools/avvisoDiTool'
import { talosTestT } from '../../helpers/talosTestI18n'
import { TALOS_EN_MESSAGES } from '@/i18n/locales/en'
import { TALOS_IT_MESSAGES } from '@/i18n/locales/it'

const CHIAVE = 'sk-finta-0123456789abcdefXYZ'
const TESTO = 'Il ponte ha riaperto lunedì mattina. ([Gazzetta](https://example.org/ponte?utm_source=openai))'

const risposta = (altro: Record<string, unknown> = {}) => ({
    id: 'resp_1',
    status: 'completed',
    output: [
        {
            type: 'web_search_call',
            status: 'completed',
            action: {
                type: 'search',
                query: 'ponte riaperto',
                sources: [
                    { type: 'url', url: 'https://example.org/ponte' },
                    { type: 'url', url: 'https://example.com/altra' },
                    { type: 'url', url: 'http://192.168.1.1/admin' },
                    { type: 'api', name: 'oai-weather' },
                ],
            },
        },
        {
            type: 'message',
            content: [{
                type: 'output_text',
                text: TESTO,
                annotations: [{
                    type: 'url_citation', start_index: 37, end_index: TESTO.length,
                    url: 'https://example.org/ponte?utm_source=openai', title: 'Ponte riaperto',
                }],
            }],
        },
    ],
    usage: { input_tokens: 900, output_tokens: 100, total_tokens: 1000 },
    ...altro,
})

const sse = (tipo: string, response: unknown) => `event: ${tipo}\ndata: ${JSON.stringify({ type: tipo, response })}\n\n`

function contesto(esito: unknown, altro: Partial<TalosProviderSearchContext> = {}) {
    const request = vi.fn(async () => {
        if (esito instanceof Error) throw esito
        return esito
    })
    const context = {
        provider: 'openai', modelId: 'modello-finto', endpoint: null,
        key: async () => CHIAVE,
        transport: { request },
        ...altro,
    } as unknown as TalosProviderSearchContext
    return { context, request }
}

const errore = async (esito: unknown, altro: Partial<TalosProviderSearchContext> = {}) => {
    const { context, request } = contesto(esito, altro)
    const guasto = await runTalosProviderSearch(context, 'ponte riaperto', 5).then(
        () => { throw new Error('doveva fallire') },
        (error: Error) => error,
    )
    expect(guasto.message).not.toContain('sk-finta')
    expect(request.mock.calls.length).toBeLessThanOrEqual(1)
    return guasto
}

beforeEach(() => {
    spie.duck.mockReset().mockResolvedValue([{ url: 'https://example.net/', title: 'Duck', snippet: '', publishedAt: null }])
    spie.registra.mockReset()
})

describe('ricerca del fornitore: OpenAI con la chiave', () => {
    it('manda a OpenAI solo la domanda e torna i risultati nella forma di sempre', async () => {
        const uso = vi.fn()
        const { context, request } = contesto({ status: 200, data: risposta() }, { onUsage: uso })
        const risultati = await runTalosProviderSearch(context, 'ponte riaperto', 5)

        expect(risultati).toEqual([
            { url: 'https://example.org/ponte', title: 'Ponte riaperto', snippet: 'Il ponte ha riaperto lunedì mattina.', publishedAt: null },
            { url: 'https://example.com/altra', title: '', snippet: '', publishedAt: null },
        ])
        expect(request).toHaveBeenCalledTimes(1)
        const inviata = (request.mock.calls as unknown as [{ url: string, headers: Record<string, string>, data: Record<string, unknown> }][])[0]![0]
        expect(inviata.url).toBe('https://api.openai.com/v1/responses')
        expect(inviata.headers.authorization).toBe(`Bearer ${CHIAVE}`)
        expect(inviata.data).toMatchObject({
            tools: [{ type: 'web_search' }], tool_choice: 'required', max_tool_calls: 1, store: false,
            input: [{ role: 'user', content: 'Perform a web search for the query: ponte riaperto' }],
        })
        expect(spie.duck).not.toHaveBeenCalled()
        expect(uso).toHaveBeenCalledWith(expect.objectContaining({ total_tokens: 1000 }), 'resp_1', 1)
    })

    it('conta le ricerche fatte davvero: aprire una pagina non è una ricerca', async () => {
        const uso = vi.fn()
        const [cerca, testo] = risposta().output
        const apre = { type: 'web_search_call', status: 'completed', action: { type: 'open_page', url: 'https://example.org/ponte' } }
        const { context } = contesto({ status: 200, data: risposta({ output: [cerca, apre, cerca, testo] }) }, { onUsage: uso })
        await runTalosProviderSearch(context, 'ponte', 5)
        expect(uso).toHaveBeenCalledWith(expect.anything(), 'resp_1', 2)
    })

    it.each([
        ['https://eu.api.openai.com/v1', 'https://eu.api.openai.com/v1/responses'],
        ['https://us.api.openai.com/', 'https://us.api.openai.com/v1/responses'],
        ['https://api.openai.com/v1/', 'https://api.openai.com/v1/responses'],
    ])('l’indirizzo regionale documentato %s resta nella sua regione', async (endpoint, atteso) => {
        const { context, request } = contesto({ status: 200, data: risposta() }, { endpoint })
        await runTalosProviderSearch(context, 'ponte', 5)
        expect(request).toHaveBeenCalledWith(expect.objectContaining({ url: atteso }))
        expect(spie.duck).not.toHaveBeenCalled()
    })

    it('rispetta il numero di risultati chiesto', async () => {
        const { context } = contesto({ status: 200, data: risposta() })
        expect(await runTalosProviderSearch(context, 'ponte', 1)).toHaveLength(1)
    })

    it.each([
        ['chiave sbagliata', 401, { code: 'invalid_api_key', message: `Incorrect API key provided: ${CHIAVE}` }, 'TALOS_SEARCH_PROVIDER_KEY'],
        ['credito finito', 429, { code: 'insufficient_quota', message: 'You exceeded your current quota' }, 'TALOS_SEARCH_PROVIDER_CREDIT'],
        ['permesso negato', 403, { code: null, message: 'no' }, 'TALOS_SEARCH_PROVIDER_DENIED'],
        ['troppe richieste', 429, { code: 'rate_limit_exceeded', message: 'slow' }, 'TALOS_SEARCH_PROVIDER_LIMITED'],
        ['guasto del servizio', 503, null, 'TALOS_SEARCH_PROVIDER_FAILED'],
    ])('%s: lo dice, non cambia fonte e non ritenta', async (_nome, status, error, codice) => {
        const guasto = await errore({ status, data: { error } })
        expect(talosWebFailureCode(guasto)).toBe(codice)
        expect(spie.duck).not.toHaveBeenCalled()
    })

    it('una risposta senza fonti è un guasto dichiarato, mai «nessun risultato», e il suo uso si conta', async () => {
        const uso = vi.fn()
        const guasto = await errore({ status: 200, data: risposta({ output: [{ type: 'web_search_call', action: {} }] }) }, { onUsage: uso })
        expect(talosWebFailureCode(guasto)).toBe('TALOS_SEARCH_PROVIDER_NO_SOURCES')
        expect(uso).toHaveBeenCalledTimes(1)
        expect(spie.duck).not.toHaveBeenCalled()
    })

    it('la rete che cade e il tempo scaduto hanno i loro nomi, senza il testo nativo', async () => {
        const rete = await errore(new Error(`socket closed ${CHIAVE}`))
        expect(talosWebFailureCode(rete)).toBe('TALOS_NETWORK_UNAVAILABLE')
        expect(talosWebFailureCode(await errore(new Error('Read timed out')))).toBe('TALOS_WEB_TIMEOUT')
    })

    it('Stop interrompe l’attesa anche se il ponte nativo non risponde mai', async () => {
        const stop = new AbortController()
        const request = vi.fn(() => new Promise(() => undefined))
        const { context } = contesto(null, { transport: { request } as never, signal: stop.signal })
        const corsa = runTalosProviderSearch(context, 'ponte', 5)
        await vi.waitFor(() => expect(request).toHaveBeenCalledTimes(1))
        stop.abort()
        await expect(corsa).rejects.toMatchObject({ name: 'AbortError' })
        expect(spie.duck).not.toHaveBeenCalled()
    })

    it.each([
        ['OpenAI', 'openai', () => ({ status: 200, data: risposta() })],
        ['il piano ChatGPT', 'chatgpt', () => ({ status: 200, data: sse('response.completed', risposta()) })],
    ])('una risposta di %s arrivata dopo Stop si conta lo stesso: è già stata pagata', async (_nome, provider, esito) => {
        const stop = new AbortController()
        const uso = vi.fn()
        let arriva: (valore: unknown) => void = () => undefined
        const request = vi.fn(() => new Promise((resolve) => { arriva = resolve }))
        const { context } = contesto(null, { provider, transport: { request } as never, signal: stop.signal, onUsage: uso })
        const corsa = runTalosProviderSearch(context, 'ponte', 5)
        await vi.waitFor(() => expect(request).toHaveBeenCalledTimes(1))
        stop.abort()
        await expect(corsa).rejects.toMatchObject({ name: 'AbortError' })
        expect(uso).not.toHaveBeenCalled()
        arriva(esito())
        await vi.waitFor(() => expect(uso).toHaveBeenCalledWith(expect.objectContaining({ total_tokens: 1000 }), 'resp_1', 1))
        if (provider === 'chatgpt') await vi.waitFor(() => expect(spie.registra).toHaveBeenCalledWith(1000))
        expect(spie.duck).not.toHaveBeenCalled()
    })

    it('Stop mentre si legge la chiave: non parte niente', async () => {
        const stop = new AbortController()
        const { context, request } = contesto({ status: 200, data: risposta() }, {
            signal: stop.signal, key: async () => { stop.abort(); return CHIAVE },
        })
        await expect(runTalosProviderSearch(context, 'ponte', 5)).rejects.toMatchObject({ name: 'AbortError' })
        for (let i = 0; i < 5; i += 1) await new Promise((fatto) => setTimeout(fatto, 0))
        expect(request).not.toHaveBeenCalled()
    })

    it('con Stop già premuto non parte niente', async () => {
        const { context, request } = contesto({ status: 200, data: risposta() }, { signal: AbortSignal.abort() })
        await expect(runTalosProviderSearch(context, 'ponte', 5)).rejects.toMatchObject({ name: 'AbortError' })
        expect(request).not.toHaveBeenCalled()
    })
})

describe('ricerca del fornitore: piano ChatGPT', () => {
    it('stessa rotta in flusso, senza il campo che il piano vieta; i gettoni vanno anche nel conto del piano', async () => {
        const uso = vi.fn()
        const { context, request } = contesto(
            { status: 200, data: sse('response.created', {}) + sse('response.completed', risposta()) },
            { provider: 'chatgpt', onUsage: uso },
        )
        const risultati = await runTalosProviderSearch(context, 'ponte riaperto', 5)
        expect(risultati[0]).toMatchObject({ url: 'https://example.org/ponte', title: 'Ponte riaperto' })
        const { data } = (request.mock.calls as unknown as [{ data: Record<string, unknown> }][])[0]![0]
        expect(data).toMatchObject({ stream: true, store: false, tools: [{ type: 'web_search' }] })
        expect(data).not.toHaveProperty('max_tool_calls')
        expect(uso).toHaveBeenCalledTimes(1)
        await vi.waitFor(() => expect(spie.registra).toHaveBeenCalledWith(1000))
    })

    it('un account non ammesso lo dice con la frase del piano, senza passare a DuckDuckGo', async () => {
        const guasto = await errore(
            { status: 403, data: { error: { code: 'subscription_sharing_user_not_eligible', message: 'x' } } },
            { provider: 'chatgpt' },
        )
        expect(talosWebFailureCode(guasto)).toMatch(/^CHATGPT_[A-Z_]+$/u)
        expect(spie.duck).not.toHaveBeenCalled()
    })
})

/** La risposta della documentazione di Anthropic: il blocco dei risultati, poi il testo con le citazioni. */
const rispostaAnthropic = (altro: Record<string, unknown> = {}) => ({
    id: 'msg_1',
    type: 'message',
    stop_reason: 'end_turn',
    content: [
        { type: 'text', text: 'Cerco.' },
        { type: 'server_tool_use', id: 'srvtoolu_1', name: 'web_search', input: { query: 'ponte riaperto' } },
        {
            type: 'web_search_tool_result',
            tool_use_id: 'srvtoolu_1',
            content: [
                { type: 'web_search_result', url: 'http://127.0.0.1:8080/', title: 'Rete di casa', encrypted_content: 'x', page_age: null },
                { type: 'web_search_result', url: 'https://example.com/altra', title: 'Altra pagina', encrypted_content: 'x', page_age: null },
                { type: 'web_search_result', url: 'https://example.org/ponte', title: 'Ponte riaperto', encrypted_content: 'x', page_age: 'April 30, 2025' },
            ],
        },
        {
            type: 'text',
            text: 'Il ponte ha riaperto.',
            citations: [{
                type: 'web_search_result_location', url: 'https://example.org/ponte', title: 'Ponte riaperto',
                encrypted_index: 'x', cited_text: 'Il ponte ha riaperto lunedì mattina.',
            }],
        },
    ],
    usage: { input_tokens: 900, output_tokens: 100, cache_read_input_tokens: 50, server_tool_use: { web_search_requests: 1 } },
    ...altro,
})
const blocco = (content: unknown) => ({ content: [{ type: 'web_search_tool_result', tool_use_id: 'srvtoolu_1', content }] })
const conClaude = { provider: 'anthropic', modelId: 'claude-finto' }

describe('ricerca del fornitore: Anthropic', () => {
    it('manda ad Anthropic solo la domanda, una ricerca al massimo, e torna i risultati nella forma di sempre', async () => {
        const uso = vi.fn()
        const { context, request } = contesto({ status: 200, data: rispostaAnthropic() }, { ...conClaude, onUsage: uso })
        expect(await runTalosProviderSearch(context, 'ponte riaperto', 5)).toEqual([
            { url: 'https://example.org/ponte', title: 'Ponte riaperto', snippet: 'Il ponte ha riaperto lunedì mattina.', publishedAt: 'April 30, 2025' },
            { url: 'https://example.com/altra', title: 'Altra pagina', snippet: '', publishedAt: null },
        ])
        expect(request).toHaveBeenCalledTimes(1)
        const inviata = (request.mock.calls as unknown as [{ url: string, headers: Record<string, string>, data: Record<string, unknown> }][])[0]![0]
        expect(inviata.url).toBe('https://api.anthropic.com/v1/messages')
        expect(inviata.headers).toMatchObject({ 'x-api-key': CHIAVE, 'anthropic-version': '2023-06-01' })
        expect(inviata.headers).not.toHaveProperty('authorization')
        expect(inviata.data).toMatchObject({
            model: 'claude-finto',
            tools: [{ type: 'web_search_20250305', name: 'web_search', max_uses: 1 }],
            messages: [{ role: 'user', content: 'Perform a web search for the query: ponte riaperto' }],
        })
        expect(spie.duck).not.toHaveBeenCalled()
        // La ricerca approfondita somma `total_tokens`, che Anthropic non manda.
        expect(uso).toHaveBeenCalledWith(expect.objectContaining({ input_tokens: 900, output_tokens: 100, total_tokens: 1050 }), 'msg_1', 1)
    })

    it.each([
        ['chiave sbagliata', 401, 'authentication_error', 'invalid x-api-key', 'TALOS_SEARCH_PROVIDER_KEY'],
        ['credito finito', 400, 'invalid_request_error', 'Your credit balance is too low to access the Anthropic API.', 'TALOS_SEARCH_PROVIDER_CREDIT'],
        ['ricerca spenta dall’amministratore', 400, 'invalid_request_error', 'Web search is not enabled for this organization.', 'TALOS_SEARCH_PROVIDER_DENIED'],
        ['troppe richieste', 429, 'rate_limit_error', 'slow', 'TALOS_SEARCH_PROVIDER_LIMITED'],
        ['servizio sovraccarico', 529, 'overloaded_error', 'Overloaded', 'TALOS_SEARCH_PROVIDER_FAILED'],
    ])('%s: lo dice, non cambia fonte e non ritenta', async (_nome, status, type, message, codice) => {
        const guasto = await errore({ status, data: { type: 'error', error: { type, message } } }, conClaude)
        expect(talosWebFailureCode(guasto)).toBe(codice)
        expect(spie.duck).not.toHaveBeenCalled()
    })

    it.each([
        ['too_many_requests', 'TALOS_SEARCH_PROVIDER_LIMITED'],
        ['unavailable', 'TALOS_SEARCH_PROVIDER_FAILED'],
    ])('un guasto dentro un 200 (%s) resta un guasto, e il suo uso si conta', async (error_code, codice) => {
        const uso = vi.fn()
        const guasto = await errore(
            { status: 200, data: rispostaAnthropic(blocco({ type: 'web_search_tool_result_error', error_code })) },
            { ...conClaude, onUsage: uso },
        )
        expect(talosWebFailureCode(guasto)).toBe(codice)
        expect(guasto.message).toContain(error_code)
        expect(uso).toHaveBeenCalledTimes(1)
        expect(spie.duck).not.toHaveBeenCalled()
    })

    it('una seconda ricerca rifiutata dal tetto non butta i risultati della prima', async () => {
        const data = rispostaAnthropic()
        data.content.push(blocco({ type: 'web_search_tool_result_error', error_code: 'max_uses_exceeded' }).content[0] as never)
        const { context } = contesto({ status: 200, data }, conClaude)
        expect(await runTalosProviderSearch(context, 'ponte', 5)).toHaveLength(2)
    })

    it('una ricerca riuscita che non trova niente è «nessun risultato»; una risposta a memoria no', async () => {
        const { context } = contesto({ status: 200, data: rispostaAnthropic(blocco([])) }, conClaude)
        expect(await runTalosProviderSearch(context, 'ponte', 5)).toEqual([])
        const guasto = await errore({ status: 200, data: rispostaAnthropic({ content: [{ type: 'text', text: 'A memoria.' }] }) }, conClaude)
        expect(talosWebFailureCode(guasto)).toBe('TALOS_SEARCH_PROVIDER_NO_SOURCES')
    })

    it('un modello Claude che non conosce la ricerca usa DuckDuckGo', async () => {
        const { context } = contesto({ status: 400, data: { type: 'error', error: {
            type: 'invalid_request_error', message: "'claude-finto' does not support tool types: web_search_20250305.",
        } } }, conClaude)
        expect((await runTalosProviderSearch(context, 'ponte', 5))[0]!.title).toBe('Duck')
    })
})

describe('DuckDuckGo resta soltanto a chi non ha una ricerca sua', () => {
    it.each([
        ['un fornitore senza ricerca', { provider: 'deepseek' }],
        ['un modello locale', { provider: 'local' }],
        ['un indirizzo OpenAI scritto a mano', { endpoint: 'https://altro.example/v1' }],
        ['una regione OpenAI non documentata', { endpoint: 'https://xx.api.openai.com/v1' }],
        ['un nome che somiglia a una regione', { endpoint: 'https://eu.api.openai.com.altro.example/v1' }],
        ['una regione senza connessione cifrata', { endpoint: 'http://eu.api.openai.com/v1' }],
        // La chiave parte con la richiesta: vale solo l'elenco esatto, mai «finisce per api.openai.com».
        ['una regione messa come nome utente di un altro sito', { endpoint: 'https://eu.api.openai.com@altro.example/v1' }],
        ['un nome davanti a una regione', { endpoint: 'https://altro.eu.api.openai.com/v1' }],
        ['un nome attaccato a una regione', { endpoint: 'https://altro-eu.api.openai.com/v1' }],
        ['un punto che non è un punto', { endpoint: 'https://euxapi.openai.com/v1' }],
        ['una regione su un’altra porta', { endpoint: 'https://eu.api.openai.com:8443/v1' }],
        ['una regione con un altro percorso', { endpoint: 'https://eu.api.openai.com/altro/v1' }],
        ['un indirizzo Anthropic scritto a mano', { ...conClaude, endpoint: 'https://altro.example/v1' }],
        ['nessun modello scelto', { provider: null, modelId: null }],
    ])('%s', async (_nome, altro) => {
        const { context, request } = contesto(null, altro)
        expect((await runTalosProviderSearch(context, 'ponte', 5))[0]!.title).toBe('Duck')
        expect(spie.duck).toHaveBeenCalledWith('duckduckgo', {}, 'ponte', 5)
        expect(request).not.toHaveBeenCalled()
    })

    it('un modello OpenAI che non conosce la ricerca', async () => {
        const { context } = contesto({ status: 400, data: { error: {
            type: 'invalid_request_error', param: 'tools', message: "Hosted tool 'web_search' is not supported with modello-finto.",
        } } })
        expect((await runTalosProviderSearch(context, 'ponte', 5))[0]!.title).toBe('Duck')
    })

    it('un altro 400 non cambia fonte di nascosto', async () => {
        const guasto = await errore({ status: 400, data: { error: { type: 'invalid_request_error', param: 'input', message: 'bad' } } })
        expect(talosWebFailureCode(guasto)).toBe('TALOS_SEARCH_PROVIDER_FAILED')
        expect(spie.duck).not.toHaveBeenCalled()
    })
})

describe('l’avviso della prima volta', () => {
    const avviso = () => {
        const state = reactive({ search: { provider_notices: [] as readonly string[] } })
        const push = vi.fn()
        const notice = {
            settings: { state, setSearchPreferences: vi.fn(async (patch: object) => { Object.assign(state.search, patch) }) },
            push, translate: (key: string) => key,
        }
        return { state, push, notice }
    }

    it.each([
        ['il fornitore rifiuta', { status: 401, data: { error: { code: 'invalid_api_key', message: 'no' } } }],
        ['la rete cade', new Error('socket closed')],
        ['il modello non ha la ricerca e risponde DuckDuckGo', { status: 400, data: { error: {
            type: 'invalid_request_error', param: 'tools', message: "Hosted tool 'web_search' is not supported with modello-finto.",
        } } }],
        ['la risposta è un guasto', { status: 200, data: risposta({ status: 'failed', error: { code: 'server_error' } }) }],
        ['il modello risponde a memoria, senza cercare', { status: 200, data: risposta({ output: [
            { type: 'message', content: [{ type: 'output_text', text: 'A memoria.', annotations: [] }] },
        ] }) }],
    ])('tace se %s: non si annuncia chi non ha cercato', async (_nome, esito) => {
        const { state, push, notice } = avviso()
        const { context } = contesto(esito, { notice })
        await runTalosProviderSearch(context, 'ponte', 5).catch(() => undefined)
        expect(push).not.toHaveBeenCalled()
        expect(state.search.provider_notices).toEqual([])
    })

    it('arriva dopo l’esito, non prima', async () => {
        const { push, notice } = avviso()
        const request = vi.fn(async () => { expect(push).not.toHaveBeenCalled(); return { status: 200, data: risposta() } })
        const { context } = contesto(null, { notice, transport: { request } as never })
        expect(await runTalosProviderSearch(context, 'ponte', 5)).toHaveLength(2)
        expect(push).toHaveBeenCalledTimes(1)
    })

    it('dice anche dove si cambia, nelle due lingue; e perché Gemini usa DuckDuckGo', () => {
        for (const frase of Object.values(TALOS_IT_MESSAGES.search.providerFirstUse)) expect(frase).toContain('Si cambia in Impostazioni, Motore di ricerca.')
        for (const frase of Object.values(TALOS_EN_MESSAGES.search.providerFirstUse)) expect(frase).toContain('You can change it in Settings, Search engine.')
        for (const testi of [TALOS_EN_MESSAGES, TALOS_IT_MESSAGES]) {
            expect(testi.search.providerNote).toMatch(/Gemini.*DuckDuckGo/u)
            expect(testi.search.providerNote).toContain('Google')
        }
    })

    it('una volta sola per fornitore, e la ricerca parte lo stesso', async () => {
        const { state, push, notice } = avviso()
        for (let i = 0; i < 2; i += 1) {
            const { context, request } = contesto({ status: 200, data: risposta() }, { notice })
            await runTalosProviderSearch(context, 'ponte', 5)
            expect(request).toHaveBeenCalledTimes(1)
        }
        expect(push).toHaveBeenCalledTimes(1)
        expect(push.mock.calls[0]![0]).toMatchObject({ message: 'search.providerFirstUse.openai' })
        expect(state.search.provider_notices).toEqual(['openai'])
    })

    it('le frasi dicono chi riceve la domanda e che si paga, nelle due lingue', () => {
        for (const testi of [TALOS_EN_MESSAGES, TALOS_IT_MESSAGES]) {
            const frasi = testi.search.providerFirstUse
            expect(frasi.openai).toMatch(/OpenAI.*(paid|paga).*1 cent/u)
            expect(frasi.anthropic).toMatch(/Anthropic.*(paid|paga).*1 cent/u)
            expect(testi.search.providerNote).toContain('Anthropic')
            expect(frasi.chatgpt).toMatch(/OpenAI/u)
            expect(frasi.chatgpt).not.toMatch(/\d/u)
        }
    })
})

describe('ogni rifiuto ha la sua frase', () => {
    it.each(['KEY', 'DENIED', 'CREDIT', 'LIMITED', 'NO_SOURCES', 'FAILED'])('TALOS_SEARCH_PROVIDER_%s', (nome) => {
        for (const lingua of ['en', 'it'] as const) {
            const frase = talosFraseDelMotivo(`TALOS_SEARCH_PROVIDER_${nome}`, talosTestT(lingua))
            expect(frase).toMatch(lingua === 'en' ? /model.s provider|model provider/u : /fornitore del modello/u)
        }
    })

    it('i rifiuti del piano usano le frasi del piano', () => {
        expect(talosFraseDelMotivo('CHATGPT_LIMITE_DEL_PIANO', talosTestT('en'))).toMatch(/ChatGPT|plan/u)
    })
})
