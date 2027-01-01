// @vitest-environment jsdom
/**
 * Una foto passa da un cancello solo, qualunque strada prenda: la barra (componente montato), «Rinvia», «Riprova», «Riprendi» e la
 * storia della chat rimandata col messaggio dopo. Controller e impostazioni sono veri, il disco è uno, il fornitore è finto.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'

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
const aperto = vi.hoisted(() => ({ controller: null as unknown }))
/** Gli allegati dei messaggi che il disco non rende più. */
const illeggibili = { rotto: false }
vi.mock('@/stores/chatController', async (importOriginal) => ({
    ...await importOriginal<typeof import('@/stores/chatController')>(),
    useChatController: () => aperto.controller,
}))

import { createChatController, type ChatControllerDeps } from '@/stores/chatController'
import { createMemoryChatRepository } from '@/repositories/memoryChatRepository'
import { createTalosEphemeralRoutingRepository } from '@/repositories/ephemeralRoutingRepository'
import { talosIsEphemeralSessionId } from '@/lib/chat/ephemeralSession'
import type { TalosChatRepository, TalosLocalVaultFile } from '@/repositories/chatRepository'
import { useSettingsStore, __resetSettingsStoreForTests, type SettingsStore } from '@/stores/settings'
import { useTalosMobileToasts } from '@/stores/toasts'
import { talosTestT } from '../../helpers/talosTestI18n'

const ORA = '2026-12-30T10:00:00.000Z'
const t = talosTestT('it')
const smonta: (() => void)[] = []
beforeEach(() => {
    disco.voci.clear()
    disco.rotto = illeggibili.rotto = false
    indirizzi.clear()
    provider.complete.mockReset().mockResolvedValue({ text: 'Vista.', model: 'calm-test', finishReason: 'stop' })
    __resetSettingsStoreForTests()
})
afterEach(() => {
    smonta.splice(0).forEach((via) => via())
    document.body.innerHTML = ''
})

function pagina(): SettingsStore {
    __resetSettingsStoreForTests()
    return useSettingsStore()
}
const foto = (id: string) => ({
    id, display_name: `${id}.png`, media_type: 'image/png', size_bytes: 1024, private_uri: `vault://${id}`, status: 'available',
    trust: 'untrusted', sha256: null, extracted_text: null, failure_code: null, metadata: {}, created_at: ORA, updated_at: ORA,
} as TalosLocalVaultFile)

/** Come nell'app: le chat temporanee stanno in un archivio a parte, e l'elenco delle chat non le mostra. */
const conLeTemporanee = (): TalosChatRepository => createTalosEphemeralRoutingRepository({
    durable: createMemoryChatRepository(), ephemeral: createMemoryChatRepository(), isEphemeral: talosIsEphemeralSessionId,
})

/** L'app e questa pagina dicono «sempre»; una foto è pronta nella casella. */
async function paginaConLaFoto(repository: TalosChatRepository = createMemoryChatRepository()) {
    const app = pagina()
    await app.setShell({ image_attachment_consent: 'allow' })
    const qui = pagina()
    for (const id of ['foto', 'altra', 'terza']) {
        const { updated_at: _u, ...campi } = foto(id)
        await repository.createVaultFile(campi)
    }
    const controller = await apri(repository, qui)
    await controller.selectModel('openai:calm-test')
    expect(await controller.attachments.attachExisting(foto('foto'))).toBe(true)
    return { app, qui, controller, repository }
}
type Pagina = Awaited<ReturnType<typeof paginaConLaFoto>>

let permessi = 0
/** Gli indirizzi scritti dalla persona, per fornitore. */
const indirizzi = new Map<string, string>()
async function apri(repository: TalosChatRepository, qui: SettingsStore) {
    const controller = createChatController({
        translate: t, chatRepository: repository,
        transport: { request: vi.fn(async () => { throw new Error('Rete vietata in questa prova') }) },
        hasKey: async () => true, getKey: async () => 'fake-key',
        getEndpoint: async (chi: string) => indirizzi.get(chi) ?? null,
        setEndpoint: async (chi: string, indirizzo: string) => { indirizzi.set(chi, indirizzo) },
        filePicker: { pickFiles: async () => [] },
        vaultService: {
            ingest: async () => { throw new Error('non serve') },
            createGrant: (id: string) => repository.createFileAuthorityGrant({
                id: `permesso-${permessi += 1}`, vault_file_id: id, permissions: ['model.read'], label: id, created_at: ORA,
            }),
            revokeGrant: async () => undefined,
            resolveMessageParts: async (messageId: string) => {
                const legami = await repository.listMessageAttachments(messageId)
                if (legami.length && illeggibili.rotto) throw new Error('TALOS_ATTACHMENT_FILE_UNAVAILABLE')
                return legami.map((legame) => ({
                    type: 'image', attachmentId: legame.id, name: legame.vault_file_id, mediaType: 'image/png', dataBase64: 'QUFB', base64: 'QUFB',
                }))
            },
            // Come nell'app: il codice di un allegato non è un file della Libreria.
            readFilePreview: async (id: string) => await repository.getVaultFile(id)
                ? { bytes: new Uint8Array([65, 65, 65]), mediaType: 'image/png' } : null,
            readFileText: async () => null,
            listFiles: async () => [], listSummaries: async () => [], reconcilePending: async () => undefined,
        },
        settings: qui,
    } as unknown as ChatControllerDeps)
    smonta.push(() => controller.dispose())
    await controller.init()
    return controller
}
/** L'app chiusa e riaperta: stesso disco, stessa chat, pagina nuova. */
async function riavvia(p: Pagina, modello = 'openai:calm-test'): Promise<Pagina> {
    p.controller.dispose()
    const qui = pagina()
    await qui.hydrate()
    const controller = await apri(p.repository, qui)
    await controller.selectModel(modello)
    return { ...p, qui, controller }
}

