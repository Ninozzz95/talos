<script setup lang="ts">
import { computed, defineAsyncComponent } from 'vue'
import { useRoute } from 'vue-router'
import { useTalosI18n } from '@/i18n'
import { useTalosTabletLayout } from '@/composables/useTalosTabletLayout'
import '@/components/talos/models/localModelsPage.css'

const route = useRoute()
const { t } = useTalosI18n()
const { isTablet } = useTalosTabletLayout()
const TalosMobileLocalModels = defineAsyncComponent(
    () => import('@/components/talos/models/TalosMobileLocalModels.vue'),
)
const TalosMobileLocalRepoDetail = defineAsyncComponent(
    () => import('@/components/talos/models/TalosMobileLocalRepoDetail.vue'),
)

function routeSegment(value: unknown): string | null {
    if (typeof value !== 'string' || !value.trim()) return null
    if (value.includes('/') || /[\u0000-\u001f\u007f]/.test(value)) return null
    return value
}

const owner = computed(() => routeSegment(route.params.owner))
const repo = computed(() => routeSegment(route.params.repo))
const repoId = computed(() => owner.value && repo.value ? `${owner.value}/${repo.value}` : null)
const revision = computed(() => {
    const value = route.query.revision
    return typeof value === 'string' && value.trim() && !/[\u0000-\u001f\u007f]/.test(value)
        ? value
        : 'main'
})
/** Bozzetto 0.1.52: `?view=settings` le impostazioni del modello, `?view=card` la scheda dell'autore. */
const view = computed<'card' | 'settings' | undefined>(() => {
    const value = route.query.view
    return value === 'card' || value === 'settings' ? value : undefined
})
</script>

<template>
    <!-- Sul tablet (bozzetto 0.1.52, `.split`): i miei modelli a sinistra, la pagina del repository a destra. -->
    <section v-if="isTablet" data-testid="settings-models-local-repo-screen" class="lmp-split h-full min-w-0 bg-[var(--talos-background)] text-[var(--talos-text)]">
        <div class="lmp-pane overflow-y-auto"><TalosMobileLocalModels /></div>
        <div class="lmp-pane overflow-y-auto">
            <TalosMobileLocalRepoDetail v-if="repoId" :key="`${repoId}@${revision}`" :repo-id="repoId" :revision="revision" :view="view" />
            <p v-else role="alert" data-testid="talos-models-invalid-repo" class="lmp-msg lmp-err">{{ t('localModels.invalidRepo') }}</p>
        </div>
    </section>
    <section v-else data-testid="settings-models-local-repo-screen" class="h-full min-w-0 overflow-y-auto bg-[var(--talos-background)] p-[var(--talos-space-page)] text-[var(--talos-text)]">
        <TalosMobileLocalRepoDetail v-if="repoId" :repo-id="repoId" :revision="revision" :view="view" />
        <p v-else role="alert" data-testid="talos-models-invalid-repo" class="rounded-[var(--talos-radius-card)] border border-[var(--talos-danger-border)] bg-[var(--talos-danger-soft)] p-[var(--talos-space-card)] text-sm text-[var(--talos-text)]">
            {{ t('localModels.invalidRepo') }}
        </p>
    </section>
</template>
