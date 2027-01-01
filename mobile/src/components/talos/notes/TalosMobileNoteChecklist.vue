<script setup lang="ts">
/**
 * Le spunte modificano la riga markdown tramite la schermata e lo store.
 * Lo stato mostrato è sempre quello salvato, anche nell'anteprima.
 *
 * ## Perché quattro, nell'anteprima
 *
 * Perché la scheda ANTICIPA e la pagina CONTIENE — la stessa regola già scritta
 * nella schermata per le due righe di testo. Sotto le quattro c'è il conto di
 * quante ne restano, che è l'informazione che serve per decidere se aprirla.
 */
import { useTalosI18n } from '@/i18n'
import { computed } from 'vue'
import { Check } from '@lucide/vue'
import type { TalosNoteCheckItem } from '@/components/talos/notes/noteShape'

const props = withDefaults(defineProps<{
    items: readonly TalosNoteCheckItem[]
    variant?: 'preview' | 'full'
    /** «3 di 7 punti spuntati», già composta da chi ha l'i18n. */
    stateLabel: string
    /** «Altri 3 punti», già composta. Serve solo all'anteprima. */
    moreLabel?: string
    previewLimit?: number
    noteTitle?: string
    saving?: boolean
}>(), { variant: 'preview', previewLimit: 4 })

const emit = defineEmits<{ toggle: [index: number] }>()

const { tTesto } = useTalosI18n()
const shown = computed(() => (
    props.variant === 'full' ? props.items : props.items.slice(0, props.previewLimit)
))
const hidden = computed(() => props.items.length - shown.value.length)
</script>

<template>
    <ul data-testid="talos-note-checklist" class="note-checks" :aria-label="props.stateLabel">
        <li
            v-for="item in shown"
            :key="item.index"
            data-testid="talos-note-check-line"
            :data-checked="item.done"
        >
            <button
                type="button"
                role="checkbox"
                :aria-checked="item.done"
                :aria-label="props.noteTitle
                    ? tTesto('notes.checkNamed', { text: item.text, title: props.noteTitle, line: item.index + 1 })
                    : item.text"
                :disabled="props.saving"
                class="note-check talos-pressable"
                @pointerdown.stop
                @click.stop="emit('toggle', item.index)"
            >
                <span aria-hidden="true" class="note-check-mark">
                    <Check v-if="item.done" class="size-4" :stroke-width="2.6" />
                </span>
                <span class="note-check-label">{{ item.text }}</span>
            </button>
        </li>
        <li v-if="hidden > 0 && props.moreLabel" data-testid="talos-note-check-more" class="note-caption">
            {{ props.moreLabel }}
        </li>
    </ul>
</template>
