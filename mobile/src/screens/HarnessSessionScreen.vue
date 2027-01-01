<script setup lang="ts">
/**
 * Harness UI (24/8) — the "detail". Era un trampolino: `window.location.assign()`
 * verso il mockup statico, una navigazione top-level VERA che usciva dalla SPA.
 * L'owner l'ha bocciato guardandolo girare: «l'harness deve essere collegato al
 * resto delle schermate esattamente come il resto delle funzioni» — e aveva
 * ragione, l'ho verificato io stesso lo stesso giorno: il tasto Indietro dentro
 * il mockup non tornava alla SPA e non usciva dall'app (la SPA registra un suo
 * `backButton` col plugin App di Capacitor per la propria navigazione interna;
 * il trampolino distruggeva quel contesto JS uscendo dalla pagina, e Capacitor
 * dice esplicitamente che senza un listener attivo il comportamento nativo di
 * serie resta disattivo — provato con adb keyevent 4, non ipotizzato).
 *
 * Owner approvato 24/8 dopo ricerca web (≥5 fonti, docs+repo): il mockup ora
 * vive in uno SHADOW ROOT dentro QUESTA schermata — nessuna navigazione fuori
 * dalla SPA, quindi la STESSA cronologia Vue Router già verificata su
 * `/memoria` (Indietro → `/`) funziona qui senza bisogno di codice apposta.
 * Lo shadow DOM isola lo stile del mockup dal resto dell'app (e viceversa) —
 * la ragione per cui esiste, non un iframe (la CSP ha `frame-src 'none'`,
 * intatta: lo shadow DOM non ne ha bisogno).
 *   - Vue, Web Components: https://vuejs.org/guide/extras/web-components.html
 *   - Vue, Custom Elements API: https://vuejs.org/api/custom-elements
 *   - "Capacitor doesn't support Shadow DOM?" (letto per intero: era un import
 *     CSS ES2023 non supportato, non lo shadow DOM in sé — Ionic lo usa
 *     ovunque nella stessa WebView): https://forum.ionicframework.com/t/capacitor-doesnt-support-shadow-dom/245510
 *   - Martin Fowler, Micro Frontends (confine di mount/unmount netto, pulizia
 *     dei listener): https://martinfowler.com/articles/micro-frontends.html
 *   - PagerDuty, embedded apps — il pattern "funzione distruttore" che
 *     app.js espone qui come `window.__talosHarnessDestroy`:
 *     https://www.pagerduty.com/eng/react-embedded-apps/
 *   - bryanvaz/vue-custom-element-shadow-examples,
 *     EranGrin/vue-web-component-wrapper (quest'ultimo integra Vue Router):
 *     esempi reali dello stesso schema Vue + shadow DOM.
 *
 * `<link rel="stylesheet">` dentro lo shadow root, non CSS inline: i 10
 * `@font-face` del mockup usano percorsi RELATIVI (`./fonts/*.woff2`) — il
 * link a `/harness-ui/styles.css?build=...` li risolve rispetto al file vero;
 * del testo CSS iniettato a mano risolverebbe rispetto al documento
 * sbagliato. La query usa il build id AVM: un aggiornamento APK non può
 * riaccoppiare HTML nuovo e CSS/JS rimasti nella cache WebView. `app.js` resta
 * un file vero caricato con `<script src>` (mai inline/eval: `script-src
 * 'self'` nella CSP non ha `'unsafe-inline'`).
 *
 * `talosHarnessUiAvailable()` verificato qui, non solo alla sidebar: la
 * rotta resta raggiungibile da un URL diretto anche quando la voce di
 * navigazione è nascosta.
 *
 * ⛔ 28/8 — l'`:id` non seleziona più una delle cinque sessioni demo
 * canoniche: seleziona una sessione REALE (`@/lib/harness/codiceSessions`,
 * la stessa tabella on-device di Chat, local-first — vedi
 * [[mobile-app-local-first-requirement]]), oppure il valore sentinella
 * `'new'` — uno stato di BOZZA senza riga ancora creata, mostrato come un
 * composer vuoto invece del mockup. La sessione vera nasce solo al primo
 * invio (`submitCodePrompt`), mai al solo tocco del bottone "Nuova": un
 * bottone che crea subito una riga vuota e mai usata sarebbe un fantasma
 * nella lista, esattamente il difetto che Chat ha già corretto una volta
 * per il proprio "Nuova chat" (`ensureActiveSession` in `stores/chat.ts`).
 * Ciò che resta demo, dichiaratamente: cosa succede DENTRO una sessione
 * (il mockup incorporato sotto) — non ancora un motore reale, ricollegato
 * in un giro a parte.
 */
