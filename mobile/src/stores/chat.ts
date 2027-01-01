import type { TalosComposerAttachmentDraft } from '@/repositories/chatRepository'
import { talosTurnToolActivities } from '@/lib/chat/turnActivities'
import { talosTurnoNelleViste } from '@/lib/chat/turnoNelleViste'
import { creaCancelloInvio, type TalosPuoPartire } from '@/lib/chat/cancelloInvio'
import { computed, reactive, readonly, ref, type Ref } from 'vue'
import { talosEphemeralSessionId, talosIsEphemeralSessionId } from '@/lib/chat/ephemeralSession'
import type { TalosTranslate } from '@/i18n/contracts'
import type { TalosAttrezzoDelGiro, TalosConfineDelGiro } from '@/lib/chat/sequenzaDelTurno'
import type { TalosBozzaAttrezzo } from '@/lib/chat/providerContracts'
import type { TalosEsitoDiStrumento } from '@/lib/tools/agentLoop'
import { talosTranslatableErrorMessage } from '@/i18n/uiErrors'
import { talosSegnaToccoLocale } from '@/lib/chat/providers/localTrace'
import type {
    TalosMobileMessageRole,
    TalosMobileMessageState,
    TalosMobileMessageView,
    TalosMobileBrowserActivityView,
} from '@/components/chat/mobileChatTypes'
import { parseTalosMobileBrowserEvidenceEnvelope } from '@/lib/browser/browserContracts'
import type { ParzialeDelGiro } from '@/lib/chat/parzialeDelGiro'
import { capturedReasoning, caricaSequenza, metadatiDellaRisposta, rispostaInterrotta, visibile } from '@/lib/chat/rispostaInterrotta'
import { talosMessageReasoning } from '@/lib/chat/messageReasoning'
import { talosEsitoAutorizzazione } from '@/lib/chat/esitoAutorizzazione'
import { TALOS_METADATA_SCHERMO } from '@/lib/tools/tracciaAzione'
import { talosCreateReasoningGate } from '@/lib/chat/reasoningGate'
import type { TalosMobileInputPart } from '@/lib/chat/attachmentContracts'
import {
    createTalosChatSendIdentity,
    type TalosChatSendIdentity,
    type TalosChatSendPreparation,
    type TalosChatSendPreparationContext,
} from '@/lib/chat/sendSnapshot'
import {
    applyTalosSessionLibraryContextPolicyPatch,
    parseTalosSessionLibraryContextPolicy,
    type TalosLibraryTurnOverride,
    type TalosSessionLibraryContextPolicyPatch,
    type TalosSessionLibraryContextPolicyV1,
} from '@/lib/chat/libraryPolicy'
import type { TalosToolDefinition } from '@/lib/tools/registry'
import { newTalosMobileId } from '@/lib/mobileIds'
import type { TalosCodaRifiuto, TalosCodaStato, TalosCodaVoce } from '@/lib/chat/codaDelGiro'
import type { TalosCodaDelloStore } from './chatQueue'
import type { TalosPartiCompattazione } from '@/lib/kernel/compattazione'

/** La coda vuota condivisa dello store (la stessa forma di `CODA_VUOTA`, senza tirare il modulo nell'avvio). */
const CODA_VUOTA_DELLO_STORE: TalosCodaStato = Object.freeze({ voci: Object.freeze([]) as readonly TalosCodaVoce[], inPausa: false })
import { TalosMobileProviderError } from '@/lib/chat/providerErrors'
import { TalosUiError } from '@/i18n/uiErrors'
import type {
    TalosChatRepository,
    AppendChatAttachmentInput,
    TalosChatAttachmentBinding,
    TalosLocalChatMessage,
    TalosLocalChatSession,
    TalosLocalToolActivity,
    TalosLocalChatSurface,
    CreateToolActivityInput,
} from '@/repositories/chatRepository'

/**
 * Owner 2026-07-25 (defect #4): opening a chat loaded EVERY message, so the
 * conversations you use most became the slowest to open. The newest page is
 * loaded first and older ones arrive as you scroll up — the shape WhatsApp and
 * ChatGPT both use. 40 covers most conversations in one read.
 */
export const TALOS_MESSAGE_PAGE_SIZE = 40
const CHAT_SESSION_NOT_FOUND = 'TALOS_CHAT_SESSION_NOT_FOUND'
const NEW_CHAT_TITLE = 'New chat'

/**
 * ⭐⭐ IL TITOLO NON SCRITTO — e perché è una stringa VUOTA, non una parola.
 *
 * ## Il difetto, visto sul Pad il 2026-08-13
 *
 * Ventiquattro chat nell'elenco, **tutte** chiamate «Nuova chat», distinguibili
 * solo dall'ora relativa. Eppure `titleFromPrompt` esisteva ed era giusta.
 *
 * La rinomina automatica era guardata da `active.title === NEW_CHAT_TITLE`,
 * cioè contro la costante **inglese**, mentre il controller creava la sessione
 * col titolo **tradotto** (`translate('chat.newChat')` → «Nuova chat»). In
 * italiano `'Nuova chat' === 'New chat'` è falso: la rinomina non partiva mai.
 * In inglese funzionava **per coincidenza**.
 *
 * ⇒ *Nel database va un FATTO, sullo schermo vanno le PAROLE.* Un titolo
 * tradotto scritto in una colonna non è più traducibile: resta nella lingua di
 * quel giorno anche se la persona cambia lingua, e qualunque confronto contro
 * una costante è destinato a mentire in tutte le lingue tranne una.
 *
 * ## ⛔ Perché NON è la stringa vuota
 *
 * Il primo tentativo salvava `''` — «non ancora intitolata» in ogni lingua. Il
 * database lo ha rifiutato: `normalizeChatTitle` solleva
 * `TALOS_CHAT_TITLE_REQUIRED`, perché una chat senza nome non deve esistere.
 * Il segnaposto quindi è **una parola sola, sempre la stessa**, mai tradotta:
 * un gettone stabile che la guardia riconosce in ogni lingua e che chi disegna
 * traduce al momento di mostrarlo.
 */
export const TALOS_TITOLO_DA_SCRIVERE = NEW_CHAT_TITLE

/**
 * Vero se il titolo è ancora quello che nessuno ha scelto.
 *
 * ⛔ Lo usano DUE lati e devono restare d'accordo: la guardia che rinomina alla
 * prima domanda, e ogni schermata che disegna un titolo — che al posto del
 * gettone mette `t('chat.newChat')`. Se i due si separassero tornerebbe esatto
 * il difetto di oggi, solo dall'altra parte.
 */
export function talosDaIntitolare(title: string): boolean {
    return title.trim() === '' || title === NEW_CHAT_TITLE
}

/** Debt A1: a provider-agnostic tool call (hub-and-spoke IR — each adapter translates this to its own wire shape). */
export interface TalosToolCall {
    id: string
    name: string
    /** JSON-encoded arguments, exactly as the provider emitted them. */
    arguments: string
    /** ⛔ Owner 29/12 17:46, solo modelli LOCALI: `testo` = letta dalla risposta, chiede sempre conferma. Assente vale `testo`. */
    provenienza?: 'motore' | 'testo'
}

export interface ChatTurn {
    /** 'tool' carries a tool RESULT back to the model (the DB already had it). */
    role: 'user' | 'assistant' | 'tool'
    content: string
    parts?: TalosMobileInputPart[]
    /** Set on an assistant turn that requested tools. */
    toolCalls?: TalosToolCall[]
    /** Set on a tool turn: which call this result answers. */
    toolCallId?: string
    /**
     * Set on a tool turn: WHICH TOOL produced it. The OpenAI and Anthropic
     * families match a result to its call by id, so this looks redundant — but
     * Gemini matches by `functionResponse.name` and Ollama by `tool_name`, and
     * neither carries a call id at all. Without the name those two cannot be
     * handed a result, which is exactly why they shipped unwired.
     */
    toolName?: string
    /**
     * ⭐⭐ Blocchi del fornitore da rimandare indietro VERBATIM al giro dopo.
     *
     * Oggi: `server_tool_use` e `tool_search_tool_result` della ricerca attrezzi
     * di Anthropic. La documentazione li vuole «unmodified», quindi qui non si
     * normalizza, non si valida e non si riscrive niente — si conserva.
     *
     * ⛔ `unknown[]` di proposito. Un'interfaccia sarebbe una dichiarazione di
     * aver capito una forma che non e' nostra, e il giorno che il fornitore la
     * cambia saremmo noi a romperla riscrivendola.
     *
     * ⛔ Sta sul TURNO e non solo nel risultato di una chiamata: una chat
     * riaperta domani deve poterli rimandare, se no spedisce una conversazione
     * monca — la stessa famiglia della chiamata orfana che avvelena una chat
     * per sempre.
     */
    providerBlocks?: readonly unknown[]
}

// F2-T4 streaming: the completion may stream partial text through handlers.
// Contract: chunks are LIVE-render only; the durable assistant write happens
// exactly once (final text, or the partial marked interrupted).
export interface TalosStreamHandlers {
    onChunk: (text: string) => void
    /**
     * Owner 2026-07-25 (defect #5): the model's reasoning arrives on its own
     * channel. It is rendered collapsed and persisted with the message — it was
     * being discarded, which threw away the one signal that explains an answer.
     */
    onReasoning?: (text: string) => void
    /**
     * Fired when the transport abandons a streamed attempt and re-asks over the
     * buffered path: the trace collected so far belongs to an answer nobody
     * will ever see.
     */
    onReasoningReset?: () => void
    /**
     * ⭐ N13 (owner 02/10): partono gli attrezzi di un giro. Lo store segna dove finiva il giro (testo e ragionamento già arrivati),
     * così ragionamento, righe degli attrezzi e testo restano nell'ordine in cui sono successi, anche dopo il reload.
     */
    onToolRound?: (attrezzi: readonly TalosAttrezzoDelGiro[]) => void
    /** Riga 300 (D1): com'è andato ogni attrezzo del giro appena annunciato da `onToolRound`, nello stesso ordine. */
    onToolEsiti?: (esiti: readonly TalosEsitoDiStrumento[], chiamate?: readonly TalosToolCall[]) => void
    /** ⛔ Owner 20/10/2026: gli attrezzi che il modello sta ancora scrivendo (`providerContracts.ts`). */
    onBozzeAttrezzi?: (bozze: readonly TalosBozzaAttrezzo[]) => void
    signal?: AbortSignal
}

/**
 * Owner 2026-07-26: one search result/page the answer rests on. Kept per ANSWER so the chat
 * can show a "Sources" chip under that reply — a chip listing everything the
 * conversation ever read would not be a citation.
 */
export interface TalosMobileWebSource {
    url: string
    title: string
    site: string | null
    publishedAt: string | null
}

/** Debt A1: the result, not a bare string — `finishReason` is what an agent loop
 *  dispatches on, and it used to be produced by every adapter and then discarded. */
export interface ChatCompletionResult {
    text: string
    /** Controller-owned durable assistant evidence; never provider output. */
    metadata?: Readonly<Record<string, unknown>>
    finishReason?: string | null
    /**
     * ⛔ Il modello ha nominato uno strumento che non esiste.
     *
     * Nasce nell'adattatore locale, che lascia il testo VUOTO invece di
     * mostrare il JSON grezzo alla persona - misurato sul Pad il 2026-08-21 con
     * Gemma 3 4B. ⇒ Chi mostra lo traduce in una frase; senza questo campo
     * resterebbe una risposta bianca senza spiegazione.
     */
    toolCallMissed?: boolean
    /** PAR-087: una chiamata scritta come testo: non si esegue, il ciclo chiede una volta di rifarla. */
    chiamataNelTesto?: boolean
    /**
     * Token accounting exactly as the provider reported it.
     *
     * Every adapter already produced this and nothing consumed it. The Doctor
     * reads it now to show what prompt caching actually did — otherwise
     * "caching is on" is a claim the owner would have to take on faith.
     * Optional and untouched by anything that ignores it.
     */
    usage?: Record<string, number> | null
    /** L'id della chiamata al fornitore, quando lo manda. */
    callId?: string | null
    toolCalls?: TalosToolCall[]
    /**
     * ⭐⭐ Blocchi che il fornitore pretende indietro immutati — il QUINTO ponte.
     *
     * Dichiararlo qui non è ripetizione: `TalosMobileCompletionResult` (il
     * contratto dell'adattatore) e questo tipo sono due cose diverse, e senza
     * questa riga il valore sarebbe arrivato fin qui per morire in silenzio.
     *
     * ⛔ È esattamente il difetto che questo progetto ha già pagato — un valore
     * che non arrivava al quinto strato — e stavolta l'ha trovato il typecheck,
     * perché il campo è DICHIARATO invece di viaggiare dentro uno spread.
     */
    providerBlocks?: readonly unknown[]
    /** Defect #5: kept beside the answer, never mixed into it. */
    reasoning?: string
    /**
     * Owner 2026-07-26: the search results/pages this answer rests on, so the chat can show a
     * "Sources" chip under it. Per ANSWER, never per chat — a chip listing
     * everything the conversation ever read is not a citation.
     */
    sources?: readonly TalosMobileWebSource[]
    /** Tool-produced Vault bindings persisted on the final assistant row. */
    attachments?: readonly AppendChatAttachmentInput[]
}

export interface ChatCompletionInvocation<Runtime> {
    readonly identity: Readonly<TalosChatSendIdentity>
    readonly runtime: Runtime
    /** Durable assistant-only resume; never inferred from the selected chat. */
    readonly continuation?: Readonly<{
        checkpoint_id: string
        checkpoint: Readonly<Record<string, unknown>>
    }>
}

export interface TalosChatContinuationInput<Runtime> {
    readonly identity: Readonly<TalosChatSendIdentity>
    readonly runtime: Runtime
    readonly checkpoint_id: string
    readonly checkpoint: Readonly<Record<string, unknown>>
}

export type ChatCompletion<Runtime = undefined> = (
    turns: ChatTurn[],
    stream?: TalosStreamHandlers,
    /** Tools this turn may call; omitted by callers that have no suite. */
    tools?: readonly TalosToolDefinition<never>[],
    invocation?: ChatCompletionInvocation<Runtime>,
) => Promise<ChatCompletionResult>
export type ChatPersistenceStatus = 'idle' | 'loading' | 'ready' | 'error'

