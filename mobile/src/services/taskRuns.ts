import { Capacitor, registerPlugin } from '@capacitor/core'

/**
 * Le attività che si eseguono da sole, all'ora giusta, con l'app chiusa.
 *
 * ## Perché il lavoro vero non è qui
 *
 * È in Java. Quando arriva l'ora, la WebView **non esiste**: il sistema sveglia
 * il processo dell'app, non la sua interfaccia. Chiedere qualcosa a questo
 * codice significherebbe aspettare che qualcuno apra TALOS — cioè non essere
 * automatici, che è esattamente il limite di «Pianificare» di ChatGPT, il quale
 * *va in letargo* se non interagisci con l'app.
 *
 * Quindi il modello lo apre il lato nativo, con lo stesso motore della chat, e
 * questo modulo è solo la porta: dice **quando**, **con quale modello** e **con
 * quale istruzione**, e poi si toglie di mezzo.
 *
 * ## ⛔ La regola che non si può aggirare
 *
 * Con il **blocco dell'app acceso** un'attività NON si programma. Il database è
 * cifrato con una chiave avvolta dal PIN, senza recupero — decisione dell'owner
 * — e un lavoro che parte alle sette del mattino non ha modo di chiederlo.
 *
 * Si potrebbe tenere una copia dell'istruzione fuori dal database, leggibile
 * senza PIN. Sarebbe comodo e smentirebbe la promessa: chi accende il blocco sta
 * dicendo «senza il mio PIN non si legge niente», e «niente» comprende anche
 * ciò che serve al lavoro automatico.
 *
 * Quindi: blocco acceso → l'attività resta nel database e gira al primo sblocco,
 * e **l'interfaccia lo dice quando la si crea**, non la mattina in cui non è
 * arrivata.
 */

export interface TalosNativeTask {
    id: string
    nextRunAtMillis: number
    title: string
    onlyIfChanged: boolean
    hasResult: boolean
    /** È già partita: non si annulla più come una che aspetta. */
    running?: boolean
    /** `false` se il deposito la ricorda ma Android non ha più il suo lavoro. */
    armed?: boolean
    /** When this turn began, 0 while it waits. With `armed: false` and not running: it was killed halfway, it did start. */
    startedAt?: number
}

export interface TalosTaskOutcome { key: string, id: string, ranAtMillis: number, text: string, ok: boolean, reason?: string }

/** La regola delle ripetizioni viaggia col lavoro: la prossima volta la calcola Android, con TALOS chiuso. */
export interface TalosTaskRepeat {
    repeatKind?: 'daily' | 'weekly' | 'interval'
    repeatAt?: string
    repeatDays?: number[]
    repeatMinutes?: number
}

export interface TalosTaskRunPlugin {
    schedule(options: TalosTaskRepeat & {
        id: string
        modelPath: string
        instruction: string
        title?: string
        nextRunAtMillis: number
        onlyIfChanged?: boolean
    }): Promise<{ scheduled: boolean, inMillis: number }>
    /** `cancelled`: ad Android non resta nessun lavoro suo, anche se il deposito non si è aperto. */
    cancel(options: { id: string }): Promise<{ cancelled: boolean }>
    clearAll(): Promise<void>
    takeRestarted(): Promise<{ restarted: boolean }>
    scheduled(): Promise<{ tasks: TalosNativeTask[] }>
    outcomes(): Promise<{ outcomes: TalosTaskOutcome[] }>
    forgetOutcomes(options: { keys: string[] }): Promise<void>
}

const plugin = registerPlugin<TalosTaskRunPlugin>('TalosTaskRun')

export function talosAutonomousTasksAreSupported(): boolean {
    return Capacitor.isPluginAvailable('TalosTaskRun')
}

export type TalosTaskScheduleOutcome =
    /** Programmata: girerà anche se l'app è chiusa. */
    | { ok: true, inMillis: number }
    /**
     * ⛔ Non programmabile perché il blocco dell'app è acceso. Non è un guasto:
     * è la conseguenza dichiarata di proteggere tutto col PIN, e chi legge deve
     * poterla distinguere da un errore.
     */
    | { ok: false, reason: 'locked' }
    /**
     * U-17 — l'attivita' e' IN PAUSA: la ricorrenza c'e', e non deve partire.
     *
     * ⛔ Non e' `refused` e non e' `unsupported`: e' una decisione della
     * persona, l'unica delle tre che si annulla da sola quando lei preme
     * «Riprendi». Metterla insieme a un guasto vorrebbe dire che l'interfaccia
     * non puo' distinguere «l'ho fermata io» da «non ha funzionato», ed e'
     * esattamente la distinzione per cui esiste la pausa.
     */
    | { ok: false, reason: 'paused' }
    | { ok: false, reason: 'unsupported' | 'refused' }

