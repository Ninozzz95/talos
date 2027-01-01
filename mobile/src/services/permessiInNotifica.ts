/**
 * Riga 343: quando un permesso che aspetta sta in tendina e quando no. Le regole, senza telefono e senza Vue; i collegamenti
 * stanno in `permessiInNotificaTelefono.ts`. In questa versione l'avviso non decide niente: porta alla chat, dove c'è la scheda.
 */
export interface TalosRigaInAttesa {
    readonly request_id: string
    readonly session_id: string
    readonly title: string
    readonly session_title: string
}

export interface TalosPortaPermessi {
    righe(): readonly TalosRigaInAttesa[]
    /** TALOS è davanti alla persona: la scheda si vede già, un avviso sarebbe un doppione. */
    davanti(): boolean
    mostra(riga: TalosRigaInAttesa): Promise<void>
    togli(id: string): Promise<void>
}

export function createTalosPermessiInNotifica(porta: TalosPortaPermessi): { aggiorna(): Promise<void> } {
    const mostrate = new Set<string>()
    let coda: Promise<void> = Promise.resolve()

    async function rifai(): Promise<void> {
        const righe = porta.davanti() ? [] : porta.righe()
        for (const id of [...mostrate]) {
            if (righe.some((riga) => riga.request_id === id)) continue
            mostrate.delete(id)
            await porta.togli(id)
        }
        for (const riga of righe) {
            // Una volta sola per richiesta: chi scarta l'avviso non se lo ritrova.
            if (mostrate.has(riga.request_id)) continue
            mostrate.add(riga.request_id)
            await porta.mostra(riga)
        }
    }

    // In fila: una risposta data mentre l'avviso sta partendo lo toglie DOPO che è partito, mai prima.
    return { aggiorna: () => (coda = coda.then(rifai).catch(() => {})) }
}
