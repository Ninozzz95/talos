import { vi } from 'vitest'
import type { capSQLiteVersionUpgrade } from '@capacitor-community/sqlite'
import type { TalosCapacitorSqliteGateway } from '@/persistence/capacitorSqliteRuntime'
import type { TalosSqlConnection } from '@/persistence/sqliteTypes'
import { createSqlJsConnection } from '../repositories/sqlJsConnection'

/**
 * The Android plugin (@capacitor-community/sqlite 8.1.0) over a REAL SQLite engine.
 *
 * Only what the save and upgrade paths depend on, copied from the Java source:
 * - `UtilsUpgrade.java:50-85`: the statements of a step run in one transaction, the version number is set AFTER the
 *   commit. `muoreDopoLoScalino` is a process killed between the two.
 * - `Database.java:305`: the steps run only when the requested version is higher than the one on disk.
 * - `CapacitorSQLite.java:1196-1268`: an import over a database with tables and the same version resolves with
 *   `changes: 0` and writes nothing; with `overwrite` the file is deleted first; schema and rows are two transactions.
 * - a connection that failed to open stays in the dictionary until `closeConnection`.
 * - the passphrase is the plugin's own until somebody changes it, and a file opens only with the one it was made with.
 * - `CapacitorSQLite.java:1186` and `JsonTable.java:78`: `isJsonValid` READS the payload. It rejects what is not JSON,
 *   and says no to a wrong shape or to a row that has not one value per column.
 */
type Motore = Awaited<ReturnType<typeof createSqlJsConnection>>

function jsonValido(testo: string): boolean {
    const dati = JSON.parse(testo) as Record<string, unknown>
    const testata = typeof dati.database === 'string' && Number.isInteger(dati.version)
        && typeof dati.encrypted === 'boolean' && typeof dati.mode === 'string' && Array.isArray(dati.tables)
    return testata && (dati.tables as Record<string, unknown>[]).every(({ name, schema, values }) =>
        typeof name === 'string' && Array.isArray(schema) && Array.isArray(values)
        && schema.every((colonna) => typeof colonna?.column === 'string' && typeof colonna.value === 'string')
        && values.every((riga) => Array.isArray(riga) && riga.length === schema.length))
}

export interface PluginSqliteFinto {
    gateway: TalosCapacitorSqliteGateway
    /** Another window over the same file. */
    finestra(): TalosCapacitorSqliteGateway
    /** The database file on disk, or null. */
    disco(): Motore | null
    prepara(statements: readonly string[], versione: number): Promise<Motore>
    versione(): Promise<number>
    guasti: { muoreDopoLoScalino: number | null, importSenzaRighe: boolean }
}

