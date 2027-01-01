/**
 * Riga 316, N1f-P3: «Sposta su» e «Sposta giù», sopra `POST /:id/queue/riordina {revisione, ids}` del nucleo, che vuole TUTTI i messaggi
 * della persona nell'ordine nuovo; le altre voci restano al loro posto. Un tocco, una richiesta, mai ritentata da sola: a coda cambiata
 * la persona deve rivedere l'ordine. Quello a schermo resta sempre la coda annunciata dal PC.
 */
import { shallowRef, watch } from 'vue'
import { statoCodaR4, type StatoCodaR4 } from './codaR4'
import type { RichiestaCodaR4 } from './modificaCodaR4'

/** Dopo il sì, quanto si aspetta la coda annunciata prima di riaccendere i bottoni. */
export const ATTESA_CODA_SPOSTATA_MS = 2_000

export type VersoCodaR4 = 'su' | 'giu'
/** `rete`: nessuna risposta, il PC di prima, o un motivo che non dice niente alla persona. */
export type RifiutoSpostaR4 = 'cambiata' | 'sparita' | 'non-tua' | 'disco' | 'rete'
/** `posizione` 0: spostata, ma la coda nuova non è arrivata o il messaggio non aspetta più. `lasciata`: non c'è niente da dire. */
export type EsitoSpostaR4 = { stato: 'spostata'; posizione: number; totale: number } | { stato: 'rifiutata'; rifiuto: RifiutoSpostaR4 } | { stato: 'lasciata' }

const MOTIVI: Record<string, RifiutoSpostaR4> = {
    'queue-changed': 'cambiata', 'queue-order-incomplete': 'cambiata', 'queue-message-gone': 'sparita',
    'queue-message-not-yours': 'non-tua', 'queue-change-not-saved-to-disk': 'disco',
}
const oggetto = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' ? v as Record<string, unknown> : {})
const uguali = (a: readonly string[], b: readonly string[]) => a.length === b.length && a.every((id, i) => id === b[i])

/** I messaggi della persona, nell'ordine della coda; un'origine sconosciuta non è la persona. */
const dellaPersona = (coda: StatoCodaR4): string[] => coda.voci.flatMap((v) => (v.id && !v.origine ? [v.id] : []))
/** Quelli che si possono spostare: nessuno col PC di prima (coda senza `revisione`) o quando ce n'è uno solo. */
export function idsSpostabiliR4(coda: StatoCodaR4): string[] {
    const ids = dellaPersona(coda)
    return coda.revisione !== undefined && ids.length > 1 ? ids : []
}

/** `coda`, `sessione` e `richiesta` sono quelle di adesso: si leggono a ogni uso. */
export function creaSpostaCodaR4({ coda, sessione, richiesta, attesaMs = ATTESA_CODA_SPOSTATA_MS }: {
    coda: () => StatoCodaR4; sessione: () => string | null; richiesta: () => RichiestaCodaR4; attesaMs?: number
}) {
    const inCorso = shallowRef<{ sessione: string } | null>(null)
    let smettiDiAspettare: (() => void) | null = null
    let chiusa = false

    /** La coda annunciata con quella revisione, o una più nuova. */
    function aspettaLaCoda(revisione: number, sua: string): Promise<void> {
        const finita = () => sessione() !== sua || (coda().revisione ?? 0) >= revisione
        if (finita()) return Promise.resolve()
        return new Promise((risolvi) => {
            const fine = () => {
                clearTimeout(timer)
                smetti()
                smettiDiAspettare = null
                risolvi()
            }
            const timer = setTimeout(fine, attesaMs)
            const smetti = watch(finita, (si) => { if (si) fine() }, { flush: 'sync' })
            smettiDiAspettare = fine
        })
    }

    async function sposta(id: string, verso: VersoCodaR4): Promise<EsitoSpostaR4> {
        const sua = sessione()
        const ids = idsSpostabiliR4(coda())
        const da = ids.indexOf(id)
        const a = verso === 'su' ? da - 1 : da + 1
        if (chiusa || !sua || inCorso.value?.sessione === sua || da < 0 || a < 0 || a >= ids.length) return { stato: 'lasciata' }
        const mia = { sessione: sua }
        inCorso.value = mia
        const revisione = coda().revisione!
        const ordine = [...ids]
        ordine[da] = ids[a]
        ordine[a] = id
        const altrove = () => chiusa || sessione() !== sua
        try {
            const risposta = await richiesta()('POST', '/queue/riordina', { revisione, ids: ordine }).catch(() => null)
            if (altrove()) return { stato: 'lasciata' }
            const json = oggetto(risposta?.json)
            const riuscita = Boolean(risposta && risposta.stato >= 200 && risposta.stato < 300 && json.ok === true)
            if (riuscita) {
                const nuova = statoCodaR4(oggetto(json.data).coda).revisione
                if (nuova !== undefined) await aspettaLaCoda(nuova, sua)
                if (altrove()) return { stato: 'lasciata' }
            }
            const adesso = dellaPersona(coda())
            const arrivata = (coda().revisione ?? 0) > revisione
            if (!riuscita) {
                const motivo = oggetto(json.error).reason
                const rifiuto = typeof motivo === 'string' && Object.hasOwn(MOTIVI, motivo) ? MOTIVI[motivo] : 'rete'
                // la risposta si è persa, ma la coda annunciata ha già l'ordine chiesto: il PC l'aveva spostato
                if (rifiuto !== 'rete' || !arrivata || !uguali(adesso, ordine)) return { stato: 'rifiutata', rifiuto }
            }
            return { stato: 'spostata', posizione: arrivata ? adesso.indexOf(id) + 1 : 0, totale: adesso.length }
        } finally {
            if (inCorso.value === mia) inCorso.value = null
        }
    }

    return {
        /** Una richiesta di QUESTA chat è in viaggio, o la sua coda nuova non è ancora arrivata. */
        inViaggio: () => inCorso.value !== null && inCorso.value.sessione === sessione(),
        sposta,
        chiudi(): void {
            chiusa = true
            smettiDiAspettare?.()
        },
    }
}
