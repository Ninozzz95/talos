<script setup lang="ts">
// Keep a single listitem root for inherited motion attributes and sibling
// controls for completing, opening and managing a task.
import { computed } from 'vue'
import { useTalosI18n } from '@/i18n'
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
    stateLabel: string
    scheduleLabel: string
    checkLabel: string
    actionsLabel: string
    actions: readonly TalosRowAction[]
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

const { t } = useTalosI18n()
const checklist = computed(() => talosTaskChecklist(props.task.description))
const progress = computed(() => t('tasks.checkState', {
    done: checklist.value.filter(point => point.done).length,
    total: checklist.value.length,
}))
const preview = computed(() => talosTaskPreview(props.task.description, 190))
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
        class="task-row"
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
            <strong>{{ props.task.title }}</strong>
            <span v-if="pianificata" data-testid="talos-task-schedule" class="task-summary">{{ props.scheduleLabel }}</span>
            <span v-else-if="checklist.length" class="task-summary">{{ progress }}</span>
            <span v-else-if="preview" class="task-summary line-clamp-2">{{ preview }}</span>
            <span class="task-meta">
                <TalosMobileTaskState :state="stato" :label="props.stateLabel" />
                <span v-if="props.task.priority === 'high'" data-testid="talos-task-priority" class="task-important">
                    {{ t('tasks.priorityHighShort') }}
                </span>
            </span>
        </button>
        <TalosRowActions
            v-if="!props.selecting"
            :items="props.actions"
            :label="props.actionsLabel"
            test-id="talos-tasks-row-actions"
            @select="(id) => emit('action', id)"
        />
    </article>
</template>
