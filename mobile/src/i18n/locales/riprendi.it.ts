import type { TalosTranslatedMessages } from '@/i18n/contracts'
import type { TALOS_EN_RIPRENDI } from './riprendi.en'

/** Le parole di «Riprendi» e del pulsante che comincia qualcosa, i cui nomi servono anche alle sue righe. Inglese: `riprendi.en.ts`. */
export const TALOS_IT_RIPRENDI = {
    resumeHome: {
        title: 'Riprendi',
        home: 'Inizio',
        recent: 'Recenti',
        all: 'Tutti',
        todo: 'Da fare',
        search: 'Cerca nei recenti',
        empty: 'Nessun risultato',
        waiting: 'Permesso richiesto',
        partial: 'Contenuti non disponibili per {sources}.',
        hide: 'Nascondi dai recenti',
        hidden: 'Nascosto dai recenti',
        restore: 'Mostra gli elementi nascosti',
        done: 'Attività completata',
        phone: 'Telefono',
        options: 'Azioni per {title}',
        checkCode: 'Verifica le sessioni di Codice',
        checkPC: 'Apri Computer',
    },
    speedDial: {
        new: 'Nuovo',
        open: 'Comincia qualcosa',
        close: 'Chiudi l’elenco',
        chat: 'Chat',
        research: 'Ricerca',
        note: 'Nota',
        memory: 'Memoria',
        task: 'Attività',
    },
} as const satisfies TalosTranslatedMessages<typeof TALOS_EN_RIPRENDI>
