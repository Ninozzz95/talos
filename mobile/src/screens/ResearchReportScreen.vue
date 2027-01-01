<script setup lang="ts">
import { useTalosSheetTitle } from '@/lib/sheetTitle'
/**
 * One research, at its own address.
 *
 * The report used to expand inside a row on the station — five thousand words
 * unfolding under a list. Owner 2026-08-03 asked for the card to lead somewhere,
 * and the competitor research puts "a page of its own" at L1: OpenAI, Gemini and
 * Perplexity all separated the document from the conversation, and only Claude
 * and Grok still answer with a long chat bubble.
 *
 * Keep the answer and its evidence together. On wide screens a separate
 * column shows the balance and the work behind it. The source count alone
 * says nothing about whether the claims hold.
 *
 * Both views of evidence remain registered surfaces so they inherit the
 * one strip, the swipe and the remembered choice: what it claims, and what it
 * read. Each row leads further in, because the claim and the source are the two
 * places where our evidence work is actually visible.
 */
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import {
    talosResearchIsResting,
    talosResearchIsTerminal,
    talosResearchSourcesGatheredFor,
    talosResearchSpent,
    type TalosResearchStepKind,
} from '@/lib/research/researchRun'
import {
    talosResearchBucketIsIncomplete,
    talosResearchBucketOf,
} from '@/lib/research/researchCard'
import '@/components/talos/research/researchEvidence.css'
import TalosResearchVerdict from '@/components/talos/research/TalosResearchVerdict.vue'
import TalosResearchStatusPill from '@/components/talos/research/TalosResearchStatusPill.vue'
import { talosResearchBucketOneKey } from '@/components/talos/research/researchPresentation'
import {
    talosResearchDuration,
    talosResearchElapsedSeconds,
    talosResearchOutline,
    type TalosResearchSection,
} from '@/lib/research/researchOutline'
import { talosResearchNarration, talosResearchStepTitle } from '@/lib/research/researchNarration'
import { talosPublishedOn } from '@/lib/publishedDate'
import { useRoute, useRouter } from 'vue-router'
import { TabsContent } from 'reka-ui'
import {
    AlertTriangle, ArrowUp, Check, ChevronDown, ChevronRight, Circle, CircleCheck, CircleHelp,
    Download, FileText, Globe, ListChecks,
    LoaderCircle, MessageSquarePlus, Pause, Play, RotateCcw,
} from '@lucide/vue'
import { citationSource } from '@/lib/research/citationSource'
import { useTalosI18n } from '@/i18n'
import { Button } from '@/components/ui/button'
import TalosMobileScreen from '@/components/shell/TalosMobileScreen.vue'
import TalosMobileConfirmDialog from '@/components/shell/TalosMobileConfirmDialog.vue'
import TalosThemedTabs from '@/components/talos/ui/TalosThemedTabs.vue'
import { useChatController } from '@/stores/chatController'
import { useTalosResearchRun } from '@/composables/useTalosResearchRun'
import { talosRememberView, talosRememberedView } from '@/lib/navigation/rememberedView'
import { talosResearchSolidity, type TalosResearchStanding } from '@/lib/research/researchCard'
import { talosResearchVerifiedStanding } from '@/lib/research/researchVerification'
import { talosResearchFidelity } from '@/lib/research/researchFidelity'
import { talosResearchLedger } from '@/lib/research/researchLedger'
import { talosResearchFailureText, talosResearchReason } from '@/lib/research/researchReason'
import {
    talosResearchIndependentSources,
    talosResearchRegistrableHost,
} from '@/lib/research/researchIndependence'
import { talosResearchRecheckStanding, type TalosResearchRecheck } from '@/lib/research/researchRecheck'
import type { TalosResearchRecheckPasso } from '@/lib/research/researchRecheckHistory'
import {
    talosResearchContestedCard,
    talosResearchMarkedPassage,
    talosResearchOverreachingCard,
} from '@/lib/research/researchOpenCards'
import type { TalosResearchReportRecord } from '@/lib/research/researchReport'
import type { TalosResearchProgress } from '@/services/researchRuntime'

const route = useRoute()
const router = useRouter()
const controller = useChatController()
const { t, locale } = useTalosI18n()

const runId = computed(() => String(route.params.id ?? ''))
const view = useTalosResearchRun(() => runId.value)
const { run, report, loading, missing, reportUnreadable, completion } = view

const section = ref<string>(talosRememberedView('research-report') ?? 'claims')
function chooseSection(next: string): void {
    section.value = next
    talosRememberView('research-report', next)
}

/**
 * Live while it is live.
 *
 * The page has to work for a research that is still being made — that is where
 * "Avvia" now lands — so it subscribes to the registry like the station does,
 * and lets go on the way out without touching the run.
 */
const liveRun = ref<TalosResearchProgress | null>(null)
let unwatch: (() => void) | null = null

watch(runId, (id) => {
    unwatch?.()
    unwatch = null
    liveRun.value = null
    if (!id) return
    unwatch = controller.research.registry.watch(id, (progress) => {
        liveRun.value = progress
        /**
         * The report is loaded once, when the page mounts. A research that
         * FINISHES while you are watching it therefore had a report on disk and
         * a page that had never gone to look.
         *
         * Owner 2026-08-03: a run with Sonnet 5 as author read «conclusa senza
         * scrivere il rapporto». The report was complete — six claims, ten
         * sources, judged — and it appeared the moment the page was reopened
         * from the list. The engine had done its job; only the screen was
         * behind. Watching a thing has to include noticing that it arrived.
         *
         * ⛔ 12/09/2026 — la condizione era «non ho un rapporto e adesso ce n'è
         * uno», e lasciava fuori il caso gemello: la corsa si FERMA e il
         * verdetto misurato prima resta a schermo. Ora la domanda la fa il
         * composable, che sa su quale versione della corsa aveva misurato.
         */
        void view.ensureFresh(progress.run)
    })
}, { immediate: true })

onBeforeUnmount(() => unwatch?.())

const isRunning = computed(() => controller.research.registry.isRunning(runId.value))
const current = computed(() => liveRun.value?.run ?? run.value)

/**
 * ⛔ MB-1 — «conclusa, ma non regge», e in che modo.
 *
 * Passa da `talosResearchBucketOf` invece di guardare `completion` da solo, e
 * non e' un giro inutile: e' li' che vive la regola su QUANDO un verdetto
 * sull'artefatto ha senso. Una corsa uccisa alla seconda linea su sei non ha un
 * rapporto perche' non ci e' ancora arrivata, e stampare «si e' fermata prima
 * di scrivere il rapporto» su una ricerca sana sarebbe una diagnosi inventata.
 */
const statoIncompleto = computed(() => {
    const attuale = current.value
    if (!attuale) return null
    const secchio = talosResearchBucketOf(attuale, isRunning.value, completion.value)
    return talosResearchBucketIsIncomplete(secchio) ? secchio : null
})

/**
 * Il nome dello stato, al SINGOLARE.
 *
 * Questa pagina parla di una ricerca sola, quindi prende la parola dal blocco
 * che descrive un oggetto (`research.bucketOne.*`) e non da quello che conta un
 * insieme (`research.buckets.*`, i filtri della stazione) — lo stesso taglio
 * fatto sulla scheda e sulla riga dopo le foto del Pad del 12/09/2026.
 */
const etichettaStatoIncompleto = computed(() => (statoIncompleto.value === null
    ? ''
    : t(talosResearchBucketOneKey(statoIncompleto.value))))

/**
 * Se l'invito a riprendere e' vero.
 *
 * Una corsa che il giornale dichiara terminale non si riapre — il motore
 * rifiuta `run_resumed` da li' — quindi scriverle accanto «Riprendi» sarebbe un
 * invito a premere qualcosa che non esiste.
 */
const puoRiprendere = computed(() => {
    const attuale = current.value
    return attuale !== null && !isRunning.value && !talosResearchIsTerminal(attuale.status)
})

const standing = computed<TalosResearchStanding | null>(() => (report.value
    ? talosResearchVerifiedStanding(report.value.claims.map((claim) => ({
        claim: { text: claim.text, sourceIndex: claim.sourceIndex, quote: '', quotePresent: 'yes' as const },
        passage: claim.passage,
        checks: claim.checks,
    })))
    : null))

