<script setup lang="ts">
import { talosIsEphemeralSessionId } from '@/lib/chat/ephemeralSession'
import { recentChatSessions } from '@/lib/chatListGestures'
import { useUscitaDellaShell } from '@/composables/useUscitaDellaShell'
import { useAzioniChatDelMenu } from '@/composables/useAzioniChatDelMenu'
import { useIngressoRiprendi } from '@/composables/useIngressoRiprendi'
// ⛔ D-RM4-7 (Pad, 20/10/2026): il Codice del telefono e quello di un PC non sono la stessa istanza
import { chiaveDellaVista } from '@/lib/chiaveDellaVista'
import { computed, defineAsyncComponent, onBeforeUnmount, onMounted, provide, ref, shallowRef, watch, type Component } from 'vue'
import { BookMarked, BookOpen, CheckSquare, Code2, FlaskConical, MessageSquareText, Settings, StickyNote, Stethoscope } from '@lucide/vue'
import { useRoute, useRouter, type LocationQueryRaw } from 'vue-router'
import { useTalosI18n } from '@/i18n'
import { talosTranslatableErrorMessage } from '@/i18n/uiErrors'
import type { TalosSessionCleanupPlan } from '@/lib/chat/sessionCleanup'
import TalosBootLogo from '@/components/brand/TalosBootLogo.vue'
import TalosMobileHeader from '@/components/shell/TalosMobileHeader.vue'
import TalosMobileToastRegion from '@/components/shell/TalosMobileToastRegion.vue'
import ChatScreen from '@/screens/ChatScreen.vue'
import { TALOS_MOBILE_ROUTES, talosMobileParentRoute, talosMobileRouteToRemember, talosMobileStationOf, type TalosMobileRouteName } from '@/lib/mobileRoutes'
import { usePreferencesStore } from '@/stores/preferences'
import { useThemeStore } from '@/stores/theme'
import { useSettingsStore } from '@/stores/settings'
import {
    registerNativeAppLifecycle,
    type NativeLifecycleController,
} from '@/services/nativeAppLifecycle'
import {
    registerTalosResumeRelock,
    type TalosResumeRelockController,
} from '@/services/resumeRelock'
import { talosDisabledSubsystems } from '@/main'
import { talosInteractionMotionStyleV6 } from '@/motion-v6/interaction/style'
// U-14: i token del movimento «Calm» sulla RADICE DEL DOCUMENTO. Qui e non in
// una superficie perche' devono vedersi anche dentro i `Teleport` e nel top
// layer di un `<dialog>`, dove i token del motore (che vivono sul div qui
// sotto) non arrivano. Perche' esistono: `composables/useTalosCalmMotionTokens`.
import { useTalosCalmMotionTokens } from '@/composables/useTalosCalmMotionTokens'
import { useTalosDialogOriginCapture } from '@/composables/useTalosConfirmMotion'
import { useChatController } from '@/stores/chatController'
import { useTalosMobileIntroState } from '@/composables/useTalosMobileIntroState'
import { TALOS_MOBILE_INTRO_KEY } from '@/lib/introInjection'
import {
    resolveTalosBackAction,
    TALOS_FINESTRA_USCITA_MS,
    talosUscitaConConferma,
    talosStationEntryAfter,
    talosStationExit,
    type TalosStationEntry,
} from '@/lib/backNavigation'
import { talosOnNotificationRoute, talosTakeLaunchRoute } from '@/services/doneNotification'
import type { TalosToccoNotifica } from '@/lib/notifications/toccoNotifica'
import { talosOverlayBackActive, handleTalosOverlayBack } from '@/composables/useTalosOverlayBack'
import { setTalosScreenSecure } from '@/services/privacyScreen'
import { talosHarnessUiAvailable } from '@/services/harnessUi'
import { applyTalosFontScale } from '@/lib/talosFontScale'
import { useTalosMobileToasts } from '@/stores/toasts'
import { talosAnswerNpuTerms, talosNpuTermsPromptOpen } from '@/stores/npuTermsPrompt'
import { useTalosPinGate } from '@/composables/useTalosPinGate'
import { useTalosTabletLayout } from '@/composables/useTalosTabletLayout'
import { useTalosSheetNav } from '@/composables/useTalosSheetNav'
import { TALOS_TABLET_CHAT_SIDEBAR_DEFAULT, TALOS_TABLET_CHAT_SIDEBAR_MIN, TALOS_TABLET_SIDEBAR_MAX, clampTalosTabletChatSidebarWidth, clampTalosTabletSidebarWidth, talosTabletLeavesChatsRoute, talosTabletLeavesHarnessListRoute, talosTabletRailVariant, talosTabletSidebarEffectiveWidth, talosTabletStationParent, segnaApertura } from '@/lib/tabletLayout'
import type { LauncherIconController } from '@/services/launcherIcon'
import { talosChiudiCassettoAggiornamento, talosSegnaleAggiornamento } from '@/lib/updates/segnaleAggiornamento'
import { parseTalosSessionLibraryContextPolicy } from '@/lib/chat/libraryPolicy'
import { talosInputDellaScheda } from '@/lib/tools/inputDellaScheda'
import { usePendingCrossChatCount } from '@/components/chat/usePendingCrossChatCount'
const router = useRouter()
const route = useRoute()
const { t } = useTalosI18n()
const preferences = usePreferencesStore()
const themeStore = useThemeStore()
const settingsStore = useSettingsStore()
const chatController = useChatController()
const toastsStore = useTalosMobileToasts()
// Peso d'avvio (giudice 0.1.54): l'icona che segue il tema si carica DOPO le
// impostazioni, in `onMounted`. Prima di `hydrate()` il controllore ignora ogni
// `evaluate()` (il cancello `hydrated`), quindi nessun cambio di tema si perde.
const launcherIcon = shallowRef<LauncherIconController | null>(null)
const disabled = talosDisabledSubsystems()
const uiFallback = disabled.has('ui')
// The animated workspace backdrop is useful on the empty hero, but it is pure
// competition once a real thread is visible: chat scrolling must not share a
// frame budget with a decorative canvas. Keep the empty-chat presentation.
// SFONDO-01 (owner 28/10): lo sfondo si ferma SOLO mentre si scorre, come il desktop; non più dietro i messaggi della Chat.
// La pausa di scorrimento la tiene TalosMobileBackground (chunk a parte, fuori dal tetto dell'avvio).

// The static theme paints immediately. Procedural scenes and renderers are an
// optional post-entry enhancement, kept outside the first-chat bundle.
const TalosMobileBackground = defineAsyncComponent(
    () => import('@/components/talos/workspace/TalosMobileBackground.vue'),
)

// Animated brand intro over the static native splash; dismisses to the chat.
const showBoot = ref(true)
// R2-SF-M2 — shell-level session-action guard (re-entrancy + busy indicator).
const shellActionBusy = ref(false)

// First-run setup — versioned gating (opens after settings hydration, never
// over the boot logo); the chunk loads ONLY when gating opens it. Owner
// 2026-07-27: two steps, replacing the six-slide carousel.
const TalosMobileSetupIntro = defineAsyncComponent(
    () => import('@/components/intro/TalosMobileSetupIntro.vue'),
)
// F2-T6 app lock: armed on cold start when the opt-in flag AND a real PIN
// record exist; the lock screen chunk loads only when the lock is armed.
const TalosMobileLockScreen = defineAsyncComponent(
    () => import('@/components/security/TalosMobileLockScreen.vue'),
)
// Budget: the immersive chrome loads only when the (default-off) toggle is on.
const TalosMobileImmersiveChrome = defineAsyncComponent(
    () => import('@/components/shell/TalosMobileImmersiveChrome.vue'),
)
// F3-T0 entry split: the sidebar chunk loads at the FIRST hamburger tap and the
// tool sheet only when a station opens — neither belongs to the first paint.
const TalosMobileSidebar = defineAsyncComponent(
    () => import('@/components/shell/TalosMobileSidebar.vue'),
)
// Image consent is exceptional, so its dialog belongs outside the first-paint
// chunk just like the other optional shell overlays below.
const TalosMobileImageConsent = defineAsyncComponent(
    () => import('@/components/chat/TalosMobileImageConsent.vue'),
)
const TalosMobileToolSheet = defineAsyncComponent(
    () => import('@/components/shell/TalosMobileToolSheet.vue'),
)
// F6 — tablet split view: persistent chat panel + draggable divider. Both
// chunks load only when the md breakpoint engages (phones never pay).
const TalosTabletSidebar = defineAsyncComponent(
    () => import('@/components/shell/TalosTabletSidebar.vue'),
)
const TalosTabletDivider = defineAsyncComponent(
    () => import('@/components/shell/TalosTabletDivider.vue'),
)
// The controller remains eager so it can observe theme changes. The optional
// preview dialog (and its SVG/UI tree) loads only for a real pending decision.
const TalosLauncherIconDialog = defineAsyncComponent(
    () => import('@/components/talos/settings/TalosLauncherIconDialog.vue'),
)
// Aggiornamento automatico (22/10/2026): il cassetto si carica solo quando sale; qui resta solo il segnale leggero.
const TalosMobileUpdateSheet = defineAsyncComponent(
    () => import('@/components/updates/TalosMobileUpdateSheet.vue'),
)
const sidebarEverOpened = ref(false)
/* U-5: i 14,5 rem del mockup per la sidebar fissa del tablet stanno in `TALOS_TABLET_CHAT_SIDEBAR_DEFAULT` (tabletLayout.ts): dal 12/09 la larghezza si trascina. */
/** Choices that could not be read count as a lock that is on: closed on a doubt, never open. */
const pinGate = useTalosPinGate(() => settingsStore.impostazioniLette?.() === false || settingsStore.state.security.app_lock_enabled)
const { locked, pinState, reading: pinReading } = pinGate
const settingsHydrated = ref(false)
/** Un documento delle scelte illeggibile riparte chiuso, e lo si dice una volta sola: qui o nella barra. */
function avvisaScelteDaRifare(): void {
    void settingsStore.avvisaScelteDaRifare?.(() => {
        toastsStore.push({ message: t('chat.choicesToRedo'), durationMs: 10_000 })
    }).catch(() => undefined)
}
const intro = useTalosMobileIntroState({
    hydrated: () => settingsHydrated.value,
    blocked: () => showBoot.value || locked.value || pinReading.value,
    onboarding: () => settingsStore.state.onboarding,
    setOnboarding: (patch) => settingsStore.setOnboarding(patch),
})
provide(TALOS_MOBILE_INTRO_KEY, intro)

/**
 * Owner 2026-07-27, from Android's own guidance: "Wait for the user to invoke
 * the task or action in your app that requires access to specific private user
 * data." Finishing setup used to fire the microphone prompt, which is a cold
 * ask — the person has not touched the mic and cannot tell why Android is
 * asking, which is exactly how a permission gets denied for good.
 *
 * The first mic tap asks instead. That path already existed for anyone who
 * skipped; now it is the only one.
 */
function onIntroClose(outcome: 'completed' | 'skipped'): void {
    void intro.closeIntro(outcome)
}

// F1-T4 animation mandate: theme-tuned interaction-motion CSS vars from the
// motion-v6 engine, applied at the shell root; components consume the vars.
const reducedMotion = ref(typeof window !== 'undefined'
    && typeof window.matchMedia === 'function'
    && window.matchMedia('(prefers-reduced-motion: reduce)').matches)
