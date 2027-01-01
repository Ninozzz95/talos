/**
 * Un documento di Preferences scritto da PIÙ pagine: l'app e la barra (`TalosBarraActivity`) sono due WebView dello stesso
 * processo, ognuna con la sua copia in memoria. Chi salvava riscriveva tutto dalla propria copia e cancellava le scelte
 * dell'altra: un «mai» tornava «chiedi», un permesso revocato tornava valido.
 *
 * Qui ogni scrittura rilegge il disco, ci applica sopra SOLO ciò che questa pagina ha cambiato, e scrive. La stessa rilettura,
 * senza scrivere, serve a chi deve decidere su un permesso.
 *
 * Atomicità fra le due pagine: Web Locks (stesso processo del browser, stessa origine). Se la WebView non li ha, o il lucchetto
 * non arriva, si scrive lo stesso: fra lettura e scrittura non c'è altro che calcolo, quindi la finestra è una andata sul ponte.
 */
import { ref } from 'vue'
import { Preferences } from '@capacitor/preferences'
import type { TalosMobileModelLabPreferences } from '@/lib/modelLabContracts'
import { talosBridgeCall } from '@/lib/talosBridge'

type Voci = Record<string, unknown>

const eVoci = (valore: unknown): valore is Voci =>
    typeof valore === 'object' && valore !== null && !Array.isArray(valore)

export function uguali(a: unknown, b: unknown): boolean {
    if (Object.is(a, b)) return true
    if (Array.isArray(a) && Array.isArray(b)) return a.length === b.length && a.every((voce, i) => uguali(voce, b[i]))
    if (!eVoci(a) || !eVoci(b)) return false
    const chiavi = Object.keys(a)
    return chiavi.length === Object.keys(b).length && chiavi.every((k) => Object.hasOwn(b, k) && uguali(a[k], b[k]))
}

export interface RegoleDiFusione {
    /** Quanti piani di oggetti si fondono voce per voce; oltre, una voce si prende intera. */
    livelli?: number
    /** `mio` è la tabella intera: una voce che la pagina vedeva e che qui manca è stata tolta dalla persona. */
    intera?: boolean
    /** Per le voci di sicurezza, i valori dal più prudente al meno prudente. */
    prudenza?: Readonly<Record<string, readonly unknown[]>>
}

/**
 * Fonde ciò che la persona ha cambiato QUI (`mio`, rispetto a `visto`) su ciò che c'è sul disco.
 *
 * - Voce uguale a quella che la pagina mostrava: non è una scelta, resta il disco. Fa eccezione un «mai» ritoccato mentre
 *   l'altra pagina ha riaperto: se la voce ha un ordine di prudenza ed è più prudente del disco, vale. Accanto a voci cambiate
 *   una voce uguale arriva solo perché la pagina passa il record intero, e non è stata toccata.
 * - Voce cambiata solo qui: vale questa.
 * - Voce cambiata qui E dall'altra pagina, in due modi diversi: non si sa quale gesto conti. Se la voce ha un ordine di prudenza
 *   vince la più prudente: chiedere una volta di troppo si ripara con un tocco, un permesso rimasto aperto no. Le altre voci
 *   seguono l'ultimo gesto, che è questo.
 *
 * `visto` assente = la pagina non ha mai letto il disco: tutto ciò che passa in `mio` è una scelta.
 */
