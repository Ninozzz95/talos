import { TALOS_NESSUNA_AZIONE_DICHIARATA, TALOS_SOLLECITO_AZIONE_DICHIARATA, talosAzioneDichiarata, talosHaAgito } from '@/lib/tools/azioneDichiarata'
import type { ChatTurn, TalosToolCall } from '@/stores/chat'
import { chiaveDiChiamata } from '@/lib/tools/chiaveDiChiamata'
import { talosFermataDallaLunghezza } from '@/lib/tools/tracciaAzione'
import { talosBloccoHtml } from '@/lib/tools/bloccoHtml'
import type {
    TalosMobileImageInputPart,
    TalosMobileInputPart,
} from '@/lib/chat/attachmentContracts'
import type { AppendChatAttachmentInput } from '@/repositories/chatRepository'

/**
 * The agent loop: ask, run what the model asked for, tell it what happened,
 * ask again. Bounded, because an unbounded loop is an elegant way to spend the
 * owner's tokens without asking him.
 *
 * The bounds are two, and they answer different failure modes:
 *  - ROUNDS caps "think, call, think, call" ping-pong;
 *  - CALLS caps a single round that asks for forty tools at once.
 * When either is reached the model is TOLD, as a tool result, rather than
 * being cut off mid-thought: a model that knows it has run out of tool budget
 * writes a final answer, while one that is simply silenced leaves the user with
 * whatever half-sentence it had produced.
 */
export const TALOS_AGENT_MAX_ROUNDS = 5
export const TALOS_AGENT_MAX_CALLS = 12

/**
 * How many of a round's calls run at once.
 *
 * Owner 2026-07-26: a research-then-PDF prompt was "incredibilmente lento". The
 * round ran single file — five searches at a second each cost five seconds to
 * produce what one second of concurrency would have. Anthropic, on their own
 * Research product: "Our early agents executed sequential searches, which was
 * painfully slow"; parallelising it "cut research time by up to 90% for complex
 * queries". Independent measurement puts tool EXECUTION at ~50% of the wall
 * clock on deep-research tasks (arXiv 2603.18897).
 *
 * Four, not unbounded. This runs on a phone: Chromium allows 6 sockets per
 * host, and Android's radio charges a promotion for every burst, so ten fetches
 * at once are not faster — only hotter. Four keeps the useful part of the win
 * and leaves headroom for the response stream that is still open.
 */
export const TALOS_AGENT_MAX_PARALLEL = 4

/** PAR-087, decisione 44: le parole di `NOTA_CHIAMATA_NEL_TESTO` del nucleo. */
export const TALOS_NOTA_CHIAMATA_NEL_TESTO = '[TALOS: your last tool call arrived as plain text inside your answer, not as a tool call, so it was NOT run. If you still need it, call the tool again now with a real tool call; otherwise give your final answer.]'

export interface TalosAgentCompletion {
    text: string
    finishReason?: string | null
    reasoning?: string
    toolCalls?: TalosToolCall[]
    /** PAR-087: un modello di rete ha scritto una chiamata come testo. Non si esegue mai: si chiede una volta di rifarla. */
    chiamataNelTesto?: boolean
    /**
     * ⛔ Il modello ha nominato uno strumento che non esiste.
     *
     * Attraversa il ciclo perche' l'ultimo giro e' quello che parla alla
     * persona: se si fermasse all'adattatore, chi mostra vedrebbe solo un testo
     * vuoto. ⇒ Misurato sul Pad il 2026-08-21 con Gemma 3 4B.
     */
    toolCallMissed?: boolean
    /**
     * ⭐⭐⭐ I blocchi che il fornitore pretende indietro immutati.
     *
     * Oggi: `server_tool_use` e `tool_search_tool_result` della ricerca attrezzi
     * di Anthropic. ⛔ E il posto dove contano di più è proprio QUI: la ricerca
     * lato server avviene **dentro** il giro dell'agente, quindi i blocchi
     * nascono in un giro e devono sopravvivere a tutti quelli dopo.
     *
     * Un giro che li perde produce esattamente il difetto per cui l'apertura a
     * gradi è spenta: la torcia si accende al primo colpo, e al secondo il
     * provider risponde 400.
     */
    providerBlocks?: readonly unknown[]
}

/**
 * Cosa torna un attrezzo — o il preflight quando ha gia deciso da solo.
 *
 * ⛔ Estratto perche adesso lo produce anche il preflight: due forme per la
 * stessa cosa si sarebbero disallineate alla prima aggiunta di un campo.
 */
/** Il corpo atteso da `artifact_create` del motore locale: chi l'ha chiesto, e se il sollecito è già partito. */
interface TalosBloccoAtteso {
    id: string
    titolo: string
    tipo: 'html'
    sollecitato: boolean
}

export interface TalosEsitoDiStrumento {
    content: string
    ok: boolean
    /** ⭐ Owner 2026-10-23 (motore locale): l'attrezzo aspetta il suo corpo come blocco ```html nella risposta dopo. */
    attesaBlocco?: { titolo: string, tipo: 'html' }
    /** Anything the model should LOOK at, handed over on a user turn. */
    images?: TalosMobileInputPart[]
    /** Vault bindings to keep on the final assistant message. */
    messageAttachments?: AppendChatAttachmentInput[]
    /**
     * ⛔ Vero quando l'attrezzo NON ha cambiato niente nel mondo.
     *
     * Dichiarato qui perché il ciclo lo usa: un preambolo che annuncia
     * un'azione che poi non è avvenuta si toglie. Prima non era in questo
     * contratto, e il valore moriva sul ponte del controller senza che il
     * tipo se ne accorgesse.
     */
    senzaEffetto?: boolean
    /** The executor's code for a failure (`TalosToolResult.code`): what the person is told, never the text written for the model. */
    code?: string | null
}

