// @vitest-environment jsdom
/** Secondo blocco, le attività che partono da sole: crearne una e annullarla. */
import { afterAll, beforeAll, beforeEach, expect, it, vi } from 'vitest'

const finti = vi.hoisted(() => ({
    partenze: [] as { id: string, title: string, nextRunAtMillis: number }[],
    righe: new Map<string, Record<string, unknown>>(),
    manca: null as string | null,
    rifiuto: null as string | null,
    guasto: false,
    nonDisdice: false,
}))
vi.mock('@capacitor/preferences', () => ({ Preferences: { get: async () => ({ value: null }), set: async () => {}, remove: async () => {} } }))
vi.mock('@/stores/settings', () => ({ useSettingsStore: () => ({ state: { security: { app_lock_enabled: false } } }) }))
vi.mock('@/lib/tools/chainStore', () => ({ talosWriteOriginFor: async () => 'external' }))
vi.mock('@/services/taskRuns', () => ({
    talosAutonomousTasksAreSupported: () => true,
    talosScheduledAutonomousTasks: async () => finti.partenze,
    talosCancelAutonomousTask: async (id: string) => {
        if (finti.nonDisdice) { finti.partenze = []; return false } // l'elenco che non si legge torna vuoto
        finti.partenze = finti.partenze.filter((voce) => voce.id !== id)
        return true
    },
    talosScheduleAutonomousTask: async () => { throw new Error('la chat non arma per conto suo') },
}))
vi.mock('@/services/taskSchedules', () => ({
    talosTaskReadiness: async (path?: string) => ({ reason: finti.manca, models: [], model: path ? { path, name: 'x' } : null }),
}))

import { __resetTalosI18nForTests } from '@/i18n'
import { banco, inItaliano } from './azioniTalosBanco'

const anno = new Date().getFullYear() + 1
const FUSO = Intl.DateTimeFormat().resolvedOptions().timeZone
/** La facciata vera scrive la riga E arma: qui ne resta il contratto, provato in `taskSchedules.test.ts`. */
const tasks = {
    create: async (riga: Record<string, unknown>) => {
        if (finti.rifiuto) throw Object.assign(new Error('Non pianificata'), { reason: finti.rifiuto })
        finti.righe.set('r1', riga)
        finti.partenze.push({ id: 'r1', title: String(riga.title), nextRunAtMillis: new Date(anno, 2, 2, 8, 30).getTime() })
        return { ...riga, id: 'r1' }
    },
    list: async () => [...finti.righe].map(([id, riga]) => ({ ...riga, id })),
    update: async (id: string, pezzo: { schedule_json?: string | null }) => {
        if (finti.guasto) throw new Error('database closed')
        Object.assign(finti.righe.get(id)!, pezzo)
        if (pezzo.schedule_json === null) finti.partenze = finti.partenze.filter((voce) => voce.id !== id)
    },
}
let modelli = [{ id: 'gemma.gguf', nome: 'Gemma', path: '/m/gemma.gguf', inUso: false }]
const { carta, fai, scrive, chiedeSempre } = banco({ prestito: { sessione: 'qui', controllore: { tasks }, deposito: {} }, modelli: async () => modelli })
const DOMANI = { value: `${anno}-03-02 08:30 | Riassumi gli appunti della settimana` }

beforeAll(inItaliano)
afterAll(() => { __resetTalosI18nForTests() })
beforeEach(() => {
    finti.partenze = [{ id: 't1', title: 'Riassunto', nextRunAtMillis: new Date(anno, 0, 2, 7).getTime() }]
    finti.manca = null
    finti.rifiuto = null
    finti.guasto = false
    finti.righe.clear()
    modelli = [{ id: 'gemma.gguf', nome: 'Gemma', path: '/m/gemma.gguf', inUso: false }]
})

it('⛔ crearne una chiede ogni volta: quando, quante volte, con che modello e il compito intero', async () => {
    expect(scrive('task.schedule')).toBe(true)
    expect(await chiedeSempre('task.schedule')).toBe(true)
    const frase = await carta('task.schedule', DOMANI)
    expect(frase).toMatch(new RegExp(`^Pianifica un’attività che parte da sola: 2 mar ${anno}, 08:30, una volta sola, con Gemma\\. Riceve solo questa istruzione, senza web né attrezzi; l’ora esatta la decide Android\\. Compito: «Riassumi gli appunti della settimana»$`, 'u'))
    const lungo = `${anno}-03-02 08:30 | ${'parola '.repeat(39)}fine`
    expect(await carta('task.schedule', { value: lungo })).toContain('parola fine»')
    expect((await fai('task.schedule', { value: `${anno}-03-02 08:30 | ${'x'.repeat(281)}` })).ok).toBe(false)
})

it('⛔ la carta più lunga possibile tiene ancora tutto il compito', async () => {
    modelli = [{ id: 'g', nome: 'N'.repeat(200), path: '/m/g', inUso: true }]
    expect(await carta('task.schedule', { value: `${anno}-03-02 08:30 | ${'x'.repeat(279)}y` })).toMatch(/xy»$/u)
})

