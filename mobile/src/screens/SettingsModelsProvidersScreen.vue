<script setup lang="ts">
import { defineAsyncComponent } from 'vue'
import { ChevronDown, SlidersHorizontal } from '@lucide/vue'
import { useTalosI18n } from '@/i18n'
import TalosMobilePageHeader from '@/components/talos/ui/TalosMobilePageHeader.vue'
import TalosMobileProviderRuntimePanel from '@/components/talos/models/TalosMobileProviderRuntimePanel.vue'
import TalosMobileHuggingFaceAccessCard from '@/components/talos/models/TalosMobileHuggingFaceAccessCard.vue'

const { t } = useTalosI18n()
const TalosMobileModelAdvancedOptions = defineAsyncComponent(
    () => import('@/components/talos/models/TalosMobileModelAdvancedOptions.vue'),
)
</script>

<template>
    <section data-testid="settings-models-providers-screen" class="provider-page">
        <TalosMobilePageHeader :title="t('models.providerAccessTitle')" :subtitle="t('models.providerAccessDescription')" />
        <TalosMobileHuggingFaceAccessCard />
        <TalosMobileProviderRuntimePanel />
        <details data-testid="talos-provider-manual" class="provider-card">
            <summary class="provider-toggle">
                <span class="provider-mark"><SlidersHorizontal aria-hidden="true" /></span>
                <span class="provider-heading">
                    <strong>{{ t('models.provider18Manual') }}</strong>
                    <span class="provider-hint">{{ t('models.advancedManualModels') }}</span>
                </span>
                <ChevronDown class="provider-chevron" aria-hidden="true" />
            </summary>
            <TalosMobileModelAdvancedOptions />
        </details>
    </section>
</template>
