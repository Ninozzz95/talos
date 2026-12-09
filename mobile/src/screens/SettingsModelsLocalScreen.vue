<script setup lang="ts">
import { defineAsyncComponent } from 'vue'
import { useTalosI18n } from '@/i18n'
import { useTalosTabletLayout } from '@/composables/useTalosTabletLayout'
import '@/components/talos/models/localModelsPage.css'
import TalosMobilePageHeader from '@/components/talos/ui/TalosMobilePageHeader.vue'

const TalosMobileLocalModels = defineAsyncComponent(
    () => import('@/components/talos/models/TalosMobileLocalModels.vue'),
)
const { t } = useTalosI18n()
const { isTablet } = useTalosTabletLayout()
</script>

<template>
    <!-- Sul tablet (bozzetto 0.1.52, `.split` + `.placeholder`): la lista a sinistra, a destra l'invito a sceglierne uno. -->
    <section v-if="isTablet" data-testid="settings-models-local-screen" class="lmp-split h-full min-w-0 bg-[var(--talos-background)] text-[var(--talos-text)]">
        <div class="lmp-pane overflow-y-auto">
            <TalosMobilePageHeader class="pb-[var(--talos-space-section)]" :title="t('models.localTitle')" />
            <TalosMobileLocalModels />
        </div>
        <div class="lmp-pane"><div class="lmp-placeholder" data-testid="talos-lmp-tablet-pick">{{ t('localModelsPage.tabletPick') }}</div></div>
    </section>
    <section v-else data-testid="settings-models-local-screen" class="h-full min-w-0 overflow-y-auto bg-[var(--talos-background)] p-[var(--talos-space-page)] text-[var(--talos-text)]">
        <!-- ⛔ G1 (14/10/2026): l'intestazione delle stazioni. Bozzetto 0.1.52: solo il titolo, la riga sotto non c'è più. -->
        <TalosMobilePageHeader
            class="pb-[var(--talos-space-section)]"
            :title="t('models.localTitle')"
        />
        <TalosMobileLocalModels />
    </section>
</template>
