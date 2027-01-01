/**
 * Riga 316, N1f: «Modifica» di una voce in coda SUL POSTO, sopra la presa del nucleo (`POST /:id/queue/modifica`, azioni `apri`,
 * `rinnova`, `annulla`, `salva`). Modello: `cli/src/tui/queue-edit.ts` del terminale. Una voce alla volta: la presa si prende prima
 * dell'editor, si rinnova finché resta aperto e si lascia comunque si chiuda. Con l'app in secondo piano si lascia anche se l'editor
 * resta: al ritorno si riprende. Qui sta anche il testo scritto e non salvato, che non si perde mai.
 */
import { reactive } from 'vue'
import { statoCodaR4 } from './codaR4'

/** Tre rinnovi dentro il minuto del nucleo, come la pagina del PC e il terminale. */
export const RINNOVO_MODIFICA_MS = 20_000

/** `rottaFile` di `useConversazioneR4`: `null` quando la richiesta non è arrivata. */
export type RichiestaCodaR4 = (metodo: 'POST', coda: string, corpo: Record<string, unknown>) => Promise<{ stato: number; json: unknown } | null>
/** `assente`: il PC di prima, che non conosce l'operazione. `rete`: nessuna risposta, o una che non dice niente della voce. */
export type RifiutoModificaR4 = 'cambiata' | 'sparita' | 'non-tua' | 'altrove' | 'troppo-lunga' | 'vuota' | 'disco' | 'assente' | 'rete'
type Rifiutata = { ok: false; rifiuto: RifiutoModificaR4; revisione?: number }
type Risposta = { ok: true; segno: string | null; revisione?: number; testo: string | null } | Rifiutata

const MOTIVI: Record<string, RifiutoModificaR4> = {
    'queue-changed': 'cambiata', 'queue-message-gone': 'sparita', 'queue-message-not-yours': 'non-tua', 'queue-message-edited-elsewhere': 'altrove',
    'queue-message-too-long-to-edit': 'troppo-lunga', 'queue-message-empty': 'vuota', 'queue-change-not-saved-to-disk': 'disco',
}
const oggetto = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' ? v as Record<string, unknown> : {})

/** Il testo scritto dalla persona: con gli allegati è la bolla, anche vuota; il resto lo tiene il nucleo. */
function testoDellaPersona(coda: unknown, id: string): string | null {
    const voci = oggetto(coda).voci
    const voce = oggetto((Array.isArray(voci) ? voci : []).find((v) => oggetto(v).id === id))
    const bolla = oggetto(voce.bolla).testo
    return typeof bolla === 'string' ? bolla : typeof voce.testo === 'string' ? voce.testo : null
}

function leggiRisposta(risposta: { stato: number; json: unknown } | null, id: string): Risposta {
    if (!risposta) return { ok: false, rifiuto: 'rete' }
    const json = oggetto(risposta.json)
    if (risposta.stato >= 200 && risposta.stato < 300 && json.ok === true) {
        const dati = oggetto(json.data)
        return { ok: true, segno: typeof dati.segno === 'string' ? dati.segno : null, revisione: statoCodaR4(dati.coda).revisione, testo: testoDellaPersona(dati.coda, id) }
    }
    const errore = oggetto(json.error)
    const motivo = typeof errore.reason === 'string' ? errore.reason : ''
    if (Object.hasOwn(MOTIVI, motivo)) return { ok: false, rifiuto: MOTIVI[motivo], revisione: statoCodaR4(errore.coda).revisione }
    const sconosciuta = errore.code === 'UNKNOWN_OPERATION' || errore.code === 'NOT_ALLOWED_REMOTELY'
    return { ok: false, rifiuto: sconosciuta || (!motivo && (risposta.stato === 404 || risposta.stato === 405)) ? 'assente' : 'rete' }
}

