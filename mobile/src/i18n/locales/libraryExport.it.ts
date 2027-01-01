import type { TalosTranslatedMessages } from '@/i18n/contracts'
import type { TALOS_EN_LIBRARY_EXPORT } from './libraryExport.en'

/** Le parole del foglio di esportazione e dei documenti e delle rimozioni della Libreria. Inglese: `libraryExport.en.ts`. */
export const TALOS_IT_LIBRARY_EXPORT = {
    export: {
        changeFormat: 'Cambia formato',
        chooseFormat: 'Scegli un formato per generare l’anteprima su questo dispositivo.',
        openChat: 'Apri una conversazione per esportarla.',
        review: 'Controlla il contenuto prima di salvarlo o condividerlo.',
        benchmarkBlocked: 'Per il benchmark serve uno scambio completo con una risposta salvata.',
        jsonSummary: 'Messaggi, attività degli strumenti e fonti.',
        markdownSummary: 'Il testo della chat, anche da copiare.',
        contextSummary: 'Nomi, hash e permessi delle fonti, senza percorsi di archiviazione.',
        benchmarkSummary: 'Per valutare uno scambio completato.',
    },
    library: {
        originalShort: 'Originale',
        pageShort: 'Pagina',
        pdfPageOf: 'Pagina {page} di {pages}',
        copyLinkCount: '{count} link associato a questa copia | {count} link associati a questa copia',
        webUnchanged: 'I siti originali non vengono modificati.',
        deleteLocalCopy: 'La copia verrà rimossa dal dispositivo. Nelle chat resterà solo l’etichetta del file.',
        deleteNamedCopy: 'Elimina il file {name}',
        deleteFileCount: 'Elimina {count} file',
    },
} as const satisfies TalosTranslatedMessages<typeof TALOS_EN_LIBRARY_EXPORT>
