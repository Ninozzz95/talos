/**
 * ⭐ Riga 300 (Pad 08/12/2026, D3): la sequenza del turno come la chat la tiene sul disco, per il dettaglio di ogni passo. Un modulo
 * suo, caricato al salvataggio (`talosMetadataDellaSequenza`), perché le maschere dei segreti non pesino sull'avvio della chat.
 */
import { oscuraFormeDiSegreto, oscuraPerStruttura } from '../../../../harness-ui/src/forme-di-segreto.mjs'
import { talosRisultatoSenzaInvolucro, type TalosSegmentoDelTurno } from '@/lib/chat/sequenzaDelTurno'

/**
 * Riga 300 (Pad 08/12/2026, D3): quanto la chat tiene sul disco per il dettaglio di un passo. Il risultato è quello che lo strumento
 * ha restituito, senza l'involucro scritto per il modello e coi segreti oscurati; oltre i tetti si tiene l'inizio, e lo si dice.
 * Gli argomenti troppo lunghi per restare un JSON intero non si salvano: la riga ha già il suo dettaglio.
 */
export const TALOS_TETTO_RISULTATO_SALVATO = 4000
export const TALOS_TETTO_ARGOMENTI_SALVATI = 2000

/** Il risultato di un attrezzo della chat come lo vede la persona: senza l'involucro per il modello, coi segreti oscurati. */
export function talosRisultatoPerLaPersona(contenuto: string): string {
    return oscuraFormeDiSegreto(talosRisultatoSenzaInvolucro(contenuto)) as string
}

function argomentiPerIlDisco(grezzi: unknown): string | undefined {
    // a provider hands the arguments as JSON text; a test double (or a future adapter) may hand the object itself
    if (typeof grezzi === 'string' ? !grezzi.trim() : !grezzi || typeof grezzi !== 'object') return undefined
    try {
        const testo = JSON.stringify(oscuraPerStruttura(typeof grezzi === 'string' ? JSON.parse(grezzi) : grezzi))
        return testo.length <= TALOS_TETTO_ARGOMENTI_SALVATI ? testo : undefined
    } catch {
        return undefined
    }
}

/** La sequenza della CHAT pronta per il disco: `finita` è solo della vista dal vivo, il corpo dei passi entro i suoi tetti. */
export function talosSequenzaPerIlDisco(segmenti: readonly TalosSegmentoDelTurno[]): TalosSegmentoDelTurno[] {
    return segmenti.map((segmento) => (segmento.tipo !== 'attrezzi' ? segmento : {
        tipo: 'attrezzi',
        attrezzi: segmento.attrezzi.map(({ finita: _finita, argomenti, risultato, ...resto }) => {
            const argomentiSalvati = argomentiPerIlDisco(argomenti)
            const testo = risultato ? talosRisultatoPerLaPersona(risultato.contenuto) : undefined
            const contenuto = testo !== undefined && testo.length > TALOS_TETTO_RISULTATO_SALVATO ? `${testo.slice(0, TALOS_TETTO_RISULTATO_SALVATO)}\n…` : testo
            return {
                ...resto,
                ...(argomentiSalvati ? { argomenti: argomentiSalvati } : {}),
                ...(contenuto !== undefined ? { risultato: { contenuto } } : {}),
            }
        }),
    }))
}