export interface TalosAgentLoopDeps {
    /** One provider round trip. */
    /**
     * ⭐ `senzaStrumenti` NON è un'ottimizzazione: è l'unica uscita da un ciclo.
     *
     * MISURATO sul Pad il 2026-08-09, Qwen3-1.7B, «elenca le notifiche»: il
     * tool parte, il risultato torna, e il modello richiede **la stessa
     * identica chiamata** cinque volte di fila. La rete anti-ripetizione la
     * ferma ogni volta e gli risponde «già fatto, usa il risultato che hai
     * sopra» — e lui la richiede di nuovo, finché i giri finiscono. Il
     * messaggio che arriva alla persona è **vuoto**.
     *
     * Chiedere di nuovo con le stesse carte in mano non ha nessuna ragione di
     * andare diversamente. Togliere gli strumenti per UN giro cambia il
     * problema: senza schemi da compilare, l'unica cosa che il modello può
     * produrre è prosa — cioè la risposta.
     *
     * ⛔ Un modello con la chiave non ci finisce quasi mai, ma la garanzia non
     * può dipendere da quale modello si è scelto: è la stessa regola della rete
     * anti-ripetizione qui sopra.
     */
    complete(turns: ChatTurn[], opzioni?: { senzaStrumenti?: boolean; inSilenzio?: boolean }): Promise<TalosAgentCompletion>
    /**
     * Resolves every call in a round before any call is allowed to execute.
     * Omit only for legacy callers whose executor owns the complete gate.
     */
    preflight?(call: TalosToolCall): Promise<
        | { status: 'ready' }
        | { status: 'authorization_required'; request: unknown }
        /**
         * ⛔⛔ GIÀ DECISA — non deve arrivare né al piano né all'esecuzione.
         *
         * Il preflight sa già rispondere così per tool spento, argomenti
         * invalidi, permesso negato e premessa assente. Finché il contratto
         * conosceva solo `ready`, chi lo implementa appiattiva tutto il resto —
         * e una chiamata epistemicamente impossibile entrava nel piano, veniva
         * mostrata alla persona come un passo eseguibile, e diventava errore
         * solo dopo. Una premessa assente non deve comparire nemmeno come passo
         * approvabile.
         *
         * ⛔ E NON si tenta comunque `execute()`: fra preflight ed esecuzione lo
         * stato può cambiare, e rieseguire fuori dal piano trasformerebbe un
         * passo escluso in un effetto non pianificato. Un terminale è il
         * risultato DI QUEL preflight, non un invito a riprovare.
         */
        | { status: 'terminal'; outcome: TalosEsitoDiStrumento }
    >
    /** Runs one call through the permission gate and the audit trail. */
    execute(call: TalosToolCall): Promise<TalosEsitoDiStrumento>
    /**
     * ⛔ B2 — il piano, chiesto PRIMA che qualsiasi cosa parta.
     *
     * Riceve le chiamate del giro e risponde quali sono ammesse. Chi decide se
     * un piano serva davvero non è il loop: è chi implementa questo gancio, che
     * conosce rischio, reversibilità e la soglia. Qui dentro resta una regola
     * sola, ed è quella che conta — **nessuna chiamata parte prima che la
     * risposta sia arrivata**.
     *
     * `cancelled` non è un errore: è una persona che ha detto no dopo aver
     * letto. Il giro finisce, ogni chiamata riceve la sua riga, e il modello
     * risponde con quello che ha.
     */
    plan?(calls: readonly TalosToolCall[]): Promise<{
        /** Gli id delle chiamate che possono partire, nell'ordine del provider. */
        admitted: readonly string[]
        /** Vero se la persona ha rifiutato il piano invece di ridurlo. */
        cancelled: boolean
    }>
    /**
     * ⛔ Rimette i byte di un'immagine che il checkpoint NON ha salvato.
     *
     * MISURATO dallo screenshot dell'owner del 2026-08-07, sul suo telefono:
     * `TALOS_TOOL_AUTHORIZATION_CHECKPOINT_INVALID:loop_too_large` dentro un
     * riquadro rosso, in una conversazione che generava immagini. Il
     * checkpoint copiava i turni **con il base64 dentro**, e due immagini
     * generate bastano a superare gli 8 MB.
     *
     * La cura non è alzare il tetto: è non metterci i byte. Le immagini sono
     * già nella Libreria e ogni parte porta il suo `attachmentId`, quindi il
     * checkpoint salva il riferimento e questo gancio rimette il contenuto
     * quando il turno riparte.
     *
     * Assente, o se risponde `null`, la parte viene **tolta** invece di essere
     * rimandata vuota: un'immagine senza byte è un allegato che il provider
     * rifiuta, ed è il modo peggiore di perdere un turno.
     */
    rehydrateImage?(attachmentId: string): Promise<{ base64: string, mediaType: string } | null>
    /**
     * ⛔ Il modello che risponde può GUARDARE un'immagine?
     *
     * MISURATO sul Pad il 2026-08-07, con `deepseek-v4-flash`: si chiede
     * «disegna un gatto», il tool disegna e salva, e poi il giro passa
     * l'immagine al modello «da guardare». Il modello non ha la vista, e il
     * turno moriva con un riquadro rosso — dopo aver fatto tutto il lavoro e
     * dopo che l'utente aveva dato il consenso.
     *
     * Il guardiano che rifiutava è **giusto** per un'immagine allegata da una
     * persona: hai appena allegato qualcosa che questo modello non può vedere,
     * ed è meglio dirtelo che farti pagare una risposta sul nulla. Ma qui non
     * ha allegato niente nessuno: l'ha prodotta il tool.
     *
     * Quindi non gliela si passa. L'immagine esiste lo stesso, è salvata in
     * Libreria e l'utente la vede; il modello riceve il testo del risultato e
     * risponde. Meglio un modello che non guarda che un turno che muore.
     *
     * Assente = si passa, come sempre: nessun chiamante regredisce.
     */
    modelSeesImages?(): boolean
    /** Fired when a round of calls starts, so the UI can show what is running. */
    onToolRound?(calls: TalosToolCall[]): void
    /**
     * ⭐ Riga 300 (Pad 08/12/2026, D1): how each call of that round went, in the same order as `onToolRound`. Without it the
     * summary only knew that a call had started, and a search refused by the engine stayed «completed» under two «Did not work».
     */
    onToolResults?(esiti: readonly TalosEsitoDiStrumento[], chiamate: readonly TalosToolCall[]): void
    /**
     * Persist this state after tool effects/results exist and before the next
     * provider request. If persistence fails, provider egress must not occur.
     */
    onBeforeModelCheckpoint?(checkpoint: TalosAgentLoopCheckpointV1): void | Promise<void>
    /**
     * ⭐ B3 «Indirizza» (24/09/2026) — letta al PUNTO SICURO: risultati degli attrezzi già nei turni, nessuna chiamata
     * al modello ancora partita. Vera ⇒ il ciclo si chiude pulito lì (niente rieseguito, niente perso) e la persona
     * riparte col suo messaggio come turno nuovo. Codex `turn/steer`, Hermes PR #12116, LibreChat PR #14220.
     */
    chiudiAlPuntoSicuro?(): boolean
    maxRounds?: number
    maxCalls?: number
    /** How many of one round's calls may run at once. */
    maxParallel?: number
}

export interface TalosAgentLoopOutcome extends TalosAgentCompletion {
    /** Every call that actually ran, in order — the record the UI renders. */
    executed: Array<{ call: TalosToolCall; ok: boolean }>
    rounds: number
    /** True when a bound stopped the loop rather than the model finishing. */
    stoppedByLimit: boolean
    /** Durable visual/file results produced by successful tools. */
    messageAttachments: AppendChatAttachmentInput[]
    /** ⭐ B3 — il ciclo si è chiuso al punto sicuro perché la persona ha indirizzato il giro. */
    chiusoPerIndirizzo?: boolean
    /**
     * ⭐⭐ P4-quinquies (owner 02/10/2026, «Riprova, poi avviso»): la risposta ha dichiarato un'azione fatta, nel turno
     * non è partito nessuno strumento, e nemmeno dopo il sollecito. La vista lo dice sotto la risposta.
     */
    azioneNonEseguita?: boolean
    /**
     * ⛔⛔ D-LOC-1 (owner 2026-10-23): per la seconda volta nel turno la risposta si è fermata al tetto di lunghezza
     * mentre scriveva una chiamata. Nessuna chiamata tagliata è partita, e il ciclo si è chiuso invece di ritagliare.
     */
    chiamataTroncata?: boolean
    /** Present when the loop yielded instead of parking a Promise in memory. */
    suspension?: {
        checkpoint: TalosAgentLoopCheckpointV1
        requests: unknown[]
    }
}

