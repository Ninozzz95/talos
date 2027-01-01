/**
 * Riga «ogni azione di TALOS si può chiedere al modello in chat»: le azioni che `talos_action` sa fare, una riga l'una.
 *
 * Solo dati, senza store e senza rete: la prova del catalogo e quella dell'attrezzo leggono la stessa tabella che usa il
 * modello. Chi le ESEGUE sta in `fonti.ts`, con le stesse funzioni dei bottoni.
 */

import type { TalosPreparata } from '@/lib/tools/azioniTalos/altreAzioni'

/** Su che cosa lavora un'azione, e da quale elenco si prende il suo id. */
export const TALOS_BERSAGLI = {
    chat: 'chat.list',
    turno: 'chat.turns',
    modello: 'model.list',
    selettore: 'picker.list',
    scaricamento: 'download.list',
    artefatto: 'artifact.list',
    codice: 'code.list',
    forge: 'forge.list',
    attivita: 'task.scheduled',
    avviso: 'notification.list',
    voce: 'voice.list',
} as const

export interface TalosAzione {
    /** In inglese e corta: la legge il modello, e solo quando cerca. */
    readonly descrizione: string
    /** Cambia qualcosa: passa dal permesso di scrittura. Assente = lettura. */
    readonly scrive?: true
    /** Non si annulla: la scheda esce SEMPRE, anche con la scrittura su «consenti». */
    readonly elimina?: true
    /** Chiede ogni volta anche se si può annullare: usa rete e spazio, come l'attrezzo che scarica un modello. */
    readonly chiedeSempre?: true
    readonly bersaglio?: keyof typeof TALOS_BERSAGLI
    /** Che cosa mettere in `value`; assente = nessun valore. */
    readonly valore?: string
    /** Parole con cui la persona la chiede, nelle due lingue: servono solo alla ricerca. */
    readonly parole: string
}

