/**
 * Deep Research: writing a checked report, and checking an old one again.
 *
 * Moved out of `chatController.ts` on 27/12/2026 with the same behaviour,
 * because the controller is in the start chunk and none of this runs before a
 * person asks for a research. The controller loads it with `import()` BEFORE
 * any model or page is reached: a load that fails costs nothing and reaches the
 * caller as an error, like the other lazy pieces of the research.
 *
 * ⛔ Only TYPES may come from `chatController.ts`: a value import would tie the
 * two files in a circle.
 */
import type { TalosMobileProviderId } from '@/components/chat/mobileChatTypes'
import { talosT } from '@/i18n'
import { TALOS_MOBILE_PROVIDERS } from '@/lib/mobileProviders'
import type { TalosMobileProviderModel } from '@/lib/chat/providerContracts'
import type { TalosResearchSource } from '@/lib/research/researchCollector'
import type { TalosResearchRun } from '@/lib/research/researchRun'
import type { TalosVaultService } from '@/services/talosVaultService'
import type { ChatControllerDeps, ProviderCatalogState } from '@/stores/chatController'

const PROVIDER_IDS = TALOS_MOBILE_PROVIDERS.map((provider) => provider.id)
    .filter((provider): provider is TalosMobileProviderId => provider !== 'unknown')

/** What the controller lends: always read live, never copied, so a choice changed mid-run is seen as before. */
export interface PorteDelRapporto {
    readonly deps: Pick<ChatControllerDeps, 'getKey' | 'getEndpoint' | 'transport' | 'chatRepository' | 'settings' | 'translate'>
    readonly catalogs: Readonly<Record<TalosMobileProviderId, ProviderCatalogState>>
    readonly vaultService: TalosVaultService
    readonly refreshProvider: (provider: TalosMobileProviderId) => Promise<unknown>
    readonly modelChoice: (stored: string | null) => Promise<{
        provider: TalosMobileProviderId
        providerModel: TalosMobileProviderModel
    } | null>
    readonly keys: () => Promise<readonly (string | null | undefined)[]>
    readonly sessionId: () => string | null
    readonly composerProvider: () => TalosMobileProviderId | null
    readonly composerModel: () => TalosMobileProviderModel | null
}

export interface RapportoDaScrivere {
    question: string
    prompt: { prompt: string, sources: readonly TalosResearchSource[] }
    fileName: string
}

/**
 * Who could judge the citations, best first.
 *
 * On-device models lead because they cost nothing, need no network, and
 * belong to nobody's family of cloud models — which matters, since
 * self-preference is measured to extend to a model's own relatives, not just
 * to itself. Then a DIFFERENT provider, for the same reason. The author's own
 * provider comes last and only with a different model: a weaker guarantee,
 * which is why the judge's name is written into the report where the reader
 * can see whose house it came from.
 *
 * If this returns nothing but the author, the claims go out marked "not
 * verified", with the reason. That is the intended ending, not a failure.
 */
async function researchJudgeCandidates(porte: PorteDelRapporto, authorProvider: TalosMobileProviderId): Promise<readonly {
    id: string
    provider: TalosMobileProviderId
    model: string
    providerModel: TalosMobileProviderModel
}[]> {
    const { catalogs, refreshProvider } = porte
    // Reading the disk costs nothing, and a model downloaded ten minutes ago
    // is exactly the one a user would expect to be usable.
    if (catalogs.local.models.length === 0) await refreshProvider('local').catch(() => null)

    const [{ talosResearchJudgeOrder }, { talosLocalInstalledModels }] = await Promise.all([
        import('@/lib/research/researchVerification'),
        import('@/services/localEngine'),
    ])

    // Among the models on this device, the largest is the most capable
    // judge, and what it costs is time rather than money — the run is
    // already inside a foreground service built for long work. Without this
    // the judge would be whatever the filesystem happened to list first,
    // which on a phone holding a 360M model and a 3B one is a coin toss
    // over whether the verdicts mean anything.
    const bytes = new Map(
        (await talosLocalInstalledModels().catch(() => ({ models: [] as { path: string, bytes: number }[] })))
            .models.map((file) => [file.path, file.bytes] as const),
    )

    return talosResearchJudgeOrder(authorProvider, PROVIDER_IDS, 'local').flatMap((provider) => {
        const state = catalogs[provider]
        if (provider !== 'local' && !state.configured) return []
        const models = provider === 'local'
            ? [...state.models].sort((left, right) => (bytes.get(right.id) ?? 0) - (bytes.get(left.id) ?? 0))
            : state.models
        return models.map((providerModel) => ({
            // The NAME, not the identity. A local model's id is its absolute
            // path, and the report says who verified it to a person — for
            // whom "qwen2.5-3b-instruct" is the answer and forty characters
            // of /storage/emulated/0/… is noise.
            id: `${provider}:${providerModel.displayName || providerModel.id}`,
            provider,
            model: providerModel.id,
            providerModel: providerModel as TalosMobileProviderModel,
        }))
    })
}

