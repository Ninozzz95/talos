// @vitest-environment jsdom
/**
 * Pianificare arma davvero: il bottone e la chat passano dalla stessa facciata, e la riga dice sempre che cosa succederà.
 * Il lato Android è finto: qui si prova che cosa gli si chiede, e che cosa si scrive quando risponde di no.
 */
import { beforeEach, expect, it, vi } from 'vitest'

type Voce = { id: string, title: string, modelPath: string, instruction: string, nextRunAtMillis: number, repeatKind?: string, repeatAt?: string, repeatDays?: number[], running?: boolean, armed?: boolean, onlyIfChanged?: boolean, hasResult?: boolean }
const finti = vi.hoisted(() => ({
    lavori: new Map<string, never>() as unknown as Map<string, Voce>,
    esiti: [] as { key: string, id: string, ranAtMillis: number, text: string, ok: boolean, reason?: string }[],
    supportato: true, rifiuta: false, sordo: false, illeggibile: false, blocco: false, notifiche: true,
    modelli: [] as { path: string, name: string, bytes: number, modifiedAt: number }[],
    avvisi: [] as string[],
    ripartite: false,
}))
vi.mock('@capacitor/core', () => ({
    Capacitor: { isPluginAvailable: () => finti.supportato, isNativePlatform: () => true },
    registerPlugin: () => ({
        schedule: async (voce: Voce) => {
            if (finti.illeggibile) throw new Error('TALOS_TASK_STORE_BUSY')
            if (finti.rifiuta) return { scheduled: false, inMillis: 0 }
            finti.lavori.set(voce.id, { ...voce })
            return { scheduled: true, inMillis: 1 }
        },
        cancel: async ({ id }: { id: string }) => { if (finti.sordo) throw new Error('busy'); finti.lavori.delete(id); return { cancelled: true } },
        clearAll: async () => { finti.lavori.clear(); finti.esiti = [] },
        scheduled: async () => { if (finti.illeggibile) throw new Error('TALOS_TASK_STORE_BUSY'); return { tasks: [...finti.lavori.values()] } },
        outcomes: async () => ({ outcomes: finti.esiti }),
        takeRestarted: async () => { const restarted = finti.ripartite; finti.ripartite = false; return { restarted } },
        forgetOutcomes: async ({ keys }: { keys: string[] }) => { finti.esiti = finti.esiti.filter(({ key }) => !keys.includes(key)) },
    }),
}))
vi.mock('@/stores/settings', () => ({ useSettingsStore: () => ({ state: { security: { app_lock_enabled: finti.blocco }, shell: { local_model_aliases: {} } } }) }))
vi.mock('@/stores/toasts', () => ({ useTalosMobileToasts: () => ({ show: (testo: string) => finti.avvisi.push(testo), push: (testo: string) => finti.avvisi.push(testo) }) }))
vi.mock('@/services/notificationBridge', () => ({ talosNotificationsPermitted: async () => finti.notifiche }))
vi.mock('@/repositories/productionChatRepositorySingleton', () => ({ productionChatRepository: new Proxy({}, { get: (_vuoto, nome: string) => (deposito as never)[nome] }) }))
vi.mock('@/services/localEngine', () => ({ talosLocalInstalledModels: async () => ({ models: finti.modelli, unreadable: [] }) }))

import { talosTaskNextRun, talosTaskState } from '@/components/talos/tasks/taskShape'
import { createMemoryChatRepository } from '@/repositories/memoryChatRepository'
import { talosScheduledAutonomousTasks } from '@/services/taskRuns'
import { createStationFacades } from '@/stores/stationFacades'

