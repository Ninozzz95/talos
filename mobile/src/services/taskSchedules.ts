import { esitiDaRegistrare } from '@/services/taskOutcomesPending'
import { talosTTesto } from '@/i18n'
import { talosOnlyModelFiles } from '@/lib/models/installedModels'
import { talosNextRunAt, talosParseSchedule, type TalosTaskLastRun, type TalosTaskSchedule, type TalosTaskStopReason } from '@/lib/tasks/schedule'
import type { CreateTaskInput, TalosChatRepository, TalosLocalTask, TalosTaskStatus, UpdateTaskPatch } from '@/repositories/chatRepository'
import { talosLocalInstalledModels } from '@/services/localEngine'
import { talosNotificationsPermitted } from '@/services/notificationBridge'
import {
    talosAutonomousTasksAreSupported, talosCancelAutonomousTask, talosForgetAutonomousTasks, talosForgetTaskOutcomes,
    talosNativeTasks, talosScheduleAutonomousTask, talosTaskOutcomes, talosTasksRestarted, type TalosNativeTask,
} from '@/services/taskRuns'
import { useSettingsStore } from '@/stores/settings'
import { useTalosMobileToasts } from '@/stores/toasts'

/**
 * L'unico punto che scrive un'attività pianificata E la arma in Android. Ci passano la schermata e la chat.
 *
 * La riga non promette mai una partenza che non c'è: `schedule_json` porta, oltre alla regola, il modello scelto, il motivo per cui
 * non parte più (`stopped`) e l'ultimo risultato (`last`). Stanno lì, nel database cifrato come il resto, e non in una copia a parte.
 */
type Deposito = Pick<TalosChatRepository, 'listTasks' | 'createTask' | 'updateTask' | 'setTaskStatus' | 'deleteTask'>
export type TalosTaskRefusal = 'unsupported' | 'locked' | 'notifications' | 'model' | 'past' | 'refused'

export class TalosTaskNotScheduled extends Error {
    readonly reason: TalosTaskRefusal
    constructor(reason: TalosTaskRefusal) {
        super(talosTTesto('tasks.notScheduled', { why: talosTTesto(`tasks.why.${reason}`) }))
        this.reason = reason
        this.name = 'TalosTaskNotScheduled'
    }
}

/** Oltre questo ritardo Android ha tenuto fermo il dispositivo troppo a lungo: non si fa partire a sorpresa. Uguale in Java. */
const TROPPO_TARDI_MS = 6 * 3_600_000
const RISULTATO_MASSIMO = 20_000

// Una alla volta: la riconciliazione non deve disdire il lavoro di una riga che si sta scrivendo adesso.
let coda: Promise<unknown> = Promise.resolve()
function inFila<T>(lavoro: () => Promise<T>): Promise<T> {
    const esito = coda.then(lavoro, lavoro)
    coda = esito.catch(() => undefined)
    return esito
}

const conBlocco = () => useSettingsStore().state.security.app_lock_enabled === true
/** Prima che le impostazioni siano lette il blocco sembra spento: finché l'app non dà il segnale non si arma niente da soli. */
let pronto = false

export interface TalosTaskModel { path: string, name: string }

async function modelliPronti(): Promise<TalosTaskModel[]> {
    const { models } = await talosLocalInstalledModels()
    const nomi = useSettingsStore().state.shell.local_model_aliases
    return talosOnlyModelFiles(models).filter(({ conversational }) => conversational !== false)
        .map(({ path, name }) => ({ path, name: nomi[path] || name.split(/[\\/]/u).pop() || name }))
}

/** Che cosa manca per partire da sola, detto PRIMA di pianificare, e con quale modello partirebbe. */
export async function talosTaskReadiness(chiesto?: string): Promise<{ reason: TalosTaskRefusal | null, models: TalosTaskModel[], model: TalosTaskModel | null }> {
    if (!talosAutonomousTasksAreSupported()) return { reason: 'unsupported', models: [], model: null }
    const models = await modelliPronti().catch(() => [])
    const model = models.find(({ path }) => path === chiesto) ?? (chiesto ? null : models[0] ?? null)
    const reason = conBlocco() ? 'locked' : !await talosNotificationsPermitted() ? 'notifications' : model ? null : 'model'
    return { reason, models, model }
}

