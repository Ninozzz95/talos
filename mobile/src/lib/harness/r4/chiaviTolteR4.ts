/**
 * T7 (adversarial review, 31/12/2026): a key removed in the app stayed in the encrypted store of the engine. The removal is written
 * down first, then carried out: at once if the engine is on, otherwise at its next use and before anything else (`sincronizzaFornitoreR4`).
 * Only the ids of the providers are written, never a key.
 */
import { talosClienteR4, type TalosR4ClientePonte } from '@/lib/harness/r4/clienteR4'

const SEGNI = 'talos.r4.chiavi-tolte'

function segnate(): string[] {
    try {
        const lette: unknown = JSON.parse(localStorage.getItem(SEGNI) ?? '[]')
        return Array.isArray(lette) ? lette.filter((v): v is string => typeof v === 'string') : []
    } catch { return [] }
}
function scrivi(ids: string[]): void {
    try {
        if (ids.length) localStorage.setItem(SEGNI, JSON.stringify(ids))
        else localStorage.removeItem(SEGNI)
    } catch { /* a storage that does not answer: only the removal with the engine on is left */ }
}
const leva = (id: string): void => { const ids = segnate(); if (ids.includes(id)) scrivi(ids.filter((v) => v !== id)) }

interface Voce { id: string, keyConfigured?: boolean, origineChiave?: string | null }

async function togli(cliente: TalosR4ClientePonte): Promise<void> {
    if (!segnate().length) return
    const elenco = await cliente.richiesta({ metodo: 'GET', percorso: '/api/v1/providers' })
    if (elenco.stato < 200 || elenco.stato >= 300) return
    const voci = (JSON.parse(elenco.corpo) as { data?: { items?: Voce[] } }).data?.items ?? []
    for (const id of segnate()) {
        const voce = voci.find((v) => v.id === id)
        if (voce?.keyConfigured && voce.origineChiave === 'custodia') {
            const r = await cliente.richiesta({ metodo: 'POST', percorso: `/api/v1/providers/${encodeURIComponent(id)}/key/remove`, corpo: '{}' })
            // refused: it stays written down for the next use, and does not stop the other providers
            if (r.stato < 200 || r.stato >= 300) continue
        }
        // while the key store is still removing it the mark stays: the app may die before it has finished
        if (!inCorso.has(id)) leva(id)
    }
}

/** The providers whose key is leaving the key store of the app right now, each with its removal. */
const inCorso = new Map<string, Promise<void>>()

/** One at a time, deliveries and removals together: the last word in the store of the engine is the last decision of the person. */
let ultima: Promise<unknown> = Promise.resolve()
export function inCodaR4<T>(lavoro: () => Promise<T>): Promise<T> {
    const mio = ultima.then(lavoro)
    ultima = mio.catch(() => {})
    return mio
}

/** A removal of this provider is written down and not carried out yet: no old key is delivered in the meantime. */
export const chiaveTolta = (id: string): boolean => segnate().includes(id)

/** Before any use of the engine. */
export const chiaviTolteR4 = (cliente: TalosR4ClientePonte): Promise<void> => inCodaR4(() => togli(cliente))

/**
 * A NEW key of this provider was saved in the app: its old removal no longer counts. A use never calls this. While a removal is still
 * under way the mark is not touched: the copy of the engine leaves first, then the new key is delivered at its first use. Who waits
 * for the answer goes on after that removal, so «removed» is not the last thing the screen says.
 */
export function chiaveSalvataR4(id: string): Promise<void> | undefined {
    const togliendo = inCorso.get(id)
    if (togliendo) return togliendo.catch(() => {})
    leva(id)
}

/** The bridge stopped waiting (`talosBridgeCall`): the phone may still carry it out. Every other failure is a refusal. */
const senzaEsito = (guasto: unknown): boolean => /_TIMEOUT$/u.test(String((guasto as Error | null)?.message))

/**
 * The person removes the key of this provider: written down first, then `dalPortachiavi`, then the copy of the engine (not waited for,
 * and an engine that is off is not started). An app killed in the middle finds the mark at the next use of the engine.
 */
export function togliChiaveR4(id: string, dalPortachiavi: () => Promise<void>): Promise<void> {
    const giaSegnata = chiaveTolta(id)
    scrivi([...new Set([...segnate(), id])])
    const finita = (): void => { if (inCorso.get(id) === mia) inCorso.delete(id) }
    const mia: Promise<void> = Promise.resolve().then(dalPortachiavi).then(() => {
        finita()
        void chiaviTolteR4(talosClienteR4()).catch(() => {})
    }, (guasto: unknown) => {
        finita()
        // refused: the key is still there, nothing was removed. Outcome unknown: the mark stays; at the next use the copy leaves the
        // engine, and a key that is still in the key store is read again and delivered
        if (!giaSegnata && !senzaEsito(guasto)) leva(id)
        throw guasto
    })
    inCorso.set(id, mia)
    return mia
}
