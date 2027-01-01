<script setup lang="ts">
/**
 * F3-T4 — calm toast region. Renders above the composer, announces politely,
 * one optional action per toast (e.g. tone suggestion "Switch"). Dismiss is
 * always available; nothing here ever mutates state on its own.
 *
 * Stacking: z-80 — above the station sheet (z-70, phone) and the composer
 * sheet (z-75), below full-screen frames and media viewers (z-85/95).
 * Measured on the Pad at phone size (12/09/2026): at z-60 the bridge toast
 * was laid out and opaque but `elementFromPoint` returned the Codice list —
 * the station sheet covered it, and the screenshot showed nothing. A
 * snackbar sits above the page it comments on (Material, snackbars, read
 * 12/09/2026), and a station is a page.
 *
 * ⛔ AVVISO-INERTE (Pad, 27/10/2026): teleported to body, like the sheets. With a sheet open the app root (`#app`) is `inert` (SF-7
 * modality), and a region inside it was drawn above the sheet but could not be touched: `elementFromPoint` at «Chiedi al computer»
 * returned the model row underneath, so a tap picked a model. Its placement variables and the theme live on `<html>`, so nothing moves.
 */
import { computed } from 'vue'
import { sidebarToastHost } from './sidebarToastHost'
import { X } from '@lucide/vue'
import { useTalosMobileToasts } from '@/stores/toasts'

const toasts = useTalosMobileToasts()
// Nel cassetto lo spazio è limitato. Mantieni in vista l'ultima azione
// senza riordinare gli avvisi condivisi con il resto dell'app.
const visibleToasts = computed(() => sidebarToastHost.value
    ? [...toasts.items.value].reverse()
    : toasts.items.value)
</script>

<template>
    <Teleport :to="sidebarToastHost ?? 'body'">
    <div
        data-testid="talos-mobile-toasts"
        aria-live="polite"
        class="pointer-events-none flex flex-col items-center gap-2"
        :class="sidebarToastHost ? '' : 'fixed inset-x-0 bottom-[calc(max(var(--talos-composer-height,180px),var(--talos-code-composer-height,0px))+env(safe-area-inset-bottom)+1rem)] z-[80] px-4'"
    >
        <TransitionGroup
            enter-active-class="transition duration-200 ease-out"
            enter-from-class="opacity-0 translate-y-2"
            enter-to-class="opacity-100 translate-y-0"
            leave-active-class="transition duration-150 ease-in"
            leave-from-class="opacity-100"
            leave-to-class="opacity-0 translate-y-2"
        >
            <div
                v-for="toast in visibleToasts"
                :key="toast.id"
                data-testid="talos-mobile-toast"
                class="pointer-events-auto flex w-full max-w-[420px] items-center gap-2 rounded-xl border border-[var(--talos-border)] bg-[var(--talos-card)]/95 px-3 py-2 shadow-[0_8px_30px_rgba(0,0,0,0.14)] backdrop-blur"
            >
                <p class="min-w-0 flex-1 wrap-anywhere text-sm leading-5 text-[var(--talos-text)]">{{ toast.message }}</p>
                <button
                    v-if="toast.action"
                    type="button"
                    data-testid="talos-toast-action"
                    class="talos-pressable min-h-touch max-w-[45%] shrink-0 wrap-anywhere rounded-full bg-[var(--talos-accent,var(--primary))] px-3 text-xs font-medium text-[var(--talos-accent-contrast,var(--primary-foreground))]"
                    @click="toasts.act(toast.id)"
                >
                    {{ toast.action.label }}
                </button>
                <button
                    type="button"
                    :aria-label="$t('accessibility.dismissNotification')"
                    class="talos-pressable flex min-h-touch min-w-touch shrink-0 items-center justify-center rounded-full text-[var(--talos-muted)]"
                    @click="toasts.dismiss(toast.id)"
                >
                    <X class="size-4" aria-hidden="true" />
                </button>
            </div>
        </TransitionGroup>
    </div>
    </Teleport>
</template>
