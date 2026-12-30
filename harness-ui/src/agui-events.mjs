/**
 * agui-events.mjs — traduttori PURI da forme interne di talosHarness.mjs
 * allo schema pubblico AG-UI (Agent User Interaction Protocol).
 *
 * ⛔ Zero dipendenze da talosLavora: ogni funzione qui prende dati già
 * pronti (la risposta OpenAI-shaped, un id, un esito) e restituisce
 * SOLO oggetti piatti — nessuna chiamata di rete, nessun I/O, nessuno
 * stato. Per questo si prova con un evento finto per riga, senza mai
 * far girare un vero talosLavora (vedi il piano, §1.6, punto 1).
 *
 * Schema verificato il 24/8 su docs.ag-ui.com/concepts/events — nomi di
 * campo esatti, non inventati. Vedi il piano (elegant-spinning-dongarra.md),
 * §1.2, per la tabella completa evento-per-evento con la fonte, e §0.1
 * per il perché SSE (non WebSocket) è il trasporto scelto: la ricerca
 * del 24/8 conferma che la maggioranza delle implementazioni AG-UI usa
 * SSE per il canale server→client, e l'unico segnale client→server che
 * questa fase richiede ("stop") è raro e non a bassa latenza, quindi
 * viaggia come POST separato invece di aprire un canale bidirezionale.
 */

import { ContextEventV1 } from '../../context-engine/src/contracts.mjs';
import { chiamataPerChiGuarda } from './kernel/ponte-attrezzi.mjs';
import { ricercaPerLaFinestra } from './kernel/accesso-pieno-senza-carta.mjs';

/** AG-UI CUSTOM ufficiale; l'identita persistita resta nel payload TALOS v1. */
export function contextEngineEvent(input) {
    const value = ContextEventV1.parse(structuredClone(input));
    return { type: 'CUSTOM', name: 'talos.context', timestamp: Date.parse(value.createdAt), value };
}

export function runStarted({ threadId, runId, input, contesto }) {
    const evento = { type: 'RunStarted', threadId, runId }
    if (input !== undefined) evento.input = input
    /*
     * ⭐ `contesto` — {progetto, cartella, branch} da workspace-context.mjs —
     * non fa parte dello schema pubblico AG-UI (che non prevede un campo per
     * "dove sta girando", solo "cosa sta facendo"): è un'estensione
     * dichiarata, nello spirito di "loose event format matching" che AG-UI
     * stesso permette (ricerca del piano, §0.1). Solo se presente: il primo
     * chiamante di questa funzione (i test) non deve saperne niente.
     */
    if (contesto !== undefined) evento.contesto = contesto
    return evento
}

export function runFinished({ threadId, runId, outcome, result }) {
    const evento = { type: 'RunFinished', threadId, runId }
    if (outcome !== undefined) evento.outcome = outcome
    if (result !== undefined) evento.result = result
    return evento
}

export function runError({ message, code, classe }) {
    const evento = { type: 'RunError', message }
    if (code !== undefined) evento.code = code
    // F3-41a (25/09/2026): la classe del guasto del fornitore, quando il kernel l'ha già decisa — estensione dichiarata come `contesto`.
    if (classe !== undefined) evento.classe = classe
    return evento
}

/**
 * Proposte di seguito (riga 238, 0.2.7; `seguiti.mjs`): CUSTOM `talos.seguiti`, effimero (stato, non storia: si cancella al primo
 * tasto), dopo il `RunFinished` di successo del giro `runId`. La stessa forma per la finestra, la CLI e il telefono: `voci` (al più 3,
 * già ripulite), `tab` (la voce 1, per il compositore vuoto), `pulsanti` (le voci ≤60 caratteri senza a capo), `forma` ('cache' o
 * 'corta'), `misura` (token di ingresso, di uscita, letti dalla cache, costo dichiarato). Come open-webui `chat:message:follow_ups`
 * (`utils/middleware.py:3561-3600`), con la misura in più.
 */
export function seguitiProposti({ threadId, runId, giro = null, voci, tab, pulsanti, forma, misura, at }) {
    return { type: 'CUSTOM', name: 'talos.seguiti', value: { schema: 'talos.seguiti.v1', threadId, runId: runId ?? null, giro, voci, tab, pulsanti, forma, misura, at } }
}

/**
 * Lifecycle AVM-owned del reindirizzamento di un giro attivo. AG-UI non
 * definisce ancora un contratto equivalente per il reindirizzamento di
 * un turno attivo: questi eventi restano quindi estensioni dichiarate, come ApprovalRequested e
 * QueuedMessageDelivered. `redirectId` correla richiesta ed esito senza
 * affidarsi alla posizione nel buffer; `testo` compare solo negli eventi
 * che rappresentano un input utente effettivo.
 */
export function runRedirectRequested({ redirectId, testo }) {
    return { type: 'RunRedirectRequested', redirectId, testo }
}

export function runRedirectApplied({ redirectId, testo, immagini = [], bolla = null }) {
    return { type: 'RunRedirectApplied', redirectId, testo, ...(immagini.length ? { immagini } : {}), ...(bolla ? { bolla } : {}) } // C09: la copia per lo schermo
}

export function runRedirectCancelled({ redirectId }) {
    return { type: 'RunRedirectCancelled', redirectId }
}

export function runRedirectFailed({ redirectId, message, code, reason, params }) {
    const evento = { type: 'RunRedirectFailed', redirectId, message }
    if (code !== undefined) evento.code = code
    // K2 (03/10/2026): il motivo e i valori, perché l'interfaccia dica `message` nella lingua scelta (errori.<code>.<reason>)
    if (reason !== undefined) evento.reason = reason
    if (params !== undefined) evento.params = params
    return evento
}

export function textMessageStart({ messageId, role = 'assistant' }) {
    return { type: 'TextMessageStart', messageId, role }
}

export function textMessageContent({ messageId, delta }) {
    return { type: 'TextMessageContent', messageId, delta }
}