const avvisi = () => useTalosMobileToasts().items.value.map((avviso) => avviso.message)
/** Quante immagini ha ricevuto il fornitore, in tutto. */
const fotoUscite = () => (JSON.stringify(provider.complete.mock.calls).match(/"type":"image"/g) ?? []).length

async function barra({ controller }: Pagina): Promise<VueWrapper> {
    aperto.controller = controller
    const { default: TalosBarraRoot } = await import('@/components/barra/TalosBarraRoot.vue')
    const wrapper = mount(TalosBarraRoot, {
        attachTo: document.body,
        global: { config: { globalProperties: { $t: t, $i18n: { locale: 'it' } } as never } },
        props: { modo: { tipo: 'assistente', contesto: { nodi: 0, testo: '' } } as never },
    })
    smonta.push(() => wrapper.unmount())
    await flushPromises()
    return wrapper
}
const campo = (vista: VueWrapper) => vista.find('[data-testid="talos-barra-campo"]')
async function mandaDallaBarra(vista: VueWrapper): Promise<void> {
    await campo(vista).setValue('Che cosa vedi?')
    await campo(vista).trigger('keydown', { key: 'Enter' })
}
/** Domanda e strada del fornitore si caricano al primo uso: col PC carico il secondo di serie non basta. */
const PRIMO_CARICO = { timeout: 15_000 }
const pulsante = (nome: string) => document.querySelector<HTMLElement>(`[data-testid="talos-image-consent-${nome}"]`)

describe('la barra montata', () => {
    it('al contrario: «sempre» anche sul disco, la foto parte senza domande', async () => {
        const p = await paginaConLaFoto()
        const vista = await barra(p)
        await mandaDallaBarra(vista)
        await vi.waitFor(() => expect(provider.complete).toHaveBeenCalledTimes(1), PRIMO_CARICO)
        expect(fotoUscite()).toBe(1)
        expect(p.controller.attachments.items).toHaveLength(0)
        expect((campo(vista).element as HTMLTextAreaElement).value).toBe('')
    })

    it.each([
        ['«mai» messo dall’app', async (app: SettingsStore) => { await app.setShell({ image_attachment_consent: 'deny' }) }, 'chat.imageConsentDenied'],
        ['un disco che non si legge', async () => { disco.rotto = true }, 'chat.imageConsentUnreadable'],
    ] as const)('%s: testo e foto restano, e si legge la frase dell’app', async (_nome, prepara, frase) => {
        const p = await paginaConLaFoto()
        const vista = await barra(p)
        await prepara(p.app)
        await mandaDallaBarra(vista)
        await vi.waitFor(() => expect(vista.find('[role="alert"]').text()).toBe(t(frase)))
        expect(provider.complete).not.toHaveBeenCalled()
        expect(p.controller.attachments.items).toHaveLength(1)
        expect((campo(vista).element as HTMLTextAreaElement).value).toBe('Che cosa vedi?')
        // Niente è partito: la carta della risposta non resta aperta ad aspettare.
        expect(vista.find('[data-testid="talos-barra-attesa"]').exists()).toBe(false)
    })

    it('«chiedi» apre la domanda dell’app; un sì vale una volta, la foto dopo la richiede', async () => {
        const p = await paginaConLaFoto()
        const vista = await barra(p)
        await p.app.setShell({ image_attachment_consent: 'ask' })
        await mandaDallaBarra(vista)
        await vi.waitFor(() => expect(pulsante('once')).not.toBeNull(), PRIMO_CARICO)
        expect(provider.complete).not.toHaveBeenCalled()
        pulsante('once')!.click()
        await vi.waitFor(() => expect(provider.complete).toHaveBeenCalledTimes(1), PRIMO_CARICO)
        expect(fotoUscite()).toBe(1)
        await vi.waitFor(() => expect(p.controller.chat.state.sending).toBe(false))
        await flushPromises()

        expect(await p.controller.attachments.attachExisting(foto('altra'))).toBe(true)
        await mandaDallaBarra(vista)
        await vi.waitFor(() => expect(pulsante('no')).not.toBeNull())
        pulsante('no')!.click()
        await vi.waitFor(() => expect(vista.find('[role="alert"]').text()).toBe(t('chat.imageConsentDenied')))
        expect(provider.complete).toHaveBeenCalledTimes(1)
        expect(p.controller.attachments.items).toHaveLength(1)
    })
})

