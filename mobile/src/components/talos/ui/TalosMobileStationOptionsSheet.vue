<script setup lang="ts">
import { Check } from '@lucide/vue'
import TalosMobileComposerSheet from '@/components/chat/TalosMobileComposerSheet.vue'
import TalosThemedFilter from '@/components/talos/ui/TalosThemedFilter.vue'

/**
 * Il foglio «Opzioni» di una stazione — fase 6, owner 14/09/2026.
 *
 * Memoria, Note, Ricerca e Attività ordinavano con un `<select>` nativo: disegnato
 * da Android col suo radio turchese, fuori dalla palette, mentre la Libreria dal
 * 14/09 ha il suo foglio dal basso. Qui la stessa forma, UNA volta per quattro
 * stazioni: stesso foglio (`TalosMobileComposerSheet`), stessa voce a riquadro
 * (`TalosThemedFilter`, un radiogroup vero), criteri propri di ciascuna.
 *
 * Una seconda sezione facoltativa, «Mostra», porta i filtri che non stanno fra le
 * schede — in Ricerca annullate, fallite e senza rapporto (owner: quattro schede e
 * il resto nel foglio). Material 3: oltre poche scelte le schede non bastano più
 * (https://m3.material.io/components/chips/guidelines, letto il 2026-09-14).
 *
 * Il foglio resta aperto dopo una scelta, come nella Libreria: si chiude col suo ✕,
 * col gesto Indietro o toccando fuori.
 */
interface TalosStationOption { readonly value: string; readonly label: string; readonly count?: number }
/**
 * ⭐ A3-84 (25/09/2026) — altri gruppi a scelta singola dopo «Ordina»: l'elenco delle chat ne porta tre (Periodo,
 * Contenuto, Modello; owner: «tutti i filtri del caso» nel foglio). Stessa voce a riquadro, un radiogroup per gruppo.
 */
export interface TalosStationOptionGroup {
    readonly id: string
    readonly label: string
    readonly value: string
    readonly options: readonly TalosStationOption[]
}
const props = withDefaults(defineProps<{
    title: string
    testIdPrefix: string
    sortLabel: string
    sortOptions: readonly TalosStationOption[]
    sort: string
    showLabel?: string
    showOptions?: readonly TalosStationOption[]
    show?: string | null
    groups?: readonly TalosStationOptionGroup[]
    /** A3-84: «Azzera» nell'intestazione (LibreChat PR #16246, 23/09/2026), solo se `resettable`. */
    resetLabel?: string
    resettable?: boolean
}>(), { showLabel: '', showOptions: () => [], show: null, groups: () => [], resetLabel: '', resettable: false })
const emit = defineEmits<{
    'update:sort': [value: string]
    'update:show': [value: string]
    'update:group': [id: string, value: string]
    reset: []
    close: []
}>()

/** Nome flessibile, conteggio facoltativo e posto fisso per la spunta, anche durante il cambio di scelta. */
const gruppo = 'mt-2 grid grid-cols-1 divide-y divide-[var(--talos-border)]/35 rounded-2xl bg-[var(--talos-card)] ring-1 ring-[var(--talos-border)]/35'
function optionClass(selected: boolean): string {
    const base = 'talos-pressable grid min-h-touch w-full grid-cols-[minmax(0,1fr)_auto_1rem] items-center gap-2 px-3 py-2 text-left text-sm text-[var(--talos-text)] first:rounded-t-2xl last:rounded-b-2xl focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[var(--talos-ring)]'
    return selected
        ? `${base} bg-[var(--talos-accent-soft)] font-medium`
        : `${base} hover:bg-[var(--talos-active)]`
}

function withTestIds(options: readonly TalosStationOption[], kind: string) {
    return options.map((option) => ({ ...option, testId: `${props.testIdPrefix}-${kind}-${option.value}` }))
}
</script>

<template>
    <TalosMobileComposerSheet
        :title="title"
        :testid="`${testIdPrefix}-options-sheet`"
        @close="emit('close')"
    >
        <template v-if="resetLabel && resettable" #header-end>
            <button
                type="button"
                :data-testid="`${testIdPrefix}-options-reset`"
                class="talos-pressable flex min-h-touch min-w-touch shrink-0 items-center justify-center rounded-[var(--talos-radius-control)] px-2 text-sm font-medium text-[var(--talos-accent)]"
                @click="emit('reset')"
            >
                {{ resetLabel }}
            </button>
        </template>
        <section>
            <h3 class="text-sm font-medium text-[var(--talos-text)]">{{ sortLabel }}</h3>
            <TalosThemedFilter
                :group-class="gruppo"
                :model-value="sort"
                :options="withTestIds(sortOptions, 'sort')"
                :group-label="sortLabel"
                :option-class="optionClass"
                @update:model-value="(value: string) => emit('update:sort', value)"
            >
                <template #option="{ option, selected }">
                    <span class="min-w-0 wrap-anywhere">{{ option.label }}</span>
                    <Check v-if="selected" class="col-start-3 size-4" aria-hidden="true" />
                </template>
            </TalosThemedFilter>
        </section>

        <section v-if="showOptions.length > 0" class="pt-2">
            <h3 class="text-sm font-medium text-[var(--talos-text)]">{{ showLabel }}</h3>
            <TalosThemedFilter
                :group-class="gruppo"
                :model-value="show ?? ''"
                :options="withTestIds(showOptions, 'show')"
                :group-label="showLabel"
                :option-class="optionClass"
                @update:model-value="(value: string) => emit('update:show', value)"
            >
                <template #option="{ option, selected }">
                    <span class="min-w-0 wrap-anywhere">{{ option.label }}</span>
                    <small v-if="(option as TalosStationOption).count !== undefined" class="text-xs tabular-nums text-[var(--talos-muted)]">{{ (option as TalosStationOption).count }}</small>
                    <Check v-if="selected" class="col-start-3 size-4" aria-hidden="true" />
                </template>
            </TalosThemedFilter>
        </section>

        <section
            v-for="group in groups"
            :key="group.id"
            :data-testid="`${testIdPrefix}-group-${group.id}`"
            class="pt-2"
        >
            <h3 class="text-sm font-medium text-[var(--talos-text)]">{{ group.label }}</h3>
            <TalosThemedFilter
                :group-class="gruppo"
                :model-value="group.value"
                :options="withTestIds(group.options, group.id)"
                :group-label="group.label"
                :option-class="optionClass"
                @update:model-value="(value: string) => emit('update:group', group.id, value)"
            >
                <template #option="{ option, selected }">
                    <span class="min-w-0 wrap-anywhere">{{ option.label }}</span>
                    <small v-if="(option as TalosStationOption).count !== undefined" class="text-xs tabular-nums text-[var(--talos-muted)]">{{ (option as TalosStationOption).count }}</small>
                    <Check v-if="selected" class="col-start-3 size-4" aria-hidden="true" />
                </template>
            </TalosThemedFilter>
        </section>
    </TalosMobileComposerSheet>
</template>