export function textMessageEnd({ messageId }) {
    return { type: 'TextMessageEnd', messageId }
}

/**
 * ⭐⭐⭐ 27/8, piano sezione "RICOGNIZIONE COMPETITIVA" (R1) — verificato
 * su docs.ag-ui.com/concepts/events (WebFetch, non assunto): questi TRE
 * eventi esistono davvero nello schema pubblico, stesso schema
 * Start/Content/End di TextMessage*, `role:'reasoning'` fisso. La doc
 * segnala che i vecchi eventi `THINKING_*` sono deprecati a favore di
 * questi — REASONING_* è la forma corrente.
 */
export function reasoningMessageStart({ messageId }) {
    return { type: 'ReasoningMessageStart', messageId, role: 'reasoning' }
}

export function reasoningMessageContent({ messageId, delta }) {
    return { type: 'ReasoningMessageContent', messageId, delta }
}

export function reasoningMessageEnd({ messageId }) {
    return { type: 'ReasoningMessageEnd', messageId }
}

/**
 * ⛔⛔ OSS-1 (17/09/2026) — UNA DURATA MISURATA SULL'OSSERVATORE NON E' UNA DURATA.
 *
 * Nella scheda «Processi» ogni riga diceva «0 s» al REPLAY di una sessione, e il conto era
 * giusto: il client sottraeva due `ricevutoA`, cioe' due ore di ARRIVO dell'evento, e al replay
 * tutti gli eventi arrivano insieme. Il tempo va misurato dove succede — nel kernel, intorno
 * all'esecuzione — e viaggiare dentro l'evento.
 *
 * ⛔ `avviatoA` (epoch ms del SERVER) e `durataMs` (interi) sono campi ADDITIVI, fuori dallo
 *   schema pubblico AG-UI come gia' `contesto` su RunStarted e `prima`/`allegato` su StateDelta:
 *   la spec dichiara «loose event format matching», e un consumer che non li conosce li ignora.
 * ⛔⛔ E si OMETTONO quando non ci sono. Uno zero al posto di «non misurato» e' indistinguibile
 *   da «istantaneo» — cioe' esattamente il difetto che questa riga cura, riportato da un'altra
 *   porta. Stessa disciplina di `usage`/`totali` nel kernel: «mai un contatore che dice zero dove
 *   la verita' e' ignoto».
 */
function oraValida(valore) {
    return typeof valore === 'number' && Number.isFinite(valore)
}

/** ⛔ Una durata e' un intero di millisecondi >= 0: un decimale si arrotonda, tutto il resto sparisce. */
function durataValida(valore) {
    return typeof valore === 'number' && Number.isFinite(valore) && valore >= 0
}

export function toolCallStart({ toolCallId, toolCallName, parentMessageId, parentToolCallId, avviatoA, daTesto }) {
    const evento = { type: 'ToolCallStart', toolCallId, toolCallName }
    if (parentMessageId !== undefined) evento.parentMessageId = parentMessageId
    /* CodeMode: la chiamata fatta DENTRO uno script `run_script` porta l'id dello script; solo se c'è */
    if (typeof parentToolCallId === 'string' && parentToolCallId) evento.parentToolCallId = parentToolCallId
    if (oraValida(avviatoA)) evento.avviatoA = Math.round(avviatoA)
    /* R-34 parte 2 (30/10/2026): la chiamata l'ha scritta come TESTO un modello locale e l'ha promossa il nucleo, col sì della persona.
       Additivo, solo quando è vero; a schermo niente finché l'owner non vede il bozzetto (Desktop). */
    if (daTesto === true) evento.daTesto = true
    return evento
}

export function toolCallArgs({ toolCallId, delta }) {
    return { type: 'ToolCallArgs', toolCallId, delta }
}

/**
 * ⭐⭐⭐ D-10B — l'uscita di un comando MENTRE esce.
 *
 * ⛔ Non e' un `ToolCallResult` parziale: quello e' l'esito, arriva una volta sola e ha un
 *   `messageId` perche' entra nella conversazione come messaggio di ruolo `tool`. Questo invece e'
 *   avanzamento — si mostra e si dimentica, e il testo definitivo resta quello del risultato.
 *   Tenerli distinti e' la ragione per cui un consumer vecchio, che non conosce questo tipo, lo
 *   ignora e continua a vedere esattamente cio' che vedeva prima.
 * Ricerca 10/09/2026: AG-UI definisce «a vocabulary of typed events that agents emit to frontends»
 * e tiene separati i chunk di avanzamento dai messaggi finali; Vercel Academy, «Streaming and Tool
 * Rendering», per la stessa distinzione lato resa.
 */
/**
 * ⭐⭐⭐ D-10D — UN COMANDO SCRITTO DALLA PERSONA NON È UN GIRO DEL MODELLO.
 *
 * ⛔ Prima si travestiva da giro: `eseguiComandoDiretto` emetteva `RunStarted`/`RunFinished`, e
 *   `shell()` metteva `voce.conclusa = false` per la sua durata. Da lì **sette lettori del registro
 *   credevano a una bugia** — il watcher del workspace si spegneva a metà scrittura,
 *   `resume`/`fork`/`compatta` diventavano leciti su una sessione viva, `reindirizza` rifiutava, la
 *   barra dava la sessione per finita. E il prezzo più alto lo pagava chi scrive: col modello al
 *   lavoro il `!` veniva respinto («la sessione è ancora in corso»), perché due giri insieme non si
 *   possono raccontare con un vocabolario che ne conosce uno solo.
 *
 * ⇒ Due operazioni distinte sulla stessa sessione, ognuna col suo vocabolario. È la forma che usa
 *   AWS Bedrock AgentCore (docs.aws.amazon.com, «Execute shell commands in AgentCore Runtime
 *   sessions», letto il 10/09/2026): `InvokeAgentRuntime` per il ragionamento e
 *   `InvokeAgentRuntimeCommand` per la shell deterministica, con la garanzia dichiarata che
 *   «command execution doesn't block agent invocations, and you can invoke the agent and run
 *   commands concurrently on the same session».
 *
 * ⛔ `comandoId` e non `runId`: sono due spazi di nomi diversi, e confonderli riporterebbe il
 *   difetto da un'altra porta.
 */
