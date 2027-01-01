<script setup lang="ts">
/**
 * B18 · File presenti sul dispositivo e ricerca Hugging Face.
 * In questo elenco la rimozione interessa soltanto il file selezionato.
 */
import { computed, nextTick, onMounted, onUnmounted, ref, useId, watch } from 'vue'
import { ArrowRight, Cpu, HardDrive, Search } from '@lucide/vue'
import { RouterLink, useRouter } from 'vue-router'
import { useTalosI18n } from '@/i18n'
import {
    talosLocalModels,
    talosLoadLocalCatalogue,
    talosLoadMoreLocalModels,
    talosRefreshHuggingFaceToken,
    talosRefreshLeftovers,
    talosSearchLocalModels,
    talosSetBrowseFilters,
    talosSetBrowseTab,
    talosSetBrowseWeightBand,
    talosSetLocalModelSort,
} from '@/stores/localModels'
import {
    talosCancelManagedModelTransfer,
    talosPauseManagedModelTransfer,
    talosResumeManagedModelTransfer,
    talosRetainModelTransferObserver,
} from '@/stores/modelTransfers'
import { talosDiscardModelTransfer } from '@/services/modelTransfer'
import { talosEliminaModelloLocale } from '@/lib/models/eliminaModelloLocale'
import { talosRinominaModelloLocale } from '@/lib/models/rinominaModelloLocale'
import { talosLocalInstalledModels, type TalosLocalModelFile } from '@/services/localEngine'
import { talosModelImportFailure, talosOnModelImportProgress, talosPickModelFromDevice } from '@/services/modelImport'
import { writeTalosClipboardText } from '@/services/clipboard'
import { useSettingsStore } from '@/stores/settings'
import { useChatController } from '@/stores/chatController'
import { talosLocalWarmState } from '@/lib/models/localWarmState'
import { talosOnlyModelFiles, talosSortInstalledModels } from '@/lib/models/installedModels'
import { talosAnnounceLocalCatalogueChange, talosOnLocalCatalogueChange } from '@/lib/models/localCatalogueSignal'
import { talosApplyBrowseFilters, type TalosBrowseFilterId } from '@/lib/models/browseFilters'
import { talosModelPassesWeightBand, type TalosWeightBandId } from '@/lib/models/weightFilter'
import type { TalosHuggingFaceModel, TalosHuggingFaceSort } from '@/lib/models/huggingFace'
import { talosFormatBytes } from '@/lib/models/presentation'
import {
    TALOS_PAGE_WEIGHTS,
    talosBrowseRowJudgement,
    talosMemoryFit,
    talosPageWeightBands,
    talosReadableModelName,
    talosRepoIdFromPath,
} from '@/lib/models/localModelsPage'
import TalosModelFitBar from '@/components/talos/models/TalosModelFitBar.vue'
import TalosMobileLocalModelRow from '@/components/talos/models/TalosMobileLocalModelRow.vue'
import TalosLmpSheet from '@/components/talos/models/TalosLmpSheet.vue'
import { TalosLmpIcon } from '@/components/talos/models/lmpIcons'
import {
    talosLmpCanPause,
    talosLmpCanResume,
    talosLmpEta,
    talosLmpIndeterminate,
    talosLmpOfTotal,
    talosLmpPercent,
    talosLmpPhaseText,
    type TalosLmpTransfer,
} from '@/components/talos/models/lmpTransfer'
import { useTalosModelMemory } from '@/components/talos/models/useTalosModelMemory'
import { talosUseLocalModel } from '@/components/talos/models/usaModelloLocale'
import type { TalosMobileModelProfileView } from '@/components/chat/mobileChatTypes'
import './localModelsPage.css'

const { t, locale } = useTalosI18n()
const store = talosLocalModels
const { judged, spareOpen } = useTalosModelMemory()
const settings = useSettingsStore()
const chat = useChatController()
const router = useRouter()
const fmt = (bytes: number) => talosFormatBytes(bytes, locale.value)

/* ---------------- le schede ---------------- */
const uid = useId()
const tab = computed(() => store.browseTab === 'hub' ? 'hub' : 'mine')
function goTab(next: 'mine' | 'hub'): void {
    talosSetBrowseTab(next === 'hub' ? 'hub' : 'installed')
}

function tabKey(event: KeyboardEvent): void {
    const next = event.key === 'Home' ? 'mine' : event.key === 'End' ? 'hub'
        : event.key === 'ArrowLeft' || event.key === 'ArrowRight' ? (tab.value === 'mine' ? 'hub' : 'mine') : null
    if (!next) return
    event.preventDefault()
    goTab(next)
    document.getElementById(uid + '-' + next)?.focus()
}

/* ---------------- memoria e spazio ---------------- */
const ramFree = computed(() => {
    const d = store.device
    if (!d || d.availableRamBytes === null || d.availableRamBytes === undefined) return null
    return Math.max(0, d.availableRamBytes - (d.lowMemoryThresholdBytes ?? 0))
})
const diskFree = computed(() => store.device?.freeStorageBytes ?? null)
/** Sotto un gigabyte nessun modello utile ci sta più: il numero si fa rosso, come «spazio pieno» nel bozzetto. */
const diskLow = computed(() => diskFree.value !== null && diskFree.value < 1024 ** 3)

/* ---------------- i modelli sul telefono ---------------- */
const installed = ref<readonly TalosLocalModelFile[]>([])
const installedLoading = ref(true)
const installedReadFailure = ref(false)
/** Owner 2026-08-03 «quale ho appena scaricato»: il più recente in alto, o l'ordine salvato, quello che si ritrova riaprendo. */
const installedRows = computed(() => talosSortInstalledModels(installed.value, settings.state.shell.models_sort))

