import { describe, expect, it, vi } from 'vitest'
import { openAiAdapter, openRouterAdapter, chatgptAdapter } from '@/lib/chat/providers/openAiCompatibleAdapter'
import type { TalosMobileHttpTransport } from '@/lib/chat/httpTransport'

/*
 * Telefono 0.1.51.1 (giudice v3092): la chat del telefono che NON passa dal Codice chiama il fornitore da sola
 *   (`openAiCompatibleAdapter.ts`, `model: input.model.id`). Una chat salvata con un modello che OpenAI spegne l'11/12/2026
 *   (developers.openai.com/api/docs/deprecations, riletta il 02/12/2026) deve uscire col sostituto ufficiale, letto dalla
 *   STESSA tabella del nucleo (`harness-ui/src/modelli-ritirati.mjs`, riga 289): gpt-5 e o3 → gpt-6.2-sol; gpt-5-pro e o3-pro
 *   → gpt-6.2-sol in modo pro sul filo Responses (solo OpenAI); gpt-5-mini → gpt-6.1-terra; gpt-5-nano → gpt-6-luna.
 *   Nessuna chiave vera, nessuna rete: il trasporto è finto.
 */
function trasporto() {
    const request = vi.fn().mockResolvedValue({ status: 200, data: {
        id: 'resp_1', object: 'response', status: 'completed', model: 'x',
        output: [{ type: 'message', id: 'm', role: 'assistant', status: 'completed', content: [{ type: 'output_text', text: 'ok', annotations: [] }] }],
        choices: [{ message: { content: 'ok' }, finish_reason: 'stop' }],
        usage: { input_tokens: 1, output_tokens: 1 },
    } })
    return { request, transport: { request } as unknown as TalosMobileHttpTransport }
}

const modello = (id: string, provider: 'openai' | 'openrouter' | 'chatgpt') => ({
    id, provider, displayName: id, chatCompatibility: 'supported' as const,
    inputModalities: ['text'] as const, outputModalities: ['text'] as const, supportedParameters: [] as string[],
})

async function sulFilo(id: string, provider: 'openai' | 'openrouter' | 'chatgpt', effort: 'off' | 'high' = 'off') {
    const { request, transport } = trasporto()
    const adattatore = provider === 'openai' ? openAiAdapter : provider === 'openrouter' ? openRouterAdapter : chatgptAdapter
    await adattatore.complete({
        // @ts-expect-error forma minima del modello del catalogo
        model: modello(id, provider),
        turns: [{ role: 'user', content: 'Ciao.' }], effort, thinking: false,
    }, { apiKey: 'test-only-key' }, transport).catch(() => null)
    return request.mock.calls[0]?.[0]?.data as { model?: string, reasoning?: { effort?: string, mode?: string } } | undefined
}

describe('TEL-0151-CHAT-DEL-TELEFONO', () => {
    for (const [id, atteso, provider] of [
        ['gpt-5-mini', 'gpt-6.1-terra', 'openai'],
        ['gpt-5-nano', 'gpt-6-luna', 'openai'],
        ['gpt-5', 'gpt-6.2-sol', 'openai'],
        ['o3', 'gpt-6.2-sol', 'openai'],
        ['o3-2025-04-16', 'gpt-6.2-sol', 'openai'],
        ['ft:o3:acme::abc123', 'gpt-6.2-sol', 'openai'],
        ['openai/gpt-5-mini', 'openai/gpt-6.1-terra', 'openrouter'],
        ['openai/o3', 'openai/gpt-6.2-sol', 'openrouter'],
    ] as const) {
        it(`${provider}:${id} salvato esce come ${atteso}, senza modo pro`, async () => {
            const corpo = await sulFilo(id, provider)
            expect(corpo?.model).toBe(atteso)
            expect(corpo?.reasoning?.mode).toBeUndefined()
        })
    }

    for (const id of ['gpt-5-pro', 'gpt-5-pro-2025-10-06', 'o3-pro', 'o3-pro-2025-06-10']) {
        it(`openai:${id} salvato esce come gpt-6.2-sol in modo pro, lo sforzo chiesto resta`, async () => {
            const corpo = await sulFilo(id, 'openai', 'high')
            expect([corpo?.model, corpo?.reasoning?.mode, corpo?.reasoning?.effort]).toEqual(['gpt-6.2-sol', 'pro', 'high'])
        })
    }

    it('al contrario: OpenRouter non ha un modo pro, un modello vivo e il piano ChatGPT vanno come sono', async () => {
        const pro = await sulFilo('openai/o3-pro', 'openrouter')
        expect([pro?.model, pro?.reasoning?.mode]).toEqual(['openai/gpt-6.2-sol', undefined])
        for (const [id, provider] of [['gpt-6.1-terra', 'openai'], ['o3-mini', 'openai'], ['O3', 'openai'], ['gpt-5', 'openrouter'],
            ['openai/gpt-6.1-terra', 'openrouter'], ['gpt-5-mini', 'chatgpt']] as const) {
            expect((await sulFilo(id, provider))?.model, `${provider}:${id}`).toBe(id)
        }
    })
})