export function comandoUtenteIniziato({ comandoId, comando }) {
    return { type: 'ComandoUtenteIniziato', comandoId, comando: String(comando ?? '') }
}

export function comandoUtenteFinito({ comandoId, codice, enforcement, errore }) {
    const evento = { type: 'ComandoUtenteFinito', comandoId }
    if (codice !== undefined) evento.codice = codice
    if (enforcement !== undefined) evento.enforcement = enforcement
    /* ⛔ Un comando che non è nemmeno partito lo DICE qui: senza, resterebbe indistinguibile da uno
       finito bene e muto — la stessa confusione che `codice: null` faceva in D-10G. */
    if (errore !== undefined) evento.errore = String(errore)
    return evento
}

export function toolCallOutput({ toolCallId, delta }) {
    return { type: 'ToolCallOutput', toolCallId, delta: String(delta ?? '') }
}

/**
 * ⭐ OSS-1 — `durataMs`: i millisecondi misurati nel kernel INTORNO all'esecuzione dell'attrezzo
 *   (`performance.now()`, un orologio monotono: non torna indietro se l'ora di sistema cambia a
 *   meta' comando). Assente per gli attrezzi che non misuriamo — vedi `oraValida`/`durataValida`.
 *
 * ⭐ OSS-2 — `comando` e `cwd`: `prova` non compariva fra i processi perche' i suoi
 *   `ToolCallArgs` sono `{}` — il comando eseguito non e' un argomento del modello, e' una
 *   impostazione della sessione (`comandoProva`). Senza questi due campi chi guarda gli eventi
 *   non poteva sapere CHE COSA e' stato eseguito ne' DOVE. Per `shell` `cwd` e' la cartella
 *   EFFETTIVA (quella che il comando ha visto davvero), non quella richiesta.
 */
