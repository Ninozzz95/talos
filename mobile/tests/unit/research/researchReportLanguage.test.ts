// @vitest-environment jsdom
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createTalosI18n, useTalosLocalization } from '@/i18n'
import { talosResearchPdfSpec, type TalosResearchPdfTone } from '@/lib/research/researchPdf'
import { talosResearchReportDocument, type TalosResearchReportRecord } from '@/lib/research/researchReport'

/*
 * The exported research report speaks the language of the app. Each list below holds EVERY visible string of a document, in order:
 * the Italian ones are the words of 0.1.55, unchanged, and the English ones leave no room for a fixed Italian word.
 */
const GIUDICE = 'z-ai/glm & co'
const TITOLO = `L'IVA <3/4>`
const verdetti = ['yes', 'partial', 'no', 'contested', 'unchecked'] as const

const record = (over: Partial<TalosResearchReportRecord> = {}): TalosResearchReportRecord => ({
    version: 1,
    question: 'Q',
    summary: 'S',
    judge: GIUDICE,
    // Both sources share a title, so this file does not depend on which one a claim points at.
    claims: verdetti.map((verdetto, i) => ({
        text: `C${i + 1}`, sourceIndex: 1, passage: verdetto === 'unchecked' ? '' : `P'${i + 1}`, checks: { claimSupported: verdetto } as never,
    })),
    sources: [
        { url: 'https://a.example/1', title: TITOLO, publishedAt: null, obtained: 'page' },
        { url: 'https://b.example/2', title: TITOLO, publishedAt: null, obtained: 'snippet' },
    ],
    ...over,
})

/** Every string a reader sees, in order; layout values (block kinds, alignment) stay out. */
function visibili(valore: unknown, chiave = ''): string[] {
    if (typeof valore === 'string') return ['t', 'kind', 'align', 'theme'].includes(chiave) ? [] : [valore]
    if (Array.isArray(valore)) return valore.flatMap((voce) => visibili(voce, chiave))
    if (valore && typeof valore === 'object') return Object.entries(valore).flatMap(([k, v]) => visibili(v, k))
    return []
}
const pdf = (tono: TalosResearchPdfTone, over: Partial<TalosResearchReportRecord> = {}) => {
    const { blocks, footer } = talosResearchPdfSpec(record(over), tono)
    return visibili([blocks, footer?.text])
}

const prosa = (judge: string | null) => talosResearchReportDocument({
    question: 'Q',
    summary: 'S',
    judge,
    claims: [
        { claim: { text: 'C1', sourceIndex: 1, quote: 'P1' }, passage: `P'1`, checks: { claimSupported: 'yes', supportReason: '' } },
        { claim: { text: 'C2', sourceIndex: 2, quote: 'P2' }, passage: '', checks: { claimSupported: 'unchecked', supportReason: 'R' } },
        { claim: { text: 'C3', sourceIndex: 9, quote: 'P3' }, passage: 'P3', checks: { claimSupported: 'no', supportReason: '' } },
    ] as never,
    sources: [
        { url: 'https://a.example/1', title: TITOLO, publishedAt: '2026-07-26', text: '', obtained: 'page' },
        { url: 'https://b.example/2', title: 'B', publishedAt: null, text: '', obtained: 'snippet' },
    ] as never,
}).split('\n\n```talos-research-report')[0]!.split('\n').filter((riga) => riga.trim())

beforeAll(async () => { await createTalosI18n() })
afterAll(async () => { await useTalosLocalization().setMode('en') })

