// @vitest-environment jsdom

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { nextTick, reactive, ref } from 'vue'
import { mount, flushPromises } from '@vue/test-utils'
import { createRouter, createMemoryHistory, createWebHistory, type Router } from 'vue-router'
import { TALOS_MOBILE_ROUTES } from '@/lib/mobileRoutes'
import { __resetSettingsStoreForTests, useSettingsStore } from '@/stores/settings'
// An older version reopens the introduction over the app, and "back" then answers the introduction, not the page.
import { TALOS_MOBILE_INTRO_VERSION } from '@/composables/useTalosMobileIntroState'

// This test checks route containment; the phone-control screen's native calls
// belong to its own tests and must not run during a shell navigation check.
vi.mock('@/screens/PrivilegeScreen.vue', () => ({ default: { template: '<div data-testid="privilege-screen-stub" />' } }))
import { __resetPreferencesStoreForTests, usePreferencesStore } from '@/stores/preferences'
import { createDefaultTalosMotionV6Preferences } from '@/motion-v6/defaults'

const mockState = vi.hoisted(() => ({ controller: null as unknown }))
vi.mock('@/stores/chatController', () => ({ useChatController: () => mockState.controller }))
const notificationSpy = vi.hoisted(() => ({ takeLaunchRoute: vi.fn(async () => null) }))
vi.mock('@/services/doneNotification', () => ({
    talosTakeLaunchRoute: notificationSpy.takeLaunchRoute,
    talosOnNotificationRoute: vi.fn(() => () => undefined),
}))
vi.mock('@capacitor/preferences', () => ({
    Preferences: {
        get: vi.fn(async ({ key }: { key: string }) => ({
            value: window.localStorage.getItem(`CapacitorStorage.${key}`),
        })),
        set: vi.fn(async ({ key, value }: { key: string; value: string }) => {
            window.localStorage.setItem(`CapacitorStorage.${key}`, value)
        }),
        remove: vi.fn(async ({ key }: { key: string }) => {
            window.localStorage.removeItem(`CapacitorStorage.${key}`)
        }),
    },
}))

/**
 * L'icona del launcher, spiata.
 *
 * Owner 2026-08-03, con uno screenshot: cambiando il layout della Libreria
 * compariva «Aggiornare l'icona dell'app?». Il difetto non era nell'icona — era
 * che il watcher rigirava a ogni scrittura di preferenza e non filtrava nulla.
 */
const iconSpy = vi.hoisted(() => ({ evaluate: vi.fn() }))
vi.mock('@/services/launcherIcon', () => ({
    useLauncherIconController: () => ({
        state: { pending: null },
        evaluate: iconSpy.evaluate,
        hydrate: async () => undefined,
        confirmNow: async () => undefined,
        later: () => undefined,
        dismiss: () => undefined,
    }),
}))

// ⭐ Punto 2 (01/10/2026) — la precompilazione della GPU all'avvio, spiata; il resto del motore resta vero.
const gpuSpy = vi.hoisted(() => ({ prepare: vi.fn(async () => 'ready' as const) }))
vi.mock('@/services/localEngine', async (originale) => ({
    ...(await originale<typeof import('@/services/localEngine')>()),
    talosPrepareGpuInBackground: gpuSpy.prepare,
}))

/*
 * Indietro di Android, per le prove della cronologia (collaudo 0.1.53, giro 285). Le altre prove spengono il ciclo di vita
 * (`__TALOS_M1_DISABLE__ = ['lifecycle']`) e non toccano queste finte; qui si tiene il gestore che App registra.
 */
const indietro = vi.hoisted(() => ({ onBack: null as null | ((e: { canGoBack: boolean }) => unknown) }))
vi.mock('@/services/nativeAppLifecycle', async (originale) => ({
    ...(await originale<typeof import('@/services/nativeAppLifecycle')>()),
    registerNativeAppLifecycle: (opzioni: { onBack: (e: { canGoBack: boolean }) => unknown }) => {
        indietro.onBack = opzioni.onBack
        return { ready: Promise.resolve(), dispose: async () => undefined }
    },
}))
const pinGate = vi.hoisted(() => ({
    state: null as null | (() => Promise<'nessuno' | 'presente' | 'illeggibile' | 'perso'>),
    relock: null as null | { isEnabled: () => Promise<boolean>; onRelock: () => void },
}))
vi.mock('@/services/resumeRelock', () => ({
    registerTalosResumeRelock: (options: { isEnabled: () => Promise<boolean>; onRelock: () => void }) => {
        pinGate.relock = options
        return { dispose: async () => undefined }
    },
}))
vi.mock('@/services/appLock', async (original) => {
    const real = await original<typeof import('@/services/appLock')>()
    return { ...real, talosAppLockPinState: () => pinGate.state?.() ?? real.talosAppLockPinState() }
})

import App from '@/App.vue'
import { talosEphemeralSessionId } from '@/lib/chat/ephemeralSession'
import Sidebar from '@/components/shell/TalosMobileSidebar.vue'
import { __resetToastsForTests, useTalosMobileToasts } from '@/stores/toasts'

function makeController() {
    const attachmentItems = reactive<Array<Record<string, unknown>>>([])
    const attachmentError = ref<string | null>(null)
    const emptyCatalog = () => reactive({
        status: 'idle',
        models: [] as Array<Record<string, unknown>>,
        error: null,
        updatedAt: null,
        configured: false,
    })
    return {
        catalogs: reactive({
            openai: emptyCatalog(),
            deepseek: emptyCatalog(),
            anthropic: emptyCatalog(),
            gemini: emptyCatalog(),
            openrouter: emptyCatalog(),
            ollama: emptyCatalog(),
        }),
        secrets: reactive({}),
        endpoints: reactive({}),
        modelLabPreferences: ref({
            schema_version: 1,
            manual_models: [],
            model_overrides: {},
            provider_runtime: {},
            probe_results: {},
        }),
        profiles: ref([]),
        profiliCaricati: ref(true),
        segretiLetti: ref(true),
        cataloghiNonLetti: new Set(),
        selectedModelId: ref(null),
        composerBusy: ref('idle'),
        refreshingModels: ref(false),
        effort: ref('high'),
        thinking: ref(false),
        // The tool block: what is running, and any write waiting for an answer.
        toolActivity: ref([] as string[]),
        pendingToolAuthorizations: ref([]),
        attesaDelPiano: ref(null),
        toolAuthorizationRecoveries: ref([]),
        toolAuthorizationPromptVisible: ref(false),
        // §1-bis: null vuol dire «niente da chiedere», lo stato normale.
        // B2 — il piano: assente vuol dire «nessun piano in attesa», ed è lo
        // stato normale. La scheda ha la precedenza su quella del singolo
        // tool, quindi senza questa riga la finta si comporta come se ce ne
        // fosse sempre uno.
        planRequest: ref(null),
        answerPlan: vi.fn(),
        decideToolAuthorization: vi.fn().mockResolvedValue(true),
        dismissToolAuthorization: vi.fn(),
        showToolAuthorization: vi.fn(),
        hideToolAuthorizations: vi.fn(),
        retryToolAuthorization: vi.fn().mockResolvedValue(true),
        cancelToolAuthorization: vi.fn().mockResolvedValue(true),
        canSend: ref(false),
        sendDisabledReason: ref('Add a provider API key in Settings'),
        // ⭐ B3 (24/09) — la coda e «Riprendi»: a riposo niente da accodare né da riprendere.
        canQueue: ref(false),
        queueDisabledReason: ref(''),
        queueMessage: vi.fn().mockResolvedValue({ ok: false, rifiuto: 'nessuna-chat' }),
        turnUsesTools: ref(false),
        canResume: ref(false),
        resumeSession: vi.fn().mockResolvedValue(false),
        preferenceError: ref(null),
        enhancingPrompt: ref(false),
        promptEnhancement: ref(null),
        promptEnhancementError: ref(null),
        attachments: {
            items: attachmentItems,
            vaultFiles: reactive([]),
            selecting: ref(false),
            error: attachmentError,
            vaultLoading: ref(false),
            vaultError: ref(null),
            hasAuthorized: ref(false),
            blocking: ref(false),
            bindings: ref([]),
            initialize: vi.fn().mockResolvedValue(undefined),
            refreshVault: vi.fn().mockResolvedValue(undefined),
            selectFiles: vi.fn().mockResolvedValue(undefined),
            attachExisting: vi.fn().mockResolvedValue(true),
            remove: vi.fn().mockResolvedValue(undefined),
            deleteVaultFile: vi.fn().mockResolvedValue(undefined),
            previewUrl: vi.fn().mockResolvedValue(null),
            previewBytes: vi.fn().mockResolvedValue(new Uint8Array()),
            hydrateText: vi.fn().mockResolvedValue(null),
            setVaultFileShared: vi.fn().mockResolvedValue(undefined),
            discardAll: vi.fn().mockResolvedValue(undefined),
            snapshot: vi.fn(() => []),
            setAside: vi.fn(() => attachmentItems.splice(0, attachmentItems.length)),
            restore: vi.fn(),
            revokeSaved: vi.fn().mockResolvedValue(undefined),
            clearSent: vi.fn(() => attachmentItems.splice(0, attachmentItems.length)),
            clearError: vi.fn(() => { attachmentError.value = null }),
        },
        chat: {
            setSessionArchived: vi.fn().mockResolvedValue(undefined),
            messages: reactive([]),
            sessionBrowserActivities: reactive([]),
            sessions: reactive([] as Array<Record<string, unknown>>),
            /** Derived like the store's, so the shell cannot read a stale copy. */
            get history() {
                return (this.sessions as Array<{ has_messages?: boolean }>)
                    .filter((session) => session.has_messages !== false)
            },
            activeSession: ref(null),
            state: reactive({ sending: false, sendingSessionId: null, queues: {}, persistenceStatus: 'ready', persistenceError: null, compattazioneInCorso: null, compattazioneControllo: [] as string[] }),
            // ⭐ B3 — la coda della chat aperta: vuota nella shell di prova.
            queueOf: () => ({ voci: [], inPausa: false }),
            removeQueued: vi.fn().mockResolvedValue(undefined),
            editQueued: vi.fn().mockResolvedValue({ ok: true }),
            resumeQueue: vi.fn().mockResolvedValue(undefined),
            sendQueuedNow: vi.fn().mockResolvedValue(false),
            steerQueued: vi.fn().mockResolvedValue(false),
            retryPersistence: vi.fn().mockResolvedValue(undefined),
            loadComposerDraft: vi.fn().mockResolvedValue(''),
            saveComposerDraft: vi.fn().mockResolvedValue(undefined),
            loadComposerAttachments: vi.fn().mockResolvedValue([]),
            saveComposerAttachments: vi.fn().mockResolvedValue(undefined),
            setSessionLibraryContextPolicy: vi.fn().mockResolvedValue(undefined),
        },
        /**
         * The research station follows whatever is already running the moment
         * it mounts, and this stub had nothing for it to follow — so opening a
         * station threw `Cannot read properties of undefined (reading
         * 'registry')` out of an async `onMounted`, where no test could see it.
         * It surfaced only as two unhandled rejections in the suite summary,
         * which turned every unit run red without failing anything.
         */
        notes: { list: vi.fn().mockResolvedValue([]) },
        tasks: { list: vi.fn().mockResolvedValue([]) },
        research: {
            registry: {
                running: () => [] as string[],
                isRunning: () => false,
                watch: () => () => undefined,
            },
            list: vi.fn().mockResolvedValue([]),
            report: vi.fn().mockResolvedValue(null),
            pause: vi.fn().mockResolvedValue(undefined),
            resume: vi.fn().mockResolvedValue(undefined),
            rename: vi.fn().mockResolvedValue(undefined),
            cancel: vi.fn().mockResolvedValue(undefined),
            remove: vi.fn().mockResolvedValue([]),
        },
        selectModel: vi.fn(),
        saveKey: vi.fn().mockResolvedValue(undefined),
        removeKey: vi.fn().mockResolvedValue(undefined),
        saveEndpoint: vi.fn().mockResolvedValue(undefined),
        removeEndpoint: vi.fn().mockResolvedValue(undefined),
        setProviderTimeout: vi.fn().mockResolvedValue(undefined),
        refreshProvider: vi.fn().mockResolvedValue(undefined),
        selectEffort: vi.fn(),
        setThinking: vi.fn(),
        enhancePrompt: vi.fn().mockResolvedValue(undefined),
        clearPromptEnhancement: vi.fn(),
        refreshConfiguredProviders: vi.fn().mockResolvedValue(undefined),
        init: vi.fn().mockResolvedValue(undefined),
        newSession: vi.fn().mockResolvedValue(undefined),
        // R2-7: the shell/screens now flow through the lifecycle facade; the
        // mock delegates to the same spies so existing assertions still hold.
        get sessionLifecycle() {
            const self = this as unknown as Record<string, (...args: unknown[]) => Promise<void>>
            return {
                register: () => undefined,
                unregister: () => undefined,
                newSession: () => self.newSession(),
                selectSession: (id: unknown) => self.selectSession(id),
                renameSession: (id: unknown, title: unknown) => self.renameSession(id, title),
                deleteSession: (id: unknown) => self.deleteSession(id),
            }
        },
        selectSession: vi.fn().mockResolvedValue(undefined),
        renameSession: vi.fn().mockResolvedValue(undefined),
        deleteSession: vi.fn().mockResolvedValue(undefined),
        listChatMediaFileIds: vi.fn().mockResolvedValue([]),
        planSessionCleanup: vi.fn(() => ({ documents: [], sources: [] })),
        resendMessage: vi.fn().mockResolvedValue(undefined),
        retryAssistantMessage: vi.fn().mockResolvedValue(undefined),
        send: vi.fn().mockResolvedValue(true),
    }
}