const MOTIVI_DELL_USCITA_NON_SALVATA = new Set(['troppo-grande', 'chat-piena', 'scrittura'])
/** M8: solo la forma nota, mai altro testo del kernel nell'evento. */
export function uscitaSalvataValida(u) {
    if (!u || typeof u !== 'object') return null
    const caratteri = Number.isSafeInteger(u.caratteri) && u.caratteri >= 0 ? u.caratteri : null
    const righe = Number.isSafeInteger(u.righe) && u.righe >= 0 ? u.righe : null
    if (caratteri === null || righe === null) return null
    if (typeof u.motivo === 'string') return MOTIVI_DELL_USCITA_NON_SALVATA.has(u.motivo) ? { caratteri, righe, motivo: u.motivo } : null
    if (typeof u.percorso !== 'string' || !u.percorso || u.percorso.length > 4096) return null
    return { percorso: u.percorso, caratteri, righe }
}
export function toolCallResult({ messageId, toolCallId, content, role = 'tool', durataMs, comando, cwd, stdout, stderr, exitCode, isError, receipt, outcome, interrotta, suspicious, inSfondo, fileSfondo, fileSfondoMostrato, sfondoDa, duplicate, unasked, refusal, images, schedaChatgpt, parentToolCallId, uscitaSalvata }) {
    const evento = { type: 'ToolCallResult', messageId, toolCallId, content, role }
    if (typeof parentToolCallId === 'string' && parentToolCallId) evento.parentToolCallId = parentToolCallId // CodeMode: solo per le chiamate dentro uno script
    // Optional TALOS extension, using MCP's boolean semantics. Never infer it from content.
    if (typeof isError === 'boolean') evento.isError = isError
    if (durataValida(durataMs)) evento.durataMs = Math.round(durataMs)
    if (typeof comando === 'string' && comando !== '') evento.comando = comando
    if (typeof cwd === 'string' && cwd !== '') evento.cwd = cwd
    /*
     * ⛔⛔ BLOCCO 7 (B4) — I DUE FLUSSI, E LA DISCIPLINA È LA STESSA DEI TRE CAMPI SOPRA.
     *
     *   Deciso dall'owner («B4: separare») e confermato dopo la 5×5×5×5 del 20/09/2026: **campi
     *   strutturati per chi DISEGNA**, mentre il modello continua a leggere il `content` fuso di
     *   oggi. Le fonti: la specifica MCP (2026-07-28) mette stdout/stderr nel **trasporto**, non nel
     *   risultato dell'attrezzo, e dice che il client **non deve presumere che stderr sia un
     *   errore**; l'SDK Anthropic tiene `stdout`/`stderr`/`return_code` come campi distinti; e Hermes
     *   — letto nel suo codice — allega i separati **solo quando il backend li ha davvero mandati**,
     *   «otherwise the merged `detail` already covers it and **double-rendering would duplicate
     *   output**», e non dipinge stderr come errore perché «many CLIs use stderr for informational
     *   messages (npm progress, git hints)».
     *
     *   ⇒ `stdout`/`stderr` si allegano **solo se non vuoti**, e `exitCode` **solo se è un numero**.
     *     Con questa guardia chi non passa i campi (o li passa vuoti) ottiene l'oggetto **identico di
     *     prima, byte per byte**: le sessioni vecchie registrate fuse si leggono come oggi, e non
     *     c'è nessun secondo disegno da fare.
     *   ⛔ I nomi sono quelli del contratto pubblicato — `stdout`/`stderr`, come l'SDK e Hermes — e
     *     non quelli interni del kernel (`fuori`/`errori`): il kernel li tiene come vuole, l'evento
     *     parla la lingua di chi lo legge.
     */
    if (typeof stdout === 'string' && stdout !== '') evento.stdout = stdout
    if (typeof stderr === 'string' && stderr !== '') evento.stderr = stderr
    if (Number.isFinite(exitCode)) evento.exitCode = Math.round(exitCode)
    /* ⛔ BUG-14 (owner 05/10/2026, «come Claude Code, con l'output su file»): un comando messo in sfondo lo DICE
       l'evento, con DOVE guarda l'output (`fileSfondo`) e CHI lo ha sfondato (`sfondoDa`: 'persona' | 'tempo-scaduto' |
       'avvio'). La riga dei Processi legge questi campi (ispettore); il `content` resta quello del kernel, con la sua
       intestazione `IN BACKGROUND`. Solo se c'è: senza, l'evento resta identico a prima, byte per byte. */
    if (inSfondo === true) evento.inSfondo = true
    if (typeof fileSfondo === 'string' && fileSfondo !== '') evento.fileSfondo = fileSfondo
    /* Blocco 26 (condizione del Mobile): il nome da mostrare del registro, relativo alla cartella dati (`background/<id>.log`) — quello
       che vede il telefono; il percorso assoluto in `fileSfondo` resta per il PC (il ponte lo sostituisce, `remoto/operazioni.mjs`). */
    if (typeof fileSfondo === 'string' && fileSfondo !== '' && typeof fileSfondoMostrato === 'string' && fileSfondoMostrato !== '') evento.fileSfondoMostrato = fileSfondoMostrato
    if (typeof sfondoDa === 'string' && sfondoDa !== '') evento.sfondoDa = sfondoDa
    /* G02 (dalla lane CLI, a7dfe1193, M4-E): la ricevuta del kernel per QUESTO attrezzo, inoltrata senza interpretarla;
       solo un oggetto. Senza, l'evento resta identico a prima. */
    if (receipt && typeof receipt === 'object' && !Array.isArray(receipt)) evento.receipt = receipt
    /* G02 (dalla lane CLI, 6167226e9): un attrezzo annullato prima di partire lo DICE; solo il valore 'cancelled'. */
    if (outcome === 'cancelled') evento.outcome = outcome
    if (interrotta === true) evento.interrotta = true // una lettura partita e persa nella caduta: né riuscita né annullata (revisione del blocco 17, M5)
    /* 12/10/2026: una copia identica scartata — annullata prima di partire PERCHÉ era un doppione. Solo `true`, solo se c'è. */
    if (duplicate === true) evento.duplicate = true
    /* Decisione 116 C (Desktop 15:31, OK di Mobile, CLI e Performance): `chatgpt_account` `sign_in` ha messo DAVVERO la scheda «Accedi e
       riprendi» (lo dice la risposta «esegui» dell'ospite, mai il nome dell'attrezzo). Solo `true`, solo se c'è: senza, l'evento resta
       identico a prima, byte per byte. */
    if (schedaChatgpt === true) evento.schedaChatgpt = true
    /* F-027 (owner 02/10/2026): il risultato porta testo che sembra un'istruzione per un'IA — da dove e quali pattern, per il
       segno nella scheda. Solo se c'è: senza, l'evento resta identico a prima, byte per byte. */
    if (suspicious && typeof suspicious.source === 'string' && Array.isArray(suspicious.patterns) && suspicious.patterns.length > 0) {
        /* `place`: il tipo di posto e il nome (`{tipo, nome}` dal kernel); le parole nelle due lingue le mette l'interfaccia. */
        evento.suspicious = { source: suspicious.source, patterns: suspicious.patterns.map(String),
            ...(suspicious.place && typeof suspicious.place.tipo === 'string' ? { place: { tipo: suspicious.place.tipo, ...(typeof suspicious.place.nome === 'string' ? { nome: suspicious.place.nome } : {}) } } : {}) }
    }
    /* Full access (owner 17/10/2026, dopo la revisione I): un'automazione fatta SENZA carta, con ciò che la carta avrebbe segnalato
       (`oltre`: oggetti col `codice`; `minacce`: codici). Solo se c'è qualcosa: senza, l'evento resta identico a prima. */
    const oltre = Array.isArray(unasked?.oltre) ? unasked.oltre.filter((a) => a && typeof a.codice === 'string') : []
    const minacce = Array.isArray(unasked?.minacce) ? unasked.minacce.filter((m) => typeof m === 'string') : []
    const research = ricercaPerLaFinestra(unasked?.ricerca) // owner 20/12/2026: la ricerca partita senza carta in Accesso completo
    if (oltre.length || minacce.length || research) {
        evento.unasked = { oltre, minacce, ...(research ? { research } : {}), ...(typeof unasked.automazioneId === 'string' && unasked.automazioneId ? { automationId: unasked.automazioneId } : {}) }
    }
    /* R-03 (17/10/2026): un rifiuto della delega come dati — `code` stabile, `retryable` se c'è, `reason` (lo stesso motivo del testo).
       Solo se c'è un codice valido: senza, l'evento resta identico a prima. */
    if (refusal && typeof refusal.code === 'string' && /^[A-Z][A-Z0-9_]*$/u.test(refusal.code)) {
        evento.refusal = { code: refusal.code, ...(typeof refusal.retryable === 'boolean' ? { retryable: refusal.retryable } : {}), reason: typeof refusal.reason === 'string' ? refusal.reason : '' }
    }
    /* view_image (contratto 27/10/2026, punto 8): le immagini che il modello ha guardato, per la miniatura — solo un riferimento valido dello
       store delle immagini della chat (64 esadecimali, servito da `/api/v1/chat-images/<id>`), un formato immagine e misure intere; mai byte.
       Nessuna valida ⇒ niente campo, e l'evento resta identico a prima. */
    if (Array.isArray(images)) {
        const valide = images.filter((i) => i && typeof i.id === 'string' && /^[a-f0-9]{64}$/u.test(i.id)).slice(0, 4).map((i) => ({
            id: i.id,
            ...(typeof i.mimeType === 'string' && /^image\/[a-z0-9.+-]+$/u.test(i.mimeType) ? { mimeType: i.mimeType } : {}),
            ...(Number.isSafeInteger(i.width) && i.width > 0 ? { width: i.width } : {}),
            ...(Number.isSafeInteger(i.height) && i.height > 0 ? { height: i.height } : {}),
        }))
        if (valide.length) evento.images = valide
    }
    /* M8 (uscite lunghe su file, 13/12/2026): l'uscita intera salvata nella cartella della chat — percorso, caratteri e righe —
       per la riga «Output intero salvato · Apri» e per il campo v2 `savedOutput` della CLI. Senza un'uscita salvata l'evento
       resta identico a prima, byte per byte. Senza percorso (`motivo`: non salvata) passa solo il motivo. */
    const salvata = uscitaSalvataValida(uscitaSalvata)
    if (salvata) evento.uscitaSalvata = salvata
    return evento
}

