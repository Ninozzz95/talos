import { afterEach, describe, expect, it, vi } from 'vitest'
import { z } from 'zod'
import { openRouterAdapter } from '@/lib/chat/providers/openAiCompatibleAdapter'
import { defineTalosTool } from '@/lib/tools/registry'

/**
 * PAR-087 (decisione 44) sulla strada IN STREAMING, telefono 0.1.51, giro 2 (controllore del 30/11/2026, rilievo MEDIO 2): le
 * prove del ramo coprivano solo `complete`; in streaming due mutanti restavano vivi, `scrittaComeTesto = false` e uno strumento
 * NON offerto che contava lo stesso. Partenza: la prova del controllore, portata nel ramo.
 * - PAR-087-STREAM-01: uno strumento offerto scritto nel testo si segnala e non diventa una chiamata;
 * - PAR-087-STREAM-02: solo il blocco, senza altro testo: è una risposta valida (si segnala), non un flusso malformato;
 * - PAR-087-STREAM-03, al contrario: uno strumento NON offerto non si segnala.
 */
const libraryTool = defineTalosTool({
    name: 'library_list', title: 'List the Library', description: 'List Library files.', action: 'read',
    input: z.object({}),
    async run() { return { ok: true, content: '' } },
})
const modello = {
    id: 'z-ai/glm-5.3-flash', provider: 'openrouter' as const, displayName: 'GLM 5.3 Flash',
    chatCompatibility: 'supported' as const, inputModalities: ['text'], outputModalities: ['text'],
    supportedParameters: ['tools'],
}
function streamResponse(chunks: string[]): Response {
    const encoder = new TextEncoder()
    return new Response(new ReadableStream<Uint8Array>({
        start(c) { for (const x of chunks) c.enqueue(encoder.encode(x)); c.close() },
    }), { status: 200 })
}
function sse(testo: string): string[] {
    return [`data: ${JSON.stringify({ choices: [{ delta: { content: testo } }] })}\n\n`, 'data: [DONE]\n\n']
}
const blocco = '<tool_call>NOME\n<arg_key>limit</arg_key>\n<arg_value>3</arg_value>\n</tool_call>'

async function inStreaming(testo: string) {
    vi.stubGlobal('fetch', vi.fn(async () => streamResponse(sse(testo))))
    return openRouterAdapter.streamComplete!({
        model: modello, turns: [{ role: 'user', content: 'Cosa ho?' }], tools: [libraryTool],
    } as never, { apiKey: 'chiave-finta', endpoint: null } as never, { onChunk: () => {} } as never)
}

afterEach(() => vi.unstubAllGlobals())

describe('a tool call written as text, while streaming, is flagged and never run (PAR-087)', () => {
    it('PAR-087-STREAM-01: an offered tool written in the text is flagged and does not become a call', async () => {
        const esito = await inStreaming(`Cerco.\n${blocco.replace('NOME', 'library_list')}`)
        expect(esito.toolCalls).toBeUndefined()
        expect(esito.chiamataNelTesto).toBe(true)
    })

    it('PAR-087-STREAM-02: the block alone is a flagged answer, not a malformed stream', async () => {
        const esito = await inStreaming(blocco.replace('NOME', 'library_list'))
        expect(esito.toolCalls).toBeUndefined()
        expect(esito.chiamataNelTesto).toBe(true)
    })

    it('PAR-087-STREAM-03, the reverse: a tool that was NOT offered is not flagged', async () => {
        const esito = await inStreaming(`Cerco.\n${blocco.replace('NOME', 'shell_exec')}`)
        expect(esito.toolCalls).toBeUndefined()
        expect(esito.chiamataNelTesto).toBeUndefined()
    })
})
