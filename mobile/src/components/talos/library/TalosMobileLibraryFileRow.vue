<script setup lang="ts">
import { computed, useId, useSlots } from 'vue'
import { Check, FileWarning } from '@lucide/vue'
import TalosMobileLibraryFileGlyph from '@/components/talos/library/TalosMobileLibraryFileGlyph.vue'
import type { TalosLocalVaultFile } from '@/repositories/chatRepository'

const props = withDefaults(defineProps<{
    file: TalosLocalVaultFile
    thumbnailUrl?: string | null
    selectionMode?: boolean
    selected?: boolean
    openLabel: string
    openTestId?: string
    testId?: string
}>(), {
    thumbnailUrl: null,
    selectionMode: false,
    selected: false,
    openTestId: undefined,
    testId: undefined,
})

const descriptionId = useId()
const slots = useSlots()
const describedBy = computed(() => [
    slots.meta && descriptionId,
    props.file.status === 'failed' && descriptionId + '-missing',
].filter(Boolean).join(' ') || undefined)
const emit = defineEmits<{ open: [] }>()
</script>

<template>
    <div
        role="listitem"
        data-talos-library-row
        :data-testid="testId"
        class="flex min-w-0 items-center border-b border-[var(--talos-border)] py-[11px] min-[501px]:py-[13px] [&_button[aria-haspopup=menu]_svg]:rotate-90 gap-3 max-[370px]:gap-[9px] min-[850px]:gap-[17px]"
        :class="{ 'bg-[var(--talos-accent-soft)]': selected }"
    >
        <span
            v-if="selectionMode"
            class="order-last mr-[11px] flex size-[25px] shrink-0 items-center justify-center rounded-full border-2"
            :class="selected
                ? 'border-[var(--talos-text)] bg-[var(--talos-text)] text-[var(--talos-background)]'
                : 'border-[var(--talos-muted)] bg-[var(--talos-background)]'"
            aria-hidden="true"
        >
            <Check v-if="selected" class="size-4" />
        </span>

        <button
            type="button"
            data-talos-library-thumbnail
            :data-testid="openTestId"
            class="talos-pressable file-art flex size-[52px] shrink-0 items-center justify-center overflow-hidden rounded-[13px] max-[370px]:size-12 min-[850px]:h-[58px] min-[850px]:w-[62px] focus-visible:ring-2 focus-visible:ring-[var(--talos-ring)]"
            :aria-label="openLabel"
            :aria-describedby="describedBy"
            :aria-pressed="selectionMode ? selected : undefined"
            @click="emit('open')"
        >
            <TalosMobileLibraryFileGlyph
                :file="file"
                :thumbnail-url="thumbnailUrl"
            />
        </button>

        <div class="min-w-0 flex-1">
            <button
                type="button"
                data-talos-library-name-button
                class="grid min-h-12 w-full min-w-0 content-center gap-1 text-left [overflow-wrap:anywhere] min-[850px]:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)] min-[850px]:items-center min-[850px]:gap-x-5 focus-visible:ring-2 focus-visible:ring-[var(--talos-ring)]"
                :aria-label="openLabel"
                :aria-describedby="describedBy"
                :aria-pressed="selectionMode ? selected : undefined"
                @click="emit('open')"
            >
                <span
                    data-talos-library-name
                    class="line-clamp-2 text-sm font-semibold leading-[1.3] tracking-[-0.016em] text-[var(--talos-text)]"
                >{{ file.display_name }}</span>
                <span
                    v-if="$slots.meta"
                    :id="descriptionId"
                    class="flex min-w-0 flex-wrap items-center gap-1.5 text-xs leading-[1.35] text-[var(--talos-muted)]"
                ><slot name="meta" /></span>
            </button>
            <!--
                ⛔ IL SEGNO CHE UN FILE NON C'È PIÙ.

                ## Il fatto, contato sul Pad il 2026-08-08

                La Libreria elencava quattro immagini e sul disco ce n'erano
                tre. `button_a.png` aveva la riga e nessun file, e la riga era
                identica alle altre. Se n'è accorto uno strumento che ci è
                inciampato — cioè nel momento peggiore, mentre la persona
                chiedeva di usarlo.

                ## Perché va detto QUI

                Una riga che non si può aprire è un file che la persona **crede
                di avere**. Finché l'elenco non lo dice, quella convinzione dura
                fino al giorno in cui il file le serve davvero — ed è il giorno
                sbagliato per scoprirlo. La riconciliazione marca la riga; qui
                si vede.

                Resta nell'elenco e resta toccabile: la persona può volerla
                cancellare, o ricordarsi da dove veniva. Sparire sarebbe una
                seconda perdita silenziosa dopo la prima.
            -->
            <p
                v-if="file.status === 'failed'"
                data-testid="talos-library-file-missing"
                :id="descriptionId + '-missing'"
                class="mt-0.5 flex min-w-0 items-center gap-1.5 text-xs text-[var(--talos-danger)]"
            >
                <FileWarning class="size-3.5 shrink-0" aria-hidden="true" />
                <span class="min-w-0 [overflow-wrap:anywhere]">{{ $t('library.fileMissing') }}</span>
            </p>
            <slot name="details" />
        </div>

        <div v-if="$slots.actions" class="flex shrink-0 items-center empty:hidden">
            <slot name="actions" />
        </div>
    </div>
</template>

<style scoped>
.file-art {
    background-color: var(--art-tint, var(--talos-panel-soft));
    background-image: linear-gradient(148deg, #fff3, transparent 58%, #24180611);
}

.file-art:has([data-talos-library-icon-kind="pdf"]) { --art-tint: #efd7c4; --art-ink: #9e3f26; }
.file-art:has([data-talos-library-icon-kind="text"]) { --art-tint: #eae2ca; --art-ink: #7b511d; }
.file-art:has([data-talos-library-icon-kind="code"]) { --art-tint: #c5dcd5; --art-ink: #145851; }

.file-art :deep([data-talos-library-icon-kind]),
.file-art :deep([data-talos-library-extension]:not(.absolute)) {
    color: var(--art-ink, var(--talos-accent));
}
</style>
