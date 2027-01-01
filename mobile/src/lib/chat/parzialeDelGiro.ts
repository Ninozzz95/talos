import type { TalosChatRepository, TalosPartialReplyFound } from '@/repositories/chatRepository'

/**
 * Riga 319, punto 1: la risposta mentre arriva va sul disco, così un'app chiusa da Android o un telefono spento non la perdono.
 * Una scrittura al più ogni 3 secondi e solo se è arrivato del testo (20 al minuto al massimo), più una quando l'app va in
 * secondo piano. Il giro non la aspetta mai mentre scorre, e una scrittura fallita non lo ferma.
 */
export const TALOS_PARZIALE_OGNI_MS = 3_000
/** Un disco che rifiuta tre volte di fila rifiuterà anche la quarta: per questo giro si smette. */
const ERRORI_DI_FILA = 3

export interface ContenutoDelParziale {
    content: string
    metadata: Record<string, unknown>
}

export interface ParzialeDelGiro {
    /** È arrivato qualcosa: si scrive entro 3 secondi. */
    tocca(): void
    /**
     * Prima della riga finale: da qui non parte più nessuna scrittura e quella già partita è finita. Il parziale lo toglie la
     * riga finale, nella sua transazione; `butta` è per il giro che si chiude senza scriverne una.
     */
    chiudi(butta?: boolean): Promise<void>
    /** Il giro è finito e la sua riga è sul disco: da qui un parziale rimasto in questa chat è di un giro morto. */
    lascia(): void
}

/**
 * L'app e la barra sono due WebView con lo stesso archivio e due negozi: nessuna delle due vede il giro dell'altra. Il segno che un
 * giro è vivo è una Web Lock col nome della chat, tenuta finché la riga finale è scritta: il browser la toglie da solo quando la
 * pagina o il processo muoiono. L'ora dell'ultima scrittura non basterebbe (un attrezzo lento tace per minuti). Una WebView
 * senza Web Locks (prima della 69) non ha il segno: lì ogni parziale trovato all'apertura conta come morto.
 */
const serrature = (): LockManager | undefined => (typeof navigator === 'undefined' ? undefined : navigator.locks)
const giroDi = (sessionId: string): string => `talos-partial:${sessionId}`

function segnaVivo(sessionId: string): () => void {
    let lascia: () => void = () => undefined
    const finito = new Promise<void>((risolvi) => { lascia = risolvi })
    void serrature()?.request(giroDi(sessionId), { mode: 'shared' }, () => finito).catch(() => undefined)
    return lascia
}

