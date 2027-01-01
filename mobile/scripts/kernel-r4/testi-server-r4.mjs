#!/usr/bin/env node
/**
 * ⛔ K3-C3a2 — i testi che il server r4 manda alla persona (`<campo>Chiave`, area `server`), presi dal dizionario del desktop
 * al COMMIT fissato, mai dall'albero di lavoro (stessa regola di `copia-r4.mjs`). Il risultato è un JSON con la provenienza:
 * `{ origine: { commit, percorso, sha256 }, it, en }`. Le regole per dirli stanno in `src/lib/harness/r4/testiServerR4.ts`.
 *
 * K3-C2b: anche le chiavi `doctor.*` dell'area `varie` (i testi del Doctor), filtrate per prefisso; il prefisso entra nella provenienza.
 *
 * Uso: node scripts/kernel-r4/testi-server-r4.mjs --r4 <checkout r4> --commit <sha> --uscita <file.json> [--area server|varie-doctor|processi-inspector|varie-pannello|modello-inspector|processi-scheda|kernel-prova|errori-processi|agenti-scheda|varie-attrezzi|app-risultato-delega|chat-risultato-delega|errori-punti|app-file|errori-file|app-terminale|processi-terminale|modello-viste|app-approvazione|chat-approvazione|chat-proposto|kernel-approvazione|chat-permessi|chat-domande|errori-domande|chat-coda|agenti-coda|errori-fermato|chat-nota|errori-modello|app-allegati|app-trascrizione|errori|chat-piano|app-piano|modello-permessi|errori-piano|errori-generici|varie-esiti|app-esiti|app-impostazioni|sezioni-automazioni|app-coordinazione|varie-fornitori|errori-sessioni|errori-chatgpt|errori-locale|errori-kernel|errori-turno-no|chat-comando|app-attivita|fornitori|chat-fiducia|server-permessi|errori-rifiuti|errori-invio|errori-browser]
 *
 * ⛔ Riga 281 (owner v3058, giudice v3059): `--area fornitori` scrive `fornitori-r4.json`, i fornitori del telefono dal registro di r4
 * (`provider-registry.mjs` al commit: il segno `telefono` di ogni record e `ID_DESTINAZIONE_CHAT`), coi nomi tradotti del dizionario
 * `server`. Sta qui e non in un file suo perché l'eccezione di `scripts/kernel-r4` resta di questi file (LANE-01b).
 *
 * `--area percorsi-segreti` scrive `percorsi-segreti-r4.json`: l'elenco dei percorsi segreti del nucleo (`percorsi-segreti.mjs`), che nel
 * WebView non si carica perché usa `node:fs`. Lo legge `src/lib/harness/r4/percorsoSegretoR4.ts`.
 */
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, dirname, join, posix, resolve } from 'node:path'
import { runInNewContext } from 'node:vm'
import { fileURLToPath, pathToFileURL } from 'node:url'

export const PERCORSO_TESTI_SERVER = 'harness-ui/frontend/src/i18n/testi/server.js'
export const PERCORSO_TESTI_VARIE = 'harness-ui/frontend/src/i18n/testi/varie.js'
export const PERCORSO_TESTI_PROCESSI = 'harness-ui/frontend/src/i18n/testi/processi.js'
export const PERCORSO_TESTI_MODELLO = 'harness-ui/frontend/src/i18n/testi/modello.js'
export const PERCORSO_TESTI_KERNEL = 'harness-ui/frontend/src/i18n/testi/kernel.js'
export const PERCORSO_TESTI_ERRORI = 'harness-ui/frontend/src/i18n/testi/errori.js'
export const PERCORSO_TESTI_AGENTI = 'harness-ui/frontend/src/i18n/testi/agenti.js'
export const PERCORSO_TESTI_APP = 'harness-ui/frontend/src/i18n/testi/app.js'
export const PERCORSO_TESTI_CHAT = 'harness-ui/frontend/src/i18n/testi/chat.js'
export const PERCORSO_TESTI_APP_SETTINGS = 'harness-ui/frontend/src/i18n/testi/app-settings.js'
export const PERCORSO_TESTI_IMPOSTAZIONI = 'harness-ui/frontend/src/i18n/testi/impostazioni.js'
/** I nomi e i campi di `workflow_run` e `workflow_guide`: un file piccolo che `testi/index.js` del PC unisce alle aree app e varie. */
export const PERCORSO_TESTI_FLUSSI = 'harness-ui/frontend/src/i18n/testi/attrezzi-flussi.js'
/** The words of the one card with several reasons (row 135): `testi/index.js` of the PC joins them to the area app. */
export const PERCORSO_TESTI_PIU_MOTIVI = 'harness-ui/frontend/src/i18n/testi/several-areas.js'
export const PERCORSO_TESTI_SENZA_CARTA = 'harness-ui/frontend/src/i18n/testi/senza-carta.js'
export const PERCORSO_TESTI_PERMESSI = 'harness-ui/frontend/src/i18n/testi/permessi.js'
export const PERCORSO_TESTI_ERRORI_RIFIUTI = 'harness-ui/frontend/src/i18n/testi/errori-rifiuti.js'
export const PERCORSO_TESTI_ERRORI_INVIO = 'harness-ui/frontend/src/i18n/testi/errori-invio.js'
export const PERCORSO_TESTI_ERRORI_BROWSER = 'harness-ui/frontend/src/i18n/testi/errori-browser.js'
export const PERCORSO_TESTI_SEZIONI = 'harness-ui/frontend/src/i18n/testi/sezioni.js'
/** Le regole che riconoscono i messaggi del kernel (`MESSAGGI_DEL_KERNEL`): codice, non dizionario. */
export const PERCORSO_REGOLE_ERRORI = 'harness-ui/frontend/src/components/errori.js'
/** Il registro dei fornitori di r4: il telefono ne legge il segno `telefono` (riga 281). */
export const PERCORSO_REGISTRO_FORNITORI = 'harness-ui/src/provider-registry.mjs'
export const SCHEMA_FORNITORI_R4 = 'talos.mobile.fornitori-r4.v1'
/** The chat turns of the engine (`/api/v1/chat-turns`): an engine without this file cannot answer the chat of the phone. */
export const PERCORSO_TURNI_CHAT = 'harness-ui/src/turni-chat.mjs'
export const PERCORSO_PERCORSI_SEGRETI = 'harness-ui/src/percorsi-segreti.mjs'
export const SCHEMA_PERCORSI_SEGRETI_R4 = 'talos.mobile.percorsi-segreti-r4.v1'

