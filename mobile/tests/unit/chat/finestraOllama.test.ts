// @vitest-environment jsdom
/*
 * Giudice 20/12/2026: la finestra VERA di Ollama sul telefono, letta col modulo del PC (`finestra-motori-esterni.mjs`).
 * Veri: controller, store, adattatore di Ollama e modulo del PC. Finto: il solo server, che fa come quello vero
 * (`ollama/server/routes.go:3319`, `llm/llama_server.go:285-350`): senza `truncate:false` taglia in silenzio, con quello rifiuta;
 * `/api/ps` dice la finestra solo dopo il caricamento del modello. Dal vivo con un Ollama vero: NON provato.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { reactive } from 'vue'
import { createChatController, type ChatControllerDeps } from '@/stores/chatController'
import { createMemoryChatRepository } from '@/repositories/memoryChatRepository'
import { TALOS_METADATA_COMPATTAZIONE } from '@/lib/chat/compattazioneChat'
import { TALOS_EMPTY_TOOL_AUTHORIZATIONS } from '@/lib/tools/toolAuthorizations'
import { talosTestT } from '../../helpers/talosTestI18n'

vi.mock('@/services/localEngine', () => ({ talosWarmLocalModel: vi.fn(async () => ({ opened: true, ms: 0 })) }))

type Corpo = { messages: { role: string, content: string }[], tools?: { function: { name: string, description: string } }[], truncate?: boolean, options?: unknown }
const eRiassunto = (c: Corpo) => /^(CONTEXT COMPACTION|Summarize the core points)/.test(c.messages.at(-1)?.content ?? '')
const peso = (c: Corpo) => Math.ceil(JSON.stringify([c.messages, c.tools ?? []]).length / 4)

/*
 * I due rifiuti veri, con `truncate:false`. Stato 400 e forma `{"error":"…"}`: `ollama/server/routes.go:843` e `:2656`. Coi numeri:
 * `llama.cpp/tools/server/server-context.cpp:4084` (400 da `server-common.cpp:131-133`), passato tale e quale da
 * `ollama/llm/llama_server.go:1853` e `:1981`. Senza numeri: `ollama/llm/llama_server.go:2709`, copiato alla lettera.
 */
const TESTO_DI_OLLAMA = 'the prompt is longer than the context length currently available to the model; shorten the prompt, adjust the context length in settings, or use a model with a longer context length'

const controllers: ReturnType<typeof createChatController>[] = []
beforeEach(() => { vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('Failed to fetch') })) })
afterEach(() => { controllers.splice(0).forEach((c) => c.dispose()); vi.unstubAllGlobals() })

async function avvia({ finestra, dichiara = true, senzaNumeri = false, lingua = 'en' as 'en' | 'it', attrezzi = true, risposta = 'parola '.repeat(300) }:
    { finestra: number, dichiara?: boolean, senzaNumeri?: boolean, lingua?: 'en' | 'it', attrezzi?: boolean, risposta?: string }) {
    const server = { finestra, caricato: false, tagli: 0, rifiuti: 0, chat: [] as Corpo[], ps: 0 }
    const request = vi.fn(async ({ url, data }: { url: string, data?: unknown }) => {
        if (url.endsWith('/api/tags')) return { status: 200, data: { models: [{ name: 'qwen3:4b', model: 'qwen3:4b' }] } }
        if (url.endsWith('/api/show')) return { status: 200, data: { parameters: '', model_info: { 'qwen3.context_length': 262_144 } } }
        if (url.endsWith('/api/ps')) {
            server.ps += 1
            return { status: 200, data: { models: server.caricato ? [{ name: 'qwen3:4b', ...(dichiara ? { context_length: server.finestra } : {}) }] : [] } }
        }
        if (!url.endsWith('/api/chat')) throw new Error('Rete vietata')
        const corpo = data as Corpo
        server.chat.push(corpo)
        server.caricato = true
        const token = peso(corpo)
        if (token > server.finestra) {
            if (corpo.truncate === false) {
                server.rifiuti += 1
                return { status: 400, data: { error: senzaNumeri ? TESTO_DI_OLLAMA : `request (${token} tokens) exceeds the available context size (${server.finestra} tokens), try increasing it` } }
            }
            server.tagli += 1
        }
        return { status: 200, data: { model: 'qwen3:4b', done: true, done_reason: 'stop', message: { role: 'assistant', content: eRiassunto(corpo) ? 'RIASSUNTO BREVE.' : risposta } } }
    })
    const repository = createMemoryChatRepository()
    const state = reactive({
        composer_defaults: { model_profile_id: 'ollama:qwen3:4b', effort: 'off', thinking: false },
        model_lab: { schema_version: 1, manual_models: [], model_overrides: {}, provider_runtime: {}, probe_results: {} },
        tone: { preset: 'balanced' }, shell: { library_context_enabled: false, library_autosave_generated: false },
        search: { source: null, endpoint: null }, tools: { read: 'allow', write: 'ask', outbound: 'deny' },
        agent_tools: attrezzi ? { time_now: true, notes_find: true, library_find: true, memory_find: true, document_create: true } : {},
        tool_authorizations: TALOS_EMPTY_TOOL_AUTHORIZATIONS, local_engine_probe: { consent: 'declined' },
    })
    const controller = createChatController({
        translate: talosTestT(lingua), chatRepository: repository, transport: { request },
        hasKey: async (p: string) => p === 'ollama', getKey: async () => null,
        getEndpoint: async (p: string) => p === 'ollama' ? 'http://192.168.1.9:11434' : null,
        settings: {
            state, hydrate: async () => {},
            setComposerDefaults: vi.fn(async (patch) => Object.assign(state.composer_defaults, patch)),
            setShell: vi.fn(async (patch) => Object.assign(state.shell, patch)), effectiveToolPermissions: () => state.tools,
        },
    } as unknown as ChatControllerDeps)
    controllers.push(controller)
    await controller.init()
    const righe = () => repository.listMessages(controller.chat.activeSession.value!.id)
    return {
        server, controller,
        manda: (testo: string) => controller.send(testo),
        fallite: async () => (await righe()).filter((r) => r.state === 'failed').map((r) => r.content),
        riassunti: async () => (await righe()).filter((r) => r.metadata?.[TALOS_METADATA_COMPATTAZIONE]).length,
    }
}