const solidity = computed(() => {
    const value = talosResearchSolidity(standing.value)
    return value === null ? null : Math.round(value * 100)
})

/**
 * ⛔⛔ Le quattro misure con cui i benchmark 2026 giudicano un agente di
 * ricerca — copertura, fedeltà delle citazioni, ancoraggio, prove distinte.
 *
 * La percentuale grande qui sopra dice quanto REGGE. Non dice quanto vale
 * la verifica che l'ha prodotta: un 100% su due affermazioni giudicate su
 * dieci, con tre fonti che riprendono lo stesso comunicato, è un 100% che
 * non vale niente — e oggi si legge identico a un 100% solido.
 *
 * ⛔ Nessuno dei cinque concorrenti mostra queste misure alla persona.
 * Restano nei benchmark, cioè dove le legge chi costruisce, non chi decide
 * in base al rapporto.
 */
const fidelity = computed(() => (report.value
    ? talosResearchFidelity({
        claims: report.value.claims.map((claim) => ({
            claim: { text: claim.text, sourceIndex: claim.sourceIndex, quote: '', quotePresent: 'yes' as const },
            passage: claim.passage,
            checks: claim.checks,
        })),
        sources: (report.value.sources ?? []).map((source) => ({ url: source.url })),
    })
    : null))

/**
 * Le quattro voci, con la loro spiegazione accanto.
 *
 * ⛔ La spiegazione NON è decorazione: «copertura 50%» da solo non dice
 * niente a chi non legge benchmark, e un numero che non si capisce viene
 * saltato — cioè vale zero pur essendo lì.
 */
const misure = computed(() => {
    const f = fidelity.value
    if (!f) return []
    return [
        { chiave: 'copertura', nome: t('research.fedeltaCopertura'), valore: quota(f.coverage) ?? '—', spiega: t('research.fedeltaCoperturaSpiega') },
        { chiave: 'citazioni', nome: t('research.fedeltaCitazioni'), valore: quota(f.citationFaithfulness) ?? '—', spiega: t('research.fedeltaCitazioniSpiega') },
        { chiave: 'ancoraggio', nome: t('research.fedeltaAncoraggio'), valore: quota(f.claimGroundedness) ?? '—', spiega: t('research.fedeltaAncoraggioSpiega') },
        // ⛔ Una FRAZIONE, non una frase. Le altre tre celle dicono «100%» in
        //   grande: questa diceva «5 prove distinte su 10 fonti» nello stesso
        //   posto e nello stesso corpo, e su tablet orizzontale la differenza di
        //   forma fra celle gemelle si vedeva a colpo d'occhio. Le parole non si
        //   perdono: scendono nella spiegazione, che è il loro posto.
        { chiave: 'indipendenti', nome: t('research.fedeltaIndipendenti'), valore: t('research.indipendentiFrazione', { independent: f.independentSources, total: (report.value?.sources ?? []).length }), spiega: t('research.fedeltaIndipendentiSpiega') },
    ]
})

/** Una quota in percentuale intera, o `null` se non c'è una quota. */
function quota(valore: number | null | undefined): string | null {
    return typeof valore === 'number' ? `${Math.round(valore * 100)}%` : null
}

/** Which model judged this run — from the record, never inferred from the claims. */
const judge = computed(() => report.value?.judge ?? null)

const steps = computed(() => current.value?.steps ?? [])

/**
 * Everything the page says about a run in flight — all of it local, none of it
 * waiting for anything.
 *
 * Owner 2026-08-03, on the page this replaces: «non c'è un titolo hero, non c'è
 * un progresso di quello che si sta facendo … dei termini molto tecnici. Deve
 * essere production ready». The diagnosis was exact. The page said HOW MUCH —
 * `0/2`, `RACCOLGO`, `b1:search` — and never WHAT, which is the half a person
 * actually wants; and the material for that half was already on the run,
 * unused. The plan is approved before a penny is spent, so every branch carries
 * the question it went to answer, and the sentence writes itself from it.
 *
 * The visual research of the same day found that none of the five competitors
 * documents the first half-second of a run at all. Nothing here touches disk or
 * network, so ours cannot be late.
 */
const heading = computed(() => current.value?.title ?? current.value?.question ?? '')
/** Renaming keeps the question asked. Showing it is how that promise stays true. */
const renamed = computed(() => Boolean(current.value?.title))
const outline = computed(() => (current.value ? talosResearchOutline(current.value) : []))
const sectionsDone = computed(() => outline.value.filter((entry) => entry.state === 'done').length)

/**
 * «Fonti raccolte» si dice solo se le fonti ci sono.
 *
 * ⛔ La stessa funzione che decide la frase sulla scheda del dossier
 * (`talosResearchSourcesGathered`, in `researchRun.ts`): qui per una linea
 * sola, li' per tutta la corsa. Erano due letture dello stesso giornale, e sul
 * Pad il 12/09/2026 (foto RC12) dicevano il contrario l'una dell'altra — questa
 * pagina «Fonti raccolte», la scheda «Fonti ancora da raccogliere».
 *
 * Un passo concluso senza il suo `resultRef` ha girato e non ha prodotto: lo
 * dice, invece di prendersi la parola di chi ha prodotto davvero.
 */
function etichettaSezione(entry: TalosResearchSection): string {
    const attuale = current.value
    if (entry.state === 'done' && attuale && !talosResearchSourcesGatheredFor(attuale, entry.id)) {
        return t('research.sectionNothingSaved')
    }
    return t(`research.sectionState.${entry.state}`)
}
const ended = computed(() => talosResearchIsTerminal(current.value?.status ?? 'planning'))
const resting = computed(() => talosResearchIsResting(current.value?.status ?? 'planning'))
const say = computed(() => (current.value
    ? talosResearchNarration(current.value, isRunning.value)
    : { key: 'research.say.planning', params: {} }))

/**
 * The clock ticks from a timestamp on the RUN, not from a timer started when
 * this screen mounted: a research outlives every screen that watches it, and a
 * duration owned by a component would restart each time somebody looked.
 */
const nowIso = ref(new Date().toISOString())
let clock: ReturnType<typeof setInterval> | null = null
function stopClock(): void {
    if (clock === null) return
    clearInterval(clock)
    clock = null
}
// A finished research has a duration that cannot change, so a timer for it is a
// wake-up per second on a phone that buys nothing. It stops the moment the run
// ends under you, not only when the page closes.
onMounted(() => { if (!ended.value) clock = setInterval(() => { nowIso.value = new Date().toISOString() }, 1000) })
watch(ended, (over) => { if (over) stopClock() })
onBeforeUnmount(stopClock)

const elapsed = computed(() => (current.value
    ? talosResearchDuration(talosResearchElapsedSeconds(current.value, nowIso.value))
    : null))
// Mostrato solo se conclusa o davvero in corso: una corsa ferma su un passo
// fallito leggeva «Ferma. · In corso da 10 min 11 s» sul Pad (12/09/2026).
// Una condizione sola, usata anche dal separatore: con due copie il «·»
// restava da solo in testa alla riga (misurato sulla v54).
const showElapsed = computed(() => elapsed.value !== null && (ended.value || isRunning.value))

const balance = computed(() => standing.value
    ?? { total: 0, supported: 0, partial: 0, unsupported: 0, unchecked: 0, contested: 0 })

const failedSteps = computed(() => current.value?.steps.filter((step) => step.state === 'failed') ?? [])

/**
 * ⛔⛔ REGISTRO-01 — «Come è stato costruito».
 *
 * Una ricerca dura minuti e costa crediti, e alla fine la persona vede un
 * rapporto e una percentuale senza aver visto niente di quello che è
 * successo in mezzo. Due rapporti col 100% possono avere dietro lavori
 * incomparabili — quattro estratti o dieci pagine lette — e oggi si
 * leggono uguali.
 *
 * ⛔ Sommario sempre, righe A RICHIESTA: è il pattern concorde per gli
 * agenti che lavorano a lungo (sommario → dettaglio → dati grezzi, il
 * registro completo a un clic). Dieci righe sempre aperte sarebbero
 * rumore su una pagina che deve far decidere.
 */
