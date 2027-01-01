/**
 * The engine inside the app stops by itself after ten idle minutes (owner, 31/12/2026: battery), and starts again at the next use
 * (`conR4`, `talosR4Pronto`). It never stops while something needs it, and any reading that fails or is not understood means "needed".
 *
 * Like Codex (`thread_lifecycle.rs`: a delay, the check, the check again right before the unload), with one more rule: what is
 * running in the engine is read from the engine, because the page may have been asleep.
 */
import { fermaR4, r4AccesoOra, talosR4Pronto } from '@/lib/harness/terminalePonte'
import { talosVoceInCorso } from '@/lib/voce/voceInCorso'
import { talosClienteR4Diretto } from './clienteR4'
import { segnaUsoR4, usoR4 } from './usoR4'

export const RIPOSO_R4_MS = 10 * 60_000
const TENTATIVI_PORTA = 40
const ATTESA_PORTA_MS = 500
const FLUSSO_VIVO = ['created', 'running', 'needs_attention']
const SCARICO_VIVO = ['queued', 'running', 'verifying']

type Dati = Record<string, unknown>

// Coming back is a use: a count that ran out while Android kept the page frozen must not stop the engine in that very moment.
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') segnaUsoR4() })

let timer: ReturnType<typeof setTimeout> | null = null
let inGiro = false
let accensione: Promise<void> | null = null

const dorme = (ms: number): Promise<void> => new Promise((fatto) => { setTimeout(fatto, ms) })
const pieno = (v: unknown): boolean => Array.isArray(v) && v.length > 0

/** Called at every start or use through `talosR4Pronto`: one watch, never two. */
export function sorvegliaRiposoR4(): void {
    if (timer === null && !inGiro) programma(RIPOSO_R4_MS)
}

function programma(ms: number): void {
    if (timer !== null) clearTimeout(timer)
    timer = setTimeout(() => { timer = null; void controlla() }, ms)
}

async function controlla(): Promise<void> {
    // the clock, not the timer: Android may have frozen the page in between
    const manca = usoR4.alle + RIPOSO_R4_MS - Date.now()
    if (manca > 0) return programma(Math.min(manca, RIPOSO_R4_MS))
    inGiro = true
    const finito = await prova().catch(() => false)
    inGiro = false
    if (!finito) programma(RIPOSO_R4_MS)
}

/** `true`: nothing left to watch. */
async function prova(): Promise<boolean> {
    const tocco = usoR4.tocco
    if (usoR4.inCorso > 0 || talosVoceInCorso()) return false
    if (!await r4AccesoOra()) return true
    const chat = (await import('@/stores/chatController')).useChatController()
    const fermo = await motoreFermo()
    // from here to the stop there is no wait: a use that begins later finds `spegnimento` and waits for it
    if (!fermo || chatOccupata(chat) || usoR4.inCorso > 0 || usoR4.tocco !== tocco) return false
    // `null`: the stop failed half way. The next use starts the engine anyway (harmless if it is on), and the watch goes on
    let acceso = null as boolean | null
    usoR4.spegnimento = fermaR4().then((stato) => { acceso = stato }, () => undefined).then(() => {
        usoR4.spento = acceso ? null : { riaccendi, richiesto: false }
        usoR4.spegnimento = null
    })
    await usoR4.spegnimento
    return acceso === false && usoR4.tocco === tocco
}

function riaccendi(): Promise<void> {
    accensione ??= (async () => {
        if (!await talosR4Pronto()) return
        for (let tentativo = 1; tentativo <= TENTATIVI_PORTA; tentativo += 1) {
            try {
                await talosClienteR4Diretto().richiesta({ metodo: 'GET', percorso: '/api/v1/health' })
                usoR4.spento = null
                return
            } catch (guasto) {
                if (!(guasto instanceof Error) || guasto.message !== 'TALOS_R4_IRRAGGIUNGIBILE') return
                await dorme(ATTESA_PORTA_MS)
            }
        }
    })().catch(() => undefined).finally(() => { accensione = null })
    return accensione
}

