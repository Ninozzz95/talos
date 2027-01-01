import type { TalosMobileInputPart } from '@/lib/chat/attachmentContracts'
import type { TalosChatRepository, TalosLocalChatSession } from '@/repositories/chatRepository'

/** Al posto di una foto che non può uscire il modello legge questa riga: sa che c'era, e perché non la vede. */
export const TALOS_FOTO_FERMA = '[Image not sent: the user does not allow images to leave this device.]'

/** La risposta di uno strumento che avrebbe mandato fuori un'immagine. */
export const talosFotoFerma = () => ({ ok: false as const, code: 'TALOS_IMAGE_EXIT_DENIED', content: TALOS_FOTO_FERMA })

/** Le immagini delle pagine web aperte da uno strumento vengono già da fuori: non sono foto della persona. */
type ConAllegato = Exclude<TalosMobileInputPart, { type: 'text' }>
const eFoto = (pezzo: TalosMobileInputPart): pezzo is Extract<TalosMobileInputPart, { type: 'image' }> =>
    pezzo.type === 'image' && !pezzo.attachmentId.startsWith('web-image:')

/** Dopo una pausa, al posto di una foto che non si riesce a rileggere: non è la scelta della persona, e il modello può dirglielo. */
export const TALOS_FOTO_PERSA = '[Image not sent: it could not be read again after the pause.]'

export const fotoInParole = ({ attachmentId, name, sha256 }: ConAllegato, text: string): TalosMobileInputPart =>
    ({ type: 'document_text', attachmentId, name, mediaType: 'text/plain', sha256, text })

export function mascheraFoto(pezzi: readonly TalosMobileInputPart[]): TalosMobileInputPart[] {
    return pezzi.map((pezzo) => eFoto(pezzo) ? fotoInParole(pezzo, TALOS_FOTO_FERMA) : pezzo)
}

/** Una foto rimessa dopo una pausa: i byte, `fermata` = non può uscire, `null` = non si rilegge. */
export type FotoRipresa = { base64: string; mediaType: string } | { fermata: true } | null

/**
 * Dopo una pausa la foto allegata a un messaggio porta il codice del legame, non quello di un file: si ritrova fra gli allegati della
 * chat, e a dire se può uscire è `pezzi`, la stessa porta di ogni altro invio.
 */
export function creaFotoRipresa(
    repository: Pick<TalosChatRepository, 'listMessages' | 'listSessionAttachmentMessageIds' | 'listMessageAttachments'>,
    sessionId: string,
    pezzi: (messageId: string, righe: Awaited<ReturnType<TalosChatRepository['listMessages']>>) => Promise<TalosMobileInputPart[]>,
): (attachmentId: string) => Promise<FotoRipresa> {
    // Ogni messaggio si rilegge una volta sola, anche con più foto.
    const letti = new Map<string, Promise<TalosMobileInputPart[]>>()
    return async (attachmentId) => {
        for (const messaggio of await repository.listSessionAttachmentMessageIds(sessionId)) {
            if (!(await repository.listMessageAttachments(messaggio)).some((legame) => legame.id === attachmentId)) continue
            if (!letti.has(messaggio)) letti.set(messaggio, repository.listMessages(sessionId).then((righe) => pezzi(messaggio, righe)))
            const pezzo = (await letti.get(messaggio)!).find((uno): uno is ConAllegato => uno.type !== 'text' && uno.attachmentId === attachmentId)
            if (!pezzo) return null
            return pezzo.type === 'image' ? { base64: pezzo.base64, mediaType: pezzo.mediaType } : { fermata: true }
        }
        return null
    }
}

type ConPezzi = { parts?: TalosMobileInputPart[] }
const haFoto = (turno: ConPezzi): boolean => turno.parts?.some(eFoto) ?? false

/** I turni di una richiesta, appena prima che parta. `vietate` si chiede solo se una foto c'è. */
export async function turniCheEscono<T extends ConPezzi>(turni: T[], vietate: () => Promise<boolean>): Promise<T[]> {
    if (!turni.some(haFoto) || !await vietate()) return turni
    return turni.map((turno) => haFoto(turno) ? { ...turno, parts: mascheraFoto(turno.parts!) } : turno)
}

/** `openai:gpt-x` → `openai`. */
const fornitoreDelModello = (id: string | null | undefined): string | null => id?.split(':', 1)[0] || null

/**
 * A chi va la foto: il fornitore, e quando l'indirizzo l'ha scritto la persona anche la sua origine (`ollama@http://192.168.1.20:11434`).
 * Cambiato l'indirizzo il destinatario è un altro. `null` = non si sa, e nessun sì vale per lui.
 */
export function destinatarioDi(fornitore: string | null | undefined, indirizzo: string | null | undefined): string | null {
    if (!fornitore || !indirizzo) return fornitore || null
    try {
        const { origin } = new URL(indirizzo)
        return origin === 'null' ? null : `${fornitore}@${origin}`
    } catch {
        return null
    }
}

/** Il segno di una foto della Libreria mandata da uno strumento: non ha un messaggio suo. */
export const segnoDelFile = (file: string): string => `file:${file}`

type Riga = { id: string; role: string; model_profile_id?: string | null }
type Segni = Record<string, string[]>
const segniDi = (metadata: Readonly<Record<string, unknown>> | undefined): Segni => {
    const segni = metadata?.foto_si
    return segni && typeof segni === 'object' && !Array.isArray(segni) ? segni as Segni : {}
}

