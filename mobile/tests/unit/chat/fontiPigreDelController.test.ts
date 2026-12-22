// @vitest-environment jsdom
// Giudice 0.1.54, secondo giro sul peso d'avvio: le sorgenti del dispositivo, delle notifiche e l'archivio del web
// non sono più importate in cima a `chatController.ts`, si caricano accanto al toolset (`await import`). Qui si prova
// che il percorso ASINCRONO arriva davvero: un invio con gli strumenti accesi chiama le tre fabbriche, e la ricerca
// sul web riceve la fonte configurata. Controller, store e toolset veri; finti solo il fornitore e le tre fabbriche.
import { afterEach, describe, expect, it, vi } from 'vitest'
import { reactive } from 'vue'
import { createChatController, type ChatControllerDeps } from '@/stores/chatController'
import { createMemoryChatRepository } from '@/repositories/memoryChatRepository'
import { talosTestT } from '../../helpers/talosTestI18n'
import { TALOS_EMPTY_TOOL_AUTHORIZATIONS } from '@/lib/tools/toolAuthorizations'

const spie = vi.hoisted(() => ({
    complete: vi.fn(),
    dispositivo: vi.fn(() => null),
    notifiche: vi.fn(() => null),
    archivio: vi.fn(),
}))
vi.mock('@/lib/chat/providerRegistry', () => ({
    providerAdapterFor: (id: string) => ({
        provider: id, requiresSecret: false, requiresEndpoint: false,
        listModels: async () => ({ provider: id, models: [{
            id: 'calm-test', provider: id, displayName: 'Calm test', chatCompatibility: 'supported', inputModalities: ['text'],
            outputModalities: ['text'], supportedParameters: ['tools'], contextLength: 16_384, maxOutputTokens: 1_024,
        }] }),
        complete: spie.complete,
    }),
}))
vi.mock('@/services/localEngine', () => ({ talosWarmLocalModel: vi.fn(async () => ({ opened: true, ms: 0 })) }))
vi.mock('@/lib/device/devicePlugin', () => ({ createTalosDeviceSources: spie.dispositivo }))
vi.mock('@/lib/device/notificationSources', () => ({ createTalosNotificationSources: spie.notifiche }))
vi.mock('@/lib/search/webSourceArchive', async (originale) => {
    const vero = await originale<typeof import('@/lib/search/webSourceArchive')>()
    spie.archivio.mockImplementation(vero.createTalosWebSourceArchive)
    return { ...vero, createTalosWebSourceArchive: spie.archivio }
})

const controllers: ReturnType<typeof createChatController>[] = []
afterEach(() => controllers.splice(0).forEach((c) => c.dispose()))

function setup(source: 'searxng' | null) {
    const state = reactive({
        composer_defaults: { model_profile_id: null, effort: 'off', thinking: false },
        model_lab: { schema_version: 1, manual_models: [], model_overrides: {}, provider_runtime: {}, probe_results: {} },
        tone: { preset: 'balanced' }, shell: { library_context_enabled: false, library_autosave_generated: false },
        search: { source, endpoint: source ? 'https://ricerca.invalid' : null }, tools: { read: 'allow', write: 'ask', outbound: 'deny' },
        agent_tools: { time_now: true, notes_find: true, web_search: true }, tool_authorizations: TALOS_EMPTY_TOOL_AUTHORIZATIONS,
        local_engine_probe: { consent: 'declined' },
    })
    const deps = {
        translate: talosTestT('en'), chatRepository: createMemoryChatRepository(),
        transport: { request: vi.fn(async () => { throw new Error('Rete vietata') }) },
        hasKey: async () => true, getKey: async () => 'fake-key', getEndpoint: async () => null,
        settings: {
            state, hydrate: async () => {},
            setComposerDefaults: vi.fn(async (patch) => Object.assign(state.composer_defaults, patch)),
            setShell: vi.fn(async (patch) => Object.assign(state.shell, patch)), effectiveToolPermissions: () => state.tools,
        },
    } as unknown as ChatControllerDeps
    const controller = createChatController(deps)
    controllers.push(controller)
    return controller
}

describe('PIGRE — le sorgenti degli strumenti arrivano dal percorso asincrono del toolset', () => {
    it('PIGRE-01 chatController non le importa più in cima: solo dentro `await import`', async () => {
        const { readFileSync } = await import('node:fs')
        const { resolve } = await import('node:path')
        const testo = readFileSync(resolve(__dirname, '../../../src/stores/chatController.ts'), 'utf8')
        for (const modulo of ['@/lib/device/devicePlugin', '@/lib/device/notificationSources', '@/lib/search/webSourceArchive']) {
            expect(testo).not.toMatch(new RegExp(`^import\\s+(?!type\\b)[^'"]*from\\s+'${modulo}'`, 'mu'))
            expect(testo).toContain(`import('${modulo}')`)
        }
    })

    it('PIGRE-02 un invio con gli strumenti accesi chiama le tre fabbriche e l’archivio riceve la fonte', async () => {
        spie.complete.mockReset().mockResolvedValue({ text: 'Fatto.', model: 'calm-test', finishReason: 'stop', usage: { prompt_tokens: 1, completion_tokens: 1 } })
        spie.dispositivo.mockClear(); spie.notifiche.mockClear(); spie.archivio.mockClear()
        const controller = setup('searxng')
        await controller.init()
        await controller.send('cerca il meteo di Messina')
        expect(spie.complete).toHaveBeenCalled()
        expect(spie.dispositivo).toHaveBeenCalled()
        expect(spie.notifiche).toHaveBeenCalled()
        expect(spie.archivio).toHaveBeenCalledWith(expect.objectContaining({ source: 'searxng' }))
    // 20 s, ambientale (revisione avversaria della riga 160): il primo `send` paga la trasformazione a freddo dei moduli caricati a
    // richiesta (toolset, webTools, nucleo) DENTRO la prova; misurato 1,3-1,6 s a macchina scarica sul limite di 5 s di vitest, e sotto
    // carico (un'altra build, la prima scansione dell'antivirus di un worktree nuovo) andava oltre. La logica provata è deterministica.
    }, 20_000)

    it('PIGRE-03 senza fonte di ricerca l’archivio non nasce, ma il dispositivo si chiede lo stesso', async () => {
        spie.complete.mockReset().mockResolvedValue({ text: 'Fatto.', model: 'calm-test', finishReason: 'stop', usage: { prompt_tokens: 1, completion_tokens: 1 } })
        spie.dispositivo.mockClear(); spie.archivio.mockClear()
        const controller = setup(null)
        await controller.init()
        await controller.send('che ore sono')
        expect(spie.dispositivo).toHaveBeenCalled()
        expect(spie.archivio).not.toHaveBeenCalled()
    })
})
