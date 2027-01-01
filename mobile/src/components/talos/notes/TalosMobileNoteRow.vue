<script setup lang="ts">
/** La lista riassume il contenuto. Solo la griglia e la pagina espongono spunte modificabili. */
import { computed, useId } from 'vue'
import { FileText, ListChecks, Quote } from '@lucide/vue'
import { useTalosI18n } from '@/i18n'
import TalosMobileNotePin from '@/components/talos/notes/TalosMobileNotePin.vue'
import TalosRowActions from '@/components/talos/ui/TalosRowActions.vue'
import { talosNoteBlocks, talosNoteChecklist, talosNoteKind, talosNotePlainPreview } from '@/components/talos/notes/noteShape'
import { talosNoteRowActions, type TalosNoteActionId } from '@/components/talos/notes/noteActions'
import { useTalosNoteRowMenu } from '@/components/talos/notes/useTalosNoteRowMenu'
import { useTalosTouchWave } from '@/composables/useTalosTouchWave'
import type { TalosLocalNote } from '@/repositories/chatRepository'

const props = defineProps<{
    note: TalosLocalNote
    /** Già formattata: la riga non sa che ore sono, e non deve saperlo. */
    updatedLabel: string
}>()

const emit = defineEmits<{ open: []; action: [TalosNoteActionId] }>()

const { t, tTesto } = useTalosI18n()
const menu = useTalosNoteRowMenu()
const previewId = useId()
const metaId = useId()

const kind = computed(() => talosNoteKind(props.note.content))
const checklist = computed(() => talosNoteChecklist(props.note.content))
const done = computed(() => checklist.value.filter(item => item.done).length)
const preview = computed(() => {
    const checks = new Map(checklist.value.map(item => [item.index, item.text]))
    const text = talosNoteBlocks(props.note.content).map((block, index) => {
        if (block.kind === 'gap' || block.kind === 'heading') return ''
        return checks.get(index) ?? block.text
    })
    return talosNotePlainPreview(text.join(' '))
})

const actions = computed(() => talosNoteRowActions(props.note, {
    open: t('notes.open'),
    edit: t('notes.edit'),
    pinOn: t('notes.pinOn'),
    pinOff: t('notes.pinOff'),
    exportText: t('notes.exportText'),
    remove: t('common.delete'),
    removeNamed: tTesto('notes.deleteNamed', { title: props.note.title }),
}))

function open(): void {
    if (menu.consumeLongPress()) return
    emit('open')
}

/**
 * U-14 — la pressione di una RIGA è più leggera di quella di un bottone, e
 * l'onda parte dal dito.
 *
 * Misurato sul mockup (`Motion.pulse`, `app.js:2205`): `.row-main`,
 * `.p-card-main` e `.p-list-main` rientrano a **0,992**, tutto il resto a
 * **0,965**. Non è un dettaglio: una riga larga quanto lo schermo che rientra
 * come un bottone piccolo si legge come un errore di disegno.
 */
const onda = useTalosTouchWave()
</script>

<template>
    <article
        data-testid="talos-note-row"
        :data-pinned="props.note.pinned"
        class="note-row"
        @contextmenu="menu.onContextMenu"
        @pointerdown="menu.onPointerDown"
        @pointerup="menu.onPointerEnd"
        @pointercancel="menu.onPointerEnd"
        @pointerleave="menu.onPointerEnd"
    >
        <button
            type="button"
            data-testid="talos-note-open"
            class="note-open note-line talos-pressable talos-pressable-row talos-wave-host"
            :aria-label="props.note.pinned ? props.note.title + ' · ' + t('notes.filterPinned') : props.note.title"
            :aria-describedby="preview ? previewId + ' ' + metaId : metaId"
            @click="open"
            @pointerdown="onda.onPointerDown"
        >
            <span class="note-symbol" :data-kind="kind" aria-hidden="true">
                <component :is="kind === 'checklist' ? ListChecks : kind === 'thought' ? Quote : FileText" />
            </span>
            <span class="note-info">
                <strong>{{ props.note.title }}</strong>
                <span v-if="preview" :id="previewId" class="note-snippet">{{ preview }}</span>
                <span :id="metaId" class="note-caption">
                    {{ props.updatedLabel }}
                    <template v-if="checklist.length"> · {{ t('notes.checkProgress', { done, total: checklist.length }) }}</template>
                </span>
            </span>
        </button>
        <TalosMobileNotePin
            v-if="props.note.pinned"
            test-id="talos-note-row-pinned"
            :pinned="props.note.pinned"
            :label="tTesto('notes.pinNamed', { title: props.note.title })"
            :hint="t('notes.pinOff')"
            @toggle="emit('action', 'pin')"
        />
        <span :ref="menu.menuHost" class="note-actions" @pointerdown.stop>
            <TalosRowActions
                :label="tTesto('notes.actionsFor', { title: props.note.title })"
                :items="actions"
                :test-id="`talos-note-actions-${props.note.id}`"
                @select="(id) => emit('action', id as TalosNoteActionId)"
            />
        </span>
    </article>
</template>