const AREE = {
    server: { percorso: PERCORSO_TESTI_SERVER, prefisso: null },
    'varie-doctor': { percorso: PERCORSO_TESTI_VARIE, prefisso: 'doctor.' },
    // K3-C3b, il pannello ▤: le righe dell'inspector, il riuso della cache e il riassunto dei file
    'processi-inspector': { percorso: PERCORSO_TESTI_PROCESSI, prefisso: 'inspector.' },
    'varie-pannello': { percorso: PERCORSO_TESTI_VARIE, prefisso: ['usage.', 'review.'] },
    'modello-inspector': { percorso: PERCORSO_TESTI_MODELLO, prefisso: 'inspector.' },
    // K3-C3b-2, le schede Processi e Agenti del pannello ▤, e le frasi delle prove che la riga di un processo riusa
    'processi-scheda': { percorso: PERCORSO_TESTI_PROCESSI, prefisso: ['process.', 'agents.'] },
    'kernel-prova': { percorso: PERCORSO_TESTI_KERNEL, prefisso: 'prova.' },
    // il perché di un «Ferma / Sfonda / Togli» rifiutato (409, 404), con le parole del desktop (`errori.js`, `<CODICE>.message`)
    'errori-processi': { percorso: PERCORSO_TESTI_ERRORI, prefisso: ['PROCESS_NOT_RUNNING.', 'PROCESS_STILL_RUNNING.', 'NOT_FOUND.message'] },
    // K3-C3b-2b, la scheda Agenti: i gruppi per richiesta, i conti, le pagine (`agenti.js`), e i nomi umani degli attrezzi
    'agenti-scheda': { percorso: PERCORSO_TESTI_AGENTI, prefisso: ['workflow.request', 'graph.agent', 'graph.finishedOf', 'graph.toCheck', 'delegations.', 'agent.noTaskRecorded', 'rail.agentsTitle'] },
    'varie-attrezzi': { percorso: PERCORSO_TESTI_VARIE, prefisso: 'tools.name.', anche: PERCORSO_TESTI_FLUSSI },
    // K3-RISDEL, il riquadro del risultato di un sotto-agente nella conversazione (`appendRisultatoDelega`, `descriviRisultatoDelega`)
    'app-risultato-delega': { percorso: PERCORSO_TESTI_APP, prefisso: ['delegations.result', 'common.showAll', 'common.showLess'] },
    'chat-risultato-delega': { percorso: PERCORSO_TESTI_CHAT, prefisso: ['queue.subAgent', 'child.stoppedOnRequest', 'child.pausedOnRequest'] },
    'errori-punti': { percorso: PERCORSO_TESTI_ERRORI, prefisso: 'turno.punto.' },
    // K3-FILE, l'albero dei file del pannello ▤: le parole del desktop (`app.files.*`, `app.common.*`, i fogli) e i rifiuti dei file
    'app-file': { percorso: PERCORSO_TESTI_APP, prefisso: ['files.', 'common.', 'sheets.renameFile.', 'sheets.deleteFile.', 'sheets.create.'] },
    'errori-file': { percorso: PERCORSO_TESTI_ERRORI, prefisso: ['FILE_EXISTS.', 'FILE_NOT_FOUND.', 'NOT_A_FILE.', 'FOLDER_INVALID.'] },
    // K3-TERM T3, la vista Terminale del Codice: le parole del Terminale del desktop e i nomi delle due viste
    'app-terminale': { percorso: PERCORSO_TESTI_APP, prefisso: 'terminal.' },
    'processi-terminale': { percorso: PERCORSO_TESTI_PROCESSI, prefisso: 'terminal.' },
    'modello-viste': { percorso: PERCORSO_TESTI_MODELLO, prefisso: ['chat.chat', 'chat.terminal'] },
    // K3-AP1, la carta delle approvazioni: le parole della carta, dell'esito, del contenuto sospetto e dei nomi dei permessi
    'app-approvazione': { percorso: PERCORSO_TESTI_APP, prefisso: 'approval.', anche: PERCORSO_TESTI_PIU_MOTIVI },
    'chat-approvazione': { percorso: PERCORSO_TESTI_CHAT, prefisso: ['approval.', 'common.approved', 'common.fromAnotherWindow'] },
    'kernel-approvazione': { percorso: PERCORSO_TESTI_KERNEL, prefisso: ['luogo.', 'motivo.', 'contenutoSospetto.'] },
    'chat-permessi': { percorso: PERCORSO_TESTI_CHAT, prefisso: ['foot.permission.', 'foot.activeOf'] }, // K3 automazioni: anche il nome umano dei modelli (`nomeModelloUmano`)
    // K3-AP2, la carta delle domande di TALOS (`user-question-dock.js`): le parole della carta, della revisione e della ricevuta
    'chat-domande': { percorso: PERCORSO_TESTI_CHAT, prefisso: ['question.', 'common.back'] },
    // K3-C Accoda, la coda del Codice: le frasi delle voci di sistema (`coda-messaggi.js`) e le parole degli stati di un run Workflow
    'chat-coda': { percorso: PERCORSO_TESTI_CHAT, prefisso: ['queue.agentResultPrefix', 'queue.workflowOutcomePrefix', 'queue.backgroundEndPrefix', 'queue.agentMessage', 'queue.workflow', 'queue.questionFromSubAgent', 'queue.answerFromSubAgent', 'queue.questionFromMainAgent', 'background.'] },
    'agenti-coda': { percorso: PERCORSO_TESTI_AGENTI, prefisso: 'workflow.runState.' },
    // K3 Stop come il desktop (owner 16/10): la nota d'accento «Hai fermato il giro.» (`errori.js` famiglia `fermato`, `creaNotaErrore`)
    'errori-fermato': { percorso: PERCORSO_TESTI_ERRORI, prefisso: ['turno.fermato.', 'turno.vestizione.fermato.'] },
    'chat-nota': { percorso: PERCORSO_TESTI_CHAT, prefisso: 'note.serverText' },
    // Telefono 0.1.56: l'avviso dopo un cambio senza carta (`avviso-senza-carta.js`), e il «Dettagli» che lo apre
    'senza-carta': { percorso: PERCORSO_TESTI_SENZA_CARTA, prefisso: ['row.', 'details.', 'undo.'] },
    'chat-separatore': { percorso: PERCORSO_TESTI_CHAT, prefisso: 'context.separator.details' },
    // The core notices of `avvisiNucleoR4.ts`: write check off, computer use files, repaired journal; and the branch a sub-agent left to merge
    'chat-avvisi': { percorso: PERCORSO_TESTI_CHAT, prefisso: ['writeCheck.', 'computerUseFiles.', 'context.recovery.'] },
    'app-worktree': { percorso: PERCORSO_TESTI_APP, prefisso: 'worktree.toMerge' },
    // Riga 70 (owner 11/11 13:30 e 16:35): la carta «Ti fidi di questa cartella?» del Codice remoto, con le parole del PC (`fiducia-cartella.js`)
    'chat-fiducia': { percorso: PERCORSO_TESTI_CHAT, prefisso: 'trust.' },
    // Riga 290: il testo proposto dal modello sulla carta di un file segreto (`testoPropostoR4.ts`); prima nessuna area lo scriveva
    'chat-proposto': { percorso: PERCORSO_TESTI_CHAT, prefisso: 'approval.proposed' },
    // K3-C Scelta del modello: i rifiuti di `/settings` e dell'invio senza chiave, con le parole del desktop (`testoErroreServer`)
    // K3-C Allegati A2/A3: le parole degli allegati e le frasi per il modello (`allegaFile`, `testoConAllegati`, `perIlModello`)
    'app-allegati': { percorso: PERCORSO_TESTI_APP, prefisso: 'attachments.' },
    // K3-C Esporta e Condividi: la trascrizione Markdown (`costruisciTrascrizioneMarkdown`) e le parole dell'esportazione
    'app-trascrizione': { percorso: PERCORSO_TESTI_APP, prefisso: ['transcript.', 'sessions.export', 'sessions.noneToExport', 'sessions.menu.exportTranscript'] },
    'errori-modello': { percorso: PERCORSO_TESTI_ERRORI, prefisso: ['CONFIG_INVALID.message', 'CONFIG_INVALID.provider_key_missing', 'CONFIG_INVALID.provider_unavailable', 'MODEL_ID_INVALID.message', 'REASONING_INVALID.message', 'PROVIDER_INVALID.message'] },
    // il perché di una risposta rifiutata (`POST /question`), con le parole del desktop (`errori.js`, `<CODICE>.message`)
    'errori-domande': { percorso: PERCORSO_TESTI_ERRORI, prefisso: ['QUESTION_NOT_PENDING.message', 'QUESTION_ANSWER_FORBIDDEN.message', 'QUESTION_ANSWER_NEEDS_DETAILS.message', 'QUESTION_ANSWER_NOT_SAVED.message', 'QUERY_INVALID.message', 'NOT_FOUND.message'] },
    // the button of the card of a refusal by the model (`carta-rifiuto.js`)
    'errori-rifiuto': { percorso: PERCORSO_TESTI_ERRORI, prefisso: 'turno.rifiuto.scegli' },
    // every sentence a refusal of the PC can say: all the reasons and all the `<CODE>.message` of `errori.js`, never a hand-picked list
    // (a missing key left the server's English on the phone). The card parts (title, explanation, action) stay out: the phone does not draw them
    errori: { percorso: PERCORSO_TESTI_ERRORI, prefisso: null, filtro: 'motivi-e-message' },
    // K3 piano (ledger `LEDGER-K3-PIANO-2026-10-17.md`): la carta del piano (`plan-artifact.js`), la fascia e l'avviso
    // (`index.template.html:623-632`), il modo di lavoro e il foglio dei permessi (`legacy/app.js:9955`, `#veloPermessi`), gli
    // errori della scelta (`testoErroreServer`: le voci dei motivi e del codice, confrontate sull'inglese del server)
    'chat-piano': { percorso: PERCORSO_TESTI_CHAT, prefisso: ['plan.', 'common.approved', 'common.cancel'] },
    'app-piano': { percorso: PERCORSO_TESTI_APP, prefisso: ['plan.activeNextTurn', 'plan.updated', 'plan.planFirst', 'plan.workNormally', 'permissions.workModeLabel',
        'permissions.workModeHint', 'permissions.workModeUpdated', 'permissions.modeNotApplied', 'permissions.modeChangeHint', 'permissions.policyUpdated',
        'permissions.choiceNotApplied'] },
    'modello-permessi': { percorso: PERCORSO_TESTI_MODELLO, prefisso: ['permissions.howMuchTalosCan', 'permissions.permissionsTheyApplyTo', 'permissions.permissionLevel',
        'permissions.readOnly', 'permissions.lowRisk', 'permissions.readsTheProjectAnd', 'permissions.writesToTheProject', 'permissions.mediumRisk',
        'permissions.writesOnItsOwn', 'permissions.recommended', 'permissions.asksFirst', 'permissions.asksYouToConfirm', 'permissions.fullAccess',
        'permissions.veryHighRisk', 'permissions.filesAndNetworkWithout', 'permissions.close', 'chat.theNextMessageWill', 'chat.planUpdated',
        'chat.goToThePlan', 'chat.dismiss'] },
    // K3 automazioni, fornitori e Coordinazione (ledger `LEDGER-K3-AUTOMAZIONI-FORNITORI-COORDINAZIONE-2026-10-17.md`): le carte
    // `automazione-carta.js` e `fornitori-carta.js`, le parole di `automazioni-v2.js`, la sezione Coordinazione del foglio dei permessi
    'sezioni-automazioni': { percorso: PERCORSO_TESTI_SEZIONI, prefisso: ['automations.v2.card.', 'automations.v2.when.', 'automations.v2.day.',
        'automations.v2.sheet.name', 'automations.v2.sheet.when', 'automations.v2.sheet.repeat', 'automations.v2.row.instructions',
        'automations.v2.row.folder', 'automations.v2.row.permissions', 'automations.v2.row.repeat', 'automations.v2.row.nextNone',
        'automations.row.model', 'automations.modelServerDefault', 'automations.interval.unknown', 'common.dateNotRecorded'] },
    'app-coordinazione': { percorso: PERCORSO_TESTI_APP, prefisso: ['automations.coordination', 'sheets.permissions.coordination', 'permissions.coordinationOn',
        'permissions.coordinationOff'] },
    'varie-fornitori': { percorso: PERCORSO_TESTI_VARIE, prefisso: 'providerCard.' },
    // K3 Revisione (ledger `LEDGER-K3-REVISIONE-2026-10-17.md`): la scheda «Review», lo stato vuoto e «Copia i diff»
    // (`index.template.html:789-832`), le parole delle copie (`legacy/app.js:28745`, `uiSchedeReview`); le altre sono in `varie-pannello`
    'modello-revisione': { percorso: PERCORSO_TESTI_MODELLO, prefisso: ['review.review', 'review.copyAllDiffsTo', 'review.copyTheDiffs', 'review.changedFiles',
        'review.noFileWrittenSo', 'review.whenTalosWritesOr'] },
    'app-revisione': { percorso: PERCORSO_TESTI_APP, prefisso: ['review.', 'common.pathCopied', 'common.copyFailed'] },
    'errori-piano': { percorso: PERCORSO_TESTI_ERRORI, prefisso: ['PLAN_', 'NOT_FOUND.', 'ORIGIN_FORBIDDEN.', 'INTERNAL_ERROR.', 'QUERY_INVALID.message'] },
    // revisione del blocco 10, F-R1: codici del PC che arrivavano al telefono in inglese (r4 1c547775e; estratti a r4 c5ce4e453, i loro .message arrivano col blocco 11)
    'errori-generici': { percorso: PERCORSO_TESTI_ERRORI, prefisso: ['PROVIDER_KEY_MISSING.', 'DELEGATION_READ_ONLY.', 'FORGE_INVALID.', 'HISTORY_RECOVERY_AMBIGUOUS.', 'START_OPERATION_CONFLICT.',
        // row 133: the refusals of a yes and of an automation, which reached the phone with the server's English words
        'MCP_CHANGED.', 'HOOK_CHANGED.', 'AUTOMATION_OF_ANOTHER_DEVICE.', 'TRUST_PROJECT_UNRESOLVED.', 'TRUST_FILE_UNAVAILABLE.'] },
    // ESITO-RIGA (Pad, 27/10/2026, parità col PC): le parole di una riga d'attrezzo non riuscita (`riassuntoAttrezzoConcluso`, `app.js:16140`)
    'varie-esiti': { percorso: PERCORSO_TESTI_VARIE, prefisso: ['tools.kind.reading.failedOne', 'tools.kind.search.failedOne', 'tools.kind.listing.failedOne', 'tools.kind.writing.failedOne', 'tools.kind.command.failedOne', 'tools.kind.page.failedOne'] },
    'app-esiti': { percorso: PERCORSO_TESTI_APP, prefisso: ['activity.stepFailed', 'activity.duplicateSkipped'] },
    // IMPOSTAZIONE-RIFIUTATA (Desktop 27/10/2026): l'avviso di una scelta delle impostazioni che il PC non ha salvato (`sincronizzaImpostazioniSessione`)
    'app-impostazioni': { percorso: PERCORSO_TESTI_APP, prefisso: ['settings.preferenceNotSaved'] },
    // ELENCO-R4 (ledger `LEDGER-ELENCO-SESSIONI-R4-2026-10-18.md`): il perché di una rinomina o di un'eliminazione rifiutata dall'elenco
    // delle sessioni. La busta di r4 porta un `message` generico («Invalid query», «Operation failed», misurato sul Pad): conta il motivo.
    'errori-sessioni': { percorso: PERCORSO_TESTI_ERRORI, prefisso: ['SESSION_STILL_RUNNING.', 'WORKFLOW_RUN_NOT_FINISHED.', 'SESSION_NOT_READY.',
        'NOT_FOUND.session_not_found', 'NOT_FOUND.session_deleted', 'QUERY_INVALID.session_name_invalid'] },
    // ⛔ CHATGPT NEL CODICE (ledger `LEDGER-CHATGPT-NEL-CODICE-2026-10-18.md`): i codici del piano che r4 manda (custode, giro, rotte).
    // Quelli che nomina un posto del desktop («in Fornitori») li dice la frase del telefono (`models.chatgptErrors`), che vince.
    'errori-chatgpt': { percorso: PERCORSO_TESTI_ERRORI, prefisso: 'CHATGPT_' },
    // ⛔ CODICE COL MOTORE LOCALE (ledger `LEDGER-CODICE-MOTORE-LOCALE-2026-10-18.md`, r4 0f3f90f8e): i rifiuti della fonte `locale-ospite`
    // (la spinta) e del motore dell'app durante il giro (occupato, nessun modello, modello cambiato, non risponde)
    'errori-locale': { percorso: PERCORSO_TESTI_ERRORI, prefisso: ['LOCAL_GUEST_', 'kernel.motoreOspite'] },
    // ⛔ D-0147-ERR-2 (Pad, 27/10, Desktop: «una tabella sola»): K3 scrive i messaggi del kernel in INGLESE e il desktop li dice nella
    // lingua dell'interfaccia (`components/errori.js` `MESSAGGI_DEL_KERNEL`). Qui TUTTE le voci `kernel.*` E le regole stesse, prese
    // dallo stesso commit: il telefono non ne tiene una copia a mano che invecchia (sostituisce `errori-kernel-locale-r4.json`).
    'errori-kernel': { percorso: PERCORSO_TESTI_ERRORI, prefisso: 'kernel.', regole: { percorso: PERCORSO_REGOLE_ERRORI, tabella: 'MESSAGGI_DEL_KERNEL' } },
    // ⛔ T8, il corpo della riga d'attrezzo (ledger `LEDGER-T8-CORPO-DELLA-RIGA-2026-10-27.md`, r4 79ea996de): la frase del NO del kernel
    // (`spiegaRifiutoAttrezzo`), il verdetto e il posto di un comando (`esito-comando.js`), le parole del corpo (`app.js` :23425-23636)
    'errori-turno-no': { percorso: PERCORSO_TESTI_ERRORI, prefisso: ['turno.no.', 'turno.rifiuto.'] },
    'chat-comando': { percorso: PERCORSO_TESTI_CHAT, prefisso: ['command.where.', 'command.outcome.'] },
    'app-attivita': { percorso: PERCORSO_TESTI_APP, prefisso: ['activity.noOutput', 'activity.outputLabel', 'activity.diagnosticsLabel', 'activity.moreLinesOne',
        'activity.moreLinesMany', 'activity.characters', 'activity.failedOne', 'activity.failedMany', 'activity.interruptedOne', 'activity.interruptedMany',
        'activity.arg.'], anche: PERCORSO_TESTI_FLUSSI },
    // ⛔ Telefono 0.1.49 (decisione dell'owner 18/11/2026: il nucleo di oggi, quello del PC): le carte che quel nucleo manda e che il
    // telefono non sapeva dire (P018: lo strumento di un connettore, di un plugin, di Tool Forge; le cancellazioni critiche). SOLO le
    // chiavi nuove, dal commit del nucleo: ciò che sta già negli altri dizionari resta del suo commit (niente aggiornamento in massa).
    'server-carte': { percorso: PERCORSO_TESTI_SERVER, prefisso: ['approval.mcpTool', 'approval.pluginTool', 'approval.forgeTool', 'approval.criticalDelete.'] },
    // the short phrases of the permission cards (`frasi-della-carta.mjs` sends `server.perm.<name>`): `testi/index.js` of the PC joins them to the area server
    'server-permessi': { percorso: PERCORSO_TESTI_PERMESSI, prefisso: 'perm.' },
    // why a turn ended with an error: the PC's rules (its whole list, in its order) and the words of the families the phone did not say
    'errori-giro': {
        percorso: PERCORSO_TESTI_ERRORI,
        prefisso: ['modelloNonDisponibile', 'tuttiEsclusi', 'restrizioneConto', 'chiaveMancante', 'motoreLocaleAssente', 'contestoPieno',
            'rispostaVuotaDopoTentativi', 'rispostaVuota', 'giriEsauriti', 'rispostaInterrotta', 'credenzialeRifiutata', 'creditoInsufficiente',
            'limiteSpesaChiave', 'rete', 'quota'].flatMap((f) => [`turno.${f}.cosa`, `turno.${f}.perche`]),
        regoleDelGiro: { percorso: PERCORSO_REGOLE_ERRORI, tabella: 'REGOLE' },
    },
    // the refusals that did not fit in `errori.js`: `testi/index.js` of the PC joins these three small files to the area errori
    'errori-rifiuti': { percorso: PERCORSO_TESTI_ERRORI_RIFIUTI, prefisso: null, filtro: 'motivi-e-message' },
    'errori-invio': { percorso: PERCORSO_TESTI_ERRORI_INVIO, prefisso: null, filtro: 'motivi-e-message' },
    'errori-browser': { percorso: PERCORSO_TESTI_ERRORI_BROWSER, prefisso: null, filtro: 'motivi-e-message' },
    // the card of `app_settings` (`impostazioni-dalla-chat.js`): its own words, then the words the PC already has for the value of each setting
    'app-settings-carta': { percorso: PERCORSO_TESTI_APP_SETTINGS, prefisso: ['card.', 'scope.', 'price.', 'effort.', 'value.none'] },
    'impostazioni-scelte': { percorso: PERCORSO_TESTI_IMPOSTAZIONI, prefisso: null, filtro: 'scelte-dei-campi' },
    'app-valori': { percorso: PERCORSO_TESTI_APP, prefisso: ['settings.facts.yes', 'settings.facts.no', 'modelPicker.effort.', 'sheets.permissions.where.'] },
    'modello-valori': { percorso: PERCORSO_TESTI_MODELLO, prefisso: ['permissions.automatic', 'settings.customEndpoint'] },
    'varie-valori': { percorso: PERCORSO_TESTI_VARIE, prefisso: ['compaction.card.sameAsConversation', 'compaction.card.noBackup', 'compaction.card.conversationModelOption', 'localWindow.choice.'] },
    'sezioni-valori': { percorso: PERCORSO_TESTI_SEZIONI, prefisso: 'searchSource.noSearch' },
    'app-carte': { percorso: PERCORSO_TESTI_APP, prefisso: ['approval.wantsUseConnectorTool', 'approval.wantsUsePluginTool', 'approval.wantsUseForgeTool',
        'approval.badgeConnector', 'approval.badgePlugin', 'approval.badgeForge'] },
}

