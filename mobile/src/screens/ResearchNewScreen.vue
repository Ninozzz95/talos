<script setup lang="ts">
/**
 * Starting a research: the question, who writes it, who checks it, how deep,
 * and the plan you are allowed to change before anything is spent.
 *
 * This used to sit at the top of the station, so arriving at Deep Research
 * meant meeting a form before you had said you wanted one. Owner 2026-08-03:
 * the station reads like the chat list, and this is what the button on it
 * opens. Same controls, same rules, one decision per screen instead of all of
 * them at once.
 *
 * The competitor research (2026-08-03) puts a reviewable plan at L1 — ChatGPT
 * proposes one and Gemini offers "Edit plan" — and warns against making it look
 * like a technical form. So the question leads, and everything else is a
 * consequence of it.
 */
import { computed, nextTick, onMounted, ref, shallowRef, useId } from 'vue'
import TalosMobilePageHeader from '@/components/talos/ui/TalosMobilePageHeader.vue'
import { useRouter } from 'vue-router'
import { Info, ListChecks, Pencil, Play, Plus, RefreshCw, ShieldCheck, Trash2 } from '@lucide/vue'
import { useTalosI18n } from '@/i18n'
import { Button } from '@/components/ui/button'
import TalosMobileScreen from '@/components/shell/TalosMobileScreen.vue'
import TalosThemedSelect, { type TalosThemedSelectItem } from '@/components/talos/ui/TalosThemedSelect.vue'
import { useChatController } from '@/stores/chatController'
import { useSettingsStore } from '@/stores/settings'
import { talosModelPriceIn } from '@/lib/chat/runCost'
import { talosResearchFailureText } from '@/lib/research/researchReason'
import type { TalosPriceList } from '@/services/openRouterPriceList'
import type { TalosResearchBranch, TalosResearchDepth } from '@/lib/research/researchRun'
import {
    TALOS_RESEARCH_DEPTHS,
    talosResearchPlanCost,
    talosResearchPlanFor,
    talosResearchPlanReworded,
    talosResearchPlanTotals,
    talosResearchPlanWith,
    talosResearchPlanWithout,
    talosResearchSynthesisLoad,
} from '@/lib/research/researchPlan'

const controller = useChatController()
const settings = useSettingsStore()
const router = useRouter()
const { t, locale } = useTalosI18n()

/**
 * R7 — the two models, picked by the person paying for them.
 *
 * One writes the report, one checks its citations, and they want opposite
 * things: the writer wants capability, the checker wants to be cheap enough to
 * run once per claim and independent of the writer. Both default to null, which
 * is a real answer and not an empty field: the writer follows the composer, and
 * the checker is picked automatically with the device first.
 */
const everyModel = computed(() => Object.values(controller.catalogs)
    .flatMap((catalog) => catalog.models.map((model) => ({
        value: `${model.provider}:${model.id}`,
        provider: model.provider,
        label: model.displayName || model.id,
    }))))

const authorValue = computed(() => settings.state.research_models.author)
const judgeValue = computed(() => settings.state.research_models.judge)

/**
 * The writer cannot be offered as its own checker. A model reviewing its own
 * work is up to 50% more likely to pass a criterion it failed, so the run
 * refuses it — and an option that will be refused should never be on screen.
 */
const judgeChoices = computed(() => everyModel.value.filter((entry) => entry.value !== authorValue.value))

function labelled(entry: { value: string; label: string; provider: string }): TalosThemedSelectItem {
    return { value: entry.value, label: `${entry.provider} · ${entry.label}` }
}
const authorItems = computed<TalosThemedSelectItem[]>(() => everyModel.value.map(labelled))
const judgeItems = computed<TalosThemedSelectItem[]>(() => judgeChoices.value.map(labelled))

/** Same house, weaker guarantee — said, not blocked. */
/**
 * L'autore gira sul dispositivo.
 *
 * Cambia due cose visibili, e vanno dette PRIMA di avviare: il piano si stringe
 * (vedi `talosResearchPlanFor`) e la scrittura richiede minuti invece di
 * secondi. Owner 2026-08-04, sull'avviso: dev'essere da prodotto — quindi dice
 * cosa si guadagna, quanto costa in numeri veri, e cosa fare.
 */
