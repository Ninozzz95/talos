<script lang="ts">
import { defineAsyncComponent } from 'vue'

/**
 * ⛔ Owner 14/09/2026: un `.md` aperto dalla Libreria si legge FORMATTATO, col
 * renderer delle risposte in chat — non un secondo renderer Markdown, che prima o
 * poi disegnerebbe una tabella in un altro modo. «Testo» resta a un tocco: chi ha
 * scritto il file può voler vedere i segni. Pigro, come il visore dei PDF: chi non
 * apre mai un Markdown non ne paga un byte all'avvio.
 *
 * Declared once for the module: this window is mounted again for every document,
 * and a declaration inside its setup would show an empty frame each time.
 */
const ContenutoMarkdown = defineAsyncComponent(
    () => import('@/components/chat/TalosMobileMessageContent.vue'),
)
</script>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { Download, ExternalLink, Eye, FileText, Paperclip, Trash2, X } from '@lucide/vue'
import { useTalosI18n } from '@/i18n'
import TalosMobileFileOriginCard from '@/components/talos/library/TalosMobileFileOriginCard.vue'
import TalosThemedFilter from '@/components/talos/ui/TalosThemedFilter.vue'
import type { TalosFileOriginCard } from '@/lib/files/originCard'
import { talosLibraryFilePresentation } from '@/lib/libraryFilePresentation'
import { talosFormatBytes } from '@/lib/models/presentation'
import { parseVaultSourceUrl } from '@/lib/vaultLibrary'
import type { TalosLocalVaultFile } from '@/repositories/chatRepository'

/**
 * One document of the Library, full screen: its text, where it came from and
 * what can be done with it. The Library keeps the focus trap, the opener and
 * Android Back, because they follow the same state as its other viewers.
 */
const props = defineProps<{
    file: TalosLocalVaultFile
    text: string | null
    origin: TalosFileOriginCard | null
    /** Attach is hidden when the file is already attached to the draft. */
    attached: boolean
    busy: boolean
    saving: boolean
    /** The Library's own filter look, so the two strips stay the same. */
    optionClass: (selected: boolean) => string
}>()

const emit = defineEmits<{
    openSource: [url: string]
    viewAsPage: []
    attach: []
    save: []
    delete: []
    close: []
    openOriginChat: [sessionId: string]
}>()

const { t } = useTalosI18n()

/** Present while the open document is a page that came from somewhere. */
const sourceUrl = computed(() => parseVaultSourceUrl(props.file.metadata))
const markdown = computed(() => props.file.media_type === 'text/markdown' || /\.(md|markdown)$/i.test(props.file.display_name))
const reading = ref<'formatted' | 'text'>('formatted')
watch(() => props.file.id, () => { reading.value = 'formatted' })
const readingOptions = computed(() => [
    { value: 'formatted', label: t('library.docFormatted'), testId: 'talos-library-doc-formatted' },
    { value: 'text', label: t('library.docText'), testId: 'talos-library-doc-text' },
])
function chooseReading(value: string): void {
    if (value === 'formatted' || value === 'text') reading.value = value
}
</script>

