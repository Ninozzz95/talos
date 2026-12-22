<script setup lang="ts">
import { useTalosSheetTitle } from '@/lib/sheetTitle'
import TalosMobilePageHeader from '@/components/talos/ui/TalosMobilePageHeader.vue'
import type { Component, ComponentPublicInstance } from 'vue'
import { computed, defineAsyncComponent, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useInfiniteScroll } from '@vueuse/core'
import { pageTalosLibrarySections, TALOS_LIBRARY_PAGE_SIZE } from '@/lib/libraryPagination'
import TalosRowActions, { type TalosRowAction } from '@/components/talos/ui/TalosRowActions.vue'
import { useTalosI18n } from '@/i18n'
import { useTalosBulkSelection } from '@/composables/useTalosBulkSelection'
import { useTalosLibraryThumbnails } from '@/composables/useTalosLibraryThumbnails'
import { talosSfasamento } from '@/composables/useTalosCalmMotion'
import { useTalosSlidingIndicator } from '@/composables/useTalosSlidingIndicator'
import { useTalosTouchWave } from '@/composables/useTalosTouchWave'
import { useTalosTabletLayout } from '@/composables/useTalosTabletLayout'
import {
    AlertTriangle, Database, FileText,
    Download, ExternalLink, LayoutGrid, List, LoaderCircle, Paperclip, Plus, RefreshCw, Search, SlidersHorizontal, Trash2, X,
    Check,
    Eye,
} from '@lucide/vue'
import { Button } from '@/components/ui/button'
import TalosMobileConfirmDialog from '@/components/shell/TalosMobileConfirmDialog.vue'
import TalosMobileScreen from '@/components/shell/TalosMobileScreen.vue'
import TalosMobileLibraryFileRow from '@/components/talos/library/TalosMobileLibraryFileRow.vue'
import TalosMobileSavedLinkRow from '@/components/talos/library/TalosMobileSavedLinkRow.vue'
import TalosMobileLibraryFileTile from '@/components/talos/library/TalosMobileLibraryFileTile.vue'
import TalosMobileComposerSheet from '@/components/chat/TalosMobileComposerSheet.vue'
import TalosAttesaCarta from '@/components/chat/TalosAttesaCarta.vue'
import TalosThemedSwitch from '@/components/talos/ui/TalosThemedSwitch.vue'
import { talosLibraryFilePresentation } from '@/lib/libraryFilePresentation'
import TalosMobileImageViewer from '@/components/talos/library/TalosMobileImageViewer.vue'
import TalosMobileFileOriginCard from '@/components/talos/library/TalosMobileFileOriginCard.vue'
import { useTalosFileOrigin } from '@/composables/useTalosFileOrigin'
import TalosMobileSavedLinkTile from '@/components/talos/library/TalosMobileSavedLinkTile.vue'
import { groupTalosLibraryByChat, type TalosLibrarySort } from '@/lib/libraryGrouping'
import { useTalosSourceCardIcons } from '@/composables/useTalosSourceCardIcons'
import type { TalosLocalVaultFile } from '@/repositories/chatRepository'
import { talosNeedsExternalOpen } from '@/lib/documents/openable'
import { useChatController } from '@/stores/chatController'
import { useRouter } from 'vue-router'
import { useSettingsStore } from '@/stores/settings'
import { useTalosOverlayBack } from '@/composables/useTalosOverlayBack'
import {
    filterTalosSavedLinkRows,
    type TalosSavedLinkRow,
    filterLibraryFiles,
    matchesTalosLibrarySurfaceTab,
    parseVaultOrigin,
    parseVaultSourceUrl,
    talosLibraryFileType,
    talosSavedLinkRows,
    type TalosLibrarySurfaceTab,
} from '@/lib/vaultLibrary'
import { useTalosMobileToasts } from '@/stores/toasts'
import TalosThemedFilter from '@/components/talos/ui/TalosThemedFilter.vue'
import { parseTalosFileProvenance } from '@/lib/files/provenance'

const controller = useChatController()
const router = useRouter()
const { t } = useTalosI18n()
const settings = useSettingsStore()
/** Sul tablet il pulsante primario dice cosa fa; sul telefono è un quadrato. */
const { isTablet } = useTalosTabletLayout()
const toasts = useTalosMobileToasts()
const attachments = controller.attachments
const actionBusy = ref(false)
const savingFileId = ref<string | null>(null)
const feedback = ref('')
const deleteOpen = ref(false)
const deleteTarget = ref<TalosLocalVaultFile | null>(null)
const contextPolicySavingFileId = ref<string | null>(null)

const globalLibraryPolicy = computed(() => settings.state.shell.library_context_policy)
// Google/OPPO-Files-style Library: grid (default) / list, type chips, a bottom
// search, per-file thumbnails, tap-to-open, and an overflow menu.
// Remembered across visits (persisted in shell prefs).
const viewMode = computed({
    get: () => settings.state.shell.library_view,
    set: (value) => { void settings.setShell({ library_view: value }) },
})
const typeFilter = ref<TalosLibrarySurfaceTab>('all')
/**
 * Owner 2026-07-25 turned grouping on; it was a plain `ref`, so it came back off
 * at every visit — debt P6. It lives in shell preferences now, next to the sort
 * that arrived with it, rather than being the switch that forgets.
 */
const groupByChat = computed({
    get: () => settings.state.shell.library_group_by_chat,
    set: (value) => { void settings.setShell({ library_group_by_chat: value }) },
})
const sortOrder = computed<TalosLibrarySort>({
    get: () => settings.state.shell.library_sort,
    set: (value) => { void settings.setShell({ library_sort: value }) },
})
const sortOptions = computed<Array<{ value: TalosLibrarySort; label: string }>>(() => [
    { value: 'recent', label: t('library.sortRecent') },
    { value: 'oldest', label: t('library.sortOldest') },
    { value: 'name', label: t('library.sortName') },
])
const query = ref('')
const typeFilterOptions = computed(() => typeTabs.value.map((tab) => ({
    value: tab.value,
    label: tab.label,
    count: tab.count,
    testId: `talos-library-type-${tab.value}`,
})))

/**
 * Appearance stays here; the radiogroup grammar belongs to the primitive.
 *
 * U-20: erano pastiglie, una piena d'accento e tre col bordo. Il mockup «Talos
 * Calm Finale» disegna invece una striscia di etichette su una linea, con un
 * filo d'accento sotto quella attiva — la stessa forma delle Note, e questo è il
 * punto: due strisce di filtri in due stazioni della stessa app devono leggersi
 * come una grammatica sola.
 *
 * ⛔ `relative` c'è perché il filo è in posizione assoluta dentro il bottone;
 * `min-h-touch` perché 48 px è il bersaglio Android, e il vestito non è
 * una ragione per rimpicciolire un bersaglio.
 *
 * ⛔ UI-111 «Liste coerenti» (mockup v2.1 approvato dall'owner il 29/10 sera): la
 * scheda delle Chat (`ChatsScreen.vue:905-912`), carattere per carattere — `text-xs`
 * e il numero accanto all'etichetta, come nel Codice e nelle Chat.
 */
function typeFilterOptionClass(selected: boolean): string {
    const base = 'talos-pressable talos-wave-host relative inline-flex min-h-touch shrink-0 items-center gap-[var(--talos-space-inline)] whitespace-nowrap rounded-[var(--talos-radius-control)] px-[var(--talos-space-control)] text-xs'
    return selected
        ? `${base} text-[var(--talos-text)]`
        : `${base} text-[var(--talos-muted)]`
}

function chooseTypeFilter(value: string): void {
    const found = typeTabs.value.find((tab) => tab.value === value)
    if (found) typeFilter.value = found.value
}

/** UI-111: quanti elementi ha ogni scheda. Contano i file, non la ricerca (come le Chat, dove le schede contano il foglio). */
function quantiNellaScheda(tab: typeof typeFilter.value): number {
    if (tab === 'all') return logicalLibraryItemCount.value
    if (tab === 'links') return allLinkRows.value.length
    return attachments.vaultFiles.filter((file) => matchesTalosLibrarySurfaceTab(file, tab)).length
}

const typeTabs = computed<Array<{ value: typeof typeFilter.value; label: string; count: number }>>(() => [
    // Owner 14/09/2026: Tutto · File · Immagini · Link, in quest'ordine.
    { value: 'all', label: t('library.tabAll'), count: quantiNellaScheda('all') },
    { value: 'files', label: t('library.files'), count: quantiNellaScheda('files') },
    { value: 'images', label: t('library.images'), count: quantiNellaScheda('images') },
    // Owner 2026-07-27: the pages a search read are kept as markdown, which is
    // right for an answer that must still be auditable in six months — but it
    // meant the ADDRESS was prose. Here they are links again.
    { value: 'links', label: t('library.links'), count: quantiNellaScheda('links') },
])

function isImage(file: TalosLocalVaultFile): boolean {
    return talosLibraryFileType(file) === 'image'
}

const filteredFiles = computed(() => {
    const typeMatched = attachments.vaultFiles
        .filter((file) => matchesTalosLibrarySurfaceTab(file, typeFilter.value))
    return filterLibraryFiles(typeMatched, {
        query: query.value,
        origin: 'all',
    })
})

/**
 * Owner decision P-07: where a file came from, on the file itself. Built by the
 * shared composable so the Library and a chat's gallery cannot say different
 * things about the same file.
 */
const { cardFor } = useTalosFileOrigin()
const lightboxOrigin = computed(() => cardFor(lightboxFile.value))
const docOrigin = computed(() => cardFor(docView.value))

/**
 * A file outlives the chat that made it, so the card offers the way back — and
 * the way back has to actually arrive somewhere. It selects the chat AND leaves
 * the Library, because selecting alone would look like nothing happened.
 */
async function openOriginChat(sessionId: string): Promise<void> {
    /**
     * The card only offers this for a chat it could NAME, so the id is live at
     * render time — but a chat can be deleted from another surface between the
     * render and the thumb. Selecting a session that is gone throws AND marks
     * the whole chat store as persistence-failed, so an unhandled rejection
     * here would turn a stale button into a broken app.
     */
    // Leave the viewer FIRST: it is a full-screen overlay, and the error below
    // renders underneath it — so reporting a failure without closing it looks
    // exactly like the button doing nothing.
    lightboxFile.value = null
    docView.value = null
    /**
     * Asked before it is attempted, not caught afterwards. `selectSession`
     * marks the whole chat store as persistence-failed on its way out, which
     * would disable "New chat" app-wide and claim local storage is unavailable
     * — a disproportionate answer to a chat someone deleted in another tab.
     */
    if (!controller.chat.sessions.some((session) => session.id === sessionId)) {
        showOpenError(t('library.originChatGone'))
        return
    }
    await controller.sessionLifecycle.selectSession(sessionId)
    await router.push({ name: 'chat' })
}