useTalosCalmMotionTokens()
useTalosDialogOriginCapture()
const interactionMotionStyle = computed(() => talosInteractionMotionStyleV6({
    themeId: themeStore.state.theme,
    preferences: settingsStore.state.motion_v6,
    reducedMotion: reducedMotion.value,
    paused: false,
}))

// Fixed overlays start after the global sidebar, including Settings details.
const shellStyle = computed(() => ({
    ...interactionMotionStyle.value,
    // U-5: con la sidebar del mockup il binario e' la SUA larghezza (14,5 rem, in
    // rem perche' segue la scala dei caratteri), non quella salvata del pannello F6.
    // 12/09: la sidebar Calm si trascina dal bordo — il binario segue la sua
    // larghezza (232 px = i 14,5 rem del mockup finche' non la si tocca).
    '--talos-tablet-rail': !tabletChatRailVisible.value ? '0px'
        : tabletRailVariant.value === 'chat' ? `${tabletChatSidebarWidth.value}px`
        : `${tabletEffectiveRailWidth.value}px`,
    '--talos-tablet-sidebar-width': `${tabletEffectiveRailWidth.value}px`,
    '--talos-tablet-chat-sidebar-width': `${tabletChatSidebarWidth.value}px`,
}))

// F1-T3 (D5/D6): hamburger sidebar state + the ChatScreen exposed session actions
// (attachment revocation + draft scoping stay orchestrated in one place).
const sidebarOpen = ref(false)

const TalosMobileRiprendi = defineAsyncComponent(() => import('@/components/shell/TalosMobileRiprendi.vue'))
const ingresso = useIngressoRiprendi({
    bloccato: locked,
    introAperta: intro.introOpen,
    uiDiRipiego: uiFallback,
    chat: chatController.chat,
    temporanea: () => activeChatIsIncognito.value,
    inStazione: () => isStation.value,
    allaRadice: () => route.fullPath === '/',
    occupata: () => sessionBusy.value,
    scegliChat: (id) => sidebarSelect(id),
})
const { inRipresa, puoRiprendere, mostraChat, interazioneChat, apriRipresa, nienteDaRiprendere, riprendiChat } = ingresso

async function openGlobalSidebar(): Promise<void> {
    // A modal <dialog> inside Harness lives in the browser top layer: no
    // z-index can place the global drawer above it. Close that transient layer
    // first, then open the one navigation surface that owns the whole app.
    if (activeRoute.value === 'harness-session') {
        const bridge = await import('@/lib/harnessUiBridge')
        bridge.dismissTalosHarnessUiTransientLayers()
    }
    sidebarOpen.value = true
}
// Interface text size: one variable on <html> drives Tailwind UI tokens.
// Message prose has its own root-relative chat_layout.bubble_scale boundary.
watch(() => settingsStore.state.shell.ui_font_scale, (scale) => {
    applyTalosFontScale(scale)
}, { immediate: true })

// Debt S1 / SF-MAJOR: the storage layer failed at boot with the key locked, and
// nothing retried once the PIN opened it — the correct PIN landed on an error
// banner over an empty session list.
async function onUnlocked(): Promise<void> {
    locked.value = false
    try {
        await chatController.chat.retryPersistence()
    } catch {
        // The banner stays; the Doctor already has the reason.
    }
    void toccoNotifica?.then((tocco) => tocco.sbloccata())
    // Il database adesso si legge: i risultati e i piani fermati dal blocco entrano nelle righe.
    void chatController.tasks.list().catch(() => undefined)
}

// Debt S2: FLAG_SECURE — no screenshots, no screen recording, no readable
// recents thumbnail. SF: do NOT fire before hydration; the pre-hydration
// default would CLEAR the flag for the whole boot window, which is exactly the
// window where the restored route is already painted.
watch(() => settingsHydrated.value && settingsStore.state.security.screen_secure, (secure) => {
    if (!settingsHydrated.value) return
    void setTalosScreenSecure(secure === true)
})

// Decisione owner 21/10/2026 («Sempre generiche col blocco»): col PIN di TALOS acceso le notifiche dal computer (R-M5) non dicono né la
// sessione né il dettaglio, anche a schermo sbloccato. Il lavoro della sveglia gira ad app chiusa: il segno sta nel nativo, allineato a
// ogni avvio e a ogni cambio (dopo l'idratazione, come lo schermo sicuro). Import dinamico: il remoto non entra nel grafo d'avvio.
// Revisione R-M5a bis (9): si guarda la COPPIA, così dopo l'idratazione il valore parte sempre (anche «spento», che prima non
// cambiava rispetto al valore di partenza e non partiva mai: un «acceso» rimasto nel nativo non si correggeva più).
watch(() => [settingsHydrated.value, settingsStore.state.security.app_lock_enabled === true] as const, ([idratate, bloccata]) => {
    if (!idratate) return
    void import('@/lib/remoto/pluginRemoto')
        .then(({ pluginRemoto }) => pluginRemoto()?.svegliaRiservata?.({ attiva: bloccata }))
        .catch(() => undefined)
    // Le attività pianificate: all'avvio e a ogni cambio del blocco si mettono d'accordo con ciò che Android ha armato.
    void import('@/services/taskSchedules')
        .then(({ talosWakeTaskSchedules }) => talosWakeTaskSchedules(chatController.tasks.list))
        .catch(() => undefined)
}, { immediate: true })

watch(sidebarOpen, (open) => {
    if (open) sidebarEverOpened.value = true
})
// Owner 2026-07-24: when "launcher icon follows theme" is on, switching preset
// (or enabling the toggle while off-icon) prompts to restart-and-reskin the
// Android home-screen icon (opt-in, native).
// DUE sorgenti, non una che restituisce un array.
//
// Owner 2026-08-03, con uno screenshot: cambiando il layout della Libreria
// compariva «Aggiornare l'icona dell'app?». Due difetti impilati, e nessuno dei
// due nell'icona.
//
// `setShell()` rimpiazza l'INTERO oggetto `state.shell` (`parseShellPreferences`
// costruisce un valore nuovo), quindi scrivere `library_view` invalida la
// dipendenza su `state.shell` anche se `launcher_icon_follows_theme` non si è
// mosso, e il getter rigira. Fin qui sarebbe innocuo — se non che il getter
// restituiva un ARRAY NUOVO a ogni giro, e Vue confronta per identità: un array
// nuovo è sempre «cambiato», quindi nulla filtrava il giro spurio.
//
// Con due getter separati Vue confronta elemento per elemento, e una coppia
// immutata non fa scattare niente.
watch(
    [
        () => themeStore.state.theme,
        () => settingsStore.state.shell.launcher_icon_follows_theme,
    ],
    ([theme, enabled]) => { launcherIcon.value?.evaluate(theme, enabled) },
)
const chatScreen = ref<InstanceType<typeof ChatScreen> | null>(null)
const headerTitle = computed(() => chatController.chat.activeSession.value?.title ?? '')
const sessionBusy = computed(() =>
    Boolean((chatScreen.value as { sessionActionBusy?: boolean } | null)?.sessionActionBusy)
    || shellActionBusy.value)

/**
 * How the station you are looking at was entered, so Back can undo that exact
 * move instead of jumping to a fixed place.
 *
 * Owner 2026-08-03, on the old behaviour: «se la pagina ricerca si apre dalla
 * sidebar, se torno indietro perché mi chiude la sidebar e mi torna alla chat?»
 * Back ran `navigate('chat')` and forced the drawer open whatever had happened
 * before — so a station opened from the Settings Center took the Settings
 * Center with it on the way out.
 *
 * The drawer is state, not a route, which is why history alone cannot answer
 * this: popping back to the chat would lose the menu the person came from.
 */
const stationEntry = shallowRef<TalosStationEntry | null>(null)
let enteringViaSidebar = false
/** The entrance Back is undoing, only while that navigation is under way. */
let leaving: { readonly entry: TalosStationEntry | null } | null = null

function sidebarNavigate(name: TalosMobileRouteName, query: LocationQueryRaw = {}): void {
    enteringViaSidebar = true
    sidebarOpen.value = false
    void navigate(name, query)
}

// R2-7 — the shell drives session actions through the controller's lifecycle
// facade (single orchestration point, no duck-typed casts into ChatScreen).
// Failures surface as toasts — the shell has no dialog to keep them in.
// R2-SF-M2 — the shell lost its busy guard when actions moved to the
// lifecycle facade: rapid double-tap created two empty sessions and the
// buttons showed no spinner. shellActionBusy restores both (re-entrancy
// refusal + the `:creating-session`/`:busy` indicator that feeds it).
function lifecycleAction(label: string, action: () => Promise<void>): void {
    if (shellActionBusy.value) return
    shellActionBusy.value = true
    void action()
        .catch((error: unknown) => {
            const detail = talosTranslatableErrorMessage(error, t)
                ?? (error instanceof Error && error.message ? error.message : String(error))
            toastsStore.push({ message: t('common.actionFailed', { action: label, detail }), durationMs: 6000 })
        })
        .finally(() => { shellActionBusy.value = false })
}

const { sidebarNewChat, sidebarNormalMode, sidebarTemporaryChat, sidebarSelect: selectFromMenu } = useAzioniChatDelMenu({
    controllo: chatController,
    t,
    azione: lifecycleAction,
    chiudiMenu: () => { sidebarOpen.value = false },
    mostraChat,
    inStazione: () => isStation.value,
    vaiAllaChat: () => navigate('chat'),
})

/** The switch reads the other way inside incognito, so the shells need to know. */
const activeChatIsIncognito = computed(
    () => talosIsEphemeralSessionId(chatController.chat.activeSession.value?.id ?? ''),
)

/**
 * Owner 2026-07-31: «la possibilità di aprire una nuova chat in incognito
 * quando sei in una normale, dai puntini in alto a destra, deve sparire. La
 * lasciamo esclusivamente quando si inizia una nuova chat».
 *
 * The same condition the welcome pill already lives under, so the two doors
 * appear and disappear together instead of disagreeing about when they exist.
 */
const activeChatIsEmpty = computed(() => chatController.chat.messages.length === 0)

const { pending: pendingExit, stay, leave, requestExit, sidebarSelect, DialogoUscita } = useUscitaDellaShell({
    chat: chatController.chat, t,
    bloccata: () => locked.value,
    rotta: () => route.fullPath,
    apri: selectFromMenu,
})

function sidebarRename(sessionId: string, title: string): void {
    lifecycleAction(t('chat.renameChat'), () => chatController.sessionLifecycle.renameSession(sessionId, title))
}

/**
 * Delete a chat, and — if the user asked — the files it produced.
 *
 * Owner 2026-07-26: deleting a chat left its documents in the Library with no
 * mention that it would. The files go FIRST: if that half fails the chat is
 * still there and the user can try again, whereas deleting the chat first and
 * then failing leaves orphans nobody can find their way back to.
 */
function sidebarArchive(sessionId: string): void {
    lifecycleAction(t('chats.archive'), async () => {
        await chatController.chat.setSessionArchived(sessionId, true)
        toastsStore.push({
            message: t('chats.archivedToast'),
            durationMs: 8000,
            action: {
                label: t('common.undo'),
                run: () => lifecycleAction(t('chats.unarchive'), () => chatController.chat.setSessionArchived(sessionId, false)),
            },
        })
    })
}

