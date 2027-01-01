/**
 * Deep Research: the two steps that work, gathering one branch and writing the report.
 *
 * Moved out of `chatController.ts` on 31/12/2026 with the same behaviour, for the reason `ricercaRapporto.ts` was: the controller
 * is in the start chunk and none of this runs before a person asks for a research.
 *
 * ⛔ Only TYPES may come from `chatController.ts`: a value import would tie the two files in a circle.
 */
import type { TalosSearchResult } from '@/lib/search/searchSources'
import { TALOS_RESEARCH_NO_DOSSIERS, type TalosResearchBranch, type TalosResearchRun } from '@/lib/research/researchRun'
import type { TalosProviderSearchNotice } from '@/services/providerSearchRuntime'
import { scriviRapportoControllato, type PorteDelRapporto } from '@/stores/ricercaRapporto'

/**
 * The last step: read every dossier back and write the report.
 *
 * The sources are RELOADED from the Library rather than kept in
 * memory, because a resumed run is a new process that collected
 * nothing — and because the passages the citations are checked
 * against must be the ones that were actually stored, not a
 * copy that drifted.
 */
export async function scriviIlRapporto(porte: PorteDelRapporto, run: TalosResearchRun) {
    const [
        { talosResearchParseDossier },
        { talosResearchSynthesisPrompt },
    ] = await Promise.all([
        import('@/lib/research/researchDossier'),
        import('@/lib/research/researchSynthesis'),
    ])

    const collections = []
    let illeggibile = false
    for (const step of run.steps) {
        if (step.state !== 'done' || !step.resultRef) continue
        // cancello-libreria: fuori (dossier di una ricerca per run, non una voce scelta della Library)
        const file = await porte.deps.chatRepository.getVaultFile(step.resultRef).catch(() => { illeggibile = true; return null })
        const parsed = file?.extracted_text
            ? talosResearchParseDossier(file.extracted_text)
            : null
        if (parsed) collections.push(parsed)
    }
    // Refused, not written from nothing: a report with no
    // sources behind it is the one output this whole phase
    // exists to make impossible. Dossiers that all say «no source» are nothing too.
    // ⛔ «Riprendi» su NO_DOSSIERS cerca (e paga) di nuovo: una lettura caduta ha un altro codice, che riprova solo il rapporto.
    if (collections.every((collection) => collection.sources.length === 0)) {
        throw new Error(illeggibile ? 'TALOS_RESEARCH_DOSSIER_UNREADABLE' : TALOS_RESEARCH_NO_DOSSIERS)
    }

    const written = await scriviRapportoControllato(porte, {
        question: run.question,
        prompt: talosResearchSynthesisPrompt(run.question, collections),
        fileName: `${run.question} — rapporto.md`,
    })

    return {
        spend: {
            searches: 0,
            pages: 0,
            // The verification is counted with the writing. It is
            // work the user paid for, and a cost that does not
            // appear is a cost nobody can decide about.
            tokens: written.tokens,
        },
        resultRef: written.fileId,
    }
}

/**
 * R-3 — the step stopped being a rehearsal.
 *
 * It searches, reads what it finds, and files the result in the
 * Library as a dossier with the passages KEPT. The keeping is
 * the point: a dossier made of links rots as its pages do, and
 * cannot be re-checked once they are gone.
 *
 * The refusal at the top is deliberate. Research without a
 * search source is not degraded research, it is nothing at all,
 * and a run that quietly produced empty branches would spend
 * the user's time to teach them nothing.
 */