describe('the research report in Italian keeps its words', () => {
    beforeAll(async () => { await useTalosLocalization().setMode('it') })
    const giudicate = `Le affermazioni sono state giudicate da ${GIUDICE}, confrontandole con il passaggio della fonte.`
    const bilancio = ['Sostenute', '1', 'In parte', '1', 'Smentite', '1', 'Non verificate', '2']

    it('PDF, full report', () => {
        expect(pdf('report')).toEqual([
            'Q', 'Ricerca approfondita TALOS', 'In breve', 'S', ...bilancio, giudicate, 'Le affermazioni, una per una',
            '1. C1', `Verdetto: sostenuta dalla fonte — fonte: ${TITOLO}`, `«P'1»`,
            '2. C2', `Verdetto: sostenuta solo in parte — fonte: ${TITOLO}`, `«P'2»`,
            '3. C3', `Verdetto: NON sostenuta dalla fonte — fonte: ${TITOLO}`, `«P'3»`,
            '4. C4', `Verdetto: contesa — le fonti non concordano — fonte: ${TITOLO}`, `«P'4»`,
            '5. C5', `Verdetto: non verificata — fonte: ${TITOLO}`,
            'Le fonti', '#', 'Titolo', 'Indirizzo', 'Come',
            '1', TITOLO, 'https://a.example/1', 'pagina letta', '2', TITOLO, 'https://b.example/2', 'solo estratto',
            'TALOS · ricerca approfondita',
        ])
    })

    it('PDF, brief, dossier, no judge and no claims', () => {
        expect(pdf('brief')).toEqual([
            'Q', 'S', ...bilancio, 'Quello che regge', 'C1',
            'Quello che NON regge', 'C2 — sostenuta solo in parte', 'C3 — NON sostenuta dalla fonte',
            `2 affermazioni non e' stato possibile verificarle: la fonte non e' stata riaperta o il passaggio non c'era.`,
            giudicate, 'TALOS · ricerca approfondita',
        ])
        expect(pdf('dossier')).toEqual([
            'Q', 'Ricerca approfondita TALOS', 'Affermazioni e prove', giudicate, '#', 'Affermazione', 'Verdetto', 'Fonte',
            '1', 'C1', 'sostenuta dalla fonte', TITOLO, '2', 'C2', 'sostenuta solo in parte', TITOLO,
            '3', 'C3', 'NON sostenuta dalla fonte', TITOLO, '4', 'C4', 'contesa — le fonti non concordano', TITOLO,
            '5', 'C5', 'non verificata', TITOLO,
            'Sostenute', 'In parte', 'Smentite', 'Non verificate', 'TALOS · ricerca approfondita',
        ])
        expect(pdf('dossier', { judge: null })[3])
            .toBe('Nessun giudice indipendente era disponibile: i verdetti vengono dal solo controllo meccanico della citazione.')
        expect(pdf('report', { claims: [] })).toEqual([
            'Q', 'Ricerca approfondita TALOS', 'S', 'Questa ricerca non ha prodotto affermazioni verificabili.', 'TALOS · ricerca approfondita',
        ])
    })

    it('PDF, a claim whose source was never collected', () => {
        const claims = [{ text: 'C1', sourceIndex: 9, passage: 'P', checks: { claimSupported: 'yes' } as never }]
        expect(pdf('report', { claims })).toContain('Verdetto: sostenuta dalla fonte — fonte: citata ma mai raccolta')
        expect(pdf('dossier', { claims })).toContain('citata ma mai raccolta')
    })

    it('Markdown', () => {
        expect(prosa(GIUDICE)).toEqual([
            '# Q', 'S', 'Affermazioni: 3 · sostenute: 1 · in parte: 0 · non sostenute: 1 · non verificate: 1',
            `Verifica eseguita da: ${GIUDICE} — mai dal modello che ha scritto il rapporto.`, '## Le affermazioni',
            '### 1. C1', 'Esito: sostenuta dalla fonte', `> P'1`, `Fonte: ${TITOLO} — https://a.example/1`,
            '### 2. C2', 'Esito: non verificata — R', '> (il passaggio citato non è nel testo della fonte: "P2")',
            'Fonte: B — https://b.example/2 (solo estratto dal motore di ricerca)',
            '### 3. C3', 'Esito: NON sostenuta dalla fonte', '> P3', 'Fonte: citata ma mai raccolta.',
            '## Fonti (2)', `1. ${TITOLO} — https://a.example/1`, '   data dichiarata: 2026-07-26', '   pagina letta',
            '2. B — https://b.example/2', '   data non dichiarata', '   solo estratto dal motore di ricerca',
        ])
        expect(prosa(null)[3]).toBe('Verifica non eseguita: nessun giudice indipendente era disponibile.')
    })
})