function sidebarDelete(sessionId: string, choice?: { deleteMedia: boolean }): void {
    lifecycleAction(t('chat.deleteChat'), async () => {
        const failed = choice?.deleteMedia ? await chatController.deleteSessionMedia(sessionId) : []
        await chatController.sessionLifecycle.deleteSession(sessionId)
        // Reported only AFTER the chat is actually gone: announcing it earlier
        // put "Chat deleted" on screen next to "Delete chat failed" whenever the
        // second half threw.
        if (failed.length) {
            toastsStore.push({
                message: failed.length === 1
                    ? t('chat.deletedFilesFailedOne')
                    : t('chat.deletedFilesFailedMany', { count: failed.length }),
                durationMs: 6000,
            })
        }
    })
}

const exportSheetOpen = ref(false)

/**
 * The per-chat media gallery (owner, 2026-07-26). Loaded on demand: it is a
 * whole grid with thumbnails, opened occasionally, and the chat's first paint
 * must not carry it.
 *
 * The attached-file ids are fetched when the panel opens rather than kept in
 * sync — the gallery is a snapshot of a chat the user is looking at, and a
 * standing subscription would cost a query on every send for a screen that is
 * usually closed.
 */
const TalosMobileChatMediaPanel = defineAsyncComponent(
    () => import('@/components/chat/TalosMobileChatMediaPanel.vue'),
)
const mediaPanelOpen = ref(false)
const mediaAttachedFileIds = ref<string[]>([])
/** Drops a slow answer that belongs to a chat the user has already left. */
let mediaRequest = 0

const canOpenChatMedia = computed(() => chatController.chat.activeSession.value !== null)
const activeSessionLibraryContextPolicy = computed(() =>
    parseTalosSessionLibraryContextPolicy(
        chatController.chat.activeSession.value?.metadata.library_context_policy,
    ))

/*
 * ⭐⭐ P4-ter passo 2 (02/10/2026) — «Compatta ora» dal menu della chat, al primo tocco (decisione 153). Riuscita = il separatore nella
 * conversazione (nessun avviso in più); altrimenti un avviso che dice il motivo vero.
 */
async function compattaChatAttiva(): Promise<void> {
    const sessionId = chatController.chat.activeSession.value?.id
    if (!sessionId) return
    const esito = await chatController.chat.compattaOra(sessionId)
    if (esito.ok && esito.compattato) return
    const chiave = !esito.ok && esito.motivo === 'occupato'
        ? 'chat.compaction.busy'
        : esito.ok && esito.motivo === 'niente-da-compattare'
            ? 'chat.compaction.nothingToCompact'
            : esito.ok && esito.motivo === 'niente-da-guadagnare'
                ? 'chat.compaction.nothingToGain'
                : 'chat.compaction.failed'
    toastsStore.push({ message: t(chiave), durationMs: 6000 })
}

async function openChatMedia(): Promise<void> {
    const sessionId = chatController.chat.activeSession.value?.id
    if (!sessionId) return
    // SF-MAJOR: these used to survive the close, so opening the gallery on chat
    // B rendered chat A's documents — captioned "in B", labelled "From your
    // Library" — for as long as the SQLite query took. They are this chat's
    // answer or nothing.
    mediaAttachedFileIds.value = []
    const request = mediaRequest += 1
    mediaPanelOpen.value = true
    // Best effort: a gallery that opens empty because one query failed is worse
    // than one that shows the files it can name from metadata alone.
    const attached = await chatController.listChatMediaFileIds(sessionId).catch(() => [])
    if (request !== mediaRequest) return
    if (chatController.chat.activeSession.value?.id !== sessionId) return
    mediaAttachedFileIds.value = attached
    await chatController.attachments.refreshVault().catch(() => {})
}

// The chat can be deleted, or the user can start a new one, while the gallery
// is open — it would keep showing a chat that no longer exists.
watch(() => chatController.chat.activeSession.value?.id, () => { mediaPanelOpen.value = false })
// The write-consent sheet: loaded only when a tool actually asks.
/**
 * ⛔ Il piano ha la PRECEDENZA sulla scheda del singolo tool.
 *
 * Se comparissero insieme, la persona vedrebbe una conferma in piu' invece di
 * quattro in meno — e il guadagno del piano si annullerebbe esattamente nel
 * momento in cui doveva vedersi. Vedi il `v-if` piu' sotto.
 */
const TalosMobilePlanSheet = defineAsyncComponent(
    () => import('@/components/chat/TalosMobilePlanSheet.vue'),
)
const TalosMobileToolConsentSheet = defineAsyncComponent(
    () => import('@/components/chat/TalosMobileToolConsentSheet.vue'),
)
const TalosMobileToolAuthorizationRecoveryCard = defineAsyncComponent(
    () => import('@/components/chat/TalosMobileToolAuthorizationRecoveryCard.vue'),
)
// ⛔ 01/10/2026 (owner D7): niente modale per provare i motori, la prova parte da sola in `chatController.selectModel`.
// ⛔ PKLA Qualcomm 2.1 b (owner, 01/10/2026): le condizioni NPU, proposte UNA
// volta alla scelta di un modello locale (`lib/models/npuTermsPrompt.ts`).
const TalosNpuTermsSheet = defineAsyncComponent(
    () => import('@/components/talos/models/TalosNpuTermsSheet.vue'),
)
const { pendingToolAuthorizations } = chatController
watch(() => pendingToolAuthorizations.value.length > 0, (attesa) => { if (attesa) void import('@/services/permessiInNotificaTelefono').then((m) => m.avviaTalosPermessiInNotifica(chatController)).catch(() => {}) }, { immediate: true })
const activeToolAuthorization = computed(() =>
    pendingToolAuthorizations.value[0] ?? null)
const pendingCrossChatCount = usePendingCrossChatCount(pendingToolAuthorizations)
const activeToolAuthorizationRecovery = computed(() =>
    chatController.toolAuthorizationRecoveries.value[0] ?? null)
const toolAuthorizationReviewCount = computed(() =>
    pendingToolAuthorizations.value.length
    + chatController.toolAuthorizationRecoveries.value.length)

/**
 * Una carta aspetta la persona: permesso di uno strumento (anche a turno finito, come lo conta `editUserMessage`), il piano, il
 * consenso a un'immagine. Il cassetto degli aggiornamenti non le sale sopra (owner 02/12/2026, v3053).
 */
const cartaAperta = computed(() =>
    toolAuthorizationReviewCount.value > 0
    || chatController.planRequest.value !== null
    || (chatController.imageConsentRequest?.value ?? null) !== null)

/**
 * ⛔⭐⭐ QUALE delle superfici è davvero a schermo — non «quale sarebbe la sua
 * volta» in una catena di `v-else-if`.
 *
 * Il pulsante «Controlla azioni» è l'unica via verso un permesso in sospeso, e
 * stava in coda a quella catena: bastava un foglio del piano rimasto aperto
 * perché sparisse. Riscrivere la sua condizione a mano avrebbe ripetuto lo
 * stesso errore al contrario — nascondendolo proprio quando il piano copre la
 * scheda di consenso, cioè nel caso da salvare.
 *
 * ⇒ La catena e il pulsante leggono le STESSE tre bandiere. Se una superficie
 * mostra la richiesta, il pulsante tace; altrimenti c'è. Non esiste un terzo
 * caso, e non c'è modo di scriverne uno per sbaglio.
 */
const recoveryCardShown = computed(() =>
    activeToolAuthorizationRecovery.value !== null
    && chatController.toolAuthorizationPromptVisible.value)
const planSheetShown = computed(() =>
    !recoveryCardShown.value && chatController.planRequest.value !== null)
const consentSheetShown = computed(() =>
    !recoveryCardShown.value
    && !planSheetShown.value
    && activeToolAuthorization.value !== null
    && chatController.toolAuthorizationPromptVisible.value)
/**
 * ⛔ A3-OSS-2 (Pad, 01/10/2026): fisso in basso a destra, il pulsante copriva «Interrompi risposta». Owner 01/10:
 * «pillola accanto alla pill selettore modello» ⇒ sulla chat il richiamo lo disegna il compositore. Il foglio del
 * piano però copre il compositore: lì resta il pulsante fisso in alto (vedi la condizione sopra).
 */
const reviewInComposer = computed(() =>
    activeRoute.value === 'chat' && !planSheetShown.value)
const toolAuthorizationRecoveryBusy = ref<string | null>(null)

async function retryToolAuthorizationRecovery(checkpointId: string): Promise<void> {
    if (toolAuthorizationRecoveryBusy.value !== null) return
    toolAuthorizationRecoveryBusy.value = checkpointId
    try {
        await chatController.retryToolAuthorization(checkpointId)
    } catch (error) {
        const detail = talosTranslatableErrorMessage(error, t)
            ?? (error instanceof Error && error.message ? error.message : String(error))
        toastsStore.push({
            message: t('common.actionFailed', {
                action: t('chat.authorizationRecoveryRetry'),
                detail,
            }),
            durationMs: 6000,
        })
    } finally {
        toolAuthorizationRecoveryBusy.value = null
    }
}

async function cancelToolAuthorizationRecovery(checkpointId: string): Promise<void> {
    if (toolAuthorizationRecoveryBusy.value !== null) return
    toolAuthorizationRecoveryBusy.value = checkpointId
    try {
        await chatController.cancelToolAuthorization(checkpointId)
    } catch (error) {
        const detail = talosTranslatableErrorMessage(error, t)
            ?? (error instanceof Error && error.message ? error.message : String(error))
        toastsStore.push({
            message: t('common.actionFailed', {
                action: t('chat.authorizationRecoveryCancel'),
                detail,
            }),
            durationMs: 6000,
        })
    } finally {
        toolAuthorizationRecoveryBusy.value = null
    }
}
const TalosMobileSessionExportSheet = defineAsyncComponent(
    () => import('@/components/chat/TalosMobileSessionExportSheet.vue'),
)

// F6 — tablet split view state. The persisted setting IS the width; a local
// override carries the live drag only, so hydration timing can never desync
// the panel from the stored value. The settings write happens once per
// gesture at `commit`.
const tabletLayout = useTalosTabletLayout()
const sheetNav = useTalosSheetNav()
const tabletDragWidth = ref<number | null>(null)
const tabletSidebarWidth = computed(() => tabletDragWidth.value
    ?? clampTalosTabletSidebarWidth(settingsStore.state.shell.tablet_sidebar_width))
function onTabletResize(width: number): void {
    tabletDragWidth.value = width
}
/* La sidebar Calm (variante chat): stessa disciplina del pannello F6, preferenza sua. */
const tabletChatDragWidth = ref<number | null>(null)
const tabletChatSidebarWidth = computed(() => tabletChatDragWidth.value
    ?? clampTalosTabletChatSidebarWidth(settingsStore.state.shell.tablet_chat_sidebar_width))