/**
 * Con «chiedi» una foto della storia riparte solo verso un destinatario che l'ha già avuta col sì della persona. Lo dicono le righe
 * salvate, anche delle chat vecchie: il modello del messaggio e quello delle sue risposte. Quando il sì arriva e la risposta no
 * («Riprendi» con un altro fornitore) lo dice il segno nella chat. Le righe non sanno l'indirizzo: dove la persona ne ha scritto
 * uno, o la foto è andata a un indirizzo scritto, vale solo il segno.
 */
export function siDellaFoto(
    messageId: string, destinatario: string | null, righe: readonly Riga[], metadata?: Readonly<Record<string, unknown>>,
): boolean {
    if (!destinatario) return false
    const segno = segniDi(metadata)[messageId]
    if (Array.isArray(segno)) {
        if (segno.includes(destinatario)) return true
        if (segno.some((voce) => typeof voce === 'string' && voce.startsWith(`${destinatario}@`))) return false
    }
    if (destinatario.includes('@')) return false
    const inizio = righe.findIndex((riga) => riga.id === messageId)
    if (inizio < 0) return false
    if (fornitoreDelModello(righe[inizio]!.model_profile_id) === destinatario) return true
    for (const riga of righe.slice(inizio + 1)) {
        if (riga.role === 'user') return false
        if (riga.role === 'assistant' && fornitoreDelModello(riga.model_profile_id) === destinatario) return true
    }
    return false
}

/**
 * Scrive il sì con la chat, a partire dal disco: l'altra pagina può aver scritto il suo. Una chat temporanea nell'elenco non c'è: si
 * parte da quella aperta. `null` = la chat non c'è più.
 */
export async function salvaIlSi(
    repository: Pick<TalosChatRepository, 'listSessions' | 'updateSessionMetadata'>,
    sessionId: string, messageId: string, destinatario: string | null, aperta: TalosLocalChatSession | null,
): Promise<TalosLocalChatSession | null> {
    const salvata = (await repository.listSessions()).find((sessione) => sessione.id === sessionId)
        ?? (aperta?.id === sessionId ? aperta : null)
    return salvata ? repository.updateSessionMetadata(sessionId, conIlSi(salvata.metadata, messageId, destinatario)) : null
}

/** I dati della chat con in più il sì di questa foto per questo destinatario. */
export function conIlSi(
    metadata: Readonly<Record<string, unknown>>, messageId: string, destinatario: string | null,
): Record<string, unknown> {
    const segni = segniDi(metadata)
    const prima = Array.isArray(segni[messageId]) ? segni[messageId] : []
    return destinatario
        ? { ...metadata, foto_si: { ...segni, [messageId]: [...new Set([...prima, destinatario])] } }
        : { ...metadata }
}

export type ChiRiceve = 'modello' | 'disegno'

export interface CancelloDegliStrumenti {
    /** «Mai», o una scelta che non si legge. */
    vietate(): Promise<boolean>
    sempre(): boolean
    /** `local` = non esce niente; `null` = non si sa. */
    destinatario(chi: ChiRiceve): string | null
    /** Questa foto è già andata a questo destinatario col sì della persona. */
    giaAvuta(file: string, destinatario: string): Promise<boolean>
    /** La domanda sulle foto. `null` = qui non si può aprire. */
    chiedi(quante: number, chi: ChiRiceve): Promise<boolean | null>
    segna(file: string, destinatario: string): void
}

/**
 * Le foto che uno strumento sta per mandare fuori: `true` = restano qui. Con «chiedi» serve un sì per quella foto e quel destinatario:
 * se manca si apre la domanda, una per volta anche con più strumenti insieme. Un no vale per tutto il giro. Senza foto risponde solo
 * al «mai».
 */
export function creaCancelloDegliStrumenti(
    dati: CancelloDegliStrumenti,
): (chi: ChiRiceve, file?: readonly string[]) => Promise<boolean> {
    const risposte = new Map<string, boolean>()
    let coda: Promise<unknown> = Promise.resolve()
    const restano = async (chi: ChiRiceve, file: readonly string[]): Promise<boolean> => {
        const destinatario = dati.destinatario(chi)
        if (destinatario === 'local') return false
        if (await dati.vietate()) return true
        if (file.length === 0 || dati.sempre()) return false
        if (!destinatario) return true
        const daChiedere: string[] = []
        for (const id of new Set(file)) {
            const risposta = risposte.get(`${destinatario} ${id}`)
            if (risposta === false) return true
            if (!risposta && !await dati.giaAvuta(id, destinatario)) daChiedere.push(id)
        }
        if (daChiedere.length === 0) return false
        const si = await dati.chiedi(daChiedere.length, chi)
        if (si === null) return true
        for (const id of daChiedere) risposte.set(`${destinatario} ${id}`, si)
        // Un «mai» arrivato mentre la domanda era aperta la supera.
        if (!si || await dati.vietate()) return true
        for (const id of daChiedere) dati.segna(id, destinatario)
        return false
    }
    return (chi, file = []) => {
        const esito = coda.then(() => restano(chi, file))
        coda = esito.catch(() => undefined)
        return esito
    }
}