export function creaPluginSqliteFinto(): PluginSqliteFinto {
    let file: Motore | null = null
    let scalini: readonly capSQLiteVersionUpgrade[] = []
    let parola: string | null = 'the passphrase only the plugin knows'
    let cifratoCon: string | null = null
    const guasti = { muoreDopoLoScalino: null as number | null, importSenzaRighe: false }

    async function versione(): Promise<number> {
        return Number((await file!.query('PRAGMA user_version;'))[0]!.user_version)
    }

    async function inTransazione(statements: readonly string[]): Promise<void> {
        await file!.beginTransaction()
        try {
            for (const statement of statements) await file!.execute(statement)
            await file!.commitTransaction()
        } catch (errore) {
            await file!.rollbackTransaction()
            throw errore
        }
    }

    async function ilFile(): Promise<Motore> {
        if (parola === null) throw new Error('No Passphrase stored')
        if (!file) {
            file = await createSqlJsConnection()
            cifratoCon = parola
        }
        if (cifratoCon !== parola) throw new Error('file is not a database')
        return file
    }

    async function apri(richiesta: number): Promise<void> {
        file = await ilFile()
        const attuale = await versione()
        if (richiesta <= attuale) return
        for (const scalino of scalini) {
            if (scalino.toVersion <= attuale || scalino.toVersion > richiesta) continue
            try {
                await inTransazione(scalino.statements)
            } catch (errore) {
                throw new Error(`Open: Error in creating the database: onUpgrade executeStatementProcess failed ${String(errore)}`)
            }
            if (guasti.muoreDopoLoScalino === scalino.toVersion) throw new Error('PROCESS KILLED')
            await file.execute(`PRAGMA user_version = ${scalino.toVersion};`)
        }
    }

    function connessione(richiesta: number): TalosSqlConnection {
        let aperta = false
        const motore = (): Motore => {
            if (!aperta || !file) throw new Error('database not opened')
            return file
        }
        return {
            open: async () => { await apri(richiesta); aperta = true },
            isOpen: async () => aperta,
            close: async () => { aperta = false },
            execute: async (s) => motore().execute(s),
            run: async (s, v) => motore().run(s, v),
            query: async (s, v) => motore().query(s, v),
            beginTransaction: async () => motore().beginTransaction(),
            commitTransaction: async () => motore().commitTransaction(),
            rollbackTransaction: async () => motore().rollbackTransaction(),
        }
    }

    // Each window (the app, the bar) has its own connections over the same file.
    const finestra = (dizionario = new Map<string, TalosSqlConnection>()): TalosCapacitorSqliteGateway => ({
        addUpgradeStatement: vi.fn(async (_nome, upgrades) => { scalini = upgrades }),
        checkConnectionsConsistency: vi.fn(async () => true),
        isConnection: vi.fn(async (nome) => dizionario.has(nome)),
        retrieveConnection: vi.fn(async (nome) => {
            const trovata = dizionario.get(nome)
            if (!trovata) throw new Error(`Connection ${nome} does not exist`)
            return trovata
        }),
        createConnection: vi.fn(async (nome, _cifrato, _modo, richiesta) => {
            if (dizionario.has(nome)) throw new Error(`Connection ${nome} already exists`)
            const nuova = connessione(richiesta)
            dizionario.set(nome, nuova)
            return nuova
        }),
        isSecretStored: vi.fn(async () => parola !== null),
        isDatabase: vi.fn(async () => file !== null),
        setEncryptionSecret: vi.fn(async (nuova) => { parola = nuova }),
        clearEncryptionSecret: vi.fn(async () => { parola = null }),
        exportToJson: vi.fn(async (nome) => {
            if (!await dizionario.get(nome)?.isOpen()) throw new Error('ExportToJson: db not opened')
            const db = await ilFile()
            const tables = []
            for (const { name } of await db.query(`SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%';`)) {
                const colonne = await db.query('SELECT name, type FROM pragma_table_info(?);', [String(name)])
                const righe = await db.query(`SELECT * FROM ${name};`)
                tables.push({
                    name,
                    schema: colonne.map((c) => ({ column: c.name, value: c.type })),
                    values: righe.map((riga) => colonne.map((c) => riga[String(c.name)])),
                })
            }
            return { database: nome, version: await versione(), encrypted: true, mode: 'full', tables }
        }),
        importFromJson: vi.fn(async (testo) => {
            const dati = JSON.parse(testo)
            if (file && dati.overwrite === true && dati.mode === 'full') file = null
            if (file) {
                const tabelle = await file.query(`SELECT name FROM sqlite_master WHERE type = 'table';`)
                if (tabelle.length > 0 && await versione() === dati.version) return { changes: 0 }
            }
            file = await ilFile()
            await file.execute(`PRAGMA user_version = ${dati.version};`)
            await inTransazione(dati.tables.map((t: { name: string, schema: { column: string, value: string }[] }) =>
                `CREATE TABLE IF NOT EXISTS ${t.name} (${t.schema.map((c) => `${c.column} ${c.value}`).join(', ')});`))
            let scritte = 0
            if (!guasti.importSenzaRighe) {
                for (const t of dati.tables) {
                    for (const riga of t.values) {
                        await file.run(`INSERT OR REPLACE INTO ${t.name} VALUES (${riga.map(() => '?').join(', ')});`, riga)
                        scritte += 1
                    }
                }
            }
            return { changes: scritte }
        }),
        isJsonValid: vi.fn(async (testo) => jsonValido(testo)),
        deleteDatabase: vi.fn(async () => { file = null }),
        initWebStore: vi.fn(async () => {}),
        saveToStore: vi.fn(async () => {}),
        closeConnection: vi.fn(async (nome) => {
            if (!dizionario.delete(nome)) throw new Error(`Connection ${nome} does not exist`)
        }),
    })

    return {
        gateway: finestra(),
        finestra: () => finestra(),
        disco: () => file,
        versione,
        guasti,
        async prepara(statements, numero) {
            file = null
            file = await ilFile()
            await inTransazione(statements)
            await file.execute(`PRAGMA user_version = ${numero};`)
            return file
        },
    }
}