const ORA = 3_600_000
const GEMMA = { path: '/m/gemma.gguf', name: 'gemma.gguf', bytes: 1, modifiedAt: 0 }
const due = (n: number) => String(n).padStart(2, '0')
function una(fra: number, resto: object = {}) {
    const d = new Date(Math.floor((Date.now() + fra) / 60_000) * 60_000)
    return { quando: d.getTime(), json: JSON.stringify({ kind: 'once', date: `${d.getFullYear()}-${due(d.getMonth() + 1)}-${due(d.getDate())}`, at: `${due(d.getHours())}:${due(d.getMinutes())}`, ...resto }) }
}
let deposito = createMemoryChatRepository()
let tasks = createStationFacades({ repository: deposito, activeSessionId: () => null }).tasks
const crea = (schedule_json: string | null, instruction = 'Riassumi') => tasks.create({ title: 'Mattina', description: null, run_id: null, priority: 'normal', schedule_json, instruction })
const riga = async (id: string) => (await deposito.listTasks()).find((voce) => voce.id === id)!
const stato = async (id: string) => talosTaskState(await riga(id))
const piano = async (id: string) => JSON.parse((await riga(id)).schedule_json ?? 'null') as Record<string, unknown> | null
/** Come App.vue: dopo le impostazioni, e a ogni cambio del blocco. */
const sveglia = async () => (await import('@/services/taskSchedules')).talosWakeTaskSchedules(tasks.list)
/** Una riga scritta senza passare dalla facciata: come faceva la 0.1.54. */
const vecchia = (schedule_json: string) => deposito.createTask({ id: 'vecchia', title: 'Vecchia', description: null, run_id: null, priority: 'normal', schedule_json, instruction: 'x', created_at: new Date().toISOString() })

beforeEach(() => {
    finti.lavori.clear()
    Object.assign(finti, { esiti: [], supportato: true, rifiuta: false, sordo: false, illeggibile: false, blocco: false, notifiche: true, modelli: [GEMMA], avvisi: [] })
    deposito = createMemoryChatRepository()
    tasks = createStationFacades({ repository: deposito, activeSessionId: () => null }).tasks
})

it('⛔ crearla la arma davvero, con lo stesso id, la sua ora e un modello di questo dispositivo', async () => {
    const { quando, json } = una(2 * ORA)
    const nuova = await crea(json)
    expect(finti.lavori.get(nuova.id)).toMatchObject({ title: 'Mattina', instruction: 'Riassumi', modelPath: GEMMA.path, nextRunAtMillis: quando })
    expect(await stato(nuova.id)).toBe('scheduled')
    await crea(null)
    expect(finti.lavori.size).toBe(1)
})

it('una che si ripete consegna anche la regola, perché riparta con TALOS chiuso', async () => {
    const nuova = await crea(JSON.stringify({ kind: 'weekly', at: '08:00', days: [1, 3] }))
    expect(finti.lavori.get(nuova.id)).toMatchObject({ repeatKind: 'weekly', repeatAt: '08:00', repeatDays: [1, 3] })
})

it.each([
    ['refused', () => { finti.rifiuta = true }],
    ['locked', () => { finti.blocco = true }],
    ['notifications', () => { finti.notifiche = false }],
    ['model', () => { finti.modelli = [] }],
    ['unsupported', () => { finti.supportato = false }],
])('⛔ %s: si dice perché, e non resta una riga «pianificata»', async (reason, guasta) => {
    guasta()
    await expect(crea(una(ORA).json)).rejects.toMatchObject({ reason })
    expect(await deposito.listTasks()).toEqual([])
    expect(finti.lavori.size).toBe(0)
})

it('un’ora passata non si pianifica', async () => {
    await expect(crea(una(-ORA).json)).rejects.toMatchObject({ reason: 'past' })
})

it.each([
    ['completarla', (id: string) => tasks.setStatus(id, 'done')],
    ['metterla in pausa', (id: string) => tasks.update(id, { paused: true })],
    ['toglierle il piano', (id: string) => tasks.update(id, { schedule_json: null })],
    ['eliminarla', (id: string) => tasks.remove(id)],
])('⛔ %s la disdice; se Android non la disdice, non si dice fatto', async (_nome, azione) => {
    const nuova = await crea(una(ORA).json)
    finti.sordo = true
    await expect(azione(nuova.id)).rejects.toThrow()
    expect((await riga(nuova.id)).status).toBe('todo')
    finti.sordo = false
    await azione(nuova.id)
    expect(finti.lavori.size).toBe(0)
})