export interface TalosAgentLoopCheckpointV1 {
    schema_version: 1
    stage: 'before_tools' | 'before_model'
    /**
     * ⭐ P4-quinquies: il sollecito «hai detto fatto ma non hai chiamato niente» è già partito in questo turno.
     * OPZIONALE: un checkpoint salvato prima non ce l'ha, e assente vale «no».
     */
    riprovaAzioneDichiarata?: boolean
    ripresaChiamataNelTesto?: boolean
    /** ⛔ D-LOC-1: quante risposte del turno si sono fermate al tetto dentro una chiamata. OPZIONALE: assente vale 0. */
    chiamateTroncate?: number
    /** ⭐ Il corpo html che `artifact_create` del motore locale aspetta. OPZIONALE: assente vale «nessuno». */
    bloccoAtteso?: TalosBloccoAtteso
    turns: ChatTurn[]
    /** The exact provider completion to resume; null once results are durable. */
    completion: TalosAgentCompletion | null
    /** Model prose already shown/persisted, in provider-round order. */
    spoken: string[]
    executed: Array<{ call: TalosToolCall; ok: boolean }>
    rounds: number
    stoppedByLimit: boolean
    messageAttachments: AppendChatAttachmentInput[]
    /**
     * ⭐⭐ I blocchi del fornitore raccolti fin qui.
     *
     * ⛔ OPZIONALE, e non per comodità: un punto di controllo salvato PRIMA che
     * questo campo esistesse non ce l'ha, e pretenderlo farebbe fallire la
     * ripresa di una conversazione che la persona aveva lasciato in sospeso —
     * cioè romperemmo qualcosa che oggi funziona per aggiungere qualcosa che
     * oggi non c'è. Assente vuol dire «nessuno», che per quei checkpoint è
     * anche la verità: sono nati prima della ricerca lato server.
     *
     * ⛔ E devono stare QUI, non solo in `completion`: la ripresa avviene dopo
     * un consenso, cioè proprio nelle conversazioni in cui il modello stava
     * facendo qualcosa di serio, e `completion` porta solo l'ultimo giro.
     */
    blocchiDelFornitore?: readonly unknown[]
}

/**
 * Run a round's calls together, capped, answering in the order they were asked.
 *
 * A worker pool rather than `Promise.all` in chunks: chunking waits for the
 * slowest member of each batch before starting the next, which throws away most
 * of the win when one page is slow and three are instant.
 */
async function runCallsTogether(
    calls: readonly TalosToolCall[],
    execute: TalosAgentLoopDeps['execute'],
    limit: number,
): Promise<Array<Awaited<ReturnType<TalosAgentLoopDeps['execute']>>>> {
    const outcomes = new Array<Awaited<ReturnType<TalosAgentLoopDeps['execute']>>>(calls.length)
    let next = 0
    async function worker(): Promise<void> {
        for (;;) {
            const index = next++
            const call = calls[index]
            if (!call) return
            try {
                outcomes[index] = await execute(call)
            } catch (cause) {
                // One tool that throws must not lose the round: the other
                // results were already paid for, in time and in tokens. The
                // model is told, and answers with what it has.
                const detail = cause instanceof Error && cause.message ? `: ${cause.message}` : '.'
                outcomes[index] = {
                    ok: false,
                    content: `The tool "${call.name}" could not be run${detail}`,
                }
            }
        }
    }
    await Promise.all(
        Array.from({ length: Math.min(limit, calls.length) }, () => worker()),
    )
    return outcomes
}

interface MutableAgentLoopState {
    turns: ChatTurn[]
    completion: TalosAgentCompletion | null
    spoken: string[]
    executed: TalosAgentLoopOutcome['executed']
    rounds: number
    stoppedByLimit: boolean
    messageAttachments: AppendChatAttachmentInput[]
    /**
     * ⭐⭐⭐ I blocchi del fornitore di TUTTI i giri, non dell'ultimo.
     *
     * `outcomeOf` fa lo spread dell'ultima completion, e per ogni altro campo va
     * bene. Per questi no: la ricerca degli attrezzi lato server avviene al
     * PRIMO giro — è come il modello scopre quale strumento gli serve — e
     * all'ultimo giro non c'è più. Prendere solo l'ultima completion vorrebbe
     * dire perdere proprio i blocchi che esistono.
     *
     * ⇒ Si accumulano, nell'ordine in cui sono arrivati, come `executed`.
     */
    blocchiDelFornitore: unknown[]
    /** ⭐ P4-quinquies: UN solo sollecito per turno, mai un secondo. */
    riprovaAzioneDichiarata: boolean
    ripresaChiamataNelTesto: boolean
    azioneNonEseguita: boolean
    /** ⛔ D-LOC-1: risposte del turno fermate al tetto dentro una chiamata. */
    chiamateTroncate: number
    chiamataTroncata: boolean
    bloccoAtteso: TalosBloccoAtteso | null
}

function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function eUnBloccoAtteso(value: unknown): value is TalosBloccoAtteso {
    return isRecord(value) && typeof value.id === 'string' && typeof value.titolo === 'string'
        && value.tipo === 'html' && typeof value.sollecitato === 'boolean'
}

function isToolCall(value: unknown): value is TalosToolCall {
    return isRecord(value)
        && typeof value.id === 'string'
        && value.id.length > 0
        && typeof value.name === 'string'
        && value.name.length > 0
        && typeof value.arguments === 'string'
}

function isTurn(value: unknown): value is ChatTurn {
    if (
        !isRecord(value)
        || !['user', 'assistant', 'tool'].includes(typeof value.role === 'string' ? value.role : '')
        || typeof value.content !== 'string'
        || (value.parts !== undefined && !Array.isArray(value.parts))
        || (value.toolCalls !== undefined
            && (!Array.isArray(value.toolCalls) || !value.toolCalls.every(isToolCall)))
        || (value.toolCallId !== undefined && typeof value.toolCallId !== 'string')
        || (value.toolName !== undefined && typeof value.toolName !== 'string')
    ) return false
    if (value.role === 'tool') {
        return typeof value.toolCallId === 'string' && typeof value.toolName === 'string'
    }
    return true
}

function isCompletion(value: unknown): value is TalosAgentCompletion {
    return isRecord(value)
        && typeof value.text === 'string'
        && (value.finishReason === undefined
            || value.finishReason === null
            || typeof value.finishReason === 'string')
        && (value.reasoning === undefined || typeof value.reasoning === 'string')
        && (value.toolCalls === undefined
            || (Array.isArray(value.toolCalls) && value.toolCalls.every(isToolCall)))
}

function isAttachment(value: unknown): value is AppendChatAttachmentInput {
    return isRecord(value)
        && typeof value.id === 'string'
        && typeof value.vault_file_id === 'string'
        && typeof value.grant_id === 'string'
}

