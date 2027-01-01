import { describe, expect, it, vi } from 'vitest'
import { createCapacitorSqliteRuntime } from '@/persistence/capacitorSqliteRuntime'
import { TALOS_CHAT_DATABASE_UPGRADES, TALOS_CHAT_DATABASE_VERSION } from '@/persistence/chatDatabaseSchema'
import { creaPluginSqliteFinto } from './pluginSqliteFinto'

const ORA = '2026-12-30T00:00:00.000Z'
/** The steps as they shipped before: without their own version number. */
const VECCHI = TALOS_CHAT_DATABASE_UPGRADES.map(({ toVersion, statements }) => ({
    toVersion,
    statements: statements.filter((s) => !s.startsWith('PRAGMA user_version')),
}))
const finoA = (versione: number) => VECCHI.filter((s) => s.toVersion <= versione).flatMap((s) => s.statements)

function scena() {
    const plugin = creaPluginSqliteFinto()
    const avvia = () => createCapacitorSqliteRuntime({
        platform: 'native',
        gateway: plugin.gateway,
        secret: vi.fn().mockResolvedValue({ secret: 'a'.repeat(64), fresh: false }),
        prepareWebStore: vi.fn(),
        persistMigration: vi.fn(async () => {}),
        readMigration: vi.fn(async () => null),
        clearMigration: vi.fn(async () => {}),
    })
    return { plugin, avvia }
}

async function schema(motore: { query(s: string): Promise<unknown[]> }) {
    return motore.query(`SELECT type, name, tbl_name FROM sqlite_master WHERE name NOT LIKE 'sqlite_%' ORDER BY type, name;`)
}

describe('a database step and its version number', () => {
    it.each(TALOS_CHAT_DATABASE_UPGRADES.map((s) => s.toVersion))(
        'C-01 killed right after step %i, the next start opens the database',
        async (scalino) => {
            const s = scena()
            s.plugin.guasti.muoreDopoLoScalino = scalino
            await expect(s.avvia().connect()).rejects.toThrow('PROCESS KILLED')
            // The number was written by the step itself, not by the repair at the next start.
            expect(await s.plugin.versione()).toBe(scalino)

            s.plugin.guasti.muoreDopoLoScalino = null
            await s.plugin.gateway.closeConnection('talos', false).catch(() => undefined)
            await s.avvia().connect()

            expect(await s.plugin.versione()).toBe(TALOS_CHAT_DATABASE_VERSION)
        },
    )

    it('C-02 a step that fails leaves neither its changes nor its number', async () => {
        const s = scena()
        await s.plugin.prepara([...finoA(9), 'DROP TABLE talos_tasks;'], 9)

        await expect(s.avvia().connect()).rejects.toThrow(/onUpgrade/)

        expect(await s.plugin.versione()).toBe(9)
    })
})

describe('a database already left between a step and its number', () => {
    it.each(TALOS_CHAT_DATABASE_UPGRADES.map((s) => s.toVersion))(
        'C-03 step %i done but not numbered: it opens, complete, with its rows',
        async (scalino) => {
            const s = scena()
            const disco = await s.plugin.prepara(finoA(scalino), scalino - 1)
            await disco.run(
                `INSERT INTO talos_chat_state (key, value_json, updated_at) VALUES ('prova', '1', ?);`, [ORA],
            )

            await s.avvia().connect()

            expect(await s.plugin.versione()).toBe(TALOS_CHAT_DATABASE_VERSION)
            const nuovo = scena()
            await nuovo.avvia().connect()
            expect(await schema(s.plugin.disco()!)).toEqual(await schema(nuovo.plugin.disco()!))
            expect(await s.plugin.disco()!.query(`SELECT value_json FROM talos_chat_state WHERE key = 'prova';`))
                .toEqual([{ value_json: '1' }])
        },
    )

    it('C-04 a step present only in part is not numbered: the first fault is reported', async () => {
        const s = scena()
        // Step 7 adds one column to four tables: here only one of them has it.
        await s.plugin.prepara([...finoA(6), 'ALTER TABLE talos_notes ADD COLUMN content_origin TEXT NULL;'], 6)

        await expect(s.avvia().connect()).rejects.toThrow(/onUpgrade.*duplicate column/)

        expect(await s.plugin.versione()).toBe(6)
    })

    it('C-05 a database already at the current version is opened once and not changed', async () => {
        const s = scena()
        const disco = await s.plugin.prepara(finoA(TALOS_CHAT_DATABASE_VERSION), TALOS_CHAT_DATABASE_VERSION)
        const prima = await disco.query('SELECT * FROM sqlite_master;')

        await s.avvia().connect()

        expect(await disco.query('SELECT * FROM sqlite_master;')).toEqual(prima)
        expect(await s.plugin.versione()).toBe(TALOS_CHAT_DATABASE_VERSION)
        expect(s.plugin.gateway.createConnection).toHaveBeenCalledTimes(1)
    })
})

describe('no new step without the plugin backup copy', () => {
    it('GUARD-11 the schema stays at version 10', () => {
        const avviso = 'Caso B: il plugin copia il database in «backup-» prima degli scalini e NON controlla che la copia sia '
            + 'riuscita (Database.java:308,322; UtilsFile.java:218-310): se poi uno scalino fallisce rimette quella copia, '
            + 'anche se è a metà, e le chat sono perse. Prima di aggiungere lo scalino 11 vanno chiusi il caso B '
            + 'e due finestre insieme al primo avvio (app e barra che applicano gli scalini nello stesso momento); solo dopo si alza il numero in questa prova.'
        expect(TALOS_CHAT_DATABASE_VERSION, avviso).toBe(10)
        expect(TALOS_CHAT_DATABASE_UPGRADES.map((s) => s.toVersion), avviso).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10])
    })
})
