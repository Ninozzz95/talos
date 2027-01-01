<script setup lang="ts">
import '@/components/talos/notes/notePresentation.css'
import { useTalosSheetTitle } from '@/lib/sheetTitle'
import { computed, nextTick, onMounted, ref } from 'vue'
import { useTalosTouchWave } from '@/composables/useTalosTouchWave'
import { useRoute, useRouter } from 'vue-router'
import { ArrowLeft, FileText, ListChecks, Quote, Share2, SquarePen, Trash2 } from '@lucide/vue'
import { useTalosI18n } from '@/i18n'
import { useChatController } from '@/stores/chatController'
import { Button } from '@/components/ui/button'
import { TALOS_DANGER_ACTION_CLASS } from '@/lib/dangerAction'
import { talosNotify } from '@/stores/notificationCentre'
import TalosMobileNotePin from '@/components/talos/notes/TalosMobileNotePin.vue'
import TalosMobileNoteProse from '@/components/talos/notes/TalosMobileNoteProse.vue'
import TalosMobileNoteChecklist from '@/components/talos/notes/TalosMobileNoteChecklist.vue'
import {
    talosNoteBlocks,
    talosNoteChecklist,
    talosNoteDate,
    talosNoteKind,
    type TalosNoteBlock,
    type TalosNoteCheckItem,
    talosToggleNoteCheck,
} from '@/components/talos/notes/noteShape'
import { exportTalosNoteText } from '@/components/talos/notes/noteExport'
import type { TalosLocalNote } from '@/repositories/chatRepository'

const route = useRoute()
const router = useRouter()
const { t, tTesto, locale } = useTalosI18n()
const controller = useChatController()

const note = ref<TalosLocalNote | null>(null)
const loading = ref(true)
const confirming = ref(false)
const error = ref<string | null>(null)
const savingCheck = ref(false)

async function toggleCheck(index: number): Promise<void> {
    if (!note.value || savingCheck.value) return
    const current = note.value
    const content = talosToggleNoteCheck(current.content, index)
    if (content === current.content) return
    savingCheck.value = true
    try {
        note.value = await controller.notes.update({ id: current.id, content })
        error.value = null
    } catch {
        error.value = t('notes.checkSaveFailed')
    } finally {
        savingCheck.value = false
    }
}

const id = computed(() => String(route.params.id ?? ''))

const checklist = computed(() => talosNoteChecklist(note.value?.content))
const kind = computed(() => talosNoteKind(note.value?.content))
const kindLabels = { note: 'notes.kindNote', thought: 'notes.kindThought', checklist: 'notes.kindChecklist' }

// Both readers use the original line numbers. Group adjacent rows without
// parsing the note twice with different rules or renumbering duplicate checks.
type Section =
    | { kind: 'checks'; start: number; items: TalosNoteCheckItem[] }
    | { kind: 'prose'; start: number; blocks: TalosNoteBlock[] }

const sections = computed(() => {
    const groups: Section[] = []
    const checks = new Map(checklist.value.map(item => [item.index, item]))
    talosNoteBlocks(note.value?.content).forEach((block, index) => {
        const last = groups.at(-1)
        const item = checks.get(index)
        if (item) {
            if (last?.kind === 'checks') last.items.push(item)
            else groups.push({ kind: 'checks', start: index, items: [item] })
        } else {
            if (last?.kind === 'prose') last.blocks.push(block)
            else groups.push({ kind: 'prose', start: index, blocks: [block] })
        }
    })
    return groups
})
const done = computed(() => checklist.value.filter((item) => item.done).length)
const modified = computed(() => t('notes.modifiedOn', {
    date: talosNoteDate(note.value?.updated_at, locale.value, true),
}))

async function load(): Promise<void> {
    loading.value = true
    error.value = null
    try {
        const all = await controller.notes.list()
        note.value = all.find((entry) => entry.id === id.value) ?? null
    } catch (cause) {
        error.value = describeError(cause)
    } finally {
        loading.value = false
    }
}

onMounted(load)

function describeError(cause: unknown): string {
    return cause instanceof Error && cause.message ? cause.message : String(cause)
}

const removing = ref(false)
const deleteButton = ref<HTMLButtonElement | null>(null)
const cancelButton = ref<HTMLButtonElement | null>(null)

async function confirmRemoval(show: boolean): Promise<void> {
    confirming.value = show
    error.value = null
    await nextTick()
    const action = show ? cancelButton : deleteButton
    action.value?.focus()
}

async function remove(): Promise<void> {
    if (!note.value || removing.value) return
    removing.value = true
    error.value = null
    try {
        await controller.notes.remove(note.value.id)
        await router.replace({ name: 'notes' })
    } catch (cause) {
        error.value = describeError(cause)
    } finally {
        removing.value = false
    }
}

async function togglePin(): Promise<void> {
    const current = note.value
    if (!current) return
    try {
        // La riga tornata dal deposito, non una copia modificata a mano: è
        // l'unica che sa se la data di modifica si è mossa (non deve).
        note.value = await controller.notes.update({ id: current.id, pinned: !current.pinned })
    } catch (cause) {
        error.value = describeError(cause)
    }
}

function edit(): void {
    void router.push({ name: 'note-edit', params: { id: id.value } })
}