function assertCheckpoint(
    value: TalosAgentLoopCheckpointV1,
): asserts value is TalosAgentLoopCheckpointV1 {
    const record = value as unknown
    if (
        !isRecord(record)
        || record.schema_version !== 1
        || !['before_tools', 'before_model'].includes(
            typeof record.stage === 'string' ? record.stage : '',
        )
        || !Array.isArray(record.turns)
        || !record.turns.every(isTurn)
        || (record.completion !== null && !isCompletion(record.completion))
        || !Array.isArray(record.spoken)
        || !record.spoken.every((entry) => typeof entry === 'string')
        || !Array.isArray(record.executed)
        || !record.executed.every((entry) => (
            isRecord(entry) && isToolCall(entry.call) && typeof entry.ok === 'boolean'
        ))
        || !Number.isSafeInteger(record.rounds)
        || (record.rounds as number) < 0
        || typeof record.stoppedByLimit !== 'boolean'
        || (record.riprovaAzioneDichiarata !== undefined && typeof record.riprovaAzioneDichiarata !== 'boolean')
        || (record.chiamateTroncate !== undefined
            && (!Number.isSafeInteger(record.chiamateTroncate) || (record.chiamateTroncate as number) < 0))
        || (record.bloccoAtteso !== undefined && !eUnBloccoAtteso(record.bloccoAtteso))
        || !Array.isArray(record.messageAttachments)
        || !record.messageAttachments.every(isAttachment)
        || (record.stage === 'before_tools'
            && (!isCompletion(record.completion) || !record.completion.toolCalls?.length))
        || (record.stage === 'before_model' && record.completion !== null)
    ) {
        throw new Error('TALOS_AGENT_LOOP_CHECKPOINT_INVALID')
    }
}

function checkpointOf(
    state: MutableAgentLoopState,
    stage: TalosAgentLoopCheckpointV1['stage'],
): TalosAgentLoopCheckpointV1 {
    return {
        schema_version: 1,
        stage,
        turns: state.turns.map(alleggerisci),
        completion: stage === 'before_tools' ? state.completion : null,
        spoken: [...state.spoken],
        executed: state.executed.map((entry) => ({ ...entry })),
        rounds: state.rounds,
        stoppedByLimit: state.stoppedByLimit,
        messageAttachments: state.messageAttachments.map((entry) => ({ ...entry })),
        // ⛔ Si SCRIVE solo se ce n'è: un array vuoto in ogni checkpoint di ogni
        // conversazione è peso salvato per niente, e rende più difficile
        // leggere a occhio un checkpoint quando qualcosa va storto.
        ...(state.blocchiDelFornitore.length
            ? { blocchiDelFornitore: [...state.blocchiDelFornitore] }
            : {}),
        ...(state.riprovaAzioneDichiarata ? { riprovaAzioneDichiarata: true } : {}),
        ...(state.ripresaChiamataNelTesto ? { ripresaChiamataNelTesto: true } : {}),
        ...(state.chiamateTroncate ? { chiamateTroncate: state.chiamateTroncate } : {}),
        ...(state.bloccoAtteso ? { bloccoAtteso: { ...state.bloccoAtteso } } : {}),
    }
}

/**
 * Toglie i byte delle immagini da un turno, lasciando il riferimento.
 *
 * Il `base64: ''` invece del campo assente è voluto: la forma della parte non
 * cambia, quindi chi la legge senza sapere niente di questo meccanismo non
 * incontra una struttura diversa dal solito — trova un'immagine vuota, che è
 * esattamente ciò che è finché non viene ripresa.
 */
function alleggerisci(turno: ChatTurn): ChatTurn {
    if (!turno.parts?.length) return turno
    return {
        ...turno,
        parts: turno.parts.map((parte) => (
            parte.type === 'image' && parte.base64 && parte.attachmentId
                ? { ...parte, base64: '' }
                : parte
        )),
    }
}

/**
 * Rimette i byte prima di ripartire, e scarta ciò che non si riesce a rimettere.
 *
 * Una parte senza byte non si manda: il provider la rifiuterebbe e il turno
 * morirebbe per una ragione che nessuno riuscirebbe a spiegare.
 */
async function reidrata(
    turni: readonly ChatTurn[],
    rehydrate: NonNullable<TalosAgentLoopDeps['rehydrateImage']>,
): Promise<ChatTurn[]> {
    return Promise.all(turni.map(async (turno) => {
        if (!turno.parts?.length) return turno
        const parti = await Promise.all(turno.parts.map(async (parte): Promise<
            TalosMobileInputPart | null
        > => {
            if (parte.type !== 'image') return parte
            if (parte.base64 || !parte.attachmentId) return parte
            const ripreso = await rehydrate(parte.attachmentId).catch(() => null)
            if (!ripreso) return null
            const ripieno: TalosMobileImageInputPart = {
                ...parte,
                base64: ripreso.base64,
                mediaType: ripreso.mediaType as TalosMobileImageInputPart['mediaType'],
            }
            return ripieno
        }))
        return {
            ...turno,
            parts: parti.filter((parte): parte is TalosMobileInputPart => parte !== null),
        }
    }))
}

/**
 * Aggiunge alla corsa i blocchi del giro appena chiuso.
 *
 * ⛔ Va chiamata a OGNI assegnamento di `state.completion`, e sono più di uno:
 * il giro normale e la ripresa da un punto di controllo. Curarne uno solo vuol
 * dire che una conversazione ripresa dopo un consenso perde la ricerca — cioè
 * proprio le conversazioni che hanno chiesto un permesso, che sono quelle in
 * cui il modello stava facendo qualcosa di serio.
 */
function raccogliIBlocchi(state: MutableAgentLoopState): void {
    const nuovi = state.completion?.providerBlocks
    if (nuovi?.length) state.blocchiDelFornitore.push(...nuovi)
}

function outcomeOf(
    state: MutableAgentLoopState,
    completion: TalosAgentCompletion,
    suspension?: TalosAgentLoopOutcome['suspension'],
): TalosAgentLoopOutcome {
    return {
        ...completion,
        text: state.spoken.join('\n\n'),
        /*
         * ⛔ DOPO lo spread, e di proposito: `...completion` porterebbe qui i
         * blocchi dell'ULTIMO giro soltanto, e la ricerca lato server sta nel
         * primo. Questa riga li sostituisce con quelli raccolti lungo tutta la
         * corsa — o li toglie, se non ce n'è nessuno, invece di lasciare un
         * array vuoto che poi finisce salvato.
         */
        ...(state.blocchiDelFornitore.length
            ? { providerBlocks: state.blocchiDelFornitore }
            : { providerBlocks: undefined }),
        executed: state.executed,
        rounds: state.rounds,
        stoppedByLimit: state.stoppedByLimit,
        messageAttachments: state.messageAttachments,
        ...(state.azioneNonEseguita ? { azioneNonEseguita: true } : {}),
        ...(state.chiamataTroncata ? { chiamataTroncata: true } : {}),
        ...(suspension ? { suspension } : {}),
    }
}

/**
 * ⛔ LA RETE: la stessa identica chiamata non riparte dopo il proprio risultato.
 *
 * ## Cosa è successo davvero
 *
 * MISURATO sul Pad il 2026-08-08 con Qwen3-1.7B: a un solo «Accendi la torcia»,
 * e a un solo «sì», il tool è partito **cinque volte** — cinque accensioni nel
 * registro della fotocamera di sistema, con il PID di TALOS. Con Claude Sonnet 5
 * la stessa frase ne produce una. La causa sta nel motore locale (la grammatica
 * pigra non si carica, quindi niente vincola la FINE della chiamata), ma la
 * garanzia non può dipendere da quale modello si è scelto: qui era la torcia,
 * la stessa forma vale per un messaggio da mandare o una scrittura in Libreria.
 *
 * ## La regola, e perché ha questa forma esatta
 *
 * Vale **fra un giro e l'altro**, non dentro lo stesso giro. Due chiamate
 * identiche nello stesso giro sono una richiesta esplicita del modello — «fallo
 * due volte» — e vanno rispettate. Una chiamata identica DOPO aver già letto il
 * proprio risultato non è mai un'intenzione: è un ciclo.
 *
 * Il confronto è sul nome più gli argomenti resi in forma canonica, con le
 * chiavi ordinate: `{"on":true}` e `{ "on" : true }` sono la stessa cosa per
 * chiunque, e devono esserlo anche qui.
 */

