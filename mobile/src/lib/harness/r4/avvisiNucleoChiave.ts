/**
 * Telefono 0.1.57: la chiave delle righe che dicono cinque avvisi del nucleo (`avvisiNucleoR4.ts`), da sola. La lista della chat sta nel
 * pezzo d'avvio e la importa senza portarsi dietro lettura e frasi (come `agenteEsternoChiave.ts`).
 */
export const TALOS_METADATA_AVVISO_NUCLEO = 'avvisoNucleoR4'

/** `chiave`: due eventi con lo stesso tipo e la stessa chiave sono la stessa riga (come sul PC). */
export type VoceAvvisoNucleoR4 = { chiave: string } & (
    | { tipo: 'controllo-spento'; codice: 'compilatore-assente' | 'libreria-assente' | 'errore-interno'; perche: string; percorso: string | null }
    | {
        tipo: 'file-computer-use'
        rimessi: boolean
        copie: boolean
        nonRimessi: boolean
        /** All'avvio la versione cambiata è stata messa da parte; `resta-spento` se l'uso del computer aspetta di essere riacceso. */
        allAvvio: 'resta-spento' | 'spostati' | null
        chiusi: boolean
        /** Quante copie si tengono per file, se le più vecchie sono state tolte. */
        copieTenute: number | null
        testo: string
    }
    | { tipo: 'worktree-da-unire'; ramo: string; percorso: string }
    | { tipo: 'riga-in-attesa'; salvata: boolean; message: string; messageChiave: string | null; messageParams: unknown }
    | {
        tipo: 'journal-riparato'
        fallita: boolean
        errore: string | null
        scrittaAltrove: boolean
        rimesseInOrdine: number | null
        buco: { finoAlGiro: number | null; partiLasciate: number } | null
        righeScartate: number | null
        byteScartati: number | null
        /** Il percorso della copia: come sul PC, si vede solo dopo il tocco su «Dove sta la copia». */
        backup: string | null
    }
)
