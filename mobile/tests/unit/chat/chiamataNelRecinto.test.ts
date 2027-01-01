import { afterEach, describe, expect, it, vi } from 'vitest'
import { z } from 'zod'
import { ollamaAdapter } from '@/lib/chat/providers/ollamaAdapter'
import { openRouterAdapter } from '@/lib/chat/providers/openAiCompatibleAdapter'
import { talosFuoriDalRecinto } from '@/lib/chat/thinkStream'
import { defineTalosTool } from '@/lib/tools/registry'

/*
 * 28/12/2026 (giudice): i modelli piccoli chiudono spesso la chiamata in un blocco di codice. Se la risposta è SOLO quel
 * blocco, con dentro una sola chiamata a uno strumento offerto, si raccoglie; ogni altra cosa resta testo e non parte niente.
 * PAR-087 (29/12/2026): raccolta vuol dire tolta dallo schermo e segnalata, anche per Ollama; non parte nemmeno quella.
 */
const attrezzi = ['device_torch', 'library_list'].map((name) => defineTalosTool({
    name, title: name, description: name, action: 'read', input: z.object({}).passthrough(),
    async run() { return { ok: true, content: '' } },
}))
const UNA = '<tool_call>{"name":"device_torch","arguments":{"on":true}}</tool_call>'
const RECINTO = `\`\`\`xml\n${UNA}\n\`\`\``

const DA_RACCOGLIERE = {
    'con linguaggio': RECINTO,
    'senza linguaggio': `\`\`\`\n${UNA}\n\`\`\``,
    'con le tildi e gli a capo intorno': `\n~~~\n${UNA}\n~~~\n`,
    'dopo il ragionamento, che la cita': `<think>Scrivo ${RECINTO}</think>\n${RECINTO}`,
}
const DA_LASCIARE = {
    'testo prima': `Si scrive così:\n${RECINTO}`,
    'testo dopo': `${RECINTO}\nEcco come si scrive.`,
    'due blocchi': `${RECINTO}\n${RECINTO}`,
    'due chiamate dentro': `\`\`\`\n${UNA}\n${UNA}\n\`\`\``,
    'testo dentro': `\`\`\`\nesempio: ${UNA}\n\`\`\``,
    'uno strumento non offerto': RECINTO.replace('device_torch', 'cerca_nel_web'),
    'un blocco mai chiuso': `\`\`\`xml\n${UNA}`,
    'un blocco senza chiamata': '```json\n{"nome":"Anna"}\n```',
}

function flusso(righe: string[]): Response {
    const encoder = new TextEncoder()
    return new Response(new ReadableStream<Uint8Array>({
        start(c) { for (const riga of righe) c.enqueue(encoder.encode(riga)); c.close() },
    }), { status: 200 })
}
/** La risposta a pezzi di sette caratteri: il blocco non arriva mai intero. */
const pezzi = (testo: string) => testo.match(/[\s\S]{1,7}/g) ?? []
const richiesta = (provider: string) => ({
    model: {
        id: 'm', provider, displayName: 'M', chatCompatibility: 'supported',
        inputModalities: ['text'], outputModalities: ['text'], supportedParameters: ['tools'],
    },
    turns: [{ role: 'user', content: 'Accendi la torcia' }], effort: 'off', thinking: false, tools: attrezzi,
}) as never
const credenziale = { apiKey: 'chiave-finta', endpoint: 'http://127.0.0.1:11434' } as never

async function ollama(testo: string, inStreaming: boolean) {
    const message = { role: 'assistant', content: testo }
    if (!inStreaming) return ollamaAdapter.complete(richiesta('ollama'), credenziale, { request: async () => ({ status: 200, data: { model: 'm', done: true, message } }) } as never)
    vi.stubGlobal('fetch', vi.fn(async () => flusso([
        ...pezzi(testo).map((content) => `${JSON.stringify({ message: { content }, done: false })}\n`),
        `${JSON.stringify({ message: { content: '' }, done: true, done_reason: 'stop' })}\n`,
    ])))
    return ollamaAdapter.streamComplete!(richiesta('ollama'), credenziale, { onChunk: () => {} } as never)
}
async function compatibile(testo: string, inStreaming: boolean) {
    const data = { model: 'm', choices: [{ message: { content: testo }, finish_reason: 'stop' }] }
    if (!inStreaming) return openRouterAdapter.complete(richiesta('openrouter'), credenziale, { request: async () => ({ status: 200, data }) } as never)
    vi.stubGlobal('fetch', vi.fn(async () => flusso([
        ...pezzi(testo).map((content) => `data: ${JSON.stringify({ choices: [{ delta: { content } }] })}\n\n`), 'data: [DONE]\n\n',
    ])))
    return openRouterAdapter.streamComplete!(richiesta('openrouter'), credenziale, { onChunk: () => {} } as never)
}

afterEach(() => vi.unstubAllGlobals())

describe.each([['in streaming', true], ['bufferizzata', false]] as const)('la chiamata chiusa in un blocco di codice, %s', (_come, inStreaming) => {
    it.each(Object.entries(DA_RACCOGLIERE))('RECINTO-01 raccolta e non mostrata: %s', async (_nome, testo) => {
        const locale = await ollama(testo, inStreaming)
        expect(locale.toolCalls).toBeUndefined()
        expect(locale.chiamataNelTesto).toBe(true)
        expect(locale.text.trim()).toBe('')

        const rete = await compatibile(testo, inStreaming)
        expect(rete.chiamataNelTesto).toBe(true)
        expect(rete.text.trim()).toBe('')
    })

    it.each(Object.entries(DA_LASCIARE))('RECINTO-02 resta testo e non parte niente: %s', async (_nome, testo) => {
        const locale = await ollama(testo, inStreaming)
        expect(locale.toolCalls).toBeUndefined()
        expect(locale.chiamataNelTesto).toBeUndefined()
        expect(locale.text).toBe(testo)

        const rete = await compatibile(testo, inStreaming)
        expect(rete.chiamataNelTesto).toBeUndefined()
        expect(rete.text.trim()).toBe(testo.trim())
    })
})

it('RECINTO-03 una chiamata fuori dal blocco e una dentro: quella citata resta testo', async () => {
    const esito = await ollama(`${UNA.replace('device_torch', 'library_list')}\n${RECINTO}`, true)
    expect(esito.toolCalls).toBeUndefined()
    expect(esito.chiamataNelTesto).toBe(true)
    expect(esito.text).toContain(RECINTO)
})

it('RECINTO-04 un testo lungo di soli apici, spazi e a capo si decide subito', () => {
    const da = performance.now()
    for (const strano of ['`'.repeat(60_000), `\`\`\`${' \n'.repeat(30_000)}`, `\`\`\`\n${'<tool_call>'.repeat(5_000)}\n\`\`\``]) {
        expect(talosFuoriDalRecinto(strano, new Set(['device_torch']))).toBe(strano)
    }
    expect(performance.now() - da).toBeLessThan(1_500)
})
