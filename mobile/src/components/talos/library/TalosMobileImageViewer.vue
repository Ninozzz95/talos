<script setup lang="ts">
import { ref } from 'vue'
import { Download, Image as ImageIcon, Paperclip, Trash2, X } from '@lucide/vue'
import { useTalosI18n } from '@/i18n'
import { useTalosModalSurface } from '@/composables/useTalosModalSurface'
import TalosMobileFileOriginCard from '@/components/talos/library/TalosMobileFileOriginCard.vue'
import type { TalosFileOriginCard } from '@/lib/files/originCard'

/**
 * Looking at one image, full screen — everywhere.
 *
 * Owner 2026-07-30, for at least the second time: «i due component devono
 * essere esattamente identici con gli stessi controlli». Opening a picture from
 * the Library and opening the SAME picture from a chat's own library gave two
 * different sets of buttons — Attach and Delete existed in one and not the
 * other — because the viewer was written twice.
 *
 * So it is written once. Any surface that shows a picture full screen mounts
 * this, and the controls cannot drift apart again because there is only one
 * place they exist. A caller that genuinely cannot offer an action omits its
 * handler and the button is not rendered — a missing capability, not a missing
 * copy of the code.
 */
const props = withDefaults(defineProps<{
    /** The object URL being shown. */
    src: string
    /** Used in every button's accessible name — never decoration. */
    name: string
    /** Attach is hidden when the file is already attached to the draft. */
    canAttach?: boolean
    /** A file still being written has nothing to save yet. */
    canSave?: boolean
    canDelete?: boolean
    busy?: boolean
    saving?: boolean
    testId?: string
    saveTestId?: string
    /**
     * Where this picture came from (owner decision P-07, famiglia B).
     *
     * It lives HERE rather than in each caller for the same reason the buttons
     * do: the Library and a chat's own gallery are the same viewer, and a card
     * added to one and forgotten in the other is exactly the drift the owner
     * has already complained about twice.
     */
    origin?: TalosFileOriginCard | null
    canOpenOriginChat?: boolean
}>(), {
    canAttach: false,
    canSave: false,
    canDelete: false,
    busy: false,
    saving: false,
    testId: 'talos-library-lightbox',
    saveTestId: undefined,
    origin: null,
    canOpenOriginChat: false,
})

const emit = defineEmits<{
    attach: []
    save: []
    delete: []
    close: []
    openOriginChat: [sessionId: string]
}>()

const { t } = useTalosI18n()

/**
 * It has always CLAIMED to be a modal — `role="dialog"`, `aria-modal`, an
 * Escape handler — and never behaved like one: nothing focused it, so Escape
 * closed nothing, and the surface behind stayed reachable by keyboard and by
 * TalkBack. Found by an adversarial review 2026-07-31, and it matters more now
 * that the origin card puts a NAVIGATION action in here: it sat after every
 * element of the Library in traversal order.
 *
 * The same composable the media panel and the confirm dialogs already use.
 */
const root = ref<HTMLElement | null>(null)
const { trapTab } = useTalosModalSurface(root)
</script>

