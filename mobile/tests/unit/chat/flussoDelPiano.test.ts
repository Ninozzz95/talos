// @vitest-environment node

import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { TalosStreamRequest } from '@/lib/chat/providers/streamShared'

/**
 * N15 — il piano ChatGPT a pezzi (owner 13/10/2026: «Sì, risposta a pezzi»). Dove c'è il flusso nativo il piano lo usa, e
 * il registro smette di dire che il flusso è irraggiungibile; dove non c'è (web, build senza plugin) resta la strada di
 * `392ff15a0`: niente tentativo inutile dalla pagina, risposta intera dal trasporto nativo.
 */
const nativo = vi.hoisted(() => ({
    disponibile: true,
    richieste: [] as TalosStreamRequest[],
    copione: [] as string[],
}))

vi.mock('@/lib/chat/flussoNativoDisponibile', () => ({ talosFlussoNativoDisponibile: () => nativo.disponibile }))
vi.mock('@/lib/chat/providers/flussoNativo', () => ({
    talosFlussoNativo: async (request: TalosStreamRequest) => {
        nativo.richieste.push(request)
        for (const riga of nativo.copione) request.onText(riga)
    },
}))

const fetchSpia = vi.fn(async () => { throw new TypeError('Failed to fetch') })

beforeEach(() => {
    nativo.disponibile = true
    nativo.richieste = []
    nativo.copione = []
    fetchSpia.mockClear()
    vi.stubGlobal('fetch', fetchSpia)
})

const INGRESSO = {
    model: { id: 'gpt-5.6-luna' },
    turns: [{ role: 'user', content: 'Che cos è un fiume?' }],
    system: 'Sei TALOS.',
} as never

