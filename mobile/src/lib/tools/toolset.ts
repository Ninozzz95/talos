import { createTalosMemoryWriteTools } from '@/lib/tools/memoryWriteTools'
import { createTalosDeviceTools } from '@/lib/tools/deviceTools'
import { createTalosPrivilegedTools } from '@/lib/tools/privilegedTools'
import { createTalosPrivilegedSources } from '@/lib/device/privilegedSources'
import { createTalosNotificationTools } from '@/lib/tools/notificationTools'
import { createTalosSchermoTools } from '@/lib/tools/schermoTools'
import { talosCodiceTools } from '@/lib/kernel/codiceTools'
import { talosIntentiTools } from '@/lib/tools/intentiTools'
import { createTalosLibraryWriteTools } from '@/lib/tools/libraryWriteTools'
import { createTalosNotesWriteTools } from '@/lib/tools/notesWriteTools'
import { createTalosTasksWriteTools } from '@/lib/tools/tasksWriteTools'
import { talosBytesToBase64 } from '@/lib/bytesToBase64'
import { createTalosCalendarTools } from '@/lib/tools/calendarioTools'
import {
    createTalosReadTools,
    type TalosLibraryListEntry,
    type TalosToolSources,
} from '@/lib/tools/readTools'
import { parseTalosFileProvenance } from '@/lib/files/provenance'
import { createTalosWebTools, type TalosWebToolSources } from '@/lib/search/webTools'
import {
    createTalosResearchTools,
    type TalosResearchToolSources,
} from '@/lib/tools/researchTools'
// Ri-esportato da qui: `chatController` lo prende dallo stesso import dinamico del toolset, fuori dal pezzo d'avvio.
export { talosStrumentiPerIlModello } from '@/lib/tools/researchTools'
export { talosChiamataDalModello } from '@/lib/tools/chiamataDelModello'
import { createTalosDocumentTools, type TalosDocumentToolSources } from '@/lib/documents/documentTools'
import { createTalosImageTools, type TalosImageToolSources } from '@/lib/images/imageTools'
import { createTalosVisualArtifactTools, type TalosArtifactToolSources } from '@/lib/tools/artifactTools'
import { createTalosAzioniDellaChat } from '@/lib/tools/azioniTalos/attrezzi'
import type { TalosPrestitoDellaChat } from '@/lib/tools/azioniTalos/fonti'
import {
    createTalosLibraryExportTools,
    type TalosLibraryExportCandidate,
} from '@/lib/tools/libraryExportTools'
import {
    createTalosLibraryContextPolicyTools,
    type TalosLibraryContextPolicyToolSources,
} from '@/lib/tools/libraryContextPolicyTools'
import { createTalosLocalModelTools } from '@/lib/models/modelTools'
import { createInstalledDynamicTools } from '@/lib/tools/dynamic/talosIntegration'
import { createTalosForgeCreateTool } from '@/lib/tools/dynamic/forgeCreateTool'
import { dynamicToolIdFromName } from '@/lib/tools/dynamic/ids'
import type { TalosToolAuditRow } from '@/lib/tools/executor'
import type { TalosToolConsentRequest } from '@/lib/tools/executor'
import { decideTalosToolPermission, type TalosToolPermissions } from '@/lib/tools/permissionTypes'
import {
    isTalosAgentToolEnabled,
    type TalosAgentToolEnabled,
} from '@/lib/tools/toolControls'
import { talosToolRequiredActions, type TalosToolDefinition } from '@/lib/tools/registry'
import type { LibraryDoc } from '@/lib/chat/libraryContext'
import { creaCancelloLibreria, type TalosFontiCancelloLibreria } from '@/lib/library/cancelloLibreria'
import type { TalosChatRepository, TalosLocalVaultFile, TalosLocalVaultFileSummary } from '@/repositories/chatRepository'
import { etichettaDellaCatena, salvaEsito } from '@/repositories/catenaDellaChat'
import type { TalosLibraryWriteStore } from '@/lib/tools/libraryWriteTools'
import {
    parseVaultOrigin,
    talosLibraryFileType,
} from '@/lib/vaultLibrary'
import { talosChainFor, talosSetChain } from '@/lib/tools/chainStore'
import {
    TALOS_TOOL_SECURITY_FALLBACK,
    talosForbidsPersistentGrant,
    type TalosToolChainState,
    type TalosToolSecurity,
} from '@/lib/tools/security'
import { TALOS_TOOL_SECURITY } from '@/lib/tools/securityCatalog'
import type { TalosToolAction } from '@/lib/tools/permissionTypes'
import { newTalosMobileId } from '@/lib/mobileIds'
import type {
    TalosDeviceFileSaveInput,
    TalosDeviceFileSaveResult,
} from '@/services/saveVaultFileToDevice'

/**
 * Everything the tool suite needs, assembled from what the app already owns.
 *
 * It lives in its own module so the chat controller does not grow another
 * responsibility (debt A2 is a god-object that this project is trying to shrink,
 * not feed), and so the audit row — which is the record a run can be explained
 * from afterwards — is written in exactly one place.
 */
