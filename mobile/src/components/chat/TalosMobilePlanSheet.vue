<script setup lang="ts">
import { computed, ref } from 'vue'
import { ClipboardList, LockKeyhole, MessageSquare, Minus, ShieldAlert, Undo2, X } from '@lucide/vue'
import './talosDecisionSheet.css'
import { Button } from '@/components/ui/button'
import { useTalosI18n } from '@/i18n'
import type { TalosPlan, TalosPlanStep } from '@/lib/tools/plan'

/**
 * B6 — il piano, prima che parta.
 *
 * ## Cosa deve far vedere, e perché queste cose
 *
 * La ricerca sulle schede di approvazione (2026-08-07) dice che chi approva ha
 * bisogno di quattro cose: **l'azione esatta**, **su cosa**, **quanto è
 * reversibile** e **cosa succede se dice di no**. Le prime tre stanno qui in
 * chiaro; la quarta è la ragione per cui questa scheda esiste — dicendo di no
 * non si perde niente, perché **niente è ancora stato fatto**.
 *
 * ## Perché una scheda e non quattro
 *
 * Perché quattro conferme in fila producono il tocco automatico su «approva»:
 * misurato, e con un nome — affaticamento da conferme. Una scheda sola per
 * messaggio è il tetto che vale la pena promettere: **non ti si può chiedere
 * più di una volta per ogni messaggio che hai mandato.**
 *
 * ## I passi negati si vedono
 *
 * Un passo che il permesso nega resta nell'elenco, barrato e non selezionabile.
 * Nasconderlo darebbe l'impressione che il modello non l'avesse chiesto, e la
 * pagina dei permessi diventerebbe una cosa che agisce di nascosto.
 */

const { tTesto } = useTalosI18n()

const props = defineProps<{
    plan: TalosPlan
    sessionTitle: string
}>()

const emit = defineEmits<{
    /** Approva i passi rimasti. */
    approve: [stepIds: readonly string[]]
    /** Rifiuta tutto. Niente è stato fatto, quindi non c'è niente da annullare. */
    cancel: []
    /** App.vue tratta anche la chiusura del piano come annullamento. */
    later: []
}>()

/** I passi che l'utente ha tolto in questa scheda, prima di approvare. */
const tolti = ref(new Set<string>())

function togli(step: TalosPlanStep): void {
    if (step.state === 'denied') return
    const prossimo = new Set(tolti.value)
    if (prossimo.has(step.id)) prossimo.delete(step.id)
    else prossimo.add(step.id)
    tolti.value = prossimo
}

const attivi = computed(() => props.plan.steps.filter(
    (step) => step.state !== 'denied' && !tolti.value.has(step.id),
))

/**
 * Il rischio di ciò che resta, non del piano proposto.
 *
 * Se togli il passo pericoloso, il numero deve scendere sotto i tuoi occhi:
 * un rischio che non si muove è un numero che nessuno crederà una seconda volta.
 */
const rischio = computed(() => {
    const scala = ['R0', 'R1', 'R2', 'R3', 'R4']
    return attivi.value.reduce(
        (massimo, step) => (scala.indexOf(step.risk) > scala.indexOf(massimo) ? step.risk : massimo),
        'R0' as TalosPlanStep['risk'],
    )
})

const irreversibili = computed(
    () => attivi.value.filter((step) => step.reversibility === 'irreversible').length,
)

function argomenti(step: TalosPlanStep): string {
    try {
        const testo = JSON.stringify(step.input)
        if (!testo || testo === '{}') return ''
        return testo.length > 160 ? testo.slice(0, 160) + '…' : testo
    } catch {
        return ''
    }
}
// L'anteprima appartiene al piano, non alla selezione dei passi.
const anteprime = computed(() => props.plan.steps.map(argomenti))
</script>

