<script setup lang="ts">
import { ref, useId } from 'vue'
import { useTalosModalSurface } from '@/composables/useTalosModalSurface'
import { useTalosOverlayBack } from '@/composables/useTalosOverlayBack'
import { useTalosConfirmMotion } from '@/composables/useTalosConfirmMotion'

/**
 * F5.2 — device-proven dialog shell. reka-ui Dialogs never appear on the
 * owner's WebView while every hand-rolled Teleport surface (hold menu, PIN
 * modal, sheets) renders fine — critical confirmations now use the same
 * proven pattern: manual Teleport + shared modality (inert, trap, restore).
 */
defineProps<{
    title: string
    description?: string
}>()

const emit = defineEmits<{ close: [] }>()

const titleId = useId()
const descriptionId = useId()
const root = ref<HTMLElement | null>(null)
const veil = ref<HTMLElement | null>(null)
useTalosConfirmMotion(root, veil)
const { trapTab } = useTalosModalSurface(root)

/**
 * System Back closes THIS, before anything else.
 *
 * Found on the tablet 2026-08-03: with a dialog open, Back walked straight past
 * it to the station rule and threw the person out to the chat with the main
 * menu open — the dialog vanished because its screen unmounted, not because it
 * had been dismissed. The registry is LIFO and the dialog only exists while it
 * is open, so registering here puts it on top for exactly as long as it should
 * be, and fixes every confirmation in the app rather than one screen's.
 */
useTalosOverlayBack(() => emit('close'))
</script>

<template>
    <Teleport to="body">
    <!-- R1-SF-B2: pointer-events-auto — an open vaul drawer sets
         body{pointer-events:none}; without this the dialog was hit-test
         transparent and taps landed BLIND on drawer rows underneath. -->
    <div class="pointer-events-auto fixed inset-0 z-[85] flex items-center justify-center px-4 pt-[max(1rem,env(safe-area-inset-top))] pb-[max(1rem,env(safe-area-inset-bottom))]" data-testid="talos-confirm-dialog">
        <div ref="veil" class="absolute inset-0 bg-black/40 backdrop-blur-[2px]" aria-hidden="true" @click="emit('close')" />
        <div
            ref="root"
            role="dialog"
            aria-modal="true"
            :aria-label="title"
            :aria-labelledby="titleId"
            :aria-describedby="description ? descriptionId : undefined"
            tabindex="-1"
            class="relative z-10 max-h-full min-w-0 w-full max-w-sm overflow-y-auto overscroll-y-contain rounded-[var(--talos-radius-card)] border border-[var(--talos-border)] bg-[var(--talos-window-bg,var(--talos-background))] p-[var(--talos-space-section)] wrap-anywhere text-[var(--talos-text)] shadow-[0_12px_40px_rgba(0,0,0,0.25)] outline-none"
            @keydown.escape="emit('close')"
            @keydown="trapTab"
        >
            <h2 :id="titleId" class="text-lg font-semibold leading-tight tracking-tight">{{ title }}</h2>
            <p v-if="description" :id="descriptionId" class="mt-2 text-sm leading-normal text-[var(--talos-muted)]">{{ description }}</p>
            <div v-if="$slots.default" class="mt-3 flex flex-col gap-2">
                <slot />
            </div>
            <div class="mt-4 flex flex-wrap justify-end gap-2">
                <slot name="footer" />
            </div>
        </div>
    </div>
    </Teleport>
</template>
