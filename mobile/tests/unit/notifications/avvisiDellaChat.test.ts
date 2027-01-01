// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { reactive } from 'vue'
import { createChatController, type ChatControllerDeps } from '@/stores/chatController'
import { createMemoryChatRepository } from '@/repositories/memoryChatRepository'
import { talosAnteprimaPerNotifica } from '@/lib/notifications/testoNotifica'
import { TALOS_TOOL_LABEL_KEYS } from '@/lib/tools/toolLabels'
import type { TalosNotificationEvent } from '@/lib/notifications/notificationCentre'
import { talosTestT } from '../../helpers/talosTestI18n'
import { TALOS_EMPTY_TOOL_AUTHORIZATIONS } from '@/lib/tools/toolAuthorizations'
import { TalosMobileProviderError } from '@/lib/chat/providerErrors'
import { TALOS_EPHEMERAL_SESSION_PREFIX } from '@/lib/chat/ephemeralSession'
import type { TalosProviderStreamHandlers } from '@/lib/chat/providerContracts'
import { talosAvvisaRispostaFallita } from '@/services/avvisiDellaChat'

/*
 * Riga 343, giro sul tablet con la copia 374 (31/12/2026): le parole che escono dalla chat verso la tendina. Controller, store
 * e ciclo degli strumenti sono quelli veri; si simulano solo il fornitore e il centro degli avvisi, cioè i due confini.
 */
const provider = vi.hoisted(() => ({ complete: vi.fn(), flusso: null as null | ((...dati: unknown[]) => Promise<unknown>) }))
vi.mock('@/lib/chat/providerRegistry', async (importOriginal) => ({
    loadOpenAiCompatible: (await importOriginal<typeof import('@/lib/chat/providerRegistry')>()).loadOpenAiCompatible,
    providerAdapterFor: (id: string) => ({
        provider: id, requiresSecret: false, requiresEndpoint: false,
        listModels: async () => ({ provider: id, models: [{
            id: `modello-${id}`, provider: id, displayName: `Modello ${id}`,
            chatCompatibility: 'supported', inputModalities: ['text'],
            outputModalities: ['text'], supportedParameters: ['tools'],
        }] }),
        complete: provider.complete,
        ...(provider.flusso ? { streamComplete: provider.flusso } : {}),
    }),
}))
vi.mock('@/services/localEngine', () => ({ talosWarmLocalModel: vi.fn(async () => ({ opened: true, ms: 0 })) }))
const centro = vi.hoisted(() => ({ avvisa: vi.fn() }))
vi.mock('@/stores/notificationCentre', async (importOriginal) => ({
    ...await importOriginal<typeof import('@/stores/notificationCentre')>(),
    talosNotify: centro.avvisa,
}))