export function stateDelta({ delta }) {
    return { type: 'StateDelta', delta }
}

/**
 * ⭐⭐⭐ 28/8 — `ArtifactCreated`. ⛔ NON è nello schema pubblico AG-UI
 * (verificato il 24/8 su docs.ag-ui.com/concepts/events per gli eventi
 * sopra: non esiste un evento per "un documento HTML autosufficiente da
 * mostrare"): stessa estensione dichiarata di `contesto` su RunStarted,
 * stesso spirito "loose event format matching".
 *
 * ⛔⛔ NIENTE `html` qui dentro — cambiato dopo la prima versione,
 * misurato dal vivo: `html` viaggiava nell'evento SSE e il frontend lo
 * passava a `iframe.srcdoc`, ma un `srcdoc` eredita la CSP della pagina
 * (vedi artifact-store.mjs) — lo script del modello non partiva mai.
 * La cura è servire l'HTML da una rotta HTTP vera
 * (`GET /api/v1/artifacts/:id`, la sua CSP dedicata), quindi qui basta
 * l'`id`. Il riferimento opzionale `voceLibreriaId` identifica invece la
 * copia durevole: il frontend richiede una nuova pagina autorizzata alla
 * sessione, anche al replay. Nessun URL di capability nel registro.
 */
export function artifactCreated({ messageId, id, titolo, voceLibreriaId, versione }) {
    // Optional durable reference; old consumers/events keep their exact shape.
    // Never persist the expiring page capability or HTML in the event journal.
    // 24/10/2026: `versione` — the Library version THIS turn produced; the card stays on it.
    return { type: 'ArtifactCreated', messageId, id, titolo,
        ...(typeof voceLibreriaId === 'string' ? { voceLibreriaId } : {}),
        ...(typeof voceLibreriaId === 'string' && Number.isInteger(versione) && versione >= 1 ? { versione } : {}) }
}

/**
 * ⭐⭐⭐ 28/8 — workspace-watcher.mjs: i file sono cambiati FUORI
 * dall'app (Explorer, un editor, git...), owner 27/8: "se muovo i
 * file il work tree non si aggiorna automaticamente". Fuori dallo
 * schema pubblico AG-UI (stessa estensione già dichiarata per
 * `ArtifactCreated`) — `percorsi` sono i percorsi RELATIVI coinvolti,
 * già debounced/deduplicati dal watcher; il frontend oggi li usa solo
 * per decidere SE invalidare (mai un diff fine, vedi app.js), ma sono
 * inoltrati comunque: costano poco e un consumo più preciso è lavoro
 * futuro, non una riscrittura del contratto.
 */
export function workspaceChanged({ percorsi }) {
    return { type: 'WorkspaceChanged', percorsi }
}

/**
 * ⭐⭐⭐ 28/8 — la pillola permessi, livello "On request": il kernel chiama
 * `chiediApprovazioneFn(azione)` PRIMA di scrivi/shell/document_create
 * (talosHarness.mjs, `verificaPermessoScrittura`) e resta in attesa —
 * questo evento è come quell'attesa diventa visibile a chi guarda la
 * sessione dal vivo. Fuori dallo schema pubblico AG-UI (stessa estensione
 * già dichiarata per ArtifactCreated/WorkspaceChanged): non esiste un
 * evento AG-UI per "il run è in pausa in attesa di un umano".
 *
 * `requestId` è come il frontend risponde (`POST .../approve`, vedi
 * http-app.mjs) — necessario perché una risposta in ritardo/duplicata non
 * deve mai risolvere la richiesta SUCCESSIVA per errore (session-registry.mjs
 * verifica che l'id combaci prima di risolvere la Promise in attesa).
 * `azione` è esattamente ciò che talosHarness.mjs passa al callback:
 * `{tipo, percorso?, comando?, formato?}` — abbastanza per mostrare
 * all'owner COSA sta per succedere prima che lui decida.
 */
export function approvalRequested({ requestId, azione, approvabileFuori = false, rimandabile = false }) {
    // FE-011: additivo, e «no» è assente, come nelle Notifiche. Il campo non approva niente: dice che il dato si legge tutto
    // Riga 316, F1b: `rimandabile` = un messaggio della persona non aspetta questa carta. Assente = la carta ferma ancora il giro
    return { type: 'ApprovalRequested', requestId, azione, ...(approvabileFuori === true ? { approvabileFuori: true } : {}), ...(rimandabile === true ? { rimandabile: true } : {}) }
}

/**
 * ⭐⭐⭐ FASE D (28/8) — coda messaggi, piano elegant-spinning-dongarra.md,
 * LEDGER-FASE-D-CODA.md. Il kernel chiama `codaMessaggiFn()` SOLO nel
 * punto in cui avrebbe altrimenti concluso il run (zero tool-call
 * nell'ultima risposta) — se torna un testo, quel testo diventa un
 * nuovo turno utente e il ciclo continua. Questo evento è il SOLO modo
 * onesto per il frontend di sapere ESATTAMENTE quando questo è successo:
 * un'euristica lato client (es. "un nuovo ToolCallStart dopo una
 * risposta di solo testo") è ambigua — la stessa sequenza succede anche
 * quando il modello risponde con testo+tool_calls nello stesso giro,
 * senza che la coda c'entri nulla. Fuori dallo schema pubblico AG-UI
 * (stessa estensione già dichiarata per ArtifactCreated/WorkspaceChanged/
 * ApprovalRequested). `timestamp` (riga 316): i millisecondi in cui il modello l'ha
 * letto; un giornale di prima non ce l'ha, e l'evento resta com'era.
 * `carteAperte` (riga 316, N1e): le carte `[{ requestId, tipo }]` ancora da rispondere mentre
 * il giro va avanti; assente se non ce n'è nessuna.
 */