async function exportText(): Promise<void> {
    const current = note.value
    if (!current) return
    try {
        const outcome = await exportTalosNoteText(current, t('notes.exportText'))
        // Il foglio di Android l'ha già visto: ridirglielo sarebbe rumore. Il
        // ripiego invece va detto, perché è successo qualcosa di diverso da
        // quello che il pulsante prometteva.
        if (outcome !== 'copied') return
        talosNotify({
            key: `note:exported:${current.id}`,
            channel: 'jobs',
            weight: 'notable',
            // N0, D-N0-8: il gesto è della persona ⇒ toast sì, campanella e tendina no
            origin: 'person',
            title: t('notes.exportCopied'),
            body: current.title,
            at: Date.now(),
        })
    } catch {
        error.value = t('notes.exportFailed')
    }
}

const onda = useTalosTouchWave()
useTalosSheetTitle(() => note.value?.title)
</script>

<template>
    <div data-testid="talos-note-item" class="notes-view note-detail">
        <header class="note-top">
            <button type="button" data-testid="talos-note-item-back" class="note-back talos-pressable" @click="router.push({ name: 'notes' })">
                <ArrowLeft aria-hidden="true" />
                {{ t('navigation.notes') }}
            </button>
            <template v-if="note">
                <TalosMobileNotePin
                    :pinned="note.pinned"
                    :label="tTesto('notes.pinNamed', { title: note.title })"
                    :hint="note.pinned ? t('notes.pinOff') : t('notes.pinOn')"
                    test-id="talos-note-item-pin"
                    @toggle="togglePin"
                />
                <button
                    type="button"
                    data-testid="talos-note-item-edit"
                    class="note-edit talos-pressable talos-wave-host"
                    :aria-label="t('notes.editTitle')"
                    @click="edit"
                    @pointerdown="onda.onPointerDown"
                >
                    <SquarePen aria-hidden="true" />
                </button>
            </template>
        </header>

        <p v-if="loading" role="status" class="note-blank">{{ t('common.loading') }}</p>
        <div v-else-if="!note && error" class="note-blank">
            <p role="alert" data-testid="talos-note-item-error" class="note-error">{{ error }}</p>
            <Button class="note-button" variant="outline" @click="load">{{ t('common.retry') }}</Button>
        </div>
        <p v-else-if="!note" data-testid="talos-note-item-missing" role="status" class="note-blank">
            {{ t('notes.itemMissing') }}
        </p>

        <template v-else>
            <article class="note-paper">
                <header>
                    <span class="note-kind">
                        <component :is="kind === 'checklist' ? ListChecks : kind === 'thought' ? Quote : FileText" aria-hidden="true" />
                        {{ t(kindLabels[kind]) }}
                    </span>
                    <h1 data-talos-sheet-title>{{ note.title }}</h1>
                    <p class="note-caption">{{ modified }}</p>
                </header>
                <div v-if="checklist.length" class="note-meter" role="status">
                    <span>{{ t('notes.checkState', { done, total: checklist.length }) }}</span>
                    <progress :max="checklist.length" :value="done" :aria-label="t('notes.checkState', { done, total: checklist.length })" />
                </div>
                <div class="note-body">
                    <template v-for="group in sections" :key="group.start">
                        <TalosMobileNoteChecklist
                            v-if="group.kind === 'checks'"
                            :items="group.items"
                            :note-title="note.title"
                            :saving="savingCheck"
                            variant="full"
                            :state-label="t('notes.kindChecklist')"
                            @toggle="toggleCheck"
                        />
                        <TalosMobileNoteProse v-else :blocks="group.blocks" variant="full" />
                    </template>
                </div>
                <footer class="note-caption">
                    <span data-testid="talos-note-item-origin" :title="t('notes.intro')">
                        {{ note.content_origin === 'user-direct' ? t('notes.userProvided') : t('notes.localContent') }}
                    </span>
                </footer>
            </article>
            <p v-if="error" role="alert" data-testid="talos-note-item-error" class="note-error">{{ error }}</p>
            <div v-if="!confirming" class="note-buttons">
                <Button
                    type="button"
                    variant="outline"
                    data-testid="talos-note-item-export"
                    class="note-button talos-pressable talos-wave-host"
                    @click="exportText"
                    @pointerdown="onda.onPointerDown"
                >
                    <Share2 class="size-5" aria-hidden="true" />
                    {{ t('notes.exportText') }}
                </Button>
                <button
                    ref="deleteButton"
                    type="button"
                    data-testid="talos-note-item-delete"
                    :aria-label="tTesto('notes.deleteNamed', { title: note.title })"
                    class="note-button note-remove talos-pressable talos-wave-host"
                    @click="confirmRemoval(true)"
                    @pointerdown="onda.onPointerDown"
                >
                    <Trash2 class="size-5" aria-hidden="true" />
                    {{ t('common.delete') }}
                </button>
            </div>
            <section v-else class="note-confirm" @keydown.esc="!removing && confirmRemoval(false)">
                <h2>{{ t('notes.deleteTitle') }}</h2>
                <p>{{ tTesto('notes.deleteDescription', { title: note.title }) }}</p>
                <div class="note-buttons">
                    <button ref="cancelButton" type="button" class="note-button" :disabled="removing" @click="confirmRemoval(false)">
                        {{ t('common.cancel') }}
                    </button>
                    <Button
                        type="button"
                        variant="destructive"
                        data-testid="talos-note-item-delete-confirm"
                        :aria-label="tTesto('notes.deleteNamed', { title: note.title })"
                        :class="['note-button', TALOS_DANGER_ACTION_CLASS]"
                        :disabled="removing"
                        @click="remove"
                    >
                        {{ t('common.delete') }}
                    </Button>
                </div>
            </section>
        </template>
    </div>
</template>