// Vue runs this before patching the list. Never move focus from another pane.
const minePanel = ref<HTMLElement | null>(null)
watch(installed, files => {
    const row = document.activeElement?.closest<HTMLElement>('[data-model-path]')
    if (!row || !minePanel.value?.contains(row) || files.some(file => file.path === row.dataset.modelPath)) return
    document.getElementById(uid + '-mine')?.focus()
})

async function loadInstalled(): Promise<void> {
    installedLoading.value = true
    installedReadFailure.value = false
    try {
        const listing = await talosLocalInstalledModels()
        // only the models: the dictation files under models/ (tokens.txt, *.onnx) stay on disk, out of this list (Pad 09/12/2026)
        installed.value = talosOnlyModelFiles(listing.models)
    } catch {
        // Un rifiuto non è «nessun modello»: la lista resta com'era e il vuoto non mente.
        installedReadFailure.value = true
    } finally {
        installedLoading.value = false
    }
}
const stopCatalogue = talosOnLocalCatalogueChange(() => { void loadInstalled() })
const releaseTransfers = talosRetainModelTransferObserver()

function aliasOf(file: TalosLocalModelFile): string {
    return settings.state.shell.local_model_aliases?.[file.path] ?? ''
}
function displayName(file: TalosLocalModelFile): string {
    return aliasOf(file) || (file.conversational === false
        ? t('models.local18Projector') : talosReadableModelName(file.path || file.name).name)
}
function quantOf(file: TalosLocalModelFile): string {
    return talosReadableModelName(file.name || file.path).quant ?? ''
}
function dateOf(at: number): string {
    if (!at) return t('localModels.dateUnknown')
    return new Intl.DateTimeFormat(locale.value === 'it' ? 'it-IT' : 'en-US', { day: 'numeric', month: 'short' }).format(new Date(at))
}
function subline(file: TalosLocalModelFile): string {
    return [quantOf(file), fmt(file.bytes), dateOf(file.modifiedAt)]
        .filter(Boolean).join(' · ')
}
function fitOf(file: TalosLocalModelFile) {
    return spareOpen(talosMemoryFit(file.bytes, judged.value), file.path)
}
function fitWord(file: TalosLocalModelFile): string {
    const { tone, needBytes } = fitOf(file)
    return tone === 'ok' && needBytes !== null ? t('models.local18RamEstimate') + ' · ' + fmt(needBytes)
        : tone === 'tight' ? t('localModelsPage.fitTight')
            : tone === 'over' ? t('localModelsPage.fitOver') : ''
}

/* ---------------- il modello in uso ---------------- */
type Profile = TalosMobileModelProfileView
function profileFor(file: TalosLocalModelFile): Profile | null {
    return (chat.profiles.value as readonly Profile[]).find((p) => p.provider === 'local' && p.model === file.path) ?? null
}
const inUsePath = computed(() => {
    const selected = chat.selectedProfile.value as Profile | null
    return selected?.provider === 'local' ? selected.model ?? null : null
})
const inUseFile = computed(() => installed.value.find((f) => f.path === inUsePath.value) ?? null)
const warm = talosLocalWarmState()
const inUseStatus = computed<'opening' | 'ready' | 'failed' | 'idle'>(() => {
    const state = warm.value
    if (!inUseFile.value || state.path !== inUseFile.value.path) return 'idle'
    if (state.phase === 'opening') return 'opening'
    if (state.phase === 'ready') return 'ready'
    if (state.phase === 'failed') return 'failed'
    return 'idle'
})
async function useInChat(file: TalosLocalModelFile): Promise<void> {
    const profile = profileFor(file)
    if (!profile) return
    sheet.value = null
    const refusal = await talosUseLocalModel(chat, profile)
    if (refusal) say(t(refusal))
}

/* ---------------- ciò che sta arrivando ---------------- */
const transfers = computed(() => (store.transfer?.items ?? []) as readonly TalosLmpTransfer[])
function indeterminate(item: TalosLmpTransfer): boolean {
    return item.totalBytes <= 0 || talosLmpIndeterminate(item)
}
function transferTitle(item: TalosLmpTransfer): string {
    const file = item.modelName ?? item.paths[0] ?? ''
    const readable = talosReadableModelName(file)
    const name = item.repo ? talosReadableModelName(item.repo).name : readable.name
    return readable.quant ? `${name} · ${readable.quant}` : name
}
function repoTarget(repo: string | null, revision: string | null, view?: 'settings' | 'card') {
    const [owner, name, ...rest] = (repo ?? '').split('/')
    if (!owner || !name || rest.length) return null
    return {
        name: 'settings-models-local-repo',
        params: { owner, repo: name },
        query: { revision: revision ?? 'main', ...(view ? { view } : {}) },
    }
}
function pause(item: TalosLmpTransfer): void { void talosPauseManagedModelTransfer(item.id) }
function resume(item: TalosLmpTransfer): void { void talosResumeManagedModelTransfer(item.id) }
async function confirmCancel(item: TalosLmpTransfer): Promise<void> {
    sheet.value = null
    await talosCancelManagedModelTransfer(item.id)
}

/* ---------------- fogli e avvisi ---------------- */
type Sheet =
    | { type: 'actions', file: TalosLocalModelFile }
    | { type: 'del', file: TalosLocalModelFile }
    | { type: 'rename', file: TalosLocalModelFile }
    | { type: 'cancel', item: TalosLmpTransfer }
    | { type: 'picker' }