export interface ChatState {
    sending: boolean
    editingMessage: boolean
    streamingText: string | null
    /**
     * WHICH conversation the in-flight reply belongs to.
     *
     * Owner 2026-07-26: he left a chat generating, opened a new one, and a
     * message appeared there on its own. It was not a new message — it was the
     * OTHER chat's reply, because the streaming text is one global field and
     * `selectSession` replaces the message list without touching it. The
     * durable write always went to the right session; only the live rendering
     * was homeless.
     */
    streamingSessionId: string | null
    /**
     * R4 delle righe in corso (bozzetto approvato il 28/10): da quando la risposta in arrivo è di questa conversazione (ms dall'epoca),
     * per i secondi della prima parola e di «Sta scrivendo». Si mette e si toglie insieme a `streamingSessionId`.
     */
    streamingSince: number | null
    /**
     * WHICH chat is generating, not merely that something is.
     *
     * `sending` alone is one flag for the whole app, so every composer read
     * it and every composer showed a Stop button for somebody else's answer
     * (owner 2026-08-03). `streamingSessionId` could not stand in: it is set
     * only once the reply belongs to a conversation, leaving a window where
     * the app knows it is busy and not on whose behalf.
     */
    sendingSessionId: string | null
    /** Defect #5: the reasoning of the reply being streamed right now. */
    streamingReasoning: string | null
    /** ⭐ N13: i confini dei giri di attrezzi della risposta che sta arrivando (`lib/chat/sequenzaDelTurno`). */
    streamingConfini: readonly TalosConfineDelGiro[] | null
    /** ⛔ Owner 20/10/2026: le chiamate che il modello sta scrivendo adesso, prima che il giro parta. */
    streamingBozze: readonly TalosBozzaAttrezzo[] | null
    /** Defect #4: false once the oldest message of the session is on screen. */
    hasOlderMessages: boolean
    loadingOlderMessages: boolean
    lastError: string | null
    /** ⭐⭐ P4-ter passo 2 — la chat che sta riassumendo adesso (riga «Riassumo la conversazione…» con la barra). */
    compattazioneInCorso: string | null
    /**
     * Telefono 0.1.48 (giudice v1585): la chat dove «Compatta ora» sta CONTROLLANDO se il riassunto conviene (riga «Controllo…»),
     * dal tocco all'esito. Sulla 381 il controllo durava 10 s senza niente a schermo; se il riassunto parte, vale `compattazioneInCorso`.
     * Una lista: «occupato» vale per CHAT (giudice v1598 d), e durante il controllo di una chat un'altra può partire col suo.
     */
    compattazioneControllo: readonly string[]
    persistenceStatus: ChatPersistenceStatus
    persistenceError: string | null
    /**
     * ⭐ B3 (24/09/2026) — la coda dei messaggi di OGNI chat, per id di sessione.
     *
     * Decisioni owner 24/09: mentre l'app è occupata si ACCODA (mai un reindirizzo dall'Invio); la coda di un'altra
     * chat parte appena l'app è libera; lo Stop la mette in pausa. Su disco con `saveComposerQueue` (morte del
     * processo); ritrovata all'avvio è sempre in pausa — nessun giro vivo da aspettare. Vedi
     * `.claude/b3/LEDGER-B3-2026-09-24.md`.
     */
    queues: Record<string, TalosCodaStato>
    /** Come è finito l'ultimo giro di ogni chat in questa esecuzione: serve alla pausa e allo stato nell'elenco. */
    turnOutcomes: Record<string, TalosTurnOutcome>
}

export type TalosTurnOutcome = 'concluso' | 'errore' | 'fermato'
export type TalosEnqueueResult =
    | { ok: true; voce: TalosCodaVoce }
    | { ok: false; rifiuto: TalosCodaRifiuto | 'nessuna-chat' }

/*
 * ⭐⭐ P4-ter passo 2 (02/10/2026) — la compattazione della chat (ledger `LEDGER-P4TER-COMPATTATORE-2026-10-02.md`).
 * Lo store decide QUANDO e salva la riga nella storia; il controller fa solo la chiamata al modello.
 */
export type TalosMotivoCompattazioneChat = 'soglia' | 'emergenza' | 'manuale' | 'overflow'
export interface TalosRiassumiInput {
    sessionId: string
    modelProfileId: string | null
    motivo: TalosMotivoCompattazioneChat
    /** I turni che il modello vede adesso (già proiettati da una compattazione precedente). */
    turni: readonly ChatTurn[]
    /** Le parti del nucleo: per i fornitori remoti la richiesta separata e oscurata si costruisce dal `mezzo`. */
    parti: TalosPartiCompattazione
    signal?: AbortSignal
    /**
     * Telefono 0.1.48 (giudice v1536): SOLO oltre la finestra, il tetto del riassunto, lo spazio libero nel limite della richiesta.
     * Giudice v1556: nelle unità della stima del PC, cioè i token veri divisi per k (`kValido`), perché il controller lo traduce in
     * parole. Assente sotto la finestra: la richiesta resta quella di prima.
     */
    spazioDelRiassunto?: number
}
export type TalosRiassuntoEsito = { ok: true, testo: string } | { ok: false, motivo: string }
export interface TalosFinestraCompattazione {
    finestraToken: number | null
    riservaUscita: number | null
    tettoToken: number | null
    /** Il numero vero dell'ultima richiesta, quando il fornitore (o il motore locale) l'ha detto. */
    promptTokens: number | null
}
/** ⭐⭐ Owner 02/10 «Token veri»: la misura della richiesta intera (sistema, attrezzi, turni) che partirebbe con questi turni. */
export interface TalosMisuraRichiesta {
    token: number
    /** `motore`: contata dal tokenizzatore del modello locale; `fornitore`: tarata sul numero vero dell'ultima richiesta. */
    misura: 'motore' | 'fornitore'
    /** Telefono 0.1.48 (giudice v1535, R1): la stima del PC della stessa richiesta intera, per k; assente = k vale 1. */
    stima?: number
}
export type TalosEsitoCompattazioneChat =
    | { ok: true, compattato: true, at: string, tokenPrima: number, tokenDopo: number }
    | { ok: true, compattato: false, motivo: string }
    | { ok: false, motivo: string }

export interface ChatStoreOptions<Runtime = undefined> {
    repository: TalosChatRepository
    translate: TalosTranslate
    makeId?: () => string
    now?: () => string
    /** `modelProfileId`: a chi andranno. Senza, vale come un fornitore esterno. `righe`: la storia, che dice chi le ha già avute. */
    resolveMessageParts?: (
        messageId: string, modelProfileId?: string | null, righe?: readonly TalosLocalChatMessage[],
    ) => Promise<TalosMobileInputPart[]>
    puoPartire?: TalosPuoPartire
    /**
     * Synchronous boundary: copies controller-owned state after session capture
     * and before any retrieval await.
     */
    captureSendRuntime?: (
        identity: Readonly<TalosChatSendIdentity>,
        turnPolicy: TalosLibraryTurnOverride | null,
    ) => Runtime
    prepareSend?: (
        context: TalosChatSendPreparationContext<Runtime>,
    ) => Promise<TalosChatSendPreparation<Runtime>>
    /**
     * ⭐ B3 — consegna una voce della coda passando dalla STESSA strada di un invio normale (modello, attrezzi,
     * permessi li decide il controller, non lo store). `false` = non consegnata: la voce torna in testa e la coda
     * va in pausa, mai persa (Hermes #64578: code degradate in silenzio).
     */
    deliverQueued?: (sessionId: string, voce: TalosCodaVoce) => Promise<boolean>
    /** ⭐ B3 — una chat con un permesso d'attrezzo in attesa non riceve la coda: la domanda aperta viene prima. */
    permissionPendingFor?: (sessionId: string) => boolean
    /** Riga 343: una risposta non è arrivata, e non per uno Stop. `salvo`: un pezzo di testo è rimasto nella chat. */
    rispostaFallita?: (fallita: { id: string; errore: unknown; modello: string | null; salvo: boolean }) => void
    /**
     * ⭐⭐ P4-ter passo 2 — la chiamata al modello per il riassunto: richiesta separata e oscurata per i fornitori remoti,
     * in coda alla conversazione viva per il locale (decisione owner 02/10). Assente = la chat non compatta.
     */
    riassumiConversazione?: (input: TalosRiassumiInput) => Promise<TalosRiassuntoEsito>
    /** ⭐⭐ P4-ter passo 2 — finestra, riserva e numero vero per il modello di questa chat; `null` = non si sa (niente automatico). */
    /** ⭐⭐ Owner 02/10 «Token veri»: i token veri della richiesta con questi turni; `null` = non si sa (si ripiega sulla stima). */
    misuraRichiesta?: (input: { sessionId: string, modelProfileId: string | null, turni: readonly ChatTurn[] }) => Promise<TalosMisuraRichiesta | null>
    finestraPerCompattazione?: (modelProfileId: string | null, sessionId: string) => TalosFinestraCompattazione | null | Promise<TalosFinestraCompattazione | null>
    /** 10/12 (revisione 0.1.54, MEDIO 2): il tetto che il dispositivo ha appena detto, PRIMA del riassunto (`finestraPiccola.ts`). */
    tettoDelDispositivo?: (sessionId: string, tetto: number) => Promise<void>
    /**
     * La lingua delle risposte (owner 28/10/2026, «come scrivi o parli»): `'auto'` o un codice scelto, l'impostazione «Lingua». In
     * Automatica la lingua di ogni messaggio della persona entra nella storia come nota (`storiaConLeChiamate.ts`). Assente = niente note.
     */
    linguaDelleRisposte?: () => string | null
    /** Riga 319 — questo negozio è della barra (una seconda WebView): all'apertura non tocca le risposte a metà, le riprende l'app. */
    barra?: boolean
}

declare const TALOS_CHAT_STORE_RUNTIME: unique symbol

export interface ChatStore<Runtime = undefined> {
    /** @internal Type-only link between a store and its completion runtime. */
    readonly [TALOS_CHAT_STORE_RUNTIME]?: Runtime
    stopStreaming(): void
    readonly messages: readonly TalosMobileMessageView[]
    readonly sessionBrowserActivities: readonly TalosMobileBrowserActivityView[]
    readonly sessions: readonly TalosLocalChatSession[]
    /**
     * The history the user is shown: chats with something in them.
     *
     * A view over `sessions`, never a replacement for it — everything that has
     * to find a chat (boot restoration, the replacement after a delete, the
     * controller's owner lookups) reads the complete list, and only the
     * surfaces that DISPLAY a history read this one.
     */
    readonly history: readonly TalosLocalChatSession[]
    readonly activeSession: Readonly<Ref<TalosLocalChatSession | null>>
    readonly state: Readonly<ChatState>
    initialize(): Promise<void>
    retryPersistence(): Promise<void>
    reloadFromDisk(): Promise<void>
    createSession(
        title?: string,
        modelProfileId?: string | null,
        options?: { ephemeral?: boolean },
    ): Promise<TalosLocalChatSession>
    selectSession(sessionId: string): Promise<void>
    /** Defect #4: prepend the page above the oldest message; returns how many. */
    loadOlderMessages(): Promise<number>
    /** GESTITA-01: rilegge l'esito delle richieste di permesso delle risposte sospese della chat aperta. */
    refreshAuthorizationOutcomes(): Promise<void>
    renameSession(sessionId: string, title: string): Promise<TalosLocalChatSession>
    deleteSession(sessionId: string): Promise<void>
    editUserMessage(sessionId: string, messageId: string, expectedLastMessageId: string): Promise<void>
    /** Owner 2026-09-13: la coppia sparisce subito; «Annulla» per TALOS_TURN_UNDO_MS. */
    hideMessageTurn(messageId: string): string | null
    undoMessageTurn(token: string): boolean
    /** Chiamata da ogni strada che legge o riscrive la storia: una coppia nascosta non va al modello. */
    flushMessageTurnDeletions(): Promise<void>
    /** Le attivita' della coppia domanda-risposta di un messaggio in vista; null se il messaggio non c'e'. */
    listTurnToolActivities(messageId: string): Promise<TalosLocalToolActivity[] | null>
    setSessionArchived(sessionId: string, archived: boolean): Promise<void>
    /** Il sì alle foto di un messaggio per il fornitore di questo modello, scritto con la chat. */
    segnaFotoSi(sessionId: string, messageId: string, destinatario: string | null): Promise<void>
    setSessionLibraryContextPolicy(
        sessionId: string,
        patch: TalosSessionLibraryContextPolicyPatch,
        expectedRevision: number,
        /** N1 (0.1.55): un segno scritto nei metadati della chat nella STESSA scrittura della policy. */
        segno?: Readonly<Record<string, string>>,
    ): Promise<TalosSessionLibraryContextPolicyV1>
    setSessionOrder(orderedIds: string[]): Promise<void>
    exportSnapshot(sessionId?: string): Promise<{
        session: TalosLocalChatSession
        messages: TalosLocalChatMessage[]
        activities: TalosLocalToolActivity[]
        attachments: Array<TalosChatAttachmentBinding & { sha256: string | null }>
    }>
    loadComposerDraft(scopeId?: string | null): Promise<string>
    saveComposerDraft(draft: string, scopeId?: string | null): Promise<void>
    loadComposerAttachments(scopeId: string): Promise<TalosComposerAttachmentDraft[]>
    saveComposerAttachments(scopeId: string, attachments: readonly TalosComposerAttachmentDraft[]): Promise<void>
    setActiveModelProfile(modelProfileId: string | null): Promise<void>
    setSurface(surface: TalosLocalChatSurface): Promise<void>
    recordBrowserActivity(
        sessionId: string,
        input: Omit<CreateToolActivityInput, 'session_id' | 'message_id'>,
    ): Promise<void>
    send(
        text: string,
        modelProfileId?: string | null,
        metadata?: Record<string, unknown>,
        attachments?: readonly AppendChatAttachmentInput[],
        // Fired the moment the user message is COMMITTED (persisted), before the
        // assistant stream — so the composer (text + attachments) can clear
        // immediately instead of lingering for the whole generation.
        onPersisted?: () => void,
        turnPolicy?: TalosLibraryTurnOverride | null,
        targetSessionId?: string | null,
    ): Promise<boolean>
    /**
     * Resume durable assistant work on its captured owner. The continuation is
     * queued behind an active send and never invents another user message.
     */
    continueFromCheckpoint(input: TalosChatContinuationInput<Runtime>): Promise<boolean>
    /** ⭐ B3 — accoda nella chat indicata (predefinita: quella aperta). */
    enqueue(testo: string, sessionId?: string): Promise<TalosEnqueueResult>
    queueOf(sessionId: string): TalosCodaStato
    removeQueued(sessionId: string, id: string): Promise<void>
    editQueued(sessionId: string, id: string, testo: string): Promise<{ ok: true } | { ok: false; rifiuto: TalosCodaRifiuto }>
    resumeQueue(sessionId: string): Promise<void>
    sendQueuedNow(sessionId: string, id: string): Promise<boolean>
    /** ⭐ B3 — «Indirizza» su una voce, solo nella chat che sta rispondendo. */
    steerQueued(sessionId: string, id: string, modo: 'punto-sicuro' | 'ferma-e-riparti'): Promise<boolean>
    consumeSafePointRequest(sessionId: string): boolean
    /** ⭐ B3 — «Riprendi»: rifà la risposta all'ultimo messaggio della persona su una chat interrotta. */
    resumeTurn(modelProfileId?: string | null, turnPolicy?: TalosLibraryTurnOverride | null): Promise<boolean>
    /** ⭐⭐ P4-ter passo 2 — «Compatta ora» (al primo tocco, decisione 153): una riga nella storia, nessun messaggio toccato. */
    compattaOra(sessionId: string): Promise<TalosEsitoCompattazioneChat>
    /** ⭐⭐ P4-ter passo 2 — «Annulla» sul separatore: una riga che spegne la compattazione `at`. */
    annullaCompattazione(sessionId: string, at: string): Promise<void>
}