function ultimo(raw: string | null): TalosTaskLastRun | undefined {
    try {
        return (JSON.parse(raw ?? 'null') as { last?: TalosTaskLastRun } | null)?.last
    } catch { return undefined }
}
/** Il risultato dell'ultima volta, che resta anche dopo aver tolto il piano. */
export const talosTaskLastRun = (task: Pick<TalosLocalTask, 'schedule_json'>) => ultimo(task.schedule_json)

function scritta(piano: TalosTaskSchedule | null, last: TalosTaskLastRun | undefined, stopped?: TalosTaskStopReason): string | null {
    if (!piano) return last ? JSON.stringify({ last }) : null
    const { stopped: _stopped, last: _last, ...regola } = piano
    return JSON.stringify({ ...regola, ...(stopped ? { stopped } : {}), ...(last ? { last } : {}) })
}

const regola = (s: TalosTaskSchedule | null) => s && JSON.stringify([s.kind, s.at ?? null, s.date ?? null, s.days ?? null, s.everyMinutes ?? null, s.onlyIfChanged === true, s.model ?? null])
const oraEsatta = (s: TalosTaskSchedule) => talosNextRunAt(s, 0)!
/** `null` se la sua unica ora è passata: `talosNextRunAt` risponderebbe «adesso», cioè una partenza in ritardo. */
function prossima(s: TalosTaskSchedule): number | null {
    const adesso = Date.now()
    if (s.kind !== 'once') return talosNextRunAt(s, adesso)
    return oraEsatta(s) > adesso ? oraEsatta(s) : null
}

async function armato(id: string): Promise<TalosNativeTask | undefined> {
    return (await talosNativeTasks()).find((voce) => voce.id === id)
}

/** Disdice e controlla: un `cancel` che Android non ha eseguito lascerebbe partire ciò che la persona ha tolto. */
async function disdici(id: string): Promise<void> {
    if (!talosAutonomousTasksAreSupported()) return
    // Il lavoro non c'è più: non parte, anche se il deposito adesso non si apre e l'elenco non si può rileggere.
    if (await talosCancelAutonomousTask(id)) return
    // Se non sa rispondere, non lo si dà per disdetto.
    if (await armato(id).catch(() => true)) throw new Error(talosTTesto('tasks.notCancelled'))
}

async function arma(riga: Pick<TalosLocalTask, 'id' | 'title' | 'instruction'>, piano: TalosTaskSchedule, quando = prossima(piano)): Promise<TalosTaskRefusal | null> {
    if (quando === null) return 'past'
    if (!piano.model) return 'model'
    const esito = await talosScheduleAutonomousTask({
        id: riga.id, title: riga.title, instruction: riga.instruction?.trim() || riga.title, modelPath: piano.model,
        nextRunAtMillis: quando, onlyIfChanged: piano.onlyIfChanged === true,
        ...(piano.kind === 'once' ? {} : { repeatKind: piano.kind }),
        ...(piano.kind === 'once' || piano.kind === 'interval' ? {} : { repeatAt: piano.at }),
        ...(piano.kind === 'weekly' ? { repeatDays: [...piano.days!] } : {}),
        ...(piano.kind === 'interval' ? { repeatMinutes: piano.everyMinutes } : {}),
    }, conBlocco())
    if (!esito.ok) return esito.reason === 'locked' || esito.reason === 'unsupported' ? esito.reason : 'refused'
    return await armato(riga.id).catch(() => undefined) ? null : 'refused'
}

/** Prima si arma, poi si scrive: un rifiuto non lascia nessuna riga. */
export async function talosCreateTask(deposito: Deposito, input: CreateTaskInput): Promise<TalosLocalTask> {
    const chiesto = talosParseSchedule(input.schedule_json)
    if (!chiesto) return deposito.createTask(input)
    return inFila(async () => {
        const { reason, model } = await talosTaskReadiness(chiesto.model)
        if (reason) throw new TalosTaskNotScheduled(reason)
        const piano = { ...chiesto, model: model!.path }
        const rifiuto = await arma({ id: input.id, title: input.title, instruction: input.instruction ?? null }, piano)
        try {
            if (rifiuto) throw new TalosTaskNotScheduled(rifiuto)
            return await deposito.createTask({ ...input, schedule_json: scritta(piano, undefined) })
        } catch (causa) {
            await disdici(input.id).catch(() => undefined)
            throw causa
        }
    })
}

