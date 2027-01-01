<script setup lang="ts">
import { useTalosTemporaryDraft, useTalosTemporaryExit } from '@/composables/useTalosTemporaryExit'
import { useTalosTabletLayout } from '@/composables/useTalosTabletLayout'
import type { TalosRunCost } from '@/lib/chat/runCost'
import type { TalosRunRecord } from '@/lib/chat/runDetails'
import { ChevronRight, FileSearch, Ghost, MessageSquareText, MoreHorizontal, Presentation, Telescope } from '@lucide/vue'
import { talosRelativeTime } from '@/lib/relativeTime'
import { talosDaIntitolare } from '@/stores/chat'
import { talosIsEphemeralSessionId } from '@/lib/chat/ephemeralSession'
import { composerAsideScope } from '@/repositories/chatRepository'
import { recentChatSessions } from '@/lib/chatListGestures'
import { talosTemporaryWelcome } from '@/lib/chat/temporaryWelcome'
import { computed, defineAsyncComponent, h, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { ArrowDown, AlertTriangle, CheckCircle2, Circle, CircleDot, ChevronDown, LoaderCircle, X } from '@lucide/vue'
import { useRouter } from 'vue-router'
import { useTalosI18n } from '@/i18n'
import { talosTranslatableErrorMessage } from '@/i18n/uiErrors'
import { Button } from '@/components/ui/button'
import TalosAttesaCarta from '@/components/chat/TalosAttesaCarta.vue'
import TalosMobileComposer from '@/components/chat/TalosMobileComposer.vue'
import { createTalosMobileComposerDraftController } from '@/composables/useTalosMobileComposerDraft'
import { talosDictationFallbackKey, useTalosMobileDictation } from '@/composables/useTalosMobileDictation'
import {
    resolveTalosDictationLanguageTag,
    talosRilevamentoAcceso,
} from '@/lib/dictationPolicy'
import { TALOS_PROMPT_ENHANCER_DEFAULT_DEPTH } from '@/lib/chat/promptEnhancerDepth'
import type { TalosMobileEffortLevel } from '@/lib/mobileEffort'
import { talosMobileModelProfileIsCallable } from '@/lib/mobileProviders'
import { talosLightImpact } from '@/services/haptics'
import { talosHarnessUiAvailable } from '@/services/harnessUi'
import type { TalosMobileCommandId } from '@/lib/mobileCommandRegistry'
import { createSessionActionRunner } from '@/lib/sessionActionRunner'
import { createTalosChatLiveEdge } from '@/composables/useTalosChatLiveEdge'
import { useChatController } from '@/stores/chatController'
import { useTalosGuardaChat } from '@/composables/useTalosGuardaChat'
import { useRipresaDellaChat } from '@/composables/useIngressoRiprendi'
import { useSettingsStore } from '@/stores/settings'
import { useTalosMobileToasts } from '@/stores/toasts'
import { defineAsyncComponent as talosAsyncSheet } from 'vue'
import { talosChatsClosedText } from '@/lib/chat/chatChiuse'
import { TALOS_CLASSE_COLONNA_CHAT } from '@/lib/chat/colonnaChat'
import { talosTogliTurnoConAnnulla } from '@/lib/chat/togliTurno'
const TemporaryChatInfo = talosAsyncSheet(() => import('@/components/chat/TalosMobileComposerSheet.vue'))
const TalosMobileRunDetailsSheet = talosAsyncSheet(() => import('@/components/chat/TalosMobileRunDetailsSheet.vue'))
import {
    parseTalosSessionLibraryContextPolicy,
    resolveTalosLibraryContextPolicy,
    type TalosLibraryTurnOverride,
} from '@/lib/chat/libraryPolicy'
import { isTalosLibraryFileShared, parseVaultOrigin } from '@/lib/vaultLibrary'

const TalosMobileBrowserActivity = defineAsyncComponent(
    () => import('@/components/chat/TalosMobileBrowserActivity.vue'),
)
/*
 * ⭐ B3 — la striscia della coda esiste solo quando qualcuno ha accodato durante un giro: chi apre l'app e scrive non la
 * vede mai, quindi si carica a richiesta come i cassetti del compositore (tetto del grafo d'avvio,
 * `scripts/verify-initial-chunk.mjs`).
 */
const TalosMobileCodaDellaChat = defineAsyncComponent(
    () => import('@/components/chat/TalosMobileCodaDellaChat.vue'),
)
/** N15 — la pastiglia «ChatGPT plan»: compare solo con un modello del piano scelto, quindi si carica a richiesta. */
const TalosMobileChatgptPastiglia = defineAsyncComponent(
    () => import('@/components/chat/TalosMobileChatgptPastiglia.vue'),
)
/** N15 — la carta del limite d'uso del piano: compare solo mentre un giro aspetta, quindi si carica a richiesta. */
const TalosMobileChatgptLimite = defineAsyncComponent(
    () => import('@/components/chat/TalosMobileChatgptLimite.vue'),
)
/** Bozzetto 0.1.52: la carta dell'apertura del modello locale (primo caricamento, apertura fallita), a richiesta. */
const TalosMobileLocalOpenCard = defineAsyncComponent(
    () => import('@/components/chat/TalosMobileLocalOpenCard.vue'),
)
/** Only after typing before the saved draft was read: the saved one waits here. */
const TalosMobileSavedDraft = defineAsyncComponent(() => import('@/components/chat/TalosMobileSavedDraft.vue'))
/** ⭐ B3 «Riprendi»: compare solo su una chat interrotta, quindi si carica a richiesta anche lui. */
const TalosMobileRiprendiGiro = defineAsyncComponent(
    () => import('@/components/chat/TalosMobileRiprendiGiro.vue'),
)

// Chat is the base surface: a scrollable thread (brand hero when empty) over a
// bottom-docked composer. Local-first — the composer talks to the provider directly
// from the device via the controller (key from the OS keystore). Mirrors the desktop
// TalosComposerDock bottom dock (fixed + safe-area + reserved scroll padding).
// Defect #6: `/export` is a real command now, but the export sheet lives in the
// shell — the screen asks for it instead of duplicating the surface.
const emit = defineEmits<{ export: [] }>()

const router = useRouter()
const { t, tTesto, locale } = useTalosI18n()
const controller = useChatController()
// A3-84 seconda parte (owner 25/09/2026): questa schermata dice quale chat stai guardando — «nuova risposta» vale
// solo per ciò che arriva mentre sei altrove (`composables/useTalosGuardaChat.ts`).
const { ripresa, chatVisibile } = useRipresaDellaChat(router)
useTalosGuardaChat(controller, chatVisibile)

/**
 * ⛔ Le attese ANCORA aperte, per identificativo del punto di ripresa.
 *
 * La riga in chat che annuncia un'attesa e' un messaggio scritto una volta: da
 * sola non sa se quella richiesta e' stata poi risolta. Questo elenco e' la
 * verita' di adesso, e la riga la usa per non mentire e per portare alla scheda
 * invece di limitarsi ad annunciarla.
 *
 * Le due sorgenti stanno INSIEME perche' la persona non distingue — e non deve
 * distinguere — fra una richiesta nuova e una ripresa dopo un'interruzione.
 */
/**
 * L'archivio locale delle chat si sta ancora aprendo.
 *
 * `error` è escluso di proposito: quello NON è un'attesa, è un guasto, e ha già
 * la sua riga che dice cosa è andato storto. Un girello lì prometterebbe che
 * passa da sola una cosa che non passa.
 */
const archivioInCaricamento = computed(() =>
    chat.state.persistenceStatus === 'idle' || chat.state.persistenceStatus === 'loading')

/**
 * ⛔ Lo stesso fatto detto DUE volte, in due posti, con due parole diverse.
 *
 * Il girello al centro e la riga sotto il compositore dicono entrambi che
 * l'archivio si sta aprendo: quando c'è il girello, quella riga tace.
 *
 * ## Perché la condizione si è SEMPLIFICATA
 *
 * Prima c'era anche `&& chat.messages.length === 0`, e non era un capriccio: il
 * girello viveva dentro l'introduzione, che si vede solo a chat vuota. A chat
 * piena non compariva, e la riga restava l'unico segnale — toglierla avrebbe
 * lasciato il tasto invia spento senza spiegazione.
 *
 * Ora il girello è un overlay a tutto schermo e c'è **sempre** mentre
 * l'archivio si apre. ⇒ La riga è un doppione in entrambi i casi, e la
 * condizione che distingueva i due casi non ha più niente da distinguere.
 */
const motivoInvioSpento = computed(() => {
    // L'errore dell'archivio ha già una sola riga con il pulsante Riprova.
    if (archivioInCaricamento.value || chat.state.persistenceStatus === 'error') return ''
    if (composerBusy.value !== 'idle' || selectedModelId.value !== null) return sendDisabledReason.value
    if (checkingProfiles.value || profileCheckFailed.value) return ''
    if (nienteConfigurato.value) return t('chat.chooseProfileToSend')
    if (cataloguesUnavailable.value) return t('chat.refreshProviderCatalog')
    return setupHasKey.value ? t('chat.chooseModelToSend') : t('chat.chooseProfileToSend')
})

const attesePendenti = computed<readonly string[]>(() => [
    ...controller.pendingToolAuthorizations.value.map((pending) => pending.checkpoint_id),
    ...controller.toolAuthorizationRecoveries.value.map((recovery) => recovery.checkpoint_id),
].filter((id): id is string => typeof id === 'string' && id.length > 0))
const settings = useSettingsStore()
const {
    profiles,
    refreshingModels,
    discoveryProblems,
    segretiLetti,
    cataloghiNonLetti,
    selectedModelId,
    effort,
    thinking,
    agentToolsEnabled,
    canSend,
    // Whose generation this is. The bare `sending` flag is the whole app's, and
    // reading it here put a Stop button on somebody else's answer.
    composerBusy,
    sendDisabledReason,
    preferenceError,
    enhancingPrompt,
    promptEnhancement,
    promptEnhancementError,
    attachments,
    chat,
    selectModel,
    selectEffort,
    setThinking,
    setAgentToolsEnabled,
    init,
} = controller

const draft = createTalosMobileComposerDraftController({
    load: (scopeId) => chat.loadComposerDraft(scopeId),
    save: (scopeId, value) => chat.saveComposerDraft(value, scopeId),
    aside: {
        load: (scopeId) => chat.loadComposerDraft(composerAsideScope(scopeId)),
        save: (scopeId, value) => chat.saveComposerDraft(value, composerAsideScope(scopeId)),
    },
    translate: t,
})
const prompt = draft.prompt
const savedDraft = draft.aside
/**
 * Cosa c'era nel campo PRIMA di parlare.
 *
 * Serve perche' «annulla» annulli davvero: le trascrizioni arrivano nel campo
 * mentre si parla, quindi fermarsi e basta lascia dentro tutto quello che si e'
 * detto. Due comandi che fanno la stessa cosa sono un comando che mente.
 */
const dictationDraftBefore = ref('')

/**
 * ⭐⭐ SE HAI PARLATO, TI RISPONDE A VOCE — owner 2026-08-10.
 *
 * ⛔ Non è un rilevamento: è una PROVENIENZA. Quel testo l'ha scritto il motore
 * di dettatura, non la tastiera, e questo lo sappiamo per costruzione — nessuna
 * soglia, nessun falso positivo. Le regole storte (correggo a mano, cancello
 * tutto, annullo) stanno in `provenienzaVoce`, con i loro casi.
 */
const voce = ref<import('@/composables/useTalosRispostaAVoce').TalosRispostaAVoce | null>(null)
/**
 * ⛔ La lettura si ferma PRIMA dell'ascolto: la dettatura aspetta `zittisci`
 * prima di chiedere il permesso e di aprire il microfono, quindi la voce non
 * ruba l'audio. La lettura si carica pigra (peso d'avvio, giudice 0.1.54): se
 * il modulo non è ancora caricato, nessuno sta leggendo, e se c'è una lettura
 * in corso il modulo è già in memoria e l'import si risolve subito. Un file
 * dell'APK che non si apre non deve fermare la dettatura: niente da zittire.
 */
const parlaSubito = async (): Promise<void> => {
    const voceDellaChat = await import('@/composables/useTalosSpeech').catch(() => null)
    await voceDellaChat?.useTalosSpeech().stop('la chat apre il microfono')
}

// F2-T5: live dictation — partials compose onto the draft captured at start.
const dictation = useTalosMobileDictation({
    // N12: in chat la dettatura può usare il motore locale (Parakeet), se il modello è stato scaricato.
    motoreLocale: true,
    base: () => prompt.value,
    onTranscript: (text) => {
        voce.value?.dettatura(dictationDraftBefore.value, text)
        draft.updatePrompt(text)
    },
    language: () => resolveTalosDictationLanguageTag(settings.state.voice.dictation_language),
    // ⛔ Il rilevamento si accende solo in automatico: chi ha scelto una lingua
    // a mano l'ha scelta, e non gliela cambiamo sotto i piedi.
    autoLanguage: () => talosRilevamentoAcceso(settings.state.voice.dictation_language),
    allowedLanguages: () => voce.value?.lingue ?? [],
    // ⛔ Chi parla tace: la lettura in corso si ferma prima di ascoltare.
    zittisci: parlaSubito,
    /*
     * ⛔ LA STESSA CURA DELLA BARRA, e mancava. L'11 agosto la barra ha avuto il
     * tempo di ascolto giusto e questa schermata no: stesso microfono, due
     * comportamenti, a seconda di dove lo premevi. Le costanti stanno in
     * `dictationPolicy` proprio perché non possano più scostarsi.
     */
    errorMessage: (code) => t(`chat.dictationErrors.${code}`),
    // N12: il riconoscimento sul dispositivo non ha finito; il testo che resta è quello del riconoscitore di sistema.
    onFallback: (code) => toasts.push({ message: t(talosDictationFallbackKey(code)), durationMs: 6000 }),
})

/**
 * Fra quali lingue può muoversi il motore quando ascolta in automatico.
 *
 * ⛔ Si MISURA da ciò che il dispositivo dichiara e da ciò che la persona usa:
 * l'elenco scritto a mano di prima aveva due voci, ed è esattamente ciò che ha
 * fatto sbagliare l'owner.
 */


/**
 * ⛔ Ogni cambiamento della bozza passa di qui: è il punto in cui la
 * provenienza muore se del dettato non resta niente.
 */
watch(prompt, (testo) => voce.value?.aggiornaBozza(testo))

/**
 * ⭐⭐ Il pezzo che risponde a voce arriva DOPO l'avvio — misurato: dentro la
 * schermata costava 3.817 byte sul tetto del grafo iniziale (compito #51).
 */
void import('@/composables/useTalosRispostaAVoce').then(({ useTalosRispostaAVoce }) => {
    voce.value = useTalosRispostaAVoce({
        source: 'chat',
        streaming: () => chat.state.streamingText,
        messaggi: () => chat.messages,
        interfaccia: () => locale.value,
    })
})

/**
 * ⛔ Le parole mentre le dici. Sono gia' nella bozza — ma durante la dettatura
 * la bozza e' NASCOSTA dalla barra, quindi si parlava al buio. Qui si mostra
 * solo il pezzo NUOVO: rileggere anche quello che c'era prima confonderebbe
 * «quello che sto dicendo» con «quello che c'era gia' scritto».
 */
const trascrizioneViva = computed(() => {
    const ora = prompt.value
    const prima = dictationDraftBefore.value
    return ora.startsWith(prima) ? ora.slice(prima.length).trim() : ora.trim()
})

/** ⭐ Chiude la dettatura e manda, in un gesto solo. */
async function onSendDictation(): Promise<void> {
    // N12: col motore locale il testo GIUSTO arriva un attimo dopo lo stop (Parakeet): si aspetta quello, poi si manda.
    await dictation.finisci()
    await nextTick()
    // ⭐ B3: mentre TALOS risponde, «invia» dalla barra di dettatura fa quello che fa l'Invio: accoda.
    if (controller.canQueue.value) {
        await onQueue(prompt.value)
        return
    }
    await onSend()
}

async function toggleDictation(): Promise<void> {
    if (dictation.status.value === 'idle') dictationDraftBefore.value = prompt.value
    await dictation.toggle()
}

/** Butta via quello che si e' detto e rimette il campo com'era. */
function discardDictation(): void {
    dictation.cancel()
    draft.updatePrompt(dictationDraftBefore.value)
}
/**
 * Chi riscrive i prompt, e quanto — owner 2026-08-04.
 *
 * Sta nelle preferenze e non in una variabile della schermata perche' e' una
 * decisione che si prende una volta: chi ha deciso che le riscritture le fa un
 * modello economico non vuole ridirlo a ogni prompt.
 */
const enhancer = computed(() => settings.state.shell?.prompt_enhancer ?? {
    // Una preferenza che non c'e' ancora (installazione vecchia, o un doppio
    // nei test) non deve far sparire il pannello: si ricade sui predefiniti,
    // che sono anche il comportamento di prima.
    model: null,
    effort: 'low' as TalosMobileEffortLevel,
    depth: TALOS_PROMPT_ENHANCER_DEFAULT_DEPTH,
})

/** Solo i modelli che questo dispositivo puo' davvero chiamare. */
/** N15 — il giro che sta per partire lo paga il piano ChatGPT della persona: il compositore lo dice con la sua pastiglia. */
const pianoChatgptInUso = computed(() => profiles.value.some((p) => p.id === selectedModelId.value && p.provider === 'chatgpt'))
/** Bozzetto 0.1.52: il file del modello locale scelto, per la carta che ne mostra l'apertura sopra il compositore. */
const fileLocaleScelto = computed(() => profiles.value.find((p) => p.id === selectedModelId.value && p.provider === 'local')?.model ?? null)
/** N15 — il giro di QUESTA chat è fermo al limite d'uso del piano e riprenderà da solo. */
const attesaDelPianoQui = computed(() => {
    const attesa = controller.attesaDelPiano.value
    return attesa && attesa.sessionId === chat.activeSession.value?.id ? attesa : null
})
/**
 * ⛔ D-0147-UI-2 (owner 27/10/2026, mockup approvato): la pastiglia resta solo sul TABLET. Sul telefono mandava il compositore su tre
 * righe a 360-393 dp: lì il piano lo dicono il puntino sulla pillola del modello e la riga del gruppo ChatGPT nel selettore.
 */
const pianoNelCompositore = computed(() => (pianoChatgptInUso.value && !layoutDelTablet.isTablet.value
    ? (attesaDelPianoQui.value ? 'limite' : 'attivo') : null))
const enhancerModels = computed(() => controller.profiles.value.map((profile) => ({
    id: profile.id,
    label: profile.display_name || profile.model,
    provider: profile.provider,
    efforts: profile.effort_levels ?? [],
})))

async function setEnhancer(patch: Partial<typeof enhancer.value>): Promise<void> {
    await settings.setShell({ prompt_enhancer: { ...enhancer.value, ...patch } })
}

const composer = ref<InstanceType<typeof TalosMobileComposer> | null>(null)
const composerWrap = ref<HTMLElement | null>(null)
// F4-#22: shared guard — failed session actions surface as toasts, never as
// swallowed unhandled rejections (owner saw silent no-ops on device).
const toasts = useTalosMobileToasts()
const sessionActions = createSessionActionRunner(toasts, t)
const sessionActionBusy = sessionActions.busy
const messageActionError = ref<string | null>(null)
const activeSessionId = computed(() => chat.activeSession.value?.id ?? null)
const requestExit = useTalosTemporaryExit()
useTalosTemporaryDraft(() => draft.scope.value === activeSessionId.value
    && (!!prompt.value.trim() || attachments.items.length > 0))
/**
 * L'AMBITO della bozza: la sua chat, sempre — owner 2026-09-13, «una bozza per ogni
 * chat». «new» resta solo dove una chat non esiste ancora (la home, prima del primo
 * invio).
 *
 * ⛔ Prima (D-F2-1, 12/09) una chat senza messaggi usava «new», perche' la cronologia
 * la nascondeva e la bozza sarebbe sparita con lei. Il prezzo era peggio del difetto:
 * OGNI chat nuova ereditava la stessa bozza — visto sul Pad il 13/09, «Buon» in una
 * chat appena aperta. Ora la chat con una bozza resta in cronologia, marcata
 * (`has_draft`), quindi l'id non si perde e non serve piu' un ambito condiviso.
 */
function ambitoBozza(): string {
    return chat.activeSession.value?.id ?? 'new'
}

/**
 * Owner 2026-09-13: «gli allegati in attesa seguono la loro chat come il testo».
 * Lasciando una chat si mettono da parte (salvati, grant attivo); entrando si
 * rimettono quelli della chat in cui si entra. Durante il cambio il salvataggio
 * automatico tace: svuotare il vassoio non deve cancellare cio' che si e' appena
 * salvato.
 */
let allegatiInCambio = false
/**
 * `sostituisci` solo cambiando chat. Al montaggio e dopo un invio si rimettono i
 * salvati SOLO se il vassoio e' vuoto: il controller degli allegati vive piu' a lungo
 * di questa schermata, e tornando in chat da un'altra stazione il vassoio e' ancora
 * pieno — e anche un file che si sta copiando adesso (non ancora salvato) non si butta.
 */
async function entraNellAmbito(sostituisci = false): Promise<void> {
    await draft.activateScope(ambitoBozza())
    const ambito = draft.scope.value
    try {
        const salvati = await chat.loadComposerAttachments(ambito)
        if (draft.scope.value === ambito && (sostituisci || attachments.items.length === 0)) attachments.restore(salvati)
    } catch {
        // Un elenco illeggibile non blocca la chat: il testo della bozza c'e' comunque.
    }
}
async function lasciaLAmbito(): Promise<void> {
    await chat.saveComposerAttachments(draft.scope.value, attachments.snapshot())
    attachments.setAside()
}
async function cambiaAmbito(cambio: () => Promise<void>): Promise<void> {
    allegatiInCambio = true
    try {
        await lasciaLAmbito()
        try {
            await cambio()
        } finally {
            await entraNellAmbito(true)
        }
    } finally {
        allegatiInCambio = false
    }
}
watch(() => attachments.snapshot().map((item) => item.bindingId).join('|'), () => {
    if (allegatiInCambio) return
    void chat.saveComposerAttachments(draft.scope.value, attachments.snapshot()).catch(() => undefined)
})

/**
 * Dichiara QUALE conversazione si sta guardando, e la ritira uscendo.
 *
 * Owner 2026-08-06: «mentre faccio una chat non può comparirmi una notifica di
 * una risposta in quella chat». Il centro notifiche non può indovinarlo: la
 * schermata è l'unica che lo sa, e deve dirlo — è lo stesso principio per cui i
 * toast e il ponte nativo si iniettano invece di essere importati.
 *
 * Import dinamico perché `chatController` sta nel grafo d'avvio e il tetto è a
 * poche centinaia di byte dal limite; dichiarare quale chat si guarda non vale
 * un byte di quel budget.
 */
function dichiaraSuperficie(id: string | null): void {
    // Dichiarare dove sei non può rompere la chat, e non vale un byte del
    // budget d'avvio: import dinamico, una funzione sola per i due usi.
    void import('@/stores/notificationCentre')
        .then((centro) => centro.talosSetActiveSurface(id ? `chat:${id}` : null))
        .catch(() => {})
}

watch(activeSessionId, dichiaraSuperficie, { immediate: true })
onBeforeUnmount(() => dichiaraSuperficie(null))
/** F-14: this chat is not being written down, and says so. */
const isTemporaryChat = computed(() => talosIsEphemeralSessionId(activeSessionId.value ?? ''))
const temporaryInfoOpen = ref(false)
watch(activeSessionId, () => { temporaryInfoOpen.value = false })

/**
 * Turn this empty chat into a temporary one.
 *
 * It starts a NEW temporary session rather than converting the current one:
 * "temporary" is decided by the session's id, and an id cannot be changed under
 * a session that already exists. The chat being left behind is empty, so
 * nothing is lost — which is exactly why the offer only appears while it is.
 */
/**
 * Bound straight to a click, so it must never reject: an unhandled rejection in
 * an event handler is a Vue warning in development and nothing at all in
 * production — the user taps, something fails, and the app says so to no one.
 * A failure here becomes the same visible error every other action uses.
 */
async function switchMode(ephemeral: boolean): Promise<void> {
    try {
        // One rule, shared with the chat menu (see modeSwitch.ts).
        const { talosSwitchChatMode } = await import('@/lib/chat/modeSwitch')
        await talosSwitchChatMode(controller, ephemeral)
    } catch (cause) {
        // The same surface every other failed session action already uses.
        toasts.push({ message: cause instanceof Error ? cause.message : String(cause) })
    }
}


/**
 * Owner 2026-07-31: the welcome had to be ABOUT incognito, and had to be a set
 * — the ordinary one cycles, and one fixed sentence reads like a warning label
 * rather than the app talking. Seeded by the session, so it is stable inside a
 * chat and different between chats.
 */
const temporaryWelcome = computed(
    () => talosTemporaryWelcome(activeSessionId.value, locale.value),
)

/** The way back. Same shape, same replacement, same reason it is only offered while empty. */
function makePermanent(): void {
    requestExit({ kind: 'normal' }, () => { void switchMode(false) })
}

/**
 * The way in, from the welcome itself.
 *
 * Owner 2026-07-31, after I had removed it on his earlier instruction: «la pill
 * modalità incognito sotto la scritta welcome è sparita e non doveva sparire».
 * Both instructions hold at once, because they are about different acts. His
 * rule was about CONVERTING a conversation — and nothing converts: this opens a
 * NEW incognito chat, exactly as the menu entry does. It also lives inside the
 * empty state, so the chat being left has nothing in it; there is no
 * conversation to convert even in principle.
 */
async function makeAnonymous(): Promise<void> {
    await switchMode(true)
}
const libraryTurnOverride = ref<TalosLibraryTurnOverride | null>(null)
const sessionLibraryContextPolicy = computed(() =>
    parseTalosSessionLibraryContextPolicy(
        chat.activeSession.value?.metadata?.library_context_policy,
    ))
const effectiveLibraryContextPolicy = computed(() => resolveTalosLibraryContextPolicy({
    legacy_enabled: settings.state.shell.library_context_enabled === true,
    global_policy: settings.state.shell.library_context_policy,
    session_policy: sessionLibraryContextPolicy.value,
    turn_override: libraryTurnOverride.value,
}))
/**
 * Owner 2026-07-30, on the composer pill: it has to agree with what the send
 * actually does. F-14 suppresses the Library for a temporary chat inside the
 * controller, and this computed did not know — so the pill went on saying
 * "Broad · 12 sources" while the model was being sent none of them.
 *
 * The direction of that lie is the bad one: you would believe your documents
 * were in play and trust an answer that never saw them. The pill reads Off now,
 * and the notice above the thread says why.
 */
const effectiveLibraryContextEnabled = computed(() => (
    settings.state.shell.library_context_enabled === true
    && effectiveLibraryContextPolicy.value.enabled
    && !isTemporaryChat.value
))
const libraryTurnFiles = computed(() => attachments.vaultFiles.filter((file) => (
    file.status === 'available'
    && parseVaultOrigin(file.metadata) === 'uploaded'
    && isTalosLibraryFileShared(file.metadata)
)))
const librarySelectedSourceCount = computed(
    () => effectiveLibraryContextPolicy.value.included_file_ids.length,
)
// F2-T2: friendly per-message model attribution (id -> display name) for the meta row.
const modelLabels = computed(() => Object.fromEntries(
    profiles.value.map((profile) => [profile.id, profile.display_name]),
))
/*
 * ⛔ `refreshingModels` e `discoveryProblems` erano calcolati QUI, e la barra
 * dell'assistente ne aveva bisogno degli stessi due (rilievo #9: «dalla barra
 * il modello non si cambia»). Adesso arrivano dal controller, accanto ai
 * `catalogs` da cui nascono: due superfici che ricavano lo stesso fatto dalla
 * stessa fonte sono due risposte che un giorno divergono.
 */
const attachmentBusy = computed(() => attachments.selecting.value)
const attachmentError = computed(() => attachments.error.value)
const composerExpanded = computed(() => (
    attachments.items.length > 0
    || attachmentBusy.value
    || Boolean(attachmentError.value)
))
// The empty chat needs the composer immediately. The thread and its styles
// are only needed once there is a message, including on a restored session.
const TalosMobileMessageList = defineAsyncComponent({
    loader: () => import('@/components/chat/TalosMobileMessageList.vue'),
    loadingComponent: () => h('p', { role: 'status' }, t('common.loading')),
    errorComponent: () => h('p', { role: 'alert' }, t('chat.threadLoadFailed')),
    onError(_error, retry, fail, attempts) {
        if (attempts === 1) retry()
        else fail()
    },
})
const TalosWelcomeTitleFallback = () => h(
    'h1',
    { class: 'talos-welcome-title' },
    t('chat.homeTitle'),
)
const TalosWelcomeTitle = defineAsyncComponent({
    loader: () => import('@/components/chat/TalosWelcomeTitle.vue'),
    loadingComponent: TalosWelcomeTitleFallback,
    errorComponent: TalosWelcomeTitleFallback,
    delay: 0,
    suspensible: false,
})
const draftError = computed(() => draft.error.value)

/*
 * Home vuota sul mockup «Talos Calm Finale» (`homeView()`, r. 2461) — Fase 2,
 * 12/09. Decisioni dell'owner (15:45): le chip di prompt PRECOMPILANO il
 * compositore; «Analizza un file» apre anche l'allegato; «Fai una ricerca»
 * apre Nuova ricerca; «Altro» apre il foglio «+». Niente qui toglie qualcosa
 * che la home faceva prima: badge e pillola della chat temporanea, lista di
 * primo avvio, uovo di Pasqua del titolo restano tutti al loro posto.
 */
function chipPrecompila(testo: string): void {
    const bozza = prompt.value
    draft.updatePrompt(bozza.trim() ? `${bozza}${/\s$/.test(bozza) ? '' : '\n'}${testo}` : testo)
    void nextTick(() => composer.value?.focusPrompt(true))
}
function chipPresentazione(): void {
    chipPrecompila(t('chat.promptSlidesText'))
}
function chipAnalizza(): void {
    chipPrecompila(t('chat.promptAnalyzeText'))
    void nextTick(() => composer.value?.openPlus())
}
/** Le voci «Crea …» del foglio «+» (mockup C23): lo stesso testo delle chip della home. */
function onComposerPreset(id: 'slides' | 'document' | 'analyze'): void {
    if (id === 'slides') chipPresentazione()
    else if (id === 'analyze') chipAnalizza()
    else chipPrecompila(t('chat.promptDocumentText'))
}
const harnessAvailable = talosHarnessUiAvailable()
function chipRicerca(): void {
    void router.push({ name: 'research-new' })
}
function chipAltro(): void {
    void composer.value?.openPlus()
}

/**
 * «Riprendi da qui»: le due chat piu' recenti, non temporanee, non quella aperta.
 * ⛔ Dalla stessa lista della sidebar (`chat.history`: le chat CON messaggi),
 * non da `chat.sessions`: sul Pad (16:16) la prima foto mostrava una «Nuova
 * chat» vuota e una sessione di Codice, che le Recenti non elencano.
 */
const RIPRESE_MASSIME = 2
/**
 * Owner 13/10/2026, con la foto del telefono in verticale: «Riprendi da qui ha due righe di chat. Solo per questo layout ne
 * vorrei solo una». Sul telefono resta la più recente (le altre sono a un tocco, in «Tutte le chat»); sul tablet due.
 */
const RIPRESE_SUL_TELEFONO = 1
const layoutDelTablet = useTalosTabletLayout()
const relativeTimeLabels = computed(() => ({
    justNow: t('chat.justNow'),
    minutesAgo: (count: number) => t('chat.minutesAgo', { count }),
    hoursAgo: (count: number) => t('chat.hoursAgo', { count }),
    daysAgo: (count: number) => t('chat.daysAgo', { count }),
}))
// B07/C07 (12/09): archiviate e sessioni Codice fuori, come nel mockup (`!archived && !temporary`).
const chatDaRiprendere = computed(() => recentChatSessions(chat.history ?? [])
    .filter(session => session.id !== activeSessionId.value && !talosIsEphemeralSessionId(session.id))
    .slice(0, layoutDelTablet.isTablet.value ? RIPRESE_MASSIME : RIPRESE_SUL_TELEFONO))
function titoloRipresa(session: { title: string }): string {
    return talosDaIntitolare(session.title) ? t('chat.newChat') : session.title
}
function quandoRipresa(session: { updated_at?: string }): string {
    return session.updated_at ? talosRelativeTime(session.updated_at, new Date(), relativeTimeLabels.value) : ''
}
function tutteLeChat(): void {
    void router.push({ name: 'chats' })
}
const showUntrustedBrowserEvidence = computed(() => (
    import.meta.env.DEV && settings.state.browser.developer_untrusted_evidence
))
let heightObserver: ResizeObserver | null = null
/*
 * ⛔ 09/12/2026 (line 0.1.53, initial chunk): the Browse session this screen used to own is gone. Since 12/09 (owner, «levi
 * ricerca web dalla chat») nothing here opened it: the service was built and disposed, never opened, and the owner ids its
 * events needed were never set, so its activity queue, status and error could not run. Links open through
 * `openTalosLinkOnce` where they are tapped; this screen no longer pulls the browser service into the first chunk.
 */

// Il deposito sicuro può essere pronto quando i cataloghi sono ancora in lettura.
// Anche Ollama tramite endpoint e i modelli sul dispositivo funzionano senza chiavi.
const profileCheck = ref<'checking' | 'ready' | 'failed'>('checking')
const profileCheckFailed = computed(() => chat.state.persistenceStatus === 'ready' && profileCheck.value === 'failed')
const setupHasKey = computed(() => profiles.value.some(p => p.has_secret || talosMobileModelProfileIsCallable(p)))
const setupHasModel = computed(() => selectedModelId.value !== null)
const setupComplete = computed(() => setupHasKey.value && setupHasModel.value)
const checkingProfiles = computed(() =>
    chat.state.persistenceStatus === 'ready' && !setupComplete.value && !profileCheckFailed.value
    && (profileCheck.value === 'checking' || !segretiLetti.value || (refreshingModels.value && !profiles.value.length)))
const cataloguesUnavailable = computed(() => !profiles.value.length && cataloghiNonLetti.size > 0)
/**
 * Nessuna chiave salvata e nessun provider scelto: «aggiorna il catalogo» non porterebbe a niente. Lo dice il deposito sicuro, letto
 * (`segretiLetti`), mai l'elenco dei profili, che è vuoto anche per chi ha le chiavi ma non la rete. Un dato che manca non vale «no»,
 * e un provider remoto non letto nemmeno: può essere fallita proprio la lettura del suo indirizzo. Resta solo la cartella dei modelli.
 */
const nienteConfigurato = computed(() => cataloguesUnavailable.value && segretiLetti.value
    && [...cataloghiNonLetti].every(provider => provider === 'local')
    && !!controller.secrets && !Object.values(controller.secrets).includes(true)
    && !!controller.endpoints && !Object.values(controller.endpoints).some(Boolean)
    && !settings.state.shell?.composer_model && !settings.state.composer_defaults?.model_profile_id
    && !chat.activeSession.value?.active_model_profile_id)
const setupChecklistVisible = computed(() =>
    chat.state.persistenceStatus === 'ready' && !checkingProfiles.value && !profileCheckFailed.value
    && !cataloguesUnavailable.value && !settings.state.onboarding.setup_dismissed && !setupComplete.value)
const showShortcuts = computed(() =>
    !composerExpanded.value && setupComplete.value && chat.state.persistenceStatus === 'ready' && !profileCheckFailed.value)

async function checkProfiles(): Promise<void> {
    profileCheck.value = 'checking'
    try {
        await init()
        profileCheck.value = 'ready'
    } catch {
        profileCheck.value = 'failed'
    }
}

function dismissSetupChecklist(): void {
    void settings.setOnboarding({ setup_dismissed: true })
}

// SF-critic #13: when the procedural background runs, a soft radial scrim keeps
// the hero copy legible over high-contrast scene geometry.
const motionSceneActive = computed(() =>
    settings.state.motion_v6.background_enabled && settings.state.motion_v6.mode !== 'off',
)

// F5-#28 — gesture-sovereign live-edge follow: an active touch blocks
// auto-scroll outright, ANY upward scroll detaches (no threshold race with
// the stream), rejoining is explicit via the back-to-bottom pill.
const chatScroll = ref<HTMLElement | null>(null)
/** Il contenitore del contenuto della lista: osservato perché cresce durante il prefill e lo streaming (D-VIS-4). */
const contenutoChat = ref<HTMLElement | null>(null)
// ⛔ Revisione del Desktop (23/10): se il contenitore cambia, l'osservatore passa al nuovo (un nodo staccato non manda niente).
watch(contenutoChat, (nuovo, vecchio) => {
    if (!heightObserver) return
    if (vecchio) heightObserver.unobserve(vecchio)
    if (nuovo) heightObserver.observe(nuovo)
})
/** How close to the top counts as "about to need the previous page". */
const OLDER_PAGE_TRIGGER_PX = 320
const liveEdge = createTalosChatLiveEdge()
/*
 * ⛔ D-VIS-1, seconda metà (Pad, vc153, 23/10): il dito risultava giù da minuti e la lista non seguiva il documento che
 * arrivava. Scrivere o toccare Invia non è scorrere; e la fine del tocco si ascolta sul DOCUMENTO, in cattura, contando
 * le dita rimaste: un `touchend` che non risale fino al contenitore non lascia più il seguire appeso. Come
 * `use-stick-to-bottom`, che tiene lo stato del puntatore a livello di documento (`useStickToBottom.ts:135-146`).
 */
function dalCompositore(evento: TouchEvent): boolean {
    return evento.target instanceof Node && composerWrap.value?.contains(evento.target) === true
}
function fineDelTocco(evento: Event): void {
    // Un `Event` qualunque col nome del tocco (sintetico, di prova) non ha `touches`: vale «nessun dito rimasto».
    liveEdge.touchEnd('touches' in evento ? (evento as TouchEvent).touches.length : 0)
}
let pendingChatScroll: { scrollTop: number; scrollHeight: number; clientHeight: number } | null = null
let chatScrollFrame: number | null = null
let pendingChatScrollTask: (() => void) | null = null
function scheduleChatScroll(task: () => void): void {
    pendingChatScrollTask = task
    if (chatScrollFrame !== null) return
    const run = () => {
        chatScrollFrame = null
        const next = pendingChatScrollTask
        pendingChatScrollTask = null
        next?.()
    }
    chatScrollFrame = typeof requestAnimationFrame === 'function'
        ? requestAnimationFrame(run)
        : window.setTimeout(run, 0)
}
function cancelChatScroll(): void {
    if (chatScrollFrame === null) return
    if (typeof cancelAnimationFrame === 'function') cancelAnimationFrame(chatScrollFrame)
    else window.clearTimeout(chatScrollFrame)
    chatScrollFrame = null
    pendingChatScrollTask = null
}

function onChatScroll(): void {
    const el = chatScroll.value
    if (!el) return
    pendingChatScroll = { scrollTop: el.scrollTop, scrollHeight: el.scrollHeight, clientHeight: el.clientHeight }
    scheduleChatScroll(() => {
        const metrics = pendingChatScroll
        pendingChatScroll = null
        if (!metrics) return
        liveEdge.onScroll(metrics)
        // Defect #4: older messages arrive as you approach the top. One screen of
        // margin, so the page is already there by the time you would have seen
        // the gap — and never while a page is in flight.
        // SF: `scrollTop <= clientHeight` is permanently TRUE whenever the thread
        // is shorter than two screens, so a short page kept loading the next one
        // until the whole history was back — the old behaviour, restored quietly.
        // A fixed margin only fires when the user is actually near the top.
        const current = chatScroll.value
        if (current && current.scrollTop < OLDER_PAGE_TRIGGER_PX
            && chat.state.hasOlderMessages && !chat.state.loadingOlderMessages) {
            void loadOlderPage()
        }
    })
}

/**
 * Prepending grows the document ABOVE the viewport, which would shove the
 * content the user is reading down the screen. The classic fix, and the one the
 * research names: remember the distance from the bottom, restore it after the
 * DOM settles. Bottom-anchored because that distance is the thing that must not
 * change.
 */
async function loadOlderPage(): Promise<void> {
    const el = chatScroll.value
    if (!el) return
    const anchor = el.scrollHeight - el.scrollTop
    const added = await chat.loadOlderMessages()
    if (added === 0) return
    await nextTick()
    const restored = chatScroll.value
    if (restored) restored.scrollTop = restored.scrollHeight - anchor
}

function scrollChatToBottom(behavior: ScrollBehavior = 'auto'): void {
    const el = chatScroll.value
    if (!el) return
    const target = el.scrollHeight - el.clientHeight
    liveEdge.markAutoScroll(Math.max(0, target))
    if (typeof el.scrollTo === 'function') el.scrollTo({ top: el.scrollHeight, behavior })
    else el.scrollTop = el.scrollHeight
}

function rejoinLiveEdge(): void {
    liveEdge.rejoin()
    scrollChatToBottom('smooth')
}

watch(() => chat.messages.length, async (length) => {
    await nextTick()
    publishComposerHeight()
    if (!length || !liveEdge.canAutoScroll()) return
    scrollChatToBottom('auto')
})

let markdownPreloaded = false
watch(() => chat.state.streamingText, async (text) => {
    if (!text) return
    // SF-critic #15: warm the markdown renderer chunk during the stream so the
    // completed message never flashes through the plain-text fallback.
    if (!markdownPreloaded) {
        markdownPreloaded = true
        void import('@/components/chat/TalosMobileMessageContent.vue')
    }
    if (!liveEdge.canAutoScroll()) return
    await nextTick()
    // Instant follow during the stream: smooth scrolling fights the touch
    // scroller on device and lags dense token bursts.
    scrollChatToBottom('auto')
})

/*
 * ⛔ 0.1.48 (scoperto con la cura del testo doppio): il primo messaggio di una chat nuova crea la chat, ma la bozza passava da
 * «nuova» alla chat solo a giro FINITO (`entraNellAmbito` dopo `controller.send`). Il testo scritto nel frattempo finiva sotto
 * «nuova» e il campo si svuotava alla fine della risposta (misurato: 1 volta su 2 scrivendo mentre il giro si chiude). La bozza
 * segue la chat nell'istante in cui l'invio le dà un'identità; dopo il giro `entraNellAmbito` trova lo stesso ambito e non tocca
 * il testo. Come Hermes (`use-composer-draft.ts:705-720`: «the text the user kept typing follows the chat instead of vanishing»).
 */
let inviandoDaChatNuova = false
watch(() => ambitoBozza(), async (nuovo, vecchio) => {
    if (inviandoDaChatNuova && vecchio === 'new' && nuovo !== 'new') void draft.activateScope(nuovo)
    libraryTurnOverride.value = null
    liveEdge.rejoin()
    await nextTick()
    scrollChatToBottom('auto')
})

/**
 * ⛔ Owner 2026-09-13 (foto del Pad): «Riprendi da qui» tagliata a meta' dal
 * compositore, e l'avviso «Domanda e risposta eliminate» sopra il campo. La causa
 * era una: a chat VUOTA questa misura valeva 0. Veniva da aee2f5ba (12/09), quando
 * il compositore stava DENTRO la home; l'owner l'ha poi voluto sempre agganciato in
 * basso, anche a chat vuota, e lo 0 e' rimasto. Chi lo legge: il fondo dello
 * scorrimento e la regione degli avvisi.
 */
function publishComposerHeight(): void {
    const el = composerWrap.value
    if (!el) return
    const height = Math.ceil(el.getBoundingClientRect().height) || 180
    document.documentElement.style.setProperty('--talos-composer-height', `${height}px`)
}

async function onSend(): Promise<void> {
    const text = prompt.value
    // Capture the exact one-turn object before any draft/storage await. The
    // sheet always publishes a new object, so a later edit is distinguishable
    // and must not be cleared by this older send.
    const turnPolicy = libraryTurnOverride.value
    void talosLightImpact()
    // ⭐ La provenienza si legge PRIMA di svuotare il campo: dopo, la bozza è
    // vuota e la risposta sarebbe sempre «no».
    // ⭐ Il booleano non si butta più: dice se QUESTO messaggio nasce di voce,
    // e da oggi serve a due cose — leggere la risposta, e marcare il messaggio
    // col microfono. Vedi `lib/voice/messaggioDettato.ts`.
    const diVoce = voce.value?.catturaInvio() ?? false
    // la lingua delle risposte (owner 28/10): la lingua che la dettatura ha sentito, letta PRIMA di chiudere la dettatura
    const linguaSentita = diVoce ? dictation.linguaSentita.value : null
    // SF5-3: a live mic must not survive the send — late partials would
    // resurrect the sent text into the composer.
    dictation.cancel()
    controller.clearPromptEnhancement()
    draft.updatePrompt('')
    await draft.flush()
    // Owner 2026-07-25: sending your own message always snaps to the bottom —
    // rejoin the live edge so the message-add watch auto-scrolls (it was gated
    // when the user had scrolled up).
    rejoinLiveEdge()
    inviandoDaChatNuova = ambitoBozza() === 'new'
    // la lingua solo quando c'è: senza, la chiamata resta quella di sempre (le prove della schermata la tengono ferma)
    let accepted: boolean
    try {
        accepted = await (linguaSentita
            ? controller.send(text, turnPolicy, diVoce, linguaSentita)
            : controller.send(text, turnPolicy, diVoce))
    } finally {
        inviandoDaChatNuova = false
    }
    if (!accepted) {
        draft.updatePrompt(text)
        await draft.flush()
        await nextTick()
        composer.value?.focusPrompt()
        return
    }
    if (libraryTurnOverride.value === turnPolicy) {
        libraryTurnOverride.value = null
    }
    await entraNellAmbito()
}

/*
 * ⭐⭐ B3 F4-A (24/09) — ACCODA, LA CODA DEL GIRO, RIPRENDI. Decisioni owner D-B3-01…04 (`.claude/b3/LEDGER-B3-…`).
 *
 * La schermata collega soltanto: le regole stanno nello store (`enqueue`, `steerQueued`, `sendQueuedNow`…), nel
 * controller (`canQueue`, `queueMessage`, `turnUsesTools`, `canResume`, `resumeSession`) e in `lib/chat/codaDelGiro.ts`.
 * La striscia e «Riprendi» stanno in `TalosMobileCodaDellaChat.vue` e `TalosMobileRiprendiGiro.vue`, caricati a richiesta
 * (tetto del pacchetto d'avvio, `scripts/verify-initial-chunk.mjs`).
 */
const sessioneAperta = computed(() => chat.activeSession.value?.id ?? null)
const codaAperta = computed(() => (sessioneAperta.value ? chat.queueOf(sessioneAperta.value) : null))
/** I tetti si leggono solo quando c'è un rifiuto da dire: il modulo della coda non entra nel pacchetto d'avvio. */
async function rifiutoDellaCoda(rifiuto: string): Promise<string> {
    const { CODA_TETTO_CARATTERI, CODA_TETTO_VOCI } = await import('@/lib/chat/codaDelGiro')
    const numero = new Intl.NumberFormat(locale.value)
    if (rifiuto === 'coda-piena') return t('chat.queueRefusedFull', { max: numero.format(CODA_TETTO_VOCI) })
    if (rifiuto === 'troppo-lungo') return t('chat.queueRefusedTooLong', { max: numero.format(CODA_TETTO_CARATTERI) })
    if (rifiuto === 'vuoto') return t('chat.queueRefusedEmpty')
    return t('chat.queueRefusedUnavailable')
}

/**
 * Accoda il testo del compositore. Stessa strada dell'invio per la bozza: il campo si svuota SUBITO e la bozza salvata
 * con lui; un rifiuto (coda piena, troppo lungo) rimette il testo com'era e lo dice con l'avviso della schermata.
 *
 * ⛔ Se nel frattempo il giro è FINITO (il tocco arriva un attimo dopo), non c'è più niente dietro cui mettersi in fila:
 *   parte come un invio normale — quello che la coda avrebbe fatto un istante dopo. Mai perso in silenzio (Hermes
 *   issue #64578: /queue inviati a giro appena concluso venivano persi).
 */
async function onQueue(text: string): Promise<void> {
    if (!text.trim()) return
    if (!controller.canQueue.value) {
        if (composerBusy.value === 'idle') await onSend()
        return
    }
    void talosLightImpact()
    dictation.cancel()
    draft.updatePrompt('')
    await draft.flush()
    let esito: Awaited<ReturnType<typeof controller.queueMessage>>
    try {
        esito = await controller.queueMessage(text)
    } catch {
        esito = { ok: false, rifiuto: 'nessuna-chat' }
    }
    if (esito.ok) return
    draft.updatePrompt(text)
    await draft.flush()
    toasts.push({ message: await rifiutoDellaCoda(esito.rifiuto), durationMs: 6000 })
    await nextTick()
    composer.value?.focusPrompt(true)
}

// Exposed to the app shell: the header/sidebar (F1-T3) drive these orchestrated
// actions so attachment revocation + draft scoping stay in one place.
defineExpose({ newSession, selectSession, renameSession, deleteSession, sessionActionBusy })

// R2-7 — the SINGLE orchestration truth, registered on the controller so
// every surface (Chats page, tablet panel, sidebar) flows through it.
// Errors PROPAGATE: each caller keeps its own error UX (dialog vs toast).
const orchestrator = {
    /**
     * Owner 2026-07-31, twice: "Rendila temporanea" made a new ORDINARY chat on
     * every press, and the button never changed.
     *
     * This was why. The orchestrator is registered on the controller, so every
     * surface flows through it — and it declared no parameters, so `{ ephemeral:
     * true }` was dropped here, silently, one frame after being chosen. The
     * feature was never reaching the store at all.
     *
     * Options are forwarded now. And a test that mocks the controller cannot
     * see this: the one below asserts the resulting SESSION, not the call.
     */
    async newSession(options?: { ephemeral?: boolean }): Promise<void> {
        controller.clearPromptEnhancement()
        await draft.flush()
        await cambiaAmbito(() => controller.newSession(options))
        ripresa?.mostraChat()
    },
    async selectSession(sessionId: string): Promise<void> {
        controller.clearPromptEnhancement()
        await draft.flush()
        if (sessionId === activeSessionId.value) {
            await controller.selectSession(sessionId)
        } else {
            await cambiaAmbito(() => controller.selectSession(sessionId))
        }
        // Anche la scelta esplicita della chat già attiva esce da Riprendi.
        ripresa?.mostraChat()
    },
    async renameSession(sessionId: string, title: string): Promise<void> {
        await controller.renameSession(sessionId, title)
    },
    async deleteSession(sessionId: string): Promise<void> {
        controller.clearPromptEnhancement()
        await draft.flush()
        // Gli allegati della chat eliminata non torneranno: i loro grant si revocano.
        if (sessionId === activeSessionId.value) {
            allegatiInCambio = true
            try {
                await attachments.discardAll()
                await controller.deleteSession(sessionId)
                await entraNellAmbito()
            } finally {
                allegatiInCambio = false
            }
            return
        }
        const salvati = await chat.loadComposerAttachments(sessionId).catch(() => [])
        await controller.deleteSession(sessionId)
        await attachments.revokeSaved(salvati)
    },
}
controller.sessionLifecycle.register(orchestrator)
onBeforeUnmount(() => controller.sessionLifecycle.unregister(orchestrator))

function newSession(): void {
    void sessionActions.run(t('chat.actionNewChat'), () => orchestrator.newSession())
}

function selectSession(sessionId: string): void {
    const session = chat.history.find(s => s.id === sessionId) ?? chat.sessions.find(s => s.id === sessionId)
    const title = session ? titoloRipresa(session) : t('chat.newChat')
    requestExit({ kind: 'open', id: sessionId, title }, () => {
        void sessionActions.run(t('chat.actionOpenChat'), () => orchestrator.selectSession(sessionId))
    })
}

function renameSession(sessionId: string, title: string): void {
    void sessionActions.run(t('chat.actionRenameChat'), () => orchestrator.renameSession(sessionId, title))
}

function deleteSession(sessionId: string): void {
    void sessionActions.run(t('chat.actionDeleteChat'), () => orchestrator.deleteSession(sessionId))
}

function retryPersistence(): void {
    void sessionActions.run(t('chat.actionReconnectStorage'), () => chat.retryPersistence())
}

function selectAttachments(): void {
    void attachments.selectFiles()
}

function removeAttachment(itemId: string): void {
    void attachments.remove(itemId)
}

function messageById(messageId: string) {
    return chat.messages.find((message) => message.id === messageId) ?? null
}

async function runMessageAction(action: () => Promise<void>): Promise<void> {
    messageActionError.value = null
    try {
        await action()
    } catch (error) {
        messageActionError.value = talosTranslatableErrorMessage(error, t)
            ?? (error instanceof Error && error.message
                ? error.message
                : t('chat.messageActionFailed'))
    }
}

/**
 * CONT (25/09/2026, owner «Nuovo messaggio «Continua»»): manda «Continua» come messaggio nuovo, per la stessa strada del
 * composer; vale per ogni fornitore (il prefill nella stessa bolla non lo accettano tutti). Solo al tocco: nessuna
 * continuazione automatica («Solo col pulsante»). La bozza nel composer non si tocca.
 */
/** ⭐⭐ P4-ter passo 2 — «Annulla» sul separatore: una riga che spegne QUELLA compattazione; il modello torna alla storia intera. */
async function annullaCompattazione(at: string): Promise<void> {
    const sessionId = chat.activeSession.value?.id
    if (!sessionId) return
    try {
        await chat.annullaCompattazione(sessionId, at)
    } catch {
        toasts.push({ message: t('chat.compaction.undoFailed'), durationMs: 6000 })
    }
}

async function continuaDopoIlLimite(): Promise<void> {
    rejoinLiveEdge()
    await controller.send(t('chat.continueAfterLimit'), null, false)
}

function reuseMessage(messageId: string): void {
    const message = messageById(messageId)
    if (!message || message.role !== 'user') return
    draft.updatePrompt(message.content)
    void nextTick(() => composer.value?.focusPrompt())
}

function resendMessage(messageId: string): void {
    void runMessageAction(() => controller.resendMessage(messageId))
}

function deriveLibraryFilename(content: string): string {
    const firstLine = content.split('\n').map((line) => line.replace(/^#+\s*/, '').trim()).find((line) => line.length > 0) ?? 'response'
    const slug = firstLine.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 48) || 'response'
    return `${slug}.md`
}

// Owner 2026-07-25: save any assistant reply straight into the Library.
function saveMessageToLibrary(messageId: string): void {
    const message = messageById(messageId)
    if (!message || message.role !== 'assistant' || message.content.trim() === '') return
    void runMessageAction(async () => {
        /**
         * Famiglia B — the one save that knows the WHOLE story.
         *
         * The reply carries the profile that wrote it, and the message before
         * it is the prompt that asked for it. So this is the first place where
         * the origin record can be complete: which model, on which provider,
         * answering which turn. Elsewhere the prompt id is not yet reachable and
         * the record says null rather than guessing.
         *
         * The prompt is REFERENCED, never copied (P-05): a copy would be a
         * second body of personal text to delete twice and forget twice, while a
         * reference dies with the chat — which is what deleting a conversation
         * is supposed to mean.
         */
        const index = chat.messages.findIndex((candidate) => candidate.id === messageId)
        const prompt = chat.messages.slice(0, Math.max(index, 0)).reverse()
            .find((candidate) => candidate.role === 'user') ?? null
        const profile = controller.profiles.value
            .find((candidate) => candidate.id === message.model_profile_id) ?? null
        const testo = (await import('@/lib/chat/testoMostrato')).talosMessaggioMostrato(message)
        const file = await attachments.saveGenerated({
            name: deriveLibraryFilename(testo),
            mediaType: 'text/markdown',
            text: testo,
        }, {
            model: profile?.model ?? null,
            provider: profile?.provider ?? null,
            promptMessageId: prompt?.id ?? null,
        })
        toasts.push({ message: tTesto('chat.savedNamedLibrary', { name: file.display_name }), durationMs: 6000 })
    })
}

function retryAssistantMessage(messageId: string): void {
    void runMessageAction(() => controller.retryAssistantMessage(messageId))
}

/**
 * Owner 2026-09-13 — «Condividi»: la risposta in Markdown al foglio di Android.
 * Se il foglio non c'e', il testo va negli appunti e lo si dice.
 */
function shareMessage(messageId: string): void {
    const message = messageById(messageId)
    if (!message || message.content.trim() === '') return
    void runMessageAction(async () => {
        // Pigro: il foglio di condivisione serve al tocco, non alla prima schermata (pezzo d'avvio, 0.1.54).
        const [{ shareTalosMessageMarkdown }, { talosMessaggioMostrato }] = await Promise.all([import('@/lib/chat/messageShare'), import('@/lib/chat/testoMostrato')])
        const outcome = await shareTalosMessageMarkdown(talosMessaggioMostrato(message), t('chat.shareMessageTitle'))
        if (outcome === 'copied') toasts.push({ message: t('chat.shareCopied'), durationMs: 4000 })
    })
}

/** «Dettagli esecuzione»: il foglio si apre subito e si riempie quando le righe arrivano. */
interface RunDetailsState {
    messageId: string
    activities: NonNullable<Awaited<ReturnType<typeof chat.listTurnToolActivities>>> | 'unavailable' | undefined
    run: TalosRunRecord | null
    cost: TalosRunCost | undefined
}
const runDetails = ref<RunDetailsState | null>(null)
/** Aggiorna il foglio SOLO se e' ancora quello dello stesso messaggio: una lettura lenta non scrive su un altro. */
function aggiornaDettagli(messageId: string, patch: Partial<RunDetailsState>): void {
    if (runDetails.value?.messageId === messageId) runDetails.value = { ...runDetails.value, ...patch }
}
function showRunDetails(messageId: string): void {
    const metadata = chat.messages.find((message) => message.id === messageId)?.metadata
    runDetails.value = { messageId, activities: undefined, run: null, cost: undefined }
    void chat.listTurnToolActivities(messageId)
        .then((activities) => aggiornaDettagli(messageId, { activities: activities ?? 'unavailable' }))
        .catch(() => aggiornaDettagli(messageId, { activities: 'unavailable' }))
    void (async () => {
        const [{ talosReadRunRecord }, { talosResolveRunCost }] = await Promise.all([
            import('@/lib/chat/runDetails'),
            import('@/lib/chat/runCost'),
        ])
        const run = talosReadRunRecord(metadata)
        if (!run) return aggiornaDettagli(messageId, { run: null, cost: { kind: 'unknown' } })
        aggiornaDettagli(messageId, { run })
        // Costo vero (OpenRouter) o gratis (locale): il listino non serve, e non si scarica.
        const subito = talosResolveRunCost(run, null)
        if (subito.kind === 'real' || subito.kind === 'free') return aggiornaDettagli(messageId, { cost: subito })
        const { talosDefaultPriceListPorts, talosLoadOpenRouterPriceList } = await import('@/services/openRouterPriceList')
        const listino = await talosLoadOpenRouterPriceList(await talosDefaultPriceListPorts()).catch(() => null)
        aggiornaDettagli(messageId, { cost: talosResolveRunCost(run, listino) })
    })().catch(() => aggiornaDettagli(messageId, { cost: { kind: 'unknown' } }))
}

/**
 * Owner 2026-09-13 — «Elimina» toglie la coppia domanda-risposta SUBITO, con
 * «Annulla» per 5 secondi. La stessa costante regge l'avviso e la cancellazione.
 */
function deleteMessageTurn(messageId: string): void {
    talosTogliTurnoConAnnulla(chat, messageId)
}

function focusComposer(): void {
    void nextTick(() => composer.value?.focusPrompt())
}

function requestPromptEnhancement(): void {
    void controller.enhancePrompt(prompt.value).catch(() => {
        // The controller publishes the sanitized actionable error consumed by the composer.
    })
}

// F4-#20: a blocked enhancement surfaces its reason and puts the user where
// the fix happens — in the composer.
function onEnhanceBlocked(reason: string): void {
    toasts.push({ message: reason, durationMs: 5000 })
    focusComposer()
}

function cancelPromptEnhancement(): void {
    controller.clearPromptEnhancement()
    focusComposer()
}

function insertPromptEnhancement(): void {
    const result = promptEnhancement.value
    if (!result) return
    void (async () => {
        const separator = prompt.value ? '\n\n' : ''
        draft.updatePrompt(`${prompt.value}${separator}${result.enhanced_prompt}`)
        await draft.flush()
        controller.clearPromptEnhancement()
        focusComposer()
    })()
}

function replacePromptEnhancement(): void {
    const result = promptEnhancement.value
    if (!result) return
    void (async () => {
        draft.updatePrompt(result.enhanced_prompt)
        await draft.flush()
        controller.clearPromptEnhancement()
        focusComposer()
    })()
}

function selectSlashCommand(commandId: TalosMobileCommandId): void {
    // Owner 2026-07-25 (defect #6): four commands claimed "not installed" while
    // the feature shipped and worked. The registry no longer lies, so the
    // handler has to actually run them.
    const run = () => void sessionActions.run(t('chat.actionRunCommand'), async () => {
        draft.updatePrompt('')
        await draft.flush()
        controller.clearPromptEnhancement()

        if (commandId === 'new_session') {
            await cambiaAmbito(() => controller.newSession())
            return
        }
        if (commandId === 'open_browse') {
            await controller.setBrowseMode(true)
            return
        }
        if (commandId === 'open_context_vault') {
            await router.push({ name: 'context' })
            return
        }
        if (commandId === 'attach_file') {
            selectAttachments()
            return
        }
        if (commandId === 'export_report') {
            emit('export')
            return
        }
        if (commandId === 'open_doctor') {
            await router.push({ name: 'doctor' })
            return
        }
        if (commandId === 'open_notes') {
            await router.push({ name: 'notes' })
            return
        }
        if (commandId === 'open_tasks') {
            await router.push({ name: 'tasks' })
            return
        }
        if (commandId === 'open_model_center') {
            await router.push({ name: 'settings-models' })
        }
    })
    // Il comando può essere esso stesso una bozza. Si decide prima di svuotarla.
    if (commandId === 'new_session') requestExit({ kind: 'new' }, run)
    else run()
}

// Owner 12/09 20:10: la navigazione MANUALE (interruttore, /browse, pillola del link) non ha
// piu' una superficie nella chat. Il browser locale resta per gli strumenti del modello.

onMounted(async () => {
    // Prima di ogni `await`: se la schermata si smonta mentre carica, `onBeforeUnmount` li ha già da togliere.
    document.addEventListener('touchend', fineDelTocco, { capture: true, passive: true })
    document.addEventListener('touchcancel', fineDelTocco, { capture: true, passive: true })
    // La bozza e Riprendi aspettano l'archivio, mai gli elenchi dei modelli dalla rete: erano 3 secondi di chat vuota.
    await Promise.race([checkProfiles(), controller.archivio])
    await entraNellAmbito()
    if (ripresa) ripresa.pronta.value = true
    publishComposerHeight()
    if (typeof ResizeObserver !== 'undefined' && composerWrap.value) {
        /*
         * ⛔⛔ DUE riquadri, e il secondo è la cura di S-1 — MISURATO sul Pad
         * il 2026-08-13, telefono in orizzontale: il compositore copriva la
         * risposta. Schermo 2400×1080, la scheda disegnata a y 984-1080+, cioè
         * oltre il bordo. Lo spazio riservato in fondo vale
         * `--talos-composer-height`, e dopo una rotazione restava quello di
         * prima: il compositore può restare alto uguale, è la FINESTRA che
         * cambia. Il riquadro della lista invece cambia sempre.
         *
         * ⛔ Riusare questo osservatore invece di un ascoltatore sulla finestra
         * è costato 148 byte in meno al grafo d'avvio (603.218 → 603.070).
         */
        heightObserver = new ResizeObserver(() => {
            publishComposerHeight()
            // ⛔ Si torna in fondo SOLO se ci si era: chi stava leggendo un
            // messaggio di ieri non dev'essere teletrasportato perché ha girato
            // il telefono.
            if (liveEdge.canAutoScroll()) void nextTick(scrollChatToBottom)
        })
        heightObserver.observe(composerWrap.value)
        if (chatScroll.value) heightObserver.observe(chatScroll.value)
        // ⛔ D-VIS-4 (Pad, vc153): durante il prefill compaiono righe nuove (intestazione, stato) e nessuno riportava giù;
        // il compositore le copriva. Il contenuto cresce → in fondo, se si segue (`use-stick-to-bottom` osserva lo stesso).
        if (contenutoChat.value) heightObserver.observe(contenutoChat.value)
    }
})
onBeforeUnmount(() => {
    document.removeEventListener('touchend', fineDelTocco, { capture: true })
    document.removeEventListener('touchcancel', fineDelTocco, { capture: true })
    cancelChatScroll()
    pendingChatScroll = null
    heightObserver?.disconnect()
    heightObserver = null
    void draft.dispose()
})
</script>

<template>
    <section
        data-testid="mobile-screen"
        :aria-label="t('navigation.chat')"
        class="relative flex h-full min-h-0 flex-1 flex-col bg-transparent"
    >
        <div v-if="messageActionError" role="alert" class="mx-3 mt-3 rounded-md border border-[var(--talos-danger-border)] bg-[var(--talos-danger-soft)] p-3 text-sm text-[var(--talos-danger)]">
            {{ messageActionError }}
        </div>

        <div v-if="draftError || preferenceError" role="alert" class="mx-3 mt-3 rounded-md border border-[var(--talos-danger-border)] bg-[var(--talos-danger-soft)] p-3 text-sm text-[var(--talos-danger)]">
            {{ draftError || preferenceError }}
        </div>

        <!-- 16/10 (Pad): `relative` fa dello scorrimento il blocco contenitore dei testi `sr-only` (assoluti) dei messaggi: senza,
             sfuggivano al suo taglio e allungavano `main.overflow-hidden` (14.827 px con 79 messaggi), che poi un focus() o uno
             scrollIntoView facevano scorrere con tutta la schermata. Come lo scorrimento del Codice (K3-AP3). -->
        <div
            ref="chatScroll"
            class="relative flex-1 touch-pan-y overflow-y-auto overscroll-contain"
            :class="settings.state.shell.immersive_header ? 'pt-[calc(3.5rem+env(safe-area-inset-top))]' : ''"
            data-testid="talos-chat-scroll"
            @scroll.passive="onChatScroll"
            @touchstart.passive="liveEdge.touchStart(dalCompositore($event))"
        >
            <div ref="contenutoChat" class="flex min-h-full flex-col pb-[calc(var(--talos-composer-height,180px)+1.5rem)]">
                <!-- Owner 12/09 20:10: la fascia «Modalità Naviga» non si mostra piu' — «levi ricerca web dalla chat». -->

                <div
                    v-if="chat.sessionBrowserActivities.length"
                    :class="TALOS_CLASSE_COLONNA_CHAT"
                >
                    <TalosMobileBrowserActivity
                        :activities="chat.sessionBrowserActivities"
                        :show-untrusted-evidence="showUntrustedBrowserEvidence"
                    />
                </div>
                <!-- Empty state: brand hero + welcome -->
                <div

                    :class="chat.messages.length ? [] : [
                        ripresa?.coperta.value ? 'invisible' : '', // non ancora deciso fra chat e Riprendi: il posto resta, vuoto
                        'chat-home flex flex-1 flex-col items-center text-center',
                        composerExpanded ? 'justify-start' : 'justify-center',
                        motionSceneActive ? 'bg-[radial-gradient(ellipse_at_center,var(--talos-background)_35%,transparent_78%)]' : '',
                        isTemporaryChat && !motionSceneActive ? 'bg-[radial-gradient(ellipse_at_center,color-mix(in_oklab,var(--talos-accent)_10%,transparent)_0%,transparent_70%)]' : '',
                    ]"
                    :data-composer-expanded="String(composerExpanded)"
                    :data-testid="chat.messages.length ? undefined : 'talos-empty-brand'"
                    :data-temporary="String(isTemporaryChat)"
                >
                    <template v-if="chat.messages.length === 0 && chat.state.persistenceStatus !== 'error'">
                        <button
                            v-if="isTemporaryChat"
                            type="button"
                            data-testid="talos-temporary-chat-badge"
                            class="temporary-badge talos-pressable"
                            aria-haspopup="dialog"
                            :aria-label="t('chat.temporaryInfo')"
                            @click="temporaryInfoOpen = true"
                        >
                            <Ghost class="size-4" aria-hidden="true" />
                            {{ t('chat.temporaryBadge') }}
                            <ChevronDown class="size-4" aria-hidden="true" />
                        </button>
                        <span
                            class="talos-short-logo talos-chat-brand-logo"
                            :class="{ 'talos-short-logo-hero': !composerExpanded }"
                            aria-hidden="true"
                        >
                            <span class="talos-short-logo-mark"></span>
                        </span>
                        <TalosWelcomeTitle v-if="!isTemporaryChat" :headline="t('chat.homeTitle')" />
                        <template v-else>
                            <h1 data-testid="talos-temporary-welcome" class="talos-welcome-title">{{ t('chat.temporaryWelcome') }}</h1>
                            <template v-if="!composerExpanded">
                                <p class="temporary-summary" data-testid="talos-home-subtitle">{{ temporaryWelcome }}</p>
                                <p class="temporary-summary" data-testid="talos-temporary-provider">
                                    {{ t(fileLocaleScelto ? 'chat.temporaryLocal' : 'chat.temporaryWelcomeSub') }}
                                </p>
                            </template>
                        </template>

                        <!-- La pillola apre una nuova chat solo dall'ingresso vuoto. -->
                        <button
                            v-if="!composerExpanded"
                            type="button"
                            :data-testid="isTemporaryChat ? 'talos-make-permanent' : 'talos-make-temporary'"
                            class="mode-switch talos-pressable"
                            @click="isTemporaryChat ? makePermanent() : makeAnonymous()"
                        >
                            <MessageSquareText v-if="isTemporaryChat" class="size-4" aria-hidden="true" />
                            <Ghost v-else class="size-4" aria-hidden="true" />
                            {{ isTemporaryChat ? t('chat.makePermanent') : t('chat.temporaryChat') }}
                        </button>

                        <div
                            v-if="checkingProfiles && !composerExpanded"
                            data-testid="talos-setup-loading"
                            class="checking-profiles"
                            role="status"
                        >
                            <LoaderCircle class="size-5 text-[var(--talos-accent)] animate-spin" aria-hidden="true" />
                            {{ t('chat.checkingProfiles') }}
                        </div>
                        <section
                            v-else-if="setupChecklistVisible && !composerExpanded"
                            data-testid="talos-setup-checklist"
                            :aria-label="t('chat.gettingStarted')"
                            class="setup-card"
                        >
                            <header>
                                <h2>{{ t('chat.getSetUp') }}</h2>
                                <button
                                    type="button"
                                    data-testid="talos-setup-dismiss"
                                    :aria-label="t('chat.dismissSetup')"
                                    class="talos-pressable"
                                    @click="dismissSetupChecklist"
                                ><X class="size-4" aria-hidden="true" /></button>
                            </header>
                            <button
                                type="button"
                                data-testid="talos-setup-step-key"
                                class="setup-step talos-pressable"
                                :aria-current="setupHasKey ? undefined : 'step'"
                                @click="router.push({ name: 'settings-models-providers' })"
                            >
                                <CheckCircle2 v-if="setupHasKey" aria-hidden="true" />
                                <CircleDot v-else aria-hidden="true" />
                                <span>{{ t(setupHasKey ? 'chat.profileAvailable' : 'chat.addProfile') }}</span>
                                <ChevronRight aria-hidden="true" />
                            </button>
                            <button
                                type="button"
                                data-testid="talos-setup-step-model"
                                class="setup-step talos-pressable"
                                :aria-current="setupHasKey && !setupHasModel ? 'step' : undefined"
                                @click="router.push({ name: 'settings-models-catalog' })"
                            >
                                <CheckCircle2 v-if="setupHasModel" aria-hidden="true" />
                                <CircleDot v-else-if="setupHasKey" aria-hidden="true" />
                                <Circle v-else aria-hidden="true" />
                                <span>{{ t(setupHasModel ? 'chat.modelAvailable' : 'chat.chooseYourModel') }}</span>
                                <ChevronRight aria-hidden="true" />
                            </button>
                        </section>
                    </template>
                    <!-- Una sola istanza: nella home fra hero e chip; durante la chat agganciata al fondo. -->
                    <div
                        ref="composerWrap"
                        data-testid="talos-composer-position"
                        data-position="docked"
                        class="talos-composer-dock fixed bottom-0 right-0 z-40"
                        :style="{ left: 'var(--talos-tablet-rail, 0px)' }"
                    >
                        <!-- Owner 12/09 19:28 (sul Pad): il compositore resta in basso anche a chat
                             vuota, «come era prima»; chip e «Riprendi da qui» stanno sopra, sotto il
                             titolo. La posizione «dentro la home» del mockup e' stata vista e scartata. -->
                        <div class="talos-docked-composer">
                        <!-- F5-#28: back-to-bottom pill — rejoin the live edge explicitly. -->
                        <Transition
                            enter-active-class="transition duration-150 ease-out"
                            enter-from-class="opacity-0 translate-y-2"
                            enter-to-class="opacity-100 translate-y-0"
                            leave-active-class="transition duration-100 ease-in"
                            leave-to-class="opacity-0 translate-y-2"
                        >
                            <button
                                v-if="liveEdge.showPill.value"
                                type="button"
                                data-testid="talos-back-to-bottom"
                                :aria-label="t('chat.backToLatest')"
                                class="talos-pressable absolute -top-14 left-1/2 z-10 flex min-h-touch min-w-touch -translate-x-1/2 items-center justify-center gap-1.5 rounded-full border border-[var(--talos-border)] bg-[var(--talos-card)]/95 px-3 text-sm text-[var(--talos-text)] shadow-[0_4px_16px_rgba(0,0,0,0.14)] backdrop-blur"
                                @click="rejoinLiveEdge"
                            >
                                <ArrowDown class="size-4" aria-hidden="true" />
                            </button>
                        </Transition>

                        <!-- F5-#29: dictation problems speak where the thumb is — right
                             above the composer, never buried at the top of the thread. -->
                        <!-- ⛔ IL SILENZIO NON SI VESTE DA GUASTO — owner 2026-08-10, dal
                             Pad: microfono in una chat nuova, e in rosso «Il riconoscimento
                             vocale non e' riuscito». In logcat il motore diceva
                             NO_SPEECH_DETECTED: aveva funzionato, non aveva sentito nulla.
                             Chi non ha parlato non ha rotto niente — la riga resta e spiega,
                             ma con i colori di un avviso e senza `role="alert"`, che
                             interrompe chi legge con lo schermo. -->
                        <div
                            v-if="dictation.error.value"
                            :role="dictation.errorCode.value === 'noSpeech' ? 'status' : 'alert'"
                            data-testid="talos-dictation-error"
                            :data-esito="dictation.errorCode.value ?? ''"
                            class="mx-3 mb-2 rounded-md border p-3 text-sm"
                            :class="dictation.errorCode.value === 'noSpeech'
                                ? 'border-[var(--talos-border)] bg-[var(--talos-surface-2)] text-[var(--talos-muted)]'
                                : 'border-[var(--talos-danger-border)] bg-[var(--talos-danger-soft)] text-[var(--talos-danger)]'"
                        >
                            {{ dictation.error.value }}
                        </div>
                        <!-- ⭐ B3 F4-A: la coda della chat aperta, sopra il compositore e dentro il suo contenitore
                             agganciato — la sua altezza entra in `--talos-composer-height`, quindi la conversazione
                             non ci finisce sotto. -->
                        <TalosMobileCodaDellaChat
                            v-if="codaAperta && codaAperta.voci.length > 0"
                            @rejoin="rejoinLiveEdge"
                        />
                        <TalosMobileChatgptLimite v-if="attesaDelPianoQui" :attesa="attesaDelPianoQui" @ferma="chat.stopStreaming()" />
                        <!-- Keep focus through mousedown. Collapsing the composer before
                             mouseup moves the dock controls away from the first tap. -->
                        <button
                            v-if="isTemporaryChat && chat.messages.length > 0"
                            type="button"
                            data-testid="talos-temporary-chat-notice"
                            class="temporary-note talos-pressable"
                            aria-haspopup="dialog"
                            @mousedown.prevent
                            @click="temporaryInfoOpen = true"
                        >
                            <Ghost class="size-4 shrink-0" aria-hidden="true" />
                            <span>
                                {{ t('chat.temporaryChatNotice') }}
                                {{ t(fileLocaleScelto ? 'chat.temporaryLocal' : 'chat.temporaryChatProviderNotice') }}
                            </span>
                            <ChevronDown class="size-4 shrink-0" aria-hidden="true" />
                        </button>
                        <TalosMobileLocalOpenCard v-if="fileLocaleScelto" :model-path="fileLocaleScelto" />
                        <TalosMobileSavedDraft v-if="savedDraft.length" :text="savedDraft[savedDraft.length - 1]!" @use="draft.takeBack()" @drop="draft.dropAside()" />
                        <!-- Dentro il riquadro misurato: Riprova resta visibile anche in fondo a una chat lunga. -->
                        <section
                            v-if="chat.state.persistenceStatus === 'error' || profileCheckFailed"
                            role="alert"
                            class="setup-card storage-failure"
                        >
                            <AlertTriangle class="size-5 shrink-0" aria-hidden="true" />
                            <div class="min-w-0 overflow-y-auto overscroll-contain">
                                <h2>{{ t(profileCheckFailed ? 'chat.profileCheckFailed' : 'chat.chatStorageError') }}</h2>
                                <p v-if="!profileCheckFailed">{{ talosChatsClosedText(chat.state.persistenceError, t) ?? t('chat.localStorageUnavailable') }}</p>
                            </div>
                            <Button
                                type="button"
                                variant="outline"
                                :data-testid="profileCheckFailed ? 'talos-profiles-retry' : 'talos-chat-storage-retry'"
                                :disabled="sessionActionBusy"
                                @mousedown.prevent
                                @click="profileCheckFailed ? checkProfiles() : retryPersistence()"
                            >{{ t('common.retry') }}</Button>
                        </section>
                        <TalosMobileComposer
                            ref="composer"
                            :prompt="prompt"
                            :model-profiles="profiles"
                            :selected-model-profile-id="selectedModelId"
                            :piano-chatgpt="pianoNelCompositore"
                            :selected-effort="effort"
                            :thinking="thinking"
                            :agent-tools-enabled="agentToolsEnabled"
                            :docked="true"
                            :can-send="canSend"
                            :sending="composerBusy === 'this-chat'"
                            :refreshing-models="refreshingModels"
                            :discovery-problems="discoveryProblems"
                            :send-disabled-reason="motivoInvioSpento"
                            :can-queue="controller.canQueue.value"
                            :queue-disabled-reason="controller.queueDisabledReason.value"
                            :enhancing-prompt="enhancingPrompt"
                            :enhancer-depth="enhancer.depth"
                            :enhancer-model="enhancer.model"
                            :enhancer-effort="enhancer.effort"
                            :enhancer-models="enhancerModels"
                            :prompt-enhancement="promptEnhancement"
                            :prompt-enhancement-error="promptEnhancementError ?? ''"
                            :attachments="attachments.items"
                            :attachment-busy="attachmentBusy"
                            :attachment-error="attachmentError"
                            :context-available="true"
                            :dictation-supported="dictation.visible.value"
                            :dictation-listening="dictation.status.value === 'listening'"
                            :dictation-starting="dictation.status.value === 'starting'"
                            :dictation-level="dictation.level.value"
                            :library-context-enabled="effectiveLibraryContextEnabled"
                            :library-context-mode="effectiveLibraryContextPolicy.mode"
                            :library-source-count="librarySelectedSourceCount"
                            :library-turn-override="libraryTurnOverride"
                            :library-files="libraryTurnFiles"
                            :tool-review-count="controller.pendingToolAuthorizations.value.length + controller.toolAuthorizationRecoveries.value.length"
                            @review-tools="controller.showToolAuthorization()"
                            @update:prompt="draft.updatePrompt($event)"
                            @send="onSend"
                            @queue="(text) => void onQueue(text)"
                            @stop="chat.stopStreaming()"
                            :dictation-transcript="trascrizioneViva"
                            @toggle-dictation="void toggleDictation()"
                            @discard-dictation="discardDictation()"
                            @send-dictation="void onSendDictation()"
                            @attach="selectAttachments"
                            @take-photo="attachments.takePhoto"
                            @pick-photos="attachments.pickPhotos"
                            @remove-attachment="removeAttachment"
                            @dismiss-attachment-error="attachments.clearError()"
                            @select-model-profile="selectModel"
                            @select-effort="selectEffort"
                            @select-thinking="setThinking"
                            @set-agent-tools-enabled="setAgentToolsEnabled"
                            :harness-available="harnessAvailable"
                            @preset="onComposerPreset"
                            @navigate="(route) => router.push({ name: route })"
                            @refresh-models="controller.refreshConfiguredProviders()"
                            @open-model-lab="router.push({ name: 'settings-models' })"
                            @open-context="router.push({ name: 'context' })"
                            @enhance-prompt="requestPromptEnhancement"
                            @update-enhancer-depth="(value) => void setEnhancer({ depth: value })"
                            @update-enhancer-model="(value) => void setEnhancer({ model: value })"
                            @update-enhancer-effort="(value) => void setEnhancer({ effort: value as TalosMobileEffortLevel })"
                            @enhance-blocked="onEnhanceBlocked"
                            @cancel-prompt-enhancement="cancelPromptEnhancement"
                            @insert-prompt-enhancement="insertPromptEnhancement"
                            @replace-prompt-enhancement="replacePromptEnhancement"
                            @select-slash-command="selectSlashCommand"
                            @update-library-turn-override="libraryTurnOverride = $event"
                        >
                            <TalosMobileChatgptPastiglia v-if="pianoChatgptInUso && layoutDelTablet.isTablet.value" />
                        </TalosMobileComposer>
                        </div>
                    </div>

                    <template v-if="chat.messages.length === 0 && showShortcuts">
                    <!-- «Riprendi da qui» (`.resume-section`): le ultime due chat (una sul telefono), e la via
                         a tutte. Solo quando c'e' qualcosa da riprendere. -->
                    <section
                        v-if="!isTemporaryChat && chatDaRiprendere.length"
                        data-testid="talos-resume-section"
                        class="talos-resume-section"
                        :aria-label="t('chat.resumeTitle')"
                    >
                        <div class="talos-resume-head">
                            <h2>{{ t('chat.resumeTitle') }}</h2>
                            <button type="button" data-testid="talos-resume-all" class="talos-resume-all talos-pressable" @click="tutteLeChat">
                                {{ t('chat.allChats') }}<ChevronRight class="size-4" aria-hidden="true" />
                            </button>
                        </div>
                        <div class="talos-resume-grid">
                            <button
                                v-for="session in chatDaRiprendere"
                                :key="session.id"
                                type="button"
                                class="talos-resume-card talos-pressable"
                                :data-testid="`talos-resume-${session.id}`"
                                :aria-label="tTesto('chat.openNamed', { title: titoloRipresa(session) })"
                                @click="selectSession(session.id)"
                            >
                                <span class="talos-resume-icon" aria-hidden="true"><MessageSquareText class="size-5" /></span>
                                <span class="min-w-0">
                                    <strong>{{ titoloRipresa(session) }}</strong>
                                    <small v-if="session.has_draft && session.has_messages === false" class="talos-draft-chip" data-testid="talos-chat-draft-marker">{{ t('chat.draftMarker') }}</small>
                                    <small v-else>{{ quandoRipresa(session) || t('chat.resumeConversation') }}</small>
                                </span>
                            </button>
                        </div>
                    </section>
                    <!-- Le chip di prompt del mockup (`.prompt-chips`): precompilano, non
                         inviano. Spariscono quando il compositore e' espanso, come la pillola. -->
                    <div
                        data-testid="talos-prompt-chips"
                        class="talos-prompt-chips"
                        role="group"
                        :aria-label="t('chat.promptChipsLabel')"
                    >
                        <button type="button" data-testid="talos-prompt-slides" class="talos-prompt-chip talos-pressable" @click="chipPresentazione">
                            <Presentation class="size-4" aria-hidden="true" />{{ t('chat.promptSlides') }}
                        </button>
                        <button type="button" data-testid="talos-prompt-analyze" class="talos-prompt-chip talos-pressable" @click="chipAnalizza">
                            <FileSearch class="size-4" aria-hidden="true" />{{ t('chat.promptAnalyze') }}
                        </button>
                        <!-- Owner 12/09 20:05-20:10: «via ricerca web». Questa chip apre la Ricerca
                             approfondita (decisione 15:45): resta, con l'ampolla della stazione al
                             posto del mondo, che la faceva sembrare una ricerca sul web. -->
                        <button type="button" data-testid="talos-prompt-research" class="talos-prompt-chip talos-pressable" @click="chipRicerca">
                            <Telescope class="size-4" aria-hidden="true" />{{ t('chat.promptResearch') }}
                        </button>
                        <button type="button" data-testid="talos-prompt-more" class="talos-prompt-chip talos-pressable" @click="chipAltro">
                            <MoreHorizontal class="size-4" aria-hidden="true" />{{ t('chat.promptMore') }}
                        </button>
                    </div>
                    </template>
                </div>

                <template v-if="chat.messages.length > 0">
                <!-- Conversation -->
                <TalosMobileMessageList
                    :messages="chat.messages"
                    :sending="composerBusy === 'this-chat'"
                    :model-labels="modelLabels"
                    :message-style="settings.state.chat_layout.message_style"
                    :text-scale="settings.state.chat_layout.bubble_scale"
                    :has-older-messages="chat.state.hasOlderMessages"
                    :loading-older-messages="chat.state.loadingOlderMessages"
                    :pending-authorization-ids="attesePendenti"
                    :diagnostica="settings.state.shell?.debug_diagnostics === true"
                    @reuse="reuseMessage"
                    @resend="resendMessage"
                    @retry="retryAssistantMessage"
                    @save-to-library="saveMessageToLibrary"
                    @share="shareMessage"
                    @details="showRunDetails"
                    @delete="deleteMessageTurn"
                    @review-authorization="controller.showToolAuthorization()"
                    @continue-after-limit="continuaDopoIlLimite"
                    :compattazione-in-corso="chat.state.compattazioneInCorso !== null && chat.state.compattazioneInCorso === chat.activeSession.value?.id"
                    :compattazione-controllo="chat.state.compattazioneControllo.includes(chat.activeSession.value?.id ?? '')"
                    @undo-compaction="annullaCompattazione"
                />
                <!--
                    ⭐ B3 «Riprendi» (D-B3-03): in fondo alla conversazione, SOLO quando l'ultimo tuo messaggio non ha una
                    risposta completa (interrotta, fallita, o l'app si è chiusa a metà). Non un pulsante sempre acceso:
                    compare dove serve e dice cosa fa, perché «riprendi» da solo non dice se rifà, continua o riscrive.
                -->
                <TalosMobileRiprendiGiro v-if="controller.canResume.value" @rejoin="rejoinLiveEdge" />
                <TalosMobileRunDetailsSheet
                    v-if="runDetails"
                    :activities="runDetails.activities"
                    :run="runDetails.run"
                    :cost="runDetails.cost"
                    @close="runDetails = null"
                />
                </template>
            </div>
        </div>



        <!--
            ⭐ IL GIRELLO E' UN OVERLAY, non un paragrafo dentro l'introduzione.

            Owner 2026-08-09: «deve essere un popup overlay non innestato nello
            sfondo chat, fatto in modo pulito e verificato visivamente».

            ⛔ E annidarlo li' non era solo brutto: l'introduzione si vede solo a
            chat VUOTA, quindi chi apriva una conversazione gia' piena non aveva
            NESSUN segnale al centro mentre l'archivio si apriva. Il girello
            c'era per meta' delle persone.

            Sta qui, fratello della radice della schermata e non figlio di
            nessun contenitore che scorre: cosi' resta al centro dello schermo
            invece di seguire la lista dei messaggi.

            z-[80]: sopra il compositore (z-40) e il suo foglio (z-[75]), sotto i
            pannelli a tutto schermo (z-[85] e z-[95]) — che mentre l'archivio si
            apre non possono essere aperti, ma se un giorno lo fossero avrebbero
            ragione loro.

            Il velo prende i tocchi di proposito: finche' l'archivio non e'
            aperto non c'e' niente da toccare sotto, e un tasto che risponde
            senza poter fare niente e' peggio di un tasto che non risponde.

            Owner 29/10 sera (mockup «Caricamenti vivi» v6, «Quella della Chat
            ovunque»): il velo e la carta sono ora `TalosAttesaCarta`, le stesse
            classi di qui, per tutte le pagine che aspettano vuote; dopo 2 s
            accanto al testo compaiono i secondi.
        -->
        <TemporaryChatInfo
            v-if="temporaryInfoOpen && isTemporaryChat"
            :title="t('chat.temporaryInfo')"
            testid="talos-temporary-info"
            @close="temporaryInfoOpen = false"
        >
            <div class="temporary-details">
                <p>{{ temporaryWelcome }}</p>
                <p>{{ t(fileLocaleScelto ? 'chat.temporaryLocal' : 'chat.temporaryWelcomeSub') }}</p>
                <p>{{ t('chat.temporaryDetails') }}</p>
                <Button type="button" class="min-h-touch w-full" @click="temporaryInfoOpen = false">{{ t('chat.temporaryDone') }}</Button>
            </div>
        </TemporaryChatInfo>
        <TalosAttesaCarta
            v-if="archivioInCaricamento"
            testid="talos-chat-loading"
            :testo="t('chat.loadingChats')"
        />

    </section>
</template>

<style scoped src="./chatScreen.css"></style>