/**
 * Il preflight di TUTTO il giro, in una volta.
 *
 * ⛔ Torna tre insiemi e non uno: le richieste di autorizzazione (che sospendono
 * il giro intero), i terminali (che hanno già il loro esito) e le chiamate
 * davvero eseguibili — le sole che il piano deve vedere.
 */
async function preflightDelGiro(
    calls: readonly TalosToolCall[],
    preflight: NonNullable<TalosAgentLoopDeps['preflight']>,
): Promise<{
    requests: unknown[]
    terminali: Map<string, TalosEsitoDiStrumento>
    eseguibili: TalosToolCall[]
}> {
    const risolte = await Promise.all(
        calls.map(async (call) => ({ call, esito: await preflight(call) })),
    )
    return {
        requests: risolte.flatMap(({ esito }) => (
            esito.status === 'authorization_required' ? [esito.request] : []
        )),
        terminali: new Map(risolte.flatMap(({ call, esito }) => (
            esito.status === 'terminal' ? [[call.id, esito.outcome] as const] : []
        ))),
        eseguibili: risolte.filter(({ esito }) => esito.status === 'ready').map(({ call }) => call),
    }
}

async function persistBeforeModel(
    state: MutableAgentLoopState,
    deps: TalosAgentLoopDeps,
): Promise<void> {
    if (deps.onBeforeModelCheckpoint) {
        await deps.onBeforeModelCheckpoint(checkpointOf(state, 'before_model'))
    }
}

/**
 * ⛔⛔ L'ANCORAGGIO — e perché è nato da una regressione MIA.
 *
 * Togliere gli strumenti per un giro toglie il ciclo, e sul Pad il 2026-08-09
 * ha funzionato: la bolla vuota è sparita. Ma quello che è comparso al suo
 * posto era **inventato**. Qwen3-1.7B, «elenca le notifiche», ha risposto:
 *
 *     Notifica di connessione a rete
 *     Notifica di caricamento di dati
 *     Notifica di errori di sistema
 *     ...
 *
 * Dieci righe plausibili e **nessuna vera**: le notifiche vere erano WhatsApp,
 * Shizuku, la batteria e il meteo, e stavano nel risultato dello strumento
 * poche righe sopra. Senza schemi da compilare il modello ha scritto prosa —
 * ma ha scritto la prosa che si aspettava, non quella che aveva letto.
 *
 * ⇒ Avevo scambiato **vuoto** con **falso**, che è peggio: una bolla vuota
 * dice «non lo so», un elenco inventato dice «ecco». Chi legge il secondo
 * smette di controllare.
 *
 * Questo turno lo rimette con i piedi per terra: rispondi **da quello che c'è
 * qui sopra**, e se non c'è, dillo. ⛔ Non è una garanzia — un modello piccolo
 * può ignorarlo — ma è la differenza fra un modello a cui non abbiamo chiesto
 * di ancorarsi e uno a cui l'abbiamo chiesto. La garanzia vera non può stare
 * in un'istruzione, e infatti non ci sta: sta nel fatto che una risposta senza
 * fondamento resta un difetto aperto, non una cosa che abbiamo coperto.
 *
 * ⛔ Non entra in `state.turns`: è una spinta per QUESTA chiamata, non un pezzo
 * della conversazione. Persistendolo finirebbe nel checkpoint e nella cronologia,
 * dove non ha niente da fare.
 */
const ANCORAGGIO: ChatTurn = {
    role: 'user',
    content: 'Answer now, in prose, using ONLY the tool results above. Do not invent '
        + 'items, names, or values: if the results do not contain what the user asked '
        + 'for, say exactly that instead of filling the gap.',
}

/**
 * Il risultato di una chiamata che il tetto di lunghezza ha tagliato: in inglese come ogni testo per il modello. Dice che
 * cosa non è successo e la mossa dopo, come il Desktop (BC-11, `messaggioArgomentiAssenti`): un contenuto lungo si manda a
 * pezzi, non tutto in un argomento.
 */
function risultatoDellaChiamataTroncata(call: TalosToolCall): string {
    return `Not run: your reply hit the output limit while writing the call to ${call.name}, so its arguments may be `
        + 'truncated and nothing was executed. Send the call again with complete arguments; if the content is long, '
        + 'make it shorter or split it into smaller steps.'
}

/** Il messaggio della persona in questo turno (senza i blocchi di contesto e senza le note del ciclo). */
function richiestaDelTurno(turns: readonly ChatTurn[]): string | undefined {
    const turno = [...turns].reverse().find((t) => t.role === 'user'
        && t.content !== TALOS_SOLLECITO_AZIONE_DICHIARATA && t.content !== TALOS_NOTA_CHIAMATA_NEL_TESTO)
    return turno?.content.split('USER_TASK:\n').at(-1)
}