/** Bytes to base64, in chunks: one huge spread argument blows the stack. */
export interface TalosToolsetDeps {
    repository: TalosChatRepository
    /**
     * ⛔ Terza revisione privacy 0.1.54 (B1) e quarta (owner 11/12 00:05, «Chiede con un tocco»): l'ambito della Library per QUESTO
     * giro. Gli attrezzi seguono la regola dell'iniezione (`talosLibraryDocsInScope`): la stessa chat sì; un'altra chat solo se la
     * persona ha scelto quel file, oppure col suo sì sulla scheda per QUELLA chiamata (`altraChatConsentita`). Se c'è ma non si
     * legge (lancia), non passa niente. Assente solo fuori dalla chat.
     */
    libraryScope?(): { sessionId: string | null; includedFileIds: readonly string[] }
    /** Un documento di un'altra chat è stato letto col sì della persona: la risposta mostrerà «Ho cercato nella Library» (Q7). */
    onAltraChatLetta?(fileId: string): void
    readVaultFileText(fileId: string): Promise<string | null> // cancello-libreria: fonte
    /**
     * The bytes of a Library file, for the ones there is nothing to read in.
     *
     * Owner 2026-07-27: TALOS could find an image in the Library and not look
     * at it — "per questa immagine non c'è nessun estratto testuale" — while
     * knowing perfectly well how to see one attached to a message. Absent means
     * this build cannot fetch bytes, and the tool says so instead of pretending
     * the file is empty.
     */
    readVaultFileBytes?(fileId: string): Promise<{ bytes: Uint8Array; mediaType: string } | null> // cancello-libreria: fonte
    /** `true` = queste immagini restano qui: «mai», riletto adesso, o con «chiedi» nessun sì per loro. Senza elenco risponde al «mai». */
    immaginiFerme?(chi: 'modello' | 'disegno', file?: readonly string[]): Promise<boolean>
    /** Asks the human. Absent means: nothing can be confirmed, so writes fail closed. */
    requestConsent?(request: TalosToolConsentRequest): Promise<boolean | 'busy' | 'unanswered'>
    /** Session id → title, so a search result can say which chat it came from. */
    sessionTitles?(): Promise<Map<string, string>>
    /**
     * The user's "let chats use your Library" switch. When it is off the
     * ambient injection reads nothing, so the Library tools must not exist
     * either — otherwise the tools are a way around the opt-out.
     */
    libraryEnabled?(): boolean
    /**
     * Quanto accesso ha il modello alla Libreria, con la stessa grammatica di
     * ogni altra autorizzazione — owner 2026-08-03.
     *
     * `allow` legge · `ask` legge chiedendo la prima volta · `deny` non viene
     * nemmeno offerto, cosi' il modello non promette una ricerca che non fara'.
     *
     * Assente ricade su `libraryEnabled()`, che era un booleano: acceso →
     * `allow`, spento → **`ask`** e non `deny`, perche' chi ha spento ha detto
     * «non attaccarmela a ogni messaggio», non «mai guardarla».
     */
    libraryAccess?(): 'allow' | 'ask' | 'deny'
    /** Se il modello puo' scrivere in memoria: stessa grammatica di sopra. */
    memoryWriteAccess?(): 'allow' | 'ask' | 'deny'
    memoryWrite?(): import('@/lib/tools/memoryWriteTools').TalosMemoryWriteSources | null
    /**
     * ⭐ Il TELEFONO: torcia, volume, sveglie, voce, e la schermata giusta.
     *
     * Assente sul web, dove non c'e' un telefono da toccare — e li' i tool non
     * devono nemmeno comparire: offrire «accendi la torcia» a un browser
     * insegna che TALOS promette cose che non fa.
     */
    device?(): Omit<import('@/lib/tools/deviceTools').TalosDeviceToolSources, 'findImage' | 'availableImages'> | null
    /**
     * T2 — le capacità che passano dalla shell via Shizuku, o dal pannello di
     * sistema quando la shell non c'è. Assente fuori da Android, e allora il
     * gruppo sparisce intero invece di offrire sei tool che falliranno sempre.
     */
    privileged?(): import('@/lib/tools/privilegedTools').TalosPrivilegedToolSources | null
    /**
     * ⛔ Le notifiche hanno la LORO sorgente, separata dal privilegiato.
     *
     * Non passano da nessun ponte: si accendono dalla pagina di sistema. Se
     * dipendessero da `privileged`, sparirebbero su un telefono dove il ponte
     * non c'è — cioè esattamente su questo, dove sono la capacità più grande
     * che resta.
     */
    notifications?(): import('@/lib/tools/notificationTools').TalosNotificationSources | null
    /**
     * ⭐⭐ Il pilota dello schermo: TALOS usa un'app al posto della persona.
     *
     * Assente dove non c'è uno schermo da guidare — e allora il tool non
     * compare affatto, invece di esistere e fallire sempre. È la stessa regola
     * del gruppo del telefono: offrire una capacità che non c'è insegna al
     * modello che TALOS promette cose che non fa.
     */
    schermo?(): import('@/lib/tools/schermoTools').TalosSchermoToolSources | null

    /**
     * ⭐⭐⭐ Lo spazio di lavoro del codice.
     *
     * ⛔ Assente finché la persona non ha aperto un progetto: senza, gli attrezzi
     * del codice non compaiono affatto. Un attrezzo che c'è e fallisce sempre
     * insegna al modello a provarci lo stesso — e a raccontare l'esito.
     */
    codice?(): import('@/lib/kernel/codiceTools').TalosFontiCodice | null
    /**
     * La Libreria, in scrittura: rinominare e togliere.
     *
     * Owner 2026-08-07: la chat sapeva solo INSERIRE e leggere. Sta dietro allo
     * stesso interruttore della lettura (`libraryAccess`), perche' un modello
     * che non puo' vedere la Libreria non deve poterla nemmeno svuotare.
     */
    libraryWrite?(): TalosLibraryWriteStore | null
    /**
     * Le note, in scrittura. Owner 2026-08-05: ogni funzione deve avere le
     * DUE porte, e questa aveva solo la lettura (`notes_list`).
     */
    notesWrite?(): import('@/lib/tools/notesWriteTools').TalosNotesWriteSources | null
    /** Le attività, in scrittura: stesso buco delle note, funzione accanto. */
    tasksWrite?(): import('@/lib/tools/tasksWriteTools').TalosTasksWriteSources | null
    /**
     * F1 — the web tools, present only when a search source is configured.
     *
     * D3: with nothing chosen the model does not receive the schemas at all, so
     * it cannot promise a search it will not perform. Absent here means absent
     * to the model — the same shape as the Library opt-out above.
     */
    web?(): TalosWebToolSources | null
    /**
     * «Che ricerche ho fatto?» — owner 2026-08-03, per chiudere il blocco
     * Ricerca. Assente quando non c'e' un giornale da leggere: assente qui vuol
     * dire assente per il modello, come per i tool web.
     */
    research?(): TalosResearchToolSources | null
    /**
     * F2 — making documents. A `write`, so the permission gate governs it and
     * D12's "ask once per conversation" applies.
     */
    documents?(): TalosDocumentToolSources | null
    /**
     * Drawing. A `write` like documents: it spends the user's money and puts a
     * file on the device, so the permission gate governs it. Absent when no
     * configured provider can draw, in which case the tool is never offered
     * rather than offered and failing.
     */
    images?(): Omit<TalosImageToolSources, 'findImage' | 'availableImages'> | null
    /**
     * ⛔⛔⛔ Owner 2026-08-27 — «creare artefatti HTML interattivi in chat».
     * Sempre presente su Android (nessun provider da configurare, a
     * differenza di `images`): il tool esiste ovunque `TalosArtifactBridge`
     * possa girare, e fallisce onestamente per-chiamata se il dispositivo
     * non isola abbastanza (vedi `TalosArtifactActivity.kt`), non per
     * assenza dichiarata qui.
     */
    artifact?(): TalosArtifactToolSources | null
    /**
     * Durable user-visible Save-As. Absent means the current platform has no
     * honest export boundary, so `library_export` is not advertised.
     */
    saveVaultFileToDevice?(
        input: TalosDeviceFileSaveInput,
    ): Promise<TalosDeviceFileSaveResult>
    /** Dedicated policy mutation stays reachable while Library reads are off. */
    libraryContextPolicy?: TalosLibraryContextPolicyToolSources
    /** Le azioni dell'app stessa (`talos_action`). Manca dove non c'è la chat a schermo: compiti pianificati, anteprime. */
    azioniTalos?(): TalosPrestitoDellaChat
    now?(): string
}

