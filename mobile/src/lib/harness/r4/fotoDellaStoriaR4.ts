import { effectScope, watch, type EffectScope, type Ref } from 'vue'
import { destinatarioDi } from '@/lib/chat/fotoFuori'
import { FONTE_LOCALE_OSPITE_R4, fornitoreDelModelloR4 } from '@/lib/harness/r4/modelloR4'
import type { TalosR4ClientePonte } from '@/lib/harness/r4/clienteR4'
import type { TalosMobileMessageView } from '@/components/chat/mobileChatTypes'

/**
 * Le foto già nella conversazione del Codice. Il nucleo ricostruisce la storia CON le immagini: anche un messaggio di solo testo le
 * manda di nuovo al fornitore. Qui passano dalla stessa scelta della bozza, prima che il giro parta dal dispositivo.
 */
export const PREFISSO_R4 = 'r4:'

/** Le foto delle bolle, una volta ciascuna. I file (`r4file:`) non contano: li legge il nucleo dalla cartella. */
export function fotoNelleBolleR4(messaggi: readonly TalosMobileMessageView[]): string[] {
    const foto = messaggi.flatMap((m) => m.attachments ?? []).map((a) => a.vault_file_id).filter((id) => id.startsWith(PREFISSO_R4))
    return [...new Set(foto)]
}

/** Un rifiuto con la sua frase, come quelli del nucleo: la schermata lo mostra nella riga d'errore. */
export interface FermoR4 { code: string; message: string }
/** La scelta della persona non lascia uscire le foto: accanto alla frase la schermata offre le Impostazioni. */
export const FERMO_PER_LA_SCELTA = 'TALOS_FOTO_DELLA_STORIA'

/** Quello che serve della conversazione aperta (`useConversazioneR4`). */
interface ConversazioneLetta {
    sessioneId: Ref<string | null>
    messaggi: Ref<readonly TalosMobileMessageView[]>
    storiaFinita: Ref<boolean>
    collegamentoPerso: Ref<boolean>
    modello: Ref<string | null>
    errore: Ref<FermoR4 | null>
}

interface Opzioni {
    cliente: () => TalosR4ClientePonte
    /** La conversazione aperta su questo dispositivo; assente quando sta sul PC (le foto sono già là). */
    storia?: () => ConversazioneLetta | null
    /** La preferenza riletta adesso; `unreadable` = non si sa. */
    consenso: () => unknown
    /** `inCambio`: un modello scelto si sta ancora aprendo, quindi non si sa a chi andrebbe la storia. */
    fornitore: () => { id: string | null; indirizzo?: string | null; inCambio?: boolean }
    t: (chiave: string) => string
}

/** Il tetto di tutta l'attesa, letture e storia insieme: la persona ha premuto Invia e aspetta. */
const ATTESA_MASSIMA_MS = 15_000

/** I sì detti, finché l'app vive: `destinatario foto`. Una scelta cambiata, da qualunque pagina, li cancella. */
const siDetti = new Set<string>()
let ultimaScelta: unknown
let sorveglianza: EffectScope | null = null
let quante = 0

function notaScelta(ora: unknown): void {
    if (ora !== ultimaScelta) siDetti.clear()
    ultimaScelta = ora
}
/** Anche un «mai» subito tolto cancella i sì: si guarda la preferenza, non solo quella trovata all'invio. */
export function sorvegliaSceltaFotoR4(scelta: () => unknown): void {
    sorveglianza?.stop()
    sorveglianza = effectScope(true)
    sorveglianza.run(() => watch(scelta, notaScelta, { immediate: true, flush: 'sync' }))
}

/** Vero quando `si` diventa vero; falso se prima diventa vero `no` o arriva l'ora `entro`. */
function aspetta(si: () => boolean, no: () => boolean, entro: number): Promise<boolean> {
    return new Promise((rispondi) => {
        const guardia = effectScope(true)
        const chiudi = (esito: boolean) => { clearTimeout(sveglia); guardia.stop(); rispondi(esito) }
        const sveglia = setTimeout(() => chiudi(false), entro - Date.now())
        guardia.run(() => watch(() => (no() ? false : si() ? true : null), (esito) => { if (esito !== null) chiudi(esito) }, { immediate: true }))
    })
}

/**
 * Le foto già nella storia restano sul dispositivo: il modello è qui, o il nucleo le toglie perché non vede immagini
 * (`immagini-senza-vista.mjs`, chiesto allo stesso catalogo che legge lui). Anche il modello dei riassunti legge la storia. Vista
 * ignota = falso.
 */
