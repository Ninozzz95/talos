<script setup lang="ts">
import { defineAsyncComponent } from 'vue'
import { useTalosI18n } from '@/i18n'
import TalosMobilePageHeader from '@/components/talos/ui/TalosMobilePageHeader.vue'

const TalosMobileModelCatalog = defineAsyncComponent(
    () => import('@/components/talos/models/TalosMobileModelCatalog.vue'),
)
const { t } = useTalosI18n()
</script>

<template>
    <section data-testid="settings-models-catalog-screen" class="h-full min-w-0 overflow-y-auto bg-[var(--talos-background)] p-[var(--talos-space-page)] text-[var(--talos-text)]">
        <div class="mx-auto max-w-[53.125rem]">
            <TalosMobilePageHeader class="pb-[var(--talos-space-section)]" :title="t('models.catalogTitle')" />
            <TalosMobileModelCatalog />
        </div>
    </section>
</template>
