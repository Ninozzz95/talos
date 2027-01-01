import { beforeEach, describe, expect, it, vi } from 'vitest'

const filesystem = vi.hoisted(() => ({ readFile: vi.fn() }))
vi.mock('@capacitor/filesystem', () => ({
    Filesystem: filesystem,
    Directory: { Data: 'DATA' },
    Encoding: { UTF8: 'utf8' },
}))

import { __resetTalosDeviceLogForTests, talosDeviceIssues } from '@/lib/talosDeviceLog'
import { createCapacitorSqliteRuntime, type TalosCapacitorSqliteGateway } from '@/persistence/capacitorSqliteRuntime'
import { TALOS_CHAT_DATABASE_VERSION } from '@/persistence/chatDatabaseSchema'
import { leggiGiornale } from '@/persistence/giornaleSuDisco'
import { creaPluginSqliteFinto } from './pluginSqliteFinto'

const TABELLA = 'CREATE TABLE talos_notes (id TEXT PRIMARY KEY NOT NULL, title TEXT);'

function giornale(righe: [string, string][]): string {
    return JSON.stringify({
        database: 'talos',
        version: TALOS_CHAT_DATABASE_VERSION,
        encrypted: true,
        mode: 'full',
        tables: [{
            name: 'talos_notes',
            schema: [{ column: 'id', value: 'TEXT PRIMARY KEY NOT NULL' }, { column: 'title', value: 'TEXT' }],
            values: righe,
        }],
    })
}

function scena(testo: string | null) {
    const plugin = creaPluginSqliteFinto()
    let salvato = testo
    // Una chiave per telefono, diversa da una prova all'altra: con una sola uguale per tutti nessuna decifratura può fallire.
    const chiave = `${crypto.randomUUID()}${crypto.randomUUID()}`.replaceAll('-', '')
    const readMigration = vi.fn(async () => salvato)
    const clearMigration = vi.fn(async () => { salvato = null })
    const daParte: string[] = []
    const setAsideMigration = vi.fn(async () => { daParte.push(salvato!); salvato = null })
    const apri = (gateway: TalosCapacitorSqliteGateway, barra: boolean) => createCapacitorSqliteRuntime({
        platform: 'native',
        gateway,
        secret: vi.fn().mockResolvedValue({ secret: chiave, fresh: false }),
        prepareWebStore: vi.fn(),
        persistMigration: vi.fn(async (nuovo: string) => { salvato = nuovo }),
        readMigration,
        clearMigration,
        setAsideMigration,
        isBar: () => barra,
    })
    const note = async () => (await plugin.disco()!.query('SELECT id, title FROM talos_notes ORDER BY id;'))
    return {
        plugin, note, readMigration, clearMigration, setAsideMigration, daParte,
        runtime: apri(plugin.gateway, false),
        barra: (gateway = plugin.finestra()) => ({ gateway, runtime: apri(gateway, true) }),
        giornaleRimasto: () => salvato,
        togliGiornale: () => { salvato = null },
    }
}

