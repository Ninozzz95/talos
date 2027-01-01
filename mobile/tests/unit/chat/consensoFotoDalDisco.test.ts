// @vitest-environment jsdom
/**
 * Una foto esce solo se il disco lo permette adesso: l'altra pagina (app o barra) può aver messo «mai» dopo l'ultima lettura.
 * Controller e store delle impostazioni sono veri; il disco è uno per le due pagine, il fornitore è finto e nessuna rete parte.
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
            inputModalities: ['text', 'image'], outputModalities: ['text'], supportedParameters: ['tools'],
        }] }),
        complete: provider.complete,
    }),
}))
vi.mock('@/services/localEngine', () => ({ talosWarmLocalModel: vi.fn(async () => ({ opened: true, ms: 0 })) }))

import { createChatController, type ChatControllerDeps } from '@/stores/chatController'
import { createMemoryChatRepository } from '@/repositories/memoryChatRepository'
import type { TalosLocalVaultFile } from '@/repositories/chatRepository'
import { useSettingsStore, __resetSettingsStoreForTests, type SettingsStore } from '@/stores/settings'
import { useTalosMobileToasts } from '@/stores/toasts'
import { talosTestT } from '../../helpers/talosTestI18n'

const ORA = '2026-12-30T10:00:00.000Z'
const t = talosTestT('it')
const controllers: ReturnType<typeof createChatController>[] = []
beforeEach(() => {
    disco.voci.clear()
    disco.rotto = false
    provider.complete.mockReset().mockResolvedValue({ text: 'Vista.', model: 'calm-test', finishReason: 'stop' })
    __resetSettingsStoreForTests()
})
afterEach(() => controllers.splice(0).forEach((c) => c.dispose()))

function pagina(): SettingsStore {
    __resetSettingsStoreForTests()
    return useSettingsStore()
}

const FOTO = {
    id: 'foto', display_name: 'foto.png', media_type: 'image/png', size_bytes: 1024, private_uri: 'vault://foto', status: 'available',
    trust: 'untrusted', sha256: null, extracted_text: null, failure_code: null, metadata: {}, created_at: ORA, updated_at: ORA,
} as TalosLocalVaultFile

/** L'app dice «sempre», la barra lo legge e ha una foto pronta nella casella. */
async function barraConLaFoto() {
    const app = pagina()
    await app.setShell({ image_attachment_consent: 'allow' })
    const barra = pagina()
    const repository = createMemoryChatRepository()
    const { updated_at: _u, ...campi } = FOTO
    await repository.createVaultFile(campi)
    const ingest = vi.fn(async () => { throw new Error('copiata nel Vault') })
    const controller = createChatController({
        translate: t, chatRepository: repository,
        transport: { request: vi.fn(async () => { throw new Error('Rete vietata in questa prova') }) },
        hasKey: async () => true, getKey: async () => 'fake-key', getEndpoint: async () => null,
        filePicker: { pickFiles: async () => [{ name: 'altra.jpg', declaredMediaType: 'image/jpeg', sizeBytes: 3, readBytes: async () => new Uint8Array([1, 2, 3]) }] },
        vaultService: {
            ingest,
            createGrant: (id: string) => repository.createFileAuthorityGrant({
                id: 'permesso', vault_file_id: id, permissions: ['model.read'], label: id, created_at: ORA,
            }),
            revokeGrant: async () => undefined, resolveMessageParts: async () => [],
            readFilePreview: async () => null, readFileText: async () => null,
            listFiles: async () => [], listSummaries: async () => [], reconcilePending: async () => undefined,
        },
        settings: barra,
    } as unknown as ChatControllerDeps)
    controllers.push(controller)
    await controller.init()
    await controller.selectModel('openai:calm-test')
    expect(await controller.attachments.attachExisting(FOTO)).toBe(true)
    expect(barra.state.shell.image_attachment_consent).toBe('allow')
    const avvisi = () => useTalosMobileToasts().items.value.map((avviso) => avviso.message)
    return { app, barra, controller, ingest, avvisi }
}

it('«sempre» anche sul disco: la foto parte senza domande, la prova ha i denti', async () => {
    const { controller } = await barraConLaFoto()
    expect(await controller.send('Che cosa vedi?')).toBe(true)
    expect(provider.complete).toHaveBeenCalledTimes(1)
})

it('«mai» messo nell’altra pagina: la foto non parte e resta nella casella', async () => {
    const { app, controller, avvisi } = await barraConLaFoto()
    await app.setShell({ image_attachment_consent: 'deny' })
    expect(await controller.send('Che cosa vedi?')).toBe(false)
    expect(provider.complete).not.toHaveBeenCalled()
    expect(controller.attachments.items).toHaveLength(1)
    expect(avvisi()).toContain(t('chat.imageConsentDenied'))
})

it('un «solo questa volta» non vale più dopo un «mai»', async () => {
    const { app, barra, controller } = await barraConLaFoto()
    await app.setShell({ image_attachment_consent: 'ask' })
    await barra.rileggi()
    // La domanda dell'altra foto riceve il sì di questa bozza; la foto poi non si copia, e non serve.
    const scelta = controller.attachments.selectFiles()
    await vi.waitFor(() => expect(controller.imageConsentRequest.value).not.toBeNull())
    await controller.answerImageConsent('once')
    await scelta
    await app.setShell({ image_attachment_consent: 'deny' })
    expect(await controller.send('Che cosa vedi?')).toBe(false)
    expect(provider.complete).not.toHaveBeenCalled()
})

it('se il disco non si legge l’invio si ferma con un avviso, e la foto resta', async () => {
    const { controller, avvisi } = await barraConLaFoto()
    disco.rotto = true
    expect(await controller.send('Che cosa vedi?')).toBe(false)
    expect(provider.complete).not.toHaveBeenCalled()
    expect(controller.attachments.items).toHaveLength(1)
    expect(avvisi()).toContain(t('chat.imageConsentUnreadable'))
    disco.rotto = false
    expect(await controller.send('Che cosa vedi?')).toBe(true)
})

it('al contrario: senza foto un disco muto non ferma il testo', async () => {
    const { controller } = await barraConLaFoto()
    await controller.attachments.remove(controller.attachments.items[0]!.id)
    disco.rotto = true
    expect(await controller.send('Ciao')).toBe(true)
    expect(provider.complete).toHaveBeenCalledTimes(1)
})

it.each([
    ['«mai» sul disco', async (app: SettingsStore) => { await app.setShell({ image_attachment_consent: 'deny' }) }, 'chat.imageConsentDenied'],
    ['disco che non si legge', async () => { disco.rotto = true }, 'chat.imageConsentUnreadable'],
] as const)('allegando, %s: la foto non entra nemmeno nel Vault', async (_nome, prepara, avviso) => {
    const { app, controller, ingest } = await barraConLaFoto()
    await prepara(app)
    await controller.attachments.selectFiles()
    expect(ingest).not.toHaveBeenCalled()
    expect(controller.attachments.error.value).toBe(t(avviso))
})
