<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import { ArrowLeft, ArrowRight, ExternalLink, ImageOff, Minus, Plus, X } from '@lucide/vue'
import { Button } from '@/components/ui/button'
import { useTalosModalSurface } from '@/composables/useTalosModalSurface'
import { useTalosI18n } from '@/i18n'
import type { TalosMobileBrowserEvidenceArtifact } from '@/lib/browser/browserContracts'

const props = defineProps<{
    artifacts: readonly TalosMobileBrowserEvidenceArtifact[]
}>()

const { tTesto } = useTalosI18n()

const open = ref(false)
const activeIndex = ref(0)
const zoom = ref(1)
const activeArtifact = computed(() => props.artifacts[activeIndex.value] ?? null)
const viewport = ref<HTMLElement | null>(null)
const imageUnavailable = ref(false)
const sourceHost = computed(() => {
    const url = activeArtifact.value?.source_url
    if (!url) return ''
    try { return new URL(url).host } catch { return '' }
})

// R1-1 — reka Dialog never renders on the owner's WebView (F5.2 evidence):
// the capture lightbox was unreachable on device. Manual Teleport surface
// with the shared modality (inert #app, Tab trap, Escape/backdrop close).
// R1-SF-B1: this host is ALWAYS mounted under browser evidence — modality
// must follow the open STATE or the whole app goes inert with no modal.
const surfaceRoot = ref<HTMLElement | null>(null)
const { trapTab } = useTalosModalSurface(surfaceRoot, {
    active: computed(() => open.value && activeArtifact.value !== null),
})

function openArtifact(artifactId: string): boolean {
    const index = props.artifacts.findIndex((artifact) => artifact.id === artifactId)
    if (index < 0) return false
    activeIndex.value = index
    zoom.value = 1
    imageUnavailable.value = false
    openFailure.value = null
    open.value = true
    return true
}

function step(delta: number): void {
    if (props.artifacts.length < 2) return
    activeIndex.value = (activeIndex.value + delta + props.artifacts.length) % props.artifacts.length
    zoom.value = 1
}

function changeZoom(delta: number): void {
    // aria-disabled conserva il fuoco e permette Esc anche se l’immagine fallisce durante lo zoom.
    if (imageUnavailable.value) return
    const previous = zoom.value
    zoom.value = Math.min(4, Math.max(1, Number((zoom.value + delta).toFixed(2))))
    if (previous === zoom.value) return
    const ratio = zoom.value / previous
    const area = viewport.value
    if (!area) return
    // Mantiene al centro il punto che si stava osservando, lasciando raggiungibili tutti i bordi.
    const left = (area.scrollLeft + area.clientWidth / 2) * ratio - area.clientWidth / 2
    const top = (area.scrollTop + area.clientHeight / 2) * ratio - area.clientHeight / 2
    void nextTick(() => area.scrollTo({ left, top }))
}

// Owner 2026-12-02: «Apri pagina attiva» emitted an event nobody listened to,
// and «Riprova» / the tap on the capture had no real action behind them. The
// first now opens the page in the user's own browser (his tap, his cookies);
// the other two are gone until something real can answer them.
const openFailure = ref<string | null>(null)
watch([() => activeArtifact.value?.id, () => activeArtifact.value?.preview_uri], () => {
    openFailure.value = null
    imageUnavailable.value = false
    zoom.value = 1
})

async function openLive(url: string): Promise<void> {
    const original = activeArtifact.value
    openFailure.value = null
    const { openTalosLinkOnce } = await import('@/services/inAppBrowserService')
    if (!await openTalosLinkOnce(url, 'system_browser') && open.value && activeArtifact.value === original) {
        openFailure.value = tTesto('library.linkOpenFailed', { url })
    }
}

defineExpose({ openArtifact })
</script>

