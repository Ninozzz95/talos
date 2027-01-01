<script setup lang="ts">
import { Check, CircleDot, Clock, ClockAlert, Info, Pause } from '@lucide/vue'
import type { TalosTaskState } from '@/components/talos/tasks/taskShape'

const props = defineProps<{
    state: TalosTaskState
    /** La parola, già tradotta. */
    label: string
    testId?: string
}>()

const ICONE = {
    done: Check,
    paused: Pause,
    doing: CircleDot,
    scheduled: Clock,
    missed: ClockAlert,
    stopped: ClockAlert,
    todo: Info,
} as const

</script>

<template>
    <span
        :data-testid="props.testId ?? 'talos-task-state'"
        :data-state="props.state"
        class="task-status"
    >
        <component :is="ICONE[props.state]" class="size-4 shrink-0" aria-hidden="true" />
        <span>{{ props.label }}</span>
    </span>
</template>