const sheet = ref<Sheet | null>(null)
const renameValue = ref('')
const toast = ref<string | null>(null)
let toastTimer: ReturnType<typeof setTimeout> | null = null
function say(text: string): void {
    toast.value = text
    if (toastTimer) clearTimeout(toastTimer)
    toastTimer = setTimeout(() => { toast.value = null }, 2600)
}
function sheetLabel(s: Sheet): string {
    if (s.type === 'actions') return t('localModelsPage.actionsFor', { n: displayName(s.file) })
    if (s.type === 'del') return t('localModelsPage.delQ', { n: displayName(s.file) })
    if (s.type === 'rename') return t('localModelsPage.renameH')
    if (s.type === 'cancel') return t('localModelsPage.cancelQ', { m: transferTitle(s.item) })
    return t('localModelsPage.pickerH')
}
function openRename(file: TalosLocalModelFile): void {
    renameValue.value = aliasOf(file)
    sheet.value = { type: 'rename', file }
}
async function saveRename(file: TalosLocalModelFile): Promise<void> {
    await talosRinominaModelloLocale(settings, file.path, renameValue.value)
    sheet.value = null
}
async function confirmDelete(file: TalosLocalModelFile): Promise<void> {
    sheet.value = null
    try {
        await talosEliminaModelloLocale(settings, file.path)
        await loadInstalled()
        talosAnnounceLocalCatalogueChange('deleted')
        say(t('localModelsPage.deleted', { s: fmt(file.bytes) }))
    } catch (failure) {
        say(failure instanceof Error ? failure.message : String(failure))
    }
}
async function copyPath(file: TalosLocalModelFile): Promise<void> {
    sheet.value = null
    try {
        await writeTalosClipboardText(file.path)
        say(t('localModelsPage.pathCopied'))
    } catch {
        say(t('localModels.pathCopyRefused'))
    }
}
function openSettings(file: TalosLocalModelFile): void {
    sheet.value = null
    const repo = talosRepoIdFromPath(file.path)
    const revision = file.path.split(/[\\/]/u).slice(-2, -1)[0] ?? 'main'
    const target = repoTarget(repo, revision, 'settings')
    if (target) void router?.push(target)
}
function findModel(): void {
    sheet.value = null
    goTab('hub')
}

/* ---------------- importazione ---------------- */
const importing = ref(false)
const importCopied = ref(0)
const importTotal = ref(0)
const importError = ref<string | null>(null)
let stopImportProgress: (() => void) | null = null
const importPercent = computed(() => importTotal.value > 0
    ? Math.min(100, Math.round(importCopied.value / importTotal.value * 100)) : 0)
async function importFromDevice(): Promise<void> {
    if (importing.value) return
    importing.value = true
    importError.value = null
    importCopied.value = 0
    importTotal.value = 0
    stopImportProgress = talosOnModelImportProgress((copied, total) => {
        importCopied.value = copied
        importTotal.value = total
    })
    try {
        const picked = await talosPickModelFromDevice()
        // Chiudere il selettore non è un errore: chi guarda ha cambiato idea.
        if (picked.imported) {
            await loadInstalled()
            talosAnnounceLocalCatalogueChange('imported')
            const { talosNotify } = await import('@/stores/notificationCentre')
            talosNotify({
                key: `import:${picked.name ?? 'modello'}`,
                channel: 'transfers',
                weight: 'notable',
                title: picked.name ?? t('localModels.importedTitle'),
                body: t('localModels.importFinished'),
                at: Date.now(),
            })
        }
    } catch (failure) {
        importError.value = t(talosModelImportFailure(failure instanceof Error ? failure.message : String(failure)))
    } finally {
        stopImportProgress?.()
        stopImportProgress = null
        importing.value = false
    }
}

/* ---------------- download abbandonati ---------------- */
// Un download che sparisce dalla lista (annullato, finito) cambia i file a metà sul disco: la riga si rilegge
// subito, invece di tenere il numero di prima finché la pagina non si riapre (telefono 0.1.54).
watch(() => transfers.value.map((item) => item.id).join(' '), () => { void talosRefreshLeftovers() })
async function reclaim(): Promise<void> {
    const freed = store.leftovers.totalBytes
    for (const leftover of store.leftovers.items) await talosDiscardModelTransfer(leftover.path)
    await talosRefreshLeftovers()
    say(t('localModelsPage.reclaimed', { s: fmt(freed) }))
}

/* ---------------- Hugging Face ---------------- */
const query = ref(store.query ?? '')
watch(() => store.query, (value) => { if (value !== query.value) query.value = value ?? '' })
function search(): void { void talosSearchLocalModels(query.value.trim()) }

const FILTERS: readonly { id: TalosBrowseFilterId, key: string }[] = [
    { id: 'chat', key: 'fChat' }, { id: 'code', key: 'fCode' }, { id: 'open-licence', key: 'fOpen' },
]
const activeFilters = computed(() => (store.browseFilters ?? []) as readonly string[])
function toggleFilter(id: string): void {
    const on = activeFilters.value.includes(id)
    talosSetBrowseFilters(on ? activeFilters.value.filter((f) => f !== id) : [...activeFilters.value, id])
}
const SORTS: readonly { value: TalosHuggingFaceSort, key: string }[] = [
    { value: 'downloads', key: 'sDown' }, { value: 'likes', key: 'sLikes' }, { value: 'createdAt', key: 'sNew' },
]
const WEIGHT_KEYS: Record<string, string> = { '': 'wAll', 'fino-1': 'w1', '1-4': 'w4', '4-8': 'w8', 'oltre-8': 'w16' }
const weight = computed(() => (TALOS_PAGE_WEIGHTS as readonly string[]).includes(store.browseWeightBand) ? store.browseWeightBand : '')
function onSort(event: Event): void { void talosSetLocalModelSort((event.target as HTMLSelectElement).value as TalosHuggingFaceSort) }
function onWeight(event: Event): void { talosSetBrowseWeightBand((event.target as HTMLSelectElement).value) }
function resetFilters(): void {
    talosSetBrowseFilters([])
    talosSetBrowseWeightBand('')
}