const localAuthor = computed(() => {
    const author = everyModel.value.find((entry) => entry.value === authorValue.value)
    return author?.provider === 'local'
})

/** I token che l'autore dovra' leggere in una volta, dal piano vero. */
const authorLoad = computed(() => talosResearchSynthesisLoad(plan.value))

/** Quante fonti apre davvero una profondita', con l'autore che c'e' adesso. */
function sourcesFor(profile: { depth: TalosResearchDepth, sources: number }): number {
    if (!localAuthor.value) return profile.sources
    return talosResearchPlanFor('x', profile.depth, true)
        .reduce((sum, branch) => sum + branch.estimate.pages, 0)
}

const sameHouse = computed(() => {
    const author = everyModel.value.find((entry) => entry.value === authorValue.value)
    const judge = everyModel.value.find((entry) => entry.value === judgeValue.value)
    return !!author && !!judge && author.provider === judge.provider
})

async function chooseAuthor(value: string): Promise<void> {
    await settings.setResearchModels({ author: value === '' ? null : value })
    if (value !== '' && settings.state.research_models.judge === value) {
        await settings.setResearchModels({ judge: null })
        announcement.value = t('research.planJudgeReset')
    }
}

function chooseJudge(value: string): Promise<void> {
    return settings.setResearchModels({ judge: value === '' ? null : value })
}

const question = ref('')
const depth = ref<TalosResearchDepth>('quick')
const plan = ref<readonly TalosResearchBranch[]>([])
const addition = ref('')
const busy = ref(false)
const error = ref<string | null>(null)

const fieldPrefix = useId()
const questionField = ref<HTMLTextAreaElement | null>(null)
const outlineHeading = ref<HTMLElement | null>(null)
const outline = ref<HTMLElement | null>(null)
const additionField = ref<HTMLInputElement | null>(null)
const missingQuestion = ref(false)
const announcement = ref('')

// Describe the displayed plan without changing how it is produced or submitted.
const planQuestion = ref('')
const plannedLocally = ref(false)
const planWarning = computed(() => {
    if (question.value.trim() !== planQuestion.value) return t('research.planChangedQuestion')
    if (localAuthor.value !== plannedLocally.value) return t('research.planChangedAuthor')
    return ''
})

const totals = computed(() => talosResearchPlanTotals(plan.value))
/** Who writes the report: the model chosen for it, or the composer's when none was (`ricercaRapporto.ts`). */
const writer = computed(() => {
    const chosen = authorValue.value
    if (chosen) {
        // At the FIRST colon: a model id may carry its own («casa/modello:free»).
        const cut = chosen.indexOf(':')
        return { provider: chosen.slice(0, cut), model: chosen.slice(cut + 1) }
    }
    const provider = controller.selectedProfile.value?.provider
    const model = controller.selectedProviderModel.value?.id
    return provider && model ? { provider, model } : null
})

/**
 * The price list the chat already keeps for its run details — read, never
 * downloaded: a plan must not make a network request of its own. No list, or a
 * model that is not in it, means WE do not know the price; it says nothing
 * about what the provider publishes. (CODA 128, Pad 2026-12-28)
 */
const priceList = shallowRef<TalosPriceList | null>(null)
onMounted(async () => {
    try {
        const { talosDefaultPriceListPorts, talosSavedOpenRouterPriceList } = await import('@/services/openRouterPriceList')
        priceList.value = await talosSavedOpenRouterPriceList((await talosDefaultPriceListPorts()).storage)
    } catch {
        priceList.value = null
    }
})

const costText = computed(() => {
    if (writer.value?.provider === 'local') return t('research.costLocal')
    const list = priceList.value
    const price = list && writer.value
        ? talosModelPriceIn(list.prices, writer.value.provider, writer.value.model)
        : null
    const cost = talosResearchPlanCost(totals.value, price && {
        currency: 'USD',
        promptPerMillion: price.prompt * 1_000_000,
        completionPerMillion: price.completion * 1_000_000,
    })
    if (!list || !cost.known) return t('research.costUnknown')
    return t('research.costKnown', {
        // Three significant digits: a quick plan often costs a fraction of a cent.
        amount: new Intl.NumberFormat(locale.value, { style: 'currency', currency: cost.currency, maximumSignificantDigits: 3 }).format(cost.amount),
        date: new Intl.DateTimeFormat(locale.value, { day: 'numeric', month: 'short' }).format(new Date(`${list.date}T12:00:00Z`)),
    })
})