function onTabletChatResize(width: number): void {
    tabletChatDragWidth.value = width
}
function commitTabletChatWidth(): void {
    const width = tabletChatSidebarWidth.value
    void settingsStore.setShell({ tablet_chat_sidebar_width: width })
        .catch(() => undefined)
        .finally(() => {
            if (tabletChatDragWidth.value === width) tabletChatDragWidth.value = null
        })
}
function commitTabletWidth(): void {
    const width = tabletSidebarWidth.value
    void settingsStore.setShell({ tablet_sidebar_width: width })
        .catch(() => undefined)
        .finally(() => {
            // SF6-F5: never wipe a SECOND drag that started while this
            // persist was in flight — clear only our own override.
            if (tabletDragWidth.value === width) tabletDragWidth.value = null
        })
}
// SF6-F9: leaving the tablet layout mid-drag would otherwise leak the
// in-flight override into the next engage.
watch(() => tabletLayout.isTablet.value, (isTablet) => {
    if (!isTablet) {
        tabletDragWidth.value = null
        tabletChatDragWidth.value = null
    }
})

// Picking / creating a chat in the panel while a station sheet is open must
// land in the chat — same rule as sidebarNewChat.
function onTabletActivated(): void {
    if (isStation.value) void navigate('chat')
}
// U-5: dalla sidebar fissa, scegliere o creare una chat mentre una stazione e'
// aperta sopra deve riportare alla chat — la stessa regola del pannello F6.
function tabletSelect(sessionId: string): void {
    // Il ritorno alla chat vive dentro sidebarSelect: qui sarebbe un doppione,
    // ed e' proprio la duplicazione che aveva lasciato il telefono scoperto.
    sidebarSelect(sessionId)
}
function tabletNewChat(): void {
    // ⛔ N13-RECENTI-01 (Pad, 12/10/2026): niente `onTabletActivated()` qui. Portava in chat PRIMA che la sessione
    // nuova esistesse, e dalle Impostazioni si atterrava nella chat vecchia (il messaggio finiva lì, «Recenti» non
    // cambiava). Il ritorno alla chat lo fa già `sidebarNewChat`, DOPO `newSession` — come per `tabletSelect`.
    sidebarNewChat()
}

// F2-T3.6 immersive chrome: 3-dot options act on the ACTIVE session.
const immersiveHeader = computed(() => settingsStore.state.shell.immersive_header)
/**
 * «‹ Indietro» del tablet (Fase 5 Calm, 12/09): se la persona e' arrivata qui
 * da un'altra pagina (l'elenco «Chat», una nota…) si torna li'; altrimenti la
 * conversazione lascia il posto alla home vuota, che nel mockup e' la pagina
 * «dietro» a ogni chat. `history.state.back` lo scrive vue-router.
 */
function immersiveBack(): void {
    const stato = window.history.state as { back?: string | null } | null
    if (stato?.back) router.back()
    else requestExit({ kind: 'new' }, sidebarNewChat)
}
function immersiveRename(title: string): void {
    const id = chatController.chat.activeSession.value?.id
    if (id) sidebarRename(id, title)
}
function immersiveDelete(choice: { deleteMedia: boolean }): void {
    const id = chatController.chat.activeSession.value?.id
    if (id) sidebarDelete(id, choice)
}

/** The delete confirmation's file count, for whichever chat is being deleted. */
function cleanupPlanFor(sessionId: string): TalosSessionCleanupPlan {
    return chatController.planSessionCleanup(sessionId)
}

const activeCleanupPlan = computed<TalosSessionCleanupPlan>(() => {
    const id = chatController.chat.activeSession.value?.id
    return id ? cleanupPlanFor(id) : { documents: [], sources: [] }
})

let lifecycle: NativeLifecycleController | null = null
let resumeRelock: TalosResumeRelockController | null = null
let stopNotificationRoutes: (() => void) | null = null
let stopRememberRoute: (() => void) | null = null

const activeRoute = computed<TalosMobileRouteName>(() => {
    const match = TALOS_MOBILE_ROUTES.find((entry) => entry.name === route.name)
    return match ? match.name : 'chat'
})

/**
 * Model Lab is a short hierarchy rather than four unrelated sheets.
 *
 * The depth is also the motion direction: entering one of the three dedicated
 * pages moves forward, returning to the Lab moves back, and opening one model
 * repository moves forward once more. Provider wire names never leak into this
 * navigation boundary.
 */
const MODEL_LAB_ROUTE_DEPTH = {
    'settings-models': 0,
    'settings-models-providers': 1,
    'settings-models-catalog': 1,
    'settings-models-local': 1,
    'settings-models-local-repo': 2,
} satisfies Partial<Record<TalosMobileRouteName, number>>
const modelLabTransitionDirection = ref<'forward' | 'back'>('forward')
const modelLabTransitionActiveClass = 'transition-[transform,opacity] duration-[var(--talos-motion-duration-tab-change)] ease-[var(--talos-motion-ease-tab-change)] motion-reduce:transition-none'
const modelLabTransitionEnterFromClass = computed(() => [
    'opacity-[var(--talos-motion-tab-change-opacity)]',
    modelLabTransitionDirection.value === 'forward'
        ? 'translate-x-[var(--talos-motion-tab-change-x)]'
        : '-translate-x-[var(--talos-motion-tab-change-x)]',
    'motion-reduce:opacity-100 motion-reduce:transform-none',
].join(' '))
const modelLabTransitionLeaveToClass = computed(() => [
    'opacity-[var(--talos-motion-tab-change-opacity)]',
    modelLabTransitionDirection.value === 'forward'
        ? '-translate-x-[var(--talos-motion-tab-change-x)]'
        : 'translate-x-[var(--talos-motion-tab-change-x)]',
    'motion-reduce:opacity-100 motion-reduce:transform-none',
].join(' '))

function isModelLabRouteName(name: unknown): name is keyof typeof MODEL_LAB_ROUTE_DEPTH {
    return typeof name === 'string' && Object.prototype.hasOwnProperty.call(MODEL_LAB_ROUTE_DEPTH, name)
}

function focusModelLabRoute(element: Element): void {
    if (element instanceof HTMLElement) element.focus({ preventScroll: true })
}

// Chat is the persistent base; every other tab presents its screen in a sheet
// over it — the mobile mirror of the desktop windowed workspace.
const isStation = computed(() => activeRoute.value !== 'chat')
const stationLocksBodyScroll = computed(() => activeRoute.value === 'harness-session')
/** Recorded when the STATION changes, never when you move within one (`talosStationEntryAfter`). */
watch([activeRoute, () => route.params] as const, ([to], [from, fromParams]) => {
    if (isModelLabRouteName(to) && isModelLabRouteName(from)) {
        modelLabTransitionDirection.value = MODEL_LAB_ROUTE_DEPTH[to] >= MODEL_LAB_ROUTE_DEPTH[from]
            ? 'forward'
            : 'back'
    }
    stationEntry.value = talosStationEntryAfter(stationEntry.value, {
        to,
        from,
        fromParams,
        viaSidebar: enteringViaSidebar,
        undoing: leaving?.entry,
    })
    enteringViaSidebar = false
})

/**
 * Where a tapped notification lands.
 *
 * The address travels on the notification itself: the thing that finished knows which page it belongs to. The sidebar closes
 * on the way, or the notification would land behind the main menu. PIN, chats still loading and the temporary chat's
 * question are decided in `toccoNotifica.ts`, loaded on the first tap (riga 343).
 */
let toccoNotifica: Promise<TalosToccoNotifica> | undefined
async function followNotificationRoute(target: string): Promise<void> {
    toccoNotifica ??= import('@/lib/notifications/toccoNotifica').then(({ talosToccoDellaApp }) => talosToccoDellaApp(chatController, requestExit, t, router,
        () => locked.value,
        () => { ingresso.seguiNotifica(); sidebarOpen.value = false }))
    await toccoNotifica.then((tocco) => tocco.segui(target)).catch(() => { toccoNotifica = undefined; ingresso.seguiNotifica() })
}

/** Back at a station top: undo the move that brought you here. */
function leaveStation(): void {
    const exit = talosStationExit(stationEntry.value)
    const mine = leaving = { entry: stationEntry.value }
    // Refused or failed, the mark goes out all the same; a second press owns its own mark.
    const done = (): void => { if (leaving === mine) leaving = null }
    navigate(exit.route as TalosMobileRouteName, {}, exit.params).then(done, done)
    // «Back torna al menu principale» (owner 2026-07-24) vale dove il menu e' un cassetto. Sul tablet, dopo U-5 (12/09/2026),
    // il menu e' la sidebar FISSA: riaprirgli sopra il cassetto era un secondo menu identico (visto sul Pad il 12/09).
    // La barra si guarda dove si ARRIVA: qui la rotta e' ancora quella da cui si
    // esce, e nelle Impostazioni la barra non c'e' (0.1.54, visto sul Pad).
    sidebarOpen.value = exit.sidebar && !tabletChatRailVisibleOn(exit.route)
}
/**
 * A page INSIDE a station, which System Back must leave one level at a time.
 *
 * `isStation` says "not the chat" and is true just as much for a claim as for
 * the research list, which is why Back used to throw a person all the way out
 * to the chat with the main menu open (reported on the phone, reproduced on the
 * tablet 2026-08-03). The route table now declares each nested page's parent;
 * this reads it rather than pattern-matching on names.
 */
const stationParent = computed(() => talosTabletStationParent(tabletLayout.isTablet.value, talosMobileParentRoute(
    activeRoute.value,
    route.params as Record<string, unknown>,
)))
/**
 * Il gradino sopra, per il pulsante in alto a sinistra.
 *
 * Owner 2026-08-04, provato sul telefono: «il pulsante indietro in alto a
 * sinistra fa chiudere tutto». La gesture di sistema risaliva la catena — usa
 * `stationParent` poche righe piu' sotto — e quel bottone no: due comandi per
 * lo stesso gesto, con due destinazioni diverse.
 *
 * Ora leggono la STESSA cosa. Se domani la catena cambia, cambia per entrambi.
 */
function goToStationParent(): void {
    const parent = stationParent.value
    if (parent) void router.push(parent)
}

/** Il nome del posto dove si torna, perche' il pulsante possa dirlo. */
const stationParentTitle = computed(() => {
    const parent = stationParent.value
    if (!parent) return undefined
    const key = SHEET_TITLE_KEY[parent.name as TalosMobileRouteName]
    return key ? t(key) : undefined
})

// ⛔ Owner 13/10/2026, dal Pad: «un po' bruttina la doppia sidebar quando sei in impostazioni» → scelta «Sparisce».
// Le Impostazioni hanno già il loro elenco di categorie dentro lo spazio di lavoro: lì la barra dell'app si toglie, e si
// torna all'app dal pulsante «indietro» del foglio (`root-back`, che esiste proprio per quando la barra non c'è).
function tabletChatRailVisibleOn(name: string): boolean {
    return tabletLayout.isTablet.value && talosMobileStationOf(name) !== 'settings'
}
const tabletChatRailVisible = computed(() => tabletChatRailVisibleOn(activeRoute.value))