export const TALOS_AZIONI = {
    'chat.list': { descrizione: 'List the conversations with their ids. value: optional text to find in the title.', valore: 'text', parole: 'conversations elenco conversazioni archiviate archived trova' },
    'chat.new': { descrizione: 'Start a new conversation and show it.', scrive: true, parole: 'nuova conversazione inizia create' },
    'chat.show': { descrizione: 'Show a conversation on the screen.', bersaglio: 'chat', parole: 'apri open conversazione mostra vai' },
    'chat.rename': { descrizione: 'Rename a conversation. value: the new title.', scrive: true, bersaglio: 'chat', valore: 'new title', parole: 'rinomina titolo conversazione nome' },
    'chat.archive': { descrizione: 'Archive a conversation. Undo with chat.unarchive.', scrive: true, bersaglio: 'chat', parole: 'archivia conversazione nascondi' },
    'chat.unarchive': { descrizione: 'Bring an archived conversation back.', scrive: true, bersaglio: 'chat', parole: 'ripristina conversazione togli archivio' },
    'chat.delete': { descrizione: 'Delete a conversation for good. Its files stay in the Library. Never the running one.', scrive: true, elimina: true, bersaglio: 'chat', parole: 'elimina cancella conversazione remove' },
    'chat.export': { descrizione: 'Prepare a conversation as a Markdown file and open the share sheet, where the user picks the destination.', scrive: true, bersaglio: 'chat', parole: 'esporta condividi salva conversazione markdown share' },
    'chat.search': { descrizione: 'Find words inside the messages of all conversations.', valore: 'words', parole: 'cerca trova parole messaggi dentro contenuto find' },
    'chat.move': { descrizione: 'Move a conversation in the list. value: its new position, 1 is the top.', scrive: true, bersaglio: 'chat', valore: 'position', parole: 'sposta riordina ordine conversazioni alto cima fissa pin order' },
    'chat.turns': { descrizione: 'List the earlier questions of this conversation with their ids.', parole: 'turni messaggi precedenti domande elenco earlier' },
    'chat.hide_turn': { descrizione: 'Remove an earlier question and its answer from this conversation. It happens when this answer ends. Never the current one.', scrive: true, elimina: true, bersaglio: 'turno', parole: 'togli elimina messaggio domanda risposta turno delete remove message' },
    'chat.keep_turn': { descrizione: 'Undo chat.hide_turn before this answer ends.', scrive: true, bersaglio: 'turno', parole: 'annulla lascia tieni messaggio turno undo' },
    'artifact.list': { descrizione: 'List the visuals made in this conversation, with ids.', parole: 'artefatti pagine visual elenco creati' },
    'artifact.save': { descrizione: 'Save a visual of this conversation in the Library. value: optional file name.', scrive: true, bersaglio: 'artefatto', valore: 'file name', parole: 'salva artefatto pagina libreria visual save' },
    'chat.compact': { descrizione: 'Shorten the context of the running conversation. It starts when this answer ends.', scrive: true, parole: 'compatta contesto riassumi compress' },
    'model.list': { descrizione: 'List the models downloaded on this device, with ids and sizes.', parole: 'modelli locali scaricati spazio elenco local downloaded' },
    'model.delete': { descrizione: 'Delete a downloaded model from this device for good. Never the one answering now.', scrive: true, elimina: true, bersaglio: 'modello', parole: 'elimina cancella modello locale spazio remove local' },
    'model.rename': { descrizione: 'Give a downloaded model another name. value: the name; leave it out for the file name.', scrive: true, bersaglio: 'modello', valore: 'name', parole: 'rinomina nome modello locale scaricato' },
    'picker.list': { descrizione: 'List the models of the picker, hidden ones included, with ids. value: optional text.', valore: 'text', parole: 'modelli selettore elenco nascosti visibili' },
    'picker.show': { descrizione: 'Show a model in the picker.', scrive: true, bersaglio: 'selettore', parole: 'mostra modello selettore visibile' },
    'picker.hide': { descrizione: 'Hide a model from the picker. Never the selected one.', scrive: true, bersaglio: 'selettore', parole: 'nascondi modello selettore' },
    'picker.rename': { descrizione: 'Change the name a model has in the picker. value: the new name, or empty for the original one.', scrive: true, bersaglio: 'selettore', valore: 'name', parole: 'rinomina nome modello selettore' },
    'download.list': { descrizione: 'List the model downloads with ids and progress.', parole: 'scaricamenti download elenco avanzamento modello' },
    'download.stop': { descrizione: 'Pause a model download. Resume with download.resume.', scrive: true, bersaglio: 'scaricamento', parole: 'ferma pausa scaricamento download pause' },
    'download.resume': { descrizione: 'Resume a paused or failed model download.', scrive: true, chiedeSempre: true, bersaglio: 'scaricamento', parole: 'riprendi continua scaricamento download' },
    'motion.reset': { descrizione: 'Put every animation setting back to its default.', scrive: true, parole: 'animazioni serie ripristina predefinite reset default' },
    'code.list': { descrizione: 'List the Code sessions of this device and of the linked computers, with ids. value: optional text.', valore: 'text', parole: 'sessioni codice computer elenco sessions' },
    'code.rename': { descrizione: 'Rename a Code session. value: the new title.', scrive: true, bersaglio: 'codice', valore: 'new title', parole: 'rinomina sessione codice computer session' },
    'code.pin': { descrizione: 'Pin a Code session to the top. Undo with code.unpin.', scrive: true, bersaglio: 'codice', parole: 'fissa sessione codice alto session' },
    'code.unpin': { descrizione: 'Unpin a Code session.', scrive: true, bersaglio: 'codice', parole: 'togli fissata sessione codice session' },
    'code.delete': { descrizione: 'Delete a Code session for good, on this device or on the linked computer it lives on.', scrive: true, elimina: true, bersaglio: 'codice', parole: 'elimina cancella sessione codice computer remove session' },
    'updates.check': { descrizione: 'Check whether a newer TALOS exists. Installs nothing.', parole: 'controlla aggiornamenti versione nuova update' },
    'diagnosis.read': { descrizione: 'Read the health checks of TALOS on this device.', parole: 'diagnosi diagnostica problemi doctor salute health' },
    'forge.list': { descrizione: 'List the tools made in the Forge, with ids, versions and whether they are on.', parole: 'attrezzi strumenti creati elenco tools' },
    'forge.read': { descrizione: 'Read how a Forge tool is made.', bersaglio: 'forge', parole: 'attrezzo strumento definizione dettagli tool' },
    'forge.audit': { descrizione: 'Read the history of a Forge tool: installed, on, off, versions.', bersaglio: 'forge', parole: 'attrezzo strumento registro storia history log' },
    'task.scheduled': { descrizione: 'List the tasks that will start on their own, with ids and times.', parole: 'attivita pianificate programmate elenco partenza schedule scheduled' },
    'forge.disable': { descrizione: 'Turn a Forge tool off. Turning on and installing: open toolforge.', scrive: true, bersaglio: 'forge', parole: 'attrezzo strumento spegni disattiva disable' },
    'forge.remove': { descrizione: 'Remove a Forge tool with all its versions.', scrive: true, elimina: true, bersaglio: 'forge', parole: 'attrezzo strumento togli elimina delete remove' },
    'forge.rollback': { descrizione: 'Bring a Forge tool back to its earlier version. It stays off.', scrive: true, chiedeSempre: true, bersaglio: 'forge', parole: 'attrezzo strumento versione prima indietro previous' },
    'task.schedule': { descrizione: 'Make a task start on its own once. At that time a model on this device gets only the instruction: no web, no tools; Android decides the exact minute. target: model id from model.list, optional.', scrive: true, chiedeSempre: true, valore: '"YYYY-MM-DD HH:MM | what to do"', parole: 'attivita pianifica programma promemoria crea domani plan' },
    'task.unschedule': { descrizione: 'Stop a task from starting on its own.', scrive: true, chiedeSempre: true, bersaglio: 'attivita', parole: 'attivita pianificata annulla partenza cancel' },
    'voice.list': { descrizione: 'List the personal voices, with ids.', parole: 'voci personali voce mia elenco voices' },
    'voice.rename': { descrizione: 'Rename a personal voice.', scrive: true, bersaglio: 'voce', valore: 'the new name', parole: 'voce personale rinomina nome' },
    'voice.delete': { descrizione: 'Delete a personal voice.', scrive: true, elimina: true, bersaglio: 'voce', parole: 'voce personale elimina cancella remove' },
    'voice.download': { descrizione: 'Download the model that personal voices need.', scrive: true, chiedeSempre: true, parole: 'voce personale scarica modello installa' },
    'voice.read': { descrizione: 'Read the last answer aloud. Recording a voice and dictation: open settings.voice.', scrive: true, parole: 'leggi alta voce ultima risposta parla speak' },
    'voice.stop': { descrizione: 'Stop reading aloud.', parole: 'smetti leggere alta voce zitto ferma quiet' },
    'updates.postpone': { descrizione: 'Put off the new version until tomorrow. Restarting now: open settings.updates.', scrive: true, parole: 'aggiornamento rimanda domani dopo later' },
    'updates.skip': { descrizione: 'Skip the new version.', scrive: true, chiedeSempre: true, parole: 'aggiornamento salta versione ignora ignore' },
    'updates.unskip': { descrizione: 'Offer the skipped version again.', scrive: true, parole: 'aggiornamento annulla salto riproponi undo' },
    'updates.next_start': { descrizione: 'Install the downloaded version when the user leaves TALOS.', scrive: true, chiedeSempre: true, parole: 'aggiornamento prossimo avvio installa uscita install' },
    'download.cancel': { descrizione: 'Cancel a model download and throw away what arrived.', scrive: true, elimina: true, bersaglio: 'scaricamento', parole: 'annulla scaricamento butta modello discard' },
    'download.leftovers': { descrizione: 'List the pieces left by interrupted downloads.', parole: 'pezzi rimasti avanzi scaricamenti interrotti elenco spazio partial' },
    'download.clean': { descrizione: 'Delete the pieces left by interrupted downloads.', scrive: true, elimina: true, parole: 'pezzi rimasti avanzi scaricamenti togli elimina libera spazio delete' },
    'chatgpt.status': { descrizione: 'Say whether the ChatGPT account is connected.', parole: 'chatgpt collegato accesso piano stato connected account' },
    'chatgpt.cancel_sign_in': { descrizione: 'Cancel a ChatGPT sign-in left half way. Signing in: open settings.keys.', scrive: true, parole: 'chatgpt annulla accesso login' },
    'chatgpt.sign_out': { descrizione: 'Disconnect the ChatGPT account from TALOS.', scrive: true, chiedeSempre: true, parole: 'chatgpt esci scollega account logout disconnect' },
    'openrouter.cancel_sign_in': { descrizione: 'Cancel an OpenRouter sign-in left half way. Signing in: open settings.keys.', scrive: true, parole: 'openrouter annulla accesso login' },
    'icon.later': { descrizione: 'Change the app icon when the user leaves TALOS. Changing it now: open settings.appearance.', scrive: true, parole: 'icona app tema cambia dopo' },
    'icon.keep': { descrizione: 'Keep the current app icon.', scrive: true, parole: 'icona app tieni questa no' },
    'notification.list': { descrizione: 'Read the notification centre, newest first, with ids.', parole: 'avvisi notifiche centro leggi elenco notifications' },
    'notification.seen': { descrizione: 'Mark a notification as seen, or all of them without target.', scrive: true, bersaglio: 'avviso', parole: 'avvisi notifiche visti letti segna mark read' },
} as const satisfies Record<string, TalosAzione>