/** `<CODE>.message` and `<CODE>.<reason>`, as `chiaviDeiMotivi` of the PC reads them: two pieces, and not a part of the error card. */
export const FILTRI = {
    'motivi-e-message': (chiave) => /^[A-Z][A-Z0-9_]*\.(?!(?:title|explanation|action)$)[^.]+$/u.test(chiave),
    // `field.<field>.option.<value>`: the word of each choice of the Settings, never its title or its help
    'scelte-dei-campi': (chiave) => /^field\.[A-Za-z0-9]+\.option\.[^.]+$/u.test(chiave),
}

/** Un dizionario d'area di r4 a quel commit (`export default { it: {…}, en: {…} }`), letto come modulo; con `prefisso` (uno o più), solo quelle chiavi.
 *  Con `anche`, le voci di un secondo file con gli stessi prefissi: la loro provenienza va in `origineVoci`. Una chiave in tutti e due è un errore.
 *  With `filtro`, the named rule of `FILTRI` chooses the keys instead of a prefix, and its name goes into the provenance. */
export async function estraiTestiR4({ r4, commit, percorso, prefisso = null, anche = null, filtro = null }) {
    if (filtro && !Object.hasOwn(FILTRI, filtro)) throw new Error(`unknown filter: ${filtro}`)
    if (anche) {
        const base = await estraiTestiR4({ r4, commit, percorso, prefisso })
        const { origine, it, en } = await estraiTestiR4({ r4, commit, percorso: anche, prefisso })
        const { commit: completo, percorso: file, sha256 } = origine
        const doppie = Object.keys(it).filter((k) => Object.hasOwn(base.it, k))
        if (doppie.length) throw new Error(`${anche}: chiavi già in ${percorso}: ${doppie.join(', ')}`)
        return {
            origine: base.origine, origineVoci: [{ commit: completo, percorso: file, sha256, voci: Object.keys(it) }],
            it: { ...base.it, ...it }, en: { ...base.en, ...en },
        }
    }
    const completo = execFileSync('git', ['-C', r4, 'rev-parse', '--verify', `${commit}^{commit}`], { encoding: 'utf8' }).trim()
    const sorgente = execFileSync('git', ['-C', r4, 'show', `${completo}:${percorso}`])
    const cartella = mkdtempSync(join(tmpdir(), 'testi-r4-'))
    try {
        const file = join(cartella, 'testi.mjs')
        writeFileSync(file, sorgente)
        const { default: testi } = await import(pathToFileURL(file).href)
        if (!testi || typeof testi.it !== 'object' || typeof testi.en !== 'object') throw new Error(`${percorso}: forma inattesa`)
        const prefissi = prefisso === null ? null : [].concat(prefisso)
        const tieni = filtro ? FILTRI[filtro] : prefissi && ((k) => prefissi.some((p) => k.startsWith(p)))
        const filtra = (voci) => (tieni ? Object.fromEntries(Object.entries(voci).filter(([k]) => tieni(k))) : voci)
        const origine = { commit: completo, percorso, sha256: createHash('sha256').update(sorgente).digest('hex'), ...(filtro ? { filtro } : {}) }
        return { origine: prefisso ? { ...origine, prefisso } : origine, it: filtra(testi.it), en: filtra(testi.en) }
    } finally {
        rmSync(cartella, { recursive: true, force: true })
    }
}