<template>
    <Teleport to="body">
        <section
            data-testid="talos-plan-sheet"
            role="dialog"
            aria-labelledby="talos-plan-title"
            aria-describedby="talos-plan-description talos-plan-selection"
            tabindex="-1"
            class="td-plan talos-decision talos-carta-in-basso pointer-events-auto fixed inset-x-3 bottom-[max(1rem,env(safe-area-inset-bottom))] z-[95] mx-auto flex max-h-[85dvh] w-auto max-w-[560px] flex-col"
            @keydown.esc.stop="emit('later')"
        >
            <div class="td-head shrink-0">
                <ClipboardList class="size-5 shrink-0" aria-hidden="true" />
                <h2 id="talos-plan-title" class="td-title">{{ $t('chat.decision.planTitle') }}</h2>
                <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    data-testid="talos-plan-later"
                    aria-describedby="talos-plan-consequence"
                    :aria-label="$t('chat.decision.closePlan')"
                    class="td-close talos-pressable min-h-touch min-w-touch"
                    @click="emit('later')"
                >
                    <X class="size-4" aria-hidden="true" />
                </Button>
            </div>

            <div
                data-testid="talos-plan-corpo"
                tabindex="0"
                role="region"
                aria-labelledby="talos-plan-title"
                class="td-body min-h-0 flex-1 overflow-y-auto overscroll-contain"
            >
                <p class="td-origin">
                    <MessageSquare class="size-4 shrink-0" aria-hidden="true" />
                    <span>{{ $t('chat.authorizationFromChatShort') }} «{{ sessionTitle }}»</span>
                </p>
                <p id="talos-plan-description" class="td-description">{{ $t('chat.plan.nothingDoneYet') }}</p>
                <p id="talos-plan-consequence" class="mt-2 text-sm leading-snug text-[var(--talos-text)]">
                    {{ $t('chat.plan.closeEffect') }}
                </p>
                <ol class="mt-2" data-testid="talos-plan-steps">
                    <li
                        v-for="(step, indice) in plan.steps"
                        :key="step.id"
                        :data-plan-step="step.id"
                        class="plan-row"
                    >
                        <span class="plan-index" aria-hidden="true">{{ String(indice + 1).padStart(2, '0') }}</span>
                        <div class="min-w-0 flex-1">
                            <p
                                class="text-sm font-semibold"
                                :class="{ 'line-through': step.state === 'denied' || tolti.has(step.id) }"
                            >{{ step.title }}</p>
                            <p v-if="anteprime[indice]" class="plan-detail">{{ anteprime[indice] }}</p>
                            <p v-if="step.state === 'denied'" class="plan-detail">{{ $t('chat.plan.deniedByPolicy') }}</p>
                            <p
                                v-else-if="step.reversibility === 'irreversible' && !tolti.has(step.id)"
                                class="plan-detail plan-warning"
                            >{{ $t('chat.plan.irreversible') }}</p>
                        </div>
                        <LockKeyhole v-if="step.state === 'denied'" class="size-4 mx-4 shrink-0" aria-hidden="true" />
                        <Button
                            v-else
                            type="button"
                            variant="ghost"
                            size="icon"
                            :data-testid="`talos-plan-toggle-${step.id}`"
                            :aria-label="tolti.has(step.id)
                                ? tTesto('chat.plan.putBack', { step: step.title })
                                : tTesto('chat.plan.remove', { step: step.title })"
                            class="plan-toggle talos-pressable min-h-touch min-w-touch shrink-0 rounded-full"
                            @click="togli(step)"
                        >
                            <Undo2 v-if="tolti.has(step.id)" class="size-4" aria-hidden="true" />
                            <Minus v-else class="size-4" aria-hidden="true" />
                        </Button>
                    </li>
                </ol>
                <p
                    v-if="irreversibili > 0"
                    id="talos-plan-warning"
                    data-testid="talos-plan-irreversible-warning"
                    class="plan-warning mt-2 flex items-start gap-1.5 text-xs"
                >
                    <ShieldAlert class="size-4 shrink-0" aria-hidden="true" />
                    {{ $t('chat.plan.irreversibleCount', { count: irreversibili }) }}
                </p>
            </div>

            <div class="td-foot shrink-0">
                <p id="talos-plan-selection" class="td-scope" role="status" aria-atomic="true">
                    <ShieldAlert v-if="irreversibili" class="plan-warning size-4 shrink-0" aria-hidden="true" />
                    <ClipboardList v-else class="size-4 shrink-0" aria-hidden="true" />
                    <span v-if="attivi.length">
                        <strong class="block">{{ $t('chat.decision.selectedSteps', { count: attivi.length }) }}</strong>
                        {{ $t(`chat.plan.risk.${rischio}`) }}
                    </span>
                    <span v-else>{{ $t('chat.decision.noSteps') }}</span>
                </p>
                <div class="td-actions">
                    <Button
                        type="button"
                        variant="ghost"
                        data-testid="talos-plan-cancel"
                        class="talos-pressable min-h-touch"
                        @click="emit('cancel')"
                    >{{ $t('chat.plan.cancel') }}</Button>
                    <Button
                        type="button"
                        data-testid="talos-plan-approve"
                        :disabled="attivi.length === 0"
                        :aria-describedby="irreversibili ? 'talos-plan-warning' : undefined"
                        class="td-primary talos-pressable min-h-touch"
                        @click="emit('approve', attivi.map((step) => step.id))"
                    >{{ $t('chat.plan.approve', { count: attivi.length }) }}</Button>
                </div>
            </div>
        </section>
    </Teleport>
</template>

<style scoped>
/* Lascia raggiungibili sia il richiamo sia la chiusura del piano. */
:global(body:has(.talos-plan-review) .td-plan) {
    max-height: min(85dvh, calc(100dvh - max(1rem, env(safe-area-inset-top)) - max(1rem, env(safe-area-inset-bottom)) - var(--talos-touch-target) - .5rem));
}
.plan-row {
    display: flex;
    align-items: center;
    gap: 0.5625rem;
    padding-block: 0.5rem;
    overflow-wrap: anywhere;
}
.plan-row + .plan-row {
    border-top: 1px solid var(--talos-border);
}
.plan-index, .plan-detail, .plan-row .line-through {
    color: color-mix(in srgb, var(--talos-text) 28%, var(--talos-muted));
}
.plan-index {
    font: calc(0.75rem * var(--talos-ui-scale, 1)) var(--talos-font-mono, monospace);
    font-variant-numeric: tabular-nums;
}
.plan-detail {
    font-size: calc(0.8125rem * var(--talos-ui-scale, 1));
    line-height: 1.36;
    margin-top: 0.18rem;
}
.plan-warning {
    color: color-mix(in srgb, var(--talos-warning, var(--talos-accent)) 45%, var(--talos-text));
}
.plan-toggle {
    background-image: radial-gradient(circle closest-side, color-mix(in srgb, currentColor 8%, transparent) 70%, transparent 73%);
}
</style>
