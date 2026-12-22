// @vitest-environment jsdom

import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { reactive } from 'vue'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import type { ChatController, ChatControllerDeps } from '@/stores/chatController'
import { createMemoryChatRepository } from '@/repositories/memoryChatRepository'
import { stimaDellaRichiestaDelPc, TALOS_METADATA_COMPATTAZIONE } from '@/lib/chat/compattazioneChat'
import { createTalosI18n } from '@/i18n'
import { talosTestT } from '../../helpers/talosTestI18n'
import { TALOS_EMPTY_TOOL_AUTHORIZATIONS } from '@/lib/tools/toolAuthorizations'
import { TalosMobileProviderError } from '@/lib/chat/providerErrors'
import { __resetTalosOverlayBackForTests } from '@/composables/useTalosOverlayBack'

/*
 * ⛔ Riga 84 del registro dell'owner (11/11 16:03), telefono 0.1.53: nella CHAT, uscendo e rientrando mentre la conversazione si
 * riassume, la risposta compariva due volte (tester 0.1.48 R1 sul Pad, APK 379, riga 8: 49,4 s; R3, APK 381: 97,4 s). Qui il
 * PERCORSO VERO montato: la schermata della Chat vera (`ChatScreen.vue`, con la lista e la bolla `talos-mobile-streaming` vere),
 * il controller vero con store, compattazione e catalogo veri; finto solo il fornitore, che scorre a pezzi come la rete, dichiara
 * una finestra da 4.000 token e tiene fermo il riassunto finché la prova non lo lascia andare. Uscire = smontare la schermata
 * (la rotta cambia), passare per un'altra chat; rientrare = rimontarla e tornare sulla chat del giro.
 *
 * Si contano le copie a schermo del segno unico della risposta: negli articoli visibili della lista più nella bolla. Mai due.
 */
const provider = vi.hoisted(() => ({
    complete: vi.fn(),
    stream: vi.fn(),
}))
vi.mock('@/lib/chat/providerRegistry', () => ({
    providerAdapterFor: (id: string) => ({
        provider: id, requiresSecret: false, requiresEndpoint: false,
        listModels: async () => ({ provider: id, models: [{
            id: 'calm-test', provider: id, displayName: 'Calm test',
            chatCompatibility: 'supported', inputModalities: ['text'],
            outputModalities: ['text'], supportedParameters: ['tools'],
            contextLength: 4_000, maxOutputTokens: 500,
        }] }),
        complete: provider.complete,
        streamComplete: provider.stream,
    }),
}))
vi.mock('@/services/localEngine', () => ({
    talosWarmLocalModel: vi.fn(async () => ({ opened: true, ms: 0 })),
    talosCancelLocalModelLoad: vi.fn(async () => undefined),
    talosLocalModelLoadState: vi.fn(async () => ({ fraction: null, preparingGpu: false })),
}))

const schermo = vi.hoisted(() => ({
    controller: null as unknown,
    settings: {
        state: {
            chat_layout: { message_style: 'sections', bubble_scale: 1 },
            shell: {
                immersive_header: false,
                composer_shape: 'classic',
                composer_plus: 'drawer',
                library_context_enabled: false,
                library_context_policy: null,
                streaming_animation: 'typewriter' as 'typewriter' | 'fade',
            },
            motion_v6: { background_enabled: true, mode: 'off' },
            onboarding: { intro_version: 0, intro_outcome: null as string | null, setup_dismissed: true },
            browser: {
                schema_version: 1,
                hmi_mode: 'confirm_sensitive',
                presentation: 'isolated_webview',
                suggest_for_urls: true,
                developer_untrusted_evidence: false,
            },
        },
        setOnboarding: vi.fn(),
    },
}))
vi.mock('vue-router', () => ({ useRouter: () => ({ push: vi.fn() }), useRoute: () => ({ name: 'chat', params: {}, query: {} }) }))
vi.mock('@/stores/settings', () => ({ useSettingsStore: () => schermo.settings }))
vi.mock('@/services/inAppBrowserService', () => ({
    createTalosInAppBrowserService: () => ({ open: vi.fn(), close: vi.fn(), dispose: vi.fn() }),
}))
// Il controller VERO: la schermata e la bolla lo prendono da `useChatController`, come nell'app.
vi.mock('@/stores/chatController', async (originale) => ({
    ...(await originale<typeof import('@/stores/chatController')>()),
    useChatController: () => schermo.controller,
}))