/** A turn, an approval, a question or a queue of the chat, also when it is not on the screen. */
function chatOccupata(chat: ReturnType<typeof import('@/stores/chatController')['useChatController']>): boolean {
    const { state } = chat.chat
    return state.sending || state.compattazioneInCorso !== null || state.compattazioneControllo.length > 0
        || Object.values(state.queues).some((coda) => coda.voci.length > 0)
        || chat.pendingToolAuthorizations.value.length > 0 || chat.imageConsentRequest.value !== null
        || chat.planRequest.value !== null || chat.attesaDelPiano.value !== null
}

/** The `data` of a reading, or `null` when the engine says in clear that the thing does not exist (`assente`). Anything else throws. */
async function leggi(percorso: string, assente?: (stato: number, codice: unknown) => boolean): Promise<Dati | null> {
    // straight to the engine: the readings of the rest are not a use
    const risposta = await talosClienteR4Diretto().richiesta({ metodo: 'GET', percorso })
    const busta = JSON.parse(risposta.corpo) as { data?: unknown, error?: { code?: unknown } }
    if (assente?.(risposta.stato, busta.error?.code)) return null
    if (risposta.stato < 200 || risposta.stato >= 300 || !busta.data || typeof busta.data !== 'object') throw new Error('unclear')
    return busta.data as Dati
}

function voci(dati: Dati, campo: string): Dati[] {
    if (!Array.isArray(dati[campo])) throw new Error('unclear')
    return dati[campo] as Dati[]
}

const terminaleVivo = (dati: Dati | null): boolean => dati !== null && voci(dati, 'items').some((t) => t.attiva !== false)

/** `false`: the engine is needed. */
async function motoreFermo(): Promise<boolean> {
    const sessioni = voci((await leggi('/api/v1/sessions'))!, 'items')
    // helpers, steps of a flow and searches are sessions too, and they are in the same list
    if (sessioni.some((s) => (s.conclusa !== true && s.interrotta !== true) || s.inAttesaApprovazione || s.inAttesaDomanda
        || s.inAttesaPiano || s.inAttesaRichiestaMcp || s.inAttesaDiscendente || Number(s.discendentiAlLavoro ?? 0) > 0)) return false

    const automazioni = (await leggi('/api/v1/automations'))!
    if (Number(automazioni.automazioniNonLette ?? 0) > 0) return false
    // An automation still to come keeps the engine on however far it is: nothing here could start it again in time. Behind, Android
    // freezes the page with its timers, also with the service on (`TalosCodiceCustode.kt`), and a one-off run more than 120 s late
    // is skipped for good.
    if (voci(automazioni, 'items').some((a) => a.giroInCorso || (a.attiva === true && a.prossimaEsecuzione != null))) return false
    // a model that comes down belongs to no session
    if (voci((await leggi('/api/v1/huggingface/downloads'))!, 'items').some((d) => SCARICO_VIVO.includes(String(d.state)))) return false

    if (terminaleVivo(await leggi('/api/v1/terminals'))) return false
    for (const { sessionId } of sessioni) {
        if (usoR4.inCorso > 0) return false // somebody came back: no need to read the rest
        const base = `/api/v1/sessions/${encodeURIComponent(String(sessionId))}`
        if (pieno(voci((await leggi(`${base}/queue`))!, 'voci'))) return false
        if (pieno(voci((await leggi(`${base}/processes/resources`))!, 'processi'))) return false
        // a session without a folder has no terminals
        if (terminaleVivo(await leggi(`${base}/terminals`, (stato) => stato === 404))) return false
        // an engine without flows says so; a flow stopped by the person (`paused`) is on disk and waits for nobody
        const senzaFlussi = (stato: number, codice: unknown): boolean => stato === 503 && codice === 'WORKFLOW_STORE_UNAVAILABLE'
        const flussi = await leggi(`${base}/workflows`, senzaFlussi)
        if (!flussi) continue
        if (voci(flussi, 'items').some((f) => FLUSSO_VIVO.includes(String(f.status)))) return false
        // more than one page: the engine looks for the live ones
        if (flussi.nextOffset !== null) for (const stato of FLUSSO_VIVO) {
            if (pieno(voci((await leggi(`${base}/workflows?stato=${stato}`))!, 'items'))) return false
        }
    }
    return true
}
