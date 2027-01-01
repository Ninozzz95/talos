// @vitest-environment jsdom
/** Il giornale messo da parte e la barra riconosciuta, con le impostazioni di produzione: qui sono finti solo i plugin. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const disco = vi.hoisted(() => ({ file: new Map<string, string>(), cartelle: new Set<string>() }))
vi.mock('@capacitor/filesystem', () => {
    const manca = () => Object.assign(new Error('The file does not exist.'), { code: 'OS-PLUG-FILE-0008' })
    const cartellaDi = (percorso: string) => percorso.split('/').slice(0, -1).join('/')
    return {
        Directory: { Data: 'DATA' },
        Encoding: { UTF8: 'utf8' },
        Filesystem: {
            readFile: async ({ path }: { path: string }) => {
                if (!disco.file.has(path)) throw manca()
                return { data: disco.file.get(path) }
            },
            mkdir: async ({ path }: { path: string }) => {
                if (disco.cartelle.has(path)) throw new Error('Directory already exists')
                disco.cartelle.add(path)
            },
            rename: async ({ from, to, directory, toDirectory }: Record<string, string>) => {
                if (directory !== 'DATA' || toDirectory !== 'DATA' || !disco.file.has(from!)) throw manca()
                if (cartellaDi(to!) && !disco.cartelle.has(cartellaDi(to!))) throw manca()
                disco.file.set(to!, disco.file.get(from!)!)
                disco.file.delete(from!)
            },
            readdir: async ({ path }: { path: string }) => {
                if (!disco.cartelle.has(path)) throw manca()
                return { files: [...disco.file.keys()].filter((f) => cartellaDi(f) === path).map((f) => ({ name: f.slice(path.length + 1) })) }
            },
        },
    }
})
vi.mock('@capacitor/core', () => ({
    Capacitor: { isNativePlatform: () => true, getPlatform: () => 'android' },
    registerPlugin: () => ({}),
}))
vi.mock('@capacitor-community/sqlite', () => ({
    CapacitorSQLite: {},
    SQLiteConnection: class { constructor() { return new Proxy(this, { get: () => async () => ({ result: false }) }) } },
}))
vi.mock('@/services/databaseKey', () => ({
    readTalosDatabaseKeyState: async () => 'managed',
    resolveTalosDatabaseKey: async () => 'b'.repeat(64),
    resolveTalosJournalKey: async () => 'b'.repeat(64),
}))

import { createCapacitorSqliteRuntime } from '@/persistence/capacitorSqliteRuntime'
import { leggiGiornale, mettiDaParteIlGiornale, MIGRATION_FILE, ultimaCopiaDaParte } from '@/persistence/giornaleSuDisco'

beforeEach(() => {
    disco.file.clear()
    disco.cartelle.clear()
    delete document.documentElement.dataset.talosBarra
})
afterEach(() => { vi.useRealTimers() })

describe('il giornale messo da parte', () => {
    it('finisce intero nella cartella esclusa dalle copie, due volte, e si sa di che giorno è', async () => {
        expect(await ultimaCopiaDaParte()).toBeNull()
        vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-28T10:00:00Z') })
        disco.file.set(MIGRATION_FILE, 'le chat di prima')
        await mettiDaParteIlGiornale()
        vi.setSystemTime(new Date('2026-12-30T10:00:00Z'))
        disco.file.set(MIGRATION_FILE, 'altre chat')
        await mettiDaParteIlGiornale()

        expect(await leggiGiornale()).toBeNull()
        expect([...disco.file.values()]).toEqual(['le chat di prima', 'altre chat'])
        // I nomi di backup_rules.xml e data_extraction_rules.xml: la cartella è esclusa intera.
        expect([...disco.file.keys()].every((nome) => /^talos-db-kept\/\d+\.json$/.test(nome))).toBe(true)
        expect(await ultimaCopiaDaParte()).toEqual(new Date('2026-12-30T10:00:00Z'))
    })
})

describe('chi è la barra, con le impostazioni di produzione', () => {
    it('la finestra della barra lascia la ripresa all\'app; la finestra dell\'app la fa', async () => {
        disco.file.set(MIGRATION_FILE, '{}')
        document.documentElement.dataset.talosBarra = '1'
        await expect(createCapacitorSqliteRuntime().connect()).rejects.toThrow('not the bar')
        delete document.documentElement.dataset.talosBarra
        await expect(createCapacitorSqliteRuntime().connect()).rejects.toThrow('TALOS_DB_MIGRATION_UNREADABLE')
        expect(await leggiGiornale()).toBe('{}')
    })
})
