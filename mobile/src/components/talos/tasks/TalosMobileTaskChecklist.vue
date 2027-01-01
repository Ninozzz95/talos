<script setup lang="ts">
import { talosTaskChecklist } from '@/components/talos/tasks/taskShape'
import { computed, ref } from 'vue'
import { talosAnimaSpunta, TALOS_CHECK_DASH } from '@/components/talos/tasks/useTalosTaskCheckMotion'

const props = defineProps<{
    /** La descrizione intera, righe comprese. */
    description: string
    /** «N di M punti spuntati», già composta da chi ha l'i18n. */
    stateLabel: string
    /** Falso mentre una scrittura è in volo: due tocchi in fila si perdono. */
    busy?: boolean
}>()

const emit = defineEmits<{ (event: 'toggle', index: number): void }>()

// Keep blank lines and indentation. The stored line index identifies the
// checkbox, even when two of them share the same label.
const righe = computed(() => {
    const points = new Map(talosTaskChecklist(props.description).map(point => [point.index, point]))
    return props.description.split('\n').map((text, index) => {
        const point = points.get(index)
        return point ? { ...point, kind: 'check' as const } : { index, text, kind: 'text' as const }
    })
})

/** I nodi del segno, per indice di riga: l'animazione ne tocca uno solo. */
const strokes = ref<Record<number, SVGPathElement | null>>({})
const controls = ref<Record<number, HTMLButtonElement | null>>({})

function registra(index: number, el: unknown, dove: 'control' | 'stroke'): void {
    if (dove === 'control') controls.value[index] = (el as HTMLButtonElement | null) ?? null
    else strokes.value[index] = (el as SVGPathElement | null) ?? null
}

/**
 * Il tocco: si chiede il cambiamento, e si anima ciò che si vedrà.
 *
 * ⛔ L'animazione guarda lo stato NUOVO (`!done`), non quello vecchio: il segno
 * si disegna solo quando il punto viene spuntato. Toccando una casella già
 * fatta il segno se ne va, e ridisegnarlo mentre sparisce sarebbe un riscontro
 * che contraddice il risultato.
 *
 * Parte subito e non dopo la risposta del deposito perché è un riscontro al
 * dito, non una conferma di scrittura: se il salvataggio fallisce, la riga
 * torna com'era e l'errore lo dice la pagina.
 */
function alterna(index: number, done: boolean): void {
    if (props.busy) return
    emit('toggle', index)
    talosAnimaSpunta({
        control: controls.value[index] ?? null,
        stroke: strokes.value[index] ?? null,
        completata: !done,
    })
}
</script>

<template>
    <div
        role="group"
        data-testid="talos-task-checklist"
        :aria-label="props.stateLabel"
        class="flex min-w-0 flex-col"
    >
        <template v-for="riga in righe" :key="riga.index">
            <p
                v-if="riga.kind === 'text'"
                data-testid="talos-task-detail-text"
                class="task-prose task-detail-line"
            >{{ riga.text }}</p>

            <!-- Una casella vera: larga tutta la riga, alta quanto un bersaglio
                 da dito, e con l'onda del tocco — nel mockup `.p-check-item` è
                 esplicitamente nell'elenco di chi la riceve (`app.js:2210`).
                 L'onda però la mette chi ci sta sopra, che ha il gestore
                 condiviso della pagina: qui basta essere un ospite valido. -->
            <button
                v-else
                :ref="(el) => registra(riga.index, el, 'control')"
                type="button"
                role="checkbox"
                :aria-checked="riga.done"
                :disabled="props.busy"
                data-testid="talos-task-check-item"
                :data-index="riga.index"
                :data-checked="riga.done"
                class="talos-pressable-row flex min-h-touch w-full items-center gap-[var(--talos-space-control)] rounded-[var(--talos-radius-control)] p-[var(--talos-space-inline)] text-left text-sm leading-[1.7] disabled:opacity-60"
                @click="alterna(riga.index, riga.done)"
            >
                <span
                    aria-hidden="true"
                    class="talos-calm-marker grid size-5 shrink-0 place-items-center rounded-[5px] border-[1.5px]"
                    :class="riga.done
                        ? 'border-[var(--talos-accent)] bg-[var(--talos-accent)]'
                        : 'border-[var(--talos-border-strong)]'"
                >
                    <svg class="size-4" viewBox="0 0 20 20" fill="none" aria-hidden="true">
                        <path
                            :ref="(el) => registra(riga.index, el, 'stroke')"
                            d="m4 10 4 4 8-9"
                            stroke="var(--talos-accent-text)"
                            stroke-width="2"
                            stroke-linecap="round"
                            stroke-linejoin="round"
                            :stroke-dasharray="TALOS_CHECK_DASH"
                            :stroke-dashoffset="riga.done ? 0 : TALOS_CHECK_DASH"
                        />
                    </svg>
                </span>
                <!-- Barrato E smorzato: due segnali, perché il barrato da solo
                     su un punto corto si legge male e il colore da solo non
                     basta a chi non lo distingue. -->
                <span
                    :class="riga.done
                        ? 'line-through decoration-[var(--talos-border-strong)] text-[var(--talos-muted)]'
                        : 'text-[var(--talos-text)]'"
                >{{ riga.text }}</span>
            </button>
        </template>
    </div>
</template>