describe('la finestra vera di Ollama sul telefono', () => {
    it('OLL-01 a 4.096 la prima domanda corta riceve risposta con gli attrezzi in forma corta: mai un taglio muto', async () => {
        const c = await avvia({ finestra: 4_096 })
        await c.manda('ciao')
        expect(await c.fallite()).toEqual([])
        expect(c.server.tagli).toBe(0)
        expect(peso(c.server.chat.at(-1)!)).toBeLessThanOrEqual(4_096)
        // Dalla seconda domanda la finestra è nota: la richiesta parte già corta, nessun rifiuto in più.
        const rifiuti = c.server.rifiuti
        await c.manda('e poi?')
        expect(c.server.rifiuti).toBe(rifiuti)
        expect(c.server.tagli).toBe(0)
    })

    it('OLL-02 una chat che a 4.096 non entra: la frase coi numeri veri, e dice di aumentare la finestra in Ollama', async () => {
        for (const lingua of ['en', 'it'] as const) {
            const c = await avvia({ finestra: 4_096, lingua })
            await c.manda('parola '.repeat(3_000))
            const frase = (await c.fallite()).at(-1) ?? ''
            const numeri = [...frase.matchAll(/\d+/g)].map((m) => Number(m[0]))
            expect(numeri).toContain(4_096)
            expect(Math.max(...numeri)).toBeGreaterThan(4_096)
            expect(frase).toContain('Ollama')
            expect(frase).not.toMatch(/exceeds the available|TALOS_|on this device|sul dispositivo/)
            expect(c.server.tagli).toBe(0)
        }
    })

    it('OLL-03 finestra piccola: il riassunto parte da solo, la chat continua, niente va perso in silenzio', async () => {
        const c = await avvia({ finestra: 8_192 })
        for (let i = 0; i < 14; i += 1) await c.manda(`domanda ${i}`)
        expect(await c.fallite()).toEqual([])
        expect(await c.riassunti()).toBeGreaterThan(0)
        expect(c.server.tagli).toBe(0)
    })

    it('OLL-06 il rifiuto di Ollama senza numeri: la finestra letta basta per la frase e per far partire il riassunto', async () => {
        const lunga = await avvia({ finestra: 4_096, senzaNumeri: true })
        await lunga.manda('parola '.repeat(3_000))
        const frase = (await lunga.fallite()).at(-1) ?? ''
        expect(frase).toContain('4096')
        expect(frase).not.toContain('currently available to the model')
        const c = await avvia({ finestra: 8_192, senzaNumeri: true })
        for (let i = 0; i < 14; i += 1) await c.manda(`domanda ${i}`)
        expect(await c.fallite()).toEqual([])
        expect(await c.riassunti()).toBeGreaterThan(0)
    })

    it('OLL-04 finestra non dichiarata: resta sconosciuta, nessun numero inventato, e il rifiuto è una frase chiara', async () => {
        const c = await avvia({ finestra: 4_096, dichiara: false })
        await c.manda('parola '.repeat(3_000))
        const frase = (await c.fallite()).at(-1) ?? ''
        expect(frase).toContain('Ollama')
        expect(frase).not.toMatch(/\d/)
        expect(c.server.tagli).toBe(0)
    })

    it('OLL-05 la finestra larga riceve il testo del PC intero, e num_ctx non si manda mai', async () => {
        const c = await avvia({ finestra: 32_768 })
        await c.manda('ciao')
        await c.manda('e poi?')
        const descrizione = (corpo: Corpo) => corpo.tools?.find((t) => t.function.name === 'library_find')?.function.description ?? ''
        expect(descrizione(c.server.chat.at(-1)!)).toBe(descrizione(c.server.chat[0]!))
        expect(descrizione(c.server.chat[0]!).length).toBeGreaterThan(200)
        expect(c.server.ps).toBeGreaterThan(0)
        expect(JSON.stringify(c.server.chat)).not.toContain('num_ctx')
        expect(c.server.chat.every((corpo) => corpo.truncate === false && corpo.options === undefined)).toBe(true)
    })
})
