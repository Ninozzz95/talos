/**
 * ⛔ Riga 70 del registro dell'owner: «Mi fido» anche dal telefono (decisione 11/11/2026 13:30) e «Solo per questa chat» su un disco intero
 * o sulla cartella utente (decisione 11/11/2026 16:35, come Claude Code). Il PC trattiene l'Accesso pieno di una chat in una cartella mai
 * chiesta e lo dice nell'istantanea delle impostazioni e nella riga di `GET /sessions` (`session-registry.mjs`, `campiDellaFiducia`):
 * `fiduciaDaChiedere`, `cartellaNonFidata`, `fiduciaSoloConversazione`. Il telefono risponde con `session.folder-trust` (`remoto/operazioni.mjs`
 * `corpoFiduciaDalTelefono`): solo la conversazione e sì o no, più `soloPerLaConversazione` dove la fiducia non si salva. Mai un percorso.
 * La forma è quella del PC (`frontend/src/components/fiducia-cartella.js` `fiduciaDa`), trascritta qui pura.
 */

export interface FiduciaR4 {
    /** Il PC aspetta la risposta della persona: la carta «Ti fidi di questa cartella?». */
    daChiedere: boolean
    /** La persona ha detto No: la chat resta in Chiede prima, e dal telefono non si cambia (lo cambia il PC). */
    nonFidata: boolean
    /** Disco intero o cartella utente: l'unico sì è «solo per questa conversazione», e anche il No vale per lei sola. */
    soloQui: boolean
}

export const FIDUCIA_NESSUNA_R4: FiduciaR4 = Object.freeze({ daChiedere: false, nonFidata: false, soloQui: false })

/** Dall'istantanea o dalla riga dell'elenco del PC; un PC più vecchio, che non lo dice, vale «niente da chiedere». */
export function fiduciaDaFonteR4(fonte: unknown): FiduciaR4 {
    if (!fonte || typeof fonte !== 'object' || Array.isArray(fonte)) return FIDUCIA_NESSUNA_R4
    const f = fonte as Record<string, unknown>
    const nonFidata = f.cartellaNonFidata === true
    return { daChiedere: f.fiduciaDaChiedere === true && !nonFidata, nonFidata, soloQui: f.fiduciaSoloConversazione === true }
}

/** Il corpo della rotta del PC (`/api/v1/folder-trust`) come lo manda il telefono: il ponte remoto lo porta a `session.folder-trust`. */
export function corpoFiduciaR4(sessionId: string, fidata: boolean, soloQui: boolean): { sessionId: string; fidata: boolean; soloPerLaConversazione?: true } {
    return { sessionId, fidata, ...(soloQui ? { soloPerLaConversazione: true as const } : {}) }
}

/** La risposta del PC (`fiduciaPerIlTelefono`): la decisione vera, che può essere quella di un'altra finestra arrivata prima. */
export function fidataDallaRispostaR4(corpo: string, chiesta: boolean): boolean {
    try {
        const dati = (JSON.parse(corpo) as { data?: { fidata?: unknown } }).data
        return typeof dati?.fidata === 'boolean' ? dati.fidata : chiesta
    } catch {
        return chiesta
    }
}