import { createChatController } from '@/stores/chatController'
import ChatScreen from '@/screens/ChatScreen.vue'

type Input = { turns: Array<{ role: string, content: string }>, tools?: unknown[], system?: string }
type Handlers = { onChunk: (text: string) => void, signal?: AbortSignal }
const eRiassunto = (input: Input) => input.turns.at(-1)?.content.startsWith('CONTEXT COMPACTION') === true
const segno = (n: number) => `R84V-${n}`
const LUNGA = 'con il ragionamento, le alternative scartate e i passi concreti da seguire. '.repeat(120)
/** I token veri del fornitore = 0,4 × la stima del PC (`compattazioneNelController.test.ts`, CTRL-COMP-01b): il riassunto parte da solo. */
const RAPPORTO = 0.4

/** Un passo tenuto fermo finché la prova non lo lascia andare. */
function fermo() {
    let sblocca: () => void = () => undefined
    const f = {
        attivo: false,
        arrivato: false,
        lascia: () => { f.attivo = false; sblocca() },
        aspetta: async () => {
            if (!f.attivo) return
            f.arrivato = true
            await new Promise<void>((r) => { sblocca = r })
        },
    }
    return f
}

const riassunto = fermo()
const flusso = fermo()
let risposte = 0
let riassunti = 0
/** Vero: la prossima richiesta di risposta è rifiutata per «contesto pieno», dal flusso e dalla via senza flusso (una volta). */
let rifiuta = false
const contestoPieno = () => new TalosMobileProviderError({ provider: 'gemini', operation: 'complete', message: 'context_length_exceeded', status: 413 })

function usage(input: Input) {
    return { prompt_tokens: Math.round(RAPPORTO * stimaDellaRichiestaDelPc({ turni: input.turns as never, system: input.system, tools: input.tools })), completion_tokens: 10 }
}

beforeEach(() => {
    risposte = 0
    riassunti = 0
    rifiuta = false
    Object.assign(riassunto, { attivo: false, arrivato: false })
    Object.assign(flusso, { attivo: false, arrivato: false })
    provider.complete.mockReset().mockImplementation(async (input: Input) => {
        if (!eRiassunto(input) && rifiuta) { rifiuta = false; throw contestoPieno() }
        if (!eRiassunto(input)) throw new Error('la risposta passa dal flusso in questa prova')
        riassunti += 1
        await riassunto.aspetta()
        return { text: 'RIASSUNTO DELLA CONVERSAZIONE', model: 'calm-test', finishReason: 'stop' }
    })
    // La risposta SCORRE a pezzi, come la rete; a metà può fermarsi.
    provider.stream.mockReset().mockImplementation(async (input: Input, _credential: unknown, handlers: Handlers) => {
        if (rifiuta) throw contestoPieno()
        const testo = `${segno(++risposte)} Risposta. ${LUNGA}`
        handlers.onChunk(testo.slice(0, 40))
        await flusso.aspetta()
        handlers.onChunk(testo.slice(40))
        return { text: testo, model: 'calm-test', finishReason: 'stop', usage: usage(input) }
    })
})

let lingua = 'en'
type Composer = { locale: { value: string } }
beforeAll(async () => {
    const global = (await createTalosI18n()).global as unknown as Composer
    lingua = global.locale.value
    global.locale.value = 'en'
    // Movimento ridotto: la bolla mostra il testo com'è arrivato (`TalosMobileStreamingReply`, `reducedMotion`).
    vi.stubGlobal('matchMedia', (query: string) => ({
        matches: query.includes('prefers-reduced-motion'), media: query, onchange: null,
        addListener: () => undefined, removeListener: () => undefined,
        addEventListener: () => undefined, removeEventListener: () => undefined, dispatchEvent: () => false,
    }))
})
afterAll(async () => {
    ((await createTalosI18n()).global as unknown as Composer).locale.value = lingua
    vi.unstubAllGlobals()
})

