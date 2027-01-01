import { afterEach, describe, expect, it, vi } from 'vitest'
import { z } from 'zod'
import { talosParseInlineToolCall, talosParseInlineToolCalls } from '@/lib/chat/inlineToolCall'
import { ollamaAdapter } from '@/lib/chat/providers/ollamaAdapter'
import { defineTalosTool } from '@/lib/tools/registry'
import type { TalosMobileCompletionInput } from '@/lib/chat/providerContracts'
import type { TalosMobileHttpTransport } from '@/lib/chat/httpTransport'

/**
 * ⛔⛔ Pilota sul Pad, giro 7 (19/12/2026, `talos-pilota-lfm24b` via Ollama), risposte vere in C:/T/apk-pilota/lavoro7:
 * r17 `<|tool_call_start|>[tool_details(names=["device_list_apps"])]<|tool_call_end|>`, r23
 * `<|tool_call_start|>[device_open_settings(action='theme_mode')]<|tool_call_end|>`, r24 e r29 uguali a r17 col nome
 * `device_open_settings`. Il blocco finiva a schermo, e quando Ollama aveva GIÀ fatto la chiamata compariva due volte.
 *
 * ⇒ (Ollama `model/parsers/lfm2.go:30-31` i due tag, `:384-390` le parentesi quadre, `:627-661` i letterali Python; vLLM
 * toglie il blocco dal testo quando la chiamata è estratta.) Il blocco non è mai testo a schermo; doppione mai.
 *
 * ⛔ PAR-087 (29/12/2026): il blocco non diventa più una chiamata. Si toglie, si segnala, e il ciclo chiede una volta di rifarla.
 */

const nomi = ['tool_details', 'device_open_settings', 'device_open_app'] as const
const attrezzi = nomi.map((name) => defineTalosTool({
    name,
    title: name,
    description: name,
    action: 'read',
    input: z.object({}).passthrough(),
    async run() {
        return { ok: true, content: '' }
    },
}))

function inputCon(): TalosMobileCompletionInput {
    return {
        model: {
            id: 'talos-pilota-lfm24b', provider: 'ollama', displayName: 'lfm', chatCompatibility: 'supported',
            inputModalities: ['text'], outputModalities: ['text'], supportedParameters: [],
        },
        turns: [{ role: 'user', content: 'apri la calcolatrice' }],
        effort: 'off',
        thinking: false,
        tools: attrezzi as never,
    }
}

function streamResponse(righe: unknown[]): Response {
    const encoder = new TextEncoder()
    return new Response(new ReadableStream<Uint8Array>({
        start(controller) {
            for (const riga of righe) controller.enqueue(encoder.encode(`${JSON.stringify(riga)}\n`))
            controller.close()
        },
    }), { status: 200 })
}

afterEach(() => { vi.unstubAllGlobals() })

describe('LFM-PARSER — la forma pythonic di LFM2', () => {
    it('LFM-01 r17: lista JSON dentro la chiamata', () => {
        expect(talosParseInlineToolCall('[tool_details(names=["device_list_apps"])]')).toEqual({
            name: 'tool_details', arguments: JSON.stringify({ names: ['device_list_apps'] }),
        })
    })

    it('LFM-02 r23: stringa fra apici singoli; numeri, booleani Python e None', () => {
        expect(talosParseInlineToolCall("[device_open_settings(action='theme_mode')]")).toEqual({
            name: 'device_open_settings', arguments: JSON.stringify({ action: 'theme_mode' }),
        })
        const r = talosParseInlineToolCall("[f(a=3, b=True, c=None, d='x, y', e=\"q\")]")
        expect(JSON.parse(r!.arguments)).toEqual({ a: 3, b: true, c: null, d: 'x, y', e: 'q' })
    })

    it('LFM-03 due chiamate nella stessa lista, e la forma JSON resta', () => {
        const due = talosParseInlineToolCalls("[device_open_app(package='Calcolatrice'), tool_details(names=['x'])]")
        expect(due.map((c) => c.name)).toEqual(['device_open_app', 'tool_details'])
        expect(JSON.parse(due[1]!.arguments)).toEqual({ names: ['x'] })
        expect(talosParseInlineToolCall('{"name":"device_open_app","arguments":{"package":"Orologio"}}')!.name).toBe('device_open_app')
    })

    it('LFM-04 ciò che non è una chiamata resta null', () => {
        expect(talosParseInlineToolCall('[non è una chiamata]')).toBeNull()
        expect(talosParseInlineToolCall("[f(a='aperta)]")).toBeNull()
        expect(talosParseInlineToolCalls('[1, 2, 3]')).toEqual([])
    })

    it('LFM-04b testo DOPO la lista: il blocco intero non è una chiamata e si scarta', () => {
        expect(talosParseInlineToolCalls('[f(a=1)] altro')).toEqual([])
        expect(talosParseInlineToolCall("[device_open_app(package='Calcolatrice')] e poi altro")).toBeNull()
        expect(talosParseInlineToolCalls('[f(a=1)]  ')).toEqual([{ name: 'f', arguments: JSON.stringify({ a: 1 }) }])
    })
})

