// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { reactive } from 'vue'
import { createChatController, type ChatControllerDeps } from '@/stores/chatController'
import { createMemoryChatRepository } from '@/repositories/memoryChatRepository'
import { talosTestT } from '../../helpers/talosTestI18n'
import type { TalosMobileCompletionInput } from '@/lib/chat/providerContracts'
import type { TalosLocalVaultFile } from '@/repositories/chatRepository'
import { TALOS_EMPTY_TOOL_AUTHORIZATIONS } from '@/lib/tools/toolAuthorizations'
import { talosPlanFor, talosPlanForTurn, talosResetPlans, talosSetPlan } from '@/lib/tools/planStore'
import { talosBuildPlan } from '@/lib/tools/plan'
import { TALOS_EMPTY_CHAIN, TALOS_TOOL_SECURITY_FALLBACK } from '@/lib/tools/security'
import { talosConsegnaLaSessione } from '@/lib/barra/consegna'

/**
 * ⛔ Riga 224 (owner 22/11 16:56, «Niente di una sessione nella nuova»), parte della CHAT del telefono. La prova del PC
 * (`harness-ui/tests/prima-richiesta-chat-nuova-dal-ponte.test.mjs`) dice: dopo una chat che ha usato tutto, la prima richiesta di
 * una chat nuova è quella di un programma appena aperto. Qui lo stesso col controller VERO della chat (`createChatController`),
 * il repository in memoria e `buildChatCompletion` veri; finto solo il confine del fornitore.
 *   Vita 1: la chat A usa gli attrezzi, lascia un'autorizzazione in attesa, spegne gli attrezzi, sceglie una foto dalla galleria e
 *   dice «solo questa volta» senza mandarla; poi «Nuova chat» come la fa la schermata (la bozza e il vassoio messi da parte,
 *   `ChatScreen.vue` `cambiaAmbito`) e la chat B col messaggio fisso. Vita 2: un controller nuovo sugli stessi dati, chat C.
 *   La prima richiesta di B è quella di C. E il «sì» alla foto di A non vale per un'immagine di B: si chiede di nuovo.
 */
const provider = vi.hoisted(() => ({ complete: vi.fn() }))
vi.mock('@/lib/chat/providerRegistry', async (importOriginal) => ({
    loadOpenAiCompatible: (await importOriginal<typeof import('@/lib/chat/providerRegistry')>()).loadOpenAiCompatible,
    providerAdapterFor: (id: string) => ({
        provider: id, requiresSecret: false, requiresEndpoint: false,
        listModels: async () => ({ provider: id, models: [{
            id: 'calm-test', provider: id, displayName: 'Calm test',
            chatCompatibility: 'supported', inputModalities: ['text', 'image'],
            outputModalities: ['text'], supportedParameters: ['tools'],
        }] }),
        complete: provider.complete,
    }),
}))
vi.mock('@/services/localEngine', () => ({
    talosWarmLocalModel: vi.fn(async () => ({ opened: true, ms: 0 })),
}))

const MESSAGGIO_FISSO = 'Messaggio fisso della prova: elenca i file della cartella.'
const ORA = '2026-12-10T10:00:00.000Z'

function fileDelVault(id: string, nome: string, tipo: string): TalosLocalVaultFile {
    return {
        id, display_name: nome, media_type: tipo, size_bytes: 1024, private_uri: `vault://${id}`, status: 'available', trust: 'untrusted',
        sha256: null, extracted_text: null, failure_code: null, metadata: {}, created_at: ORA, updated_at: ORA,
    }
}

/** Le impostazioni durevoli (le preferenze della persona): le stesse nelle due vite, come i dati sul disco del PC. */
function preferenze() {
    return reactive({
        composer_defaults: { model_profile_id: null, effort: 'off', thinking: false },
        model_lab: { schema_version: 1, manual_models: [], model_overrides: {}, provider_runtime: {}, probe_results: {} },
        tone: { preset: 'balanced' },
        shell: { library_context_enabled: false, library_autosave_generated: false },
        search: { source: null, endpoint: null },
        tools: { read: 'allow', write: 'ask', outbound: 'deny' },
        agent_tools: { time_now: true, notes_list: true, document_create: true },
        tool_authorizations: TALOS_EMPTY_TOOL_AUTHORIZATIONS,
        local_engine_probe: { consent: 'declined' },
    })
}

