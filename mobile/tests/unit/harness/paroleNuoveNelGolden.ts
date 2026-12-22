/**
 * Nucleo 0.2.9 (pezzo 6): i golden li ha calcolati il codice del desktop a un commit vecchio e restano com'erano, regole e ordine
 * compresi. Da allora il desktop ha cambiato alcune PAROLE («attrezzo» → «strumento», «worktree» → «albero di lavoro»): ogni prova
 * dichiara le coppie vecchia → nuova che si aspetta, e tutto il resto deve tornare alla lettera.
 * Una coppia che non trova niente ferma la prova: l'elenco non può diventare più largo del necessario.
 */
export function conLeParoleNuove<T>(atteso: T, coppie: readonly (readonly [vecchia: string, nuova: string])[]): T {
    const usate = new Set<string>()
    const passa = (v: unknown): unknown => {
        if (typeof v === 'string') {
            return coppie.reduce((s, [vecchia, nuova]) => {
                if (!s.includes(vecchia)) return s
                usate.add(vecchia)
                return s.replaceAll(vecchia, () => nuova)
            }, v)
        }
        if (Array.isArray(v)) return v.map(passa)
        if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, passa(x)]))
        return v
    }
    const uscita = passa(atteso) as T
    const inutili = coppie.filter(([vecchia]) => !usate.has(vecchia)).map(([vecchia]) => vecchia)
    if (inutili.length) throw new Error(`parole che il golden non contiene: ${inutili.join(' | ')}`)
    return uscita
}