// Provenance: resolve the origin chat title for grouping + the per-file subtitle.
function originChat(file: TalosLocalVaultFile): string | null {
    const metadata = file.metadata as { origin_session_id?: string | null, provenance?: unknown }
    const id = metadata.origin_session_id ?? null
    if (!id) {
        // ⛔ OSS-70B-1 (30/09/2026, owner «Codice · titolo della sessione»): a page saved from the Code has no chat — it
        // says where it came from instead, on the card and as its group.
        const codice = parseTalosFileProvenance(metadata.provenance)?.codice
        return codice ? `${t('library.codiceLabel')} · ${codice.title}` : null
    }
    return controller.chat.sessions.find((session) => session.id === id)?.title ?? null
}


/**
 * The same source dossiers as one address each: a page read three times is one
 * row, and the row points at the most recent copy. The global `All` surface
 * aggregates these logical rows with ordinary files without exposing the
 * backing Markdown as a duplicate tile.
 */
const allLinkRows = computed(() => talosSavedLinkRows(attachments.vaultFiles))
const linkRows = computed(() => (
    typeFilter.value === 'all' || typeFilter.value === 'links'
        ? filterTalosSavedLinkRows(attachments.vaultFiles, query.value)
        : []
))
const logicalLibraryItemCount = computed(() => (
    attachments.vaultFiles.filter((file) => matchesTalosLibrarySurfaceTab(file, 'all')).length
    + allLinkRows.value.length
))

async function openLink(url: string): Promise<void> {
    showOpenError(null)
    const { openTalosLinkOnce } = await import('@/services/inAppBrowserService')
    // The user's own browser, with the user's own cookies. This is him going
    // back to a page, not TALOS reading one on his behalf — the isolated
    // webview was why these opened logged-out and looking broken.
    // The address stays on screen either way, so a refusal is a sentence rather
    // than a tap that quietly did nothing.
    if (!await openTalosLinkOnce(url, 'system_browser')) {
        showOpenError(t('library.linkOpenFailed', { url }))
    }
}

/** The copy TALOS kept, which is the half of this the owner already had. */
function openSavedCopy(fileId: string): void {
    const file = attachments.vaultFiles.find((entry) => entry.id === fileId)
    if (file) tapFile(file)
}

/** Present while the open document is a page that came from somewhere. */
const docSourceUrl = computed(() => (docView.value ? parseVaultSourceUrl(docView.value.metadata) : null))

/**
 * U-20 — LE ANTEPRIME VERE.
 *
 * Prima qui c'erano object URL in memoria, **solo per le immagini**, rifatti a
 * ogni apertura della stazione. Adesso la miniatura si genera una volta, si
 * scrive sotto la cache e si ritrova: un PDF mostra la sua **prima pagina**, e
 * un file di testo un'anteprima tipografica che non costa niente perché è
 * disegnata in DOM (`TalosMobileLibraryArt.vue`).
 *
 * ⛔ `readBytes` è `previewBytes` della Libreria e non una lettura nostra: è
 * l'unica funzione che sa dove i file vivono davvero, e duplicarla qui avrebbe
 * significato due idee di «dov'è il file» che prima o poi divergono.
 */
// Thumbnail work is bound to the rendered page below, after global grouping.
onBeforeUnmount(closeLightbox)

// Open: images in a lightbox, documents in a text viewer (both in-app).
const lightboxFile = ref<TalosLocalVaultFile | null>(null)
const lightboxUrl = ref<string | null>(null)
const docView = ref<TalosLocalVaultFile | null>(null)
/**
 * ⛔⛔⛔ PDF-APRE-IL-FOGLIO-DI-CONDIVISIONE-01 — «Apri» CONDIVIDEVA.
 *
 * FOTOGRAFATO sul Pad il 2026-08-20: Libreria → un PDF → «Apri», e si apriva
 * il foglio di condivisione di Android, coi contatti veri della persona in
 * prima fila. Il file a un tocco dall'uscire dal telefono.
 *
 * `TalosMobilePdfViewer` esiste da sempre e la sua intestazione lo dice:
 * «qualunque superficie mostri un PDF monta questo». La Libreria non lo
 * montava. ⛔ Pigro come tutto il resto: chi non apre mai un PDF non ne paga
 * un byte nel grafo d'avvio, che ha un tetto misurato.
 */
const pdfView = ref<TalosLocalVaultFile | null>(null)
const VisualizzatorePdf = defineAsyncComponent(
    () => import('@/components/talos/library/TalosMobilePdfViewer.vue'),
)
// Perf review 2026-07-25: the list now holds bounded previews, so the viewer
// hydrates the full extracted text on open.
const docText = ref<string | null>(null)
/*
 * Phone 0.1.56 (Pad 11/12): the Library's message sat at the top of the sheet, so under a lower card it was off
 * screen and a tap «did nothing». It is the app's toast now, pinned above the composer where the user is looking
 * (Gallery MobileActionsScreen.kt:384 snackbar for errors). One at a time: a new attempt replaces it, it stays until
 * dismissed and leaves with the Library (Hermes notifications.ts:63 errors persist, :410 a repeat replaces).
 * «Share…», only when no app opens the file, is the toast's action and goes with it.
 */
let openErrorToast: number | null = null
function showOpenError(message: string | null, share?: () => Promise<void>): void {
    if (openErrorToast !== null) toasts.dismiss(openErrorToast)
    openErrorToast = message === null ? null : toasts.push({
        message,
        action: share ? { label: t('library.shareInstead'), run: () => { void share().catch(() => undefined) } } : undefined,
    })
}
onBeforeUnmount(() => showOpenError(null))

async function openFile(file: TalosLocalVaultFile): Promise<void> {
    if (file.status !== 'available') {
        // Pad 11/12: a package refused on the way in was a card that said nothing when tapped.
        const { isTalosPackageFile } = await import('@/services/openVaultFile')
        if (isTalosPackageFile({ displayName: file.display_name, mediaType: file.media_type })) {
            showOpenError(t('library.packageRefused', { name: file.display_name }))
        }
        return
    }
    // Owner 2026-07-26: tapping an xlsx did nothing, and it could not do
    // anything — the in-app viewer renders text, and a spreadsheet is not text.
    // Hand it to the app the user already trusts with that format instead of
    // showing a preview that is subtly wrong about a file they are about to
    // send to someone.
    if (talosNeedsExternalOpen(file.media_type)) {
        const { openTalosVaultFileExternally, isTalosPackageRefused } = await import('@/services/openVaultFile')
        showOpenError(null)
        const preview = await attachments.previewBytes(file.id).catch(() => null)
        if (!preview) {
            showOpenError(t('library.deviceReadFailed', { name: file.display_name }))
            return
        }
        try {
            const outcome = await openTalosVaultFileExternally({
                displayName: file.display_name,
                mediaType: file.media_type,
                bytes: preview,
            })
            if (!outcome.opened) {
                // Phone 0.1.56: no app opens it. The share sheet only behind
                // an explicit tap, never on its own (Direct Share contacts).
                showOpenError(t('library.noOpenApp', { name: file.display_name }), outcome.share)
            }
        } catch (error) {
            // A package has its own message; any other error is a failure, not «no app». Never Share.
            showOpenError(t(isTalosPackageRefused(error) ? 'library.packageRefused' : 'library.openFailed', { name: file.display_name }))
        }
        return
    }
    // ⛔ Prima dell'immagine e prima del testo: un PDF non è né l'una né
    // l'altro, e il visore di testo mostrerebbe l'estratto invece delle pagine.
    if (file.media_type === 'application/pdf') {
        pdfView.value = file
        return
    }
    if (isImage(file)) {
        lightboxFile.value = file
        /*
         * ⛔ Il visore riceve l'immagine INTERA, non la miniatura.
         *
         * Prima prendeva quella della scheda «se c'era», e finché le miniature
         * erano object URL della sorgente piena la differenza non si vedeva.
         * Ora una miniatura è ridotta apposta alla larghezza di una scheda: a
         * schermo pieno sarebbe sgranata, e per chi guarda sembrerebbe che
         * TALOS abbia rovinato la sua foto.
         */
        lightboxUrl.value = await attachments.previewUrl(file.id)
        return
    }
    docView.value = file
    docText.value = file.extracted_text
    const full = await attachments.hydrateText(file.id)
    if (docView.value?.id === file.id && full !== null) docText.value = full
    /*
     * ⛔⛔⛔ Owner 2026-08-27 — «non è possibile renderizzare HTML quando ci
     * clicchi nella Libreria invece del codice?». Il testo grezzo resta
     * comunque hydratato sopra (`docView`/`docText`): se il rendering
     * fallisce (dispositivo senza MULTI_PROFILE/MULTI_PROCESS, fail-closed
     * — vedi TalosArtifactActivity.kt), la persona non resta davanti a un
     * riquadro vuoto, vede il codice — lo stesso schermo che vedeva prima
     * di questa modifica.
     */
    if (file.media_type === 'text/html') void renderArtifactFile(file)
}

/**
 * ⛔⛔⛔ Owner 2026-08-27 — riusa la STESSA WebView isolata della scheda
 * `artefatto` in chat (`TalosArtifactActivity`, verificata sul Pad a non
 * avere accesso né al ponte Capacitor né alla rete) — non un secondo
 * renderer HTML. Funziona per QUALUNQUE file HTML della Libreria, non
 * solo quelli creati da `artifact_create`: l'isolamento non dipende da
 * chi ha scritto il file, dipende da come lo si esegue.
 *
 * ⛔ `create` + `open`, non una terza chiamata nativa dedicata: l'HTML
 * della Libreria diventa un artefatto EFFIMERO (un nuovo id in
 * `TalosArtifactStore`, non collegato al file della Libreria) — coerente
 * con «l'HTML non viaggia mai nella scheda né nei metadati», qui vale
 * anche per il file della Libreria: resta nel suo posto, la WebView
 * isolata ne legge solo una copia usa-e-getta.
 */
async function renderArtifactFile(file: TalosLocalVaultFile): Promise<void> {
    const html = docView.value?.id === file.id ? docText.value : await attachments.hydrateText(file.id)
    if (!html) return
    try {
        const { TalosArtifactBridge } = await import('@/lib/device/artifactPlugin')
        const titolo = file.display_name.replace(/\.html?$/i, '')
        const { id } = await TalosArtifactBridge.create({ title: titolo, html })
        // UI-108: la testata nativa porta il titolo
        const { talosApriArtefatto } = await import('@/lib/device/apriArtefatto')
        const opened = await talosApriArtefatto(id, titolo)
        if (!opened) showOpenError(t('library.viewAsPageFailed', { name: file.display_name }))
    } catch {
        showOpenError(t('library.viewAsPageFailed', { name: file.display_name }))
    }
}
// Product review 2026-07-25: Android Back inside a fullscreen preview used to
// fall through to the station-top action — it left the station entirely instead
// of closing the preview.
useTalosOverlayBack(() => {
    if (pdfView.value) { pdfView.value = null; return }
    if (docView.value) { docView.value = null; return }
    if (lightboxUrl.value) closeLightbox()
}, () => lightboxUrl.value !== null || docView.value !== null
    || pdfView.value !== null)