// F6 sidebar refactor (24/8): quale contenuto mostra il rail persistente.
// Ferma alla stessa domanda già risposta sopra (talosMobileStationOf), non
// una seconda lettura di rotta — solo Harness sostituisce la chat; ogni
// altra stazione (Memoria, Note, ecc.) resta un foglio SOPRA il rail chat,
// invariato.
//
// ⛔⛔⛔ 3/9 — owner, urgente: questo leggeva SOLO il nome della rotta, mai
// se Codice fosse disponibile su QUESTA build — su un APK di release
// (dove talosHarnessUiAvailable() torna sempre false, il plugin nativo non
// compila) la barra tablet mostrava comunque tutta la chrome "harness"
// (titolo, elenco sessioni) se la rotta corrente era /harness/*, mentre il
// contenuto diceva onestamente "not available": l'app "diceva di avere
// Codice" da un pannello e lo negava dall'altro. Il guard nuovo in
// router/index.ts impedisce ormai di ARRIVARE su quella rotta senza
// disponibilità; questo controllo resta come seconda rete, non l'unica.
const tabletRailVariant = computed<'chat' | 'harness'>(() => talosTabletRailVariant({
    stazione: talosMobileStationOf(activeRoute.value),
    rotta: activeRoute.value,
    codiceVecchio: talosHarnessUiAvailable(),
}))
const tabletHarnessRailCollapsed = computed(() => (
    tabletRailVariant.value === 'harness'
    && settingsStore.state.shell.tablet_harness_sidebar_collapsed
))
const tabletEffectiveRailWidth = computed(() => talosTabletSidebarEffectiveWidth(
    tabletSidebarWidth.value,
    tabletRailVariant.value,
    tabletHarnessRailCollapsed.value,
))
function toggleTabletHarnessRail(): void {
    void settingsStore.setShell({
        tablet_harness_sidebar_collapsed: !settingsStore.state.shell.tablet_harness_sidebar_collapsed,
    }).catch(() => undefined)
}

const SHEET_TITLE_KEY: Record<TalosMobileRouteName, string> = {
    'settings-privilege': 'privilege.pageTitle',
    chat: 'navigation.chat',
    chats: 'navigation.chats',
    memory: 'navigation.memory',
    tasks: 'navigation.tasks',
    notes: 'navigation.notes',
    /*
     * Le pagine di dettaglio tengono il nome della STAZIONE nell'intestazione.
     *
     * La stessa scelta gia' fatta per le pagine interne della Ricerca: ogni
     * pagina si intitola da se' col titolo della cosa che mostra, e ripetere
     * quel titolo anche nella cornice spenderebbe l'unica riga che c'e' su un
     * telefono per dire due volte la stessa parola.
     */
    'memory-item': 'navigation.memory',
    'task-item': 'navigation.tasks',
    'note-item': 'navigation.notes',
    doctor: 'navigation.doctor',
    // R-M3 (owner 20/10/2026): la sezione «Computer» e il dettaglio di un computer tengono il nome della sezione.
    computer: 'navigation.computer',
    'computer-item': 'navigation.computer',
    // D-MOCK-4: una sessione del PC sta nel Codice, come quella del dispositivo
    'computer-codice': 'harness.r4Title',
    research: 'stations.deepResearchTitle',
    // The inner research surfaces keep the station's name in the sheet header:
    // each page titles itself, and repeating that title twice on a phone spends
    // the one line of chrome there is on saying the same thing.
    'research-new': 'research.newTitle',
    // Le pagine di creazione dicono cosa STANNO creando, e non il nome della
    // stazione: qui la cornice è l'unica cosa che distingue «una nota nuova»
    // dall'elenco delle note che sta dietro.
    'note-new': 'notes.add',
    // U-11: stesso modulo, altro verbo — la cornice è l'unica cosa che dice
    // se si sta scrivendo una nota nuova o correggendo quella di dietro.
    'note-edit': 'notes.editTitle',
    'memory-new': 'memory.newMemory',
    // U-19: stesso modulo, altro verbo — la cornice è l'unica cosa che dice se
    // si sta scrivendo una memoria nuova o correggendo quella di dietro.
    'memory-edit': 'memory.editTitle',
    'task-new': 'tasks.add',
    // U-13: stesso modulo, altro verbo — la cornice è l'unica cosa che dice se
    // si sta scrivendo un'attività nuova o correggendo quella di dietro.
    'task-edit': 'tasks.editTitle',
    'research-report': 'stations.deepResearchTitle',
    // These two DO name themselves: on the device the sheet header wins over
    // the screen's own title, so leaving the station's name there made a claim
    // page and a source page indistinguishable from the list behind them.
    'research-claim': 'research.claimTitle',
    'research-source': 'research.sourceTitle',
    context: 'navigation.library',
    // Harness UI (24/8): the "detail" is a trampoline, not a page anyone
    // reads a distinct title on — reuse the same key as the list, like
    // memory/memory-item, tasks/task-item, notes/note-item do.
    harness: 'navigation.harness',
    'harness-session': 'navigation.harness',
    'codice-r4': 'harness.r4Title',
    toolforge: 'navigation.toolForge',
    settings: 'stations.settingsCenterTitle',
    'settings-models': 'models.labTitle',
    'settings-models-providers': 'models.providerAccessTitle',
    'settings-models-catalog': 'models.catalogTitle',
    'settings-models-local': 'models.localTitle',
    'settings-models-local-repo': 'models.localTitle',
}
const sheetTitle = computed(() => t(SHEET_TITLE_KEY[activeRoute.value]))
// U-7: l'icona della stazione accanto al titolo, come `.top-title` del mockup
// (stessa icona della voce in sidebar). Le stazioni si riconoscono dal loro id.
const SHEET_ICON: Record<string, Component> = {
    chat: MessageSquareText, tasks: CheckSquare, memory: BookMarked, notes: StickyNote, context_vault: BookOpen,
    research: FlaskConical, settings: Settings, doctor: Stethoscope, harness: Code2,
}
const sheetIcon = computed<Component | null>(() => {
    const stazione = talosMobileStationOf(activeRoute.value)
    return stazione ? (SHEET_ICON[stazione] ?? null) : null
})

// Il ripiego conosce solo il nome della rotta. Un segmento facoltativo come
// :id? in Codice R4 è ammesso, un :pcId obbligatorio richiede il suo elenco.
const navItems = computed(() => TALOS_MOBILE_ROUTES
    .filter(({ path }) => path.split('/').every((part) => !part.startsWith(':') || part.endsWith('?')))
    .map((entry) => ({
        name: entry.name,
        label: t(SHEET_TITLE_KEY[entry.name]),
    })))

function pathFor(name: TalosMobileRouteName): string {
    return TALOS_MOBILE_ROUTES.find((entry) => entry.name === name)?.path ?? '/'
}
/**
 * ⛔⛔ LISTA-DOPPIA-01 — la stessa lista, due volte, affiancata.
 *
 * FOTOGRAFATO dall'owner il 2026-08-20: barra laterale con l'elenco delle
 * chat a sinistra, e a destra — dove va la conversazione — lo stesso elenco,
 * con la sua intestazione e la sua freccia indietro.
 *
 * ⛔ Una guardia esisteva già, ma solo per il ripristino ad avvio freddo.
 * Ci si arriva anche a caldo, e per due strade che capitano davvero: dal
 * telefono si tocca «Tutte le chat» e poi si ruota, oppure si allarga la
 * finestra in affiancata. Per questo la sorveglianza è su ENTRAMBI —
 * il formato e la rotta — e non su uno dei due: cambiarne uno solo basta a
 * produrre il difetto.
 *
 * `replace` e non `push`: non è una pagina che la persona ha chiesto, è una
 * pagina che sul tablet non esiste. Lasciarla nella storia vorrebbe dire che
 * il tasto indietro ci riporta dentro.
 */
watch(
    () => [tabletLayout.isTablet.value, activeRoute.value] as const,
    ([isTablet, rotta]) => {
        if (talosTabletLeavesChatsRoute(isTablet, rotta)) void router.replace(pathFor('chat'))
        // Stessa domanda, per Harness: la barra laterale ora mostra il suo
        // elenco (vedi tabletRailVariant) quando la stazione è Harness, quindi
        // la rotta-elenco nuda nel riquadro principale la duplicherebbe.
        // ⛔ E3 (F2/F3, 29/10 notte): il segno dell'apertura si mette in questo stesso giro (`tabletLayout.ts`, sincrono); un rifiuto si
        // dice nella console e la pagina offre «Riprova», mai un rifiuto lasciato scappare.
        else if (talosTabletLeavesHarnessListRoute(isTablet, rotta)) {
            void segnaApertura(() => openDefaultHarnessSession().catch((e: unknown) => { console.warn('[TALOS] Codice sul tablet', e); throw e }))
        }
    },
    { immediate: true },
)

/**
 * 28/8 — le sessioni Codice sono vere ora: niente più un id demo fisso
 * (`HARNESS_DEFAULT_SESSION_ID`, ritirato insieme all'array che descriveva).
 * Il riquadro principale del tablet apre l'ultima sessione APERTA, sul suo
 * posto (riga 22), altrimenti la più di recente aggiornata, altrimenti la
 * pagina di bozza ('new') — mai un id inventato che potrebbe non esistere:
 * una sessione ricordata che non c'è più si lascia da sola, in sottofondo.
 *
 * ⛔ `import()` dinamico e non statico in cima al file: la stessa trappola
 * già misurata qui sopra per `HARNESS_DEFAULT_SESSION_ID` (peso eager
 * trascinato dentro App.vue) — `codiceSessions.ts` importa il repository di
 * produzione, e questa funzione gira SOLO dentro un `watch`, mai
 * all'avvio: nessun motivo per pagarla nel chunk iniziale.
 */
async function openDefaultHarnessSession(telefono = false): Promise<void> {
    // ⛔ Riga 22 (241, COD-257b: lo stesso lavoro qui sforava il tetto di 236 byte): r4, ultima aperta e PC stanno nel modulo a richiesta
    const { apriCodicePredefinitoR4 } = await import('@/lib/harness/r4/apriCodicePredefinitoR4')
    await apriCodicePredefinitoR4({ router, toasts: toastsStore, t, telefono })
}

async function navigate(
    name: TalosMobileRouteName,
    query: LocationQueryRaw = {},
    params: Readonly<Record<string, string | string[]>> = {},
): Promise<void> {
    await router.push({ name, params, query })
    await preferences.setLastRoute(name)
}

/**
 * ⛔ Il guardiano delle capacità: si stacca quando l'app se ne va.
 *
 * Owner 2026-08-07: «ogni volta che i permessi si spengono per colpa dell'OS
 * dobbiamo segnalarlo in maniera efficace». Shizuku muore a ogni riavvio del
 * telefono, quindi non è un caso limite: è la normalità di ogni mattina.
 */
let staccaGuardiano: (() => void) | null = null
let staccaAggiornamenti: (() => void) | null = null