describe('il piano ChatGPT e il flusso nativo', () => {
    it('N15-FLUSSO-01: il registro dichiara il flusso irraggiungibile SOLO dove il flusso nativo non c è', async () => {
        const { TALOS_MOBILE_PROVIDER_ADAPTERS } = await import('@/lib/chat/providerRegistry')
        nativo.disponibile = true
        expect(TALOS_MOBILE_PROVIDER_ADAPTERS.chatgpt.flussoNonRaggiungibileDallaPagina).not.toBe(true)
        nativo.disponibile = false
        expect(TALOS_MOBILE_PROVIDER_ADAPTERS.chatgpt.flussoNonRaggiungibileDallaPagina).toBe(true)
        // gli altri fornitori non c'entrano
        expect(TALOS_MOBILE_PROVIDER_ADAPTERS.openrouter.flussoNonRaggiungibileDallaPagina).toBeUndefined()
    })

    it('N15-FLUSSO-02: col flusso nativo il piano consegna il testo a pezzi, senza toccare il fetch della pagina', async () => {
        const { chatgptAdapter } = await import('@/lib/chat/providers/openAiCompatibleAdapter')
        nativo.copione = [
            'event: response.output_text.delta\ndata: {"type":"response.output_text.delta","delta":"Un fiume "}\n\n',
            'event: response.output_text.delta\ndata: {"type":"response.output_text.delta","delta":"è acqua che scorre."}\n\n',
            'event: response.completed\ndata: {"type":"response.completed","response":{"usage":{"input_tokens":10,"output_tokens":6,"total_tokens":16}}}\n\n',
        ]
        const pezzi: string[] = []
        const esito = await chatgptAdapter.streamComplete!(INGRESSO, { apiKey: 'token-del-piano' } as never, { onChunk: (t) => pezzi.push(t) } as never)
        expect(pezzi).toEqual(['Un fiume ', 'è acqua che scorre.'])
        expect(esito.text).toBe('Un fiume è acqua che scorre.')
        expect(fetchSpia).not.toHaveBeenCalled()
        expect(nativo.richieste).toHaveLength(1)
        expect(nativo.richieste[0]!.url).toBe('https://api.openai.com/v1/responses')
        expect(nativo.richieste[0]!.headers.authorization).toBe('Bearer token-del-piano')
        expect((nativo.richieste[0]!.body as { stream?: boolean }).stream).toBe(true)
    })

    it('N15-FLUSSO-03 AL CONTRARIO: senza flusso nativo il piano non lo chiama; e la chiave OpenAI non lo usa mai', async () => {
        const { chatgptAdapter, openAiAdapter } = await import('@/lib/chat/providers/openAiCompatibleAdapter')
        nativo.disponibile = false
        await expect(chatgptAdapter.streamComplete!(INGRESSO, { apiKey: 't' } as never, { onChunk: () => {} } as never)).rejects.toThrow()
        expect(nativo.richieste).toHaveLength(0)
        nativo.disponibile = true
        await expect(openAiAdapter.streamComplete!(INGRESSO, { apiKey: 'sk-x' } as never, { onChunk: () => {} } as never)).rejects.toThrow()
        expect(nativo.richieste).toHaveLength(0)
        expect(fetchSpia).toHaveBeenCalledTimes(2)
    })

    /*
     * 0156 — the real reply read live from the Pad on 19/12/2026 (gpt-6-sol, reasoning Off): HTTP 200, `text/event-stream`,
     * and inside the stream `error` then `response.failed` with the plan code. The stream reader ignored both and the turn
     * ended as «chatgpt returned a malformed chat response». Codex turns both into an API error
     * (`codex-api/src/sse/responses.rs:402` and `:467`).
     */
    const LIMITE_DAL_VIVO = [
        'event: response.created\ndata: {"type":"response.created","sequence_number":0,"response":{"id":"resp_x","object":"response","status":"in_progress","model":"gpt-6-sol"}}\n\n',
        'event: response.in_progress\ndata: {"type":"response.in_progress","sequence_number":1,"response":{"id":"resp_x","status":"in_progress"}}\n\n',
        'event: response.metadata\ndata: {"type":"response.metadata","sequence_number":2}\n\n',
        'event: error\ndata: {"type":"error","sequence_number":3,"error":{"message":"The ChatGPT user has reached their Subscription Sharing usage limit. Ask the user to try again after their usage limit resets or use an API key instead.","type":"invalid_request_error","param":null,"code":"subscription_sharing_usage_limit_exceeded"}}\n\n',
        'event: response.failed\ndata: {"type":"response.failed","sequence_number":4,"response":{"id":"resp_x","status":"failed","error":{"type":"invalid_request_error","param":null,"code":"subscription_sharing_usage_limit_exceeded","message":"The ChatGPT user has reached their Subscription Sharing usage limit."}}}\n\n',
    ]

    it('0156-PIANO-01: the plan usage limit sent INSIDE a 200 stream is the plan limit, never a malformed reply', async () => {
        const { chatgptAdapter } = await import('@/lib/chat/providers/openAiCompatibleAdapter')
        nativo.copione = LIMITE_DAL_VIVO
        const guasto = await chatgptAdapter.streamComplete!(INGRESSO, { apiKey: 't' } as never, { onChunk: () => {} } as never).catch((e: unknown) => e)
        expect(guasto).toMatchObject({ provider: 'chatgpt', operation: 'complete', message: 'CHATGPT_LIMITE_DEL_PIANO', status: 429,
            uiMessageKey: 'models.chatgptErrors.CHATGPT_LIMITE_DEL_PIANO' })
        // the wait-and-retry upstream needs it: 30 minutes when the service declares nothing
        expect((guasto as { attesaMs?: unknown }).attesaMs).toBe(30 * 60 * 1000)
    })

    it('0156-PIANO-02: only `response.failed` (no `error` event) still carries the plan code; an unknown code is a plan error, not malformed', async () => {
        const { chatgptAdapter } = await import('@/lib/chat/providers/openAiCompatibleAdapter')
        nativo.copione = [LIMITE_DAL_VIVO[0]!, LIMITE_DAL_VIVO[4]!.replace('subscription_sharing_usage_limit_exceeded', 'subscription_sharing_user_not_eligible')]
        await expect(chatgptAdapter.streamComplete!(INGRESSO, { apiKey: 't' } as never, { onChunk: () => {} } as never))
            .rejects.toMatchObject({ message: 'CHATGPT_PIANO_NON_AMMESSO', status: 403 })
        nativo.copione = [LIMITE_DAL_VIVO[0]!, 'event: error\ndata: {"type":"error","error":{"code":"server_is_overloaded","message":"busy"}}\n\n']
        await expect(chatgptAdapter.streamComplete!(INGRESSO, { apiKey: 't' } as never, { onChunk: () => {} } as never))
            .rejects.toMatchObject({ provider: 'chatgpt', message: 'CHATGPT_ERRORE' })
    })

    it('0156-PIANO-03 AL CONTRARIO: text already streamed and then a failure is still a failure, never a half reply passed as whole', async () => {
        const { chatgptAdapter } = await import('@/lib/chat/providers/openAiCompatibleAdapter')
        nativo.copione = ['event: response.output_text.delta\ndata: {"type":"response.output_text.delta","delta":"Un fi"}\n\n', LIMITE_DAL_VIVO[3]!]
        await expect(chatgptAdapter.streamComplete!(INGRESSO, { apiKey: 't' } as never, { onChunk: () => {} } as never))
            .rejects.toMatchObject({ message: 'CHATGPT_LIMITE_DEL_PIANO' })
    })

    it('0156-PIANO-04: the FIRST refusal names the error; a later `response.failed` with another code does not overwrite it', async () => {
        const { chatgptAdapter } = await import('@/lib/chat/providers/openAiCompatibleAdapter')
        nativo.copione = [LIMITE_DAL_VIVO[0]!, LIMITE_DAL_VIVO[3]!, LIMITE_DAL_VIVO[4]!.replace('subscription_sharing_usage_limit_exceeded', 'subscription_sharing_user_not_eligible')]
        await expect(chatgptAdapter.streamComplete!(INGRESSO, { apiKey: 't' } as never, { onChunk: () => {} } as never))
            .rejects.toMatchObject({ message: 'CHATGPT_LIMITE_DEL_PIANO', status: 429 })
    })
})