it.each([
    ['lo schermo Codice la elimina', async (id: string) => (await import('@/lib/harness/codiceDati')).deleteCodiceTask(id)],
    ['lo schermo Codice la completa', async (id: string) => (await import('@/lib/harness/codiceDati')).setCodiceTaskStatus(id, 'done')],
    ['uno strumento creato in TALOS la completa', async (id: string) => {
        const { createLocalCapabilities } = await import('@/lib/tools/dynamic/talosIntegration')
        await createLocalCapabilities(deposito).execute('tasks.setStatus', { id, status: 'done' }, {} as never)
    }],
])('⛔ %s: Android la disdice', async (_nome, azione) => {
    const nuova = await crea(una(ORA).json)
    expect(finti.lavori.size).toBe(1)
    await azione(nuova.id)
    expect(finti.lavori.size).toBe(0)
})

it('⛔ quando Android non sa dire che cosa ha, si dice così: niente codici, e non si dice fatto', async () => {
    const nuova = await crea(una(ORA).json)
    finti.illeggibile = finti.sordo = true
    await expect(tasks.remove(nuova.id)).rejects.toThrow(/dispositivo|Android/)
    await expect(tasks.update(nuova.id, { instruction: 'Altro' })).rejects.toMatchObject({ reason: 'refused' })
    finti.illeggibile = finti.sordo = false
    expect(await stato(nuova.id)).toBe('scheduled')
    expect(finti.lavori.size).toBe(1)
})

it('⛔ eliminarla riesce anche quando il deposito non si apre: basta che Android abbia tolto il lavoro', async () => {
    const nuova = await crea(una(ORA).json)
    finti.illeggibile = true
    await tasks.remove(nuova.id)
    expect(await deposito.listTasks()).toEqual([])
    expect(finti.lavori.size).toBe(0)
})

it('⛔ col deposito che non si apre un’apertura dell’app non cambia niente', async () => {
    const nuova = await crea(JSON.stringify({ kind: 'daily', at: '08:00' }))
    const prima = [await riga(nuova.id), { ...finti.lavori.get(nuova.id)! }]
    finti.illeggibile = true
    await sveglia()
    expect([await riga(nuova.id), finti.lavori.get(nuova.id)]).toEqual(prima)
})

it('⛔ ripartito da vuoto, alla prima apertura tornano le partenze future; le ore passate non partono tutte insieme', async () => {
    const giorno = await crea(JSON.stringify({ kind: 'daily', at: '08:00' }))
    const ognitanto = await crea(JSON.stringify({ kind: 'interval', everyMinutes: 120 }))
    const domani = await crea(una(26 * ORA).json)
    const passata = await crea(una(ORA).json)
    finti.lavori.clear()
    const dopo = Date.now() + 25 * ORA
    vi.useFakeTimers({ now: dopo, toFake: ['Date'] })
    try { await sveglia() } finally { vi.useRealTimers() }
    expect([...finti.lavori.keys()].sort()).toEqual([giorno.id, ognitanto.id, domani.id].sort())
    for (const { nextRunAtMillis } of finti.lavori.values()) expect(nextRunAtMillis).toBeGreaterThan(dopo)
    expect(await piano(passata.id)).toMatchObject({ stopped: 'missed' })
})

it.each([
    ['daily', { kind: 'daily', at: '08:00' }],
    ['weekly', { kind: 'weekly', at: '08:00', days: [0, 1, 2, 3, 4, 5, 6] }],
])('⛔ %s: se Android ha un’ora diversa da quella scritta, all’apertura si corregge', async (_nome, regola) => {
    const nuova = await crea(JSON.stringify(regola))
    const giusta = finti.lavori.get(nuova.id)!.nextRunAtMillis
    finti.lavori.get(nuova.id)!.nextRunAtMillis = giusta + ORA
    await sveglia()
    expect(finti.lavori.get(nuova.id)!.nextRunAtMillis).toBe(giusta)
    // Nel passato vuol dire che sta per girare: non si tocca, o quel giro salta.
    finti.lavori.get(nuova.id)!.nextRunAtMillis = Date.now() - 1_000
    await sveglia()
    expect(finti.lavori.get(nuova.id)!.nextRunAtMillis).toBeLessThan(Date.now())
})

