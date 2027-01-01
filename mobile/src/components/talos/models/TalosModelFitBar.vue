<script setup lang="ts">
/**
 * «Entra in memoria?» — la barra del bozzetto approvato il 02/12/2026 (0.1.52, modo «Proposta»).
 *
 * Una sola barra per tutta la sezione: la riga del Hub, la riga dei miei modelli, la versione scelta e le altre versioni.
 * Il colore viene dal verdetto; ciò che non entra ed è messo in fondo la porta spenta (grigia), perché lì il rosso
 * ripetuto su ogni riga griderebbe una cosa che il titolo della sezione ha già detto.
 *
 * Oltre il disponibile la barra si riempie tutta e un segno dice dove finisce la memoria libera: il limite superato si
 * vede senza leggere i numeri. Senza misura non si disegna niente: una barra vuota direbbe «entra» di un file ignoto.
 */
import { computed } from 'vue'

const props = defineProps<{
    tone: 'ok' | 'tight' | 'over' | 'unknown'
    /** Quanto del disponibile occupa; oltre 1 sfora. `null` = nessuna misura. */
    ratio: number | null
    label: string
    /** In fondo alla lista, fra ciò che non entra: grigia. */
    muted?: boolean
    /** La dimensione, quando la si mostra accanto al verdetto. */
    size?: string | null
    /** Vero quando la dimensione è stimata e non misurata: si dichiara con la tilde, non si nasconde. */
    estimated?: boolean
}>()

const bar = computed(() => props.muted ? 'var(--talos-border-strong)'
    : props.tone === 'ok' ? 'var(--talos-success-bar)'
        : props.tone === 'tight' ? 'var(--talos-warning-bar)'
            : props.tone === 'over' ? 'var(--talos-danger-bar)' : 'var(--talos-border-strong)')
const text = computed(() => props.muted ? 'var(--talos-muted)'
    : props.tone === 'ok' ? 'var(--talos-success)'
        : props.tone === 'tight' ? 'var(--talos-warning)'
            : props.tone === 'over' ? 'var(--talos-danger)' : 'var(--talos-muted)')
const width = computed(() => props.ratio === null ? '0%' : `${Math.min(100, props.ratio * 100).toFixed(1)}%`)
const mark = computed(() => props.ratio !== null && props.ratio > 1 ? `${(100 / props.ratio).toFixed(1)}%` : null)
</script>

<template>
    <div class="lmp-fit" data-testid="talos-model-fit" :data-fit-tone="tone" :data-fit-estimated="estimated ? 'true' : 'false'">
        <span v-if="ratio !== null" class="lmp-track" data-testid="talos-model-fit-track" aria-hidden="true">
            <i :style="{ width, background: bar }" />
            <b v-if="mark" data-testid="talos-model-fit-mark" :style="{ left: mark }" />
        </span>
        <span v-if="label || size" class="lmp-fitl" :style="{ color: text }">{{ label }}<template v-if="size"> · {{ estimated ? '~' : '' }}{{ size }}</template></span>
    </div>
</template>
