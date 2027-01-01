import { readonly, ref } from 'vue'
import type { TalosPlan } from '@/lib/tools/plan'
import { segnaRevocaPiani, segniDiAdesso, type SegniDiRevoca } from '@/lib/tools/planRevocations'

/**
 * Il piano approvato, per conversazione.
 *
 * ## Perché una mappa in memoria e non una tabella
 *
 * Stessa scelta di `chainStore`, e per la stessa ragione: la domanda a cui
 * serve rispondere è «in QUESTA conversazione, adesso», e una conversazione
 * ricomincia quando l'app riparte. Un piano approvato ieri che sopravvive a un
 * riavvio sarebbe un consenso che l'utente non ricorda di aver dato — e un
 * consenso che nessuno ricorda non è un consenso.
 *
 * ⛔ Il costo dichiarato: **dopo un riavvio il piano riparte da zero**, quindi
 * chi aveva aperto la porta «per conversazione» se la ritrova chiusa. È il
 * verso giusto in cui sbagliare.
 *
 * ⛔ L'app e la barra hanno ognuna la SUA mappa: la revoca invece sta sul disco (`planRevocations.ts`), e chi decide se chiedere
 * passa da `talosPianoInVigore`, che la rilegge.
 */
interface Voce {
    piano: TalosPlan
    /** I segni di revoca com'erano prima che la domanda si vedesse (`segniPrimaDellaDomanda`). */
    segni: SegniDiRevoca
}

const piani = new Map<string, Voce>()

/** Per le schermate: c'è almeno un piano approvato in QUESTA pagina. Chi decide se chiedere usa `talosPianoInVigore`, mai questo. */
const attivo = ref(false)
export const talosPianoAttivo = readonly(attivo)

function aggiornaAttivo(): void {
    attivo.value = [...piani.values()].some(({ piano }) => piano.state === 'approved')
}

const FUORI_SESSIONE = ' senza-sessione'

function chiave(sessionId: string | null): string {
    return sessionId ?? FUORI_SESSIONE
}

const strumentiDi = (piano: TalosPlan): string[] => [...new Set(piano.steps.map((step) => step.tool))]

/** Il piano che questa pagina ricorda, forse già revocato dall'altra: per le schermate e la pulizia, mai per saltare una domanda. */
export function talosPlanFor(sessionId: string | null): TalosPlan | null {
    return piani.get(chiave(sessionId))?.piano ?? null
}

/** `segni`: letti prima di mostrare la domanda. Senza, una revoca nel mezzo non si vedrebbe: il piano non si concede. */
export function talosSetPlan(sessionId: string | null, piano: TalosPlan | null, segni: SegniDiRevoca | null = null): void {
    if (piano && segni) piani.set(chiave(sessionId), { piano, segni })
    else piani.delete(chiave(sessionId))
    aggiornaAttivo()
}

/**
 * Il piano come la persona l'ha approvato: un passo tolto dal foglio resta scritto come tolto, così una richiesta uguale
 * più tardi non parte da sola. Senza nessun passo rimasto non c'è niente di approvato.
 */
export function talosApprovaPiano(sessionId: string | null, piano: TalosPlan, ammessi: readonly string[], turnSendId: string, segni: SegniDiRevoca | null): void {
    const tenuti = new Set(ammessi)
    const steps = piano.steps.map((step) => (tenuti.has(step.id) ? step : { ...step, state: 'removed' as const }))
    talosSetPlan(sessionId, steps.some((step) => tenuti.has(step.id)) ? { ...piano, steps, state: 'approved', turnSendId } : null, segni)
}

/**
 * Il piano che vale ADESSO, dopo aver riletto sul disco le revoche di tutte le pagine. Disco illeggibile:
 * nessun piano, si torna a chiedere.
 */
export async function talosPianoInVigore(sessionId: string | null): Promise<TalosPlan | null> {
    const chat = chiave(sessionId)
    const voce = piani.get(chat)
    if (!voce) return null
    const allora = voce.segni
    const adesso = await segniDiAdesso(strumentiDi(voce.piano))
    // Chiuso o sostituito in questa pagina mentre si leggeva.
    if (piani.get(chat) !== voce || !adesso) return null
    if (allora.tutti !== adesso.tutti) {
        piani.delete(chat)
        aggiornaAttivo()
        return null
    }
    togliPassi(chat, voce, (tool) => allora.strumenti.get(tool) !== adesso.strumenti.get(tool))
    return talosPlanFor(sessionId)
}

/**
 * ⛔ Terza revisione privacy 0.1.54 (A2): il piano che vale per QUESTO messaggio. Un piano `turn` nato da un altro messaggio
 * (un «Per questa richiesta» dato a una richiesta del messaggio 1) non copre la continuazione del messaggio 2.
 */
export async function talosPlanForTurn(sessionId: string | null, sendId: string): Promise<TalosPlan | null> {
    const piano = await talosPianoInVigore(sessionId)
    if (piano && piano.scope === 'turn' && piano.turnSendId !== undefined && piano.turnSendId !== sendId) return null
    return piano
}

/**
 * Chiude il piano alla fine del turno, se valeva solo per quello.
 *
 * Il predefinito è `turn`, quindi questa è la strada normale: un piano vive
 * quanto il messaggio che l'ha generato. Chi ha aperto la porta
 * «per conversazione» lo tiene, e sarà la contaminazione a farlo decadere.
 */
export function talosEndTurnPlan(sessionId: string | null): void {
    const piano = talosPlanFor(sessionId)
    if (piano && piano.scope === 'turn') talosSetPlan(sessionId, null)
}

function togliPassi(chat: string, voce: Voce, via: (tool: string) => boolean): void {
    const steps = voce.piano.steps.filter((step) => !via(step.tool))
    if (steps.length === voce.piano.steps.length) return
    if (steps.length) voce.piano = { ...voce.piano, steps }
    else piani.delete(chat)
    aggiornaAttivo()
}

/**
 * «Revoca autorizzazioni salvate»: chi revoca si aspetta che TALOS torni a chiedere, quindi si chiudono i piani di tutte le chat.
 * La barriera e l'esecutore rileggono a ogni passo: ciò che è già partito finisce, il passo dopo chiede.
 *
 * Qui i piani si chiudono subito, anche se il disco rifiuta; la promessa rifiutata dice che l'altra pagina non lo saprà.
 */
export function talosRevocaPiani(): Promise<void> {
    piani.clear()
    aggiornaAttivo()
    return segnaRevocaPiani()
}

/**
 * «Chiedi di nuovo» su UNO strumento: esce anche dai piani approvati, che altrimenti lo farebbero partire senza chiedere.
 * Gli altri strumenti del piano restano; un piano rimasto senza passi si chiude. La promessa come in `talosRevocaPiani`.
 */
export function talosTogliDaiPiani(tool: string): Promise<void> {
    for (const [chat, voce] of piani) togliPassi(chat, voce, (altro) => altro === tool)
    return segnaRevocaPiani(tool)
}

/** Solo per i test: la mappa è un modulo, e un test non deve ereditare l'altro. */
export function talosResetPlans(): void {
    piani.clear()
    aggiornaAttivo()
}