it('girata qualche secondo prima dell’ora, resta a domani: non gira due volte', async () => {
    const nuova = await crea(JSON.stringify({ kind: 'daily', at: '08:00' }))
    const lavoro = finti.lavori.get(nuova.id)!
    const otto = lavoro.nextRunAtMillis
    const domani = new Date(otto)
    domani.setDate(domani.getDate() + 1)
    lavoro.nextRunAtMillis = domani.getTime()
    vi.useFakeTimers({ now: otto - 3_000, toFake: ['Date'] })
    try { await sveglia() } finally { vi.useRealTimers() }
    expect(finti.lavori.get(nuova.id)!.nextRunAtMillis).toBe(domani.getTime())
})

for (const ok of [true, false]) {
    it('il risultato precedente, riuscito=' + ok + ', non consuma la nuova singola del minuto dopo', async () => {
        vi.useFakeTimers({ now: new Date(2026, 6, 24, 7, 0, 10), toFake: ['Date'] })
        try {
            const { id } = await crea(JSON.stringify({ kind: 'interval', everyMinutes: 120 }))
            await sveglia()
            vi.setSystemTime(new Date(2026, 6, 24, 9, 0, 20))
            // Il giro è finito mentre il modulo era aperto. La prima lettura del suo esito avviene dopo il cambio.
            const prima = Date.now() - 10_000
            const giro = finti.lavori.get(id)!
            expect(giro.nextRunAtMillis).toBe(prima)
            giro.nextRunAtMillis = prima + 2 * ORA
            finti.esiti = [{ key: id + '@' + prima, id, ranAtMillis: prima, text: 'Prima', ok }]
            const nuova = una(60_000)
            await tasks.update(id, { schedule_json: nuova.json })
            expect(finti.lavori.get(id)?.nextRunAtMillis).toBe(nuova.quando)
            const [vista] = await tasks.list()
            expect(vista).toMatchObject({ status: 'todo', last_run_at: new Date(prima).toISOString() })
            expect(await piano(id)).toMatchObject({ kind: 'once', at: '09:01', last: { ok, text: 'Prima' } })
            expect(await stato(id)).toBe('scheduled')
            expect(finti.lavori.get(id)?.nextRunAtMillis).toBe(nuova.quando)
            expect(finti.esiti).toEqual([])
        } finally { vi.useRealTimers() }
    })
}

it('una singola realmente finita pochi secondi prima dell’ora viene conclusa', async () => {
    const { quando, json } = una(ORA)
    const { id } = await crea(json)
    await sveglia()
    finti.lavori.clear()
    finti.esiti = [{ id, key: 'anticipo', ranAtMillis: quando - 3_000, text: 'Fatta', ok: true }]
    const [vista] = await tasks.list()
    expect(vista.status).toBe('done')
    expect(finti.esiti).toEqual([])
})

it('cambiare ora o testo la riarma; riprenderla la riarma se l’ora è ancora futura', async () => {
    const nuova = await crea(una(ORA).json)
    const dopo = una(5 * ORA)
    await tasks.update(nuova.id, { schedule_json: dopo.json, instruction: 'Altro' })
    expect(finti.lavori.get(nuova.id)).toMatchObject({ nextRunAtMillis: dopo.quando, instruction: 'Altro', modelPath: GEMMA.path })
    await tasks.update(nuova.id, { title: 'Sera' })
    expect(finti.lavori.get(nuova.id)).toMatchObject({ title: 'Sera' })
    await tasks.update(nuova.id, { paused: true })
    await tasks.update(nuova.id, { paused: false })
    expect(finti.lavori.get(nuova.id)).toMatchObject({ nextRunAtMillis: dopo.quando })
    await tasks.setStatus(nuova.id, 'done')
    await tasks.setStatus(nuova.id, 'todo')
    expect(finti.lavori.has(nuova.id)).toBe(true)
})

