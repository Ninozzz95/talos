<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { RefreshCw } from '@lucide/vue'
import { useTalosI18n } from '@/i18n'
import { TALOS_STORAGE_RESERVE_BYTES } from '@/lib/models/fit'
import { talosFormatBytes } from '@/lib/models/presentation'
import { talosLocalModels, talosRefreshDeviceCapacity } from '@/stores/localModels'
import { talosLocalEngineStatus, type TalosLocalEngineStatus } from '@/services/localEngine'

const { t } = useTalosI18n()
const measuring = ref(false)
const failed = ref(false)
const engine = ref<TalosLocalEngineStatus | null>(null)

function measuredBytes(value: unknown): string | null {
    return typeof value === 'number' && Number.isFinite(value) && value > 0
        ? talosFormatBytes(value)
        : null
}

const device = computed(() => talosLocalModels.device)
const ram = computed(() => measuredBytes(device.value?.availableRamBytes))
const storage = computed(() => measuredBytes(device.value?.freeStorageBytes))
const reserve = talosFormatBytes(TALOS_STORAGE_RESERVE_BYTES)
const deviceName = computed(() => device.value?.deviceModel?.trim())
const engineLabel = computed(() => {
    if (!engine.value) return null
    if (!engine.value.available) return t('localModels.engineMissing')
    // «OpenCL,CPU» arriva cosi' dal motore: a schermo si legge «OpenCL, CPU» (Pad, 14/09).
    const backends = String(engine.value.backends || '').split(',').map((b) => b.trim()).filter(Boolean).join(', ')
    return t('localModels.engineReady', { backends: backends || '—' })
})

async function measure(): Promise<void> {
    measuring.value = true
    failed.value = false
    try {
        await talosRefreshDeviceCapacity()
    } catch {
        failed.value = true
    } finally {
        measuring.value = false
    }
}

onMounted(async () => {
    await Promise.all([
        measure(),
        talosLocalEngineStatus().then((status) => { engine.value = status }).catch(() => undefined),
    ])
})
</script>

<template>
    <article data-testid="talos-model-lab-device" class="model-capacity">
        <header>
            <h2 class="talos-title" data-testid="talos-device-capacity-eyebrow">{{ t('models.hub18Resources') }}</h2>
            <button
                type="button"
                data-testid="talos-device-capacity-retry"
                class="talos-pressable"
                :disabled="measuring"
                :aria-label="t('models.measureAgain')"
                @click="measure"
            >
                <RefreshCw :class="{ 'animate-spin': measuring }" aria-hidden="true" />
            </button>
        </header>
        <dl aria-live="polite" :aria-busy="measuring">
            <div>
                <dt>{{ t('models.hub18Ram') }}</dt>
                <dd>{{ ram ?? t('models.hub18Pending') }}</dd>
            </div>
            <div>
                <dt>{{ t('models.hub18Storage') }}</dt>
                <dd>{{ storage ?? t('models.hub18Pending') }}</dd>
            </div>
        </dl>
        <p>{{ t('models.safetyReserve') }} · {{ reserve }}</p>
        <p v-if="deviceName || engineLabel">
            <strong v-if="deviceName">{{ deviceName }}</strong>
            <span v-if="engineLabel" class="block">{{ engineLabel }}</span>
        </p>
        <p v-if="failed" role="alert">{{ t('models.measureFailed') }}</p>
    </article>
</template>