function makeRouter(initialPath?: string): Router {
    const history = createMemoryHistory()
    if (initialPath) history.push(initialPath)
    return createRouter({
        history,
        routes: TALOS_MOBILE_ROUTES.map((r) => ({ path: r.path, name: r.name, component: r.component })),
    })
}

describe('App shell (header/sidebar + chat base + station sheets)', () => {
    beforeEach(() => {
        __resetToastsForTests()
        // Skip the native lifecycle listener in jsdom via the fail-closed switch.
        window.__TALOS_M1_DISABLE__ = ['lifecycle']
        mockState.controller = makeController()
        notificationSpy.takeLaunchRoute.mockClear()
        __resetSettingsStoreForTests()
        __resetPreferencesStoreForTests()
        // Owner #15 made immersive/drawer the DEFAULT: these journeys exercise
        // the still-supported classic shell, so seed an explicit classic choice.
        window.localStorage.setItem('CapacitorStorage.talos.mobile.settings', JSON.stringify({
            defaults_v3: true,
            presentation_v2: true,
            shell: { immersive_header: false, composer_shape: 'classic' },
            onboarding: { intro_version: TALOS_MOBILE_INTRO_VERSION, intro_outcome: 'completed', setup_dismissed: true },
        }))
    })
    afterEach(() => {
        __resetToastsForTests()
        window.__TALOS_M1_DISABLE__ = undefined
        delete (window as unknown as { __talosHarnessUiRuntime?: unknown }).__talosHarnessUiRuntime
        window.localStorage.clear()
    })

    /**
     * ⛔⛔ OWNER 13/09, DAL PAD: «quando sono in Libreria e premo su una chat
     * della sidebar in "Chat recenti", non mi cambia e non mi fa redirect:
     * rimane nella pagina libreria. Questo è importante.»
     *
     * La regola esisteva già, scritta in inglese dentro `sidebarNewChat`
     * («New Chat always LANDS in the chat — never leaves you on a station») e
     * applicata in tre punti. In `sidebarSelect` mancava.
     *
     * ⛔ E sul tablet funzionava per un motivo che era esso stesso il difetto:
     * `tabletSelect` chiamava `sidebarSelect()` e POI `onTabletActivated()` —
     * la regola scritta ACCANTO alla funzione invece che DENTRO. Una regola in
     * due posti è una regola che prima o poi si dimentica in uno dei due, ed è
     * successo: il telefono è rimasto scoperto.
     *
     * ⛔ E nessuno se n'era accorto perché NESSUN test nominava `sidebarSelect`:
     * i 196 test della shell erano verdi prima e dopo la cura. Un verde che non
     * copre la cosa non dice «funziona», dice «non ho guardato lì».
     */
    it('una chat recente scelta da una stazione PORTA in chat', async () => {
        const router = makeRouter('/context')
        const wrapper = mount(App, { global: { plugins: [router] } })
        try {
            await router.isReady()
            await flushPromises()
            expect(router.currentRoute.value.name).toBe('context')
            await wrapper.get('[aria-label="Open menu"]').trigger('click')
            await vi.waitFor(() => expect(wrapper.findComponent(Sidebar).exists()).toBe(true))
            wrapper.findComponent(Sidebar).vm.$emit('select', 's1')
            await flushPromises()
            const controller = mockState.controller as ReturnType<typeof makeController>
            expect(controller.selectSession).toHaveBeenCalledWith('s1')
            await vi.waitFor(() => expect(router.currentRoute.value.name).toBe('chat'))
        } finally {
            wrapper.unmount()
        }
    })

    /**
     * ⛔ Il verso contrario, e serve quanto l'altro: stando GIÀ in chat non si
     * deve navigare. Senza questa guardia avrei aggiunto una navigazione a ogni
     * tocco — inutile, e invisibile finché qualcuno non nota la cronologia che
     * si riempie o una transizione che sfarfalla.
     */
    it('stando già in chat, scegliere una recente non naviga', async () => {
        const router = makeRouter('/')
        const wrapper = mount(App, { global: { plugins: [router] } })
        try {
            await router.isReady()
            await flushPromises()
            expect(router.currentRoute.value.name).toBe('chat')
            const prima = router.currentRoute.value.fullPath
            await wrapper.get('[aria-label="Open menu"]').trigger('click')
            await vi.waitFor(() => expect(wrapper.findComponent(Sidebar).exists()).toBe(true))
            wrapper.findComponent(Sidebar).vm.$emit('select', 's1')
            await flushPromises()
            const controller = mockState.controller as ReturnType<typeof makeController>
            expect(controller.selectSession).toHaveBeenCalledWith('s1')
            expect(router.currentRoute.value.fullPath).toBe(prima)
        } finally {
            wrapper.unmount()
        }
    })

    it('offers undo for a chat archived from the sidebar', async () => {
        const router = makeRouter('/settings')
        const wrapper = mount(App, { global: { plugins: [router] } })
        try {
            await router.isReady()
            await flushPromises()
            await wrapper.get('[aria-label="Open menu"]').trigger('click')
            await vi.waitFor(() => expect(wrapper.findComponent(Sidebar).exists()).toBe(true))
            wrapper.findComponent(Sidebar).vm.$emit('archive', 's1')
            await flushPromises()
            const controller = mockState.controller as ReturnType<typeof makeController>
            expect(controller.chat.setSessionArchived).toHaveBeenLastCalledWith('s1', true)
            const toasts = useTalosMobileToasts()
            const toast = toasts.items.value.find((item) => item.message === 'Chat archived')!
            expect(toast.durationMs).toBe(8000)
            toasts.act(toast.id)
            await flushPromises()
            expect(controller.chat.setSessionArchived).toHaveBeenLastCalledWith('s1', false)
            expect(toasts.items.value.find((item) => item.id === toast.id)).toBeUndefined()
        } finally { wrapper.unmount() }
    })

    /**
     * ⛔ RISCRITTA il 13/10/2026 su decisione dell'owner, dal Pad: «un po' bruttina la doppia sidebar quando sei in
     * impostazioni: possiamo fare che la sidebar di sistema si minimizza o sparisce?» → scelta: «Sparisce». Prima questa
     * prova pretendeva la barra dell'app accanto a OGNI rotta delle Impostazioni. Ora nelle Impostazioni, sul tablet, c'è
     * una barra sola (le categorie), e si torna all'app dal pulsante «indietro» del foglio. Fuori dalle Impostazioni la
     * barra dell'app resta com'era.
     */
    it('TABLET-SETTINGS-RAIL-01: on the tablet the global sidebar disappears inside every Settings route, a back control leads out, and it returns elsewhere', async () => {
        const { useTalosTabletLayout, __resetTalosTabletLayoutForTests } = await import('@/composables/useTalosTabletLayout')
        __resetTalosTabletLayoutForTests()
        useTalosTabletLayout().isTablet.value = true
        const router = makeRouter('/settings')
        const wrapper = mount(App, { global: { plugins: [router] }, attachTo: document.body })
        try {
            for (const destination of ['/settings', '/settings?tab=appearance', '/settings/models', '/settings/privilege']) {
                await router.push(destination)
                await flushPromises()
                await vi.waitFor(() => {
                    expect(wrapper.find('[data-testid="talos-sheet-back"]').exists()).toBe(true)
                })
                expect(wrapper.find('[data-testid="talos-mobile-sidebar"]').exists()).toBe(false)
                expect(wrapper.find('[role="separator"]').exists()).toBe(false)
                expect((wrapper.element as HTMLElement).style.getPropertyValue('--talos-tablet-rail')).toBe('0px')
            }
            // dalla radice delle Impostazioni il pulsante riporta all'app
            await router.push('/settings')
            await flushPromises()
            expect(wrapper.get('[data-testid="talos-sheet-back"]').attributes('data-back-target')).toBe('chat')

            // AL CONTRARIO: fuori dalle Impostazioni la barra dell'app c'è, col suo divisore
            await router.push('/notes')
            await flushPromises()
            await vi.waitFor(() => {
                expect(wrapper.find('[data-testid="talos-mobile-sidebar"]').exists()).toBe(true)
                expect(wrapper.find('[role="separator"]').exists()).toBe(true)
            })
            expect((wrapper.element as HTMLElement).style.getPropertyValue('--talos-tablet-rail')).toMatch(/^[1-9]\d*px$/)
        } finally {
            wrapper.unmount()
            __resetTalosTabletLayoutForTests()
        }
    })

    /**
     * Telefono 0.1.54, visto sul Pad (c'era già nella 0.1.52): Impostazioni aperte dalla barra fissa, poi «indietro» →
     * sopra la barra fissa compariva anche il menu a cassetto, un secondo menu uguale. `leaveStation` guardava se la barra
     * fissa era visibile mentre la rotta era ANCORA le Impostazioni, dove la barra non c'è: così riapriva il cassetto.
     */
    it('TABLET-SETTINGS-RAIL-02: on the tablet, leaving Settings opened from the fixed rail does not open the drawer over it', async () => {
        const { useTalosTabletLayout, __resetTalosTabletLayoutForTests } = await import('@/composables/useTalosTabletLayout')
        __resetTalosTabletLayoutForTests()
        useTalosTabletLayout().isTablet.value = true
        const router = makeRouter('/')
        const wrapper = mount(App, { global: { plugins: [router] }, attachTo: document.body })
        try {
            await flushPromises()
            await vi.waitFor(() => expect(wrapper.find('[data-testid="talos-mobile-sidebar"][data-fixed="true"]').exists()).toBe(true))
            await wrapper.get('[data-testid="talos-mobile-sidebar"][data-fixed="true"] button[aria-label="Open Settings"]').trigger('click')
            await vi.waitFor(() => expect(router.currentRoute.value.name).toBe('settings'))
            await vi.waitFor(() => expect(wrapper.find('[data-testid="talos-sheet-back"]').exists()).toBe(true))
            await wrapper.get('[data-testid="talos-sheet-back"]').trigger('click')
            await vi.waitFor(() => expect(router.currentRoute.value.name).toBe('chat'))
            await flushPromises()
            await vi.waitFor(() => expect(wrapper.find('[data-testid="talos-mobile-sidebar"][data-fixed="true"]').exists()).toBe(true))
            // un menu solo: la barra fissa, nessun cassetto sopra di lei
            expect(document.querySelectorAll('[data-testid="talos-mobile-sidebar"]')).toHaveLength(1)
            expect(document.querySelector('dialog[data-testid="talos-mobile-sidebar"]')).toBeNull()
        } finally {
            wrapper.unmount()
            __resetTalosTabletLayoutForTests()
        }
    })

    /**
     * ⛔ N13-RECENTI-01 — MISURATO sul Pad il 12/10/2026 (OnePlus Pad 3, layout tablet, app di sviluppo): dalle
     * Impostazioni, «Nuova chat o sessione» → «Chat» atterrava nella chat VECCHIA e il messaggio scritto finiva lì;
     * la chat nuova non compariva in «Recenti». Dalla chat lo stesso gesto funzionava.
     *
     * Causa: `tabletNewChat` chiamava `sidebarNewChat()` — che crea la sessione e POI porta in chat — e subito dopo
     * `onTabletActivated()`, che portava in chat PRIMA che la sessione nuova esistesse. È lo stesso doppione già tolto
     * da `tabletSelect` (vedi sopra): la regola «si atterra in chat» vive dentro `sidebarNewChat`, una volta sola.
     */
    it('N13-RECENTI-01: sul tablet, Nuova chat da una stazione naviga solo DOPO aver creato la sessione', async () => {
        const { useTalosTabletLayout, __resetTalosTabletLayoutForTests } = await import('@/composables/useTalosTabletLayout')
        __resetTalosTabletLayoutForTests()
        useTalosTabletLayout().isTablet.value = true
        const controller = makeController()
        let release: () => void = () => {}
        controller.newSession = vi.fn(() => new Promise<void>((resolve) => { release = resolve }))
        mockState.controller = controller
        // 13/10/2026: nelle Impostazioni la barra dell'app non c'è più (TABLET-SETTINGS-RAIL-01): la stessa regola si
        // prova da una stazione dove la barra resta, le Note.
        const router = makeRouter('/notes')
        const wrapper = mount(App, { global: { plugins: [router] }, attachTo: document.body })
        try {
            await router.isReady()
            await flushPromises()
            await vi.waitFor(() => expect(wrapper.find('[data-testid="talos-mobile-sidebar"]').exists()).toBe(true))
            const rail = wrapper.findAllComponents(Sidebar).find((sidebar) => sidebar.props('fixed'))!
            rail.vm.$emit('newChat')
            await flushPromises()
            expect(controller.newSession).toHaveBeenCalledTimes(1)
            // La sessione nuova non esiste ancora: la chat che si aprirebbe adesso è quella vecchia.
            expect(router.currentRoute.value.path).toBe('/notes')
            release()
            await vi.waitFor(() => expect(router.currentRoute.value.name).toBe('chat'))
        } finally {
            wrapper.unmount()
            __resetTalosTabletLayoutForTests()
        }
    })

    it('renders the header and the persistent chat base at /, with no sheet open', async () => {
        const router = makeRouter()
        router.push('/')
        await router.isReady()
        const w = mount(App, { global: { plugins: [router] } })
        await flushPromises()

        expect(w.find('[data-testid="talos-mobile-header"]').exists()).toBe(true)
        expect(w.find('[data-testid="talos-empty-brand"] h1').text().trim()).not.toBe('')
        expect(w.find('[data-testid="talos-mobile-composer"]').exists()).toBe(true)
        expect(w.find('[data-testid="talos-mobile-tool-sheet"]').exists()).toBe(false)
        // bottom-nav is gone
        expect(w.find('[data-testid="ui-fallback"]').exists()).toBe(false)
    })

    it('HARNESS-TOP-LAYER-DISMISS-01 dismisses Harness transient layers before opening the global sidebar', async () => {
        const dismissTransientLayers = vi.fn(() => true)
        ;(window as unknown as {
            __talosHarnessUiRuntime?: { dismissTransientLayers: () => boolean }
        }).__talosHarnessUiRuntime = { dismissTransientLayers }
        const router = makeRouter('/harness/refactor-auth-flow')
        const wrapper = mount(App, { global: { plugins: [router] }, attachTo: document.body })
        let dismissCalls = -1
        try {
            await flushPromises()
            await wrapper.get('[aria-label="Open menu"]').trigger('click')
            await vi.waitFor(() => expect(dismissTransientLayers).toHaveBeenCalledTimes(1))
            dismissCalls = dismissTransientLayers.mock.calls.length
            await vi.waitFor(() => {
                expect(document.body.querySelector('[data-testid="talos-mobile-sidebar"]')).not.toBeNull()
            })
        } finally {
            wrapper.unmount()
            delete (window as unknown as { __talosHarnessUiRuntime?: unknown }).__talosHarnessUiRuntime
        }
        expect(dismissCalls).toBe(1)
    })

    it('CODE-SESSION-FIRST-HEADER-01 removes only the duplicate sheet header from a Code detail', async () => {
        const router = makeRouter('/harness/refactor-auth-flow')
        const wrapper = mount(App, { global: { plugins: [router] }, attachTo: document.body })
        try {
            await flushPromises()
            const sheet = wrapper.get('[data-testid="talos-mobile-tool-sheet"]')
            expect(sheet.attributes('aria-label')).toBe('Code')
            expect(wrapper.find('.talos-mobile-tool-sheet-header').exists()).toBe(false)
        } finally {
            wrapper.unmount()
        }
    })

    it('CODE-BG-CONTINUITY-01 delegates the existing animated scene through the Code sheet only', async () => {
        const router = makeRouter('/harness/refactor-auth-flow')
        const wrapper = mount(App, { global: { plugins: [router] }, attachTo: document.body })
        try {
            await flushPromises()
            expect(wrapper.get('[data-testid="talos-mobile-tool-sheet"]')
                .attributes('data-scene-background')).toBe('true')
            expect(wrapper.get('main.relative.flex-1.overflow-hidden').element.parentElement?.classList)
                .toContain('invisible')

            await router.push('/memory')
            await flushPromises()
            expect(wrapper.get('[data-testid="talos-mobile-tool-sheet"]')
                .attributes('data-scene-background')).toBe('false')
            expect(wrapper.get('main.relative.flex-1.overflow-hidden').element.parentElement?.classList)
                .not.toContain('invisible')
        } finally {
            wrapper.unmount()
        }
    })

    /*
     * ⛔ Pad 17/10 (ledger `LEDGER-CHAT-SOTTO-LE-STAZIONI-2026-10-17.md`): sul Codice r4 la chat restava ATTIVA nello stesso rettangolo,
     * sotto il foglio `aria-modal`; il suo compositore era il primo campo della pagina e un invio partiva dalla chat col suo modello.
     * WAI-ARIA APG «Dialog (Modal)»: «Windows under a modal dialog are inert». La colonna della chat è `inert` finché una stazione è
     * aperta; sul tablet la barra delle chat sta fuori dalla colonna e resta usabile.
     */
    it('SHELL-INERT-01 sotto una stazione la colonna della chat è inerte (compositore compreso); in chat no; la barra del tablet resta viva', async () => {
        const colonna = (w: ReturnType<typeof mount>) => w.get('main.relative.flex-1.overflow-hidden').element.parentElement as HTMLElement
        const router = makeRouter('/')
        const wrapper = mount(App, { global: { plugins: [router] }, attachTo: document.body })
        try {
            await flushPromises()
            expect(colonna(wrapper).hasAttribute('inert')).toBe(false)
            for (const stazione of ['/memory', '/research']) {
                await router.push(stazione)
                await flushPromises()
                await vi.waitFor(() => expect(wrapper.find('[data-testid="talos-mobile-tool-sheet"]').exists()).toBe(true))
                expect(colonna(wrapper).hasAttribute('inert'), stazione).toBe(true)
                const compositore = wrapper.find('main.relative.flex-1.overflow-hidden [data-testid="talos-composer-prompt"]')
                if (compositore.exists()) expect(colonna(wrapper).contains(compositore.element), stazione).toBe(true)
            }
            await router.push({ name: 'chat' })
            await flushPromises()
            expect(colonna(wrapper).hasAttribute('inert')).toBe(false)
        } finally {
            wrapper.unmount()
        }
        const { useTalosTabletLayout, __resetTalosTabletLayoutForTests } = await import('@/composables/useTalosTabletLayout')
        __resetTalosTabletLayoutForTests()
        useTalosTabletLayout().isTablet.value = true
        const tablet = makeRouter('/notes')
        const t = mount(App, { global: { plugins: [tablet] }, attachTo: document.body })
        try {
            await flushPromises()
            await vi.waitFor(() => expect(t.find('[data-testid="talos-mobile-sidebar"]').exists()).toBe(true))
            expect(colonna(t).hasAttribute('inert')).toBe(true)
            expect(t.get('[data-testid="talos-mobile-sidebar"]').element.closest('[inert]')).toBeNull()
        } finally {
            t.unmount()
            __resetTalosTabletLayoutForTests()
        }
    })

    it('P1-CTX-UI-03 binds the active chat policy to its media panel', async () => {
        const controller = mockState.controller as ReturnType<typeof makeController>
        const sessionPolicy = {
            schema_version: 1,
            revision: 3,
            enabled: true,
            mode: 'ask_before_use_v1',
            included_file_ids: [],
            excluded_file_ids: [],
            updated_at: '2026-07-29T12:00:00.000Z',
        }
        const session = {
            id: 's1',
            title: 'Policy owner',
            metadata: { library_context_policy: sessionPolicy },
            active_model_profile_id: null,
        }
        controller.chat.sessions.push(session)
        controller.chat.activeSession.value = session as never
        window.localStorage.setItem('CapacitorStorage.talos.mobile.settings', JSON.stringify({
            defaults_v3: true,
            presentation_v2: true,
            shell: {
                immersive_header: false,
                composer_shape: 'classic',
                library_context_enabled: true,
                library_context_policy: {
                    schema_version: 1,
                    revision: 2,
                    enabled: true,
                    mode: 'smart_relevant_v1',
                    included_file_ids: [],
                    excluded_file_ids: [],
                    updated_at: '2026-07-29T11:00:00.000Z',
                },
            },
            onboarding: { intro_version: TALOS_MOBILE_INTRO_VERSION, intro_outcome: 'completed', setup_dismissed: true },
        }))
        await import('@/components/shell/TalosMobileRiprendi.vue')
        const router = makeRouter()
        router.push('/')
        await router.isReady()
        const wrapper = mount(App, { global: { plugins: [router] }, attachTo: document.body })
        await flushPromises()
        await vi.dynamicImportSettled()
        await vi.waitFor(() => expect(wrapper.find('[data-resume-key="chat:s1"]').exists()).toBe(true))
        // Il ripristino implicito mostra Riprendi prima della chat e dei suoi media.
        await wrapper.get('[data-resume-key="chat:s1"]').trigger('click')
        await vi.dynamicImportSettled()
        await wrapper.get('[data-testid="talos-mobile-header-title"]').trigger('click')
        await vi.waitFor(() => {
            expect(document.body.querySelector('[data-testid="talos-chat-media-context-policy"]'))
                .not.toBeNull()
        })
        const policy = document.body.querySelector(
            '[data-testid="talos-chat-media-context-policy"]',
        ) as HTMLElement
        expect(policy.dataset.mode).toBe('ask_before_use_v1')
        expect(policy.dataset.source).toBe('chat')
        wrapper.unmount()
    })

    /**
     * ⛔⭐⭐ La richiesta ORFANA, vista tre volte in una notte: la chat diceva
     * «una richiesta di autorizzazione è in attesa» e non c'era NIENTE da
     * toccare — nessuna scheda e nessun pulsante «Controlla azioni».
     *
     * Il pulsante era l'ultimo anello di una catena di `v-else-if` che
     * comincia con la scheda di ripresa e passa per il foglio del PIANO. Un
     * piano rimasto aperto — e `planRequest` si azzera solo dai tre pulsanti di
     * quel foglio, quindi un invio interrotto lo lascia lì — vinceva il ramo, e
     * da quel momento nessuna richiesta di permesso aveva più dove mostrarsi.
     *
     * ⇒ Un permesso è il pavimento della sicurezza. La strada per rispondergli
     * non può essere il ramo di scarto di qualcos'altro.
     */
    it('⛔ col PIANO aperto la via verso un permesso in sospeso resta aperta', async () => {
        const controller = mockState.controller as ReturnType<typeof makeController>
        controller.pendingToolAuthorizations.value = [{
            request_id: 'request-pending',
            checkpoint_id: 'checkpoint-pending',
        }]
        controller.toolAuthorizationPromptVisible.value = true
        controller.planRequest.value = {
            id: 'piano-1',
            steps: [],
            risk: 'low',
            state: 'proposed',
            scope: 'turn',
        }
        const router = makeRouter()
        router.push('/')
        await router.isReady()

        const wrapper = mount(App, { global: { plugins: [router] } })
        await flushPromises()

        // Il piano ha la precedenza a schermo: è la domanda di adesso.
        await vi.waitFor(() => {
            expect(document.body.querySelector('[data-testid="talos-plan-sheet"]')).not.toBeNull()
        })
        expect(document.body.querySelector('[data-testid="talos-tool-consent"]')).toBeNull()

        // ⭐ Ma la richiesta di permesso resta RAGGIUNGIBILE. Il pulsante non è
        // teletrasportato in `body` come le schede: sta nell'albero della shell.
        const riapri = wrapper.find('[data-testid="talos-tool-authorization-reopen"]')
        expect(riapri.exists()).toBe(true)
        await riapri.trigger('click')
        await flushPromises()
        expect(controller.showToolAuthorization).toHaveBeenCalled()
        wrapper.unmount()
    })

    /*
     * ⛔⛔ A3-OSS-2 (Pad, 01/10/2026): il pulsante fisso in basso a destra copriva «Interrompi risposta» della chat.
     * Owner 01/10: «pillola accanto alla pill selettore modello» ⇒ sulla CHAT il richiamo sta nel compositore e il
     * pulsante fisso non si disegna; nelle altre schermate (niente compositore) resta dov'era.
     */
    it('OSS2-04 sulla chat il richiamo fisso non c’è (sta nel compositore); altrove resta', async () => {
        const controller = mockState.controller as ReturnType<typeof makeController>
        controller.pendingToolAuthorizations.value = [{
            request_id: 'request-pending',
            checkpoint_id: 'checkpoint-pending',
        }]
        controller.toolAuthorizationPromptVisible.value = false

        const router = makeRouter()
        router.push('/')
        await router.isReady()
        const wrapper = mount(App, { global: { plugins: [router] } })
        await flushPromises()
        expect(wrapper.find('[data-testid="talos-tool-authorization-reopen"]').exists()).toBe(false)

        await router.push('/tasks')
        await flushPromises()
        expect(wrapper.find('[data-testid="talos-tool-authorization-reopen"]').exists()).toBe(true)
        wrapper.unmount()
    })

    /* ⭐ Punto 2 (01/10/2026) — owner: «Alla prima partenza». Se serve davvero lo decide il motore (timbro). */
    it('GPU-10 all’avvio l’app chiede di preparare la GPU in sottofondo', async () => {
        gpuSpy.prepare.mockClear()
        const router = makeRouter()
        router.push('/')
        await router.isReady()
        const wrapper = mount(App, { global: { plugins: [router] } })
        await flushPromises()
        await vi.waitFor(() => expect(gpuSpy.prepare).toHaveBeenCalledTimes(1))
        wrapper.unmount()
    })

    it('TOOL-AUTH-25 renders explicit uncertain-work recovery above normal consent', async () => {
        const controller = mockState.controller as ReturnType<typeof makeController>
        controller.toolAuthorizationRecoveries.value = [{
            checkpoint_id: 'checkpoint-recovery',
            session_id: 'session-recovery',
            session_title: 'Q2 recovery',
            model_profile_id: 'anthropic:claude-live',
            tools: [{ tool: 'document_create', actions: ['write'] }],
            created_at: '2026-07-29T12:00:00.000Z',
            updated_at: '2026-07-29T12:00:00.000Z',
        }]
        controller.pendingToolAuthorizations.value = [{
            request_id: 'request-pending',
            checkpoint_id: 'checkpoint-pending',
        }]
        controller.toolAuthorizationPromptVisible.value = true
        const router = makeRouter()
        router.push('/')
        await router.isReady()

        const wrapper = mount(App, { global: { plugins: [router] } })
        await flushPromises()

        expect(controller.toolAuthorizationRecoveries.value).toHaveLength(1)
        await vi.waitFor(() => {
            expect(document.body.querySelector('[data-testid="talos-tool-recovery"]'))
                .not.toBeNull()
        })
        expect(document.body.querySelector('[data-testid="talos-tool-consent"]'))
            .toBeNull()

        const cancel = document.body.querySelector<HTMLButtonElement>(
            '[data-testid="talos-tool-recovery-cancel"]',
        )
        expect(cancel).not.toBeNull()
        cancel!.click()
        await flushPromises()
        expect(controller.cancelToolAuthorization).toHaveBeenCalledWith('checkpoint-recovery')
        wrapper.unmount()
    })

    it('MOTION-PRODUCT-02 projects persisted per-category interaction preferences into the shell', async () => {
        const motion = createDefaultTalosMotionV6Preferences()
        motion.interface.categories.navigation = false
        motion.interface.categories.composer = true
        motion.interface.duration_scale = 150
        window.localStorage.setItem('CapacitorStorage.talos.mobile.settings', JSON.stringify({
            defaults_v3: true,
            presentation_v2: true,
            shell: { immersive_header: false, composer_shape: 'compact' },
            motion_v6: motion,
            onboarding: { intro_version: TALOS_MOBILE_INTRO_VERSION, intro_outcome: 'completed', setup_dismissed: true },
        }))

        const router = makeRouter()
        router.push('/')
        await router.isReady()
        const wrapper = mount(App, { global: { plugins: [router] } })
        await flushPromises()
        const shell = wrapper.get<HTMLElement>('[data-talos-route]')

        expect(shell.element.style.getPropertyValue('--talos-motion-duration-tab-change')).toBe('0ms')
        expect(shell.element.style.getPropertyValue('--talos-motion-duration-composer-expand'))
            .toMatch(/^[1-9]\d*ms$/)
        expect(shell.element.style.getPropertyValue('--talos-motion-duration-composer-collapse'))
            .toMatch(/^[1-9]\d*ms$/)
    })

    it('opens a station in a tool-sheet over the persistent chat base, and closes back to chat', async () => {
        const router = makeRouter()
        router.push('/')
        await router.isReady()
        const w = mount(App, { global: { plugins: [router] } })
        await flushPromises()

        await router.push('/research')
        // F3-T0: the tool sheet is an async chunk — resolving needs a real
        // macrotask, so poll with waitFor instead of microtask flushes.
        await vi.waitFor(() => expect(w.find('[data-testid="talos-mobile-tool-sheet"]').exists()).toBe(true))
        expect(w.text()).toContain('Deep Research')
        // chat base still mounted behind the sheet
        expect(w.find('[data-testid="talos-empty-brand"] h1').text().trim()).not.toBe('')
        expect(w.find('[data-testid="talos-mobile-composer"]').exists()).toBe(true)

        // U-7: sulla radice della stazione non c'e' la freccia ma il ☰ (telefono);
        // alla chat si torna dalla sidebar o col Back di sistema.
        expect(w.find('[aria-label="Back to chat"]').exists()).toBe(false)
        expect(w.find('[data-testid="talos-sheet-menu"]').exists()).toBe(true)
        await router.push({ name: 'chat' })
        await flushPromises()
        expect(w.find('[data-testid="talos-mobile-tool-sheet"]').exists()).toBe(false)
        expect(router.currentRoute.value.name).toBe('chat')
    })

    it('F2-RED-20 reaches Model Lab only through the Settings hierarchy', async () => {
        const router = makeRouter()
        router.push('/')
        await router.isReady()
        const wrapper = mount(App, {
            global: { plugins: [router] },
            attachTo: document.body,
        })
        await flushPromises()

        await wrapper.get('[aria-label="Open menu"]').trigger('click')
        await vi.waitFor(() => {
            expect(document.body.querySelector(
                '[data-testid="talos-mobile-sidebar"] [aria-label="Open Model Lab"]',
            )).toBeNull()
            expect(document.body.querySelector(
                '[data-testid="talos-mobile-sidebar"] [aria-label="Open Settings"]',
            )).not.toBeNull()
        })
        ;(document.body.querySelector(
            '[data-testid="talos-mobile-sidebar"] [aria-label="Open Settings"]',
        ) as HTMLButtonElement).click()

        await vi.waitFor(() => {
            expect(router.currentRoute.value.name).toBe('settings')
            expect(router.currentRoute.value.query.tab).toBeUndefined()
        })
        await vi.waitFor(() => {
            expect(wrapper.find('[data-testid="settings-model-lab-link"]').exists()).toBe(true)
        })
        await wrapper.get('[data-testid="settings-model-lab-link"]').trigger('click')
        await vi.waitFor(() => {
            expect(router.currentRoute.value.name).toBe('settings-models')
            expect(router.currentRoute.value.query.tab).toBeUndefined()
        })
        wrapper.unmount()
    })

    it('F2-RED-12 keeps an explicit Model Lab child deep link over the remembered hub on boot', async () => {
        window.localStorage.setItem(
            'CapacitorStorage.talos.mobile.preferences',
            JSON.stringify({ schema_version: 1, presentation: 'drawer', last_route: 'settings-models' }),
        )
        // Match a browser cold boot whose history already carries the deep
        // link before Vue Router is installed by main.ts.
        const router = makeRouter('/settings/models/providers')

        const wrapper = mount(App, { global: { plugins: [router] } })
        await flushPromises()
        // This boundary runs immediately after remembered-route restoration,
        // so reaching it proves the bootstrap decision has completed.
        await vi.waitFor(() => expect(notificationSpy.takeLaunchRoute).toHaveBeenCalledOnce())

        await vi.waitFor(() => {
            expect(usePreferencesStore().state.last_route).toBe('settings-models')
            expect(router.currentRoute.value.name).toBe('settings-models-providers')
            expect(wrapper.find('[data-testid="settings-models-providers-screen"]').exists()).toBe(true)
        })
        wrapper.unmount()
    })

    /*
     * ⛔ Riga 22 del registro (241, COD-257): alla riapertura il telefono torna dove la persona era, come il PC
     * (`harness-ui/frontend/src/legacy/app.js`, `rememberOpenSession` a ogni chat aperta). La rotta ricordata si scriveva solo
     * dal menu (`navigate`): entrata nel Codice dal + della chat, da Computer o da una sessione dell'elenco, la riapertura
     * tornava alla stazione di prima e l'ultima sessione non si vedeva.
     */
    it('ULTIMA-22-01 Chat e Codice si ricordano comunque ci si arrivi, e l avvio non cancella la stazione ricordata', async () => {
        window.localStorage.setItem(
            'CapacitorStorage.talos.mobile.preferences',
            JSON.stringify({ schema_version: 1, presentation: 'drawer', last_route: 'memory' }),
        )
        const router = makeRouter('/')
        const wrapper = mount(App, { global: { plugins: [router] }, attachTo: document.body })
        const ricordata = () => JSON.parse(window.localStorage.getItem('CapacitorStorage.talos.mobile.preferences') ?? '{}').last_route
        try {
            await flushPromises()
            await vi.waitFor(() => expect(notificationSpy.takeLaunchRoute).toHaveBeenCalledOnce())
            await vi.waitFor(() => expect(router.currentRoute.value.name).toBe('memory'))
            expect(usePreferencesStore().state.last_route).toBe('memory')

            await router.push({ name: 'harness-session', params: { id: 'refactor-auth-flow' } }) // non dal menu
            await vi.waitFor(() => expect(usePreferencesStore().state.last_route).toBe('harness'))
            await vi.waitFor(() => expect(ricordata()).toBe('harness'))

            await router.push({ name: 'chat' })
            await vi.waitFor(() => expect(ricordata()).toBe('chat'))

            // Le altre stazioni restano come prima: si ricordano solo dal menu.
            await router.push({ name: 'memory' })
            await flushPromises()
            expect(usePreferencesStore().state.last_route).toBe('chat')
        } finally {
            wrapper.unmount()
        }
    })

    it('ULTIMA-22-03 una navigazione fermata (il Codice non disponibile, una guardia) non cambia la rotta ricordata', async () => {
        const router = makeRouter('/')
        router.beforeEach((to) => to.name !== 'harness-session')
        const wrapper = mount(App, { global: { plugins: [router] }, attachTo: document.body })
        try {
            await flushPromises()
            await vi.waitFor(() => expect(notificationSpy.takeLaunchRoute).toHaveBeenCalledOnce())
            await router.push({ name: 'memory' })
            await router.push({ name: 'chat' })
            await vi.waitFor(() => expect(usePreferencesStore().state.last_route).toBe('chat'))

            await router.push({ name: 'harness-session', params: { id: 'refactor-auth-flow' } })
            await flushPromises()
            expect(router.currentRoute.value.name).toBe('chat')
            expect(usePreferencesStore().state.last_route).toBe('chat')
        } finally {
            wrapper.unmount()
        }
    })

    it('ULTIMA-22-02 ogni pagina del Codice si ricorda come «harness» (la rotta che si riapre), la Chat come «chat», il resto no', async () => {
        const { talosMobileRouteToRemember } = await import('@/lib/mobileRoutes')
        expect(['harness', 'harness-session', 'codice-r4', 'computer-codice'].map(talosMobileRouteToRemember))
            .toEqual(['harness', 'harness', 'harness', 'harness'])
        expect(talosMobileRouteToRemember('chat')).toBe('chat')
        for (const altra of ['chats', 'memory', 'computer', 'computer-item', 'settings', 'settings-models-providers', undefined, null, Symbol('x')]) {
            expect(talosMobileRouteToRemember(altra)).toBeNull()
        }
    })

    it('C45-RED-09B gives Model Lab child routes a tokenized directional transition boundary', async () => {
        const router = makeRouter('/settings/models')
        const wrapper = mount(App, { global: { plugins: [router] } })
        await flushPromises()
        await vi.waitFor(() => {
            expect(wrapper.find('[data-testid="talos-model-lab-route-view"]').exists()).toBe(true)
        })

        await router.push('/settings/models/local')
        await vi.waitFor(() => {
            const view = wrapper.get('[data-testid="talos-model-lab-route-view"]')
            expect(router.currentRoute.value.name).toBe('settings-models-local')
            expect(view.attributes('data-transition-direction')).toBe('forward')
            expect(view.attributes('data-motion-duration')).toBe('--talos-motion-duration-tab-change')
            expect(view.classes()).toContain('motion-reduce:transform-none')
        })

        await router.push('/settings/models')
        await vi.waitFor(() => {
            expect(wrapper.get('[data-testid="talos-model-lab-route-view"]')
                .attributes('data-transition-direction')).toBe('back')
        })
        expect(wrapper.findAll('[data-testid="talos-model-lab-route-view"]')).toHaveLength(1)
        wrapper.unmount()
    })

    // Owner 2026-07-24: New Chat now lives inside the header 3-dot options menu
    // (shared with the immersive chrome), not as a standalone button.
    /** The open menu's New chat entry, without pressing it. */
    async function openNewChatItem(wrapper: ReturnType<typeof mount>): Promise<HTMLElement> {
        // The entries disable themselves while a session action is in flight
        // (owner 2026-07-31: a swallowed press is indistinguishable from a
        // broken button), so a REFUSED press leaves the menu open — and
        // pressing the ⋮ again would close it rather than open it.
        const opener = wrapper.get('[aria-haspopup="menu"]')
        if (opener.attributes('aria-expanded') !== 'true') {
            await opener.trigger('click')
            await flushPromises()
        }
        return [...document.body.querySelectorAll('[role="menuitem"]')]
            .find((el) => el.textContent?.trim() === 'New chat') as HTMLElement
    }

    async function newChatFromOptions(wrapper: ReturnType<typeof mount>): Promise<void> {
        (await openNewChatItem(wrapper)).click()
        await flushPromises()
    }

    it('creates a durable session from the header 3-dot New chat', async () => {
        const router = makeRouter()
        router.push('/research')
        await router.isReady()
        const wrapper = mount(App, { global: { plugins: [router] }, attachTo: document.body })
        await flushPromises()

        await newChatFromOptions(wrapper)

        expect((mockState.controller as ReturnType<typeof makeController>).newSession).toHaveBeenCalledTimes(1)
        await vi.waitFor(() => expect(router.currentRoute.value.name).toBe('chat'))
        wrapper.unmount()
    })

    // R2-SF-M2: the shell busy guard refuses a second session action while the
    // first is still in flight (a rapid re-tap once created TWO empty sessions).
    it('the shell busy guard refuses a second New chat while the first is in flight', async () => {
        const controller = makeController()
        let release: () => void = () => {}
        controller.newSession = vi.fn(() => new Promise<void>((resolve) => { release = resolve }))
        mockState.controller = controller
        const wrapper = mount(App, { global: { plugins: [makeRouter()] }, attachTo: document.body })
        await flushPromises()

        /**
         * Two presses in the SAME tick, before Vue can render anything as
         * disabled. That is the defect the guard exists for — R2-SF-M2, a tap
         * landing between the first press and the re-render — and it is the
         * only way to reach the guard now that the entry also disables itself.
         *
         * An adversarial review 2026-07-31 caught the previous version of this
         * test proving nothing: it awaited between the presses, so the DOM
         * refused the second one and the guard was never asked. Remove the
         * `if (shellActionBusy.value) return` and this fails; remove only the
         * `disabled` and it still passes.
         */
        const item = await openNewChatItem(wrapper)
        item.click()
        item.click()
        await flushPromises()
        expect(controller.newSession).toHaveBeenCalledTimes(1)

        release()
        await flushPromises()
        await newChatFromOptions(wrapper)   // busy released → allowed again
        expect(controller.newSession).toHaveBeenCalledTimes(2)
        wrapper.unmount()
    })
    describe('B-AVVIO · Riprendi', () => {
        function prepara() {
            const controller = mockState.controller as ReturnType<typeof makeController>
            const tasks = { list: vi.fn().mockResolvedValue([]), setStatus: vi.fn().mockResolvedValue({}) }
            const notes = { list: vi.fn().mockResolvedValue([]) }
            Object.assign(controller, { tasks, notes })
            const session = { id: 's1', title: 'Ritorno alla tastiera', updated_at: '2026-12-20', has_messages: true, metadata: {} }
            controller.chat.sessions.push(session)
            controller.chat.activeSession.value = session as never
            return { controller, notes, tasks }
        }
        async function avvia(path = '/') {
            // Evita che il costo di trasformazione del chunk dipenda dall'ordine dei test.
            await import('@/components/shell/TalosMobileRiprendi.vue')
            const router = makeRouter(path)
            const wrapper = mount(App, { global: { plugins: [router] } })
            await router.isReady()
            await flushPromises()
            await vi.dynamicImportSettled()
            await flushPromises()
            return { router, wrapper }
        }
        const home = '[data-testid="talos-riprendi"]'
        it('B09 keeps emergency navigation above the conversation in DOM and focus order', async () => {
            window.__TALOS_M1_DISABLE__ = ['lifecycle', 'ui']
            const router = makeRouter()
            await router.push('/')
            await router.isReady()
            const wrapper = mount(App, { global: { plugins: [router] } })
            try {
                await flushPromises()
                const navigation = wrapper.get('[data-testid="ui-fallback"]').element
                expect(navigation.nextElementSibling?.tagName).toBe('MAIN')
                expect(wrapper.find(home).exists()).toBe(false)
            } finally { wrapper.unmount() }
        })
        it('B21 offers only the 22 fallback destinations reachable by name from chat', async () => {
            window.__TALOS_M1_DISABLE__ = ['lifecycle', 'ui']
            const router = makeRouter()
            await router.push('/')
            await router.isReady()
            const wrapper = mount(App, { global: { plugins: [router] } })
            try {
                await flushPromises()
                const buttons = wrapper.get('[data-testid="ui-fallback"]').findAll('button[data-nav]')
                const names = buttons.map((button) => button.attributes('data-nav') ?? '')
                expect(names).toHaveLength(22)
                expect(new Set(names).size).toBe(22)
                for (const name of names) {
                    expect(router.resolve({ name, params: {} }).name).toBe(name)
                }
                // R4 accepts an optional session. Remote R4 still needs the target computer.
                expect(names).toContain('codice-r4')
                expect(names).not.toContain('computer-codice')
                expect(router.resolve({ name: 'computer-codice', params: { pcId: 'desk', id: 's1' } }).path)
                    .toBe('/computer/desk/codice/s1')
            } finally { wrapper.unmount() }
        })
        it('B01/05 opens over a restored chat and resumes it without creating or reselecting it', async () => {
            const { controller, notes } = prepara()
            const viste = vi.spyOn(await import('@/stores/chatNovita'), 'talosGuardaChat')
            notes.list.mockResolvedValue([{ id: 'n1', title: 'Dalla nota', updated_at: '2026-12-22' }])
            const { wrapper } = await avvia()
            try {
                await vi.waitFor(() => expect(wrapper.find(home).exists()).toBe(true))
                const panel = wrapper.get(home)
                expect(panel.text()).toContain('Dalla nota')
                expect(panel.find('nav').exists()).toBe(true)
                expect(viste.mock.calls.some(([id]) => id === 's1')).toBe(false)
                await panel.get('[data-resume-key="chat:s1"]').trigger('click')
                expect(wrapper.find('nav').exists()).toBe(false)
                expect(wrapper.find(home).exists()).toBe(false)
                await flushPromises()
                expect(viste.mock.calls.some(([id]) => id === 's1')).toBe(true)
                expect(controller.newSession).not.toHaveBeenCalled()
                expect(controller.selectSession).not.toHaveBeenCalled()
                expect(wrapper.findAll('[data-testid="talos-chat-scroll"]')).toHaveLength(1)
            } finally { viste.mockRestore(); wrapper.unmount() }
        })
        it('B05 keeps review in the header without obscuring navigation or granting a request', async () => {
            const { controller } = prepara()
            controller.pendingToolAuthorizations.value = [{
                request_id: 'p', checkpoint_id: 'p', session_id: 's1',
            }] as never
            const { wrapper } = await avvia()
            try {
                const panel = wrapper.get(home)
                expect(panel.findAll('.richiesta')).toHaveLength(1)
                expect(panel.find('[data-resume-key="chat:s1"]').exists()).toBe(false)
                await panel.get('header [data-testid="talos-riprendi-review"]').trigger('click')
                expect(controller.showToolAuthorization).toHaveBeenCalledOnce()
                expect(controller.decideToolAuthorization).not.toHaveBeenCalled()
                expect(wrapper.find('[data-testid="talos-tool-authorization-reopen"]').exists()).toBe(false)
            } finally { wrapper.unmount() }
        })
        it('B02 leaves a directed launch in its destination without reading recents', async () => {
            const { notes } = prepara()
            notificationSpy.takeLaunchRoute.mockResolvedValueOnce('/settings' as never)
            const { wrapper, router } = await avvia()
            try {
                await vi.waitFor(() => expect(router.currentRoute.value.name).toBe('settings'))
                expect(wrapper.find(home).exists()).toBe(false)
                expect(notes.list).not.toHaveBeenCalled()
            } finally { wrapper.unmount() }
        })
        it('B03/08 never replaces an explicit new chat with late archive results', async () => {
            const { controller, notes } = prepara()
            let resolve!: (value: unknown) => void
            notes.list.mockReturnValue(new Promise(r => { resolve = r }))
            const { wrapper } = await avvia()
            try {
                await vi.waitFor(() => expect(wrapper.find(home).exists()).toBe(true))
                await wrapper.get('[data-testid="talos-riprendi-new"]').trigger('click')
                resolve([{ id: 'n2', title: 'In ritardo', updated_at: '2026-12-24' }])
                await flushPromises()
                expect(controller.newSession).toHaveBeenCalledTimes(1)
                expect(wrapper.find('nav').exists()).toBe(false)
                expect(wrapper.find(home).exists()).toBe(false)
            } finally { wrapper.unmount() }
        })
        it('B04/07 excludes private, archived and empty records and shows the original composer', async () => {
            const { controller, notes } = prepara()
            controller.chat.activeSession.value = null
            controller.chat.sessions.splice(0, 1, { id: 'tmp-hide' }, { id: 's0', metadata: { archived: true } }, { id: 's3', has_messages: false })
            const { wrapper } = await avvia()
            try {
                await vi.waitFor(() => expect(notes.list).toHaveBeenCalled())
                await vi.dynamicImportSettled()
                await vi.waitFor(() => expect(wrapper.find(home).exists()).toBe(false))
                expect(wrapper.find('[data-testid="talos-make-temporary"]').exists()).toBe(true)
                expect(wrapper.find('nav').exists()).toBe(false)
            } finally { wrapper.unmount() }
        })
        it('B06 keeps readable entries on error, retries locally, and lets the user undo a completed task', async () => {
            const { notes, tasks } = prepara()
            notes.list.mockRejectedValueOnce(new Error('archive'))
            tasks.list.mockResolvedValue([{ id: 't1', title: 'Controllo', status: 'doing', priority: 'high' }])
            const { wrapper } = await avvia()
            try {
                await vi.waitFor(() => expect(wrapper.find('[data-testid="talos-riprendi-retry"]').exists()).toBe(true))
                expect(wrapper.get(home).text()).toContain('Ritorno alla tastiera')
                await wrapper.get('[data-testid="talos-riprendi-retry"]').trigger('click')
                await flushPromises()
                expect(notes.list).toHaveBeenCalledTimes(2)
                await wrapper.get('[data-testid="talos-riprendi-done"]').trigger('click')
                await flushPromises()
                expect(tasks.setStatus).toHaveBeenCalledWith('t1', 'done')
                useTalosMobileToasts().items.value.at(-1)?.action?.run()
                await flushPromises()
                expect(tasks.setStatus).toHaveBeenLastCalledWith('t1', 'doing')
            } finally { wrapper.unmount() }
        })
    })
})