const controllers: ChatController[] = []
const montate: VueWrapper[] = []
afterEach(async () => {
    riassunto.lascia()
    flusso.lascia()
    while (montate.length) montate.pop()!.unmount()
    await flushPromises()
    controllers.splice(0).forEach((c) => c.dispose())
    __resetTalosOverlayBackForTests()
    document.body.innerHTML = ''
})

function setup() {
    const state = reactive({
        composer_defaults: { model_profile_id: null, effort: 'off', thinking: false },
        model_lab: { schema_version: 1, manual_models: [], model_overrides: {}, provider_runtime: {}, probe_results: {} },
        tone: { preset: 'balanced' },
        shell: { library_context_enabled: false, library_autosave_generated: false },
        search: { source: null, endpoint: null },
        tools: { read: 'allow', write: 'ask', outbound: 'deny' },
        agent_tools: { time_now: true, notes_find: true, document_create: true },
        tool_authorizations: TALOS_EMPTY_TOOL_AUTHORIZATIONS,
        local_engine_probe: { consent: 'declined' },
    })
    const transport = { request: vi.fn(async () => { throw new Error('Rete vietata in questa prova') }) }
    const repository = createMemoryChatRepository()
    const deps = {
        translate: talosTestT('en'), chatRepository: repository, transport,
        hasKey: async () => true, getKey: async () => 'fake-key',
        getEndpoint: async () => null,
        settings: {
            state, hydrate: async () => {},
            setComposerDefaults: vi.fn(async (patch) => Object.assign(state.composer_defaults, patch)),
            setShell: vi.fn(async (patch) => Object.assign(state.shell, patch)),
            effectiveToolPermissions: () => state.tools,
        },
    } as unknown as ChatControllerDeps
    const controller = createChatController(deps)
    controllers.push(controller)
    schermo.controller = controller
    return { controller, repository }
}

async function pronto() {
    for (let giro = 0; giro < 4; giro += 1) {
        await vi.dynamicImportSettled()
        await flushPromises()
    }
}

async function monta(): Promise<VueWrapper> {
    const w = mount(ChatScreen, { attachTo: document.body, global: { stubs: { teleport: true } } })
    montate.push(w)
    await pronto()
    return w
}
async function smonta(w: VueWrapper): Promise<void> {
    montate.splice(montate.indexOf(w), 1)
    w.unmount()
    await pronto()
}

/** Le copie a schermo della risposta `n`: negli articoli visibili della lista e nella bolla in scrittura. */
function copie(n: number): { lista: number, bolla: number } {
    const s = segno(n)
    const lista = [...document.querySelectorAll('[data-testid="talos-mobile-message-list"] article[data-message-id]')]
        .filter((a) => !a.classList.contains('hidden') && (a.textContent ?? '').includes(s)).length
    const bolla = [...document.querySelectorAll('[data-testid="talos-mobile-streaming"]')]
        .filter((b) => (b.textContent ?? '').includes(s)).length
    return { lista, bolla }
}
const totale = (n: number) => { const c = copie(n); return c.lista + c.bolla }
/**
 * La bolla rimontata riprende il testo ai suoi fotogrammi (`useTalosTypewriterReveal` o `useTalosSmoothReveal`): si aspetta che compaia, poi si lasciano
 * passare altri fotogrammi e si guarda di nuovo, così una seconda copia che arrivasse dopo non sfugge.
 */
async function unaCopiaNellaBolla(n: number): Promise<void> {
    await vi.waitFor(() => expect(copie(n)).toEqual({ lista: 0, bolla: 1 }), { timeout: 2_000 })
    await new Promise((r) => setTimeout(r, 200))
    await pronto()
    expect(copie(n)).toEqual({ lista: 0, bolla: 1 })
}