function vita(repository: ReturnType<typeof createMemoryChatRepository>, state: ReturnType<typeof preferenze>, setShell?: (patch: object) => Promise<void>) {
    let grant = 0
    const vaultService = {
        ingest: vi.fn(async (picked: { name: string, declaredMediaType: string }) => {
            grant += 1
            return {
                file: fileDelVault(`foto-${grant}`, picked.name, picked.declaredMediaType),
                grant: { id: `grant-${grant}`, vault_file_id: `foto-${grant}`, permissions: ['model.read'], status: 'active', label: picked.name, created_at: ORA, updated_at: ORA, revoked_at: null },
            }
        }),
        createGrant: vi.fn(async (fileId: string) => {
            grant += 1
            // un file che il repository conosce (R224-CH-09) ha il suo permesso vero, così l'invio arriva in fondo
            if (await repository.getVaultFile(fileId)) {
                return repository.createFileAuthorityGrant({ id: `grant-${grant}`, vault_file_id: fileId, permissions: ['model.read'], label: fileId, created_at: ORA })
            }
            return { id: `grant-${grant}`, vault_file_id: fileId, permissions: ['model.read'], status: 'active', label: fileId, created_at: ORA, updated_at: ORA, revoked_at: null }
        }),
        createGenerated: vi.fn(), createGeneratedBinary: vi.fn(),
        revokeGrant: vi.fn(async () => undefined),
        resolveMessageParts: vi.fn(async () => []),
        readFilePreview: vi.fn(async () => null), readFileText: vi.fn(async () => null),
        listFiles: vi.fn(async () => []), listSummaries: vi.fn(async () => []),
        setFileShared: vi.fn(async () => undefined), deleteFile: vi.fn(async () => undefined),
        reconcilePending: vi.fn(async () => undefined),
    }
    const deps = {
        translate: talosTestT('it'), chatRepository: repository,
        transport: { request: vi.fn(async () => { throw new Error('Rete vietata in questa prova') }) },
        hasKey: async () => true, getKey: async () => 'fake-key', getEndpoint: async () => null,
        filePicker: { pickFiles: vi.fn(async () => [{ name: 'foto-di-a.jpg', declaredMediaType: 'image/jpeg', sizeBytes: 1024, readBytes: async () => new Uint8Array([1, 2, 3]) }]) },
        vaultService,
        settings: {
            state, hydrate: async () => {},
            setComposerDefaults: vi.fn(async (patch) => Object.assign(state.composer_defaults, patch)),
            setShell: setShell ?? vi.fn(async (patch) => Object.assign(state.shell, patch)),
            effectiveToolPermissions: () => state.tools,
        },
    } as unknown as ChatControllerDeps
    const controller = createChatController(deps)
    controllers.push(controller)
    return controller
}
const controllers: ReturnType<typeof createChatController>[] = []
const asciuga = async () => { for (let i = 0; i < 6; i += 1) await new Promise((fatto) => setTimeout(fatto, 0)) }

/** «Nuova chat» come la fa la schermata (`ChatScreen.vue`, `orchestrator.newSession` → `cambiaAmbito`): il vassoio della bozza di prima va da parte. */
async function nuovaChatDallaSchermata(controller: ReturnType<typeof createChatController>) {
    controller.attachments.setAside()
    await controller.newSession()
}

/** La prima richiesta al fornitore che porta il messaggio fisso, col numero della chat come segnaposto. */
function primaRichiesta(da: number, sessionId: string): string {
    const input = provider.complete.mock.calls.slice(da).map((c) => c[0] as TalosMobileCompletionInput)
        .find((i) => JSON.stringify(i.turns).includes(MESSAGGIO_FISSO.slice(0, 30)))
    expect(input, `nessuna richiesta al fornitore per ${sessionId}`).toBeTruthy()
    return JSON.stringify(input).split(sessionId).join('<chat>')
}

beforeEach(() => {
    provider.complete.mockReset().mockResolvedValue({ text: 'Risposta diretta.', model: 'calm-test', finishReason: 'stop' })
})
afterEach(() => {
    controllers.splice(0).forEach((c) => c.dispose())
    talosResetPlans()
})