/**
 * Programma un'attività perché giri da sola.
 *
 * `appLockEnabled` arriva da chi chiama e non viene letto qui: questo modulo
 * non deve avere una seconda opinione sullo stato del blocco. Una sola risposta
 * alla stessa domanda.
 */
export async function talosScheduleAutonomousTask(
    task: TalosTaskRepeat & {
        id: string
        modelPath: string
        instruction: string
        title?: string
        nextRunAtMillis: number
        onlyIfChanged?: boolean
        /** U-17 — la ricorrenza e' scritta, ma per ora non deve partire. */
        paused?: boolean
    },
    appLockEnabled: boolean,
    bridge: Pick<TalosTaskRunPlugin, 'schedule' | 'cancel'> = plugin,
): Promise<TalosTaskScheduleOutcome> {
    if (!talosAutonomousTasksAreSupported()) return { ok: false, reason: 'unsupported' }
    if (appLockEnabled) return { ok: false, reason: 'locked' }
    /*
     * ⛔ IN PAUSA NON BASTA NON PROGRAMMARE: BISOGNA DISDIRE.
     *
     * Il lavoro che dorme e' gia' registrato nel sistema — `setPersisted(true)`,
     * quindi sopravvive anche a un riavvio del telefono — e uscire di qui senza
     * fare niente lo lascerebbe partire lo stesso, alla sua ora, con la persona
     * convinta di averlo fermato. Una pausa che non ferma e' peggio di nessuna
     * pausa.
     *
     * E si disdice perche' `JobScheduler` non ha una pausa: il suo lato pubblico
     * e' programmare, accodare, disdire e chiedere cosa c'e' in attesa, e
     * «cancel() cancella il lavoro indicato; se sta girando viene fermato
     * subito» (developer.android.com/reference/android/app/job/JobScheduler,
     * letto il 12/09/2026). Fermare e riprendere si scrive quindi come
     * disdire e riprogrammare, e il posto dove quella coppia vive e' questo —
     * non il lato nativo, che non sa perche' un lavoro non c'e' piu'.
     *
     * `await` e non un `void`: chi chiama deve poter sapere che quando questa
     * funzione risponde, la disdetta e' stata chiesta davvero.
     */
    if (task.paused === true) {
        await talosCancelAutonomousTask(task.id, bridge)
        return { ok: false, reason: 'paused' }
    }
    try {
        const esito = await bridge.schedule(task)
        return esito.scheduled
            ? { ok: true, inMillis: esito.inMillis }
            : { ok: false, reason: 'refused' }
    } catch {
        return { ok: false, reason: 'refused' }
    }
}

/** @returns vero solo se Android dice che non partirà più. */
export async function talosCancelAutonomousTask(
    id: string,
    bridge: Pick<TalosTaskRunPlugin, 'cancel'> = plugin,
): Promise<boolean> {
    if (!talosAutonomousTasksAreSupported()) return false
    return bridge.cancel({ id }).then((esito) => esito?.cancelled === true, () => false)
}

/** Vero una volta sola, dopo che le partenze si erano rotte e si è ripartiti da capo: chi chiede lo dice alla persona. */
export async function talosTasksRestarted(): Promise<boolean> {
    if (!talosAutonomousTasksAreSupported()) return false
    return plugin.takeRestarted().then(({ restarted }) => restarted === true, () => false)
}

/**
 * ⛔ Il blocco è stato ACCESO: via tutto ciò che il sistema poteva aprire da
 * solo.
 *
 * Non è pulizia opzionale. Da questo momento la promessa è che senza il PIN non
 * si legga nulla, e una copia sopravvissuta all'accensione del blocco la
 * contraddirebbe — in silenzio, che è il modo peggiore.
 */
export async function talosForgetAutonomousTasks(
    bridge: Pick<TalosTaskRunPlugin, 'clearAll'> = plugin,
): Promise<void> {
    if (!talosAutonomousTasksAreSupported()) return
    await bridge.clearAll().catch(() => {})
}

/** Quelle che devono ancora partire: una già partita non si offre più da annullare. */
export async function talosScheduledAutonomousTasks(
    bridge: Pick<TalosTaskRunPlugin, 'scheduled'> = plugin,
): Promise<TalosNativeTask[]> {
    if (!talosAutonomousTasksAreSupported()) return []
    try {
        return (await bridge.scheduled()).tasks.filter(({ running }) => running !== true)
    } catch {
        return []
    }
}

/** Tutte, comprese quelle partite. ⛔ Un guasto si vede: chi verifica una disdetta non deve leggerlo come «non c'è più». */
export async function talosNativeTasks(): Promise<TalosNativeTask[]> {
    return (await plugin.scheduled()).tasks
}

export async function talosTaskOutcomes(): Promise<TalosTaskOutcome[]> {
    return (await plugin.outcomes()).outcomes
}

export async function talosForgetTaskOutcomes(keys: string[]): Promise<void> {
    await plugin.forgetOutcomes({ keys })
}