export type TalosAzioneId = keyof typeof TALOS_AZIONI

export const talosAzione = (id: string): TalosAzione | null =>
    Object.hasOwn(TALOS_AZIONI, id) ? (TALOS_AZIONI as Record<string, TalosAzione>)[id]! : null

export interface TalosLuogo {
    readonly rotta: string
    readonly scheda?: string
    readonly descrizione: string
    readonly parole: string
}

/**
 * Dove `open` sa portare. Qui stanno anche le cose che il modello non fa MAI da solo (chiavi, permessi, attrezzi, PIN,
 * abbinamento, foto verso l'esterno): apre il punto giusto e la persona decide.
 */
export const TALOS_LUOGHI = {
    code: { rotta: 'harness', descrizione: 'Code sessions, on this device and on the linked computers', parole: 'codice sessioni cartelle computer progetto' },
    'chat': { rotta: 'chat', descrizione: 'the current conversation', parole: 'conversazione allegati attach web browse' },
    'chats': { rotta: 'chats', descrizione: 'all conversations', parole: 'conversazioni elenco archivio' },
    'notes': { rotta: 'notes', descrizione: 'notes', parole: 'note appunti' },
    'tasks': { rotta: 'tasks', descrizione: 'tasks', parole: 'attivita promemoria' },
    'memory': { rotta: 'memory', descrizione: 'memories', parole: 'memoria ricordi' },
    'library': { rotta: 'context', descrizione: 'the Library', parole: 'libreria file documenti immagini context' },
    'research': { rotta: 'research', descrizione: 'research', parole: 'ricerche approfondite' },
    'diagnosis': { rotta: 'doctor', descrizione: 'diagnosis', parole: 'diagnosi doctor problemi registro log' },
    'toolforge': { rotta: 'toolforge', descrizione: 'tools made by the user', parole: 'strumenti creati forge attrezzi accendi installa' },
    'computers': { rotta: 'computer', descrizione: 'paired computers: pair, connect, remove', parole: 'computer accoppia abbina pc collega qr remoto notifiche' },
    'settings': { rotta: 'settings', descrizione: 'all settings', parole: 'impostazioni preferenze' },
    'settings.models': { rotta: 'settings-models', descrizione: 'models', parole: 'modelli' },
    'settings.keys': { rotta: 'settings-models-providers', descrizione: 'providers and API keys', parole: 'chiavi chiave api key fornitori provider token hugging face endpoint' },
    'settings.catalog': { rotta: 'settings-models-catalog', descrizione: 'cloud model catalogue', parole: 'catalogo modelli cloud visibili nascosti' },
    'settings.local_models': { rotta: 'settings-models-local', descrizione: 'local models: find, download, options', parole: 'modelli locali scarica download motore' },
    'settings.ai': { rotta: 'settings', scheda: 'ai_defaults', descrizione: 'tone, photo reading, how the chat uses the Library', parole: 'tono predefiniti foto libreria salvataggio istruzioni' },
    'settings.search': { rotta: 'settings', scheda: 'search', descrizione: 'web search', parole: 'ricerca web motore' },
    'settings.browser': { rotta: 'settings', scheda: 'browser', descrizione: 'browser', parole: 'navigazione pagine' },
    'settings.appearance': { rotta: 'settings', scheda: 'appearance', descrizione: 'appearance and motion', parole: 'aspetto tema animazioni colori' },
    'settings.voice': { rotta: 'settings', scheda: 'voice', descrizione: 'voice and dictation', parole: 'voce dettatura parlata' },
    'settings.language': { rotta: 'settings', scheda: 'language', descrizione: 'language', parole: 'lingua italiano inglese' },
    'settings.privacy': { rotta: 'settings', scheda: 'privacy', descrizione: 'privacy: photos leaving the device, Library and memory access, local engine speed test', parole: 'immagini foto consenso accesso libreria memoria prova motore veloce' },
    'settings.backup': { rotta: 'settings', scheda: 'backup', descrizione: 'backup and restore', parole: 'copia ripristino esporta importa dati' },
    'settings.account': { rotta: 'settings', scheda: 'account', descrizione: 'account name, app PIN and lock, run setup again', parole: 'profilo nome pin blocco sicurezza impronta ripeti configurazione iniziale introduzione presentazione benvenuto intro onboarding tour' },
    'settings.legal': { rotta: 'settings', scheda: 'legal', descrizione: 'licences and privacy notice', parole: 'licenze informativa termini' },
    'settings.updates': { rotta: 'settings', scheda: 'updates', descrizione: 'updates', parole: 'aggiornamenti versione installa' },
    'settings.tools': { rotta: 'settings', scheda: 'agent_tools', descrizione: 'agent tools: turn on or off, and their permissions', parole: 'attrezzi strumenti permessi accendi spegni autorizzazioni sempre' },
    'settings.device_control': { rotta: 'settings-privilege', descrizione: 'advanced device control', parole: 'privilegi shizuku controllo dispositivo comandi' },
} as const satisfies Record<string, TalosLuogo>