<template>
    <div data-testid="talos-library-doc" role="dialog" aria-modal="true" :aria-label="file.display_name" tabindex="-1" class="fixed inset-0 z-[95] flex flex-col bg-[var(--talos-window-bg,var(--talos-background))] pt-[max(1rem,env(safe-area-inset-top))] text-[var(--talos-text)] outline-none" @keydown.escape="emit('close')">
        <header class="flex max-h-[30%] shrink-0 items-start gap-3 overflow-y-auto border-b border-[var(--talos-border)] px-3 pb-2">
            <FileText class="mt-1 size-10 shrink-0 rounded-xl bg-[var(--talos-panel)] p-2.5 text-[var(--talos-accent)]" aria-hidden="true" />
            <div class="my-auto min-w-0 flex-1 wrap-anywhere">
                <h2 class="text-sm font-semibold leading-snug"><bdi>{{ file.display_name }}</bdi></h2>
                <p class="mt-1 text-xs tabular-nums text-[var(--talos-muted)]">
                    {{ talosLibraryFilePresentation(file.display_name, file.media_type).extension }} · {{ talosFormatBytes(file.size_bytes) }}
                </p>
            </div>
            <button type="button" :aria-label="t('common.close')" class="talos-pressable flex size-12 items-center justify-center rounded-full" @click="emit('close')"><X class="size-5" aria-hidden="true" /></button>
        </header>
        <div class="min-h-0 flex-1 overflow-auto p-4">
            <TalosMobileFileOriginCard
                v-if="origin"
                :card="origin"
                can-open-chat
                class="mb-3"
                @open-chat="emit('openOriginChat', $event)"
            />
            <div v-if="text && markdown" class="mb-3">
                <TalosThemedFilter
                    group-class="inline-flex min-h-12 items-center gap-[var(--talos-space-inline)] border-b border-[var(--talos-border)]"
                    :model-value="reading"
                    :options="readingOptions"
                    :group-label="t('library.docReadingMode')"
                    :option-class="optionClass"
                    @update:model-value="chooseReading"
                >
                    <template #option="{ option, selected }">
                        <span>{{ option.label }}</span>
                        <span
                            v-if="selected"
                            aria-hidden="true"
                            class="absolute bottom-0 left-[var(--talos-space-control)] right-[var(--talos-space-control)] h-[2px] rounded-full bg-[var(--talos-accent)]"
                        />
                    </template>
                </TalosThemedFilter>
            </div>
            <ContenutoMarkdown v-if="text && markdown && reading === 'formatted'" :content="text" />
            <pre v-else-if="text" class="whitespace-pre-wrap wrap-anywhere font-sans text-sm leading-6">{{ text }}</pre>
            <p v-else class="text-sm text-[var(--talos-muted)]">{{ t('library.noPreviewText') }}</p>
        </div>
        <footer class="library-doc-actions">
            <button v-if="sourceUrl" type="button" data-testid="talos-library-doc-open-source" :aria-label="t('library.openOriginalPage')" class="talos-pressable" @click="emit('openSource', sourceUrl)"><ExternalLink class="size-5 text-[var(--talos-accent)]" aria-hidden="true" /><span>{{ t('library.originalShort') }}</span></button>
            <!--
                ⛔ Owner 2026-08-27 — «un pulsante vedi codice per
                switchare»: qui è il contrario, «vedi come pagina», perché
                aprendo il file questo schermo (il codice) è già quello che
                resta sotto se il rendering fallisce o la persona torna
                indietro dalla WebView isolata — il codice non ha bisogno
                di un pulsante per mostrarsi, ce l'ha già davanti.
            -->
            <button v-if="file.media_type === 'text/html'" type="button" data-testid="talos-library-doc-view-as-page" :aria-label="t('library.viewAsPage')" class="talos-pressable" @click="emit('viewAsPage')"><Eye class="size-5 text-[var(--talos-accent)]" aria-hidden="true" /><span>{{ t('library.pageShort') }}</span></button>
            <button v-if="file.status === 'available' && !attached" type="button" :aria-label="t('library.attachNamedToMessage', { name: file.display_name })" :disabled="busy" class="talos-pressable" @click="emit('attach')"><Paperclip class="size-5 text-[var(--talos-accent)]" aria-hidden="true" /><span>{{ t('chat.attach') }}</span></button>
            <button
                v-if="file.status === 'available'"
                type="button"
                :data-testid="`talos-library-save-overlay-${file.id}`"
                :aria-label="t('library.saveNamedToDevice', { name: file.display_name })"
                :disabled="saving"
                class="talos-pressable disabled:opacity-50"
                @click="emit('save')"
            ><Download class="size-5 text-[var(--talos-accent)]" aria-hidden="true" /><span>{{ t('common.save') }}</span></button>
            <button type="button" :aria-label="t('library.deleteNamed', { name: file.display_name })" class="talos-pressable text-[var(--talos-danger)]" @click="emit('delete')"><Trash2 class="size-5" aria-hidden="true" /><span>{{ t('common.delete') }}</span></button>
        </footer>
    </div>
</template>

<style scoped>
.library-doc-actions {
    display: flex;
    flex: none;
    justify-content: center;
    align-items: stretch;
    gap: 5px;
    border-top: 1px solid var(--talos-border);
    padding: 7px 10px max(9px, env(safe-area-inset-bottom));
}
.library-doc-actions button {
    display: flex;
    flex: 1 1 0;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 5px;
    min-width: 48px;
    min-height: 48px;
    max-width: 210px;
    padding-block: 6px;
    border-radius: 13px;
    font-size: var(--text-xsm);
    font-weight: 575;
    line-height: 1.2;
    overflow-wrap: anywhere;
}
.library-doc-actions button:focus-visible { outline: 2px solid currentColor; }
@media (min-width: 690px) {
    .library-doc-actions button { flex-direction: row; font-size: var(--text-md); }
}
</style>
