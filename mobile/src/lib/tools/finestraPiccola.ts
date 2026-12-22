import { z } from 'zod'

/**
 * ⭐ 10/12/2026 (revisione della 0.1.54, nota MEDIO 2, RA6-01 e R84V-04) — LA FINESTRA PICCOLA.
 *
 * Con i nomi e gli schemi del PC, `library_find` e `memory_find` (sempre in vista ai modelli remoti) pesano circa 4,7 kB
 * di schema: su un modello da 4k token il messaggio più gli attrezzi da soli non entravano più, e su «contesto pieno» il
 * riassunto non aveva niente da guadagnare. Il testo del PC resta INTERO per i modelli con una finestra normale; a una
 * finestra piccola (8.192 token o meno: quella del modello, oppure il tetto che il dispositivo ha appena detto) e ai
 * modelli locali va la forma corta: stesso nome, una frase, i soli parametri che servono. L'esecutore resta quello
 * vero: gli argomenti si convalidano sullo schema intero, di cui questo è un sottoinsieme.
 *
 * Il PC fa lo stesso per i modelli locali (`harness-ui/src/kernel/strumenti-da-soli.mjs`, `attivoPerIlModello`: mai a
 * `locale-ospite:`, «lì ogni token pesa»). Caricato a richiesta: fuori dal pezzo d'avvio.
 */
export const TALOS_FINESTRA_PICCOLA_TOKEN = 8_192

export function talosEFinestraPiccola(finestraToken: number | null | undefined): boolean {
    return typeof finestraToken === 'number' && Number.isFinite(finestraToken) && finestraToken > 0
        && finestraToken <= TALOS_FINESTRA_PICCOLA_TOKEN
}

const FORME_CORTE: Readonly<Record<string, { description: string, input: z.ZodTypeAny }>> = Object.freeze({
    library_find: {
        description: 'Find files in the Library, one line each with the id. Without query: most recent first; with query: by words. The first page gives the total.',
        input: z.object({ query: z.string().optional(), limit: z.number().int().min(1).max(100).optional(), cursor: z.string().min(1).max(128).optional() }),
    },
    memory_find: {
        description: 'Find what the user asked TALOS to remember, one line each with the id. Without query: most recent first; with query: by words.',
        input: z.object({ query: z.string().optional(), limit: z.number().int().min(1).max(100).optional(), cursor: z.string().min(1).max(128).optional() }),
    },
})

/**
 * Gli attrezzi per questa finestra: le forme corte a una finestra piccola o a un modello locale (`finestraToken` 0), altrimenti
 * la STESSA lista, testo del PC intero. Gli attrezzi senza forma corta restano lo stesso oggetto.
 */
export function talosAttrezziPerLaFinestra<T extends { name: string }>(attrezzi: readonly T[], finestraToken: number | null | undefined): T[] {
    if (finestraToken !== 0 && !talosEFinestraPiccola(finestraToken)) return attrezzi as T[]
    return attrezzi.map((attrezzo) => {
        const corta = FORME_CORTE[attrezzo.name]
        return corta ? { ...attrezzo, description: corta.description, input: corta.input } : attrezzo
    })
}