/*
 * ⛔ Le prove viaggiano col registro: senza, conterebbe tipi di passo che il
 * runtime non emette mai e direbbe «0 pagine lette» su un rapporto costruito
 * leggendo le pagine. È successo, sul Pad, il 2026-08-20.
 */
const registro = computed(() => talosResearchLedger(steps.value, {
    sources: report.value?.sources ?? [],
    claims: report.value?.claims ?? [],
}))
const registroAperto = ref(false)

/**
 * ⛔⛔ L'INDIPENDENZA, portata dove si decide.
 *
 * Il conteggio esisteva già nel pannello di testa — «7 prove distinte su
 * 10 fonti» — ma lì è un totale, e nessuno decide su un totale: si decide
 * sulla singola affermazione. «Sostenuta da 3 fonti» è una promessa
 * numerica, e se quelle tre riprendono lo stesso comunicato è falsa.
 *
 * ⇒ Il numero va SULLA CARD, accanto al verdetto, e la catena va sulla
 * fonte: chi la legge deve sapere se sta guardando una prova o una eco.
 */
const indipendenza = computed(() => talosResearchIndependentSources(
    (report.value?.sources ?? []).map((source) => ({ url: source.url })),
))

/*
 * ⛔⛔ QUI IL MOCKUP CHIEDE UNA COSA CHE I DATI NON SANNO DIRE.
 *
 * Il mockup approvato scrive sulla card «sostenuta dalla fonte · 2 fonti
 * indipendenti». Il nostro modello però dà a ogni affermazione UNA sola
 * fonte — `sourceIndex`, al singolare: una affermazione, una pagina, un
 * passaggio. Il numero per affermazione sarebbe quindi sempre 1.
 *
 * Le due strade sbagliate erano entrambe a portata di mano: scrivere «1
 * sola fonte» su ogni riga — vero ma sempre uguale, cioè rumore — oppure
 * contare le fonti del GRUPPO e spacciarle per sostegni di quella
 * affermazione, che sarebbe un numero più grande e **falso**: è
 * esattamente la promessa numerica gonfiata contro cui esiste
 * `researchIndependence`.
 *
 * ⇒ Sulla card dell'affermazione non si scrive niente. L'indipendenza
 * resta dove i dati la reggono davvero: il totale in cima e la catena
 * sulla fonte. Quando una affermazione potrà portare più fonti, il numero
 * tornerà qui — con dietro qualcosa da contare.
 */

/**
 * Cosa dire di QUESTA fonte, in una riga.
 *
 * ⛔ Il singolare e il plurale sono due frasi, non una con un numero: la
 * prima versione ha scritto sul Pad «altre 1 fonti», che è il modo più
 * veloce di far sembrare automatico un testo che deve essere letto.
 */
function catenaDi(url: string): string {
    const gruppo = indipendenza.value.groups.find((g) => g.sources.includes(url))
    const altre = gruppo ? gruppo.sources.length - 1 : 0
    if (altre <= 0) return t('research.catenaPrimaria')
    if (altre === 1) return t('research.catenaRipresa')
    return t('research.catenaRipreseMolte', { count: altre })
}
/** Il lavoro in parole, con la stessa funzione che scrive le altre durate. */
const durataLavoro = computed(() => talosResearchDuration(registro.value.summary.workedSeconds))

/**
 * The record, in names instead of identifiers.
 *
 * It stays — it is what ended an hours-long hunt on 2026-08-03, when the page
 * could only say «conclusa senza scrivere il rapporto» and the record showed
 * the synthesis had in fact produced one. But it printed `b1:search` and a `●`,
 * which are useful to exactly one reader, and he wrote them. Owner, same day:
 * closed, at the bottom, in words.
 *
 * ⛔ 12/09/2026 (Pad, foto RC13) — NON e' piu' una sezione sua. Il registro
 * REGISTRO-01 porta lo stesso titolo, «Come e' stato costruito», e la pagina ne
 * mostrava due: una in alto coi numeri e una in fondo che, chiusa com'e', si
 * legge come un titolo senza niente sotto. Due intestazioni identiche nella
 * stessa pagina che non coprono sezioni parallele confondono la navigazione
 * (W3C WAI, «Headings», SC 2.4.6; TPGi, «Heading off confusion», letti
 * 12/09/2026). ⇒ Ne resta UNA, quella coi numeri, e questi due fatti — il nome
 * leggibile del passo e se ha lasciato qualcosa — si trasferiscono li' dentro
 * invece di morire con la sezione.
 */
const record = computed(() => steps.value.map((step) => ({
    id: step.id,
    state: step.state,
    saved: Boolean(step.resultRef),
    title: current.value ? talosResearchStepTitle(current.value, step) : null,
})))

/** Il record per id, perche' il registro lo interroga riga per riga. */
const recordPerId = computed(() => new Map(record.value.map((voce) => [voce.id, voce])))

/**
 * Il nome del passo: quello leggibile se c'e', il tipo altrimenti.
 *
 * «Fonti su "quanto costa una pagina"» dice di piu' di «ricerca», ed e' cio' che
 * la sezione tolta sapeva dire. Il tipo resta come ripiego: un passo di una
 * corsa non ancora caricata non ha un ramo da cui prendere la domanda.
 */
function nomePasso(id: string, kind: TalosResearchStepKind): string {
    const voce = recordPerId.value.get(id)
    return voce?.title ? t(voce.title.key, voce.title.params) : t(`research.registroTipo.${kind}`)
}

/** Se il passo ha lasciato qualcosa sul disco: «ha girato» non e' «ha prodotto». */
function passoSalvato(id: string): boolean {
    return recordPerId.value.get(id)?.saved ?? false
}

/**
 * WHY a branch failed, not just how many did.
 *
 * The restructure very nearly dropped this: the new panel counted failures and
 * said nothing else, and "2 rami non sono riusciti" is a fact you can do
 * nothing with. Three of these codes are OUR OWN refusals with a remedy the
 * person can act on in seconds — no search source configured, the chosen model
 * could not hold the format, the author model is unreachable — so they are
 * spelled out, and search and web refusals say what the chat says. See
 * `talosResearchReason`.
 *
 * One line per distinct cause: five branches that died of the same thing are one
 * problem. Distinct once TRANSLATED — two raw messages can be one sentence.
 */
const failureReasons = computed(() => [...new Set(failedSteps.value
    .map((step) => step.error)
    .filter((code): code is string => typeof code === 'string' && code.length > 0)
    .map((code) => talosResearchReason(code, t)))])

/**
 * How many lines failed, and what that did to the report — read off the report,
 * not assumed. On the Pad (2026-12-28) every line had failed, nothing had been
 * written, and this said «the report is partial».
 *
 * Neither claim is made while the run still works, nor when a report was filed
 * but cannot be read back: `talos-research-incomplete` already says that one.
 */
const failedSummary = computed(() => {
    const count = failedSteps.value.filter((step) => step.kind !== 'synthesise').length
    if (count === 0) return report.value ? null : t('research.reportNotWritten')
    if (report.value) return t(count === 1 ? 'research.branchesFailedOne' : 'research.branchesFailedMany', { count })
    const gruppo = isRunning.value || reportUnreadable.value ? 'branchesFailedOnly' : 'branchesFailedNoReport'
    return t(`research.${gruppo}.${count === 1 ? 'one' : 'many'}`, { count })
})

/**
 * ⛔⛔ SCHEDE-APERTE-01 — il dissenso e l'eccesso, SENZA un tocco.
 *
 * Il mockup approvato dall'owner tiene aperte due schede sul rapporto:
 * l'affermazione contesa col passaggio a favore e quello contro affiancati,
 * e quella che dice più di quanto la sua pagina sostenga.
 *
 * ⛔ Erano già costruite — `ResearchClaimScreen` le disegna entrambe — ma
 * dietro un tocco, e chi legge un rapporto all'86% non ha nessun motivo di
 * aprire proprio quella riga fra dodici. La cosa che ci distingue era
 * raggiungibile solo da chi sapeva già dov'era.
 *
 * Una ciascuna, non tutte: l'elenco intero resta nella scheda
 * «Affermazioni», e queste due sono l'esempio leggibile che porta lì.
 */