/** Una chat con `scambi` risposte lunghe, più una seconda chat dove uscire. */
async function dueChat(controller: ChatController, scambi: number) {
    await controller.init()
    for (let i = 0; i < scambi; i += 1) expect(await controller.send(`domanda ${i}`)).toBe(true)
    const a = controller.chat.activeSession.value!.id
    await controller.newSession()
    expect(await controller.send('altra chat')).toBe(true)
    const b = controller.chat.activeSession.value!.id
    await controller.selectSession(a)
    return { a, b }
}

/** Uscire e rientrare come una persona: la schermata si smonta (altra pagina), si passa per l'altra chat, si torna e si rimonta. */
async function esciERientra(controller: ChatController, w: VueWrapper, a: string, b: string): Promise<VueWrapper> {
    await smonta(w)
    await controller.sessionLifecycle.selectSession(b)
    const altrove = await monta()
    await controller.sessionLifecycle.selectSession(a)
    await pronto()
    await smonta(altrove)
    const dinuovo = await monta()
    expect(controller.chat.activeSession.value?.id).toBe(a)
    return dinuovo
}

// Le due scritture della bolla (Impostazioni → Aspetto): la macchina da scrivere è quella di serie, come sul Pad.
describe.each(['typewriter', 'fade'] as const)('riga 84 — la risposta non compare due volte uscendo e rientrando dalla Chat (schermata e controller veri, %s)', { timeout: 30_000 }, (scrittura) => {
    beforeEach(() => { schermo.settings.state.shell.streaming_animation = scrittura })

    it('R84V-01 durante il riassunto dopo la risposta: una copia sola prima di uscire, dopo il rientro, e alla fine', async () => {
        const { controller, repository } = setup()
        // Due scambi lunghi: il riassunto parte da solo dopo la risposta del terzo, non prima (misurato: dopo il terzo).
        const { a, b } = await dueChat(controller, 2)
        expect(riassunti).toBe(0)
        let w = await monta()

        riassunto.attivo = true
        const n = risposte + 1
        const invio = controller.send('ancora una')
        await vi.waitFor(() => expect(riassunto.arrivato).toBe(true), { timeout: 10_000 })
        // Il giro è ancora aperto: la bolla porta la risposta, la lista no.
        expect(controller.chat.state.sending).toBe(true)
        await unaCopiaNellaBolla(n)

        w = await esciERientra(controller, w, a, b)
        expect(controller.chat.state.sending).toBe(true)
        await unaCopiaNellaBolla(n)

        riassunto.lascia()
        await invio
        await pronto()
        expect(controller.chat.state.sending).toBe(false)
        expect(copie(n)).toEqual({ lista: 1, bolla: 0 })
        // Il riassunto c'è davvero: la riga salvata.
        expect((await repository.listMessages(a)).some((r) => r.metadata?.[TALOS_METADATA_COMPATTAZIONE])).toBe(true)
        expect(riassunti).toBe(1)
        expect(w.exists()).toBe(true)
    })

    it('R84V-05 durante il riassunto, uscire più volte (verso l\'altra chat e verso l\'elenco, riaprendo la stessa): sempre una copia', async () => {
        /*
         * ⛔ 10/12 (0.1.54, riga 84): il Tester R5 sulla 383 aveva provato una sola uscita, 1,3 s dopo la barra («Non provato:
         * uscire più a lungo, uscire più volte»). Qui tre uscite nello stesso riassunto: due passando per l'altra chat, una verso
         * l'elenco (la schermata si smonta, la stessa chat si riapre e si rilegge dal disco senza mai cambiare chat).
         */
        const { controller } = setup()
        const { a, b } = await dueChat(controller, 2)
        let w = await monta()

        riassunto.attivo = true
        const n = risposte + 1
        const invio = controller.send('ancora una')
        await vi.waitFor(() => expect(riassunto.arrivato).toBe(true), { timeout: 10_000 })
        await unaCopiaNellaBolla(n)

        w = await esciERientra(controller, w, a, b)
        await unaCopiaNellaBolla(n)
        await smonta(w)
        await controller.sessionLifecycle.selectSession(a)
        w = await monta()
        expect(controller.chat.state.sending).toBe(true)
        await unaCopiaNellaBolla(n)
        w = await esciERientra(controller, w, a, b)
        await unaCopiaNellaBolla(n)

        riassunto.lascia()
        await invio
        await pronto()
        expect(copie(n)).toEqual({ lista: 1, bolla: 0 })
        expect(riassunti).toBe(1)
        expect(w.exists()).toBe(true)
    })

    it('R84V-02 durante una risposta normale, senza riassunto: una copia sola dopo il rientro e alla fine', async () => {
        const { controller } = setup()
        const { a, b } = await dueChat(controller, 1)
        let w = await monta()

        flusso.attivo = true
        const n = risposte + 1
        const invio = controller.send('ancora una')
        await vi.waitFor(() => expect(flusso.arrivato).toBe(true), { timeout: 10_000 })
        await unaCopiaNellaBolla(n)

        w = await esciERientra(controller, w, a, b)
        await unaCopiaNellaBolla(n)

        flusso.lascia()
        await invio
        await pronto()
        expect(controller.chat.state.sending).toBe(false)
        expect(riassunti).toBe(0)
        expect(copie(n)).toEqual({ lista: 1, bolla: 0 })
        expect(w.exists()).toBe(true)
    })

    it('R84V-03 la risposta finisce mentre si è fuori, durante il riassunto: al rientro una copia sola', async () => {
        const { controller } = setup()
        const { a, b } = await dueChat(controller, 2)
        const w = await monta()

        riassunto.attivo = true
        const n = risposte + 1
        const invio = controller.send('ancora una')
        await vi.waitFor(() => expect(riassunto.arrivato).toBe(true), { timeout: 10_000 })
        await smonta(w)
        await controller.sessionLifecycle.selectSession(b)
        riassunto.lascia()
        await invio
        await controller.sessionLifecycle.selectSession(a)
        await monta()
        expect(copie(n)).toEqual({ lista: 1, bolla: 0 })
    })

    it('R84V-04 durante il riassunto per «contesto pieno» e durante il ritentativo: la domanda una volta, la risposta una volta', async () => {
        /*
         * ⭐ 10/12 (revisione 0.1.54, MEDIO 3): la finestra torna 4.000 e gli scambi quattro. Con gli schemi del PC interi la parte
         * fissa (sistema e attrezzi) lasciava troppo poco da togliere (pavimento 2.393 contro il 70% di 3.311) e su «contesto
         * pieno» non partiva nessun riassunto. La cura sta nella causa: a una finestra piccola `library_find` e `memory_find`
         * vanno nella forma corta (`finestraPiccola.ts`), e il riassunto torna a partire.
         */
        const { controller } = setup()
        const { a, b } = await dueChat(controller, 4)
        const giaRiassunti = riassunti
        let w = await monta()

        rifiuta = true
        riassunto.attivo = true
        flusso.attivo = true
        const n = risposte + 1
        const invio = controller.send('ancora una')
        await vi.waitFor(() => expect(riassunto.arrivato).toBe(true), { timeout: 10_000 })
        const domande = () => [...document.querySelectorAll('article[data-message-id]')]
            .filter((x) => !x.classList.contains('hidden') && (x.textContent ?? '').includes('ancora una')).length
        w = await esciERientra(controller, w, a, b)
        expect(controller.chat.state.sending).toBe(true)
        expect(domande()).toBe(1)
        expect(totale(n)).toBe(0)

        riassunto.lascia()
        await vi.waitFor(() => expect(flusso.arrivato).toBe(true), { timeout: 10_000 })
        await unaCopiaNellaBolla(n)
        w = await esciERientra(controller, w, a, b)
        await unaCopiaNellaBolla(n)
        expect(domande()).toBe(1)

        flusso.lascia()
        await invio
        await pronto()
        expect(controller.chat.state.sending).toBe(false)
        expect(copie(n)).toEqual({ lista: 1, bolla: 0 })
        expect(domande()).toBe(1)
        expect(riassunti).toBeGreaterThan(giaRiassunti)
        expect(w.exists()).toBe(true)
    })
})