describe('resuming an interrupted migration', () => {
    beforeEach(() => { __resetTalosDeviceLogForTests() })

    it('A2-01 a database left with empty tables gets its rows back before the journal goes', async () => {
        const s = scena(giornale([['n1', 'uno'], ['n2', 'due']]))
        await s.plugin.prepara([TABELLA], TALOS_CHAT_DATABASE_VERSION)

        await s.runtime.connect()

        expect(await s.note()).toEqual([{ id: 'n1', title: 'uno' }, { id: 'n2', title: 'due' }])
        expect(s.giornaleRimasto()).toBeNull()
    })

    it('A2-02 an import that resolves without the rows keeps the journal, stops, and can be retried', async () => {
        const s = scena(giornale([['n1', 'uno']]))
        s.plugin.guasti.importSenzaRighe = true

        await expect(s.runtime.connect()).rejects.toThrow(/TALOS_DB_MIGRATION_PENDING/)
        expect(s.giornaleRimasto()).not.toBeNull()

        s.plugin.guasti.importSenzaRighe = false
        await s.runtime.connect()
        expect(await s.note()).toEqual([{ id: 'n1', title: 'uno' }])
        expect(s.giornaleRimasto()).toBeNull()
    })

    it('A2-03 a leftover journal never overwrites a database that already has its rows and newer ones', async () => {
        const s = scena(giornale([['n1', 'uno']]))
        await s.plugin.prepara(
            [TABELLA, `INSERT INTO talos_notes VALUES ('n1', 'edited later'), ('n9', 'newer');`],
            TALOS_CHAT_DATABASE_VERSION,
        )

        await s.runtime.connect()

        expect(await s.note()).toEqual([{ id: 'n1', title: 'edited later' }, { id: 'n9', title: 'newer' }])
        expect(s.plugin.gateway.importFromJson).not.toHaveBeenCalled()
        expect(s.giornaleRimasto()).toBeNull()
    })

    it.each([
        ['fewer rows', `INSERT INTO talos_notes VALUES ('n9', 'newer');`],
        ['as many rows, but other ones', `INSERT INTO talos_notes VALUES ('n8', 'newer'), ('n9', 'newer');`],
    ])('A2-04 a database in use with %s opens untouched and the journal is put aside', async (_caso, inserimento) => {
        const s = scena(giornale([['n1', 'uno'], ['n2', 'due']]))
        await s.plugin.prepara([TABELLA, inserimento], TALOS_CHAT_DATABASE_VERSION)
        const prima = await s.note()

        await s.runtime.connect()

        expect(await s.note()).toEqual(prima)
        expect(s.plugin.gateway.importFromJson).not.toHaveBeenCalled()
        // Kept under another name: left where it was, the bar would wait for it forever.
        expect(s.daParte).toEqual([giornale([['n1', 'uno'], ['n2', 'due']])])
        expect(s.clearMigration).not.toHaveBeenCalled()
        expect(talosDeviceIssues().map((issue) => issue.tag)).toContain('TALOS_DB_MIGRATION_KEPT')
    })

    it('A2-04b a journal that cannot be put aside stays, and the database still opens', async () => {
        const s = scena(giornale([['n1', 'uno'], ['n2', 'due']]))
        await s.plugin.prepara([TABELLA, `INSERT INTO talos_notes VALUES ('n9', 'newer');`], TALOS_CHAT_DATABASE_VERSION)
        s.setAsideMigration.mockRejectedValue(new Error('The operation failed.'))

        await s.runtime.connect()

        expect(s.giornaleRimasto()).not.toBeNull()
        expect(await s.note()).toEqual([{ id: 'n9', title: 'newer' }])
    })

    it('A2-05 moving to the managed key keeps the journal when the rows did not come back', async () => {
        const s = scena(null)
        await s.plugin.prepara([TABELLA, `INSERT INTO talos_notes VALUES ('n1', 'uno');`], TALOS_CHAT_DATABASE_VERSION)
        s.plugin.gateway.exportToJson = vi.fn().mockResolvedValue(JSON.parse(giornale([['n1', 'uno']])))
        s.plugin.guasti.importSenzaRighe = true

        await expect(s.runtime.adoptManagedSecret('b'.repeat(64))).rejects.toThrow(/TALOS_DB_ADOPT_FAILED/)

        expect(s.giornaleRimasto()).not.toBeNull()
        expect(s.clearMigration).not.toHaveBeenCalled()
    })

    it('A2-06 no journal: the database is not inspected at all', async () => {
        const s = scena(null)
        await s.runtime.connect()
        expect(s.plugin.gateway.createConnection).toHaveBeenCalledTimes(1)
    })
})

const CHAT = 'CREATE TABLE talos_chat_messages (id TEXT PRIMARY KEY NOT NULL, content TEXT);'
const STATO = 'CREATE TABLE talos_chat_state (key TEXT PRIMARY KEY NOT NULL, value_json TEXT, updated_at TEXT);'