async function restanoQui(cliente: TalosR4ClientePonte, modello: string | null, entro: number): Promise<boolean> {
    const leggi = async (percorso: string) => {
        const r = await cliente.richiesta({ metodo: 'GET', percorso })
        return r.stato === 200 ? (JSON.parse(r.corpo) as { data?: Record<string, unknown> }).data ?? {} : {}
    }
    let sveglia: ReturnType<typeof setTimeout> | undefined
    try {
        const letti = await Promise.race([
            Promise.all([leggi('/api/v1/models'), leggi('/api/v1/context-settings')]),
            new Promise<null>((r) => { sveglia = setTimeout(() => r(null), entro - Date.now()) }),
        ])
        if (!letti) return false
        const [{ modelli }, contesto] = letti
        const qui = (id: unknown): boolean => {
            if (typeof id === 'string' && fornitoreDelModelloR4(id) === FONTE_LOCALE_OSPITE_R4) return true
            const vista = Array.isArray(modelli) ? (modelli as { id?: unknown; inputModalities?: unknown }[]).find((m) => m.id === id)?.inputModalities : null
            return Array.isArray(vista) && vista.length > 0 && !vista.includes('image')
        }
        return qui(modello) && contesto.riservaDelRiassunto === null && (contesto.modelloDelRiassunto === null || qui(contesto.modelloDelRiassunto))
    } catch {
        return false
    } finally {
        clearTimeout(sveglia)
    }
}

/**
 * La scelta su bozza e storia insieme: una domanda sola. Il sì vale per quelle foto e quel destinatario; la preferenza si rilegge ogni
 * volta, quindi un «mai» arrivato dopo vince.
 */
export function creaSceltaFotoR4(opzioni: Opzioni, errore: Ref<string | null>, siDellaBozza: Ref<boolean>, consentito: (quante: number, giaDetto: boolean) => Promise<boolean>) {
    // Un destinatario che non si sa: il sì vale solo qui dentro, mai per un'altra schermata.
    const ignoto = `?${++quante}`
    const chiave = (foto: string): string => {
        const { id, indirizzo } = opzioni.fornitore()
        return `${destinatarioDi(id, indirizzo) ?? `${ignoto} ${id} ${indirizzo}`} ${foto}`
    }
    let fermo: FermoR4 | null = null
    /** Lo dice nella conversazione dell'invio; se la persona ne ha aperta un'altra, tace. */
    function ferma(conv: ConversazioneLetta | null | undefined, code: string, frase: string): false {
        fermo = { code, message: opzioni.t(frase) }
        if (opzioni.storia?.() !== conv) return false
        errore.value = null
        if (conv) conv.errore.value = fermo
        return false
    }

    /** Il «restano qui» appena letto: la richiesta dello stesso invio, subito dopo, non rifà le letture né l'attesa. */
    let appenaLetto: { per: string; entro: number } | null = null
    /** `restanoQui`, che vale solo se alla risposta il modello e il destinatario sono ancora quelli e nessun cambio è in corso. */
    async function ancoraQui(conv: ConversazioneLetta, entro: number): Promise<boolean> {
        const verso = () => (opzioni.fornitore().inCambio ? null : `${conv.modello.value} ${chiave('')}`)
        const prima = verso()
        const letto = appenaLetto
        appenaLetto = null
        if (prima === null) return false
        if (letto?.per === prima && Date.now() < letto.entro) return true
        if (!(await restanoQui(opzioni.cliente(), conv.modello.value, entro)) || verso() !== prima) return false
        appenaLetto = { per: prima, entro }
        return true
    }

    async function decidi(bozza: readonly string[]): Promise<boolean> {
        const entro = Date.now() + ATTESA_MASSIMA_MS
        const inCambio = () => Boolean(opzioni.fornitore().inCambio)
        fermo = null
        const conv = opzioni.storia?.()
        let storia: string[] = []
        if (conv?.sessioneId.value) {
            const lette = () => fotoNelleBolleR4(conv.messaggi.value)
            if (!conv.storiaFinita.value || lette().length || bozza.length) {
                const scelta = await opzioni.consenso()
                if (scelta !== 'unreadable') notaScelta(scelta)
                if (scelta === 'allow') return true
            }
            const daDire = () => !conv.storiaFinita.value || lette().some((id) => !siDetti.has(chiave(id)))
            if (!daDire() || !(await ancoraQui(conv, entro))) {
                const arrivata = await aspetta(() => conv.storiaFinita.value && !inCambio(),
                    () => opzioni.storia?.() !== conv || (!conv.storiaFinita.value && conv.collegamentoPerso.value), entro)
                if (!arrivata) return ferma(conv, 'TALOS_STORIA_NON_ARRIVATA', 'chat.imageHistoryNotLoaded')
                storia = lette()
            }
        }
        const foto = [...new Set([...storia, ...bozza])]
        if (!foto.length) return true
        const prima = siDellaBozza.value
        const chiavi = foto.map(chiave)
        const giaDetto = foto.every((id, i) => siDetti.has(chiavi[i]!) || (prima && bozza.includes(id)))
        errore.value = null
        const si = await consentito(foto.length, giaDetto)
        // Un sì detto per la storia non vale per una foto che la persona sceglie dopo.
        if (!bozza.length) siDellaBozza.value = prima
        if (si) {
            for (const c of chiavi) siDetti.add(c)
            // Il modello è cambiato a domanda aperta: il sì era per l'altro destinatario.
            if (storia.length && (inCambio() || foto.some((id, i) => chiave(id) !== chiavi[i]))) {
                siDellaBozza.value = prima
                return decidi(bozza)
            }
        } else if (storia.length && (!bozza.length || errore.value)) {
            return ferma(conv, FERMO_PER_LA_SCELTA, errore.value === opzioni.t('chat.imageConsentUnreadable') ? 'chat.imageHistoryUnreadable' : 'chat.imageHistoryStopped')
        }
        return si
    }

    // Una decisione alla volta: due domande insieme si ruberebbero la risposta.
    let fila: Promise<unknown> = Promise.resolve()
    function inFila<T>(fai: () => Promise<T>): Promise<T> {
        const mia = fila.then(fai)
        fila = mia.catch(() => undefined)
        return mia
    }

    let inviando = false
    /**
     * Un secondo tocco mentre il primo aspetta non fa niente: il messaggio è uno. Se nell'attesa cambia uno dei `segni` (testo,
     * allegati, conversazione) non parte: la persona non ha toccato Invia su questo, e la bozza resta com'è.
     */
    async function possono(bozza: readonly string[], segni: () => readonly unknown[] = () => []): Promise<boolean> {
        if (inviando) return false
        inviando = true
        const toccati = segni()
        try {
            const si = await inFila(() => decidi(bozza))
            const ora = segni()
            return si && ora.length === toccati.length && ora.every((s, i) => s === toccati[i])
        } finally { inviando = false }
    }

    /** Un giro che parte senza passare dalla bozza (risposta a una carta, coda, ripresa): `null` = può partire. */
    const fermoDellaStoria = () => inFila(async () => (await decidi([]) ? null : fermo))

    return { possono, fermoDellaStoria }
}

