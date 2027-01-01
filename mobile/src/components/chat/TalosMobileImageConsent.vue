<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { ArrowLeft, ChevronRight, Images, ImageUp, ShieldCheck, X } from '@lucide/vue'
import TalosMobileConfirmDialog from '@/components/shell/TalosMobileConfirmDialog.vue'
import { Button } from '@/components/ui/button'
import { useTalosI18n } from '@/i18n'
import './talosDecisionSheet.css'

const props = defineProps<{ count: number; provider: string; remote?: boolean }>()
const emit = defineEmits<{ answer: [decision: 'deny' | 'once' | 'allow'] }>()
const { t, tTesto } = useTalosI18n()
const confirming = ref(false)
const header = ref<HTMLElement | null>(null)
const footer = ref<HTMLElement | null>(null)
const title = computed(() => confirming.value
    ? t('chat.decision.imageAlwaysTitle')
    : tTesto(props.count > 1 ? 'chat.decision.imageAskMany' : 'chat.decision.imageAskOne',
        { count: props.count, provider: props.provider }))

// Il gesto Indietro, Esc e il velo passano tutti da close. La prima chiusura
// della conferma permanente annulla solo il passaggio, senza salvare nulla.
function close(): void {
    if (confirming.value) confirming.value = false
    else emit('answer', 'deny')
}

// Il primo controllo è anche il limite iniziale di Maiusc+Tab nella shell.
onMounted(() => header.value?.querySelector('button')?.focus({ preventScroll: true }))
watch(() => [props.provider, props.count, props.remote], () => { confirming.value = false })
watch(confirming, (active) => {
    footer.value?.querySelector<HTMLButtonElement>(active ? '.td-actions button' : '.td-always')?.focus()
}, { flush: 'post' })
</script>

<template>
    <TalosMobileConfirmDialog
        :title="title"
        :description="t(confirming ? 'chat.decision.imageAlwaysInfo' : 'chat.decision.imageInfo')"
        @close="close"
    >
        <div class="td-image" data-testid="talos-image-consent">
            <div ref="header" class="td-image-header">
                <ImageUp class="size-5" aria-hidden="true" />
                <span>{{ t('chat.decision.imageLabel') }}</span>
                <Button
                    type="button" variant="ghost" class="td-close min-h-touch min-w-touch"
                    data-testid="talos-image-consent-close"
                    :aria-label="t(confirming ? 'chat.decision.back' : 'chat.decision.closeDenied')"
                    @click="close"
                >
                    <X class="size-5" aria-hidden="true" />
                </Button>
            </div>
            <div class="td-image-route">
                <Images class="size-6 shrink-0" aria-hidden="true" />
                <div class="min-w-0">
                    <strong>{{ count > 1 ? t('chat.decision.imageMany', { count }) : t('chat.decision.imageOne') }} → <bdi>{{ provider }}</bdi></strong>
                    <p>{{ t(remote ? 'chat.decision.imageRemote' : 'chat.decision.imageLocal', { count }) }}</p>
                </div>
            </div>
        </div>

        <template #footer>
            <div ref="footer" class="td-image-footer">
                <div v-if="confirming" class="td-actions">
                    <Button type="button" variant="ghost" data-testid="talos-image-consent-back" @click="close">
                        <ArrowLeft aria-hidden="true" /> {{ t('chat.decision.back') }}
                    </Button>
                    <Button type="button" class="td-primary" data-testid="talos-image-consent-confirm-always" @click="emit('answer', 'allow')">
                        {{ t('chat.authorizationAlways') }}
                    </Button>
                </div>
                <template v-else>
                    <p class="td-scope">
                        <ShieldCheck class="size-4 shrink-0" aria-hidden="true" />
                        {{ t('chat.decision.imageDraft') }}
                    </p>
                    <div class="td-actions td-image-choice">
                        <Button type="button" variant="ghost" data-testid="talos-image-consent-no" @click="emit('answer', 'deny')">
                            {{ t('chat.imageConsentNever') }}
                        </Button>
                        <Button type="button" class="td-primary" data-testid="talos-image-consent-once" @click="emit('answer', 'once')">
                            {{ t('chat.imageConsentOnce') }}
                        </Button>
                    </div>
                    <Button
                        type="button" variant="ghost"
                        class="td-always" data-testid="talos-image-consent-always"
                        @click="confirming = true"
                    >
                        {{ t('chat.authorizationAlways') }} <ChevronRight class="size-4" aria-hidden="true" />
                    </Button>
                </template>
            </div>
        </template>
    </TalosMobileConfirmDialog>