it('⛔ se il cambio è rifiutato resta valido quello di prima, nella riga e in Android', async () => {
    const prima = una(ORA)
    const nuova = await crea(prima.json)
    finti.rifiuta = true
    await expect(tasks.update(nuova.id, { schedule_json: una(5 * ORA).json })).rejects.toMatchObject({ reason: 'refused' })
    expect(finti.lavori.get(nuova.id)).toMatchObject({ nextRunAtMillis: prima.quando })
    expect(await piano(nuova.id)).toMatchObject(JSON.parse(prima.json))
})

it('⛔ all’avvio: la futura senza lavoro si arma, il lavoro senza riga si disdice, l’ora passata è «non partita»', async () => {
    const futura = await crea(una(3 * ORA).json)
    const passata = await crea(una(3 * ORA).json)
    finti.lavori.clear()
    await deposito.updateTask(passata.id, { schedule_json: una(-ORA, { model: GEMMA.path }).json })
    finti.lavori.set('orfano', { id: 'orfano', title: 'x', modelPath: 'x', instruction: 'x', nextRunAtMillis: Date.now() + ORA })
    await sveglia()
    expect([...finti.lavori.keys()]).toEqual([futura.id])
    expect(await stato(passata.id)).toBe('missed')
    expect(talosTaskNextRun(await riga(passata.id))).toBeNull()
})

it('⛔ quelle scritte dalla 0.1.54 non partono da sole: lo dicono, e ripianificarle le arma', async () => {
    await vecchia(una(ORA).json)
    await sveglia()
    expect(finti.lavori.size).toBe(0)
    expect(await stato('vecchia')).toBe('stopped')
    expect(await piano('vecchia')).toMatchObject({ stopped: 'old' })
    await tasks.update('vecchia', { title: 'Titolo' })
    expect(finti.lavori.size).toBe(0)
    await tasks.update('vecchia', { schedule_json: una(ORA).json })
    expect([finti.lavori.size, await stato('vecchia')]).toEqual([1, 'scheduled'])
})

it('⛔ acceso il blocco dopo: i lavori spariscono da Android e la riga lo dice; spento, ripartono', async () => {
    const nuova = await crea(una(ORA).json)
    await sveglia()
    finti.blocco = true
    await sveglia()
    expect(finti.lavori.size).toBe(0)
    expect(await piano(nuova.id)).toMatchObject({ stopped: 'locked' })
    expect(await stato(nuova.id)).toBe('stopped')
    expect(finti.avvisi).toHaveLength(1)
    finti.blocco = false
    await sveglia()
    expect([finti.lavori.has(nuova.id), await stato(nuova.id)]).toEqual([true, 'scheduled'])
})

it('⛔ il risultato si salva nell’attività, sempre; quella di una volta sola è completata', async () => {
    const nuova = await crea(una(ORA).json)
    await sveglia()
    finti.lavori.clear()
    finti.esiti = [{ key: 'k1', id: nuova.id, ranAtMillis: Date.now() + ORA, text: 'Tre note.', ok: true }]
    const [vista] = await tasks.list()
    expect(vista).toMatchObject({ status: 'done', last_run_at: expect.any(String) })
    expect(await piano(nuova.id)).toMatchObject({ last: { text: 'Tre note.', ok: true } })
    expect(finti.esiti).toEqual([])
    await tasks.update(nuova.id, { schedule_json: null })
    expect(await piano(nuova.id)).toMatchObject({ last: { text: 'Tre note.' } })
})