function closeLightbox(): void {
    /*
     * ⛔ Ora si revoca SEMPRE, e si può: l'indirizzo del visore è creato qui
     * ogni volta (vedi `openFile`), non prestato dalla griglia. Prima c'era un
     * controllo per non revocare la miniatura di una scheda ancora a schermo —
     * una precauzione giusta finché i due indirizzi potevano essere lo stesso,
     * e un modo silenzioso di non liberare niente adesso che non lo sono mai.
     */
    if (lightboxUrl.value) URL.revokeObjectURL(lightboxUrl.value)
    lightboxUrl.value = null
    lightboxFile.value = null
}
function attachFromOverlay(file: TalosLocalVaultFile | null): void {
    if (file) void attachFile(file)
}
function deleteFromLightbox(): void {
    const file = lightboxFile.value
    closeLightbox()
    if (file) requestDelete(file)
}
function deleteFromDoc(): void {
    const file = docView.value
    docView.value = null
    if (file) requestDelete(file)
}

async function addFiles(): Promise<void> {
    if (actionBusy.value) return
    feedback.value = ''
    actionBusy.value = true
    // ⛔ `library`, not the default: adding a file here files it in the Vault and
    // stops there — it is not staged for the next message, and it is not asked
    // «this image leaves the phone», because nothing is leaving. That question
    // belongs to the send. Android, «App permissions best practices» (read
    // 2026-09-12): only prompt when the feature that needs it is the one being
    // used — https://developer.android.com/training/permissions/usage-notes
    try { await attachments.selectFiles('library') } finally { actionBusy.value = false }
}

async function attachFile(file: TalosLocalVaultFile): Promise<void> {
    if (actionBusy.value || file.status !== 'available') return
    feedback.value = ''
    actionBusy.value = true
    try {
        if (await attachments.attachExisting(file)) {
            feedback.value = t('library.attachReady', { name: file.display_name })
        }
    } finally { actionBusy.value = false }
}

async function saveFileToDevice(file: TalosLocalVaultFile): Promise<void> {
    if (savingFileId.value !== null || file.status !== 'available') return
    showOpenError(null)
    savingFileId.value = file.id
    try {
        const bytes = await attachments.previewBytes(file.id).catch(() => null)
        if (!bytes) {
            showOpenError(t('library.deviceReadFailedNoCopy', { name: file.display_name }))
            return
        }
        const { saveTalosVaultFileToDevice } = await import('@/services/saveVaultFileToDevice')
        const result = await saveTalosVaultFileToDevice({
            displayName: file.display_name,
            mediaType: file.media_type,
            bytes,
        })
        if (result.status === 'cancelled') {
            toasts.push({ message: t('library.noCopySaved', { name: file.display_name }), durationMs: 3000 })
        } else if (result.status === 'started') {
            toasts.push({ message: t('library.downloadStarted', { name: result.displayName }), durationMs: 3500 })
        } else {
            toasts.push({ message: t('library.savedToChosenLocation', { name: result.displayName }), durationMs: 4000 })
        }
    } catch {
        showOpenError(t('library.externalSaveFailed', { name: file.display_name }))
    } finally {
        savingFileId.value = null
    }
}

type GlobalFileContextOverride = 'automatic' | 'included' | 'excluded'

function globalFileContextOverride(fileId: string): GlobalFileContextOverride {
    if (globalLibraryPolicy.value?.excluded_file_ids.includes(fileId)) return 'excluded'
    if (globalLibraryPolicy.value?.included_file_ids.includes(fileId)) return 'included'
    return 'automatic'
}

async function setGlobalFileContext(
    file: TalosLocalVaultFile,
    next: GlobalFileContextOverride,
): Promise<void> {
    if (
        contextPolicySavingFileId.value !== null
        || parseVaultOrigin(file.metadata) !== 'uploaded'
    ) return
    const policy = globalLibraryPolicy.value
    const included = [...(policy?.included_file_ids ?? [])]
        .filter((id) => id !== file.id)
    const excluded = [...(policy?.excluded_file_ids ?? [])]
        .filter((id) => id !== file.id)
    if (next === 'included') included.push(file.id)
    if (next === 'excluded') excluded.push(file.id)
    contextPolicySavingFileId.value = file.id
    showOpenError(null)
    try {
        await settings.setLibraryContextPolicy({
            included_file_ids: included,
            excluded_file_ids: excluded,
        }, policy?.revision ?? 0)
    } catch {
        showOpenError(t('library.contextPolicyChangeFailed', { name: file.display_name }))
    } finally {
        contextPolicySavingFileId.value = null
    }
}

/**
 * Le voci parlano il vocabolario del menu CONDIVISO.
 *
 * Prima erano `tone: 'danger'` e `kind: 'checkbox'`, parole che solo il menu
 * della Libreria capiva. Adottando quello condiviso sarebbero diventate silenzio:
 * l'Elimina non sarebbe uscito rosso nell'app vera, non solo nei test. La spunta
 * ora si dichiara con `checked` (presente = voce a due stati) e il pericolo con
 * `danger`.
 */
interface GlobalLibraryAction {
    id: 'attach' | 'save' | 'delete' | 'context-include' | 'context-exclude'
    label: string
    ariaLabel: string
    icon: Component
    disabled?: boolean
    danger?: boolean
    checked?: boolean
    testId: string
}

function fileActions(file: TalosLocalVaultFile): GlobalLibraryAction[] {
    const available = file.status === 'available'
    const actions: GlobalLibraryAction[] = [
        {
            id: 'attach',
            label: t('library.attachToMessage'),
            ariaLabel: t('library.attachNamedToMessage', { name: file.display_name }),
            icon: Paperclip,
            disabled: !available || actionBusy.value || isSelected(file.id),
            testId: `talos-library-action-attach-${file.id}`,
        },
        {
            id: 'save',
            label: t('library.saveToPhone'),
            ariaLabel: t('library.saveNamedToDevice', { name: file.display_name }),
            icon: Download,
            disabled: !available || actionBusy.value || savingFileId.value !== null,
            testId: `talos-library-action-save-${file.id}`,
        },
    ]
    if (parseVaultOrigin(file.metadata) === 'uploaded') {
        const override = globalFileContextOverride(file.id)
        const contextDisabled = contextPolicySavingFileId.value !== null
        actions.push(
            {
                id: 'context-include',
                label: t('library.includeInContext'),
                ariaLabel: t('library.includeNamedInContext', { name: file.display_name }),
                icon: Check,
                disabled: contextDisabled,
                checked: override === 'included',
                testId: `talos-library-action-context-include-${file.id}`,
            },
            {
                id: 'context-exclude',
                label: t('library.excludeFromContext'),
                ariaLabel: t('library.excludeNamedFromContext', { name: file.display_name }),
                icon: X,
                disabled: contextDisabled,
                checked: override === 'excluded',
                testId: `talos-library-action-context-exclude-${file.id}`,
            },
        )
    }
    actions.push(
        {
            id: 'delete',
            label: t('library.deleteFile'),
            ariaLabel: t('library.deleteNamed', { name: file.display_name }),
            icon: Trash2,
            disabled: actionBusy.value,
            danger: true,
            testId: `talos-library-action-delete-${file.id}`,
        },
    )
    return actions
}

/**
 * Owner 14/09/2026: sulla scheda lo stato del contesto si dice SOLO quando è
 * un'eccezione. «Contesto: automatico» su ogni file era una riga ripetuta che
 * nessuno leggeva più; «Escluso dal contesto» invece cambia le risposte.
 */
function fileExcludedLabel(file: TalosLocalVaultFile): string | null {
    return parseVaultOrigin(file.metadata) === 'uploaded' && globalFileContextOverride(file.id) === 'excluded'
        ? t('library.excludedFromContextShort')
        : null
}

interface TalosLibraryCaptionPiece { text: string; accent: boolean; testId?: string }

/**
 * La riga sotto il nome in ELENCO, con le stesse parole della scheda in griglia
 * (`TalosMobileLibraryFileTile`): «Generato» in ambra, l'estensione, la chat solo
 * col raggruppamento acceso, «Escluso dal contesto» solo se escluso. Niente data.
 */
function fileCaption(file: TalosLocalVaultFile): TalosLibraryCaptionPiece[] {
    const pieces: TalosLibraryCaptionPiece[] = []
    if (parseVaultOrigin(file.metadata) === 'generated') pieces.push({ text: t('library.generated'), accent: true })
    pieces.push({ text: talosLibraryFilePresentation(file.display_name, file.media_type).extension, accent: false })
    const chat = groupByChat.value ? originChat(file) : null
    if (chat) pieces.push({ text: chat, accent: false })
    const excluded = fileExcludedLabel(file)
    if (excluded) pieces.push({ text: excluded, accent: false, testId: `talos-library-context-state-${file.id}` })
    return pieces
}

/**
 * Owner 14/09/2026: un link ha lo stesso ⋯ di un file. Allega, salva ed elimina
 * agiscono sulla COPIA conservata (il file che la riga rappresenta); «Apri nel
 * browser» va alla pagina vera, ed era il bottone nell'angolo che se ne va.
 */
function linkActions(row: TalosSavedLinkRow): TalosRowAction[] {
    const file = attachments.vaultFiles.find((entry) => entry.id === row.fileId) ?? null
    const available = file?.status === 'available'
    return [
        {
            id: 'open-browser',
            label: t('library.openInBrowser'),
            ariaLabel: t('library.openHostInBrowser', { host: row.host }),
            icon: ExternalLink,
            testId: `talos-library-link-action-open-browser-${row.fileId}`,
        },
        {
            id: 'attach',
            label: t('library.attachToMessage'),
            ariaLabel: t('library.attachNamedToMessage', { name: row.title }),
            icon: Paperclip,
            disabled: !available || actionBusy.value || isSelected(row.fileId),
            testId: `talos-library-link-action-attach-${row.fileId}`,
        },
        {
            id: 'save',
            label: t('library.saveToPhone'),
            ariaLabel: t('library.saveNamedToDevice', { name: row.title }),
            icon: Download,
            disabled: !available || actionBusy.value || savingFileId.value !== null,
            testId: `talos-library-link-action-save-${row.fileId}`,
        },
        {
            id: 'delete',
            label: t('common.delete'),
            ariaLabel: t('library.deleteNamed', { name: row.title }),
            icon: Trash2,
            disabled: !file || actionBusy.value,
            danger: true,
            testId: `talos-library-link-action-delete-${row.fileId}`,
        },
    ]
}

function onLinkAction(row: TalosSavedLinkRow, action: string): void {
    if (action === 'open-browser') {
        void openLink(row.url)
        return
    }
    const file = attachments.vaultFiles.find((entry) => entry.id === row.fileId)
    if (file) onFileAction(file, action)
}

function onFileAction(file: TalosLocalVaultFile, action: string, checked?: boolean): void {
    if (action === 'attach') {
        void attachFile(file)
    } else if (action === 'save') {
        void saveFileToDevice(file)
    } else if (action === 'context-include') {
        void setGlobalFileContext(file, checked === false ? 'automatic' : 'included')
    } else if (action === 'context-exclude') {
        void setGlobalFileContext(file, checked === false ? 'automatic' : 'excluded')
    } else if (action === 'delete') {
        requestDelete(file)
    }
}