function propose(): void {
    if (question.value.trim().length === 0) return
    plan.value = talosResearchPlanFor(question.value, depth.value, localAuthor.value)
    planQuestion.value = question.value.trim()
    plannedLocally.value = localAuthor.value
}

async function preparePlan(): Promise<void> {
    missingQuestion.value = !question.value.trim()
    if (missingQuestion.value) {
        questionField.value?.focus()
        return
    }
    propose()
    await nextTick()
    outlineHeading.value?.focus()
    outlineHeading.value?.scrollIntoView?.({ block: 'start' })
}

function chooseDepth(next: TalosResearchDepth): void {
    depth.value = next
    if (plan.value.length > 0 && question.value.trim()) {
        propose()
        announcement.value = t('research.planDepthUpdated', { depth: t(`research.depth.${depth.value}`) })
    }
}

function dropBranch(branchId: string): void {
    plan.value = talosResearchPlanWithout(plan.value, branchId)
}

async function dropAndFocus(branchId: string, index: number): Promise<void> {
    dropBranch(branchId)
    await nextTick()
    if (!outline.value) {
        questionField.value?.focus()
        return
    }
    const fields = outline.value.querySelectorAll('textarea')
    fields[Math.min(index, fields.length - 1)]?.focus()
}

function addBranch(): void {
    if (addition.value.trim().length === 0) return
    plan.value = talosResearchPlanWith(plan.value, addition.value, depth.value)
    addition.value = ''
    additionField.value?.focus()
}

function reword(branchId: string, text: string): void {
    plan.value = talosResearchPlanReworded(plan.value, branchId, text.replace(/\s*[\r\n]+\s*/g, ' '))
}

/** Enter confirms the line, as in the one-line field it replaces; while an input method is composing, Enter is its own. */
function confirmBranch(event: KeyboardEvent): void {
    if (event.isComposing) return
    event.preventDefault()
    ;(event.target as HTMLTextAreaElement).blur()
}

/**
 * Starts, then goes STRAIGHT to the research's own page.
 *
 * Not back to the list: you have just asked a question and the answer is being
 * made, so the place to be is the thing being made. The run keeps going whether
 * or not you stay — that is what the registry is for.
 */
async function start(): Promise<void> {
    // The button is only rendered once there is a plan, but a second tap while
    // the first is in flight would start the same research twice.
    if (plan.value.length === 0 || busy.value) return
    busy.value = true
    try {
        const { id } = await controller.research.start({
            question: question.value.trim(),
            depth: depth.value,
            // The plan that RUNS is the one approved here, edits included.
            branches: plan.value,
        })
        await router.replace({ name: 'research-report', params: { id } })
    } catch (failure) {
        error.value = talosResearchFailureText(failure, t)
    } finally {
        busy.value = false
    }
}
</script>