/**
 * Una tabella di regole del desktop (`const <tabella> = [ { chiave, re, parametri? }, … ];`) a quel commit, come DATI: per ogni voce
 * la chiave, la sorgente e i flag dell'espressione, e i nomi dei parametri che `parametri` produce. La tabella si valuta in un contesto vuoto con un `t` finto: nessun import, nessun effetto. Fallisce se la tabella non c'è o cambia forma.
 * ⛔ Revisione del blocco 8 (Desktop, F-R2): `node:vm` NON è un confine di sicurezza; qui va bene perché il testo è un file del
 * nostro repo a un commit fissato. Tutto (tabella E chiamate a `parametri`) gira DENTRO il contesto, sotto lo stesso tetto di 1 s,
 * ed esce come JSON: oggetti di questo contesto, nessuna funzione che torna fuori.
 */
export function estraiRegoleR4({ r4, commit, percorso, tabella }) {
    const completo = execFileSync('git', ['-C', r4, 'rev-parse', '--verify', `${commit}^{commit}`], { encoding: 'utf8' }).trim()
    const sorgente = execFileSync('git', ['-C', r4, 'show', `${completo}:${percorso}`], { encoding: 'utf8' })
    const testa = `const ${tabella} = [`
    const da = sorgente.indexOf(testa)
    if (da < 0) throw new Error(`${percorso}: manca ${tabella}`)
    const a = sorgente.indexOf('\n];', da)
    if (a < 0) throw new Error(`${percorso}: ${tabella} senza fine`)
    const testoTabella = sorgente.slice(da + testa.length - 1, a + 2)
    // i nomi dei parametri dal loro COMPORTAMENTO: la funzione su un risultato finto (il `t` finto rende la chiave)
    const comeDati = `JSON.stringify((${testoTabella}).map((v) => ({
        chiave: v && v.chiave, re: Object.prototype.toString.call(v && v.re) === '[object RegExp]',
        sorgente: v && v.re && v.re.source, flag: v && v.re && v.re.flags,
        parametri: v && typeof v.parametri === 'function' ? Object.keys(v.parametri(['', '1', '2', '3']) || {}) : [],
    })))`
    const voci = JSON.parse(runInNewContext(comeDati, { t: (chiave) => chiave }, { timeout: 1000 }))
    if (!Array.isArray(voci) || voci.length === 0) throw new Error(`${percorso}: ${tabella} vuota o non è un elenco`)
    const regole = voci.map((v, i) => {
        if (typeof v?.chiave !== 'string' || v.re !== true) throw new Error(`${percorso}: ${tabella}[${i}] senza chiave o re`)
        return { chiave: v.chiave, sorgente: v.sorgente, flag: v.flag, parametri: v.parametri }
    })
    return { origine: { commit: completo, percorso, tabella, sha256: createHash('sha256').update(sorgente).digest('hex') }, regole }
}