const t = talosTestT('it')
const controllers: ReturnType<typeof createChatController>[] = []
async function chatPronta() {
    const repository = createMemoryChatRepository()
    const state = reactive({
        composer_defaults: { model_profile_id: null, effort: 'off', thinking: false },
        model_lab: { schema_version: 1, manual_models: [], model_overrides: {}, provider_runtime: {}, probe_results: {} },
        tone: { preset: 'balanced' },
        shell: { library_context_enabled: false, library_autosave_generated: false },
        search: { source: null, endpoint: null },
        tools: { read: 'allow', write: 'ask', outbound: 'deny' },
        agent_tools: { time_now: true },
        tool_authorizations: TALOS_EMPTY_TOOL_AUTHORIZATIONS,
        local_engine_probe: { consent: 'declined' },
    })
    const controller = createChatController({
        translate: t, chatRepository: repository,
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
    await controller.selectModel(controller.profiles.value.find((p) => p.provider === 'openai')!.id)
    return { controller, repository }
}
const avvisi = () => centro.avvisa.mock.calls.map(([evento]) => evento as TalosNotificationEvent).filter((e) => e.channel === 'chat')
const unAvviso = async () => {
    await vi.waitFor(() => expect(avvisi()).toHaveLength(1), { timeout: 4000, interval: 5 })
    return avvisi()[0]!
}
const risposta = (text: string) => ({ text, model: 'modello-openai', finishReason: 'stop' })
const chiede = (text: string) => ({ text, toolCalls: [{ id: 'c1', name: 'time_now', arguments: '{}' }], finishReason: 'tool_calls' })

beforeEach(() => {
    provider.complete.mockReset()
    provider.flusso = null
    centro.avvisa.mockReset()
})
afterEach(() => { controllers.splice(0).forEach((c) => c.dispose()) })

describe('l’avviso di una risposta pronta', () => {
    it('AVVISO-01 dopo uno strumento dice solo la risposta finale; nella chat resta tutto', async () => {
        const { controller, repository } = await chatPronta()
        provider.complete
            .mockResolvedValueOnce(chiede('Let me call tool_details first, then web_search.'))
            .mockResolvedValueOnce(risposta('A Matera domani c’è il sole.'))
        await controller.send('che tempo fa?')
        expect(provider.complete).toHaveBeenCalledTimes(2)
        expect((await unAvviso()).body).toBe('A Matera domani c’è il sole.')
        const righe = await repository.listMessages(controller.chat.activeSession.value!.id)
        expect(righe.at(-1)!.content).toContain('Let me call')
    })

    it('AVVISO-02 anche un passo intermedio in parole normali resta fuori', async () => {
        const { controller } = await chatPronta()
        provider.complete.mockResolvedValueOnce(chiede('L’utente vuole l’ora, quindi guardo.')).mockResolvedValueOnce(risposta('Sono le nove.'))
        await controller.send('che ore sono?')
        expect((await unAvviso()).body).toBe('Sono le nove.')
    })

    it('AVVISO-03 un giro solo: la risposta intera, come prima', async () => {
        const { controller } = await chatPronta()
        provider.complete.mockResolvedValueOnce(risposta('Eccomi, dimmi pure.'))
        await controller.send('ciao')
        expect(await unAvviso()).toMatchObject({ body: 'Eccomi, dimmi pure.', weight: 'away', key: `chat:${controller.chat.activeSession.value!.id}` })
    })
})

describe('i nomi interni nel testo finale', () => {
    const pronta = t('workNotification.replyReady')
    const parole = (testo: string, nomi: string[] = []) => talosAnteprimaPerNotifica('c1', testo, t, nomi)

    it('AVVISO-04 un nome interno fa dire la frase semplice, comunque sia scritto', async () => {
        for (const nome of Object.keys(TALOS_TOOL_LABEL_KEYS).filter((n) => n.includes('_'))) {
            expect(await parole(`Let me call ${nome} now.`), nome).toBe(pronta)
        }
        for (const testo of [
            'Uso `web_search`.', 'Uso **tool_details**.', 'Uso tool\\_details.', 'WEB_SEARCH non va.', 'Ho usato web_search_20250305.',
            'library_search non ha trovato niente.', 'Chiamo mcp__github__create_issue.', 'Chiamo dynamic:conta-spese.', 'Chiamo `naviga`.', 'naviga({"url":"x"})',
            `${'parola '.repeat(40)} poi web_search`, '<think>The user wants</think>', '<think>non chiuso',
        ]) expect(await parole(testo), testo).toBe(pronta)
        expect(await parole('Ho chiesto a notion_cerca.', ['notion_cerca'])).toBe(pronta)
        expect(await parole('<think>The user wants the sun</think>\n\nC’è il sole.')).toBe('C’è il sole.')
    })

    it('AVVISO-05 AL CONTRARIO: parole vere che somigliano a un nome interno restano com’erano', async () => {
        for (const testo of [
            'Ho fatto una web search e ti ho messo i dettagli.', 'Your tool details are ready: 3 drills, 2 saws.',
            'Il file si chiama spese_casa_2026.pdf.', 'Rinomina la colonna in data_nascita.', 'Una nave naviga verso Bari.',
            'Scrivi a mario_rossi@example.com.', 'The library search desk opens at nine.', 'Memory search is a skill you can train.',
            'Il pacchetto si chiama my_web_searcher.', 'Usa la variabile MAX_RETRY.', 'La cartella è note_create_ieri.',
            'Il tema è dynamic: cambia con l’ora.', 'Naviga con calma (verso sud).',
        ]) expect(await parole(testo, ['naviga', 'time_now'])).toBe(testo)
    })
})

/** Una risposta fallita del tutto non avvisava: l'avviso stava solo sulla strada riuscita. */
describe('l’avviso di una risposta fallita', () => {
    const NON_FINITA = 'Non sono riuscito a finire la risposta. Apri la chat per riprovare.'
    const cade = (messaggio: string, status?: number) => new TalosMobileProviderError({
        provider: 'openai', operation: 'complete', message: messaggio, ...(status ? { status } : {}),
    })
    /** Scrive un pezzo e poi cade, come fa un fornitore vero a metà risposta: `quando` dice il momento. */
    const scriveECade = (errore: Error, quando: (segnale?: AbortSignal) => Promise<void> = async () => {}) => async (...dati: unknown[]) => {
        const flusso = dati.find((d): d is TalosProviderStreamHandlers => typeof (d as TalosProviderStreamHandlers)?.onChunk === 'function')!
        flusso.onChunk('Le tappe sono tre')
        await quando(flusso.signal)
        throw errore
    }

    it('AVVISO-06 avvisa una volta con parole semplici, mai col codice o col testo del fornitore', async () => {
        const { controller } = await chatPronta()
        provider.complete.mockRejectedValue(cade('{"error":{"code":"insufficient_quota"}} HTTP 429 sk-abc', 429))
        await controller.send('ciao')
        const avviso = await unAvviso()
        const id = controller.chat.activeSession.value!.id
        expect(avviso).toMatchObject({ body: NON_FINITA, weight: 'away', key: `chat:${id}`, surface: `chat:${id}`, title: 'ciao' })
        expect(JSON.stringify(avviso)).not.toMatch(/429|quota|sk-abc|HTTP/)
        await new Promise((fatto) => setTimeout(fatto, 30))
        expect(avvisi()).toHaveLength(1)
    })

    it('AVVISO-07 senza rete lo dice, e dice «salvo» solo se qualcosa era stato scritto', async () => {
        const { controller } = await chatPronta()
        const senzaRete = cade('Unable to resolve host "api.openai.com"')
        provider.complete.mockRejectedValueOnce(senzaRete)
        await controller.send('ciao')
        expect((await unAvviso()).body).toBe('Mi sono fermato: la rete non c’è.')
        centro.avvisa.mockReset()
        provider.flusso = scriveECade(senzaRete)
        await controller.send('riprova')
        expect((await unAvviso()).body).toBe('Mi sono fermato: la rete non c’è. Quello che ho scritto è salvo.')
    })

    it('AVVISO-08 se la persona ha premuto Stop non arriva niente, nemmeno quando il fornitore risponde con un errore suo', async () => {
        for (const nome of ['AbortError', 'Error']) {
            const { controller } = await chatPronta()
            const partito = vi.fn()
            provider.flusso = scriveECade(Object.assign(new Error('Socket closed'), { name: nome }), (segnale) => new Promise((fatto) => {
                segnale!.addEventListener('abort', () => fatto())
                partito()
            }))
            const invio = controller.send('ciao')
            await vi.waitFor(() => expect(partito).toHaveBeenCalled())
            controller.chat.stopStreaming()
            await invio
            await new Promise((fatto) => setTimeout(fatto, 30))
            expect(avvisi(), nome).toEqual([])
        }
    })

    it('AVVISO-10 dopo Stop il modello sul dispositivo consegna il testo a metà come una risposta: nessun avviso di risposta pronta', async () => {
        const { controller } = await chatPronta()
        const partito = vi.fn()
        provider.flusso = async (...dati: unknown[]) => {
            const flusso = dati.find((d): d is TalosProviderStreamHandlers => typeof (d as TalosProviderStreamHandlers)?.onChunk === 'function')!
            flusso.onChunk('Le tappe sono tre')
            await new Promise<void>((fatto) => { flusso.signal!.addEventListener('abort', () => fatto()); partito() })
            return { text: 'Le tappe sono tre', finishReason: 'stop', toolCalls: [] }
        }
        const invio = controller.send('ciao')
        await vi.waitFor(() => expect(partito).toHaveBeenCalled())
        controller.chat.stopStreaming()
        await invio
        await new Promise((fatto) => setTimeout(fatto, 30))
        expect(avvisi()).toEqual([])
    })

    it('AVVISO-09 le parole: modello sul dispositivo, chat temporanea, inglese', async () => {
        const chiama = async (dati: Partial<Parameters<typeof talosAvvisaRispostaFallita>[0]>, lingua: 'it' | 'en' = 'it') => {
            centro.avvisa.mockReset()
            talosAvvisaRispostaFallita({ id: 'c1', sessioni: [{ id: 'c1', title: 'Viaggio a Matera' }], errore: new Error('Unable to resolve host'), modello: 'openai:x', salvo: false, ...dati }, talosTestT(lingua))
            return avvisi()[0]!
        }
        expect(await chiama({ modello: 'local:qwen' })).toMatchObject({ title: 'Viaggio a Matera', body: NON_FINITA })
        expect(await chiama({ errore: new Error('boom'), salvo: true })).toMatchObject({ body: `${NON_FINITA} Quello che ho scritto è salvo.` })
        expect(await chiama({ id: `${TALOS_EPHEMERAL_SESSION_PREFIX}1`, sessioni: [{ id: `${TALOS_EPHEMERAL_SESSION_PREFIX}1`, title: 'Segreto' }] })).toMatchObject({ title: 'Chat temporanea' })
        expect(await chiama({ salvo: true }, 'en')).toMatchObject({ body: 'I stopped: there is no network. What I wrote is saved.' })
    })
})