/**
 * La riga sotto il titolo, come la disegna il mockup: quanto e’ durata,
 * quante sezioni, quante fonti, quanti token.
 *
 * ⛔ Le fonti e i token si mostrano SOLO se ci sono davvero. `spend` porta
 * «solo cio’ che e’ stato osservato», e un motore che non dichiara i token
 * lascia zero: scrivere «~0 token» sotto un rapporto vero e’ peggio che non
 * scrivere niente, perche’ si legge come una misura invece che come
 * un’assenza di misura.
 */
const fonti = computed(() => report.value?.sources.length ?? 0)
const token = computed(() => (current.value ? talosResearchSpent(current.value).tokens : 0))
const numero = (quanti: number) => new Intl.NumberFormat(locale.value).format(quanti)

/**
 * Il dominio della fonte, quando si riesce a leggerlo.
 *
 * ⛔ FOTOGRAFATO sul Pad il 2026-08-20: due righe nell’elenco delle fonti,
 * tutte e due «GGUF», tutte e due «stesso sito di un’altra fonte». Sono due
 * pagine diverse, e a colpo d’occhio erano la stessa riga scritta due volte.
 * Il titolo lo decide la pagina, e le pagine si chiamano come gli pare: il
 * dominio è l’unica cosa che distingue sempre.
 */
const dominio = (url: string): string | null => talosResearchRegistrableHost(url)

const contesa = computed(() => talosResearchContestedCard(report.value?.claims))
const eccede = computed(() => talosResearchOverreachingCard(report.value?.claims))

/** Il passaggio spezzato in tre, per evidenziare il pezzo che il giudice ha riconosciuto. */
function evidenzia(passage: string | null | undefined, span: { from: number, to: number } | null | undefined) {
    return talosResearchMarkedPassage(passage, span ?? null)
}

/**
 * ⛔⛔ TENUTA-NEL-TEMPO-01 — quanto vale OGGI un rapporto di ieri.
 *
 * Il decadimento delle citazioni web ha due assi: l’indirizzo che muore e la
 * pagina che risponde ancora senza dire più ciò che era citato. Nella
 * letteratura la seconda si misura a mano, e fra i link ancora VIVI solo il
 * 29,9% conteneva davvero il materiale citato. Chi ha salvato un URL sa
 * riferire soltanto che una richiesta è andata a buon fine — cosa che riesce
 * anche a una pagina riscritta.
 *
 * Noi il testo di allora ce l’abbiamo, e ogni ricontrollo lo ha già scritto
 * in Libreria. Mancava solo di rileggerli in fila.
 */
const storia = ref<readonly TalosResearchRecheckPasso[]>([])

async function caricaStoria(): Promise<void> {
    if (!runId.value) return
    // ⛔ Un guasto qui non deve portarsi via il rapporto: la storia è un di
    //   più, il rapporto è la pagina.
    //
    // ⛔ try/catch e NON `.catch()`: se il metodo non c'è la chiamata esplode
    //   PRIMA che esista una promessa a cui attaccarlo, e l'errore esce dal
    //   watcher come non gestito — 31 in una suite che restava verde.
    try {
        storia.value = await controller.research.recheckHistory(runId.value)
    } catch {
        storia.value = []
    }
}

// La storia si legge quando il rapporto c'e': prima non c'e' niente da
// mettere in fila, e un giro sulla Libreria a vuoto costa e non dice nulla.
watch(report, (presente) => { if (presente) void caricaStoria() }, { immediate: true })

/**
 * Quando è stata fatta una tappa, scritto corto.
 *
 * ⛔ Due cure a un difetto solo, visto sul Pad il 2026-08-20 facendo due
 * ricontrolli di fila:
 *
 *   · «20 agosto 2026» andava a capo dentro la sua colonna, e la riga si
 *     spezzava in due. Il mese corto ci sta.
 *   · Le due tappe portavano la STESSA data e non si distinguevano. Se
 *     due cadono nello stesso giorno, l’ora entra su TUTTE: un elenco in
 *     cui alcune righe hanno l’ora e altre no si legge come un errore.
 */
const stessoGiorno = computed(() => {
    const giorni = storia.value.map((passo) => passo.at.slice(0, 10))
    return new Set(giorni).size !== giorni.length
})

function quandoTappa(iso: string): string {
    const quando = new Date(iso)
    if (Number.isNaN(quando.getTime())) return iso
    const giorno = new Intl.DateTimeFormat(locale.value, { day: 'numeric', month: 'short' }).format(quando)
    if (!stessoGiorno.value) return giorno
    const ora = new Intl.DateTimeFormat(locale.value, { hour: '2-digit', minute: '2-digit' }).format(quando)
    return `${giorno} ${ora}`
}

const percento = (quota: number | null): string => (quota === null
    ? '—'
    : `${Math.round(quota * 100)}%`)

const rechecking = ref(false)
/**
 * R-5, kept through the restructure: the research was paid for once, so asking
 * more of it must not cost again.
 *
 * The re-check compares today's pages against the passages we stored — possible
 * only because we stored them — and the follow-up answers from those same
 * passages instead of searching the web. Both were nearly lost when this moved
 * out of the station and into a page; they are the reason the page is worth
 * more than a rendered document.
 */
const recheck = ref<TalosResearchRecheck | null>(null)
const recheckStanding = computed(() => (recheck.value ? talosResearchRecheckStanding(recheck.value) : null))
const followField = ref<HTMLInputElement | null>(null)
const followQuestion = ref('')
const followBusy = ref(false)
const followAnswer = ref<TalosResearchReportRecord | null>(null)
const exported = ref(false)
const busy = ref(false)
const error = ref<string | null>(null)

async function resume(): Promise<void> {
    if (busy.value) return
    busy.value = true
    try {
        await controller.research.resume(runId.value)
    } catch (failure) {
        error.value = talosResearchFailureText(failure, t)
    } finally {
        busy.value = false
    }
}

/**
 * Stopping it from the page it is running on.
 *
 * The station has had this in its row menu since the CRUD block; the page it
 * leads to had only Resume, so a research you were watching could be started
 * and followed from here but only stopped by going back. Pausing asks nothing
 * first — it takes nothing away — which is the same rule the station follows.
 */
async function pause(): Promise<void> {
    if (busy.value) return
    busy.value = true
    try {
        await controller.research.pause(runId.value)
    } catch (failure) {
        error.value = talosResearchFailureText(failure, t)
    } finally {
        busy.value = false
    }
}

async function runRecheck(): Promise<void> {
    rechecking.value = true
    recheck.value = null
    try {
        recheck.value = await controller.research.recheck(runId.value)
        // Il ricontrollo appena fatto è una tappa nuova: la storia va riletta,
        // se no la riga in fondo resta a ieri sotto un numero di oggi.
        await caricaStoria()
    } catch (failure) {
        error.value = talosResearchFailureText(failure, t)
    } finally {
        rechecking.value = false
    }
}

/**
 * Leave for a chat about this research — an actual one.
 *
 * Owner 2026-08-03: «deve partire fisicamente una chat … esattamente come una
 * chat nuova, non deve essere nella pagina della ricerca». The navigation is
 * the point as much as the session is: the report page is not where a
 * conversation belongs, so this ends by leaving it.
 */
const openingChat = ref(false)
async function openChat(): Promise<void> {
    if (openingChat.value) return
    openingChat.value = true
    try {
        await controller.research.openChat(runId.value)
        await router.push({ name: 'chat' })
    } catch (failure) {
        error.value = talosResearchFailureText(failure, t)
    } finally {
        openingChat.value = false
    }
}

/**
 * Esportare: prima la domanda «a chi lo stai dando».
 *
 * Owner 2026-08-03: «quando clicchi per generare il pdf appare un popup che ti
 * fa scegliere il "tono" del pdf tra 3 template».
 *
 * I tre sono documenti diversi per FORMA, non tre tavolozze — vedi
 * `researchPdf.ts` per il perche' proprio quei tre. Il .md resta in fondo,
 * sottovoce: e' quello che serve a chi vuole il testo per aprirlo altrove, e
 * toglierlo per fare posto alla novita' sarebbe una perdita travestita da
 * riordino.
 */
