<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, useId } from 'vue'
import { Ghost, MessageSquarePlus, MessageSquareText } from '@lucide/vue'
import type { TemporaryExit } from '@/composables/useTalosTemporaryExit'
import { useTalosModalSurface } from '@/composables/useTalosModalSurface'
import { useTalosOverlayBack } from '@/composables/useTalosOverlayBack'
import { useTalosI18n } from '@/i18n'

const props = defineProps<{ exit: TemporaryExit }>()
const emit = defineEmits<{ stay: []; leave: [] }>()
const { t } = useTalosI18n()
const id = useId()
const dialog = ref<HTMLDialogElement | null>(null)
const stayButton = ref<HTMLButtonElement | null>(null)
const explanation = computed(() => props.exit.messages
    ? t(props.exit.draft ? 'chat.exitBoth' : 'chat.exitMessages')
    : t('chat.exitDraft'))
const destination = computed(() => props.exit.target.kind === 'open'
    ? props.exit.target.title
    : t(props.exit.target.kind === 'normal' ? 'chat.normalMode' : 'chat.newChat'))
const action = computed(() => t(props.exit.target.kind === 'open'
    ? 'chat.exitOpen' : props.exit.target.kind === 'normal' ? 'chat.exitNormal' : 'chat.exitCreate'))

// The sidebar itself is a native modal. Another top-layer dialog can keep it
// mounted (including the selected row) while the user decides.
onBeforeUnmount(() => { if (dialog.value?.open) dialog.value.close?.() })
const { trapTab } = useTalosModalSurface(dialog)
useTalosOverlayBack(() => emit('stay'))
onMounted(() => {
    const el = dialog.value!
    if (typeof el.showModal === 'function') el.showModal()
    else el.setAttribute('open', '')
    stayButton.value?.focus({ preventScroll: true })
})
</script>

<template>
    <Teleport to="body">
        <dialog
            ref="dialog"
            data-testid="talos-temporary-exit"
            class="temporary-exit"
            role="alertdialog"
            aria-modal="true"
            :aria-labelledby="id + '-title'"
            :aria-describedby="id + '-detail ' + id + '-target'"
            @keydown="trapTab"
            @keydown.esc.stop.prevent="emit('stay')"
            @cancel.prevent="emit('stay')"
            @click.self="emit('stay')"
        >
            <section>
                <div class="exit-content">
                    <h2 :id="id + '-title'">
                        <Ghost class="size-6 shrink-0" aria-hidden="true" />
                        {{ t('chat.exitTemporaryTitle') }}
                    </h2>
                    <p :id="id + '-detail'">{{ explanation }}</p>
                    <div :id="id + '-target'" class="destination">
                        <component :is="exit.target.kind === 'open' ? MessageSquareText : MessageSquarePlus" class="size-5 shrink-0" aria-hidden="true" />
                        <span><small>{{ t('chat.exitDestination') }}</small>{{ destination }}</span>
                    </div>
                </div>
                <footer>
                    <button ref="stayButton" type="button" data-testid="talos-temporary-stay" @click="emit('stay')">
                        {{ t('chat.exitStay') }}
                    </button>
                    <button type="button" data-testid="talos-leave-incognito-confirm" @click="emit('leave')">
                        {{ action }}
                    </button>
                </footer>
            </section>
        </dialog>
    </Teleport>
</template>

<style scoped>
.temporary-exit {
    position: fixed; inset: 0; z-index: 100; margin: auto; padding: 0;
    width: min(25rem, 100% - 1.75rem); max-width: none; max-height: none;
    color: var(--talos-text); background: var(--talos-window-bg, var(--talos-background));
    border: 1px solid var(--talos-border); border-radius: var(--talos-radius-card, 1.5rem);
    box-shadow: 0 1rem 3rem #0003; overflow: hidden; overflow-wrap: anywhere; pointer-events: auto;
}
.temporary-exit::backdrop { background: #0006; backdrop-filter: blur(2px) }
section {
    display: flex; flex-direction: column; min-width: 0; gap: 1rem; padding: 1.15rem;
    max-height: calc(100dvh - 2rem - env(safe-area-inset-top) - env(safe-area-inset-bottom));
}
.exit-content { min-height: 0; overflow-y: auto; overscroll-behavior: contain }
h2, .destination, footer { display: flex; gap: .65rem }
h2 { font-size: calc(1.18rem * var(--talos-ui-scale, 1)); font-weight: 650; line-height: 1.23; letter-spacing: -.02em }
p, small { color: color-mix(in srgb, var(--talos-text) 30%, var(--talos-muted)) }
p { margin: .8rem 0; font-size: calc(.94rem * var(--talos-ui-scale, 1)); line-height: 1.45 }
.destination {
    align-items: center; padding: .8rem; font-size: calc(.9rem * var(--talos-ui-scale, 1)); font-weight: 550;
    background: color-mix(in srgb, var(--talos-text) 6%, transparent); border-radius: .9rem;
}
.destination span { min-width: 0 }
.destination svg { color: color-mix(in srgb, var(--talos-accent) 60%, var(--talos-text)) }
small { display: block; font-size: calc(.8rem * var(--talos-ui-scale, 1)); font-weight: 450 }
footer { flex: none }
button {
    flex: 1; min-height: max(48px, 3rem); padding: .5rem; border-radius: .9rem;
    font-weight: 600; line-height: 1.25; background: var(--talos-text); color: var(--talos-background);
}
button:last-child {
    flex-grow: 1.3; color: color-mix(in srgb, var(--talos-danger) 48%, var(--talos-text));
    background: color-mix(in srgb, var(--talos-danger) 10%, transparent);
    border: 1px solid color-mix(in srgb, currentColor 50%, transparent);
}
button:focus-visible { outline: 2px solid currentColor; outline-offset: -5px }
@media (max-height: 420px) {
    .temporary-exit { width: min(34rem, 100% - 1.75rem) }
    section { padding: .75rem; gap: .55rem }
    p { margin: .5rem 0 }
    .destination { padding: .5rem }
}
</style>