export function talosUpdateTask(deposito: Deposito, id: string, patch: UpdateTaskPatch): Promise<TalosLocalTask> {
    return inFila(async () => {
        const riga = (await deposito.listTasks()).find((voce) => voce.id === id)
        const prima = riga ? talosParseSchedule(riga.schedule_json) : null
        const tocca = patch.schedule_json !== undefined
        const chiesto = tocca ? talosParseSchedule(patch.schedule_json) : prima
        if (!riga || (!prima && !chiesto && !tocca)) return deposito.updateTask(id, patch)
        const last = ultimo(riga.schedule_json)
        if (!chiesto) {
            if (prima) await disdici(id)
            return deposito.updateTask(id, { ...patch, schedule_json: scritta(null, last) })
        }
        let piano: TalosTaskSchedule = { ...chiesto, ...(chiesto.model ?? prima?.model ? { model: chiesto.model ?? prima?.model } : {}) }
        const nuova = {
            id, title: patch.title ?? riga.title,
            instruction: patch.instruction === undefined ? riga.instruction : patch.instruction,
        }
        const stessaOra = regola(piano) === regola(prima)
        const cambiata = !stessaOra || nuova.instruction !== riga.instruction || (patch.paused === false && (riga.paused || Boolean(prima?.stopped)))
        if ((patch.paused ?? riga.paused) || riga.status === 'done') {
            await disdici(id)
            return deposito.updateTask(id, { ...patch, schedule_json: scritta(piano, last, stessaOra ? prima?.stopped : undefined) })
        }
        const adesso = talosAutonomousTasksAreSupported()
            ? await armato(id).catch(() => { throw new TalosTaskNotScheduled('refused') }) : undefined
        const riarma = cambiata || (tocca && Boolean(prima?.stopped || !prima?.model)) || (nuova.title !== riga.title && adesso !== undefined)
        if (!riarma) return deposito.updateTask(id, { ...patch, ...(tocca ? { schedule_json: scritta(piano, last, prima?.stopped) } : {}) })

        const { reason, model } = await talosTaskReadiness(piano.model)
        // Un'ora che non cambia resta quella che Android ha già: rinominare «ogni due ore» non la rimanda di due ore.
        const quando = stessaOra && !cambiata && adesso ? adesso.nextRunAtMillis : prossima(piano)
        if (model) piano = { ...piano, model: model.path }
        const rifiuto = quando === null ? 'past' : reason ?? await arma(nuova, piano, quando)
        if (!rifiuto) {
            try {
                return await deposito.updateTask(id, { ...patch, schedule_json: scritta(piano, last) })
            } catch (causa) {
                await rimetti(deposito, riga, prima, adesso)
                throw causa
            }
        }
        if (cambiata) {
            await rimetti(deposito, riga, prima, adesso)
            throw new TalosTaskNotScheduled(rifiuto)
        }
        await disdici(id)
        return deposito.updateTask(id, { ...patch, schedule_json: scritta(piano, last, motivo(rifiuto, prima?.stopped)) })
    })
}

/** Un cambio non riuscito lascia valido ciò che c'era. Se Android non lo riprende, la riga lo dice. */
async function rimetti(deposito: Deposito, riga: TalosLocalTask, prima: TalosTaskSchedule | null, adesso: TalosNativeTask | undefined): Promise<void> {
    if (!prima || !adesso) return void await disdici(riga.id).catch(() => undefined)
    if (await arma(riga, prima, adesso.nextRunAtMillis) === null) return
    // Rifiutato di nuovo, ma il lavoro di prima è ancora lì con la sua ora: vale ancora.
    if ((await armato(riga.id).catch(() => undefined))?.nextRunAtMillis === adesso.nextRunAtMillis) return
    await deposito.updateTask(riga.id, { schedule_json: scritta(prima, ultimo(riga.schedule_json), 'refused') })
}

const motivo = (rifiuto: TalosTaskRefusal, prima?: TalosTaskStopReason): TalosTaskStopReason =>
    prima ?? (rifiuto === 'past' ? 'missed' : rifiuto === 'locked' || rifiuto === 'model' ? rifiuto : 'refused')

export function talosSetTaskStatus(deposito: Deposito, id: string, status: TalosTaskStatus): Promise<TalosLocalTask> {
    return inFila(async () => {
        const riga = (await deposito.listTasks()).find((voce) => voce.id === id)
        const piano = riga ? talosParseSchedule(riga.schedule_json) : null
        if (status === 'done' && piano) await disdici(id)
        const nuova = await deposito.setTaskStatus(id, status)
        if (!piano?.model || piano.stopped || riga!.status !== 'done' || status === 'done' || riga!.paused) return nuova
        const { reason } = await talosTaskReadiness(piano.model)
        const rifiuto = prossima(piano) === null ? 'past' : reason ?? await arma(nuova, piano)
        return rifiuto ? deposito.updateTask(id, { schedule_json: scritta(piano, ultimo(riga!.schedule_json), motivo(rifiuto)) }) : nuova
    })
}