describe('Riga 224 — una chat nuova del telefono nasce pulita', () => {
    it('R224-CH-01 dopo una chat che ha usato tutto, la prima richiesta della chat nuova è quella di un controller appena aperto', async () => {
        const repository = createMemoryChatRepository()
        const state = preferenze()

        // vita 1: la chat A usa gli attrezzi, ne lascia uno in attesa di un sì, spegne gli attrezzi, lascia una foto «solo questa volta»
        const uno = vita(repository, state)
        await uno.init()
        await uno.selectModel('openai:calm-test')
        let giro = 0
        provider.complete.mockImplementation(async () => {
            giro += 1
            if (giro === 1) return { text: 'Guardo l’ora.', model: 'calm-test', finishReason: 'tool_calls', toolCalls: [{ id: 'a1', name: 'time_now', arguments: {} }] }
            if (giro === 3) return { text: 'Scrivo il documento.', model: 'calm-test', finishReason: 'tool_calls', toolCalls: [{
                id: 'a2', name: 'document_create', arguments: { title: 'Segreto di A', format: 'txt', content: 'parole della chat di prima' } }] }
            return { text: 'Risposta della chat di prima.', model: 'calm-test', finishReason: 'stop' }
        })
        expect(await uno.send('Che ore sono? Parole della chat di prima.')).toBe(true)
        await uno.send('Scrivi il documento segreto della chat di prima.')
        await asciuga()
        const chatA = uno.chat.activeSession.value!.id
        uno.setAgentToolsEnabled(false)
        const scelta = uno.attachments.selectFiles()
        await asciuga()
        expect(uno.imageConsentRequest.value, 'la foto della galleria chiede il suo sì').not.toBeNull()
        await uno.answerImageConsent('once')
        await scelta
        await asciuga()
        expect(uno.attachments.items.length).toBe(1)

        provider.complete.mockReset().mockResolvedValue({ text: 'Risposta diretta.', model: 'calm-test', finishReason: 'stop' })
        await nuovaChatDallaSchermata(uno)
        const chatB = uno.chat.activeSession.value!.id
        expect(chatB).not.toBe(chatA)
        // ciò che la persona vede della chat nuova prima di scrivere: niente della chat di prima
        expect(uno.chat.messages).toEqual([])
        expect(uno.toolActivity.value).toEqual([])
        expect(uno.pendingToolAuthorizations.value.filter((p) => p.session_id === chatB)).toEqual([])
        expect(uno.agentToolsEnabled.value).toBe(true)
        expect(uno.attachments.items).toEqual([])
        expect(uno.imageConsentRequest.value).toBeNull()
        expect(await uno.send(MESSAGGIO_FISSO)).toBe(true)
        const b = primaRichiesta(0, chatB)

        // vita 2: lo stesso telefono, l'app appena aperta sugli stessi dati; la chat C col messaggio fisso
        const da = provider.complete.mock.calls.length
        const due = vita(repository, state)
        await due.init()
        await due.selectModel('openai:calm-test')
        await nuovaChatDallaSchermata(due)
        const chatC = due.chat.activeSession.value!.id
        expect(await due.send(MESSAGGIO_FISSO)).toBe(true)
        const c = primaRichiesta(da, chatC)

        expect(b.length).toBeGreaterThan(1000)
        expect(b).not.toContain('chat di prima')
        expect(b).not.toContain('Segreto di A')
        expect(b, 'la prima richiesta della chat nuova porta qualcosa della chat di prima').toBe(c)
    }, 30_000)

    it('R224-CH-02 il «solo questa volta» dato a una foto della chat di prima non fa uscire senza domanda un’immagine della chat nuova', async () => {
        const uno = vita(createMemoryChatRepository(), preferenze())
        await uno.init()
        await uno.selectModel('openai:calm-test')
        await uno.send('Prima conversazione.')
        // nella chat A: una foto dalla galleria, «solo questa volta», e la persona non la manda
        const scelta = uno.attachments.selectFiles()
        await asciuga()
        await uno.answerImageConsent('once')
        await scelta
        await nuovaChatDallaSchermata(uno)
        // nella chat B: un'immagine già nel Vault (la porta che non chiede allegando), poi Invia
        expect(await uno.attachments.attachExisting(fileDelVault('vecchia', 'vecchia.png', 'image/png'))).toBe(true)
        const chiamate = provider.complete.mock.calls.length
        const invio = uno.send('Descrivi questa immagine.')
        await asciuga()
        expect(uno.imageConsentRequest.value, 'l’immagine della chat nuova è uscita col sì dato nella chat di prima').not.toBeNull()
        await uno.answerImageConsent('deny')
        expect(await invio).toBe(false)
        expect(provider.complete.mock.calls.length).toBe(chiamate)
    })

    it('R224-CH-03 tornando alla chat di prima il suo «solo questa volta» vale ancora per la sua foto', async () => {
        const uno = vita(createMemoryChatRepository(), preferenze())
        await uno.init()
        await uno.selectModel('openai:calm-test')
        await uno.send('Prima conversazione.')
        const chatA = uno.chat.activeSession.value!.id
        const scelta = uno.attachments.selectFiles()
        await asciuga()
        await uno.answerImageConsent('once')
        await scelta
        const salvati = uno.attachments.snapshot()
        await nuovaChatDallaSchermata(uno)
        // di nuovo nella chat A: la schermata rimette il vassoio della sua bozza (`ChatScreen.vue` `entraNellAmbito`)
        uno.attachments.setAside()
        await uno.selectSession(chatA)
        uno.attachments.restore(salvati)
        const invio = uno.send('Ecco la foto.')
        await asciuga()
        expect(uno.imageConsentRequest.value, 'la stessa foto della stessa bozza non si richiede').toBeNull()
        // (poi il repository in memoria non ha il file della foto: l'invio si ferma lì, dopo il cancello del consenso)
        await invio
    })

    it('R224-CH-04 gli attrezzi spenti sulla schermata d’avvio, prima di ogni chat, non passano alla chat nuova', async () => {
        const uno = vita(createMemoryChatRepository(), preferenze())
        await uno.init()
        expect(uno.chat.activeSession.value).toBeNull()
        uno.setAgentToolsEnabled(false)
        expect(uno.agentToolsEnabled.value).toBe(false)
        await nuovaChatDallaSchermata(uno)
        expect(uno.chat.activeSession.value).not.toBeNull()
        expect(uno.agentToolsEnabled.value, 'la chat nuova eredita gli attrezzi spenti').toBe(true)
    })
})

