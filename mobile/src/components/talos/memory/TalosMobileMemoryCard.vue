<script setup lang="ts">
import { computed } from 'vue'
import { useTalosI18n } from '@/i18n'
import TalosRowActions from '@/components/talos/ui/TalosRowActions.vue'
import TalosMobileMemoryState from '@/components/talos/memory/TalosMobileMemoryState.vue'
import {
    talosMemoryKindIcon,
    talosMemoryKindLabelKey,
    talosMemoryDate,
    talosMemoryPreview,
    talosMemoryScope,
    talosMemoryDisplayState,
} from '@/components/talos/memory/memoryShape'
import { talosMemoryRowActions, type TalosMemoryActionId } from '@/components/talos/memory/memoryActions'
import { useTalosNoteRowMenu } from '@/components/talos/notes/useTalosNoteRowMenu'
import { useTalosTouchWave } from '@/composables/useTalosTouchWave'
import type { TalosLocalMemory } from '@/repositories/chatRepository'

const props = defineProps<{
    memory: TalosLocalMemory
}>()

const emit = defineEmits<{ open: []; action: [TalosMemoryActionId] }>()

const { t, tTesto, locale } = useTalosI18n()
const menu = useTalosNoteRowMenu()

const updatedLabel = computed(() => talosMemoryDate(props.memory.updated_at, locale.value))
const kindIcon = computed(() => talosMemoryKindIcon(props.memory.kind))
const kindLabel = computed(() => t(talosMemoryKindLabelKey(props.memory.kind)))
const stato = computed(() => talosMemoryDisplayState(props.memory))
const preview = computed(() => talosMemoryPreview(props.memory.content))

const scopeLabel = computed(() => {
    const ambito = talosMemoryScope(props.memory)
    return tTesto(ambito.key, ambito.params)
})

const actions = computed(() => talosMemoryRowActions(props.memory, {
    open: t('memory.open'),
    edit: t('memory.edit'),
    activate: t('memory.activate'),
    pause: t('memory.pause'),
    exportText: t('memory.exportText'),
    remove: t('common.delete'),
    removeNamed: tTesto('memory.deleteNamed', { title: props.memory.title }),
}))

function open(): void {
    // Una pressione lunga ha già aperto il menu: il rilascio non deve anche
    // aprire la memoria, o un gesto solo farebbe due cose.
    if (menu.consumeLongPress()) return
    emit('open')
}

const onda = useTalosTouchWave()
</script>

<template>
    <article
        :data-testid="`talos-memory-tile-${memory.id}`"
        data-talos-memory-tile
        class="memory-card talos-calm-marker"
        :data-memory-state="stato"
        :data-memory-kind="memory.kind"
        role="listitem"
        @contextmenu="menu.onContextMenu"
        @pointerdown="menu.onPointerDown"
        @pointerup="menu.onPointerEnd"
        @pointercancel="menu.onPointerEnd"
        @pointerleave="menu.onPointerEnd"
    >
        <button
            type="button"
            data-testid="talos-memory-open"
            class="memory-hit talos-pressable talos-pressable-row talos-wave-host"
            @click="open"
            @pointerdown="onda.onPointerDown"
        >
            <span class="memory-card-type">
                <span class="memory-emblem">
                    <component :is="kindIcon" aria-hidden="true" />
                </span>
                {{ kindLabel }}
            </span>
            <strong>{{ memory.title }}</strong>
            <span data-testid="talos-memory-statement" class="memory-preview">{{ preview }}</span>
            <span class="memory-card-footer">
                <span class="memory-meta">{{ scopeLabel }} · {{ updatedLabel }}</span>
                <TalosMobileMemoryState
                    :state="stato"
                    :review-kind="memory.kind === 'rejected'"
                    :test-id="`talos-memory-state-${memory.id}`"
                />
            </span>
        </button>
        <span :ref="menu.menuHost" class="memory-overflow">
            <TalosRowActions
                :label="tTesto('memory.actionsFor', { title: memory.title })"
                :titolo="memory.title"
                :items="actions"
                :test-id="`talos-memory-actions-${memory.id}`"
                @select="(id) => emit('action', id as TalosMemoryActionId)"
            />
        </span>
    </article>
</template>
