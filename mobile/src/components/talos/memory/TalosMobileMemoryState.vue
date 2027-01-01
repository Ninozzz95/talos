<script setup lang="ts">
import { computed } from 'vue'
import { CircleCheck, CircleHelp, Pause } from '@lucide/vue'
import { useTalosI18n } from '@/i18n'
import { talosMemoryStateLabelKey, type TalosMemoryState } from '@/components/talos/memory/memoryShape'

const props = defineProps<{
    state: TalosMemoryState
    testId?: string
    reviewKind?: boolean
}>()
const { t } = useTalosI18n()
const icons = { active: CircleCheck, paused: Pause, review: CircleHelp }

// The kind already says “needs review”. The adjacent label explains actual availability.
const label = computed(() => {
    if (props.reviewKind && props.state === 'active') return t('memory.chatEnabled')
    if (props.reviewKind && props.state === 'review') return t('memory.chatInactive')
    return t(talosMemoryStateLabelKey(props.state))
})
</script>

<template>
    <span :data-testid="testId" :data-memory-state="state" class="memory-state">
        <component :is="icons[state]" class="size-4 shrink-0" aria-hidden="true" />
        <span>{{ label }}</span>
    </span>
</template>