/**
 * Writes a report from sources already gathered, and checks every citation.
 *
 * One function for two jobs, because they are the same job. The synthesis at
 * the end of a run and a follow-up question asked a week later differ only
 * in the prompt: both read passages that are already on disk, both must come
 * back as claims tied to those passages, and both must be checked by a model
 * that did not write them. Written twice they would drift, and the half that
 * drifted would be the one nobody looked at.
 *
 * Touches the network only to reach the models. No search, no page fetch:
 * everything it reasons over was paid for once already.
 */
export async function scriviRapportoControllato(
    porte: PorteDelRapporto,
    input: RapportoDaScrivere,
): Promise<{ fileId: string | null, tokens: number, judge: string | null, claims: number }> {
    const { deps } = porte
    const [
        { providerAdapterFor },
        { talosResearchParseSynthesis },
        { talosResearchJudgePrompt, talosResearchPickJudge, talosResearchVerify },
        { talosResearchReportDocument },
        { talosResearchOpposingPrompt },
    ] = await Promise.all([
        import('@/lib/chat/providerRegistry'),
        import('@/lib/research/researchSynthesis'),
        import('@/lib/research/researchVerification'),
        import('@/lib/research/researchReport'),
        import('@/lib/research/researchOpposing'),
    ])

    /*
     * R7 — the two models, and who picked them.
     *
     * The writer is whatever the user chose for the job; with no choice made
     * it follows the composer, because that is what a person means by "the
     * model I am using". A choice that has since disappeared STOPS the work
     * rather than sliding onto something else: a report filed under a model
     * nobody picked is a provenance lie, and provenance is the whole product
     * here.
     */
    const chosenAuthor = await porte.modelChoice(deps.settings.state.research_models.author)
    if (deps.settings.state.research_models.author && !chosenAuthor) {
        throw new Error('TALOS_RESEARCH_AUTHOR_UNAVAILABLE')
    }
    const authorProvider = chosenAuthor?.provider ?? porte.composerProvider()
    const model = chosenAuthor?.providerModel ?? porte.composerModel()
    if (!authorProvider || !model) throw new Error('TALOS_RESEARCH_NO_MODEL')

    const [apiKey, endpoint] = await Promise.all([
        deps.getKey(authorProvider),
        deps.getEndpoint(authorProvider),
    ])
    const completion = await providerAdapterFor(authorProvider).complete({
        model,
        turns: [{ role: 'user', content: input.prompt.prompt }],
        system: 'Rispondi solo nel formato richiesto.',
        effort: 'off',
        thinking: false,
    }, { apiKey, endpoint }, deps.transport)

    const report = talosResearchParseSynthesis(completion.text, input.prompt.sources)

    /*
     * Refused rather than written empty.
     *
     * A model that answers outside the required format yields no claims, and
     * a report with no claims is the thing this phase exists to make
     * impossible: it would file "0 of 0 supported" in the Library and read
     * like a verified answer with nothing in it. Caught on a real device
     * with a 360M model chosen in the composer, which cannot hold a format
     * across a forty-thousand-character prompt.
     */
    if (report.claims.length === 0) {
        /*
         * Il rifiuto porta con se' COSA e' arrivato invece.
         *
         * `TALOS_RESEARCH_NO_CLAIMS` da solo non e' diagnosticabile: dice
         * che non c'erano affermazioni, non se il modello ha scritto prosa,
         * ha ripetuto il template, si e' fermato a meta' o non ha detto
         * niente. Misurato il 2026-08-04 con `qwen2.5-3b` come autore — il
         * passo e' fallito e non c'era modo di sapere perche' senza
         * rieseguire l'intera ricerca.
         *
         * L'estratto e' corto e finisce nel registro, che e' locale: non
         * esce dal telefono, e non trascina 40.000 caratteri di rapporto
         * dentro una riga di errore.
         */
        const detto = completion.text.trim().replace(/\s+/g, ' ').slice(0, 220)
        throw new Error(
            `TALOS_RESEARCH_NO_CLAIMS: ${detto.length > 0 ? detto : '(risposta vuota)'}`,
        )
    }

    /*
     * R-4 — the report does not get to mark its own homework.
     *
     * The judge the user picked comes first in the queue, but goes through
     * the same refusal as everyone else, so choosing the writer as its own
     * checker cannot happen by picking it here either. A choice that no
     * longer exists falls to the automatic order, and the report names
     * whoever actually ruled — so the substitution is visible, not silent.
     */
    const author = { id: `${authorProvider}:${model.id}`, provider: authorProvider, model: model.id }
    const preferred = await porte.modelChoice(deps.settings.state.research_models.judge)
    const chosen = talosResearchPickJudge(author, [
        ...(preferred
            ? [{
                id: `${preferred.provider}:${preferred.providerModel.displayName || preferred.providerModel.id}`,
                provider: preferred.provider,
                model: preferred.providerModel.id,
                providerModel: preferred.providerModel,
            }]
            : []),
        ...await researchJudgeCandidates(porte, authorProvider),
    ])
    let judgeTokens = 0
    let judgeCredentials: { apiKey: string | null, endpoint: string | null } | null = null

    const askJudge = async (content: string): Promise<string> => {
        if (!chosen) throw new Error('TALOS_RESEARCH_NO_JUDGE')
        judgeCredentials ??= {
            apiKey: await deps.getKey(chosen.provider),
            endpoint: await deps.getEndpoint(chosen.provider),
        }
        const verdict = await providerAdapterFor(chosen.provider).complete({
            model: chosen.providerModel,
            turns: [{ role: 'user', content }],
            system: 'Rispondi con una riga sola, nel formato richiesto.',
            effort: 'off',
            thinking: false,
        }, judgeCredentials, deps.transport)
        judgeTokens += Number(verdict.usage?.completion_tokens ?? 0)
        return verdict.text
    }

    const verified = await talosResearchVerify({
        judge: chosen,
        at: () => new Date().toISOString(),
        ask: async (claimText, passage) => askJudge(talosResearchJudgePrompt(claimText, passage)),

        /**
         * ⛔ CONTESA-02 — la seconda domanda: qualcun altro dice il contrario?
         *
         * MISURATO sul Pad il 2026-08-20: il rapporto su GGUF scriveva in
         * chiaro «le fonti… non specificano però formalmente un maintainer
         * unico», e la barra sopra diceva 7 su 7 sostenute, 0 contese. La
         * regola della contesa esisteva coi suoi test e non la chiamava
         * nessuno: il disaccordo poteva stare nella prosa, mai nei dati.
         *
         * ⛔ Lo STESSO giudice, non un terzo: chi ha detto che il passaggio
         * sostiene l’affermazione è la persona giusta a cui mostrare quello
         * che la nega. Un giudice diverso porterebbe un secondo metro, e il
         * disaccordo fra i due si leggerebbe come disaccordo fra le fonti.
         */
        askOpposing: async (claimText, passage) => askJudge(talosResearchOpposingPrompt(claimText, passage)),
    }, report.claims, input.prompt.sources)

    const saved = await porte.vaultService.createGenerated({
        name: input.fileName,
        mediaType: 'text/markdown',
        text: talosResearchReportDocument({
            question: input.question,
            summary: report.summary,
            // The judge that was AVAILABLE, which is not the same as the one
            // that ruled on any given claim: work whose citations all failed
            // the mechanical check has no per-claim judge and still had one
            // ready.
            judge: chosen?.id ?? null,
            claims: verified,
            sources: input.prompt.sources,
        }),
        kind: 'document',
    }, {
        sessionId: porte.sessionId(),
        // The model that ACTUALLY wrote it, which is the chosen one when
        // there is a choice — not the composer's, which may be different.
        model: model.id,
        provider: authorProvider,
        toolName: 'deep_research',
    }).catch((failure: unknown) => {
        /**
         * Loud, because this is the most expensive failure in the run.
         *
         * It used to be `.catch(() => null)`. The report was then recorded
         * as a step that FINISHED with no file behind it, `run_finished`
         * was appended, and the research announced itself complete — with
         * nothing to read. Owner 2026-08-03 saw exactly that: «conclusa
         * senza scrivere il rapporto». Every source had been fetched and
         * every model call paid for; the one artefact that justified the
         * spending was dropped without a word.
         *
         * Failing here costs nothing that was not already lost, and buys
         * the two things silence took away: the person is told, and the
         * step is resumable — the gathering stays on disk, so a retry
         * starts from the writing, not from the searching.
         */
        throw new Error(`TALOS_RESEARCH_REPORT_NOT_SAVED: ${failure instanceof Error ? failure.message : String(failure)}`)
    })

    return {
        fileId: saved.file.id,
        tokens: Number(completion.usage?.completion_tokens ?? 0) + judgeTokens,
        judge: chosen?.id ?? null,
        claims: verified.length,
    }
}