<template>
    <TalosMobileScreen :title="t('research.newTitle')" data-testid="talos-research-new-screen" class="[&>div]:pb-0 [&>div]:scroll-pb-24">
        <TalosMobilePageHeader
            class="mx-auto w-full max-w-[1008px] py-4"
            :title="t('research.newTitle')"
        />
        <div class="research-setup" :class="{ 'has-plan': plan.length > 0 }">
            <div class="setup-fields">
                <label class="setup-question">
                    <span class="mb-3 block text-xl font-semibold leading-tight tracking-tight">{{ t('research.planQuestion') }}</span>
                    <textarea
                        ref="questionField"
                        v-model="question"
                        rows="3"
                        data-testid="talos-research-question"
                        :aria-invalid="missingQuestion && !question.trim()"
                        :placeholder="t('research.planExample')"
                        @input="missingQuestion = false"
                    />
                    <span v-if="missingQuestion && !question.trim()" role="alert" class="mt-2 block text-sm text-[var(--talos-danger)]">
                        {{ t('research.planMissingQuestion') }}
                    </span>
                </label>

                <fieldset class="min-w-0">
                    <legend class="mb-2 w-full">
                        <span class="flex flex-wrap items-baseline justify-between gap-1">
                            <span class="text-base font-semibold">{{ t('research.depthLabel') }}</span>
                            <span class="text-xs text-[var(--talos-muted)]">{{ t('research.initialEstimates') }}</span>
                        </span>
                    </legend>
                    <label
                        v-for="profile in Object.values(TALOS_RESEARCH_DEPTHS)"
                        :key="profile.depth"
                        class="depth-choice"
                        :class="{ chosen: depth === profile.depth }"
                    >
                        <input
                            type="radio"
                            name="research-depth"
                            :data-testid="`talos-research-depth-${profile.depth}`"
                            :value="profile.depth"
                            :checked="depth === profile.depth"
                            @click="chooseDepth(profile.depth)"
                        >
                        <span>{{ t(`research.depth.${profile.depth}`) }}</span>
                        <small class="text-xs tabular-nums text-[var(--talos-muted)]">
                            {{ t('research.depthChip', { sources: sourcesFor(profile), minutes: profile.minutes }) }}
                        </small>
                    </label>
                    <p v-if="plan.length" class="mt-2 text-sm leading-normal text-[var(--talos-muted)]">
                        {{ t('research.depthReplacesPlan') }}
                    </p>
                </fieldset>

                <section data-testid="talos-research-models" class="setup-models">
                    <h2 class="text-base font-semibold">{{ t('research.planModels') }}</h2>
                    <div class="model-choice">
                        <Pencil class="size-5 text-[var(--talos-accent)]" aria-hidden="true" />
                        <div class="min-w-0">
                            <span class="block text-sm text-[var(--talos-muted)]">{{ t('research.authorLabel') }}</span>
                            <TalosThemedSelect
                                data-testid="talos-research-author"
                                :model-value="authorValue ?? ''"
                                :items="authorItems"
                                :none-label="t('research.planAuthorDefault')"
                                :aria-label="t('research.authorLabel')"
                                @update:model-value="chooseAuthor"
                            />
                        </div>
                    </div>
                    <div class="model-choice">
                        <ShieldCheck class="size-5 text-[var(--talos-accent)]" aria-hidden="true" />
                        <div class="min-w-0">
                            <span class="block text-sm text-[var(--talos-muted)]">{{ t('research.judgeLabel') }}</span>
                            <TalosThemedSelect
                                data-testid="talos-research-judge-choice"
                                :model-value="judgeValue ?? ''"
                                :items="judgeItems"
                                :none-label="t('research.planJudgeDefault')"
                                :aria-label="t('research.judgeLabel')"
                                @update:model-value="chooseJudge"
                            />
                        </div>
                    </div>
                    <p class="text-sm leading-normal text-[var(--talos-muted)]">{{ t('research.planModelsHelp') }}</p>
                    <p v-if="localAuthor" data-testid="talos-research-local-author" class="mt-3 rounded-xl bg-[var(--talos-accent-soft)] p-3 text-sm leading-normal">
                        <strong class="mb-1 block">{{ t('research.planLocalTitle') }}</strong>
                        {{ plan.length
                            ? t('research.planLocalEstimate', { tokens: authorLoad.toLocaleString() })
                            : t('research.planLocalInitial', { pages: sourcesFor(TALOS_RESEARCH_DEPTHS[depth]) }) }}
                    </p>
                    <p v-if="sameHouse" role="status" data-testid="talos-research-same-house" class="setup-note">
                        {{ t('research.sameHouse') }}
                    </p>
                </section>
            </div>

            <section v-if="plan.length" ref="outline" data-testid="talos-research-plan" class="plan-outline">
                <h2 ref="outlineHeading" tabindex="-1" class="text-xl font-semibold tracking-tight outline-none">
                    {{ t('research.planHeading') }}
                </h2>
                <p class="font-medium leading-snug min-[740px]:hidden">{{ planQuestion }}</p>
                <p v-if="planWarning" role="status" data-testid="talos-research-plan-warning" class="setup-note">
                    {{ planWarning }}
                </p>
                <p v-else class="text-sm text-[var(--talos-muted)]">{{ t('research.planReview') }}</p>

                <div v-for="(branch, index) in plan" :key="branch.id" class="plan-line">
                    <label class="text-xs font-semibold text-[var(--talos-muted)]" :for="`${fieldPrefix}-${index}`">
                        {{ t('research.planLine', { number: index + 1 }) }} · {{ t('research.planPages', { count: branch.estimate.pages }) }}
                    </label>
                    <textarea
                        :id="`${fieldPrefix}-${index}`"
                        :value="branch.question"
                        rows="1"
                        enterkeyhint="done"
                        class="field-sizing-content"
                        @keydown.enter="confirmBranch"
                        @change="reword(branch.id, ($event.target as HTMLTextAreaElement).value)"
                    />
                    <Button
                        variant="ghost"
                        class="size-12 p-0 text-[var(--talos-muted)]"
                        :aria-label="`${t('research.removeBranch')} ${index + 1}`"
                        @click="dropAndFocus(branch.id, index)"
                    >
                        <Trash2 class="size-5" aria-hidden="true" />
                    </Button>
                </div>

                <div class="plan-line">
                    <input
                        ref="additionField"
                        v-model="addition"
                        type="text"
                        data-testid="talos-research-add"
                        :placeholder="t('research.planAdd')"
                        :aria-label="t('research.addBranch')"
                        @keyup.enter="addBranch()"
                    >
                    <Button variant="ghost" class="size-12 rounded-xl bg-[var(--talos-accent-soft)] p-0 text-[var(--talos-accent)]" :aria-label="t('research.addBranch')" @click="addBranch()">
                        <Plus class="size-5" aria-hidden="true" />
                    </Button>
                </div>

                <div role="status" class="space-y-2 border-t border-[var(--talos-border)] pt-3">
                    <h3 class="text-base font-semibold">{{ t('research.planEstimate') }}</h3>
                    <p data-testid="talos-research-totals" class="text-sm leading-normal tabular-nums">
                        {{ t('research.totals', {
                            branches: totals.branches,
                            searches: totals.searches,
                            pages: totals.pages,
                            minutes: totals.minutes,
                            tokens: totals.tokens,
                        }) }}
                    </p>
                    <p data-testid="talos-research-cost" class="flex items-start gap-2 text-sm leading-normal text-[var(--talos-muted)]">
                        <Info class="mt-0.5 size-4 shrink-0" aria-hidden="true" />
                        <span>{{ costText }}</span>
                    </p>
                </div>
                <Button data-testid="talos-research-propose" variant="outline" class="h-auto min-h-12 w-full rounded-xl whitespace-normal" @click="preparePlan">
                    <RefreshCw class="size-5" aria-hidden="true" />
                    {{ t('research.proposeAgain') }}
                </Button>
            </section>
            <p class="sr-only" role="status">{{ announcement }}</p>
        </div>

        <footer class="plan-footer">
            <p v-if="error" role="alert" data-testid="talos-research-new-error" class="max-h-[22dvh] flex-1 overflow-y-auto rounded-xl bg-[var(--talos-danger-soft)] p-3 text-sm wrap-anywhere text-[var(--talos-danger)]">
                {{ error }}
            </p>
            <Button v-if="plan.length" data-testid="talos-research-start" :disabled="busy" class="plan-action" @click="start()">
                <Play class="size-5" aria-hidden="true" />
                {{ busy ? t('research.starting') : t('research.planStart') }}
            </Button>
            <Button v-else data-testid="talos-research-propose" class="plan-action" @click="preparePlan">
                <ListChecks class="size-5" aria-hidden="true" />
                {{ t('research.propose') }}
            </Button>
        </footer>
    </TalosMobileScreen>