export function talosRemoveTask(deposito: Deposito, id: string): Promise<void> {
    return inFila(async () => {
        const riga = (await deposito.listTasks()).find((voce) => voce.id === id)
        if (riga && talosParseSchedule(riga.schedule_json)) await disdici(id)
        await deposito.deleteTask(id)
    })
}

/** L'elenco, dopo aver messo d'accordo le righe con ciò che Android ha armato e fatto. Un guasto lì non nasconde le attività. */
export async function talosListTasks(deposito: Deposito): Promise<TalosLocalTask[]> {
    if (pronto && talosAutonomousTasksAreSupported()) await inFila(() => riconcilia(deposito)).catch(() => undefined)
    return deposito.listTasks()
}

/**
 * Il segnale dell'app: impostazioni lette, oppure blocco cambiato. `list` è quella della facciata.
 *
 * ⛔ Col blocco acceso la copia che Android apre da solo sparisce COMUNQUE, anche se il database non si legge ancora.
 */
export async function talosWakeTaskSchedules(list: () => Promise<unknown>): Promise<void> {
    if (!talosAutonomousTasksAreSupported()) return
    const avvio = !pronto
    pronto = true
    // All'avvio il database può aspettare il PIN: prima si pulisce, le righe si aggiornano allo sblocco.
    if (conBlocco() && avvio) await talosForgetAutonomousTasks()
    await list().catch(() => undefined)
    if (conBlocco() && !avvio) await talosForgetAutonomousTasks()
}

const TITOLI_DETTI = 3
/** A row is announced once, when it is written: if the check fails halfway, the ones already written are still told. */
async function riconcilia(deposito: Deposito): Promise<void> {
    const saltate: string[] = []
    try { await riconciliaLeRighe(deposito, saltate) } finally {
        const count = saltate.length - TITOLI_DETTI
        const chiave = count <= 0 ? 'tasks.missedNow' : count === 1 ? 'tasks.missedMoreOne' : 'tasks.missedMoreMany'
        if (saltate.length) useTalosMobileToasts().push({ message: talosTTesto(chiave, { titles: saltate.slice(0, TITOLI_DETTI).join(', '), count }), durationMs: 8_000 })
    }
}