function toBrowserActivityView(activity: TalosLocalToolActivity): TalosMobileBrowserActivityView | null {
    if (!['session_start', 'navigate', 'snapshot', 'screenshot', 'read', 'click', 'scroll', 'upload', 'wait', 'tabs']
        .includes(activity.operation)) return null
    try {
        return {
            id: activity.id,
            operation: activity.operation,
            status: activity.status,
            occurred_at: activity.created_at,
            evidence: parseTalosMobileBrowserEvidenceEnvelope(activity.evidence),
            failure_code: null,
        }
    } catch {
        return {
            id: activity.id,
            operation: activity.operation,
            status: activity.status,
            occurred_at: activity.created_at,
            evidence: null,
            failure_code: 'TALOS_BROWSER_EVIDENCE_INVALID',
        }
    }
}

function errorMessage(error: unknown, translate: TalosTranslate): string {
    return error instanceof Error && error.message
        ? error.message
        : translate('chat.localStorageFailed')
}

function titleFromPrompt(prompt: string): string {
    return prompt.replace(/\s+/g, ' ').trim().slice(0, 255) || NEW_CHAT_TITLE
}

function toMessageView(
    message: TalosLocalChatMessage,
    attachments: TalosChatAttachmentBinding[] = [],
    toolActivities: TalosLocalToolActivity[] = [],
): TalosMobileMessageView {
    // Debt A1: tool turns are persistable AND readable now (they were collapsed
    // to 'system', which made a tool loop impossible to render).
    const role: TalosMobileMessageRole = message.role
    const view: TalosMobileMessageView = {
        id: message.id,
        ordinal: message.ordinal,
        role,
        content: message.content,
        created_at: message.created_at,
        state: message.state as TalosMobileMessageState,
        model_profile_id: message.model_profile_id,
        run_id: message.run_id,
        metadata: message.metadata,
        // A completed chat row consumes a typed view value, not a second
        // ad-hoc read from the metadata bag. The export uses the same extractor.
        reasoning: message.role === 'assistant'
            ? talosMessageReasoning(message.metadata)
            : null,
    }
    if (attachments.length > 0) {
        view.attachments = attachments.map((attachment) => ({
            id: attachment.id,
            vault_file_id: attachment.vault_file_id,
            grant_id: attachment.grant_id,
            display_name: attachment.display_name,
            media_type: attachment.media_type,
            size_bytes: attachment.size_bytes,
            permissions: [...attachment.permissions],
            grant_status: attachment.grant_status,
        }))
    }
    const browserActivities = toolActivities.flatMap((activity): TalosMobileBrowserActivityView[] => {
        const view = toBrowserActivityView(activity)
        return view ? [view] : []
    })
    if (browserActivities.length > 0) view.browserActivities = browserActivities
    return view
}

function modelIdentity(modelProfileId: string | null): { provider: string | null; model: string | null } {
    if (!modelProfileId) return { provider: null, model: null }
    const separator = modelProfileId.indexOf(':')
    if (separator < 1 || separator === modelProfileId.length - 1) {
        return { provider: null, model: modelProfileId }
    }
    return {
        provider: modelProfileId.slice(0, separator),
        model: modelProfileId.slice(separator + 1),
    }
}

/**
 * Giudice v1623 — il rifiuto del motore locale «la richiesta non entra» (`localAdapter.ts`, `promptTooLongFailure`), riconosciuto
 * dalla sua chiave: il controller lo rilancia col testo tradotto, che cambia con la lingua e non dice niente al classificatore.
 * `tetto` e `servono` sono i numeri del dispositivo in QUEL momento, quando li ha misurati.
 */
const CHIAVI_DEL_RIFIUTO_DEL_DISPOSITIVO = new Set(['models.localPromptTooLongMeasured', 'models.localPromptTooLong'])
function rifiutoDelDispositivo(error: unknown): { tetto: number | null, servono: number | null } | null {
    if (!(error instanceof TalosMobileProviderError) || !CHIAVI_DEL_RIFIUTO_DEL_DISPOSITIVO.has(error.uiMessageKey ?? '')) return null
    const numero = (valore: unknown) => {
        const n = Number(valore)
        return Number.isFinite(n) && n > 0 ? Math.floor(n) : null
    }
    return { tetto: numero(error.uiMessageParameters?.available), servono: numero(error.uiMessageParameters?.required) }
}

/**
 * Il rifiuto del dispositivo detto con le frasi del telefono; `null` se non è quel rifiuto. Mai la frase del rifiuto a schermo
 * (giudice v1630, revisore A): senza misura una frase senza cifre; con la misura, «col riassunto più breve» solo se un riassunto
 * c'è stato (`dopoIlRiassunto`), altrimenti i numeri della richiesta rifiutata e basta. Da un fornitore: cosa fare, mai il suo codice.
 */
function senzaPostoDopoIlRifiuto(error: unknown, signal: AbortSignal, dopoIlRiassunto: boolean, classe: string | null): TalosUiError | null {
    const dispositivo = signal.aborted ? null : rifiutoDelDispositivo(error)
    if (!dispositivo) return !signal.aborted && classe === 'contesto-pieno' ? new TalosUiError('PROVIDER_CONTEXT_TOO_LONG', 'chat.compaction.modelTooLong') : null
    if (dispositivo.tetto === null || dispositivo.servono === null) return new TalosUiError('TALOS_LOCAL_PROMPT_TOO_LONG', 'chat.compaction.deviceTooLong')
    return new TalosUiError('TALOS_LOCAL_PROMPT_TOO_LONG', dopoIlRiassunto ? 'chat.compaction.noRoomForSummary' : 'chat.compaction.deviceTooLongMeasured', {
        required: String(dispositivo.servono), available: String(dispositivo.tetto),
    })
}

/** «Non entra» detto a chi usa Ollama: la finestra si aumenta lì, e il modello non gira sul telefono. I numeri solo se ci sono. */
function fraseDiOllama(error: unknown, modelProfileId: string | null): unknown {
    if (modelIdentity(modelProfileId).provider !== 'ollama' || !(error instanceof TalosUiError) || !error.uiMessageKey.startsWith('chat.compaction.')) return error
    return new TalosUiError(error.message, `chat.compaction.${error.uiMessageParameters ? 'ollamaTooLongMeasured' : 'ollamaTooLong'}`, error.uiMessageParameters)
}

function providerFault(
    error: unknown,
    modelProfileId: string | null,
    translate: TalosTranslate,
): Record<string, unknown> {
    const identity = modelIdentity(modelProfileId)
    if (error instanceof TalosMobileProviderError) {
        const status = error.status ?? null
        const retryable = status === null
            ? null
            : status === 408 || status === 429 || status >= 500
        return {
            layer: 'provider',
            code: status ? `PROVIDER_HTTP_${status}` : 'PROVIDER_CHAT_FAILED',
            message: talosTranslatableErrorMessage(error, translate) ?? error.message,
            next_action: status === 401 || status === 403
                ? translate('chat.updateProviderCredential')
                : translate('chat.checkProviderHealth'),
            retryable,
            status,
            provider: error.provider || identity.provider,
            model: identity.model,
        }
    }
    /**
     * ⛔ L'autorizzazione agli strumenti scaduta NON è un problema di rete.
     *
     * MISURATO dallo screenshot dell'owner del 2026-08-06:
     * `TALOS_TOOL_AUTHORIZATION_CHECKPOINT_INVALID` compariva con «controlla il
     * modello selezionato e la connessione, poi riprova» — un consiglio che non
     * c'entra niente e che manda a cercare il guasto dove non c'è.
     *
     * Il checkpoint vale per UN invio con UN modello: se nel frattempo si è
     * cambiato modello o riaperta la chat, l'autorizzazione data prima non copre
     * più ciò che sta per succedere — ed è giusto che non copra, perché un
     * permesso concesso a un modello non è un permesso concesso a un altro.
     *
     * Quindi la cosa da fare è **rimandare il messaggio**, non controllare il
     * Wi-Fi. Un rifiuto che manda dalla parte sbagliata costa più del rifiuto.
     */
    /*
     * ⛔ Un codice interno NON si mostra a una persona. Mai.
     *
     * Owner 2026-08-07, dal suo telefono, testuale: «un avviso del genere
     * farebbe chiudere l'applicazione dal 99% degli utenti. L'utente non
     * riproverebbe neanche. Inaccettabile.»
     *
     * Aveva sotto gli occhi
     * `TALOS_TOOL_AUTHORIZATION_CHECKPOINT_INVALID:loop_too_large` dentro un
     * riquadro rosso — cioè il nome che ci siamo dati fra noi per dire dove il
     * controllo è caduto, sbattuto in faccia a chi voleva solo un'immagine di
     * un gatto. Ed è colpa NOSTRA, non sua: non ha sbagliato niente.
     *
     * Peggio: il consiglio sotto diceva «rimanda il messaggio», che è giusto
     * per una causa sola di quella famiglia e sbagliato per questa. Rimandare
     * un giro troppo grande lo fa sbattere contro lo stesso muro.
     *
     * Quindi da qui: la famiglia intera diventa una frase umana, e il consiglio
     * cambia a seconda del PERCHÉ — che il codice conosce già, perché stamattina
     * l'abbiamo insegnato a dirlo.
     */
    const messaggioGrezzo = error instanceof Error ? error.message : String(error)
    /*
     * ⛔ Un errore del DATABASE non e' una frase per una persona.
     *
     * MISURATO sul Pad il 2026-08-07: `Run: UNIQUE constraint failed:
     * talos_chat_attachments.id (code 1555)` dentro un riquadro rosso, in una
     * chat in cui l'immagine era stata generata e salvata benissimo.
     *
     * Chi legge non ha modo di farci niente, e nemmeno di capire che il lavoro
     * era riuscito. Il codice resta nella traccia diagnostica, dove serve; qui
     * si dice cosa e' successo in una lingua umana.
     */
    const guastoDelDeposito = /SQLITE|constraint failed|\(code \d+\)|database is locked/i
        .test(messaggioGrezzo)
    const checkpointRotto = messaggioGrezzo.includes('TALOS_TOOL_AUTHORIZATION_CHECKPOINT_INVALID')
    /*
     * Revisore A, ripasso v1589 punto 7 (giudice v1598 c): la compattazione che dice coi numeri che la chat non entra porta già
     * l'azione giusta nella frase («Start a new chat…», «Shorten the message…»): «Check the selected model and connection» sotto
     * la contraddiceva. Nessun consiglio in più.
     */
    const azioneNellaFrase = String((error as { uiMessageKey?: unknown } | null)?.uiMessageKey ?? '').startsWith('chat.compaction.')
    const troppoGrande = checkpointRotto && /too_large/.test(messaggioGrezzo)
    return {
        layer: 'system',
        code: 'CHAT_EXECUTION_FAILED',
        message: checkpointRotto
            ? translate(troppoGrande
                ? 'chat.authorizationTooBig'
                : 'chat.authorizationLapsed')
            : guastoDelDeposito
                ? translate('chat.storageHiccup')
                : talosTranslatableErrorMessage(error, translate)
                    ?? errorMessage(error, translate),
        next_action: azioneNellaFrase ? null : translate(troppoGrande
            ? 'chat.startFreshAfterTooBig'
            : checkpointRotto
                ? 'chat.resendAfterAuthorizationLapsed'
                : guastoDelDeposito
                    ? 'chat.storageHiccupNext'
                    : 'chat.checkModelConnection'),
        retryable: null,
        status: null,
        provider: identity.provider,
        model: identity.model,
    }
}

/**
 * Owner 2026-09-13: dopo «Elimina», «Annulla» resta disponibile 5 secondi. La
 * stessa costante governa l'avviso e il momento in cui la coppia si cancella
 * davvero: due numeri diversi farebbero sparire il pulsante prima (o dopo) che
 * l'annullamento smetta di funzionare.
 */
export const TALOS_TURN_UNDO_MS = 5_000

/**
 * Legge, e mette a schermo solo se nel frattempo la persona non ha toccato niente: un messaggio appena scritto non può
 * sparire sotto una lettura cominciata prima. Se ha scritto, si rilegge. `segno` nullo = è andata altrove, e lì resta:
 * `false`, e a schermo non cambia niente.
 */
async function rileggiSenzaCoprire<T>(segno: () => string | null, leggi: () => Promise<T>, mostra: (letto: T) => void): Promise<boolean> {
    for (let prima = segno(); prima !== null; prima = segno()) {
        const letto = await leggi()
        if (segno() === prima) {
            mostra(letto)
            return true
        }
    }
    return false
}