onMounted(async () => {
    /*
     * Importato in modo DINAMICO come gli altri: il grafo d'avvio ha meno di
     * 4 KB di margine, e questo file l'ha già sfondato una volta.
     */
    void import('@/services/capabilityWatchService')
        .then((modulo) => { staccaGuardiano = modulo.talosStartCapabilityWatch() })
        .catch(() => { /* un guardiano che non parte non deve fermare l'app */ })

    /*
     * Aggiornamento automatico (owner 22/10/2026): DINAMICO come il guardiano, per lo stesso margine del grafo d'avvio. Il cassetto
     * sale da solo su qualunque schermata (variante B, owner 02/12/2026), a turno finito e senza carte aperte (`avvioAggiornamenti.ts`).
     */
    void import('@/lib/updates/avvioAggiornamenti')
        .then((modulo) => modulo.talosAvviaCablaggioAggiornamenti({
            chatAlLavoro: () => chatController.chat.state.sending,
            cartaAperta: () => cartaAperta.value,
        }))
        .then((stacca) => { staccaAggiornamenti = stacca })
        .catch(() => { /* senza aggiornamento automatico l'app funziona lo stesso */ })

    /*
     * N15 — un accesso a ChatGPT rimasto a metà (Android ha ricreato l'app con la scheda davanti) si riprende QUI, non solo
     * dal riquadro di OpenAI. Il segno è una voce senza segreti; senza segno non si carica niente (`chatgptRipresa.ts`).
     */
    try {
        if (localStorage.getItem('talos.chatgpt.accesso-aperto.v1') !== null) {
            void import('@/services/chatgptAccesso').then((modulo) => modulo.talosRiprendiAccessoChatgptRimasto(
                async () => { await chatController.refreshSecrets(); await chatController.refreshProvider('chatgpt') },
                (messaggio) => toastsStore.push({ message: messaggio, durationMs: 6000 }),
            )).catch(() => { /* resta la ripresa dal riquadro di OpenAI */ })
        }
    } catch { /* preferenze illeggibili: resta la ripresa dal riquadro di OpenAI */ }

    /**
     * Il centro notifiche prende le sue due superfici.
     *
     * Owner 2026-08-06: «ogni funzione, tool, download, installazione deve avere
     * notifica toast E Android». Il registro sa gia' DOVE va ogni evento; qui gli
     * si dice soltanto come si fa un toast e come si posta su Android.
     *
     * Importati in modo DINAMICO, e non e' pignoleria: importarli in testa li
     * tirerebbe nel grafo d'avvio, che ha meno di 4 KB di margine — e importare
     * i trasferimenti dentro questo stesso file lo ha gia' sfondato una volta,
     * di 1.379 byte. La visibilita' si aggancia qui perche' cambia dove va un
     * evento: a schermo spento un toast non lo vede nessuno.
     */
    void (async () => {
        const [centro, ponte] = await Promise.all([
            import('@/stores/notificationCentre'),
            import('@/services/notificationBridge'),
        ])
        const { talosTestoDelToast } = await import('@/lib/notifications/notificationCentre')
        centro.talosOnNotificationToast((evento) => {
            toastsStore.push({
                message: talosTestoDelToast(evento),
                // Chi chiede una decisione resta piu' a lungo: e' l'unico che
                // costa qualcosa se sfugge.
                durationMs: evento.weight === 'demanding' ? 8_000 : 4_000,
            })
        })
        centro.talosOnNotificationAndroid((evento) => {
            void ponte.talosPostSystemNotification(evento)
        })
        centro.talosOnNotificationCancel((chiave) => {
            void ponte.talosCancelSystemNotification(chiave)
        })
        const aggiornaVisibilita = () => {
            centro.talosSetAppVisible(document.visibilityState === 'visible')
        }
        aggiornaVisibilita()
        document.addEventListener('visibilitychange', aggiornaVisibilita)
    })()

    // A failure here must not skip the reading of the PIN below.
    await preferences.hydrate().catch(() => undefined)
    // Identity must hydrate before the unified setup opens, otherwise a
    // returning user can briefly see an empty name and duplicate work.
    // Peso d'avvio (giudice 0.1.54): il profilo locale (nome e iniziale) si
    // carica qui, prima del setup unificato come prima; un file che non si apre
    // vale come una lettura fallita.
    await import('@/stores/account')
        .then(({ useTalosAccountStore }) => useTalosAccountStore().hydrate())
        .catch(() => undefined)
    // Intro gating waits for the REAL persisted onboarding state — a failed
    // read keeps the modal closed (fail-closed, no flash).
    try {
        await settingsStore.hydrate().finally(avvisaScelteDaRifare)
        settingsHydrated.value = true
    } catch {
        settingsHydrated.value = false
    }
    // Reconcile which launcher-icon alias is currently applied (native + mirror).
    void import('@/services/launcherIcon')
        .then(async ({ useLauncherIconController }) => {
            const controller = useLauncherIconController()
            await controller.hydrate()
            launcherIcon.value = controller
        })
        .catch(() => undefined)
    // Debt S1 / SF-CRITICAL: the KEY decides, not the preference flag. If the
    // key is wrapped and the flag never made it to disk, deriving the lock from
    // the flag alone left the user with intact data, a valid PIN, and no
    // surface anywhere in the app that would accept it. The rules, and what an
    // unreadable keystore means, are in `talosAppLockPinState`.
    await pinGate.close()
    // SF6-F13: a phone-persisted 'chats' route is redundant on tablet — the
    // embedded panel IS the chats list; restoring it would open the station
    // sheet right next to the identical panel.
    // Router installation and App mount intentionally run without blocking the
    // first paint. Synchronize only this restoration decision so a lazy initial
    // deep link is no longer mistaken for the temporary START_LOCATION/chat.
    await router.isReady()
    // ⭐ Punto 2 (01/10/2026), owner: «Alla prima partenza» — i programmi della GPU si compilano in sottofondo (~16 s
    // nell’app di release sul Pad, 41-69 s nella build di sviluppo debuggable) prima della prima chat; il motore decide se serve davvero.
    void import('@/services/localEngine').then((motore) => motore.talosPrepareGpuInBackground()).catch(() => undefined)
    const lastRoute = preferences.state.last_route
    // A remembered station is a convenience only for the neutral launcher
    // address. A copied/deep-linked URL is an explicit user request and must
    // survive cold boot and reload, including Model Lab child pages.
    // 12/09 (B09): la pagina «Chat» vale anche su tablet — la barra laterale
    // Calm mostra sei recenti, non l'elenco intero; si ripristina come le altre.
    if (activeRoute.value === 'chat' && lastRoute) {
        await router.replace(pathFor(lastRoute))
        // ⛔ Riga 22 (241): riaperta sul Codice, il telefono apre l'ultima sessione aperta (il tablet lo fa già dal watch qui sopra)
        if (lastRoute === 'harness' && !tabletLayout.isTablet.value) void openDefaultHarnessSession(true).catch(() => undefined)
    }
    // ⛔ Riga 22 (241): Chat e Codice si ricordano anche senza il menu (il + della chat, Computer, Indietro), mai una navigazione
    // fermata; solo dopo la lettura e il ripristino, perché l'avvio su «/» non cancelli la stazione ricordata
    stopRememberRoute = router.afterEach((to, _da, fermata) => {
        const rotta = fermata ? null : talosMobileRouteToRemember(to.name)
        if (rotta && rotta !== preferences.state.last_route) void preferences.setLastRoute(rotta).catch(() => undefined)
    })
    /**
     * A notification tapped while the app was closed, taken AFTER the remembered
     * route is restored — restoring it afterwards would overwrite the very page
     * the person asked for by tapping.
     */
    const launched = ingresso.decidiAvvio(await talosTakeLaunchRoute())
    if (launched) void followNotificationRoute(launched)
    // And one tapped while the app was already up, which arrives as an event
    // because there is nobody to ask at that point.
    stopNotificationRoutes = talosOnNotificationRoute((target) => { void followNotificationRoute(target) })
    if (!disabled.has('lifecycle')) {
        // R1-3 — the PIN protected only cold boots; the everyday path is a
        // resumed resident app. Re-arm the lock after a real background stay.
        resumeRelock = registerTalosResumeRelock({
            isEnabled: pinGate.needed,
            // Owner 2026-07-29: the phone's own lock has to take TALOS with it —
            // immediately, not on the next resume and not after the grace
            // window. Asking Android WHY the app went away is what keeps a quick
            // app switch cheap while making a screen lock absolute.
            isDeviceLocked: async () => {
                const { talosDeviceIsLocked } = await import('@/services/privacyScreen')
                return talosDeviceIsLocked()
            },
            onRelock: () => {
                // R1-SF-B2: an open vaul drawer sets body pointer-events:none
                // — the lock screen would be dead to taps over it.
                sidebarOpen.value = false
                void pinGate.close(true)
                // Hide arguments while locked. “Later” is not denial and the
                // encrypted durable request remains available after unlock.
                chatController.hideToolAuthorizations()
                // SF-MAJOR: the in-flight send survived the lock. Every tool read
                // then threw TALOS_DB_KEY_LOCKED, the answer could not be
                // persisted and was lost — and, worse, the conversation kept
                // being sent to the provider while the screen showed a PIN pad.
                // Stop the send BEFORE taking the key away.
                chatController.chat.stopStreaming()
                // Debt S1: the screen is not the lock. The key leaves memory and
                // the plugin's store, so the database really closes. Imported on
                // demand: re-locking is never part of the first paint.
                void import('@/services/databaseProtection').then((module) => module.relockTalosDatabase())
            },
        })
        lifecycle = registerNativeAppLifecycle({
            onBack: (event) => talosIndietro(event.canGoBack),
            onError: (error) => {
                console.error(`[native-lifecycle] ${error.code}: ${error.message}`)
            },
        })
        await lifecycle.ready.catch(() => undefined)
    }
})

/**
 * ⛔ Il gesto Indietro e il TASTO Indietro passano da qui, tutti e due.
 *
 * Owner 2026-08-06: «il pulsante indietro in alto a sinistra non si comporta
 * come la gesture indietro».
 *
 * La decisione era già una funzione pura e provata — `resolveTalosBackAction` —
 * ma la usava **solo il gesto di sistema**. Il tasto nel foglio aveva una
 * logica sua, più povera: conosceva la sotto-vista e il genitore, e ignorava
 * l'overlay del compositore, l'intro e la sidebar. Due strade per lo stesso
 * atto che finivano in posti diversi, e che avrebbero continuato a divergere a
 * ogni pagina nuova.
 *
 * La linea guida Android dice esattamente questo: gesto e tasto devono
 * percorrere **lo stesso codice**, o il preview del gesto predittivo mostra una
 * destinazione e il tasto ne raggiunge un'altra.
 */
/** Quando e' stato chiesto l'ultimo indietro dalla radice. Vedi il caso `exit`. */
let ultimaUscita: number | null = null

/*
 * Collaudo 0.1.53, giro 285 (foto 08, 17, 61): la voce di prima nella cronologia può stare in un'ALTRA stazione — il Laboratorio
 * aperto dalla barra sopra la chat, le Impostazioni lasciate minuti prima tornando alla chat (che spinge, non torna). Indietro
 * la riapriva: «Back to Settings» portava alla chat, la chat riapriva Account e perdeva la bozza. Si risale la cronologia solo
 * dentro la stessa stazione (`history.state.back` lo scrive vue-router); fuori valgono il genitore e, dalla chat, l'uscita.
 */
function indietroRestaNellaStazione(): boolean {
    const dietro = (window.history.state as { back?: string | null } | null)?.back
    const nome = dietro ? router.resolve(dietro).name : null
    return typeof nome === 'string' && talosMobileStationOf(nome) === talosMobileStationOf(activeRoute.value)
}

