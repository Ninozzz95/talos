/**
 * Le aree di TALOS che il modello non sa ancora comandare dalla chat: l'elenco del pezzo dopo, con un motivo per ogni funzione.
 *
 * La prova `azioniTalosCatalogo.test.ts` rilegge i file: una funzione nuova in questi file, o una tolta, la fa rossa.
 * ⛔ `attesa` può solo accorciarsi: una riga passa in `fatte` quando la cosa si può chiedere davvero.
 * ⛔ Solo dati: nessun file dell'app importa questo modulo, quindi non pesa né all'avvio né sul modello.
 */
import type { TalosAzioneId, TalosImpostazioneId, TalosLuogoId } from '@/lib/tools/azioniTalos/azioni'

export interface TalosAreaInAttesa {
    readonly file: string
    /** Che cosa si legge: le funzioni esportate, l'oggetto reso dalla funzione, o i metodi di un'interfaccia. */
    readonly legge: 'esportate' | 'resi' | { readonly interfaccia: string }
    /** Le azioni della persona che il modello non può ancora fare, e che cosa manca. */
    readonly attesa: Readonly<Record<string, string>>
    /** Già chiedibili: per quale azione di `talos_action`. */
    readonly fatte?: Readonly<Record<string, TalosAzioneId | TalosImpostazioneId>>
    /** Il modello apre il punto giusto e la persona conclude: è un file da scegliere, un permesso, un accesso o la sua voce. */
    readonly apre?: Readonly<Record<string, TalosLuogoId>>
    /** Passi interni, letture e stato: nessun bottone li chiama da soli. */
    readonly interne?: readonly string[]
}

const CODICE_APERTO = 'lavora sulla sessione aperta nel Codice: serve il ponte verso quella schermata'
const DEL_CONSENSO = 'è la risposta della persona a una carta o a una domanda: il modello la apre soltanto'

