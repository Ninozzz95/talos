<script setup lang="ts">
/**
 * B18 · Repository, scelta della versione, impostazioni globali e scheda dell’autore.
 * La scelta già installata e la raccomandazione possono indicare file diversi.
 */
import { computed, defineAsyncComponent, onUnmounted, ref, watch } from 'vue'
import { Box, ChevronDown, Cpu, GitBranch, Image as ImageIcon } from '@lucide/vue'
import { RouterLink, useRouter } from 'vue-router'
import { useMostraLaChat } from '@/composables/useIngressoRiprendi'
import { useTalosI18n } from '@/i18n'
import {
    talosCloseModelRepo,
    talosDescribeModelRepo,
    talosDownloadSet,
    talosExamineRepo,
    talosLocalModels,
    talosOpenModelRepo,
    talosRefreshDeviceCapacity,
    talosRefreshHuggingFaceToken,
    talosRefreshLeftovers,
    talosSetLocalContext,
    talosSetLocalKvCacheType,
    type TalosLocalModelSet,
} from '@/stores/localModels'
import {
    talosCancelManagedModelTransfer,
    talosPauseManagedModelTransfer,
    talosResumeManagedModelTransfer,
    talosRetainModelTransferObserver,
} from '@/stores/modelTransfers'
import { talosEliminaModelloLocale } from '@/lib/models/eliminaModelloLocale'
import { talosLocalInstalledModels, type TalosLocalModelFile } from '@/services/localEngine'
import { writeTalosClipboardText } from '@/services/clipboard'
import { useChatController } from '@/stores/chatController'
import { useSettingsStore } from '@/stores/settings'
import type { TalosHuggingFaceCard } from '@/lib/models/huggingFace'
import { talosFormatBytes, talosFormatCompactCount } from '@/lib/models/presentation'
import { talosReadmeSummary } from '@/lib/models/readmeSummary'
import { talosModelCardMarkdown } from '@/lib/models/modelCardMarkdown'
import { talosModelSpeaks } from '@/lib/models/modelLanguages'
import { talosOnlyModelFiles } from '@/lib/models/installedModels'
import { talosAnnounceLocalCatalogueChange, talosOnLocalCatalogueChange } from '@/lib/models/localCatalogueSignal'
import {
    talosFitsOnDisk,
    talosPickVersion,
    talosReadableModelName,
    talosRepoIdFromPath,
    talosRepoVersions,
    type TalosVersion,
} from '@/lib/models/localModelsPage'
import TalosModelFitBar from '@/components/talos/models/TalosModelFitBar.vue'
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

/** La stessa strada dei messaggi (markdown-it + DOMPurify), a richiesta: serve solo sulla scheda del modello. */
const TalosMobileMessageContent = defineAsyncComponent(() => import('@/components/chat/TalosMobileMessageContent.vue'))

const props = defineProps<{
    repoId: string
    revision: string
    view?: 'card' | 'settings'
}>()

const { t, locale } = useTalosI18n()
const store = talosLocalModels
const { judged, open: openModel, isOpen, spareOpen } = useTalosModelMemory()
const router = useRouter()
const mostraLaChat = useMostraLaChat()
const chat = useChatController()
const settings = useSettingsStore()
const fmt = (bytes: number) => talosFormatBytes(bytes, locale.value)
const GIB = 1024 ** 3

/* ---------------- il repository ---------------- */
const repo = computed(() => store.repo?.id === props.repoId ? store.repo : null)
const name = computed(() => talosReadableModelName(props.repoId).name)
const card = ref<TalosHuggingFaceCard | null>(null)
let generation = 0

async function load(): Promise<void> {
    const mine = ++generation
    card.value = null
    selKey.value = null
    showOther.value = false
    const description = Promise.resolve().then(() => talosDescribeModelRepo(props.repoId)).catch(() => null)
    await Promise.all([
        talosOpenModelRepo(props.repoId, props.revision),
        Promise.allSettled([talosRefreshDeviceCapacity(), talosRefreshLeftovers(), talosRefreshHuggingFaceToken()]),
        loadInstalled(),
    ])
    const next = await description
    if (mine !== generation) return
    card.value = next as TalosHuggingFaceCard | null
    // L'esame degli header non si aspetta: ogni versione passa da «da leggere» a «letta» da sola.
    void talosExamineRepo().catch(() => undefined)
}
function retry(): void { void load() }


/* ---------------- i fatti in testa ---------------- */
function billions(parameters: number): string {
    const b = parameters / 1e9
    // Riga 285: sotto il miliardo due cifre significative («0,015»), mai «0 miliardi».
    return new Intl.NumberFormat(locale.value, b < 1 ? { maximumSignificantDigits: 2 } : { maximumFractionDigits: b < 10 ? 1 : 0 }).format(b)
}
const facts = computed(() => {
    const c = card.value
    if (!c) return ''
    return [
        c.gguf?.parameters ? t('localModelsPage.params', { b: billions(c.gguf.parameters) }) : '',
        c.license ?? '',
        c.downloads ? t('localModelsPage.dlsN', { s: talosFormatCompactCount(c.downloads, locale.value) }) : '',
    ].filter(Boolean).join(' · ')
})
const summary = computed(() => talosReadmeSummary(card.value?.readme ?? ''))
const speaksItalianNo = computed(() => locale.value === 'it' && talosModelSpeaks(card.value?.languages, 'it') === 'no')

