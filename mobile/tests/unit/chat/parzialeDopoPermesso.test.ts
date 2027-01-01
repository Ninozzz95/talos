// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { reactive } from 'vue'
import { createChatController, type ChatControllerDeps } from '@/stores/chatController'
import { createSqliteChatRepository } from '@/repositories/sqliteChatRepository'
import { TALOS_CHAT_DATABASE_UPGRADES } from '@/persistence/chatDatabaseSchema'
import { TALOS_PARZIALE_OGNI_MS } from '@/lib/chat/parzialeDelGiro'
import { TALOS_EMPTY_TOOL_AUTHORIZATIONS } from '@/lib/tools/toolAuthorizations'
import { createSqlJsConnection } from '../repositories/sqlJsConnection'
import { talosTestT } from '../../helpers/talosTestI18n'

/**
 * Riga 319: l'app chiusa mentre la risposta continua dopo un permesso. Controller, ciclo degli attrezzi, coordinatore dei permessi e
 * SQLite sono veri (hydrate -> onReady -> complete); solo il fornitore è finto. Riaprire = un controller nuovo sullo stesso archivio.
 */
const provider = vi.hoisted(() => ({ complete: vi.fn() }))
vi.mock('@/lib/chat/providerRegistry', () => ({
    providerAdapterFor: (id: string) => ({
        provider: id, requiresSecret: false, requiresEndpoint: false,
        listModels: async () => ({ provider: id, models: [{
            id: 'calm-test', provider: id, displayName: 'Calm test',
            chatCompatibility: 'supported', inputModalities: ['text'],
            outputModalities: ['text'], supportedParameters: ['tools'],
        }] }),
        complete: provider.complete,
        streamComplete: provider.complete,
    }),
}))
vi.mock('@/services/localEngine', () => ({ talosWarmLocalModel: vi.fn(async () => ({ opened: true, ms: 0 })) }))

const controllers: ReturnType<typeof createChatController>[] = []
const fine = { text: 'Ho salvato la nota della spesa.', model: 'calm-test', finishReason: 'stop' }

async function archivio() {
    const connection = await createSqlJsConnection()
    for (const upgrade of TALOS_CHAT_DATABASE_UPGRADES) for (const statement of upgrade.statements) await connection.execute(statement)
    return {
        conta: async (da: string) => (await connection.query(`SELECT 1 FROM ${da}`)).length,
        deposito: () => createSqliteChatRepository({ platform: 'web', connect: async () => connection, persist: async () => undefined, close: async () => undefined }),
    }
}

async function apri(repository: ReturnType<typeof createSqliteChatRepository>) {
    const state = reactive({
        composer_defaults: { model_profile_id: null, effort: 'off', thinking: false },
        model_lab: { schema_version: 1, manual_models: [], model_overrides: {}, provider_runtime: {}, probe_results: {} },
        tone: { preset: 'balanced' },
        shell: { library_context_enabled: false, library_autosave_generated: false },
        search: { source: null, endpoint: null },
        tools: { read: 'allow', write: 'ask', outbound: 'deny' },
        agent_tools: { notes_create: true },
        tool_authorizations: TALOS_EMPTY_TOOL_AUTHORIZATIONS,
        local_engine_probe: { consent: 'declined' },
    })
    const controller = createChatController({
        translate: talosTestT('it'), chatRepository: repository,
        transport: { request: vi.fn(async () => { throw new Error('Rete vietata in questa prova') }) },
        hasKey: async () => true, getKey: async () => 'fake-key', getEndpoint: async () => null,
        settings: {
            state, hydrate: async () => {},
            setComposerDefaults: vi.fn(async (patch) => Object.assign(state.composer_defaults, patch)),
            setShell: vi.fn(async (patch) => Object.assign(state.shell, patch)),
            effectiveToolPermissions: () => state.tools,
        },
    } as unknown as ChatControllerDeps)
    controllers.push(controller)
    await controller.init()
    return controller
}

beforeEach(() => { vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'], shouldAdvanceTime: true }); provider.complete.mockReset() })
afterEach(() => { controllers.splice(0).forEach((c) => c.dispose()); vi.useRealTimers() })

describe('app chiusa mentre la risposta continua dopo un permesso', () => {
    it.each([
        ['testo a metà', (stream: { onChunk(t: string): void }) => stream.onChunk('Ho salvato')],
        ['solo ragionamento', (stream: { onReasoning?(t: string): void }) => stream.onReasoning?.('Penso alla spesa')],
    ])('PARZ-30 %s: al riavvio un giro solo, risposta completa, attrezzo eseguito una volta', async (_nome, arriva) => {
        const banco = await archivio()
        const parziale = () => banco.conta("talos_chat_state WHERE key LIKE 'partial_reply:%'")
        const prima = await apri(banco.deposito())
        provider.complete
            .mockResolvedValueOnce({ text: '', model: 'calm-test', finishReason: 'tool_calls', toolCalls: [{
                id: 'nota-1', name: 'notes_create', arguments: JSON.stringify({ title: 'Spesa', content: 'Latte e pane' }),
            }] })
            .mockImplementationOnce((_richiesta, _chiave, flusso) => {
                arriva(flusso)
                return new Promise(() => undefined)
            })
        await prima.send('Scrivi una nota con la spesa')
        expect(prima.pendingToolAuthorizations.value).toHaveLength(1)
        const sessione = prima.chat.activeSession.value!.id
        void prima.decideToolAuthorization(prima.pendingToolAuthorizations.value[0]!.request_id, 'allow_once')
        await vi.waitFor(() => expect(provider.complete).toHaveBeenCalledTimes(2), 5_000)
        expect(await banco.conta('talos_notes')).toBe(1)
        await vi.advanceTimersByTimeAsync(TALOS_PARZIALE_OGNI_MS)
        await vi.waitFor(async () => expect(await parziale()).toBe(1), 5_000)
        await vi.advanceTimersByTimeAsync(0)
        vi.clearAllTimers() // Android chiude l'app

        provider.complete.mockReset().mockResolvedValue(fine)
        const disco = banco.deposito()
        const dopo = await apri(disco)
        await vi.waitFor(async () => expect((await disco.listMessages(sessione)).at(-1)!.content).toContain(fine.text), 5_000)
        await vi.waitFor(() => expect(dopo.pendingToolAuthorizations.value).toEqual([]), 5_000)
        const righe = await disco.listMessages(sessione)
        expect(righe.map((m) => m.role)).toEqual(['user', 'assistant', 'assistant'])
        expect(righe.some((m) => m.metadata.interrupted === true)).toBe(false)
        expect(provider.complete).toHaveBeenCalledTimes(1)
        expect(await banco.conta('talos_notes')).toBe(1)
        expect(await parziale()).toBe(0)

        // Il lavoro in sospeso è chiuso: un altro avvio non chiama il modello.
        await apri(banco.deposito())
        await vi.advanceTimersByTimeAsync(100)
        expect(provider.complete).toHaveBeenCalledTimes(1)
        expect(await disco.listMessages(sessione)).toHaveLength(3)
    }, 30_000)
})