export function queuedMessageDelivered({ testo, timestamp, carteAperte }) {
    return { type: 'QueuedMessageDelivered', testo, ...(Number.isFinite(timestamp) ? { timestamp } : {}), ...(carteAperte?.length ? { carteAperte } : {}) }
}

/**
 * ⭐⭐⭐ 28/8 — chiude la richiesta sopra: emesso SUBITO dopo che l'owner ha
 * risposto, così un secondo tab/client con la stessa sessione aperta
 * smette di mostrare il prompt invece di restare bloccato per sempre.
 */
/* F4-03 (01/10/2026): `ambito: 'cartella'` quando il sì vale per la cartella fino a fine sessione; `motivo: 'nessuna-interfaccia'`
   quando nessuno poteva rispondere e il registro ha chiuso da sé. Facoltativi: senza, l'evento è quello di prima, identico. */
/* C2 R6 (07/10/2026): `rispostoDa` quando la persona ha risposto dalla carta disegnata in un'ALTRA sessione della catena (il
   padre); facoltativo come gli altri. */
/* COD-205 (30/10/2026, richiesta della CLI): i valori di `motivo` sono una lista CHIUSA. Chi legge la mappa una volta sola; un valore
   fuori lista non esce (si perde il motivo, mai l'evento), e la prova `motivi-approvazione-chiusi` diventa rossa se il registro ne scrive
   uno nuovo senza aggiungerlo qui. */
/* Contratto «notifiche», bozza 3 (31/10/2026, richiesta della CLI): `regola`, `modalita` e `classificatore` per le decisioni prese dal
   motore della CLI senza la persona (una regola salvata, la modalità, il classificatore). Il server del PC oggi non li scrive: stanno qui
   perché la lista è una sola, e lo scrittore delle notifiche non fa nascere `azione-persona` da nessun motivo di questa lista. */
export const MOTIVI_APPROVAZIONE_RISOLTA = Object.freeze(['nessuna-interfaccia', 'modificata-dalla-persona', 'contratto-obiettivo',
    'confutatore-sola-lettura', 'fermato', 'regola', 'modalita', 'classificatore'])
/* Blocco 20 (01/11/2026, CLI): i motivi che dicono che un sì NON l'ha dato la persona. Solo sui sì: il testo di un no può contenere ciò che la persona ha scritto al modello */
export const MOTIVI_DEL_SI_SENZA_PERSONA = Object.freeze(['regola', 'modalita', 'classificatore'])
/* Riga 316, N1e-E5b: `tardiva` quando la persona risponde a una carta che non fermava più il giro */
export function approvalResolved({ requestId, approvato, ambito, motivo, rispostoDa, tardiva }) {
    return { type: 'ApprovalResolved', requestId, approvato, ...(ambito ? { ambito } : {}),
        ...(MOTIVI_APPROVAZIONE_RISOLTA.includes(motivo) ? { motivo } : {}),
        ...(typeof rispostoDa === 'string' && rispostoDa ? { rispostoDa } : {}), ...(tardiva === true ? { tardiva: true } : {}) }
}

/*
 * ⛔ 24/09/2026, decisione owner 10 — la RICEVUTA della domanda nasce alla richiesta: domanda (con `why` e la consigliata,
 *   dentro `questions`), QUANDO (`at`), QUALE chiamata (`toolCallId`), da quale modo e agente (`origine`), e se il registro
 *   ha salvato la storia per riprenderla dopo un riavvio (`ripristinabile`, decisione 29). La risoluzione porta esito,
 *   risposta, CHI (`da`: 'persona' | 'sistema'), QUANDO e perché (`motivo`) se non è una risposta.
 *   Campi facoltativi: un chiamante che non li conosce produce l'evento di prima, identico.
 */
export function userQuestionRequested({ requestId, questions, at, toolCallId, origine, ripristinabile }) {
    return {
        type: 'UserQuestionRequested', requestId, questions,
        ...(at ? { at } : {}), ...(toolCallId ? { toolCallId } : {}), ...(origine ? { origine } : {}),
        ...(typeof ripristinabile === 'boolean' ? { ripristinabile } : {}),
    }
}

/* 02/10/2026, tappa 3 della CLI: le domande saltate e le note della persona viaggiano nella ricevuta, separate dalle risposte. */
/*
 * ⛔ 02/10/2026 — ELICITATION MCP (mcp-elicitation-contract.mjs). Un server chiede alla persona un modulo o di aprire una
 * pagina; la richiesta e la sua chiusura sono eventi della sessione, come le domande. Il contenuto del modulo va al server,
 * MAI nella cronologia (può contenere dati personali).
 */
export function mcpElicitationRequested({ requestId, server, richiesta, at }) {
    return { type: 'McpElicitationRequested', requestId, server, mode: richiesta.mode, message: richiesta.message,
        ...(richiesta.mode === 'form' ? { requestedSchema: richiesta.requestedSchema } : { url: richiesta.url, dominio: richiesta.dominio, elicitationId: richiesta.elicitationId }),
        ...(at ? { at } : {}) }
}
export function mcpElicitationResolved({ requestId, action, at, da, motivo }) {
    return { type: 'McpElicitationResolved', requestId, action, ...(at ? { at } : {}), ...(da ? { da } : {}), ...(motivo ? { motivo } : {}) }
}

/* C2-Q (08/10/2026): `rispostoDa` come in `approvalResolved` — la persona ha risposto dalla carta disegnata in un'ALTRA sessione
   della catena (il padre). Facoltativo: senza, l'evento è quello di prima, identico. */
