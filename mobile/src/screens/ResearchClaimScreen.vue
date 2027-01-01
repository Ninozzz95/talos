<script setup lang="ts">
/**
 * One claim, and exactly what it rests on.
 *
 * This is the page no competitor has. The research of 2026-08-03 checked all
 * five and found the same gap in every one: they attach citations, and none of
 * them says whether the cited page actually supports the sentence. OpenAI
 * admits weak confidence calibration, Anthropic admits the source may carry
 * context the answer omits, X admits Grok can summarise wrongly — and the
 * interface offers the reader nothing to act on.
 *
 * We kept the passage. So this page can show the sentence, the verdict, the
 * exact words from the page it was checked against, and who did the checking.
 */
import { computed } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ChevronRight, Quote, TriangleAlert, Unlink } from '@lucide/vue'
import '@/components/talos/research/researchEvidence.css'
import TalosResearchVerdict from '@/components/talos/research/TalosResearchVerdict.vue'
import { citationSource } from '@/lib/research/citationSource'
import { useTalosI18n } from '@/i18n'
import TalosMobileScreen from '@/components/shell/TalosMobileScreen.vue'
import { useTalosResearchRun } from '@/composables/useTalosResearchRun'

const route = useRoute()
const router = useRouter()
const { t } = useTalosI18n()

const runId = computed(() => String(route.params.id ?? ''))
const index = computed(() => Number.parseInt(String(route.params.index ?? ''), 10))
const { report, loading, missing } = useTalosResearchRun(() => runId.value)

const claim = computed(() => report.value?.claims[index.value] ?? null)
/**
 * ⛔⛔ CONTESA-02 — la contesa si APRE, non si riassume in una parola.
 *
 * Il motore sapeva già che due fonti si contraddicono, con le contrarie e
 * il loro passaggio. Questa scheda però mostrava solo il passaggio a
 * favore: chi leggeva vedeva metà del disaccordo, e la metà che vedeva era
 * quella che dava ragione al rapporto.
 *
 * ⛔ È il verso peggiore in cui sbagliare — nascondere la fonte contraria
 * fa sembrare più solido proprio ciò che è più fragile.
 */
const opposing = computed(() => claim.value?.checks.opposing ?? [])
const citation = computed(() => citationSource(report.value?.sources ?? [], claim.value?.sourceIndex))
const source = computed(() => citation.value?.source)

const host = computed(() => {
    if (!source.value?.title) return ''
    try {
        return new URL(source.value.url).hostname
    } catch {
        return ''
    }
})

function openSource(): void {
    if (!citation.value) return
    void router.push({
        name: 'research-source',
        params: { id: runId.value, index: String(citation.value.index) },
    })
}
</script>

<template>
    <TalosMobileScreen :title="t('research.claimTitle')" data-testid="talos-research-claim-screen">
        <div class="research-evidence">
            <p v-if="loading" role="status" class="py-4 text-sm text-[var(--talos-muted)]">{{ t('research.loading') }}</p>
            <p v-else-if="missing || !claim" data-testid="talos-research-claim-missing" class="evidence-empty mt-4">
                {{ t('research.missing') }}
            </p>
            <div v-else class="evidence-layout">
                <header class="evidence-lead">
                    <p class="evidence-position">
                        {{ t('research.claimTitle') }}
                        <span>{{ index + 1 }} / {{ report?.claims.length }}</span>
                    </p>
                    <h1 data-talos-sheet-title class="talos-title">{{ claim.text }}</h1>
                    <TalosResearchVerdict
                        data-testid="talos-research-verdict"
                        class="verdict-pill rounded-2xl px-3 py-2"
                        :support="claim.checks.claimSupported"
                    />
                </header>

                <div class="evidence-body">
                    <section v-if="opposing.length" data-testid="talos-research-dissenso" class="grid min-w-0 gap-3">
                        <h2>{{ t('research.dissensoTitolo') }}</h2>
                        <p class="text-sm leading-relaxed text-[var(--talos-muted)]">{{ t('research.dissensoSpiega') }}</p>
                        <div data-testid="talos-research-passage" class="passage">
                            <h3><Quote aria-hidden="true" />{{ t('research.dissensoAFavore') }}</h3>
                            <blockquote>{{ claim.passage || t('research.quoteMissing') }}</blockquote>
                            <p v-if="source"><bdi>{{ source.title || source.url }}</bdi></p>
                        </div>
                        <div v-for="(contra, i) in opposing" :key="`${contra.url}-${i}`" class="passage against">
                            <h3><TriangleAlert aria-hidden="true" />{{ t('research.dissensoContro') }}</h3>
                            <blockquote>{{ contra.passage || t('research.quoteMissing') }}</blockquote>
                            <p><bdi>{{ contra.title || contra.url }}</bdi></p>
                        </div>
                    </section>
                    <section v-else data-testid="talos-research-passage" class="passage">
                        <h2><Quote aria-hidden="true" />{{ t('research.passageTitle') }}</h2>
                        <blockquote v-if="claim.passage">{{ claim.passage }}</blockquote>
                        <p v-else>{{ t('research.quoteMissing') }}</p>
                    </section>

                    <button
                        v-if="source"
                        type="button"
                        data-testid="talos-research-claim-source"
                        class="talos-pressable evidence-row"
                        @click="openSource"
                    >
                        <span class="flex min-w-0 flex-col gap-1.5">
                            <span class="text-sm text-[var(--talos-muted)]">{{ t('research.fromSource') }}</span>
                            <bdi class="text-base font-semibold leading-snug">{{ source.title || source.url }}</bdi>
                            <span class="text-sm text-[var(--talos-muted)]">
                                <template v-if="host"><bdi>{{ host }}</bdi> · </template>
                                {{ source.obtained === 'snippet' ? t('research.onlySnippet') : t('research.pageRead') }}
                            </span>
                        </span>
                        <ChevronRight class="size-5 shrink-0 text-[var(--talos-accent)]" aria-hidden="true" />
                    </button>
                    <p v-else data-testid="talos-research-citation-unavailable" class="evidence-empty">
                        <Unlink class="size-5 shrink-0" aria-hidden="true" />
                        {{ t('research.citationUnavailable') }}
                    </p>
                </div>
            </div>
        </div>
    </TalosMobileScreen>
</template>
