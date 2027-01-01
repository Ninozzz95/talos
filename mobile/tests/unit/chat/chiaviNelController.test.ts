// @vitest-environment jsdom
// Riga 160, il cablaggio di chatController: le chiavi che la Chat conosce in un giro (la chiave del modello e, dalla revisione F2,
// tutti i segreti del telefono, `chiaviDellaChat` + `everyStoredSecretValue`) arrivano davvero al controllo del nucleo su `naviga`, `web_search`, la ricerca approfondita (raccolta e
// ri-verifica) e le schede delle fonti; un portachiavi che non risponde chiude ogni via; nessun valore di chiave finisce nel registro.
// Controller, toolset, attrezzi del web, archivio e porte della ricerca veri; finti solo il fornitore, la rete, il portachiavi e i
// pezzi pesanti della ricerca. Chiavi finte. Concorrenti: Hermes `tools/web_tools_extract.py:102` (rifiuta per forma).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { reactive } from 'vue'
import { createChatController, type ChatControllerDeps } from '@/stores/chatController'
import { createMemoryChatRepository } from '@/repositories/memoryChatRepository'
import { talosTestT } from '../../helpers/talosTestI18n'
import { TALOS_EMPTY_TOOL_AUTHORIZATIONS } from '@/lib/tools/toolAuthorizations'
import { TALOS_DEFAULT_TOOL_PERMISSIONS, executeTalosTool } from '@/lib/tools/executor'
import { createTalosWebTools, type TalosWebToolSources } from '@/lib/search/webTools'
import {
    FRASE_CHIAVE_NEL_TESTO, FRASE_CHIAVE_NELLA_RICERCA, FRASE_CHIAVI_ILLEGGIBILI_RICERCA, FRASE_CHIAVI_ILLEGGIBILI_TESTO,
    MOTIVO_CHIAVE_NELLA_FONTE,
} from '@/lib/search/chiaviNegliIndirizzi'
import { __resetTalosDeviceLogForTests, talosDeviceIssues } from '@/lib/talosDeviceLog'

const CHIAVE_MODELLO = 'sk-modello-finto-0123456789abcdefXYZ'
const CHIAVE_RICERCA = 'ricerca-finta-ABCDEF0123456789qrs'
/** F2: la chiave di un ALTRO fornitore salvata sul telefono (non quello del giro). */
const CHIAVE_ALTRO = 'sk-altro-fornitore-finto-0123456789ab'