/* ---------------- le versioni ---------------- */
const sets = computed(() => (repo.value?.sets ?? []) as readonly TalosLocalModelSet[])
function exam(key: string) {
    const set = sets.value.find((s) => s.paths[0] === key)
    return set?.examination.state === 'read' ? set.examination : null
}
const versions = computed<TalosVersion[]>(() => talosRepoVersions(sets.value.map((set) => ({
    key: set.paths[0]!,
    label: set.label,
    totalBytes: set.totalBytes,
    incomplete: set.incomplete,
    tokensPerSecond: set.examination.state === 'read' ? set.examination.fit.tokensPerSecond : null,
})), judged.value).map((version) => {
    const file = version.incomplete ? undefined : phoneModels.value.find((f) => f.path.endsWith(`/${version.key}`))
    return file ? { ...version, fit: spareOpen(version.fit, file.path) } : version
}))
const pick = computed(() => talosPickVersion(versions.value))
const selKey = ref<string | null>(null)
const sel = computed(() => versions.value.find((v) => v.key === selKey.value) ?? pick.value)
const showOther = ref(false)

function fitWord(tone: string): string {
    return tone === 'ok' ? t('localModelsPage.fitOk')
        : tone === 'tight' ? t('localModelsPage.fitTight')
            : tone === 'over' ? t('localModelsPage.fitOver') : t('models.fitLabel.unknown')
}
function tps(v: TalosVersion): string {
    const n = v.tokensPerSecond
    if (n === null || n === undefined || !(n > 0)) return ''
    return t('localModelsPage.tps', { n: new Intl.NumberFormat(locale.value, { maximumFractionDigits: 1 }).format(n) })
}
function fitLabel(v: TalosVersion): string {
    const speed = v.fit.tone !== 'over' ? tps(v) : ''
    return speed ? `${fitWord(v.fit.tone)} · ${speed}` : fitWord(v.fit.tone)
}
function rowLabel(v: TalosVersion): string {
    return v.fit.tone === 'over' ? t('localModelsPage.fitOver') : fitLabel(v)
}
function rowWhy(v: TalosVersion): string {
    if (v.incomplete) {
        const set = sets.value.find((s) => s.paths[0] === v.key)
        const total = set?.expectedShards ?? 0
        const found = set?.foundShards ?? 0
        return t('localModelsPage.incomplete', { m: Math.max(0, total - found), t: total })
    }
    if (v.fit.tone === 'over' && v.fit.needBytes !== null && v.fit.freeBytes !== null) {
        return t('localModelsPage.needsMem', { need: fmt(v.fit.needBytes), free: fmt(v.fit.freeBytes) })
    }
    return ''
}
function choose(v: TalosVersion): void {
    if (v.fit.tone === 'over') return
    selKey.value = v.key
}
// Native buttons keep their existing click handlers. Skip choices that cannot fit.
function navigateChoices(event: KeyboardEvent): void {
    if (!(event.currentTarget instanceof HTMLElement)) return
    const buttons = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>('button[role="radio"]:not([aria-disabled="true"])'))
    if (!buttons.length || !(event.target instanceof HTMLButtonElement)) return
    const index = buttons.indexOf(event.target)
    let target: HTMLButtonElement | undefined
    switch (event.key) {
        case 'Home': target = buttons[0]; break
        case 'End': target = buttons.at(-1); break
        case 'ArrowUp':
        case 'ArrowLeft': target = index <= 0 ? buttons.at(-1) : buttons[index - 1]; break
        case 'ArrowDown':
        case 'ArrowRight': target = buttons[(index + 1) % buttons.length]; break
        default: return
    }
    event.preventDefault()
    target?.focus()
    target?.click()
}
const why = computed(() => {
    const v = sel.value
    if (!v) return ''
    if (v.fit.tone === 'tight') return t('localModelsPage.whyTight')
    return v.key === pick.value?.key ? t('localModelsPage.whyBest') : ''
})
const smallest = computed(() => versions.value[0] ?? null)
/** The device did not say how much memory is free: «nothing fits» would be a claim without a measurement. */
const unmeasured = computed(() => versions.value.some((v) => v.fit.tone === 'unknown'))
const ramFree = computed(() => {
    const d = judged.value
    if (!d || d.availableRamBytes === null || d.availableRamBytes === undefined) return null
    return Math.max(0, d.availableRamBytes - (d.lowMemoryThresholdBytes ?? 0))
})

/* ---------------- già sul telefono ---------------- */
const installed = ref<readonly TalosLocalModelFile[]>([])
async function loadInstalled(): Promise<void> {
    try { installed.value = (await talosLocalInstalledModels()).models } catch { /* illeggibile: resta il pulsante */ }
}
/**
 * I file di questo repository sul telefono, divisi come li divide la chat (`localAdapter.ts`): i GGUF che parlano da una
 * parte, i proiettori (`mmproj-*.gguf`, `conversational: false`) dall'altra. Prima la pagina prendeva il primo file
 * del repository, e col proiettore in testa diceva «F16», non offriva la chat ed Elimina toglieva il proiettore lasciando
 * il modello (revisione avversaria 0.1.53).
 */
const ofRepo = computed(() => talosOnlyModelFiles(installed.value).filter((f) => talosRepoIdFromPath(f.path) === props.repoId))
const phoneModels = computed(() => ofRepo.value.filter((f) => f.conversational !== false))
const projectors = computed(() => ofRepo.value.filter((f) => f.conversational === false))
type Profile = TalosMobileModelProfileView
/** Quella in uso se è di questo repository, se no la prima: le altre sono nominate sotto, e si gestiscono da «I miei modelli». */
const onPhone = computed(() => {
    const selected = chat.selectedProfile.value as Profile | null
    const inUse = selected?.provider === 'local' ? phoneModels.value.find((f) => f.path === selected.model) : undefined
    return inUse ?? phoneModels.value[0] ?? null
})
const repoMenu = ref<HTMLButtonElement | null>(null)
const removeButton = ref<HTMLButtonElement | null>(null)
watch(onPhone, file => {
    if (!file && removeButton.value && document.activeElement === removeButton.value) repoMenu.value?.focus()
})
const quantOf = (f: TalosLocalModelFile) => talosReadableModelName(f.name || f.path).quant ?? ''
const onPhoneQuant = computed(() => onPhone.value ? quantOf(onPhone.value) : '')
const onPhoneOthers = computed(() => phoneModels.value.filter((f) => f !== onPhone.value).map((f) => quantOf(f) || f.name).join(', '))
/**
 * Il proiettore se ne va con l'ultima versione che lo usa, mai prima: da solo non risponde e occupa centinaia di MB
 * (PocketPal `cleanupOrphanedProjection`: cancella il proiettore solo se nessun modello scaricato lo usa ancora).
 */
