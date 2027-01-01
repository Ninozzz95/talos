<script setup lang="ts">
/**
 * One source, with the thing the category never shows: how deeply it was read.
 *
 * The research of 2026-08-03 checked all five products for exactly this and
 * found nothing. Every citation looks the same whether the page was read whole,
 * skimmed as a search snippet, or never reached at all. Its recommendation is
 * the first item under L3: make reading depth a first-class fact.
 *
 * So it is stated in words and not implied by an icon — "pagina intera" or
 * "solo frammento" — and the claims that rest on this source are listed
 * underneath, because the useful question about a weak source is which
 * sentences depend on it.
 */
import { computed } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { BookOpen, ChevronRight, ExternalLink } from '@lucide/vue'
import '@/components/talos/research/researchEvidence.css'
import TalosResearchVerdict from '@/components/talos/research/TalosResearchVerdict.vue'
import { citationSource } from '@/lib/research/citationSource'
import { useTalosI18n } from '@/i18n'
import TalosMobileScreen from '@/components/shell/TalosMobileScreen.vue'
import { useTalosResearchRun } from '@/composables/useTalosResearchRun'
import { talosPublishedOn } from '@/lib/publishedDate'

const route = useRoute()
const router = useRouter()
const { t, locale } = useTalosI18n()

const runId = computed(() => String(route.params.id ?? ''))
const index = computed(() => Number.parseInt(String(route.params.index ?? ''), 10))
const { report, loading, missing } = useTalosResearchRun(() => runId.value)

const source = computed(() => report.value?.sources[index.value] ?? null)

/** Keep the claim's original route index even when only some claims refer to this page. */
const dependants = computed(() => {
    const current = report.value
    if (!current || !source.value) return []
    return current.claims
        .map((claim, at) => ({ claim, at }))
        .filter(({ claim }) => citationSource(current.sources, claim.sourceIndex)?.index === index.value)
})

function openClaim(at: number): void {
    void router.push({ name: 'research-claim', params: { id: runId.value, index: String(at) } })
}
</script>

<template>
    <TalosMobileScreen :title="t('research.sourceTitle')" data-testid="talos-research-source-screen">
        <div class="research-evidence">
            <p v-if="loading" role="status" class="py-4 text-sm text-[var(--talos-muted)]">{{ t('research.loading') }}</p>
            <p v-else-if="missing || !source" data-testid="talos-research-source-missing" class="evidence-empty mt-4">
                {{ t('research.missing') }}
            </p>
            <div v-else class="evidence-layout">
                <header class="evidence-lead">
                    <p class="evidence-position">
                        {{ t('research.sourceTitle') }}
                        <span>{{ index + 1 }} / {{ report?.sources.length }}</span>
                    </p>
                    <h1 data-talos-sheet-title class="talos-title"><bdi>{{ source.title || source.url }}</bdi></h1>
                    <a
                        v-if="source.url?.trim()"
                        :href="source.url"
                        target="_blank"
                        rel="noreferrer noopener"
                        data-testid="talos-research-source-url"
                        class="talos-pressable evidence-row source-url"
                    >
                        <bdi dir="ltr" class="min-w-0">{{ source.url }}</bdi>
                        <ExternalLink class="size-[18px] shrink-0 text-[var(--talos-accent)]" aria-hidden="true" />
                    </a>
                    <dl data-testid="talos-research-depth" class="source-facts">
                        <div>
                            <dt>{{ t('research.readingDepth') }}</dt>
                            <dd>{{ source.obtained === 'snippet' ? t('research.onlySnippet') : t('research.pageRead') }}</dd>
                        </div>
                        <div>
                            <dt>{{ t('research.publishedAt') }}</dt>
                            <dd>{{ source.publishedAt ? talosPublishedOn(source.publishedAt, locale) : t('research.noDate') }}</dd>
                        </div>
                    </dl>
                </header>

                <section class="evidence-body">
                    <h2>{{ t('research.inReport') }}</h2>
                    <p v-if="dependants.length === 0" data-testid="talos-research-source-unused" class="evidence-empty">
                        <BookOpen class="size-5 shrink-0" aria-hidden="true" />
                        {{ t('research.noClaimsOnThisSource') }}
                    </p>
                    <template v-else>
                        <p class="text-sm leading-relaxed text-[var(--talos-muted)]">
                            {{ t(dependants.length === 1 ? 'research.claimsOnThisSourceOne' : 'research.claimsOnThisSourceMany', { count: dependants.length }) }}
                        </p>
                        <div>
                            <button
                                v-for="entry in dependants"
                                :key="entry.at"
                                type="button"
                                data-testid="talos-research-source-claim"
                                class="talos-pressable evidence-row"
                                @click="openClaim(entry.at)"
                            >
                                <span class="flex min-w-0 flex-col gap-1.5">
                                    <span class="text-base leading-snug">{{ entry.claim.text }}</span>
                                    <TalosResearchVerdict :support="entry.claim.checks.claimSupported" />
                                </span>
                                <ChevronRight class="size-5 shrink-0 text-[var(--talos-accent)]" aria-hidden="true" />
                            </button>
                        </div>
                    </template>
                </section>
            </div>
        </div>
    </TalosMobileScreen>
</template>
