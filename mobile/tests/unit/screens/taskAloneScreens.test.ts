// @vitest-environment jsdom
/** Un'attività che parte da sola, vista dalla persona: che cosa manca PRIMA di salvare, perché non è partita, che cosa ha risposto. */
import { beforeEach, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import type { TalosLocalTask } from '@/repositories/chatRepository'

const finti = vi.hoisted(() => ({
    pronta: { reason: null as string | null, models: [] as { path: string, name: string }[], model: null as unknown },
    rotta: { name: 'task-new', params: {} as Record<string, string> },
    riga: null as unknown,
    ripartite: false,
    push: vi.fn(async () => undefined),
    update: vi.fn(async (_id: string, patch: object) => ({ ...(finti.riga as object), ...patch })),
    create: vi.fn(async (input: object) => input),
    avvisi: vi.fn(async () => undefined),
}))
vi.mock('@/services/taskSchedules', () => ({
    talosTaskReadiness: async () => finti.pronta,
    talosTaskLastRun: (riga: { schedule_json: string | null }) => (JSON.parse(riga.schedule_json ?? 'null') as { last?: unknown } | null)?.last,
}))
/** Come il telefono: chi chiede consuma la risposta. */
vi.mock('@/services/taskRuns', () => ({ talosTasksRestarted: async () => { const era = finti.ripartite; finti.ripartite = false; return era } }))
vi.mock('@/services/devicePermissions', () => ({ openTalosAppSettings: finti.avvisi }))
vi.mock('@/stores/chatController', () => ({ useChatController: () => ({ tasks: { list: async () => [finti.riga], create: finti.create, update: finti.update, setStatus: vi.fn(), remove: vi.fn() } }) }))
vi.mock('vue-router', () => ({ useRouter: () => ({ push: finti.push, replace: vi.fn(), back: vi.fn() }), useRoute: () => finti.rotta }))
vi.mock('@/i18n', () => ({ useTalosI18n: () => ({ t: (key: string) => key, tTesto: (key: string) => key, locale: { value: 'it' } }) }))
vi.mock('@/stores/notificationCentre', () => ({ talosNotify: vi.fn() }))
vi.mock('@/components/talos/tasks/taskExport', () => ({ exportTalosTaskText: vi.fn() }))

const attivita = (piano: object | null, altro: Partial<TalosLocalTask> = {}): TalosLocalTask => ({
    id: 't1', title: 'Riassunto', description: null, run_id: null, priority: 'normal', status: 'todo', content_origin: 'user-direct',
    schedule_json: piano && JSON.stringify(piano), instruction: 'Riassumi', last_run_at: null, paused: false,
    created_at: '2026-09-01T08:00:00.000Z', updated_at: '2026-09-01T08:00:00.000Z', ...altro,
})
const uno = { path: '/m/uno.gguf', name: 'Uno' }
const due = { path: '/m/due.gguf', name: 'Due' }

async function modulo() {
    const wrapper = mount((await import('@/screens/TaskNewScreen.vue')).default)
    await flushPromises()
    return wrapper
}
async function pagina() {
    finti.rotta = { name: 'task-item', params: { id: 't1' } }
    const wrapper = mount((await import('@/screens/TaskItemScreen.vue')).default)
    await flushPromises()
    return wrapper
}
const accendi = async (wrapper: Awaited<ReturnType<typeof modulo>>) => {
    await wrapper.get('[data-testid="talos-task-schedule-enable"]').trigger('click')
    await flushPromises()
}

beforeEach(async () => {
    finti.pronta = { reason: null, models: [uno, due], model: uno }
    finti.rotta = { name: 'task-new', params: {} }
    finti.riga = attivita(null)
    // Una bozza tenuta dalla prova di prima si ritrova alla prima apertura: qui la si consuma.
    ;(await modulo()).unmount()
    vi.clearAllMocks()
})

it.each([
    ['model', 'tasks.openModels'], ['notifications', 'tasks.openNotifications'], ['locked', 'tasks.openLock'],
])('⛔ manca qualcosa (%s): il modulo lo dice prima di salvare, e apre il punto giusto', async (reason, apri) => {
    finti.pronta = { reason, models: [], model: null }
    const wrapper = await modulo()
    expect(wrapper.find('[data-testid="talos-task-alone-missing"]').exists()).toBe(false)
    await accendi(wrapper)
    expect(wrapper.get('[data-testid="talos-task-alone-missing"]').text()).toContain(`tasks.why.${reason}`)
    const tasto = wrapper.get('[data-testid="talos-task-alone-open"]')
    expect(tasto.text()).toBe(apri)
    await tasto.trigger('click')
    await flushPromises()
    expect(finti.push.mock.calls.length + finti.avvisi.mock.calls.length).toBe(1)
})

it('⛔ aprire le impostazioni dal modulo non perde quello che si è scritto, e un modulo nuovo dopo è vuoto', async () => {
    finti.pronta = { reason: 'model', models: [], model: null }
    const titolo = '[data-testid="talos-task-title"]'
    const scritto = (wrapper: Awaited<ReturnType<typeof modulo>>) => (wrapper.get(titolo).element as HTMLInputElement).value
    let wrapper = await modulo()
    await wrapper.get(titolo).setValue('Riassunto del mattino')
    await accendi(wrapper)
    await wrapper.get('[data-testid="talos-task-alone-open"]').trigger('click')
    wrapper.unmount()
    wrapper = await modulo()
    expect(scritto(wrapper)).toBe('Riassunto del mattino')
    expect(wrapper.find('[data-testid="talos-task-alone-missing"]').exists()).toBe(true)
    wrapper.unmount()
    expect(scritto(await modulo())).toBe('')
})

it('la bozza di una modifica si ritrova, ma non copre un’attività cambiata nel frattempo', async () => {
    finti.pronta = { reason: 'model', models: [], model: null }
    finti.rotta = { name: 'task-edit', params: { id: 't1' } }
    const titolo = '[data-testid="talos-task-title"]'
    for (const [cambiata, atteso] of [[false, 'Scritto da me'], [true, 'Cambiato dalla chat']] as const) {
        finti.riga = attivita({ kind: 'daily', at: '07:30' })
        let wrapper = await modulo()
        await wrapper.get(titolo).setValue('Scritto da me')
        await wrapper.get('[data-testid="talos-task-alone-open"]').trigger('click')
        wrapper.unmount()
        if (cambiata) finti.riga = attivita({ kind: 'daily', at: '07:30' }, { title: 'Cambiato dalla chat' })
        wrapper = await modulo()
        expect((wrapper.get(titolo).element as HTMLInputElement).value).toBe(atteso)
        wrapper.unmount()
    }
})

it('dice che cosa riceve il modello, e con più modelli lo fa scegliere', async () => {
    const wrapper = await modulo()
    await accendi(wrapper)
    expect(wrapper.get('[data-testid="talos-task-alone-hint"]').text()).toBe('tasks.aloneHint')
    await wrapper.get('[data-testid="talos-task-alone-model"]').setValue(due.path)
    await wrapper.get('[data-testid="talos-task-title"]').setValue('Riassunto')
    await wrapper.get('[data-testid="talos-task-instruction"]').setValue('Riassumi')
    await wrapper.get('form').trigger('submit')
    await flushPromises()
    const { schedule_json } = finti.create.mock.calls[0]![0] as { schedule_json: string }
    expect(JSON.parse(schedule_json)).toMatchObject({ kind: 'daily', model: due.path })
})

it('⛔ ferma: la pagina dice perché, non promette un orario, e «Pianifica di nuovo» la riarma', async () => {
    const piano = { kind: 'daily', at: '07:30', stopped: 'old' }
    finti.riga = attivita(piano)
    const wrapper = await pagina()
    expect(wrapper.get('[data-testid="talos-task-item-stopped"]').text()).toBe('tasks.why.old')
    expect(wrapper.text()).not.toContain('tasks.timingHint')
    await wrapper.get('[data-testid="talos-task-item-again"]').trigger('click')
    await flushPromises()
    expect(finti.update).toHaveBeenCalledWith('t1', { paused: false })
})

it('⛔ un’ora già passata non si ripianifica uguale: si va a cambiarla', async () => {
    finti.riga = attivita({ kind: 'once', date: '2026-01-02', at: '07:30', stopped: 'missed' })
    const wrapper = await pagina()
    expect(wrapper.get('[data-testid="talos-task-item-stopped"]').text()).toBe('tasks.why.missed')
    await wrapper.get('[data-testid="talos-task-item-again"]').trigger('click')
    expect(finti.update).not.toHaveBeenCalled()
    expect(finti.push).toHaveBeenCalledWith({ name: 'task-edit', params: { id: 't1' } })
})

it('l’ultimo risultato si legge nell’attività, anche quando è andata male', async () => {
    finti.riga = attivita({ last: { at: 1_800_000_000_000, ok: true, text: 'Tre appunti nuovi.' } }, { status: 'done' })
    expect((await pagina()).get('[data-testid="talos-task-item-last"]').text()).toContain('Tre appunti nuovi.')
    finti.riga = attivita({ kind: 'daily', at: '07:30', last: { at: 1_800_000_000_000, ok: false, text: '', why: 'failed' } })
    expect((await pagina()).get('[data-testid="talos-task-item-last"]').text()).toContain('tasks.why.failed')
})

it('⛔ se le partenze si erano rotte e sono state rimesse in ordine, la pagina lo dice: una volta sola', async () => {
    finti.ripartite = true
    finti.riga = attivita({ kind: 'daily', at: '08:00', model: uno.path })
    const prima = await pagina()
    expect(prima.get('[data-testid="talos-task-item-restarted"]').text()).toBe('tasks.why.restarted')
    prima.unmount()
    expect((await pagina()).find('[data-testid="talos-task-item-restarted"]').exists()).toBe(false)
})

it('⛔ chi esce prima che la pagina sia pronta non consuma l’avviso', async () => {
    finti.ripartite = true
    finti.riga = attivita({ kind: 'daily', at: '08:00', model: uno.path })
    finti.rotta = { name: 'task-item', params: { id: 't1' } }
    mount((await import('@/screens/TaskItemScreen.vue')).default).unmount()
    await flushPromises()
    expect(finti.ripartite).toBe(true)
    finti.ripartite = false
})

it.each([
    ['non parte da sola', null, {}],
    ['è in pausa', { kind: 'daily', at: '08:00', model: uno.path }, { paused: true }],
])('un’attività che %s non consuma l’avviso: lo dirà una che parte', async (_nome, piano, altro) => {
    finti.ripartite = true
    finti.riga = attivita(piano, altro)
    expect((await pagina()).find('[data-testid="talos-task-item-restarted"]').exists()).toBe(false)
    expect(finti.ripartite).toBe(true)
    finti.ripartite = false
})