const spie = vi.hoisted(() => ({
    complete: vi.fn(),
    portachiavi: vi.fn(),
    tutti: vi.fn(),
    toolsetDeps: [] as Record<string, unknown>[],
    archivioInput: [] as Record<string, unknown>[],
    cerca: vi.fn(),
    leggi: vi.fn(),
    leggiFoto: vi.fn(),
    schede: vi.fn(),
    runtimeDeps: [] as Record<string, unknown>[],
    raccogli: vi.fn(),
    ricontrolla: vi.fn(),
}))
vi.mock('@/lib/chat/providerRegistry', async (originale) => ({
    loadOpenAiCompatible: (await originale<typeof import('@/lib/chat/providerRegistry')>()).loadOpenAiCompatible,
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
vi.mock('@/lib/device/devicePlugin', () => ({ createTalosDeviceSources: vi.fn(() => null) }))
vi.mock('@/lib/device/notificationSources', () => ({ createTalosNotificationSources: vi.fn(() => null) }))
vi.mock('@/services/secureKeyStore', async (originale) => ({
    ...await originale<typeof import('@/services/secureKeyStore')>(),
    getProviderKey: spie.portachiavi,
    everyStoredSecretValue: spie.tutti,
}))
vi.mock('@/lib/tools/toolset', async (originale) => {
    const vero = await originale<typeof import('@/lib/tools/toolset')>()
    return {
        ...vero,
        createTalosToolset: (deps: Parameters<typeof vero.createTalosToolset>[0]) => {
            spie.toolsetDeps.push(deps as unknown as Record<string, unknown>)
            return vero.createTalosToolset(deps)
        },
    }
})
vi.mock('@/lib/search/webSourceArchive', async (originale) => {
    const vero = await originale<typeof import('@/lib/search/webSourceArchive')>()
    return {
        ...vero,
        createTalosWebSourceArchive: (input: Parameters<typeof vero.createTalosWebSourceArchive>[0]) => {
            spie.archivioInput.push(input as unknown as Record<string, unknown>)
            return vero.createTalosWebSourceArchive(input)
        },
    }
})
vi.mock('@/services/webSearchRuntime', async (originale) => ({
    ...await originale<typeof import('@/services/webSearchRuntime')>(),
    runTalosSearch: spie.cerca,
    readTalosPage: spie.leggi,
    readTalosWebImage: spie.leggiFoto,
}))
vi.mock('@/services/sourceCardService', () => ({ captureTalosSourceCards: spie.schede }))
vi.mock('@/services/longRunKeeper', () => ({ createTalosRunKeeper: () => ({ engage() {}, release() {}, describe() {} }) }))
vi.mock('@/services/researchRuntime', () => ({
    createTalosResearchRuntime: (deps: Record<string, unknown>) => {
        spie.runtimeDeps.push(deps)
        return {
            all: async () => [{
                id: 'run-1', question: 'meteo',
                steps: [{ kind: 'synthesise', state: 'done', resultRef: 'rapporto-1' }],
            }],
        }
    },
}))
vi.mock('@/lib/research/researchCollector', () => ({ talosResearchCollect: spie.raccogli }))
vi.mock('@/lib/research/researchRecheck', () => ({ talosResearchRecheckReport: spie.ricontrolla }))
vi.mock('@/lib/research/researchReport', async (originale) => ({
    ...await originale<typeof import('@/lib/research/researchReport')>(),
    talosResearchParseReport: () => ({ sources: [] }),
}))
vi.mock('@/lib/research/researchRecheckDocument', () => ({ talosResearchRecheckDocument: () => 'ricontrollo' }))

const controllers: ReturnType<typeof createChatController>[] = []
const console$ = ['log', 'info', 'warn', 'error', 'debug'] as const
let spieConsole: ReturnType<typeof vi.spyOn>[] = []

beforeEach(() => {
    spie.toolsetDeps.length = 0
    spie.archivioInput.length = 0
    spie.runtimeDeps.length = 0
    for (const s of [spie.cerca, spie.leggi, spie.leggiFoto, spie.schede, spie.raccogli, spie.ricontrolla, spie.portachiavi, spie.tutti]) s.mockReset()
    spie.complete.mockReset().mockResolvedValue({ text: 'Fatto.', model: 'calm-test', finishReason: 'stop', usage: { prompt_tokens: 1, completion_tokens: 1 } })
    spie.cerca.mockResolvedValue([{ title: 'Meteo', url: 'https://example.org/meteo', snippet: 'sole' }])
    spie.leggi.mockResolvedValue({ url: 'https://example.org/meteo', title: 'Meteo', text: 'sole a Messina' })
    spie.portachiavi.mockImplementation(async (nome: string) => (nome === 'search.searxng' ? CHIAVE_RICERCA : null))
    spie.tutti.mockImplementation(async () => [CHIAVE_RICERCA, CHIAVE_ALTRO])
    __resetTalosDeviceLogForTests()
    spieConsole = console$.map((livello) => vi.spyOn(console, livello))
})
afterEach(() => {
    // Nessun valore di chiave nel registro: né in console, né nel registro del dispositivo.
    const scritto = JSON.stringify([...spieConsole.map((s) => s.mock.calls.map((args) => args.map(String))), talosDeviceIssues()])
    spieConsole.forEach((s) => s.mockRestore())
    controllers.splice(0).forEach((c) => c.dispose())
    expect(scritto).not.toContain(CHIAVE_MODELLO)
    expect(scritto).not.toContain(CHIAVE_RICERCA)
})

function setup(fonte = 'searxng', modello: string | null = null, request = vi.fn(async (): Promise<unknown> => { throw new Error('Rete vietata') }), autore: string | null = null) {
    const state = reactive({
        composer_defaults: { model_profile_id: modello, effort: 'off', thinking: false },
        model_lab: { schema_version: 1, manual_models: [], model_overrides: {}, provider_runtime: {}, probe_results: {} },
        tone: { preset: 'balanced' }, shell: { library_context_enabled: false, library_autosave_generated: false },
        search: { source: fonte, endpoint: 'https://ricerca.invalid' }, tools: { read: 'allow', write: 'ask', outbound: 'deny' },
        agent_tools: { time_now: true, notes_find: true, web_search: true }, tool_authorizations: TALOS_EMPTY_TOOL_AUTHORIZATIONS,
        local_engine_probe: { consent: 'declined' }, research_models: { author: autore, judge: null },
    })
    const chatRepository = createMemoryChatRepository()
    // La ri-verifica rilegge il rapporto dalla Libreria: qui basta che ci sia.
    chatRepository.getVaultFile = (async () => ({ extracted_text: 'rapporto' })) as unknown as typeof chatRepository.getVaultFile
    const getKey = vi.fn(async () => CHIAVE_MODELLO)
    const deps = {
        translate: talosTestT('en'), chatRepository,
        transport: { request },
        hasKey: async () => true, getKey, getEndpoint: async () => null,
        settings: {
            state, hydrate: async () => {},
            setComposerDefaults: vi.fn(async (patch) => Object.assign(state.composer_defaults, patch)),
            setShell: vi.fn(async (patch) => Object.assign(state.shell, patch)), effectiveToolPermissions: () => state.tools,
        },
    } as unknown as ChatControllerDeps
    const controller = createChatController(deps)
    controllers.push(controller)
    return { controller, getKey }
}

/** Le fonti del web che il controller costruisce in un giro vero, prese dalla porta del toolset. */
async function fontiDelGiro(...scelte: Parameters<typeof setup>): Promise<TalosWebToolSources> {
    const { controller } = setup(...scelte)
    await controller.init()
    await controller.send('cerca il meteo di Messina')
    const toolsetDeps = spie.toolsetDeps.at(-1) as { web?: () => TalosWebToolSources | null } | undefined
    const fonti = toolsetDeps?.web?.()
    if (!fonti) throw new Error('il controller non ha dato le fonti del web')
    return fonti
}

function permessi() {
    return {
        permissions: { ...TALOS_DEFAULT_TOOL_PERMISSIONS, write: 'allow' as const, outbound: 'allow' as const },
        isToolEnabled: () => true,
        requestConsent: vi.fn(async () => { throw new Error('mai chiedere') }),
        audit: vi.fn(async () => {}),
        context: { sessionId: 'session-1' },
    }
}

async function usa(fonti: TalosWebToolSources, nome: 'naviga' | 'web_search', input: Record<string, unknown>) {
    const attrezzo = createTalosWebTools(fonti).find((tool) => tool.name === nome)
    if (!attrezzo) throw new Error(`manca ${nome}`)
    const esito = await executeTalosTool(attrezzo, input, permessi() as never)
    expect(String(esito.content)).not.toContain(CHIAVE_MODELLO)
    expect(String(esito.content)).not.toContain(CHIAVE_RICERCA)
    return esito
}

const attesa = () => new Promise((fatto) => setTimeout(fatto, 0))

describe('CHIAVI-CTRL — le chiavi della Chat arrivano al controllo, dal controller vero', () => {
    it('CHIAVI-CTRL-01 knownKeys del giro = la chiave del modello e tutti i segreti del telefono (F2)', async () => {
        const fonti = await fontiDelGiro()
        expect(fonti.knownKeys).toBeTypeOf('function')
        expect(await fonti.knownKeys!()).toEqual([CHIAVE_MODELLO, CHIAVE_RICERCA, CHIAVE_ALTRO])
        expect(spie.tutti).toHaveBeenCalled()
    })

    it.each([
        ['del modello', CHIAVE_MODELLO],
        ['della ricerca', CHIAVE_RICERCA],
    ])('CHIAVI-CTRL-02 naviga e web_search con la chiave %s: fermi prima della rete', async (_quale, chiave) => {
        const fonti = await fontiDelGiro()
        const n = await usa(fonti, 'naviga', { url: `https://example.org/p?k=${chiave}` })
        expect(n.ok).toBe(false)
        expect(n.content).toBe(`blocked: ${FRASE_CHIAVE_NEL_TESTO}`)
        expect(spie.leggi).not.toHaveBeenCalled()
        const r = await usa(fonti, 'web_search', { query: `meteo ${chiave}` })
        expect(r.ok).toBe(false)
        expect(r.content).toBe(`blocked: ${FRASE_CHIAVE_NELLA_RICERCA}`)
        expect(spie.cerca).not.toHaveBeenCalled()
    })

    it('CHIAVI-CTRL-03 senza chiavi dentro, naviga e web_search vanno in rete (nessun falso rifiuto)', async () => {
        const fonti = await fontiDelGiro()
        expect((await usa(fonti, 'web_search', { query: 'meteo Messina' })).ok).toBe(true)
        expect(spie.cerca).toHaveBeenCalledWith('searxng', expect.anything(), 'meteo Messina', expect.any(Number))
        expect((await usa(fonti, 'naviga', { url: 'https://example.org/meteo' })).ok).toBe(true)
        expect(spie.leggi).toHaveBeenCalledWith('https://example.org/meteo')
    })

    it('CHIAVI-CTRL-04 portachiavi che non risponde: naviga e web_search chiusi', async () => {
        const fonti = await fontiDelGiro()
        spie.tutti.mockImplementation(async () => { throw new Error(`portachiavi chiuso ${CHIAVE_RICERCA}`) })
        const n = await usa(fonti, 'naviga', { url: 'https://example.org/meteo' })
        expect(n.content).toBe(`blocked: ${FRASE_CHIAVI_ILLEGGIBILI_TESTO}`)
        const r = await usa(fonti, 'web_search', { query: 'meteo Messina' })
        expect(r.content).toBe(`blocked: ${FRASE_CHIAVI_ILLEGGIBILI_RICERCA}`)
        expect(spie.leggi).not.toHaveBeenCalled()
        expect(spie.cerca).not.toHaveBeenCalled()
    })

    it('CHIAVI-CTRL-05 le schede delle fonti ricevono le chiavi del giro; portachiavi chiuso = nessuna scheda', async () => {
        await fontiDelGiro()
        const archivio = spie.archivioInput.at(-1) as { captureCards: (urls: readonly string[]) => void }
        archivio.captureCards(['https://example.org/meteo'])
        await vi.waitFor(() => expect(spie.schede).toHaveBeenCalledTimes(1))
        expect(spie.schede).toHaveBeenCalledWith(['https://example.org/meteo'], [CHIAVE_MODELLO, CHIAVE_RICERCA, CHIAVE_ALTRO])

        spie.tutti.mockImplementation(async () => { throw new Error('portachiavi chiuso') })
        archivio.captureCards(['https://example.org/altra'])
        for (let i = 0; i < 5; i++) await attesa()
        expect(spie.schede).toHaveBeenCalledTimes(1)
    })
})

describe('RICERCA-FORNITORE — «Quella del fornitore del modello» nel giro vero (owner 31/12)', () => {
    const openAi = () => vi.fn(async (): Promise<unknown> => ({ status: 200, data: {
        id: 'resp_1', status: 'completed', usage: { input_tokens: 9, output_tokens: 1, total_tokens: 10 },
        output: [{ type: 'web_search_call', action: { type: 'search', sources: [{ type: 'url', url: 'https://example.org/meteo' }] } }],
    } }))

    it('con un modello OpenAI cerca OpenAI, e la chat non parte con la domanda', async () => {
        const request = openAi()
        const fonti = await fontiDelGiro('provider', 'openai:calm-test', request)
        const r = await usa(fonti, 'web_search', { query: 'meteo di domani' })
        expect(r.ok).toBe(true)
        expect(String(r.content)).toContain('https://example.org/meteo')
        expect(spie.cerca).not.toHaveBeenCalled()
        expect(request).toHaveBeenCalledTimes(1)
        const [inviata] = request.mock.calls[0] as unknown as [{ url: string, data: unknown }]
        expect(inviata.url).toBe('https://api.openai.com/v1/responses')
        expect(JSON.stringify(inviata.data)).toContain('meteo di domani')
        expect(JSON.stringify(inviata.data)).not.toContain('Messina')
    })

    it('una domanda con una chiave è fermata prima di arrivare al fornitore', async () => {
        const request = openAi()
        const fonti = await fontiDelGiro('provider', 'openai:calm-test', request)
        const r = await usa(fonti, 'web_search', { query: `meteo ${CHIAVE_ALTRO}` })
        expect(r.content).toBe(`blocked: ${FRASE_CHIAVE_NELLA_RICERCA}`)
        expect(request).not.toHaveBeenCalled()
        expect(spie.cerca).not.toHaveBeenCalled()
    })

    it('un modello di un fornitore senza ricerca usa DuckDuckGo', async () => {
        const request = openAi()
        const fonti = await fontiDelGiro('provider', 'openrouter:calm-test', request)
        expect((await usa(fonti, 'web_search', { query: 'meteo' })).ok).toBe(true)
        expect(spie.cerca).toHaveBeenCalledWith('duckduckgo', {}, 'meteo', expect.any(Number))
        expect(request).not.toHaveBeenCalled()
    })

    it('la ricerca approfondita passa dal fornitore del modello e ne conta i gettoni', async () => {
        const request = openAi()
        const { controller } = setup('provider', 'openai:calm-test', request)
        await controller.init()
        spie.ricontrolla.mockResolvedValue({ sources: [] })
        await controller.research.recheck('run-1')
        const runtime = spie.runtimeDeps.at(-1) as { perform: (branch: unknown) => Promise<{ spend: { tokens: number } }> }
        spie.raccogli.mockImplementation(async (p: { search: (q: string, n: number) => Promise<unknown> }) => {
            await p.search('meteo', 3)
            return { branchId: 'b1', query: 'meteo', sources: [], unreachable: [], spend: { searches: 1, pages: 0, tokens: 5 } }
        })
        const esito = await runtime.perform({ id: 'b1', question: 'meteo', estimate: { pages: 1 } })
        expect(request).toHaveBeenCalledTimes(1)
        expect(spie.cerca).not.toHaveBeenCalled()
        expect(esito.spend.tokens).toBe(15)
    })

    type Raccolta = { perform: (branch: unknown) => Promise<{ spend: { tokens: number } }> }
    async function raccolta(request: ReturnType<typeof openAi>, autore: string | null = null): Promise<Raccolta> {
        const { controller } = setup('provider', 'openai:calm-test', request, autore)
        await controller.init()
        spie.ricontrolla.mockResolvedValue({ sources: [] })
        await controller.research.recheck('run-1')
        spie.raccogli.mockImplementation(async (p: { search: (q: string, n: number) => Promise<unknown[]> }) => {
            const sources = await p.search('meteo', 3)
            return { branchId: 'b1', query: 'meteo', sources: [], unreachable: [], spend: { searches: 1, pages: sources.length, tokens: 5 } }
        })
        return spie.runtimeDeps.at(-1) as unknown as Raccolta
    }
    const ramo = { id: 'b1', question: 'meteo', estimate: { pages: 1 } }

    it('se l’autore scelto non c’è più, la ricerca approfondita si ferma prima di cercare: mai il modello della Chat al suo posto', async () => {
        const request = openAi()
        const runtime = await raccolta(request, 'openai:sparito')
        await expect(runtime.perform(ramo)).rejects.toThrow('TALOS_RESEARCH_AUTHOR_UNAVAILABLE')
        expect(request).not.toHaveBeenCalled()
        expect(spie.cerca).not.toHaveBeenCalled()
    })

    it('un ramo a cui il fornitore non nomina fonti resta senza fonti, e i gettoni pagati restano nel conto', async () => {
        const request = vi.fn(async (): Promise<unknown> => ({ status: 200, data: {
            id: 'resp_1', status: 'completed', usage: { input_tokens: 9, output_tokens: 1, total_tokens: 10 },
            output: [{ type: 'web_search_call', status: 'completed', action: { type: 'search', sources: [] } }],
        } }))
        const esito = await (await raccolta(request)).perform(ramo)
        expect(request).toHaveBeenCalledTimes(1)
        expect(esito.spend).toMatchObject({ pages: 0, tokens: 15 })
        expect(spie.cerca).not.toHaveBeenCalled()
    })
})

describe('CHIAVI-CTRL — la ricerca approfondita, raccolta e ri-verifica', () => {
    type Porte = { search: (q: string, n: number) => Promise<unknown>, read: (url: string) => Promise<unknown> }

    async function porteDellaRaccolta(): Promise<{ porte: Porte, getKey: ReturnType<typeof vi.fn> }> {
        const { controller, getKey } = setup()
        await controller.init()
        spie.ricontrolla.mockResolvedValue({ sources: [] })
        await controller.research.recheck('run-1')
        const runtime = spie.runtimeDeps.at(-1) as { perform: (branch: unknown) => Promise<unknown> }
        let porte: Porte | null = null
        spie.raccogli.mockImplementation(async (p: Porte) => { porte = p; throw new Error('fermo qui') })
        await expect(runtime.perform({ id: 'b1', question: 'meteo', estimate: { pages: 1 } })).rejects.toThrow('fermo qui')
        if (!porte) throw new Error('la raccolta non ha ricevuto le porte')
        return { porte, getKey }
    }

    it.each([
        ['del modello', CHIAVE_MODELLO],
        ['della ricerca', CHIAVE_RICERCA],
    ])('CHIAVI-CTRL-06 raccolta: una domanda o una fonte con la chiave %s non parte', async (_quale, chiave) => {
        const { porte, getKey } = await porteDellaRaccolta()
        await expect(porte.search(`meteo ${chiave}`, 3)).rejects.toThrow(FRASE_CHIAVE_NELLA_RICERCA)
        await expect(porte.read(`https://example.org/p?k=${encodeURIComponent(chiave)}`)).rejects.toThrow(MOTIVO_CHIAVE_NELLA_FONTE)
        expect(spie.cerca).not.toHaveBeenCalled()
        expect(spie.leggi).not.toHaveBeenCalled()
        expect(getKey).toHaveBeenCalled()
        await porte.search('meteo Messina', 3)
        expect(spie.cerca).toHaveBeenCalledWith('searxng', expect.objectContaining({ apiKey: CHIAVE_RICERCA }), 'meteo Messina', 3)
    })

    it('CHIAVI-CTRL-07 raccolta con il portachiavi chiuso: né domande né letture', async () => {
        const { porte } = await porteDellaRaccolta()
        spie.tutti.mockImplementation(async () => { throw new Error('portachiavi chiuso') })
        await expect(porte.search('meteo Messina', 3)).rejects.toThrow(FRASE_CHIAVI_ILLEGGIBILI_RICERCA)
        await expect(porte.read('https://example.org/meteo')).rejects.toThrow(FRASE_CHIAVI_ILLEGGIBILI_TESTO)
        expect(spie.cerca).not.toHaveBeenCalled()
        expect(spie.leggi).not.toHaveBeenCalled()
    })

    it('CHIAVI-CTRL-08 ri-verifica: una fonte del rapporto con una chiave resta irraggiungibile; portachiavi chiuso = chiusa', async () => {
        const { controller } = setup()
        await controller.init()
        let leggi: ((url: string) => Promise<unknown>) | null = null
        spie.ricontrolla.mockImplementation(async (deps: { read: (url: string) => Promise<unknown> }) => { leggi = deps.read; return { sources: [] } })
        await controller.research.recheck('run-1')
        if (!leggi) throw new Error('la ri-verifica non ha ricevuto il lettore')
        const lettore = leggi as (url: string) => Promise<unknown>
        await expect(lettore(`https://example.org/p?k=${CHIAVE_MODELLO}`)).rejects.toThrow(MOTIVO_CHIAVE_NELLA_FONTE)
        await expect(lettore(`https://example.org/${CHIAVE_RICERCA}`)).rejects.toThrow(MOTIVO_CHIAVE_NELLA_FONTE)
        expect(spie.leggi).not.toHaveBeenCalled()
        await lettore('https://example.org/meteo')
        expect(spie.leggi).toHaveBeenCalledWith('https://example.org/meteo')

        // Un'altra ri-verifica, col portachiavi chiuso: le chiavi si leggono una volta per ri-verifica.
        spie.leggi.mockClear()
        spie.tutti.mockImplementation(async () => { throw new Error('portachiavi chiuso') })
        await controller.research.recheck('run-1')
        await expect((leggi as (url: string) => Promise<unknown>)('https://example.org/meteo')).rejects.toThrow(FRASE_CHIAVI_ILLEGGIBILI_TESTO)
        expect(spie.leggi).not.toHaveBeenCalled()
    })

    it('RAPPORTO-06 il pezzo pigro del rapporto non si carica: errore al chiamante, nessuna lettura; poi riprovare funziona', async () => {
        const { controller } = setup()
        await controller.init()
        spie.ricontrolla.mockResolvedValue({ sources: [] })
        vi.resetModules()
        vi.doMock('@/stores/ricercaRapporto', () => { throw new Error('pezzo assente') })
        try {
            await expect(controller.research.recheck('run-1')).rejects.toThrow()
            expect(spie.ricontrolla).not.toHaveBeenCalled()
            expect(spie.leggi).not.toHaveBeenCalled()
        } finally {
            vi.doUnmock('@/stores/ricercaRapporto')
        }
        await expect(controller.research.recheck('run-1')).resolves.toEqual({ sources: [] })
    })
})