describe('le strade che rimandano una foto già inviata', () => {
    const domanda = (p: Pagina) => p.controller.chat.messages.find((m) => m.role === 'user')!.id
    const risposta = (p: Pagina) => p.controller.chat.messages.filter((m) => m.role === 'assistant').at(-1)!.id
    const STRADE = [
        ['«Rinvia»', async (p: Pagina) => { await p.controller.resendMessage(domanda(p)) }],
        ['«Riprova»', async (p: Pagina) => { await p.controller.retryAssistantMessage(risposta(p)) }],
    ] as const
    async function giaInviata() {
        const p = await paginaConLaFoto()
        expect(await p.controller.send('Che cosa vedi?')).toBe(true)
        expect(fotoUscite()).toBe(1)
        provider.complete.mockClear()
        return p
    }

    it.each(STRADE)('%s con «mai» messo nell’altra pagina: non parte niente e si dice perché', async (_nome, manda) => {
        const p = await giaInviata()
        await p.app.setShell({ image_attachment_consent: 'deny' })
        await manda(p)
        expect(provider.complete).not.toHaveBeenCalled()
        expect(avvisi()).toContain(t('chat.imageConsentDenied'))
    })

    it.each(STRADE)('%s con «chiedi»: chiede, e il sì non vale per la foto che aspetta nella casella', async (_nome, manda) => {
        const p = await giaInviata()
        await p.app.setShell({ image_attachment_consent: 'ask' })
        expect(await p.controller.attachments.attachExisting(foto('altra'))).toBe(true)
        const partito = manda(p)
        await vi.waitFor(() => expect(p.controller.imageConsentRequest.value).not.toBeNull())
        expect(provider.complete).not.toHaveBeenCalled()
        await p.controller.answerImageConsent('once')
        await partito
        expect(provider.complete).toHaveBeenCalledTimes(1)

        const dopo = p.controller.send('E questa?')
        await vi.waitFor(() => expect(p.controller.imageConsentRequest.value).not.toBeNull())
        await p.controller.answerImageConsent('deny')
        expect(await dopo).toBe(false)
        expect(provider.complete).toHaveBeenCalledTimes(1)
    })

    it.each(STRADE)('al contrario: %s con «sempre» parte senza domande', async (_nome, manda) => {
        const p = await giaInviata()
        await manda(p)
        expect(provider.complete).toHaveBeenCalledTimes(1)
        expect(fotoUscite()).toBeGreaterThan(0)
    })

    it('«Riprendi» dopo un errore, con «mai»: la foto non riparte', async () => {
        const p = await paginaConLaFoto()
        provider.complete.mockRejectedValueOnce(new Error('caduta'))
        await p.controller.send('Che cosa vedi?')
        provider.complete.mockClear()
        await p.app.setShell({ image_attachment_consent: 'deny' })
        await p.controller.chat.resumeTurn('openai:calm-test')
        expect(fotoUscite()).toBe(0)
        expect(provider.complete).not.toHaveBeenCalled()
        await p.app.setShell({ image_attachment_consent: 'allow' })
        await p.controller.chat.resumeTurn('openai:calm-test')
        expect(fotoUscite()).toBe(1)
    })

    it('il messaggio dopo, solo testo, con «mai»: parte senza le foto vecchie; con «sempre» le porta', async () => {
        const p = await giaInviata()
        await p.controller.send('E il colore?')
        expect(fotoUscite()).toBe(1)
        provider.complete.mockClear()
        await p.app.setShell({ image_attachment_consent: 'deny' })
        expect(await p.controller.send('E la forma?')).toBe(true)
        expect(provider.complete).toHaveBeenCalledTimes(1)
        expect(fotoUscite()).toBe(0)
    })

    it('due tocchi mentre si legge la scelta: parte un messaggio solo', async () => {
        const p = await paginaConLaFoto()
        const esiti = await Promise.all([p.controller.send('Che cosa vedi?'), p.controller.send('Che cosa vedi?')])
        expect(esiti.filter(Boolean)).toHaveLength(1)
        expect(p.controller.chat.messages.filter((m) => m.role === 'user')).toHaveLength(1)
    })

    it('due tocchi con «chiedi»: una domanda sola, il secondo si ferma subito e il primo non resta appeso', async () => {
        const p = await paginaConLaFoto()
        await p.app.setShell({ image_attachment_consent: 'ask' })
        const primo = p.controller.send('Che cosa vedi?')
        await vi.waitFor(() => expect(p.controller.imageConsentRequest.value).not.toBeNull())
        const aperta = p.controller.imageConsentRequest.value
        expect(await Promise.race([
            p.controller.send('Che cosa vedi?'),
            new Promise((ok) => setTimeout(() => ok('chiede ancora'), 500)),
        ])).toBe(false)
        expect(p.controller.imageConsentRequest.value).toBe(aperta)
        // Nessuno ha ancora risposto: il secondo tocco non può far leggere un rifiuto.
        expect(p.controller.imageRefusal.value).toBeNull()
        await p.controller.answerImageConsent('once')
        expect(await primo).toBe(true)
        expect(provider.complete).toHaveBeenCalledTimes(1)
    })

    /** Gli allegati del messaggio non si leggono, una volta: una foto potrebbe esserci. */
    const allegatiRotti = (p: Pagina) => vi.spyOn(p.repository, 'listMessageAttachments').mockRejectedValueOnce(new Error('LETTURA_ROTTA'))

    it.each(STRADE)('%s con gli allegati che non si leggono e «mai»: vale come una foto, non parte e lo dice', async (_nome, manda) => {
        const p = await giaInviata()
        await p.app.setShell({ image_attachment_consent: 'deny' })
        allegatiRotti(p)
        await manda(p)
        expect(provider.complete).not.toHaveBeenCalled()
        expect(avvisi()).toContain(t('chat.imageConsentDenied'))
    })

    it('«Rinvia» con gli allegati che non si leggono: «chiedi» chiede, «sempre» rimanda il testo come prima', async () => {
        const p = await giaInviata()
        await p.app.setShell({ image_attachment_consent: 'ask' })
        allegatiRotti(p)
        const partito = p.controller.resendMessage(domanda(p))
        await vi.waitFor(() => expect(p.controller.imageConsentRequest.value).not.toBeNull())
        await p.controller.answerImageConsent('deny')
        await partito
        expect(provider.complete).not.toHaveBeenCalled()
        await p.app.setShell({ image_attachment_consent: 'allow' })
        allegatiRotti(p)
        await p.controller.resendMessage(domanda(p))
        expect(provider.complete).toHaveBeenCalledTimes(1)
    })

    it('«Riprendi» con gli allegati che non si leggono e «mai»: la foto non riparte', async () => {
        const p = await paginaConLaFoto()
        provider.complete.mockRejectedValueOnce(new Error('caduta'))
        await p.controller.send('Che cosa vedi?')
        provider.complete.mockClear()
        await p.app.setShell({ image_attachment_consent: 'deny' })
        allegatiRotti(p)
        await p.controller.chat.resumeTurn('openai:calm-test')
        expect(provider.complete).not.toHaveBeenCalled()
        expect(avvisi()).toContain(t('chat.imageConsentDenied'))
    })
})