import { computed, defineAsyncComponent, h, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import type { PluginListenerHandle } from '@capacitor/core'
import { Keyboard } from '@capacitor/keyboard'
import { CircleAlert, ShieldCheck } from '@lucide/vue'
import { useTalosI18n } from '@/i18n'
import { applicaStileClassico, seguiLinguaClassico } from '@/components/codice/stileClassico'
import TalosMobileScreen from '@/components/shell/TalosMobileScreen.vue'
import TalosMobileComposer from '@/components/chat/TalosMobileComposer.vue'
import type { TalosMobileModelProfileView } from '@/components/chat/mobileChatTypes'
import { TALOS_APP_BUILD } from '@/lib/appBuild'
import { createCodiceSession, findCodiceSession } from '@/lib/harness/codiceSessions'
import { ricordaSessioneClassica } from '@/lib/harness/r4/ultimaSessioneAperta'
import {
    listCodiceNotes, createCodiceNote, updateCodiceNote, deleteCodiceNote,
    listCodiceTasks, createCodiceTask, setCodiceTaskStatus, updateCodiceTask, deleteCodiceTask,
    searchCodiceMemories, createCodiceMemory, updateCodiceMemoryByTitle, deleteCodiceMemoryByTitle,
    listCodiceLibraryEntries, readCodiceLibraryDoc, renameCodiceLibraryFile, deleteCodiceLibraryFile,
    searchCodiceLibrary, readCodiceLibraryFileOrigin,
    listCodiceResearch, readCodiceResearchReport, talosImpostaAccessoLibreriaDelCodice,
} from '@/lib/harness/codiceDati'
import type { TalosLocalChatSession } from '@/repositories/chatRepository'
import type { TalosPassoDelRiepilogo, TalosVoceDelCodice } from '@/lib/chat/riepilogoDeiPassi'
import {
    announceTalosHarnessUiComposerAction,
    dismissTalosHarnessUiTransientLayers,
    selectTalosHarnessUiSession,
    setTalosHarnessUiKeyboardOpen,
    setTalosHarnessUiEffort,
    setTalosHarnessUiModel,
    submitTalosHarnessUiPrompt,
    talosHarnessUiTransientLayersActive,
} from '@/lib/harnessUiBridge'
import { useTalosOverlayBack } from '@/composables/useTalosOverlayBack'
import { talosHarnessUiAvailable } from '@/services/harnessUi'
import { avviaServerHarnessConChiaveProvider, talosCodiceInCasa, talosTerminaleDisponibile } from '@/lib/harness/terminalePonte'
import { caricaProfiliModelloCodice } from '@/lib/harness/codiceModelProfiles'
import { TALOS_DEFAULT_MODEL_LAB_PREFERENCES } from '@/lib/modelLabContracts'
import { useSettingsStore } from '@/stores/settings'
import { clampMobileEffortFor, type TalosMobileEffortLevel } from '@/lib/mobileEffort'
import type { TalosMobileCommandId } from '@/lib/mobileCommandRegistry'
/**
 * ⭐⭐⭐ 2/9 — "Migliora prompt" (piano §14.3/§15.6, R5): stessi pezzi
 * indipendenti già riusati per il catalogo modelli
 * (codiceModelProfiles.ts) — vincolo CODE-COMPOSER-SINGLE-SOURCE-01,
 * questa schermata resta indipendente dal composable di chat regolare.
 * `runTalosMobilePromptEnhancement`/`talosMobileHttpTransport` sono
 * funzione/const esportate a sé, indipendenti da quel composable
 * quanto `caricaProfiliModelloCodice` lo è già.
 */
import { talosMobileHttpTransport } from '@/lib/chat/httpTransport'
import { providerAdapterFor } from '@/lib/chat/providerRegistry'
import { getProviderEndpoint } from '@/services/providerEndpointStore'
import { getProviderKey } from '@/services/secureKeyStore'
import {
    runTalosMobilePromptEnhancement,
    type TalosMobilePromptEnhancementResult,
} from '@/lib/chat/promptEnhancement'
import type { TalosMobileProviderModel } from '@/lib/chat/providerContracts'
import { TALOS_PROMPT_ENHANCER_DEFAULT_DEPTH } from '@/lib/chat/promptEnhancerDepth'
import { talosHarnessUiApiBase } from '@/lib/harness/harnessUiApiBase'
import { apriEventiServerCodice, intestazioniServerCodice } from '@/lib/harness/harnessUiSegreto'
import { custodeGiriCodice } from '@/lib/harness/custodeGiriCodice'
import {
    apriArtefattoCodice, salvaArtefattoCodice, statoArtefattoCodice, type ContestoArtefattoCodice,
} from '@/lib/harness/harnessUiArtefatti'
import { avvisaSePonteStaccato, leggiStatoPonteCodice } from '@/lib/harness/avvisoPonteCodice'
import { useTalosMobileToasts } from '@/stores/toasts'
/**
 * ⭐ B1-14 — owner 23/09: «attiva la dettatura anche in codice». Gli STESSI
 * pezzi che usa `ChatScreen.vue` (composable, politica della lingua, stop
 * della voce): due microfoni con regole diverse a seconda di dove li premi
 * sono il difetto che la barra e la chat hanno già avuto una volta (11/08).
 * Solo la dettatura: la risposta a voce (`useTalosRispostaAVoce`) resta
 * della chat.
 */
import { talosDictationFallbackKey, useTalosMobileDictation } from '@/composables/useTalosMobileDictation'
import { useTalosSpeech } from '@/composables/useTalosSpeech'
import { resolveTalosDictationLanguageTag, talosRilevamentoAcceso } from '@/lib/dictationPolicy'
/**
 * ⭐ B1-12 — il modello scelto si scrive sulla riga della sessione, nella
 * STESSA colonna (`active_model_profile_id`) con cui la chat ricorda il
 * modello di ogni conversazione (`stores/chat.ts`, `setActiveModelProfile`).
 * Stesso singleton di `codiceSessions.ts`: nessuna seconda connessione.
 */
import { productionChatRepository } from '@/repositories/productionChatRepositorySingleton'

const TALOS_HARNESS_UI_BASE = '/harness-ui'
const TALOS_HARNESS_UI_BUILD_QUERY = `?build=${encodeURIComponent(TALOS_APP_BUILD)}`

function harnessUiAssetUrl(fileName: 'index.html' | 'styles.css' | 'app.js'): string {
    return `${TALOS_HARNESS_UI_BASE}/${fileName}${TALOS_HARNESS_UI_BUILD_QUERY}`
}

const route = useRoute()
const router = useRouter()
/** ⛔ ERRCOD (30/09/2026): serve a `__talosHarnessHostOpen('pick-model')` — la scheda d'errore apre il selettore dei modelli. */
const codeComposer = ref<{ openModelPicker(): void } | null>(null)

/**
 * ⛔ ERRCOD (30/09/2026) — l'UNICO pulsante della scheda d'errore del Codice, quando il rimedio sta fuori dal Codice.
 * Le rotte sono quelle che l'app usa già: `settings-models-providers` (`mobileRoutes.ts`), la sessione nuova come il
 * pulsante «Nuova» di `HarnessScreen.vue`. Un bersaglio sconosciuto non fa niente: la scheda non ne manda.
 */
function apriDallaSchedaErrore(bersaglio: string): void {
    if (bersaglio === 'provider-keys') void router.push({ name: 'settings-models-providers' })
    else if (bersaglio === 'new-session') void router.push({ name: 'harness-session', params: { id: 'new' } })
    else if (bersaglio === 'pick-model') codeComposer.value?.openModelPicker()
}
const { t, tTesto, locale } = useTalosI18n()
const settings = useSettingsStore()
// ⛔ Quinta revisione privacy 0.1.54: la Library negata nelle impostazioni vale anche per il Codice classico
talosImpostaAccessoLibreriaDelCodice(() => settings.state.shell?.library_access ?? 'ask')
const toasts = useTalosMobileToasts()

const available = talosHarnessUiAvailable()
/*
 * ⛔⛔⛔ 29/8, owner dal vivo: "non hai rispettato la regola vincolante di
 * ispezionare tutti gli screenshot... nella schermata principale c'è
 * ancora tutto il component mockup. Invece la schermata principale deve
 * esattamente come la schermata principale della chat mostrare il logo,
 * la scritta Talos, il messaggio di benvenuto, puoi usare esattamente
 * lo stesso component." Prima: lo stato BOZZA (isDraft, sotto) mostrava
 * solo `t('harness.draftHint')` — una riga di testo muto, non il
 * trattamento TALOS che Chat usa per la stessa situazione (nessuna
 * conversazione ancora). Stesso componente esatto di ChatScreen.vue
 * (import async, stesso fallback sincrono per il primo frame — nessuna
 * variante inventata qui).
 */
const TalosWelcomeTitleFallback = () => h(
    'h1',
    { class: 'talos-welcome-title' },
    t('chat.welcomeHeadline'),
)
const TalosWelcomeTitle = defineAsyncComponent({
    loader: () => import('@/components/chat/TalosWelcomeTitle.vue'),
    loadingComponent: TalosWelcomeTitleFallback,
    errorComponent: TalosWelcomeTitleFallback,
    delay: 0,
    suspensible: false,
})
useTalosOverlayBack(
    () => { dismissTalosHarnessUiTransientLayers() },
    talosHarnessUiTransientLayersActive,
)
const sessionId = computed(() => String(route.params.id ?? ''))
/**
 * The 'new' sentinel: a DRAFT, no row created yet. HarnessScreen.vue's
 * "New" button navigates here; sending the FIRST message is what actually
 * creates the session (see `submitCodePrompt` below) — the button and a
 * direct send both end on this exact path, by construction, not by
 * special-casing one or the other.
 */
const isDraft = computed(() => sessionId.value === 'new')
const loadedSession = ref<TalosLocalChatSession | null>(null)
const sessionResolving = ref(true)

async function resolveSession(): Promise<void> {
    sessionResolving.value = true
    if (isDraft.value) {
        loadedSession.value = null
        sessionResolving.value = false
        return
    }
    loadedSession.value = await findCodiceSession(sessionId.value)
    sessionResolving.value = false
    // ⛔ Riga 22 sul Pad (09/12/2026): senza r4 è questa la schermata del Codice; la sessione mostrata si riapre al prossimo avvio
    if (loadedSession.value) void ricordaSessioneClassica(loadedSession.value.id)
    // Il catalogo può essere arrivato PRIMA della sessione (vanno in parallelo
    // al montaggio): la scelta ricordata si applica a chi arriva per secondo.
    applicaModelloRicordato()
}

const hostEl = ref<HTMLDivElement | null>(null)

/**
 * ⭐ Riga 300 (Pad 08/12/2026, D2) — «Riepilogo dei passi» nel Codice. Il tocco sulla riga dei passi di app.js apriva il suo
 * riquadro centrale («7 AZIONI»: dall'inizio dell'uscita, sotto la barra di stato, in italiano nell'app inglese). Ora app.js chiama
 * il ponte `__talosHarnessRiepilogoPassi` e si apre il foglio dell'app, lo stesso della chat (bozzetto approvato): filtri,
 * +N/−N con l'anteprima del diff, l'uscita dei comandi, il dettaglio con le ultime 40 righe. Modello e foglio si caricano al tocco.
 */
const TalosMobileRiepilogoPassi = defineAsyncComponent(() => import('@/components/chat/TalosMobileRiepilogoPassi.vue'))
const riepilogoCodice = ref<TalosPassoDelRiepilogo[] | null>(null)
let apriFileDelCodice: ((percorso: string) => void) | null = null
async function passiDelCodice(voci: unknown): Promise<TalosPassoDelRiepilogo[]> {
    const { talosPassiDelCodice } = await import('@/lib/chat/riepilogoDeiPassi')
    return talosPassiDelCodice(Array.isArray(voci) ? voci as TalosVoceDelCodice[] : [])
}
const ponteRiepilogo = {
    apri(voci: unknown, azioni?: { apriFile?: (percorso: string) => void }): void {
        apriFileDelCodice = typeof azioni?.apriFile === 'function' ? azioni.apriFile : null
        void passiDelCodice(voci).then((passi) => { riepilogoCodice.value = passi })
    },
    /** Mentre il foglio è aperto, i passi nuovi del giro; chiuso, niente (un aggiornamento non riapre). */
    aggiorna(voci: unknown): void {
        void passiDelCodice(voci).then((passi) => { if (riepilogoCodice.value) riepilogoCodice.value = passi })
    },
    /** Riga 300: parole e conti della pillola dei passi di app.js, quelli della pillola della chat (`talosPillolaDelCodice`). */
    async frase(voci: unknown) {
        // app.js sets these words with textContent: `tTesto`, or «&&» arrives as «&amp;&amp;» (Pad 09/12/2026)
        const { talosPillolaDelCodice } = await import('@/components/chat/TalosMobileRiepilogoPillola.vue')
        return talosPillolaDelCodice(Array.isArray(voci) ? voci as TalosVoceDelCodice[] : [], tTesto, locale.value)
    },
}
/** Solo un percorso dentro la cartella della sessione (relativo, senza «..»): il visore di app.js legge da lì. */
function percorsoApribileDelCodice(percorso: string): string | null {
    if (!apriFileDelCodice || !percorso || /^(?:[\\/]|[A-Za-z]:)/u.test(percorso) || percorso.split(/[\\/]/u).includes('..')) return null
    return percorso
}
function apriFileDalRiepilogo(percorso: string): void {
    riepilogoCodice.value = null
    apriFileDelCodice?.(percorso)
}
const composerDockEl = ref<HTMLDivElement | null>(null)
const loading = ref(true)
const loadError = ref(false)
const codePrompt = ref('')
/** True only for the brief async window between the first send on a DRAFT and the route landing on the real session id. */
const creatingSession = ref(false)
/** Set right before the draft→real route replace; forwarded to the freshly-mounted mockup once `mountMockup()` succeeds. */
let pendingFirstPrompt: string | null = null
/** ⭐⭐⭐ 28/8 — il modello scelto AL MOMENTO dell'invio (mai riletto più tardi: la persona potrebbe averlo cambiato nel frattempo). */
let pendingFirstPromptModello: string | null = null
/** ⭐⭐⭐ 2/9 — gemello di `pendingFirstPromptModello` per il picker Planner: l'esecutore scelto AL MOMENTO dell'invio, stesso motivo. */
let pendingFirstPromptModelloEsecutore: string | null = null
const codeModelProfileId = ref('')

/*
 * ⭐ B1-14 — la dettatura del Codice, filo per filo come `ChatScreen.vue`:
 * il dettato si compone sulla bozza catturata all'avvio (`base`), le parziali
 * passano dalla stessa strada della tastiera (`updateCodePrompt`), la lingua
 * viene dalle impostazioni della voce, e chi parla tace prima di ascoltare.
 * ⛔ `allowedLanguages` resta il predefinito del composable (nessuna): in
 * chat lo fornisce `useTalosRispostaAVoce`, che qui non si porta.
 */
const codeDictationDraftBefore = ref('')
const parlaSubito = () => useTalosSpeech()
const codeDictation = useTalosMobileDictation({
    // N12: come in chat, la dettatura del Codice può usare il motore locale (Parakeet).
    motoreLocale: true,
    base: () => codePrompt.value,
    onTranscript: (text) => { updateCodePrompt(text) },
    language: () => resolveTalosDictationLanguageTag(settings.state.voice.dictation_language),
    // ⛔ Il rilevamento si accende solo in automatico, come in chat.
    autoLanguage: () => talosRilevamentoAcceso(settings.state.voice.dictation_language),
    zittisci: () => parlaSubito().stop('il Codice apre il microfono'),
    errorMessage: (code) => t(`chat.dictationErrors.${code}`),
    // N12: il riconoscimento sul dispositivo non ha finito; il testo che resta è quello del riconoscitore di sistema.
    onFallback: (code) => toasts.push({ message: t(talosDictationFallbackKey(code)), durationMs: 6000 }),
})

/** Solo il pezzo NUOVO, come in chat: la bozza è nascosta dalla barra mentre si parla. */
const codeTrascrizioneViva = computed(() => {
    const ora = codePrompt.value
    const prima = codeDictationDraftBefore.value
    return ora.startsWith(prima) ? ora.slice(prima.length).trim() : ora.trim()
})

async function toggleCodeDictation(): Promise<void> {
    if (codeDictation.status.value === 'idle') codeDictationDraftBefore.value = codePrompt.value
    await codeDictation.toggle()
}

/** Butta via quello che si è detto e rimette il campo com'era. */
function discardCodeDictation(): void {
    codeDictation.cancel()
    codePrompt.value = codeDictationDraftBefore.value
}

/** ⭐ Chiude la dettatura e manda, in un gesto solo. */
async function onSendCodeDictation(): Promise<void> {
    // N12: col motore locale il testo GIUSTO arriva un attimo dopo lo stop (Parakeet): si aspetta quello, come in chat.
    await codeDictation.finisci()
    await nextTick()
    await submitCodePrompt()
}
/**
 * ⭐⭐⭐ 2/9 — picker Planner (piano §15.6, K): id del profilo esecutore
 * scelto, o `null` per "Automatico" (il kernel usa sempre `codeModelProfileId`
 * sopra). A differenza di `codeModelProfileId` non ha un default che si
 * autoseleziona all'arrivo del catalogo — "Automatico" È il default onesto,
 * non un placeholder in attesa di una scelta.
 */
const codeModelloEsecutoreId = ref<string | null>(null)
const codeEffort = ref<TalosMobileEffortLevel>('high')
const codeThinking = ref(false)
const codeBrowseMode = ref(false)
const codeView = ref('chat')
const codePermission = ref('Workspace write')

/**
 * ⭐⭐⭐ 28/8, "procedi in ordine" punto 4 — sostituisce `CODE_MODEL_PROFILES`
 * (un solo profilo finto, mai esistito davvero: `gpt-5.6-sol`). Popolato
 * da `caricaProfiliModelloCodice()` — stesso catalogo REALE che Chat
 * mostra, scaricato dal vivo dai provider con una chiave configurata.
 *
 * ⛔ Filtrato a `provider === 'openrouter'`, dichiarato non nascosto: il
 * kernel che esegue Codice (`talosHarness.mjs`) chiama SOLO l'API
 * OpenRouter — mostrare un profilo OpenAI/Anthropic diretto qui
 * significherebbe offrire una scelta che il server rifiuterebbe (o,
 * peggio, ignorerebbe in silenzio). OpenRouter da solo resta "qualunque
 * modello di qualunque provider" nel senso che conta: il suo catalogo
 * aggrega GPT/Claude/Gemini/Llama/... sotto una chiave sola. Un kernel
 * multi-provider (chiamare OpenAI/Anthropic direttamente) resta lavoro
 * futuro, non finto qui.
 */
const codeModelProfiles = ref<TalosMobileModelProfileView[]>([])

/**
 * ⭐⭐⭐ 2/9 — "Migliora prompt" (R5): stato reale per il drawer che
 * `TalosMobileComposer.vue` già monta da solo (`TalosMobileEnhancerDrawer`,
 * v-if="enhancerDrawerOpen" — nessuna UI nuova da scrivere qui, il
 * componente esiste già e aspetta solo i props veri). La preferenza
 * modello/effort/depth è GLOBALE (`settings.state.shell.prompt_enhancer`),
 * condivisa con la chat regolare — stesso principio "riuso diretto" di
 * codiceModelProfiles.ts: una preferenza "quale modello riscrive i miei
 * prompt" non ha motivo di divergere fra le due superfici.
 */
const codeEnhancingPrompt = ref(false)
const codePromptEnhancement = ref<TalosMobilePromptEnhancementResult | null>(null)
const codePromptEnhancementError = ref('')
const codeEnhancer = computed(() => settings.state.shell?.prompt_enhancer ?? {
    model: null,
    effort: 'low' as TalosMobileEffortLevel,
    depth: TALOS_PROMPT_ENHANCER_DEFAULT_DEPTH,
})
/** Solo i profili che il picker del composer già mostra — stessa fonte, mai un secondo elenco. */
const codeEnhancerModels = computed(() => codeModelProfiles.value.map((profilo) => ({
    id: profilo.id,
    label: profilo.display_name || profilo.model,
    provider: profilo.provider,
    efforts: profilo.effort_levels ?? [],
})))
async function setCodeEnhancer(patch: Partial<typeof codeEnhancer.value>): Promise<void> {
    await settings.setShell({ prompt_enhancer: { ...codeEnhancer.value, ...patch } })
}

/**
 * ⭐⭐⭐ 2/9 — l'unico pezzo genuinamente NUOVO di questa voce (il resto è
 * riuso): `caricaProfiliModelloCodice()` scarica il catalogo VERO per
 * costruire i profili ma scarta gli oggetti grezzi
 * (`TalosMobileProviderModel`) una volta convertiti in "profilo" —
 * `runTalosMobilePromptEnhancement()` ne vuole uno per davvero (contiene
 * `chatCompatibility`/modalità che il profilo non porta). Ri-scarica SOLO
 * il catalogo del provider richiesto (mai tutti, mai a ogni digitazione:
 * solo quando "Migliora prompt" parte davvero) e trova la voce il cui
 * `id` combacia con `profilo.model` — stessa corrispondenza che
 * mobileModelCatalog.ts usa per costruire il profilo stesso (`model: model.id`).
 */
async function risolviProviderModelPerEnhance(profilo: TalosMobileModelProfileView): Promise<TalosMobileProviderModel | null> {
    const adapter = providerAdapterFor(profilo.provider)
    const [apiKey, endpoint] = await Promise.all([
        getProviderKey(profilo.provider),
        getProviderEndpoint(profilo.provider),
    ])
    try {
        const catalogo = await adapter.listModels({ apiKey, endpoint }, talosMobileHttpTransport)
        return catalogo.models.find((modello) => modello.id === profilo.model) ?? null
    } catch {
        return null
    }
}

function clearCodePromptEnhancement(): void {
    codeEnhancingPrompt.value = false
    codePromptEnhancement.value = null
    codePromptEnhancementError.value = ''
}

async function requestCodeEnhancePrompt(): Promise<void> {
    codeEnhancingPrompt.value = true
    codePromptEnhancement.value = null
    codePromptEnhancementError.value = ''
    const enhancerModelId = codeEnhancer.value.model
    const scelto = enhancerModelId
        ? codeModelProfiles.value.find((profilo) => profilo.id === enhancerModelId) ?? null
        : null
    const profilo = scelto ?? codeModelProfiles.value.find((entry) => entry.id === codeModelProfileId.value) ?? null
    if (!profilo) {
        codeEnhancingPrompt.value = false
        codePromptEnhancementError.value = t('chat.selectCallableModel')
        return
    }
    try {
        const [apiKey, endpoint, providerModel] = await Promise.all([
            getProviderKey(profilo.provider),
            getProviderEndpoint(profilo.provider),
            risolviProviderModelPerEnhance(profilo),
        ])
        const result = await runTalosMobilePromptEnhancement(
            {
                profile: profilo,
                providerModel,
                apiKey,
                endpoint,
                // L'effort dell'enhancer, non quello della sessione Codice —
                // stesso motivo di ChatScreen.vue: riscrivere un prompt non è
                // il compito più difficile della conversazione.
                effort: codeEnhancer.value.effort ?? codeEffort.value,
                thinking: codeThinking.value,
                depth: codeEnhancer.value.depth,
            },
            codePrompt.value,
            talosMobileHttpTransport,
        )
        codePromptEnhancement.value = result
    } catch (error) {
        codePromptEnhancementError.value = error instanceof Error ? error.message : String(error)
    } finally {
        codeEnhancingPrompt.value = false
    }
}

function onCodeEnhanceBlocked(reason: string): void {
    // ⭐ 2/9 — il MOTIVO vero (calcolato dentro TalosMobileComposer.vue
    // stesso: "seleziona un modello", "scrivi un prompt prima") — mai più
    // il toast fisso "Miglioramento non collegato" che non diceva perché.
    toasts.push({ message: reason, durationMs: 5000 })
}

function insertCodeEnhancePrompt(): void {
    const result = codePromptEnhancement.value
    if (!result) return
    const separator = codePrompt.value.trim().length > 0 ? '\n\n' : ''
    codePrompt.value = `${codePrompt.value}${separator}${result.enhanced_prompt}`
    clearCodePromptEnhancement()
}

function replaceCodeEnhancePrompt(): void {
    const result = codePromptEnhancement.value
    if (!result) return
    codePrompt.value = result.enhanced_prompt
    clearCodePromptEnhancement()
}

/**
 * ⭐ 29/8 — owner, dopo un HTTP 429 reale su tencent/hy4-preview: "fai in
 * modo che i modelli caricati per ogni sessione funzionino bene". La
 * selezione sotto NON aveva nessun criterio di affidabilità:
 * `show_in_composer` è vero per QUASI OGNI modello "supportato"
 * (mobileModelCatalog.ts, `!unsupported`) — la scelta di fatto era "il
 * primo della lista", e quella lista si popola da una `Promise.all` fra
 * provider (ordine non deterministico, una gara) più l'ordine che ogni
 * singolo provider restituisce (mai curato per affidabilità — così è
 * arrivato tencent/hy4-preview, rate-limited upstream). Un preferito
 * esplicito — quello che l'owner ha già indicato il 29/8 ("usa come
 * modello d'ora in poi Gemini 37 Flash"), id reale verificato su
 * OpenRouter — vince quando è fra i profili scoperti; altrimenti resta
 * il comportamento di sempre (show_in_composer, poi il primo), mai un
 * blocco se assente.
 */
const MODELLO_PREFERITO_DEFAULT = 'google/gemini-3.7-flash'

/**
 * ⭐⭐⭐ 2/9 — il valore di ritorno (`riuscito`) esiste per
 * refreshCodeModels() qui sotto: senza di lui il toast "Modelli
 * aggiornati" sarebbe vero solo per il caso comune e falso ogni volta
 * che il catch sotto interviene — lo stesso genere di messaggio che
 * dichiara un successo non avvenuto che questa fase intera esiste per
 * eliminare. Il chiamante al mount (sotto, `void caricaModelliCodice()`)
 * ignora il ritorno di proposito: lì un fallimento silenzioso è già
 * onesto, perché non c'è nessun toast ad affermare il contrario.
 */
async function caricaModelliCodice(): Promise<boolean> {
    let riuscito = true
    try {
        const tutti = await caricaProfiliModelloCodice(settings.state.model_lab ?? TALOS_DEFAULT_MODEL_LAB_PREFERENCES)
        codeModelProfiles.value = tutti.filter((profilo) => profilo.provider === 'openrouter')
    } catch (error) {
        console.warn('[codice] caricamento profili modello fallito:', error)
        codeModelProfiles.value = []
        riuscito = false
    }
    applicaModelloRicordato()
    if (!codeModelProfiles.value.some((profilo) => profilo.id === codeModelProfileId.value)) {
        // ⭐ Owner 23/09: prima del predefinito, l'ultimo modello scelto nel Codice —
        // solo se è ancora nel catalogo, mai un id che il server rifiuterebbe.
        const ultimo = settings.state.shell.codice_model
        if (ultimo && codeModelProfiles.value.some((profilo) => profilo.id === ultimo)) codeModelProfileId.value = ultimo
    }
    if (!codeModelProfiles.value.some((profilo) => profilo.id === codeModelProfileId.value)) {
        const preferito = codeModelProfiles.value.find((profilo) => profilo.model === MODELLO_PREFERITO_DEFAULT && profilo.status !== 'disabled')
            ?? codeModelProfiles.value.find((profilo) => profilo.show_in_composer)
            ?? codeModelProfiles.value[0]
        codeModelProfileId.value = preferito?.id ?? ''
    }
    return riuscito
}

/**
 * ⭐ B1-12 — MISURATO sul Pad il 23/09: scelto GLM 5.3 Flash, riaprendo la
 * sessione il Codice tornava a Gemini 3.7 Flash. La scelta viveva solo in
 * `codeModelProfileId`, che nasce vuoto a ogni montaggio.
 *
 * ⇒ Il modello ricordato dalla sessione vince, ma SOLO se è ancora nel
 * catalogo: un id sparito lascia decidere `caricaModelliCodice()` (il
 * predefinito Gemini, poi il primo), mai una stringa che il server
 * rifiuterebbe. Open WebUI chiede la stessa cosa per le sue chat (issue
 * #27672, «remember per-chat model», letto il 23/09/2026).
 */
function applicaModelloRicordato(): void {
    const ricordato = loadedSession.value?.active_model_profile_id ?? null
    if (!ricordato) return
    if (!codeModelProfiles.value.some((profilo) => profilo.id === ricordato)) return
    codeModelProfileId.value = ricordato
}

/**
 * ⛔ Si scrive solo ciò che la persona SCEGLIE (o con cui manda il primo
 * messaggio): l'autoselezione di un ripiego non si consacra a preferenza —
 * la lezione di `chatController.ts` del 13/08 (ByteDance nel compositore).
 * Un salvataggio fallito non toglie la scelta fatta: lo si dice e basta.
 */
async function ricordaModelloSessione(idSessione: string, idModello: string): Promise<void> {
    try {
        const aggiornata = await productionChatRepository.updateSession(idSessione, { active_model_profile_id: idModello })
        if (loadedSession.value?.id === idSessione) loadedSession.value = aggiornata
    } catch (error) {
        console.warn('[codice] salvataggio del modello della sessione fallito:', error)
        toasts.push({
            message: t('chat.composerPreferencesSaveFailed', { detail: error instanceof Error ? error.message : String(error) }),
            durationMs: 5000,
        })
    }
}

function selectCodeModel(idModello: string): void {
    codeModelProfileId.value = idModello
    // ⭐ Owner 23/09: la scelta della persona diventa il punto di partenza delle sessioni nuove.
    void settings.setShell({ codice_model: idModello }).catch((error: unknown) => {
        console.warn('[codice] salvataggio dell’ultimo modello fallito:', error)
    })
    const sessione = loadedSession.value
    // Nella BOZZA non c'è ancora una riga: il modello si scrive quando nasce.
    if (isDraft.value || !sessione) return
    void ricordaModelloSessione(sessione.id, idModello)
}

/**
 * Il profilo VERO dietro `codeModelProfileId` — `undefined` quando
 * ancora nessun catalogo è stato caricato, o il provider scelto non ha
 * (più) un profilo OpenRouter valido: `startRealSessionFromMessage`
 * legge questo per decidere se mandare un `modello` esplicito o lasciare
 * il default del server (mai una stringa a caso).
 */
const codeModeloSelezionato = computed(() => codeModelProfiles.value.find((profilo) => profilo.id === codeModelProfileId.value)?.model ?? null)
/** NOME-MODELLO-01 (25/09/2026): il nome del profilo scelto, che la pagina del Codice mostra al posto della sigla. */
const codeNomeModello = computed(() => codeModelProfiles.value.find((profilo) => profilo.id === codeModelProfileId.value)?.display_name ?? null)
// ⭐ AUT-2 (24/09): a ogni cambio di modello, anche il Codice incorporato lo sa (le Automazioni partono con questo).
watch(codeModeloSelezionato, (modello) => { setTalosHarnessUiModel(modello, codeNomeModello.value) })
/*
 * ⭐ RAG-COD (24/09/2026, owner «collegarla»): il livello che il giro del Codice usa davvero — quello del composer,
 * regolato sui livelli veri del modello scelto (GLM 5.3: niente «off», un livello non supportato scende). `null` per un
 * modello senza livelli: nessun `reasoning`, il predefinito del server, come prima.
 */
const codeEffortDelGiro = computed<TalosMobileEffortLevel | null>(() => {
    const profilo = codeModelProfiles.value.find((entry) => entry.id === codeModelProfileId.value) ?? null
    if (!profilo?.effort_levels?.length) return null
    return clampMobileEffortFor(profilo, codeEffort.value)
})
// A ogni cambio (livello o modello) anche la sessione aperta lo prende; all'aggancio no (sotto): la sessione tiene il suo.
watch(codeEffortDelGiro, (livello) => { setTalosHarnessUiEffort(livello, true) })

/**
 * ⭐⭐⭐ 2/9 — gemello di `codeModeloSelezionato` per il picker Planner:
 * `null` quando `codeModelloEsecutoreId` è `null` ("Automatico", il caso
 * comune) O quando l'id scelto non risolve più a un profilo valido (stesso
 * ripiego onesto del modello principale — mai una stringa a caso).
 */
const codeModelloEsecutoreSelezionato = computed(() => {
    if (codeModelloEsecutoreId.value === null) return null
    return codeModelProfiles.value.find((profilo) => profilo.id === codeModelloEsecutoreId.value)?.model ?? null
})
const codeCanSend = computed(() => codePrompt.value.trim().length > 0 && !creatingSession.value)

let scriptEl: HTMLScriptElement | null = null
let mounted = false
const keyboardListeners: PluginListenerHandle[] = []
let composerLayoutObserver: ResizeObserver | null = null

async function retainKeyboardListener(registration: Promise<PluginListenerHandle>): Promise<void> {
    try {
        const handle = await registration
        if (!mounted) {
            await handle.remove()
            return
        }
        keyboardListeners.push(handle)
    } catch {
        // Harness remains usable without the enhancement; visualViewport is
        // retained by the static runtime as the browser fallback.
    }
}

async function attachKeyboardBridge(): Promise<void> {
    await Promise.all([
        retainKeyboardListener(Keyboard.addListener(
            'keyboardWillShow',
            () => {
                setTalosHarnessUiKeyboardOpen(true)
                void nextTick(syncComposerLayout)
            },
        )),
        retainKeyboardListener(Keyboard.addListener(
            'keyboardWillHide',
            () => {
                setTalosHarnessUiKeyboardOpen(false)
                void nextTick(syncComposerLayout)
            },
        )),
    ])
}

async function detachKeyboardBridge(): Promise<void> {
    setTalosHarnessUiKeyboardOpen(false)
    const listeners = keyboardListeners.splice(0)
    await Promise.allSettled(listeners.map((listener) => listener.remove()))
}

function syncComposerClearance(): void {
    const host = hostEl.value
    const dock = composerDockEl.value
    if (!host || !dock) return
    const navVisible = !document.body.classList.contains('keyboard-open')
        && (window.innerWidth <= 780 || window.innerHeight <= 500)
    const navClearance = navVisible ? 68 : 0
    host.style.setProperty(
        '--talos-code-composer-clearance',
        `${Math.ceil(dock.getBoundingClientRect().height + navClearance + 12)}px`,
    )
    /*
     * ⛔ COD-AVVISO-01 (owner 13/10/2026, dal Pad): la regione degli avvisi conosceva solo l'altezza del compositore della
     * chat, e nel Codice un avviso finiva SOPRA il testo che si stava scrivendo. Qui si dice quanto spazio occupa dal fondo
     * il compositore del Codice quando si vede (barra di navigazione e tastiera comprese): gli avvisi gli stanno sopra.
     */
    const rettangolo = dock.getBoundingClientRect()
    if (rettangolo.height > 0) {
        document.documentElement.style.setProperty('--talos-code-composer-height', `${Math.max(0, Math.ceil(window.innerHeight - rettangolo.top))}px`)
    } else {
        document.documentElement.style.removeProperty('--talos-code-composer-height')
    }
}

function syncComposerWorkspaceBounds(): void {
    const host = hostEl.value
    const dock = composerDockEl.value
    if (!host || !dock) return
    const workspace = host.shadowRoot?.querySelector<HTMLElement>('.workspace-shell')
    if (!workspace) {
        dock.style.left = '0px'
        dock.style.right = '0px'
        return
    }
    const hostRect = host.getBoundingClientRect()
    const workspaceRect = workspace.getBoundingClientRect()
    dock.style.left = `${Math.max(0, workspaceRect.left - hostRect.left)}px`
    dock.style.right = `${Math.max(0, hostRect.right - workspaceRect.right)}px`
}

function syncComposerLayout(): void {
    syncComposerWorkspaceBounds()
    syncComposerClearance()
}

function observeComposerLayout(): void {
    composerLayoutObserver?.disconnect()
    composerLayoutObserver = null
    const host = hostEl.value
    const dock = composerDockEl.value
    const workspace = host?.shadowRoot?.querySelector<HTMLElement>('.workspace-shell')
    if (!host || !dock || typeof ResizeObserver !== 'function') {
        syncComposerLayout()
        return
    }
    composerLayoutObserver = new ResizeObserver(syncComposerLayout)
    composerLayoutObserver.observe(host)
    composerLayoutObserver.observe(dock)
    if (workspace) composerLayoutObserver.observe(workspace)
    syncComposerLayout()
}

function updateCodePrompt(value: string): void {
    codePrompt.value = value
    if (/@$/.test(value)) announceTalosHarnessUiComposerAction('references')
}

async function submitCodePrompt(): Promise<void> {
    const text = codePrompt.value.trim()
    if (!text || creatingSession.value) return
    // SF5-3, come in chat: un microfono vivo non sopravvive all'invio — una
    // parziale tardiva riporterebbe nel campo il testo appena mandato.
    codeDictation.cancel()
    if (isDraft.value) {
        creatingSession.value = true
        try {
            const created = await createCodiceSession(text)
            // ⭐ B1-12: la sessione nasce col modello con cui è partita, prima
            // di atterrarci — così la rilettura della rotta nuova lo ritrova.
            if (codeModelProfileId.value) await ricordaModelloSessione(created.id, codeModelProfileId.value)
            codePrompt.value = ''
            pendingFirstPrompt = text
            pendingFirstPromptModello = codeModeloSelezionato.value
            pendingFirstPromptModelloEsecutore = codeModelloEsecutoreSelezionato.value
            await router.replace({ name: 'harness-session', params: { id: created.id } })
        } finally {
            creatingSession.value = false
        }
        return
    }
    if (!submitTalosHarnessUiPrompt(text, codeModeloSelezionato.value ?? undefined, codeModelloEsecutoreSelezionato.value ?? undefined)) return
    codePrompt.value = ''
}

function announceCodeComposerAction(action: string): void {
    announceTalosHarnessUiComposerAction(action)
}

/*
 * ⭐⭐⭐ 2/9 — "refresh-models" era nella tabella mockup del composer
 * (piano §14.3): il tasto "Aggiorna" del picker modello non faceva
 * nulla di reale, solo un toast finto ("Nessuna discovery di rete
 * eseguita"). caricaModelliCodice() (sopra, già la fonte VERA del
 * picker — vincolo CODE-COMPOSER-SINGLE-SOURCE-01: questa schermata
 * resta indipendente dal composable di chat regolare, mai importato
 * qui) fa esattamente ciò che "Aggiorna" promette: richiama i
 * provider configurati e ripopola codeModelProfiles col catalogo
 * vero. L'annuncio al bridge resta (stesso toast di sempre), ma solo
 * DOPO che il refresh vero è finito — mai un "fatto" prima del fatto.
 */
async function refreshCodeModels(): Promise<void> {
    const riuscito = await caricaModelliCodice()
    announceCodeComposerAction(riuscito ? 'refresh-models' : 'refresh-models-failed')
}

function selectCodeCommand(command: TalosMobileCommandId): void {
    if (command === 'send_message') { void submitCodePrompt(); return }
    if (command === 'open_browse') {
        codeBrowseMode.value = true
        announceCodeComposerAction('browse')
        return
    }
    if (command === 'open_context_vault') { void router.push({ name: 'context' }); return }
    if (command === 'open_model_center') { void router.push({ name: 'settings-models' }); return }
    if (command === 'open_doctor') { void router.push({ name: 'doctor' }); return }
    if (command === 'open_notes') { void router.push({ name: 'notes' }); return }
    if (command === 'open_tasks') { void router.push({ name: 'tasks' }); return }
    // 28/8: real navigation to the draft route, same path the sidebar's
    // "New" button uses — was `codePrompt.value = ''` (cleared text, no
    // session), a much weaker stand-in from when sessions were still demo.
    if (command === 'new_session') { void router.push({ name: 'harness-session', params: { id: 'new' } }); return }
    announceCodeComposerAction(command)
}

function returnToHarnessList(): void {
    void router.push({ name: 'harness' })
}

/** Vedi la nota d'apertura: pulisce solo ciò che sopravvive al componente
 * (i due ascoltatori su `window`/`visualViewport` — lo shadow root e i suoi
 * due ascoltatori interni muoiono da soli con l'host). */
function teardown(): void {
    ;(window as unknown as { __talosHarnessDestroy?: () => void }).__talosHarnessDestroy?.()
    delete (window as unknown as { __talosHarnessRoot?: unknown }).__talosHarnessRoot
    delete (window as unknown as { __talosHarnessHost?: unknown }).__talosHarnessHost
    delete (window as unknown as { __talosHarnessHostBack?: unknown }).__talosHarnessHostBack
    delete (window as unknown as { __talosHarnessHostViewChange?: unknown }).__talosHarnessHostViewChange
    delete (window as unknown as { __talosHarnessHostPermissionChange?: unknown }).__talosHarnessHostPermissionChange
    delete (window as unknown as { __talosHarnessHostOpen?: unknown }).__talosHarnessHostOpen
    delete (window as unknown as { __talosHarnessApiBase?: unknown }).__talosHarnessApiBase
    delete (window as unknown as { __talosHarnessIntestazioni?: unknown }).__talosHarnessIntestazioni
    delete (window as unknown as { __talosHarnessApriEventi?: unknown }).__talosHarnessApriEventi
    delete (window as unknown as { __talosHarnessArtefatto?: unknown }).__talosHarnessArtefatto
    delete (window as unknown as { __talosHarnessRichiediDato?: unknown }).__talosHarnessRichiediDato
    delete (window as unknown as { __talosHarnessLocale?: unknown }).__talosHarnessLocale
    delete (window as unknown as { __talosHarnessRiepilogoPassi?: unknown }).__talosHarnessRiepilogoPassi
    riepilogoCodice.value = null
    scriptEl?.remove()
    scriptEl = null
}

/**
 * ⭐⭐⭐ 28/8 — trovato SUL DEVICE, non ipotizzato: `avviaServerHarness`
 * (nativo) torna `ok:true` non appena il COMANDO DI LANCIO è partito
 * (`setsid node ... &`, exitCode 0) — non quando il server ha finito di
 * caricare le sue dipendenze e si è messo davvero in ascolto sulla
 * porta. Un primo messaggio inviato subito dopo un avvio a freddo
 * arrivava a un server non ancora pronto: "Avvio non riuscito: Failed
 * to fetch", riprodotto e catturato PRIMA di scrivere questa cura (mai
 * assunto). Il commento sul lato nativo lo dichiarava già: "quella
 * prova è compito del chiamante, via un secondo giro" — questo È quel
 * secondo giro. Intervallo fisso breve (non backoff esponenziale con
 * jitter: quello serve contro il "thundering herd" di MOLTI client
 * verso lo stesso server, qui è un solo telefono che interroga se
 * stesso — ricerca 28/8), tetto basso perché un avvio reale impiega
 * meno di un secondo una volta che il processo esiste (misurato nel
 * ledger FASE-5-EXECUTION-PLANE).
 */
async function attendiServerHarnessPronto(tentativiMassimi = 15, intervalloMs = 300): Promise<boolean> {
    /*
     * ⛔⛔ SEC70-REG-01 (30/09/2026, regressione del 70-A vista sul Pad): il server vuole il suo segreto anche qui, e
     * senza rispondeva 401 a tutti i 15 tentativi — il toast «non è riuscito ad avviare il suo terminale» con il
     * server acceso. Il server appena (ri)avviato ha un segreto nuovo: si rilegge subito (`rinnova`), aspettando il
     * file quanto l'attesa intera, e di nuovo su un 401 (il file di prima c'era ancora).
     */
    let intestazioni = await intestazioniServerCodice({ rinnova: true, attesaMs: tentativiMassimi * intervalloMs })
    for (let tentativo = 0; tentativo < tentativiMassimi; tentativo += 1) {
        try {
            const risposta = await fetch(`${talosHarnessUiApiBase()}/api/v1/health`, { cache: 'no-store', headers: intestazioni })
            if (risposta.ok) return true
            if (risposta.status === 401) intestazioni = await intestazioniServerCodice({ rinnova: true, attesaMs: 0 })
        } catch {
            // Non ancora in ascolto — si riprova, non si registra un errore
            // per un tentativo che ci si aspetta possa fallire.
        }
        await new Promise((resolve) => { window.setTimeout(resolve, intervalloMs) })
    }
    return false
}

/**
 * ⭐⭐⭐ 28/8, "procedi in ordine" punto 3 — un messaggio reale (item 3) vuole
 * un server harness-ui reale già in ascolto (item 2, ledger
 * FASE-5-EXECUTION-PLANE): senza questa chiamata, il PRIMO messaggio di
 * una sessione nuova (`pendingFirstPrompt` più sotto, inoltrato SENZA che
 * la persona tocchi niente altro) arriverebbe a un server ancora spento.
 * Idempotente lato nativo (`avviaServerHarness`, pid file + `kill -0`,
 * device-verificato) — chiamarla a ogni mount non ripete staging/push se
 * il server è già vivo. Solo debug: `talosTerminaleDisponibile()` è la
 * stessa domanda già usata altrove per questo plugin (non esiste in
 * release).
 *
 * ⭐⭐⭐ 3/9 — owner, item 13 aggiunto di persona alla coda (item 13, non
 * uno dei 12 di avm-03: "deve essere segnalato in
 * modo più fluido possibile"): PRIMA questa funzione tornava sempre
 * `void` e ogni fallimento (plugin assente, avvio fallito, mai pronto
 * entro il tetto) finiva SOLO in `console.warn` — nessuna persona lo
 * vede mai. Chi usava Codice scopriva il problema più a valle, da un
 * errore di rete grezzo verso un server mai partito ("technical, non
 * deve succedere" — owner). Ricerca fatta: la formula guida per un
 * messaggio di connessione è [cosa] + [perché, se utile] + [come si
 * risolve], mai il gergo tecnico — l'esempio da NON fare, citato per
 * contrasto, è proprio "the network location cannot be reached"
 * (UX Content Collective, error-message guides, 2026). Il chiamante
 * (mountMockup più sotto) legge questo esito e mostra un avviso in
 * linguaggio naturale — "cosa" è onesto (il motore su cui gira Codice
 * non è partito), "come" è l'UNICO rimedio che si può promettere in
 * buona fede: riaprire l'app. Nessun secondo tentativo automatico
 * inventato, nessun interruttore che non esiste — sarebbe un'istruzione
 * falsa quanto l'errore tecnico che sostituisce.
 */
/**
 * ⛔ F4 (14/10/2026): il server acceso è quello dentro l'app (`dove: 'casa'`, `TalosTerminalPlugin.avviaServerHarness`)? Solo
 * allora Node è nostro figlio e un giro lungo ha bisogno del custode; sulla strada del ponte il server non dipende dall'app.
 */
let serverInCasa: Promise<boolean> = Promise.resolve(false)

async function avviaServerHarnessSeDisponibile(): Promise<{ ok: boolean, motivoInterno: string | null }> {
    if (!talosTerminaleDisponibile()) return { ok: false, motivoInterno: 'plugin-assente' }
    try {
        const avvio = avviaServerHarnessConChiaveProvider()
        serverInCasa = avvio.then((esito) => esito.ok && esito.dove === 'casa', () => false)
        const esito = await avvio
        if (!esito.ok) {
            console.warn('[harness-ui] avvio server non riuscito:', esito.motivo, esito.stderr)
            return { ok: false, motivoInterno: esito.motivo || 'avvio-fallito' }
        }
        const pronto = await attendiServerHarnessPronto()
        if (!pronto) {
            console.warn('[harness-ui] server avviato ma non risponde entro il tetto di attesa')
            return { ok: false, motivoInterno: 'timeout-avvio' }
        }
        return { ok: true, motivoInterno: null }
    } catch (error) {
        console.warn('[harness-ui] avvio server: eccezione', error)
        return { ok: false, motivoInterno: 'eccezione' }
    }
}

/**
 * ⭐⭐⭐ 30/8 — il PONTE verso Note/Attività/Memoria/Libreria per il kernel
 * dell'harness. Owner: quei sistemi esistono già, maturi e testati
 * (`@/lib/tools/toolset.ts`), il difetto era che il kernel (talosHarness.mjs,
 * un processo Node SEPARATO, avviato via ADB shell — mai lo stesso UID
 * dell'app, mai un accesso diretto all'SQLite privato) non li ha mai potuti
 * raggiungere. Stesso schema di `__talosHarnessApiBase`/`__talosHarnessHostBack`
 * sopra: una funzione piantata su `window` PRIMA di eseguire app.js, che vive
 * nello STESSO realm JS di questa schermata (shadow DOM, non un iframe — vedi
 * la nota d'apertura del file) e quindi può chiamare `codiceDati.ts` diretto,
 * senza toccare il composable dell'intera chat (CODE-COMPOSER-SINGLE-SOURCE-01
 * ne vieta anche solo il nome scritto qui — vedi `codiceDati.ts` per il
 * perché).
 *
 * Il kernel la raggiunge indirettamente: emette un evento AG-UI
 * (`DataRequested`, session-registry.mjs), app.js lo vede e chiama QUESTA
 * funzione, poi POSTa il risultato a `.../data` — lo stesso schema
 * richiesta/risposta già costruito per l'approvazione "On request"
 * (richiediApprovazione/rispondiApprovazione), riusato qui per i dati invece
 * che per un sì/no.
 *
 * ⭐ 30/8 — estesa dalla prima fetta (solo `notes_list`) a tutta la
 * famiglia Note/Attività/Memoria/Libreria/Ricerca (quest'ultima SOLO
 * in lettura, vedi `codiceDati.ts`). Ogni `tipo` qui sotto ha una spiegazione esatta di
 * `args` in `session-registry.mjs` (dove viene impacchettato) — questa
 * funzione si limita a spacchettarlo e chiamare `codiceDati.ts`, zero
 * logica propria. Un `tipo` non riconosciuto RIFIUTA (mai un `[]`
 * silenzioso che si legge come "nessuna nota" quando in realtà è
 * "questo tipo non è ancora collegato") — stesso principio di
 * `CIECO non è FALLITO` già in memoria.
 */
async function talosHarnessRichiediDato(tipo: string, args: unknown): Promise<unknown> {
    if (tipo === 'notes_list') return listCodiceNotes()
    if (tipo === 'notes_create') return createCodiceNote(args as { title: string, content: string })
    if (tipo === 'notes_update') {
        const { id, patch } = args as { id: string, patch: { title?: string, content?: string } }
        return updateCodiceNote(id, patch)
    }
    if (tipo === 'notes_delete') return deleteCodiceNote((args as { id: string }).id)
    if (tipo === 'tasks_list') return listCodiceTasks()
    if (tipo === 'tasks_create') return createCodiceTask(args as { title: string, description: string | null, priority: 'low' | 'normal' | 'high' })
    if (tipo === 'tasks_complete') {
        const { id, status } = args as { id: string, status: 'todo' | 'doing' | 'done' }
        return setCodiceTaskStatus(id, status)
    }
    if (tipo === 'tasks_update') {
        const { id, patch } = args as { id: string, patch: { title?: string, description?: string | null, priority?: 'low' | 'normal' | 'high' } }
        return updateCodiceTask(id, patch)
    }
    if (tipo === 'tasks_delete') return deleteCodiceTask((args as { id: string }).id)
    if (tipo === 'memory_search') return searchCodiceMemories((args as { query: string }).query)
    if (tipo === 'memory_write') return createCodiceMemory(args as { title: string, content: string })
    if (tipo === 'memory_update') {
        const { title, patch } = args as { title: string, patch: { title?: string, content?: string } }
        return updateCodiceMemoryByTitle(title, patch)
    }
    if (tipo === 'memory_delete') return deleteCodiceMemoryByTitle((args as { title: string }).title)
    if (tipo === 'library_list') return listCodiceLibraryEntries()
    if (tipo === 'library_read') return readCodiceLibraryDoc((args as { id: string }).id)
    if (tipo === 'library_rename') {
        const { id, name } = args as { id: string, name: string }
        return renameCodiceLibraryFile(id, name)
    }
    if (tipo === 'library_delete') return deleteCodiceLibraryFile((args as { id: string }).id)
    if (tipo === 'library_search') {
        const { query, limit } = args as { query: string, limit?: number }
        return searchCodiceLibrary(query, limit)
    }
    if (tipo === 'library_file_origin') return readCodiceLibraryFileOrigin((args as { id: string }).id)
    if (tipo === 'research_list') return listCodiceResearch()
    if (tipo === 'research_read') return readCodiceResearchReport((args as { id: string }).id)
    throw new Error(`tipo di dato non collegato all'harness: "${tipo}"`)
}

async function mountMockup(): Promise<void> {
    const host = hostEl.value
    if (!host) return
    loading.value = true
    loadError.value = false
    teardown()
    try {
        // Parte SUBITO, in parallelo col caricamento locale di HTML/CSS/script
        // (che non dipende dal server): si aspetta il suo esito solo più giù,
        // appena prima di inoltrare un eventuale primo messaggio in sospeso.
        const serverPronto = avviaServerHarnessSeDisponibile()
        // ⭐⭐⭐ 3/9 — reagisce al fallimento SENZA bloccare il montaggio (stesso
        // motivo del commento sopra: l'interfaccia parte comunque, dai soli
        // asset locali). `.then` invece di un secondo `await` — un avviso in
        // linguaggio naturale appena l'esito è noto, che ci sia o no un
        // messaggio in sospeso da inoltrare (quel caso specifico è già
        // coperto più sotto, ma riaprire una sessione ESISTENTE senza scrivere
        // nulla non passava mai da lì: restava silenzioso fino al primo
        // errore di rete grezzo).
        serverPronto.then(async (esito) => {
            if (esito.ok) return
            // ⛔ Seen on the Pad (12/09/2026): with the bridge OFF this toast stacked
            // under the entry warning, and its advice («close and reopen TALOS»)
            // is wrong for that case — the entry warning already says what to
            // switch on. One snackbar at a time (Material, snackbars & toasts,
            // read 12/09/2026): this one only when the bridge is NOT the reason.
            if ((await leggiStatoPonteCodice()) === 'staccato') return
            toasts.push({ message: t('harness.bridgeNotConnected'), durationMs: 6000 })
        })
        const html = await fetch(harnessUiAssetUrl('index.html'), { cache: 'no-cache' }).then((response) => {
            if (!response.ok) throw new Error(`harness-ui index.html: ${response.status}`)
            return response.text()
        })
        // Un secondo giro sulla STESSA schermata (id diverso, istanza Vue
        // riusata) non può richiamare attachShadow — è permesso una volta
        // sola per elemento. Riusa quello che c'è, ripulito, invece di
        // presumere che sia sempre il primo giro.
        const shadowRoot = host.shadowRoot ?? host.attachShadow({ mode: 'open' })
        shadowRoot.replaceChildren()
        // Owner 24/8, dopo aver VISTO il mockup incorporato: due sidebar allo
        // stesso tempo ("un casino") — quella vera di TALOS (chat, sempre
        // presente su tablet: TalosTabletSidebar.vue, F6, "Claude split-view
        // pattern") e quella propria del mockup (sessioni), con
        // branding/campanella duplicati. Cercato lo stato dell'arte: l'App
        // Shell possiede layout E navigazione, il "remote" incorporato non
        // porta la sua — "critical for avoiding multiple navigation
        // components rendering simultaneously" (micro-frontends.tech). Fuse
        // in una sola: questa classe fa scomparire SOLO il pannello sessioni
        // del mockup quando è incorporato — `:host(.talos-embedded)` in
        // styles.css, lo stesso schema `:host()` condizionale citato da MDN
        // per "la stessa web component, comportamento diverso dato dal
        // genitore". Sfogliare le sessioni resta un tocco via
        // `HarnessScreen.vue` (nativo, già costruito), non un secondo
        // pannello persistente in competizione col vero. L'apertura diretta
        // del file (`harness-ui/index.html` da solo, per la revisione
        // design) non porta MAI questa classe: resta il mockup completo di
        // Codex, invariato.
        host.classList.add('talos-embedded')

        const link = document.createElement('link')
        link.rel = 'stylesheet'
        link.href = harnessUiAssetUrl('styles.css')
        shadowRoot.appendChild(link)

        // `index.html` finisce con <script src="app.js"> — saltato qui,
        // aggiunto sotto come elemento tracciato a parte (per poterlo
        // rimuovere allo smontaggio). Uno script arrivato via DOMParser è
        // comunque marcato "già eseguito" dallo spec e non partirebbe
        // spostandolo: escluderlo evita solo una fetch ridondante e inerte.
        const parsed = new DOMParser().parseFromString(html, 'text/html')
        while (parsed.body.firstChild) {
            const node = parsed.body.firstChild
            if (node.nodeName === 'SCRIPT') { node.remove(); continue }
            shadowRoot.appendChild(node)
        }

        applicaStileClassico(shadowRoot, t('models.deviceCapacityTitle'), t('harness.readOnlyPreview'))

        // Pianta i puntatori PRIMA di eseguire app.js: le sue $/$$/ROOT()/HOST()
        // di primo livello li leggono appena lo script parte.
        ;(window as unknown as { __talosHarnessRoot?: unknown }).__talosHarnessRoot = shadowRoot
        ;(window as unknown as { __talosHarnessHost?: unknown }).__talosHarnessHost = host
        ;(window as unknown as { __talosHarnessHostBack?: () => void }).__talosHarnessHostBack = returnToHarnessList
        ;(window as unknown as { __talosHarnessHostViewChange?: (view: string) => void })
            .__talosHarnessHostViewChange = (view) => { codeView.value = view }
        ;(window as unknown as { __talosHarnessHostPermissionChange?: (permission: string) => void })
            .__talosHarnessHostPermissionChange = (permission) => { codePermission.value = permission }
        // ⛔ ERRCOD (30/09/2026): i rimedi della scheda d'errore che vivono fuori dal Codice (app.js, `eseguiAzioneErrore`).
        ;(window as unknown as { __talosHarnessHostOpen?: (bersaglio: string) => void })
            .__talosHarnessHostOpen = apriDallaSchedaErrore
        ;(window as unknown as { __talosHarnessApiBase?: string }).__talosHarnessApiBase = talosHarnessUiApiBase()
        // ⛔⛔ 70-A (30/09/2026): il segreto del server del Codice (lo crea il server, lo legge il ponte adb) e il flusso
        // degli eventi con la libreria `eventsource`, che manda l'intestazione. Vedi harnessUiSegreto.ts.
        ;(window as unknown as { __talosHarnessIntestazioni?: typeof intestazioniServerCodice })
            .__talosHarnessIntestazioni = (opzioni) => intestazioniServerCodice(opzioni)
        // ⛔ F4 (14/10/2026, owner «Notifica solo mentre lavora»): lo stesso flusso dice al custode quando un giro comincia e
        // finisce; da RunStarted a RunFinished/RunError il servizio in primo piano tiene viva l'app e il suo Node. Chiuso il
        // flusso (uscita, cambio di sessione, app dietro) la fine la vede il nativo: vedi custodeGiriCodice.ts.
        ;(window as unknown as { __talosHarnessApriEventi?: typeof apriEventiServerCodice })
            .__talosHarnessApriEventi = (url) => {
                const flusso = apriEventiServerCodice(url)
                custodeGiriCodice.osserva(url, flusso, {
                    titolo: loadedSession.value?.title || t('navigation.harness'),
                    testo: t('harness.keeperWorking'),
                    rotta: loadedSession.value ? `/harness/${encodeURIComponent(loadedSession.value.id)}` : '/harness', inCasa: () => serverInCasa,
                })
                return flusso
            }
        // ⛔⛔ 70-B (30/09/2026 notte, owner «Riuso della chat»): la scheda dell'artefatto apre la finestra isolata della
        // chat e salva nella Libreria con la via della chat. Vedi harnessUiArtefatti.ts.
        // ⛔ OSS-70B-1/3 (30/09/2026 notte): `salva` aggiunge la sessione aperta (id e titolo come nell'elenco) alla
        // sessione del server che arriva da app.js; `stato` dice se la stessa pagina è già nella Libreria.
        ;(window as unknown as { __talosHarnessArtefatto?: {
            apri: typeof apriArtefattoCodice
            salva: (id: string, titolo: string, contesto?: ContestoArtefattoCodice) => ReturnType<typeof salvaArtefattoCodice>
            stato: typeof statoArtefattoCodice
        } }).__talosHarnessArtefatto = {
            apri: (id, titolo) => apriArtefattoCodice(id, titolo),
            salva: (id, titolo, contesto) => salvaArtefattoCodice(id, titolo, {
                sessioneServer: contesto?.sessioneServer ?? null,
                // ⛔ E7 (01/10/2026): il modello del giro, dall'evento dell'artefatto.
                modello: contesto?.modello ?? null,
                sessione: loadedSession.value ? { id: loadedSession.value.id, titolo: loadedSession.value.title } : null,
            }),
            stato: (id) => statoArtefattoCodice(id),
        }
        ;(window as unknown as { __talosHarnessRichiediDato?: (tipo: string, args: unknown) => Promise<unknown> })
            .__talosHarnessRichiediDato = talosHarnessRichiediDato
        // ⭐ 4/9 — LEDGER §79, owner: la lingua di Codice deve seguire quella
        // dell'app (oggi era fissa in inglese). Letta una sola volta qui: a
        // sessione aperta app.js cambia lingua dal prossimo ingresso in Codice;
        // le etichette native la seguono subito (`seguiLinguaClassico`).
        ;(window as unknown as { __talosHarnessLocale?: string }).__talosHarnessLocale = locale.value
        ;(window as unknown as { __talosHarnessRiepilogoPassi?: typeof ponteRiepilogo }).__talosHarnessRiepilogoPassi = ponteRiepilogo

        await new Promise<void>((resolve, reject) => {
            const script = document.createElement('script')
            script.src = harnessUiAssetUrl('app.js')
            script.addEventListener('load', () => resolve())
            script.addEventListener('error', () => reject(new Error('harness-ui app.js: load error')))
            scriptEl = script
            shadowRoot.appendChild(script)
        })
        const selection = loadedSession.value
        if (!selection || !selectTalosHarnessUiSession({ id: selection.id, title: selection.title })) {
            throw new Error('harness-ui session selection unavailable')
        }
        // ⭐ AUT-2 (24/09): il Codice incorporato conosce da subito il modello scelto qui, non solo al primo invio.
        setTalosHarnessUiModel(codeModeloSelezionato.value, codeNomeModello.value)
        // ⭐ RAG-COD: e il livello di ragionamento, per le sessioni nuove; quella aperta tiene il suo finché non lo cambi.
        setTalosHarnessUiEffort(codeEffortDelGiro.value, false)
        // Draft→real transition: the message that CREATED this session was
        // typed before the mockup existed to receive it — forward it now,
        // the one time the mockup is freshly mounted for this session.
        if (pendingFirstPrompt) {
            await serverPronto // il messaggio chiama un server VERO ora (item 3): deve essere in ascolto prima
            const toSend = pendingFirstPrompt
            const modelloDaInviare = pendingFirstPromptModello
            const modelloEsecutoreDaInviare = pendingFirstPromptModelloEsecutore
            pendingFirstPrompt = null
            pendingFirstPromptModello = null
            pendingFirstPromptModelloEsecutore = null
            submitTalosHarnessUiPrompt(toSend, modelloDaInviare ?? undefined, modelloEsecutoreDaInviare ?? undefined)
        }
    } catch {
        loadError.value = true
    } finally {
        loading.value = false
        await nextTick()
        observeComposerLayout()
    }
}

onMounted(async () => {
    mounted = true
    if (!available) { loading.value = false; return }
    /*
     * ⭐ 12/9, owner: avvisare all'INGRESSO se il telefono non è collegato —
     * il terminale della sessione passa da `TalosPonteAdb`, lo stesso ponte di
     * Impostazioni → Controllo del telefono. Il latch dentro il modulo fa sì
     * che lista → sessione resti UN avviso solo, e `void` perché un avviso non
     * deve rallentare il montaggio di niente.
     */
    void avvisaSePonteStaccato({ router, toasts, t, sezioneDisponibile: available, codiceInCasa: talosCodiceInCasa })
    void caricaModelliCodice()
    void attachKeyboardBridge()
    await resolveSession()
    if (!mounted) return
    if (isDraft.value) { loading.value = false; return }
    if (loadedSession.value) void mountMockup()
    else loading.value = false
})

watch(sessionId, async () => {
    if (!mounted || !available) return
    loading.value = true
    await resolveSession()
    if (!mounted) return
    if (isDraft.value) {
        teardown()
        loading.value = false
        loadError.value = false
        return
    }
    const selection = loadedSession.value
    if (!selection) {
        teardown()
        loading.value = false
        loadError.value = false
        return
    }
    if (!selectTalosHarnessUiSession({ id: selection.id, title: selection.title })) {
        void mountMockup()
    } else {
        loading.value = false
    }
}, { flush: 'post' })

seguiLinguaClassico(hostEl, () => [t('models.deviceCapacityTitle'), t('harness.readOnlyPreview')])
watch(composerDockEl, observeComposerLayout, { flush: 'post' })
watch(codeView, () => { void nextTick(syncComposerLayout) })

onBeforeUnmount(() => {
    mounted = false
    // Chi esce dal Codice col microfono aperto lo restituisce.
    codeDictation.cancel()
    void detachKeyboardBridge()
    composerLayoutObserver?.disconnect()
    composerLayoutObserver = null
    // Fuori dal Codice il suo compositore non c'è: gli avvisi tornano a regolarsi su quello della chat.
    document.documentElement.style.removeProperty('--talos-code-composer-height')
    teardown()
})
</script>

<template>
    <TalosMobileScreen
        :title="t('navigation.harness')"
        data-testid="talos-harness-session-screen"
        :data-harness-session-id="sessionId"
        :data-harness-session-title="loadedSession?.title"
        tablet-edge-to-edge
        edge-to-edge
        embedded
    >
        <p v-if="!available" data-testid="talos-harness-session-unavailable" class="text-sm text-[var(--talos-muted)]">
            {{ t('harness.unavailable') }}
        </p>
        <div
            v-else-if="!isDraft && !sessionResolving && !loadedSession"
            data-testid="talos-harness-session-unknown"
            class="flex h-full items-center justify-center p-6"
        >
            <div class="flex w-full max-w-md flex-col items-center gap-3 rounded-[var(--talos-radius-card)] border border-[var(--talos-border)] bg-[var(--talos-panel)] p-[var(--talos-space-card)] text-center">
                <span class="flex size-10 items-center justify-center rounded-full bg-[var(--talos-warning-soft)] text-[var(--talos-warning)]">
                    <CircleAlert class="size-5" aria-hidden="true" />
                </span>
                <p data-testid="talos-harness-session-unknown-title" class="text-sm font-semibold text-[var(--talos-text)]">
                    {{ t('harness.unknownTitle') }}
                </p>
                <p class="max-w-sm text-xs leading-5 text-[var(--talos-muted)]">
                    {{ t('harness.unknownSession') }}
                </p>
                <button
                    type="button"
                    data-testid="talos-harness-session-unknown-back"
                    class="talos-pressable min-h-touch rounded-[var(--talos-radius-control)] border border-[var(--talos-border)] px-[var(--talos-space-control)] text-sm font-semibold text-[var(--talos-text)]"
                    @click="returnToHarnessList"
                >
                    {{ t('harness.unknownBack') }}
                </button>
            </div>
        </div>
        <template v-else>
            <p v-if="!isDraft && (sessionResolving || loading)" data-testid="talos-harness-session-opening" role="status" class="talos-code-opening">
                {{ t('harness.openingMockup') }}
            </p>
            <div v-else-if="!isDraft && loadError" data-testid="talos-harness-session-error" class="talos-code-opening">
                <p role="alert">{{ t('harness.loadFailed') }}</p>
                <button type="button" class="talos-pressable min-h-touch rounded-xl border border-[var(--talos-border)] px-4 font-medium text-[var(--talos-text)]" @click="returnToHarnessList">{{ t('harness.unknownBack') }}</button>
            </div>
            <div
                v-else-if="isDraft"
                data-testid="talos-harness-session-draft-hint"
                class="talos-code-draft-hero flex h-full flex-col items-center justify-center p-6 text-center"
            >
                <span
                    class="talos-short-logo talos-chat-brand-logo talos-short-logo-hero"
                    aria-hidden="true"
                >
                    <span class="talos-short-logo-mark"></span>
                </span>
                <span class="talos-orbitron-brand mt-2 text-2xl font-semibold text-[var(--talos-text)]">TALOS</span>
                <div class="talos-code-draft-words"><TalosWelcomeTitle /></div>
                <p class="talos-code-draft-words mt-3 text-sm font-medium text-[var(--talos-text)]">
                    {{ t('models.deviceCapacityTitle') }}
                </p>
                <p class="talos-code-draft-words mt-1 max-w-[34ch] text-sm leading-5 text-[var(--talos-muted)]">
                    {{ t('harness.draftHint') }}
                </p>
            </div>
            <div
                v-show="!isDraft && !sessionResolving && !loading && !loadError"
                ref="hostEl"
                data-testid="talos-harness-session-host"
                class="h-full w-full"
            />
            <div
                v-show="isDraft || (!sessionResolving && !loading && !loadError && codeView === 'chat')"
                ref="composerDockEl"
                data-testid="talos-code-composer-dock"
                class="talos-code-composer-dock"
            >
                <!-- ⭐ B1-14: gli esiti della dettatura parlano sopra il pollice,
                     con le stesse regole della chat — il silenzio (`noSpeech`) è
                     un avviso, non un guasto, e non interrompe chi legge. -->
                <div
                    v-if="codeDictation.error.value"
                    :role="codeDictation.errorCode.value === 'noSpeech' ? 'status' : 'alert'"
                    data-testid="talos-dictation-error"
                    :data-esito="codeDictation.errorCode.value ?? ''"
                    class="talos-code-dictation-error mb-2 rounded-md border p-3 text-sm"
                    :class="codeDictation.errorCode.value === 'noSpeech'
                        ? 'border-[var(--talos-border)] bg-[var(--talos-surface-2)] text-[var(--talos-muted)]'
                        : 'border-[var(--talos-danger-border)] bg-[var(--talos-danger-soft)] text-[var(--talos-danger)]'"
                >
                    {{ codeDictation.error.value }}
                </div>
                <TalosMobileComposer
                    ref="codeComposer"
                    :prompt="codePrompt"
                    :model-profiles="codeModelProfiles"
                    :selected-model-profile-id="codeModelProfileId"
                    :show-executor-model="true"
                    :docked="true"
                    :executor-model-profiles="codeModelProfiles"
                    :selected-executor-model-profile-id="codeModelloEsecutoreId"
                    :selected-effort="codeEffort"
                    :thinking="codeThinking"
                    :can-send="codeCanSend"
                    :sending="creatingSession"
                    :browse-mode="codeBrowseMode"
                    :attachments-available="true"
                    :context-available="true"
                    :enhancing-prompt="codeEnhancingPrompt"
                    :prompt-enhancement="codePromptEnhancement"
                    :prompt-enhancement-error="codePromptEnhancementError"
                    :enhancer-depth="codeEnhancer.depth"
                    :enhancer-model="codeEnhancer.model"
                    :enhancer-effort="codeEnhancer.effort"
                    :enhancer-models="codeEnhancerModels"
                    :dictation-supported="codeDictation.visible.value"
                    :dictation-listening="codeDictation.status.value === 'listening'"
                    :dictation-starting="codeDictation.status.value === 'starting'"
                    :dictation-level="codeDictation.level.value"
                    :dictation-transcript="codeTrascrizioneViva"
                    @update:prompt="updateCodePrompt"
                    @send="submitCodePrompt"
                    @toggle-dictation="void toggleCodeDictation()"
                    @discard-dictation="discardCodeDictation()"
                    @send-dictation="void onSendCodeDictation()"
                    @select-model-profile="selectCodeModel"
                    @select-executor-model-profile="codeModelloEsecutoreId = $event"
                    @select-effort="codeEffort = $event"
                    @select-thinking="codeThinking = $event"
                    @toggle-browse="codeBrowseMode = $event"
                    @select-slash-command="selectCodeCommand"
                    @attach="announceCodeComposerAction('attach')"
                    @take-photo="announceCodeComposerAction('photo')"
                    @pick-photos="announceCodeComposerAction('photos')"
                    @open-context="void router.push({ name: 'context' })"
                    @open-model-lab="void router.push({ name: 'settings-models' })"
                    @refresh-models="void refreshCodeModels()"
                    @enhance-prompt="void requestCodeEnhancePrompt()"
                    @enhance-blocked="onCodeEnhanceBlocked"
                    @update-enhancer-depth="(value) => void setCodeEnhancer({ depth: value })"
                    @update-enhancer-model="(value) => void setCodeEnhancer({ model: value })"
                    @update-enhancer-effort="(value) => void setCodeEnhancer({ effort: value as TalosMobileEffortLevel })"
                    @cancel-prompt-enhancement="clearCodePromptEnhancement"
                    @insert-prompt-enhancement="insertCodeEnhancePrompt"
                    @replace-prompt-enhancement="replaceCodeEnhancePrompt"
                    @open-browser-url="announceCodeComposerAction('browser-url')"
                >
                    <button
                        v-if="!isDraft"
                        type="button"
                        data-testid="talos-code-autonomy-chip"
                        :aria-label="`${t('autonomia.titolo')}: ${codePermission}`"
                        :title="codePermission"
                        aria-haspopup="dialog"
                        class="talos-pressable flex min-h-touch max-w-40 shrink-0 items-center gap-1.5 rounded-2xl border border-[var(--talos-border)] bg-[var(--talos-panel)] px-2.5 text-xs text-[var(--talos-muted)]"
                        @click="announceCodeComposerAction('permissions')"
                    >
                        <ShieldCheck class="size-3.5 shrink-0 text-[var(--talos-accent)]" aria-hidden="true" />
                        <span class="hidden min-w-0 truncate md:inline">{{ codePermission }}</span>
                    </button>
                </TalosMobileComposer>
            </div>
        </template>
        <TalosMobileRiepilogoPassi
            v-if="riepilogoCodice"
            :passi="riepilogoCodice"
            :apri-percorso="percorsoApribileDelCodice"
            @close="riepilogoCodice = null"
            @apri-file="apriFileDalRiepilogo"
        />
    </TalosMobileScreen>
</template>

<style scoped>
.talos-code-opening {
    display: flex;
    height: 100%;
    flex-direction: column;
    align-items: center;
    justify-content: safe center;
    gap: 1rem;
    padding: 1.25rem;
    text-align: center;
    overflow: auto;
    font-size: calc(.94rem * var(--talos-ui-scale, 1));
    color: var(--talos-muted);
}

.talos-code-composer-dock {
    position: absolute;
    right: 0;
    bottom: 0;
    left: 0;
    z-index: 40;
    /* COD-COMP-02 (Pad, 11/10/2026): lo stesso respiro sotto del compositore della chat (`.talos-docked-composer`), barra dei
       gesti compresa. Senza, il bordo del compositore stava sul fondo della finestra, sotto la barra dei gesti. */
    padding-bottom: max(var(--talos-space-page), env(safe-area-inset-bottom));
    pointer-events: none;
    transition:
        opacity var(--talos-motion-duration-composer-expand, 180ms) var(--talos-motion-ease-composer-expand, ease-out),
        transform var(--talos-motion-duration-composer-expand, 180ms) var(--talos-motion-ease-composer-expand, ease-out);
}

.talos-code-composer-dock :deep([data-testid="talos-mobile-composer"]) {
    pointer-events: auto;
    box-sizing: border-box;
    width: calc(100% - 1.5rem);
    /* COD-COMP-04: lo stesso tetto del compositore della chat (style.css); 920px dove il tetto non è dichiarato. */
    max-width: var(--talos-composer-max-width, 920px);
    margin-inline: auto;
}

/* Stessa colonna del compositore qui sopra: l'avviso non sborda oltre i 920px. */
.talos-code-dictation-error {
    box-sizing: border-box;
    width: calc(100% - 1.5rem);
    /* COD-COMP-04: lo stesso tetto del compositore della chat (style.css); 920px dove il tetto non è dichiarato. */
    max-width: var(--talos-composer-max-width, 920px);
    margin-inline: auto;
}

@media (max-width: 780px), (max-height: 500px) {
    .talos-code-composer-dock {
        bottom: 68px;
        padding-bottom: 0;
    }
}

:global(body.keyboard-open .talos-code-composer-dock) {
    bottom: 0;
}

/* COD-COMP-05 (visto sul Pad il 13/10/2026, dopo aver stretto il compositore): il benvenuto era centrato su TUTTA l'altezza,
   quindi a tastiera aperta il titolo finiva dietro il compositore e ne spuntava ai lati. Si centra nello spazio SOPRA il
   compositore (la stessa misura che il compositore pubblica per gli avvisi) e, a tastiera aperta, restano logo e nome: le
   frasi tornano quando la tastiera si chiude. */
.talos-code-draft-hero {
    justify-content: safe center;
    padding-bottom: calc(var(--talos-code-composer-height, 0px) + 1.5rem);
    overflow-y: auto;
}
:global(body.keyboard-open .talos-code-draft-hero .talos-code-draft-words) {
    display: none;
}

@media (prefers-reduced-motion: reduce) {
    .talos-code-composer-dock {
        transition-duration: 0ms;
    }
}
</style>
