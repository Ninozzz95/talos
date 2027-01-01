import type { TalosTranslatedMessages } from '@/i18n/contracts'
import type { TALOS_EN_TEMPORANEA } from './temporanea.en'

/** Le parole di `chat` per l'uscita dalla chat temporanea e per la configurazione della chat vuota (Mobile B11). Inglese: `temporanea.en.ts`. */
export const TALOS_IT_TEMPORANEA = {
    exitTemporaryTitle: 'Lasciare la chat temporanea?',
    exitMessages: 'Non potrai riaprire questi messaggi dalla cronologia di TALOS.',
    exitDraft: 'Perderai la bozza che non hai inviato.',
    exitBoth: 'Non potrai riaprire i messaggi dalla cronologia. Perderai anche la bozza.',
    exitNotOpened: 'Sei ancora nella chat temporanea: la domanda per uscire non si è aperta. Riprova.',
    exitDestination: 'Destinazione',
    exitStay: 'Resta',
    exitOpen: 'Apri chat',
    exitCreate: 'Crea chat',
    exitNormal: 'Cambia modalità',
    temporaryLocal: 'Hai scelto un modello locale.',
    temporaryDetails: 'Se cambi chat, non potrai riprendere questa conversazione dalla cronologia. La modalità temporanea non elimina i file esportati o i dati già inviati a servizi esterni.',
    temporaryBadge: 'Temporanea',
    temporaryDone: 'Ho capito',
    temporaryInfo: 'Informazioni sulla chat temporanea',
    addProfile: 'Aggiungi un profilo',
    profileAvailable: 'Profilo disponibile',
    modelAvailable: 'Modello selezionato',
    checkingProfiles: 'Verifica dei profili',
    threadLoadFailed: 'Impossibile caricare i messaggi. Riapri la chat per riprovare.',
    profileCheckFailed: 'Impossibile verificare i profili.',
    chooseProfileToSend: 'Aggiungi un profilo o scegli un modello locale.',
    chooseModelToSend: 'Scegli un modello per inviare il messaggio.',
    savedDraft: 'Bozza salvata',
    savedDraftUse: 'Riprendila',
    savedDraftDrop: 'Elimina la bozza salvata',
    chatStorageError: 'Impossibile aprire l’archivio',
} as const satisfies TalosTranslatedMessages<typeof TALOS_EN_TEMPORANEA>