export function fondiScelte(visto: object | undefined, mio: object, disco: object, regole: RegoleDiFusione = {}): Voci {
    const { livelli = 1, intera = false, prudenza } = regole
    if (intera && visto && uguali(visto, disco)) return { ...mio }
    const prima = visto as Voci | undefined
    const esito = new Map<string, unknown>(Object.entries(disco))
    const comePrima = (k: string, valore: unknown) => prima !== undefined && Object.hasOwn(prima, k) && uguali(valore, prima[k])
    const ritocco = Object.entries(mio).every(([k, valore]) => comePrima(k, valore))
    for (const [k, valore] of Object.entries(mio)) {
        const c_era = prima !== undefined && Object.hasOwn(prima, k)
        const altrove = esito.get(k)
        const ordine = prudenza?.[k]
        if (comePrima(k, valore) && !(ritocco && ordine)) continue
        if (livelli > 1 && eVoci(valore) && eVoci(altrove)) {
            const sotto = c_era && eVoci(prima[k]) ? prima[k] : undefined
            esito.set(k, fondiScelte(sotto, valore, altrove, { ...regole, livelli: livelli - 1 }))
        } else if (ordine && c_era && !uguali(altrove, prima[k]) && ordine.includes(altrove) && ordine.includes(valore)) {
            esito.set(k, ordine.indexOf(altrove) < ordine.indexOf(valore) ? altrove : valore)
        } else {
            esito.set(k, valore)
        }
    }
    if (intera && prima) for (const k of Object.keys(prima)) if (!Object.hasOwn(mio, k)) esito.delete(k)
    return Object.fromEntries(esito)
}

/**
 * Model Lab arriva sempre intero dalla pagina: si fonde riga per riga, e una riga tolta qui resta tolta. Una regolazione
 * (`model_overrides`) si fonde anche campo per campo; un modello, le attese di un fornitore e l'esito di una prova sono un tutt'uno.
 */
export function fondiModelLab(
    visto: TalosMobileModelLabPreferences | undefined,
    mio: TalosMobileModelLabPreferences,
    disco: TalosMobileModelLabPreferences,
): Voci {
    const perId = (tabella: TalosMobileModelLabPreferences | undefined) =>
        tabella && Object.fromEntries(tabella.manual_models.map((modello) => [modello.id, modello]))
    const righe = (tabella: 'model_overrides' | 'provider_runtime' | 'probe_results', livelli = 1) =>
        fondiScelte(visto?.[tabella], mio[tabella], disco[tabella], { intera: true, livelli })
    return {
        ...disco,
        manual_models: Object.values(fondiScelte(perId(visto), perId(mio)!, perId(disco)!, { intera: true })),
        model_overrides: righe('model_overrides', 2),
        provider_runtime: righe('provider_runtime'),
        probe_results: righe('probe_results'),
    }
}

/** Oltre questo tempo un lucchetto fermo nell'altra pagina non blocca più il salvataggio della persona. */
const ATTESA_LUCCHETTO_MS = 3_000
/** Una lettura più lenta di così non è più «adesso»: la pagina può essersi fermata, e l'altra aver salvato senza lucchetto. */
const LETTURA_FRESCA_MS = 1_000
/** Riletture prima di scrivere; oltre, la persona non aspetta più. */
const RILETTURE_MASSIME = 5

async function colLucchetto<T>(nome: string, opera: () => Promise<T>): Promise<T> {
    const lucchetti = globalThis.navigator?.locks
    if (!lucchetti) return opera()
    let entrato = false
    const attesa = new AbortController()
    const scadenza = setTimeout(() => attesa.abort(), ATTESA_LUCCHETTO_MS)
    try {
        return await lucchetti.request(nome, { signal: attesa.signal }, () => {
            entrato = true
            clearTimeout(scadenza)
            return opera()
        }) as T
    } catch (errore) {
        // Un errore di `opera` è suo e non si riprova: solo un lucchetto mai preso lascia passare.
        if (entrato) throw errore
        return opera()
    } finally {
        clearTimeout(scadenza)
    }
}

function documentoDi(testo: string | null): Voci | null {
    try {
        const letto: unknown = JSON.parse(testo ?? 'null')
        return eVoci(letto) ? letto : null
    } catch {
        return null
    }
}

export type Piano<S, T> = {
    overrides: Partial<S>
    /** Chiavi del documento che non sono preferenze (i segni delle ripuliture), nella stessa scrittura. */
    segni?: Voci
    result?: T
    /** Da fare nel lucchetto, prima di scrivere: se non riesce, sul disco non cambia niente. */
    prima?: () => void
} | null