/**
 * Mass selection (owner 2026-07-26: "un pulsante per selezionare massivamente
 * media e chat per eliminazione"). The mode lives in a composable shared with
 * the chat list, so "N selected" means the same thing on both screens.
 */
const bulk = useTalosBulkSelection()
const bulkDeleteOpen = ref(false)
function bulkDeleteDescription(): string {
    const count = bulk.count.value
    return t(
        count === 1 ? 'library.deleteSelectedDescriptionOne' : 'library.deleteSelectedDescriptionMany',
        { count },
    )
}

const visibleIds = computed(() => filteredFiles.value.map((file) => file.id))
const renderedLinkRows = computed(() => (bulk.active.value ? [] : linkRows.value))

/**
 * Owner 2026-07-30: saved links were never grouped, because the grouping lives
 * in the file branch and links render in one of their own. A link's chat is the
 * chat of the dossier that holds it, which is the same answer the file surface
 * gives for the same page.
 */
function linkOriginChat(row: TalosSavedLinkRow): string | null {
    const file = attachments.vaultFiles.find((entry) => entry.id === row.fileId)
    return file ? originChat(file) : null
}

// Favicons captured when each link was saved, read from disk — and fetched
// here, for the links saved before capture existed. This is the screen that
// backfills them: it is about the links themselves, it is opened deliberately,
// and leaving it abandons the pass.
// Icon reads/backfill are bound to the rendered page below as well.

/**
 * Owner 2026-07-30: in `All`, files and links belong to the SAME section — «tutto
 * mescolato per chat». They were two branches, which is why grouping and the
 * grid reached one and not the other; one list of entries is what makes a single
 * loop possible, and a single loop is what makes it impossible to fix one and
 * forget the other again.
 *
 * The tile stays two components on purpose: a file tile carries multi-select, an
 * actions menu, a context pill and a generated badge that a link has no meaning
 * for. What is shared is the GRID and the SECTION, not the cell.
 */
type TalosLibraryEntry =
    | { kind: 'file'; key: string; at: string | null; file: TalosLocalVaultFile }
    | { kind: 'link'; key: string; at: string | null; row: TalosSavedLinkRow }

const libraryEntries = computed<TalosLibraryEntry[]>(() => {
    const entries: TalosLibraryEntry[] = filteredFiles.value.map((file) => ({
        kind: 'file',
        key: `file:${file.id}`,
        at: file.updated_at ?? file.created_at ?? null,
        file,
    }))
    // Only `All` aggregates. A type chip means the user asked for one kind.
    if (typeFilter.value !== 'all') return entries
    for (const row of renderedLinkRows.value) {
        entries.push({ kind: 'link', key: `link:${row.url}`, at: row.savedAt ?? null, row })
    }
    return entries
})

function entryChat(entry: TalosLibraryEntry): string | null {
    return entry.kind === 'file' ? originChat(entry.file) : linkOriginChat(entry.row)
}

const groupedEntries = computed(() => groupTalosLibraryByChat(
    libraryEntries.value,
    // Not grouping still goes through here, so the sort applies either way; one
    // section with an empty heading is the honest shape of "ungrouped".
    groupByChat.value ? entryChat : () => '',
    t('library.notFromChat'),
    { timeOf: (entry) => entry.at, sort: sortOrder.value, nameOf: (entry) => (entry.kind === 'file' ? entry.file.display_name : entry.row.title) },
))

const groupedLinkRows = computed(() => groupTalosLibraryByChat(
    renderedLinkRows.value,
    groupByChat.value ? linkOriginChat : () => '',
    t('library.notFromChat'),
    { timeOf: (row) => row.savedAt ?? null, sort: sortOrder.value, nameOf: (row) => row.title },
))

const pageLimit = ref(TALOS_LIBRARY_PAGE_SIZE)
const libraryScroller = ref<HTMLElement | null>(null)
const pagedEntries = computed(() => pageTalosLibrarySections(groupedEntries.value, pageLimit.value))
const pagedLinkRows = computed(() => pageTalosLibrarySections(groupedLinkRows.value, pageLimit.value))
const pagedFiles = computed(() => typeFilter.value === 'links' ? [] : pagedEntries.value.flatMap(
    section => section.items.flatMap(entry => entry.kind === 'file' ? [entry.file] : []),
))
const pagedLinks = computed(() => typeFilter.value === 'links'
    ? pagedLinkRows.value.flatMap(section => section.items)
    : pagedEntries.value.flatMap(section => section.items.flatMap(entry => entry.kind === 'link' ? [entry.row] : [])),
)
const hasMoreLibraryItems = computed(() => pageLimit.value < (
    typeFilter.value === 'links' ? renderedLinkRows.value.length : libraryEntries.value.length
))

function loadMoreLibraryItems(): void {
    if (hasMoreLibraryItems.value) pageLimit.value += TALOS_LIBRARY_PAGE_SIZE
}

/** The pagination footer is a direct child of the actual, bounded screen scroller. */
function bindLibraryPagination(node: Element | ComponentPublicInstance | null): void {
    libraryScroller.value = node instanceof HTMLElement ? node.parentElement : null
}

const { reset: resetInfiniteScroll } = useInfiniteScroll(libraryScroller, loadMoreLibraryItems, {
    distance: 400,
    canLoadMore: () => hasMoreLibraryItems.value,
})
watch([query, typeFilter, sortOrder, groupByChat], () => {
    pageLimit.value = TALOS_LIBRARY_PAGE_SIZE
    if (libraryScroller.value) libraryScroller.value.scrollTop = 0
    resetInfiniteScroll()
})

const thumbnails = useTalosLibraryThumbnails(pagedFiles, {
    readBytes: (fileId) => attachments.previewBytes(fileId),
})
const { icons: sourceIcons } = useTalosSourceCardIcons(
    computed(() => pagedLinks.value.map(row => row.url)),
    { backfill: true },
)

const hasVisibleLibraryItems = computed(() => (
    (typeFilter.value !== 'links' && filteredFiles.value.length > 0)
    || renderedLinkRows.value.length > 0
))

/**
 * È il filtro a nascondere, o non c'è proprio niente?
 *
 * ⛔ Due assenze diverse, e solo la prima si può annullare. Prima erano la
 * stessa schermata, e chi aveva appena cercato una parola sbagliata vedeva
 * l'introduzione della Libreria vuota — cioè gli veniva detto che i suoi file
 * non erano mai esistiti.
 */
const libreriaFiltrata = computed(() => query.value.trim() !== '' || typeFilter.value !== 'all')

/** La via d'uscita dallo stato vuoto quando è il filtro a nascondere. */
function pulisciFiltri(): void {
    query.value = ''
    typeFilter.value = 'all'
}

/**
 * The selection can only ever mean what is on screen.
 *
 * SF-critic 2026-07-26: the type chips stay live during selection mode. Select
 * All (20 files), then tap "Images" — three tiles remain, the bar still reads
 * "20 selected", and Delete removed all twenty including the seventeen the user
 * could no longer see. The composable already forgets rows that disappear; it
 * just was not being told when the filter, rather than a deletion, removed them.
 */
watch(visibleIds, (ids) => {
    if (bulk.active.value) bulk.reconcile(ids)
})

/**
 * Links are addresses, not tiles, so they carry no checkbox. Leaving selection
 * mode running over them would put "3 selected" above rows that show no sign of
 * being selected, with a Delete that acts on files the user cannot see — the
 * same lie the type chips used to tell before they were reconciled.
 */
watch(typeFilter, (value) => {
    if (value === 'links' && bulk.active.value) bulk.exit()
})

/**
 * ── U-14: IL MOVIMENTO DELLA LIBRERIA ───────────────────────────────────────
 *
 * Quattro cose, le stesse delle Note, e nessuna decorativa: ognuna risponde a
 * una domanda che senza movimento resta senza risposta.
 *
 *   1. il filo sotto il filtro attivo SCIVOLA   → da dove sono arrivato
 *   2. le schede si riordinano invece di saltare → dov'è finita quella che
 *      stavo guardando quando ho cambiato vista o filtro
 *   3. una scheda ENTRA                          → quali sono comparse adesso
 *   4. l'onda parte dal dito                     → ti ho sentito
 *
 * ⛔ Nessuna durata è scritta qui: tutte passano dai token del motore
 * (`--talos-motion-calm-*`) e dalle sue categorie, quindi le quattro
 * disattivazioni — riduzione di sistema, interruttore, profilo, categoria —
 * continuano a decidere. Inventario e numeri misurati in
 * `.claude/MOTION-MOCKUP-2026-09-11.md`.
 *
 * ⛔ Due strisce vicine con lo stesso filo: il selettore di vista e i filtri.
 * Se una scivolasse e l'altra no, si leggerebbero come due grammatiche diverse
 * nella stessa schermata — è la ragione per cui il mockup le elenca insieme.
 */
const gruppoVista = ref<HTMLElement | null>(null)
const gruppoFiltri = ref<HTMLElement | null>(null)
useTalosSlidingIndicator(gruppoVista, viewMode)
useTalosSlidingIndicator(gruppoFiltri, typeFilter)

/** L'onda al tocco, sui controlli disegnati qui. */
const onda = useTalosTouchWave()

/**
 * ── LA GRIGLIA ──────────────────────────────────────────────────────────────
 *
 * ⛔ Le colonne le decide la LARGHEZZA MINIMA LEGGIBILE DI UNA MINIATURA, non un
 * numero. Il mockup ne fissa 3 (2 sotto i 1100 px), ma l'owner ha già deciso il
 * contrario il 2026-08-06 dopo due correzioni sul tablet: nessuno conosce in
 * anticipo la larghezza di ogni riquadro di ogni dispositivo.
 *
 * ⛔ E qui il numero è PIÙ PICCOLO che nelle Note — è l'eccezione documentata
 * della Libreria. Una nota è un blocco di testo e vuole larghezza per essere
 * leggibile; una scheda della Libreria è un'IMMAGINE col nome sotto, e
 * un'immagine si riconosce anche piccola. Schede più strette vuol dire più
 * anteprime a colpo d'occhio, che è esattamente il motivo per cui esiste una
 * vista a griglia.
 *
 * `min(100%, …)` avvolge il `clamp` per la ragione che la documentazione
 * raccomanda: senza, su un riquadro più stretto del minimo la traccia sfonda il
 * contenitore e la pagina scorre in orizzontale
 * (https://css-tricks.com/auto-sizing-columns-css-grid-auto-fill-vs-auto-fit/ e
 * https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/Properties/grid-template-columns,
 * letti il 12/09/2026).
 *
 * Il `42%` è ciò che fa arrivare a **due colonne** su telefono e su tablet in
 * verticale — le stesse del mockup — senza che nessun numero di colonne sia
 * scritto qui.
 */
const CLASSE_GRIGLIA = 'mt-[var(--talos-space-card)] grid grid-cols-[repeat(auto-fill,minmax(min(100%,clamp(8.5rem,42%,13rem)),1fr))] items-start gap-[var(--talos-space-section)]'