describe('a journal never deletes rows it does not know about', () => {
    beforeEach(() => { __resetTalosDeviceLogForTests() })
    const chat = (s: ReturnType<typeof scena>) => s.plugin.disco()!.query('SELECT id FROM talos_chat_messages;')

    it('R1a the journal has only notes and the database has new chats', async () => {
        const s = scena(giornale([['n1', 'uno']]))
        await s.plugin.prepara([TABELLA, CHAT, `INSERT INTO talos_chat_messages VALUES ('m1', 'ciao');`], TALOS_CHAT_DATABASE_VERSION)

        await s.runtime.connect()

        expect(s.plugin.gateway.importFromJson).not.toHaveBeenCalled()
        expect(await chat(s)).toEqual([{ id: 'm1' }])
        expect(s.daParte).toHaveLength(1)
    })

    it('R1b the journal has no rows at all and the database is full', async () => {
        const s = scena(giornale([]))
        await s.plugin.prepara([TABELLA, CHAT, `INSERT INTO talos_chat_messages VALUES ('m1', 'ciao');`], TALOS_CHAT_DATABASE_VERSION)

        await s.runtime.connect()

        expect(s.plugin.gateway.importFromJson).not.toHaveBeenCalled()
        expect(await chat(s)).toEqual([{ id: 'm1' }])
        // It promises nothing: it can go.
        expect(s.giornaleRimasto()).toBeNull()
    })

    it('R1c the rows of the plugin, of Android and the pointer to the open chat are not data', async () => {
        const s = scena(giornale([['n1', 'uno']]))
        await s.plugin.prepara([
            TABELLA, STATO,
            'CREATE TABLE android_metadata (locale TEXT);', `INSERT INTO android_metadata VALUES ('it_IT');`,
            'CREATE TABLE sync_table (id INTEGER PRIMARY KEY AUTOINCREMENT, sync_date INTEGER);',
            'INSERT INTO sync_table (sync_date) VALUES (1);',
            `INSERT INTO talos_chat_state VALUES ('active_session_id', 'null', '');`,
        ], TALOS_CHAT_DATABASE_VERSION)

        await s.runtime.connect()

        expect(await s.note()).toEqual([{ id: 'n1', title: 'uno' }])
        expect(s.giornaleRimasto()).toBeNull()
    })

    it('R1d a draft someone was writing is data', async () => {
        const s = scena(giornale([['n1', 'uno']]))
        await s.plugin.prepara([TABELLA, STATO, `INSERT INTO talos_chat_state VALUES ('composer_draft:s1', '"ciao"', '');`], TALOS_CHAT_DATABASE_VERSION)

        await s.runtime.connect()

        expect(s.plugin.gateway.importFromJson).not.toHaveBeenCalled()
    })
})

describe('the app and the bar over the same file', () => {
    beforeEach(() => { __resetTalosDeviceLogForTests() })

    it('R2a the bar never resumes the journal: it stops, touches nothing, and works once the app has finished', async () => {
        const s = scena(giornale([['n1', 'uno']]))
        await s.plugin.prepara([TABELLA], TALOS_CHAT_DATABASE_VERSION)
        const barra = s.barra()

        await expect(barra.runtime.connect()).rejects.toThrow(/TALOS_DB_MIGRATION_PENDING/)
        expect(barra.gateway.createConnection).not.toHaveBeenCalled()
        expect(barra.gateway.importFromJson).not.toHaveBeenCalled()
        expect(s.giornaleRimasto()).not.toBeNull()

        await s.runtime.connect()
        await (await barra.runtime.connect()).run(`INSERT INTO talos_notes VALUES ('n2', 'from the bar');`)
        expect(await s.note()).toEqual([{ id: 'n1', title: 'uno' }, { id: 'n2', title: 'from the bar' }])
    })

    it('R2b the journal another window has just finished is not imported again', async () => {
        const s = scena(giornale([['n1', 'uno']]))
        await s.plugin.prepara([TABELLA], TALOS_CHAT_DATABASE_VERSION)
        s.readMigration.mockImplementationOnce(async () => giornale([['n1', 'uno']]))
            .mockImplementationOnce(async () => {
                await s.plugin.disco()!.execute(`INSERT INTO talos_notes VALUES ('n1', 'uno'), ('n2', 'new');`)
                s.togliGiornale()
                return null
            })

        await s.runtime.connect()

        expect(s.plugin.gateway.importFromJson).not.toHaveBeenCalled()
        expect(await s.note()).toHaveLength(2)
    })

    it('R2c rows written after the first look are seen before the overwrite', async () => {
        const s = scena(giornale([['n1', 'uno']]))
        await s.plugin.prepara([TABELLA], TALOS_CHAT_DATABASE_VERSION)
        const testo = giornale([['n1', 'uno']])
        s.readMigration.mockImplementationOnce(async () => testo).mockImplementationOnce(async () => {
            await s.plugin.disco()!.execute(`INSERT INTO talos_notes VALUES ('n2', 'new');`)
            return testo
        })

        await s.runtime.connect()

        expect(s.plugin.gateway.importFromJson).not.toHaveBeenCalled()
        expect(await s.note()).toEqual([{ id: 'n2', title: 'new' }])
    })

    it('R2d a journal replaced meanwhile stops the boot instead of importing the old one', async () => {
        const s = scena(giornale([['n2', 'due']]))
        s.readMigration.mockImplementationOnce(async () => giornale([['n1', 'uno']]))

        await expect(s.runtime.connect()).rejects.toThrow(/TALOS_DB_MIGRATION_PENDING/)
        expect(s.plugin.gateway.importFromJson).not.toHaveBeenCalled()

        await s.runtime.connect()
        expect(await s.note()).toEqual([{ id: 'n2', title: 'due' }])
    })
})

