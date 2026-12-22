// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { reactive, ref } from 'vue'
import { flushPromises, mount } from '@vue/test-utils'
import TalosMobileComposer from '@/components/chat/TalosMobileComposer.vue'
/*
 * ⛔ La risposta in volo è un componente ASINCRONO, e questi casi non la
 * riguardano: montandola per davvero il suo grafo continua a caricarsi mentre
 * il caso è già finito, e Vitest lo segnala come rifiuto non gestito —
 * «Cannot load '/src/lib/tools/toolLabels.ts' … after the environment was torn
 * down». Compito #57: tre rejection da qui, con tutti i test verdi.
 *
 * ⛔ Da SOLO questo file era pulito: l'import faceva in tempo a posare. In
 * suite intera no — ed è per questo che un difetto così si vede solo dal
 * conto totale, mai dal file singolo.
 *
 * ⛔ `__esModule: true` è obbligatorio: senza, `defineAsyncComponent` non sa
 * di dover scartare l'involucro e chiede `__isTeleport` al modulo finto.
 */
vi.mock('@/components/chat/TalosMobileStreamingReply.vue', () => ({
    __esModule: true,
    default: { name: 'TalosMobileStreamingReply', render: () => null },
}))

import TalosMobileMessageList from '@/components/chat/TalosMobileMessageList.vue'
import type { TalosMobilePromptEnhancementResult } from '@/lib/chat/promptEnhancement'