describe('il dialogo dell icona non c entra con le altre preferenze', () => {
    it('non chiede di riavviare quando cambia il layout della Libreria', async () => {
        iconSpy.evaluate.mockClear()
        mockState.controller = makeController()
        const wrapper = mount(App, { global: { plugins: [makeRouter()] } })
        await flushPromises()

        // La valutazione all avvio e legittima: e quella che scopre se l icona
        // applicata corrisponde al tema. Da qui in poi non deve piu succedere
        // se non cambia il tema o l interruttore.
        iconSpy.evaluate.mockClear()

        const settings = useSettingsStore()
        await settings.setShell({ library_view: 'grid' })
        await flushPromises()

        /**
         * Il difetto che l'owner ha fotografato. `setShell` rimpiazza l'intero
         * oggetto `state.shell`, quindi la dipendenza si invalida anche per una
         * chiave che il watcher non guarda; e il getter restituiva un array
         * NUOVO a ogni giro, che Vue considera sempre cambiato. Rimettere il
         * getter singolo e questo test torna rosso.
         */
        expect(iconSpy.evaluate).not.toHaveBeenCalled()
        wrapper.unmount()
    })

    it('lo chiede ancora quando cambia davvero l interruttore dell icona', async () => {
        iconSpy.evaluate.mockClear()
        mockState.controller = makeController()
        const wrapper = mount(App, { global: { plugins: [makeRouter()] } })
        await flushPromises()
        iconSpy.evaluate.mockClear()

        const settings = useSettingsStore()
        /*
         * ⛔ Si SPEGNE, non si accende. Dal 2026-08-17 l'icona segue il tema di
         * predefinito (owner: «icona app coordinata al tema abilitato di
         * default»), quindi accenderla non e' piu un cambiamento — e un test che
         * scrive un valore uguale a quello che c'e' gia non prova che il
         * watcher noti qualcosa. Prova solo che non esplode.
         */
        await settings.setShell({ launcher_icon_follows_theme: false })
        await flushPromises()

        // Il filtro non deve essere diventato un tappo: la cosa che il watcher
        // esiste per notare deve ancora passare.
        expect(iconSpy.evaluate).toHaveBeenCalled()
        wrapper.unmount()
    })
})