const exportOpen = ref(false)
const exportError = ref<string | null>(null)

function openExport(): void {
    exportError.value = null
    exportOpen.value = true
}

const exportBusy = ref<string | null>(null)

const EXPORT_CHOICES = [
    { id: 'report', label: 'research.pdfToneReport', why: 'research.pdfToneReportWhy' },
    { id: 'brief', label: 'research.pdfToneBrief', why: 'research.pdfToneBriefWhy' },
    { id: 'dossier', label: 'research.pdfToneDossier', why: 'research.pdfToneDossierWhy' },
    { id: 'md', label: 'research.pdfMarkdown', why: 'research.pdfMarkdownWhy' },
    // ⛔ EXPORT-06 — le fonti sole, per chi le mette in una bibliografia.
    //   Ultime perche' non producono il rapporto: producono le CITAZIONI, ed
    //   e' un'altra domanda.
    { id: 'bibtex', label: 'research.pdfBibtex', why: 'research.pdfBibtexWhy' },
    { id: 'ris', label: 'research.pdfRis', why: 'research.pdfRisWhy' },
] as const

/** Chi esce come sole fonti, e con quale estensione. */
const SOLO_FONTI: Record<string, string> = { bibtex: 'bib', ris: 'ris' }

async function reportFileId(): Promise<string | null> {
    return current.value
        ? (await import('@/lib/research/researchCard')).talosResearchReportRefOf(current.value)
        : null
}

/** Il nome del file: quello che si legge nella cartella Download fra un mese. */
function exportName(extension: string): string {
    const run = current.value
    return `${run?.title?.trim() || run?.question || 'ricerca'}.${extension}`
}

async function exportAs(choice: string): Promise<void> {
    if (exportBusy.value) return
    const fileId = await reportFileId()
    if (!fileId || !current.value) return
    exportBusy.value = choice
    exportError.value = null
    error.value = null
    try {
        const estensione = SOLO_FONTI[choice]
        if (estensione) {
            // ⛔ La data di lettura è quella dell'esecuzione, non di adesso: un
            //   export fatto fra un mese non deve dire che le pagine sono state
            //   lette fra un mese.
            const letto = current.value?.startedAt ?? new Date().toISOString()
            await controller.research.exportCitations(fileId, choice as 'bibtex' | 'ris', exportName(estensione), letto)
        } else if (choice === 'md') await controller.research.exportReport(fileId, exportName('md'))
        else await controller.research.exportReportPdf(fileId, choice, exportName('pdf'))
        exported.value = true
        exportOpen.value = false
    } catch (failure) {
        // Detto per nome: un PDF che non si e' fatto e un popup che si chiude
        // da solo sono la stessa cosa vista da fuori.
        error.value = t('research.pdfFailed', {
            detail: failure instanceof Error ? failure.message : String(failure),
        })
        exportError.value = error.value
    } finally {
        exportBusy.value = null
    }
}

async function askFollowUp(): Promise<void> {
    const question = followQuestion.value.trim()
    if (question.length === 0 || followBusy.value) return
    followBusy.value = true
    followAnswer.value = null
    try {
        const fileId = await controller.research.followUp(runId.value, question)
        // Read back what was FILED rather than keeping a copy in memory: the
        // answer shown is then literally the one in the Library, verdicts
        // included, and the two cannot disagree.
        followAnswer.value = fileId ? await controller.research.report(fileId) : null
    } catch (failure) {
        error.value = talosResearchFailureText(failure, t)
    } finally {
        followBusy.value = false
    }
}

// The stored number identifies a citation. Rows in the Sources tab already
// use their own array positions and must never be converted a second time.
function citationTitle(number: number): string {
    const source = citationSource(report.value?.sources ?? [], number)?.source
    return source?.title || source?.url || t('research.citationUnavailable')
}

const showReport = computed(() => Boolean(report.value && !statoIncompleto.value && !reportUnreadable.value))
const distribution = computed(() => [
    { verdict: 'yes', count: balance.value.supported },
    { verdict: 'partial', count: balance.value.partial },
    { verdict: 'contested', count: balance.value.contested ?? 0 },
    { verdict: 'no', count: balance.value.unsupported },
    { verdict: 'unchecked', count: balance.value.unchecked },
].filter(item => item.count > 0))

function openClaim(index: number): void {
    void router.push({ name: 'research-claim', params: { id: runId.value, index: String(index) } })
}

function openSource(index: number): void {
    void router.push({ name: 'research-source', params: { id: runId.value, index: String(index) } })
}
// Owner 2026-09-14: scorrendo, il titolo si ripiega nella barra del foglio.
useTalosSheetTitle(() => heading.value)
</script>

