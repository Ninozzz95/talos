import type { TalosTranslatedMessages } from '@/i18n/contracts'
import type { TALOS_EN_FILE_DAL_PC } from './fileDalPc.en'

/** Le parole di «Salva» e «Condividi» per un file del computer aperto su questo dispositivo (`chat.pcFile.*`). Inglese: `fileDalPc.en.ts`. */
export const TALOS_IT_FILE_DAL_PC = {
    notShown: 'Questo file non si può mostrare qui.',
    save: 'Salva',
    share: 'Condividi',
    cancel: 'Annulla',
    onlySave: 'App e programmi si possono solo salvare, non condividere.',
    downloading: 'Scarico dal computer… {percent}%',
    paused: 'La connessione col computer è caduta. Lo scarico riprende da solo.',
    opening: 'Apro…',
    saved: 'Salvato come “{name}”.',
    notSaved: 'Non è stato salvato niente.',
    stopped: 'Scarico fermato.',
    errors: {
        changed: 'Il file è cambiato sul computer durante lo scarico. Riprova per avere la versione nuova.',
        absent: 'Il file non è più sul computer, oppure la sua cartella non è aperta a questo dispositivo.',
        blocked: 'Il computer non permette a questo dispositivo di aprire la cartella di questo file.',
        ambiguous: 'Il computer ha due file con questo nome in questa conversazione. Aprilo sul computer.',
        gone: 'Il file è cambiato o non è più sul computer. Chiudilo e riaprilo.',
        noSpace: 'Su questo dispositivo non c’è abbastanza spazio. Liberane un po’ e riprova.',
        deviceWrite: 'Non è stato possibile scrivere il file su questo dispositivo. Controlla lo spazio libero e riprova.',
        tooLarge: 'Questo file è troppo grande per scaricarlo qui. Aprilo sul computer.',
        damaged: 'Il file è arrivato rovinato ed è stato scartato. Riprova.',
        stalled: 'Il computer ha smesso di mandare il file. Riprova.',
        saveFailed: 'Non è stato possibile scrivere il file nel posto scelto. Controlla lo spazio libero lì, o scegli un altro posto.',
        saveBusy: 'Si sta già salvando un altro file. Finisci quello, poi riprova.',
        shareFailed: 'Android non è riuscito a condividere questo file. Riprova, oppure salvalo.',
        generic: 'Non è stato possibile scaricare il file. Riprova.',
    },
} satisfies TalosTranslatedMessages<typeof TALOS_EN_FILE_DAL_PC>