/**
 * SIDEBAR-CODICE-ICONA — owner 13/10/2026, dal Pad: «la sezione Codice ha un'icona gear che non c'entra nulla. Metti icona
 * codice». L'ingranaggio è delle Impostazioni; il foglio del Codice e il cassetto del compositore usavano già `Code2`.
 */
describe('la voce Codice della barra laterale', () => {
    it('SIDEBAR-CODICE-ICONA: ha l icona del codice, la stessa del foglio, e non l ingranaggio delle Impostazioni', async () => {
        const { readFileSync } = await import('node:fs')
        const { resolve } = await import('node:path')
        const radice = resolve(__dirname, '../../..')
        const barra = readFileSync(resolve(radice, 'src/components/shell/TalosMobileSidebar.vue'), 'utf8')
        expect(barra).toContain("key: 'navigation.harness', icon: Code2 }")
        expect(barra).not.toMatch(/navigation\.harness', icon: Settings/)
        expect(readFileSync(resolve(radice, 'src/App.vue'), 'utf8')).toContain('harness: Code2')
    })
})

/**
 * Collaudo 0.1.53, giro 285. Foto 61: «Back to Settings» nel Laboratorio dei modelli (aperto dalla voce «Models» della barra,
 * cioè dalla chat) portava alla chat. Foto 08, 17: Indietro di Android dalla chat portava a Impostazioni › Account aperte minuti
 * prima, e la bozza si perdeva. In tutti e due i casi Indietro tornava alla voce precedente della cronologia anche quando era
 * in un'ALTRA stazione. Cronologia vera del browser (`createWebHistory`), come nell'app.
 */
describe('Indietro non esce dalla stazione per la cronologia (collaudo 0.1.53, giro 285)', () => {
    beforeEach(() => {
        __resetToastsForTests()
        window.__TALOS_M1_DISABLE__ = []
        indietro.onBack = null
        mockState.controller = makeController()
        __resetSettingsStoreForTests()
        __resetPreferencesStoreForTests()
        window.localStorage.setItem('CapacitorStorage.talos.mobile.settings', JSON.stringify({
            defaults_v3: true,
            presentation_v2: true,
            shell: { immersive_header: false, composer_shape: 'classic' },
            // The current welcome, already seen: an older number opens it as soon as the settings arrive, and Back closes it first.
            onboarding: { intro_version: 4, intro_outcome: 'completed', setup_dismissed: true },
        }))
        window.history.replaceState(null, '', '/')
    })
    afterEach(() => {
        __resetToastsForTests()
        window.__TALOS_M1_DISABLE__ = undefined
        window.localStorage.clear()
    })

    async function app() {
        const router = createRouter({
            history: createWebHistory(),
            routes: TALOS_MOBILE_ROUTES.map((r) => ({ path: r.path, name: r.name, component: r.component })),
        })
        router.push('/')
        await router.isReady()
        const wrapper = mount(App, { global: { plugins: [router] }, attachTo: document.body })
        await flushPromises()
        await vi.waitFor(() => expect(indietro.onBack).not.toBeNull())
        return { router, wrapper }
    }

    it('INDIETRO-01 «Back to Settings» nel Laboratorio aperto dalla chat porta alle Impostazioni', async () => {
        const { router, wrapper } = await app()
        await router.push({ name: 'settings-models' }) // la voce «Models» della barra, dalla chat
        await vi.waitFor(() => expect(wrapper.find('[aria-label="Back to Settings"]').exists()).toBe(true))
        await wrapper.get('[aria-label="Back to Settings"]').trigger('click')
        await vi.waitFor(() => expect(router.currentRoute.value.name).toBe('settings'))
        await new Promise((fatto) => setTimeout(fatto, 50))
        expect(router.currentRoute.value.name).toBe('settings')
        wrapper.unmount()
    })

    it('INDIETRO-02 dentro la stessa stazione Indietro resta temporale: dalla prova torna alla fonte da cui ci si è arrivati', async () => {
        const { router, wrapper } = await app()
        await router.push('/research/r1/source/0')
        await router.push('/research/r1/claim/0')
        await flushPromises()
        expect(await indietro.onBack!({ canGoBack: true })).toBe('history')
        wrapper.unmount()
    })

    it('INDIETRO-03 dalla chat Indietro non riapre Impostazioni › Account di prima: chiede il secondo colpo per uscire', async () => {
        const { router, wrapper } = await app()
        await router.push({ name: 'settings', query: { tab: 'account' } })
        await router.push({ name: 'chat' }) // tornata alla chat
        await flushPromises()
        expect(await indietro.onBack!({ canGoBack: true })).toBe('handled')
        expect(router.currentRoute.value.name).toBe('chat')
        expect(useTalosMobileToasts().items.value.at(-1)?.message).toBe('Press back again to leave TALOS')
        wrapper.unmount()
    })

    it('INDIETRO-TEMP dalla chat temporanea con messaggi Indietro chiede, non esce mai; vuota valgono i due colpi', async () => {
        const controller = mockState.controller as ReturnType<typeof makeController>
        const chat = controller.chat as unknown as { activeSession: { value: unknown }, messages: unknown[] }
        const { router, wrapper } = await app()
        await router.push({ name: 'chat' })
        await flushPromises()
        chat.activeSession.value = { id: talosEphemeralSessionId('t'), title: '', metadata: {} }
        await flushPromises()
        expect(await indietro.onBack!({ canGoBack: false })).toBe('handled') // vuota: solo l'avviso dei due colpi
        expect(document.querySelector('[data-testid="talos-temporary-exit"]')).toBeNull()
        chat.messages.push({ id: 'm', role: 'user', content: 'x', metadata: {}, created_at: '2026-12-31T10:00:00Z' })
        expect(await indietro.onBack!({ canGoBack: false })).toBe('handled')
        await vi.waitFor(() => expect(document.querySelector('[data-testid="talos-temporary-exit"]')).not.toBeNull())
        expect(controller.newSession).not.toHaveBeenCalled()
        document.querySelector<HTMLButtonElement>('[data-testid="talos-leave-incognito-confirm"]')!.click()
        await vi.waitFor(() => expect(controller.newSession).toHaveBeenCalledTimes(1))
        wrapper.unmount()
    })

    /** Presses System Back as Android does, `history.back()` included, until the chat or the limit. */
    async function indietroFinoAllaChat(router: Router, limite = 8): Promise<string[]> {
        const visti: string[] = []
        while (visti.length < limite && router.currentRoute.value.name !== 'chat') {
            const prima = router.currentRoute.value.fullPath
            if (await indietro.onBack!({ canGoBack: true }) === 'history') window.history.back()
            await vi.waitFor(() => expect(router.currentRoute.value.fullPath).not.toBe(prima), { timeout: 20_000 })
            await flushPromises()
            visti.push(String(router.currentRoute.value.name))
        }
        return visti
    }

    async function sulTablet(prova: () => Promise<void>): Promise<void> {
        const { useTalosTabletLayout, __resetTalosTabletLayoutForTests } = await import('@/composables/useTalosTabletLayout')
        __resetTalosTabletLayoutForTests()
        useTalosTabletLayout().isTablet.value = true
        try { await prova() } finally { __resetTalosTabletLayoutForTests() }
    }

    // Pad, 29/12/2026: Modelli, Impostazioni, Ricerca, Impostazioni, Ricerca... 8 pressioni su 8 senza mai arrivare alla chat.
    it('INDIETRO-04 Modelli aperti sopra la Ricerca: Indietro passa da Impostazioni e Ricerca e finisce alla chat', async () => sulTablet(async () => {
        const { router, wrapper } = await app()
        await router.push({ name: 'research' })
        await router.push({ name: 'settings-models' })
        await flushPromises()
        expect(await indietroFinoAllaChat(router)).toEqual(['settings', 'research', 'chat'])
        wrapper.unmount()
    }), 60_000)

    it('INDIETRO-05 una prova aperta a freddo sale di un livello per volta, senza rimbalzare fra prova e rapporto', async () => sulTablet(async () => {
        const { router, wrapper } = await app()
        await router.push('/research/r1/claim/0')
        await flushPromises()
        expect(await indietroFinoAllaChat(router)).toEqual(['research-report', 'research', 'chat'])
        wrapper.unmount()
    }), 60_000)

    it('INDIETRO-06 un ritorno rifiutato non segna la mossa dopo, e il pulsante in alto a sinistra fa la stessa strada', async () => sulTablet(async () => {
        const { router, wrapper } = await app()
        await router.push({ name: 'research' })
        await router.push({ name: 'settings' })
        await flushPromises()
        const rifiuto = vi.fn(() => false)
        const togli = router.beforeEach(rifiuto)
        expect(await indietro.onBack!({ canGoBack: true })).toBe('handled')
        await vi.waitFor(() => expect(rifiuto).toHaveBeenCalledTimes(1))
        await flushPromises()
        expect(router.currentRoute.value.name).toBe('settings')
        togli()
        await router.push({ name: 'research' }) // aperta dalla persona, non un ritorno
        await flushPromises()
        await vi.waitFor(() => expect(wrapper.find('[data-testid="talos-mobile-tool-sheet"], [data-testid="talos-sheet-back"]').exists()).toBe(true))
        expect(await indietroFinoAllaChat(router)).toEqual(['settings', 'research', 'chat'])
        await router.push({ name: 'research' })
        await router.push({ name: 'settings' })
        await vi.waitFor(() => expect(wrapper.find('[data-testid="talos-sheet-back"]').exists()).toBe(true))
        await wrapper.get('[data-testid="talos-sheet-back"]').trigger('click')
        await vi.waitFor(() => expect(router.currentRoute.value.name).toBe('research'))
        await flushPromises()
        expect(await indietroFinoAllaChat(router)).toEqual(['chat'])
        wrapper.unmount()
    }), 60_000)
})

/**
 * Giudice 0.1.54, peso d'avvio: il profilo locale (nome e iniziale) e l'icona che segue il tema non sono più nel pezzo
 * d'avvio, App li carica con `import()` dopo le impostazioni. Qui si prova che il percorso asincrono arriva davvero.
 */
describe('PEZZO — profilo e icona dal percorso asincrono', () => {
    beforeEach(() => {
        window.__TALOS_M1_DISABLE__ = ['lifecycle']
        mockState.controller = makeController()
        __resetSettingsStoreForTests()
        __resetPreferencesStoreForTests()
    })
    afterEach(() => {
        window.__TALOS_M1_DISABLE__ = undefined
        window.localStorage.clear()
    })

    it('PEZZO-APP-01 all avvio il profilo locale si idrata e l icona riceve i cambi di tema', async () => {
        const { useTalosAccountStore } = await import('@/stores/account')
        const idrata = vi.spyOn(useTalosAccountStore(), 'hydrate')
        iconSpy.evaluate.mockClear()
        const wrapper = mount(App, { global: { plugins: [makeRouter()] } })
        await flushPromises()
        await vi.dynamicImportSettled()
        expect(idrata).toHaveBeenCalledTimes(1)
        iconSpy.evaluate.mockClear()
        await useSettingsStore().setShell({ launcher_icon_follows_theme: false })
        await flushPromises()
        expect(iconSpy.evaluate).toHaveBeenCalled()
        idrata.mockRestore()
        wrapper.unmount()
    })
})

describe('the PIN gate, wired to the cold start and to the return', () => {
    beforeEach(() => {
        window.__TALOS_M1_DISABLE__ = []
        pinGate.relock = null
        const controller = makeController()
        Object.assign(controller.chat, { stopStreaming: vi.fn() })
        mockState.controller = controller
        __resetSettingsStoreForTests()
        __resetPreferencesStoreForTests()
    })
    afterEach(() => {
        pinGate.state = null
        window.__TALOS_M1_DISABLE__ = undefined
        window.localStorage.clear()
    })

    it('nothing of the app shows while the PIN is being read, and the cover goes away on its own', async () => {
        const cover = () => document.body.querySelector('[data-testid="talos-lock-cover"]')
        let answer!: (state: 'nessuno') => void
        pinGate.state = () => new Promise((resolve) => { answer = resolve })
        const wrapper = mount(App, { global: { plugins: [makeRouter()] }, attachTo: document.body })
        expect(cover()).not.toBeNull()
        await vi.waitFor(() => expect(answer).toBeTypeOf('function'))
        await flushPromises()
        expect(cover()).not.toBeNull()
        answer('nessuno')
        await vi.waitFor(() => expect(cover()).toBeNull())
        expect(document.body.querySelector('[data-testid="talos-lock-screen"]')).toBeNull()
        wrapper.unmount()
    })

    it('choices that cannot be read count as a lock that is on', async () => {
        const store = useSettingsStore()
        const loaded = vi.spyOn(store, 'impostazioniLette').mockReturnValue(false)
        let answer!: (state: 'illeggibile') => void
        pinGate.state = () => new Promise((resolve) => { answer = resolve })
        const wrapper = mount(App, { global: { plugins: [makeRouter()] }, attachTo: document.body })
        // Closed before the keystore answers, exactly as with the flag on.
        await vi.waitFor(() => expect(document.body.querySelector('[data-testid="talos-lock-screen"]')).not.toBeNull())
        pinGate.state = async () => 'illeggibile'
        answer('illeggibile')
        await vi.waitFor(() => expect(document.body.querySelector('[data-testid="talos-lock-retry"]')).not.toBeNull())
        await vi.waitFor(() => expect(pinGate.relock).not.toBeNull())
        expect(await pinGate.relock!.isEnabled()).toBe(true)
        loaded.mockRestore()
        wrapper.unmount()
    })

    it('an unreadable PIN closes the app both times, and «Retry» opens it only with no PIN', async () => {
        const retry = () => document.body.querySelector<HTMLElement>('[data-testid="talos-lock-retry"]')
        const screen = () => document.body.querySelector('[data-testid="talos-lock-screen"]')
        pinGate.state = async () => 'illeggibile'
        const wrapper = mount(App, { global: { plugins: [makeRouter()] }, attachTo: document.body })
        await vi.waitFor(() => expect(retry()).not.toBeNull())
        // The start goes on: the return is watched even behind the closed screen.
        await vi.waitFor(() => expect(pinGate.relock).not.toBeNull())
        wrapper.findComponent({ name: 'TalosBootLogo' }).vm.$emit('done')
        await flushPromises()
        retry()!.click()
        await flushPromises()
        expect(retry()).not.toBeNull()
        pinGate.state = async () => 'nessuno'
        retry()!.click()
        await vi.waitFor(() => expect(screen()).toBeNull())

        expect(await pinGate.relock!.isEnabled()).toBe(false)
        pinGate.state = async () => 'perso'
        expect(await pinGate.relock!.isEnabled()).toBe(true)
        pinGate.relock!.onRelock()
        await vi.waitFor(() => expect(retry()).not.toBeNull())
        wrapper.unmount()
    })
})
