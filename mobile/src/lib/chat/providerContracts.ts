import type { TalosMobileProviderId } from '@/components/chat/mobileChatTypes'
import type { ChatTurn, TalosToolCall } from '@/stores/chat'
import type { TalosToolDefinition } from '@/lib/tools/registry'
import type { TalosMobileHttpTransport } from '@/lib/chat/httpTransport'

export type TalosMobileChatCompatibility = 'supported' | 'unsupported' | 'unknown'

export interface TalosMobileProviderCredential {
    apiKey?: string | null
    /** The same key read again from the key store, for a road that may wait between the reading and the use: `null` = removed since. */
    rileggiChiave?: () => Promise<string | null>
    endpoint?: string | null
    timeoutMs?: number
}

export interface TalosMobileProviderModel {
    id: string
    provider: TalosMobileProviderId
    displayName: string
    chatCompatibility: TalosMobileChatCompatibility
    canonicalSlug?: string | null
    contextLength?: number | null
    maxOutputTokens?: number | null
    inputModalities: string[]
    outputModalities: string[]
    supportedParameters: string[]
    createdAt?: string | number | null
    expiresAt?: string | null
    ownedBy?: string | null
    capabilityProvenance?: 'observed' | 'declared'
    /**
     * RAG-OBB (24/09/2026): l'oggetto `reasoning` del catalogo OpenRouter (`GET /api/v1/models`), solo le due voci che
     * governano il comando: se il ragionamento non si può spegnere e quali livelli accetta. Assente = il fornitore tace.
     */
    reasoning?: TalosMobileReasoningPolicy | null
    /** REV05111: il modo («pro») di un ritirato salvato che viaggia col profilo del sostituto; solo il filo Responses lo legge. */
    modoRagionamento?: string | null
}

export interface TalosMobileReasoningPolicy {
    mandatory: boolean
    supportedEfforts: string[]
}

export interface TalosMobileProviderCatalog {
    provider: TalosMobileProviderId
    models: TalosMobileProviderModel[]
}

export interface TalosMobileProviderProbeResult {
    ok: boolean
    provider: TalosMobileProviderId
    modelId?: string | null
    message: string
}

export interface TalosMobileCompletionInput {
    model: TalosMobileProviderModel
    turns: ChatTurn[]
    system?: string
    effort: string
    thinking: boolean
    /**
     * Tools the model may call this turn. Provider-agnostic on purpose: each
     * adapter translates them into its own wire shape, so a tool is written
     * once and every family sees the same schema.
     */
    tools?: readonly TalosToolDefinition<never>[]
    /**
     * ⛔ LINGUA-DOPO-IL-TOOL-01 — la lingua della persona, non una preferenza.
     *
     * Sta nel CONTRATTO e non nell'adattatore per la stessa ragione di
     * `providerBlocks`: un valore che non è dichiarato qui muore in silenzio al
     * ponte successivo e il typecheck non se ne accorge. Chi non ne ha bisogno
     * lo ignora; il motore locale ci mette il promemoria in fondo alla busta
     * dei risultati, che è l'ultima cosa che il modello legge.
     */
    locale?: string | null
    /**
     * ⛔ SALTO-DIRETTO-PUNITO-01 — i nomi che il motore locale può eseguire,
     * anche se non sono fra quelli ESPOSTI in questo giro.
     *
     * Il catalogo compatto mostra pochi strumenti per volta per non pagare
     * 38.386 byte di schemi. Ma quando un modello indovina il nome giusto e lo
     * scrive nel testo, il recupero deve riconoscerlo: cercarlo solo fra gli
     * esposti lo farebbe finire in chat come prosa.
     */
    executableToolNames?: readonly string[]
}