const results = computed(() => (store.results ?? []) as readonly TalosHuggingFaceModel[])
const visible = computed(() => {
    const bands = talosPageWeightBands(weight.value) as readonly TalosWeightBandId[]
    return talosApplyBrowseFilters([...results.value], activeFilters.value as TalosBrowseFilterId[], judged.value)
        .filter((model) => bands.length === 0 || bands.some((band) => talosModelPassesWeightBand(model, band)))
})
// Lo stesso giudizio della pagina del modello: consigliato solo se una versione entra (Pad e revisore 09/12/2026).
const byVerdict = (verdict: string) => computed(() =>
    visible.value.filter((m) => talosBrowseRowJudgement(m, judged.value).verdict === verdict))
const fits = byVerdict('fits')
const unsized = byVerdict('unsized')
const outs = byVerdict('over')
const hasQuery = computed(() => (store.query ?? '').trim().length > 0)
const fitHeading = computed(() => hasQuery.value
    ? (visible.value.length === 1 ? t('localModelsPage.resultsOne') : t('localModelsPage.resultsMany', { n: visible.value.length }))
    : t('localModelsPage.recommended'))

function isInstalledRepo(id: string): boolean {
    return installed.value.some((file) => talosRepoIdFromPath(file.path) === id)
}
function progressFor(id: string): number | 'failed' | null {
    const item = transfers.value.find((x) => x.repo === id)
    if (!item) return null
    if (item.phase === 'failed') return 'failed'
    return item.totalBytes > 0 ? talosLmpPercent(item) : null
}

/* Scorrimento infinito: le tre cure misurate sul Pad il 06/08 restano tutte (prova `infiniteScrollRoot.test.ts`).
 * 1) La radice è il primo antenato che scorre DAVVERO: una lista dentro un pannello non muove mai la finestra.
 * 2) Si riosserva quando cambia ciò che rende scorrevole il contenitore, e quando la sentinella compare.
 * 3) Dopo tre pagine che non aggiungono niente di visibile ci si arrende e resta il comando esplicito. */
const sentinellaPagina = ref<HTMLElement | null>(null)
let osservatorePagina: IntersectionObserver | null = null
const PAGINE_A_VUOTO_PRIMA_DI_FERMARSI = 3
let pagineSenzaGuadagno = 0
let visibiliPrimaDiCaricare = -1
const caricamentoAutomaticoEsausto = ref(false)
const visibleResultCount = computed(() => visible.value.length)
function loadMore(): void {
    visibiliPrimaDiCaricare = visibleResultCount.value
    void talosLoadMoreLocalModels()
}
watch(() => results.value.length, () => {
    if (visibiliPrimaDiCaricare < 0) return
    if (visibleResultCount.value > visibiliPrimaDiCaricare) {
        pagineSenzaGuadagno = 0
    } else {
        pagineSenzaGuadagno += 1
        if (pagineSenzaGuadagno >= PAGINE_A_VUOTO_PRIMA_DI_FERMARSI) {
            caricamentoAutomaticoEsausto.value = true
            osservatorePagina?.disconnect()
            osservatorePagina = null
        }
    }
    visibiliPrimaDiCaricare = -1
})
function riprendiCaricamentoAutomatico(): void {
    pagineSenzaGuadagno = 0
    visibiliPrimaDiCaricare = -1
    caricamentoAutomaticoEsausto.value = false
}
function contenitoreCheScorre(dal: HTMLElement): HTMLElement | null {
    let nodo: HTMLElement | null = dal.parentElement
    while (nodo && nodo !== document.body) {
        const stile = getComputedStyle(nodo)
        const scorre = /(auto|scroll|overlay)/.test(stile.overflowY + stile.overflow)
        if (scorre && nodo.scrollHeight > nodo.clientHeight) return nodo
        nodo = nodo.parentElement
    }
    return null
}
function osserva(): void {
    if (typeof IntersectionObserver === 'undefined') return
    osservatorePagina?.disconnect()
    osservatorePagina = null
    const sentinella = sentinellaPagina.value
    if (!sentinella || caricamentoAutomaticoEsausto.value) return
    osservatorePagina = new IntersectionObserver((voci) => {
        if (!voci.some((voce) => voce.isIntersecting) || store.loadingMore) return
        // Non si insegue una pagina che i filtri nascondono comunque.
        if (store.results.length > 0 && visibleResultCount.value === 0) return
        loadMore()
    }, { root: contenitoreCheScorre(sentinella), rootMargin: '600px 0px' })
    osservatorePagina.observe(sentinella)
}
watch(sentinellaPagina, () => { osserva() })
watch(
    () => [store.results.length, store.browseTab, visibleResultCount.value] as const,
    () => { void nextTick(() => osserva()) },
)
watch(
    () => [store.browseWeightBand, store.browseProvider, store.browseFilters.join(','), store.browseTab, store.query] as const,
    () => {
        riprendiCaricamentoAutomatico()
        void nextTick(() => osserva())
    },
)

/* Al primo ingresso nel Hub senza risultati si chiede la prima pagina: il bozzetto non ha uno stato «vuoto prima di
 * cercare». */
function firstPage(): void {
    if (tab.value === 'hub' && results.value.length === 0 && !store.searching && !store.searchFailure && !hasQuery.value) {
        void talosSearchLocalModels('')
    }
}
watch(tab, firstPage)