export type TalosLuogoId = keyof typeof TALOS_LUOGHI

export const talosLuogo = (id: string): TalosLuogo | null =>
    Object.hasOwn(TALOS_LUOGHI, id) ? (TALOS_LUOGHI as Record<string, TalosLuogo>)[id]! : null

/** Le preferenze che il modello può cambiare: solo quelle innocue. Privacy, permessi e chiavi NON stanno qui, si aprono. */
export const TALOS_IMPOSTAZIONI = {
    'set.theme': { descrizione: 'colour theme', parole: 'tema colori' },
    'set.mode': { descrizione: 'light or dark', parole: 'chiaro scuro notte modalita' },
    'set.language': { descrizione: 'app language', parole: 'lingua italiano inglese' },
    'set.model': { descrizione: 'model for the next answers', parole: 'modello cambia usa passa' },
    'set.reasoning': { descrizione: 'reasoning effort', parole: 'ragionamento sforzo pensiero effort' },
    'set.extended_thinking': { descrizione: 'extended thinking', parole: 'ragionamento esteso pensiero' },
    'set.tone': { descrizione: 'tone of the answers', parole: 'tono stile risposte' },
    'set.text_size': { descrizione: 'text size in chat', parole: 'grandezza testo caratteri grande piccolo' },
    'set.interface_size': { descrizione: 'text size of menus and screens', parole: 'grandezza testo interfaccia caratteri schermate' },
    'set.answer_animation': { descrizione: 'how an answer appears', parole: 'animazione risposta macchina scrivere dissolvenza' },
    'set.show_reasoning': { descrizione: 'let the reasoning text open in chat', parole: 'mostra ragionamento testo' },
    'set.message_style': { descrizione: 'messages as sections or bubbles', parole: 'messaggi bolle sezioni' },
    'set.windows': { descrizione: 'panels as drawer or full screen', parole: 'finestre pannelli schermo intero' },
    'set.composer_shape': { descrizione: 'shape of the message box', parole: 'casella messaggio forma' },
    'set.composer_plus': { descrizione: 'what the + button opens', parole: 'pulsante piu menu' },
    'set.immersive_header': { descrizione: 'floating header', parole: 'intestazione barra alto' },
    'set.icon_follows_theme': { descrizione: 'launcher icon follows the theme', parole: 'icona tema' },
    'set.library_view': { descrizione: 'Library view', parole: 'libreria griglia elenco vista' },
    'set.library_sort': { descrizione: 'Library order', parole: 'libreria ordine' },
    'set.library_by_chat': { descrizione: 'group the Library by conversation', parole: 'libreria raggruppa conversazione' },
    'set.research_view': { descrizione: 'research view', parole: 'ricerche griglia elenco vista' },
    'set.notes_view': { descrizione: 'notes view', parole: 'note griglia elenco vista' },
    'set.models_sort': { descrizione: 'local models order', parole: 'modelli ordine' },
    'set.background_motion': { descrizione: 'animated background', parole: 'sfondo animato animazioni movimento' },
    'set.interface_motion': { descrizione: 'interface animations', parole: 'animazioni interfaccia movimento' },
    'set.motion_mode': { descrizione: 'how rich the background motion is', parole: 'animazioni sfondo modo' },
    'set.motion_quality': { descrizione: 'motion quality', parole: 'animazioni qualita' },
    'set.motion_speed': { descrizione: 'motion speed', parole: 'animazioni velocita' },
    'set.motion_intensity': { descrizione: 'motion intensity', parole: 'animazioni intensita' },
    'set.voice_speed': { descrizione: 'reading voice speed', parole: 'voce velocita lettura' },
    'set.voice_pitch': { descrizione: 'reading voice pitch', parole: 'voce tono altezza' },
    'set.code_model': { descrizione: 'model for new Code sessions on this device', parole: 'codice sessioni modello' },
    'set.code_effort': { descrizione: 'reasoning effort for new Code sessions on this device', parole: 'codice sessioni ragionamento sforzo' },
    'set.code_stop': { descrizione: 'what Stop does in Code when sub-agents are working', parole: 'codice ferma stop agenti sotto subagents' },
    'set.code_sidebar_folded': { descrizione: 'fold the Code sidebar on tablets', parole: 'codice barra laterale tablet chiudi' },
    'set.sidebar_width': { descrizione: 'sidebar width on tablets', parole: 'larghezza barra laterale tablet menu' },
    'set.chat_sidebar_width': { descrizione: 'chat list width on tablets', parole: 'larghezza barra elenco chat conversazioni tablet' },
    'set.dictation_language': { descrizione: 'dictation language', parole: 'dettatura lingua microfono' },
    'set.updates_mode': { descrizione: 'what TALOS does with a new version', parole: 'aggiornamenti automatici modo scarica avvisa' },
    'set.updates_wifi_only': { descrizione: 'download updates only on Wi-Fi', parole: 'aggiornamenti wifi dati rete' },
    'set.updates_notices': { descrizione: 'update notices', parole: 'aggiornamenti avvisi notifiche' },
    'set.voice': { descrizione: 'device voice that reads aloud', parole: 'voce lettura alta voci' },
} as const satisfies Record<string, { descrizione: string, parole: string }>

