<script setup lang="ts">
import { computed } from 'vue'
import { AlertTriangle, Clock3, History, LoaderCircle, MessageSquare, RotateCcw } from '@lucide/vue'
import { useTalosDecisionDrag } from './useTalosDecisionDrag'
import './talosDecisionSheet.css'
import TalosCrossChatNotice from './TalosCrossChatNotice.vue'
import { Button } from '@/components/ui/button'
import type {
    TalosToolAuthorizationRecoveryToolView,
} from '@/lib/tools/toolAuthorizationCheckpoint'

/**
 * ⛔⭐ Due schede in una, e la differenza NON è cosmetica.
 *
 * - Senza `error`: il turno si era interrotto a metà. Si può riprendere, e il
 *   pericolo è di RIFARE un'azione già fatta — da qui l'avviso sul duplicato.
 * - Con `error`: la richiesta è caduta. Non c'è niente da riprendere e niente
 *   che possa essere già successo: nessuno strumento è mai partito. Offrire
 *   «Riprova» qui sarebbe un pulsante che non può funzionare.
 */
const props = defineProps<{
    sessionTitle: string
    crossChatCount?: number
    tools: readonly TalosToolAuthorizationRecoveryToolView[]
    recoveryCount: number
    busy: boolean
    error?: string | null
}>()

const caduta = computed(() => typeof props.error === 'string' && props.error.length > 0)

const emit = defineEmits<{
    retry: []
    cancel: []
    later: []
}>()

const drag = useTalosDecisionDrag(() => emit('later'), () => !props.busy)
</script>

<template>
    <Teleport to="body">
        <section
            data-testid="talos-tool-recovery"
            role="dialog"
            aria-labelledby="talos-tool-recovery-title"
            aria-describedby="talos-tool-recovery-description"
            :aria-busy="busy"
            tabindex="-1"
            class="talos-decision talos-carta-in-basso pointer-events-auto fixed inset-x-3 bottom-[max(1rem,env(safe-area-inset-bottom))] z-[96] mx-auto flex max-h-[85dvh] w-auto max-w-[560px] flex-col"
            @keydown.esc.stop="!busy && emit('later')"
        >
            <div class="td-head shrink-0" :class="{ 'td-draggable': !busy }" v-on="drag">
                <History class="size-5 shrink-0" aria-hidden="true" />
                <h2 id="talos-tool-recovery-title" class="td-title">
                    {{ caduta
                        ? $t('chat.authorizationDroppedTitle')
                        : $t('chat.authorizationRecoveryTitle') }}
                </h2>
                <Button
                    type="button"
                    variant="ghost"
                    data-testid="talos-tool-recovery-later"
                    :aria-describedby="crossChatCount ? 'talos-cross-chat-consequence' : undefined"
                    :aria-label="$t('chat.authorizationLater')"
                    :disabled="busy"
                    class="td-later talos-pressable min-h-touch"
                    @click="emit('later')"
                >
                    <Clock3 class="size-4" aria-hidden="true" />
                    {{ $t('chat.decision.later') }}
                </Button>
            </div>

            <div
                data-testid="talos-tool-recovery-corpo"
                role="region"
                aria-labelledby="talos-tool-recovery-title"
                tabindex="0"
                class="td-body min-h-0 flex-1 overflow-y-auto overscroll-contain"
            >
                <TalosCrossChatNotice :count="crossChatCount ?? 0" />
                <p class="td-origin">
                    <MessageSquare class="size-3.5 shrink-0" aria-hidden="true" />
                    <span>{{ $t('chat.authorizationFromChatShort') }} «{{ sessionTitle }}»</span>
                </p>
                <p id="talos-tool-recovery-description" class="td-description">
                    {{ caduta
                        ? $t('chat.authorizationDroppedDescription')
                        : $t('chat.authorizationRecoveryDescription') }}
                </p>
                <p
                    v-if="!caduta"
                    id="talos-tool-recovery-warning"
                    data-testid="talos-tool-recovery-warning"
                    class="recovery-warning"
                >
                    <AlertTriangle class="mt-0.5 size-4 shrink-0" aria-hidden="true" />
                    <span>{{ $t('chat.authorizationRecoveryDuplicateWarning') }}</span>
                </p>
                <ul v-if="tools.length" class="mt-3 space-y-1.5">
                    <li
                        v-for="tool in tools"
                        :key="`${tool.tool}:${tool.actions.join(',')}`"
                        class="rounded-xl border border-[var(--talos-border)] bg-[var(--talos-panel-soft)] px-3 py-2 text-xs"
                    >
                        <p class="font-medium text-[var(--talos-text)]">
                            {{ $t(`agentTools.tools.${tool.tool}.title`) }}
                        </p>
                        <div class="mt-1 flex flex-wrap gap-1.5">
                            <span
                                v-for="action in tool.actions"
                                :key="action"
                                class="rounded-lg border border-[var(--talos-border)] px-2 py-0.5 text-[var(--talos-muted)]"
                            >{{ $t(`chat.toolAction.${action}`) }}</span>
                        </div>
                    </li>
                </ul>
                <p
                    v-else-if="caduta"
                    data-testid="talos-tool-recovery-unknown-tools"
                    class="td-description"
                >
                    {{ $t('chat.authorizationDroppedUnknownTools') }}
                </p>
                <p
                    v-if="caduta"
                    data-testid="talos-tool-recovery-reason"
                    class="mt-2 rounded-xl bg-[var(--talos-panel-soft)] px-3 py-2 font-mono text-xs leading-5 text-[var(--talos-muted)]"
                >
                    {{ $t('chat.authorizationDroppedReason', { code: error }) }}
                </p>
                <p class="mt-2 text-xs text-[var(--talos-muted)]">
                    {{ $t('chat.authorizationRecoveryCount', { count: recoveryCount }) }}
                </p>
            </div>

            <div class="td-foot shrink-0">
                <div class="td-actions">
                    <Button
                        type="button"
                        data-testid="talos-tool-recovery-cancel"
                        class="td-primary talos-pressable min-h-touch"
                        :disabled="busy"
                        @click="emit('cancel')"
                    >{{ caduta
                        ? $t('chat.authorizationDroppedClose')
                        : $t('chat.authorizationRecoveryCancel') }}</Button>
                    <Button
                        v-if="!caduta"
                        type="button"
                        data-testid="talos-tool-recovery-retry"
                        aria-describedby="talos-tool-recovery-warning"
                        class="td-caution talos-pressable min-h-touch"
                        :disabled="busy"
                        @click="emit('retry')"
                    >
                        <LoaderCircle v-if="busy" class="size-4 text-[var(--talos-accent)] animate-spin" aria-hidden="true" />
                        <RotateCcw v-else class="hidden size-4 min-[400px]:block" aria-hidden="true" />
                        {{ busy
                            ? $t('chat.authorizationRecoveryRetrying')
                            : $t('chat.authorizationRecoveryRetry') }}
                    </Button>
                </div>
            </div>
        </section>
    </Teleport>
</template>

<style scoped>
.recovery-warning {
    --warning: var(--talos-warning, var(--talos-accent));
    display: flex;
    align-items: flex-start;
    gap: .5rem;
    margin-top: .75rem;
    padding: .6rem .75rem;
    border-radius: .75rem;
    background: color-mix(in srgb, var(--warning) 10%, transparent);
    color: var(--talos-text);
    font-size: calc(.8125rem * var(--talos-ui-scale, 1));
    line-height: 1.45;
    overflow-wrap: anywhere;
}
.recovery-warning svg {
    color: color-mix(in srgb, var(--warning) 65%, var(--talos-text));
}
</style>