/**
 * The rules with which the PC recognises why a turn ended (`const REGOLE = [ { id, riconosce, spiega } ]`), as DATA and in the PC's order.
 * `riconosce` is a function, so it is read by its BEHAVIOUR: every quoted word of the file is tried as a code, and `RegExp.test` is
 * watched to learn which expressions the function asks. For each rule: `voce` (the family of its words), `codici`, `prefissi` (a code
 * that starts so), `testi` (one of these expressions on «code message»), `insieme` when the code AND the expression are both needed.
 * A rule that can only be told by the origin of the turn (`reindirizzato`) has nothing to read here and stays out; any other rule
 * that gives nothing stops the script, so a new shape on the PC is seen. Everything runs inside the context, as in `estraiRegoleR4`.
 */
export function estraiRegoleDelGiroR4({ r4, commit, percorso, tabella }) {
    const completo = execFileSync('git', ['-C', r4, 'rev-parse', '--verify', `${commit}^{commit}`], { encoding: 'utf8' }).trim()
    const sorgente = execFileSync('git', ['-C', r4, 'show', `${completo}:${percorso}`], { encoding: 'utf8' })
    if (!sorgente.includes(`const ${tabella} = [`)) throw new Error(`${percorso}: manca ${tabella}`)
    const senzaModuli = sorgente.replace(/^import\s[^;]*;.*$/gmu, '').replace(/^export (?:default )?/gmu, '')
    const candidati = [...new Set([...sorgente.matchAll(/'([A-Za-z][\w-]{3,})'/gu)].map((m) => m[1]))]
    const comeDati = `${senzaModuli}
;JSON.stringify(${tabella}.map((r) => {
    const vera = RegExp.prototype.test
    const chiedi = (testo, codice, esito) => {
        const testi = []
        RegExp.prototype.test = function () { testi.push({ sorgente: this.source, flag: this.flags }); return esito }
        try { return { si: r.riconosce(testo, codice) === true, testi } } finally { RegExp.prototype.test = vera }
    }
    const soloCodice = candidati.filter((c) => chiedi('x', c, false).si)
    const aperti = soloCodice.filter((c) => chiedi('x', c + '~', false).si)
    const prefissi = aperti.filter((c) => !aperti.some((p) => p !== c && c.startsWith(p)))
    const codici = soloCodice.filter((c) => !prefissi.some((p) => c.startsWith(p)))
    const conTesto = chiedi('x', '~', true).si ? [] : candidati.filter((c) => !soloCodice.includes(c) && chiedi('x', c, true).si)
    const testi = conTesto.length ? chiedi('x', conTesto[0], false).testi : chiedi('x', '~', false).testi
    const voce = /^errori\\.(turno\\..+)\\.cosa/.exec(r.spiega('', codici[0] || conTesto[0] || prefissi[0] || '', {}).cosa)
    return { id: r.id, voce: voce && voce[1], codici: conTesto.length ? conTesto : codici, prefissi, testi, insieme: conTesto.length > 0,
        origine: /\\borigine\\b/.test(String(r.riconosce)) }
}))`
    const nulla = () => null
    const finti = {
        candidati, t: (chiave) => chiave, interpola: (testo) => testo, linguaCorrenteDiT: () => 'it', TESTI: { it: {}, en: {} },
        schedaPerCodice: nulla, oscuraFormeDiSegreto: (testo) => testo, conToken: String,
    }
    const regole = JSON.parse(runInNewContext(comeDati, finti, { timeout: 5000 })).filter((v) => {
        const niente = !v.codici.length && !v.prefissi.length && !v.testi.length
        if ((niente && !v.origine) || !v.voce) throw new Error(`${percorso}: ${tabella}, la regola «${v.id}» non si legge come dati`)
        return !niente
    }).map(({ origine: _origine, prefissi, insieme, ...v }) => ({ ...v, ...(prefissi.length ? { prefissi } : {}), ...(insieme ? { insieme } : {}) }))
    if (regole.length === 0) throw new Error(`${percorso}: ${tabella} vuota`)
    return { origine: { commit: completo, percorso, tabella, sha256: createHash('sha256').update(sorgente).digest('hex') }, regole }
}