async function continueTalosAgentLoop(
    state: MutableAgentLoopState,
    deps: TalosAgentLoopDeps,
    resumeRequestedRound: boolean,
): Promise<TalosAgentLoopOutcome> {
    const maxRounds = deps.maxRounds ?? TALOS_AGENT_MAX_ROUNDS
    const maxCalls = deps.maxCalls ?? TALOS_AGENT_MAX_CALLS
    const maxParallel = deps.maxParallel ?? TALOS_AGENT_MAX_PARALLEL
    const messageAttachmentIds = new Set(state.messageAttachments.map((entry) => entry.id))
    const say = (text: string) => { if (text) state.spoken.push(text) }

    for (;;) {
        if (!state.completion) throw new Error('TALOS_AGENT_LOOP_CHECKPOINT_INVALID')
        /*
         * ⭐⭐ Prova dell'owner 10/12: la risposta AL SOLLECITO è per il ciclo, non per la persona — né il testo né il
         * ragionamento di quel giro arrivano a schermo. Senza una chiamata: se il modello dice di non aver dichiarato
         * niente si tiene la prima risposta, altrimenti vale la riga onesta «nulla è stato fatto».
         */
        const rispostaAlSollecito = state.turns.at(-1)?.content === TALOS_SOLLECITO_AZIONE_DICHIARATA
        const completion = rispostaAlSollecito ? { ...state.completion, text: '', reasoning: undefined } : state.completion
        if (rispostaAlSollecito && !completion.toolCalls?.length) {
            if (!state.completion.text.includes(TALOS_NESSUNA_AZIONE_DICHIARATA)) state.azioneNonEseguita = true
            return outcomeOf(state, completion)
        }

        /*
         * ⭐⭐ IL CORPO DELL'ARTEFATTO DAL BLOCCO ```html (owner 2026-10-23, «Sì, solo per i locali»).
         *
         * `artifact_create({ title, kind })` del motore locale ha risposto «Ready…»: il documento arriva in QUESTA risposta,
         * come blocco recintato (forma vista dal Desktop prima di scriverla; precedente: Jan, `web-app/src/lib/utils.ts:86-121`).
         *
         * - Chiuso (o finito senza la recinzione di chiusura): si crea con una chiamata VERA all'attrezzo, così scheda,
         *   permessi e registro sono quelli di sempre; dal testo il blocco sparisce, al suo posto c'è la scheda.
         * - Aperto e fermato al tetto: il documento è a metà. Nessun artefatto, e il turno si chiude con la riga onesta della
         *   chiamata interrotta (fondamenta 1). La continuazione interna è il passo B.
         * - Assente: UN sollecito senza strumenti; se ancora niente, l'artefatto non c'è e la vista lo dice.
         */
        if (state.bloccoAtteso && !resumeRequestedRound) {
            const atteso = state.bloccoAtteso
            const testo = completion.text ?? ''
            const blocco = talosBloccoHtml(testo)
            const tagliata = talosFermataDallaLunghezza(completion.finishReason)
            if (blocco && !('aperto' in blocco && tagliata)) {
                state.bloccoAtteso = null
                const html = 'aperto' in blocco ? blocco.corpo : blocco.html
                const restante = 'aperto' in blocco ? blocco.prima : blocco.senzaBlocco
                const chiamata: TalosToolCall = {
                    id: `${atteso.id}-corpo`,
                    name: 'artifact_create',
                    arguments: JSON.stringify({ title: atteso.titolo, html }),
                }
                const esito = await deps.execute(chiamata)
                // ⛔ Negli eseguiti (che finiscono nel checkpoint salvato) il documento non entra: basta il titolo.
                state.executed.push({
                    call: { ...chiamata, arguments: JSON.stringify({ title: atteso.titolo, kind: atteso.tipo }) },
                    ok: esito.ok,
                })
                for (const allegato of esito.messageAttachments ?? []) {
                    if (messageAttachmentIds.has(allegato.id)) continue
                    messageAttachmentIds.add(allegato.id)
                    state.messageAttachments.push(allegato)
                }
                state.completion = { ...completion, text: esito.ok ? restante : testo }
                continue
            }
            if (blocco && tagliata) {
                state.bloccoAtteso = null
                const prima = 'aperto' in blocco ? blocco.prima : ''
                say(prima)
                state.chiamataTroncata = true
                return outcomeOf(state, { ...completion, text: prima })
            }
            if (!completion.toolCalls?.length) {
                if (!atteso.sollecitato) {
                    state.bloccoAtteso = { ...atteso, sollecitato: true }
                    say(testo)
                    state.turns = [
                        ...state.turns,
                        { role: 'assistant', content: testo },
                        {
                            role: 'user',
                            content: `Reply now with ONLY the fenced block for "${atteso.titolo}": \`\`\`html … \`\`\` `
                                + 'containing the complete self-contained document.',
                        },
                    ]
                    state.completion = null
                    await persistBeforeModel(state, deps)
                    state.completion = await deps.complete(state.turns, { senzaStrumenti: true })
                    raccogliIBlocchi(state)
                    continue
                }
                state.bloccoAtteso = null
                state.azioneNonEseguita = true
            }
        }

        if (completion.toolCalls?.length) state.ripresaChiamataNelTesto = false
        if (!completion.toolCalls?.length) {
            say(completion.text)
            /*
             * PAR-087, decisione 44: la chiamata scritta come testo non parte. Una ripresa di fila, come `RIPRESE_CHIAMATA_NEL_TESTO` del
             * nucleo; se il modello insiste si dice che non è stata fatta, mai una bolla vuota.
             */
            if (completion.chiamataNelTesto) {
                if (!state.ripresaChiamataNelTesto) {
                    state.ripresaChiamataNelTesto = true
                    state.turns = [
                        ...state.turns,
                        ...(completion.text ? [{ role: 'assistant' as const, content: completion.text }] : []),
                        { role: 'user', content: TALOS_NOTA_CHIAMATA_NEL_TESTO },
                    ]
                    state.completion = null
                    await persistBeforeModel(state, deps)
                    state.completion = await deps.complete(state.turns)
                    raccogliIBlocchi(state)
                    continue
                }
                state.azioneNonEseguita = true
            }
            /*
             * ⭐⭐ P4-quinquies — owner 02/10/2026: «Riprova, poi avviso», per TUTTI i modelli. Caso del Pad: Spark,
             * «salvami una nota…» ⇒ «Salvato la nota ✅» senza nessuna chiamata. Solo se nel turno non è partito
             * NESSUNO strumento che agisce (`talosHaAgito`): un turno che ha fatto qualcosa può raccontarlo. Il testo già
             * visto resta (regola qui sotto: «il preambolo si tiene»); l'esito vero segue.
             */
            if (!talosHaAgito(state.executed) && talosAzioneDichiarata(completion.text, richiestaDelTurno(state.turns)).dichiarata) {
                if (!state.riprovaAzioneDichiarata) {
                    state.riprovaAzioneDichiarata = true
                    state.turns = [
                        ...state.turns,
                        { role: 'assistant', content: completion.text },
                        { role: 'user', content: TALOS_SOLLECITO_AZIONE_DICHIARATA },
                    ]
                    state.completion = null
                    await persistBeforeModel(state, deps)
                    // CON gli strumenti: il secondo giro deve poter FARE l'azione (per i locali passando dalla ricerca).
                    // In silenzio: lo schermo non vede in diretta la risposta al sollecito.
                    state.completion = await deps.complete(state.turns, { inSilenzio: true })
                    raccogliIBlocchi(state)
                    continue
                }
                state.azioneNonEseguita = true
            }
            return outcomeOf(state, completion)
        }

        /*
         * ⛔⛔ D-LOC-1 — LA CHIAMATA TAGLIATA DAL TETTO NON PARTE (owner 2026-10-23, Spark-X2.5-4B sul Pad).
         *
         * Ogni giro si fermava al tetto di 1024 token dentro l'HTML di `artifact_create`, il giro dopo ripartiva, e così per
         * venti minuti. Una risposta fermata dalla lunghezza può avere argomenti a metà in QUALUNQUE chiamata: nessuna si
         * esegue, ognuna riceve un risultato che chiede di rifarla completa (Pi, `agent-loop.ts:264-270` e :478-503). Alla
         * SECONDA volta nel turno il ciclo si chiude senza un altro giro (Hermes, `turn_tool_validation.py:182-200`): su un
         * modello locale ogni giro costa minuti, e ritagliare la stessa cosa non è un progresso.
         */
        if (!resumeRequestedRound && talosFermataDallaLunghezza(completion.finishReason)) {
            state.chiamateTroncate += 1
            say(completion.text)
            if (state.chiamateTroncate >= 2) {
                state.chiamataTroncata = true
                return outcomeOf(state, completion)
            }
            state.rounds += 1
            state.turns = [
                ...state.turns,
                { role: 'assistant', content: completion.text, toolCalls: completion.toolCalls },
                ...completion.toolCalls.map((call) => ({
                    role: 'tool' as const,
                    content: risultatoDellaChiamataTroncata(call),
                    toolCallId: call.id,
                    toolName: call.name,
                })),
            ]
            state.completion = null
            await persistBeforeModel(state, deps)
            state.completion = await deps.complete(state.turns)
            raccogliIBlocchi(state)
            continue
        }

        if (!resumeRequestedRound && state.rounds >= maxRounds) {
            state.stoppedByLimit = true
            // SF-MAJOR: answer every pending call, then ask exactly once for a
            // final answer. Persist that provider boundary first so a process
            // death cannot rerun a tool.
            say(completion.text)
            state.turns = [
                ...state.turns,
                { role: 'assistant', content: completion.text, toolCalls: completion.toolCalls },
                ...completion.toolCalls.map((call) => ({
                    role: 'tool' as const,
                    content: `Not run: the limit of ${maxRounds} tool rounds for one message was reached. Answer with what you have.`,
                    toolCallId: call.id,
                    toolName: call.name,
                })),
            ]
            state.completion = null
            await persistBeforeModel(state, deps)
            // Stessa ragione del giro a vuoto: qui la risposta e' l'unica cosa
            // che resta da fare, e offrire gli schemi invita a rifare il giro
            // che il limite ha appena chiuso.
            const finalCompletion = await deps.complete(state.turns, { senzaStrumenti: true })
            say(finalCompletion.text)
            return outcomeOf(state, finalCompletion)
        }

        if (!resumeRequestedRound) {
            state.rounds += 1
            /*
             * ⛔ IL PREAMBOLO SI TIENE, ed è deliberato: la persona l'ha già
             * VISTO scorrere. Toglierlo lo farebbe sparire nel momento in cui
             * il messaggio durevole sostituisce lo stream — un difetto già
             * pagato, custodito dal test «keeps the preamble the user already
             * watched being streamed».
             *
             * ⛔⛔ E allora la balbuzie vista sul Pad il 2026-08-14 alle 00:02
             * con Claude Haiku 4.5 —
             *
             *     «Torcia accesa.»  /  «Torcia accesa.»
             *     «Torcia spenta.»  /  «La torcia è spenta.»
             *
             * — NON si cura qui: la cura sta nel prompt, perché il difetto è
             * che il modello ANNUNCIA UN ESITO prima di aver chiamato. Non è
             * solo una ripetizione: è una frase che dichiara fatto ciò che non
             * è ancora successo, cioè la stessa famiglia di R-30.
             */
            say(completion.text)
        }
        resumeRequestedRound = false
        const requested = completion.toolCalls

        // The budget is spent BEFORE anything runs. Deciding it as results
        // arrive would make which calls are refused depend on the network.
        const budget = Math.max(0, maxCalls - state.executed.length)
        const runnable = requested.slice(0, budget)
        if (runnable.length < requested.length) state.stoppedByLimit = true

        /*
         * ⛔ Le ripetizioni si tolgono QUI, prima della barriera: una chiamata
         * gia' fatta non deve nemmeno far comparire una seconda scheda di
         * consenso. Sul Pad se ne erano accumulate cinque per la stessa torcia.
         */
        const giaFatte = new Map<string, boolean>()
        for (const passato of state.executed) {
            giaFatte.set(chiaveDiChiamata(passato.call), passato.ok)
        }
        const ripetuta = (call: TalosToolCall): boolean =>
            giaFatte.has(chiaveDiChiamata(call))
        const nuove = runnable.filter((call) => !ripetuta(call))

        // Whole-round barrier: one unresolved sibling means NO sibling runs.
        // This is what makes a durable before-tools checkpoint replayable.
        const pre = deps.preflight
            ? await preflightDelGiro(nuove, deps.preflight)
            : { requests: [], terminali: new Map<string, TalosEsitoDiStrumento>(), eseguibili: nuove }
        const requests = pre.requests
        /*
         * ⛔ Se un fratello va autorizzato, NIENTE parte — nemmeno i terminali.
         * Al resume si ricalcola tutto con lo stato fresco: un terminale è il
         * risultato di QUEL preflight, non una sentenza da persistere.
         */
        if (requests.length) {
            state.completion = completion
            return outcomeOf(state, completion, {
                checkpoint: checkpointOf(state, 'before_tools'),
                requests,
            })
        }

        /*
         * ⛔ Il cancello del piano.
         *
         * Sta DOPO la barriera delle autorizzazioni e PRIMA dell'esecuzione,
         * che è l'unico punto in cui ha senso: prima si sa quali chiamate sono
         * eseguibili, poi si chiede il permesso su quell'elenco. Chiederlo
         * prima significherebbe mostrare un piano che contiene passi che il
         * permesso avrebbe tolto comunque.
         */
        const plannabili = pre.eseguibili
        const decisione = deps.plan
            ? await deps.plan(plannabili)
            : { admitted: plannabili.map((call) => call.id), cancelled: false }
        const ammesse = new Set(decisione.admitted)
        const eseguibili = decisione.cancelled
            ? []
            : plannabili.filter((call) => ammesse.has(call.id))

        deps.onToolRound?.(eseguibili)
        const risultati = await runCallsTogether(eseguibili, deps.execute, maxParallel)
        /*
         * I risultati tornano nelle posizioni del giro INTERO, non in quelle
         * degli eseguibili: chi è stato tolto dal piano deve comunque ricevere
         * la sua riga, perché un id senza risposta produce una richiesta non
         * valida per i provider severi.
         */
        const outcomes = new Array<(typeof risultati)[number] | undefined>(runnable.length)
        let scorrimento = 0
        for (let indice = 0; indice < runnable.length; indice += 1) {
            const call = runnable[indice]!
            /*
             * ⛔ IL TERMINALE HA LA PRECEDENZA su tutto il resto: il preflight
             * ha già deciso, e la sua decisione è l'esito. Rimetterlo in coda a
             * `execute` significherebbe rieseguire fuori dal piano una chiamata
             * che il piano non ha mai visto.
             */
            const terminale = pre.terminali.get(call.id)
            if (terminale) {
                outcomes[indice] = terminale
            } else if (ripetuta(call)) {
                /*
                 * Non si finge un successo e non si finge un errore: si dice
                 * cosa e' gia' successo, e si dice cosa fare adesso. Un modello
                 * che riceve «fatto» senza istruzioni riprova; questo sa che il
                 * risultato ce l'ha gia' sopra.
                 */
                const andataBene = giaFatte.get(chiaveDiChiamata(call)) === true
                outcomes[indice] = {
                    ok: andataBene,
                    content: andataBene
                        ? 'Already done in this message, with exactly these arguments. It was NOT run again. Use the earlier result above and answer the user.'
                        : 'Already attempted in this message, with exactly these arguments, and it failed. It was NOT retried. Tell the user what went wrong instead of trying again.',
                }
            } else if (!decisione.cancelled && ammesse.has(call.id)) {
                outcomes[indice] = risultati[scorrimento]
                scorrimento += 1
            } else {
                outcomes[indice] = {
                    ok: false,
                    content: decisione.cancelled
                        ? 'Not run: the user did not approve the plan for this message. Answer with what you have, and do not try again.'
                        : 'Not run: the user removed this step from the plan. Answer with what you have, and do not try it again.',
                }
            }
        }
        // Riga 300 (D1): the round that `onToolRound` announced, now with how each call went — same calls, same order.
        if (deps.onToolResults && eseguibili.length) {
            const perId = new Map(runnable.map((call, indice) => [call.id, outcomes[indice]]))
            deps.onToolResults(eseguibili.map((call) => perId.get(call.id) ?? { ok: false, content: '' }), eseguibili)
        }
        const results: ChatTurn[] = requested.map((call, index) => {
            const outcome = outcomes[index]
            if (!outcome) {
                // Every refused call still receives a result: dropping an ID
                // produces an invalid next request for strict providers.
                return {
                    role: 'tool',
                    content: `Not run: the limit of ${maxCalls} tool calls for one message was reached. Answer with what you have.`,
                    toolCallId: call.id,
                    toolName: call.name,
                }
            }
            return {
                role: 'tool',
                content: outcome.content,
                toolCallId: call.id,
                toolName: call.name,
            }
        })

        /*
         * ⛔⛔⛔ UN PREAMBOLO CHE ANNUNCIA CIÒ CHE NON È SUCCESSO SI TOGLIE.
         *
         * ## Visto sul Pad il 2026-08-14
         *
         *     «Sveglia delle 07:00 annullata.»          ← detto PRIMA di chiamare
         *     «Ho mandato il comando al telefono…»      ← l'esito, onesto
         *
         * E l'orologio contava **quattro sveglie armate**. La prima riga era
         * falsa nel momento in cui è stata scritta.
         *
         * ## Perché QUI e non buttando sempre il preambolo
         *
         * Il preambolo si tiene, di regola: la persona l'ha già visto scorrere,
         * e toglierlo lo farebbe sparire sotto gli occhi — c'è un test che lo
         * custodisce, ed è giusto.
         *
         * Ma quel test parte da un preambolo **vero e utile** («Guardo nella tua
         * Libreria»). Quando l'attrezzo dichiara di **non aver avuto effetto**,
         * un annuncio di averlo fatto è una bugia **per costruzione**: non c'è
         * niente da custodire. Mostrare per sempre una frase falsa è peggio che
         * vederne sparire una vera.
         *
         * ⛔ Si toglie SOLO se ogni attrezzo di quel giro è senza effetto: se
         * anche uno solo ha fatto qualcosa, il preambolo può raccontarlo.
         */
        if (completion.text && outcomes.length > 0
            && outcomes.every((esito) => (esito as { senzaEffetto?: boolean }).senzaEffetto === true)
            && state.spoken[state.spoken.length - 1] === completion.text) {
            state.spoken.pop()
        }

        // Provider order, never completion order.
        const seen: TalosMobileInputPart[] = []
        runnable.forEach((call, index) => {
            const toolOutcome = outcomes[index]!
            state.executed.push({ call, ok: toolOutcome.ok })
            // ⭐ Owner 2026-10-23: `artifact_create` del motore locale aspetta il documento nella risposta dopo.
            if (toolOutcome.ok && toolOutcome.attesaBlocco) {
                state.bloccoAtteso = { ...toolOutcome.attesaBlocco, id: call.id, sollecitato: false }
            }
            if (toolOutcome.images?.length) seen.push(...toolOutcome.images)
            for (const attachment of toolOutcome.messageAttachments ?? []) {
                if (messageAttachmentIds.has(attachment.id)) continue
                messageAttachmentIds.add(attachment.id)
                state.messageAttachments.push(attachment)
            }
        })

        state.turns = [
            ...state.turns,
            { role: 'assistant', content: completion.text, toolCalls: requested },
            ...results,
            /**
             * Anything a tool handed back to LOOK at, on a user turn. Results
             * come first and an empty visual turn is never emitted.
             */
            ...(seen.length && (deps.modelSeesImages?.() ?? true)
                ? [{
                    role: 'user' as const,
                    content: 'The images the tools returned, for you to look at.',
                    parts: seen,
                }]
                : []),
        ]
        state.completion = null
        if (deps.chiudiAlPuntoSicuro?.()) {
            // Il lavoro di questo giro è dentro `executed` e `spoken`: si chiude come una risposta finita.
            return { ...outcomeOf(state, { text: '' }), chiusoPerIndirizzo: true }
        }
        await persistBeforeModel(state, deps)
        /*
         * ⭐⭐ IL GIRO A VUOTO: se non è arrivata NESSUNA chiamata nuova, il
         * modello sta girando su sé stesso e il prossimo turno si chiede senza
         * strumenti.
         *
         * `runnable` non vuoto e `nuove` vuoto vuol dire esattamente questo: ha
         * chiesto solo cose già fatte in questo messaggio. Ognuna ha ricevuto
         * «già fatto, usa il risultato che hai sopra» — e richiederle di nuovo
         * con le stesse carte in mano non ha ragione di andare diversamente.
         *
         * ⛔ Solo quando il giro è stato INTERAMENTE ripetizioni. Un giro con
         * anche una sola chiamata nuova è un modello che sta lavorando, e
         * togliergli gli strumenti gli spezzerebbe la catena a metà.
         */
        const giroAVuoto = runnable.length > 0 && nuove.length === 0
        state.completion = await deps.complete(
            giroAVuoto ? [...state.turns, ANCORAGGIO] : state.turns,
            giroAVuoto ? { senzaStrumenti: true } : undefined,
        )
        raccogliIBlocchi(state)
    }
}