/**
 * R12 — asking whether the sources still say what they said.
 *
 * The one thing in this phase nobody else can do at any price. Over
 * 75% of referenced web content changes within three years, and a
 * product that stored only links can at most tell you a request
 * succeeded — which a rewritten page and a soft 404 both do. We kept
 * the text, so the real question is answerable, and the exact one is
 * answerable too: are the sentences we quoted still on that page.
 *
 * The result is filed in the Library beside the report, because a
 * check that leaves no trace has to be paid for again every time
 * somebody wonders.
 */
export async function ricontrollaRapporto(porte: PorteDelRapporto, run: TalosResearchRun | undefined) {
    const { deps } = porte
    const [
        { talosResearchParseDossier },
        { talosResearchParseReport },
        { talosResearchRecheckReport },
        { readTalosPage },
    ] = await Promise.all([
        import('@/lib/research/researchDossier'),
        import('@/lib/research/researchReport'),
        import('@/lib/research/researchRecheck'),
        import('@/services/webSearchRuntime'),
    ])

    if (!run) throw new Error('TALOS_RESEARCH_RUN_UNKNOWN')

    const reportRef = run.steps.find((step) => step.kind === 'synthesise' && step.state === 'done')?.resultRef
    // cancello-libreria: fuori (rapporto di una ricerca per run)
    const reportFile = reportRef ? await deps.chatRepository.getVaultFile(reportRef).catch(() => null) : null
    const report = reportFile?.extracted_text ? talosResearchParseReport(reportFile.extracted_text) : null
    if (!report) throw new Error('TALOS_RESEARCH_NO_REPORT')

    // The kept text lives in the dossiers, not in the report: the
    // report carries the passages it cited, the dossiers carry
    // everything that was read.
    const kept = new Map<string, string>()
    for (const step of run.steps) {
        if (step.kind !== 'search' || step.state !== 'done' || !step.resultRef) continue
        // cancello-libreria: fuori (dossier di una ricerca per run)
        const file = await deps.chatRepository.getVaultFile(step.resultRef).catch(() => null)
        const parsed = file?.extracted_text ? talosResearchParseDossier(file.extracted_text) : null
        for (const source of parsed?.sources ?? []) kept.set(source.url, source.text)
    }

    // Held like any other long job: this is N network requests on a
    // phone, and a screen that goes off mid-way must not take the
    // work with it.
    const { createTalosRunKeeper } = await import('@/services/longRunKeeper')
    const keeper = createTalosRunKeeper(run.title ?? run.question, { rotta: `/research/${encodeURIComponent(run.id)}` })
    try {
        keeper.engage(talosT('workNotification.researchChecking'))
        // Riga 160: gli indirizzi del rapporto li ha scritti il modello; uno con una chiave resta irraggiungibile, come il PC.
        const { portiDellaRicercaConLeChiavi } = await import('@/lib/search/chiaviNegliIndirizzi')
        const conLeChiavi = portiDellaRicercaConLeChiavi({
            search: async () => [],
            read: (url: string) => readTalosPage(url),
        }, () => porte.keys())
        const recheck = await talosResearchRecheckReport({
            read: (url) => conLeChiavi.read(url),
            at: () => new Date().toISOString(),
        }, report, kept)

        const { talosResearchRecheckDocument } = await import('@/lib/research/researchRecheckDocument')
        await porte.vaultService.createGenerated({
            name: `${run.question} — ricontrollo.md`,
            mediaType: 'text/markdown',
            text: talosResearchRecheckDocument(run.question, recheck, run.id),
            kind: 'document',
        }, {
            sessionId: porte.sessionId(),
            // Nothing here is a model's opinion: the pages were read
            // and compared. Saying null is the honest answer.
            model: null,
            provider: null,
            toolName: 'deep_research',
        }).catch(() => null)

        return recheck
    } finally {
        keeper.release()
    }
}