describe('the research report in English has no Italian word', () => {
    beforeAll(async () => { await useTalosLocalization().setMode('en') })
    const giudicate = `The claims were judged by ${GIUDICE} against the passage from the source.`
    const bilancio = ['Supported', '1', 'Partly', '1', 'Contradicted', '1', 'Unverified', '2']

    it('PDF, full report', () => {
        expect(pdf('report')).toEqual([
            'Q', 'TALOS deep research', 'In brief', 'S', ...bilancio, giudicate, 'The claims, one by one',
            '1. C1', `Verdict: supported by the source — source: ${TITOLO}`, `“P'1”`,
            '2. C2', `Verdict: only partly supported — source: ${TITOLO}`, `“P'2”`,
            '3. C3', `Verdict: NOT supported by the source — source: ${TITOLO}`, `“P'3”`,
            '4. C4', `Verdict: contested — the sources disagree — source: ${TITOLO}`, `“P'4”`,
            '5. C5', `Verdict: not verified — source: ${TITOLO}`,
            'Sources', '#', 'Title', 'Address', 'How',
            '1', TITOLO, 'https://a.example/1', 'page read', '2', TITOLO, 'https://b.example/2', 'snippet only',
            'TALOS · deep research',
        ])
    })

    it('PDF, brief, dossier, no judge and no claims', () => {
        expect(pdf('brief')).toEqual([
            'Q', 'S', ...bilancio, 'What holds up', 'C1',
            'What does NOT hold up', 'C2 — only partly supported', 'C3 — NOT supported by the source',
            'Claims that could not be verified: 2. The source was not reopened, or the passage was not there.',
            giudicate, 'TALOS · deep research',
        ])
        expect(pdf('dossier')).toEqual([
            'Q', 'TALOS deep research', 'Claims and evidence', giudicate, '#', 'Claim', 'Verdict', 'Source',
            '1', 'C1', 'supported by the source', TITOLO, '2', 'C2', 'only partly supported', TITOLO,
            '3', 'C3', 'NOT supported by the source', TITOLO, '4', 'C4', 'contested — the sources disagree', TITOLO,
            '5', 'C5', 'not verified', TITOLO,
            'Supported', 'Partly', 'Contradicted', 'Unverified', 'TALOS · deep research',
        ])
        expect(pdf('dossier', { judge: null })[3])
            .toBe('No independent judge was available: the verdicts come only from the mechanical check of the quotation.')
        expect(pdf('report', { claims: [] })).toEqual([
            'Q', 'TALOS deep research', 'S', 'This research produced no verifiable claims.', 'TALOS · deep research',
        ])
    })

    it('PDF, a claim whose source was never collected', () => {
        const claims = [{ text: 'C1', sourceIndex: 9, passage: 'P', checks: { claimSupported: 'yes' } as never }]
        expect(pdf('report', { claims })).toContain('Verdict: supported by the source — source: cited but never collected')
        expect(pdf('dossier', { claims })).toContain('cited but never collected')
    })

    it('Markdown', () => {
        expect(prosa(GIUDICE)).toEqual([
            '# Q', 'S', 'Claims: 3 · supported: 1 · partly: 0 · not supported: 1 · not verified: 1',
            `Verified by: ${GIUDICE} — never by the model that wrote the report.`, '## Claims',
            '### 1. C1', 'Verdict: supported by the source', `> P'1`, `Source: ${TITOLO} — https://a.example/1`,
            '### 2. C2', 'Verdict: not verified — R', '> (the quoted passage is not in the source text: "P2")',
            'Source: B — https://b.example/2 (search-engine snippet only)',
            '### 3. C3', 'Verdict: NOT supported by the source', '> P3', 'Source: cited but never collected.',
            '## Sources (2)', `1. ${TITOLO} — https://a.example/1`, '   stated date: 2026-07-26', '   page read',
            '2. B — https://b.example/2', '   no stated date', '   search-engine snippet only',
        ])
        expect(prosa(null)[3]).toBe('Not verified: no independent judge was available.')
    })
})