const mockState = vi.hoisted(() => ({
    controller: null as unknown,
    routerPush: vi.fn(),
    browserOpen: vi.fn(),
    browserClose: vi.fn(),
    browserDispose: vi.fn(),
    browserOnEvent: null as null | ((event: Record<string, unknown>) => void),
    settings: {
        state: {
            chat_layout: { message_style: 'sections' },
            shell: {
                immersive_header: false,
                composer_shape: 'classic',
                composer_plus: 'drawer',
                library_context_enabled: true,
                library_context_policy: null,
            },
            motion_v6: { background_enabled: true, mode: 'off' },
            onboarding: { intro_version: 0, intro_outcome: null as string | null, setup_dismissed: false },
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

vi.mock('vue-router', () => ({ useRouter: () => ({ push: mockState.routerPush }) }))
/*
 * Giudice 0.1.54 (peso d'avvio): la voce che si zittisce quando si apre il microfono ora si carica pigra. Le opzioni
 * della dettatura si catturano (la dettatura resta VERA) e `stop` si spia, per provare il percorso asincrono.
 */
const pigra = vi.hoisted(() => ({ opzioni: null as null | { zittisci?: () => void | Promise<void> }, stop: vi.fn(async () => undefined) }))
vi.mock('@/composables/useTalosMobileDictation', async (originale) => {
    const vero = await originale<typeof import('@/composables/useTalosMobileDictation')>()
    return {
        ...vero,
        useTalosMobileDictation: (opzioni: Parameters<typeof vero.useTalosMobileDictation>[0]) => {
            pigra.opzioni = opzioni
            return vero.useTalosMobileDictation(opzioni)
        },
    }
})
vi.mock('@/composables/useTalosSpeech', async (originale) => {
    const vero = await originale<typeof import('@/composables/useTalosSpeech')>()
    return { ...vero, useTalosSpeech: () => Object.assign(vero.useTalosSpeech(), { stop: pigra.stop }) }
})
vi.mock('@/stores/chatController', () => ({ useChatController: () => mockState.controller }))
vi.mock('@/stores/settings', () => ({ useSettingsStore: () => mockState.settings }))
vi.mock('@/services/inAppBrowserService', () => ({
    createTalosInAppBrowserService: (options: { onEvent?: (event: Record<string, unknown>) => void }) => {
        mockState.browserOnEvent = options.onEvent ?? null
        return {
            open: mockState.browserOpen,
            close: mockState.browserClose,
            dispose: mockState.browserDispose,
        }
    },
}))

import ChatScreen from '@/screens/ChatScreen.vue'

interface FakeMessage { id: string; role: 'user' | 'assistant' | 'system'; content: string; created_at: string; state: string; model_profile_id?: string | null; run_id?: string | null; metadata?: Record<string, unknown> }

let registered: { newSession?: (options?: unknown) => Promise<void> } | null = null
let sessionCounter = 0

function makeController(messages: FakeMessage[] = []) {
    const sessions = reactive<Array<{ id: string; title: string; metadata?: Record<string, unknown> }>>([])
    const drafts = new Map<string, string>()
    const savedAttachments = new Map<string, unknown[]>()
    const chat = {
        messages: reactive(messages.map((message) => ({
            ...message,
            model_profile_id: message.model_profile_id ?? null,
            run_id: message.run_id ?? null,
            metadata: message.metadata ?? {},
        }))),
        sessions,
        // «Riprendi da qui» legge la stessa lista della sidebar: le chat con messaggi.
        history: sessions,
        sessionBrowserActivities: reactive([]),
        activeSession: ref<{ id: string; title: string; metadata?: Record<string, unknown> } | null>(null),
        state: reactive({
            sending: false,
            sendingSessionId: null as string | null,
            persistenceStatus: 'ready',
            persistenceError: null as string | null,
            // Telefono 0.1.48 (giudice v1598 d): le chat dove «Compatta ora» sta controllando, una lista come nello store vero.
            compattazioneControllo: [] as string[],
            // ⭐ B3: la coda per chat, come nello store vero (`state.queues`, letta con `queueOf`).
            queues: {} as Record<string, { voci: Array<{ id: string; testo: string; creataAlle: string }>; inPausa: boolean }>,
        }),
        queueOf: vi.fn((sessionId: string) => chat.state.queues[sessionId] ?? { voci: [], inPausa: false }),
        removeQueued: vi.fn().mockResolvedValue(undefined),
        editQueued: vi.fn().mockResolvedValue({ ok: true }),
        resumeQueue: vi.fn().mockResolvedValue(undefined),
        sendQueuedNow: vi.fn().mockResolvedValue(true),
        steerQueued: vi.fn().mockResolvedValue(true),
        retryPersistence: vi.fn().mockResolvedValue(undefined),
        recordBrowserActivity: vi.fn().mockResolvedValue(undefined),
        loadComposerDraft: vi.fn(async (scope?: string | null) => drafts.get(scope ?? 'new') ?? ''),
        loadComposerAttachments: vi.fn(async (scope: string) => savedAttachments.get(scope) ?? []),
        saveComposerAttachments: vi.fn(async (scope: string, list: readonly unknown[]) => { if (list.length) savedAttachments.set(scope, [...list]); else savedAttachments.delete(scope) }),
        saveComposerDraft: vi.fn(async (value: string, scope?: string | null) => {
            const key = scope ?? 'new'
            if (value) drafts.set(key, value)
            else drafts.delete(key)
        }),
    }
    const promptEnhancement = ref<TalosMobilePromptEnhancementResult | null>(null)
    const clearPromptEnhancement = vi.fn(() => { promptEnhancement.value = null })
    const attachmentItems = reactive<Array<Record<string, unknown>>>([])
    const attachmentError = ref<string | null>(null)
    const attachments = {
        items: attachmentItems,
        selecting: ref(false),
        error: attachmentError,
        hasAuthorized: ref(false),
        blocking: ref(false),
        bindings: ref([]),
        vaultFiles: reactive([]),
        vaultLoading: ref(false),
        vaultError: ref(null),
        initialize: vi.fn().mockResolvedValue(undefined),
        refreshVault: vi.fn().mockResolvedValue(undefined),
        selectFiles: vi.fn().mockResolvedValue(undefined),
        attachExisting: vi.fn().mockResolvedValue(true),
        remove: vi.fn().mockImplementation(async (id: string) => {
            const index = attachmentItems.findIndex((item) => item.id === id)
            if (index >= 0) attachmentItems.splice(index, 1)
        }),
        deleteVaultFile: vi.fn().mockResolvedValue(undefined),
        discardAll: vi.fn().mockResolvedValue(undefined),
        snapshot: vi.fn(() => attachmentItems.filter((item) => item.status === 'authorized').map((item) => ({ ...item }))),
        setAside: vi.fn(() => attachmentItems.splice(0, attachmentItems.length)),
        restore: vi.fn((list: Array<Record<string, unknown>>) => attachmentItems.splice(0, attachmentItems.length, ...list.map((item) => ({ ...item, status: 'authorized' })))),
        revokeSaved: vi.fn().mockResolvedValue(undefined),
        clearSent: vi.fn(() => attachmentItems.splice(0, attachmentItems.length)),
        clearError: vi.fn(() => { attachmentError.value = null }),
    }
    const browseMode = ref(false)
    const setBrowseMode = vi.fn(async (enabled: boolean) => {
        browseMode.value = enabled
        if (!chat.activeSession.value) {
            chat.activeSession.value = { id: 'browse-session', title: 'New chat', surface: enabled ? 'browse' : 'chat' }
        } else {
            ;(chat.activeSession.value as Record<string, unknown>).surface = enabled ? 'browse' : 'chat'
        }
    })
    return {
        catalogs: reactive({}),
        /*
         * ⛔ Le attese di autorizzazione fanno parte del CONTRATTO del
         * controller, non di un caso di prova.
         *
         * Questa finzione non le aveva, e la schermata — che dal 2026-08-08 le
         * legge per far diventare la riga dell'attesa una porta — moriva con
         * «Cannot read properties of undefined». Non era un difetto della
         * schermata: era una finzione piu' povera del vero.
         */
        pendingToolAuthorizations: ref([]),
        // N15 — nessun giro fermo al limite d'uso del piano (il controller vero lo espone sempre).
        attesaDelPiano: ref(null),
        toolAuthorizationRecoveries: ref([]),
        showToolAuthorization: vi.fn(),
        profiles: ref([]),
        // Il mock parte da «letto»: i test che studiano la finestra di
        // caricamento lo rimettono a `false` esplicitamente.
        segretiLetti: ref(true),
        cataloghiNonLetti: new Set(),
        selectedModelId: ref(null),
        effort: ref('high'),
        thinking: ref(false),
        canSend: ref(false),
        /*
         * ⭐ B3 — il contratto del controller per la coda e per «Riprendi» (`chatController.ts:861-878`). Una finzione
         * senza queste voci farebbe morire la schermata come quella senza le attese di autorizzazione, qui sopra.
         */
        composerBusy: ref<'idle' | 'this-chat' | 'other-chat'>('idle'),
        canQueue: ref(false),
        queueDisabledReason: ref(''),
        queueMessage: vi.fn().mockResolvedValue({ ok: true, voce: { id: 'q-1', testo: 'x', creataAlle: '2026-09-24T10:00:00Z' } }),
        turnUsesTools: ref(false),
        canResume: ref(false),
        resumeSession: vi.fn().mockResolvedValue(true),
        browseMode,
        sendDisabledReason: ref(''),
        enhancingPrompt: ref(false),
        promptEnhancement,
        promptEnhancementError: ref(null),
        attachments,
        chat,
        selectModel: vi.fn(),
        selectEffort: vi.fn(),
        setThinking: vi.fn(),
        setBrowseMode,
        init: vi.fn().mockResolvedValue(undefined),
        /**
         * Owner 2026-07-31: pressing the two mode buttons left one empty chat
         * behind per press. A fake that resolves and does nothing cannot show
         * that — so these MODEL the store: creating swaps the active session
         * and appends it, deleting removes it. The test below then counts what
         * is LEFT, which is the thing the owner actually saw.
         */
        newSession: vi.fn(async (options?: { ephemeral?: boolean }) => {
            const id = `${options?.ephemeral ? 'tmp-' : ''}made-${++sessionCounter}`
            const made = { id, title: 'Nuova chat' }
            chatState.sessions.push(made)
            chatState.activeSession.value = made
        }),
        // R2-7: ChatScreen registers its orchestrator on mount.
        /**
         * Owner 2026-07-31: this fake is why "Rendila temporanea" shipped broken
         * twice.
         *
         * `register` threw the orchestrator away and `newSession` resolved on
         * its own, so every test exercised a path the app does not have. The
         * real lifecycle DELEGATES to whatever the screen registered — and the
         * screen's orchestrator was dropping the options. A fake that skips the
         * middle cannot see a bug that lives in the middle.
         *
         * It delegates now, exactly as the real one does.
         */
        sessionLifecycle: {
            register: vi.fn((next: { newSession?: (options?: unknown) => Promise<void> }) => {
                registered = next
            }),
            unregister: vi.fn(() => { registered = null }),
            newSession: vi.fn((options?: unknown) => (
                registered?.newSession
                    ? registered.newSession(options)
                    : Promise.resolve()
            )),
            selectSession: vi.fn().mockResolvedValue(undefined),
            renameSession: vi.fn().mockResolvedValue(undefined),
            deleteSession: vi.fn().mockResolvedValue(undefined),
        },
        selectSession: vi.fn().mockResolvedValue(undefined),
        renameSession: vi.fn().mockResolvedValue(undefined),
        deleteSession: vi.fn(async (id: string) => {
            const at = chatState.sessions.findIndex((session) => session.id === id)
            if (at >= 0) chatState.sessions.splice(at, 1)
        }),
        resendMessage: vi.fn().mockResolvedValue(undefined),
        retryAssistantMessage: vi.fn().mockResolvedValue(undefined),
        refreshConfiguredProviders: vi.fn().mockResolvedValue(undefined),
        preferenceError: ref(null),
        send: vi.fn().mockResolvedValue(true),
        enhancePrompt: vi.fn().mockResolvedValue(null),
        clearPromptEnhancement,
        __drafts: drafts,
    }
}

beforeEach(() => {
    mockState.routerPush.mockReset()
    mockState.browserOpen.mockReset().mockResolvedValue(undefined)
    mockState.browserClose.mockReset().mockResolvedValue(undefined)
    mockState.browserDispose.mockReset().mockResolvedValue(undefined)
    mockState.browserOnEvent = null
    mockState.settings.state.browser.suggest_for_urls = true
    mockState.settings.state.browser.presentation = 'isolated_webview'
    mockState.settings.state.browser.developer_untrusted_evidence = false
    mockState.settings.state.onboarding = { intro_version: 0, intro_outcome: null, setup_dismissed: false }
    mockState.settings.state.shell = {
        immersive_header: false,
        composer_shape: 'classic',
        composer_plus: 'drawer',
        library_context_enabled: true,
        library_context_policy: null,
    }
    mockState.settings.setOnboarding.mockReset()
    mockState.controller = makeController()
})

afterEach(() => {
    document.body.innerHTML = ''
})

describe('ChatScreen (functional, local-first)', () => {
    it('C04 accoda entrambe le chip alla bozza, senza inviare né perdere il testo', async () => {
        const wrapper = mount(ChatScreen, { attachTo: document.body, global: { stubs: { teleport: true } } })
        await flushPromises()
        const field = wrapper.get<HTMLTextAreaElement>('textarea')
        await field.setValue('La mia bozza')
        await wrapper.get('[data-testid="talos-prompt-slides"]').trigger('click')
        expect(field.element.value).toBe('La mia bozza\nCreate a presentation about ')
        expect(field.element.selectionStart).toBe(field.element.value.length)
        await wrapper.get('[data-testid="talos-prompt-analyze"]').trigger('click')
        await vi.dynamicImportSettled()
        expect(field.element.value).toContain('La mia bozza\nCreate a presentation about ')
        expect(field.element.value).toContain('Analyze')
        expect(field.element.selectionStart).toBe(field.element.value.length)
        expect(wrapper.find('[data-testid="talos-composer-drawer"]').exists()).toBe(true)
        expect(mockState.controller.send).not.toHaveBeenCalled()
        wrapper.unmount()
    })

    it('Calm sposta la stessa istanza home → dock → home e collega Agente al controller', async () => {
        const agentToolsEnabled = ref(true)
        const setAgentToolsEnabled = vi.fn((enabled: boolean) => { agentToolsEnabled.value = enabled })
        Object.assign(mockState.controller, { agentToolsEnabled, setAgentToolsEnabled })
        const wrapper = mount(ChatScreen)
        await flushPromises()
        const instance = wrapper.getComponent(TalosMobileComposer).vm.$
        const field = wrapper.get('textarea').element
        // 12/09 19:30: la chip Agente e' stata tolta dall'owner; lo stato resta nel controller.
        expect(wrapper.find('[data-testid="talos-composer-agent"]').exists()).toBe(false)
        expect(setAgentToolsEnabled).not.toHaveBeenCalled()
        mockState.controller.chat.messages.push({ id: 'calm-message', role: 'user', content: 'Ciao', created_at: '2026-09-12', metadata: {}, attachments: [] })
        await wrapper.vm.$nextTick()
        const position = wrapper.get('[data-testid="talos-composer-position"]')
        expect(position.attributes('data-position')).toBe('docked')
        expect(position.classes()).toContain('fixed')
        expect(wrapper.getComponent(TalosMobileComposer).props('docked')).toBe(true)
        expect(wrapper.getComponent(TalosMobileComposer).vm.$).toBe(instance)
        expect(wrapper.get('textarea').element).toBe(field)
        mockState.controller.chat.messages.splice(0)
        await wrapper.vm.$nextTick()
        // owner 12/09 19:28: anche a chat vuota il compositore resta in basso
        expect(position.attributes('data-position')).toBe('docked')
        expect(position.classes()).toContain('fixed')
        expect(wrapper.getComponent(TalosMobileComposer).vm.$).toBe(instance)
        expect(wrapper.get('textarea').element).toBe(field)
        wrapper.unmount()
    })
    it('BR-09 enables Browse and opens a detected URL without leaving the chat route', async () => {
        const controller = makeController()
        mockState.controller = controller
        mockState.browserOpen.mockImplementation(async (url: string) => {
            mockState.browserOnEvent?.({ type: 'opening', url, source: 'native' })
            mockState.browserOnEvent?.({ type: 'loaded', url, source: 'native' })
        })
        const wrapper = mount(ChatScreen)
        // 12/09 19:30: l'interruttore nel compositore e' stato tolto dall'owner; la
        // modalita' si accende ancora dal comando slash (e dal controller). Prima
        // del testo: il comando svuota la bozza.
        wrapper.getComponent(TalosMobileComposer).vm.$emit('selectSlashCommand', 'open_browse')
        await vi.waitFor(() => expect(controller.setBrowseMode).toHaveBeenCalledWith(true))
        expect(mockState.routerPush).not.toHaveBeenCalled()
        const field = wrapper.get('[aria-label="Message TALOS"]')
        await field.setValue('Apri https://example.com/path e dimmi cosa vedi')
        // 12/09 20:10 (owner: «levi ricerca web dalla chat»): niente pillola del link, niente fascia.
        expect(wrapper.find('[data-testid="talos-mobile-browser-url-suggestion"]').exists()).toBe(false)
        expect(wrapper.find('[data-testid="talos-mobile-browse-mode-status"]').exists()).toBe(false)
        expect(mockState.browserOpen).not.toHaveBeenCalled()
        expect(mockState.routerPush).not.toHaveBeenCalled()
    })

    it('executes slash Browse in the current chat and never opens another page', async () => {
        const controller = makeController()
        mockState.controller = controller
        const wrapper = mount(ChatScreen)
        wrapper.getComponent(TalosMobileComposer).vm.$emit('selectSlashCommand', 'open_browse')

        await vi.waitFor(() => expect(controller.setBrowseMode).toHaveBeenCalledWith(true))
        expect(mockState.routerPush).not.toHaveBeenCalled()
        // 12/09 19:30: niente interruttore nel compositore (owner); la modalita' resta nel controller.
        expect(wrapper.find('[aria-label="Disable Browse mode"]').exists()).toBe(false)
    })
    /*
     * Fase 2 Calm (12/09): il hero e' quello del mockup — il marchio, «Cosa
     * facciamo oggi?» e un sottotitolo. La parola «TALOS» grande esce per
     * scelta dell'owner (piano C1): la sidebar la dice gia'.
     */
    it('WELCOME-SCREEN-01/02 shows the Calm hero (mark, one title, one subtitle) and places the composer between hero and prompt chips when empty', () => {
        const wrapper = mount(ChatScreen)
        const hero = wrapper.get('[data-testid="talos-empty-brand"]')
        expect(hero.find('.talos-short-logo-mark').exists()).toBe(true)
        expect(hero.find('.talos-orbitron-brand').exists()).toBe(false)
        expect(hero.findAll('h1')).toHaveLength(1)
        expect(hero.get('h1').text().trim()).toBe('What shall we do today?')
        expect(hero.get('[data-testid="talos-home-subtitle"]').text()).toBe('An idea, a question, a piece of work to move forward.')
        expect(hero.find('[data-testid="talos-mobile-composer"]').exists()).toBe(true)
        const position = hero.get('[data-testid="talos-composer-position"]')
        expect(position.attributes('data-position')).toBe('docked')
        expect(position.classes()).toContain('fixed')
        expect(position.element.compareDocumentPosition(hero.get('[data-testid="talos-prompt-chips"]').element) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    })

    it('CALM-HOME-01 the prompt chips prefill the composer, open the research, or open the «+» sheet — they never send', async () => {
        const wrapper = mount(ChatScreen, { global: { stubs: { teleport: true } } })
        const chips = wrapper.get('[data-testid="talos-prompt-chips"]')
        expect(chips.findAll('button').map(b => b.text())).toEqual(['Create a presentation', 'Analyze a file', 'Run a research', 'More'])
        await chips.get('[data-testid="talos-prompt-slides"]').trigger('click')
        expect((wrapper.get('textarea').element as HTMLTextAreaElement).value).toBe('Create a presentation about ')
        expect(mockState.controller.send).not.toHaveBeenCalled()
        await chips.get('[data-testid="talos-prompt-research"]').trigger('click')
        expect(mockState.routerPush).toHaveBeenCalledWith({ name: 'research-new' })
        await chips.get('[data-testid="talos-prompt-more"]').trigger('click')
        await vi.dynamicImportSettled()
        await flushPromises()
        expect(wrapper.find('[data-testid="talos-composer-drawer"]').exists()).toBe(true)
    })

    it('CALM-HOME-02 «Riprendi da qui» lists the two most recent other chats and opens one, or all of them', async () => {
        mockState.controller = makeController()
        mockState.controller.chat.sessions.push(
            { id: 's-old', title: 'Older idea', updated_at: '2026-09-10T10:00:00.000Z' } as never,
            { id: 's-new', title: 'Newest idea', updated_at: '2026-09-12T10:00:00.000Z' } as never,
            { id: 's-mid', title: 'Middle idea', updated_at: '2026-09-11T10:00:00.000Z' } as never,
        )
        // Due sul TABLET (dal 13/10/2026 il telefono ne mostra una: CALM-HOME-02b).
        const { useTalosTabletLayout, __resetTalosTabletLayoutForTests } = await import('@/composables/useTalosTabletLayout')
        __resetTalosTabletLayoutForTests()
        useTalosTabletLayout().isTablet.value = true
        const wrapper = mount(ChatScreen)
        __resetTalosTabletLayoutForTests()
        const cards = wrapper.get('[data-testid="talos-resume-section"]').findAll('.talos-resume-card')
        expect(cards.map(c => c.find('strong').text())).toEqual(['Newest idea', 'Middle idea'])
        await cards[1]!.trigger('click')
        await flushPromises()
        expect(mockState.controller.selectSession).toHaveBeenCalledWith('s-mid')
        await wrapper.get('[data-testid="talos-resume-all"]').trigger('click')
        expect(mockState.routerPush).toHaveBeenCalledWith({ name: 'chats' })
    })

    /**
     * CALM-HOME-02b — owner 13/10/2026, con la foto del telefono in verticale: «in layout telefonino "Riprendi da qui" ha due
     * righe di chat. Solo per questo layout ne vorrei solo una». Sul telefono la seconda scheda spingeva il resto sotto la
     * piega; resta la più recente, e «Tutte le chat» porta alle altre. Sul tablet restano due (CALM-HOME-02).
     */
    it('CALM-HOME-02b on the phone layout «Riprendi da qui» shows only the most recent chat; all the others stay one tap away', async () => {
        mockState.controller = makeController()
        mockState.controller.chat.sessions.push(
            { id: 's-old', title: 'Older idea', updated_at: '2026-09-10T10:00:00.000Z' } as never,
            { id: 's-new', title: 'Newest idea', updated_at: '2026-09-12T10:00:00.000Z' } as never,
            { id: 's-mid', title: 'Middle idea', updated_at: '2026-09-11T10:00:00.000Z' } as never,
        )
        const { useTalosTabletLayout, __resetTalosTabletLayoutForTests } = await import('@/composables/useTalosTabletLayout')
        __resetTalosTabletLayoutForTests()
        useTalosTabletLayout().isTablet.value = false
        const wrapper = mount(ChatScreen)
        const cards = wrapper.get('[data-testid="talos-resume-section"]').findAll('.talos-resume-card')
        expect(cards.map(c => c.find('strong').text())).toEqual(['Newest idea'])
        expect(wrapper.find('[data-testid="talos-resume-all"]').exists()).toBe(true)
        // e segue il layout: se diventa tablet (pieghevole aperto, finestra allargata) tornano due
        useTalosTabletLayout().isTablet.value = true
        await flushPromises()
        expect(wrapper.get('[data-testid="talos-resume-section"]').findAll('.talos-resume-card')).toHaveLength(2)
        __resetTalosTabletLayoutForTests()
    })

    it('CALM-HOME-03 without other chats there is nothing to resume, and the incognito pill is still there', () => {
        const wrapper = mount(ChatScreen)
        expect(wrapper.find('[data-testid="talos-resume-section"]').exists()).toBe(false)
        expect(wrapper.find('[data-testid="talos-make-temporary"]').exists()).toBe(true)
    })

    it('DEBT-MOBILE-007 RED: chat thread allows vertical scroll but not viewport pinch zoom', () => {
        const wrapper = mount(ChatScreen)
        expect(wrapper.get('[data-testid="talos-chat-scroll"]').classes()).toContain('touch-pan-y')
    })

    /* Regressione misurata sul Pad (16/10, come la cornice del Codice in K3-AP3): i 78 testi per il lettore di schermo (`sr-only`,
       assoluti) di una chat di 79 messaggi avevano come blocco contenitore la `section.relative` FUORI dallo scorrimento, che non li
       tagliava: `main.overflow-hidden` arrivava a 14.827 px contro 914, e portare in vista l'ultimo messaggio lo faceva scorrere di
       317 px, con tutta la schermata. jsdom non calcola il layout: qui si fissa il contratto, la misura vera è sul Pad. */
    it('CHAT-CORNICE-01 lo scorrimento della chat è il blocco contenitore delle sue righe assolute (la cornice non si allunga)', () => {
        const wrapper = mount(ChatScreen)
        expect(wrapper.get('[data-testid="talos-chat-scroll"]').classes()).toContain('relative')
    })

    it('replaces the hero with the message thread once the conversation starts', () => {
        mockState.controller = makeController([
            { id: '1', role: 'user', content: 'benchmark this', created_at: '', state: 'persisted' },
            { id: '2', role: 'assistant', content: 'On it.', created_at: '', state: 'persisted' },
        ])
        const wrapper = mount(ChatScreen)
        expect(wrapper.find('[data-testid="talos-empty-brand"]').exists()).toBe(false)
        expect(wrapper.find('[data-testid="talos-mobile-message-list"]').exists()).toBe(true)
        expect(wrapper.text()).toContain('benchmark this')
        expect(wrapper.text()).toContain('On it.')
    })

    it('wires the composer send (Enter) through to the controller with the typed prompt', async () => {
        const controller = makeController()
        controller.canSend = ref(true)
        mockState.controller = controller
        const wrapper = mount(ChatScreen)
        const textarea = wrapper.get('[aria-label="Message TALOS"]')
        await textarea.setValue('hello world')
        await textarea.trigger('keydown', { key: 'Enter' })
        await vi.waitFor(() => expect(controller.send).toHaveBeenCalledWith('hello world', null, false))
    })

    it('wires the system picker and attachment tray actions through the shared controller', async () => {
        const controller = makeController()
        controller.attachments.items.push({
            id: 'draft-brief',
            source: 'picker',
            displayName: 'brief.txt',
            mediaType: 'text/plain',
            sizeBytes: 512,
            status: 'authorized',
            vaultFileId: 'vault-brief',
            grantId: 'grant-brief',
            bindingId: 'binding-brief',
            permissions: ['browser.upload', 'model.read'],
            error: null,
        })
        mockState.controller = controller
        const wrapper = mount(ChatScreen, { global: { stubs: { teleport: true } } })
        // il vassoio si carica a richiesta (K3-C Allegati A2, pacchetto d'avvio)
        await vi.dynamicImportSettled()
        await flushPromises()

        expect(wrapper.get('[data-testid="talos-mobile-attachment-tray"]').text()).toContain('brief.txt')
        await wrapper.get('[data-testid="talos-composer-plus"]').trigger('click')
        await vi.dynamicImportSettled()
        await wrapper.get('[aria-label="Attach a file"]').trigger('click')
        await wrapper.get('[aria-label="Remove brief.txt"]').trigger('click')
        expect(controller.attachments.selectFiles).toHaveBeenCalledOnce()
        expect(controller.attachments.remove).toHaveBeenCalledWith('draft-brief')
    })

    it('uses the compact empty-state presentation only while the attachment tray is expanded', async () => {
        const controller = makeController()
        controller.attachments.items.push({
            id: 'draft-brief',
            source: 'picker',
            displayName: 'brief.txt',
            mediaType: 'text/plain',
            sizeBytes: 512,
            status: 'authorized',
            vaultFileId: 'vault-brief',
            grantId: 'grant-brief',
            bindingId: 'binding-brief',
            permissions: ['browser.upload', 'model.read'],
            error: null,
        })
        mockState.controller = controller
        const wrapper = mount(ChatScreen)
        const hero = wrapper.get('[data-testid="talos-empty-brand"]')

        expect(hero.attributes('data-composer-expanded')).toBe('true')
        expect(hero.classes()).toContain('justify-start')
        expect(hero.find('h1').exists()).toBe(true)
        expect(hero.find('[data-testid="talos-home-subtitle"]').exists()).toBe(false)

        controller.attachments.items.splice(0, controller.attachments.items.length)
        await wrapper.vm.$nextTick()

        expect(hero.attributes('data-composer-expanded')).toBe('false')
        expect(hero.classes()).toContain('justify-center')
        // Fase 2 Calm: chiuso il vassoio, il sottotitolo del mockup torna.
        expect(hero.find('[data-testid="talos-home-subtitle"]').exists()).toBe(true)
    })

    it('sends an authorized attachment without text and blocks a failed tray item', async () => {
        const controller = makeController()
        controller.canSend = ref(true)
        controller.attachments.items.push({
            id: 'draft-ready',
            source: 'vault',
            displayName: 'evidence.pdf',
            mediaType: 'application/pdf',
            sizeBytes: 4096,
            status: 'authorized',
            vaultFileId: 'vault-ready',
            grantId: 'grant-ready',
            bindingId: 'binding-ready',
            permissions: ['browser.upload', 'model.read'],
            error: null,
        })
        mockState.controller = controller
        const wrapper = mount(ChatScreen)

        await wrapper.get('[aria-label="Send message"]').trigger('click')
        await vi.waitFor(() => expect(controller.send).toHaveBeenCalledWith('', null, false))

        controller.attachments.items.push({
            ...controller.attachments.items[0],
            id: 'draft-failed',
            displayName: 'spoofed.png',
            status: 'failed',
            error: 'TALOS_ATTACHMENT_SIGNATURE_MISMATCH',
        })
        await wrapper.vm.$nextTick()
        expect(wrapper.get<HTMLButtonElement>('[aria-label="Send message"]').element.disabled).toBe(true)
    })

    it('restores the active session draft after initialization', async () => {
        const controller = makeController()
        controller.chat.activeSession.value = { id: 'chat-draft', title: 'Draft chat' }
        controller.__drafts.set('chat-draft', 'Persisted mobile draft')
        mockState.controller = controller

        const wrapper = mount(ChatScreen)

        await vi.waitFor(() => {
            expect(wrapper.get<HTMLInputElement>('[aria-label="Message TALOS"]').element.value)
                .toBe('Persisted mobile draft')
        })
        expect(controller.chat.loadComposerDraft).toHaveBeenCalledWith('chat-draft')
    })

    it('restores the typed draft when persistence rejects a send', async () => {
        const controller = makeController()
        controller.canSend = ref(true)
        controller.send = vi.fn().mockResolvedValue(false)
        mockState.controller = controller
        const wrapper = mount(ChatScreen)
        const field = wrapper.get('[aria-label="Message TALOS"]')
        await field.setValue('Do not lose this')

        await field.trigger('keydown', { key: 'Enter' })
        await vi.waitFor(() => {
            expect(wrapper.get<HTMLInputElement>('[aria-label="Message TALOS"]').element.value)
                .toBe('Do not lose this')
        })
        expect(controller.send).toHaveBeenCalledWith('Do not lose this', null, false)
    })

    it('P1-CTX-UI-04 keeps a turn override after rejection and consumes it after acceptance', async () => {
        const controller = makeController()
        controller.canSend = ref(true)
        controller.chat.activeSession.value = {
            id: 'chat-policy',
            title: 'Policy chat',
            metadata: {},
        }
        controller.chat.sessions.push(controller.chat.activeSession.value)
        controller.send = vi.fn()
            .mockResolvedValueOnce(false)
            .mockResolvedValueOnce(true)
        mockState.controller = controller
        const wrapper = mount(ChatScreen)
        const composer = wrapper.getComponent(TalosMobileComposer)
        const override = {
            mode: 'smart_relevant_v1' as const,
            included_file_ids: ['vault-brief'],
            excluded_file_ids: [],
        }
        composer.vm.$emit('updateLibraryTurnOverride', override)
        await wrapper.vm.$nextTick()
        await wrapper.get('[aria-label="Message TALOS"]').setValue('Use this brief')

        composer.vm.$emit('send')
        await vi.waitFor(() => expect(controller.send).toHaveBeenCalledWith(
            'Use this brief',
            override,
            false,
        ))
        await vi.waitFor(() => expect(composer.props('libraryTurnOverride')).toEqual(override))

        composer.vm.$emit('send')
        await vi.waitFor(() => expect(controller.send).toHaveBeenCalledTimes(2))
        await vi.waitFor(() => expect(composer.props('libraryTurnOverride')).toBeNull())
    })

    it('reuses a message prompt and focuses the composer', async () => {
        const controller = makeController([
            { id: 'user-1', role: 'user', content: 'Reuse this prompt', created_at: '', state: 'persisted' },
        ])
        mockState.controller = controller
        const wrapper = mount(ChatScreen, { attachTo: document.body })
        wrapper.getComponent(TalosMobileMessageList).vm.$emit('reuse', 'user-1')
        await wrapper.vm.$nextTick()

        const field = wrapper.get<HTMLTextAreaElement>('[aria-label="Message TALOS"]')
        expect(field.element.value).toBe('Reuse this prompt')
        expect(document.activeElement).toBe(field.element)
    })

    it('forwards resend and retry actions to the controller', async () => {
        const controller = makeController([
            { id: 'user-1', role: 'user', content: 'Prompt', created_at: '', state: 'persisted' },
            { id: 'assistant-1', role: 'assistant', content: 'Answer', created_at: '', state: 'persisted' },
        ])
        mockState.controller = controller
        const wrapper = mount(ChatScreen)
        wrapper.getComponent(TalosMobileMessageList).vm.$emit('resend', 'user-1')
        wrapper.getComponent(TalosMobileMessageList).vm.$emit('retry', 'assistant-1')
        await wrapper.vm.$nextTick()
        expect(controller.resendMessage).toHaveBeenCalledWith('user-1')
        expect(controller.retryAssistantMessage).toHaveBeenCalledWith('assistant-1')
    })

    // CONT-08 (25/09/2026): «Continua» sotto una risposta fermata dal limite manda un messaggio nuovo, come il composer.
    it('CONT-08 «Continua» sends a new “Continue” message through the controller', async () => {
        const controller = makeController([
            { id: 'user-1', role: 'user', content: 'Prompt', created_at: '', state: 'persisted' },
            { id: 'assistant-1', role: 'assistant', content: 'Answer that stops', created_at: '', state: 'persisted' },
        ])
        mockState.controller = controller
        const wrapper = mount(ChatScreen)
        wrapper.getComponent(TalosMobileMessageList).vm.$emit('continueAfterLimit', 'assistant-1')
        await flushPromises()
        expect(controller.send).toHaveBeenCalledWith('Continue', null, false)
    })

    it('exposes the orchestrated session actions to the app shell (F1-T3 header/sidebar)', async () => {
        const controller = makeController()
        controller.chat.sessions.push(
            { id: 'chat-2', title: 'Release review' },
            { id: 'chat-1', title: 'Architecture notes' },
        )
        controller.chat.activeSession.value = { id: 'chat-2', title: 'Release review' }
        mockState.controller = controller
        const wrapper = mount(ChatScreen, { attachTo: document.body })

        const exposed = wrapper.vm as unknown as { selectSession: (id: string) => void }
        exposed.selectSession('chat-1')
        await vi.waitFor(() => expect(controller.selectSession).toHaveBeenCalledWith('chat-1'))
        // Owner 2026-09-13: gli allegati seguono la loro chat — si mettono da parte, non si revocano.
        expect(controller.attachments.setAside).toHaveBeenCalledTimes(1)
        expect(controller.attachments.discardAll).not.toHaveBeenCalled()
    })

    /**
     * F-14. The notice is the visible half of the promise, and the assertion
     * that the CONVERSATION is still there is the regression guard.
     *
     * The first cut placed the notice between the setup block's `v-if` and the
     * message list's `v-else`, which silently broke the chain: the conversation
     * would have vanished in exactly the chats that show this notice. It
     * typechecks, it is valid HTML, and no existing test covered it.
     */
    it('tells a temporary chat what it is — without eating the conversation', async () => {
        const controller = makeController([
            { id: 'user-1', role: 'user', content: 'un segreto', created_at: '', state: 'persisted' },
        ])
        controller.chat.activeSession.value = { id: 'tmp-abc', title: 'Chat temporanea' }
        mockState.controller = controller
        const wrapper = mount(ChatScreen, { attachTo: document.body })
        await flushPromises()

        const notice = wrapper.get('[data-testid="talos-temporary-chat-notice"]')
        // Both halves. The second is the one nobody else writes.
        expect(notice.text()).toContain('Not saved on this device')
        expect(notice.text()).toContain('provider still receives it')
        expect(wrapper.findComponent(TalosMobileMessageList).exists()).toBe(true)
    })

    /**
     * Owner 2026-07-30 asked whether the composer pill had kept up with the
     * recent work. It had not: F-14 suppressed the Library inside the
     * controller and this computed did not know, so the pill went on
     * advertising "Broad · N sources" while the model was sent none of them.
     *
     * The direction of that lie is the dangerous one — you would believe your
     * documents were in play and trust an answer that never saw them.
     */
    /**
     * Owner 2026-07-30: «il pulsante chat temporanea non sa attivare nessun
     * feedback». A mode you cannot see is a mode you forget you are in — and
     * forgetting THIS one means typing something into a chat you believe is
     * kept, or trusting a kept chat to vanish.
     */
    it('wears the mode before a single word is typed', async () => {
        const controller = makeController()
        controller.chat.activeSession.value = { id: 'tmp-abc', title: 'Temporanea' }
        mockState.controller = controller
        const wrapper = mount(ChatScreen, { attachTo: document.body })
        await flushPromises()

        expect(wrapper.find('[data-testid="talos-temporary-chat-badge"]').exists()).toBe(true)
        expect(wrapper.find('[data-testid="talos-temporary-welcome"]').exists()).toBe(true)
        expect(wrapper.get('[data-testid="talos-empty-brand"]').attributes('data-temporary')).toBe('true')
        // And the offer to convert is gone: it is already converted.
        expect(wrapper.find('[data-testid="talos-make-temporary"]').exists()).toBe(false)
    })

    /**
     * Owner 2026-07-30: the offer had no way back. A switch you can only flip
     * one way is a trap — you try the mode to see what it is and cannot undo
     * it. Same rule as its twin: only while the chat is empty, because that is
     * the only moment when leaving costs nothing.
     */
    it('offers the way back out of a temporary chat', async () => {
        const controller = makeController()
        controller.chat.activeSession.value = { id: 'tmp-abc', title: 'Temporanea' }
        mockState.controller = controller
        const wrapper = mount(ChatScreen, { attachTo: document.body })
        await flushPromises()

        await wrapper.get('[data-testid="talos-make-permanent"]').trigger('click')

        expect(controller.sessionLifecycle.newSession).toHaveBeenCalledWith(undefined)
    })

    /**
     * Owner 2026-07-30: the offer had no way back. A switch you can only flip
     * one way is a trap — you try the mode to see what it is and cannot undo
     * it. Same rule as its twin: only while the chat is empty, because that is
     * the only moment when leaving costs nothing.
     */
    it('offers the way back out of a temporary chat', async () => {
        const controller = makeController()
        controller.chat.activeSession.value = { id: 'tmp-abc', title: 'Temporanea' }
        mockState.controller = controller
        const wrapper = mount(ChatScreen, { attachTo: document.body })
        await flushPromises()

        expect(wrapper.find('[data-testid="talos-make-permanent"]').exists()).toBe(true)
    })

    /**
     * Owner 2026-07-31, second word on the same subject. First: «una chat
     * avviata già in modo non temporaneo NON PUÒ essere modificata in chat
     * temporanea… fai sparire anche i relativi tasti» — so I removed the pill
     * entirely. Then, seeing it gone: «la pill modalità incognito sotto la
     * scritta welcome è sparita e non doveva sparire».
     *
     * Both are satisfiable at once, because they are about different things.
     * His rule is about CONVERTING a conversation, and nothing converts any
     * more: the pill opens a NEW incognito chat exactly like the menu entry.
     * And it lives inside the empty state, so the chat it leaves has nothing in
     * it — there is no conversation to convert even in principle.
     *
     * What it does is covered end to end in mobile-incognito-switch.e2e; a
     * mocked lifecycle here could not see the layer that dropped the option
     * twice. This owns the rendering rule: WHEN it is offered.
     */
    it('offers incognito on the welcome of an empty ordinary chat', async () => {
        const controller = makeController()
        controller.chat.activeSession.value = { id: 'chat-1', title: 'Normale' }
        mockState.controller = controller
        const wrapper = mount(ChatScreen, { attachTo: document.body })
        await flushPromises()

        expect(wrapper.find('[data-testid="talos-make-temporary"]').exists()).toBe(true)
    })

    /** The rule that keeps his first instruction true: nothing converts. */
    it('withdraws the offer once the chat has something in it', async () => {
        const controller = makeController([
            { id: 'user-1', role: 'user', content: 'ciao', created_at: '', state: 'persisted' },
        ])
        controller.chat.activeSession.value = { id: 'chat-1', title: 'Normale' }
        mockState.controller = controller
        const wrapper = mount(ChatScreen, { attachTo: document.body })
        await flushPromises()

        expect(wrapper.find('[data-testid="talos-make-temporary"]').exists()).toBe(false)
    })

    it('does not advertise the Library in a chat that is not sending it', async () => {
        const controller = makeController([
            { id: 'user-1', role: 'user', content: 'un segreto', created_at: '', state: 'persisted' },
        ])
        controller.chat.activeSession.value = { id: 'tmp-abc', title: 'Chat temporanea' }
        mockState.settings.state.shell.library_context_enabled = true
        mockState.controller = controller
        const wrapper = mount(ChatScreen, { attachTo: document.body })
        await flushPromises()

        expect(wrapper.getComponent(TalosMobileComposer).props('libraryContextEnabled')).toBe(false)
    })

    it('still advertises it in an ordinary chat, so the guard is not just off', async () => {
        const controller = makeController([
            { id: 'user-1', role: 'user', content: 'ciao', created_at: '', state: 'persisted' },
        ])
        controller.chat.activeSession.value = { id: 'chat-1', title: 'Normale' }
        mockState.settings.state.shell.library_context_enabled = true
        mockState.controller = controller
        const wrapper = mount(ChatScreen, { attachTo: document.body })
        await flushPromises()

        expect(wrapper.getComponent(TalosMobileComposer).props('libraryContextEnabled')).toBe(true)
    })

    it('says nothing of the sort in an ordinary chat', async () => {
        const controller = makeController([
            { id: 'user-1', role: 'user', content: 'ciao', created_at: '', state: 'persisted' },
        ])
        controller.chat.activeSession.value = { id: 'chat-1', title: 'Normale' }
        mockState.controller = controller
        const wrapper = mount(ChatScreen, { attachTo: document.body })
        await flushPromises()

        expect(wrapper.find('[data-testid="talos-temporary-chat-notice"]').exists()).toBe(false)
        expect(wrapper.findComponent(TalosMobileMessageList).exists()).toBe(true)
    })

    it('routes new, select, rename, and delete session actions to the controller', async () => {
        const controller = makeController()
        controller.chat.sessions.push({ id: 'chat-1', title: 'Architecture notes' })
        controller.chat.activeSession.value = { id: 'chat-1', title: 'Architecture notes' }
        mockState.controller = controller
        const wrapper = mount(ChatScreen, { attachTo: document.body })

        const exposed = wrapper.vm as unknown as {
            newSession: () => void
            renameSession: (id: string, title: string) => void
            deleteSession: (id: string) => void
        }
        exposed.newSession()
        await vi.waitFor(() => expect(controller.newSession).toHaveBeenCalledTimes(1))
        await vi.waitFor(() => expect(controller.attachments.setAside).toHaveBeenCalledTimes(1))
        expect(controller.attachments.discardAll).not.toHaveBeenCalled()
        await flushPromises() // R2-7: release the runner busy-guard fully

        exposed.renameSession('chat-1', 'Renamed notes')
        await vi.waitFor(() => expect(controller.renameSession).toHaveBeenCalledWith('chat-1', 'Renamed notes'))
        await flushPromises()

        exposed.deleteSession('chat-1')
        await vi.waitFor(() => expect(controller.deleteSession).toHaveBeenCalledWith('chat-1'))
    })

    it('shows an actionable persistence failure and retries without opening Settings', async () => {
        const controller = makeController()
        controller.chat.state.persistenceStatus = 'error'
        controller.chat.state.persistenceError = 'Local chat storage is unavailable. sqlite locked'
        mockState.controller = controller
        const wrapper = mount(ChatScreen)

        expect(wrapper.get('[role="alert"]').text()).toContain('sqlite locked')
        await wrapper.get('[data-testid="talos-chat-storage-retry"]').trigger('click')
        expect(controller.chat.retryPersistence).toHaveBeenCalledTimes(1)
    })

    it('keeps Cancel byte-identical and applies Insert and Replace only on explicit choice', async () => {
        const controller = makeController()
        controller.promptEnhancement.value = {
            enhanced_prompt: 'Enhanced execution brief',
            summary: 'Added acceptance checks.',
            applied_principles: ['Acceptance checks'],
            model_profile_id: 'anthropic:claude-live',
            provider: 'anthropic',
            model: 'claude-live',
            enhancement_mode: 'model',
            original_prompt: 'Original bytes  ',
        }
        mockState.controller = controller
        const wrapper = mount(ChatScreen, { attachTo: document.body })
        const field = wrapper.get<HTMLTextAreaElement>('[aria-label="Message TALOS"]')
        const composer = wrapper.getComponent(TalosMobileComposer)
        await field.setValue('Original bytes  ')

        composer.vm.$emit('cancelPromptEnhancement')
        await vi.waitFor(() => expect(controller.clearPromptEnhancement).toHaveBeenCalledTimes(1))
        expect(field.element.value).toBe('Original bytes  ')

        controller.promptEnhancement.value = {
            ...controller.promptEnhancement.value,
            enhanced_prompt: 'Enhanced execution brief',
            summary: 'Added acceptance checks.',
            applied_principles: ['Acceptance checks'],
            model_profile_id: 'anthropic:claude-live',
            provider: 'anthropic',
            model: 'claude-live',
            enhancement_mode: 'model',
            original_prompt: 'Original bytes  ',
        }
        composer.vm.$emit('insertPromptEnhancement')
        await vi.waitFor(() => expect(field.element.value).toBe('Original bytes  \n\nEnhanced execution brief'))
        expect(controller.chat.saveComposerDraft).toHaveBeenLastCalledWith(
            'Original bytes  \n\nEnhanced execution brief',
            'new',
        )

        controller.promptEnhancement.value = {
            enhanced_prompt: 'Replacement brief',
            summary: '',
            applied_principles: [],
            model_profile_id: 'anthropic:claude-live',
            provider: 'anthropic',
            model: 'claude-live',
            enhancement_mode: 'model',
            original_prompt: field.element.value,
        }
        composer.vm.$emit('replacePromptEnhancement')
        await vi.waitFor(() => expect(field.element.value).toBe('Replacement brief'))
        expect(controller.chat.saveComposerDraft).toHaveBeenLastCalledWith('Replacement brief', 'new')
    })

    it('routes model and context slash commands and creates a durable new session', async () => {
        const controller = makeController()
        mockState.controller = controller
        const wrapper = mount(ChatScreen)
        const composer = wrapper.getComponent(TalosMobileComposer)
        const field = wrapper.get('[aria-label="Message TALOS"]')
        await vi.waitFor(() => expect(controller.chat.loadComposerDraft).toHaveBeenCalledWith('new'))

        await field.setValue('/model')
        composer.vm.$emit('selectSlashCommand', 'open_model_center')
        await vi.waitFor(() => expect(mockState.routerPush).toHaveBeenCalledWith({
            name: 'settings-models',
        }))
        expect(field.element.value).toBe('')
        expect(controller.__drafts.has('new')).toBe(false)

        await field.setValue('/context')
        composer.vm.$emit('selectSlashCommand', 'open_context_vault')
        await vi.waitFor(() => expect(mockState.routerPush).toHaveBeenCalledWith({ name: 'context' }))

        await field.setValue('/new')
        composer.vm.$emit('selectSlashCommand', 'new_session')
        await vi.waitFor(() => expect(controller.newSession).toHaveBeenCalledTimes(1))
        expect(controller.clearPromptEnhancement).toHaveBeenCalled()
    })

    it('clears enhancement state on send and session ownership changes', async () => {
        const controller = makeController()
        controller.canSend = ref(true)
        controller.chat.sessions.push({ id: 'chat-1', title: 'Existing chat' })
        controller.chat.activeSession.value = { id: 'chat-1', title: 'Existing chat' }
        mockState.controller = controller
        const wrapper = mount(ChatScreen, { attachTo: document.body })

        const field = wrapper.get('[aria-label="Message TALOS"]')
        await field.setValue('send me')
        await field.trigger('keydown', { key: 'Enter' })
        await vi.waitFor(() => expect(controller.send).toHaveBeenCalled())

        ;(wrapper.vm as unknown as { newSession: () => void }).newSession()
        await vi.waitFor(() => expect(controller.newSession).toHaveBeenCalled())
        expect(controller.clearPromptEnhancement.mock.calls.length).toBeGreaterThanOrEqual(2)
    })
})

// F2-T6 — first-run setup checklist in the welcome state: REAL progress only
// (key present, model chosen), dismissible with persistence, no fake steps.
describe('welcome setup checklist (F2-T6)', () => {
    it('shows honest not-done steps when nothing is configured', () => {
        const wrapper = mount(ChatScreen)
        const checklist = wrapper.get('[data-testid="talos-setup-checklist"]')
        expect(checklist.text()).toContain('Add a provider key')
        expect(checklist.text()).toContain('Choose your model')
    })

    it('routes setup and composer entry points to their dedicated Model Lab pages', async () => {
        const wrapper = mount(ChatScreen)
        await wrapper.get('[data-testid="talos-setup-step-key"]').trigger('click')
        expect(mockState.routerPush).toHaveBeenCalledWith({ name: 'settings-models-providers' })

        await wrapper.get('[data-testid="talos-setup-step-model"]').trigger('click')
        expect(mockState.routerPush).toHaveBeenCalledWith({ name: 'settings-models-catalog' })

        wrapper.getComponent(TalosMobileComposer).vm.$emit('openModelLab')
        expect(mockState.routerPush).toHaveBeenCalledWith({ name: 'settings-models' })
    })

    /**
     * ⛔⛔ Owner 2026-08-09, con la fotografia: chiudendo del tutto l'app e
     * riaprendola compariva «Completa la configurazione — Aggiungi una chiave
     * provider · Scegli il modello» su un'app configurata da settimane. Due
     * centimetri sotto, nella stessa schermata, c'era gia' «Preparazione
     * dell'archivio locale delle chat».
     *
     * RIPRODOTTO sul Pad: compare a t+4s dall'avvio a freddo e sparisce da
     * sola. Non e' un dato sbagliato, e' un dato che non c'e' ANCORA — e «non
     * lo so» veniva trattato come «non ce l'hai».
     */
    it('⛔ TACE finche l archivio non e pronto: «non lo so» non e «non ce l hai»', () => {
        const controller = makeController()
        controller.chat.state.persistenceStatus = 'loading'
        mockState.controller = controller
        const wrapper = mount(ChatScreen)
        expect(wrapper.find('[data-testid="talos-setup-checklist"]').exists()).toBe(false)
    })

    /**
     * Owner 2026-08-09: «non mi piace la scritta preparazione etc, metti uno
     * spinner al centro con una scritta caricamento chat».
     *
     * ⛔ Il pezzo che vale il test non è il girello: è che lo stesso fatto non
     * venga detto DUE volte. «Preparazione dell'archivio» viveva nella riga che
     * spiega perché il tasto invia è spento, insieme a «aggiungi una chiave» e
     * «scegli un modello» — cose DA FARE. Un'attesa non è una di quelle, e
     * lasciarla lì mentre il girello gira dice la stessa cosa in due posti con
     * due parole diverse.
     */
    it('⛔ l archivio che si apre e un GIRELLO al centro, e non anche una riga sotto', () => {
        const controller = makeController()
        controller.chat.state.persistenceStatus = 'loading'
        controller.sendDisabledReason.value = 'Preparazione dell’archivio locale delle chat'
        mockState.controller = controller
        const wrapper = mount(ChatScreen)

        const girello = wrapper.find('[data-testid="talos-chat-loading"]')
        expect(girello.exists()).toBe(true)
        // Il banco gira in inglese: la chiave è la stessa, la lingua no.
        expect(girello.text()).toContain('Loading chats')
        // Owner 29/10 sera (mockup «Caricamenti vivi» v6, «Quella della Chat ovunque»): il velo è `TalosAttesaCarta`, e la regione
        // `status` è UNA, la riga dentro la carta (ha il suo nome coi secondi dopo 2 s); il velo l'ha ceduta (ATTESA-03).
        expect(girello.attributes('role')).toBeUndefined()
        expect(girello.findAll('[role="status"]')).toHaveLength(1)
        expect(girello.get('[role="status"]').attributes('aria-label')).toBe('Loading chats')
        expect(wrapper.findComponent({ name: 'TalosAttesaCarta' }).exists()).toBe(true)

        // ⛔ E il doppione sotto il compositore tace.
        expect(wrapper.findComponent({ name: 'TalosMobileComposer' }).props('sendDisabledReason'))
            .toBe('')
    })

    /**
     * ⛔⭐ A CHAT PIENA IL GIRELLO C'È LO STESSO — ed è il difetto che questo
     * test presidia, non una preferenza.
     *
     * Fino al 2026-08-09 questo test asseriva l'OPPOSTO: `exists()` doveva
     * essere `false`. Non perché fosse giusto, ma perché il girello viveva
     * dentro l'introduzione, e l'introduzione si vede solo a chat vuota. Chi
     * apriva una conversazione già piena non aveva nessun segnale al centro
     * mentre l'archivio si apriva: metà delle persone, nessun girello.
     *
     * Una limitazione dell'implementazione era stata scritta come se fosse un
     * requisito, e il test la teneva ferma. Owner: «deve essere un popup overlay
     * non innestato nello sfondo chat» — e un overlay non ha motivo di sparire
     * quando ci sono dei messaggi sotto.
     */
    it('⛔ a chat PIENA il girello c e lo stesso, e la riga sotto tace', () => {
        const controller = makeController([{
            id: 'm1', role: 'user', content: 'ciao', created_at: '2026-08-09T10:00:00.000Z',
        }])
        controller.chat.state.persistenceStatus = 'loading'
        controller.sendDisabledReason.value = 'Preparazione dell’archivio locale delle chat'
        mockState.controller = controller
        const wrapper = mount(ChatScreen)

        const girello = wrapper.find('[data-testid="talos-chat-loading"]')
        expect(girello.exists()).toBe(true)
        expect(girello.text()).toContain('Loading chats')
        expect(wrapper.findComponent({ name: 'TalosMobileComposer' }).props('sendDisabledReason'))
            .toBe('')
    })

    /**
     * ⛔ È un OVERLAY, non un paragrafo che scorre coi messaggi.
     *
     * Senza questa prova, il girello potrebbe tornare a essere un `<p>` dentro
     * la lista — che è com'era — e il test qui sopra passerebbe identico: il
     * testid esiste in entrambi i casi. Quello che distingue le due cose è che
     * l'overlay è **fuori** dal contenitore che scorre e copre lo schermo.
     */
    it('⛔ il girello e un overlay a tutto schermo, fratello della radice', () => {
        const controller = makeController([{
            id: 'm1', role: 'user', content: 'ciao', created_at: '2026-08-09T10:00:00.000Z',
        }])
        controller.chat.state.persistenceStatus = 'loading'
        mockState.controller = controller
        const wrapper = mount(ChatScreen)

        const girello = wrapper.find('[data-testid="talos-chat-loading"]')
        const classi = girello.attributes('class') ?? ''
        expect(classi).toContain('fixed')
        expect(classi).toContain('inset-0')
        // Figlio DIRETTO della sezione: se qualcuno lo rimettesse dentro la
        // lista dei messaggi o dentro l'introduzione, il genitore non sarebbe
        // piu' la radice.
        expect(girello.element.parentElement?.getAttribute('data-testid')).toBe('mobile-screen')
    })

    it('e riappare appena l archivio e pronto e manca davvero qualcosa', () => {
        const controller = makeController()
        controller.chat.state.persistenceStatus = 'ready'
        controller.segretiLetti.value = true
        mockState.controller = controller
        const wrapper = mount(ChatScreen)
        expect(wrapper.find('[data-testid="talos-setup-checklist"]').exists()).toBe(true)
    })

    /*
     * ⛔⛔ IL DEPOSITO SICURO HA UN TEMPO SUO — 2026-08-13.
     *
     * MISURATO sul Pad: con QUATTRO chiavi salvate
     * (`openrouter`, `openai`, `anthropic`, `search.tavily`) la schermata
     * diceva «Aggiungi una chiave provider» e bloccava l'invio. Il database
     * delle chat era gia' `ready`, ma i segreti non erano ancora stati letti —
     * e `secrets` nasce con tutti `false`, cioe' con il valore che ACCUSA.
     *
     * Questo test morde su quella finestra: archivio pronto, segreti non
     * ancora letti ⇒ la lista TACE. Col codice di prima era `true`.
     */
    /*
     * ⛔⛔ IL PAD ERA OFFLINE, E TALOS ACCUSAVA LA PERSONA — 2026-08-13.
     *
     * MISURATO: `Wi-Fi is disabled`, i tre elenchi modelli falliti con
     * `Unable to resolve host "api.openai.com"`, e la schermata diceva
     * «Aggiungi una chiave provider» mentre sul disco c'erano QUATTRO chiavi
     * e il modello era scelto. Senza elenchi non ci sono profili, e senza
     * profili `has_secret` e' falso ovunque: la catena e' corretta, la
     * conclusione e' falsa.
     *
     * Questo test morde su quella finestra. Col codice di prima era `true`.
     */
    it('TACE quando nessun elenco modelli e stato letto: offline non e «non hai la chiave»', () => {
        const controller = makeController()
        controller.chat.state.persistenceStatus = 'ready'
        controller.segretiLetti.value = true
        controller.cataloghiNonLetti = new Set(['openai', 'anthropic', 'openrouter'])
        mockState.controller = controller
        const wrapper = mount(ChatScreen)
        expect(wrapper.find('[data-testid="talos-setup-checklist"]').exists()).toBe(false)
    })

    it('TACE finche il deposito SICURO non e stato letto, anche ad archivio pronto', () => {
        const controller = makeController()
        controller.chat.state.persistenceStatus = 'ready'
        controller.segretiLetti.value = false
        mockState.controller = controller
        const wrapper = mount(ChatScreen)
        expect(wrapper.find('[data-testid="talos-setup-checklist"]').exists()).toBe(false)
    })

    it('hides when setup is genuinely complete', () => {
        const controller = makeController()
        controller.profiles.value = [{
            id: 'profile-a', provider: 'anthropic', model: 'claude', display_name: 'Claude',
            status: 'healthy', has_secret: true, effort_levels: ['high'], supports_thinking: true,
            show_in_composer: true, capabilities: null, probe_ok: true,
        }] as never
        controller.selectedModelId.value = 'profile-a' as never
        mockState.controller = controller
        const wrapper = mount(ChatScreen)
        expect(wrapper.find('[data-testid="talos-setup-checklist"]').exists()).toBe(false)
    })

    it('stays hidden once dismissed and persists the dismissal', async () => {
        const wrapper = mount(ChatScreen)
        await wrapper.get('[data-testid="talos-setup-dismiss"]').trigger('click')
        expect(mockState.settings.setOnboarding).toHaveBeenCalledWith({ setup_dismissed: true })

        mockState.settings.state.onboarding = { intro_version: 1, intro_outcome: 'completed', setup_dismissed: true }
        const fresh = mount(ChatScreen)
        expect(fresh.find('[data-testid="talos-setup-checklist"]').exists()).toBe(false)
    })
})

describe('immersive chrome clearance (F2 capture fix)', () => {
    it('adds top padding so messages never slide under the floating pills', () => {
        ;(mockState.settings.state as Record<string, unknown>).shell = { immersive_header: true }
        const wrapper = mount(ChatScreen)
        expect(wrapper.get('[data-testid="talos-chat-scroll"]').classes()).toContain('pt-[calc(3.5rem+env(safe-area-inset-top))]')
    })

    it('keeps the flush top under the classic header', () => {
        ;(mockState.settings.state as Record<string, unknown>).shell = { immersive_header: false }
        const wrapper = mount(ChatScreen)
        expect(wrapper.get('[data-testid="talos-chat-scroll"]').classes()).not.toContain('pt-[calc(3.5rem+env(safe-area-inset-top))]')
    })

    // Blocchi di codice (bozzetto approvato dall'owner 23/10): la testata del blocco resta ferma scorrendo (sticky), subito sotto
    // le pillole immersive. Il margine c'è già: è il padding dello scorrimento, e Chromium misura il `top` dello sticky dal bordo
    // interno del padding. Uno scostamento in più si SOMMA: con `--talos-code-header-top` a 3.5rem+area sicura la testata si
    // fermava al doppio, a ~192 px (Pad, vc168, foto 25-sticky-meta). Quindi lo scorrimento non dà nessuno scostamento.
    it('BLOCCO-STICKY-01 the sticky code header stops right below the immersive pills: the scroll padding is the only offset', () => {
        for (const immersive_header of [true, false]) {
            ;(mockState.settings.state as Record<string, unknown>).shell = { immersive_header }
            const wrapper = mount(ChatScreen)
            const scorrimento = wrapper.get('[data-testid="talos-chat-scroll"]').element as HTMLElement
            expect(scorrimento.style.getPropertyValue('--talos-code-header-top'), String(immersive_header)).toBe('')
            expect(scorrimento.classList.contains('pt-[calc(3.5rem+env(safe-area-inset-top))]')).toBe(immersive_header)
            wrapper.unmount()
        }
    })
})

// Owner 2026-09-13 — «una bozza per ogni chat». Prima (D-F2-1) una chat senza messaggi
// usava l'ambito condiviso «new», e ogni chat nuova ereditava la bozza della precedente
// (visto sul Pad: «Buon» in una chat appena aperta). Ora l'ambito e' l'id della chat, e
// «new» resta solo dove una chat non esiste ancora.
describe('Bozza per chat — l’ambito è la chat, anche senza messaggi', () => {
    it('chat senza messaggi → bozza sotto il SUO id; chat con messaggi → idem; niente in «new»', async () => {
        const controller = makeController()
        mockState.controller = controller
        controller.chat.activeSession.value = { id: 's-vuota', title: 'New chat', surface: 'chat', has_messages: false }
        const wrapper = mount(ChatScreen, { global: { stubs: { teleport: true } } })
        await flushPromises()
        await wrapper.get('textarea').setValue('bozza in attesa')
        await vi.waitFor(() => expect(controller.__drafts.get('s-vuota')).toBe('bozza in attesa'), { timeout: 4000 })
        // ⛔ Il verso contrario: l'ambito condiviso resta vuoto, quindi la prossima chat nuova non eredita niente.
        expect(controller.__drafts.has('new')).toBe(false)
        wrapper.unmount()

        const piena = makeController()
        mockState.controller = piena
        piena.chat.activeSession.value = { id: 's-piena', title: 'Chat vera', surface: 'chat', has_messages: true }
        const w2 = mount(ChatScreen, { global: { stubs: { teleport: true } } })
        await flushPromises()
        await w2.get('textarea').setValue('seguito')
        await vi.waitFor(() => expect(piena.__drafts.get('s-piena')).toBe('seguito'), { timeout: 4000 })
        expect(piena.__drafts.has('new')).toBe(false)
        w2.unmount()
    })
})

/**
 * ⭐ B3 F4-A — la schermata collega Accoda, la striscia della coda e «Riprendi» al controller (decisioni owner 24/09,
 * D-B3-01…04). Controller e store qui sono finti: le loro regole hanno le loro prove (codaNelloStore,
 * codaNelController, riprendi); qui si prova il FILO.
 */
describe('B3 — Accoda, coda del giro e Riprendi nella schermata', () => {
    function giroVivoQui(controller: ReturnType<typeof makeController>, sessionId = 's-1'): void {
        controller.chat.activeSession.value = { id: sessionId, title: 'Chat', surface: 'chat', has_messages: true } as never
        controller.chat.state.sending = true
        controller.chat.state.sendingSessionId = sessionId
        controller.composerBusy.value = 'this-chat'
        controller.canQueue.value = true
    }

    async function montaConLaStriscia() {
        const wrapper = mount(ChatScreen, { global: { stubs: { teleport: true } } })
        await flushPromises()
        await vi.dynamicImportSettled()
        await flushPromises()
        return wrapper
    }

    it('CS-CODA-01 Accoda: il testo va in coda nella chat aperta e il campo si svuota, come dopo un invio', async () => {
        const controller = makeController()
        giroVivoQui(controller)
        mockState.controller = controller
        const wrapper = mount(ChatScreen, { global: { stubs: { teleport: true } } })
        await flushPromises()
        const composer = wrapper.getComponent(TalosMobileComposer)
        expect(composer.props('canQueue')).toBe(true)
        expect(composer.props('queueDisabledReason')).toBe('')
        await wrapper.get('textarea').setValue('la prossima')
        composer.vm.$emit('queue', 'la prossima')
        await vi.waitFor(() => expect(controller.queueMessage).toHaveBeenCalledWith('la prossima'))
        await vi.waitFor(() => expect(wrapper.get<HTMLTextAreaElement>('textarea').element.value).toBe(''))
        await vi.waitFor(() => expect(controller.__drafts.has('s-1')).toBe(false), { timeout: 4000 })
        expect(controller.send).not.toHaveBeenCalled()
        wrapper.unmount()
    })

    it('CS-CODA-02 un rifiuto (coda piena) si dice con un avviso e il testo RESTA nel campo', async () => {
        const { useTalosMobileToasts } = await import('@/stores/toasts')
        const toasts = useTalosMobileToasts()
        for (const toast of toasts.items.value) toasts.dismiss(toast.id)
        const controller = makeController()
        giroVivoQui(controller)
        controller.queueMessage.mockResolvedValueOnce({ ok: false, rifiuto: 'coda-piena' })
        mockState.controller = controller
        const wrapper = mount(ChatScreen, { global: { stubs: { teleport: true } } })
        await flushPromises()
        await wrapper.get('textarea').setValue('non ci sta')
        wrapper.getComponent(TalosMobileComposer).vm.$emit('queue', 'non ci sta')
        await vi.waitFor(() => expect(toasts.items.value.map((toast) => toast.message).join(' ')).toContain('10'))
        expect(wrapper.get<HTMLTextAreaElement>('textarea').element.value).toBe('non ci sta')
        wrapper.unmount()
    })

    it('CS-CODA-03 Accoda arrivato quando il giro è già finito: parte come un invio normale, non si perde', async () => {
        const controller = makeController()
        controller.chat.activeSession.value = { id: 's-1', title: 'Chat', surface: 'chat', has_messages: true } as never
        mockState.controller = controller
        const wrapper = mount(ChatScreen, { global: { stubs: { teleport: true } } })
        await flushPromises()
        await wrapper.get('textarea').setValue('arrivato tardi')
        wrapper.getComponent(TalosMobileComposer).vm.$emit('queue', 'arrivato tardi')
        await vi.waitFor(() => expect(controller.send).toHaveBeenCalledWith('arrivato tardi', null, false))
        expect(controller.queueMessage).not.toHaveBeenCalled()
        wrapper.unmount()
    })

    it('CS-CODA-04 la striscia compare sopra il compositore SOLO con voci nella coda della chat aperta', async () => {
        const controller = makeController()
        giroVivoQui(controller)
        controller.chat.state.queues = { altra: { voci: [{ id: 'x', testo: 'di un’altra chat', creataAlle: 'a' }], inPausa: false } }
        mockState.controller = controller
        const wrapper = await montaConLaStriscia()
        expect(wrapper.find('[data-testid="talos-queue-strip"]').exists()).toBe(false)
        controller.chat.state.queues = {
            ...controller.chat.state.queues,
            's-1': { voci: [{ id: 'v1', testo: 'in coda qui', creataAlle: 'b' }], inPausa: false },
        }
        await flushPromises()
        await vi.dynamicImportSettled()
        await flushPromises()
        const strip = wrapper.get('[data-testid="talos-queue-strip"]')
        expect(strip.text()).toContain('in coda qui')
        // Sopra il compositore, nello stesso contenitore agganciato (la sua altezza entra nel margine della lista).
        expect(wrapper.get('[data-testid="talos-composer-position"]').element.contains(strip.element)).toBe(true)
        const composer = wrapper.get('[data-testid="talos-mobile-composer"]').element
        expect(strip.element.compareDocumentPosition(composer) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
        wrapper.unmount()
    })

    it.each([
        [true, 'punto-sicuro'],
        [false, 'ferma-e-riparti'],
    ] as const)('CS-CODA-05 azione principale a giro vivo (attrezzi=%s) ⇒ steerQueued «%s»', async (attrezzi, modo) => {
        const controller = makeController()
        giroVivoQui(controller)
        controller.turnUsesTools.value = attrezzi
        controller.chat.state.queues = { 's-1': { voci: [{ id: 'v1', testo: 'correggi', creataAlle: 'b' }], inPausa: false } }
        mockState.controller = controller
        const wrapper = await montaConLaStriscia()
        await wrapper.get('[data-testid="talos-queue-primary-v1"]').trigger('click')
        await vi.waitFor(() => expect(controller.chat.steerQueued).toHaveBeenCalledWith('s-1', 'v1', modo))
        expect(controller.chat.sendQueuedNow).not.toHaveBeenCalled()
        wrapper.unmount()
    })

    it('CS-CODA-06 giro fermo e coda in pausa: Invia ora, Riprendi la coda e Togli arrivano allo store', async () => {
        const controller = makeController()
        controller.chat.activeSession.value = { id: 's-1', title: 'Chat', surface: 'chat', has_messages: true } as never
        controller.chat.state.queues = { 's-1': { voci: [{ id: 'v1', testo: 'dopo lo stop', creataAlle: 'b' }], inPausa: true } }
        mockState.controller = controller
        const wrapper = await montaConLaStriscia()
        await wrapper.get('[data-testid="talos-queue-primary-v1"]').trigger('click')
        await vi.waitFor(() => expect(controller.chat.sendQueuedNow).toHaveBeenCalledWith('s-1', 'v1'))
        expect(controller.chat.steerQueued).not.toHaveBeenCalled()
        await wrapper.get('[data-testid="talos-queue-resume"]').trigger('click')
        await vi.waitFor(() => expect(controller.chat.resumeQueue).toHaveBeenCalledWith('s-1'))
        wrapper.getComponent({ name: 'TalosMobileCodaDelGiro' }).vm.$emit('togli', 'v1')
        await vi.waitFor(() => expect(controller.chat.removeQueued).toHaveBeenCalledWith('s-1', 'v1'))
        wrapper.unmount()
    })

    it('CS-RESUME-01 «Riprendi» compare SOLO quando la chat si può riprendere, e dice cosa fa', async () => {
        const controller = makeController([
            { id: 'u1', role: 'user', content: 'Domanda', created_at: '2026-09-24', state: 'complete' },
            { id: 'a1', role: 'assistant', content: 'Risposta a metà', created_at: '2026-09-24', state: 'complete', metadata: { interrupted: true } },
        ])
        controller.chat.activeSession.value = { id: 's-1', title: 'Chat', surface: 'chat', has_messages: true } as never
        mockState.controller = controller
        const wrapper = mount(ChatScreen, { global: { stubs: { teleport: true } } })
        await flushPromises()
        expect(wrapper.find('[data-testid="talos-resume-turn"]').exists()).toBe(false)
        controller.canResume.value = true
        // «Riprendi» è caricato a richiesta (tetto del pacchetto d'avvio): arriva dopo l'import, non al primo tick.
        await vi.waitFor(() => expect(wrapper.find('[data-testid="talos-resume-turn"]').exists()).toBe(true))
        const riprendi = wrapper.get('[data-testid="talos-resume-turn"]')
        expect(riprendi.text()).toContain('Resume')
        expect(wrapper.get('[data-testid="talos-resume-turn-hint"]').text()).toContain('your last message')
        await riprendi.trigger('click')
        await vi.waitFor(() => expect(controller.resumeSession).toHaveBeenCalledTimes(1))
        wrapper.unmount()
    })
})

/**
 * N15 fetta 8 (13/10/2026) — la pastiglia «ChatGPT plan» sta nel compositore SOLO quando il modello scelto è del piano:
 * dice chi paga il giro che sta per partire. Con un altro fornitore non c'è.
 */
vi.mock('@/components/chat/TalosMobileChatgptPastiglia.vue', async () => {
    const { h } = await import('vue')
    return { __esModule: true, default: { render: () => h('span', { 'data-testid': 'talos-chatgpt-pill' }) } }
})
vi.mock('@/components/chat/TalosMobileChatgptLimite.vue', async () => {
    const { h } = await import('vue')
    return { __esModule: true, default: { props: ['attesa'], emits: ['ferma'], render(this: { attesa: { tentativo: number }, $emit: (e: string) => void }) {
        return h('button', { 'data-testid': 'talos-chatgpt-limit', onClick: () => this.$emit('ferma') }, String(this.attesa.tentativo))
    } } }
})
describe('N15 — la carta del limite d uso sopra il compositore', () => {
    it('N15-LIM-UI-02: compare solo nella chat il cui giro sta aspettando; «Ferma» è lo Stop del giro', async () => {
        const controller = makeController()
        controller.chat.activeSession.value = { id: 'chat-aperta', title: 'Prova' }
        Object.assign(controller.chat, { stopStreaming: vi.fn() })
        const idAperta = 'chat-aperta'
        controller.attesaDelPiano.value = { riprendeAlle: 1, tentativo: 3, totale: 9, sessionId: 'un-altra-chat' } as never
        mockState.controller = controller
        const wrapper = mount(ChatScreen)
        await flushPromises()
        expect(wrapper.find('[data-testid="talos-chatgpt-limit"]').exists()).toBe(false)
        controller.attesaDelPiano.value = { riprendeAlle: 1, tentativo: 3, totale: 9, sessionId: idAperta } as never
        await flushPromises()
        await flushPromises()
        const carta = wrapper.get('[data-testid="talos-chatgpt-limit"]')
        expect(carta.text()).toBe('3')
        await carta.trigger('click')
        expect((controller.chat as unknown as { stopStreaming: ReturnType<typeof vi.fn> }).stopStreaming).toHaveBeenCalledTimes(1)
    })
})
describe('N15 — la pastiglia del piano ChatGPT nel compositore', () => {
    const profilo = (id: string, provider: string) => ({
        id, provider, model: id, display_name: id, status: 'healthy', has_secret: true, effort_levels: ['high'],
        supports_thinking: true, show_in_composer: true, capabilities: null, probe_ok: true,
    })
    it('N15-PAST-03 (tablet): modello del piano scelto → pastiglia; modello di un altro fornitore → niente pastiglia', async () => {
        const { useTalosTabletLayout, __resetTalosTabletLayoutForTests } = await import('@/composables/useTalosTabletLayout')
        __resetTalosTabletLayoutForTests()
        useTalosTabletLayout().isTablet.value = true
        try {
            const controller = makeController()
            controller.profiles.value = [profilo('piano', 'chatgpt'), profilo('chiave', 'openai')] as never
            controller.selectedModelId.value = 'piano' as never
            mockState.controller = controller
            const wrapper = mount(ChatScreen)
            await flushPromises()
            await flushPromises()
            // owner 27/10/2026, forma unica: compatto a riposo, la riga sotto il campo c'è col fuoco (FORMA-01)
            await wrapper.get('[data-testid="talos-composer-prompt"]').trigger('focus')
            await flushPromises()
            await flushPromises()
            expect(wrapper.find('[data-testid="talos-chatgpt-pill"]').exists()).toBe(true)
            // sul tablet il compositore non porta il piano: c'è la pastiglia
            expect(wrapper.findComponent({ name: 'TalosMobileComposer' }).props('pianoChatgpt')).toBeNull()
            controller.selectedModelId.value = 'chiave' as never
            await flushPromises()
            expect(wrapper.find('[data-testid="talos-chatgpt-pill"]').exists()).toBe(false)
        } finally {
            __resetTalosTabletLayoutForTests()
        }
    })

    /*
     * ⛔ D-0147-UI-2 (owner 27/10/2026, mockup approvato): sul TELEFONO la pastiglia mandava il compositore su tre righe a 360-393 dp.
     * Lì non c'è più: il compositore riceve lo stato del piano (puntino sulla pillola del modello, riga nel selettore). Guardia
     * strutturale del «mai oltre due righe»: nella riga del compositore restano modello, ragionamento e libreria.
     */
    it('UI2-05 (telefono) niente pastiglia; il compositore riceve «attivo», e «limite» quando il giro di questa chat aspetta', async () => {
        const controller = makeController()
        controller.chat.activeSession.value = { id: 'chat-aperta', title: 'Prova' }
        controller.profiles.value = [profilo('piano', 'chatgpt'), profilo('chiave', 'openai')] as never
        controller.selectedModelId.value = 'piano' as never
        mockState.controller = controller
        const wrapper = mount(ChatScreen)
        await flushPromises()
        await flushPromises()
        const compositore = () => wrapper.findComponent({ name: 'TalosMobileComposer' })
        expect(wrapper.find('[data-testid="talos-chatgpt-pill"]').exists()).toBe(false)
        expect(compositore().props('pianoChatgpt')).toBe('attivo')
        controller.attesaDelPiano.value = { riprendeAlle: 1, tentativo: 1, totale: 9, sessionId: 'chat-aperta' } as never
        await flushPromises()
        expect(compositore().props('pianoChatgpt')).toBe('limite')
        controller.selectedModelId.value = 'chiave' as never
        controller.attesaDelPiano.value = null as never
        await flushPromises()
        expect(compositore().props('pianoChatgpt')).toBeNull()
    })
})
describe('il ragionamento della Chat sta nel chip unico del compositore unico (owner 27/10/2026)', () => {
    it('PILL-UNICA-01 (Chat) il chip del compositore della Chat dice il livello della chat; la pillola J3 è sparita', async () => {
        const controller = makeController()
        controller.profiles.value = [{
            id: 'chiave', provider: 'openai', model: 'gpt-6', display_name: 'GPT-6', status: 'healthy', has_secret: true,
            effort_levels: ['low', 'medium', 'high'], supports_thinking: true, show_in_composer: true, capabilities: null, probe_ok: true,
        }] as never
        controller.selectedModelId.value = 'chiave' as never
        mockState.controller = controller
        const wrapper = mount(ChatScreen)
        await flushPromises()
        await flushPromises()
        // owner 27/10/2026, forma unica: compatto a riposo, la riga sotto il campo c'è col fuoco (FORMA-01)
        await wrapper.get('[data-testid="talos-composer-prompt"]').trigger('focus')
        const compositore = wrapper.getComponent(TalosMobileComposer)
        expect(wrapper.find('[data-testid="talos-composer-reasoning-pill"]').exists()).toBe(false)
        expect(compositore.get('[data-testid="talos-composer-model-level"]').text()).toBe('High')
        wrapper.unmount()
    })
})

/**
 * Bozzetto 0.1.52 (giudice v3091): con un modello locale scelto, la carta della sua apertura sta sopra il compositore e
 * riceve il FILE del modello; con un modello di un fornitore non c'è. Cosa mostra la carta lo prova
 * `tests/unit/chat/localOpenCardChat.test.ts` sulla strada vera.
 */
vi.mock('@/components/chat/TalosMobileLocalOpenCard.vue', async () => {
    const { h } = await import('vue')
    return { __esModule: true, default: { props: ['modelPath'], render(this: { modelPath: string }) {
        return h('div', { 'data-testid': 'talos-local-open-slot' }, this.modelPath)
    } } }
})
describe('bozzetto 0.1.52 — la carta dell’apertura del modello locale sopra il compositore', () => {
    const profilo = (id: string, provider: string, model: string) => ({
        id, provider, model, display_name: id, status: 'healthy', has_secret: provider !== 'local', effort_levels: [],
        supports_thinking: false, show_in_composer: true, capabilities: null, probe_ok: true,
    })
    it('LOCAL-OPEN-01 c’è solo col modello locale scelto, e riceve il suo file', async () => {
        const controller = makeController()
        controller.profiles.value = [
            profilo('locale', 'local', '/models/unsloth/Qwen3.5-4B-GGUF/main/q4.gguf'),
            profilo('chiave', 'openai', 'gpt-6'),
        ] as never
        controller.selectedModelId.value = 'locale' as never
        mockState.controller = controller
        const wrapper = mount(ChatScreen)
        await vi.waitFor(() => expect(wrapper.find('[data-testid="talos-local-open-slot"]').exists()).toBe(true))
        expect(wrapper.get('[data-testid="talos-local-open-slot"]').text()).toBe('/models/unsloth/Qwen3.5-4B-GGUF/main/q4.gguf')
        controller.selectedModelId.value = 'chiave' as never
        await flushPromises()
        expect(wrapper.find('[data-testid="talos-local-open-slot"]').exists()).toBe(false)
        wrapper.unmount()
    })
})

describe('PEZZO — la voce si zittisce dal percorso asincrono (giudice 0.1.54)', () => {
    it('PEZZO-VOCE-01 aprire il microfono carica la voce e la ferma col motivo della chat', async () => {
        pigra.stop.mockClear()
        const wrapper = mount(ChatScreen)
        await flushPromises()
        expect(pigra.opzioni?.zittisci).toBeTypeOf('function')
        await pigra.opzioni!.zittisci!()
        expect(pigra.stop).toHaveBeenCalledWith('la chat apre il microfono')
        wrapper.unmount()
    })
})