onMounted(() => {
    void loadInstalled()
    void Promise.all([talosLoadLocalCatalogue(), talosRefreshLeftovers(), talosRefreshHuggingFaceToken()])
    firstPage()
})
onUnmounted(() => {
    stopCatalogue()
    releaseTransfers()
    stopImportProgress?.()
    osservatorePagina?.disconnect()
    if (toastTimer) clearTimeout(toastTimer)
})
</script>

<template>
    <div class="lmp" data-testid="talos-models-local">
        <div class="lmp-tabs" role="tablist" :aria-label="t('localModelsPage.tabsLabel')" @keydown="tabKey">
            <button
                :id="uid + '-mine'" role="tab" type="button" data-testid="talos-lmp-tab-mine"
                :aria-selected="tab === 'mine'" :aria-controls="uid + '-panel'" :tabindex="tab === 'mine' ? 0 : -1"
                @click="goTab('mine')"
            ><HardDrive aria-hidden="true" />{{ t('localModelsPage.tabMine') }}</button>
            <button
                :id="uid + '-hub'" role="tab" type="button" data-testid="talos-lmp-tab-hub"
                :aria-selected="tab === 'hub'" :aria-controls="uid + '-panel'" :tabindex="tab === 'hub' ? 0 : -1"
                @click="goTab('hub')"
            ><Search aria-hidden="true" />{{ t('localModelsPage.tabHub') }}</button>
        </div>

        <div class="lmp-dev lmp-num" data-testid="talos-lmp-dev">
            <div><Cpu aria-hidden="true" /><span><b>{{ ramFree === null ? '—' : fmt(ramFree) }}</b> {{ t('models.local18Ram') }}</span></div>
            <div><HardDrive aria-hidden="true" /><span><b :class="{ 'lmp-bad': diskLow }">{{ diskFree === null ? '—' : fmt(diskFree) }}</b> {{ t('models.local18Disk') }}</span></div>
        </div>

        <div ref="minePanel" :id="uid + '-panel'" role="tabpanel" :aria-labelledby="uid + '-' + tab">
            <!-- ============ I miei modelli ============ -->
            <template v-if="tab === 'mine'">
                <div v-if="inUseFile" class="lmp-card lmp-inuse" data-testid="talos-lmp-inuse">
                    <div class="lmp-rb">
                        <div class="lmp-small">{{ t('models.local18Selected') }}</div>
                        <div class="lmp-rn">{{ displayName(inUseFile) }}</div>
                        <div style="margin-top:6px">
                            <span v-if="inUseStatus === 'opening'" class="lmp-chip lmp-busy">{{ t('localModelsPage.opening') }}</span>
                            <span v-else-if="inUseStatus === 'ready'" class="lmp-chip lmp-ok"><TalosLmpIcon name="check" />{{ t('localModelsPage.ready') }}</span>
                            <span v-else-if="inUseStatus === 'failed'" class="lmp-chip lmp-bad">{{ t('localModelsPage.openFailedChip') }}</span>
                            <span v-else class="lmp-chip">{{ t('localModelsPage.notLoaded') }}</span>
                        </div>
                    </div>
                    <button type="button" class="lmp-btn lmp-sm" data-testid="talos-lmp-change" style="flex:none" @click="sheet = { type: 'picker' }">{{ t('localModelsPage.changeModel') }}</button>
                </div>

                <!-- Giudice v3091, punto 1: il download in corso sta in cima senza l'etichetta «In arrivo»; la riga basta da sola. -->
                <section v-if="transfers.length" data-testid="talos-lmp-incoming" class="lmp-incoming">
                    <div class="lmp-list">
                        <div v-for="item in transfers" :key="item.id" class="lmp-dlrow" data-testid="talos-lmp-dl-row">
                            <div class="lmp-rb">
                                <RouterLink v-if="repoTarget(item.repo, item.revision)" :to="repoTarget(item.repo, item.revision)!" class="lmp-dlname">{{ transferTitle(item) }}</RouterLink>
                                <span v-else class="lmp-dlname">{{ transferTitle(item) }}</span>
                                <div class="lmp-small" :class="{ 'lmp-bad': item.phase === 'failed' }" :role="item.phase === 'failed' ? 'alert' : 'status'">{{ talosLmpPhaseText(item, t, locale) }}</div>
                                <div
                                    class="lmp-pbar"
                                    :class="{ 'lmp-ind': indeterminate(item), 'lmp-stop': item.phase === 'failed' }"
                                    role="progressbar"
                                    :aria-label="transferTitle(item)"
                                    v-bind="indeterminate(item) ? {} : { 'aria-valuemin': 0, 'aria-valuemax': 100, 'aria-valuenow': talosLmpPercent(item) }"
                                ><i :style="indeterminate(item) ? {} : { width: `${talosLmpPercent(item)}%` }" /></div>
                                <div class="lmp-dlh lmp-small lmp-num"><span>{{ item.totalBytes > 0 ? talosLmpOfTotal(item, t, locale) : fmt(item.haveBytes) }}</span><span v-if="item.totalBytes > 0">{{ talosLmpEta(item, t) }}</span></div>
                            </div>
                            <template v-if="item.phase !== 'verifying' && item.phase !== 'pausing'">
                                <button v-if="talosLmpCanPause(item)" type="button" class="lmp-icbtn" data-testid="talos-lmp-dl-pause" :aria-label="`${t('localModelsPage.pause')} ${transferTitle(item)}`" @click="pause(item)"><TalosLmpIcon name="pause" /></button>
                                <button v-else-if="talosLmpCanResume(item)" type="button" class="lmp-icbtn" data-testid="talos-lmp-dl-resume" :aria-label="`${item.phase === 'failed' ? t('localModelsPage.retryDl') : t('localModelsPage.resume')} ${transferTitle(item)}`" @click="resume(item)"><TalosLmpIcon name="play" /></button>
                                <button type="button" class="lmp-icbtn lmp-dan" data-testid="talos-lmp-dl-cancel" :aria-label="`${t('localModelsPage.cancel')} ${transferTitle(item)}`" @click="sheet = { type: 'cancel', item }"><TalosLmpIcon name="x" /></button>
                            </template>
                        </div>
                    </div>
                </section>

                <div v-if="installedReadFailure" class="lmp-msg lmp-err" role="alert">{{ t('localModels.installedReadError') }}</div>

                <div v-if="!installedLoading && !installed.length && !importing && !installedReadFailure" class="lmp-card lmp-empty" data-testid="talos-lmp-empty">
                    <HardDrive aria-hidden="true" />
                    <h4>{{ t('localModelsPage.emptyH') }}</h4>
                    <p>{{ t('localModelsPage.emptyP') }}</p>
                    <div class="lmp-btns lmp-col">
                        <button type="button" class="lmp-btn lmp-pri lmp-full" data-testid="talos-lmp-find" @click="findModel">{{ t('localModelsPage.findModel') }}</button>
                        <button type="button" data-testid="talos-models-import" class="lmp-btn lmp-full min-h-touch" @click="importFromDevice">{{ t('localModelsPage.importFile') }}</button>
                    </div>
                    <div v-if="importError" class="lmp-msg lmp-err" role="alert" style="text-align:left">{{ importError }}</div>
                </div>

                <template v-else-if="installed.length || importing">
                    <h3 class="lmp-sec">{{ t('localModelsPage.mine') }} <small>{{ installed.length === 1 ? t('localModelsPage.modelsOne') : t('localModelsPage.modelsMany', { n: installed.length }) }}</small></h3>
                    <div class="lmp-list">
                        <div v-for="file in installedRows" :key="file.path" class="lmp-row" data-testid="talos-lmp-mine-row" :data-model-path="file.path">
                            <div class="lmp-rb">
                                <div class="lmp-rt">
                                    <span class="lmp-rn">{{ displayName(file) }}</span>
                                    <span v-if="file.path === inUsePath" class="lmp-chip lmp-acc">{{ t('localModelsPage.inUseNow') }}</span>
                                </div>
                                <div class="lmp-rs lmp-num">{{ subline(file) }}</div>
                                <div v-if="aliasOf(file) || file.conversational === false" class="lmp-filename lmp-mono">{{ file.name }}</div>
                                <TalosModelFitBar v-if="file.conversational !== false && fitOf(file).ratio !== null" :tone="fitOf(file).tone" :ratio="fitOf(file).ratio" :label="fitWord(file)" />
                                <button
                                    v-if="file.path !== inUsePath && profileFor(file)"
                                    type="button"
                                    class="lmp-btn lmp-sm"
                                    data-testid="talos-lmp-use"
                                    style="margin-top:10px"
                                    @click="useInChat(file)"
                                ><TalosLmpIcon name="chat" />{{ t('localModelsPage.useInChat') }}</button>
                            </div>
                            <button
                                type="button"
                                class="lmp-ib"
                                data-testid="talos-lmp-actions"
                                :aria-label="t('localModelsPage.actionsFor', { n: displayName(file) + ' · ' + file.name })"
                                style="margin:-8px -8px 0 0"
                                @click="sheet = { type: 'actions', file }"
                            ><TalosLmpIcon name="more" /></button>
                        </div>
                        <div v-if="importing" class="lmp-dlrow">
                            <div class="lmp-rb">
                                <div class="lmp-small" role="status">{{ t('localModelsPage.importing') }}</div>
                                <div class="lmp-pbar" :class="{ 'lmp-ind': !importTotal }" role="progressbar"
                                    :aria-label="t('localModelsPage.importing')" :aria-valuenow="importTotal ? importPercent : undefined">
                                    <i :style="importTotal ? { width: importPercent + '%' } : {}" />
                                </div>
                            </div>
                        </div>
                    </div>
                    <p v-if="store.leftovers.totalBytes > 0" class="lmp-hint" data-testid="talos-models-leftovers">
                        {{ t('localModelsPage.leftovers', { s: fmt(store.leftovers.totalBytes) }) }}
                        <button type="button" class="lmp-linkb" data-testid="talos-models-reclaim" @click="reclaim">{{ t('localModelsPage.reclaim') }}</button>
                    </p>
                    <div class="lmp-import">
                        <button type="button" data-testid="talos-models-import" class="lmp-btn lmp-full min-h-touch" :disabled="importing" @click="importFromDevice">{{ t('localModelsPage.importFile') }}</button>
                        <p class="lmp-hint">{{ t('localModelsPage.importNote') }}</p>
                        <div v-if="importError" class="lmp-msg lmp-err" role="alert">{{ importError }}</div>
                    </div>
                </template>
            </template>

            <!-- ============ Hugging Face ============ -->
            <template v-else>
                <form class="lmp-search" role="search" @submit.prevent="search">
                    <TalosLmpIcon name="search" />
                    <input
                        v-model="query"
                        type="search"
                        enterkeyhint="search"
                        data-testid="talos-models-query"
                        :placeholder="t('models.local18Query')"
                        :aria-label="t('models.local18Search')"
                    >
                    <button type="submit" class="lmp-ib" :aria-label="t('models.local18Search')" data-testid="talos-lmp-search">
                        <ArrowRight aria-hidden="true" />
                    </button>
                </form>
                <div class="lmp-chips" role="group" :aria-label="t('localModelsPage.filters')">
                    <button
                        v-for="f in FILTERS"
                        :key="f.id"
                        type="button"
                        class="lmp-fchip"
                        :data-testid="`talos-lmp-filter-${f.id}`"
                        :aria-pressed="activeFilters.includes(f.id)"
                        @click="toggleFilter(f.id)"
                    ><TalosLmpIcon v-if="activeFilters.includes(f.id)" name="check" />{{ t(`localModelsPage.${f.key}`) }}</button>
                </div>
                <div class="lmp-selrow">
                    <select data-testid="talos-lmp-sort" :aria-label="t('localModelsPage.sortL')" :value="store.sort" @change="onSort">
                        <option v-for="s in SORTS" :key="s.value" :value="s.value">{{ t(`localModelsPage.${s.key}`) }}</option>
                    </select>
                    <select data-testid="talos-lmp-weight" :aria-label="t('localModelsPage.weightL')" :value="weight" @change="onWeight">
                        <option v-for="w in TALOS_PAGE_WEIGHTS" :key="w" :value="w">{{ t(`localModelsPage.${WEIGHT_KEYS[w]}`) }}</option>
                    </select>
                </div>

                <template v-if="store.searching && !results.length">
                    <!-- Giudice v3091, punto 2: la riga del bozzetto (`.hint` con role=status), non la carta d'attesa della Chat. -->
                    <p class="lmp-hint" role="status" data-testid="talos-models-searching">{{ t('localModelsPage.searching') }}</p>
                    <div class="lmp-list"><div v-for="n in 4" :key="n" class="lmp-skel" /></div>
                </template>
                <div v-else-if="store.searchFailure && !results.length" class="lmp-card lmp-empty" role="alert" data-testid="talos-lmp-net-error" style="margin-top:12px">
                    <h4>{{ t('localModelsPage.netErrH') }}</h4>
                    <p>{{ t('localModelsPage.netErrP') }}</p>
                    <button type="button" class="lmp-btn lmp-pri" data-testid="talos-lmp-net-retry" @click="search">{{ t('localModelsPage.retry') }}</button>
                </div>
                <div v-else-if="hasQuery && !results.length" class="lmp-card lmp-empty" data-testid="talos-lmp-no-results" style="margin-top:12px">
                    <h4>{{ t('localModelsPage.noRes', { q: store.query }) }}</h4>
                    <p>{{ t('localModelsPage.noResHint') }}</p>
                </div>
                <div v-else-if="results.length && !visible.length" class="lmp-card lmp-empty" data-testid="talos-lmp-filtered-empty" style="margin-top:12px">
                    <p>{{ t('localModelsPage.noResFilt') }}</p>
                    <button type="button" class="lmp-btn" data-testid="talos-models-filter-reset" @click="resetFilters">{{ t('localModelsPage.resetFilters') }}</button>
                </div>
                <template v-else-if="visible.length">
                    <template v-if="fits.length">
                        <h3 class="lmp-sec" data-testid="talos-lmp-sec-fit">{{ fitHeading }} <small v-if="!hasQuery">{{ fits.length }}</small></h3>
                        <div class="lmp-list" data-testid="talos-lmp-list-fit">
                            <TalosMobileLocalModelRow
                                v-for="model in fits"
                                :key="model.id"
                                :model="model"
                                :device="judged"
                                :installed="isInstalledRepo(model.id)"
                                :progress="progressFor(model.id)"
                            />
                        </div>
                    </template>
                    <template v-if="unsized.length">
                        <h3 class="lmp-sec" data-testid="talos-lmp-sec-unsized">{{ t('localModelsPage.unsizedH') }} <small>{{ unsized.length }}</small></h3>
                        <div class="lmp-list" data-testid="talos-lmp-list-unsized">
                            <TalosMobileLocalModelRow v-for="model in unsized" :key="model.id" :model="model" :device="judged" :installed="isInstalledRepo(model.id)" :progress="progressFor(model.id)" />
                        </div>
                    </template>
                    <template v-if="outs.length">
                        <h3 class="lmp-sec" data-testid="talos-lmp-sec-out">{{ t('localModelsPage.notFit') }} <small>{{ outs.length }}</small></h3>
                        <div class="lmp-list" data-testid="talos-lmp-list-out">
                            <TalosMobileLocalModelRow v-for="model in outs" :key="model.id" :model="model" :device="judged" :installed="isInstalledRepo(model.id)" out />
                        </div>
                    </template>
                    <template v-if="store.nextCursor">
                        <div ref="sentinellaPagina" data-testid="talos-models-page-sentinel" aria-hidden="true" style="height:1px" />
                        <p v-if="store.loadingMore" class="lmp-hint lmp-center" role="status">{{ t('localModels.loadingMore') }}</p>
                        <p v-else-if="caricamentoAutomaticoEsausto || store.moreFailure" class="lmp-hint lmp-center">
                            <button type="button" class="lmp-linkb" data-testid="talos-models-load-more" @click="loadMore">{{ store.moreFailure ? t('localModels.loadMoreFailed') : t('localModels.loadMore') }}</button>
                        </p>
                    </template>
                    <p v-else class="lmp-hint lmp-center" data-testid="talos-models-end-of-list" style="margin-top:14px">{{ t('localModelsPage.endList') }}</p>
                </template>
            </template>

        </div>

        <!-- ============ fogli ============ -->
        <TalosLmpSheet v-if="sheet" :label="sheetLabel(sheet)" @close="sheet = null">
            <template v-if="sheet.type === 'actions'">
                <h3>{{ displayName(sheet.file) }}</h3>
                <p class="lmp-num">{{ [quantOf(sheet.file), fmt(sheet.file.bytes), dateOf(sheet.file.modifiedAt)].filter(Boolean).join(' · ') }}</p>
                <button v-if="sheet.file.path !== inUsePath && profileFor(sheet.file)" type="button" class="lmp-sitem" data-testid="talos-lmp-act-use" @click="useInChat(sheet.file)"><TalosLmpIcon name="chat" />{{ t('localModelsPage.useInChat') }}</button>
                <button v-if="talosRepoIdFromPath(sheet.file.path)" type="button" class="lmp-sitem" data-testid="talos-lmp-act-settings" @click="openSettings(sheet.file)"><TalosLmpIcon name="tune" />{{ t('localModelsPage.settings') }}</button>
                <button type="button" class="lmp-sitem" data-testid="talos-lmp-act-rename" @click="openRename(sheet.file)"><TalosLmpIcon name="edit" />{{ t('localModelsPage.rename') }}</button>
                <button type="button" class="lmp-sitem" data-testid="talos-lmp-act-copy" @click="copyPath(sheet.file)"><TalosLmpIcon name="copy" />{{ t('localModelsPage.copyPath') }}</button>
                <div class="lmp-sdiv" />
                <button type="button" class="lmp-sitem lmp-dan" data-testid="talos-lmp-act-delete" @click="sheet = { type: 'del', file: sheet.file }"><TalosLmpIcon name="trash" />{{ t('localModelsPage.del') }}</button>
            </template>
            <template v-else-if="sheet.type === 'del'">
                <h3>{{ t('localModelsPage.delQ', { n: displayName(sheet.file) }) }}</h3>
                <p class="lmp-mono" data-testid="talos-lmp-delete-file">{{ sheet.file.name }}</p>
                <p>{{ t('models.local18DeleteOne') }}<template v-if="sheet.file.path === inUsePath"> {{ t('localModelsPage.delInUse') }}</template></p>
                <div class="lmp-total" data-testid="talos-lmp-delete-total">
                    <span>{{ t('models.local18Total') }}</span><strong>{{ fmt(sheet.file.bytes) }}</strong>
                </div>
                <div class="lmp-btns">
                    <button type="button" data-testid="talos-models-cancel-delete" class="lmp-btn min-h-touch" @click="sheet = null">{{ t('localModelsPage.cancel') }}</button>
                    <button type="button" data-testid="talos-models-delete-confirm" class="lmp-btn lmp-dan lmp-fill min-h-touch" @click="confirmDelete(sheet.file)">{{ t('models.local18DeleteFile') }}</button>
                </div>
            </template>
            <template v-else-if="sheet.type === 'rename'">
                <h3>{{ t('localModelsPage.renameH') }}</h3>
                <p>{{ t('localModelsPage.renameP') }}</p>
                <input
                    v-model="renameValue"
                    class="lmp-field"
                    data-testid="talos-models-rename-field"
                    :placeholder="sheet.file.name"
                    :aria-label="t('localModelsPage.renameH')"
                    @keydown.enter.prevent="saveRename(sheet.file)"
                >
                <div class="lmp-btns">
                    <button type="button" data-testid="talos-models-cancel-rename" class="lmp-btn min-h-touch" @click="sheet = null">{{ t('localModelsPage.cancel') }}</button>
                    <button type="button" data-testid="talos-models-rename-save" class="lmp-btn lmp-pri min-h-touch" @click="saveRename(sheet.file)">{{ t('localModelsPage.save') }}</button>
                </div>
            </template>
            <template v-else-if="sheet.type === 'cancel'">
                <h3>{{ t('localModelsPage.cancelQ', { m: transferTitle(sheet.item) }) }}</h3>
                <p>{{ t('localModelsPage.cancelP') }}</p>
                <div class="lmp-btns">
                    <button type="button" class="lmp-btn" @click="sheet = null">{{ t('localModelsPage.keep') }}</button>
                    <button type="button" class="lmp-btn lmp-dan lmp-fill" data-testid="talos-lmp-dl-confirm-cancel" @click="confirmCancel(sheet.item)">{{ t('localModelsPage.confirmCancel') }}</button>
                </div>
            </template>
            <template v-else>
                <h3>{{ t('localModelsPage.pickerH') }}</h3>
                <div class="lmp-small" style="margin:8px 0 4px">{{ t('localModelsPage.pickerLocal') }}</div>
                <button
                    v-for="file in installed.filter((f) => profileFor(f))"
                    :key="file.path"
                    type="button"
                    class="lmp-sitem lmp-pick-item"
                    data-testid="talos-lmp-picker-item"
                    :aria-pressed="file.path === inUsePath"
                    @click="useInChat(file)"
                >
                    <span class="lmp-rb">
                        <span class="lmp-rn">{{ displayName(file) }}</span>
                        <span class="lmp-rs lmp-num" style="display:block">{{ [quantOf(file), fmt(file.bytes)].filter(Boolean).join(' · ') }}</span>
                        <TalosModelFitBar :tone="fitOf(file).tone" :ratio="fitOf(file).ratio" :label="fitWord(file)" />
                    </span>
                    <TalosLmpIcon v-if="file.path === inUsePath" name="check" />
                </button>
                <p v-if="!installed.some((f) => profileFor(f))">{{ t('localModelsPage.emptyH') }}</p>
                <button type="button" class="lmp-btn lmp-full" style="margin-top:10px" data-testid="talos-lmp-picker-more" @click="findModel">{{ t('localModelsPage.pickerMore') }}</button>
            </template>
        </TalosLmpSheet>
        <Teleport to="body">
            <div v-if="toast" class="lmp-toast" role="status">{{ toast }}</div>
        </Teleport>
    </div>
</template>