export async function runTalosAgentLoop(
    initialTurns: ChatTurn[],
    deps: TalosAgentLoopDeps,
): Promise<TalosAgentLoopOutcome> {
    const completion = await deps.complete(initialTurns)
    return continueTalosAgentLoop({
        turns: initialTurns,
        completion,
        spoken: [],
        executed: [],
        rounds: 0,
        stoppedByLimit: false,
        messageAttachments: [],
        // Il primo giro può già portarne: la ricerca lato server è come il
        // modello scopre quale strumento gli serve, quindi accade subito.
        blocchiDelFornitore: [...(completion.providerBlocks ?? [])],
        riprovaAzioneDichiarata: false,
        ripresaChiamataNelTesto: false,
        azioneNonEseguita: false,
        chiamateTroncate: 0,
        chiamataTroncata: false,
        bloccoAtteso: null,
    }, deps, false)
}

export async function resumeTalosAgentLoop(
    checkpoint: TalosAgentLoopCheckpointV1,
    deps: TalosAgentLoopDeps,
): Promise<TalosAgentLoopOutcome> {
    assertCheckpoint(checkpoint)
    const turni = deps.rehydrateImage
        ? await reidrata(checkpoint.turns, deps.rehydrateImage)
        : checkpoint.turns.map((turno) => (turno.parts?.length
            // Senza il gancio si tolgono comunque le immagini svuotate: mandarle
            // vuote sarebbe peggio che non mandarle.
            ? { ...turno, parts: turno.parts.filter((parte) => parte.type !== 'image' || parte.base64) }
            : turno))
    const state: MutableAgentLoopState = {
        turns: [...turni],
        completion: checkpoint.completion,
        spoken: [...checkpoint.spoken],
        executed: checkpoint.executed.map((entry) => ({ ...entry })),
        rounds: checkpoint.rounds,
        stoppedByLimit: checkpoint.stoppedByLimit,
        messageAttachments: checkpoint.messageAttachments.map((entry) => ({ ...entry })),
        // Assente su un checkpoint vecchio: vale «nessuno», che per quelli è
        // anche vero — sono nati prima che la ricerca lato server esistesse.
        blocchiDelFornitore: [...(checkpoint.blocchiDelFornitore ?? [])],
        riprovaAzioneDichiarata: checkpoint.riprovaAzioneDichiarata === true,
        ripresaChiamataNelTesto: checkpoint.ripresaChiamataNelTesto === true,
        azioneNonEseguita: false,
        chiamateTroncate: checkpoint.chiamateTroncate ?? 0,
        chiamataTroncata: false,
        bloccoAtteso: checkpoint.bloccoAtteso ? { ...checkpoint.bloccoAtteso } : null,
    }
    if (checkpoint.stage === 'before_model') {
        state.completion = await deps.complete(state.turns)
        raccogliIBlocchi(state)
    }
    return continueTalosAgentLoop(state, deps, checkpoint.stage === 'before_tools')
}
