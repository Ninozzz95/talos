// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { reactive } from 'vue'
import { createChatController, type ChatControllerDeps } from '@/stores/chatController'
import { createSqliteChatRepository } from '@/repositories/sqliteChatRepository'
import { TALOS_CHAT_DATABASE_UPGRADES } from '@/persistence/chatDatabaseSchema'
import { talosPlanFor } from '@/lib/tools/planStore'
import { applyTalosToolAuthorizationGrant, TALOS_EMPTY_TOOL_AUTHORIZATIONS } from '@/lib/tools/toolAuthorizations'
import type { TalosToolAction } from '@/lib/tools/permissionTypes'
import { __resetToastsForTests } from '@/stores/toasts'
import { createSqlJsConnection } from '../repositories/sqlJsConnection'
import { talosTestT } from '../../helpers/talosTestI18n'

/**
 * «Consenti» vale per tutta la risposta: nasce un piano per lo strumento, senza guardare gli argomenti. Un passo delicato
 * (un'eliminazione) chiede lo stesso. Controller, ciclo, piano, permessi e SQLite sono veri; finto è solo il fornitore.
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
const neutra = { text: 'Ecco.', model: 'calm-test', finishReason: 'stop' }
const azione = (id: string, name: string, target?: string, value?: string) => ({
    text: '', model: 'calm-test', finishReason: 'tool_calls',
    toolCalls: [{ id, name: 'talos_action', arguments: JSON.stringify({ op: 'run', name, target, ...(value ? { value } : {}) }) }],
})

async function apri() {
    const nuda = await createSqlJsConnection()
    for (const upgrade of TALOS_CHAT_DATABASE_UPGRADES) for (const statement of upgrade.statements) await nuda.execute(statement)
    const deposito = createSqliteChatRepository({ platform: 'web', connect: async () => nuda, persist: async () => undefined, close: async () => undefined })
    const state = reactive({
        composer_defaults: { model_profile_id: null, effort: 'off', thinking: false },
        model_lab: { schema_version: 1, manual_models: [], model_overrides: {}, provider_runtime: {}, probe_results: {} },
        tone: { preset: 'balanced' },
        shell: { library_context_enabled: false, library_autosave_generated: false },
        search: { source: null, endpoint: null },
        tools: { read: 'allow', write: 'ask', outbound: 'deny' },
        agent_tools: { talos_action: true },
        tool_authorizations: TALOS_EMPTY_TOOL_AUTHORIZATIONS,
        local_engine_probe: { consent: 'declined' },
    })
    const controller = createChatController({
        translate: talosTestT('it'), chatRepository: deposito,
        transport: { request: vi.fn(async () => { throw new Error('Rete vietata in questa prova') }) },
        hasKey: async () => true, getKey: async () => 'fake-key', getEndpoint: async () => null,
        settings: {
            state, hydrate: async () => {},
            setComposerDefaults: vi.fn(async (patch) => Object.assign(state.composer_defaults, patch)),
            setShell: vi.fn(async (patch) => Object.assign(state.shell, patch)),
            grantToolAuthorization: async (tool: string, azioni: readonly TalosToolAction[]) => {
                const ora = state.tool_authorizations
                state.tool_authorizations = applyTalosToolAuthorizationGrant(ora, tool, azioni, ora.revision, new Date().toISOString())
            },
            effectiveToolPermissions: () => state.tools,
        },
    } as unknown as ChatControllerDeps)
    controllers.push(controller)
    const [uno, due] = ['chat-spesa', 'chat-viaggio']
    const comune = { active_model_profile_id: null, created_at: '2026-12-30T12:00:00.000Z' }
    for (const [id, title] of [[uno, 'Spesa'], [due, 'Viaggio']] as const) {
        await deposito.createSession({ id, title, ...comune })
        await deposito.appendMessage({ id: `${id}-m`, session_id: id, role: 'user', content: 'Ciao', state: 'persisted',created_at: comune.created_at })
    }
    await controller.init()
    await controller.newSession()
    const titolo = async (id: string) => (await deposito.listSessions()).find((riga) => riga.id === id)?.title ?? null
    return { controller, uno, due, titolo }
}

const fino = (controllo: () => unknown) => vi.waitFor(controllo, { timeout: 5_000, interval: 10 })

describe('un passo delicato non sta in nessun «Consenti» dato prima', () => {
    beforeEach(() => {
        vi.useFakeTimers({ shouldAdvanceTime: true })
        provider.complete.mockReset()
        __resetToastsForTests()
    })
    afterEach(() => {
        controllers.splice(0).forEach((controller) => controller.dispose())
        vi.useRealTimers()
    })

    it('una rinomina consentita copre la seconda rinomina, mai l’eliminazione', async () => {
        const { controller, uno, due, titolo } = await apri()
        const pianoAlTerzoGiro: unknown[] = []
        // Prima l'elenco, da cui il modello prende gli id: porta titoli di altre chat, e il piano nasce sapendolo. Senza l'elenco
        // sarebbe la prima rinomina a portarli, e il piano cadrebbe da solo (`chain-contaminated`).
        provider.complete
            .mockResolvedValueOnce(azione('a0', 'chat.list'))
            .mockResolvedValueOnce(azione('a1', 'chat.rename', uno, 'Spesa grande'))
            .mockResolvedValueOnce(azione('a2', 'chat.rename', due, 'Viaggio lungo'))
            .mockImplementationOnce(async () => {
                pianoAlTerzoGiro.push(talosPlanFor(controller.chat.activeSession.value!.id)?.state)
                return azione('a3', 'chat.delete', due)
            })
            .mockResolvedValue(neutra)
        await controller.send('Rinomina le due chat e poi elimina la seconda')
        const domanda = controller.pendingToolAuthorizations.value[0]!.request_id
        void controller.decideToolAuthorization(domanda, 'allow_turn')
        const nuova = () => controller.pendingToolAuthorizations.value.some((riga) => riga.request_id !== domanda)
        await fino(() => expect(nuova() || provider.complete.mock.calls.length > 4).toBe(true))
        // il piano era davvero in vigore: la seconda rinomina è passata senza un'altra domanda, e prima dell'eliminazione c'era
        expect(pianoAlTerzoGiro).toEqual(['approved'])
        expect(await titolo(uno)).toBe('Spesa grande')
        expect(await titolo(due), 'eliminata senza chiedere').toBe('Viaggio lungo')
        expect(nuova()).toBe(true)
        expect(controller.pendingToolAuthorizations.value[0]).toMatchObject({ tool: 'talos_action', allow_persistent: false, passo_delicato: true })
    })

    it('il sì a un’eliminazione vale solo per quella: la seconda si richiede', async () => {
        const { controller, uno, due, titolo } = await apri()
        const pianoDopoIlSi: unknown[] = []
        provider.complete
            .mockResolvedValueOnce(azione('a0', 'chat.list'))
            .mockResolvedValueOnce(azione('a1', 'chat.delete', uno))
            .mockImplementationOnce(async () => {
                pianoDopoIlSi.push(talosPlanFor(controller.chat.activeSession.value!.id))
                return azione('a2', 'chat.delete', due)
            })
            .mockResolvedValue(neutra)
        await controller.send('Elimina le due chat')
        const domanda = controller.pendingToolAuthorizations.value[0]!.request_id
        void controller.decideToolAuthorization(domanda, 'allow_turn')
        const nuova = () => controller.pendingToolAuthorizations.value.some((riga) => riga.request_id !== domanda)
        await fino(() => expect(nuova() || provider.complete.mock.calls.length > 3).toBe(true))
        expect(await titolo(uno)).toBeNull()
        expect(await titolo(due), 'eliminata senza chiedere').toBe('Viaggio')
        expect(nuova()).toBe(true)
        // e da un'eliminazione consentita non nasce nessun piano che copra il resto
        expect(pianoDopoIlSi).toEqual([null])
    })
})
