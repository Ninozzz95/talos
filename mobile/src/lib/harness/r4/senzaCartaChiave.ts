/**
 * Telefono 0.1.56: la chiave della riga «Accesso pieno: … senza chiedere», da sola. La lista della chat sta nel pezzo d'avvio e la
 * importa senza portarsi dietro le regole e le parole di `senzaCartaR4.ts` (come `figlieFermateChiave.ts`).
 */
export const TALOS_METADATA_SENZA_CARTA = 'senzaCartaR4'

/** L'evento `talos.senza-carta` già letto (`voceSenzaCartaR4`): solo valori del tipo giusto. */
export interface VoceSenzaCartaR4 {
    idAvviso: string
    genere: 'git' | 'computer-use' | 'fiducia'
    annullato: boolean
    file: string[]
    comando: string
    /** L'id della copia da rimettere; `null` se qui non c'è niente da annullare. */
    annulla: string | null
    testo: string
}
