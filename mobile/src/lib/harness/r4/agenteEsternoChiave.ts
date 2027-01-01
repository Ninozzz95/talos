/**
 * Righe 321 e 322 (owner 30/12/2026): la chiave della riga «TALOS ha passato il compito a Claude, in cloud», da sola. La lista della chat
 * sta nel pezzo d'avvio e la importa senza portarsi dietro nomi e frasi di `agentiEsterniR4.ts` (come `figlieFermateChiave.ts`).
 */
export const TALOS_METADATA_AGENTE_ESTERNO = 'agenteEsternoR4'

/** Una riga per compito passato: l'evento `fine` aggiorna quella del suo `avvio`. Mai un costo in denaro (contratto, «Schermo»). */
export interface VoceAgenteEsternoR4 {
    fase: 'avvio' | 'fine'
    agente: string
    nome: string
    inCloud: boolean
    token: number | null
    /** Come è andata, se il computer lo dice; `null` altrimenti (la frase allora non lo inventa). */
    esito: 'riuscito' | 'fallito' | 'fermato' | null
    sessioneFiglia: string
}
