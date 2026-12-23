// @vitest-environment jsdom
/*
 * Giudice 20/12/2026: l'errore di un fornitore può essere un oggetto (`{"error":{"message":"…"}}`) o una stringa (`{"error":"…"}`,
 * come Ollama). Le due forme fanno la stessa strada: se il fornitore ripete la chiave nel testo, a schermo e sul disco non arriva.
 */
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { reactive } from 'vue'
import { createChatController, type ChatControllerDeps } from '@/stores/chatController'
import { createMemoryChatRepository } from '@/repositories/memoryChatRepository'
import { TALOS_EMPTY_TOOL_AUTHORIZATIONS } from '@/lib/tools/toolAuthorizations'
import { talosTestT } from '../../helpers/talosTestI18n'

const CHIAVE = 'chiave-finta-di-prova-1234567890'
const controllers: ReturnType<typeof createChatController>[] = []
beforeEach(() => { vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('Failed to fetch') })) })
afterEach(() => { controllers.splice(0).forEach((c) => c.dispose()); vi.unstubAllGlobals() })

it.each([
    ['oggetto', (testo: string) => ({ error: { message: testo } })],
    ['stringa', (testo: string) => ({ error: testo })],
] as const)('ERR-STR-01 errore come %s: il testo arriva, la chiave no', async (_nome, corpo) => {
    const request = vi.fn(async ({ url }: { url: string }) => url.endsWith('/models')
        ? { status: 200, data: { data: [{ id: 'deepseek-chat' }] } }
        : { status: 400, data: corpo(`modello rifiutato per la chiave ${CHIAVE}`) })
    const repository = createMemoryChatRepository()
    const state = reactive({
        composer_defaults: { model_profile_id: 'deepseek:deepseek-chat', effort: 'off', thinking: false },
        model_lab: { schema_version: 1, manual_models: [], model_overrides: {}, provider_runtime: {}, probe_results: {} },
        tone: { preset: 'balanced' }, shell: { library_context_enabled: false, library_autosave_generated: false },
        search: { source: null, endpoint: null }, tools: { read: 'allow', write: 'ask', outbound: 'deny' },
        agent_tools: {}, tool_authorizations: TALOS_EMPTY_TOOL_AUTHORIZATIONS, local_engine_probe: { consent: 'declined' },
    })
    const controller = createChatController({
        translate: talosTestT('it'), chatRepository: repository, transport: { request },
        hasKey: async (p: string) => p === 'deepseek', getKey: async (p: string) => p === 'deepseek' ? CHIAVE : null, getEndpoint: async () => null,
        settings: {
            state, hydrate: async () => {},
            setComposerDefaults: vi.fn(async (patch) => Object.assign(state.composer_defaults, patch)),
            setShell: vi.fn(async (patch) => Object.assign(state.shell, patch)), effectiveToolPermissions: () => state.tools,
        },
    } as unknown as ChatControllerDeps)
    controllers.push(controller)
    await controller.init()
    await controller.send('ciao')
    const righe = await repository.listMessages(controller.chat.activeSession.value!.id)
    expect(righe.filter((r) => r.state === 'failed').at(-1)?.content).toContain('modello rifiutato per la chiave [redacted]')
    expect(JSON.stringify([righe, controller.chat.state.lastError])).not.toContain(CHIAVE)
})