export function seguiParziale(opzioni: {
    repository: Pick<TalosChatRepository, 'savePartialReply' | 'listPartialReplies'>
    sessionId: string
    userMessageId: string
    modelProfileId: string | null
    now: () => string
    /** Ciò che lascerebbe uno Stop adesso; `null` se non c'è ancora niente. */
    contenuto: () => Promise<ContenutoDelParziale | null>
}): ParzialeDelGiro {
    let timer: ReturnType<typeof setTimeout> | null = null
    let inCorso: Promise<void> | null = null
    let chiuso = false
    let daScrivere = false
    let subito = false
    let ultimo = ''
    let errori = 0
    const lascia = segnaVivo(opzioni.sessionId)

    function fermaTimer(): void {
        if (timer !== null) clearTimeout(timer)
        timer = null
    }

    function arma(): void {
        if (chiuso || inCorso || timer !== null || errori >= ERRORI_DI_FILA) return
        timer = setTimeout(scrivi, TALOS_PARZIALE_OGNI_MS)
    }

    async function salva(testoNuovo: boolean): Promise<void> {
        try {
            if (!testoNuovo) {
                // Nessun testo nuovo (un attrezzo lungo): si guarda solo se un'altra riga della chat ha tolto il parziale.
                const suDisco = (await opzioni.repository.listPartialReplies()).some((p) => p.session_id === opzioni.sessionId)
                errori = 0 // tre di FILA: una lettura riuscita dice che il disco risponde
                if (suDisco) return
                ultimo = ''
            }
            const parte = await opzioni.contenuto()
            const firma = parte ? JSON.stringify(parte) : ''
            if (chiuso || firma === ultimo) return
            await opzioni.repository.savePartialReply(opzioni.sessionId, opzioni.userMessageId,
                parte && { ...parte, model_profile_id: opzioni.modelProfileId, created_at: opzioni.now() })
            ultimo = firma
            errori = 0
        } catch {
            errori += 1
            daScrivere = true // ciò che non è arrivato sul disco si riprova allo scatto dopo, anche se il modello tace
        }
    }

    function scrivi(): void {
        fermaTimer()
        if (chiuso || inCorso || (!daScrivere && !ultimo) || errori >= ERRORI_DI_FILA) return
        const testoNuovo = daScrivere
        daScrivere = false
        subito = false
        inCorso = salva(testoNuovo).then(() => {
            inCorso = null
            if (daScrivere && subito) scrivi()
            else if (daScrivere || ultimo) arma()
        })
    }

    function nascosta(): void {
        if (document.visibilityState !== 'hidden') return
        subito = true
        scrivi()
    }
    if (typeof document !== 'undefined') document.addEventListener('visibilitychange', nascosta)

    return {
        tocca() {
            daScrivere = true
            arma()
        },
        async chiudi(butta = false) {
            chiuso = true
            fermaTimer()
            if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', nascosta)
            await inCorso
            if (butta && ultimo) await opzioni.repository.savePartialReply(opzioni.sessionId, opzioni.userMessageId, null).catch(() => undefined)
        },
        lascia,
    }
}

/** I giri ancora vivi, di qualunque schermata: si chiede PRIMA di leggere i parziali, così uno finito nel mezzo non si vede più. */
async function giriVivi(): Promise<Set<string>> {
    const stato = await serrature()?.query()
    return new Set([...stato?.held ?? [], ...stato?.pending ?? []].map((serratura) => serratura.name ?? ''))
}

/**
 * Ogni parziale il cui giro è morto diventa la risposta interrotta che avrebbe lasciato uno Stop (`metadata.interrupted`), con l'ora
 * dell'ultimo testo salvato: tutti all'apertura dell'app, quello di `sessionId` prima di una domanda nuova in quella chat. La riga
 * nuova e la fine del parziale stanno nella stessa transazione (`appendMessage`). Una schermata alla volta, o due lo
 * trasformerebbero due volte. Uno che non si riesce a scrivere non ferma gli altri e resta sul disco: `false` dice che ce n'è uno.
 */
export async function riprendiParziali(
    repository: Pick<TalosChatRepository, 'listPartialReplies'>,
    salva: (parziale: TalosPartialReplyFound) => Promise<unknown>,
    sessionId?: string,
): Promise<boolean> {
    const converti = async (): Promise<boolean> => {
        let tutti = true
        const vivi = await giriVivi()
        for (const parziale of await repository.listPartialReplies()) {
            if (sessionId !== undefined && parziale.session_id !== sessionId) continue
            if (vivi.has(giroDi(parziale.session_id))) continue
            await salva(parziale).catch(() => { tutti = false })
        }
        return tutti
    }
    // Un'altra schermata sospesa da Android non deve bloccare l'apertura né l'invio: dopo 2 secondi si rinuncia al turno.
    const attesa = new AbortController()
    const timer = setTimeout(() => attesa.abort(), 2_000)
    let fatti = false
    try {
        fatti = await (serrature()?.request('talos-partials', { signal: attesa.signal }, converti) ?? converti())
    } catch {
        // I parziali restano sul disco.
    } finally {
        clearTimeout(timer)
    }
    // La riga che sta per entrare in quella chat cancellerebbe il parziale: un secondo tentativo, anche senza il turno.
    return fatti || sessionId === undefined ? fatti : converti().catch(() => false)
}
