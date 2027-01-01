/**
 * Riga 316, N1f-P4: la chiave e la forma di «Letto da TALOS alle {ora}», da sole. La lista della chat sta nel pezzo d'avvio e le importa
 * senza portarsi dietro i dizionari (come `fermatoChiave.ts`).
 */
export const TALOS_METADATA_LETTO = 'lettoR4'

export interface VoceLettoR4 {
    /** L'ora in cui TALOS l'ha letto, sull'orologio di chi fa girare il lavoro (il PC, col ponte remoto). */
    alle: string
    /** Quanti messaggi di fila, letti senza che TALOS dicesse niente in mezzo: la riga sta sull'ultimo. */
    quante: number
    /** Falso nella storia rigiocata: il lettore di schermo non annuncia ciò che è già successo. */
    dalVivo: boolean
}
