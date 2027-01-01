<script setup lang="ts">
/** Il tasto «Review» in fondo alla conversazione, col riassunto dei file scritti. `aria-controls` lo mette la schermata (`CodiceR4Screen.vue`). */
import { ChevronRight, FileDiff } from '@lucide/vue'
import { useTalosI18n } from '@/i18n'
import { testoRevisioneR4 } from '@/lib/harness/r4/revisioneR4'

defineProps<{ sintesi: string }>()
const emit = defineEmits<{ apri: [] }>()

const { locale } = useTalosI18n()
</script>

<template>
    <button type="button" class="r4-apri-revisione" data-testid="talos-codice-r4-apri-revisione" @click="emit('apri')">
        <FileDiff aria-hidden="true" />
        <span>
            <strong>{{ testoRevisioneR4('modello.review.review', locale) }}</strong>
            <span>{{ sintesi }}</span>
        </span>
        <ChevronRight class="size-4" aria-hidden="true" />
    </button>
</template>

<style scoped>
.r4-apri-revisione {
    display: flex;
    width: 100%;
    min-height: var(--talos-touch-target, 3rem);
    align-items: center;
    gap: 0.875rem;
    padding: 0.875rem;
    border: 1px solid var(--talos-border);
    border-radius: var(--talos-radius-card);
    background: var(--talos-panel);
    text-align: start;
    font-size: var(--text-sm);
    color: var(--talos-text);
}
.r4-apri-revisione > svg { flex: none; color: var(--talos-muted); }
.r4-apri-revisione > svg:first-child { color: var(--talos-accent); }
.r4-apri-revisione > span { flex: 1; min-width: 0; overflow-wrap: anywhere; }
.r4-apri-revisione strong { display: block; font-weight: 600; }
.r4-apri-revisione span span { color: var(--talos-muted); font-variant-numeric: tabular-nums; }
.r4-apri-revisione:focus-visible {
    outline: 2px solid var(--talos-ring);
    outline-offset: -2px;
}
@media (hover: hover) {
    .r4-apri-revisione:hover { background: var(--talos-accent-soft); }
}
</style>