</template>

<style scoped>
/* Lo stesso dialogo è usato altrove. Le regole valgono solo per la domanda
   sulle immagini, anche durante l'animazione di uscita che rimuove i test id. */
:global(.fixed:has(.td-image)) {
    z-index: 110;
    padding-inline: max(.875rem, env(safe-area-inset-left), env(safe-area-inset-right));
}
:global(.fixed > div:has(.td-image)) {
    padding: 3.5rem 1rem 0;
    border-radius: 1.5rem;
}
:global(.fixed > div:has(.td-image) > h2) {
    font-size: calc(1.34rem * var(--talos-ui-scale, 1));
    line-height: 1.22;
    letter-spacing: -.025em;
}
:global(.fixed > div:has(.td-image) > div:has(.td-image-footer)) {
    margin-inline: -1rem;
    padding: .75rem .875rem .5rem;
    border-top: 1px solid var(--talos-border);
    background-color: var(--talos-window-bg, var(--talos-background));
}
.td-image-header {
    display: flex;
    align-items: center;
    gap: .5rem;
    color: color-mix(in srgb, var(--talos-accent) 32%, var(--talos-text));
    font-size: calc(.83rem * var(--talos-ui-scale, 1));
    font-weight: 600;
}
@supports selector(:has(*)) {
    .td-image-header {
        position: absolute;
        inset: .25rem .5rem auto 1rem;
    }
}
.td-image-header .td-close { margin-left: auto; color: var(--talos-text); }
.td-image-route {
    display: flex;
    align-items: center;
    gap: .75rem;
    padding: .8rem;
    font-size: calc(.875rem * var(--talos-ui-scale, 1));
    overflow-wrap: anywhere;
    border-radius: 1rem;
    border: 1px solid var(--talos-border);
    background-color: var(--talos-panel-soft);
}
.td-image-route p {
    margin-top: .125rem;
    font-size: calc(.8rem * var(--talos-ui-scale, 1));
    color: color-mix(in srgb, var(--talos-muted) 70%, var(--talos-text));
}
.td-image-footer { width: 100%; min-width: 0; }
.td-image-header .td-close:focus-visible {
    box-shadow: none;
    outline: 2px solid currentColor;
    outline-offset: -5px;
}
@media (max-width: 360px) {
    .td-image-footer .td-image-choice {
        grid-template-columns: minmax(3.2rem, .65fr) minmax(0, 1.35fr);
    }
}
@media (min-height: 31rem) {
    :global(.fixed > div:has(.td-image) > div:has(.td-image-footer)) {
        position: sticky;
        bottom: 0;
    }
}
@media (min-width: 501px) and (max-height: 480px) {
    :global(.fixed > div:has(.td-image)) {
        max-width: 44rem;
        display: grid;
        grid-template-columns: minmax(0, 1.14fr) minmax(210px, 1fr);
        grid-template-rows: auto auto 1fr;
        column-gap: .875rem;
        padding: 3.25rem .75rem .75rem;
    }
    :global(.fixed > div:has(.td-image) > h2) { font-size: calc(1.1rem * var(--talos-ui-scale, 1)); }
    :global(.fixed > div:has(.td-image) > div:has(.td-image-footer)) {
        grid-column: 2;
        grid-row: 1 / 4;
        position: sticky;
        top: 0;
        align-self: start;
        margin: -2.9rem 0 0;
        border-left: 1px solid var(--talos-border);
        border-top: 0;
        padding: .3rem 0 0 .75rem;
    }
    .td-image-header { right: 48%; left: .75rem; }
    .td-image-footer .td-scope { margin-bottom: .25rem; font-size: calc(.76rem * var(--talos-ui-scale, 1)); }
    .td-image-footer .td-always { margin-top: 0; padding-block: .3rem; }
    .td-image-footer .td-actions button { padding: .35rem; font-size: calc(.82rem * var(--talos-ui-scale, 1)); }
}
</style>