/** Le richieste dopo cui il nucleo chiama il modello con la storia. Fermare, annullare e cambiare impostazioni non passano di qui. */
const FA_PARTIRE = /^\/api\/v1\/sessions\/([^/]+)\/(?:resume|queue|queue\/invia|approve|question|plan-decision|compact)$/u

/** «Per questa sessione» su una carta allarga il permesso prima di rispondere: anche quello aspetta la scelta. */
const ALLARGA_DALLA_CARTA = /^\/api\/v1\/sessions\/([^/]+)\/settings$/u

/** Lo stesso cliente, che prima di far partire un giro chiede `fermo`; se c'è, risponde quel rifiuto e la richiesta non esce. */
export function clienteConFotoR4(cliente: TalosR4ClientePonte, fermo: (sessione: string) => Promise<FermoR4 | null>): TalosR4ClientePonte {
    /** Il permesso fermato: la risposta alla stessa carta arriva subito dopo e non deve rifare la domanda. */
    let dellaCarta: FermoR4 | null = null
    const richiesta: TalosR4ClientePonte['richiesta'] = async (r) => {
        const allarga = r.metodo === 'POST' && r.corpo?.includes('"rispettaNega"') ? ALLARGA_DALLA_CARTA.exec(r.percorso)?.[1] : undefined
        const sessione = allarga ?? (r.metodo === 'POST' ? FA_PARTIRE.exec(r.percorso)?.[1] : undefined)
        if (sessione) {
            const gia = r.percorso.endsWith('/approve') ? dellaCarta : null
            dellaCarta = null
            const no = gia ?? await fermo(decodeURIComponent(sessione))
            if (allarga) dellaCarta = no
            if (no) return { stato: 422, corpo: JSON.stringify({ ok: false, error: no }) }
        }
        return cliente.richiesta(r)
    }
    // Un Proxy e non una copia: sul dispositivo il cliente è il ponte nativo, che non elenca i suoi metodi.
    return new Proxy(cliente, { get: (vero, nome) => (nome === 'richiesta' ? richiesta : Reflect.get(vero, nome)) })
}