describe('reading the journal', () => {
    beforeEach(() => { filesystem.readFile.mockReset(); __resetTalosDeviceLogForTests() })

    it.each([['the app', false], ['the bar', true]])('R4a an empty journal beside a database does not stop %s, and is logged', async (_chi, barra) => {
        const s = scena(null)
        await s.plugin.prepara([TABELLA, `INSERT INTO talos_notes VALUES ('n1', 'uno');`], TALOS_CHAT_DATABASE_VERSION)
        s.readMigration.mockImplementation(leggiGiornale)
        filesystem.readFile.mockResolvedValue({ data: '' })

        await (barra ? s.barra().runtime : s.runtime).connect()

        expect(await s.note()).toEqual([{ id: 'n1', title: 'uno' }])
        expect(talosDeviceIssues().map((issue) => issue.tag)).toContain('TALOS_DB_MIGRATION_EMPTY')
    })

    it('R4b an empty journal without a database stops: the chats are gone and an empty app would hide it', async () => {
        const s = scena(null)
        s.readMigration.mockImplementation(leggiGiornale)
        filesystem.readFile.mockResolvedValue({ data: '' })

        await expect(s.runtime.connect()).rejects.toThrow(/TALOS_DB_MIGRATION_PENDING/)
        expect(s.plugin.disco()).toBeNull()
    })

    it.each([
        ['Android and iOS', Object.assign(new Error('The file does not exist.'), { code: 'OS-PLUG-FILE-0008' })],
        ['the browser', new Error('File does not exist.')],
    ])('A3-01 a missing file on %s is no journal', async (_dove, errore) => {
        filesystem.readFile.mockRejectedValue(errore)
        await expect(leggiGiornale()).resolves.toBeNull()
    })

    it.each([
        ['a native fault', Object.assign(new Error('The operation failed.'), { code: 'OS-PLUG-FILE-0013' })],
        ['a native fault whose text mentions existence', Object.assign(new Error('File does not exist.'), { code: 'OS-PLUG-FILE-0007' })],
        ['a fault without a code', new Error('Not enough memory')],
    ])('A3-02 %s is not mistaken for a missing journal', async (_caso, errore) => {
        filesystem.readFile.mockRejectedValue(errore)
        await expect(leggiGiornale()).rejects.toBe(errore)
    })

    it('A3-03 an unreadable journal stops the boot with the pending message, and a retry works', async () => {
        const s = scena(null)
        s.readMigration.mockImplementation(leggiGiornale)
        filesystem.readFile.mockRejectedValueOnce(Object.assign(new Error('The operation failed.'), { code: 'OS-PLUG-FILE-0013' }))
        filesystem.readFile.mockResolvedValue({ data: giornale([['n1', 'uno']]) })

        await expect(s.runtime.connect()).rejects.toThrow(/TALOS_DB_MIGRATION_PENDING/)
        expect(s.plugin.gateway.createConnection).not.toHaveBeenCalled()
        expect(s.plugin.disco()).toBeNull()

        await s.runtime.connect()
        expect(await s.note()).toEqual([{ id: 'n1', title: 'uno' }])
    })
})