/** Il dizionario `server` di r4 a quel commit. */
export function estraiTestiServerR4({ r4, commit }) {
    return estraiTestiR4({ r4, commit, percorso: PERCORSO_TESTI_SERVER })
}

/** Il fornitore di r4 per il motore dell'app: nel telefono è `local` (`modelloR4.ts` `FONTE_LOCALE_OSPITE_R4`). */
const LOCALE_OSPITE = 'locale-ospite'

/**
 * I dati che il telefono usa, dal modulo del registro e dal dizionario `server` (`{ it, en }`): per i 26 «adatti al telefono»
 * l'id, l'id dell'app, il nome nelle due lingue, se serve una chiave, se si sceglie l'indirizzo, la pagina delle chiavi, i modelli
 * di riserva. Pura. Un registro senza `ID_ADATTI_AL_TELEFONO` (prima della riga 281) si ferma con un errore.
 */
export function fornitoriDalRegistro(registro, testiServer) {
    const { REGISTRO_FORNITORI, ID_DESTINAZIONE_CHAT, ID_ADATTI_AL_TELEFONO, ID_MOTORI_LOCALI_OPENAI } = registro
    if (!Array.isArray(ID_ADATTI_AL_TELEFONO)) throw new Error(`${PERCORSO_REGISTRO_FORNITORI}: manca ID_ADATTI_AL_TELEFONO (il segno «telefono», riga 281)`)
    const nome = (r) => {
        if (!r.etichettaChiave) return { en: r.etichetta, it: r.etichetta }
        const chiave = r.etichettaChiave.replace(/^server\./u, '')
        const en = testiServer.en[chiave]
        const it = testiServer.it[chiave]
        if (typeof en !== 'string' || typeof it !== 'string') throw new Error(`${r.id}: ${r.etichettaChiave} non è nel dizionario server`)
        return { en, it }
    }
    return {
        fonti: [...ID_DESTINAZIONE_CHAT],
        telefono: ID_ADATTI_AL_TELEFONO.map((id) => {
            const r = REGISTRO_FORNITORI[id]
            return {
                id,
                app: id === LOCALE_OSPITE ? 'local' : id,
                nome: nome(r),
                chiave: r.chiaveObbligatoria === true,
                indirizzo: ID_MOTORI_LOCALI_OPENAI.includes(id),
                paginaChiavi: r.paginaChiavi ?? null,
                modelli: (r.modelliDiRiserva ?? []).map((m) => ({ id: m.id, nome: m.nome ?? m.id })),
            }
        }),
    }
}

