// @vitest-environment jsdom
/**
 * Un permesso tolto nell'app deve valere nella barra già aperta, e viceversa. Controller, cancello degli strumenti e store delle
 * impostazioni sono veri; il disco è uno per le due pagine, il fornitore è finto e nessuna rete parte.
 */
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

const disco = vi.hoisted(() => ({ voci: new Map<string, string>(), rotto: false }))
vi.mock('@capacitor/preferences', () => ({
    Preferences: {
        get: async ({ key }: { key: string }) => {
            if (disco.rotto) throw new Error('LETTURA_ROTTA')
            return { value: disco.voci.get(key) ?? null }
        },
        set: async ({ key, value }: { key: string; value: string }) => { disco.voci.set(key, value) },
    },
}))
const provider = vi.hoisted(() => ({ complete: vi.fn() }))
vi.mock('@/lib/chat/providerRegistry', async (importOriginal) => ({
    loadOpenAiCompatible: (await importOriginal<typeof import('@/lib/chat/providerRegistry')>()).loadOpenAiCompatible,
    providerAdapterFor: (id: string) => ({
        provider: id, requiresSecret: false, requiresEndpoint: false,
        listModels: async () => ({ provider: id, models: [{
            id: 'calm-test', provider: id, displayName: 'Calm test', chatCompatibility: 'supported',
            inputModalities: ['text'], outputModalities: ['text'], supportedParameters: ['tools'],
        }] }),
        complete: provider.complete,
    }),
}))
vi.mock('@/services/localEngine', () => ({ talosWarmLocalModel: vi.fn(async () => ({ opened: true, ms: 0 })) }))

import { createChatController, type ChatControllerDeps } from '@/stores/chatController'
import { createMemoryChatRepository } from '@/repositories/memoryChatRepository'
import { useSettingsStore, __resetSettingsStoreForTests, type SettingsStore } from '@/stores/settings'
import { talosTestT } from '../../helpers/talosTestI18n'

const controllers: ReturnType<typeof createChatController>[] = []
beforeEach(() => {
    disco.voci.clear()
    disco.rotto = false
    provider.complete.mockReset()
    __resetSettingsStoreForTests()
})
afterEach(() => controllers.splice(0).forEach((c) => c.dispose()))

function pagina(): SettingsStore {
    __resetSettingsStoreForTests()
    return useSettingsStore()
}

/** Il modello chiama `time_now`; `intanto` gira mentre il modello sta rispondendo, dall'altra pagina. */
async function chiediOra(prepara: (app: SettingsStore) => Promise<void>, intanto: (app: SettingsStore) => Promise<void>) {
    const app = pagina()
    await prepara(app)
    const barra = pagina()
    await barra.hydrate()
    const controller = createChatController({
        translate: talosTestT('it'), chatRepository: createMemoryChatRepository(),
        transport: { request: vi.fn(async () => { throw new Error('Rete vietata in questa prova') }) },
        hasKey: async () => true, getKey: async () => 'fake-key', getEndpoint: async () => null,
        settings: barra,
    } as unknown as ChatControllerDeps)
    controllers.push(controller)
    await controller.init()
    await controller.selectModel('openai:calm-test')
    provider.complete.mockImplementationOnce(async () => {
        await intanto(app)
        return { text: '', model: 'calm-test', finishReason: 'tool_calls', toolCalls: [{ id: 'ora-1', name: 'time_now', arguments: '{}' }] }
    }).mockResolvedValue({ text: 'Fatto.', model: 'calm-test', finishReason: 'stop' })
    await controller.send('Che ore sono adesso?')
    // Il giro dopo porta al modello l'esito dello strumento.
    return { controller, dopo: JSON.stringify(provider.complete.mock.calls[1]?.[0] ?? null) }
}
const ORA = String(new Date().getFullYear())

it('senza cambi lo strumento gira: la prova ha i denti', async () => {
    const { dopo } = await chiediOra((app) => app.setToolPermissions({ read: 'allow' }), async () => undefined)
    expect(dopo).toContain('ora-1')
    expect(dopo).toContain(ORA)
})

it('un «mai» messo nell’altra pagina durante la risposta ferma lo strumento', async () => {
    const { dopo } = await chiediOra(
        (app) => app.setToolPermissions({ read: 'allow' }),
        (app) => app.setToolPermissions({ read: 'deny' }),
    )
    expect(dopo).toContain('ora-1')
    expect(dopo).toContain('your policy denies read')
})

it('uno strumento spento nell’altra pagina non gira', async () => {
    const { dopo } = await chiediOra(
        (app) => app.setToolPermissions({ read: 'allow' }),
        (app) => app.setAgentToolEnabled('time_now', false),
    )
    expect(dopo).toContain('disabled')
})

it('un permesso permanente revocato nell’altra pagina torna una domanda', async () => {
    const { controller, dopo } = await chiediOra(
        (app) => app.grantToolAuthorization('time_now', ['read']),
        (app) => app.revokeToolAuthorization('time_now'),
    )
    expect(controller.pendingToolAuthorizations.value).toHaveLength(1)
    expect(dopo).toBe('null')
})

it('se il disco non si legge il permesso non si usa', async () => {
    const { dopo } = await chiediOra(
        (app) => app.setToolPermissions({ read: 'allow' }),
        async () => { disco.rotto = true },
    )
    expect(dopo).toContain('could not be read')
})