interface Presa { chiedi: RichiestaCodaR4; id: string; segno: string | null; revisione: number | undefined; testo: string; daControllare: boolean }
/** `lasciata`: l'editor è stato chiuso prima della risposta, non c'è più niente da dire. */
export type AperturaModificaR4 = { stato: 'presa'; testo: string } | { stato: 'rifiutata'; rifiuto: RifiutoModificaR4 } | { stato: 'lasciata' }

export function creaModificaCodaR4({ revisione, ogniMs = RINNOVO_MODIFICA_MS }: { revisione: () => number | undefined; ogniMs?: number }) {
    let presa: Presa | null = null
    let battito: ReturnType<typeof setInterval> | null = null
    let aperture = 0
    let inSecondoPiano = false
    // una richiesta alla volta: un «Annulla» chiesto durante un salvataggio ne aspetta la risposta. La prima parte subito, non al giro dopo
    let fila: Promise<unknown> = Promise.resolve()
    let inAttesa = 0
    function inFila<T>(lavoro: () => Promise<T>): Promise<T> {
        const turno = inAttesa === 0 ? lavoro() : fila.then(lavoro)
        inAttesa += 1
        fila = turno.catch(() => undefined).then(() => { inAttesa -= 1 })
        return turno
    }
    function ferma(): void {
        if (battito !== null) clearInterval(battito)
        battito = null
    }
    async function chiama(mia: Presa, azione: 'apri' | 'rinnova' | 'annulla' | 'salva', testo?: string): Promise<Risposta> {
        const corpo = { id: mia.id, revisione: mia.revisione, azione, ...(mia.segno ? { segno: mia.segno } : {}), ...(testo === undefined ? {} : { testo }) }
        return leggiRisposta(await mia.chiedi('POST', '/queue/modifica', corpo).catch(() => null), mia.id)
    }
    async function lascia(mia: Presa): Promise<void> {
        if (mia.segno) await chiama(mia, 'annulla') // se non arriva, la presa scade da sola nel nucleo
        mia.segno = null
    }
    async function prendi(mia: Presa): Promise<Risposta> {
        let esito = await chiama(mia, 'apri')
        if (!esito.ok && esito.rifiuto === 'cambiata') {
            // attraverso il ponte il rifiuto non porta la coda: vale quella dell'ultimo annuncio
            const nuova = esito.revisione ?? revisione()
            if (nuova !== undefined && nuova !== mia.revisione) {
                mia.revisione = nuova
                esito = await chiama(mia, 'apri')
            }
        }
        if (esito.ok) {
            mia.segno = esito.segno
            mia.revisione = esito.revisione ?? mia.revisione
            mia.testo = esito.testo ?? mia.testo
        }
        return esito
    }
    /** Riprende una presa lasciata: se intanto il messaggio è stato riscritto altrove, il primo «Salva» lo dice invece di coprirlo. */
    async function riprendi(mia: Presa): Promise<Risposta> {
        const prima = mia.testo
        mia.revisione = revisione() ?? mia.revisione
        const esito = await prendi(mia)
        if (esito.ok && mia.testo !== prima) mia.daControllare = true
        return esito
    }
    /** La presa è tornata: battito vivo, o di nuovo lasciata se l'editor si è chiuso o l'app non si vede. */
    async function tieni(mia: Presa): Promise<void> {
        ferma()
        if (presa !== mia || inSecondoPiano) return lascia(mia)
        const mio: ReturnType<typeof setInterval> = setInterval(() => {
            void inFila(async () => {
                if (presa !== mia || battito !== mio) return
                const esito = await chiama(mia, 'rinnova')
                if (esito.ok) mia.segno = esito.segno ?? mia.segno
                else if (esito.rifiuto !== 'rete' && battito === mio) {
                    ferma() // la presa è persa: il testo resta nell'editor, e «Salva» prova a riprenderla
                    mia.segno = null
                }
            })
        }, ogniMs)
        battito = mio
    }

    function rilascia(): void {
        aperture += 1
        ferma()
        const mia = presa
        presa = null
        if (mia) void inFila(() => lascia(mia))
    }
    function apri(chiedi: RichiestaCodaR4, id: string): Promise<AperturaModificaR4> {
        rilascia()
        const turno = aperture
        return inFila(async (): Promise<AperturaModificaR4> => {
            if (turno !== aperture) return { stato: 'lasciata' }
            const mia: Presa = { chiedi, id, segno: null, revisione: revisione(), testo: '', daControllare: false }
            const esito = await prendi(mia)
            if (!esito.ok) return turno === aperture ? { stato: 'rifiutata', rifiuto: esito.rifiuto } : { stato: 'lasciata' }
            if (turno !== aperture) {
                await lascia(mia)
                return { stato: 'lasciata' }
            }
            presa = mia
            await tieni(mia)
            return turno === aperture ? { stato: 'presa', testo: mia.testo } : { stato: 'lasciata' }
        })
    }
    async function salva(id: string, testo: string): Promise<{ ok: true } | Rifiutata> {
        const mia = presa
        if (!mia || mia.id !== id) return { ok: false, rifiuto: 'rete' }
        return inFila(async () => {
            if (!mia.segno) {
                const ripresa = await riprendi(mia)
                if (!ripresa.ok) return ripresa
                await tieni(mia)
            }
            if (mia.daControllare) {
                mia.daControllare = false
                return { ok: false, rifiuto: 'cambiata' }
            }
            const esito = await chiama(mia, 'salva', testo)
            if (esito.ok || esito.rifiuto === 'sparita') {
                mia.segno = null
                if (presa === mia) {
                    presa = null
                    ferma()
                }
                return esito.ok ? { ok: true } : esito
            }
            if (esito.rifiuto === 'cambiata' && presa === mia) {
                // un'altra finestra ha cambiato la coda: la persona lo legge, e il secondo «Salva» vale
                mia.segno = null
                mia.revisione = esito.revisione ?? revisione()
                if ((await prendi(mia)).ok) await tieni(mia)
            }
            return esito
        })
    }
    /** App in secondo piano: nessun timer e nessuna presa; l'editor resta col suo testo. */
    function sospendi(): void {
        inSecondoPiano = true
        ferma()
        const mia = presa
        if (mia) void inFila(() => lascia(mia))
    }
    function torna(): void {
        inSecondoPiano = false
        const mia = presa
        if (mia) void inFila(async () => {
            if (presa === mia && !mia.segno && (await riprendi(mia)).ok) await tieni(mia)
        })
    }
    /** L'editor non c'è più, e neanche la striscia. */
    function chiudi(): void {
        rilascia()
        aperte.delete(rilascia)
    }
    aperte.add(rilascia)
    return { apri, salva, rilascia, chiudi, sospendi, torna }
}