export function creaDocumentoCondiviso<S extends object>(opzioni: {
    chiave: string
    /** Lo stato reattivo da tenere aggiornato, appena creato da `leggi(null)`. */
    stato: S
    leggi: (testo: string | null) => S
    /** Il documento intero da scrivere: `grezzo` è il disco di adesso, `toccate` le sezioni cambiate da questa scrittura. */
    componi: (grezzo: Voci, testo: string | null, prossimo: S, toccate: ReadonlySet<string>) => Voci
    /** Da dove si riparte quando le scelte ci sono ma non si leggono: chiuso ciò che la persona poteva aver chiuso. */
    prudente: (s: S) => S | Promise<S>
}) {
    const { chiave, stato, leggi, componi, prudente } = opzioni
    type Voce = { build: (s: S) => Piano<S, unknown>; mostra: boolean }

    /** `undefined` = nessuna lettura riuscita finora. */
    let testo: string | null | undefined
    let grezzo: Voci = {}
    let confermato = leggi(null)
    let pubblicato = confermato
    /** Un testo che non è un documento: prima di scriverci sopra se ne tiene una copia. */
    let rovinato: string | null = null
    /** Reattivo: il blocco chiuso perché le scelte non si leggevano si riapre quando arrivano. */
    const lette = ref(false)
    let coda: Promise<void> = Promise.resolve()
    const inCoda: Voce[] = []
    let ascolto: AbortController | null = null

    function inFila<T>(opera: () => Promise<T>): Promise<T> {
        const esito = coda.then(opera)
        coda = esito.then(() => undefined, () => undefined)
        return esito
    }

    function con(voci: readonly Voce[]): S {
        let prossimo = confermato
        for (const voce of voci) {
            try {
                prossimo = { ...prossimo, ...voce.build(prossimo)?.overrides }
            } catch { /* la dirà il suo turno, a chi l'ha chiesta */ }
        }
        return prossimo
    }

    function pubblica(): void {
        const prossimo = con(inCoda.filter((voce) => voce.mostra))
        for (const k of Object.keys(prossimo) as (keyof S)[]) {
            if (!uguali(prossimo[k], pubblicato[k])) stato[k] = prossimo[k]
        }
        pubblicato = prossimo
    }

    async function leggiIlDisco(): Promise<void> {
        const { value } = await talosBridgeCall('TALOS_SETTINGS_HYDRATE', () => Preferences.get({ key: chiave }))
        const letto = value ?? null
        rovinato = null
        if (letto !== testo) {
            const documento = documentoDi(letto)
            if (letto !== null && !documento) rovinato = letto
            // Un testo rovinato non dice niente sulle scelte: chi le ha già lette le tiene, e la prossima scrittura lo ripara.
            // Chi non le ha mai lette non le conosce: riparte dai valori prudenti, mai da quelli di serie che le allargherebbero.
            if (rovinato !== null) {
                const chiuso = testo === undefined ? await prudente(leggi(null)) : null
                // Nell'attesa una scrittura può aver messo a posto il disco: allora vale quello.
                if (chiuso && testo === undefined) confermato = chiuso
                return pubblica()
            }
            testo = letto
            grezzo = documento ?? {}
            confermato = leggi(letto)
        }
        pubblica()
        lette.value = true
    }

    // R1-6: fenced — a hung Preferences bridge must reject, not freeze.
    const metti = (key: string, value: string) =>
        talosBridgeCall('TALOS_SETTINGS_PERSIST', () => Preferences.set({ key, value }))

    /**
     * Ciò che c'è da scrivere, deciso su un disco riletto subito prima: se intanto il testo è cambiato si rifonde. Una pagina
     * sospesa col lucchetto in mano lascia passare l'altra dopo 3 secondi, e ripartendo ha ancora il testo di prima. La finestra
     * si stringe, non si chiude: una scrittura già partita non si richiama.
     */
    async function decidi<T>(build: (s: S) => Piano<S, T>): Promise<Piano<S, T>> {
        let piano: Piano<S, T> = null
        let deciso: string | null | undefined
        let copiato: string | null = null
        for (let giro = 0; giro <= RILETTURE_MASSIME; giro += 1) {
            const inizio = Date.now()
            await leggiIlDisco()
            const adesso = rovinato ?? testo ?? null
            const cambiato = giro === 0 || adesso !== deciso
            if (cambiato) {
                deciso = adesso
                piano = build(confermato)
                if (!piano) return null
            } else if (Date.now() - inizio < LETTURA_FRESCA_MS) break
            if (rovinato !== null && rovinato !== copiato) {
                await conserva(rovinato)
                copiato = rovinato
            }
        }
        return piano
    }

    /** La prima copia è la più vicina alle scelte vere e non si copre mai; accanto si tiene solo l'ultima. */
    async function conserva(guasto: string): Promise<void> {
        const copia = `${chiave}.rovinato`
        const { value: prima } = await talosBridgeCall('TALOS_SETTINGS_HYDRATE', () => Preferences.get({ key: copia }))
        if (prima !== guasto) await metti(prima == null ? copia : `${copia}-ultimo`, guasto)
    }

    async function scrivi(overrides: Partial<S>, segni: Voci | undefined): Promise<void> {
        const prossimo = { ...confermato, ...overrides }
        const documento = { ...componi(grezzo, testo ?? null, prossimo, new Set(Object.keys(overrides))), ...segni }
        const nuovo = JSON.stringify(documento)
        await metti(chiave, nuovo)
        testo = nuovo
        grezzo = documento
        confermato = prossimo
        rovinato = null
        lette.value = true
    }

    async function rileggi(): Promise<void> {
        if (!ascolto && typeof document !== 'undefined') {
            ascolto = new AbortController()
            const { signal } = ascolto
            const torna = () => { if (document.visibilityState === 'visible') void rileggi().catch(() => undefined) }
            document.addEventListener('visibilitychange', torna, { signal })
            // La barra è trasparente: l'app sotto resta «visibile» e perde solo il fuoco.
            window.addEventListener('focus', torna, { signal })
        }
        await inFila(async () => {
            await leggiIlDisco()
            // Mai letto e illeggibile: qui ci sono solo i valori di serie, e chi sta per usare un permesso non deve crederli scelti.
            if (rovinato !== null && testo === undefined) throw new Error('TALOS_SETTINGS_DAMAGED')
        })
    }

    /**
     * L'unica strada per cambiare qualcosa. `build` riceve lo stato appena riletto dal disco e gira DENTRO la fila (I-08) e dentro
     * il lucchetto. Lettura fallita = niente scrittura: i valori predefiniti non finiscono mai sopra le scelte della persona.
     *
     * Di norma si scrive e solo dopo si mostra: un permesso vivo ma non salvato autorizza adesso e nega dopo il riavvio. Con
     * `optimistic` (solo aspetto) si mostra nello stesso istante del tocco, e un salvataggio fallito lo ritira. Una scrittura
     * rifiutata non ferma la fila. `build` che torna `null` = niente da cambiare.
     */
    function commit<T = void>(build: (s: S) => Piano<S, T>, { optimistic = false } = {}): Promise<T> {
        if (optimistic && !build(con(inCoda))) return Promise.resolve(undefined as T)
        const voce: Voce = { build, mostra: optimistic }
        inCoda.push(voce)
        if (optimistic) pubblica()
        return inFila(() => colLucchetto(chiave, async () => {
            try {
                const piano = await decidi(build)
                if (!piano) return undefined as T
                piano.prima?.()
                await scrivi(piano.overrides, piano.segni)
                return piano.result as T
            } finally {
                inCoda.splice(inCoda.indexOf(voce), 1)
                pubblica()
            }
        }))
    }

    return {
        commit,
        rileggi,
        /** L'avvio: finché la lettura non riesce, `lette()` è falso. */
        idrata(): Promise<void> {
            lette.value = false
            return rileggi()
        },
        /** Ciò che la persona ha davanti, compresi i suoi tocchi ancora in fila; `undefined` se il disco non è mai stato letto. */
        visto: (): S | undefined => (testo === undefined ? undefined : con(inCoda)),
        /** Il documento com'è sul disco, coi segni che non sono preferenze. */
        grezzo: (): Readonly<Voci> => grezzo,
        lette: () => lette.value,
        chiudi: () => ascolto?.abort(),
    }
}