const orphanedWith = (file: TalosLocalModelFile) => phoneModels.value.some((f) => f.path !== file.path) ? [] : projectors.value
const freedBy = (file: TalosLocalModelFile) => orphanedWith(file).reduce((sum, f) => sum + f.bytes, file.bytes)
const onPhoneProfile = computed(() => onPhone.value
    ? (chat.profiles.value as readonly Profile[]).find((p) => p.provider === 'local' && p.model === onPhone.value!.path) ?? null
    : null)
const onPhoneInUse = computed(() => {
    const selected = chat.selectedProfile.value as Profile | null
    return !!onPhone.value && selected?.provider === 'local' && selected.model === onPhone.value.path
})
async function useInChat(): Promise<void> {
    if (!onPhoneProfile.value) return
    const refusal = await talosUseLocalModel(chat, onPhoneProfile.value)
    if (refusal) say(t(refusal))
    else openChat()
}
function openChat(): void {
    mostraLaChat()
    void router?.push({ name: 'chat' })
}
async function confirmDelete(file: TalosLocalModelFile): Promise<void> {
    sheet.value = null
    try {
        const orphans = orphanedWith(file)
        const freed = freedBy(file)
        await talosEliminaModelloLocale(settings, file.path, orphans)
        await loadInstalled()
        talosAnnounceLocalCatalogueChange('deleted')
        say(t('localModelsPage.deleted', { s: fmt(freed) }))
    } catch (failure) {
        say(failure instanceof Error ? failure.message : String(failure))
    }
}

/* ---------------- il download ---------------- */
const transfer = computed(() => ((store.transfer?.items ?? []) as readonly TalosLmpTransfer[])
    .find((item) => item.repo === props.repoId) ?? null)
const indeterminate = computed(() => !!transfer.value && (transfer.value.totalBytes <= 0 || talosLmpIndeterminate(transfer.value)))
const transferTitle = computed(() => {
    const item = transfer.value
    if (!item) return name.value
    const quant = talosReadableModelName(item.modelName ?? item.paths[0] ?? '').quant
    return quant ? `${name.value} ${quant}` : name.value
})
const diskFree = computed(() => store.device?.freeStorageBytes ?? null)
const enoughDisk = computed(() => !sel.value || talosFitsOnDisk(sel.value.totalBytes, store.device) !== false)
const refusal = ref<string | null>(null)
async function download(): Promise<void> {
    const v = sel.value
    if (!v || v.fit.tone === 'over' || !enoughDisk.value) return
    refusal.value = null
    const result = await talosDownloadSet(v.key, v.label)
    if (result.ok) return
    refusal.value = result.reason === 'already-running' ? t('localModelsPage.oneAtTime') : String(result.reason ?? '')
}
function pause(item: TalosLmpTransfer): void { void talosPauseManagedModelTransfer(item.id) }
function resume(item: TalosLmpTransfer): void { void talosResumeManagedModelTransfer(item.id) }
async function confirmCancel(item: TalosLmpTransfer): Promise<void> {
    sheet.value = null
    await talosCancelManagedModelTransfer(item.id)
}
function seeMine(): void {
    void router?.push({ name: 'settings-models-local' })
}

/* ---------------- le due righe sotto ---------------- */
function target(view?: 'settings' | 'card') {
    const [owner, repoName] = props.repoId.split('/')
    return {
        name: 'settings-models-local-repo',
        params: { owner, repo: repoName },
        query: { revision: props.revision, ...(view ? { view } : {}) },
    }
}
const CONTEXTS = [2048, 4096, 8192, 16384, 32768] as const
const ctxName = (c: number) => `${Math.round(c / 1024)}K`
const kvName = computed(() => store.kvCacheType === 'f16' ? 'F16'
    : store.kvCacheType === 'q8_0' ? 'Q8_0' : t('localModelsPage.kvAutoShort'))

/* ---------------- le impostazioni ---------------- */
const setFor = computed(() => {
    const v = sel.value ?? versions.value[0] ?? null
    if (onPhone.value) {
        return { q: onPhoneQuant.value, bytes: onPhone.value.bytes, file: onPhone.value.name, key: null as string | null }
    }
    return v ? { q: v.label, bytes: v.totalBytes, file: v.key.split('/').pop() ?? v.key, key: v.key } : null
})
const setExam = computed(() => setFor.value?.key ? exam(setFor.value.key) : null)
/** La cache in uso adesso: quella che l'esame ha risolto, o quella scelta. */
const kvLive = computed<'f16' | 'q8_0'>(() => {
    if (store.kvCacheType === 'f16' || store.kvCacheType === 'q8_0') return store.kvCacheType
    return setExam.value?.kvCacheTypeLabel === 'q8_0' ? 'q8_0' : 'f16'
})
/**
 * Le tre parti della memoria. Con l'header letto vengono dal conto dello store (`ledger`); senza, dalle costanti del
 * bozzetto (0,12 GB ogni 4K di contesto, la metà circa con Q8_0; 0,25 GB per TALOS e il calcolo).
 */