<template>
    <Teleport to="body">
    <!-- R1-SF-B2: explicit pointer-events-auto — a vaul drawer sets
         body{pointer-events:none}, which would make this surface
         hit-test-transparent. -->
    <div
        v-if="open && activeArtifact"
        class="pointer-events-auto fixed inset-0 z-[85] flex items-center justify-center p-2"
    >
        <div class="absolute inset-0 bg-black/50 backdrop-blur-[2px]" aria-hidden="true" @click="open = false" />
        <div
            ref="surfaceRoot"
            role="dialog"
            aria-modal="true"
            :aria-label="$t('browser.captureTitle')"
            tabindex="-1"
            data-testid="talos-mobile-browser-frame"
            :data-zoom="String(zoom)"
            class="capture-frame"
            @keydown.escape.stop="open = false"
            @keydown="trapTab"
        >
            <header>
                <div class="min-w-0 flex-1" aria-live="polite">
                    <h2 class="text-base font-semibold">{{ $t('browser.captureTitle') }}</h2>
                    <bdi class="capture-origin">{{ sourceHost || $t('browser.missingSource') }}</bdi>
                </div>
                <Button type="button" size="icon" variant="ghost" :aria-label="$t('browser.closeCapture')" @click="open = false">
                    <X aria-hidden="true" />
                </Button>
            </header>
            <div
                ref="viewport"
                role="region"
                :aria-label="$t('browser.currentCapture')"
                :tabindex="zoom > 1 ? 0 : -1"
                data-testid="browser-capture-viewport"
                class="capture-viewport"
            >
                <p v-if="imageUnavailable" role="alert" class="capture-missing">
                    <ImageOff class="size-6" aria-hidden="true" />
                    {{ $t('browser.unavailableCapture') }}
                </p>
                <img
                    v-else
                    :key="activeArtifact.id"
                    data-testid="talos-mobile-browser-frame-image"
                    :src="activeArtifact.preview_uri ?? undefined"
                    :alt="$t('browser.currentCapture')"
                    :style="{ width: zoom * 100 + '%', height: zoom * 100 + '%' }"
                    @error="imageUnavailable = true; zoom = 1"
                >
            </div>
            <div class="capture-actions">
                <p class="capture-caption" aria-live="polite">{{ $t('browser.capturePosition', { current: activeIndex + 1, total: artifacts.length }) }}</p>
                <div role="group" class="capture-controls" :aria-label="$t('browser.captureControls')">
                    <Button type="button" size="icon" variant="ghost" :aria-label="$t('browser.previousCapture')" :disabled="artifacts.length < 2" @click="step(-1)">
                        <ArrowLeft aria-hidden="true" />
                    </Button>
                    <Button type="button" size="icon" variant="ghost" data-testid="browser-capture-next" :aria-label="$t('browser.nextCapture')" :disabled="artifacts.length < 2" @click="step(1)">
                        <ArrowRight aria-hidden="true" />
                    </Button>
                    <Button type="button" size="icon" variant="ghost" class="ms-auto" :aria-label="$t('browser.zoomOut')" :aria-disabled="imageUnavailable || zoom <= 1" @click="changeZoom(-0.5)">
                        <Minus aria-hidden="true" />
                    </Button>
                    <output>{{ zoom * 100 }}%</output>
                    <Button type="button" size="icon" variant="ghost" data-testid="browser-zoom-in" :aria-label="$t('browser.zoomIn')" :aria-disabled="imageUnavailable || zoom >= 4" @click="changeZoom(0.5)">
                        <Plus aria-hidden="true" />
                    </Button>
                </div>
                <p v-if="openFailure" role="alert" class="capture-error">{{ openFailure }}</p>
                <Button
                    v-if="activeArtifact.source_url"
                    type="button"
                    class="capture-open"
                    data-testid="talos-mobile-browser-open-live"
                    @click="openLive(activeArtifact.source_url)"
                >
                    <ExternalLink class="size-4" aria-hidden="true" />
                    {{ $t('browser.openLivePage') }}
                </Button>
            </div>

        </div>
    </div>
    </Teleport>
</template>

<style scoped>
.capture-frame {
    position: relative;
    z-index: 1;
    display: flex;
    flex-direction: column;
    gap: 0.625rem;
    width: min(100%, 64rem);
    height: min(100%, 54rem);
    min-width: 0;
    padding: 0.75rem;
    overflow: auto;
    overscroll-behavior: contain;
    overflow-wrap: anywhere;
    border: 1px solid var(--talos-border);
    border-radius: 1.125rem;
    background: var(--talos-window-bg);
    color: var(--talos-text);
    outline: none;
    --capture-target: max(48px, var(--talos-touch-target, 3rem));
}
.capture-frame header, .capture-controls { display: flex; align-items: center; flex: none; }
.capture-frame header { gap: 0.5rem; }
.capture-origin, .capture-caption { display: block; font-size: var(--text-sm); line-height: 1.4; color: var(--talos-muted); }
.capture-origin { max-height: 4.2em; overflow-y: auto; }
.capture-viewport {
    min-width: 0;
    min-height: 7rem;
    flex: 1;
    overflow: auto;
    overscroll-behavior: contain;
    background: var(--talos-panel-soft, var(--talos-background));
    border-radius: 0.875rem;
}
.capture-viewport img { display: block; max-width: none; max-height: none; object-fit: contain; }
.capture-viewport:focus-visible, .capture-frame button:focus-visible { outline: 2px solid var(--talos-ring); outline-offset: -2px; }
.capture-missing { display: grid; height: 100%; place-content: center; justify-items: center; gap: 0.75rem; padding: 1rem; text-align: center; }
.capture-actions { flex: none; display: grid; gap: 0.375rem; width: min(100%, 36rem); align-self: center; }
.capture-controls { flex-wrap: wrap; }
.capture-controls button[aria-disabled="true"] { opacity: 0.5; cursor: default; }
.capture-frame button { min-width: var(--capture-target); min-height: var(--capture-target); }
.capture-controls output { min-width: 3.75em; text-align: center; font-size: var(--text-sm); font-variant-numeric: tabular-nums; }
.capture-frame .capture-open { height: auto; white-space: normal; border-radius: 0.875rem; padding: 0.625rem; }
.capture-error { color: var(--talos-danger); font-size: var(--text-sm); }
@media (min-width: 620px) and (max-height: 520px) {
    .capture-frame {
        display: grid;
        grid-template-columns: minmax(0, 1fr) minmax(17rem, 37%);
        grid-template-rows: auto minmax(7rem, 1fr);
    }
    .capture-frame header { grid-column: 1 / -1; }
    .capture-actions { align-self: stretch; align-content: start; overflow-y: auto; }
}
@media (prefers-reduced-motion: reduce) {
    .capture-frame button { transition: none; }
}
</style>