it('⛔ creata passa dalla stessa strada della schermata, col modello scelto; l’ora al modello è locale, col fuso', async () => {
    const esito = await fai('task.schedule', DOMANI)
    expect(esito.ok).toBe(true)
    expect(JSON.stringify(esito)).toContain(`${anno}-03-02 08:30 (${FUSO})`)
    expect(JSON.stringify(esito)).not.toMatch(/\d{2}:\d{2}:\d{2}(\.\d+)?Z/u)
    const riga = finti.righe.get('r1')!
    expect(riga).toMatchObject({ instruction: 'Riassumi gli appunti della settimana', content_origin: 'external' })
    expect(JSON.parse(String(riga.schedule_json))).toMatchObject({ kind: 'once', date: `${anno}-03-02`, at: '08:30', model: '/m/gemma.gguf' })
    expect((await fai('task.scheduled')).content).toContain(`starts ${anno}-03-02 08:30 (${FUSO})`)
})

it('⛔ se Android non la accetta lo dice, e non dice «fatto»', async () => {
    finti.rifiuto = 'refused'
    expect(await fai('task.schedule', DOMANI)).toMatchObject({ ok: false, content: expect.stringContaining('Android') })
    expect(finti.righe.size).toBe(0)
})

it.each([
    ['senza momento', 'Riassumi'], ['nel passato', '2020-01-01 08:00 | x'], ['un giorno che non esiste', `${anno}-02-31 08:00 | x`],
])('%s: non si può, e non esce la carta', async (_caso, value) => {
    expect(await carta('task.schedule', { value })).toBeNull()
    expect((await fai('task.schedule', { value })).ok).toBe(false)
    expect(finti.righe.size).toBe(0)
})

it.each([
    ['locked', 'app lock', 'settings.account'], ['notifications', 'notifications', 'settings.privacy'], ['model', 'model on this device', 'settings.models'],
])('⛔ manca qualcosa (%s): lo dice PRIMA della carta, e dice che cosa aprire', async (manca, parola, luogo) => {
    finti.manca = manca
    expect(await carta('task.schedule', DOMANI)).toBeNull()
    const { ok, content } = await fai('task.schedule', DOMANI)
    expect(ok).toBe(false)
    expect(content).toContain(parola)
    expect(content).toContain(luogo)
    expect(finti.righe.size).toBe(0)
})

it('senza nessun modello scaricato lo dice', async () => {
    modelli = []
    finti.manca = 'model'
    expect((await fai('task.schedule', DOMANI)).content).toContain('settings.models')
})

it('⛔ se dopo la carta il modello è un altro, non parte niente', async () => {
    await carta('task.schedule', DOMANI)
    modelli = [{ id: 'altro.gguf', nome: 'Altro', path: '/m/altro.gguf', inUso: false }]
    expect((await fai('task.schedule', DOMANI)).content).toContain('changed')
    expect(finti.partenze).toHaveLength(1)
})

it('⛔ annullarla chiede ogni volta, col nome e l’ora; se cambia dopo la carta non si tocca', async () => {
    expect(await chiedeSempre('task.unschedule')).toBe(true)
    expect(await carta('task.unschedule', { target: 't1' })).toBe(`Annulla la partenza di «Riassunto», prevista per 2 gen ${anno}, 07:00. L’attività resta nell’elenco.`)
    finti.partenze = [{ ...finti.partenze[0]!, title: 'Un’altra' }]
    expect((await fai('task.unschedule', { target: 't1' })).content).toContain('changed')
    expect(finti.partenze).toHaveLength(1)
    expect((await fai('task.unschedule', { target: 't1' })).ok).toBe(true)
    expect(finti.partenze).toEqual([])
    expect((await fai('task.unschedule', { target: 't1' })).ok).toBe(false)
})

it('⛔ annullata una con la sua riga: anche la riga smette di promettere; un guasto si dice', async () => {
    await fai('task.schedule', DOMANI)
    finti.guasto = true
    expect(await fai('task.unschedule', { target: 'r1' })).toMatchObject({ ok: false, content: expect.stringContaining('database closed') })
    finti.guasto = false
    expect((await fai('task.unschedule', { target: 'r1' })).ok).toBe(true)
    expect(finti.righe.get('r1')).toMatchObject({ schedule_json: null })
    expect(finti.partenze.some(({ id }) => id === 'r1')).toBe(false)
})

it('⛔ una senza riga che Android non toglie: non si dice «non partirà più», anche se l’elenco torna vuoto', async () => {
    finti.nonDisdice = true
    expect(await fai('task.unschedule', { target: 't1' })).toMatchObject({ ok: false, content: expect.stringContaining('may still start') })
    finti.nonDisdice = false
})

it('⛔ una già partita non si «annulla»: lo dice', async () => {
    const { ok, content } = await fai('task.unschedule', { target: 'gia-partita' })
    expect(ok).toBe(false)
    expect(content).toContain('already started')
})