it('la singola resta completata alla seconda lettura anche se una scrittura separata dello stato fallirebbe', async () => {
    const { quando, json } = una(ORA)
    const nuova = await crea(json)
    await sveglia()
    finti.lavori.clear()
    finti.esiti = [{ key: 'singola', id: nuova.id, ranAtMillis: quando, text: 'Tre note.', ok: true }]
    const separata = vi.spyOn(deposito, 'setTaskStatus').mockRejectedValueOnce(new Error('interruzione'))
    const salva = vi.spyOn(deposito, 'updateTask')
    const [prima] = await tasks.list()
    const [seconda] = await tasks.list()
    const conclusa = { status: 'done', last_run_at: new Date(quando).toISOString() }
    expect(seconda).toMatchObject(conclusa)
    expect(prima).toMatchObject(conclusa)
    expect(await piano(nuova.id)).toMatchObject({ last: { at: quando, text: 'Tre note.', ok: true } })
    expect(separata).not.toHaveBeenCalled()
    expect(salva).toHaveBeenCalledTimes(1)
    expect(finti.esiti).toEqual([])
    expect(finti.lavori.size).toBe(0)
})

it('se manca spazio alla prima scrittura Android conserva il risultato fino al tentativo riuscito', async () => {
    const { quando, json } = una(ORA)
    const nuova = await crea(json)
    await sveglia()
    finti.lavori.clear()
    const esito = { key: 'riprova', id: nuova.id, ranAtMillis: quando, text: 'Due note.', ok: true }
    finti.esiti = [esito]
    vi.spyOn(deposito, 'updateTask').mockRejectedValueOnce(new Error('SQLITE_FULL'))
    const [prima] = await tasks.list()
    expect(prima).toMatchObject({ status: 'todo', last_run_at: null, schedule_json: nuova.schedule_json })
    expect(finti.esiti).toEqual([esito])
    const [seconda] = await tasks.list()
    expect(seconda).toMatchObject({ status: 'done', last_run_at: new Date(quando).toISOString() })
    expect(await piano(nuova.id)).toMatchObject({ last: { at: quando, text: 'Due note.', ok: true } })
    expect(finti.esiti).toEqual([])
    expect(finti.lavori.size).toBe(0)
})

it('una riconsegna dopo il salvataggio non riporta la ricorrente al suo primo risultato', async () => {
    const { id } = await crea(JSON.stringify({ kind: 'interval', everyMinutes: 120 }))
    await sveglia()
    const ora = Date.now()
    const esiti = [ora - 2 * ORA, ora].map((at, i) => ({
        id, key: id + '@' + at, ranAtMillis: at, text: 'Risultato ' + i, ok: true,
    }))
    finti.esiti = [...esiti]
    await tasks.list()
    const prima = await riga(id)
    expect(prima.last_run_at).toBe(new Date(ora).toISOString())
    // Chiusura dopo il salvataggio e prima della conferma ad Android.
    finti.esiti = [...esiti]
    const salva = deposito.updateTask.bind(deposito)
    const scritture = vi.spyOn(deposito, 'updateTask').mockImplementation(async (id, patch) => {
        if (patch.last_run_at === prima.last_run_at) throw new Error('SQLITE_FULL')
        return salva(id, patch)
    })
    await sveglia()
    expect(await riga(id)).toEqual(prima)
    expect(scritture).not.toHaveBeenCalled()
    expect(finti.esiti).toEqual([])
})

it('riprende per attività in ordine di consegna anche se cambia l’orologio', async () => {
    const regola = JSON.stringify({ kind: 'interval', everyMinutes: 120 })
    const a = await crea(regola)
    const b = await crea(regola)
    await sveglia()
    const ora = Date.now()
    const giro = (id: string, at: number, text: string) => ({ id, key: id + '@' + at, ranAtMillis: at, text, ok: true })
    const scritto = giro(a.id, ora, 'Primo')
    finti.esiti = [scritto]
    await tasks.list()
    const scritture = vi.spyOn(deposito, 'updateTask')
    finti.esiti = [giro(b.id, ora, 'Altra attività'), scritto, giro(a.id, ora - ORA, 'Ora cambiata')]
    await tasks.list()
    expect(scritture.mock.calls.map(([id]) => id)).toEqual([b.id, a.id])
    expect(await piano(a.id)).toMatchObject({ last: { text: 'Ora cambiata' } })
    expect(await piano(b.id)).toMatchObject({ last: { text: 'Altra attività' } })
    expect(finti.esiti).toEqual([])
})