/** La frase che il modello legge al posto di una foto. */
const FERMA = '[Image not sent: the user does not allow images to leave this device.]'
const ultimoGiro = () => JSON.stringify(provider.complete.mock.calls.at(-1))
/** Risponde alla domanda sulle foto appena si apre. */
async function risponde(p: Pagina, risposta: 'once' | 'deny') {
    await vi.waitFor(() => expect(p.controller.imageConsentRequest.value).not.toBeNull())
    await p.controller.answerImageConsent(risposta)
}

describe('con «chiedi» il sì vale per il fornitore a cui è stato detto', () => {
    /** La foto è partita verso openai con «solo questa volta». */
    async function colSiPerOpenai() {
        const p = await paginaConLaFoto()
        await p.app.setShell({ image_attachment_consent: 'ask' })
        const partito = p.controller.send('Che cosa vedi?')
        await risponde(p, 'once')
        expect(await partito).toBe(true)
        expect(fotoUscite()).toBe(1)
        provider.complete.mockClear()
        return p
    }

    it.each([['nella stessa pagina', false], ['dopo un riavvio', true]] as const)(
        '%s: un messaggio di testo a un altro fornitore parte senza la foto e senza domande; al primo la foto resta', async (_nome, riparte) => {
            const prima = await colSiPerOpenai()
            const p = riparte ? await riavvia(prima, 'anthropic:calm-test') : prima
            await p.controller.selectModel('anthropic:calm-test')
            expect(await p.controller.send('E il colore?')).toBe(true)
            expect(p.controller.imageConsentRequest.value).toBeNull()
            expect(provider.complete).toHaveBeenCalledTimes(1)
            expect(fotoUscite()).toBe(0)
            expect(ultimoGiro()).toContain(FERMA)

            await p.controller.selectModel('openai:calm-test')
            expect(await p.controller.send('E la forma?')).toBe(true)
            expect(p.controller.imageConsentRequest.value).toBeNull()
            expect(fotoUscite()).toBe(1)
        })

    it('al contrario: con «sempre» la foto va anche all’altro fornitore', async () => {
        const p = await colSiPerOpenai()
        await p.app.setShell({ image_attachment_consent: 'allow' })
        await p.controller.selectModel('anthropic:calm-test')
        expect(await p.controller.send('E il colore?')).toBe(true)
        expect(fotoUscite()).toBe(1)
    })

    it('un messaggio in coda verso un altro fornitore non porta la foto', async () => {
        const p = await colSiPerOpenai()
        let finisci!: () => void
        provider.complete.mockImplementationOnce(() => new Promise((ok) => {
            finisci = () => ok({ text: 'Vista.', model: 'calm-test', finishReason: 'stop' })
        }))
        const inCorso = p.controller.send('E il colore?')
        await vi.waitFor(() => expect(provider.complete).toHaveBeenCalledTimes(1), PRIMO_CARICO)
        await p.controller.chat.enqueue('E la forma?')
        await p.controller.selectModel('anthropic:calm-test')
        provider.complete.mockClear()
        finisci()
        await inCorso
        await vi.waitFor(() => expect(provider.complete).toHaveBeenCalledTimes(1), PRIMO_CARICO)
        expect(fotoUscite()).toBe(0)
    })

    it.each([['once', 1], ['deny', 0]] as const)(
        '«Riprendi» con un altro fornitore, risposta %s: il sì resta sul disco anche se la risposta non arriva', async (risposta, attese) => {
            const p = await paginaConLaFoto()
            await p.app.setShell({ image_attachment_consent: 'ask' })
            provider.complete.mockRejectedValue(new Error('caduta'))
            const partito = p.controller.send('Che cosa vedi?').catch(() => undefined)
            await risponde(p, 'once')
            await partito
            provider.complete.mockClear()
            const ripreso = p.controller.chat.resumeTurn('anthropic:calm-test').catch(() => undefined)
            await risponde(p, risposta)
            await ripreso
            expect(fotoUscite()).toBe(attese)

            const dopo = await riavvia(p, 'anthropic:calm-test')
            provider.complete.mockReset().mockResolvedValue({ text: 'Vista.', model: 'calm-test', finishReason: 'stop' })
            expect(await dopo.controller.send('E il colore?')).toBe(true)
            expect(dopo.controller.imageConsentRequest.value).toBeNull()
            expect(fotoUscite()).toBe(attese)
        })
})

