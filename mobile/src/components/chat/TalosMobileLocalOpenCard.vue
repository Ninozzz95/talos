<script setup lang="ts">
/**
 * La carta dell'apertura del modello locale, sopra la barra di scrittura della Chat — bozzetto «Modelli locali e
 * Hugging Face» 0.1.52 (scena «Primo caricamento» e «Apertura fallita», righe 936-960), giudice v3091.
 *
 * Legge lo stato che scrive `localWarmSelectedModel.ts` (non apre niente da sé) e, mentre il modello si apre, chiede
 * al motore a che punto è ogni mezzo secondo: finché il numero non si muove la barra è indeterminata (una percentuale
 * inventata sarebbe una bugia), poi è una barra vera con `aria-valuenow`. Montandosi si iscrive come superficie: gli
 * avvisi a comparsa della stessa notizia tacciono finché la carta è a schermo.
 *
 * ⛔ Il tempo in token al secondo NON si scrive qui (giudice v3091, eccezione 7): «Pronto», e basta, finché non c'è una
 * misura vera di quel modello su quel telefono.
 */
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { useTalosI18n } from '@/i18n'
import { talosClaimLocalWarmSurface, talosLocalWarmState } from '@/lib/models/localWarmState'
import { talosRepoIdFromPath } from '@/lib/models/localModelsPage'
import { talosFormatBytes } from '@/lib/models/presentation'
import { talosCancelSelectedLocalModelOpen, talosWarmSelectedLocalModel } from '@/lib/models/localWarmSelectedModel'
import { talosLocalEngineLazy } from '@/services/localEngineLazy'

const props = defineProps<{ modelPath: string }>()
const { t } = useTalosI18n()
const router = useRouter()

/** Ogni quanto si chiede al motore a che punto è. Lo stesso passo della pagina dei modelli. */
const PASSO_MS = 500

const stato = talosLocalWarmState()
const mio = computed(() => stato.value.path === props.modelPath ? stato.value : null)
const fase = computed(() => mio.value?.phase ?? 'idle')

const pct = ref(0)
const gpu = ref(false)
const fermando = ref(false)

let timer: ReturnType<typeof setInterval> | null = null
function fermaIlPasso(): void {
    if (timer !== null) clearInterval(timer)
    timer = null
}
async function leggi(): Promise<void> {
    try {
        const motore = await talosLocalEngineLazy()
        const esito = await motore.talosLocalModelLoadState()
        if (fase.value !== 'opening') return
        if (esito.fraction !== null && Number.isFinite(esito.fraction)) {
            pct.value = Math.max(pct.value, Math.min(99, Math.round(esito.fraction * 100)))
        }
        gpu.value = esito.preparingGpu
    } catch {
        // Un motore che non risponde lascia la barra indeterminata: nessun numero inventato.
    }
}
watch(fase, (ora) => {
    fermaIlPasso()
    if (ora === 'opening') {
        pct.value = 0
        gpu.value = false
        fermando.value = false
        void leggi()
        timer = setInterval(() => { void leggi() }, PASSO_MS)
    } else {
        fermando.value = false
    }
}, { immediate: true })

let rilascia: (() => void) | null = null
onMounted(() => { rilascia = talosClaimLocalWarmSurface() })
onBeforeUnmount(() => {
    fermaIlPasso()
    rilascia?.()
    rilascia = null
})

const primaRiga = computed(() => {
    const bytes = mio.value?.bytes ?? null
    return bytes !== null && bytes > 0 ? t('localModelsPage.loadFirst', { s: talosFormatBytes(bytes) }) : t('localModelsPage.loadFirstNoSize')
})
const causa = computed(() => {
    const libera = mio.value?.freeBytes ?? null
    const serve = mio.value?.needBytes ?? null
    return libera !== null && serve !== null
        ? t('localModelsPage.loadFailP', { free: talosFormatBytes(libera), need: talosFormatBytes(serve) })
        : t('localModelsPage.loadFailPNoMeasure')
})

function annulla(): void {
    if (fermando.value) return
    fermando.value = true
    void talosCancelSelectedLocalModelOpen()
}
function riprova(): void {
    void talosWarmSelectedLocalModel(props.modelPath)
}
async function piuPiccola(): Promise<void> {
    const id = talosRepoIdFromPath(props.modelPath)
    if (id) {
        const [owner, repo] = id.split('/')
        void router?.push({ name: 'settings-models-local-repo', params: { owner, repo }, query: { revision: 'main' } })
        return
    }
    const { talosSetBrowseTab } = await import('@/stores/localModels')
    talosSetBrowseTab('hub')
    void router?.push({ name: 'settings-models-local' })
}
</script>