</template>

<style scoped>
.research-setup, .setup-fields, .plan-outline {
    display: flex;
    min-width: 0;
    flex-direction: column;
    gap: 18px;
}
.research-setup {
    max-width: 680px;
    margin-inline: auto;
    border-radius: 22px;
    border: 1px solid var(--talos-border);
    background: var(--talos-panel);
    padding: clamp(14px, 4vw, 18px);
    overflow-wrap: anywhere;
}
.research-setup :is(textarea, input[type="text"]) {
    width: 100%;
    min-width: 0;
    min-height: 48px;
    padding: 11px 12px;
    display: block;
    font-size: var(--text-base);
    line-height: 1.4;
    border: 1px solid var(--talos-border);
    background: var(--talos-background);
    border-radius: 12px;
    resize: none;
    caret-color: var(--talos-accent);
    scroll-margin-block-start: 16px;
}
.research-setup textarea { field-sizing: content; min-height: 4.65em; }
.research-setup .setup-question textarea { min-height: 5.9em; max-height: 12em; border-radius: 14px; padding: 13px; }
.research-setup input[type="text"] { border-style: dashed; background: transparent; }
.research-setup :is(textarea, input[type="text"]):focus-visible {
    outline: 2px solid var(--talos-ring);
    outline-offset: -1px;
}
.depth-choice {
    display: flex;
    flex-wrap: wrap;
    min-height: 50px;
    align-items: center;
    gap: 3px 9px;
    padding: 10px;
    border-radius: 12px;
    cursor: pointer;
}
.depth-choice input { width: 18px; height: 18px; accent-color: var(--talos-accent); }
.depth-choice small { margin-inline-start: auto; }
.depth-choice.chosen { background: var(--talos-accent-soft); font-weight: 600; }
.depth-choice:focus-within { outline: 2px solid var(--talos-ring); outline-offset: -2px; }
.setup-models, .plan-outline { border-top: 1px solid var(--talos-border); padding-top: 16px; }
.model-choice { display: grid; grid-template-columns: auto minmax(0, 1fr); align-items: center; gap: 10px; margin-block: 10px; }
.model-choice :deep(button[role="combobox"]) {
    background: transparent;
    border-color: transparent;
    font-size: var(--text-base);
    font-weight: 600;
    padding-inline: 0;
}
.model-choice :deep(button[role="combobox"] > span) { display: block; overflow: visible; -webkit-line-clamp: unset; }
.setup-note { margin-top: 10px; background: var(--talos-warning-soft); padding: 12px; border-radius: 12px; font-size: var(--text-sm); }
.plan-outline { gap: 12px; }
.plan-outline h2 { scroll-margin-block-start: 16px; }
.plan-line { display: grid; grid-template-columns: minmax(0, 1fr) 48px; gap: 6px; align-items: center; }
.plan-line label { grid-column: 1 / -1; }
.plan-footer {
    display: flex;
    position: sticky;
    bottom: 0;
    z-index: 1;
    flex-direction: column;
    gap: 8px;
    width: 100%;
    max-width: 680px;
    margin-inline: auto;
    padding-block: 10px max(10px, env(safe-area-inset-bottom));
    background: var(--talos-background);
}
.plan-action {
    width: 100%;
    min-height: 52px;
    height: auto;
    padding-block: 10px;
    border-radius: 16px;
    font-size: var(--text-base);
    font-weight: 600;
    white-space: normal;
    background: var(--talos-text);
    color: var(--talos-background);
}
@media (max-width: 425px) {
    .depth-choice { display: grid; grid-template-columns: 18px minmax(0, 1fr); }
    .depth-choice input { grid-row: 1 / 3; }
    .depth-choice small { margin: 0; }
}
@media (min-width: 740px) {
    .research-setup, .plan-footer { max-width: 1008px; }
    .research-setup { padding: 24px; }
    .has-plan, .research-setup:not(.has-plan) .setup-fields {
        display: grid;
        grid-template-columns: minmax(0, 1fr) minmax(0, 1.08fr);
        align-items: start;
        gap: 24px;
    }
    .setup-question { grid-column: 1 / -1; }
    .plan-outline, .research-setup:not(.has-plan) .setup-models {
        border-top: 0;
        border-left: 1px solid var(--talos-border);
        padding: 0 0 0 24px;
    }
    .plan-footer { flex-direction: row; align-items: flex-end; justify-content: flex-end; }
    .plan-action { width: min(48%, 420px); }
}
@media (max-height: 440px) {
    .plan-footer { padding-block: 5px 7px; }
    .plan-action { min-height: 48px; }
}
</style>