export function userQuestionResolved({ requestId, status, answers = null, skipped = null, notes = null, at, da, motivo, rispostoDa, tardiva }) {
    return {
        type: 'UserQuestionResolved', requestId, status, ...(tardiva === true ? { tardiva: true } : {}), ...(answers ? { answers } : {}), // riga 316: il giro era già andato avanti, la risposta arriva dalla coda
        ...(skipped?.length ? { skipped } : {}), ...(notes && Object.keys(notes).length ? { notes } : {}),
        ...(at ? { at } : {}), ...(da ? { da } : {}), ...(motivo ? { motivo } : {}),
        ...(typeof rispostoDa === 'string' && rispostoDa ? { rispostoDa } : {}),
    }
}

/**
 * ⭐⭐⭐ 28/8 — FASE A (hook), piano `elegant-spinning-dongarra.md`. Emesso
 * da `costruisciHookFn` (session-registry.mjs) DOPO ogni esecuzione VERA
 * di un hook fidato — mai per un hook non fidato (quello non gira
 * affatto, non c'è niente da mostrare) né per una sessione senza hook
 * (il ramo veloce `hooksCache.length === 0` non chiama mai questo).
 * `tipo`/`azione` sono l'evento passato all'hook (pre_tool_call/
 * post_tool_call/session_start/session_end, più l'azione se presente);
 * `esito` è ESATTAMENTE ciò che l'hook ha risposto (o il rifiuto
 * sintetico se l'hook è fallito nell'esecuzione) — il pannello
 * Control-plane mostra questo, non una sua interpretazione.
 */
export function hookInvoked({ hookId, tipo, azione, esito }) {
    return { type: 'HookInvoked', hookId, tipo, azione: azione ?? null, esito }
}

/**
 * ⭐ Da una risposta grezza del modello (la stessa forma OpenAI che
 * talosLavora già costruisce — {role, content, tool_calls}, vedi
 * talosHarness.mjs riga ~761) all'elenco ORDINATO di eventi AG-UI per
 * quel giro.
 *
 * ⛔ Zero eventi di streaming a chunk QUI: questa funzione traduce la
 * risposta GIÀ COMPLETA che `onGiro` riceve a fine giro (talosHarness.mjs),
 * quindi ogni messaggio di testo resta uno Start+Content+End con UN SOLO
 * delta. ⭐ 27/8 — lo streaming vero (testo E ragionamento, a pezzi,
 * PRIMA che il giro finisca) esiste ora come canale SEPARATO: vedi
 * `reasoningMessageStart/Content/End` sopra e `onDelta` in
 * agent-service.mjs — non sostituisce questa funzione, la precede nel
 * tempo (i delta arrivano durante il giro, questa traduce cosa resta a
 * fine giro).
 *
 * `messageId` è responsabilità del CHIAMANTE (chi ha lo stato per
 * generarne uno univoco, es. agent-service.mjs con crypto.randomUUID) —
 * questa funzione resta pura e deterministica per essere provata senza
 * mock di generatori casuali.
 *
 * ⛔ `testoGiaStreamato` — ⭐ 27/8, R1: quando `onDelta` ha già mandato il
 * testo di QUESTO giro a pezzi (Start, N Content, End — dal vivo, prima
 * ancora che il giro finisse — vedi agent-service.mjs), rimandarlo qui INTERO
 * duplicherebbe il messaggio in chat — stessa famiglia di difetto già
 * trovata e chiusa stanotte per RunFinished.
 *
 * ⛔ `toolCallsGiaStreamate` — Piano procedi-col-generare-un-snoopy-neumann.md,
 * Fase 4: STESSA famiglia di difetto, applicata alle tool-call. Prima
 * di questa fase erano dichiarate "non ancora streamate" (vedi il
 * commento che questa riga sostituisce) — ora che `onDelta` le manda a
 * pezzi (agent-service.mjs), rimandarle qui INTERE le duplicherebbe. Un
 * `Set`/array di `toolCallId` (non un booleano unico: un giro può avere
 * PIÙ tool-call, a differenza del testo/ragionamento che ne hanno al
 * più uno) — ogni tool-call il cui id è dentro viene saltata qui,
 * l'altre (fornitori/percorsi che non passano da `onDelta`, es. la
 * risposta non-streaming) restano emesse come sempre.
 */
export function eventiPerRisposta(risposta, { messageId, parentMessageId, testoGiaStreamato = false, toolCallsGiaStreamate, ponteAcceso = false } = {}) {
    const eventi = []
    if (risposta?.content && !testoGiaStreamato) {
        eventi.push(textMessageStart({ messageId, role: risposta.role ?? 'assistant' }))
        eventi.push(textMessageContent({ messageId, delta: String(risposta.content) }))
        eventi.push(textMessageEnd({ messageId }))
    }
    const streamate = toolCallsGiaStreamate ?? new Set()
    for (const chiamata of risposta?.tool_calls ?? []) {
        if (streamate.has(chiamata.id)) continue
        /* C5 attrezzi differiti (17/10/2026): `tool_call` si mostra come l'attrezzo vero, come il feed delle attività di Hermes;
           la storia del modello tiene la chiamata al ponte (vedi `ponte-attrezzi.mjs`). */
        /* H-06 (revisione H): solo a ponte ACCESO. Spento, `tool_call` è un nome sconosciuto e il kernel risponde «unknown tool»:
           mostrarlo come l'attrezzo vero direbbe alla persona una cosa che non è successa. */
        const vista = ponteAcceso
            ? chiamataPerChiGuarda(chiamata.function?.name, chiamata.function?.arguments ?? '')
            : { nome: chiamata.function?.name, argomenti: chiamata.function?.arguments ?? '' }
        eventi.push(toolCallStart({
            toolCallId: chiamata.id,
            toolCallName: vista.nome,
            parentMessageId,
        }))
        eventi.push(toolCallArgs({
            toolCallId: chiamata.id,
            delta: vista.argomenti ?? '',
        }))
    }
    return eventi
}