function kvBytesAt(context: number): number {
    return 0.12 * GIB * context / 4096 * (kvLive.value === 'q8_0' ? 0.55 : 1)
}
const RUN_BYTES = 0.25 * GIB
const memory = computed(() => {
    const f = setFor.value
    if (!f) return null
    const ledger = setExam.value?.ledger ?? null
    const row = (label: string) => ledger?.find((r) => r.label === label)?.bytes ?? null
    const weights = row('weights') ?? f.bytes
    const kv = row('kvCache') ?? kvBytesAt(store.context)
    const run = ledger ? (row('compute') ?? 0) + (row('runtime') ?? 0) : RUN_BYTES
    const total = weights + kv + run
    const free = ramFree.value
    const ratio = free ? total / free : null
    // Open right now with at least this context: it fits.
    const running = !!onPhone.value && isOpen(onPhone.value.path) && store.context <= (openModel.value?.contextTokens ?? 0)
    const tone = ratio === null ? 'unknown' : ratio <= 0.82 ? 'ok' : ratio <= 1 || running ? 'tight' : 'over'
    const scale = Math.max(total, free ?? 0) * 1.04
    const w = (x: number) => `${(x / scale * 100).toFixed(1)}%`
    return { weights, kv, run, total, free, tone, w }
})
const toneColour = (tone: string) => tone === 'ok' ? 'var(--talos-success)'
    : tone === 'tight' ? 'var(--talos-warning)' : tone === 'over' ? 'var(--talos-danger)' : 'var(--talos-muted)'
const contexts = computed(() => CONTEXTS.map((c) => {
    const f = setFor.value
    const need = f ? f.bytes + RUN_BYTES + kvBytesAt(c) : null
    const over = need !== null && ramFree.value !== null && need > ramFree.value
    return { c, need, over }
}))
function setContext(c: number, over: boolean): void {
    if (!over) talosSetLocalContext(c)
}
const kvOptions = computed(() => ([
    { k: 'auto' as const, n: t('localModelsPage.kvAuto'), d: t('localModelsPage.kvAutoD', { k: kvLive.value === 'q8_0' ? 'Q8_0' : 'F16' }) },
    { k: 'f16' as const, n: t('localModelsPage.kvF16'), d: t('localModelsPage.kvF16D') },
    { k: 'q8_0' as const, n: t('localModelsPage.kvQ8'), d: t('localModelsPage.kvQ8D') },
]))
const setSpeed = computed(() => {
    const n = setExam.value?.fit.tokensPerSecond
    return n && n > 0 ? t('localModelsPage.tps', { n: new Intl.NumberFormat(locale.value, { maximumFractionDigits: 1 }).format(n) }) : ''
})

/* ---------------- la scheda del modello ---------------- */
const cardFacts = computed(() => {
    const c = card.value
    const trained = sets.value.map((s) => s.examination.state === 'read' ? s.examination.trainedContext : 0).find((n) => n > 0)
        ?? c?.gguf?.contextLength ?? 0
    return [
        { k: t('localModelsPage.cardParams'), v: c?.gguf?.parameters ? t('localModelsPage.cardParamsValue', { b: billions(c.gguf.parameters) }) : '', mono: false },
        { k: t('localModelsPage.cardContext'), v: trained > 0 ? ctxName(trained) : '', mono: false },
        { k: t('localModelsPage.cardLanguages'), v: (c?.languages ?? []).join(', '), mono: false },
        { k: t('localModelsPage.cardLicence'), v: c?.license ?? '', mono: false },
        { k: t('localModelsPage.cardArchitecture'), v: c?.gguf?.architecture ?? '', mono: true },
    ].filter((f) => f.v)
})
/** Il README dell'autore, intero: via il frontmatter, l'HTML e OGNI immagine (la nota sopra lo dice: costano dati). */
const readme = computed(() => talosModelCardMarkdown(card.value?.readme ?? '', { images: false }))

/* ---------------- fogli, link, avvisi ---------------- */
type Sheet = { type: 'repomenu' } | { type: 'cancel', item: TalosLmpTransfer } | { type: 'del', file: TalosLocalModelFile }
const sheet = ref<Sheet | null>(null)
// Preview the exact same selection and order used by confirmDelete.
const deletionFiles = computed(() => {
    const current = sheet.value
    if (current?.type !== 'del') return []
    return [current.file, ...orphanedWith(current.file)]
})
const deletionReason = computed(() => {
    if (deletionFiles.value.length > 1) return t('models.local18DeleteLast')
    if (projectors.value.length && phoneModels.value.length > 1) return t('models.local18DeleteShared')
    return t('models.local18DeleteModel')
})
const hfUrl = computed(() => `https://huggingface.co/${props.repoId}`)
const toast = ref<string | null>(null)
let toastTimer: ReturnType<typeof setTimeout> | null = null
function say(text: string): void {
    toast.value = text
    if (toastTimer) clearTimeout(toastTimer)
    toastTimer = setTimeout(() => { toast.value = null }, 2600)
}
function sheetLabel(s: Sheet): string {
    if (s.type === 'repomenu') return name.value
    if (s.type === 'cancel') return t('localModelsPage.cancelQ', { m: transferTitle.value })
    return t('localModelsPage.delQ', { n: name.value })
}
async function copyLink(): Promise<void> {
    sheet.value = null
    try {
        await writeTalosClipboardText(hfUrl.value)
        say(t('localModelsPage.linkCopied'))
    } catch {
        say(t('localModels.pathCopyRefused'))
    }
}

/* ---------------- vita della pagina: in fondo, quando tutto ciò che `load` tocca esiste già ---------------- */
const releaseTransfers = talosRetainModelTransferObserver()
const stopCatalogue = talosOnLocalCatalogueChange(() => { void loadInstalled() })
watch(() => [props.repoId, props.revision] as const, () => { void load() }, { immediate: true })
onUnmounted(() => {
    generation += 1
    releaseTransfers()
    stopCatalogue()
    if (toastTimer) clearTimeout(toastTimer)
    if (store.repo?.id === props.repoId) talosCloseModelRepo()
})
</script>