export type TalosImpostazioneId = keyof typeof TALOS_IMPOSTAZIONI

/** Una preferenza vista dall'attrezzo: si legge, si scrive, si rilegge. `scrivi` è la funzione del bottone. */
export interface TalosImpostazione {
    /** Ciò che il dispositivo dice con calma (voci, lingue): si aspetta, con un limite, prima di leggere i valori ammessi. */
    prepara?(): Promise<void>
    leggi(): string | null
    /** I valori ammessi adesso, o l'intervallo di un numero. */
    valori(): readonly string[] | { readonly min: number, readonly max: number, readonly intero?: true }
    scrivi(valore: string): Promise<void>
    /** La frase della scheda, quando «da … a …» non basta a decidere. `null` = quella comune. */
    frase?(valore: string): string | null
    /** Questo valore si conferma ogni volta, qualunque permesso sia già stato dato. */
    confermaSempre?(valore: string): boolean
}

export interface TalosChatVista {
    readonly id: string
    readonly titolo: string
    readonly archiviata: boolean
    readonly aggiornata: string
}

export interface TalosModelloVista {
    readonly id: string
    readonly nome: string
    readonly bytes: number
    readonly inUso: boolean
}

export interface TalosScaricamentoVista {
    readonly id: string
    readonly nome: string
    readonly fase: string
    readonly percento: number
    readonly fermabile: boolean
    readonly riprendibile: boolean
    /** I byte che mancano; `null` finché il totale non si sa. */
    readonly mancano: number | null
}