export interface TalosMobileCompletionResult {
    text: string
    model: string
    finishReason?: string | null
    usage?: Record<string, number> | null
    /**
     * L'id che il fornitore da' a QUESTA chiamata (OpenRouter `gen-…`, Gemini
     * `responseId`). Owner 2026-09-13, «Dettagli esecuzione»: serve a ritrovare la
     * chiamata e, per OpenRouter, a chiederne il costo se lo streaming non l'ha portato.
     */
    callId?: string | null
    /** Defect #5: the model's own reasoning, when the provider streams it. */
    reasoning?: string
    /**
     * ⭐⭐⭐ Il modello ha nominato uno strumento che non esiste.
     *
     * ⛔⛔ Misurato sul Pad il 2026-08-21 con Gemma 3 4B: alla parola "Ciao" la
     * persona ha letto in chat `{"name":"library_list"}` come se fosse la
     * risposta. Il JSON non era una chiamata valida e non era una risposta:
     * era l'unica cosa che si vedeva.
     *
     * ⇒ L'adattatore lo SEGNALA e lascia il testo vuoto; chi mostra decide
     * cosa dire, con le sue traduzioni. ⛔ Un adattatore non scrive frasi per
     * le persone: parla ai modelli, e non ha - giustamente - un traduttore.
     *
     * ⛔ Sta nel CONTRATTO per la stessa ragione del campo qui sotto: uno spread
     * passa il typecheck anche su un campo non dichiarato, e il valore muore in
     * silenzio al ponte dopo.
     */
    toolCallMissed?: boolean
    /** Tools the model asked to run, in the shared representation. */
    toolCalls?: TalosToolCall[]
    /** PAR-087: il modello ha scritto una chiamata a uno strumento offerto come testo. Non si esegue. */
    chiamataNelTesto?: boolean
    /**
     * ⭐⭐ Blocchi che il fornitore pretende indietro IMMUTATI al giro dopo.
     *
     * Oggi sono i due della ricerca attrezzi di Anthropic — `server_tool_use` e
     * `tool_search_tool_result` — e sono deliberatamente `unknown[]`: darsi
     * un'interfaccia vorrebbe dire dichiarare di aver capito una forma che non
     * e' nostra, e riscriverla e' esattamente cio' che la documentazione vieta.
     *
     * ⛔ Sta nel CONTRATTO e non solo nell'adattatore, e la ragione e' un
     * difetto gia' pagato in questo progetto: uno spread passa il typecheck
     * anche quando il tipo non dichiara il campo, e il valore muore in
     * silenzio al ponte successivo. Se non e' qui, non arriva a nessuno.
     */
    providerBlocks?: readonly unknown[]
}

/** F2-T4 — live streaming callbacks handed to a provider adapter. */
export interface TalosProviderStreamHandlers {
    onChunk: (text: string) => void
    /** Defect #5: reasoning arrives on its own channel and stays separate. */
    onReasoning?: (text: string) => void
    /**
     * ⛔ Owner 20/10/2026 (dal Pad, piano ChatGPT): per 52 s restava «Cerco come si fa…» mentre il modello scriveva già il
     * documento negli argomenti della chiamata. Il NOME dell'attrezzo arriva nei primi pezzi del flusso, gli argomenti dopo: qui
     * l'adattatore dice quali attrezzi il modello sta chiamando e quanto sono cresciuti (`providers/bozzeAttrezzi.ts`).
     */
    onBozzeAttrezzi?: (bozze: readonly TalosBozzaAttrezzo[]) => void
    signal?: AbortSignal
}

/** Un attrezzo che il modello sta chiamando adesso: il nome e i caratteri degli argomenti arrivati finora. */
export interface TalosBozzaAttrezzo {
    name: string
    caratteri: number
}

export interface TalosMobileProviderAdapter {
    readonly provider: TalosMobileProviderId
    readonly requiresSecret: boolean
    /**
     * Whether this provider is unusable without a base URL.
     *
     * Stated rather than inferred, because inferring it cost a working feature.
     * The callers used to read "does not need a key" as "is Ollama, therefore
     * needs an address", which held for exactly as long as every provider was
     * one of those two. The on-device engine is the third kind and needs
     * NEITHER: it has nothing to authenticate to and nothing to connect to. Its
     * catalogue was therefore refused before it was ever asked for, and the
     * symptom was a model picker that showed no local models — indistinguishable
     * from an empty disk, which is why it survived a full build, install and
     * inspection.
     *
     * Required, not optional-with-a-default. A default is how the next adapter
     * would inherit the wrong answer in silence.
     */
    readonly requiresEndpoint: boolean
    listModels(
        credential: TalosMobileProviderCredential,
        transport: TalosMobileHttpTransport,
    ): Promise<TalosMobileProviderCatalog>
    complete(
        input: TalosMobileCompletionInput,
        credential: TalosMobileProviderCredential,
        transport: TalosMobileHttpTransport,
    ): Promise<TalosMobileCompletionResult>
    /**
     * Optional streaming completion via native fetch (attempt-and-fallback):
     * MUST throw before delivering any chunk when the stream cannot start, so
     * the caller can transparently retry through the buffered transport.
     */
    /**
     * Il flusso (`streamComplete`) parte con `fetch` dalla pagina: per un fornitore che rifiuta le origini di pagina non
     * può riuscire, e tentarlo costa solo tempo (1,8 s misurati col piano ChatGPT). Vero ⇒ si va subito a `complete`.
     */
    flussoNonRaggiungibileDallaPagina?: boolean
    streamComplete?(
        input: TalosMobileCompletionInput,
        credential: TalosMobileProviderCredential,
        handlers: TalosProviderStreamHandlers,
    ): Promise<TalosMobileCompletionResult>
}