/**
 * ⛔ Revisione avversaria 0.1.54 privacy (10/12/2026): un permesso una tantum vale per la chat e la richiesta che l'hanno chiesto, e muore
 * su ogni strada d'uscita del giro. Le prove E1-E4 del revisore, rese test.
 */
describe('Riga 224 — un permesso una tantum non passa da una chat all’altra', () => {
    const scrivi = (id: string, titolo: string) => ({ text: 'Scrivo.', model: 'calm-test', finishReason: 'tool_calls' as const,
        toolCalls: [{ id, name: 'document_create', arguments: { title: titolo, format: 'txt', content: `contenuto ${titolo}` } }] })
    const fine = { text: 'Fatto.', model: 'calm-test', finishReason: 'stop' as const }
    const inAttesaPer = (c: ReturnType<typeof vita>, sessione: string) => c.pendingToolAuthorizations.value.filter((p) => p.session_id === sessione)

    /** Chat A con `document_create` in attesa di un sì. */
    async function chatAConUnaRichiesta() {
        const uno = vita(createMemoryChatRepository(), preferenze())
        await uno.init()
        await uno.selectModel('openai:calm-test')
        provider.complete.mockResolvedValueOnce(scrivi('a1', 'Documento di A')).mockResolvedValue(fine)
        await uno.send('Scrivi il documento di A.')
        await asciuga()
        const chatA = uno.chat.activeSession.value!.id
        expect(inAttesaPer(uno, chatA)).toHaveLength(1)
        return { uno, chatA }
    }

    it('R224-CH-05 (E1) «Per questa richiesta» dato dalla chat B a una richiesta di A vale per A, mai per B', async () => {
        const { uno, chatA } = await chatAConUnaRichiesta()
        await nuovaChatDallaSchermata(uno)
        const chatB = uno.chat.activeSession.value!.id
        const [richiesta] = uno.pendingToolAuthorizations.value
        expect(richiesta.session_id).toBe(chatA)
        // la continuazione di A chiama di nuovo lo stesso attrezzo con altri argomenti: il piano di A lo copre
        provider.complete.mockReset().mockResolvedValueOnce(scrivi('a2', 'Secondo di A')).mockResolvedValue(fine)
        await uno.decideToolAuthorization(richiesta.request_id, 'allow_turn')
        await asciuga()
        expect(talosPlanFor(chatB), 'il permesso di A è finito nella chat B').toBeNull()
        expect(inAttesaPer(uno, chatA), 'il permesso dato per A non ha coperto il passo dopo di A').toEqual([])
        // nella chat B lo stesso attrezzo chiede
        provider.complete.mockReset().mockResolvedValueOnce(scrivi('b1', 'Documento di B')).mockResolvedValue(fine)
        await uno.send('Scrivi il documento di B.')
        await asciuga()
        expect(inAttesaPer(uno, chatB), 'l’attrezzo di B è partito senza domanda').toHaveLength(1)
    }, 20_000)

    for (const [nome, guasto] of [
        ['un errore', () => new Error('Il fornitore non risponde')],
        ['Stop', () => Object.assign(new Error('Fermato'), { name: 'AbortError' })],
    ] as const) {
        it(`R224-CH-06 (E4) il piano «per questa richiesta» muore anche quando la continuazione finisce con ${nome}`, async () => {
            const { uno, chatA } = await chatAConUnaRichiesta()
            const [richiesta] = uno.pendingToolAuthorizations.value
            provider.complete.mockReset().mockRejectedValue(guasto())
            await uno.decideToolAuthorization(richiesta.request_id, 'allow_turn').catch(() => undefined)
            await asciuga()
            expect(talosPlanFor(chatA), `il piano del turno è sopravvissuto a ${nome}`).toBeNull()
            provider.complete.mockReset().mockResolvedValueOnce(scrivi('a3', 'Più tardi in A')).mockResolvedValue(fine)
            await uno.send('Più tardi: un altro documento.')
            await asciuga()
            expect(inAttesaPer(uno, chatA), 'il messaggio dopo è partito col permesso di prima').toHaveLength(1)
        }, 20_000)
    }

    it('R224-CH-07 (E2) la domanda sull’immagine aperta in A si chiude al cambio di chat, e la risposta tardiva non vale per B', async () => {
        const uno = vita(createMemoryChatRepository(), preferenze())
        await uno.init()
        await uno.selectModel('openai:calm-test')
        await uno.send('Prima conversazione.')
        const scelta = uno.attachments.selectFiles()
        await asciuga()
        expect(uno.imageConsentRequest.value).not.toBeNull()
        // un'altra chat si apre dall'esterno (una notifica) mentre la domanda è su
        await nuovaChatDallaSchermata(uno)
        expect(uno.imageConsentRequest.value, 'la domanda di A è rimasta su nella chat B').toBeNull()
        await uno.answerImageConsent('once')
        await scelta
        await asciuga()
        expect(uno.attachments.items, 'la foto scelta in A è finita nel vassoio di B').toEqual([])
        expect(await uno.attachments.attachExisting(fileDelVault('vecchia', 'vecchia.png', 'image/png'))).toBe(true)
        const invio = uno.send('Descrivi questa immagine.')
        await asciuga()
        expect(uno.imageConsentRequest.value, 'l’immagine di B è uscita senza domanda').not.toBeNull()
        await uno.answerImageConsent('deny')
        expect(await invio).toBe(false)
    })

    it('R224-CH-07b un cambio di chat che non passa dal controller, e un sì tardivo tornati in A, non fanno uscire niente', async () => {
        const uno = vita(createMemoryChatRepository(), preferenze())
        await uno.init()
        await uno.selectModel('openai:calm-test')
        await uno.send('Prima conversazione.')
        const chatA = uno.chat.activeSession.value!.id
        const scelta = uno.attachments.selectFiles()
        await asciuga()
        // la chat cambia sotto il foglio senza passare da `newSession` (il negozio direttamente): la risposta vale «no»
        uno.attachments.setAside()
        await uno.chat.createSession()
        await uno.answerImageConsent('once')
        await scelta
        await asciuga()
        expect(uno.attachments.items, 'il sì dato in un’altra chat ha portato la foto di A').toEqual([])
        // di nuovo in A, un sì che arriva quando nessuna domanda è aperta non vale per niente
        await uno.selectSession(chatA)
        await uno.answerImageConsent('once')
        expect(await uno.attachments.attachExisting(fileDelVault('vecchia', 'vecchia.png', 'image/png'))).toBe(true)
        const invio = uno.send('Descrivi questa immagine.')
        await asciuga()
        expect(uno.imageConsentRequest.value, 'un sì senza domanda ha fatto uscire l’immagine').not.toBeNull()
        await uno.answerImageConsent('deny')
        expect(await invio).toBe(false)
    })

    it('R224-CH-08 (E3) tolta la foto a cui si era detto sì, un’altra immagine della stessa bozza chiede', async () => {
        const uno = vita(createMemoryChatRepository(), preferenze())
        await uno.init()
        await uno.selectModel('openai:calm-test')
        await uno.send('Prima conversazione.')
        const scelta = uno.attachments.selectFiles()
        await asciuga()
        await uno.answerImageConsent('once')
        await scelta
        await uno.attachments.remove(uno.attachments.items[0].id)
        expect(uno.attachments.items).toEqual([])
        expect(await uno.attachments.attachExisting(fileDelVault('vecchia', 'vecchia.png', 'image/png'))).toBe(true)
        const invio = uno.send('Descrivi questa immagine.')
        await asciuga()
        expect(uno.imageConsentRequest.value, 'il sì alla foto tolta vale per un’altra immagine').not.toBeNull()
        await uno.answerImageConsent('deny')
        expect(await invio).toBe(false)
    })

    it('R224-CH-09 (M3) dopo l’invio il sì è finito: un’altra immagine nella stessa chat chiede', async () => {
        const repository = createMemoryChatRepository()
        const uno = vita(repository, preferenze())
        await uno.init()
        await uno.selectModel('openai:calm-test')
        await uno.send('Prima conversazione.')
        for (const id of ['prima', 'seconda']) {
            const { id: _id, updated_at: _u, ...campi } = fileDelVault(id, `${id}.png`, 'image/png')
            await repository.createVaultFile({ id, ...campi })
        }
        expect(await uno.attachments.attachExisting(fileDelVault('prima', 'prima.png', 'image/png'))).toBe(true)
        const primo = uno.send('Ecco la prima.')
        await asciuga()
        expect(uno.imageConsentRequest.value).not.toBeNull()
        await uno.answerImageConsent('once')
        await primo
        await asciuga()
        expect(uno.attachments.items).toEqual([])
        expect(await uno.attachments.attachExisting(fileDelVault('seconda', 'seconda.png', 'image/png'))).toBe(true)
        const secondo = uno.send('Ecco la seconda.')
        await asciuga()
        expect(uno.imageConsentRequest.value, 'il sì del messaggio partito vale per il prossimo').not.toBeNull()
        await uno.answerImageConsent('deny')
        expect(await secondo).toBe(false)
    })
})