async function riconciliaLeRighe(deposito: Deposito, saltate: string[]): Promise<void> {
    // Prima i lavori e poi gli esiti: uno finito fra le due letture ha il suo esito, non sembra «mai partito».
    const nativi = new Map((await talosNativeTasks()).map((voce) => [voce.id, voce]))
    await raccogli(deposito)
    const righe = await deposito.listTasks()
    const perId = new Map(righe.map((riga) => [riga.id, riga]))
    const blocco = conBlocco()
    if (blocco && nativi.size) await talosForgetAutonomousTasks()

    for (const { id, running } of nativi.values()) {
        const riga = perId.get(id)
        const piano = riga ? talosParseSchedule(riga.schedule_json) : null
        if (!blocco && !running && (!piano || piano.stopped || riga!.paused || riga!.status === 'done')) {
            await talosCancelAutonomousTask(id)
            nativi.delete(id)
        }
    }

    let modelli: TalosTaskModel[] | null | undefined
    let fermate = 0
    for (const riga of righe) {
        const piano = talosParseSchedule(riga.schedule_json)
        if (!piano || riga.paused || riga.status === 'done' || (piano.stopped && piano.stopped !== 'locked')) continue
        const nativo = blocco ? undefined : nativi.get(riga.id)
        if (nativo?.running) continue
        let prima = ultimo(riga.schedule_json)
        let last = prima
        const segna = async (stopped?: TalosTaskStopReason) => {
            if (stopped && nativo) await talosCancelAutonomousTask(riga.id)
            if (stopped !== piano.stopped || last !== prima) await deposito.updateTask(riga.id, { schedule_json: scritta(piano, last, stopped) })
        }
        const quando = prossima(piano)
        // «Force stop» cancels the jobs of an app; the plugin's own list stays, with `armed: false`. That time will never fire.
        const tolta = nativo?.armed === false
        // It did start. Still armed: Android gives it back by itself. Dropped: it was killed halfway, which is not «did not start».
        const partita = nativo?.startedAt ?? 0
        if (partita > 0 && !tolta) continue
        if (partita > 0) {
            last = { at: partita, ok: false, text: '', why: 'failed' }
            if (piano.kind === 'once') { await segna('failed'); continue }
        } else if (quando === null) {
            if (!nativo || tolta || oraEsatta(piano) < Date.now() - TROPPO_TARDI_MS) {
                await segna('missed')
                saltate.push(riga.title)
            }
            continue
        } else if (nativo && tolta && nativo.nextRunAtMillis <= Date.now() && !(prima && prima.at >= nativo.nextRunAtMillis - 60_000)) {
            last = { at: nativo.nextRunAtMillis, ok: false, text: '', why: 'missed' }
            // Written before the next time is armed: a check that stops there neither loses this one nor tells it twice.
            await deposito.updateTask(riga.id, { schedule_json: scritta(piano, last, piano.stopped) })
            prima = last
            saltate.push(riga.title)
        }
        if (quando === null) continue
        // Scritta dalla 0.1.54, che non armava niente: farla partire adesso sarebbe una sorpresa.
        if (!piano.model) { await segna('old'); continue }
        if (blocco) {
            if (piano.stopped !== 'locked') fermate += 1
            await segna('locked')
            continue
        }
        // Una cartella che non si legge non è un modello tolto.
        if (modelli === undefined) modelli = await modelliPronti().catch(() => null)
        if (modelli && !modelli.some(({ path }) => path === piano.model)) { await segna('model'); continue }
        // Un'ora diversa da quella scritta si corregge (fuso cambiato, scrittura a metà). «Ogni tanto» conta da quando è finita, e
        // un'ora passata sta per girare: non si toccano. Il minuto in più è per Android, che può partire qualche secondo prima.
        const altraOra = nativo && nativo.nextRunAtMillis !== quando && (piano.kind === 'once' || (piano.kind !== 'interval'
            && nativo.nextRunAtMillis > Date.now() && nativo.nextRunAtMillis !== talosNextRunAt(piano, Date.now() + 60_000)))
        if (!nativo || tolta || altraOra) {
            await segna(await arma(riga, piano, quando) === null ? undefined : 'refused')
        } else await segna()
    }
    // Senza più attività l'avviso non ha a chi riferirsi: resterebbe acceso per la prima che nascerà fra mesi.
    if (!righe.some((riga) => talosParseSchedule(riga.schedule_json))) await talosTasksRestarted()
    if (fermate) useTalosMobileToasts().push({ message: talosTTesto('tasks.lockedNow', { count: fermate }), durationMs: 8_000 })
}

/** Ciò che è successo con TALOS chiuso entra nella riga, e solo dopo si toglie da Android. */
async function raccogli(deposito: Deposito): Promise<void> {
    const esiti = await talosTaskOutcomes()
    if (!esiti.length) return
    const iniziali = await deposito.listTasks()
    for (const [indice, esito] of esitiDaRegistrare(esiti, iniziali).entries()) {
        const righe = indice === 0 ? iniziali : await deposito.listTasks()
        const riga = righe.find((voce) => voce.id === esito.id)
        if (!riga) continue
        const piano = talosParseSchedule(riga.schedule_json)
        const last: TalosTaskLastRun = {
            at: esito.ranAtMillis, ok: esito.ok, text: esito.text.slice(0, RISULTATO_MASSIMO),
            ...(esito.ok ? {} : { why: esito.reason === 'missed' || esito.reason === 'model' ? esito.reason : 'failed' as const }),
        }
        // Android rimuove la singola conclusa nello stesso salvataggio del risultato.
        // Ricontrolliamo dopo la lettura degli esiti: se è ancora armata, è una nuova scadenza.
        const consumata = piano?.kind === 'once' && oraEsatta(piano) <= esito.ranAtMillis + 60_000
            && !(await armato(riga.id))
        await deposito.updateTask(riga.id, {
            schedule_json: consumata && esito.ok ? scritta(null, last) : scritta(piano, last, consumata ? last.why : piano?.stopped),
            completaEsecuzione: consumata && esito.ok ? true : undefined,
            last_run_at: new Date(esito.ranAtMillis).toISOString(),
        })
    }
    await talosForgetTaskOutcomes(esiti.map(({ key }) => key))
}