export const TALOS_IN_ATTESA = {
    sessioniCodice: {
        file: 'src/composables/useConversazioneR4.ts',
        legge: 'resi',
        attesa: {
            apri: 'aprire una sessione del Codice precisa: oggi si apre solo la schermata',
            invia: 'mandare un compito a una sessione del Codice: serve la carta che nomina la sessione',
            accoda: 'mettere un messaggio in coda a una sessione che lavora: stessa carta dell’invio',
            inviaDallaCoda: CODICE_APERTO,
            togliDallaCoda: CODICE_APERTO,
            riportaDallaCoda: CODICE_APERTO,
            ferma: 'fermare un giro del Codice: va detto quale, e quanto era avanti',
            fermaFiglia: 'fermare un solo aiutante: serve prima l’elenco degli aiutanti',
            riprendi: 'riprendere una sessione interrotta: costa come un invio',
            riconnetti: CODICE_APERTO,
            compatta: CODICE_APERTO,
            saltaRiassunto: CODICE_APERTO,
            annullaCompattazione: CODICE_APERTO,
            politicaCompattazione: CODICE_APERTO,
            rinomina: 'le sessioni dell’elenco si rinominano già (code.rename): manca quella aperta sul dispositivo',
            duplica: 'copiare una sessione del Codice: serve l’azione con il nome della copia',
            esporta: 'esportare una sessione del Codice: serve la stessa consegna di chat.export',
            doctor: 'la diagnosi del Codice: oggi diagnosis.read legge quella dell’app',
            impostaModello: 'il modello della sessione aperta: set.code_model vale solo per quelle nuove',
            impostaRagionamento: 'il ragionamento della sessione aperta: oggi solo per quelle nuove',
            impostaModo: CODICE_APERTO,
            impostaCoordinazione: CODICE_APERTO,
            impostaPermesso: 'è un permesso: il modello può solo aprire il punto giusto',
            fidaHook: 'è una fiducia: il modello può solo aprire il punto giusto',
            rispondiFiducia: 'è una fiducia: il modello può solo aprire il punto giusto',
            rispondiApprovazione: DEL_CONSENSO,
            rispondiDomanda: DEL_CONSENSO,
            decidiPiano: DEL_CONSENSO,
            chiediConsenso: DEL_CONSENSO,
            annullaConsenso: DEL_CONSENSO,
            azioneProcesso: 'fermare un processo lasciato aperto dal Codice: serve l’elenco con i nomi',
            azioneFile: 'cambiare un file dalla scheda dei file del Codice: serve la carta col percorso',
            apriFile: CODICE_APERTO,
            cercaFile: CODICE_APERTO,
        },
        interne: [
            'sessioneId', 'titolo', 'messaggi', 'inCorso', 'inviando', 'errore', 'ultimaSequenza', 'storiaFinita', 'sorgente', 'ritrovata', 'riprendibile',
            'figli', 'hook', 'chiudi', 'pannello', 'cartelle', 'cacheSessione', 'consumoSessione', 'risorseProcessi', 'sessioni', 'albero', 'politica',
            'leggiPolitica', 'coda', 'rottaFile', 'collegamentoPerso', 'ricollegamento', 'ricollegato', 'riconnettibile', 'interrottaDaUnRiavvio',
            'codaPausaPerChiusura', 'modello', 'ragionamento', 'modalita', 'coordinazione', 'fiducia', 'pianoRichiesto', 'revisioneDalVivo', 'rigaViva',
            'rinnovoAccesso', 'attesaDelPiano', 'rigaVivaAMano', 'attesaConsenso', 'consensoDaChiedere',
        ],
    },
    forge: {
        file: 'src/lib/tools/dynamic/forgeRegistryRepository.ts',
        legge: 'esportate',
        fatte: {
            listForgeTools: 'forge.list', getForgeTool: 'forge.read', listForgeAudit: 'forge.audit',
            setForgeToolEnabled: 'forge.disable', rollbackForgeTool: 'forge.rollback', removeForgeTool: 'forge.remove',
        },
        attesa: {},
        // Accendere, come installare, dà nuovi poteri al modello: lo conclude la persona nella Forge.
        apre: { installForgeTool: 'toolforge' },
    },
    backup: {
        file: 'src/services/backupFile.ts',
        legge: 'esportate',
        attesa: {},
        // La parola segreta la scrive la persona, e il file lo sceglie lei.
        apre: { talosSaveBackupFile: 'settings.backup', talosPickBackupFile: 'settings.backup' },
        interne: ['talosBackupFileName', 'talosBackupFileText', 'talosReadBackupHeader', 'talosOpenBackupFile'],
    },
    ripristino: {
        file: 'src/services/backupImport.ts',
        legge: 'esportate',
        attesa: {},
        // Ripristinare cambia i dati di tutta l'app: il riepilogo e il sì restano alla persona.
        apre: { talosApplyBackupRestore: 'settings.backup' },
        interne: ['talosOpenBackup', 'talosRigheRipristinabili', 'talosLegamiDi', 'talosPlanBackupRestore'],
    },
    aggiornamenti: {
        file: 'src/services/appUpdates.ts',
        legge: 'esportate',
        fatte: {
            talosControllaOra: 'updates.check', talosImpostaAggiornamenti: 'set.updates_wifi_only', talosImpostaModoAggiornamenti: 'set.updates_mode',
            talosRimandaADomani: 'updates.postpone', talosSaltaVersione: 'updates.skip', talosAnnullaSalto: 'updates.unskip',
            talosAlProssimoAvvio: 'updates.next_start',
        },
        attesa: {},
        // Riavviare chiude l'app a metà della risposta; l'altro è un permesso di Android.
        apre: { talosRiavviaOra: 'settings.updates', talosApriPermessoAggiornamenti: 'settings.updates' },
        interne: [
            'talosApplicaStatoAggiornamenti', 'talosAvviaAggiornamenti', 'talosRileggiAggiornamenti', 'talosModoAggiornamenti', 'talosVersioneDiSicurezza',
            'talosAggiornamentoVisto', 'talosUscitaPerAggiornamento', 'talosVersioneSaltata', 'talosAggiornamentoDaMostrare',
        ],
    },
    attivitaPianificate: {
        file: 'src/services/taskRuns.ts',
        legge: 'esportate',
        attesa: {},
        fatte: { talosScheduledAutonomousTasks: 'task.scheduled', talosScheduleAutonomousTask: 'task.schedule', talosCancelAutonomousTask: 'task.unschedule' },
        interne: ['talosAutonomousTasksAreSupported', 'talosForgetAutonomousTasks', 'talosNativeTasks', 'talosTaskOutcomes', 'talosForgetTaskOutcomes', 'talosTasksRestarted'],
    },
    scartareUnoScaricamento: {
        file: 'src/stores/modelTransfers.ts',
        legge: 'esportate',
        fatte: {
            talosPauseManagedModelTransfer: 'download.stop', talosResumeManagedModelTransfer: 'download.resume', talosCancelManagedModelTransfer: 'download.cancel',
        },
        attesa: {},
        interne: ['talosRefreshModelTransfer', 'talosRetainModelTransferObserver', 'talosKeepWatchingTransfers', 'talosBeginModelTransfer'],
    },
    avanziDegliScaricamenti: {
        file: 'src/services/modelTransfer.ts',
        legge: 'esportate',
        attesa: {},
        fatte: { talosModelTransferLeftovers: 'download.leftovers', talosDiscardModelTransfer: 'download.clean' },
        interne: [
            'talosTransfersAreSupported', 'talosStartModelTransfer', 'talosPauseModelTransfer', 'talosResumeModelTransfer', 'talosCancelModelTransfer',
            'talosStopModelTransfer', 'talosModelTransferStatus', 'talosAcknowledgeArrivals',
        ],
    },
    importareUnModello: {
        file: 'src/services/modelImport.ts',
        legge: 'esportate',
        attesa: {},
        // Il file lo sceglie la persona.
        apre: { talosPickModelFromDevice: 'settings.local_models' },
        interne: ['talosOnModelImportProgress', 'talosModelImportFailure'],
    },
    vocePersonale: {
        file: 'src/services/personalVoice.ts',
        legge: 'esportate',
        fatte: {
            talosPersonalVoiceProfiles: 'voice.list', talosRenamePersonalVoiceProfile: 'voice.rename', talosDeletePersonalVoiceProfile: 'voice.delete',
            talosSpeakForReading: 'voice.read', talosStopPersonalVoice: 'voice.stop',
        },
        attesa: {},
        // Per creare una voce parla la persona.
        apre: { talosStartVoiceEnrollment: 'settings.voice' },
        interne: [
            'talosPersonalVoiceDiario', 'talosPersonalVoiceStatus', 'talosVoiceModelInstallManifest', 'talosActivateVoiceModel', 'talosSpeakWithPersonalVoice',
            'talosOnPersonalVoiceDone', 'talosOnPersonalVoiceError', 'talosStopVoiceEnrollmentCapture', 'talosStartMicLevelPeek', 'talosStopMicLevelPeek',
            'talosOnVoiceEnrollmentLevel', 'talosCaptureVoiceEnrollmentPhrase', 'talosPlayCapturedEnrollmentPhrase', 'talosBuildVoiceEnrollmentProfile',
            'talosPreviewVoiceEnrollmentProfile', 'talosCommitVoiceEnrollmentProfile', 'talosDiscardVoiceEnrollmentSession', 'talosPersonalVoiceSpeechAdapter',
        ],
    },
    scaricareLaVoce: {
        file: 'src/services/voiceModelInstall.ts',
        legge: 'esportate',
        attesa: {},
        fatte: { talosInstallPersonalVoiceModel: 'voice.download' },
    },
    dettatura: {
        file: 'src/services/dictation.ts',
        legge: 'esportate',
        attesa: {},
        // Detta la persona, e il microfono lo concede lei.
        apre: { talosDictationEngine: 'settings.voice', requestTalosDictationPermission: 'settings.voice' },
        interne: ['loadPlugin', 'talosEsitoDettatura', 'webSpeechConstructor', 'talosDettaturaAnnota', 'talosDettaturaDiario'],
    },
    centroNotifiche: {
        file: 'src/stores/notificationCentre.ts',
        legge: 'esportate',
        attesa: {},
        fatte: { talosMarkNotificationsSeen: 'notification.seen' },
        interne: [
            'talosOnNotificationToast', 'talosOnNotificationAndroid', 'talosOnNotificationCancel', 'talosSetAppVisible', 'talosSetActiveSurface', 'talosNotify',
            'talosResetNotificationCentre',
        ],
    },
    permessiInNotifica: {
        file: 'src/services/permessiInNotifica.ts',
        legge: 'esportate',
        attesa: {},
        interne: ['createTalosPermessiInNotifica'],
    },
    permessiInNotificaTelefono: {
        file: 'src/services/permessiInNotificaTelefono.ts',
        legge: 'esportate',
        attesa: {},
        interne: ['avviaTalosPermessiInNotifica'],
    },
    avvisiDellaChat: {
        file: 'src/services/avvisiDellaChat.ts',
        legge: 'esportate',
        attesa: {},
        interne: ['talosAvvisaRispostaPronta', 'talosAvvisaRispostaFallita'],
    },
    icona: {
        file: 'src/services/launcherIcon.ts',
        legge: { interfaccia: 'LauncherIconController' },
        attesa: {},
        fatte: { later: 'icon.later', dismiss: 'icon.keep' },
        // Cambiarla ora riavvia l'app a metà della risposta: lo tocca la persona.
        apre: { confirmNow: 'settings.appearance' },
        interne: ['hydrate', 'evaluate'],
    },
    accessoChatgpt: {
        file: 'src/services/chatgptCustodia.ts',
        legge: 'resi',
        fatte: { stato: 'chatgpt.status', annulla: 'chatgpt.cancel_sign_in', esci: 'chatgpt.sign_out' },
        attesa: {},
        // L'accesso finisce nel browser e lo conclude la persona.
        apre: { accedi: 'settings.keys' },
        interne: ['quandoCambia', 'riprendi', 'tokenDiAccesso', 'accessoValido'],
    },
    accessoOpenRouter: {
        file: 'src/services/openRouterLogin.ts',
        legge: 'esportate',
        attesa: {},
        fatte: { talosCancelOpenRouterLogin: 'openrouter.cancel_sign_in' },
        apre: { talosLoginWithOpenRouter: 'settings.keys' },
        interne: ['talosRiprendiAccessoOpenRouter'],
    },
    messaAPunto: {
        file: 'src/services/threadTuningRun.ts',
        legge: 'esportate',
        attesa: { talosRunThreadTuning: 'mettere a punto un modello occupa il dispositivo per minuti: serve la carta che lo dice' },
        interne: ['talosThreadCandidates'],
    },
    profiliDiMessaAPunto: {
        file: 'src/services/tuningProfileStore.ts',
        legge: 'esportate',
        attesa: { talosStoredTuning: 'dire quale profilo è salvato per un modello: la chiave del profilo la costruisce solo il motore locale, che va prima fatto esportare' },
        interne: ['talosRememberTuning', 'talosNoteTuningFailure'],
    },
} as const satisfies Record<string, TalosAreaInAttesa>