export async function raccogliUnRamo(porte: PorteDelRapporto, push: TalosProviderSearchNotice['push'], branch: TalosResearchBranch) {
    const { deps } = porte
    const source = deps.settings.state.search?.source ?? null
    if (!source) throw new Error('TALOS_RESEARCH_NO_SEARCH_SOURCE')

    // Owner 31/12: la ricerca del fornitore usa il modello che scrive il rapporto; quello della Chat solo se l'autore è automatico.
    // ⛔ Un autore scelto che non c'è più ferma il passo PRIMA di cercare: la domanda non va a un fornitore che nessuno ha scelto.
    let modello: { provider: ReturnType<PorteDelRapporto['composerProvider']>, id: string | undefined } | null = null
    if (source === 'provider') {
        const autore = deps.settings.state.research_models.author
        const scelto = await porte.modelChoice(autore)
        if (autore && !scelto) throw new Error('TALOS_RESEARCH_AUTHOR_UNAVAILABLE')
        modello = scelto
            ? { provider: scelto.provider, id: scelto.providerModel.id }
            : { provider: porte.composerProvider(), id: porte.composerModel()?.id }
    }

    const [
        { runTalosSearch, readTalosPage },
        { getProviderKey },
        { talosResearchCollect },
    ] = await Promise.all([
        import('@/services/webSearchRuntime'),
        import('@/services/secureKeyStore'),
        import('@/lib/research/researchCollector'),
    ])
    const apiKey = await getProviderKey(`search.${source}`).catch(() => null)
    const endpoint = deps.settings.state.search?.endpoint ?? null

    let gettoniDelFornitore = 0
    let senzaFonti: string | null = null
    const cerca = async (query: string, maxResults: number): Promise<TalosSearchResult[]> => {
        if (!modello) {
            return runTalosSearch(source, { apiKey: apiKey ?? undefined, endpoint: endpoint ?? undefined }, query, maxResults)
        }
        const { searchWithTalosModelProvider } = await import('@/services/providerSearchRuntime')
        try {
            return await searchWithTalosModelProvider(deps, push, modello,
                { onUsage: (usage) => { gettoniDelFornitore += Number(usage?.total_tokens) || 0 } }, query, maxResults)
        } catch (error) {
            // Il fornitore ha risposto (e si è pagato) senza nominare fonti: è un ramo senza fonti, non un passo caduto che perde il
            // conto. Il motivo va nel dossier. Ogni altro guasto resta un guasto.
            if (!(error instanceof Error) || !error.message.startsWith('TALOS_SEARCH_PROVIDER_NO_SOURCES')) throw error
            senzaFonti = error.message
            return []
        }
    }

    // Riga 160: domande e letture della ricerca le guida il modello; con una chiave della persona non partono.
    const { portiDellaRicercaConLeChiavi } = await import('@/lib/search/chiaviNegliIndirizzi')
    const raccolta = await talosResearchCollect(portiDellaRicercaConLeChiavi({
        search: cerca,
        read: (url: string) => readTalosPage(url),
    }, () => porte.keys()), branch)
    const collection = senzaFonti
        ? { ...raccolta, unreachable: [...raccolta.unreachable, { url: String(modello?.provider), reason: senzaFonti }] }
        : raccolta

    // The dossier goes to the Library, where everything else the
    // app keeps already lives — one home, not a private store
    // only this feature knows how to read. One document serves
    // both readers: prose for a person, the record fenced at
    // the end for the process that resumes later with no memory
    // of what it collected.
    const { talosResearchDossierDocument } = await import('@/lib/research/researchDossier')
    const stored = await porte.vaultService.createGenerated({
        name: `${collection.query}.md`,
        mediaType: 'text/markdown',
        text: talosResearchDossierDocument(collection),
        kind: 'web_source',
        sourceLinks: collection.sources.map((entry) => ({
            url: entry.url,
            title: entry.title,
        })),
    }, {
        sessionId: porte.sessionId(),
        // Required and nullable on purpose: a caller that does
        // not know has to say so in writing. The gathering uses
        // no model — the reading is mechanical — so the honest
        // answer is null rather than a borrowed name.
        model: null,
        provider: null,
        toolName: 'deep_research',
    }).catch(() => null)

    return {
        spend: { ...collection.spend, tokens: collection.spend.tokens + gettoniDelFornitore },
        resultRef: stored?.file.id ?? null,
    }
}