<template>
    <article
        v-if="fase === 'opening'"
        data-testid="talos-local-open-card" role="status" aria-live="polite"
        class="mx-3 mb-2 flex flex-col gap-1 rounded-[var(--talos-radius-card)] border border-[var(--talos-border)] bg-[var(--talos-panel)] p-[var(--talos-space-card)] text-[var(--talos-text)]"
    >
        <p class="font-semibold">{{ pct > 0 ? t('localModelsPage.loadPct', { p: pct }) : t('localModelsPage.loadStart') }}</p>
        <p v-if="pct === 0" data-testid="talos-local-open-first" class="text-sm text-[var(--talos-muted)]">{{ primaRiga }}</p>
        <p v-if="gpu" data-testid="talos-local-open-gpu" class="text-sm text-[var(--talos-muted)]">{{ t('localModelsPage.loadGpu') }}</p>
        <div
            v-if="pct > 0"
            data-testid="talos-local-open-bar" role="progressbar" aria-valuemin="0" aria-valuemax="100" :aria-valuenow="pct"
            class="my-1 h-2 overflow-hidden rounded-full bg-[var(--talos-active)]"
        >
            <i class="block h-full rounded-full bg-[var(--talos-accent)] transition-[width]" :style="{ width: `${pct}%` }" />
        </div>
        <div v-else data-testid="talos-local-open-bar" class="talos-local-open-ind my-1 h-2 overflow-hidden rounded-full bg-[var(--talos-active)]">
            <i class="block h-full w-[35%] rounded-full bg-[var(--talos-accent)]" />
        </div>
        <button
            type="button" data-testid="talos-local-open-cancel" :disabled="fermando"
            class="min-h-touch self-start bg-transparent px-0.5 text-[var(--talos-link)] underline underline-offset-[3px] disabled:no-underline disabled:opacity-70"
            @click="annulla"
        >
            {{ fermando ? t('localModelsPage.loadStop') : t('localModelsPage.cancel') }}
        </button>
    </article>
    <p
        v-else-if="fase === 'ready' && mio?.openMs !== null && mio?.openMs !== undefined"
        data-testid="talos-local-open-ready" role="status"
        class="mx-3 mb-2 text-sm text-[var(--talos-success)]"
    >{{ t('localModelsPage.loadReady') }}</p>
    <p
        v-else-if="fase === 'cancelled'"
        data-testid="talos-local-open-cancelled" role="status"
        class="mx-3 mb-2 text-sm text-[var(--talos-muted)]"
    >{{ t('localModelsPage.loadCancelled') }}</p>
    <article
        v-else-if="fase === 'failed'"
        data-testid="talos-local-open-failed" role="alert"
        class="mx-3 mb-2 flex flex-col gap-2 rounded-[var(--talos-radius-card)] border border-[var(--talos-danger-border)] bg-[var(--talos-danger-soft)] p-[var(--talos-space-card)] text-[var(--talos-text)]"
    >
        <p class="font-semibold">{{ t('localModelsPage.loadFailH') }}</p>
        <p data-testid="talos-local-open-why" class="text-sm">{{ causa }}</p>
        <div class="flex flex-wrap gap-2">
            <button
                type="button" data-testid="talos-local-open-retry"
                class="min-h-touch flex-1 rounded-xl border border-[var(--talos-accent)] bg-[var(--talos-accent)] px-3 font-semibold text-[var(--talos-accent-text)]"
                @click="riprova"
            >{{ t('localModelsPage.retryDl') }}</button>
            <button
                type="button" data-testid="talos-local-open-smaller"
                class="min-h-touch flex-1 rounded-xl border border-[var(--talos-border-strong)] bg-transparent px-3 font-semibold"
                @click="piuPiccola"
            >{{ t('localModelsPage.smaller') }}</button>
        </div>
    </article>
</template>

<style scoped>
.talos-local-open-ind i { animation: talos-local-open-ind 1.4s ease-in-out infinite; }
@keyframes talos-local-open-ind { 0% { transform: translateX(-100%); } 100% { transform: translateX(290%); } }
@media (prefers-reduced-motion: reduce) { .talos-local-open-ind i { animation: none; } }
</style>