describe('una risposta già in viaggio quando arriva il «mai»', () => {
    const chiama = (name: string, argomenti: unknown) => ({
        text: '', model: 'calm-test', finishReason: 'tool_calls',
        toolCalls: [{ id: `chiamata-${name}`, name, arguments: JSON.stringify(argomenti) }],
    })
    const RAPPORTO = { format: 'md', title: 'Rapporto', body: 'Contenuto.' }

    /** Il modello legge una foto della Libreria, poi chiede di creare un file: la scheda del permesso resta aperta. */
    async function conLaSchedaAperta() {
        const p = await paginaConLaFoto()
        await p.app.setShell({ library_access: 'allow' })
        await p.app.setToolPermissions({ read: 'allow' })
        await p.qui.rileggi?.()
        provider.complete
            .mockResolvedValueOnce(chiama('library_read', { id: 'foto' }))
            .mockResolvedValueOnce(chiama('document_create', RAPPORTO))
        await p.controller.newSession()
        await p.repository.updateVaultFile('foto', { metadata: { origin: 'uploaded', origin_session_id: p.controller.chat.activeSession.value!.id } })
        if (p.controller.attachments.items.length === 0) await p.controller.attachments.attachExisting(foto('foto'))
        const partito = p.controller.send('Che cosa vedi?').catch(() => undefined)
        await vi.waitFor(() => expect(p.controller.pendingToolAuthorizations.value).toHaveLength(1), PRIMO_CARICO)
        // La foto della persona due volte, quella letta dallo strumento una.
        expect(fotoUscite()).toBe(3)
        provider.complete.mockClear()
        return { p, partito }
    }
    const approva = (p: Pagina) => p.controller.decideToolAuthorization(p.controller.pendingToolAuthorizations.value[0]!.request_id, 'allow_once')

    it.each([
        ['«mai»', async (p: Pagina) => { await p.app.setShell({ image_attachment_consent: 'deny' }) }],
        ['disco che non si legge', async () => { disco.rotto = true }],
    ] as const)('%s nella stessa pagina: approvato lo strumento, le foto non ripartono', async (_nome, prepara) => {
        const { p, partito } = await conLaSchedaAperta()
        await prepara(p)
        await approva(p)
        await partito
        await vi.waitFor(() => expect(provider.complete).toHaveBeenCalled(), PRIMO_CARICO)
        expect(fotoUscite()).toBe(0)
    })

    /** App chiusa con la scheda aperta, riaperta, strumento approvato. */
    async function approvaDopoIlRiavvio(p: Pagina): Promise<Pagina> {
        const dopo = await riavvia(p)
        await vi.waitFor(() => expect(dopo.controller.pendingToolAuthorizations.value).toHaveLength(1), PRIMO_CARICO)
        await approva(dopo)
        await vi.waitFor(() => expect(provider.complete).toHaveBeenCalled(), PRIMO_CARICO)
        return dopo
    }

    // Due: quella letta dallo strumento (codice del file) e quella allegata al messaggio (codice del legame).
    it.each([['deny', 0], ['allow', 2], ['ask', 2]] as const)('dopo un riavvio, con «%s»: la ripresa', async (scelta, attese) => {
        const { p } = await conLaSchedaAperta()
        await p.app.setShell({ image_attachment_consent: scelta })
        const dopo = await approvaDopoIlRiavvio(p)
        expect(fotoUscite()).toBe(attese)
        expect(ultimoGiro().split(FERMA)).toHaveLength(attese ? 1 : 3)
        expect(dopo.controller.imageConsentRequest.value).toBeNull()
    })

    it('dopo un riavvio, con «chiedi»: la ripresa va all’indirizzo di prima, e lì senza un sì la foto non parte', async () => {
        indirizzi.set('openai', 'https://uno.example/v1')
        const { p } = await conLaSchedaAperta()
        await p.app.setShell({ image_attachment_consent: 'ask' })
        const chat = p.controller.chat.activeSession.value!.id
        const { metadata } = (await p.repository.listSessions()).find((sessione) => sessione.id === chat)!
        await p.repository.updateSessionMetadata(chat, { ...metadata, foto_si: {} })
        // Adesso l'indirizzo è quello del fornitore, e per lui un sì ci sarebbe: non conta.
        indirizzi.clear()
        const dopo = await riavvia(p)
        await vi.waitFor(() => expect(dopo.controller.pendingToolAuthorizations.value).toHaveLength(1), PRIMO_CARICO)
        void approva(dopo)
        // La domanda è per la foto letta dallo strumento, e la persona dice no.
        await vi.waitFor(() => expect(dopo.controller.imageConsentRequest.value).not.toBeNull(), PRIMO_CARICO)
        await dopo.controller.answerImageConsent('deny')
        await vi.waitFor(() => expect(provider.complete).toHaveBeenCalled(), PRIMO_CARICO)
        expect(fotoUscite()).toBe(0)
        expect(ultimoGiro().split(FERMA)).toHaveLength(3)
    })

    it('dopo un riavvio, con la foto del messaggio non più leggibile: il modello lo sa, e non dà la colpa alla scelta della persona', async () => {
        const { p } = await conLaSchedaAperta()
        illeggibili.rotto = true
        await approvaDopoIlRiavvio(p)
        expect(fotoUscite()).toBe(1)
        expect(ultimoGiro()).toContain('[Image not sent: it could not be read again after the pause.]')
        expect(ultimoGiro()).not.toContain(FERMA)
    })

    it.each([['deny', 0], ['ask', 1]] as const)('la domanda della Libreria, risposta dopo il cambio in «%s»', async (scelta, attese) => {
        const p = await paginaConLaFoto()
        await p.qui.setShell({ library_context_enabled: true })
        await p.qui.setLibraryContextPolicy({ enabled: true, mode: 'ask_before_use_v1' } as never, p.qui.state.shell.library_context_policy?.revision ?? 0)
        const { updated_at: _u, ...campi } = foto('nota')
        await p.controller.newSession()
        await p.repository.createVaultFile({
            ...campi, display_name: 'OmniRoute.md', media_type: 'text/markdown', extracted_text: 'OmniRoute renewal is March 2027.',
            metadata: { origin: 'uploaded', library_shared: true, origin_session_id: p.controller.chat.activeSession.value!.id },
        })
        if (p.controller.attachments.items.length === 0) await p.controller.attachments.attachExisting(foto('foto'))
        await p.controller.send('When is OmniRoute renewed?')
        expect(p.controller.pendingToolAuthorizations.value).toHaveLength(1)
        expect(provider.complete).not.toHaveBeenCalled()
        await p.app.setShell({ image_attachment_consent: scelta })
        await approva(p)
        await vi.waitFor(() => expect(provider.complete).toHaveBeenCalled(), PRIMO_CARICO)
        expect(fotoUscite()).toBe(attese)
    })

    /** Una chat con la foto solo nella Libreria, e gli strumenti col permesso già dato. */
    async function conLaLibreria(scelta: 'allow' | 'ask' | 'deny', modello = 'openai:calm-test', temporanea = false) {
        const p = await paginaConLaFoto(temporanea ? conLeTemporanee() : undefined)
        await p.controller.newSession(temporanea ? { ephemeral: true } : undefined)
        await p.controller.selectModel(modello)
        await p.app.setShell({ library_access: 'allow', image_attachment_consent: scelta })
        await p.app.setToolPermissions({ read: 'allow', write: 'allow', outbound: 'allow' })
        await p.qui.rileggi?.()
        for (const id of ['foto', 'altra']) {
            await p.repository.updateVaultFile(id, { metadata: { origin: 'uploaded', origin_session_id: p.controller.chat.activeSession.value!.id } })
        }
        for (const { id } of [...p.controller.attachments.items]) await p.controller.attachments.remove(id)
        return p
    }
    /** Un messaggio in cui il modello chiama lo strumento, una volta per ogni voce. */
    function manda(p: Pagina, nome: string, ...argomenti: unknown[]) {
        provider.complete.mockClear()
        for (const voce of argomenti) provider.complete.mockResolvedValueOnce(chiama(nome, voce))
        return p.controller.send('Guarda la foto nella Libreria')
    }
    const domandaDelleFoto = (p: Pagina) => p.controller.imageConsentRequest.value

    it.each([['deny', 0], ['allow', 1]] as const)('library_read con «%s»: nessuna domanda', async (scelta, attese) => {
        const p = await conLaLibreria(scelta)
        expect(await manda(p, 'library_read', { id: 'foto' })).toBe(true)
        expect(provider.complete).toHaveBeenCalledTimes(2)
        expect(fotoUscite()).toBe(attese)
        // Lo strumento dice perché; non promette una foto che non arriva.
        expect(ultimoGiro().includes(FERMA)).toBe(scelta === 'deny')
        expect(ultimoGiro().includes('it follows for you to look at')).toBe(scelta === 'allow')
    })

    it('library_read con «chiedi»: la scheda nomina il fornitore; il sì vale per quella foto e quel fornitore, anche dopo un riavvio', async () => {
        const p = await conLaLibreria('ask')
        const partito = manda(p, 'library_read', { id: 'foto' })
        await vi.waitFor(() => expect(domandaDelleFoto(p)).toEqual({ count: 1, provider: 'OpenAI' }), PRIMO_CARICO)
        expect(fotoUscite()).toBe(0)
        await p.controller.answerImageConsent('once')
        expect(await partito).toBe(true)
        expect(fotoUscite()).toBe(1)

        const dopo = await riavvia(p)
        expect(await manda(dopo, 'library_read', { id: 'foto' })).toBe(true)
        expect(fotoUscite()).toBe(1)

        for (const [modello, file, nome] of [['openai:calm-test', 'altra', 'OpenAI'], ['anthropic:calm-test', 'foto', 'Anthropic']] as const) {
            await dopo.controller.selectModel(modello)
            const altro = manda(dopo, 'library_read', { id: file })
            await vi.waitFor(() => expect(domandaDelleFoto(dopo)).toEqual({ count: 1, provider: nome }), PRIMO_CARICO)
            await dopo.controller.answerImageConsent('deny')
            await altro
            expect(fotoUscite()).toBe(0)
        }
    })

    it('library_read con «chiedi» e un no: la foto resta qui, il modello lo legge, e nello stesso giro non si richiede', async () => {
        const p = await conLaLibreria('ask')
        const partito = manda(p, 'library_read', { id: 'foto' }, { id: 'foto' })
        await risponde(p, 'deny')
        expect(await partito).toBe(true)
        expect(provider.complete).toHaveBeenCalledTimes(3)
        expect(fotoUscite()).toBe(0)
        expect(ultimoGiro()).toContain(FERMA)
    })

    it('dopo il sì della scheda delle foto, library_read sulla stessa foto non richiede; e quel sì non copre la foto dopo nella casella', async () => {
        const p = await conLaLibreria('ask')
        expect(await p.controller.attachments.attachExisting(foto('foto'))).toBe(true)
        const partito = manda(p, 'library_read', { id: 'foto' })
        await risponde(p, 'once')
        expect(await partito).toBe(true)
        // La foto del messaggio nei due giri, e quella dello strumento nel secondo.
        expect(fotoUscite()).toBe(3)

        const conLaltra = manda(p, 'library_read', { id: 'altra' })
        await risponde(p, 'once')
        await conLaltra
        expect(await p.controller.attachments.attachExisting(foto('terza'))).toBe(true)
        const ancora = p.controller.send('E questa?')
        await risponde(p, 'deny')
        expect(await ancora).toBe(false)
    })

    it('al contrario: dopo il sì a library_read, la stessa foto nella casella parte senza una seconda domanda', async () => {
        const p = await conLaLibreria('ask')
        const partito = manda(p, 'library_read', { id: 'foto' })
        await risponde(p, 'once')
        await partito
        provider.complete.mockClear()
        expect(await p.controller.attachments.attachExisting(foto('foto'))).toBe(true)
        expect(await p.controller.send('E questa?')).toBe(true)
        expect(domandaDelleFoto(p)).toBeNull()
        expect(fotoUscite()).toBe(1)
    })

    it('in una chat temporanea la Libreria non c’è: anche con «sempre» library_read non manda foto e non chiede', async () => {
        const p = await conLaLibreria('allow', 'openai:calm-test', true)
        expect(await manda(p, 'library_read', { id: 'foto' })).toBe(true)
        expect(provider.complete).toHaveBeenCalledTimes(2)
        expect(domandaDelleFoto(p)).toBeNull()
        expect(fotoUscite()).toBe(0)
    })

    it('se la chat aperta non è quella che lavora la domanda non si apre, e la foto resta qui', async () => {
        const p = await conLaLibreria('ask')
        let finisci!: () => void
        provider.complete.mockClear().mockImplementationOnce(() => new Promise((ok) => {
            finisci = () => ok(chiama('library_read', { id: 'foto' }))
        }))
        const partito = p.controller.send('Guarda la foto nella Libreria')
        await vi.waitFor(() => expect(provider.complete).toHaveBeenCalledTimes(1), PRIMO_CARICO)
        await p.controller.newSession()
        finisci()
        await partito
        expect(domandaDelleFoto(p)).toBeNull()
        expect(provider.complete).toHaveBeenCalledTimes(2)
        expect(fotoUscite()).toBe(0)
        expect(ultimoGiro()).toContain(FERMA)
    })

    it.each([
        ['un no', 'deny', 'anthropic:calm-test', 0], ['un sì', 'once', 'anthropic:calm-test', 1],
    ] as const)('generate_image con «chiedi» e %s: la domanda nomina chi disegna, una volta sola per immagine e maschera', async (_nome, risposta, modello, attese) => {
        const rete = vi.fn(async (_url: unknown, _invio?: unknown) => { throw new TypeError('rete chiusa nella prova') })
        vi.stubGlobal('fetch', rete)
        smonta.push(() => vi.unstubAllGlobals())
        const p = await conLaLibreria('ask', modello)
        const partito = manda(p, 'generate_image', { prompt: 'uguale', from_image: 'foto', mask: 'altra' })
        await vi.waitFor(() => expect(domandaDelleFoto(p)).toEqual({ count: 2, provider: 'OpenAI' }), PRIMO_CARICO)
        expect(rete).not.toHaveBeenCalled()
        await p.controller.answerImageConsent(risposta)
        await partito
        expect(domandaDelleFoto(p)).toBeNull()
        expect(rete).toHaveBeenCalledTimes(attese)
        expect(ultimoGiro().includes(FERMA)).toBe(risposta === 'deny')
    })
})