describe('LFM-OLLAMA — il blocco nel testo non si mostra, non si esegue e si segnala', () => {
    it('LFM-05 streaming, r23: niente a schermo, nessuna chiamata, il segno', async () => {
        vi.stubGlobal('fetch', vi.fn(async () => streamResponse([
            { message: { content: '<|tool_call_start|>[device_open_settings(' }, done: false },
            { message: { content: "action='theme_mode')]<|tool_call_end|>" }, done: true, done_reason: 'stop' },
        ])))
        const visto: string[] = []
        const r = await ollamaAdapter.streamComplete!(inputCon(), { endpoint: 'http://127.0.0.1:11434' }, { onChunk: (t) => visto.push(t) })
        expect(visto.join('')).not.toContain('tool_call')
        expect(r.text).not.toContain('tool_call')
        expect(r.toolCalls).toBeUndefined()
        expect(r.chiamataNelTesto).toBe(true)
        expect(r.finishReason).toBe('stop')
    })

    it('LFM-06 streaming, r17: Ollama ha GIÀ la chiamata nel campo, il testo non la raddoppia', async () => {
        vi.stubGlobal('fetch', vi.fn(async () => streamResponse([
            { message: { content: '<|tool_call_start|>[tool_details(names=["device_list_apps"])]<|tool_call_end|>' }, done: false },
            { message: { content: '', tool_calls: [{ function: { name: 'tool_details', arguments: { names: ['device_list_apps'] } } }] }, done: true },
        ])))
        const visto: string[] = []
        const r = await ollamaAdapter.streamComplete!(inputCon(), { endpoint: 'http://127.0.0.1:11434' }, { onChunk: (t) => visto.push(t) })
        expect(visto.join('')).toBe('')
        expect(r.toolCalls).toHaveLength(1)
        expect(r.toolCalls![0]!.name).toBe('tool_details')
        expect(r.chiamataNelTesto).toBeUndefined()
    })

    it('LFM-07 uno strumento NON offerto non diventa chiamata, e non si mostra comunque', async () => {
        vi.stubGlobal('fetch', vi.fn(async () => streamResponse([
            { message: { content: 'Ecco. <|tool_call_start|>[rm_rf(path=\'/\')]<|tool_call_end|>' }, done: true },
        ])))
        const r = await ollamaAdapter.streamComplete!(inputCon(), { endpoint: 'http://127.0.0.1:11434' }, { onChunk: () => {} })
        expect(r.toolCalls).toBeUndefined()
        expect(r.chiamataNelTesto).toBeUndefined()
        expect(r.text).toBe('Ecco. ')
    })

    it('LFM-07b testo dopo la lista dentro i tag: il blocco si scarta, nessuna chiamata e niente a schermo', async () => {
        vi.stubGlobal('fetch', vi.fn(async () => streamResponse([
            { message: { content: "Ecco. <|tool_call_start|>[device_open_app(package='Calcolatrice')] altro<|tool_call_end|>" }, done: true },
        ])))
        const visto: string[] = []
        const r = await ollamaAdapter.streamComplete!(inputCon(), { endpoint: 'http://127.0.0.1:11434' }, { onChunk: (t) => visto.push(t) })
        expect(r.toolCalls).toBeUndefined()
        expect(r.text).toBe('Ecco. ')
        expect(visto.join('')).not.toContain('tool_call')
    })

    it('LFM-07c solo il blocco con testo dopo la lista: scartato, il turno resta vuoto e si dice malformato', async () => {
        vi.stubGlobal('fetch', vi.fn(async () => streamResponse([
            { message: { content: '<|tool_call_start|>[device_open_app(package=\'Calcolatrice\')] altro<|tool_call_end|>' }, done: true },
        ])))
        await expect(ollamaAdapter.streamComplete!(inputCon(), { endpoint: 'http://127.0.0.1:11434' }, { onChunk: () => {} }))
            .rejects.toThrow('TALOS_PROVIDER_RESPONSE_MALFORMED')
    })

    it('LFM-08 senza streaming: stesso trattamento', async () => {
        const request = vi.fn().mockResolvedValueOnce({
            status: 200,
            data: { model: 'lfm', done: true, message: { role: 'assistant', content: "<|tool_call_start|>[device_open_app(package='Calcolatrice')]<|tool_call_end|>" } },
        })
        const r = await ollamaAdapter.complete(inputCon(), { endpoint: 'http://127.0.0.1:11434' }, { request } as unknown as TalosMobileHttpTransport)
        expect(r.text).toBe('')
        expect(r.toolCalls).toBeUndefined()
        expect(r.chiamataNelTesto).toBe(true)
    })

    it('LFM-09 senza streaming, con la chiamata vera nel campo: il blocco è un doppione, nessun segno', async () => {
        const request = vi.fn().mockResolvedValueOnce({
            status: 200,
            data: { model: 'lfm', done: true, message: {
                role: 'assistant', content: "<|tool_call_start|>[device_open_app(package='Calcolatrice')]<|tool_call_end|>",
                tool_calls: [{ function: { name: 'device_open_app', arguments: { package: 'Calcolatrice' } } }],
            } },
        })
        const r = await ollamaAdapter.complete(inputCon(), { endpoint: 'http://127.0.0.1:11434' }, { request } as unknown as TalosMobileHttpTransport)
        expect(r.text).toBe('')
        expect(r.toolCalls).toHaveLength(1)
        expect(r.chiamataNelTesto).toBeUndefined()
    })
})
