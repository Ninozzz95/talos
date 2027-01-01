import { citationSource } from '@/lib/research/citationSource'
import type { TalosResearchSource } from '@/lib/research/researchCollector'
import {
    talosResearchVerifiedStanding,
    type TalosResearchChecks,
    type TalosResearchVerifiedClaim,
} from '@/lib/research/researchVerification'
import { useTalosI18n, type TalosI18nAdapter } from '@/i18n'

/**
 * The report, written once for two readers — and carrying its own verdict.
 *
 * Same decision as the dossier, for the same reason: prose for a person, a
 * fenced record for the process, both written from one object so they cannot
 * drift. What is new is WHAT the record holds. Every claim carries its passage,
 * where that passage sits in the kept source text, the verdict, and the name of
 * the judge who gave it.
 *
 * That is the structural bet of this phase. Everyone can verify while writing;
 * verification then evaporates, and a month later the reader has a report and no
 * way to ask how it was checked. Because we keep the passage AND the verdict AND
 * the judge, the check is an artefact: it can be re-read, re-run by a different
 * judge, and compared with what it said the first time. A product that stores
 * URLs cannot do that at any price, because the evidence it checked is gone.
 *
 * The prose is layered top-down — answer, then claims, then sources — because
 * 5,000 words in a column on a phone is a wall, and because the layering has to
 * survive being read as a plain Markdown file outside the app.
 */

export interface TalosResearchReportSourceRecord {
    readonly url: string
    readonly title: string
    readonly publishedAt: string | null
    readonly obtained: 'page' | 'snippet'
}

export interface TalosResearchReportClaimRecord {
    readonly text: string
    readonly sourceIndex: number
    /** The passage as it is in the source. Empty when it was never found there. */
    readonly passage: string
    readonly checks: TalosResearchChecks
}

export interface TalosResearchReportRecord {
    readonly version: 1
    readonly question: string
    readonly summary: string
    /**
     * Who was available to judge this run, or null if nobody was.
     *
     * Recorded here rather than worked out from the claims, because those are
     * two different facts and inferring one from the other tells a lie in a real
     * case: a run with a perfectly good judge whose every citation failed the
     * mechanical check has no per-claim judge either, and would have read as
     * "no independent judge was available". Never verified and never needed
     * verifying must not look the same.
     */
    readonly judge: string | null
    readonly claims: readonly TalosResearchReportClaimRecord[]
    readonly sources: readonly TalosResearchReportSourceRecord[]
}

const FENCE_OPEN = '```talos-research-report'
const FENCE_CLOSE = '```'

/** The words follow the language of the app; `tTesto` keeps names and passages as they are, because neither file is HTML. */
const tTesto: TalosI18nAdapter['tTesto'] = (key, parameters) => useTalosI18n().tTesto(key, parameters)

/** How a verdict reads to a person. Words, not symbols: this file is read outside the app too. */
export function talosResearchSupportLabel(checks: TalosResearchChecks): string {
    switch (checks.claimSupported) {
        case 'yes': return tTesto('research.reportFile.verdictYes')
        case 'partial': return tTesto('research.reportFile.verdictPartial')
        case 'no': return tTesto('research.reportFile.verdictNo')
        case 'contested': return tTesto('research.reportFile.verdictContested')
        default: return tTesto('research.reportFile.verdictUnchecked')
    }
}

export function talosResearchReportDocument(input: {
    readonly question: string
    readonly summary: string
    /** The judge chosen for this run, or null if none was available. */
    readonly judge: string | null
    readonly claims: readonly TalosResearchVerifiedClaim[]
    readonly sources: readonly TalosResearchSource[]
}): string {
    const standing = talosResearchVerifiedStanding(input.claims)

    const record: TalosResearchReportRecord = {
        version: 1,
        question: input.question,
        summary: input.summary,
        judge: input.judge,
        claims: input.claims.map((entry) => ({
            text: entry.claim.text,
            sourceIndex: entry.claim.sourceIndex,
            passage: entry.passage,
            checks: entry.checks,
        })),
        sources: input.sources.map((source) => ({
            url: source.url,
            title: source.title,
            publishedAt: source.publishedAt,
            obtained: source.obtained,
        })),
    }

    const verdictLine = tTesto('research.reportFile.tally', {
        total: standing.total,
        supported: standing.supported,
        partial: standing.partial,
        unsupported: standing.unsupported,
        unchecked: standing.unchecked,
    })

    const prose = [
        `# ${input.question}`,
        '',
        input.summary,
        '',
        verdictLine,
        input.judge
            ? tTesto('research.reportFile.checkedBy', { judge: input.judge })
            : tTesto('research.reportFile.notChecked'),
        '',
        `## ${tTesto('research.reportFile.claims')}`,
        ...input.claims.map((entry, index) => {
            const source = citationSource(input.sources, entry.claim.sourceIndex)?.source
            return [
                '',
                `### ${index + 1}. ${entry.claim.text}`,
                `${tTesto('research.reportFile.verdictLine', { verdict: talosResearchSupportLabel(entry.checks) })}${entry.checks.supportReason ? ` — ${entry.checks.supportReason}` : ''}`,
                entry.passage
                    ? `\n> ${entry.passage}`
                    : `\n> ${tTesto('research.reportFile.passageMissing', { quote: entry.claim.quote })}`,
                '',
                source
                    ? `${tTesto('research.reportFile.sourceLine', { source: `${source.title} — ${source.url}` })}${source.obtained === 'snippet' ? ` (${tTesto('research.reportFile.searchSnippet')})` : ''}`
                    : `${tTesto('research.reportFile.sourceLine', { source: tTesto('research.reportFile.sourceMissing') })}.`,
            ].join('\n')
        }),
        '',
        `## ${tTesto('research.reportFile.sourcesCount', { count: input.sources.length })}`,
        ...input.sources.map((source, index) => [
            `${index + 1}. ${source.title} — ${source.url}`,
            `   ${source.publishedAt ? tTesto('research.reportFile.dated', { date: source.publishedAt }) : tTesto('research.reportFile.undated')}`,
            `   ${source.obtained === 'page' ? tTesto('research.reportFile.pageRead') : tTesto('research.reportFile.searchSnippet')}`,
        ].join('\n')),
    ].join('\n')

    return `${prose}\n\n${FENCE_OPEN}\n${JSON.stringify(record)}\n${FENCE_CLOSE}\n`
}

/**
 * Reads a report back, or admits it cannot.
 *
 * Null rather than a partial recovery, for the reason that runs through this
 * whole phase: a half-read report would show verdicts next to claims they do not
 * belong to, and a wrong verification mark is worse than none.
 */
export function talosResearchParseReport(document: string): TalosResearchReportRecord | null {
    const start = document.indexOf(FENCE_OPEN)
    if (start < 0) return null
    const from = start + FENCE_OPEN.length
    const end = document.indexOf(FENCE_CLOSE, from)
    if (end < 0) return null

    try {
        const parsed = JSON.parse(document.slice(from, end)) as TalosResearchReportRecord
        if (parsed?.version !== 1 || !Array.isArray(parsed.claims) || !Array.isArray(parsed.sources)) return null
        return { ...parsed, judge: parsed.judge ?? null }
    } catch {
        return null
    }
}