/**
 * ⛔ Seconda revisione avversaria della cura 0.1.54 (10/12/2026, `REVISIONE-AVVERSARIA-0154-PRIVACY-CURA-2026-12-10.md`): le prove
 * E5-E10 del revisore, rese test. E6 ed E7 tengono vivi da soli i due paracadute del piano (mutanti K2 e K3).
 */
describe('Riga 224 — niente di un messaggio o di una chat passa al successivo (seconda revisione)', () => {
    const scritture = (...ids: string[]) => ({ text: 'Scrivo.', model: 'calm-test', finishReason: 'tool_calls' as const,
        toolCalls: ids.map((id) => ({ id, name: 'document_create', arguments: { title: `Titolo ${id}`, format: 'txt', content: `contenuto ${id}` } })) })
    const fine = { text: 'Fatto.', model: 'calm-test', finishReason: 'stop' as const }
    const inAttesaPer = (c: ReturnType<typeof vita>, sessione: string) => c.pendingToolAuthorizations.value.filter((p) => p.session_id === sessione)
    async function pronto(repository = createMemoryChatRepository(), state = preferenze(), setShell?: (patch: object) => Promise<void>) {
        const uno = vita(repository, state, setShell)
        await uno.init()
        await uno.selectModel('openai:calm-test')
        return uno
    }
    const NESSUNA_REVOCA = { tutti: null, strumenti: new Map<string, string | null>() }
    const pianoDelTurno = (chat: string) => ({ ...talosBuildPlan('p1', [{ id: 's1', tool: 'document_create', title: 'doc', input: {}, digest: '',
        security: TALOS_TOOL_SECURITY_FALLBACK, actions: ['write'], allowed: true, asks: true, critical: false }], TALOS_EMPTY_CHAIN, 'turn'),
    state: 'approved' as const, matchArguments: false })

    it('R224-CH-10 (E5) «Per questa richiesta» a una di due richieste sorelle, l’altra in attesa: il messaggio dopo chiede di nuovo', async () => {
        const uno = await pronto()
        provider.complete.mockResolvedValueOnce(scritture('a1', 'a2')).mockResolvedValue(fine)
        await uno.send('Scrivi due documenti.')
        await asciuga()
        const chatA = uno.chat.activeSession.value!.id
        const [prima] = inAttesaPer(uno, chatA)
        void uno.decideToolAuthorization(prima.request_id, 'allow_turn')
        await asciuga()
        uno.dismissToolAuthorization()
        expect(inAttesaPer(uno, chatA)).toHaveLength(1)
        provider.complete.mockReset().mockResolvedValueOnce(scritture('a3')).mockResolvedValue(fine)
        await uno.send('Adesso un altro documento, diverso.')
        await asciuga()
        expect(inAttesaPer(uno, chatA), 'il sì «per questa richiesta» ha aperto l’attrezzo nel messaggio dopo').toHaveLength(2)
        expect(talosPlanFor(chatA)).toBeNull()
    }, 20_000)

    it('R224-CH-11 (E6, K2) un piano nato nel giro che poi cade non sopravvive al giro', async () => {
        const uno = await pronto()
        await uno.send('Prima conversazione.')
        const chatA = uno.chat.activeSession.value!.id
        let nato = false
        provider.complete.mockReset().mockImplementation(async () => {
            talosSetPlan(chatA, pianoDelTurno(chatA), NESSUNA_REVOCA)
            nato = talosPlanFor(chatA) !== null
            throw new Error('Il fornitore non risponde')
        })
        await uno.send('Questo giro cade.').catch(() => undefined)
        await asciuga()
        expect(nato).toBe(true)
        expect(talosPlanFor(chatA), 'il piano del turno è sopravvissuto al giro in errore').toBeNull()
    })

    it('R224-CH-12 (E7, K3) una continuazione che finisce senza giro (ricevuta già sul disco) chiude il piano', async () => {
        const repository = createMemoryChatRepository()
        const uno = await pronto(repository)
        provider.complete.mockResolvedValueOnce(scritture('a1')).mockResolvedValue(fine)
        await uno.send('Scrivi il documento.')
        await asciuga()
        const chatA = uno.chat.activeSession.value!.id
        const [r] = inAttesaPer(uno, chatA)
        await repository.appendMessage({ id: 'ricevuta', session_id: chatA, role: 'assistant', content: 'già fatto', state: 'persisted', created_at: ORA,
            metadata: { tool_authorization_checkpoint_id: r.checkpoint_id } } as never)
        const chiamate = provider.complete.mock.calls.length
        await uno.decideToolAuthorization(r.request_id, 'allow_turn')
        await asciuga()
        expect(provider.complete.mock.calls.length).toBe(chiamate)
        expect(talosPlanFor(chatA), 'il piano è sopravvissuto alla continuazione senza giro').toBeNull()
    })

    /*
     * ⛔ Quarta revisione privacy 0.1.54 (Q8, mutanti 1 e 2): i due paracadute del piano, ciascuno da solo.
     */
    it('R224-CH-17 (Q8-1) il piano approvato dal foglio del piano vale per QUEL messaggio e non per un altro', async () => {
        const state = preferenze()
        Object.assign(state.agent_tools, { library_export: true })
        Object.assign(state.shell, { library_access: 'allow' })
        // «Sempre» già dato a library_export: niente schede, e due passi R2 che avrebbero chiesto aprono il foglio del piano
        Object.assign(state, { tool_authorizations: { schema_version: 1, revision: 1, grants: {
            library_export: { schema_version: 1, tool: 'library_export', scope: 'device', actions: ['read', 'write'], granted_at: ORA },
        } } })
        const uno = await pronto(createMemoryChatRepository(), state)
        await uno.send('Prima conversazione.')
        const chatA = uno.chat.activeSession.value!.id
        const ricordi = { text: 'Ricordo.', model: 'calm-test', finishReason: 'tool_calls' as const,
            toolCalls: ['m1', 'm2'].map((id) => ({ id, name: 'library_export', arguments: { reference: `file-${id}` } })) }
        let pianoVisto: ReturnType<typeof talosPlanFor> = null
        provider.complete.mockReset().mockResolvedValueOnce(ricordi).mockImplementation(async () => {
            pianoVisto = talosPlanFor(chatA)
            return fine
        })
        const invio = uno.send('Salva i due file sul telefono.')
        await vi.waitFor(() => expect(uno.planRequest.value).not.toBeNull(), { timeout: 10_000, interval: 10 })
        uno.answerPlan(uno.planRequest.value!.steps.map((passo) => passo.id))
        await invio
        await asciuga()
        expect(pianoVisto, 'il piano approvato non era in vigore nel giro dopo').not.toBeNull()
        const piano = pianoVisto as unknown as NonNullable<ReturnType<typeof talosPlanFor>>
        expect(piano.turnSendId, 'il piano del foglio non è legato al messaggio').toEqual(expect.any(String))
        talosSetPlan(chatA, piano, NESSUNA_REVOCA)
        expect(talosPlanFor(chatA)).not.toBeNull()
        expect(await talosPlanForTurn(chatA, 'un-altro-messaggio'), 'il piano del foglio vale per un altro messaggio').toBeNull()
    }, 20_000)

    it('R224-CH-18 (Q8-2) un piano «turn» rimasto aperto (giro interrotto) si chiude quando parte un messaggio nuovo', async () => {
        const uno = await pronto()
        await uno.send('Prima conversazione.')
        const chatA = uno.chat.activeSession.value!.id
        // Un piano del turno senza messaggio legato, come lo lascia un giro interrotto prima della sua fine
        talosSetPlan(chatA, pianoDelTurno(chatA), NESSUNA_REVOCA)
        expect(talosPlanFor(chatA)).not.toBeNull()
        provider.complete.mockReset().mockResolvedValueOnce(scritture('b1')).mockResolvedValue(fine)
        await uno.send('Scrivi un documento.')
        await asciuga()
        expect(inAttesaPer(uno, chatA), 'il piano rimasto aperto ha coperto il messaggio nuovo').toHaveLength(1)
    }, 20_000)

    it('R224-CH-13 (E8) «Apri in TALOS» verso un’altra chat passa dalla schermata: la foto della bozza di A non arriva in B', async () => {
        const uno = await pronto()
        await uno.send('Chat B.')
        const chatB = uno.chat.activeSession.value!.id
        await nuovaChatDallaSchermata(uno)
        await uno.send('Chat A.')
        expect(await uno.attachments.attachExisting(fileDelVault('foto-privata-di-a', 'foto-privata-di-a.png', 'image/png'))).toBe(true)
        const orchestratore = {
            newSession: vi.fn(), renameSession: vi.fn(), deleteSession: vi.fn(),
            selectSession: vi.fn(async (id: string) => { uno.attachments.setAside(); await uno.selectSession(id) }),
        }
        uno.sessionLifecycle.register(orchestratore)
        await talosConsegnaLaSessione(uno, { currentRoute: { value: { name: 'chat' } }, push: async () => undefined }, chatB)
        expect(uno.chat.activeSession.value!.id).toBe(chatB)
        expect(orchestratore.selectSession).toHaveBeenCalledWith(chatB)
        expect(uno.attachments.items, 'la foto della bozza di A è nel compositore di B').toEqual([])
    })

    for (const via of ['deleteVaultFile', 'deleteVaultFiles'] as const) it(`R224-CH-14 (E10) la foto del sì cancellata dal pannello dei file (${via}): la prossima immagine chiede`, async () => {
        const uno = await pronto()
        await uno.send('Prima conversazione.')
        const scelta = uno.attachments.selectFiles()
        await asciuga()
        await uno.answerImageConsent('once')
        await scelta
        const foto = uno.attachments.items[0].vaultFileId!
        await (via === 'deleteVaultFile' ? uno.attachments.deleteVaultFile(foto) : uno.attachments.deleteVaultFiles([foto]))
        expect(uno.attachments.items).toEqual([])
        expect(await uno.attachments.attachExisting(fileDelVault('vecchia', 'vecchia.png', 'image/png'))).toBe(true)
        const invio = uno.send('Descrivi questa immagine.')
        await asciuga()
        expect(uno.imageConsentRequest.value, 'il sì alla foto cancellata vale per un’altra immagine').not.toBeNull()
        await uno.answerImageConsent('deny')
        expect(await invio).toBe(false)
    })

    it('R224-CH-15 (R5) la chat cambia mentre «Sempre» si salva: la foto scelta in A non entra nel vassoio di B', async () => {
        const state = preferenze()
        let tieni: Promise<void> | null = null
        const uno = await pronto(createMemoryChatRepository(), state, async (patch) => { if (tieni) await tieni; Object.assign(state.shell, patch) })
        await uno.send('Prima conversazione.')
        const scelta = uno.attachments.selectFiles()
        await asciuga()
        expect(uno.imageConsentRequest.value).not.toBeNull()
        let libera: () => void = () => {}
        tieni = new Promise<void>((ok) => { libera = ok })
        const risposta = uno.answerImageConsent('allow')
        await asciuga()
        await nuovaChatDallaSchermata(uno)
        libera()
        await risposta
        await scelta
        await asciuga()
        expect(uno.attachments.items, 'la foto scelta in A è entrata nel vassoio di B').toEqual([])
    })

    /*
     * ⛔ Terza revisione privacy 0.1.54 (A2 ALTO, prova E11): il «Per questa richiesta» dato a una richiesta del messaggio 1
     * non copre le azioni della continuazione del messaggio 2. Le due vie: con `allow_turn` (il difetto) e con `allow_once`
     * (il controllo) l'azione b2 deve chiedere.
     */
    for (const via of ['allow_turn', 'allow_once'] as const) it(`R224-CH-16 (E11) il sì del messaggio 1 (${via}) non vale nella continuazione del messaggio 2`, async () => {
        // gli argomenti come li dà il fornitore vero (testo JSON): la continuazione li rilegge dal checkpoint
        const scritture = (...ids: string[]) => ({ text: 'Scrivo.', model: 'calm-test', finishReason: 'tool_calls' as const,
            toolCalls: ids.map((id) => ({ id, name: 'document_create', arguments: JSON.stringify({ title: `Titolo ${id}`, format: 'txt', content: `contenuto ${id}` }) })) })
        const uno = await pronto()
        provider.complete.mockReset().mockResolvedValueOnce(scritture('a1', 'a2')).mockResolvedValue(fine)
        await uno.send('Scrivi due documenti.')
        await asciuga()
        const chatA = uno.chat.activeSession.value!.id
        provider.complete.mockReset().mockResolvedValueOnce(scritture('b1')).mockResolvedValueOnce(scritture('b2')).mockResolvedValue(fine)
        await uno.send('Scrivine un terzo.')
        await asciuga()
        const [a1, a2, b1] = inAttesaPer(uno, chatA)
        expect([a1, a2, b1].map((r) => (r.input as { title: string }).title)).toEqual(['Titolo a1', 'Titolo a2', 'Titolo b1'])
        await uno.decideToolAuthorization(a1.request_id, via)
        await asciuga()
        uno.dismissToolAuthorization()
        expect(inAttesaPer(uno, chatA).map((r) => r.request_id)).toEqual([a2.request_id, b1.request_id])
        await uno.decideToolAuthorization(b1.request_id, 'allow_once')
        await asciuga()
        await asciuga()
        const titoli = inAttesaPer(uno, chatA).map((r) => (r.input as { title: string }).title).sort()
        expect(titoli, `b2 è passata senza domanda col sì del messaggio 1 (${via})`).toEqual(['Titolo a2', 'Titolo b2'])
    }, 20_000)
})