export interface TalosSessioneCodiceVista {
    /** `<id>` sul dispositivo, `<computer>/<id>` su un computer collegato. */
    readonly id: string
    readonly titolo: string
    readonly aggiornata: string
    readonly stato: string
    readonly fissata: boolean
}

/** Le sessioni Codice di un posto: `luogo` null = questo dispositivo, altrimenti il nome del computer. */
export type TalosPostoCodice =
    | { readonly luogo: string | null, readonly righe: readonly TalosSessioneCodiceVista[] }
    | { readonly luogo: string | null, readonly guasto: string }

type Esito = { readonly ok: true } | { readonly ok: false, readonly reason: string }

/** Che cosa vede la persona dopo «apri»: `dopo-sblocco` = la schermata c'è, ma sotto il PIN di TALOS. */
export type TalosASchermo = 'visibile' | 'dopo-sblocco' | 'no'

/** Ciò che l'attrezzo può toccare. Ogni voce è la funzione che oggi sta dietro un bottone. */
export interface TalosFontiAzioni {
    /** La conversazione in cui sta girando la risposta. */
    chatInCorso(): string
    chat(): readonly TalosChatVista[]
    /** `rimasta` = la persona è in una chat temporanea e non l'ha lasciata: non è cambiato niente. */
    nuovaChat(): Promise<TalosASchermo | 'rimasta'>
    mostraChat(id: string): Promise<TalosASchermo | 'rimasta'>
    rinomina(id: string, titolo: string): Promise<void>
    archivia(id: string, archiviata: boolean): Promise<void>
    elimina(id: string): Promise<void>
    /** Quanto c'è dentro, per la carta che la elimina: domande e risposte, e quando è stata scritta l'ultima. */
    misuraChat(id: string): Promise<{ readonly messaggi: number, readonly ultimo: string | null }>
    esporta(id: string): Promise<'shared' | 'downloaded' | 'annullato'>
    /** Parte da sola appena la risposta in corso è finita. */
    compattaDopo(id: string): void
    modelli(): Promise<{ readonly modelli: readonly TalosModelloVista[], readonly illeggibili: number }>
    /** false = il file non c'era già più. */
    eliminaModello(id: string): Promise<boolean>
    aggiornamenti(): Promise<{ readonly esito: 'trovata' | 'aggiornata' | 'rifiutata' | 'irraggiungibile' | null, readonly installata: string, readonly nuova: string | null }>
    diagnosi(): Promise<readonly { readonly nome: string, readonly valore: string, readonly ok: boolean }[]>
    /** Dice «visibile» SOLO se dopo la navigazione lo schermo è davvero lì e niente lo copre. */
    apri(luogo: TalosLuogo): Promise<TalosASchermo>
    impostazione(id: TalosImpostazioneId): TalosImpostazione
    cercaNeiMessaggi(testo: string): Promise<readonly { readonly chat: string, readonly brano: string }[]>
    /** Gli id nell'ordine dell'elenco delle conversazioni. */
    ordineChat(): readonly string[]
    riordinaChat(ordine: readonly string[]): Promise<void>
    /** Le domande prima di quella in corso; null = a schermo c'è un'altra conversazione. */
    turni(): readonly { readonly id: string, readonly testo: string }[] | null
    /** Parte appena la risposta in corso è finita, con l'Annulla di 5 secondi del bottone. */
    togliTurnoDopo(id: string): void
    /** false = non c'era niente in attesa. */
    lasciaTurno(id: string): boolean
    artefatti(): Promise<readonly { readonly id: string, readonly titolo: string }[]>
    salvaArtefatto(id: string, titolo: string): Promise<Esito>
    selettore(): readonly { readonly id: string, readonly nome: string, readonly visibile: boolean, readonly scelto: boolean }[]
    mostraNelSelettore(id: string, visibile: boolean): Promise<void>
    nomeNelSelettore(id: string, nome: string): Promise<void>
    /** false = il file non c'è più. */
    rinominaModello(id: string, nome: string): Promise<boolean>
    /** Falso se, rilette, non sono quelle di serie. */
    animazioniDiSerie(): Promise<boolean>
    scaricamenti(): Promise<readonly TalosScaricamentoVista[]>
    fermaScaricamento(id: string): Promise<Esito>
    riprendiScaricamento(id: string): Promise<Esito>
    codice: TalosFontiCodice
    /** Il secondo blocco (`secondoBlocco.ts`): `null` = l'azione non è sua. */
    preparaSecondo?(name: string, target: string | undefined, testo: string): Promise<TalosPreparata | null>
}

export interface TalosFontiCodice {
    /** Tutti i posti, riletti adesso. */
    elenco(): Promise<readonly TalosPostoCodice[]>
    /** Il posto di UNA sessione, per la scheda e l'esecuzione: non riapre il canale tre volte. */
    posto(id: string): Promise<TalosPostoCodice>
    rinomina(id: string, titolo: string): Promise<void>
    fissa(id: string, fissata: boolean): Promise<void>
    /** `non si sa` = la risposta si è persa e l'elenco non si rilegge: non si dice né fatto né non fatto. */
    elimina(id: string): Promise<'eliminata' | 'non si sa'>
}
