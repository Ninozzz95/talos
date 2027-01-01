<script setup lang="ts">
/** Scheda di anteprima. Le spunte, il pin e il menu restano esterni al pulsante di apertura. */
import { computed, useId } from 'vue'
import { FileText, ListChecks, Quote } from '@lucide/vue'
import { useTalosI18n } from '@/i18n'
import TalosRowActions from '@/components/talos/ui/TalosRowActions.vue'
import TalosMobileNotePin from '@/components/talos/notes/TalosMobileNotePin.vue'
import TalosMobileNoteProse from '@/components/talos/notes/TalosMobileNoteProse.vue'
import TalosMobileNoteChecklist from '@/components/talos/notes/TalosMobileNoteChecklist.vue'
import {
    talosNoteBlocks,
    talosNoteChecklist,
    talosNoteKind,
} from '@/components/talos/notes/noteShape'
import { talosNoteRowActions, type TalosNoteActionId } from '@/components/talos/notes/noteActions'
import { useTalosNoteRowMenu } from '@/components/talos/notes/useTalosNoteRowMenu'
import { useTalosTouchWave } from '@/composables/useTalosTouchWave'
import type { TalosLocalNote } from '@/repositories/chatRepository'

const props = defineProps<{
    note: TalosLocalNote
    /** Già formattata: la scheda non sa che ore sono, e non deve saperlo. */
    updatedLabel: string
    savingCheck?: boolean
}>()

const emit = defineEmits<{ open: []; action: [TalosNoteActionId]; toggleCheck: [index: number] }>()

const { t, tTesto } = useTalosI18n()
const menu = useTalosNoteRowMenu()
const previewId = useId()
const metaId = useId()

const checklist = computed(() => talosNoteChecklist(props.note.content))
const kind = computed(() => talosNoteKind(props.note.content))
const kindLabel = computed(() => ({
    checklist: t('notes.kindChecklist'),
    thought: t('notes.kindThought'),
    note: t('notes.kindNote'),
}[kind.value]))
/** Dieci righe bastano a riempire l'anteprima: oltre, il riquadro taglia. */
const blocks = computed(() => talosNoteBlocks(props.note.content, 10))
const done = computed(() => checklist.value.filter((item) => item.done).length)

/**
 * In fondo alla scheda: quanto manca, se è una checklist; quando è stata
 * toccata, altrimenti. Una checklist si guarda per sapere cosa resta da fare, e
 * la data lì non risponderebbe alla domanda per cui la si è aperta.
 */
const metaLabel = computed(() => (
    checklist.value.length > 0
        ? t('notes.checkProgress', { done: done.value, total: checklist.value.length })
        : props.updatedLabel
))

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
    // Una pressione lunga ha già aperto il menu: il rilascio non deve anche
    // aprire la nota, o un gesto solo farebbe due cose.
    if (menu.consumeLongPress()) return
    emit('open')
}

/**
 * U-14 — l'onda che parte dal dito, sul corpo della scheda.
 *
 * Il mockup elenca `.p-card-main` e `.p-list-main` fra i bersagli
 * (`app.js:2210`), ed è coerente: sono le due superfici che si TOCCANO per
 * aprire. Categoria Feedback — se l'utente la spegne, il cerchio non nasce.
 */
const onda = useTalosTouchWave()
</script>

<template>
    <article
        :data-testid="`talos-note-tile-${props.note.id}`"
        data-talos-note-tile
        :data-pinned="props.note.pinned"
        role="listitem"
        class="note-card talos-calm-marker"
        @contextmenu="menu.onContextMenu"
        @pointerdown="menu.onPointerDown"
        @pointerup="menu.onPointerEnd"
        @pointercancel="menu.onPointerEnd"
        @pointerleave="menu.onPointerEnd"
    >
        <div class="note-card-head">
            <span class="note-kind" data-testid="talos-note-tile-tab">
                <component
                    :is="kind === 'checklist' ? ListChecks : kind === 'thought' ? Quote : FileText"
                    aria-hidden="true"
                />
                {{ kindLabel }}
            </span>
            <TalosMobileNotePin
                :pinned="props.note.pinned"
                :label="tTesto('notes.pinNamed', { title: props.note.title })"
                :hint="props.note.pinned ? t('notes.pinOff') : t('notes.pinOn')"
                :test-id="`talos-note-pin-${props.note.id}`"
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
        </div>
        <button
            type="button"
            data-testid="talos-note-open"
            class="note-open note-tile talos-pressable talos-pressable-row talos-wave-host"
            :aria-label="props.note.title"
            :aria-describedby="checklist.length ? metaId : previewId + ' ' + metaId"
            @click="open"
            @pointerdown="onda.onPointerDown"
        >
            <strong>{{ props.note.title }}</strong>
            <TalosMobileNoteProse v-if="!checklist.length" :id="previewId" :blocks="blocks" />
        </button>
        <TalosMobileNoteChecklist
            v-if="checklist.length"
            :items="checklist"
            :note-title="props.note.title"
            :saving="props.savingCheck"
            :state-label="t('notes.checkState', { done, total: checklist.length })"
            :more-label="checklist.length === 5 ? t('notes.oneMore') : t('notes.checkMore', { count: checklist.length - 4 })"
            @toggle="(index) => emit('toggleCheck', index)"
        />
        <footer class="note-caption" data-testid="talos-note-tile-fold">
            <span :id="metaId" :role="checklist.length ? 'status' : undefined">{{ metaLabel }}</span>
        </footer>
    </article>
</template>
