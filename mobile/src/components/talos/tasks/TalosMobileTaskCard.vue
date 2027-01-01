<script setup lang="ts">
// Keep a single listitem root for inherited motion attributes and sibling
// controls for completing, opening and managing a task.
import { computed } from 'vue'
import TalosRowActions, { type TalosRowAction } from '@/components/talos/ui/TalosRowActions.vue'
import TalosMobileTaskCheck from '@/components/talos/tasks/TalosMobileTaskCheck.vue'
import TalosMobileTaskState from '@/components/talos/tasks/TalosMobileTaskState.vue'
import {
    talosTaskChecklist,
    talosTaskIsScheduled,
    talosTaskPreview,
    talosTaskState,
} from '@/components/talos/tasks/taskShape'
import type { TalosLocalTask } from '@/repositories/chatRepository'

const props = defineProps<{
    task: TalosLocalTask
    /** «Pianificata», «In pausa»… già tradotta da chi ha l'i18n. */
    stateLabel: string
    /** «Senza pianificazione», «Lun · 09:00»… già composta. */
    scheduleLabel: string
    /** «N di M punti spuntati», già composta. Serve solo se ci sono punti. */
    progressLabel: string
    /** «Priorità alta», già composta. */
    priorityLabel: string
    /** Accessible names for the current action and the task menu. */
    checkLabel: string
    actionsLabel: string
    actions: readonly TalosRowAction[]
    /** Vero quando la selezione multipla è accesa, e quando questa è scelta. */
    selecting?: boolean
    selected?: boolean
}>()

const emit = defineEmits<{
    (event: 'open'): void
    (event: 'toggle'): void
    (event: 'action', id: string): void
    (event: 'press', value: PointerEvent): void
    (event: 'move', value: PointerEvent): void
    (event: 'release'): void
    (event: 'wave', value: PointerEvent): void
}>()

const checklist = computed(() => talosTaskChecklist(props.task.description))
const fatti = computed(() => checklist.value.filter((punto) => punto.done).length)
const preview = computed(() => talosTaskPreview(props.task.description))
const stato = computed(() => talosTaskState(props.task))
const pianificata = computed(() => talosTaskIsScheduled(props.task))

function press(event: PointerEvent): void {
    emit('press', event)
    emit('wave', event)
}
</script>

<template>
    <article
        role="listitem"
        data-testid="talos-task-row"
        :data-task-status="props.task.status"
        :data-task-priority="props.task.priority"
        :data-task-state="stato"
        :data-task-paused="props.task.paused ? 'true' : 'false'"
        :data-selected="props.selected ? 'true' : 'false'"
        class="task-card"
    >
        <button
            v-if="props.selecting"
            type="button"
            role="checkbox"
            :aria-label="props.checkLabel"
            :aria-checked="!!props.selected"
            class="task-selector"
            @click="emit('open')"
        >
            <span class="talos-calm-marker" aria-hidden="true">{{ props.selected ? '✓' : '' }}</span>
        </button>
        <TalosMobileTaskCheck
            v-else
            :done="props.task.status === 'done'"
            :label="props.checkLabel"
            @toggle="emit('toggle')"
        />
        <button
            type="button"
            data-testid="talos-task-open"
            class="task-open talos-pressable talos-pressable-row talos-wave-host talos-holdable"
            :aria-pressed="props.selecting ? !!props.selected : undefined"
            @pointerdown="press"
            @pointermove="emit('move', $event)"
            @pointerup="emit('release')"
            @pointercancel="emit('release')"
            @click="emit('open')"
        >
            <span class="task-meta">
                <TalosMobileTaskState :state="stato" :label="props.stateLabel" />
                <span v-if="props.task.priority === 'high'" data-testid="talos-task-priority" class="task-important">
                    {{ props.priorityLabel }}
                </span>
            </span>
            <strong>{{ props.task.title }}</strong>
            <span v-if="pianificata" data-testid="talos-task-schedule" class="task-summary">{{ props.scheduleLabel }}</span>
            <span v-else-if="!checklist.length && preview" class="task-summary line-clamp-2">{{ preview }}</span>
        </button>
        <TalosRowActions
            v-if="!props.selecting"
            :items="props.actions"
            :label="props.actionsLabel"
            test-id="talos-tasks-row-actions"
            @select="(id) => emit('action', id)"
        />
        <div
            v-if="checklist.length > 0"
            data-testid="talos-task-progress"
            class="task-card-progress"
        >
            <span>{{ props.progressLabel }}</span>
            <div
                role="progressbar"
                :aria-label="props.progressLabel"
                aria-valuemin="0"
                :aria-valuemax="checklist.length"
                :aria-valuenow="fatti"
                class="mt-[var(--talos-space-inline)] h-[3px] overflow-hidden rounded-[3px] bg-[var(--talos-border)]"
            >
                <span
                    class="talos-task-progress-fill block h-full rounded-[3px] bg-[var(--talos-accent)]"
                    :style="{ width: `${(100 * fatti) / checklist.length}%` }"
                />
            </div>
        </div>
    </article>
</template>

<style scoped>
/*
 * U-14 / N11 — LA BARRA DEI PUNTI SI RIEMPIE, non salta.
 *
 * Mockup: `.p-progress-track>span { transition: width var(--motion-time) }`
 * (`section-personalities.css:99`), cioè 220 ms. È l'unico movimento della
 * scheda che risponde a un tocco fatto DA UN'ALTRA PARTE — si spunta un punto
 * nella pagina, si torna, e la barra deve raccontare che è cresciuta.
 *
 * ⛔ La durata la dice il motore, non questo file: `--talos-motion-calm-veil` è
 * la voce U-14 che vale 220 ms alle preferenze di serie, cioè esattamente il
 * numero del mockup, e segue le quattro porte e il cursore «Durata
 * transizioni» come tutto il resto. Un `220ms` scritto qui sarebbe un numero
 * che nessuna preferenza può toccare — il difetto già trovato una volta
 * sull'onda del tocco (SHELL-CSS-02).
 *
 * ⛔ Sta in un blocco `scoped` e non nel foglio globale perché è il disegno di
 * questo componente, e il blocco U-14 di `style.css` non è territorio di questo
 * lavoro.
 */
.talos-task-progress-fill {
    transition: width
        var(--talos-motion-calm-veil, 220ms)
        var(--talos-motion-ease, var(--talos-motion-calm-ease, cubic-bezier(0.22, 0.8, 0.24, 1)));
}

/* Al verso contrario: la larghezza finale è la stessa, ci si arriva e basta. */
@media (prefers-reduced-motion: reduce) {
    .talos-task-progress-fill {
        transition: none;
    }
}
</style>