/**
 * La griglia da misurare per sapere quanto dev'essere larga una miniatura.
 *
 * ⛔ Una funzione e non un `ref="..."`: le griglie sono una per sezione quando
 * si raggruppa per chat, e un ref semplice dentro un `v-for` diventa un ARRAY —
 * cioè non l'elemento che il composable si aspetta. Assegnare ogni volta va
 * bene: le schede di tutte le sezioni hanno la stessa larghezza, perché è la
 * stessa regola di griglia a deciderla.
 */
function assegnaMisura(el: Element | ComponentPublicInstance | null): void {
    if (!el) return
    const nodo = el instanceof Element ? el : (el.$el as unknown)
    if (nodo instanceof HTMLElement) thumbnails.misura.value = nodo
}

/**
 * L'entrata di una scheda, come attributi da applicare alla scheda o alla riga.
 *
 * Torna un oggetto vuoto oltre il tetto delle voci animate: dalla
 * diciassettesima in poi l'elemento non porta l'attributo d'intento, quindi
 * compare e basta. Una Libreria di duecento file che entrano tutti insieme non
 * è un'animazione, è un carico di lavoro.
 */
function entrata(indice: number): Record<string, unknown> {
    const stile = talosSfasamento(indice)
    if (!stile) return {}
    return { 'data-talos-motion-intent': 'message-insert', style: stile }
}

/**
 * ⛔ ENTRARE NELLA SELEZIONE — owner 14/09/2026: «Seleziona» non sta più in un
 * menu della pagina. Ci si entra con la PRESSIONE LUNGA su un file, o col TASTO
 * DESTRO del mouse; poi ogni tocco sceglie. È il gesto di Material 3 — «long
 * press the item to enter selection mode» —
 * https://m3.material.io/foundations/interaction/selection (letto il 2026-09-14).
 *
 * ⛔ Chrome su Android, alla pressione lunga, lancia ANCHE `contextmenu`; se lo
 * si blocca il click che segue viene soppresso, altrimenti arriva al rilascio
 * (https://bugzilla.mozilla.org/show_bug.cgi?id=1481923, letto il 2026-09-14).
 * Quindi il click dopo una pressione scattata si ignora per una finestra BREVE
 * dal rilascio, in entrambi i casi — e mai oltre: altrimenti il tocco dopo, quello
 * vero, andrebbe perso. Un dito che si sposta sta scorrendo, non premendo.
 *
 * Il ⋯ della scheda resta suo: una pressione che parte da un menu non seleziona.
 */
const PRESSIONE_LUNGA_MS = 500
const PRESSIONE_MOVIMENTO_PX = 10
const PRESSIONE_CLICK_IGNORATO_MS = 400
let pressione: { timer: number; x: number; y: number; scattata: boolean } | null = null
let ignoraTapFinoA = 0

function partitaDaUnMenu(event: Event): boolean {
    return Boolean((event.target as Element | null)?.closest?.('[aria-haspopup]'))
}
function selezionaDaGesto(fileId: string): void {
    if (!bulk.active.value) bulk.enter(fileId)
    else if (!bulk.isSelected(fileId)) bulk.toggle(fileId)
}
function annullaPressione(): void {
    if (pressione && pressione.timer !== 0) window.clearTimeout(pressione.timer)
    pressione = null
}
function iniziaPressione(file: TalosLocalVaultFile, event: PointerEvent): void {
    if (event.pointerType === 'mouse' || partitaDaUnMenu(event)) return
    annullaPressione()
    const corrente = { timer: 0, x: event.clientX, y: event.clientY, scattata: false }
    corrente.timer = window.setTimeout(() => {
        corrente.timer = 0
        corrente.scattata = true
        selezionaDaGesto(file.id)
    }, PRESSIONE_LUNGA_MS)
    pressione = corrente
}
function muoviPressione(event: PointerEvent): void {
    if (!pressione || pressione.timer === 0) return
    if (Math.hypot(event.clientX - pressione.x, event.clientY - pressione.y) > PRESSIONE_MOVIMENTO_PX) annullaPressione()
}
function finePressione(): void {
    if (pressione?.scattata) ignoraTapFinoA = Date.now() + PRESSIONE_CLICK_IGNORATO_MS
    annullaPressione()
}
function menuContestuale(file: TalosLocalVaultFile, event: Event): void {
    if (partitaDaUnMenu(event)) return
    event.preventDefault()
    if (pressione) {
        if (pressione.timer !== 0) window.clearTimeout(pressione.timer)
        pressione.timer = 0
        pressione.scattata = true
    }
    selezionaDaGesto(file.id)
}

function tapFile(file: TalosLocalVaultFile): void {
    // Il click che segue una pressione lunga appena scattata non è un tocco.
    if (Date.now() < ignoraTapFinoA) {
        ignoraTapFinoA = 0
        return
    }
    // In selection mode a tap PICKS. Opening a file from here would be a
    // different action wearing the same gesture.
    if (bulk.active.value) bulk.toggle(file.id)
    else void openFile(file)
}

async function confirmBulkDelete(): Promise<void> {
    if (actionBusy.value) return
    const ids = bulk.ids.value
    actionBusy.value = true
    feedback.value = ''
    try {
        const failed = await attachments.deleteVaultFiles(ids)
        /*
         * ⛔ La miniatura di un file eliminato si cancella DAL DISCO, non solo
         * dalla memoria. Finché vivevano in un object URL bastava revocarle;
         * ora stanno sotto la cache, e lasciarle lì vorrebbe dire che
         * «elimina» lascia dietro di sé un'immagine di ciò che è stato
         * eliminato — che è esattamente ciò che quel pulsante promette di non
         * fare. Solo quelle andate davvero: un file che ha resistito alla
         * cancellazione resta a schermo, e deve restarci con la sua anteprima.
         */
        for (const id of ids) {
            if (failed.includes(id)) continue
            await thumbnails.forget(id)
        }
        const gone = ids.length - failed.length
        const why = attachments.takeDeleteFailure()
        feedback.value = failed.length
            ? t('library.partialDelete', { deleted: gone, failed: failed.length, detail: why ?? '' })
            : t(gone === 1 ? 'library.deletedOne' : 'library.deletedMany', { count: gone })
        bulkDeleteOpen.value = false
        // Whatever survived stays selected; the rest must not linger as a count
        // of rows the user can no longer see.
        bulk.reconcile(attachments.vaultFiles.map((file) => file.id))
    } finally { actionBusy.value = false }
}

function isSelected(fileId: string): boolean {
    return attachments.items.some((item) => item.vaultFileId === fileId && item.status === 'authorized')
}
function requestDelete(file: TalosLocalVaultFile): void {
    deleteTarget.value = file
    deleteOpen.value = true
}
async function confirmDelete(): Promise<void> {
    const file = deleteTarget.value
    if (!file || actionBusy.value) return
    actionBusy.value = true
    feedback.value = ''
    try {
        await attachments.deleteVaultFile(file.id)
        await thumbnails.forget(file.id)
        feedback.value = t('library.fileDeleted', { name: file.display_name })
        deleteOpen.value = false
        deleteTarget.value = null
    } finally { actionBusy.value = false }
}

onMounted(async () => {
    await controller.init()
    await attachments.refreshVault()
})
/** Il foglio «Opzioni Libreria»: ordine e raggruppamento (owner 14/09/2026). */
const optionsOpen = ref(false)
const sortFilterOptions = computed(() => sortOptions.value.map((option) => ({
    ...option,
    testId: `talos-library-sort-${option.value}`,
})))
/** La stessa voce a riquadro del foglio del contesto in chat: un sistema solo. */
function sortOptionClass(selected: boolean): string {
    const base = 'talos-pressable flex min-h-12 w-full items-center gap-3 rounded-xl border px-3 text-left text-sm'
    return selected
        ? `${base} border-[var(--talos-accent)] bg-[var(--talos-accent-soft)] text-[var(--talos-text)]`
        : `${base} border-[var(--talos-border)] text-[var(--talos-muted)]`
}
function chooseSort(value: string): void {
    const found = sortOptions.value.find((option) => option.value === value)
    if (found) sortOrder.value = found.value
}

/**
 * ⛔ Owner 14/09/2026: un `.md` aperto dalla Libreria si legge FORMATTATO, col
 * renderer delle risposte in chat — non un secondo renderer Markdown, che prima o
 * poi disegnerebbe una tabella in un altro modo. «Testo» resta a un tocco: chi ha
 * scritto il file può voler vedere i segni. Pigro, come il visore dei PDF: chi non
 * apre mai un Markdown non ne paga un byte all'avvio.
 */
const ContenutoMarkdown = defineAsyncComponent(
    () => import('@/components/chat/TalosMobileMessageContent.vue'),
)
const docMarkdown = computed(() => {
    const file = docView.value
    if (!file) return false
    return file.media_type === 'text/markdown' || /\.(md|markdown)$/i.test(file.display_name)
})
const docReading = ref<'formatted' | 'text'>('formatted')
watch(() => docView.value?.id, () => { docReading.value = 'formatted' })
const docReadingOptions = computed(() => [
    { value: 'formatted', label: t('library.docFormatted'), testId: 'talos-library-doc-formatted' },
    { value: 'text', label: t('library.docText'), testId: 'talos-library-doc-text' },
])
function chooseDocReading(value: string): void {
    if (value === 'formatted' || value === 'text') docReading.value = value
}

// Owner 2026-09-14: scorrendo, il titolo si ripiega nella barra del foglio.
useTalosSheetTitle(() => t('library.title'))
</script>