<template>
    <div
        ref="root"
        :data-testid="props.testId"
        role="dialog"
        aria-modal="true"
        :aria-label="t('library.imagePreview')"
        tabindex="-1"
        class="fixed inset-0 z-[95] flex flex-col bg-[#0e1014] text-white outline-none [--photo-accent:color-mix(in_srgb,var(--talos-accent)_45%,white)]"
        @keydown.escape="emit('close')"
        @keydown="trapTab"
    >
        <header class="flex shrink-0 items-center gap-3 py-2 pr-2 pl-4 pt-[max(0.5rem,env(safe-area-inset-top))] md:px-6">
            <span class="grid size-10 shrink-0 place-items-center rounded-xl bg-white/10 text-[var(--photo-accent)]">
                <ImageIcon class="size-5" aria-hidden="true" />
            </span>
            <div class="min-w-0 flex-1">
                <p class="max-h-[3.75em] overflow-y-auto [@media(max-height:400px)]:max-h-[2.5em] text-base font-semibold leading-tight tracking-tight [overflow-wrap:anywhere]">{{ name }}</p>
                <p class="mt-0.5 text-xsm text-white/75">{{ t('messageMarkdown.image') }}</p>
            </div>
            <button
                type="button"
                data-testid="talos-image-viewer-close"
                :aria-label="t('chat.closePreview')"
                class="talos-pressable flex size-12 shrink-0 items-center justify-center rounded-full bg-white/10"
                @click="emit('close')"
            ><X class="size-5" aria-hidden="true" /></button>
        </header>
        <!-- Tapping the picture closes it, the way every gallery on a phone does. -->
        <div class="flex min-h-0 flex-1 items-center justify-center overflow-hidden" @click="emit('close')">
            <img :src="src" :alt="t('library.previewAlt')" class="max-h-full max-w-full object-contain">
        </div>
        <!--
            Under the picture, never over it: a photograph is what you came for.

            Bounded and scrollable, because it is a flex child of a full-screen
            column with nothing else able to give. Unbounded it took a fifth of a
            360x640 portrait screen from the photo, and in landscape — reachable
            on every device, the manifest pins no orientation — it pushed its own
            button off the bottom of a container that cannot scroll.
        -->
        <div
            v-if="props.origin"
            class="max-h-[34%] w-full max-w-[850px] self-center overflow-y-auto overscroll-contain px-4 py-3 md:px-6"
        >
            <TalosMobileFileOriginCard
                :card="props.origin"
                :can-open-chat="props.canOpenOriginChat"
                on-dark
                @open-chat="(sessionId) => emit('openOriginChat', sessionId)"
            />
        </div>
        <footer
            v-if="canAttach || canSave || canDelete"
            class="flex shrink-0 justify-center gap-1 border-t border-white/15 px-2 py-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] md:gap-5"
        >
            <button
                v-if="canAttach"
                type="button"
                data-testid="talos-image-viewer-attach"
                :aria-label="t('library.attachNamedToMessage', { name })"
                :disabled="busy"
                class="talos-pressable photo-action bg-white/10 text-[var(--photo-accent)] disabled:opacity-50"
                @click="emit('attach')"
            >
                <Paperclip class="size-5 shrink-0" aria-hidden="true" />
                <span>{{ t('chat.attach') }}</span>
            </button>
            <button
                v-if="canSave"
                type="button"
                :data-testid="props.saveTestId ?? 'talos-image-viewer-save'"
                :aria-label="t('library.saveNamedToDevice', { name })"
                :disabled="saving"
                class="talos-pressable photo-action disabled:opacity-50"
                @click="emit('save')"
            >
                <Download class="size-5 shrink-0" aria-hidden="true" />
                <span>{{ t('common.save') }}</span>
            </button>
            <button
                v-if="canDelete"
                type="button"
                data-testid="talos-image-viewer-delete"
                :aria-label="t('library.deleteNamed', { name })"
                class="talos-pressable photo-action text-[#ffadad]"
                @click="emit('delete')"
            >
                <Trash2 class="size-5 shrink-0" aria-hidden="true" />
                <span>{{ t('common.delete') }}</span>
            </button>
        </footer>
    </div>
</template>

<style scoped>
.photo-action {
    display: flex;
    flex: 1 1 0;
    align-items: center;
    justify-content: center;
    gap: 0.4rem;
    min-width: 48px;
    min-height: 48px;
    max-width: 13.5rem;
    padding: 0.375rem;
    border-radius: 0.8125rem;
    font-size: var(--text-sm);
    font-weight: 600;
    line-height: 1.2;
    overflow-wrap: anywhere;
}
@media (max-width: 440px) {
    .photo-action { flex-direction: column; gap: 0.25rem; }
}
@media (max-height: 440px) {
    header { padding-bottom: 0.25rem; }
    footer { padding-top: 0.25rem; }
}
</style>