describe('il sì vale per l’indirizzo a cui è stato detto', () => {
    const CASA = 'http://192.168.1.20:11434'
    /** La foto è partita verso il fornitore a quell'indirizzo, con «solo questa volta». */
    async function colSi(fornitore: 'ollama' | 'openai', indirizzo: string) {
        indirizzi.set(fornitore, indirizzo)
        const p = await paginaConLaFoto()
        await p.controller.refreshProvider(fornitore)
        await p.controller.selectModel(`${fornitore}:calm-test`)
        await p.app.setShell({ image_attachment_consent: 'ask' })
        const partito = p.controller.send('Che cosa vedi?')
        await risponde(p, 'once')
        expect(await partito).toBe(true)
        expect(fotoUscite()).toBe(1)
        provider.complete.mockClear()
        return p
    }

    it.each([['ollama', CASA, 'http://192.168.1.99:11434'], ['openai', 'https://uno.example/v1', 'https://due.example/v1']] as const)(
        '%s: allo stesso indirizzo la foto resta, anche dopo un riavvio; a un altro no', async (fornitore, primo, secondo) => {
            const p = await riavvia(await colSi(fornitore, primo), `${fornitore}:calm-test`)
            await p.controller.refreshProvider(fornitore)
            expect(await p.controller.send('E il colore?')).toBe(true)
            expect(fotoUscite()).toBe(1)
            expect(p.controller.imageConsentRequest.value).toBeNull()

            provider.complete.mockClear()
            await p.controller.saveEndpoint(fornitore, secondo)
            await p.controller.selectModel(`${fornitore}:calm-test`)
            expect(await p.controller.send('E la forma?')).toBe(true)
            expect(provider.complete).toHaveBeenCalledTimes(1)
            expect(fotoUscite()).toBe(0)
            expect(ultimoGiro()).toContain(FERMA)
        })
})

describe('la chat temporanea', () => {
    it.each([['once', 1], ['deny', 0]] as const)('«Riprendi» con un altro fornitore, risposta %s', async (risposta, attese) => {
        const p = await paginaConLaFoto(conLeTemporanee())
        for (const { id } of [...p.controller.attachments.items]) await p.controller.attachments.remove(id)
        await p.controller.newSession({ ephemeral: true })
        await p.app.setShell({ image_attachment_consent: 'ask' })
        expect(await p.controller.attachments.attachExisting(foto('foto'))).toBe(true)
        provider.complete.mockRejectedValueOnce(new Error('caduta'))
        const partito = p.controller.send('Che cosa vedi?').catch(() => undefined)
        await risponde(p, 'once')
        await partito
        expect(await p.repository.listSessions()).toHaveLength(0)
        provider.complete.mockClear()
        const ripreso = p.controller.chat.resumeTurn('anthropic:calm-test').catch(() => undefined)
        await risponde(p, risposta)
        await ripreso
        expect(fotoUscite()).toBe(attese)
        await p.controller.selectModel('anthropic:calm-test')
        provider.complete.mockClear()
        expect(await p.controller.send('E il colore?')).toBe(true)
        expect(fotoUscite()).toBe(attese)
    })
})