/*
 * 0156 (judge, 19/12/2026) — the OpenAI KEY path reads the same Responses stream from the page fetch and had the same hole:
 * `error` / `response.failed` were ignored and the turn ended as «malformed». Codex: `codex-api/src/sse/responses_error.rs:55`
 * (`rate_limit_exceeded` => RateLimitExceeded with the delay read from «try again in 11.054s», `:121`).
 */
describe('the OpenAI key and a refusal inside the stream', () => {
    const flusso = (...righe: string[]) => new Response(righe.join(''), { status: 200, headers: { 'content-type': 'text/event-stream' } })
    const LIMITE_CHIAVE = 'event: response.failed\ndata: {"type":"response.failed","sequence_number":3,"response":{"id":"resp_k","status":"failed","error":{"code":"rate_limit_exceeded","message":"Rate limit reached for gpt-5.1 in organization org-AAA on tokens per min (TPM): Limit 30000, Used 22999, Requested 12528. Please try again in 11.054s. Visit https://platform.openai.com/account/rate-limits to learn more."}}}\n\n'

    it('0156-CHIAVE-01: a rate limit inside the 200 stream is a 429 with its code, message and the wait it declares', async () => {
        const { openAiAdapter } = await import('@/lib/chat/providers/openAiCompatibleAdapter')
        fetchSpia.mockImplementationOnce((async () => flusso(LIMITE_CHIAVE)) as never)
        const guasto = await openAiAdapter.streamComplete!(INGRESSO, { apiKey: 'sk-x' } as never, { onChunk: () => {} } as never).catch((e: unknown) => e)
        expect(guasto).toMatchObject({ provider: 'openai', operation: 'complete', status: 429, code: 'rate_limit_exceeded' })
        expect((guasto as Error).message).toContain('Please try again in 11.054s')
        expect((guasto as { attesaMs?: unknown }).attesaMs).toBe(11_054)
        expect(nativo.richieste).toHaveLength(0)
    })

    it('0156-CHIAVE-02: the first refusal wins, even after text; an `error` event with no declared wait carries no wait', async () => {
        const { openAiAdapter } = await import('@/lib/chat/providers/openAiCompatibleAdapter')
        fetchSpia.mockImplementationOnce((async () => flusso(
            'event: response.output_text.delta\ndata: {"type":"response.output_text.delta","delta":"Un fi"}\n\n',
            'event: error\ndata: {"type":"error","error":{"code":"server_is_overloaded","message":"busy"}}\n\n',
            LIMITE_CHIAVE,
        )) as never)
        const guasto = await openAiAdapter.streamComplete!(INGRESSO, { apiKey: 'sk-x' } as never, { onChunk: () => {} } as never).catch((e: unknown) => e)
        expect(guasto).toMatchObject({ provider: 'openai', code: 'server_is_overloaded', message: 'busy', status: 503 })
        expect((guasto as { attesaMs?: unknown }).attesaMs).toBeUndefined()
        fetchSpia.mockImplementationOnce((async () => flusso('event: error\ndata: {"type":"error","error":{"code":"insufficient_quota","message":"You exceeded your current quota."}}\n\n')) as never)
        await expect(openAiAdapter.streamComplete!(INGRESSO, { apiKey: 'sk-x' } as never, { onChunk: () => {} } as never))
            .rejects.toMatchObject({ provider: 'openai', code: 'insufficient_quota', status: 429 })
    })
})