it('un giro periodico salva il testo e lascia attiva la ricorrenza', async () => {
    const nuova = await crea(JSON.stringify({ kind: 'interval', everyMinutes: 120 }))
    await sveglia()
    const quando = Date.now()
    finti.esiti = [{ key: 'periodica', id: nuova.id, ranAtMillis: quando, text: 'Una nota.', ok: true }]
    const [vista] = await tasks.list()
    expect(vista).toMatchObject({ status: 'todo', last_run_at: new Date(quando).toISOString() })
    expect(await piano(nuova.id)).toMatchObject({ kind: 'interval', everyMinutes: 120, last: { text: 'Una nota.', ok: true } })
    expect(finti.lavori.has(nuova.id)).toBe(true)
    expect(finti.esiti).toEqual([])
})

it('un giro andato male si dice: una volta sola non resta «pianificata»', async () => {
    const nuova = await crea(una(ORA).json)
    await sveglia()
    finti.lavori.clear()
    finti.esiti = [{ key: 'k1', id: nuova.id, ranAtMillis: Date.now() + ORA, text: '', ok: false, reason: 'failed' }]
    await tasks.list()
    expect(await piano(nuova.id)).toMatchObject({ stopped: 'failed', last: { ok: false } })
    expect(await stato(nuova.id)).toBe('stopped')
})

it('⛔ una già partita non è fra quelle da annullare, e la riconciliazione non la tocca', async () => {
    const nuova = await crea(una(ORA).json)
    await sveglia()
    finti.lavori.get(nuova.id)!.running = true
    expect(await talosScheduledAutonomousTasks()).toEqual([])
    await deposito.updateTask(nuova.id, { schedule_json: una(-60_000, { model: GEMMA.path }).json })
    await tasks.list()
    expect(finti.lavori.has(nuova.id)).toBe(true)
    expect(await stato(nuova.id)).toBe('scheduled')
})

it('tolto il modello dal dispositivo, la riga lo dice e Android non la fa partire', async () => {
    const nuova = await crea(una(ORA).json)
    await sveglia()
    finti.modelli = []
    await tasks.list()
    expect([finti.lavori.size, (await piano(nuova.id))!.stopped]).toEqual([0, 'model'])
})

/** Tablet, 31/12/2026: app force-stopped over the time of two tasks. Android drops the jobs, the plugin's own list stays (`armed: false`). */
it('⛔ sveglia tolta da Android e ora passata: alla riapertura è mancata, e si dice quale', async () => {
    const nuova = await crea(una(ORA).json)
    await deposito.updateTask(nuova.id, { schedule_json: una(-60_000, { model: GEMMA.path }).json })
    Object.assign(finti.lavori.get(nuova.id)!, { nextRunAtMillis: una(-60_000).quando, armed: false })
    await sveglia()
    expect(await stato(nuova.id)).toBe('missed')
    expect(finti.avvisi).toHaveLength(1)
    expect(JSON.stringify(finti.avvisi)).toContain('Mattina')
    await sveglia()
    expect(finti.avvisi).toHaveLength(1)
})

it('la stessa ora passata, ma Android ha ancora la sveglia: sta per partire, niente avviso', async () => {
    const nuova = await crea(una(ORA).json)
    await deposito.updateTask(nuova.id, { schedule_json: una(-60_000, { model: GEMMA.path }).json })
    Object.assign(finti.lavori.get(nuova.id)!, { nextRunAtMillis: una(-60_000).quando, armed: true })
    await sveglia()
    expect([await stato(nuova.id), finti.avvisi]).toEqual(['scheduled', []])
})

it('⛔ una che si ripete torna alla prossima ora, col giro saltato scritto e detto una volta sola', async () => {
    const nuova = await crea(JSON.stringify({ kind: 'daily', at: '08:00' }))
    const persa = finti.lavori.get(nuova.id)!.nextRunAtMillis
    finti.lavori.get(nuova.id)!.armed = false
    const dopo = persa + 10 * 60_000
    vi.useFakeTimers({ now: dopo, toFake: ['Date'] })
    try { await sveglia(); await sveglia() } finally { vi.useRealTimers() }
    expect(finti.lavori.get(nuova.id)!.nextRunAtMillis).toBeGreaterThan(dopo)
    expect(await piano(nuova.id)).toMatchObject({ last: { at: persa, ok: false, why: 'missed' } })
    expect(finti.avvisi).toHaveLength(1)
    expect(JSON.stringify(finti.avvisi)).toContain('Mattina')
})