export function createChatStore<Runtime = undefined>(
    complete: ChatCompletion<Runtime>,
    options: ChatStoreOptions<Runtime>,
): ChatStore<Runtime> {
    const repository = options.repository
    const translate = options.translate
    const makeId = options.makeId ?? newTalosMobileId
    const now = options.now ?? (() => new Date().toISOString())
    const messages = reactive<TalosMobileMessageView[]>([])
    const sessionBrowserActivities = reactive<TalosMobileBrowserActivityView[]>([])
    const sessions = reactive<TalosLocalChatSession[]>([])
    const activeSession = ref<TalosLocalChatSession | null>(null)
    let activeStreamAbort: AbortController | null = null
    const state = reactive<ChatState>({
        sending: false,
        editingMessage: false,
        streamingText: null,
        streamingSessionId: null,
        streamingSince: null,
        sendingSessionId: null,
        streamingReasoning: null,
        streamingConfini: null,
        streamingBozze: null,
        hasOlderMessages: false,
        loadingOlderMessages: false,
        lastError: null,
        persistenceStatus: 'idle',
        persistenceError: null,
        queues: {},
        turnOutcomes: {},
        compattazioneInCorso: null,
        compattazioneControllo: [],
    })
    const cancello = creaCancelloInvio(options.puoPartire, state)

    /**
     * ⭐ N13 + riga 300 (Pad 08/12/2026, D1 e D3): i giri di attrezzi di un invio, uguali per l'invio e per la ripresa. `onToolRound`
     * segna dove finiva il giro; `onToolEsiti` dice com'è andato ogni attrezzo (`talosConGliEsiti`, nel modulo della sequenza) e
     * fissa il giro adesso, prima che ne parta un altro. `confini` si svuota sul posto, mai riassegnato: lo tiene questo gancio.
     */
    function giriDegliAttrezzi(confini: TalosConfineDelGiro[], inizio: () => Omit<TalosConfineDelGiro, 'attrezzi'>): Pick<
        TalosStreamHandlers, 'onToolRound' | 'onToolEsiti' | 'onBozzeAttrezzi'
    > {
        // un giro annunciato o finito: nessuna chiamata è più a metà scrittura (Owner 20/10/2026, come Hermes)
        const mostra = () => { state.streamingConfini = [...confini]; state.streamingBozze = null }
        return {
            onToolRound: (attrezzi) => {
                confini.push({ ...inizio(), attrezzi: [...attrezzi] })
                mostra()
            },
            onToolEsiti: (esiti, chiamate) => {
                const giro = confini.length - 1
                void caricaSequenza().then((sequenza) => { sequenza.talosConGliEsiti(confini, giro, esiti, chiamate); mostra() })
            },
            onBozzeAttrezzi: (bozze) => { state.streamingBozze = bozze.length ? bozze : null },
        }
    }
    let initialization: Promise<void> | null = null
    let parzialiRipresi = false
    let navigationRevision = 0
    const sessionMutationTails = new Map<string, Promise<void>>()
    const desiredModelProfileBySession = new Map<string, string | null>()
    const continuationQueue: Array<{
        input: TalosChatContinuationInput<Runtime>
        resolve(value: boolean): void
    }> = []
    let drainingContinuations = false

    async function loadMessageView(
        message: TalosLocalChatMessage,
        batch?: { attachmentMessageIds: string[]; sessionActivities: TalosLocalToolActivity[] },
    ): Promise<TalosMobileMessageView> {
        if (batch) {
            const attachments = batch.attachmentMessageIds.includes(message.id)
                ? await repository.listMessageAttachments(message.id)
                : []
            return conEsitoAutorizzazione(toMessageView(
                message,
                attachments,
                batch.sessionActivities.filter((activity) => activity.message_id === message.id),
            ), batch.sessionActivities)
        }
        const [attachments, toolActivities] = await Promise.all([
            repository.listMessageAttachments(message.id),
            repository.listMessageToolActivities(message.id),
        ])
        return toMessageView(message, attachments, toolActivities)
    }

    /*
     * ⭐ GESTITA-01 (owner 25/09/2026, «riga compatta»): una risposta sospesa su una richiesta di permesso porta l'esito
     * di ogni strumento, letto dall'attività `tool.authorization` della chat (lo stesso id del checkpoint). Si legge
     * all'apertura della pagina e di nuovo dopo ogni decisione (`refreshAuthorizationOutcomes`).
     */
    function conEsitoAutorizzazione(view: TalosMobileMessageView, attivita: readonly TalosLocalToolActivity[]): TalosMobileMessageView {
        const checkpoint = view.metadata?.tool_authorization_pending_checkpoint_id
        if (typeof checkpoint !== 'string' || !checkpoint) return view
        const esito = talosEsitoAutorizzazione(attivita, checkpoint)
        return esito ? { ...view, authorizationOutcome: esito } : view
    }

    async function refreshAuthorizationOutcomes(): Promise<void> {
        const sessionId = activeSession.value?.id
        if (!sessionId || !messages.some((message) => typeof message.metadata?.tool_authorization_pending_checkpoint_id === 'string')) return
        const attivita = await repository.listSessionToolActivities(sessionId)
        if (activeSession.value?.id !== sessionId) return
        for (let indice = 0; indice < messages.length; indice += 1) {
            const aggiornato = conEsitoAutorizzazione(messages[indice]!, attivita)
            if (aggiornato !== messages[indice]) messages.splice(indice, 1, aggiornato)
        }
    }

    /**
     * Restore one visible page with bounded native bridge work.
     *
     * The old path made two repository calls for every row, even though the
     * repository already exposes session-level reads for both domains. On a
     * native SQLite bridge those promises do not become parallel database
     * work: they queue behind the same plugin, so a 40-row page became an
     * avoidable N+1 startup stall. One session activity read and one attachment
     * index read preserve the view contract while leaving per-message reads only
     * for rows that actually have attachments.
     */
    async function loadMessageViews(
        sessionId: string,
        rows: readonly TalosLocalChatMessage[],
    ): Promise<{
        views: TalosMobileMessageView[]
        sessionActivities: TalosLocalToolActivity[]
    }> {
        const [sessionActivities, attachmentMessageIds] = await Promise.all([
            repository.listSessionToolActivities(sessionId),
            repository.listSessionAttachmentMessageIds(sessionId),
        ])
        const batch = { attachmentMessageIds, sessionActivities }
        const views = await Promise.all(rows.map((message) => loadMessageView(message, batch)))
        return { views, sessionActivities }
    }

    /**
     * Defect #4: a full page means there is probably more above it. Asking the
     * database for a count on every open would cost the scan the paging exists
     * to avoid — a full page is the cheap, honest signal, and the first
     * `loadOlderMessages` corrects it if it was wrong.
     */
    function markPageLoaded(rows: readonly unknown[]): void {
        state.hasOlderMessages = rows.length >= TALOS_MESSAGE_PAGE_SIZE
    }

    function markPersistenceFailure(error: unknown): void {
        const detail = errorMessage(error, translate)
        state.persistenceStatus = 'error'
        state.persistenceError = translate('chat.localStorageUnavailableDetail', { detail })
        state.lastError = state.persistenceError
    }

    async function readSnapshot(): Promise<{
        sessions: TalosLocalChatSession[]
        active: TalosLocalChatSession | null
        messages: TalosMobileMessageView[]
        sessionBrowserActivities: TalosMobileBrowserActivityView[]
        righe: readonly unknown[]
    }> {
        const revisione = navigationRevision
        let available = await repository.listSessions()
        /*
         * ⛔ 24/09/2026, trovato sul Pad: le sessioni del Codice stanno nello STESSO archivio (`metadata.codice`) e
         * `createSession` scrive sempre la sessione attiva. Creata una sessione del Codice, al riavvio la chat nativa si
         * apriva su QUELLA, ci scriveva dentro, e l'elenco — che le nasconde — diceva «Non ci sono ancora chat».
         * La chat nativa sceglie la sua chat attiva solo fra le PROPRIE sessioni (`codiceNonRubaLaChat.test.ts`).
         *
         * ⭐ B3-REC (owner 24/09, «sì»): ciò che ci aveva già scritto torna nella Chat, in una chat nuova. Il Codice non
         * scrive mai messaggi (`recuperoChatDalCodice.ts`), quindi una sessione del Codice CON messaggi è una chat finita
         * lì. Il modulo si carica solo in quel caso (tetto del pacchetto d'avvio) e ridà l'elenco aggiornato.
         */
        if (available.some((session) => session.metadata?.codice === true && session.has_messages === true)) {
            available = await import('./recuperoChatDalCodice')
                .then((modulo) => modulo.recuperaChatFiniteNelCodice(repository, available,
                    { titolo: titleFromPrompt, nuovoId: makeId }))
                .catch((error: unknown) => (console.warn('[chat]', error), available))
        }
        const dellaChat = available.filter((session) => session.metadata?.codice !== true)
        let activeId = await repository.getActiveSessionId()
        if (!dellaChat.some((session) => session.id === activeId)) {
            activeId = dellaChat[0]?.id ?? null
            if (activeId && revisione === navigationRevision) await repository.selectSession(activeId)
        }
        const active = dellaChat.find((session) => session.id === activeId) ?? null
        const restoredRows = active ? await repository.listMessages(active.id, { limit: TALOS_MESSAGE_PAGE_SIZE }) : []
        const restoredData = active
            ? await loadMessageViews(active.id, restoredRows)
            : { views: [], sessionActivities: [] }
        const browserActivities = active
            ? restoredData.sessionActivities
                .filter((activity) => activity.message_id === null)
                .flatMap((activity) => {
                    const view = toBrowserActivityView(activity)
                    return view ? [view] : []
                })
            : []
        return { sessions: available, active, messages: restoredData.views, sessionBrowserActivities: browserActivities, righe: restoredRows }
    }

    function applySnapshot(snapshot: Awaited<ReturnType<typeof readSnapshot>>): void {
        markPageLoaded(snapshot.righe)
        sessions.splice(0, sessions.length, ...snapshot.sessions)
        activeSession.value = snapshot.active
        messages.splice(0, messages.length, ...senzaLeRigheDelGiro(snapshot.active?.id, snapshot.messages))
        sessionBrowserActivities.splice(0, sessionBrowserActivities.length, ...snapshot.sessionBrowserActivities)
    }

    const riprendiRisposte = async (sessionId?: string): Promise<boolean> => talosIsEphemeralSessionId(sessionId ?? '')
        || import('@/lib/chat/parzialeDelGiro').then((modulo) => modulo.riprendiParziali(repository,
            (p) => appendDurable(p.session_id, 'assistant', p.content, 'persisted', p.model_profile_id, p.metadata, [], p.created_at), sessionId), () => true)

    async function performInitialize(force: boolean): Promise<void> {
        if (!force && state.persistenceStatus === 'ready') return
        state.persistenceStatus = 'loading'
        state.persistenceError = null
        try {
            await repository.initialize()
            // Riga 319: le risposte rimaste a metà da un'app chiusa diventano risposte interrotte, prima di leggere le chat. Una
            // volta sola, e solo l'app: la barra apre lo stesso archivio mentre l'app può essere viva.
            if (!options.barra && !parzialiRipresi) await riprendiRisposte()
            parzialiRipresi = true
            applySnapshot(await readSnapshot())
            state.persistenceStatus = 'ready'
            state.persistenceError = null
            state.lastError = null
            await caricaCodeDalDisco()
        } catch (error) {
            markPersistenceFailure(error)
        }
    }

    const avvia = (force: boolean): Promise<void> =>
        (initialization ??= performInitialize(force).finally(() => { initialization = null }))
    const initialize = (): Promise<void> => avvia(false)
    const retryPersistence = (): Promise<void> => avvia(true)

    /** Dopo un ripristino: ciò che è a schermo è più vecchio del database, e non deve riscriverci sopra. Prima si tolgono dal disco i messaggi appena eliminati, o ricomparirebbero. */
    async function reloadFromDisk(): Promise<void> {
        const revisione = navigationRevision
        const segno = (): string | null => revisione !== navigationRevision || talosIsEphemeralSessionId(activeSession.value?.id ?? '')
            ? null : [activeSession.value?.id, ...messages.map((message) => message.id)].join()
        if (!await flushMessageTurnDeletions().then(() => rileggiSenzaCoprire(segno, readSnapshot, applySnapshot))) await refreshSessionList()
    }

    function requirePersistence(): void {
        if (state.persistenceStatus !== 'ready') {
            throw new Error(state.persistenceError ?? translate('chat.localStorageNotReady'))
        }
    }

    /**
     * SQLite writes for one session are ordered by invocation, so a slow older
     * model write cannot land after a newer user selection.
     */
    function enqueueSessionMutation<T>(
        sessionId: string,
        operation: () => Promise<T>,
    ): Promise<T> {
        const previous = sessionMutationTails.get(sessionId) ?? Promise.resolve()
        const current = previous.catch(() => undefined).then(operation)
        let tail!: Promise<void>
        tail = current.then(() => undefined, () => undefined).finally(() => {
            if (sessionMutationTails.get(sessionId) === tail) {
                sessionMutationTails.delete(sessionId)
            }
        })
        sessionMutationTails.set(sessionId, tail)
        return current
    }

    async function refreshSessionList(): Promise<void> {
        const available = await repository.listSessions()
        sessions.splice(0, sessions.length, ...available)
        const active = activeSession.value
        /**
         * Owner 2026-07-31, and the reason a temporary chat behaved like a
         * ghost.
         *
         * This list comes from the DURABLE side by design — a temporary chat
         * must not appear in the history — so it can never contain the session
         * the user is actually in. The old line then concluded there was no
         * active session at all, and did it after EVERY message: the chat you
         * were typing into stopped being the chat you were in.
         *
         * A temporary session is kept because absence from this list is its
         * defining property, not evidence that it is gone.
         */
        if (active && talosIsEphemeralSessionId(active.id)) return
        activeSession.value = available.find((session) => session.id === active?.id) ?? null
    }

    /**
     * The history: the chats that have something in them.
     *
     * Owner 2026-07-31, approved. `sessions` remains everything there is —
     * boot restoration, delete nomination and the controller's owner lookups
     * all need the complete set — and this is the view the user is shown. The
     * two used to be the same object, which is why six chats he had opened and
     * not used were sitting in his list.
     */
    const history = computed(
        () => sessions.filter((session) => session.has_messages !== false || session.has_draft === true),
    )

    /**
     * Replace a listed session, KEEPING what the replacement was never told.
     *
     * Found by an adversarial review, 2026-07-31. Only `listSessions` reports
     * `has_messages`; every other repository method hands back a session object
     * without it. Writing one of those straight into the list erased the flag,
     * and `undefined` reads as "show it" — so an untouched chat popped into the
     * history the moment its per-chat Library setting changed, from the menu or
     * from the model's own policy tool.
     *
     * The filter deliberately still fails toward SHOWING: between a blank chat
     * that lingers and a real conversation that vanishes, only one of those is
     * survivable. This function is what stops the blank one lingering, and it
     * exists so the next write-back cannot reintroduce the same hole by simply
     * assigning.
     */
    function replaceListedSession(sessionId: string, next: TalosLocalChatSession): void {
        const index = sessions.findIndex((session) => session.id === sessionId)
        if (index < 0) return
        const known = sessions[index]!.has_messages
        sessions[index] = next.has_messages === undefined && known !== undefined
            ? { ...next, has_messages: known }
            : next
    }

    // R2-9: appendMessage bumps ONLY the session's updated_at in the DB —
    // mirror that locally instead of a full-table round-trip on EVERY user
    // and assistant append (it was two listSessions per exchange).
    function bumpSessionRecency(
        sessionId: string,
        updatedAt: string,
        lastMessage?: TalosLocalChatSession['last_message'],
    ): void {
        const index = sessions.findIndex((session) => session.id === sessionId)
        if (index < 0) return
        // The first message is also the moment this chat ENTERS the history.
        // ⭐ B3 — e l'ultimo messaggio segue in memoria: lo stato nell'elenco (in coda consegnata a una chat NON aperta,
        // poi fallita) non resta quello letto dal disco all'ultima rilettura.
        const updated = {
            ...sessions[index],
            updated_at: updatedAt,
            has_messages: true,
            ...(lastMessage !== undefined ? { last_message: lastMessage } : {}),
        }
        sessions.splice(index, 1)
        // listSessions orders by updated_at DESC — the freshest bump leads.
        sessions.unshift(updated)
        if (activeSession.value?.id === sessionId) activeSession.value = updated
    }

    /** Defect #4: a fresh thread has nothing above it. */
    function resetPaging(): void {
        state.hasOlderMessages = false
        state.loadingOlderMessages = false
    }

    /**
     * F-14: `ephemeral` marks the new chat temporary, and the mark lives in the
     * id it is given — so the router keeps every write for it in memory without
     * anything here having to remember that it did.
     *
     * Note what happens below WITHOUT extra code: the refreshed session list
     * comes from the durable side only, so a temporary chat is not found in it
     * and `created` is used instead. It becomes the chat you are in, and appears
     * in no history. That is exactly the behaviour asked for, and it falls out
     * of the routing rather than being arranged.
     */
    async function createSession(
        title = TALOS_TITOLO_DA_SCRIVERE,
        modelProfileId: string | null = null,
        options: { ephemeral?: boolean } = {},
    ): Promise<TalosLocalChatSession> {
        await flushMessageTurnDeletions()
        const revision = ++navigationRevision
        resetPaging()
        requirePersistence()
        try {
            const created = await repository.createSession({
                id: options.ephemeral ? talosEphemeralSessionId(makeId()) : makeId(),
                title,
                active_model_profile_id: modelProfileId,
                created_at: now(),
            })
            await refreshSessionList()
            if (revision !== navigationRevision) return created
            activeSession.value = sessions.find((session) => session.id === created.id) ?? created
            messages.splice(0, messages.length)
            sessionBrowserActivities.splice(0, sessionBrowserActivities.length)
            state.lastError = null
            return activeSession.value
        } catch (error) {
            markPersistenceFailure(error)
            throw error
        }
    }

    /**
     * Defect #4: prepend the page ABOVE the oldest message on screen. Returns
     * how many arrived so the list can restore the scroll anchor — prepending
     * without that makes the view jump, which is worse than the slow open it
     * replaced.
     */
    async function loadOlderMessages(): Promise<number> {
        const session = activeSession.value
        const oldest = messages[0]
        if (!session || !oldest || state.loadingOlderMessages || !state.hasOlderMessages) return 0
        state.loadingOlderMessages = true
        try {
            const rows = await repository.listMessages(session.id, {
                limit: TALOS_MESSAGE_PAGE_SIZE,
                before: { ordinal: oldest.ordinal ?? 0, id: oldest.id },
            })
            if (rows.length === 0) {
                state.hasOlderMessages = false
                return 0
            }
            const older = (await loadMessageViews(session.id, rows)).views
            // SF-MAJOR: `session` and `oldest` were captured BEFORE two awaits.
            // Tapping another chat while SQLite answered used to splice one
            // conversation's history into the top of another — and the model
            // then received it as context. Re-check before touching the array.
            if (activeSession.value?.id !== session.id || messages[0]?.id !== oldest.id) return 0
            state.hasOlderMessages = rows.length >= TALOS_MESSAGE_PAGE_SIZE
            messages.splice(0, 0, ...older)
            return older.length
        } catch (error) {
            markPersistenceFailure(error)
            return 0
        } finally {
            state.loadingOlderMessages = false
        }
    }

    async function selectSession(sessionId: string): Promise<void> {
        await flushMessageTurnDeletions()
        const revision = ++navigationRevision
        requirePersistence()
        try {
            await repository.selectSession(sessionId)
            const restoredRows = await repository.listMessages(sessionId, { limit: TALOS_MESSAGE_PAGE_SIZE })
            markPageLoaded(restoredRows)
            const restoredData = await loadMessageViews(sessionId, restoredRows)
            const browserActivities = restoredData.sessionActivities
                .filter((activity) => activity.message_id === null)
                .flatMap((activity) => {
                    const view = toBrowserActivityView(activity)
                    return view ? [view] : []
                })
            await refreshSessionList()
            const selected = sessions.find((session) => session.id === sessionId)
            if (!selected) throw new Error(CHAT_SESSION_NOT_FOUND)
            if (revision !== navigationRevision) return
            activeSession.value = selected
            messages.splice(0, messages.length, ...senzaLeRigheDelGiro(sessionId, restoredData.views))
            sessionBrowserActivities.splice(0, sessionBrowserActivities.length, ...browserActivities)
            state.lastError = null
        } catch (error) {
            markPersistenceFailure(error)
            throw error
        }
    }

    async function renameSession(sessionId: string, title: string): Promise<TalosLocalChatSession> {
        requirePersistence()
        try {
            const renamed = await repository.renameSession(sessionId, title)
            await refreshSessionList()
            if (activeSession.value?.id === sessionId) activeSession.value = renamed
            return renamed
        } catch (error) {
            markPersistenceFailure(error)
            throw error
        }
    }

    async function deleteSession(sessionId: string): Promise<void> {
        await flushMessageTurnDeletions()
        const revision = ++navigationRevision
        requirePersistence()
        /**
         * Owner 2026-07-31, on video: he pressed «Modalità incognito», the
         * incognito chat rendered for one frame, and the app threw him back
         * into the conversation he had open before.
         *
         * This was it, and it is not about incognito. Deleting a session makes
         * the durable side nominate a replacement whenever the row IT holds as
         * active is the one that went. While you are in a temporary chat it
         * still holds the PREVIOUS one — a temporary chat is never written
         * there — so cleaning up the blank chat the switch replaced nominated
         * some other conversation, and the line below obeyed, dragging its
         * messages onto the screen with it.
         *
         * Deleting a chat you are not in is not navigation. The nomination is
         * only followed when the chat on screen is the one being deleted,
         * because that is the only case where staying is impossible.
         */
        const staying = activeSession.value
        const screenSurvives = staying !== null && staying.id !== sessionId
        try {
            const nextId = await repository.deleteSession(sessionId)
            if (screenSurvives) {
                const remaining = await repository.listSessions()
                if (revision !== navigationRevision) return
                sessions.splice(0, sessions.length, ...remaining)
                state.lastError = null
                return
            }
            const available = await repository.listSessions()
            /**
             * Where the delete LANDS you. Two defects, both found by an
             * adversarial review 2026-07-31, and one line answers both.
             *
             * The repository nominates the most recently updated survivor,
             * which was the right answer while every chat was visible. Now that
             * a chat enters the history only when it has something in it, the
             * nominee can be a chat no list can show: the header names a
             * conversation that appears nowhere and cannot be selected, deleted
             * or archived. So a nominee the history cannot show is passed over.
             *
             * And deleting the incognito chat you are IN nominates through the
             * memory side while this lookup reads the durable list, so the
             * answer was always "nowhere" — an empty screen. A nomination that
             * resolves to nothing now falls through to the same rule.
             *
             * `available` is ordered most-recent-first, so the fallbacks pick
             * the freshest, and the last one exists so that a device where
             * every chat is blank still lands somewhere rather than nowhere.
             */
            const nominated = available.find((session) => session.id === nextId) ?? null
            const next = nominated?.has_messages !== false
                ? nominated ?? available.find((session) => session.has_messages !== false)
                    ?? available[0] ?? null
                : available.find((session) => session.has_messages !== false) ?? nominated
            const nextRows = next
                ? await repository.listMessages(next.id, { limit: TALOS_MESSAGE_PAGE_SIZE })
                : []
            markPageLoaded(nextRows)
            const restoredData = next
                ? await loadMessageViews(next.id, nextRows)
                : { views: [], sessionActivities: [] }
            const restored = restoredData.views
            const browserActivities = restoredData.sessionActivities
                .filter((activity) => activity.message_id === null)
                .flatMap((activity) => {
                    const view = toBrowserActivityView(activity)
                    return view ? [view] : []
                })
            if (revision !== navigationRevision) return
            sessions.splice(0, sessions.length, ...available)
            activeSession.value = next
            messages.splice(0, messages.length, ...senzaLeRigheDelGiro(next?.id, restored))
            sessionBrowserActivities.splice(0, sessionBrowserActivities.length, ...browserActivities)
            state.lastError = null
        } catch (error) {
            markPersistenceFailure(error)
            throw error
        }
    }

    /**
     * Owner 2026-09-13 — «Elimina» toglie la coppia domanda-risposta SUBITO, con
     * «Annulla» per 5 secondi, e tutto cio' che quel giro ha creato resta.
     *
     * Il messaggio sparisce dalla vista al tocco, ma il database si tocca solo
     * allo scadere: annullare non deve ricostruire niente, basta rimettere le
     * righe dov'erano.
     *
     * ⛔ La trappola che questo ordine apre: durante i 5 secondi la coppia e'
     * NASCOSTA, non cancellata, e l'invio ricostruisce il contesto dalla storia
     * INTERA del database. Un invio in quella finestra rimanderebbe al modello
     * la coppia appena tolta. ⇒ Ogni strada che legge o riscrive la storia —
     * invio, continuazione, cambio o creazione di chat, modifica, eliminazione
     * della chat — chiama prima flushMessageTurnDeletions(). E lo fa anche
     * l'app che va in sottofondo, perche' un'app chiusa nei 5 secondi non deve
     * far ricomparire il messaggio al riavvio.
     */
    const pendingTurnDeletions = new Map<string, {
        sessionId: string
        messageId: string
        views: Array<(typeof messages)[number]>
        timer: ReturnType<typeof setTimeout>
    }>()
    let turnDeletionListener = false

    function hideMessageTurn(messageId: string): string | null {
        const session = activeSession.value
        // Mentre una risposta si sta scrivendo, togliere la sua coppia romperebbe il giro.
        if (!session || state.sending || state.editingMessage) return null
        const range = talosTurnoNelleViste(messages, messageId)
        if (!range) return null
        const views = messages.splice(range.start, range.end - range.start)
        const token = makeId()
        const timer = setTimeout(() => { void commitMessageTurn(token) }, TALOS_TURN_UNDO_MS)
        pendingTurnDeletions.set(token, { sessionId: session.id, messageId, views, timer })
        if (!turnDeletionListener && typeof document !== 'undefined') {
            turnDeletionListener = true
            document.addEventListener('visibilitychange', () => {
                if (document.visibilityState === 'hidden') void flushMessageTurnDeletions()
            })
        }
        return token
    }

    function restoreTurnViews(sessionId: string, views: Array<(typeof messages)[number]>): void {
        if (activeSession.value?.id !== sessionId || views.length === 0) return
        const first = views[0]!
        let at = messages.length
        // Per ordinale, non per indice: in 5 secondi puo' essersi caricata una pagina piu' vecchia.
        if (typeof first.ordinal === 'number') {
            const after = messages.findIndex(message => typeof message.ordinal === 'number' && message.ordinal > first.ordinal!)
            if (after >= 0) at = after
        }
        messages.splice(at, 0, ...views)
    }

    function undoMessageTurn(token: string): boolean {
        const pending = pendingTurnDeletions.get(token)
        if (!pending) return false
        clearTimeout(pending.timer)
        pendingTurnDeletions.delete(token)
        restoreTurnViews(pending.sessionId, pending.views)
        return true
    }

    async function commitMessageTurn(token: string): Promise<void> {
        const pending = pendingTurnDeletions.get(token)
        if (!pending) return
        clearTimeout(pending.timer)
        pendingTurnDeletions.delete(token)
        try {
            await repository.deleteMessageTurn(pending.sessionId, pending.messageId)
            if (activeSession.value?.id === pending.sessionId) {
                const activities = await repository.listSessionToolActivities(pending.sessionId)
                if (activeSession.value?.id === pending.sessionId) {
                    sessionBrowserActivities.splice(0, sessionBrowserActivities.length,
                        ...activities.map(toBrowserActivityView).filter((entry): entry is TalosMobileBrowserActivityView => entry !== null))
                }
            }
            await refreshSessionList()
        } catch {
            // Una cancellazione non riuscita non deve lasciare a schermo una conversazione
            // diversa da quella salvata: le righe tornano, e l'errore si dice.
            restoreTurnViews(pending.sessionId, pending.views)
            state.lastError = translate('chat.turnDeleteFailed')
        }
    }

    async function flushMessageTurnDeletions(): Promise<void> {
        if (pendingTurnDeletions.size === 0) return
        for (const token of [...pendingTurnDeletions.keys()]) await commitMessageTurn(token)
    }

    async function listTurnToolActivities(messageId: string): Promise<TalosLocalToolActivity[] | null> {
        const session = activeSession.value
        if (!session || !messages.some((message) => message.id === messageId)) return null
        const activities = await repository.listSessionToolActivities(session.id)
        return talosTurnToolActivities(messages, activities, messageId)
    }

    async function editUserMessage(sessionId: string, messageId: string, expectedLastMessageId: string): Promise<void> {
        await flushMessageTurnDeletions()
        requirePersistence()
        if (state.sending || state.editingMessage || continuationQueue.length || activeSession.value?.id !== sessionId) throw new Error(translate('chat.editMessageUnavailable'))
        state.editingMessage = true
        try { await enqueueSessionMutation(sessionId, async () => {
            if (state.sending || activeSession.value?.id !== sessionId) throw new Error(translate('chat.editMessageUnavailable'))
            const drafts = await import('@/composables/useTalosMobileComposerDraft')
            await drafts.flushTalosEditedDraft(sessionId)
            if (state.sending || activeSession.value?.id !== sessionId) throw new Error(translate('chat.editMessageUnavailable'))
            const text = await repository.rewindUserMessage(sessionId, messageId, expectedLastMessageId)
            drafts.restoreTalosEditedDraft(sessionId, text)
            if (activeSession.value?.id === sessionId) {
                const index = messages.findIndex(message => message.id === messageId)
                if (index >= 0) messages.splice(index)
                const activities = await repository.listSessionToolActivities(sessionId)
                if (activeSession.value?.id === sessionId) {
                    sessionBrowserActivities.splice(0, sessionBrowserActivities.length,
                        ...activities.map(toBrowserActivityView).filter((entry): entry is TalosMobileBrowserActivityView => entry !== null))
                }
            }
            await refreshSessionList()
        }) } finally {
            state.editingMessage = false
            void drainContinuationQueue()
        }
    }

    function composerDraftScope(scopeId?: string | null): string {
        return scopeId ?? activeSession.value?.id ?? 'new'
    }

    async function loadComposerDraft(scopeId?: string | null): Promise<string> {
        requirePersistence()
        return repository.loadComposerDraft(composerDraftScope(scopeId))
    }

    async function saveComposerDraft(draft: string, scopeId?: string | null): Promise<void> {
        requirePersistence()
        const scope = composerDraftScope(scopeId)
        await repository.saveComposerDraft(scope, draft)
        await noteDraftPresence(scope, draft !== '')
    }

    async function loadComposerAttachments(scopeId: string): Promise<TalosComposerAttachmentDraft[]> {
        requirePersistence()
        return repository.loadComposerAttachments(scopeId)
    }

    async function saveComposerAttachments(scopeId: string, attachments: readonly TalosComposerAttachmentDraft[]): Promise<void> {
        requirePersistence()
        await repository.saveComposerAttachments(scopeId, attachments)
        await noteDraftPresence(scopeId, attachments.length > 0)
    }

    /**
     * La cronologia segue la bozza (owner 2026-09-13): una chat senza messaggi appare
     * quando la bozza nasce e sparisce quando si svuota. Si rilegge l'elenco SOLO se il
     * segno puo' cambiare; testo vuoto con allegati ancora dentro lo rilegge, e
     * l'elenco — che conta testo E allegati — resta la verita'.
     */
    async function noteDraftPresence(scopeId: string, present: boolean): Promise<void> {
        const listed = sessions.find((session) => session.id === scopeId)
        if (!listed || (listed.has_draft === true) === present) return
        await refreshSessionList()
    }

    async function setActiveModelProfile(modelProfileId: string | null): Promise<void> {
        requirePersistence()
        const active = activeSession.value
        if (!active) return
        const currentDesired = desiredModelProfileBySession.has(active.id)
            ? desiredModelProfileBySession.get(active.id)
            : active.active_model_profile_id
        if (currentDesired === modelProfileId) return
        desiredModelProfileBySession.set(active.id, modelProfileId)
        try {
            await enqueueSessionMutation(active.id, () => repository.updateSession(active.id, {
                active_model_profile_id: modelProfileId,
            }))
            if (desiredModelProfileBySession.get(active.id) === modelProfileId) {
                await refreshSessionList()
            }
        } catch (error) {
            if (desiredModelProfileBySession.get(active.id) === modelProfileId) {
                desiredModelProfileBySession.delete(active.id)
            }
            markPersistenceFailure(error)
            throw error
        }
    }

    // F4-#16 — raw snapshot for the local export builders: session, ordered
    // messages, session tool activities, and attachment bindings enriched
    // with the vault sha256 (name+hash provenance, never storage paths).
    async function exportSnapshot(sessionId?: string) {
        requirePersistence()
        const targetId = sessionId ?? activeSession.value?.id
        if (!targetId) throw new Error(CHAT_SESSION_NOT_FOUND)
        const session = sessions.find((candidate) => candidate.id === targetId)
        if (!session) throw new Error(CHAT_SESSION_NOT_FOUND)
        const exportMessages = await repository.listMessages(targetId)
        const activities = await repository.listSessionToolActivities(targetId)
        const attachments = []
        for (const message of exportMessages) {
            for (const binding of await repository.listMessageAttachments(message.id)) {
                // cancello-libreria: fuori (allegati già legati ai messaggi di questa chat)
                const vaultFile = await repository.getVaultFile(binding.vault_file_id).catch(() => null)
                attachments.push({ ...binding, sha256: vaultFile?.sha256 ?? null })
            }
        }
        return { session, messages: exportMessages, activities, attachments }
    }

    // F4-#23 — archive flag and manual order live in session metadata: they
    // survive restart, stay local-first, and need no schema migration.
    async function setSessionArchived(sessionId: string, archived: boolean): Promise<void> {
        requirePersistence()
        const current = sessions.find((session) => session.id === sessionId)
        if (!current) throw new Error(CHAT_SESSION_NOT_FOUND)
        try {
            const updated = await repository.updateSessionMetadata(sessionId, {
                ...current.metadata, archived,
            })
            if (activeSession.value?.id === sessionId) activeSession.value = updated
            await refreshSessionList()
        } catch (error) {
            markPersistenceFailure(error)
            throw error
        }
    }

    const segnaFotoSi: ChatStore['segnaFotoSi'] = (sessionId, messageId, destinatario) => enqueueSessionMutation(sessionId, async () => {
        const updated = await (await import('@/lib/chat/fotoFuori')).salvaIlSi(repository, sessionId, messageId, destinatario, activeSession.value)
        if (updated && activeSession.value?.id === sessionId) activeSession.value = updated
        if (updated) replaceListedSession(sessionId, updated)
    })
    async function setSessionLibraryContextPolicy(
        sessionId: string,
        patch: TalosSessionLibraryContextPolicyPatch,
        expectedRevision: number,
        segno: Readonly<Record<string, string>> = {},
    ): Promise<TalosSessionLibraryContextPolicyV1> {
        requirePersistence()
        return enqueueSessionMutation(sessionId, async () => {
            const current = sessions.find((session) => session.id === sessionId)
            if (!current) throw new Error(CHAT_SESSION_NOT_FOUND)
            const stored = parseTalosSessionLibraryContextPolicy(
                current.metadata.library_context_policy,
            )
            const candidate = applyTalosSessionLibraryContextPolicyPatch(
                stored ?? {
                    schema_version: 1,
                    revision: 0,
                    enabled: null,
                    mode: null,
                    included_file_ids: [],
                    excluded_file_ids: [],
                    updated_at: null,
                },
                patch,
                expectedRevision,
                now(),
            )
            try {
                const updated = await repository.updateSessionMetadata(sessionId, {
                    ...current.metadata,
                    ...segno,
                    library_context_policy: candidate,
                })
                replaceListedSession(sessionId, updated)
                if (activeSession.value?.id === sessionId) activeSession.value = updated
                return candidate
            } catch (error) {
                markPersistenceFailure(error)
                throw error
            }
        })
    }

    async function setSessionOrder(orderedIds: string[]): Promise<void> {
        requirePersistence()
        try {
            for (const [index, sessionId] of orderedIds.entries()) {
                const current = sessions.find((session) => session.id === sessionId)
                if (!current) continue
                const updated = await repository.updateSessionMetadata(sessionId, {
                    ...current.metadata, sort_index: index,
                })
                if (activeSession.value?.id === sessionId) activeSession.value = updated
            }
            await refreshSessionList()
        } catch (error) {
            markPersistenceFailure(error)
            throw error
        }
    }

    async function setSurface(surface: TalosLocalChatSurface): Promise<void> {
        requirePersistence()
        let active = activeSession.value
        if (!active) active = await createSession(TALOS_TITOLO_DA_SCRIVERE)
        if (active.surface === surface) return
        try {
            const updated = await repository.updateSession(active.id, { surface })
            activeSession.value = updated
            await refreshSessionList()
        } catch (error) {
            markPersistenceFailure(error)
            throw error
        }
    }

    async function recordBrowserActivity(
        sessionId: string,
        input: Omit<CreateToolActivityInput, 'session_id' | 'message_id'>,
    ): Promise<void> {
        requirePersistence()
        try {
            const activity = await repository.appendToolActivity({
                ...input,
                session_id: sessionId,
                message_id: null,
            })
            const view = toBrowserActivityView(activity)
            if (view && activeSession.value?.id === sessionId) sessionBrowserActivities.push(view)
            await refreshSessionList()
        } catch (error) {
            markPersistenceFailure(error)
            throw error
        }
    }

    async function ensureActiveSession(prompt: string, modelProfileId: string | null): Promise<TalosLocalChatSession> {
        let active = activeSession.value
        if (!active) return createSession(titleFromPrompt(prompt), modelProfileId)

        const targetSessionId = active.id
        const projectionRevision = navigationRevision
        const update: { title?: string; active_model_profile_id?: string | null } = {}
        if (active.active_model_profile_id !== modelProfileId) update.active_model_profile_id = modelProfileId
        if (messages.length === 0 && talosDaIntitolare(active.title)) update.title = titleFromPrompt(prompt)
        if (Object.keys(update).length > 0) {
            if ('active_model_profile_id' in update) {
                desiredModelProfileBySession.set(targetSessionId, modelProfileId)
            }
            active = await enqueueSessionMutation(
                targetSessionId,
                () => repository.updateSession(targetSessionId, update),
            )
            const isLatestModel = !('active_model_profile_id' in update)
                || desiredModelProfileBySession.get(targetSessionId) === modelProfileId
            if (isLatestModel) {
                if (
                    projectionRevision === navigationRevision
                    && activeSession.value?.id === targetSessionId
                ) {
                    activeSession.value = active
                }
                await refreshSessionList()
            }
        }
        return active
    }

    /** Le righe già salvate del giro in corso che aspettano la fine del giro per comparire (vedi `appendDurable`). */
    let righeDelGiro: { sessionId: string, viste: TalosMobileMessageView[], tolte: string[] } | null = null
    /**
     * ⛔ Tester R3 sul tablet (381) e giudice v1603: una chat riletta dal disco MENTRE il suo giro scorre ancora (uscita e rientro
     * durante il riassunto dopo la risposta) ha già sul disco le righe del giro, che però a schermo porta `lasciaLaBolla` alla fine,
     * e la bolla intanto scrive la stessa risposta: due copie per tutto il riassunto (97,4 s su 100,7). Le righe del giro restano
     * fuori dalla lista riletta e entrano con la bolla che si spegne, come quando non si esce.
     */
    function senzaLeRigheDelGiro(sessionId: string | null | undefined, viste: TalosMobileMessageView[]): TalosMobileMessageView[] {
        const giro = righeDelGiro
        if (!giro || giro.sessionId !== sessionId) return viste
        const delGiro = new Set(giro.viste.map((vista) => vista.id))
        return viste.filter((vista) => !delGiro.has(vista.id))
    }
    /**
     * Fine del giro a schermo, in UN passo sincrono: la bolla si spegne, poi entrano le righe del giro (mai due volte: una chat
     * riletta dal disco nel frattempo le ha già). Chi chiama mette `sending` a falso subito dopo, nello stesso passo.
     */
    function lasciaLaBolla(): void {
        state.streamingText = null
        state.streamingSessionId = null
        state.streamingSince = null
        state.sendingSessionId = null
        state.streamingReasoning = null
        state.streamingConfini = null
        state.streamingBozze = null
        const giro = righeDelGiro
        righeDelGiro = null
        if (!giro || activeSession.value?.id !== giro.sessionId) return
        for (let i = messages.length - 1; i >= 0; i -= 1) if (giro.tolte.includes(messages[i]!.id)) messages.splice(i, 1)
        for (const vista of giro.viste) if (!messages.some((m) => m.id === vista.id)) messages.push(vista)
    }

    /** Una risposta fallita: la riga nella chat, poi l'avviso (riga 343). Le tre strade passano da qui; dopo uno Stop niente avviso. */
    async function segnaIlFallimento(sessionId: string, modello: string | null, errore: unknown, detto: string, salvo: boolean): Promise<void> {
        state.lastError = detto
        try {
            await appendDurable(sessionId, 'system', detto, 'failed', modello, { chat_error: providerFault(errore, modello, translate) })
        } catch (persistenceError) {
            markPersistenceFailure(persistenceError)
        }
        if (!activeStreamAbort?.signal.aborted) options.rispostaFallita?.({ id: sessionId, errore, modello, salvo })
    }

    async function appendDurable(
        sessionId: string,
        role: 'user' | 'assistant' | 'system',
        content: string,
        messageState: TalosMobileMessageState,
        modelProfileId: string | null,
        metadata: Record<string, unknown> = {},
        attachments: readonly AppendChatAttachmentInput[] = [],
        quando = now(),
        replaces: string[] = [],
    ): Promise<void> {
        const persisted = await repository.appendMessage({
            id: makeId(),
            session_id: sessionId,
            role,
            content,
            state: messageState,
            model_profile_id: modelProfileId,
            metadata,
            attachments,
            created_at: quando,
            ...(replaces.length ? { replaces } : {}),
        })
        const view = await loadMessageView(persisted)
        /*
         * ⛔ 0.1.48, il testo doppio (owner 11/11 «Prima si cura il difetto»): la risposta entrava nella lista QUI, ma la bolla che
         * la stava scrivendo usciva solo in `finishSend`, dopo altri `await` (l'esito della coda, la compattazione): per qualche
         * disegno lo stesso testo era a schermo due volte (CI della #22, B3-E2E-01 rossa 6 su 6). Le righe del giro che sta ancora
         * scorrendo in questa chat (la risposta, e ciò che il giro aggiunge dopo) sono già sul disco, ma a schermo le porta
         * `lasciaLaBolla`, nello stesso passo sincrono in cui la bolla si spegne e il giro finisce: un solo aggiornamento di Vue.
         * Prima si svuota il vivo, poi si scrive la trascrizione, come Hermes (`turnController.ts:423-426`).
         */
        if (role === 'assistant' && state.streamingSessionId === sessionId) righeDelGiro ??= { sessionId, viste: [], tolte: replaces }
        if (righeDelGiro?.sessionId === sessionId) righeDelGiro.viste.push(view)
        else if (activeSession.value?.id === sessionId && !messages.some((message) => message.id === view.id)) messages.push(view)
        bumpSessionRecency(sessionId, persisted.created_at, {
            role: persisted.role,
            state: persisted.state,
            interrupted: persisted.metadata?.interrupted === true,
            model_profile_id: persisted.model_profile_id,
            created_at: persisted.created_at,
        })
    }

    async function runContinuation(
        input: TalosChatContinuationInput<Runtime>,
    ): Promise<boolean> {
        await flushMessageTurnDeletions()
        state.sending = true
        // The chat you are on owns it until the journal says otherwise.
        state.sendingSessionId = activeSession.value?.id ?? null
        state.lastError = null
        const abort = new AbortController()
        activeStreamAbort = abort
        let streamed = ''
        let reasoned = ''
        const confini: TalosConfineDelGiro[] = []
        let parziale: ParzialeDelGiro | null = null
        const interrotta = async () => {
            const { content, metadata } = await rispostaInterrotta([...confini], streamed, reasoned, translate)
            return { content, metadata: { ...metadata, ...(reasoned ? { reasoning: capturedReasoning(reasoned, translate) } : {}) } }
        }
        try {
            /**
             * The chat you are IN counts, even when no history lists it.
             *
             * Found by an adversarial review 2026-07-31 as an unverified lead,
             * and it was real. Incognito deliberately keeps the create and web
             * tools — drawing a picture reveals nothing about you — and both are
             * `write`/`outbound`, so the permission gate can ask, and an answer
             * produces a checkpoint that has to be resumed here.
             *
             * This resolved the owner from the DURABLE list, where a temporary
             * chat is never present: that absence is the feature, not evidence
             * it is gone — the same confusion that produced three defects this
             * week. So the approval failed with "session not found",
             * `complete()` was never called, and the user saw a tap on "allow"
             * do nothing at all.
             *
             * The active session is checked first, which is also the only place
             * a temporary chat can be found: it exists exactly while you are in
             * it.
             */
            const active = activeSession.value
            const owner = active?.id === input.identity.sessionId
                ? active
                : (await repository.listSessions()).find(
                    (session) => session.id === input.identity.sessionId,
                )
            if (!owner) {
                state.lastError = CHAT_SESSION_NOT_FOUND
                return false
            }

            // Crash reconciliation: the final assistant row is the receipt.
            // If it exists, no provider or tool call may happen again.
            // Riga 319: prima, la metà di un giro morto diventa una riga, o questo giro la cancellerebbe. Non ci riesce: ci si ferma, come in
            // `send`, e la continuazione riparte dopo.
            state.lastError = await riprendiRisposte(owner.id) ? null : translate('chat.localStorageFailed')
            if (state.lastError) return false
            const existing = await repository.listMessages(owner.id)
            if (existing.some((message) =>
                message.role === 'assistant'
                && message.metadata?.tool_authorization_checkpoint_id === input.checkpoint_id)) {
                return true
            }

            state.streamingSessionId = owner.id
            state.streamingSince = Date.now()
            state.sendingSessionId = owner.id
            // Il ragionamento arriva a token e non deve diventare DOM a token:
            // vedi `reasoningGate`. Uno per invio, così non sopravvive a niente.
            const ritmoRagionamento = talosCreateReasoningGate()
            // Riga 319, come in `send`. La metà dice di quale punto di controllo è, ma NON ne è la ricevuta: riaprendo, il giro riparte
            // da lì (l'attrezzo è già fatto), e la metà resta come riga interrotta finché la risposta intera prende il suo posto.
            parziale = await import('@/lib/chat/parzialeDelGiro').then((modulo) => modulo.seguiParziale({
                repository, sessionId: owner.id, now, modelProfileId: input.identity.modelProfileId,
                userMessageId: existing.filter((message) => message.role === 'user').at(-1)?.id ?? '',
                contenuto: async () => {
                    if (!streamed && !reasoned) return null
                    const parte = await interrotta()
                    return { ...parte, metadata: { ...parte.metadata, tool_authorization_partial_of: input.checkpoint_id } }
                },
            }), () => null)
            const handlers: TalosStreamHandlers = {
                onChunk: (text) => {
                    streamed += text
                    parziale?.tocca()
                    // Owner 20/10/2026, come Hermes: qualsiasi altra uscita del modello dice che la chiamata in scrittura è finita.
                    state.streamingBozze = null
                    // Il primo carattere della risposta dice che il ragionamento
                    // è finito: quello che era trattenuto esce adesso, intero.
                    if (ritmoRagionamento.release()) state.streamingReasoning = reasoned
                    state.streamingText = visibile(streamed)
                },
                onReasoning: (text) => {
                    reasoned += text
                    parziale?.tocca()
                    state.streamingBozze = null
                    if (ritmoRagionamento.accept()) state.streamingReasoning = reasoned
                },
                onReasoningReset: () => {
                    reasoned = ''
                    ritmoRagionamento.reset()
                    state.streamingReasoning = null
                },
                ...giriDegliAttrezzi(confini, () => ({ testo: visibile(streamed).length, ragionamento: reasoned.length })),
                signal: abort.signal,
            }
            const invocation: ChatCompletionInvocation<Runtime> = Object.freeze({
                identity: input.identity,
                runtime: input.runtime,
                continuation: Object.freeze({
                    checkpoint_id: input.checkpoint_id,
                    checkpoint: input.checkpoint,
                }),
            })
            const reply = await complete([], handlers, undefined, invocation)
            if (abort.signal.aborted && reply.finishReason !== 'tool_authorization') throw new DOMException('Stopped', 'AbortError')
            const assistantMetadata = {
                ...(await metadatiDellaRisposta(reply, confini, streamed, reasoned, translate)),
                tool_authorization_checkpoint_id: input.checkpoint_id,
            }
            await parziale?.chiudi()
            await appendDurable(
                owner.id,
                'assistant',
                reply.text,
                'persisted',
                input.identity.modelProfileId,
                assistantMetadata,
                reply.attachments,
                undefined,
                existing.filter((m) => m.metadata.tool_authorization_partial_of === input.checkpoint_id).map((m) => m.id),
            )
            return true
        } catch (error) {
            const aborted = error instanceof Error && error.name === 'AbortError'
            await parziale?.chiudi(!streamed && !reasoned)
            let salvo = false
            if (streamed || reasoned || (aborted && confini.length)) {
                try {
                    const { content, metadata } = await interrotta()
                    await appendDurable(input.identity.sessionId, 'assistant', content, 'persisted', input.identity.modelProfileId, metadata)
                    salvo = streamed.trim() !== ''
                } catch (persistenceError) {
                    markPersistenceFailure(persistenceError)
                }
            }
            if (!aborted) {
                await segnaIlFallimento(input.identity.sessionId, input.identity.modelProfileId, error, errorMessage(error, translate), salvo)
            }
            return false
        } finally {
            parziale?.lascia()
            lasciaLaBolla()
            if (activeStreamAbort === abort) activeStreamAbort = null
            state.sending = false
        }
    }

    /*
     * ⭐ B3 — la coda vive in `stores/chatQueue.ts`, caricata a richiesta (tetto del pacchetto d'avvio). Qui restano
     * solo ciò che deve rispondere SUBITO: `queueOf` (lo legge il template) e `consumeSafePointRequest` (lo chiede il
     * ciclo degli attrezzi a metà giro; se la coda non è mai stata caricata nessuno ha chiesto un indirizzo).
     */
    let codaDelloStore: TalosCodaDelloStore | null = null
    let codaInCaricamento: Promise<TalosCodaDelloStore> | null = null
    function caricaCoda(): Promise<TalosCodaDelloStore> {
        codaInCaricamento ??= import('./chatQueue').then(({ creaCodaDelloStore }) => {
            codaDelloStore = creaCodaDelloStore({
                state,
                repository,
                options,
                activeSession,
                makeId,
                now,
                stopStreaming,
                messaggioDiErrore: (error) => errorMessage(error, translate),
                continuazioniInCorso: () => continuationQueue.length > 0 || drainingContinuations,
                send,
            })
            return codaDelloStore
        })
        return codaInCaricamento
    }
    const codaInUso = (): boolean => codaDelloStore !== null || Object.keys(state.queues).length > 0

    function queueOf(sessionId: string): TalosCodaStato {
        return state.queues[sessionId] ?? CODA_VUOTA_DELLO_STORE
    }
    async function caricaCodeDalDisco(): Promise<void> {
        await (await caricaCoda()).caricaCodeDalDisco()
    }
    async function enqueue(testo: string, sessionId?: string): Promise<TalosEnqueueResult> {
        return (await caricaCoda()).enqueue(testo, sessionId)
    }
    async function removeQueued(sessionId: string, id: string): Promise<void> {
        await (await caricaCoda()).removeQueued(sessionId, id)
    }
    async function editQueued(sessionId: string, id: string, testo: string): Promise<{ ok: true } | { ok: false; rifiuto: TalosCodaRifiuto }> {
        return (await caricaCoda()).editQueued(sessionId, id, testo)
    }
    async function resumeQueue(sessionId: string): Promise<void> {
        await (await caricaCoda()).resumeQueue(sessionId)
    }
    async function sendQueuedNow(sessionId: string, id: string): Promise<boolean> {
        return (await caricaCoda()).sendQueuedNow(sessionId, id)
    }
    async function steerQueued(sessionId: string, id: string, modo: 'punto-sicuro' | 'ferma-e-riparti'): Promise<boolean> {
        return (await caricaCoda()).steerQueued(sessionId, id, modo)
    }
    function consumeSafePointRequest(sessionId: string): boolean {
        return codaDelloStore?.consumeSafePointRequest(sessionId) ?? false
    }
    /** Senza nessuna coda l'esito si segna e basta: il modulo non si carica per niente. */
    async function registraEsito(sessionId: string, esito: TalosTurnOutcome): Promise<void> {
        if (!codaInUso()) {
            state.turnOutcomes = { ...state.turnOutcomes, [sessionId]: esito }
            return
        }
        await (await caricaCoda()).registraEsito(sessionId, esito)
    }
    function consegnaCode(): void {
        if (codaInUso()) void caricaCoda().then((coda) => coda.consegnaCode())
    }

    async function drainContinuationQueue(): Promise<void> {
        if (drainingContinuations || state.sending || state.editingMessage) return
        drainingContinuations = true
        try {
            while (continuationQueue.length > 0 && !state.sending) {
                const queued = continuationQueue.shift()!
                queued.resolve(await runContinuation(queued.input))
            }
        } finally {
            drainingContinuations = false
            if (continuationQueue.length > 0 && !state.sending) {
                void drainContinuationQueue()
            } else {
                // ⭐ B3: nessuna continuazione di permesso in attesa ⇒ è il turno della coda.
                void consegnaCode()
            }
        }
    }

    function continueFromCheckpoint(
        input: TalosChatContinuationInput<Runtime>,
    ): Promise<boolean> {
        if (
            !input.checkpoint_id
            || !input.identity.sessionId
            || !input.identity.sendId
            || input.checkpoint === null
            || typeof input.checkpoint !== 'object'
            || Array.isArray(input.checkpoint)
        ) {
            return Promise.resolve(false)
        }
        return new Promise<boolean>((resolve) => {
            continuationQueue.push({ input, resolve })
            void drainContinuationQueue()
        })
    }

    /*
     * ⭐⭐ P4-ter passo 2 — la compattazione vive in `chatCompattazione.ts`, caricato al primo uso: il cancello
     * `verify-initial-chunk.mjs` pesa l'avvio al byte (con quel codice qui: 661.609 contro 652.700). Qui gli involucri.
     */
    type TalosCompattazioneDelloStore = ReturnType<typeof import('./chatCompattazione').creaCompattazioneDelloStore>
    let compattazioneDelloStore: Promise<TalosCompattazioneDelloStore> | null = null
    function compattazione(): Promise<TalosCompattazioneDelloStore> {
        compattazioneDelloStore ??= import('./chatCompattazione').then(({ creaCompattazioneDelloStore }) => creaCompattazioneDelloStore({
            repository,
            options,
            state,
            appendDurable: (sessionId, role, content, messageState, modelProfileId, metadata) =>
                appendDurable(sessionId, role, content, messageState, modelProfileId, metadata),
            translate,
            now,
            modelloScelto: (sessionId) => desiredModelProfileBySession.get(sessionId),
            chatEsiste: (sessionId) => sessions.some((candidata) => candidata.id === sessionId) || activeSession.value?.id === sessionId,
        }))
        return compattazioneDelloStore
    }
    async function eseguiCompattazione(
        sessionId: string,
        modelProfileId: string | null,
        motivo: TalosMotivoCompattazioneChat,
        signal?: AbortSignal,
        tettoDelRifiuto?: number | null,
    ): Promise<TalosEsitoCompattazioneChat> {
        return (await compattazione()).eseguiCompattazione(sessionId, modelProfileId, motivo, signal, tettoDelRifiuto)
    }
    async function compattaOra(sessionId: string): Promise<TalosEsitoCompattazioneChat> {
        // Giudice v1585: l'indicatore si accende al tocco, PRIMA di caricare il modulo e di contare; un secondo tocco sulla STESSA chat è
        // «occupato» (v1598 d: prima valeva per tutta l'app, e B diceva «Wait for TALOS to finish the answer» durante il controllo di A).
        if (state.compattazioneControllo.includes(sessionId)) return { ok: false, motivo: 'occupato' }
        state.compattazioneControllo = [...state.compattazioneControllo, sessionId]
        try {
            return await (await compattazione()).compattaOra(sessionId)
        } finally {
            state.compattazioneControllo = state.compattazioneControllo.filter((id) => id !== sessionId)
        }
    }
    async function annullaCompattazione(sessionId: string, at: string): Promise<void> {
        return (await compattazione()).annullaCompattazione(sessionId, at)
    }
    async function compattaDopoLaRisposta(
        sessionId: string,
        modelProfileId: string | null,
        reply: ChatCompletionResult,
        signal: AbortSignal,
    ): Promise<void> {
        // Senza compattazione configurata il modulo non si carica nemmeno.
        if (!options.riassumiConversazione || !options.finestraPerCompattazione || signal.aborted) return
        return (await compattazione()).compattaDopoLaRisposta(sessionId, modelProfileId, reply, signal)
    }

    async function send(
        text: string,
        modelProfileId: string | null = null,
        metadata: Record<string, unknown> = {},
        attachments: readonly AppendChatAttachmentInput[] = [],
        onPersisted?: () => void,
        turnPolicy: TalosLibraryTurnOverride | null = null,
        /**
         * ⭐ B3 — la chat a cui va QUESTO turno, quando non è quella aperta: la coda della chat B parte appena l'app è
         * libera anche se stai guardando la A (decisione owner 24/09). Assente = la chat aperta, come sempre.
         * ⛔ Una destinazione che non esiste non diventa «la chat aperta» per ripiego: si rifiuta, e la voce torna in
         * coda (`deliverQueued` → false).
         */
        targetSessionId: string | null = null,
        /**
         * ⭐ B3 «Riprendi» (D-B3-03) — interno, lo passa solo `resumeTurn`: il messaggio della persona è GIÀ sul disco
         * (non si riscrive) e ciò che lo segue — il parziale interrotto — non va al modello.
         */
        ripresa = false,
    ): Promise<boolean> {
        await flushMessageTurnDeletions()
        const trimmed = text.trim()
        if ((!trimmed && attachments.length === 0) || state.sending || state.editingMessage) return false
        if (state.persistenceStatus !== 'ready') {
            state.lastError = state.persistenceError ?? translate('chat.localStorageNotReady')
            return false
        }

        const altraChat = targetSessionId !== null && targetSessionId !== activeSession.value?.id
        const destinazione = altraChat ? sessions.find((candidata) => candidata.id === targetSessionId) ?? null : null
        if (altraChat && !destinazione) return false
        // Ogni invio passa di qui, da qualunque strada: si decide se una foto può partire.
        const via = cancello({ attachments, modelProfileId, ripresa })
        if (via !== true && (!await via || state.sending || state.editingMessage)) return false

        state.sending = true
        state.sendingSessionId = altraChat ? targetSessionId : activeSession.value?.id ?? null
        state.lastError = null
        const acceptedAt = new Date().toISOString()
        // ⭐ 0.1.52, cura 6: l'invio accettato è il tocco da cui parte l'orologio
        // «dal tocco alla prima parola» (`localTrace.ts`). Dopo le guardie: un
        // invio rifiutato non è un tocco che aspetta una risposta.
        talosSegnaToccoLocale('send')
        const abort = new AbortController()
        activeStreamAbort = abort
        const finishSend = (): void => {
            lasciaLaBolla()
            activeStreamAbort = null
            state.sending = false
            void drainContinuationQueue()
        }
        let session: TalosLocalChatSession
        let invocation: ChatCompletionInvocation<Runtime>
        try {
            session = destinazione ?? await ensureActiveSession(trimmed || 'Shared files', modelProfileId)
        } catch (error) {
            markPersistenceFailure(error)
            finishSend()
            return false
        }

        /*
         * ⛔⛔ IL CONTESTO DELLO SCHERMO SI SFILA QUI, prima di tutto.
         *
         * Owner 2026-08-11, con lo screenshot: nella chat compariva l'intero
         * prompt del contesto — «Qui sotto c'è il testo che compare adesso sullo
         * schermo…» più tutti i nomi delle icone — come se l'avesse scritto lui.
         *
         * Da qui in poi il contesto NON è più nei metadati: non passa da
         * `prepareSend`, non finisce in `appendDurable`, non tocca il disco.
         * Rientra in gioco una volta sola, sull'ultimo turno della richiesta.
         */
        const schermoDiQuestoTurno = typeof metadata[TALOS_METADATA_SCHERMO] === 'string'
            ? String(metadata[TALOS_METADATA_SCHERMO]).trim()
            : ''
        const metadatiPuliti = { ...metadata }
        delete metadatiPuliti[TALOS_METADATA_SCHERMO]
        let preparedMetadata = { ...metadatiPuliti }
        try {
            const identity = createTalosChatSendIdentity({
                sendId: newTalosMobileId(),
                sessionId: session.id,
                sessionTitle: session.title,
                surface: session.surface,
                modelProfileId,
                acceptedAt,
            })
            let runtime = options.captureSendRuntime
                ? options.captureSendRuntime(identity, turnPolicy)
                : undefined as Runtime
            if (options.prepareSend) {
                const prepared = await options.prepareSend({
                    identity,
                    text: trimmed,
                    metadata: Object.freeze({ ...metadatiPuliti }),
                    attachments: Object.freeze([...attachments]),
                    signal: abort.signal,
                    runtime,
                })
                runtime = prepared.runtime
                preparedMetadata = {
                    ...preparedMetadata,
                    ...(prepared.metadata ?? {}),
                }
            }
            if (abort.signal.aborted) {
                finishSend()
                return false
            }
            invocation = Object.freeze({ identity, runtime })
        } catch (error) {
            state.lastError = errorMessage(error, translate)
            finishSend()
            return false
        }

        try {
            // Riga 319: una risposta morta a metà in questa chat (domanda dalla barra ad app chiusa) va prima della domanda nuova. Se
            // non si riesce a scriverla, la domanda resta nel campo: scritta adesso, cancellerebbe il testo già arrivato.
            if (!await riprendiRisposte(session.id)) throw new Error(translate('chat.localStorageFailed'))
            if (!ripresa) await appendDurable(
                session.id,
                'user',
                trimmed,
                'persisted',
                modelProfileId,
                preparedMetadata,
                attachments,
            )
        } catch (error) {
            markPersistenceFailure(error)
            finishSend()
            return false
        }

        // From here the live reply BELONGS to this conversation. Switching chats
        // must not carry it across, and the previous behaviour did exactly that.
        state.streamingSessionId = session.id
        state.streamingSince = Date.now()
        state.sendingSessionId = session.id

        // The user turn is committed — let the composer clear NOW (text +
        // attachments) instead of lingering for the whole assistant stream.
        onPersisted?.()

        let turns: ChatTurn[]
        let domandaId = ''
        const costruisciTurni = async (): Promise<ChatTurn[]> => {
            // Defect #4 follow-up (found while re-reviewing the six changes
            // together): the view is PAGED now, so building turns from it would
            // have silently truncated the model's memory to the last page on
            // any long conversation — the answer would get worse the longer you
            // had talked. The model's history is read in full, from the store.
            const storiaIntera = await repository.listMessages(session.id)
            const ultimoDellaPersona = storiaIntera.map((m) => m.role).lastIndexOf('user')
            domandaId = storiaIntera[ultimoDellaPersona]?.id ?? ''
            const history = ripresa && ultimoDellaPersona >= 0 ? storiaIntera.slice(0, ultimoDellaPersona + 1) : storiaIntera
            const withAttachments = new Set(await repository.listSessionAttachmentMessageIds(session.id))
            /*
             * ⛔ PIGRO, e non per eleganza: MISURATO in tre forme. Statico
             * costava 709 byte al grafo d'avvio (601.960 → 602.669, rosso); col
             * solo `import()` ne restavano 294 (602.294, ancora rosso); portando
             * dentro il modulo anche il giro che era qui, l'avvio **scende**.
             *
             * Qui siamo già dentro un `await` che precede il primo byte verso il
             * provider, e il giro dell'agente carica `toolset` e `agentLoop`
             * allo stesso modo: il chunk arriva prima che serva.
             */
            const { talosTurniDallaStoria } = await import('@/lib/chat/storiaConLeChiamate')
            let turns = await talosTurniDallaStoria({
                messaggi: history,
                conAllegati: withAttachments,
                pezziDelMessaggio: options.resolveMessageParts && ((id) => options.resolveMessageParts!(id, modelProfileId, storiaIntera)),
                ...(options.linguaDelleRisposte ? { lingua: options.linguaDelleRisposte() } : {}),
            })
            /*
             * ⭐⭐ P4-ter passo 2: con una compattazione valida al modello va la PROIEZIONE (riassunto + turni nuovi alla
             * lettera); la storia su disco resta intera. Prima dello schermo, che va sull'ultimo turno della persona.
             */
            const compattazione = await import('@/lib/chat/compattazioneChat')
            /*
             * Telefono 0.1.48 (giudice v1516): la compattazione si cerca nella storia INTERA. Con «Riprendi» la storia
             * per il modello finisce all'ultimo messaggio della persona, e la riga della compattazione fatta per «contesto
             * pieno» in QUESTO giro sta dopo di lui: tagliata via, il ritentativo ripartiva dalla storia intera e falliva di
             * nuovo. Un record che copre più turni di quelli inviati non si applica (`applicaRecord`).
             */
            turns = compattazione.applicaCompattazioneChat(turns, compattazione.compattazioneAttiva(storiaIntera))
            /*
             * ⭐⭐ E QUI lo schermo rientra: sull'ULTIMO turno dell'utente, solo
             * per questa richiesta.
             *
             * ⛔ Non prima: i turni si ricostruiscono dalla storia su disco, e
             * sul disco il contesto non c'è — per scelta. Se lo scrivessimo là,
             * il modello se lo ritroverebbe in ogni risposta futura, riferito a
             * uno schermo che nel frattempo è cambiato.
             */
            if (schermoDiQuestoTurno) {
                for (let i = turns.length - 1; i >= 0; i -= 1) {
                    if (turns[i].role !== 'user') continue
                    turns[i] = { ...turns[i], content: `${schermoDiQuestoTurno}\n\n${turns[i].content}` }
                    break
                }
            }
            return turns
        }
        try {
            turns = await costruisciTurni()
        } catch (error) {
            await segnaIlFallimento(session.id, modelProfileId, error, errorMessage(error, translate), false)
            await registraEsito(session.id, 'errore')
            finishSend()
            return true
        }

        let streamed = ''
        let esitoGiro: TalosTurnOutcome = 'concluso'
        let reasoned = ''
        const confini: TalosConfineDelGiro[] = []
        const ritmoRagionamento = talosCreateReasoningGate()
        let parziale: ParzialeDelGiro | null = null
        try {
            // Riga 319: il testo va sul disco mentre arriva. Se il modulo non si carica il giro va avanti lo stesso.
            parziale = await import('@/lib/chat/parzialeDelGiro').then((modulo) => modulo.seguiParziale({
                repository, sessionId: session.id, userMessageId: domandaId, modelProfileId, now,
                contenuto: async () => (streamed || reasoned ? rispostaInterrotta([...confini], streamed, reasoned, translate) : null),
            }), () => null)
            const handlers: TalosStreamHandlers = {
                onChunk: (text) => {
                    streamed += text
                    parziale?.tocca()
                    // Owner 20/10/2026, come Hermes: qualsiasi altra uscita del modello dice che la chiamata in scrittura è finita.
                    state.streamingBozze = null
                    // Il ragionamento trattenuto esce col primo carattere della
                    // risposta — vedi `reasoningGate`.
                    if (ritmoRagionamento.release()) state.streamingReasoning = reasoned
                    // Security review: never render raw save-markers mid-stream.
                    // Round 3: stripping the WHOLE buffer on every chunk was O(n²)
                    // (measured 8.3s for a marker-heavy reply). Only pay for it once
                    // a marker character has actually appeared.
                    state.streamingText = visibile(streamed)
                },
                onReasoning: (text) => {
                    reasoned += text
                    parziale?.tocca()
                    state.streamingBozze = null
                    if (ritmoRagionamento.accept()) state.streamingReasoning = reasoned
                },
                onReasoningReset: () => {
                    reasoned = ''
                    ritmoRagionamento.reset()
                    state.streamingReasoning = null
                },
                ...giriDegliAttrezzi(confini, () => ({ testo: visibile(streamed).length, ragionamento: reasoned.length })),
                signal: abort.signal,
            }
            const chiama = (conTurni: ChatTurn[]) => (options.captureSendRuntime || options.prepareSend
                ? complete(conTurni, handlers, undefined, invocation)
                : complete(conTurni, handlers))
            let reply: ChatCompletionResult
            try {
                reply = await chiama(turns)
            } catch (error) {
                /*
                 * ⭐⭐ P4-ter passo 2 — «contesto pieno» (fornitore o motore locale, `TALOS_LOCAL_PROMPT_TOO_LONG`): UNA
                 * compattazione e UN ritentativo, come il Codice. Niente da riassumere o riassunto fallito ⇒ la frase con cosa fare.
                 */
                /*
                 * ⛔ Giudice v1623 (ROSSO del Tester sulla 382): il rifiuto del dispositivo arriva dal controller con la frase GIÀ
                 * TRADOTTA e senza il codice (`chatController.ts`, `safeProviderMessage`), e il classificatore del nucleo, identico al
                 * PC, legge solo testo e codice: si riconosce dalla chiave, come il Codex dal tipo e mai dal testo
                 * (`codex-rs/core/src/session/turn.rs:369-380`). Il tetto che il dispositivo dice ADESSO è il limite del riassunto, e
                 * se nemmeno dopo il riassunto la richiesta entra, a schermo vanno i numeri del telefono, mai la frase del rifiuto.
                 */
                const dispositivo = rifiutoDelDispositivo(error)
                const { classificaErroreFornitore } = await import('@/lib/kernel/compattazione')
                if (abort.signal.aborted) throw error
                if (!options.riassumiConversazione || (!dispositivo && classificaErroreFornitore(error) !== 'contesto-pieno')) throw senzaPostoDopoIlRifiuto(error, abort.signal, false, classificaErroreFornitore(error)) ?? error
                if (dispositivo?.tetto) await options.tettoDelDispositivo?.(session.id, dispositivo.tetto)
                const compattata = await eseguiCompattazione(session.id, modelProfileId, 'overflow', abort.signal, dispositivo?.tetto)
                if (!(compattata.ok && compattata.compattato)) throw senzaPostoDopoIlRifiuto(error, abort.signal, false, classificaErroreFornitore(error)) ?? error
                streamed = ''
                reasoned = ''
                confini.length = 0
                state.streamingText = null
                state.streamingReasoning = null
                state.streamingConfini = null
                state.streamingBozze = null
                turns = await costruisciTurni()
                try {
                    reply = await chiama(turns)
                } catch (ancora) {
                    // UN ritentativo solo: un secondo rifiuto del dispositivo si dice coi suoi numeri, e la chat si ferma lì.
                    throw senzaPostoDopoIlRifiuto(ancora, abort.signal, true, classificaErroreFornitore(ancora)) ?? ancora
                }
            }
            // The on-device engine answers a Stop with the text written so far, not with an error: it is still a Stop.
            if (abort.signal.aborted && reply.finishReason !== 'tool_authorization') throw new DOMException('Stopped', 'AbortError')
            const assistantMetadata = await metadatiDellaRisposta(reply, confini, streamed, reasoned, translate)
            await parziale?.chiudi()
            await appendDurable(
                session.id,
                'assistant',
                reply.text,
                'persisted',
                modelProfileId,
                Object.keys(assistantMetadata).length ? assistantMetadata : undefined,
                reply.attachments,
            )
            await compattaDopoLaRisposta(session.id, modelProfileId, reply, abort.signal)
        } catch (error) {
            const aborted = error instanceof Error && error.name === 'AbortError'
            esitoGiro = aborted ? 'fermato' : 'errore'
            await parziale?.chiudi(!streamed && !reasoned)
            let salvo = false
            // A streamed partial (or a stopped turn that only ran tools) is preserved honestly, never re-fetched or dropped.
            if (streamed || reasoned || (aborted && confini.length)) {
                try {
                    const interrotta = await rispostaInterrotta(confini, streamed, reasoned, translate)
                    await appendDurable(session.id, 'assistant', interrotta.content, 'persisted', modelProfileId, interrotta.metadata)
                    salvo = streamed.trim() !== ''
                } catch (persistenceError) {
                    markPersistenceFailure(persistenceError)
                }
            }
            if (!aborted) {
                error = fraseDiOllama(error, modelProfileId)
                await segnaIlFallimento(session.id, modelProfileId, error, talosTranslatableErrorMessage(error, translate)
                    ?? errorMessage(error, translate), salvo)
            }
        } finally {
            parziale?.lascia()
            await registraEsito(session.id, esitoGiro)
            finishSend()
        }
        return true
    }

    /** ⭐ B3 «Riprendi» (D-B3-03): vive nel modulo della coda (`chatQueue.ts`), caricato a richiesta. */
    async function resumeTurn(
        modelProfileId: string | null = null,
        turnPolicy: TalosLibraryTurnOverride | null = null,
    ): Promise<boolean> {
        return (await caricaCoda()).resumeTurn(modelProfileId, turnPolicy)
    }

    function stopStreaming(): void {
        activeStreamAbort?.abort()
    }

    return {
        stopStreaming,
        messages: readonly(messages),
        sessionBrowserActivities: readonly(sessionBrowserActivities),
        sessions: readonly(sessions),
        // A getter, so callers read it exactly like `sessions` and the
        // computed is still tracked wherever it is read.
        get history() { return history.value },
        activeSession: readonly(activeSession),
        state: readonly(state),
        initialize,
        retryPersistence,
        reloadFromDisk,
        createSession,
        selectSession,
        loadOlderMessages,
        refreshAuthorizationOutcomes,
        renameSession,
        deleteSession,
        editUserMessage,
        hideMessageTurn,
        undoMessageTurn,
        flushMessageTurnDeletions,
        listTurnToolActivities,
        setSessionArchived,
        segnaFotoSi,
        setSessionLibraryContextPolicy,
        setSessionOrder,
        exportSnapshot,
        loadComposerDraft,
        saveComposerDraft,
        loadComposerAttachments,
        saveComposerAttachments,
        setActiveModelProfile,
        setSurface,
        recordBrowserActivity,
        send,
        continueFromCheckpoint,
        enqueue,
        queueOf,
        removeQueued,
        editQueued,
        resumeQueue,
        sendQueuedNow,
        steerQueued,
        consumeSafePointRequest,
        resumeTurn,
        compattaOra,
        annullaCompattazione,
    }
}