export interface TalosToolset {
    /** Every tool that exists. Never advertise this list — see `offer`. */
    tools: TalosToolDefinition<never>[]
    /** Live Agent Tools plus global Library policy, shared by offer and execution. */
    isEnabled(
        name: string,
        enabledTools: Readonly<TalosAgentToolEnabled>,
    ): boolean
    /**
     * What may be offered to the model RIGHT NOW. Evaluated per send, not at
     * construction: the toolset is built once and memoised, so a permission
     * or Library switch flipped in Settings must take effect on the next
     * message rather than on the next launch.
     *
     * The same list is used to look a call up before running it, so a tool the
     * user has withdrawn cannot be reached by replaying an older call either.
     */
    offer(
        permissions: Partial<TalosToolPermissions> | undefined,
        enabledTools: Readonly<TalosAgentToolEnabled>,
    ): TalosToolDefinition<never>[]
    requestConsent(request: TalosToolConsentRequest): Promise<boolean | 'busy' | 'unanswered'>
    /**
     * ⛔ B2 — quello che serve sapere di un tool per METTERLO IN UN PIANO.
     *
     * Sta qui e non nel controller perché qui vivono già le tre cose che
     * servono insieme: la definizione del tool, il catalogo di sicurezza e i
     * permessi vivi. Ricostruirle altrove significherebbe tenere allineate due
     * risposte alla stessa domanda — e la prima che si disallinea è quella che
     * nessuno guarda.
     *
     * `null` per un nome che non esiste: chi chiede lo tratterà come il caso
     * più prudente, che è l'unico modo sicuro di non sapere.
     */
    describe(
        name: string,
        permissions: Partial<TalosToolPermissions> | undefined,
        enabledTools: Readonly<TalosAgentToolEnabled>,
    ): {
        title: string
        security: TalosToolSecurity
        actions: readonly TalosToolAction[]
        /** Falso quando un permesso lo nega o l'interruttore è spento. */
        allowed: boolean
        /** Vero se, da solo, avrebbe fatto comparire una scheda di consenso. */
        asks: boolean
        /** Da confermare uno per uno: fuori dal piano. */
        critical: boolean
    } | null
    audit(row: TalosToolAuditRow, sessionId: string | null): Promise<void>
    /**
     * La catena della conversazione, esposta DA QUI e non importata dal
     * controller.
     *
     * Motivo misurato: `chatController` sta nel grafo d'avvio, e tirarci dentro
     * anche il registro delle catene aveva ridotto il margine del tetto a **tre
     * byte** — cioè alla prima riga scritta da chiunque, sfondato. Questo file
     * è già un chunk dinamico: qui non costa niente.
     */
    chainFor(sessionId: string | null): Promise<TalosToolChainState>
    setChain(sessionId: string | null, next: TalosToolChainState): void
}

/**
 * Le due ricerche che mandano davvero qualcuno a leggere il web: senza motore
 * configurato non hanno modo di riuscire, quindi non si offrono. Le altre
 * `research_*` lavorano sui rapporti già sul dispositivo e restano.
 */
const AVVIANO_UNA_RICERCA: ReadonlySet<string> = new Set(['research_start', 'research_resume'])

/** Quelli che servono solo dove la persona guarda: le visuali nella chat e le azioni dell'app. */
function attrezziDelloSchermo(artifact: TalosArtifactToolSources | null, azioni: TalosToolsetDeps['azioniTalos']) {
    return [
        ...(artifact ? createTalosVisualArtifactTools(artifact) : []),
        ...(azioni ? createTalosAzioniDellaChat(azioni) : []),
    ]
}

/**
 * 31/12/2026: come la risposta (`chatController`): chi guarda QUESTA chat legge il motivo nella riga dei passi, e l'avviso non gli
 * copre la risposta; altrove l'avviso resta.
 */
const superficieDellaChat = (sessionId: string | null | undefined): { surface?: string } => (sessionId ? { surface: `chat:${sessionId}` } : {})