const aperte = new Set<() => void>()
/** Prima di chiudere il collegamento della sessione: dopo, il rilascio non partirebbe più. */
export function rilasciaModificheR4(): void {
    for (const rilascia of aperte) rilascia()
}

// ---- Il testo scritto e non salvato: sopravvive all'editor, alla striscia e al cambio di chat ----
const bozze = reactive(new Map<string, string>())
const chiave = (sessione: string, id: string) => `${sessione}\n${id}`

export const bozzaModificaR4 = (sessione: string, id: string): string | null => bozze.get(chiave(sessione, id)) ?? null
export function ricordaBozzaModificaR4(sessione: string, id: string, testo: string | null): void {
    if (testo === null) bozze.delete(chiave(sessione, id))
    else bozze.set(chiave(sessione, id), testo)
}
/** Le voci della sessione con un testo non salvato. La striscia resta montata finché ce n'è una, anche a coda vuota. */
export function vociConBozzaR4(sessione: string | null): string[] {
    return sessione ? [...bozze.keys()].filter((k) => k.startsWith(`${sessione}\n`)).map((k) => k.slice(sessione.length + 1)) : []
}
/** Un messaggio già letto: il testo nuovo va nel compositore, sotto quello che c'è. */
export const dopoLaBozzaR4 = (bozza: string, testo: string): string => (bozza.trim() ? `${bozza}\n${testo}` : testo)