function talosIndietro(canGoBack: boolean): 'handled' | 'history' | 'exit' {
    const action = resolveTalosBackAction({
        composerOverlayOpen: talosOverlayBackActive(),
        wizardOpen: intro.introOpen.value,
        sidebarOpen: sidebarOpen.value,
        hasSheetSubView: sheetNav.subView.value !== null,
        isStationSubPage: stationParent.value !== null,
        isStation: isStation.value,
        canGoBack: canGoBack && indietroRestaNellaStazione(),
    })
    switch (action) {
        case 'close-overlay': handleTalosOverlayBack(); return 'handled'
        case 'dismiss-wizard': intro.handleBack(); return 'handled'
        case 'close-sidebar': sidebarOpen.value = false; return 'handled'
        case 'sheet-subview-back': sheetNav.subView.value?.back(); return 'handled'
        case 'station-subpage-parent': {
            // Nothing to undo: go one level up. `replace`, because a push would leave
            // this page behind the parent, and the next Back would come down to it again.
            const parent = stationParent.value
            if (parent) void router.replace(parent)
            return 'handled'
        }
        case 'leave-station': leaveStation(); return 'handled'
        case 'history': return 'history'
        case 'exit': {
            if (ingresso.tornaARiprendi()) return 'handled'
            // Pad, 31/12/2026: il secondo colpo chiudeva l'app e con lei la chat temporanea, senza dirlo. Prima la domanda di ogni altra
            // uscita; senza niente da perdere `requestExit` risponde subito e valgono i due colpi. Sul PIN non si può chiedere.
            let inAscolto = !locked.value
            if (inAscolto) requestExit({ kind: 'new' }, () => { if (inAscolto) inAscolto = false; else sidebarNewChat() })
            if (inAscolto) {
                inAscolto = false
                return 'handled'
            }
            /*
             * ⛔ DUE COLPI PER USCIRE. Il perche', col numero che l'ha
             * provocato, sta su `talosUscitaConConferma`: dalla chat un solo
             * indietro chiudeva TALOS senza avvisare, e `history.length` era 1
             * — nessuna pila da risalire, solo la porta.
             */
            const ora = Date.now()
            if (talosUscitaConConferma(ora, ultimaUscita)) {
                ultimaUscita = null
                return 'exit'
            }
            ultimaUscita = ora
            toastsStore.push({
                message: t('navigation.pressBackAgainToExit'),
                durationMs: TALOS_FINESTRA_USCITA_MS,
            })
            return 'handled'
        }
    }
}


onBeforeUnmount(async () => {
    staccaGuardiano?.()
    staccaAggiornamenti?.()
    staccaGuardiano = null
    stopNotificationRoutes?.()
    stopRememberRoute?.()
    await resumeRelock?.dispose()
    await lifecycle?.dispose()
})
</script>