/** La cartella da cui un import del registro non può uscire: fuori di lì non è più il nucleo del server. */
const RADICE_SORGENTI_R4 = 'harness-ui/src/'
const IMPORT_STATICO = /^[ \t]*(?:import|export)\b(?:[^'"`;]*?\bfrom)?\s*(['"])(\.{1,2}\/[^'"\n]+)\1/gmu

/**
 * Copia da git, nella stessa disposizione relativa, un modulo e tutti i suoi import relativi statici (anche annidati). Node risolve un
 * import relativo dalla posizione del file che importa (nodejs.org/api/esm.html, letto il 20/12): con la stessa disposizione i
 * percorsi restano giusti senza riscrivere niente e senza nominare i file a mano. Rende i byte del modulo di partenza.
 */
function copiaModuloConImport({ r4, commit, percorso, cartella }) {
    const copiati = new Map()
    const daCopiare = [percorso]
    while (daCopiare.length) {
        const file = daCopiare.pop()
        if (copiati.has(file)) continue
        const sorgente = execFileSync('git', ['-C', r4, 'show', `${commit}:${file}`])
        copiati.set(file, sorgente)
        mkdirSync(dirname(join(cartella, file)), { recursive: true })
        writeFileSync(join(cartella, file), sorgente)
        for (const [, , riferimento] of sorgente.toString('utf8').matchAll(IMPORT_STATICO)) {
            const importato = posix.join(posix.dirname(file), riferimento)
            if (!importato.startsWith(RADICE_SORGENTI_R4)) throw new Error(`${file}: l'import «${riferimento}» esce da ${RADICE_SORGENTI_R4} (${importato})`)
            daCopiare.push(importato)
        }
    }
    return copiati.get(percorso)
}

/** `fornitori-r4.json`: il registro di r4 a quel commit (letto come modulo, da git) e i nomi del dizionario `server` dello stesso commit. */
export async function estraiFornitoriR4({ r4, commit }) {
    const completo = execFileSync('git', ['-C', r4, 'rev-parse', '--verify', `${commit}^{commit}`], { encoding: 'utf8' }).trim()
    const cartella = mkdtempSync(join(tmpdir(), 'fornitori-r4-'))
    try {
        const sorgente = copiaModuloConImport({ r4, commit: completo, percorso: PERCORSO_REGISTRO_FORNITORI, cartella })
        const registro = await import(pathToFileURL(join(cartella, PERCORSO_REGISTRO_FORNITORI)).href)
        const testi = await estraiTestiServerR4({ r4, commit: completo })
        return {
            schema: SCHEMA_FORNITORI_R4,
            origine: { commit: completo, percorso: PERCORSO_REGISTRO_FORNITORI, sha256: createHash('sha256').update(sorgente).digest('hex') },
            chatTurns: execFileSync('git', ['-C', r4, 'ls-tree', '--full-tree', '--name-only', completo, PERCORSO_TURNI_CHAT], { encoding: 'utf8' }).trim() !== '',
            ...fornitoriDalRegistro(registro, testi),
        }
    } finally {
        rmSync(cartella, { recursive: true, force: true })
    }
}