<template>
    <TalosMobileScreen :title="t('stations.deepResearchTitle')" data-testid="talos-research-report-screen" edge-to-edge sheet-background>
        <div class="research-report report-page">
            <div class="report-scroll">
                <article class="report-paper" :class="{ 'report-ready': showReport }">
                    <p v-if="loading" role="status" class="report-sub">{{ t('research.loading') }}</p>
                    <p v-else-if="missing" data-testid="talos-research-missing" class="report-box">{{ t('research.missing') }}</p>
                    <template v-else>
                        <header data-testid="talos-research-hero" class="report-hero">
                            <div class="flex items-center justify-between gap-2">
                                <p data-testid="talos-research-say" role="status" class="report-state">
                                    <LoaderCircle v-if="isRunning" class="text-[var(--talos-accent)] animate-spin" aria-hidden="true" />
                                    <CircleCheck v-else-if="showReport" aria-hidden="true" />
                                    <Pause v-else-if="resting" aria-hidden="true" />
                                    <AlertTriangle v-else aria-hidden="true" />
                                    {{ t(say.key, say.params) }}
                                </p>
                                <Button
                                    v-if="showReport"
                                    variant="ghost"
                                    data-testid="talos-research-export"
                                    aria-haspopup="dialog"
                                    :aria-label="t('research.reportExport')"
                                    class="report-control"
                                    @click="openExport"
                                >
                                    <Check v-if="exported" class="size-5" aria-hidden="true" />
                                    <Download v-else class="size-5" aria-hidden="true" />
                                    <span :class="{ 'sr-only': !exported }">{{ exported ? t('research.exported') : t('research.export') }}</span>
                                </Button>
                            </div>
                            <h1 data-talos-sheet-title class="talos-title">{{ heading }}</h1>
                            <p v-if="renamed" data-testid="talos-research-asked-question" class="text-[var(--talos-muted)]">
                                {{ t('research.askedQuestion', { question: current?.question ?? '' }) }}
                            </p>
                            <p data-testid="talos-research-meta" class="report-sub flex flex-wrap items-baseline gap-x-2">
                                <span v-if="showElapsed && elapsed" data-testid="talos-research-elapsed">
                                    {{ ended ? t('research.endedAfter', { elapsed }) : t('research.runningSince', { elapsed }) }}
                                </span>
                                <!-- The separator is its own element so the flex gap
                                     falls on BOTH sides of it. Glued to the text it
                                     read «1 min 14 s  ·2 di 2 sezioni» on the tablet. -->
                                <span v-if="showElapsed && outline.length" aria-hidden="true">·</span>
                                <span v-if="outline.length">{{ t('research.sectionsDone', { done: sectionsDone, total: outline.length }) }}</span>
                                <span v-if="fonti && (showElapsed || outline.length)" aria-hidden="true">·</span>
                                <span v-if="fonti" data-testid="talos-research-meta-fonti">{{ t('research.metaFonti', { count: fonti }) }}</span>
                                <span v-if="token && (showElapsed || outline.length || fonti)" aria-hidden="true">·</span>
                                <span v-if="token" data-testid="talos-research-meta-token">{{ t('research.metaToken', { count: numero(token) }) }}</span>
                            </p>
                        </header>

                        <div v-if="failedSteps.length" data-testid="talos-research-failed-steps" class="flex items-start gap-2 rounded-xl border border-[var(--talos-danger-border)] bg-[var(--talos-danger-soft)] p-3 text-xs leading-5 text-[var(--talos-danger)]">
                            <AlertTriangle class="mt-0.5 size-4 shrink-0" aria-hidden="true" />
                            <div class="min-w-0 flex-1">
                                <p v-if="failedSummary">{{ failedSummary }}</p>
                                <!-- The reason, kept from the station this page replaced:
                                     a count you can do nothing with is not a diagnosis. -->
                                <p
                                    v-for="text in failureReasons"
                                    :key="text"
                                    data-testid="talos-research-step-error"
                                    class="mt-1 break-words"
                                >{{ text }}</p>
                            </div>
                        </div>
                        <!-- ⛔ MB-1 — la pagina dice PERCHE' non c'e' un rapporto.
                             Prima c'era una riga sola, «il rapporto non si riesce a
                             rileggere», e copriva tre situazioni diverse: un file
                             illeggibile, una corsa fermata da un permesso e una che al
                             rapporto non e' mai arrivata. Sono tre riparazioni diverse,
                             quindi sono tre frasi diverse — e quella che si puo'
                             riprendere lo dice. -->
                        <div
                            v-if="statoIncompleto"
                            data-testid="talos-research-incomplete"
                            :data-completion="statoIncompleto"
                            class="flex flex-col gap-2 rounded-xl border border-[var(--talos-warning-border)] bg-[var(--talos-warning-soft)] p-3"
                        >
                            <TalosResearchStatusPill
                                :bucket="statoIncompleto"
                                :label="etichettaStatoIncompleto"
                                test-id="talos-research-incomplete-status"
                            />
                            <p class="text-sm leading-6 text-[var(--talos-text)]">
                                {{ t(`research.completion.${statoIncompleto}.what`) }}
                            </p>
                            <p v-if="puoRiprendere" data-testid="talos-research-incomplete-todo" class="text-sm font-medium leading-6 text-[var(--talos-warning)]">
                                {{ t(`research.completion.${statoIncompleto}.do`) }}
                            </p>
                        </div>

                        <p v-else-if="reportUnreadable" data-testid="talos-research-unreadable" class="rounded-xl border border-[var(--talos-border)] p-3 text-sm text-[var(--talos-muted)]">
                            {{ t('research.reportUnreadable') }}
                        </p>
                        <section v-if="!report || isRunning" class="report-box">
                            <div class="flex flex-wrap items-center justify-between gap-2">
                                <h2>{{ t('research.expectedSections') }}</h2>
                                <!-- One control, and only the one that applies. While it is
                                     draining towards a checkpoint neither does: the pause
                                     has been asked for and there is nothing left to press. -->
                                <Button v-if="isRunning && !resting" data-testid="talos-research-pause" variant="outline" class="report-control" :disabled="busy" @click="pause()">
                                    <Pause class="h-4 w-4" aria-hidden="true" />
                                    {{ t('research.actionPause') }}
                                </Button>
                                <Button v-else-if="!isRunning && !ended" data-testid="talos-research-resume" variant="outline" class="report-control" :disabled="busy" @click="resume()">
                                    <Play class="h-4 w-4" aria-hidden="true" />
                                    {{ t('research.resume') }}
                                </Button>
                            </div>
                            <div v-if="outline.length" class="report-bar" aria-hidden="true">
                                <i v-for="line in outline" :key="line.id" class="flex-1 rounded-full"
                                    :class="line.state === 'done' ? 'bg-[var(--talos-accent)]' : 'bg-[var(--talos-border)]'" />
                            </div>
                        </section>
                        <section v-if="!report && outline.length" data-testid="talos-research-outline">
                            <div
                                v-for="(entry, index) in outline"
                                :key="entry.id"
                                data-testid="talos-research-outline-section"
                                class="report-entry items-start"
                            >
                                <CircleCheck v-if="entry.state === 'done'" class="mt-1 text-[var(--talos-accent)]" aria-hidden="true" />
                                <LoaderCircle v-else-if="entry.state === 'running'" class="mt-1 text-[var(--talos-accent)] animate-spin" aria-hidden="true" />
                                <AlertTriangle v-else-if="entry.state === 'failed'" class="mt-1 text-[var(--talos-danger)]" aria-hidden="true" />
                                <Circle v-else class="mt-1 text-[var(--talos-muted)]" aria-hidden="true" />
                                <div class="min-w-0 flex-1">
                                    <p class="font-semibold"><span class="sr-only">{{ index + 1 }}. </span>{{ entry.question }}</p>
                                    <p data-testid="talos-research-outline-state" class="mt-1 text-xsm"
                                        :class="entry.state === 'failed' ? 'text-[var(--talos-danger)]' : 'text-[var(--talos-muted)]'"
                                    >{{ etichettaSezione(entry) }}</p>
                                </div>
                            </div>
                        </section>
                        <p v-if="!report" data-testid="talos-research-balance-empty" class="report-sub">
                            {{ t('research.balanceEmpty') }}
                        </p>

                        <div class="report-grid">
                            <div v-if="showReport && report" class="report-column">
                                <section v-if="report.summary" class="report-intro">
                                    <h2>{{ t('research.reportSummary') }}</h2>
                                    <p class="whitespace-pre-line">{{ report.summary }}</p>
                                </section>

                                <TalosThemedTabs
                                    surface="research-report"
                                    :model-value="section"
                                    :aria-label="t('research.reportSections')"
                                    @update:model-value="chooseSection"
                                >
                                    <TabsContent value="claims" data-research-section="claims" class="talos-motion-tab-panel">
                                        <p v-if="!report.claims.length" class="report-sub py-4">{{ t('research.reportNoEntries') }}</p>
                                        <button
                                            v-for="(claim, index) in report.claims"
                                            :key="index"
                                            type="button"
                                            data-testid="talos-research-claim"
                                            :data-claim-index="index"
                                            class="talos-pressable report-entry items-center"
                                            @click="openClaim(index)"
                                        >
                                            <span class="min-w-0 flex-1">
                                                <span>{{ claim.text }}</span>
                                                <TalosResearchVerdict class="report-verdict" :support="claim.checks.claimSupported" />
                                            </span>
                                            <ChevronRight class="text-[var(--talos-muted)]" aria-hidden="true" />
                                        </button>
                                    </TabsContent>

                                    <TabsContent value="sources" data-research-section="sources" class="talos-motion-tab-panel">
                                        <p v-if="!report.sources.length" class="report-sub py-4">{{ t('research.reportNoEntries') }}</p>
                                        <button
                                            v-for="(source, index) in report.sources"
                                            :key="index"
                                            type="button"
                                            data-testid="talos-research-source"
                                            :data-source-index="index"
                                            class="talos-pressable report-entry items-center"
                                            @click="openSource(index)"
                                        >
                                            <component :is="source.url ? Globe : FileText" class="text-[var(--talos-muted)]" aria-hidden="true" />
                                            <span class="min-w-0 flex-1">
                                                <bdi class="block font-semibold">{{ source.title || source.url }}</bdi>
                                                <span class="report-sub mt-1 block">
                                                    <template v-if="dominio(source.url)"><bdi>{{ dominio(source.url) }}</bdi> · </template>
                                                    {{ source.publishedAt ? talosPublishedOn(source.publishedAt, locale) : t('research.noDate') }}
                                                </span>
                                                <span class="report-sub block">
                                                    {{ source.obtained === 'snippet' ? t('research.onlySnippet') : t('research.pageRead') }}
                                                    · <span data-testid="talos-research-indipendenza">{{ catenaDi(source.url) }}</span>
                                                </span>
                                            </span>
                                            <ChevronRight class="text-[var(--talos-muted)]" aria-hidden="true" />
                                        </button>
                                    </TabsContent>
                                </TalosThemedTabs>

                                <section v-if="contesa" data-testid="talos-research-contesa-aperta" class="report-box">
                                    <h2>{{ t('research.reportDispute') }}</h2>
                                    <p>{{ contesa.claim.text }}</p>
                                    <p v-if="contesa.claim.checks.supportReason" class="report-sub">{{ contesa.claim.checks.supportReason }}</p>
                                    <p class="report-sub">{{ t('research.dissensoSpiega') }}</p>
                                    <div class="report-passages">
                                        <blockquote>
                                            <strong>{{ t('research.dissensoAFavore') }}</strong>
                                            <p>
                                                <template v-for="(pezzo, dove) in [evidenzia(contesa.claim.passage, contesa.claim.checks.quoteSpan)]" :key="dove">
                                                    {{ pezzo.before }}<mark v-if="pezzo.quote">{{ pezzo.quote }}</mark>{{ pezzo.after }}
                                                </template>
                                            </p>
                                            <bdi class="report-sub">{{ citationTitle(contesa.claim.sourceIndex) }}</bdi>
                                        </blockquote>
                                        <blockquote v-for="(contro, i) in (contesa.claim.checks.opposing ?? [])" :key="contro.url + i">
                                            <strong>{{ t('research.dissensoContro') }}</strong>
                                            <p>
                                                <template v-for="(pezzo, dove) in [evidenzia(contro.passage, contro.span)]" :key="dove">
                                                    {{ pezzo.before }}<mark v-if="pezzo.quote">{{ pezzo.quote }}</mark>{{ pezzo.after }}
                                                </template>
                                            </p>
                                            <bdi class="report-sub">{{ contro.title || contro.url }}</bdi>
                                        </blockquote>
                                    </div>
                                    <Button variant="ghost" data-testid="talos-research-contesa-apri" class="report-link" @click="openClaim(contesa.index)">
                                        {{ t('research.apriLaffermazione') }}
                                        <ChevronRight aria-hidden="true" />
                                    </Button>
                                </section>

                                <section v-if="eccede" data-testid="talos-research-eccede" class="report-box">
                                    <h2>{{ t('research.reportOverreach') }}</h2>
                                    <p>{{ eccede.claim.text }}</p>
                                    <blockquote>
                                        <strong>{{ t('research.passageTitle') }}</strong>
                                        <p>
                                            <template v-for="(pezzo, dove) in [evidenzia(eccede.claim.passage, eccede.claim.checks.quoteSpan)]" :key="dove">
                                                {{ pezzo.before }}<mark v-if="pezzo.quote">{{ pezzo.quote }}</mark>{{ pezzo.after }}
                                            </template>
                                        </p>
                                        <bdi class="report-sub">{{ citationTitle(eccede.claim.sourceIndex) }}</bdi>
                                    </blockquote>
                                    <p class="report-sub">{{ eccede.claim.checks.supportReason }}</p>
                                    <Button variant="ghost" data-testid="talos-research-eccede-apri" class="report-link" @click="openClaim(eccede.index)">
                                        {{ t('research.apriLaffermazione') }}
                                        <ChevronRight aria-hidden="true" />
                                    </Button>
                                </section>
                            </div>

                            <div class="report-column">
                                <section v-if="report" data-testid="talos-research-balance" class="report-box">
                                    <h2 class="flex flex-wrap items-center gap-x-3 gap-y-1">
                                        <span class="text-3xl font-semibold tracking-tight tabular-nums">{{ solidity === null ? '—' : `${solidity}%` }}</span>
                                        <span class="text-md">{{ t('research.reportStrength') }}</span>
                                    </h2>
                                    <div
                                        v-if="balance.total"
                                        data-testid="talos-research-barra"
                                        class="report-bar"
                                        role="img"
                                        :aria-label="t('research.barraLegenda', {
                                            supported: balance.supported,
                                            partial: balance.partial,
                                            contested: balance.contested ?? 0,
                                            unsupported: balance.unsupported,
                                            unchecked: balance.unchecked,
                                        })"
                                    >
                                        <i v-for="item in distribution" :key="item.verdict" :data-verdict="item.verdict" :style="{ flex: item.count }" />
                                    </div>
                                    <div data-testid="talos-research-standing" :class="distribution.length ? 'report-legend' : 'report-sub'">
                                        <span v-for="item in distribution" :key="item.verdict" :data-verdict="item.verdict" aria-hidden="true">
                                            {{ t(`research.support.${item.verdict}`) }} <b>{{ item.count }}</b>
                                        </span>
                                        <span :class="{ 'sr-only': distribution.length }">
                                            {{ t('research.standing', {
                                                supported: balance.supported,
                                                total: balance.total,
                                                partial: balance.partial,
                                                contested: balance.contested ?? 0,
                                                unsupported: balance.unsupported,
                                                unchecked: balance.unchecked,
                                            }) }}
                                        </span>
                                    </div>
                                    <p class="report-sub">
                                        <template v-if="judge">{{ t('research.verifiedByLead') }} <bdi data-testid="talos-research-judge" class="font-mono">{{ judge }}</bdi></template>
                                        <template v-else>{{ t('research.notVerified') }}</template>
                                    </p>
                                    <div v-if="fidelity" data-testid="talos-research-fedelta" class="mt-3 border-t border-[var(--talos-border)] pt-3">
                                        <h2>{{ t('research.fedeltaTitolo') }}</h2>
                                        <p v-if="!fidelity.verified" data-testid="talos-research-fedelta-assente" class="mt-2 text-xsm leading-5 text-[var(--talos-muted)]">
                                            {{ t('research.fedeltaNonVerificata') }}
                                        </p>
                                        <dl v-else class="report-measures mt-3">
                                            <div v-for="misura in misure" :key="misura.chiave" :data-testid="`talos-research-fedelta-${misura.chiave}`">
                                                <dt class="text-xsm leading-5 text-[var(--talos-muted)]">{{ misura.nome }}</dt>
                                                <dd class="text-base font-semibold tabular-nums text-[var(--talos-text)]">{{ misura.valore }}</dd>
                                                <dd class="text-xsm leading-5 text-[var(--talos-muted)]">{{ misura.spiega }}</dd>
                                            </div>
                                        </dl>
                                        <p
                                            v-if="fidelity.measuredAt"
                                            data-testid="talos-research-fedelta-data"
                                            class="mt-3 text-xsm leading-5 text-[var(--talos-muted)]"
                                        >{{ t('research.fedeltaMisurataIl', { quando: fidelity.measuredAt.slice(0, 10) }) }}</p>
                                    </div>
                                </section>

                                <section v-if="registro.summary.total" data-testid="talos-research-registro" class="report-ledger">

                                    <h2>
                                        <button
                                            type="button"
                                            data-testid="talos-research-registro-apri"
                                            class="talos-pressable flex min-h-12 w-full items-center gap-2 text-left"
                                            :aria-expanded="registroAperto"
                                            @click="registroAperto = !registroAperto"
                                        >
                                            <ListChecks class="size-5 shrink-0" aria-hidden="true" />
                                            <span class="flex-1">{{ t('research.registroTitolo') }}</span>
                                            <span class="sr-only">{{ registroAperto ? t('research.registroChiudi') : t('research.registroApri') }}</span>
                                            <ChevronDown class="size-5 shrink-0" :class="{ 'rotate-180': registroAperto }" aria-hidden="true" />
                                        </button>
                                    </h2>
                                    <p data-testid="talos-research-registro-sommario" class="mt-1 text-xsm leading-5 tabular-nums text-[var(--talos-muted)]">
                                        {{ t('research.registroSommario', {
                                            total: registro.summary.total,
                                            search: registro.summary.search,
                                            read: registro.summary.read,
                                            verify: registro.summary.verify,
                                            worked: durataLavoro,
                                        }) }}
                                        <template v-if="registro.summary.failed">
                                            · {{ t('research.registroFalliti', { failed: registro.summary.failed }) }}
                                        </template>
                                        <template v-if="registro.summary.interrupted">
                                            · {{ t('research.registroInterrotti', { interrupted: registro.summary.interrupted }) }}
                                        </template>
                                    </p>

                                    <ol v-if="registroAperto" data-testid="talos-research-registro-passi" class="mt-2 space-y-1">
                                        <li
                                            v-for="passo in registro.entries"
                                            :key="passo.id"
                                            class="flex flex-wrap items-baseline justify-between gap-x-3 border-t border-[var(--talos-border)] pt-1 text-xsm leading-5"
                                        >
                                            <span class="min-w-0 flex-[1_1_10em] text-[var(--talos-text)]">
                                                {{ nomePasso(passo.id, passo.kind) }}
                                                <span v-if="passo.attempts > 1" class="text-[var(--talos-muted)]">· {{ t('research.registroTentativi', { attempts: passo.attempts }) }}</span>
                                                <span v-if="passo.error" class="block break-words text-[var(--talos-danger)]">{{ talosResearchReason(passo.error, t) }}</span>
                                            </span>
                                            <span class="min-w-0 tabular-nums text-[var(--talos-muted)]">
                                                {{ passo.duration ?? t('research.registroInCorso') }}
                                                <!-- Ha lasciato qualcosa, o ha solo girato: e' la
                                                     riga che nel 2026-08-03 chiuse una caccia di
                                                     ore, e resta anche senza la sua sezione. -->
                                                <template v-if="passoSalvato(passo.id)"> · {{ t('research.stepSaved') }}</template>
                                            </span>
                                        </li>
                                    </ol>
                                </section>

                                <template v-if="showReport">
                                    <section class="report-box">
                                        <h2>{{ t('research.reportCheckTitle') }}</h2>
                                        <div v-if="recheckStanding" data-testid="talos-research-recheck-result" role="status">
                                            <dl class="report-results" aria-hidden="true">
                                                <div><dt>{{ t('research.reportIntact') }}</dt><dd>{{ recheckStanding.intact }}</dd></div>
                                                <div><dt>{{ t('research.reportChanged') }}</dt><dd>{{ recheckStanding.changed }}</dd></div>
                                                <div><dt>{{ t('research.reportUnavailable') }}</dt><dd>{{ recheckStanding.unreachable }}</dd></div>
                                            </dl>
                                            <span class="sr-only">
                                                {{ t('research.recheckLine', {
                                                    total: recheckStanding.total,
                                                    intact: recheckStanding.intact,
                                                    changed: recheckStanding.changed,
                                                    unreachable: recheckStanding.unreachable,
                                                }) }}
                                            </span>
                                            <p class="report-sub mt-2">{{ t('research.recheckStillReadable') }}</p>
                                        </div>
                                        <p v-else class="report-sub">{{ t('research.reportCheckNote') }}</p>
                                        <div
                                            v-if="storia.length > 1"
                                            data-testid="talos-research-tenuta-nel-tempo"
                                            class="mt-3 border-t border-[var(--talos-border)] pt-3"
                                        >
                                            <p class="text-xsm font-medium text-[var(--talos-muted)]">{{ t('research.tenutaNelTempo') }}</p>
                                            <div
                                                v-for="passo in storia"
                                                :key="passo.at"
                                                data-testid="talos-research-tappa"
                                                class="mt-2 flex flex-wrap items-baseline gap-x-2 gap-y-1"
                                            >
                                                <span class="min-w-0 font-mono text-xsm tabular-nums text-[var(--talos-muted)]">{{ quandoTappa(passo.at) }}</span>
                                                <span class="min-w-0 flex-[1_1_8em] text-xsm leading-5 text-[var(--talos-muted)]">
                                                    {{ passo.primo
                                                        ? t('research.tenutaPrima', { standing: passo.passagesStanding, total: passo.passagesStanding + passo.passagesLost })
                                                        : t('research.tenutaCambio', { changed: passo.changed, unreachable: passo.unreachable, lost: passo.passagesLost }) }}
                                                </span>
                                                <span class="font-mono text-xsm tabular-nums text-[var(--talos-text)]">{{ percento(passo.tenuta) }}</span>
                                                <span
                                                    v-if="passo.delta !== null && Math.round(passo.delta * 100) !== 0"
                                                    class="min-w-0 text-right font-mono text-xsm tabular-nums text-[var(--talos-muted)]"
                                                >{{ passo.delta > 0 ? '+' : '−' }}{{ Math.abs(Math.round(passo.delta * 100)) }}%</span>
                                            </div>
                                            <p class="mt-2 text-xsm leading-5 text-[var(--talos-muted)]">{{ t('research.tenutaSuiPassaggi') }}</p>
                                        </div>
                                        <Button data-testid="talos-research-recheck" variant="outline" class="report-control" :disabled="rechecking" @click="runRecheck()">
                                            <RotateCcw class="size-4" aria-hidden="true" />
                                            {{ rechecking ? t('research.rechecking') : t('research.recheck') }}
                                        </Button>
                                    </section>

                                    <section class="report-box">
                                        <h2>{{ t('research.followUpTitle') }}</h2>
                                        <p class="report-sub">{{ t('research.followUpNote') }}</p>
                                        <div class="flex items-center gap-2">
                                            <input
                                                ref="followField"
                                                v-model="followQuestion"
                                                type="text"
                                                data-testid="talos-research-followup"
                                                :placeholder="t('research.reportQuestion')"
                                                :aria-label="t('research.followUpTitle')"
                                                class="min-h-12 min-w-0 flex-1 rounded-xl border border-[var(--talos-border)] bg-[var(--talos-background)] px-3 text-md"
                                                @keyup.enter="askFollowUp()"
                                            >
                                            <Button data-testid="talos-research-followup-send" class="report-control report-primary disabled:opacity-100" :disabled="followBusy" @click="askFollowUp()">
                                                <LoaderCircle v-if="followBusy" class="size-5 animate-spin" aria-hidden="true" />
                                                <ArrowUp v-else class="size-5" aria-hidden="true" />
                                                <span class="sr-only">{{ followBusy ? t('research.followUpAsking') : t('research.followUpSend') }}</span>
                                            </Button>
                                        </div>
                                        <p v-if="followAnswer" data-testid="talos-research-followup-answer" role="status" class="border-t border-[var(--talos-border)] pt-3">
                                            {{ followAnswer.summary }}
                                            <TalosResearchVerdict v-for="(claim, at) in followAnswer.claims" :key="at" class="report-verdict" :support="claim.checks.claimSupported" />
                                        </p>
                                    </section>
                                </template>
                            </div>
                        </div>
                        <p v-if="error" :hidden="exportOpen" role="alert" data-testid="talos-research-report-error" class="report-error">
                            {{ error }}
                        </p>
                    </template>
                </article>
            </div>

            <footer v-if="showReport && !loading && !missing" class="report-footer">
                <Button data-testid="talos-research-followup-jump" variant="outline" class="report-control" @click="followField?.focus()">
                    <CircleHelp class="size-5" aria-hidden="true" />
                    {{ t('research.reportQuestion') }}
                </Button>
                <Button data-testid="talos-research-open-chat" class="report-control report-primary" :disabled="openingChat" @click="openChat()">
                    <MessageSquarePlus class="size-5" aria-hidden="true" />
                    {{ openingChat ? t('research.openingChat') : t('research.reportChat') }}
                </Button>
            </footer>
        </div>

        <TalosMobileConfirmDialog
            v-if="exportOpen"
            :title="t('research.reportExport')"
            :description="t('research.reportExportNote')"
            @close="exportOpen = false"
        >
            <div class="research-report report-exports">
                <p v-if="exportError" role="alert" class="report-error">{{ exportError }}</p>
                <template v-for="choice in EXPORT_CHOICES" :key="choice.id">
                    <h3 v-if="choice.id === 'report' || choice.id === 'bibtex'" class="mt-3 text-sm font-semibold">
                        {{ t(choice.id === 'report' ? 'research.reportFiles' : 'research.reportReferences') }}
                    </h3>
                    <button
                        type="button"
                        :data-testid="`talos-research-export-${choice.id}`"
                        :disabled="exportBusy !== null"
                        class="talos-pressable report-entry items-center disabled:opacity-60"
                        @click="exportAs(choice.id)"
                    >
                        <span class="report-format">{{ choice.id === 'md' ? 'MD' : SOLO_FONTI[choice.id]?.toUpperCase() ?? 'PDF' }}</span>
                        <span class="min-w-0 flex-1">
                            <strong>{{ exportBusy === choice.id ? t('research.pdfBuilding') : t(choice.label) }}</strong>
                            <span class="report-sub mt-1 block">{{ t(choice.why) }}</span>
                        </span>
                        <ChevronRight class="text-[var(--talos-muted)]" aria-hidden="true" />
                    </button>
                </template>
            </div>
            <template #footer>
                <Button variant="ghost" class="research-report report-control" :disabled="exportBusy !== null" @click="exportOpen = false">
                    {{ t('common.cancel') }}
                </Button>
            </template>
        </TalosMobileConfirmDialog>
    </TalosMobileScreen>
</template>