export async function createTalosToolset(deps: TalosToolsetDeps): Promise<TalosToolset> {
    const now = deps.now ?? (() => new Date().toISOString())
    const libraryAccess = (): 'allow' | 'ask' | 'deny' => {
        try {
            if (deps.libraryAccess) return deps.libraryAccess()
            if (!deps.libraryEnabled) return 'allow'
            // Il booleano vecchio: spento vuol dire «non attaccarmela a ogni
            // messaggio», non «mai guardarla». Quindi `ask`, e il cartellino
            // chiede la prima volta.
            return deps.libraryEnabled() ? 'allow' : 'ask'
        } catch {
            // Una sorgente rotta non puo' allargare l'accesso al Vault.
            return 'deny'
        }
    }
    const libraryAllowed = (): boolean => libraryAccess() !== 'deny'
    /**
     * Non piu' un rifiuto: un tool offerto che fallisce sempre e' peggio di uno
     * assente, perche' il modello lo promette e poi non lo mantiene. Il
     * permesso `read` decide PRIMA, e su «nega» il tool non viene offerto.
     *
     * Resta come funzione perche' `library_context_enabled` continua a
     * governare l'iniezione ambientale, che e' un'altra cosa e ha ragione di
     * avere il suo interruttore.
     */
    const requireLibraryEnabled = (): void => {
        // Solo `deny` rifiuta: `ask` e' governato dal cartellino di consenso,
        // che chiede PRIMA di eseguire invece di fallire dopo.
        if (!libraryAllowed()) throw new Error('TALOS_LIBRARY_DISABLED')
    }
    /**
     * I tool della Libreria NON sono un caso speciale, e trattarli come tale
     * era il difetto.
     *
     * Owner 2026-08-03, con uno screenshot: «che cosa ho nella libreria» →
     * «non ho uno strumento per elencare il contenuto della tua Libreria,
     * posso solo CREARE documenti al suo interno». Misurato sul corpo davvero
     * inviato: partivano tredici tool e nessuno della Libreria — su DeepSeek
     * come su OpenAI, quindi non era del provider.
     *
     * Qui c'era un filtro che toglieva ogni `library_*` quando
     * `library_context_enabled` era falso. Ma quell'interruttore vuol dire
     * «attacca la mia Libreria a OGNI messaggio»: ambientale, costosa, spenta
     * di serie per scelta. Legarci anche i tool significava che chi non vuole
     * l'iniezione automatica perde pure il modo di CHIEDERE — e restava un
     * modello capace di creare un documento nella Libreria e incapace di dire
     * cosa contiene.
     *
     * La protezione non sparisce: cambia di posto, e va dove l'owner ha chiesto
     * che stesse — la stessa grammatica di ogni altra autorizzazione. I tool
     * della Libreria sono tool di `read`, quindi `tools.read` li governa gia'
     * con i suoi tre stati: **consenti** (leggono), **chiedi** (predefinito: il
     * cartellino compare alla prima chiamata, e «consenti sempre» scrive
     * l'autorizzazione per QUEL tool), **nega** (non vengono nemmeno offerti,
     * quindi il modello non promette una ricerca che non fara').
     *
     * Non serviva una quarta impostazione: bastava smettere di trattarli
     * diversamente da tutti gli altri.
     */
    const isEnabled = (
        name: string,
        enabledTools: Readonly<TalosAgentToolEnabled>,
    ): boolean =>
        // ⛔⛔ Owner 2026-08-27, Fase 8 — trovato ATTIVANDO i tool forgiati,
        // non ipotizzato: `isTalosAgentToolEnabled` nega SEMPRE un nome che
        // non è nell'elenco statico `TALOS_AGENT_TOOL_IDS` ("Unknown tool
        // IDs are denied", il commento è già nel file che lo dichiara). Un
        // nome forgiato (`dynamic:<id>`) non può MAI comparire in quella
        // lista — è generato a runtime dall'id del manifest, non dichiarato
        // a compile-time. Senza questo controllo, `describe()` avrebbe
        // sempre mostrato `allowed:false` e `offer()` non l'avrebbe MAI
        // offerto al modello, nonostante la persona l'avesse abilitato
        // dalla stazione Tool Forge — un interruttore che non spegne
        // niente perché non c'era mai stato niente da spegnere.
        //
        // L'interruttore VERO per un tool forgiato è già altrove:
        // `createInstalledDynamicTools()` scarta ogni record con
        // `enabled: false` PRIMA che il tool arrivi qui (vedi
        // `talosIntegration.ts`) — se il nome è comparso in `tutti`/`offer()`,
        // è perché il registro l'ha già giudicato acceso. Ripetere quel
        // giudizio contro un catalogo statico che non lo conosce non
        // aggiungerebbe sicurezza: lo negherebbe sempre, in silenzio.
        dynamicToolIdFromName(name) !== null
            ? true
            : isTalosAgentToolEnabled(name, enabledTools)
                && (
                    name === 'library_context_policy_update'
                    || !name.startsWith('library_')
                    // Su `deny` spariscono; su `ask` restano, ed e' il cartellino a
                    // decidere. Prima sparivano anche su `ask`, ed era il difetto.
                    || libraryAllowed()
                )

    /*
     * ⛔⛔⛔ IL CANCELLO DELLA LIBRARY (quinta revisione privacy 0.1.54, owner 11/12 «Chiede con un tocco»).
     *
     * Ogni attrezzo che usa una voce della Library la prende da qui: elenco, lettura, origine, rinomina, cancellazione,
     * esportazione, invio, immagine da modificare, sfondo. Le letture del deposito sono FONTI del cancello e nient'altro; la
     * prova-guardia (`cancelloLibreriaGuardia.test.ts`) le conta. Explicit Library tools search what the Library surface
     * promises — available uploaded AND generated files the user still shares with chat — and only those this chat may see.
     */
    const fontiDelCancello: TalosFontiCancelloLibreria<TalosLocalVaultFileSummary> = {
        voci: () => deps.repository.listVaultFileSummaries(), // cancello-libreria: fonte
        ...(deps.libraryScope ? { ambito: () => deps.libraryScope!() } : {}),
        accesso: libraryAccess,
    }
    const cancello = creaCancelloLibreria(fontiDelCancello)
    const consentitoDa = (contesto?: { altraChatConsentita?: string }) => contesto?.altraChatConsentita
    /** La voce per un uso, o il rifiuto. Library negata lancia, come ha sempre fatto ogni attrezzo della Library. */
    async function voce(riferimento: string, richiesta: Parameters<typeof cancello.risolvi>[1]) {
        const esito = await cancello.risolvi(riferimento, richiesta)
        if (!esito.ok && esito.motivo === 'libreria_negata') throw new Error('TALOS_LIBRARY_DISABLED')
        return esito.ok ? esito.voce : null
    }
    const origineDi = (file: { metadata: Record<string, unknown> }) =>
        (file.metadata as { origin_session_id?: string | null }).origin_session_id ?? null

    async function libraryEntries(): Promise<{ dentro: TalosLibraryListEntry[]; fuori: TalosLibraryListEntry[] }> {
        const { dentro, altreChat } = await cancello.elenca({ uso: 'trova' })
        const titles = deps.sessionTitles ? await deps.sessionTitles() : new Map<string, string>()
        requireLibraryEnabled()
        const riga = (file: TalosLocalVaultFileSummary) => {
            const originSessionId = origineDi(file)
            return {
                id: file.id,
                displayName: file.display_name,
                mediaType: file.media_type,
                fileType: talosLibraryFileType(file),
                origin: parseVaultOrigin(file.metadata),
                originSessionId,
                originSessionTitle: originSessionId ? (titles.get(originSessionId) ?? null) : null,
                createdAt: file.created_at,
                updatedAt: file.updated_at,
            } satisfies TalosLibraryListEntry
        }
        return { dentro: dentro.map(riga), fuori: altreChat.map(riga) }
    }

    async function libraryDocs(): Promise<{ dentro: LibraryDoc[]; fuori: LibraryDoc[] }> {
        // Explicit content search is the one operation allowed to transfer the
        // complete extracted corpus. Browse and ambient context stay on
        // summaries; otherwise every ordinary send would pay this bridge cost.
        const { dentro, altreChat } = await cancello.elenca(
            { uso: 'trova' },
            () => deps.repository.listVaultFiles(), // cancello-libreria: fonte
        )
        const titles = deps.sessionTitles ? await deps.sessionTitles() : new Map<string, string>()
        requireLibraryEnabled()
        const doc = (file: TalosLocalVaultFile) => {
            const originSessionId = origineDi(file)
            return {
                id: file.id,
                displayName: file.display_name,
                origin: parseVaultOrigin(file.metadata),
                originSessionId,
                originSessionTitle: originSessionId ? (titles.get(originSessionId) ?? null) : null,
                createdAt: file.created_at,
                text: file.extracted_text ?? '',
            } satisfies LibraryDoc
        }
        return { dentro: dentro.map(doc), fuori: altreChat.map(doc) }
    }

    /** Metadata-only candidates: this chat's files, plus the one the person said yes to for THIS call. */
    async function libraryExportCandidates(contesto?: { altraChatConsentita?: string }): Promise<TalosLibraryExportCandidate[]> {
        const { dentro } = await cancello.elenca({ uso: 'esporta', consentito: consentitoDa(contesto) })
        return dentro.map((file) => ({
            id: file.id,
            displayName: file.display_name,
            mediaType: file.media_type,
        }))
    }

    /**
     * I file che si possono CONSEGNARE a un'altra app: quelli di questa chat, più quello col sì della persona.
     *
     * ⛔ Non riusa `libraryEntries`: serve `private_uri`, l'unica cosa che il ponte nativo può trasformare in un `content://`.
     *
     * ⛔⛔ E NON ingoia l'errore. MISURATO sul Pad il 2026-08-17: un `catch { return [] }` faceva dire «il file non è presente
     * nella mia Library» senza averla guardata. ⇒ L'errore SALE, e `invia_file` dice «non sono riuscito a leggere la Libreria».
     */
    async function fileDaMandare(contesto?: { altraChatConsentita?: string }) {
        const { dentro } = await cancello.elenca({ uso: 'invia', consentito: consentitoDa(contesto) })
        return dentro.map((file) => ({
            id: file.id,
            nome: file.display_name,
            tipo: file.media_type,
            percorso: file.private_uri,
        }))
    }

    /**
     * ⛔ Le immagini della Library per modificarle o farne lo sfondo. Prima le cercava il controller su TUTTA la Library
     * (`attachments.vaultFiles`): un'immagine di un'altra chat, anche «non usare» o con la Library negata, partiva verso il
     * fornitore (quinta revisione, A1). Ora passa dal cancello, e i nomi negli errori sono solo quelli di questa chat (M1).
     */
    function immaginiDelCancello(uso: 'immagine' | 'sfondo') {
        return {
            async findImage(reference: string, contesto?: { altraChatConsentita?: string }) {
                const trovata = await voce(reference, {
                    uso, confronto: 'nome', soloImmagini: true, consentito: consentitoDa(contesto),
                }).catch(() => null)
                // cancello-libreria: fonte
                if (!trovata || !deps.readVaultFileBytes) return null
                const raw = await deps.readVaultFileBytes(trovata.id).catch(() => null) // cancello-libreria: fonte
                // Negata mentre si leggeva: i byte non escono.
                if (!raw || cancello.accessoNegato()) return null
                return { id: trovata.id, base64: talosBytesToBase64(raw.bytes), mediaType: trovata.media_type, name: trovata.display_name }
            },
            async availableImages(contesto?: { altraChatConsentita?: string }): Promise<readonly string[]> {
                const elenco = await cancello.elenca({ uso, soloImmagini: true, consentito: consentitoDa(contesto) })
                    .catch(() => ({ dentro: [] as TalosLocalVaultFileSummary[] }))
                return elenco.dentro.map((file) => file.display_name)
            },
        }
    }

    /** Rinominare e cancellare: prima il cancello, poi il deposito. */
    function scritturaDelCancello(
        store: TalosLibraryWriteStore,
    ): import('@/lib/tools/libraryWriteTools').TalosLibraryWriteSources {
        const decidi = async (fileId: string, uso: 'rinomina' | 'cancella', contesto?: { altraChatConsentita?: string }) =>
            voce(fileId, { uso, consentito: consentitoDa(contesto) })
        return {
            async describe(fileId, contesto) {
                const trovata = await decidi(fileId, 'rinomina', contesto)
                return trovata ? { id: trovata.id, name: trovata.display_name } : null
            },
            async rename(fileId, displayName, contesto) {
                if (!(await decidi(fileId, 'rinomina', contesto))) throw new Error('TALOS_LIBRARY_FILE_OUT_OF_SCOPE')
                return store.rename(fileId, displayName)
            },
            async remove(fileId, contesto) {
                if (!(await decidi(fileId, 'cancella', contesto))) throw new Error('TALOS_LIBRARY_FILE_OUT_OF_SCOPE')
                return store.remove(fileId)
            },
        }
    }

    /** Ogni attrezzo dell'elenco dei consumatori riceve il gancio della scheda dal cancello, qualunque cosa avesse prima. */
    function conIlCancello(tools: readonly TalosToolDefinition<never>[]): TalosToolDefinition<never>[] {
        return tools.map((tool) => {
            /*
             * ⛔ Sesta revisione privacy 0.1.54 (P1): la policy della Library accetta dal modello solo i file di questa chat. Il
             * cancello decide PRIMA di chiedere (premessa), la scheda nomina i file, e lo stesso controllo si ripete DENTRO la
             * scrittura (G3: la Library può essere negata, o il file segnato «non usare», mentre la scheda è aperta).
             */
            const soloQui = cancello.soloQuestaChatPer(tool.name)
            if (soloQui) {
                return {
                    ...tool,
                    premesse: soloQui.premessa as never,
                    premiseUnknownPolicy: 'reject',
                    perLaScheda: async (input: never) => {
                        const nomi = await soloQui.nomi(input)
                        return nomi.length ? { file_names: nomi } : null
                    },
                    async run(input: never, contesto) {
                        const ora = await soloQui.premessa(input)
                            .catch(() => ({ stato: 'ignoto', perche: 'the Library of this chat could not be checked' }) as const)
                        if (ora.stato !== 'presente') {
                            return { ok: false, code: 'TALOS_LIBRARY_FILE_OUT_OF_SCOPE', content: `Not run: ${ora.perche}. Nothing was changed.` }
                        }
                        return tool.run(input, contesto)
                    },
                }
            }
            const gancio = cancello.gancioPer(tool.name)
            return gancio ? { ...tool, altraChat: gancio as never } : tool
        })
    }

    /**
     * ⭐⭐ Il file che sta sul TELEFONO, scelto dalla persona nel selettore di
     * sistema — owner 2026-08-13.
     *
     * ⛔ Import PIGRO del selettore: è lo stesso modulo che gli allegati usano,
     * e caricarlo all'avvio lo farebbe pagare a chi apre l'app senza mandare
     * niente. Qui siamo già dentro una chiamata di tool.
     *
     * ⛔ E rende `null` per DUE casi diversi che qui coincidono: la persona ha
     * annullato, oppure il file scelto non ha un `content://` da rigirare. Il
     * secondo non dovrebbe accadere col selettore di sistema; se accadesse,
     * mandare un `file://` farebbe esplodere l'app di destinazione con un
     * difetto che sembra suo ed è nostro.
     */
    async function fileDalTelefono() {
        const { createNativeFilePicker } = await import('@/services/nativeFilePicker')
        const scelti = await createNativeFilePicker().pickFiles()
        const primo = scelti[0]
        if (!primo || primo.source.kind !== 'native-uri') return null
        if (!primo.source.uri.startsWith('content://')) return null
        return {
            nome: primo.name,
            tipo: primo.declaredMediaType,
            uri: primo.source.uri,
        }
    }

    /** Q7 (quarta revisione): testo di un'altra chat consegnato al modello ⇒ il passo «Ho cercato nella Library» sulla risposta. */
    function segnaLetti(docs: readonly Pick<LibraryDoc, 'id' | 'originSessionId'>[]): void {
        if (!deps.libraryScope || !deps.onAltraChatLetta) return
        let sessionId: string | null
        try { sessionId = deps.libraryScope().sessionId } catch { return }
        for (const doc of docs) if (!sessionId || doc.originSessionId !== sessionId) deps.onAltraChatLetta(doc.id)
    }

    const sources: TalosToolSources = {
        segnaLetti,
        listLibraryEntries: async () => (await libraryEntries()).dentro,
        listLibraryDocs: async () => (await libraryDocs()).dentro,
        // Senza un ambito non ci sono «altre chat»: tutto è dentro, e la Library si legge una volta sola
        ...(deps.libraryScope ? {
            listOtherChatLibraryEntries: async () => (await libraryEntries()).fuori,
        } : {}),
        async readLibraryDoc(id, opzioni) {
            // ⛔ B1 e quinta revisione: dal cancello. Un documento di un'altra chat senza il sì per QUESTO file non si legge.
            const summary = await voce(id, { uso: 'leggi', consentito: opzioni?.altraChatConsentita })
            if (!summary) return null
            if (summary.media_type.startsWith('image/') && deps.readVaultFileBytes && await deps.immaginiFerme?.('modello', [summary.id])) return { name: summary.display_name, text: '', fermata: true } // cancello-libreria: fuori (guarda solo se la lettura esiste, non legge)
            const originSessionId = origineDi(summary)
            // Q7: il contenuto di un'altra chat (scelto o col sì) entra ⇒ la risposta dice «Ho cercato nella Library»
            segnaLetti([{ id: summary.id, originSessionId }])
            // A8 — l'origine viaggia col documento: e' l'unica cosa che distingue un file tuo da uno preso dalla rete.
            const origine = parseTalosFileProvenance(
                (summary.metadata as { provenance?: unknown } | undefined)?.provenance,
            )?.origin

            // An image has no extracted text, and returning null for it is what
            // made the Library able to FIND a photo and not look at it.
            // cancello-libreria: fonte
            if (summary.media_type.startsWith('image/') && deps.readVaultFileBytes) {
                const file = await deps.readVaultFileBytes(id) // cancello-libreria: fonte
                requireLibraryEnabled()
                if (file) {
                    return {
                        name: summary.display_name,
                        text: '',
                        origin: origine ?? null,
                        image: { base64: talosBytesToBase64(file.bytes), mediaType: file.mediaType },
                    }
                }
            }

            const text = await deps.readVaultFileText(id) // cancello-libreria: fonte
            requireLibraryEnabled()
            return text === null ? null : { name: summary.display_name, text, origin: origine ?? null }
        },
        /**
         * The second door of famiglia B, over the same Library the other tools
         * see, through the same gate. The prompt reference is deliberately
         * dropped on the way out: every field handed over is a field that can be
         * repeated somewhere else.
         */
        async readFileOrigin(id, opzioni) {
            // ⛔ Quarta e quinta revisione: il nome e la chat di un file di un'altra chat restano sul telefono senza il sì
            const summary = await voce(id, { uso: 'origine', consentito: opzioni?.altraChatConsentita })
            if (!summary) return null
            const metadata = summary.metadata as {
                provenance?: unknown
                origin_session_id?: string | null
            }
            const record = parseTalosFileProvenance(metadata.provenance)
            const sessionId = record?.originSessionId ?? metadata.origin_session_id ?? null
            const titles = deps.sessionTitles ? await deps.sessionTitles() : new Map<string, string>()
            requireLibraryEnabled()
            return {
                name: summary.display_name,
                origin: record?.origin ?? 'unknown',
                model: record?.model ?? null,
                provider: record?.provider ?? null,
                createdAt: record?.createdAt ?? null,
                originSessionTitle: sessionId ? titles.get(sessionId) ?? null : null,
                sourceUrl: record?.sourceUrl ?? null,
            }
        },
        async listNotes() {
            return (await deps.repository.listNotes()).map((note) => ({
                id: note.id,
                title: note.title,
                content: note.content,
                updated_at: note.updated_at,
                // A8 — la provenienza registrata quando la nota e' nata.
                contentOrigin: note.content_origin,
            }))
        },
        async listTasks() {
            return (await deps.repository.listTasks()).map((task) => ({
                id: task.id,
                title: task.title,
                status: task.status,
                priority: task.priority,
                description: task.description,
                contentOrigin: task.content_origin,
            }))
        },
        async listMemories() {
            return (await deps.repository.listMemories())
                .filter((memory) => memory.status === 'active')
                .slice()
                .sort((left, right) => right.updated_at.localeCompare(left.updated_at))
                .map((memory) => ({
                    id: memory.id,
                    title: memory.title,
                    content: memory.content,
                    kind: memory.kind,
                    updated_at: memory.updated_at,
                    contentOrigin: memory.content_origin,
                }))
        },
        now,
    }

    /*
     * ⭐⭐⭐ IL CALENDARIO, senza condizioni — 2026-08-14.
     *
     * Come i modelli locali qui sotto: non c'è niente da cablare, perché la
     * porta è il PROVIDER del telefono e il permesso è la sua serratura. Se la
     * persona non l'ha dato, il tool lo dice — e dirlo è precisamente ciò che
     * mancava il giorno in cui TALOS rispondeva «non hai impegni» avendo
     * guardato le proprie note.
     */
    const calendarTools = createTalosCalendarTools(
        async (da, a, conFestivita) => {
            const { talosLeggiCalendario } = await import('@/lib/device/calendario')
            return talosLeggiCalendario(da, a, conFestivita)
        },
        async (input) => {
            const { talosScriviInCalendario } = await import('@/lib/device/calendario')
            return talosScriviInCalendario(input)
        },
        async (input) => {
            const { talosModificaInCalendario } = await import('@/lib/device/calendario')
            return talosModificaInCalendario(input)
        },
    )

    const all = conIlCancello(createTalosReadTools(sources))
    // cancello-libreria: fonte (alias passato solo a exportById, dopo il cancello)
    const readExportBytes = deps.readVaultFileBytes
    const saveExport = deps.saveVaultFileToDevice
    const libraryExports = readExportBytes && saveExport
        ? conIlCancello(createTalosLibraryExportTools({
            listCandidates: libraryExportCandidates,
            async exportById(fileId, contesto) {
                // TOCTOU boundary: the candidate can be deleted or withdrawn
                // while consent/picker UI is open. Re-check at the gate
                // immediately before touching decrypted bytes.
                const allowed = await voce(fileId, { uso: 'esporta', consentito: consentitoDa(contesto) })
                if (!allowed) return null
                const file = await readExportBytes(fileId) // cancello-libreria: fonte
                requireLibraryEnabled()
                if (!file) throw new Error('TALOS_FILE_EXPORT_SOURCE_MISSING')
                return saveExport({
                    displayName: allowed.display_name,
                    mediaType: file.mediaType,
                    bytes: file.bytes,
                })
            },
        }))
        : []
    const policyTools = deps.libraryContextPolicy
        ? conIlCancello(createTalosLibraryContextPolicyTools(deps.libraryContextPolicy, { now }))
        : []
    /**
     * The second door onto the on-device models.
     *
     * Unconditional, unlike its neighbours: nothing has to be wired in, because
     * it drives the SAME store the Model Lab section drives. That is what makes
     * a download started from chat appear in the section, in the progress bar
     * and in the notification — one of everything, and no seam to get wrong.
     */
    const modelTools = createTalosLocalModelTools()
    /**
     * ⛔⛔⛔ Owner 2026-08-27 — «un utente finale, che magari non ha idea di
     * cosa sia un JSON, come fa a creare un tool da solo?». Incondizionato
     * come `modelTools`: non c'è niente da collegare, il tool valida e
     * scrive nel registro del Forge da sé (`forgeCreateTool.ts`). Vedi il
     * commento in testa a quel file per il perché è sicuro per costruzione.
     */
    const forgeCreateTools = [createTalosForgeCreateTool()]
    /**
     * ⛔⛔⛔ Owner 2026-08-27, Fase 8 — l'INNESTO. Fino a qui
     * `createInstalledDynamicTools()` esisteva, era testato, e non era
     * chiamato da nessuno: un tool forgiato, abilitato dalla stazione,
     * restava invisibile al modello — esattamente il gap che la Fase 0
     * aveva lasciato aperto di proposito, in attesa che Fase 7 chiudesse
     * gli avversariali prima di accendere l'interruttore.
     *
     * `model: null`: nessun binding verso un runtime di modello reale è
     * collegato qui ancora — i tool forgiati con un nodo `llm` esistono e
     * sono testati (Fase 5), ma finché non c'è un adattatore verso il
     * provider VERO di TALOS, un manifest che dichiara `llm` fallirebbe
     * con `FORGE_MODEL_UNAVAILABLE` invece di restare silenziosamente
     * rotto — fail-closed, non una promessa vuota. I tool a sola
     * capability (letture/scritture locali) funzionano comunque per
     * intero: sono quelli su cui la Fase 8 fa la prova vera sul
     * dispositivo.
     *
     * ⛔ Confine onesto, non nascosto: computato UNA volta qui, come
     * `modelTools`/`calendarTools` accanto — un tool abilitato a metà di
     * una conversazione compare alla prossima ricostruzione del toolset,
     * non al messaggio immediatamente successivo. Stessa cadenza di
     * aggiornamento che questi due vicini hanno sempre avuto.
     *
     * ⛔⛔⛔ Trovato ATTIVANDO per davvero, non nel codice a tavolino:
     * `createInstalledDynamicTools` legge dal registro SQLite
     * (`talosSqliteRuntime()`), che NON è sempre pronto — prima che il PIN
     * sblocchi il database, in un test che non registra un runtime, in
     * qualunque momento in cui il registro non è disponibile per un
     * motivo che il Forge non controlla. Senza il try/catch, un database
     * non pronto faceva fallire `createTalosToolset` INTERO — non solo i
     * tool forgiati, l'intera offerta di strumenti della chat, inclusi
     * tutti quelli che non hanno niente a che fare col Forge. Un difetto
     * additivo non può diventare un singolo punto di rottura per tutto il
     * resto: fallisce chiuso SOLO sulla sua parte, un array vuoto, mai
     * un'eccezione che si porta via il resto del toolset.
     */
    const dynamicTools = await createInstalledDynamicTools({ repository: deps.repository, model: null })
        .catch((error) => {
            console.error('[toolset] dynamic tools unavailable, continuing without them', error)
            return []
        })
    const tutti = [...all, ...libraryExports, ...policyTools, ...modelTools, ...calendarTools, ...forgeCreateTools, ...dynamicTools]
    return {
        tools: tutti,
        isEnabled,
        describe(name, permissions, enabledTools) {
            const tool = tutti.find((riga) => riga.name === name)
            if (!tool) return null
            const actions = talosToolRequiredActions(tool)
            /*
             * Il catalogo di sicurezza si legge QUI e non dall'esecutore: il
             * predefinito prudente vale anche per un tool che non l'ha
             * dichiarato, e un piano che mostrasse come innocuo un tool
             * sconosciuto sarebbe la bugia peggiore di questa schermata.
             *
             * ⛔ Owner 2026-08-27, Tool Forge: `tool.security` (solo sui tool
             * REGISTRATI A RUNTIME, vedi registry.ts) vince sul catalogo
             * statico quando presente — un tool forgiato ha un `name`
             * generato che non può mai essere una chiave nota a
             * compile-time di `TALOS_TOOL_SECURITY`, quindi cadeva SEMPRE
             * sul fallback (R3, irreversibile, trasmette) anche quando il
             * Forge aveva già calcolato un rischio vero e più basso dal
             * grafo delle capability raggiungibili. Un tool statico non
             * dichiara mai questo campo, quindi per lui il comportamento
             * resta identico a prima.
             */
            const security: TalosToolSecurity =
                tool.security
                ?? TALOS_TOOL_SECURITY[name as keyof typeof TALOS_TOOL_SECURITY]
                ?? TALOS_TOOL_SECURITY_FALLBACK
            /*
             * `allowed` guarda ENTRAMBE le porte, come fa l'esecutore:
             * l'interruttore del tool e i tre stati del permesso. Se ne
             * guardasse una sola, il piano mostrerebbe come approvabile un
             * passo che poi verrebbe rifiutato — cioè una promessa che il
             * codice non mantiene.
             */
            const allowed = isEnabled(name, enabledTools)
                && actions.every((action) => decideTalosToolPermission(action, permissions) !== 'deny')
            /*
             * Critico = si conferma uno per uno, e non entra nel piano.
             *
             * Due strade portano qui: il rischio effettivo più alto, e un tool
             * che chiede conferma SEMPRE per contratto. La seconda esiste
             * perché alcune cose sono gravi a prescindere dal numero.
             */
            /*
             * ⛔ IL SECONDO CANCELLO: qui il veto veniva chiamato con UN SOLO
             * argomento, quindi `sempreConsentibile` arrivava `undefined` e
             * l'eccezione dichiarata nel catalogo non contava niente. Una
             * firma con parametri facoltativi rende questo errore silenzioso:
             * il codice compila, e la regola si applica a metà.
             */
            const critical = tool.confirmation === 'always'
                || talosForbidsPersistentGrant(
                    security.risk,
                    actions,
                    security.sempreConsentibile,
                )
            /*
             * «Avrebbe chiesto?» si legge dalla STESSA funzione che decide
             * davvero, non da una regola parallela: se un giorno la grammatica
             * cambiasse, due letture diverse diventerebbero due comportamenti
             * diversi, e quello che nessuno guarda resterebbe indietro.
             */
            const asks = tool.confirmation === 'always'
                || actions.some((action) => decideTalosToolPermission(action, permissions) === 'ask')
            return { title: tool.title, security, actions, allowed, asks, critical }
        },
        offer(permissions, enabledTools) {
            // Evaluated per send, like the permissions: the toolset is memoised,
            // so a search source configured a minute ago must govern THIS
            // message rather than the next launch.
            const web = deps.web?.() ?? null
            const research = deps.research?.() ?? null
            // Su «nega» non viene nemmeno offerto: un tool che il modello
            // promette e poi non puo' eseguire e' peggio di uno assente.
            const memoryWrite = (deps.memoryWriteAccess?.() ?? 'ask') === 'deny'
                ? null
                : deps.memoryWrite?.() ?? null
            // Sotto lo stesso opt-out della lettura: `libraryAccess` su
            // «nega» toglie il gruppo intero, non solo meta'.
            const libraryWrite = (deps.libraryAccess?.() ?? 'ask') === 'deny'
                ? null
                : deps.libraryWrite?.() ?? null
            const notesWrite = deps.notesWrite?.() ?? null
            const tasksWrite = deps.tasksWrite?.() ?? null
            const documents = deps.documents?.() ?? null
            const disegno = deps.images?.() ?? null
            const images = disegno ? { ...disegno, ...immaginiDelCancello('immagine'), immaginiFerme: async (file?: readonly string[]) => await deps.immaginiFerme?.('disegno', file) ?? false } : null
            const artifact = deps.artifact?.() ?? null
            /*
             * Il valore iniettato vince; altrimenti si costruisce qui — vedi il
             * perché sotto, accanto ai tool privilegiati.
             *
             * ⛔ Decide la PRESENZA della funzione, non il valore che rende:
             * con `deps.privileged?.() ?? …` un test che passa `() => null` per
             * dire «qui non c'è telefono» si vedrebbe restituire la sorgente
             * vera dal ripiego, e proverebbe il contrario di ciò che chiede.
             */
            const privilegiate = deps.privileged
                ? deps.privileged()
                : createTalosPrivilegedSources()
            return conIlCancello([
                ...all,
                ...libraryExports,
                ...policyTools,
                ...modelTools,
                ...calendarTools,
                // ⛔ Fase 8: gli stessi tool forgiati già in `tutti` — mai
                // offerti al modello prima di questa riga, nonostante fossero
                // già in `tutti`. `describe()` legge da `tutti`, ma è
                // `offer()` a decidere gli SCHEMI che arrivano davvero
                // all'API (chatController.ts) — senza questa riga il tool
                // sarebbe comparso nel pannello permessi come «esiste» e non
                // sarebbe mai stato chiamabile.
                ...forgeCreateTools,
                ...dynamicTools,
                ...(web ? createTalosWebTools(web) : []),
                /*
                 * ⛔⛔ WEB-SENZA-MOTORE-01 — ciò che AVVIA una ricerca sparisce
                 * insieme al motore, esattamente come `web_search`.
                 *
                 * MISURATO sul Pad il 2026-08-19: senza motore configurato il
                 * ponte offriva 64 strumenti e `web_search` non c'era; appena
                 * l'owner ha messo Tavily sono diventati 67, con `web_search` e
                 * `web_read` in testa. Ma `research_start` era offerta in
                 * entrambi i casi — e l'owner ha visto la conseguenza: «chiedo
                 * una ricerca web e parte la Deep Research», che costa minuti e
                 * credito vero.
                 *
                 * Non era una confusione del modello: gli avevamo lasciato un
                 * solo strumento capace di cercare, e per giunta il più caro. E
                 * senza motore la ricerca approfondita non può nemmeno riuscire
                 * — il suo errore dedicato `TALOS_RESEARCH_NO_SEARCH_SOURCE`
                 * esiste apposta. Offrire una capacità che non può funzionare è
                 * la definizione di funzione finta.
                 *
                 * ⇒ Restano le operazioni LOCALI sui rapporti già fatti
                 * (elenco, lettura, rinomina, pausa, annulla, elimina): quelle
                 * funzionano lo stesso, e toglierle nasconderebbe ricerche che
                 * la persona ha davvero.
                 */
                ...(research
                    ? createTalosResearchTools(research).filter(
                        (tool) => web !== null || !AVVIANO_UNA_RICERCA.has(tool.name),
                    )
                    : []),
                ...(memoryWrite ? createTalosMemoryWriteTools(memoryWrite) : []),
                ...(deps.device?.() ? createTalosDeviceTools({ ...deps.device()!, ...immaginiDelCancello('sfondo') }) : []),
                /*
                 * ⛔ La sorgente PRIVILEGIATA si costruisce QUI, non nel
                 * controller della chat.
                 *
                 * MISURATO il 2026-08-10: `chatController` importava
                 * `createTalosPrivilegedSources` staticamente, e quel modulo è
                 * nel pezzo d'AVVIO — che ha meno di cento byte di margine
                 * (compito #51). Aggiungere una riga al ponte del telefono
                 * faceva diventare rossa la build, che è un accoppiamento
                 * assurdo: il codice che apre un'app non deve pesare sul primo
                 * disegno della chat.
                 *
                 * ⇒ `toolset.ts` è già un pezzo caricato a richiesta, e
                 * costruire la sorgente qui la porta con sé. La cucitura resta:
                 * chi passa `deps.privileged` (i test, o un domani un'altra
                 * piattaforma) vince sul valore predefinito.
                 */
                ...(privilegiate ? createTalosPrivilegedTools(privilegiate) : []),
                ...(deps.notifications?.() ? createTalosNotificationTools(deps.notifications()!) : []),
                // ⭐⭐ Il motore degli intent: 25 capacità in un tool solo.
                /*
                 * ⛔ Le fonti dei file viaggiano SEMPRE col ponte del telefono, e
                 * passano dal cancello: solo i file di questa chat, più quello
                 * col sì della persona per QUESTA chiamata.
                 */
                ...(deps.device?.() ? talosIntentiTools({
                    fileDellaLibreria: fileDaMandare,
                    fileDalTelefono,
                }) : []),
                ...(deps.schermo?.() ? createTalosSchermoTools(deps.schermo()!) : []),
                ...(deps.codice?.() ? talosCodiceTools(deps.codice()!) : []),
                ...(libraryWrite ? createTalosLibraryWriteTools(scritturaDelCancello(libraryWrite)) : []),
                ...(notesWrite ? createTalosNotesWriteTools(notesWrite) : []),
                ...(tasksWrite ? createTalosTasksWriteTools(tasksWrite) : []),
                ...(documents ? createTalosDocumentTools(documents) : []),
                ...(images ? createTalosImageTools(images) : []),
                ...attrezziDelloSchermo(artifact, deps.azioniTalos),
            ])
                .filter((tool) => isEnabled(tool.name, enabledTools))
                // SF-MAJOR: the gate refused at EXECUTION but the schemas were
                // advertised anyway, so "never" meant the model called a tool,
                // was refused, and tried again — up to five billed round trips
                // for one message that could never succeed. A tool the policy
                // always denies is not offered at all.
                .filter((tool) => talosToolRequiredActions(tool)
                    .every((action) => decideTalosToolPermission(action, permissions) !== 'deny'))
        },
        // Fail CLOSED: with no consent surface wired, an "ask" permission is a
        // refusal, never an implicit yes.
        requestConsent: deps.requestConsent ?? (async () => false),
        chainFor: (sessionId) => talosChainFor(sessionId, deps.repository),
        setChain(sessionId, next) {
            talosSetChain(sessionId, next)
        },
        async audit(row, sessionId) {
            /*
             * Il registro delle notifiche, dallo STESSO punto in cui si scrive
             * la riga di audit.
             *
             * Owner 2026-08-06: «ogni funzione, TOOL, download, installazione
             * deve avere notifica». Qui passa ogni esecuzione di ogni tool.
             *
             * Peso `log`: un tool andato a buon fine non interrompe nessuno.
             * Una conversazione ne esegue anche dieci, e dieci toast sarebbero
             * il muro che la ricerca dice di evitare — ma la TRACCIA c'è, ed è
             * il punto: chi apre il campanello vede cosa ha fatto TALOS al posto
             * suo. Un tool FALLITO invece si vede: è l'unico esito su cui
             * qualcuno potrebbe dover fare qualcosa.
             *
             * PRIMA del `return` su `sessionId` assente: un tool eseguito fuori
             * da una sessione è comunque un tool eseguito, e sparire perché non
             * c'è una riga di audit da scrivere sarebbe la stessa disattenzione
             * che ha lasciato metà delle azioni senza avviso.
             *
             * Agganciato QUI e non nell'esecutore: importare lo store da
             * `executor.ts` tira il grafo delle notifiche nel chunk d'avvio —
             * MISURATO, 656.667 byte contro 600.000. Questo file è già un chunk
             * dinamico, quindi non costa niente.
             */
            void (async () => {
                try {
                    const [{ talosNotify }, { talosT }, { talosAvvisoDiTool }] = await Promise.all([
                        import('@/stores/notificationCentre'),
                        import('@/i18n'),
                        import('@/lib/tools/avvisoDiTool'),
                    ])
                    talosNotify({
                        // Per TOOL e non per esecuzione: dieci letture della
                        // Libreria restano una riga che dice «dieci volte».
                        key: `tool:${row.tool}`,
                        channel: 'jobs',
                        weight: row.status === 'failed' ? 'notable' : 'log', ...superficieDellaChat(sessionId),
                        /*
                         * ⛔ NON `row.tool` e NON `row.error`.
                         *
                         * Owner 2026-08-10, screenshot dal telefono: il toast
                         * diceva «Say so and offer to open the system page. Do
                         * not retry.» — una riga scritta per il MODELLO, in
                         * inglese, sullo schermo di chi possiede il telefono.
                         * Il motivo per esteso, e la regola, stanno in
                         * `avvisoDiTool.ts`.
                         */
                        ...talosAvvisoDiTool(row, talosT),
                        at: Date.now(),
                    })
                } catch {
                    // Notificare non puo' rompere un tool che ha gia' risposto.
                }
            })()
            if (!sessionId) return
            await salvaEsito(deps.repository, {
                id: newTalosMobileId(),
                session_id: sessionId,
                message_id: null,
                operation: `tool.${row.tool}`,
                status: row.status === 'succeeded' ? 'succeeded' : 'failed',
                payload: {
                    action: row.action,
                    required_actions: [...row.requiredActions],
                    input: row.input,
                    outcome: row.status,
                },
                evidence: {
                    contract: 'talos.mobile.tool.activity.v1',
                    ...(row.evidence ?? {}),
                    ...(row.error ? { error: row.error } : {}),
                    // ⛔ Per ultima: nessuna prova di uno strumento può coprirla.
                    ...etichettaDellaCatena(row.chain),
                },
                created_at: now(),
            })
        },
    }
}