/**
 * ⭐ Dall'esito già calcolato di un attrezzo (la stessa stringa che
 * talosLavora mette in `messaggi.push({role:'tool', tool_call_id,
 * content})`, talosHarness.mjs riga ~836) a ToolCallResult.
 */
export function eventoPerEsitoTool({ messageId, toolCallId, content, durataMs, comando, cwd, stdout, stderr, exitCode, isError, receipt, outcome, interrotta, suspicious, inSfondo, fileSfondo, fileSfondoMostrato, sfondoDa, duplicate, unasked, refusal, images, schedaChatgpt, parentToolCallId, uscitaSalvata }) {
    /* ⭐ OSS-1/OSS-2 — inoltro puro: la decisione su COSA entra nell'evento sta tutta in
       `toolCallResult` qui sopra, un posto solo. Chi non passa i tre campi ottiene l'oggetto
       identico di prima, byte per byte.
       ⛔ BLOCCO 7 (B4): stessa regola per i due flussi e per il codice d'uscita — l'inoltro non
         decide niente, e la guardia «solo se non vuoti» vive in `toolCallResult`.
       ⛔ BUG-14: e stessa regola per i tre campi dello sfondo (`inSfondo`/`fileSfondo`/`sfondoDa`). */
    return toolCallResult({ messageId, toolCallId, content: String(content), durataMs, comando, cwd, stdout, stderr, exitCode, isError, receipt, outcome, interrotta, suspicious, inSfondo, fileSfondo, fileSfondoMostrato, sfondoDa, duplicate, unasked, refusal, images, schedaChatgpt, parentToolCallId, uscitaSalvata })
}

/**
 * ⭐ Dal prima/dopo che `scrivi` già costruisce internamente (vedi
 * `premessaDellaScrittura` in talosHarness.mjs — `prima` e `dopo` sono
 * già array di {percorso, testo}) a UNA operazione JSON Patch RFC 6902:
 * `replace` se il file esisteva già in `prima`, `add` se è nuovo.
 * Formato scelto dalla ricerca del piano §0.1 (`StateDelta` — RFC 6902
 * JSON Patch), non inventato qui.
 *
 * ⭐⭐⭐ 27/8, owner: "un vero formattatore diff, importantissimo".
 * `contenutoPrima` — quinto campo, NON standard RFC 6902 (la spec non lo
 * vieta: un consumer che non lo conosce lo ignora) — è il testo del file
 * un istante prima di questa scrittura, ora tornato da
 * `premessaDellaScrittura` (vedi AVM-harness). ⛔ Aggiunto SOLO quando
 * presente (`contenutoPrima !== undefined`): un chiamante vecchio che non
 * lo passa produce l'identico oggetto di prima, byte per byte — nessuna
 * chiave fantasma `prima: undefined` che romperebbe un
 * `assert.deepStrictEqual` già scritto altrove.
 */
/*
 * ⛔⛔ PO-05, owner: «ogni file generato deve avere un collegamento diretto per scaricarlo con un
 * clic; nome, formato, dimensione e disponibilità REALI». `allegato` — sesto campo, come `prima`
 * fuori dalla RFC 6902 e come `prima` innocuo per chi non lo conosce — porta ciò che serve a
 * costruire quel collegamento e a scrivere l'etichetta: nome, formato e byte.
 * ⛔ NON porta i byte: quelli si prendono dalla rotta, uno per uno, quando la persona clicca. Un
 *   `.docx` dentro un evento SSE andrebbe ricodificato, cioè spedito due volte e corrotto una.
 * ⛔ E si aggiunge SOLO quando c'è (`allegato !== undefined`): un chiamante che non lo passa produce
 *   l'oggetto identico di prima, byte per byte — stessa disciplina di `prima`, e per lo stesso
 *   motivo (un `assert.deepStrictEqual` già scritto altrove non deve diventare rosso da solo).
 */
export function eventoPerScrittura({ percorso, contenuto, esisteva, contenutoPrima, allegato }) {
    return stateDelta({
        delta: [{
            op: esisteva ? 'replace' : 'add',
            path: `/file/${percorso}`,
            value: contenuto,
            ...(contenutoPrima !== undefined ? { prima: contenutoPrima } : {}),
            ...(allegato !== undefined ? { allegato } : {}),
        }],
    })
}

/**
 * ⭐⭐⭐ Piano procedi-col-generare-un-snoopy-neumann.md, Fase 3 — il
 * contatore costo/token per una sessione VIVA (oggi esiste solo per le
 * righe storiche della Board campagne). Stesso formato StateDelta di
 * `eventoPerScrittura` sopra, stesso path-prefix `/usage` (mai
 * `/file/*`): `replace` sempre, perché `totali` da `talosHarness.mjs`
 * è già una SOMMA cumulativa a ogni giro, non un delta da sommare qui —
 * un secondo consumer che sommasse di nuovo raddoppierebbe il conto.
 */
export function eventoPerUsage(totali) {
    return stateDelta({
        delta: [{ op: 'replace', path: '/usage', value: totali }],
    })
}

/**
 * EV-1, lotto E (forma `FORMA-CODICE-EV1-027-2026-12-06.md`): i due eventi di attività dello schema pubblico AG-UI, per lo stato
 * della costruzione di una creazione. Sono EFFIMERI (il registro non li scrive nella storia e non li rigioca): chi arriva dopo vede
 * solo i `CUSTOM talos.creazione.*`, che restano. Forme di `ActivitySnapshotEvent` / `ActivityDeltaEvent` (patch JSON, RFC 6902).
 */
export function activitySnapshot({ messageId, activityType, content }) {
    return { type: 'ActivitySnapshot', messageId, activityType, content }
}

export function activityDelta({ messageId, activityType, patch }) {
    return { type: 'ActivityDelta', messageId, activityType, patch }
}
