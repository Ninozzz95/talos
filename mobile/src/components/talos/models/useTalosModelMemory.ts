import { computed, onUnmounted, watch } from 'vue'
import { talosDeviceWithModelClosed } from '@/lib/models/fit'
import { talosOnLocalCatalogueChange } from '@/lib/models/localCatalogueSignal'
import { talosLocalWarmState } from '@/lib/models/localWarmState'
import { talosLocalModels, talosRefreshDeviceCapacity } from '@/stores/localModels'

/**
 * The memory a model on these pages is judged on (0.2.11).
 *
 * The engine closes the open model before it opens another, so every verdict counts the open one as given back, as the
 * chat does (`talosDeviceWithModelClosed`). The free memory SHOWN stays the measured one.
 */
export function useTalosModelMemory() {
    const warm = talosLocalWarmState()
    const open = computed(() => talosLocalModels.openModel ?? null)
    const judged = computed(() => {
        const device = talosLocalModels.device
        return device ? talosDeviceWithModelClosed(device, open.value?.shape, open.value?.contextTokens) : null
    })
    const isOpen = (path: string) => open.value?.path === path
        || (warm.value.phase === 'ready' && warm.value.path === path)
    /** A model that is open does fit: an estimate that says otherwise stops at «tight». */
    function spareOpen<T extends { tone: string, ratio: number | null }>(fit: T, path: string): T {
        return fit.tone === 'over' && isOpen(path) ? { ...fit, tone: 'tight', ratio: 1 } : fit
    }

    const measure = () => { void talosRefreshDeviceCapacity() }
    watch(() => [warm.value.phase, warm.value.path] as const, ([phase]) => { if (phase !== 'opening') measure() })
    const stopCatalogue = talosOnLocalCatalogueChange(measure)
    // Android may have closed the model while TALOS was behind: memory that is no longer held must not be counted.
    const onVisible = () => { if (document.visibilityState === 'visible') measure() }
    document.addEventListener('visibilitychange', onVisible)
    onUnmounted(() => {
        stopCatalogue()
        document.removeEventListener('visibilitychange', onVisible)
    })
    return { judged, open, isOpen, spareOpen }
}