/** Una costante NON esportata di un sorgente: il suo valore scritto, letto da solo in una VM. Se non c'è, o c'è due volte, ci si ferma. */
function costanteDelSorgente(sorgente, nome) {
    const trovate = [...sorgente.matchAll(new RegExp(`^const ${nome} = (.+);$`, 'gmu'))]
    if (trovate.length !== 1) throw new Error(`${PERCORSO_PERCORSI_SEGRETI}: attesa una sola costante ${nome}, trovate ${trovate.length}`)
    return runInNewContext(trovate[0][1])
}

/**
 * `percorsi-segreti-r4.json`: `PERCORSI_SEGRETI` letto come modulo dal commit, e le tre costanti che il nucleo non esporta. Le
 * `frasiPortachiavi` restano fuori: sono comandi, non percorsi.
 */
export async function estraiPercorsiSegretiR4({ r4, commit }) {
    const completo = execFileSync('git', ['-C', r4, 'rev-parse', '--verify', `${commit}^{commit}`], { encoding: 'utf8' }).trim()
    const cartella = mkdtempSync(join(tmpdir(), 'percorsi-segreti-r4-'))
    try {
        const sorgente = copiaModuloConImport({ r4, commit: completo, percorso: PERCORSO_PERCORSI_SEGRETI, cartella })
        const { PERCORSI_SEGRETI } = await import(pathToFileURL(join(cartella, PERCORSO_PERCORSI_SEGRETI)).href)
        const { frasiPortachiavi: _comandi, ...elenco } = PERCORSI_SEGRETI
        const testo = sorgente.toString('utf8').replaceAll('\r\n', '\n')
        const espressione = (nome) => {
            const { source, flags } = costanteDelSorgente(testo, nome)
            return { sorgente: source, segni: flags }
        }
        return JSON.parse(JSON.stringify({
            schema: SCHEMA_PERCORSI_SEGRETI_R4,
            origine: { commit: completo, percorso: PERCORSO_PERCORSI_SEGRETI, sha256: createHash('sha256').update(sorgente).digest('hex') },
            elenco,
            esenzioniDiEsempio: costanteDelSorgente(testo, 'ESENZIONI_DI_ESEMPIO'),
            formatiDiDati: espressione('FORMATI_DI_DATI'),
            accountDiServizio: espressione('SERVICE_ACCOUNT'),
        }))
    } finally {
        rmSync(cartella, { recursive: true, force: true })
    }
}

/** The entries the phone says in its own way (`vociDelTelefono`, each with its reason) stay when their file is regenerated. */
export function conVociDelTelefono(testi, prima) {
    if (!prima.vociDelTelefono) return testi
    const { it: ita, en, ...resto } = testi
    const sue = (lingua) => Object.fromEntries(Object.keys(prima.vociDelTelefono).map((k) => [k, prima[lingua][k]]))
    return { ...resto, vociDelTelefono: prima.vociDelTelefono, it: { ...ita, ...sue('it') }, en: { ...en, ...sue('en') } }
}

/** The phone's copy of that name at HEAD, from git like every other source here; `{}` when the phone has none yet. */
export function copiaDelTelefono(nome) {
    const cartella = join(dirname(fileURLToPath(import.meta.url)), '..', '..'), file = `src/lib/harness/r4/testi/${nome}`
    const git = (...args) => execFileSync('git', ['-C', cartella, ...args], { encoding: 'utf8' })
    return git('ls-tree', '--name-only', 'HEAD', '--', file) ? JSON.parse(git('show', `HEAD:./${file}`)) : {}
}

function argomento(nome, riserva) {
    const i = process.argv.indexOf(`--${nome}`)
    if (i < 0 || !process.argv[i + 1]) {
        if (riserva !== undefined) return riserva
        throw new Error(`manca --${nome}`)
    }
    return process.argv[i + 1]
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
    if (argomento('area', 'server') === 'fornitori') {
        const dati = await estraiFornitoriR4({ r4: argomento('r4'), commit: argomento('commit') })
        writeFileSync(argomento('uscita'), `${JSON.stringify(dati, null, 2)}\n`)
        console.log(`${dati.telefono.length} fornitori del telefono, ${dati.fonti.length} fonti, da ${dati.origine.commit.slice(0, 9)}`)
        process.exit(0)
    }
    if (argomento('area', 'server') === 'percorsi-segreti') {
        const dati = await estraiPercorsiSegretiR4({ r4: argomento('r4'), commit: argomento('commit') })
        writeFileSync(argomento('uscita'), `${JSON.stringify(dati, null, 2)}\n`)
        console.log(`${Object.values(dati.elenco).flat().length} voci dell'elenco segreto, da ${dati.origine.commit.slice(0, 9)}`)
        process.exit(0)
    }
    const area = AREE[argomento('area', 'server')]
    if (!area) throw new Error(`area sconosciuta: ${argomento('area')}`)
    const { regole: tabellaRegole, regoleDelGiro, ...dizionario } = area
    const testi = await estraiTestiR4({ r4: argomento('r4'), commit: argomento('commit'), ...dizionario })
    if (tabellaRegole ?? regoleDelGiro) {
        const estrai = tabellaRegole ? estraiRegoleR4 : estraiRegoleDelGiroR4
        const { origine, regole } = estrai({ r4: argomento('r4'), commit: argomento('commit'), ...(tabellaRegole ?? regoleDelGiro) })
        Object.assign(testi, { origineRegole: origine, regole })
    }
    const uscita = argomento('uscita')
    writeFileSync(uscita, `${JSON.stringify(conVociDelTelefono(testi, copiaDelTelefono(basename(uscita))), null, 2)}\n`)
    console.log(`${Object.keys(testi.it).length} voci da ${testi.origine.commit.slice(0, 9)} (sha256 ${testi.origine.sha256.slice(0, 12)}…)`)
}
