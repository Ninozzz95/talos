import type { TalosTranslatedMessages } from '@/i18n/contracts'
import type { TALOS_EN_SESSIONI_CODICE } from './sessioniCodice.en'

/** Le parole delle azioni su una sessione di Codice (rinomina, elimina) e dei suoi stati nella lista. Inglese: `sessioniCodice.en.ts`. */
export const TALOS_IT_SESSIONI_CODICE = {
    actionsFor: 'Azioni per {title}',
    renameTitle: 'Rinomina sessione',
    renameDescription: 'Scegli un nuovo nome per questa sessione Codice.',
    sessionName: 'Nome della sessione',
    renameFailed: "Non sono riuscito a rinominare la sessione: {detail}",
    deleteTitle: 'Elimina sessione',
    deleteDescription: '"{title}" verrà eliminata dal dispositivo. Non si può annullare.',
    // D-MOCK-14 (24/10/2026): una riga del PC si elimina su quel PC, nominato col suo codice breve
    deleteDescriptionPc: '"{title}" verrà eliminata dal computer {name}. Non si può annullare.',
    deleteFailed: "Non sono riuscito a eliminare la sessione: {detail}",
    statusRunning: 'In corso',
    statusRunningAria: 'Sessione ancora in corso',
    statusInterrupted: 'Interrotta',
    statusWaitingApproval: 'In attesa di approvazione',
    statusWaitingForYou: 'Aspetta te',
    // owner 23/10 sera (esteso al Codice dal Desktop): l'ultimo giro in errore si riprende scrivendo, non è un verdetto
    statusError: 'Da riprendere',
} as const satisfies TalosTranslatedMessages<typeof TALOS_EN_SESSIONI_CODICE>