<template>
    <div
        class="relative flex h-[100dvh] min-h-[100dvh] flex-col overflow-hidden bg-[var(--talos-background)] text-[var(--talos-text)]"
        :data-talos-route="activeRoute"
        :data-talos-presentation="preferences.state.presentation"
        :style="shellStyle"
    >
        <TalosBootLogo v-if="showBoot" @done="showBoot = false" />
        <div v-if="pinReading && !locked" data-testid="talos-lock-cover" class="fixed inset-0 z-[120] bg-[var(--talos-background)]" />

        <DialogoUscita v-if="pendingExit && !locked" :exit="pendingExit" @stay="stay" @leave="leave" />

        <!-- F2-T6 app lock: gates the workspace until a REAL unlock. -->
        <TalosMobileLockScreen
            v-if="locked" :booting="showBoot" :pin-state="pinState"
            :biometric-enabled="settingsStore.state.security.app_lock_biometric"
            @unlocked="onUnlocked"
        />

        <!-- First-run setup: mounts only when the versioned gating opens it.
             Owner 2026-07-24: a leave transition so closing FADES out instead of
             snapping (v-if unmounts instantly on its own). -->
        <Transition leave-active-class="transition-opacity duration-200 ease-in motion-reduce:transition-none" leave-to-class="opacity-0">
            <TalosMobileSetupIntro
                v-if="intro.introOpen.value"
                :replay="intro.replaying.value"
                @close="onIntroClose($event)"
            />
        </Transition>

        <div
            v-if="themeStore.state.theme !== 'calm'"
            aria-hidden="true"
            data-testid="telemetry-poster"
            class="pointer-events-none fixed inset-0 -z-10 bg-cover bg-center opacity-20"
            :style="{ backgroundImage: 'var(--talos-poster-url)' }"
        />

        <!-- Procedural motion background (motion-v6) — behind the content. -->
        <TalosMobileBackground
            v-if="!uiFallback"
            class="z-0"
            aria-hidden="true"
        />

        <!-- Fail-closed fallback: no upstream shadcn/reka components. -->
        <template v-if="uiFallback">
            <nav :aria-label="$t('navigation.primary')" data-testid="ui-fallback" class="relative z-50 flex shrink-0 items-stretch overflow-x-auto border-b pt-[env(safe-area-inset-top)] border-[var(--talos-border)] bg-[var(--talos-sidebar)]">
                <button
                    v-for="item in navItems"
                    :key="item.name"
                    type="button"
                    :data-nav="item.name"
                    :aria-label="item.label"
                    :aria-current="item.name === activeRoute ? 'page' : undefined"
                    class="min-h-touch min-w-touch shrink-0 whitespace-nowrap px-2 py-2 text-xs text-[var(--talos-muted)] aria-[current=page]:text-[var(--talos-accent)]"
                    @click="navigate(item.name)"
                >
                    {{ item.label }}
                </button>
            </nav>
            <main class="flex-1 overflow-y-auto">
                <RouterView :key="chiaveDellaVista($route)" />
            </main>
        </template>

        <template v-else>
            <TalosMobileSessionExportSheet v-if="exportSheetOpen" @close="exportSheetOpen = false" />

            <TalosMobileChatMediaPanel
                v-if="mediaPanelOpen && chatController.chat.activeSession.value"
                :session-id="chatController.chat.activeSession.value.id"
                :session-title="headerTitle"
                :files="chatController.attachments.vaultFiles"
                :attached-file-ids="mediaAttachedFileIds"
                :library-context-enabled="settingsStore.state.shell.library_context_enabled === true"
                :global-library-context-policy="settingsStore.state.shell.library_context_policy"
                :session-library-context-policy="activeSessionLibraryContextPolicy"
                :preview-url="chatController.attachments.previewUrl"
                :read-text="chatController.attachments.hydrateText"
                :read-bytes="chatController.attachments.previewBytes"
                :set-shared="chatController.attachments.setVaultFileShared"
                :attach-file="chatController.attachments.attachExisting"
                :delete-file="chatController.attachments.deleteVaultFile"
                :set-session-library-context-policy="chatController.chat.setSessionLibraryContextPolicy"
                @close="mediaPanelOpen = false"
                @open="mediaPanelOpen = false"
            />

            <!-- Owner 2026-08-04: un'immagine che esce dal telefono e' una
                 DECISIONE, non un gesto. Sta sopra i cartellini dei tool perche'
                 blocca un'ingestione gia' cominciata: la foto non e' ancora nel
                 Vault, e la risposta decide se ci entra. -->
            <TalosMobileImageConsent
                v-if="chatController.imageConsentRequest?.value"
                :count="chatController.imageConsentRequest.value.count"
                :provider="chatController.imageConsentRequest.value.provider"
                @answer="void chatController.answerImageConsent?.($event)"
            />

            <TalosMobileToolAuthorizationRecoveryCard
                v-if="recoveryCardShown && activeToolAuthorizationRecovery"
                :key="activeToolAuthorizationRecovery.checkpoint_id"
                :session-title="activeToolAuthorizationRecovery.session_title"
                :tools="activeToolAuthorizationRecovery.tools"
                :cross-chat-count="pendingCrossChatCount"
                :recovery-count="chatController.toolAuthorizationRecoveries.value.length"
                :error="activeToolAuthorizationRecovery.error ?? null"
                :busy="toolAuthorizationRecoveryBusy === activeToolAuthorizationRecovery.checkpoint_id"
                @retry="void retryToolAuthorizationRecovery(activeToolAuthorizationRecovery.checkpoint_id)"
                @cancel="void cancelToolAuthorizationRecovery(activeToolAuthorizationRecovery.checkpoint_id)"
                @later="chatController.dismissToolAuthorization()"
            />
            <TalosMobilePlanSheet
                v-else-if="planSheetShown && chatController.planRequest.value"
                :plan="chatController.planRequest.value"
                :session-title="chatController.chat.activeSession.value?.title ?? ''"
                @approve="(stepIds) => chatController.answerPlan(stepIds)"
                @cancel="chatController.answerPlan(null)"
                @later="chatController.answerPlan(null)"
            />
            <TalosMobileToolConsentSheet
                v-else-if="consentSheetShown && activeToolAuthorization"
                :key="activeToolAuthorization.request_id"
                :title="activeToolAuthorization.title"
                :description="activeToolAuthorization.description"
                :input="talosInputDellaScheda(activeToolAuthorization)"
                :actions="activeToolAuthorization.actions"
                :session-title="activeToolAuthorization.session_title"
                :cross-chat-count="pendingCrossChatCount"
                :pending-count="pendingToolAuthorizations.length"
                :allow-persistent="activeToolAuthorization.allow_persistent"
                :altra-chat="Boolean(activeToolAuthorization.altra_chat)" :dal-testo="activeToolAuthorization.dal_testo"
                @allow-turn="void chatController.decideToolAuthorization(activeToolAuthorization.request_id, 'allow_turn')"
                @always-allow="void chatController.decideToolAuthorization(activeToolAuthorization.request_id, 'always_allow')"
                @deny="void chatController.decideToolAuthorization(activeToolAuthorization.request_id, 'deny')"
                @later="chatController.dismissToolAuthorization()"
            />

            <!--
                ⛔⭐⭐ Questo pulsante è l'UNICA via verso un permesso in
                sospeso, e stava in fondo a una catena di `v-else-if` insieme
                a superfici che non c'entrano.

                Bastava che il foglio del piano restasse aperto — e `planRequest`
                si azzera SOLO da `answerPlan`, cioè solo dai tre pulsanti di
                quel foglio: un invio interrotto lo lascia lì — perché il ramo
                del piano vincesse per sempre e sia la scheda di consenso sia
                questo pulsante diventassero irraggiungibili. La chat continuava
                a dire «una richiesta è in attesa» (e diceva il vero: l'id era
                vivo) e non c'era niente da toccare.

                ⇒ La condizione ora è esplicita e NON dipende dagli altri rami:
                c'è qualcosa da rivedere, e nessuna delle due schede lo sta già
                mostrando. Un permesso è il pavimento della sicurezza: la strada
                per rispondergli non può essere il ramo di scarto di qualcos'altro.
            -->
            <button
                v-if="toolAuthorizationReviewCount > 0 && !recoveryCardShown && !consentSheetShown && !reviewInComposer"
                type="button"
                data-testid="talos-tool-authorization-reopen"
                class="talos-pressable pointer-events-auto fixed right-3 min-h-touch max-w-[calc(100vw-1.5rem)] rounded-2xl border border-[var(--talos-border)] bg-[var(--talos-panel)] px-4 py-2 text-sm font-medium wrap-anywhere text-[var(--talos-text)] shadow-lg"
                :class="planSheetShown
                    ? 'talos-plan-review top-[max(1rem,env(safe-area-inset-top))] z-[97]'
                    : 'bottom-[max(1rem,env(safe-area-inset-bottom))] z-[94]'"
                @click="chatController.showToolAuthorization()"
            >
                {{ $t(toolAuthorizationReviewCount === 1 ? 'chat.decision.reviewOne' : 'chat.decision.reviewMany') }}
                <span class="ml-1.5 tabular-nums">{{ toolAuthorizationReviewCount }}</span>
            </button>

            <TalosMobileSidebar
                v-if="sidebarEverOpened"
                v-model:open="sidebarOpen"
                :sessions="recentChatSessions(chatController.chat.history)"
                :fonti-stato="chatController"
                :active-session-id="chatController.chat.activeSession.value?.id ?? null"
                :busy="sessionBusy"
                :creating-session="sessionBusy || chatController.chat.state.persistenceStatus !== 'ready'"
                @new-chat="sidebarNewChat"
                @temporary-chat="sidebarTemporaryChat"
                @normal-mode="sidebarNormalMode"
                :incognito="activeChatIsIncognito"
                :can-go-incognito="activeChatIsEmpty"
                @select="sidebarSelect"
                @rename="sidebarRename"
                :cleanup-plan-for="cleanupPlanFor"
                @delete="sidebarDelete"
                @archive="sidebarArchive"
                @navigate="sidebarNavigate"
                @open-settings="sidebarNavigate('settings')"
                @open-account="sidebarNavigate('settings', { tab: 'account' })"
            />

            <!-- F6 — tablet split view: [chat panel | divider | content column].
                 On phones the row degenerates to the single content column. -->
            <div class="relative z-10 flex min-h-0 flex-1">
                <template v-if="tabletChatRailVisible">
                    <!-- U-5 (owner 11/09): sul tablet la sidebar del mockup e' FISSA
                         e prende il posto del pannello elenco-chat F6; il ☰ resta
                         solo sul telefono. Codice (variante harness) tiene il suo
                         pannello sessioni com'e' (U-4). -->
                    <TalosMobileSidebar
                        v-if="tabletRailVariant === 'chat'"
                        fixed
                        :open="true"
                        :sessions="recentChatSessions(chatController.chat.history)"
                        :fonti-stato="chatController"
                        :active-session-id="chatController.chat.activeSession.value?.id ?? null"
                        :busy="sessionBusy"
                        :creating-session="sessionBusy || chatController.chat.state.persistenceStatus !== 'ready'"
                        :cleanup-plan-for="cleanupPlanFor"
                        @new-chat="tabletNewChat"
                        @select="tabletSelect"
                        @rename="sidebarRename"
                        @delete="sidebarDelete"
                @archive="sidebarArchive"
                        @navigate="sidebarNavigate"
                        @open-settings="sidebarNavigate('settings')"
                @open-account="sidebarNavigate('settings', { tab: 'account' })"
                    />
                    <!-- Il bordo si trascina (owner 12/09): stesso divisore del pannello
                         Codice, limiti della sidebar Calm, doppio tocco = 14,5 rem. -->
                    <TalosTabletDivider
                        v-if="tabletRailVariant === 'chat'"
                        :width="tabletChatSidebarWidth"
                        :min="TALOS_TABLET_CHAT_SIDEBAR_MIN"
                        :max="TALOS_TABLET_SIDEBAR_MAX"
                        :reset="TALOS_TABLET_CHAT_SIDEBAR_DEFAULT"
                        @resize="onTabletChatResize"
                        @commit="commitTabletChatWidth"
                    />
                    <template v-else>
                        <TalosTabletSidebar
                            :width="tabletEffectiveRailWidth"
                            :variant="tabletRailVariant"
                            :collapsed="tabletHarnessRailCollapsed"
                            @activated="onTabletActivated"
                            @open-menu="openGlobalSidebar"
                            @toggle-collapsed="toggleTabletHarnessRail"
                        />
                        <TalosTabletDivider
                            v-if="!tabletHarnessRailCollapsed"
                            :width="tabletEffectiveRailWidth"
                            @resize="onTabletResize"
                            @commit="commitTabletWidth"
                        />
                    </template>
                </template>

                <!--
                    ⛔ Pad 17/10 (ledger LEDGER-CHAT-SOTTO-LE-STAZIONI): sotto il foglio aria-modal di una stazione la chat restava
                    ATTIVA nello stesso rettangolo, e un invio dal Codice r4 è partito dalla chat col suo modello. WAI-ARIA APG
                    «Dialog (Modal)»: «Windows under a modal dialog are inert». La barra delle chat del tablet sta fuori da qui.
                -->
                <TalosMobileRiprendi
                    v-if="puoRiprendere"
                    v-show="inRipresa"
                    :review-count="reviewInComposer && !recoveryCardShown && !consentSheetShown ? toolAuthorizationReviewCount : 0"
                    @review="chatController.showToolAuthorization()"
                    :inert="isStation || undefined"
                    :class="{ invisible: stationLocksBodyScroll }"
                    :busy="sessionBusy"
                    :rail="tabletChatRailVisible"
                    @ready="apriRipresa"
                    @empty="nienteDaRiprendere"
                    @menu="openGlobalSidebar"
                    @new-chat="sidebarNewChat"
                    @resume="riprendiChat"
                />
                <div
                    v-show="!(inRipresa && puoRiprendere)"
                    class="relative flex min-h-0 min-w-0 flex-1 flex-col"
                    @pointerdown.capture="interazioneChat"
                    @keydown.capture="interazioneChat"
                    @input.capture="interazioneChat"
                    :class="{ invisible: stationLocksBodyScroll }"
                    :inert="isStation || undefined"
                >
                    <TalosMobileHeader
                        v-if="!(inRipresa && puoRiprendere) && !immersiveHeader"
                        :title="headerTitle"
                        :creating-session="sessionBusy || chatController.chat.state.persistenceStatus !== 'ready'"
                        :hide-menu="tabletLayout.isTablet.value"
                        :hide-app-actions="tabletLayout.isTablet.value"
                        @open-menu="openGlobalSidebar"
                        @new-chat="sidebarNewChat"
                @temporary-chat="sidebarTemporaryChat"
                @normal-mode="sidebarNormalMode"
                :incognito="activeChatIsIncognito"
                :can-go-incognito="activeChatIsEmpty"
                        @rename="immersiveRename"
                        :cleanup-plan="activeCleanupPlan"
                        :session-busy="sessionBusy"
                        @delete="immersiveDelete"
                        @export="exportSheetOpen = true"
                        :can-open-media="canOpenChatMedia"
                        @media="openChatMedia"
                        :can-compact="!activeChatIsEmpty"
                        @compact="compattaChatAttiva"
                    />
                    <TalosMobileImmersiveChrome
                        v-else-if="!(inRipresa && puoRiprendere)"
                        :active-title="headerTitle"
                        :busy="sessionBusy"
                        :hide-menu="tabletLayout.isTablet.value"
                        :hide-app-actions="tabletLayout.isTablet.value"
                        :show-back="tabletLayout.isTablet.value && !activeChatIsEmpty"
                        @open-menu="openGlobalSidebar"
                        @back="immersiveBack"
                        @new-chat="sidebarNewChat"
                @temporary-chat="sidebarTemporaryChat"
                @normal-mode="sidebarNormalMode"
                :incognito="activeChatIsIncognito"
                :can-go-incognito="activeChatIsEmpty"
                        @rename="immersiveRename"
                        :cleanup-plan="activeCleanupPlan"
                        @delete="immersiveDelete"
                        @export="exportSheetOpen = true"
                        :can-open-media="canOpenChatMedia"
                        @media="openChatMedia"
                        :can-compact="!activeChatIsEmpty"
                        @compact="compattaChatAttiva"
                    />

                    <main class="relative flex-1 overflow-hidden">
                        <ChatScreen ref="chatScreen" @export="exportSheetOpen = true" />
                    </main>

                    <!--
                        ⛔ Owner 2026-08-27: stessa richiesta del velo in testa
                        (`TalosMobileImmersiveChrome.vue`) ma per la striscia
                        GEMELLA in fondo — la vera barra di sistema del
                        telefono (`env(safe-area-inset-bottom)`, il gesto di
                        navigazione), non il compositore. Il compositore è
                        già opaco al 95% per suo conto; questo velo copre
                        solo lo spazio fra il suo bordo tondo e il bordo vero
                        dello schermo, dove prima non c'era NESSUNA sfumatura
                        — la richiesta era di scurirne una esistente, ma qui
                        non esisteva ancora. Stessa grammatica del gemello in
                        alto: tre fermate, MAI blur, `pointer-events-none`
                        cosi' il tocco passa al compositore sotto.
                    -->
                    <div
                        aria-hidden="true"
                        data-testid="talos-mobile-bottom-veil"
                        class="pointer-events-none absolute inset-x-0 bottom-0 z-20 h-[calc(env(safe-area-inset-bottom)+2rem)] bg-gradient-to-t from-[var(--talos-background)]/92 via-[var(--talos-background)]/60 to-transparent"
                    />
                </div>
            </div>

            <TalosMobileToastRegion />

            <TalosNpuTermsSheet v-if="talosNpuTermsPromptOpen" @decide="talosAnswerNpuTerms" />
            <TalosLauncherIconDialog v-if="launcherIcon?.state.pending" />
            <TalosMobileUpdateSheet
                v-if="talosSegnaleAggiornamento.aperto"
                :chat-al-lavoro="chatController.chat.state.sending"
                :carta-aperta="cartaAperta"
                @close="talosChiudiCassettoAggiornamento()"
            />

            <Transition name="station">
                <TalosMobileToolSheet
                    v-if="isStation"
                    :title="sheetTitle"
                    :icon="sheetIcon"
                    :hide-menu="tabletLayout.isTablet.value"
                    :root-back="tabletLayout.isTablet.value && !tabletChatRailVisible"
                    @open-menu="openGlobalSidebar"
                    :hide-app-actions="tabletLayout.isTablet.value && tabletChatRailVisible"
                    :presentation="settingsStore.state.chat_layout.mobile_window_presentation"
                    :parent-back="stationParent ? goToStationParent : null"
                    :shell-back="talosIndietro"
                    :parent-title="stationParentTitle"
                    :lock-body-scroll="stationLocksBodyScroll"
                    :hide-chrome="stationLocksBodyScroll || activeRoute === 'codice-r4' || activeRoute === 'computer-codice'"
                    :fondo-a-filo="activeRoute === 'codice-r4' || activeRoute === 'computer-codice'"
                    @close="navigate('chat')"
                >
                    <RouterView v-slot="{ Component, route: renderedRoute }">
                        <Transition
                            v-if="isModelLabRouteName(renderedRoute.name)"
                            mode="out-in"
                            :enter-active-class="modelLabTransitionActiveClass"
                            :enter-from-class="modelLabTransitionEnterFromClass"
                            enter-to-class="translate-x-0 opacity-100"
                            :leave-active-class="modelLabTransitionActiveClass"
                            leave-from-class="translate-x-0 opacity-100"
                            :leave-to-class="modelLabTransitionLeaveToClass"
                            @after-enter="focusModelLabRoute"
                        >
                            <div
                                :key="renderedRoute.fullPath"
                                data-testid="talos-model-lab-route-view"
                                :data-transition-direction="modelLabTransitionDirection"
                                data-motion-duration="--talos-motion-duration-tab-change"
                                tabindex="-1"
                                class="min-h-full outline-none motion-reduce:transform-none"
                            >
                                <component :is="Component" />
                            </div>
                        </Transition>
                        <component :is="Component" v-else :key="chiaveDellaVista(renderedRoute)" />
                    </RouterView>
                </TalosMobileToolSheet>
            </Transition>
        </template>
    </div>
</template>