<template>
    <div class="lmp lmp-detail" data-testid="talos-models-repo-detail">
        <!-- ============ le impostazioni del modello ============ -->
        <template v-if="view === 'settings'">
            <div class="lmp-head">
                <h1>{{ name }}</h1>
                <div v-if="setFor" class="lmp-repo lmp-mono">{{ [setFor.q, fmt(setFor.bytes)].filter(Boolean).join(' · ') }}</div>
            </div>
            <div class="lmp-columns">
                <div v-if="memory" class="lmp-setsec">
                    <h4>{{ t('localModelsPage.memUse') }}</h4>
                    <div class="lmp-stack" role="img" :aria-label="`${t('localModelsPage.lTot')} ${fmt(memory.total)}${memory.free !== null ? `, ${t('localModelsPage.freeMark', { s: fmt(memory.free) })}` : ''}`">
                        <i :style="{ width: memory.w(memory.weights), background: 'var(--talos-accent)' }" />
                        <i :style="{ width: memory.w(memory.kv), background: 'var(--talos-accent-mid)' }" />
                        <i class="lmp-end" :style="{ width: memory.w(memory.run), background: 'var(--talos-border-strong)' }" />
                        <b v-if="memory.free !== null" :style="{ left: memory.w(memory.free) }" />
                    </div>
                    <div class="lmp-legend lmp-num" role="status">
                        <span class="lmp-sw" style="background:var(--talos-accent)" /><span>{{ t('localModelsPage.lWeights') }}</span><span class="lmp-v">{{ fmt(memory.weights) }}</span>
                        <span class="lmp-sw" style="background:var(--talos-accent-mid)" /><span>{{ t('localModelsPage.lKv') }} · {{ ctxName(store.context) }}</span><span class="lmp-v">{{ fmt(memory.kv) }}</span>
                        <span class="lmp-sw" style="background:var(--talos-border-strong)" /><span>{{ t('localModelsPage.lRun') }}</span><span class="lmp-v">{{ fmt(memory.run) }}</span>
                        <span /><span class="lmp-tot">{{ t('localModelsPage.lTot') }}<template v-if="memory.tone !== 'unknown'"> · <span :style="{ color: toneColour(memory.tone) }">{{ fitWord(memory.tone) }}</span></template></span><span class="lmp-v lmp-tot">{{ fmt(memory.total) }}</span>
                        <template v-if="memory.free !== null">
                            <span /><span>{{ t('models.local18Ram') }}</span><span class="lmp-v">{{ fmt(memory.free) }}</span>
                        </template>
                    </div>
                </div>
                <div class="lmp-stackcards">
                    <div class="lmp-setsec">
                        <h4>{{ t('localModelsPage.ctxH') }}</h4>
                        <p>{{ t('localModelsPage.ctxP') }}</p>
                        <div class="lmp-ctxgrid" role="radiogroup" @keydown="navigateChoices" :aria-label="t('localModelsPage.ctxH')">
                            <button
                                v-for="(opt, i) in contexts"
                                :key="opt.c"
                                type="button"
                                class="lmp-ctxopt"
                                role="radio"
                                :aria-checked="store.context === opt.c"
                                :tabindex="(contexts.some((o) => o.c === store.context) ? store.context === opt.c : i === 0) ? 0 : -1"
                                :aria-disabled="opt.over ? 'true' : undefined"
                                :aria-label="`${ctxName(opt.c)}${opt.need !== null ? `, ${fmt(opt.need)}` : ''}${opt.over ? `, ${t('localModelsPage.ctxOver')}` : ''}`"
                                @click="setContext(opt.c, opt.over)"
                            >
                                <b class="lmp-num">{{ ctxName(opt.c) }}</b>
                                <span class="lmp-num">{{ opt.over ? t('localModelsPage.ctxOver') : opt.need !== null ? fmt(opt.need) : '' }}</span>
                            </button>
                        </div>
                    </div>
                    <div class="lmp-setsec">
                        <h4>{{ t('localModelsPage.kvH') }}</h4>
                        <p>{{ t('localModelsPage.kvP') }}</p>
                        <div class="lmp-list" role="radiogroup" @keydown="navigateChoices" data-testid="talos-lmp-kv" :aria-label="t('localModelsPage.kvH')">
                            <button
                                v-for="opt in kvOptions"
                                :key="opt.k"
                                type="button"
                                class="lmp-vrow"
                                role="radio"
                                :aria-checked="store.kvCacheType === opt.k"
                                :tabindex="store.kvCacheType === opt.k ? 0 : -1"
                                @click="talosSetLocalKvCacheType(opt.k)"
                            >
                                <span class="lmp-radio" aria-hidden="true" />
                                <span class="lmp-rb"><span class="lmp-rn">{{ opt.n }}</span><span class="lmp-rs" style="display:block">{{ opt.d }}</span></span>
                            </button>
                        </div>
                    </div>
                    <div class="lmp-setsec">
                        <div class="lmp-legend lmp-two">
                            <template v-if="setSpeed"><span>{{ t('localModelsPage.speed') }}</span><span class="lmp-v lmp-num">{{ setSpeed }}</span></template>
                            <template v-if="setFor"><span>{{ t('localModelsPage.fileL') }}</span><span class="lmp-v lmp-mono lmp-file">{{ setFor.file }}</span></template>
                        </div>
                        <p class="lmp-hint" style="margin-top:12px">{{ t('localModelsPage.globalNote') }}</p>
                    </div>
                </div>
            </div>
        </template>

        <!-- ============ la scheda del modello ============ -->
        <template v-else-if="view === 'card'">
            <div class="lmp-head">
                <h1>{{ name }}</h1>
                <div class="lmp-repo lmp-mono">{{ t('localModelsPage.cardFrom', { id: repoId }) }}</div>
            </div>
            <div class="lmp-columns">
                <div class="lmp-setsec">
                    <dl v-if="cardFacts.length" class="lmp-kv">
                        <template v-for="f in cardFacts" :key="f.k">
                            <dt>{{ f.k }}</dt><dd :class="f.mono ? 'lmp-mono' : 'lmp-num'">{{ f.v }}</dd>
                        </template>
                    </dl>
                    <p class="lmp-small">{{ t('localModelsPage.cardImgs') }}</p>
                </div>
                <div class="lmp-setsec">
                    <!-- Giudice v3091, punto 9: il README dell'autore INTERO, letto con la stessa strada dei messaggi della chat, senza immagini né badge. -->
                    <div class="lmp-prose" data-testid="talos-lmp-card">
                        <TalosMobileMessageContent v-if="readme" :content="readme" />
                        <p v-else-if="card" class="lmp-hint">{{ t('localModels.noReadme') }}</p>
                    </div>
                    <a class="lmp-btn lmp-full" style="margin-top:8px" :href="hfUrl" target="_blank" rel="noopener noreferrer" data-testid="talos-lmp-card-hf"><TalosLmpIcon name="ext" />{{ t('localModelsPage.openHF') }}</a>
                </div>
            </div>
        </template>

        <!-- ============ la pagina ============ -->
        <template v-else>
            <div class="lmp-identity">
                <Box aria-hidden="true" />
                <div class="lmp-head">
                    <h1>{{ name }}</h1>
                    <div class="lmp-repo lmp-mono">{{ repoId }}</div>
                </div>
                <button ref="repoMenu" type="button" class="lmp-ib" data-testid="talos-lmp-repo-menu" :aria-label="t('localModelsPage.more')" aria-haspopup="dialog" @click="sheet = { type: 'repomenu' }"><TalosLmpIcon name="more" /></button>
            </div>
            <div class="lmp-facts lmp-num">
                <span><GitBranch aria-hidden="true" />{{ revision }}</span>
                <span v-if="versions.length">{{ t('localModels.ggufFormatTag') }}</span>
                <span>{{ t('localModelsPage.tabHub') }}</span>
                <span v-if="facts">{{ facts }}</span>
            </div>

            <template v-if="repo?.failure">
                <div class="lmp-msg lmp-err" role="alert" style="margin-top:14px" data-testid="talos-lmp-repo-error">{{ t('localModelsPage.repoErr') }}</div>
                <button type="button" class="lmp-btn lmp-full" style="margin-top:10px" data-testid="talos-lmp-repo-retry" @click="retry">{{ t('localModelsPage.retry') }}</button>
            </template>
            <template v-else-if="!repo || repo.loading">
                <div class="lmp-card lmp-skel" role="status" :aria-label="t('localModels.loading')" style="margin-top:16px" />
            </template>
            <template v-else>
                <p v-if="summary" class="lmp-sum">{{ summary }}</p>
                <div v-if="speaksItalianNo" class="lmp-msg lmp-warn" role="status">{{ t('localModelsPage.langWarn') }}</div>

                <div class="lmp-columns">
                    <!-- nessuna versione entra -->
                    <div v-if="!pick" class="lmp-card lmp-pick" data-testid="talos-lmp-pick">
                        <h2 class="lmp-lbl"><Cpu aria-hidden="true" />{{ t('localModelsPage.bestFor') }}</h2>
                        <div class="lmp-q">{{ !smallest ? t('models.local18NoFiles') : unmeasured ? t('models.fitReason.unknown-memory-measurement') : t('localModelsPage.noneFits') }}</div>
                        <TalosModelFitBar v-if="unmeasured" tone="unknown" :ratio="null" :label="fitWord('unknown')" />
                        <template v-else-if="smallest">
                            <TalosModelFitBar :tone="'over'" :ratio="smallest.fit.ratio" :label="t('localModelsPage.fitOver')" />
                            <p v-if="smallest.fit.needBytes !== null && ramFree !== null" class="lmp-small">{{ t('localModelsPage.notFitWhy', { q: smallest.label, need: fmt(smallest.fit.needBytes), free: fmt(ramFree) }) }}</p>
                        </template>
                        <button v-if="versions.length > 1" type="button" class="lmp-linkb lmp-disclose" data-testid="talos-lmp-other" :aria-expanded="showOther" @click="showOther = !showOther">{{ showOther ? t('localModelsPage.hideVers') : t('localModelsPage.otherVers', { n: versions.length - 1 }) }}<ChevronDown aria-hidden="true" /></button>
                        <ul v-if="showOther" class="lmp-list lmp-vers" :aria-label="t('localModelsPage.chooseVer')">
                            <li v-for="v in versions" :key="v.key" class="lmp-vrow">
                                <span class="lmp-rb">
                                    <span class="lmp-rt"><span class="lmp-rn lmp-mono">{{ v.label }}</span><span class="lmp-small lmp-num">{{ fmt(v.totalBytes) }}</span></span>
                                    <TalosModelFitBar :tone="v.fit.tone" :ratio="v.fit.ratio" :label="rowLabel(v)" :muted="v.fit.tone === 'over'" />
                                    <span v-if="rowWhy(v)" class="lmp-why">{{ rowWhy(v) }}</span>
                                </span>
                            </li>
                        </ul>
                    </div>

                    <!-- la versione per questo telefono -->
                    <div v-else-if="sel" class="lmp-card lmp-pick" data-testid="talos-lmp-pick">
                        <h2 class="lmp-lbl"><Cpu aria-hidden="true" />{{ t('localModelsPage.bestFor') }}</h2>
                        <div class="lmp-q">
                            <span class="lmp-mono">{{ sel.label }}</span><small class="lmp-num">{{ fmt(sel.totalBytes) }}</small>
                            <span v-if="sel.key === pick.key" class="lmp-chip lmp-acc">{{ t('localModelsPage.recBadge') }}</span>
                        </div>
                        <div class="lmp-estimate lmp-small">
                            <span>{{ t('models.local18RamEstimate') }} · {{ fitLabel(sel) }}</span>
                            <strong v-if="sel.fit.needBytes !== null && sel.fit.freeBytes !== null">{{ fmt(sel.fit.needBytes) }} / {{ fmt(sel.fit.freeBytes) }}</strong>
                        </div>
                        <TalosModelFitBar :tone="sel.fit.tone" :ratio="sel.fit.ratio" label="" />
                        <p v-if="why" class="lmp-small">{{ why }}</p>
                        <div class="lmp-act">
                            <!-- già sul telefono -->
                            <template v-if="onPhone">
                                <div class="lmp-filename lmp-mono">{{ onPhone.name }}</div>
                                <div v-if="onPhoneInUse" class="lmp-btns">
                                    <span class="lmp-chip lmp-acc lmp-big"><TalosLmpIcon name="check" />{{ t('localModelsPage.inUseNow') }}<template v-if="onPhoneQuant"> · {{ onPhoneQuant }}</template></span>
                                    <button type="button" class="lmp-btn" data-testid="talos-lmp-open-chat" @click="openChat">{{ t('localModelsPage.openChat') }}</button>
                                </div>
                                <template v-else>
                                    <div class="lmp-small" style="margin-bottom:8px">{{ t('localModelsPage.onPhone', { q: onPhoneQuant }) }}</div>
                                    <div class="lmp-btns">
                                        <button v-if="onPhoneProfile" type="button" class="lmp-btn lmp-pri" data-testid="talos-lmp-use" @click="useInChat"><TalosLmpIcon name="chat" />{{ t('localModelsPage.useInChat') }}</button>
                                        <button ref="removeButton" type="button" class="lmp-btn lmp-dan" data-testid="talos-lmp-delete" @click="sheet = { type: 'del', file: onPhone }">{{ t('localModelsPage.del') }}</button>
                                    </div>
                                </template>
                                <p v-if="onPhoneOthers" class="lmp-small" data-testid="talos-lmp-on-phone-more">
                                    {{ t('localModelsPage.onPhoneMore', { list: onPhoneOthers }) }}
                                    <button type="button" class="lmp-linkb" @click="seeMine">{{ t('localModelsPage.seeMine') }}</button>
                                </p>
                            </template>
                            <!-- sta arrivando -->
                            <template v-else-if="transfer">
                                <div class="lmp-dlh" role="status"><b>{{ transfer.phase === 'failed' ? '' : talosLmpPhaseText(transfer, t, locale) }}</b></div>
                                <div v-if="transfer.phase === 'failed'" class="lmp-msg lmp-err" role="alert" style="margin:0 0 4px">
                                    {{ talosLmpPhaseText(transfer, t, locale) }}
                                    <button v-if="/space|storage|disk|ENOSPC/i.test(transfer.failure ?? '')" type="button" class="lmp-linkb" @click="seeMine">{{ t('localModelsPage.seeMine') }}</button>
                                </div>
                                <div
                                    class="lmp-pbar"
                                    :class="{ 'lmp-ind': indeterminate, 'lmp-stop': transfer.phase === 'failed' }"
                                    role="progressbar"
                                    :aria-label="transferTitle"
                                    v-bind="indeterminate ? {} : { 'aria-valuemin': 0, 'aria-valuemax': 100, 'aria-valuenow': talosLmpPercent(transfer) }"
                                ><i :style="indeterminate ? {} : { width: `${talosLmpPercent(transfer)}%` }" /></div>
                                <div class="lmp-dlh lmp-small lmp-num"><span>{{ transfer.totalBytes > 0 ? talosLmpOfTotal(transfer, t, locale) : fmt(transfer.haveBytes) }}</span><span v-if="transfer.totalBytes > 0">{{ talosLmpEta(transfer, t) }}</span></div>
                                <p v-if="transfer.phase === 'running'" class="lmp-small">{{ t('localModelsPage.mobileData') }}</p>
                                <div v-if="transfer.phase !== 'verifying' && transfer.phase !== 'pausing'" class="lmp-btns" style="margin-top:10px">
                                    <button v-if="talosLmpCanPause(transfer)" type="button" class="lmp-btn" data-testid="talos-lmp-dl-pause" @click="pause(transfer)"><TalosLmpIcon name="pause" />{{ t('localModelsPage.pause') }}</button>
                                    <button v-else-if="talosLmpCanResume(transfer)" type="button" class="lmp-btn lmp-pri" data-testid="talos-lmp-dl-resume" @click="resume(transfer)"><TalosLmpIcon name="play" />{{ transfer.phase === 'failed' && !/space|storage|disk|ENOSPC/i.test(transfer.failure ?? '') ? t('localModelsPage.retryDl') : t('localModelsPage.resume') }}</button>
                                    <button type="button" class="lmp-btn lmp-dan" data-testid="talos-lmp-dl-cancel" @click="sheet = { type: 'cancel', item: transfer }">{{ t('localModelsPage.cancel') }}</button>
                                </div>
                            </template>
                            <!-- da scaricare -->
                            <template v-else>
                                <button type="button" class="lmp-btn lmp-pri lmp-full" data-testid="talos-lmp-download" :disabled="!enoughDisk || sel.fit.tone === 'over'" @click="download"><TalosLmpIcon name="dl" />{{ t('localModelsPage.download', { q: sel.label, s: fmt(sel.totalBytes) }) }}</button>
                                <div v-if="!enoughDisk && diskFree !== null" class="lmp-msg lmp-err" role="alert">
                                    <b>{{ t('localModelsPage.needSpace', { need: fmt(sel.totalBytes), have: fmt(diskFree) }) }}</b>{{ t('localModelsPage.needSpaceFix') }}
                                    <button type="button" class="lmp-linkb" @click="seeMine">{{ t('localModelsPage.seeMine') }}</button>
                                </div>
                                <div v-if="refusal" class="lmp-msg lmp-warn" role="alert">{{ refusal }}</div>
                            </template>
                        </div>
                        <button v-if="versions.length > 1" type="button" class="lmp-linkb lmp-disclose" data-testid="talos-lmp-other" :aria-expanded="showOther" @click="showOther = !showOther">{{ showOther ? t('localModelsPage.hideVers') : t('localModelsPage.otherVers', { n: versions.length - 1 }) }}<ChevronDown aria-hidden="true" /></button>
                        <div v-if="showOther" class="lmp-list lmp-vers" role="radiogroup" @keydown="navigateChoices" :aria-label="t('localModelsPage.chooseVer')">
                            <button
                                v-for="v in versions"
                                :key="v.key"
                                type="button"
                                class="lmp-vrow"
                                role="radio"
                                :aria-checked="v.key === sel.key"
                                :tabindex="v.key === sel.key ? 0 : -1"
                                :aria-disabled="v.fit.tone === 'over' ? 'true' : undefined"
                                @click="choose(v)"
                            >
                                <span class="lmp-radio" aria-hidden="true" />
                                <span class="lmp-rb">
                                    <span class="lmp-rt">
                                        <span class="lmp-rn lmp-mono">{{ v.label }}</span><span class="lmp-small lmp-num">{{ fmt(v.totalBytes) }}</span>
                                        <span v-if="v.key === pick.key" class="lmp-chip lmp-acc">{{ t('localModelsPage.recBadge') }}</span>
                                    </span>
                                    <TalosModelFitBar :tone="v.fit.tone" :ratio="v.fit.ratio" :label="rowLabel(v)" :muted="v.fit.tone === 'over'" />
                                    <span v-if="rowWhy(v)" class="lmp-why">{{ rowWhy(v) }}</span>
                                </span>
                            </button>
                        </div>
                    </div>

                    <div class="lmp-card lmp-jumps">
                        <RouterLink :to="target('settings')" class="lmp-navrow" data-testid="talos-lmp-nav-settings">
                            <TalosLmpIcon name="tune" />
                            <span class="lmp-rb">{{ t('localModelsPage.settings') }}<small class="lmp-num">{{ t('localModelsPage.settingsRow', { c: ctxName(store.context), k: kvName }) }}</small></span>
                            <TalosLmpIcon name="chev" />
                        </RouterLink>
                        <RouterLink :to="target('card')" class="lmp-navrow" data-testid="talos-lmp-nav-card">
                            <TalosLmpIcon name="doc" />
                            <span class="lmp-rb">{{ t('localModelsPage.readCard') }}<small>{{ t('localModelsPage.readCardSub') }}</small></span>
                            <TalosLmpIcon name="chev" />
                        </RouterLink>
                    </div>
                </div>
            </template>
        </template>

        <!-- ============ fogli ============ -->
        <TalosLmpSheet v-if="sheet" :label="sheetLabel(sheet)" @close="sheet = null">
            <template v-if="sheet.type === 'repomenu'">
                <h3>{{ name }}</h3>
                <p class="lmp-mono" style="font-size:calc(.78rem * var(--talos-ui-scale, 1))">{{ repoId }}</p>
                <a class="lmp-sitem" :href="hfUrl" target="_blank" rel="noopener noreferrer" data-testid="talos-lmp-open-hf" @click="sheet = null"><TalosLmpIcon name="ext" />{{ t('localModelsPage.openHF') }}</a>
                <button type="button" class="lmp-sitem" data-testid="talos-lmp-copy-link" @click="copyLink"><TalosLmpIcon name="link" />{{ t('localModelsPage.copyLink') }}</button>
            </template>
            <template v-else-if="sheet.type === 'cancel'">
                <h3>{{ t('localModelsPage.cancelQ', { m: transferTitle }) }}</h3>
                <p>{{ t('localModelsPage.cancelP') }}</p>
                <div class="lmp-btns">
                    <button type="button" class="lmp-btn" @click="sheet = null">{{ t('localModelsPage.keep') }}</button>
                    <button type="button" class="lmp-btn lmp-dan lmp-fill" data-testid="talos-lmp-dl-confirm-cancel" @click="confirmCancel(sheet.item)">{{ t('localModelsPage.confirmCancel') }}</button>
                </div>
            </template>
            <template v-else>
                <h3>{{ t('localModelsPage.delQ', { n: name }) }}</h3>
                <p>{{ deletionReason }}<template v-if="onPhoneInUse"> {{ t('localModelsPage.delInUse') }}</template></p>
                <ul class="lmp-delete-files">
                    <li v-for="file in deletionFiles" :key="file.path">
                        <component :is="file.conversational === false ? ImageIcon : Box" aria-hidden="true" />
                        <div>
                            <b class="lmp-mono" data-testid="talos-lmp-delete-file">{{ file.name }}</b>
                            <div class="lmp-small">
                                {{ file.conversational === false ? t('models.local18Projector') : t('models.local18Model') }} · {{ fmt(file.bytes) }}
                            </div>
                        </div>
                    </li>
                </ul>
                <div class="lmp-total" data-testid="talos-lmp-delete-total">
                    <span>{{ t('models.local18Total') }}</span><strong>{{ fmt(freedBy(sheet.file)) }}</strong>
                </div>
                <div class="lmp-btns">
                    <button type="button" class="lmp-btn" data-testid="talos-models-cancel-delete" @click="sheet = null">{{ t('localModelsPage.cancel') }}</button>
                    <button type="button" class="lmp-btn lmp-dan lmp-fill" data-testid="talos-models-delete-confirm" @click="confirmDelete(sheet.file)">{{ t('localModelsPage.delConfirm') }}</button>
                </div>
            </template>
        </TalosLmpSheet>
        <Teleport to="body">
            <div v-if="toast" class="lmp-toast" role="status">{{ toast }}</div>
        </Teleport>
    </div>
</template>