<template>
    <TalosMobileScreen :title="t('library.title')" :eyebrow="t('library.contextVault')" sheet-background>
        <template #eyebrow-icon>
            <Database class="h-4 w-4 text-[var(--talos-accent)]" aria-hidden="true" />
        </template>

        <!-- ⛔ CHE POSTO È QUESTO — il titolo e una riga che dice cosa ci si mette.
             Owner 14/09/2026: titolo e sottotitolo restano; «Aggiungi file» non
             sta più accanto al titolo ma nella riga degli strumenti, con le
             altre cose che si fanno a questa pagina. -->
        <!-- ⛔ Owner 14/09: «il titolo è troppo attaccato» alla barra. Pad a 360 px: il titolo della
             Libreria partiva a 86 px, sotto il bordo della barra (91), quello di Note a 103 — le altre
             stazioni hanno `pt-[var(--talos-space-section)]` sul loro contenitore, questa no. -->
        <TalosMobilePageHeader
            class="pt-[var(--talos-space-section)]"
            :title="t('library.title')"
            :subtitle="t('library.subtitle')"
        >
            <template #action>
                <Button
                    v-if="!isTablet"
                    type="button"
                    data-testid="talos-library-add"
                    :aria-label="t('library.addFile')"
                    :disabled="actionBusy"
                    class="talos-pressable talos-wave-host shrink-0 rounded-[var(--talos-radius-control)] bg-[var(--talos-accent)] text-[var(--talos-accent-text)] hover:bg-[var(--talos-accent-hover)] size-12 p-0 disabled:opacity-60"
                    @click="addFiles"
                    @pointerdown="onda.onPointerDown"
                >
                    <Plus class="size-5" aria-hidden="true" />
                </Button>
            </template>
        </TalosMobilePageHeader>

        <!-- ⛔ LA RIGA DEGLI STRUMENTI — owner 14/09/2026: ricerca · vista ·
             opzioni · «Aggiungi file», su UNA riga. Il campo sta FUORI da ogni
             catena `v-if` che dipende dai risultati: dev'essere visibile anche
             quando la lista è vuota, perché è con la lista vuota che si cancella
             la ricerca.
             ⛔ `min-w-[8rem]`: sul telefono i quattro controlli stanno su una
             riga solo se il campo cede per primo; `flex-wrap` resta come rete
             per gli schermi più stretti. -->
        <div v-if="!bulk.active.value" class="mt-[var(--talos-space-section)] flex flex-wrap items-stretch gap-[var(--talos-space-inline)]">
            <label class="relative min-w-[8rem] flex-1">
                <Search class="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-[var(--talos-muted)]" aria-hidden="true" />
                <input
                    v-model="query"
                    type="search"
                    inputmode="search"
                    data-testid="talos-library-search"
                    :placeholder="t('library.searchLibrary')"
                    :aria-label="t('library.searchLibrary')"
                    class="min-h-12 w-full rounded-[var(--talos-radius-control)] border border-[var(--talos-border)] bg-[var(--talos-panel)] pl-9 pr-3 text-sm text-[var(--talos-text)] outline-none placeholder:text-[var(--talos-muted)] focus:border-[var(--talos-accent)]"
                >
            </label>

            <!-- ⛔ Un radiogroup e non due bottoni indipendenti: griglia ed
                 elenco sono ALTERNATIVE, e dirlo è ciò che le rende
                 comprensibili a chi naviga con lo screen reader.
                 Owner 14/09/2026: la voce scelta si riconosce SOLO dal filo
                 ambra che scivola — niente fondo chiaro sotto l'icona. -->
            <div
                ref="gruppoVista"
                role="radiogroup"
                :aria-label="t('library.viewLabel')"
                class="flex shrink-0 items-center rounded-[var(--talos-radius-control)] border border-[var(--talos-border)]"
            >
                <button
                    v-for="mode in ([['grid', t('library.grid'), LayoutGrid], ['list', t('library.list'), List]] as const)"
                    :key="mode[0]"
                    type="button"
                    role="radio"
                    :aria-checked="viewMode === mode[0]"
                    :aria-label="mode[1]"
                    :data-testid="`talos-library-view-${mode[0]}`"
                    :class="[
                        'talos-pressable talos-wave-host relative flex min-h-12 min-w-12 items-center justify-center rounded-[var(--talos-radius-control)] px-[var(--talos-space-control)] text-xs',
                        viewMode === mode[0] ? 'text-[var(--talos-text)]' : 'text-[var(--talos-muted)]',
                    ]"
                    @click="viewMode = mode[0]"
                    @pointerdown="onda.onPointerDown"
                >
                    <component :is="mode[2]" class="size-4" aria-hidden="true" />
                    <!-- U-14: `data-talos-indicator` è ciò che
                         `useTalosSlidingIndicator` cerca dentro il gruppo. Il
                         filo non sparisce e riappare: SCIVOLA da dov'era. -->
                    <span
                        v-if="viewMode === mode[0]"
                        data-talos-indicator
                        aria-hidden="true"
                        class="talos-calm-indicator absolute bottom-[5px] left-1/2 h-[2px] w-4 -translate-x-1/2 rounded-full bg-[var(--talos-accent)]"
                    />
                </button>
            </div>

            <!-- Ordine e raggruppamento: un foglio dal basso (owner 14/09/2026),
                 al posto del menu della pagina e del `<select>` nativo. -->
            <Button
                type="button"
                size="icon"
                variant="ghost"
                data-testid="talos-library-options"
                :aria-label="t('library.options')"
                aria-haspopup="dialog"
                :aria-expanded="optionsOpen"
                class="min-h-12 min-w-12 shrink-0 rounded-[var(--talos-radius-control)] border border-[var(--talos-border)]"
                @click="optionsOpen = true"
            >
                <SlidersHorizontal class="size-5" aria-hidden="true" />
            </Button>

            <!-- Sul tablet il pulsante dice cosa fa, nella riga strumenti. Sul telefono
                 sta accanto al titolo (owner 14/09). -->
            <Button
                v-if="isTablet"
                type="button"
                data-testid="talos-library-add"
                :aria-label="t('library.addFile')"
                :disabled="actionBusy"
                :class="[
                    'talos-pressable talos-wave-host shrink-0 rounded-[var(--talos-radius-control)] bg-[var(--talos-accent)] text-[var(--talos-accent-text)] hover:bg-[var(--talos-accent-hover)] disabled:opacity-60',
                    'min-h-12 gap-2 px-5 text-sm font-medium',
                ]"
                @click="addFiles"
                @pointerdown="onda.onPointerDown"
            >
                <Plus class="size-5" aria-hidden="true" />
                <span>{{ t('library.addFile') }}</span>
            </Button>
        </div>

        <!-- Selection bar: replaces the search row while the mode is on, so the
             screen has ONE meaning at a time. -->
        <div
            v-if="bulk.active.value"
            data-testid="talos-library-selection-bar"
            class="mt-[var(--talos-space-section)] flex items-center gap-1 rounded-[var(--talos-radius-control)] border border-[var(--talos-border)] bg-[var(--talos-panel)] py-1 pl-1 pr-2"
        >
            <Button type="button" size="icon" variant="ghost" class="min-h-12 min-w-12 rounded-full" :aria-label="t('library.cancelSelection')" @click="bulk.exit()"><X class="size-4" aria-hidden="true" /></Button>
            <span class="text-sm font-medium">{{ t(bulk.count.value === 1 ? 'library.selectedOne' : 'library.selected', { count: bulk.count.value }) }}</span>
            <Button type="button" variant="ghost" size="sm" class="ml-auto min-h-12" @click="bulk.selectAll(visibleIds)">
                {{ bulk.allSelected(visibleIds) ? t('common.none') : t('library.all') }}
            </Button>
            <Button
                type="button"
                size="icon"
                variant="ghost"
                class="min-h-12 min-w-12 rounded-full text-[var(--talos-danger)]"
                data-testid="talos-library-bulk-delete"
                :aria-label="t('library.deleteSelectedFiles')"
                :disabled="bulk.count.value === 0 || actionBusy"
                @click="bulkDeleteOpen = true"
            ><Trash2 class="size-4" aria-hidden="true" /></Button>
        </div>

        <!--
            ⛔ COSA STO GUARDANDO — la striscia dei filtri del mockup: Tutto ·
            File · Immagini · Link, con un filo d'accento sotto la voce attiva.

            Resta `TalosThemedFilter` e non quattro bottoni scritti a mano: è la
            grammatica condivisa di tutta l'app — un `radiogroup` vero, una sola
            fermata col Tab, le frecce che scelgono — e riscriverla qui per
            ottenere un altro aspetto sarebbe la quinta copia sbagliata di un
            controllo che è stato unificato apposta. Cambia solo il VESTITO,
            attraverso `optionClass` e lo slot.

            ⛔ Il filo dell'indicatore vive nello slot, e il gruppo che
            `useTalosSlidingIndicator` misura è il `div` qui intorno: il
            composable cerca `[data-talos-indicator]` DENTRO l'elemento che gli
            si dà, non ha bisogno che sia lui il `radiogroup`.

            ⛔ L'onda al tocco qui NON c'è, e va detto perché: `useTalosTouchWave`
            legge `event.currentTarget`, quindi va legata al bottone stesso —
            e i bottoni li disegna il primitivo condiviso. Aggiungergli un
            passaggio per `pointerdown` toccherebbe anche Attività, Memoria e
            Ricerca, dove in questo momento stanno lavorando altri. L'onda resta
            sui controlli scritti qui (vista, «Aggiungi file») e sulle schede.
        -->
        <div ref="gruppoFiltri" class="mt-[var(--talos-space-card)]">
            <TalosThemedFilter
                group-class="flex min-h-12 items-center gap-[var(--talos-space-inline)] overflow-x-auto border-b border-[var(--talos-border)] [scrollbar-width:none]"
                :model-value="typeFilter"
                :options="typeFilterOptions"
                :group-label="t('library.filterByType')"
                :option-class="typeFilterOptionClass"
                @update:model-value="chooseTypeFilter"
            >
                <template #option="{ option, selected }">
                    <span>{{ option.label }}</span>
                    <!-- UI-111: il numero della scheda, come nelle Chat (`ChatsScreen.vue:914`) -->
                    <small class="text-2xs tabular-nums">{{ (option as { count?: number }).count }}</small>
                    <span
                        v-if="selected"
                        data-talos-indicator
                        aria-hidden="true"
                        class="talos-calm-indicator absolute bottom-0 left-[var(--talos-space-control)] right-[var(--talos-space-control)] h-[2px] rounded-full bg-[var(--talos-accent)]"
                    />
                </template>
            </TalosThemedFilter>
        </div>

        <!-- ⛔ QUANTI SONO. Owner 14/09/2026: il conteggio resta; la riga
             «Contesto Libreria globale: …» e l'ordinamento nativo se ne vanno —
             l'ordine sta nel foglio delle opzioni. -->
        <p
            role="status"
            aria-live="polite"
            data-testid="talos-library-count"
            class="flex min-h-12 items-center text-xs text-[var(--talos-muted)]"
        >
            <!-- UI-111 (owner 29/10 sera, «69 file»): il conteggio come le altre sezioni a elenco -->
            {{ t('library.countFiles', { count: logicalLibraryItemCount }) }}
        </p>

        <div v-if="attachments.vaultError.value" role="alert" class="mb-3 flex items-center gap-2 rounded-md border border-[var(--talos-danger-border)] bg-[var(--talos-danger-soft)] p-3 text-sm text-[var(--talos-danger)]">
            <AlertTriangle class="size-4 shrink-0" aria-hidden="true" />
            <span class="min-w-0 flex-1">{{ attachments.vaultError.value }}</span>
            <Button type="button" size="icon" variant="ghost" class="min-h-12 min-w-12" :aria-label="t('library.retryLibrary')" @click="attachments.refreshVault()"><RefreshCw class="size-4" aria-hidden="true" /></Button>
        </div>

        <!--
            Owner 2026-07-30: the standalone link list that used to sit here is
            gone. It rendered BEFORE the branch chain, as a plain ungrouped list,
            which is exactly why `All` never got the grouping or the grid while
            the `Links` chip did. Links are entries in the one section loop now.
        -->
        <!-- owner 29/10 sera (mockup «Caricamenti vivi» v6, «Quella della Chat ovunque»): la Libreria che aspetta vuota ha la carta della Chat -->
        <TalosAttesaCarta
            v-if="attachments.vaultLoading.value && attachments.vaultFiles.length === 0"
            testid="talos-library-loading"
            :testo="t('library.loadingLibrary')"
        />

        <!--
            ⛔ DUE ASSENZE DIVERSE, DUE FRASI DIVERSE — e solo la seconda si può
            annullare. «Non c'è ancora niente» e «il filtro lo nasconde» sono
            due stati differenti, e mostrare la stessa frase per entrambi
            significa lasciare chi guarda a chiedersi se i suoi file siano
            spariti.

            ⛔ L'intro lunga NON è più qui (owner U-20). Diceva in tre righe
            come funziona la Libreria, ogni volta, a chi la Libreria l'ha già
            aperta: il posto di una spiegazione è dove si spiega, non nello
            spazio dove dovrebbero esserci i file. Resta il titolo dello stato
            vuoto, che è un invito ad agire.
        -->
        <div
            v-else-if="!hasVisibleLibraryItems"
            :data-testid="libreriaFiltrata ? 'talos-library-no-matches' : 'talos-library-empty'"
            role="status"
            class="flex flex-1 flex-col items-center justify-center gap-[var(--talos-space-inline)] py-[calc(var(--talos-space-page)*2)] text-center"
        >
            <!-- U-14: il disegno SI TRACCIA, una volta sola. È l'unico
                 movimento della pagina che non risponde a un dito, ed è
                 giustificato: uno spazio bianco fermo si legge come un guasto,
                 un tratto che si disegna dice «qui non c'è ancora niente». -->
            <svg
                class="talos-calm-line-art mb-[var(--talos-space-section)] h-[132px] w-[140px] text-[var(--talos-border-strong)]"
                viewBox="0 0 150 140"
                aria-hidden="true"
            >
                <g fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">
                    <!-- Tre volumi affiancati: è l'icona della Libreria del
                         mockup (`app.js:21`), non un foglio come nelle Note. -->
                    <path data-talos-draw d="M26 30h22v84H26zM54 30h22v84H54z" />
                    <path data-talos-draw class="stroke-[var(--talos-accent-border)]" d="M84 36l20-5 19 81-20 5Z" />
                    <path data-talos-draw d="M18 122h110" />
                </g>
            </svg>
            <h2 class="max-w-[27ch] text-xl font-medium leading-[1.5] tracking-[-0.02em] text-[var(--talos-text)]">
                {{ libreriaFiltrata ? t('library.noMatchesTitle') : t('library.emptyTitle') }}
            </h2>
            <p class="max-w-[38ch] text-sm leading-[1.7] text-[var(--talos-muted)]">
                <template v-if="query.trim()">{{ t('library.noMatchQuery', { query }) }}</template>
                <template v-else-if="typeFilter === 'links'">{{ t('library.noLinks') }}</template>
                <template v-else-if="typeFilter !== 'all'">{{ t('library.noType') }}</template>
                <template v-else>{{ t('library.emptyBody') }}</template>
            </p>
            <!-- Uno stato vuoto è un invito ad agire, e la via d'uscita è quella
                 che RIPARA la situazione in cui si è: togliere il filtro se è il
                 filtro a nascondere, aggiungere il primo file se non ce ne sono. -->
            <Button
                type="button"
                :data-testid="libreriaFiltrata ? 'talos-library-clear-filters' : 'talos-library-empty-add'"
                :disabled="actionBusy"
                class="talos-pressable mt-[var(--talos-space-section)] min-h-12 rounded-[var(--talos-radius-control)] bg-[var(--talos-accent)] px-5 text-xs text-[var(--talos-accent-text)] disabled:opacity-60"
                @click="libreriaFiltrata ? pulisciFiltri() : addFiles()"
            >
                {{ libreriaFiltrata ? t('library.clearFilters') : t('library.addFile') }}
            </Button>
        </div>

        <!-- LINKS: one row per saved result/page address, its dossier one tap away. -->
        <!--
            LINKS. Grouped by chat and switchable between grid and list, the same
            as files — owner 2026-07-30, where neither reached them because this
            branch never saw the code that does it. The grouping is genuinely
            shared (libraryGrouping.ts); the tile is not, because a file tile
            carries multi-select, an actions menu and a context pill that a link
            has no meaning for.
        -->
        <div v-else-if="typeFilter === 'links'" data-testid="talos-library-links" :aria-label="t('library.savedLinks')">
            <template v-for="section in pagedLinkRows" :key="section.title || 'all'">
                <TransitionGroup
                    v-if="viewMode === 'grid'"
                    tag="div"
                    role="list"
                    :class="CLASSE_GRIGLIA"
                    move-class="talos-calm-move"
                    leave-active-class="talos-calm-leave-active"
                    leave-to-class="talos-calm-leave-to"
                >
                    <TalosMobileSavedLinkTile
                        v-for="(row, indice) in section.items"
                        :key="row.url"
                        v-bind="entrata(indice)"
                        :row="row"
                        :favicon-url="sourceIcons[row.url] ?? null"
                        :origin-label="groupByChat ? linkOriginChat(row) : null"
                        :actions="linkActions(row)"
                        :actions-label="t('library.linkActionsFor', { title: row.title })"
                        @open-copy="openSavedCopy(row.fileId)"
                        @action="(action: string) => onLinkAction(row, action)"
                    />
                </TransitionGroup>

                <TransitionGroup
                    v-else
                    tag="div"
                    role="list"
                    class="flex flex-col gap-2"
                    move-class="talos-calm-move"
                    leave-active-class="talos-calm-leave-active"
                    leave-to-class="talos-calm-leave-to"
                >
                    <TalosMobileSavedLinkRow
                        v-for="(row, indice) in section.items"
                        :key="row.url"
                        v-bind="entrata(indice)"
                        :row="row"
                        :favicon-url="sourceIcons[row.url] ?? null"
                        :origin-label="groupByChat ? linkOriginChat(row) : null"
                        :actions="linkActions(row)"
                        :actions-label="t('library.linkActionsFor', { title: row.title })"
                        @open-copy="openSavedCopy(row.fileId)"
                        @action="(action: string) => onLinkAction(row, action)"
                    />
                </TransitionGroup>
            </template>
        </div>

        <!--
            One loop for both kinds. In `All` a section holds that chat's files
            AND its links (owner 2026-07-30, «tutto mescolato per chat»); under a
            type chip it holds only files, because a chip means the user asked
            for one kind. The cells stay two components — a file tile carries
            multi-select, an actions menu, a context pill and a generated badge
            that a link has no meaning for — but the grid and the section around
            them are shared, which is what stops one branch being fixed and the
            other forgotten.
        -->
        <template v-else v-for="section in pagedEntries" :key="section.title || 'all'">
            <!-- GRID: the tile opens; the same explicit More contract as list
                 carries attach/save/delete without hover-only behavior.

                 ⛔ U-14 — LE SCHEDE SI RIORDINANO, NON SALTANO. Il FLIP è il
                 mestiere della classe `move` di `<TransitionGroup>`: si dichiara
                 la transizione, la geometria la calcola lui. `tag="div"` tiene
                 il contenitore com'era, col suo ruolo e il suo nome. -->
            <TransitionGroup
                v-if="viewMode === 'grid'"
                :ref="(el) => assegnaMisura(el)"
                tag="div"
                role="list"
                data-testid="talos-library-grid"
                :class="CLASSE_GRIGLIA"
                :aria-label="t('library.libraryFiles')"
                move-class="talos-calm-move"
                leave-active-class="talos-calm-leave-active"
                leave-to-class="talos-calm-leave-to"
            >
                <template v-for="(entry, indice) in section.items" :key="entry.key">
                    <TalosMobileLibraryFileTile
                        v-if="entry.kind === 'file'"
                        v-bind="entrata(indice)"
                        :file="entry.file"
                        :thumbnail-url="thumbnails.url(entry.file)"
                        :thumbnail-state="thumbnails.state(entry.file)"
                        :selecting="bulk.active.value"
                        :selected="bulk.isSelected(entry.file.id)"
                        :generated="parseVaultOrigin(entry.file.metadata) === 'generated'"
                        :generated-label="t('library.generated')"
                        :origin-label="groupByChat ? originChat(entry.file) : null"
                        :excluded-label="fileExcludedLabel(entry.file)"
                        class="select-none [-webkit-touch-callout:none]"
                        @pointerdown="(event: PointerEvent) => iniziaPressione(entry.file, event)"
                        @pointermove="muoviPressione"
                        @pointerup="finePressione"
                        @pointercancel="finePressione"
                        @pointerleave="finePressione"
                        @contextmenu="(event: Event) => menuContestuale(entry.file, event)"
                        :actions-label="t('library.fileActionsFor', { name: entry.file.display_name })"
                        :actions="fileActions(entry.file)"
                        :tap-label="t(bulk.active.value ? 'library.selectNamed' : 'library.openNamed', { name: entry.file.display_name })"
                        @tap="tapFile(entry.file)"
                        @action="(action, checked) => onFileAction(entry.file, action, checked)"
                    />
                    <TalosMobileSavedLinkTile
                        v-else
                        v-bind="entrata(indice)"
                        :row="entry.row"
                        :favicon-url="sourceIcons[entry.row.url] ?? null"
                        :origin-label="groupByChat ? linkOriginChat(entry.row) : null"
                        :actions="linkActions(entry.row)"
                        :actions-label="t('library.linkActionsFor', { title: entry.row.title })"
                        @open-copy="openSavedCopy(entry.row.fileId)"
                        @action="(action: string) => onLinkAction(entry.row, action)"
                    />
                </template>
            </TransitionGroup>

            <!-- LIST — stessa entrata scaglionata e stesso FLIP della griglia:
                 passare da schede a righe deve far VEDERE dove è finita quella
                 che si stava guardando, non ridisegnare tutto da capo. -->
            <TransitionGroup
                v-else
                tag="div"
                class="space-y-1"
                role="list"
                :aria-label="t('library.libraryFiles')"
                move-class="talos-calm-move"
                leave-active-class="talos-calm-leave-active"
                leave-to-class="talos-calm-leave-to"
            >
                <template v-for="(entry, indice) in section.items" :key="entry.key">
                    <TalosMobileSavedLinkRow
                        v-if="entry.kind === 'link'"
                        v-bind="entrata(indice)"
                        :row="entry.row"
                        :favicon-url="sourceIcons[entry.row.url] ?? null"
                        :origin-label="groupByChat ? linkOriginChat(entry.row) : null"
                        :actions="linkActions(entry.row)"
                        :actions-label="t('library.linkActionsFor', { title: entry.row.title })"
                        @open-copy="openSavedCopy(entry.row.fileId)"
                        @action="(action: string) => onLinkAction(entry.row, action)"
                    />
                    <TalosMobileLibraryFileRow
                        v-else
                        v-bind="entrata(indice)"
                        :data-vault-file-id="entry.file.id"
                        :file="entry.file"
                        :thumbnail-url="thumbnails.url(entry.file)"
                        :selection-mode="bulk.active.value"
                        :selected="bulk.isSelected(entry.file.id)"
                        :open-label="t(bulk.active.value ? 'library.selectNamed' : 'library.openNamed', { name: entry.file.display_name })"
                        @open="tapFile(entry.file)"
                        class="select-none [-webkit-touch-callout:none]"
                        @pointerdown="(event: PointerEvent) => iniziaPressione(entry.file, event)"
                        @pointermove="muoviPressione"
                        @pointerup="finePressione"
                        @pointercancel="finePressione"
                        @pointerleave="finePressione"
                        @contextmenu="(event: Event) => menuContestuale(entry.file, event)"
                >
                    <template #meta>
                        <span class="min-w-0 truncate">
                            <template v-for="(pezzo, posto) in fileCaption(entry.file)" :key="pezzo.text">
                                <span v-if="posto > 0" aria-hidden="true"> · </span><span
                                    :data-testid="pezzo.testId"
                                    :class="pezzo.accent ? 'text-[var(--talos-accent)]' : ''"
                                >{{ pezzo.text }}</span>
                            </template>
                        </span>
                    </template>
                    <template #actions>
                        <TalosRowActions
                            v-if="!bulk.active.value"
                            :label="t('library.fileActionsFor', { name: entry.file.display_name })"
                            :test-id="`talos-library-actions-${entry.file.id}`"
                            :items="fileActions(entry.file)"
                            @select="(action, checked) => onFileAction(entry.file, action, checked)"
                        />
                    </template>
                    </TalosMobileLibraryFileRow>
                </template>
            </TransitionGroup>
        </template>

        <div v-show="hasMoreLibraryItems" :ref="bindLibraryPagination" class="flex justify-center py-4">
            <Button
                v-if="hasMoreLibraryItems"
                type="button"
                variant="outline"
                data-testid="talos-library-load-more"
                class="min-h-12"
                @click="loadMoreLibraryItems"
            >{{ t('library.loadMore') }}</Button>
        </div>
        <p class="sr-only" role="status" aria-live="polite">{{ feedback }}</p>
    </TalosMobileScreen>

    <!-- Image lightbox -->
    <Teleport to="body">
        <!--
            One viewer, mounted here and in the chat's own library. Owner
            2026-07-30: the two used to be written separately and had different
            buttons — Attach and Delete existed here and not there. They cannot
            drift again, because there is only one of them.
        -->
        <TalosMobileImageViewer
            v-if="lightboxUrl && lightboxFile"
            :src="lightboxUrl"
            :name="lightboxFile.display_name"
            :can-attach="!isSelected(lightboxFile.id)"
            :can-save="lightboxFile.status === 'available'"
            can-delete
            :busy="actionBusy"
            :saving="savingFileId !== null"
            :save-test-id="`talos-library-save-overlay-${lightboxFile.id}`"
            :origin="lightboxOrigin"
            can-open-origin-chat
            @open-origin-chat="openOriginChat"
            @attach="attachFromOverlay(lightboxFile)"
            @save="saveFileToDevice(lightboxFile)"
            @delete="deleteFromLightbox"
            @close="closeLightbox"
        />
    </Teleport>

    <!-- Document text viewer -->
    <Teleport to="body">
        <!--
            ⛔ Il visore dei PDF: lo stesso che monta la scheda azione, mai un
            secondo. «I due component devono essere esattamente identici con gli
            stessi controlli» — owner, almeno due volte.
        -->
        <VisualizzatorePdf
            v-if="pdfView"
            :percorso="pdfView.private_uri"
            :nome="pdfView.display_name"
            @chiudi="pdfView = null"
        />

        <div v-if="docView" data-testid="talos-library-doc" role="dialog" aria-modal="true" :aria-label="docView.display_name" tabindex="-1" class="fixed inset-0 z-[95] flex flex-col bg-[var(--talos-window-bg,var(--talos-background))] pt-[max(1rem,env(safe-area-inset-top))] text-[var(--talos-text)] outline-none" @keydown.escape="docView = null">
            <header class="flex items-center gap-1 border-b border-[var(--talos-border)] px-3 pb-2">
                <FileText class="size-4 shrink-0 text-[var(--talos-accent)]" aria-hidden="true" />
                <span class="min-w-0 flex-1 truncate text-sm font-semibold">{{ docView.display_name }}</span>
                <button v-if="docSourceUrl" type="button" data-testid="talos-library-doc-open-source" :aria-label="t('library.openOriginalPage')" class="talos-pressable flex size-12 items-center justify-center rounded-full" @click="openLink(docSourceUrl)"><ExternalLink class="size-5 text-[var(--talos-accent)]" aria-hidden="true" /></button>
                <!--
                    ⛔ Owner 2026-08-27 — «un pulsante vedi codice per
                    switchare»: qui è il contrario, «vedi come pagina», perché
                    aprendo il file questo schermo (il codice) è già quello che
                    resta sotto se il rendering fallisce o la persona torna
                    indietro dalla WebView isolata — il codice non ha bisogno
                    di un pulsante per mostrarsi, ce l'ha già davanti.
                -->
                <button v-if="docView.media_type === 'text/html'" type="button" data-testid="talos-library-doc-view-as-page" :aria-label="t('library.viewAsPage')" class="talos-pressable flex size-12 items-center justify-center rounded-full" @click="renderArtifactFile(docView)"><Eye class="size-5 text-[var(--talos-accent)]" aria-hidden="true" /></button>
                <button v-if="docView.status === 'available' && !isSelected(docView.id)" type="button" :aria-label="t('library.attachNamedToMessage', { name: docView.display_name })" :disabled="actionBusy" class="talos-pressable flex size-12 items-center justify-center rounded-full" @click="attachFromOverlay(docView)"><Paperclip class="size-5 text-[var(--talos-accent)]" aria-hidden="true" /></button>
                <button
                    v-if="docView.status === 'available'"
                    type="button"
                    :data-testid="`talos-library-save-overlay-${docView.id}`"
                    :aria-label="t('library.saveNamedToDevice', { name: docView.display_name })"
                    :disabled="savingFileId !== null"
                    class="talos-pressable flex size-12 items-center justify-center rounded-full text-[var(--talos-accent)] disabled:opacity-50"
                    @click="saveFileToDevice(docView)"
                ><Download class="size-5" aria-hidden="true" /></button>
                <button type="button" :aria-label="t('library.deleteNamed', { name: docView.display_name })" class="talos-pressable flex size-12 items-center justify-center rounded-full text-[var(--talos-danger)]" @click="deleteFromDoc"><Trash2 class="size-5" aria-hidden="true" /></button>
                <button type="button" :aria-label="t('common.close')" class="talos-pressable flex size-12 items-center justify-center rounded-full" @click="docView = null"><X class="size-5" aria-hidden="true" /></button>
            </header>
            <div class="min-h-0 flex-1 overflow-auto p-4">
                <TalosMobileFileOriginCard
                    v-if="docOrigin"
                    :card="docOrigin"
                    can-open-chat
                    class="mb-3"
                    @open-chat="openOriginChat"
                />
                <div v-if="docText && docMarkdown" class="mb-3">
                    <TalosThemedFilter
                        group-class="inline-flex min-h-12 items-center gap-[var(--talos-space-inline)] border-b border-[var(--talos-border)]"
                        :model-value="docReading"
                        :options="docReadingOptions"
                        :group-label="t('library.docReadingMode')"
                        :option-class="typeFilterOptionClass"
                        @update:model-value="chooseDocReading"
                    >
                        <template #option="{ option, selected }">
                            <span>{{ option.label }}</span>
                            <span
                                v-if="selected"
                                aria-hidden="true"
                                class="absolute bottom-0 left-[var(--talos-space-control)] right-[var(--talos-space-control)] h-[2px] rounded-full bg-[var(--talos-accent)]"
                            />
                        </template>
                    </TalosThemedFilter>
                </div>
                <ContenutoMarkdown v-if="docText && docMarkdown && docReading === 'formatted'" :content="docText" />
                <pre v-else-if="docText" class="whitespace-pre-wrap break-words font-sans text-sm leading-6">{{ docText }}</pre>
                <p v-else class="text-sm text-[var(--talos-muted)]">{{ t('library.noPreviewText') }}</p>
            </div>
        </div>
    </Teleport>

    <!--
        OPZIONI LIBRERIA — owner 14/09/2026: ordine e raggruppamento restano, in un
        foglio dal basso fatto coi pezzi dell'app (`TalosMobileComposerSheet`,
        `TalosThemedFilter`, `TalosThemedSwitch`) — mai più un `<select>` nativo col
        radio turchese di Android. Il foglio resta aperto dopo una scelta: le due
        cose si regolano insieme.
    -->
    <TalosMobileComposerSheet
        v-if="optionsOpen"
        :title="t('library.options')"
        testid="talos-library-options-sheet"
        @close="optionsOpen = false"
    >
        <section>
            <h3 class="text-sm font-medium text-[var(--talos-text)]">{{ t('library.sortLabel') }}</h3>
            <TalosThemedFilter
                group-class="mt-2 grid gap-2"
                :model-value="sortOrder"
                :options="sortFilterOptions"
                :group-label="t('library.sortLabel')"
                :option-class="sortOptionClass"
                @update:model-value="chooseSort"
            >
                <template #option="{ option, selected }">
                    <span class="min-w-0 flex-1">{{ option.label }}</span>
                    <Check v-if="selected" class="size-4 shrink-0 text-[var(--talos-accent)]" aria-hidden="true" />
                </template>
            </TalosThemedFilter>
        </section>
        <div class="flex min-h-12 items-center justify-between gap-3 border-t border-[var(--talos-border)] pb-2 pt-3 text-sm text-[var(--talos-text)]">
            <span>{{ t('library.groupByChat') }}</span>
            <TalosThemedSwitch
                :model-value="groupByChat"
                :aria-label="t('library.groupByChat')"
                test-id="talos-library-group-by-chat"
                @update:model-value="groupByChat = $event"
            />
        </div>
    </TalosMobileComposerSheet>

    <TalosMobileConfirmDialog
        v-if="deleteOpen"
        :title="t('library.deleteFileTitle')"
        :description="t('library.deleteFileDescription', { name: deleteTarget?.display_name ?? '' })"
        @close="actionBusy ? undefined : deleteOpen = false"
    >
        <template #footer>
            <Button type="button" variant="outline" :disabled="actionBusy" class="min-h-12" @click="deleteOpen = false">{{ t('common.cancel') }}</Button>
            <Button type="button" :disabled="actionBusy" class="min-h-12 border border-[var(--talos-danger-border)] bg-[var(--talos-danger-soft)] text-[var(--talos-danger)]" @click="confirmDelete">{{ t('library.deleteFile') }}</Button>
        </template>
    </TalosMobileConfirmDialog>

    <TalosMobileConfirmDialog
        v-if="bulkDeleteOpen"
        :title="t('library.deleteSelectedTitle')"
        :description="bulkDeleteDescription()"
        @close="actionBusy ? undefined : bulkDeleteOpen = false"
    >
        <template #footer>
            <Button type="button" variant="outline" :disabled="actionBusy" class="min-h-12" @click="bulkDeleteOpen = false">{{ t('common.cancel') }}</Button>
            <Button type="button" data-testid="talos-library-bulk-delete-confirm" :disabled="actionBusy" class="min-h-12 border border-[var(--talos-danger-border)] bg-[var(--talos-danger-soft)] text-[var(--talos-danger)]" @click="confirmBulkDelete">
                <LoaderCircle v-if="actionBusy" class="size-4 animate-spin" aria-hidden="true" />
                {{ actionBusy ? t('chat.deleting') : t('common.delete') }}
            </Button>
        </template>
    </TalosMobileConfirmDialog>
</template>