/** `quante` missed one-off tasks, titled A, B, C… */
async function mancate(quante: number) {
    const nate = []
    for (let i = 0; i < quante; i += 1) {
        const nuova = await crea(una(ORA).json)
        await deposito.updateTask(nuova.id, { title: 'ABCDEFGH'[i]!, schedule_json: una(-60_000, { model: GEMMA.path }).json })
        Object.assign(finti.lavori.get(nuova.id)!, { nextRunAtMillis: una(-60_000).quando, armed: false })
        nate.push(nuova.id)
    }
    return nate
}
const detto = () => (finti.avvisi as unknown as { message: string }[]).map(({ message }) => message)

it.each([[3, 0, ''], [4, 1, ' and 1 more'], [6, 3, ' and 3 more']])('%i missed: three titles are said, the other %i only counted', async (quante, _altre, coda) => {
    await mancate(quante)
    await sveglia()
    const titoli = detto()[0]!.replace(/^.*: /, '').replace(/( and \d+ more)?\.$/, '')
    expect(detto()).toEqual([`Did not start at their time: ${titoli}${coda}.`])
    expect(titoli.split(', ')).toHaveLength(3)
})

it('a check that fails halfway still tells the rows it wrote, and the rest the next time; a missed one is never armed again', async () => {
    const nate = await mancate(2)
    const vera = deposito.updateTask.bind(deposito)
    let scritte = 0
    deposito.updateTask = async (...a) => { scritte += 1; if (scritte === 2) throw new Error('disk'); return vera(...a) }
    await sveglia()
    expect(detto()).toHaveLength(1)
    deposito.updateTask = vera
    await sveglia()
    await sveglia()
    expect(detto().map((m) => m.replace(/^.*: |\.$/g, '')).sort()).toEqual(['A', 'B'])
    expect(await Promise.all(nate.map(stato))).toEqual(['missed', 'missed'])
    expect(finti.lavori.size).toBe(0)
})

it('one that had started and was killed did start: it says «failed», with no missed notice; a repeating one takes its next time', async () => {
    const [sola] = await mancate(1)
    const spesso = await crea(JSON.stringify({ kind: 'daily', at: '08:00' }))
    const partita = Date.now() - 50_000
    for (const id of [sola!, spesso.id]) Object.assign(finti.lavori.get(id)!, { startedAt: partita, armed: false })
    await sveglia()
    expect(finti.avvisi).toEqual([])
    expect(await piano(sola!)).toMatchObject({ stopped: 'failed', last: { at: partita, ok: false, why: 'failed' } })
    expect(await piano(spesso.id)).toMatchObject({ last: { at: partita, ok: false, why: 'failed' } })
    expect([await stato(spesso.id), finti.lavori.get(spesso.id)!.armed]).toEqual(['scheduled', undefined])
})

it('started and still in the hands of Android: nothing is touched', async () => {
    const [sola] = await mancate(1)
    await deposito.updateTask(sola!, { schedule_json: una(-2 * ORA, { model: GEMMA.path }).json })
    Object.assign(finti.lavori.get(sola!)!, { startedAt: Date.now() - 50_000, armed: true })
    await sveglia()
    expect([await stato(sola!), finti.avvisi, finti.lavori.size]).toEqual(['scheduled', [], 1])
})

it('⛔ l’avviso «rimesse in ordine» resta finché c’è un’attività a cui riferirlo, e poi si spegne', async () => {
    finti.ripartite = true
    const nuova = await crea(una(ORA).json)
    await sveglia()
    expect(finti.ripartite).toBe(true)
    await tasks.remove(nuova.id)
    await tasks.list()
    expect(finti.ripartite).toBe(false)
})
