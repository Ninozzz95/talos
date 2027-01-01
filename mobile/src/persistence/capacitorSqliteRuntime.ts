import { Capacitor } from '@capacitor/core'
import { talosBridgeCall } from '@/lib/talosBridge'
import {
    CapacitorSQLite,
    SQLiteConnection,
    type SQLiteDBConnection,
} from '@capacitor-community/sqlite'
import {
    TALOS_CHAT_DATABASE_NAME,
    TALOS_CHAT_DATABASE_UPGRADES,
    TALOS_CHAT_DATABASE_VERSION,
} from '@/persistence/chatDatabaseSchema'
import type {
    TalosSqlChanges,
    TalosSqlConnection,
    TalosSqlitePlatform,
    TalosSqliteRuntime,
    TalosSqlRow,
    TalosSqlValue,
} from '@/persistence/sqliteTypes'

export interface TalosCapacitorSqliteGateway {
    addUpgradeStatement(database: string, upgrades: typeof TALOS_CHAT_DATABASE_UPGRADES): Promise<void>
    checkConnectionsConsistency(): Promise<boolean>
    isConnection(database: string, readonly: boolean): Promise<boolean>
    retrieveConnection(database: string, readonly: boolean): Promise<TalosSqlConnection>
    createConnection(
        database: string,
        encrypted: boolean,
        mode: string,
        version: number,
        readonly: boolean,
    ): Promise<TalosSqlConnection>
    isSecretStored(): Promise<boolean>
    isDatabase(database: string): Promise<boolean>
    setEncryptionSecret(passphrase: string): Promise<void>
    clearEncryptionSecret(): Promise<void>
    exportToJson(database: string): Promise<unknown>
    /**
     * CR-CAND-01: upstream types this `Promise<capSQLiteChanges>` and runs the
     * import as three separate SQL transactions, so a resolved call is not
     * proof the rows landed. The count is the only evidence we get; discarding
     * it made a refused import look identical to a complete one.
     */
    importFromJson(payload: string): Promise<TalosSqlChanges>
    /** Upstream's own payload check, so a bad export is caught before anything is destroyed. */
    isJsonValid(payload: string): Promise<boolean>
    deleteDatabase(database: string): Promise<void>
    initWebStore(): Promise<void>
    saveToStore(database: string): Promise<void>
    closeConnection(database: string, readonly: boolean): Promise<void>
}

export interface TalosDatabaseSecret {
    secret: string
    /** True when the key was just minted - see the guard in establish(). */
    fresh: boolean
}

export interface CapacitorSqliteRuntimeOptions {
    platform: TalosSqlitePlatform
    gateway: TalosCapacitorSqliteGateway
    /** Debt S1: the key comes from the PIN-wrapped store, never invented here. */
    secret: (databaseExists: () => Promise<boolean>) => Promise<TalosDatabaseSecret>
    /** The key that opens the migration journal, and never mints one. When absent, the database key opens it. */
    journalKey?: () => Promise<string>
    /** Debt S1: the migration payload survives a process kill on disk. */
    persistMigration: (payload: string) => Promise<void>
    readMigration: () => Promise<string | null>
    clearMigration: () => Promise<void>
    /** Renames a journal that can be neither imported nor thrown away. */
    setAsideMigration?: () => Promise<void>
    /** The bar is a second window over the same file: it never resumes a migration. */
    isBar?: () => boolean
    prepareWebStore: () => Promise<void> | void
}

function changes(value: { changes?: { changes?: number; lastId?: number } }): TalosSqlChanges {
    return {
        changes: Number.isFinite(value.changes?.changes) ? Number(value.changes?.changes) : 0,
        ...(Number.isFinite(value.changes?.lastId) ? { lastId: Number(value.changes?.lastId) } : {}),
    }
}

function wrapConnection(connection: SQLiteDBConnection): TalosSqlConnection {
    return {
        open: () => connection.open(),
        isOpen: async () => (await connection.isDBOpen()).result === true,
        close: () => connection.close(),
        execute: async (statements) => changes(await connection.execute(statements, true)),
        run: async (statement, values = []) => changes(await connection.run(statement, values, false)),
        query: async (statement, values = []) => {
            const result = await connection.query(statement, values)
            return Array.isArray(result.values) ? result.values as TalosSqlRow[] : []
        },
        beginTransaction: async () => { await connection.beginTransaction() },
        commitTransaction: async () => { await connection.commitTransaction() },
        rollbackTransaction: async () => { await connection.rollbackTransaction() },
    }
}

function createDefaultGateway(): TalosCapacitorSqliteGateway {
    const sqlite = new SQLiteConnection(CapacitorSQLite)
    return {
        addUpgradeStatement: (database, upgrades) => sqlite.addUpgradeStatement(database, [...upgrades]),
        checkConnectionsConsistency: async () => (await sqlite.checkConnectionsConsistency()).result === true,
        isConnection: async (database, readonly) => (await sqlite.isConnection(database, readonly)).result === true,
        retrieveConnection: async (database, readonly) => wrapConnection(await sqlite.retrieveConnection(database, readonly)),
        createConnection: async (database, encrypted, mode, version, readonly) =>
            wrapConnection(await sqlite.createConnection(database, encrypted, mode, version, readonly)),
        isSecretStored: async () => (await sqlite.isSecretStored()).result === true,
        isDatabase: async (database) => (await sqlite.isDatabase(database)).result === true,
        setEncryptionSecret: (passphrase) => sqlite.setEncryptionSecret(passphrase),
        clearEncryptionSecret: () => sqlite.clearEncryptionSecret(),
        exportToJson: async (database) => {
            const link = await sqlite.retrieveConnection(database, false)
            return (await link.exportToJson('full')).export
        },
        importFromJson: async (payload) => changes(await sqlite.importFromJson(payload)),
        isJsonValid: async (payload) => (await sqlite.isJsonValid(payload)).result === true,
        deleteDatabase: async (database) => {
            const link = await sqlite.retrieveConnection(database, false)
            await link.delete()
        },
        initWebStore: () => sqlite.initWebStore(),
        saveToStore: (database) => sqlite.saveToStore(database),
        closeConnection: (database, readonly) => sqlite.closeConnection(database, readonly),
    }
}

import { cifraGiornale } from '@/persistence/giornaleMigrazione'
import { leggiGiornale, mettiDaParteIlGiornale, MIGRATION_FILE } from '@/persistence/giornaleSuDisco'
import { importaGiornale, riprendiLaMigrazione } from '@/persistence/ripresaMigrazione'
import { apriRimettendoIlNumero } from '@/persistence/scalinoInterrotto'

export async function managedDatabaseSecret(databaseExists: () => Promise<boolean>): Promise<TalosDatabaseSecret> {
    const { resolveTalosDatabaseKey, readTalosDatabaseKeyState } = await import('@/services/databaseKey')
    try {
        const before = await readTalosDatabaseKeyState()
        const secret = await resolveTalosDatabaseKey(undefined, databaseExists)
        return { secret, fresh: before === 'absent' }
    } catch (cause) {
        if (cause instanceof Error && cause.message.startsWith('TALOS_')) throw cause
        // The chats show this error: the raw one of the keystore stops here.
        throw new Error('TALOS_DB_KEY_UNREADABLE: the device could not read the database key.')
    }
}

type TalosJeepSqliteLoader = Pick<typeof import('jeep-sqlite/loader'), 'defineCustomElements'>

export async function prepareOfficialWebStore(loader?: TalosJeepSqliteLoader): Promise<void> {
    const { defineCustomElements } = loader ?? await import('jeep-sqlite/loader')
    await defineCustomElements(window)
    await customElements.whenDefined('jeep-sqlite')
    if (!document.querySelector('jeep-sqlite')) {
        document.body.append(document.createElement('jeep-sqlite'))
    }
}

export function createCapacitorSqliteRuntime(
    options: CapacitorSqliteRuntimeOptions = {
        platform: Capacitor.getPlatform() === 'web' ? 'web' : 'native',
        gateway: createDefaultGateway(),
        secret: managedDatabaseSecret,
        journalKey: async () => (await import('@/services/databaseKey')).resolveTalosJournalKey(),
        /**
         * ⛔⛔⛔ SI SCRIVE DI FIANCO, SI RILEGGE, E SOLO ALLORA SI RINOMINA.
         *
         * Subito dopo questa chiamata il database viene DISTRUTTO. Prima era una
         * `writeFile` sola: l'API promette «scrivi un file», e non promette
         * niente su fsync, rinomina atomica o sincronizzazione della cartella.
         * Prima di una cancellazione irreversibile la garanzia va POSSEDUTA, non
         * dedotta dal fatto che una promessa si sia risolta.
         *
         * Tre passi, e ognuno toglie un modo di perdere i dati:
         *
         * ```
         * scrivi su .tmp    un file a metà non ha ancora il nome che conta
         * rileggi e CONFRONTA   la scrittura è arrivata davvero, e per intero
         * rinomina          il nome buono compare solo su un file completo
         * ```
         *
         * ⛔ La rilettura non è una fsync e non fa finta di esserlo: non prova
         * che i byte siano sul supporto. Prova che sono arrivati allo strato che
         * li serve, che è dove capitano il troncamento e la codifica sbagliata —
         * i modi in cui questa scrittura fallisce davvero. La garanzia piena
         * vuole codice nativo, ed è scritta come debito qui sotto, non spacciata
         * per fatta.
         *
         * ⛔ E se il confronto non torna si SOLLEVA. Chi chiama non cancella
         * niente, e la persona resta con il database che aveva.
         */
        persistMigration: async (payload) => {
            const { Filesystem, Directory, Encoding } = await import('@capacitor/filesystem')
            const provvisorio = `${MIGRATION_FILE}.tmp`
            await Filesystem.writeFile({
                path: provvisorio, data: payload, directory: Directory.Data, encoding: Encoding.UTF8,
            })
            const riletto = await Filesystem.readFile({
                path: provvisorio, directory: Directory.Data, encoding: Encoding.UTF8,
            })
            const testo = typeof riletto.data === 'string' ? riletto.data : await riletto.data.text()
            if (testo !== payload) {
                throw new Error(
                    'TALOS_DB_JOURNAL_UNVERIFIED: the migration journal did not read back as written,'
                    + ' so nothing was deleted.',
                )
            }
            /*
             * ⛔ La rinomina cancella il file di destinazione se c'e gia: un
             * giornale precedente rimasto li apparterrebbe a una migrazione
             * fallita, e tenerlo significherebbe riprendere quella invece di
             * questa. Ma si cancella DOPO che il nuovo e stato verificato, mai
             * prima.
             */
            await Filesystem.rename({
                from: provvisorio, to: MIGRATION_FILE,
                directory: Directory.Data, toDirectory: Directory.Data,
            })
        },
        readMigration: leggiGiornale,
        setAsideMigration: mettiDaParteIlGiornale,
        // Set by `lib/barra/avvia.ts` before anything is mounted.
        isBar: () => document.documentElement.dataset.talosBarra === '1',
        clearMigration: async () => {
            const { Filesystem, Directory } = await import('@capacitor/filesystem')
            /*
             * ⛔ Anche il provvisorio. Un .tmp rimasto indietro e una copia di
             * tutto il database che sopravvive alla migrazione che l'ha prodotta.
             */
            for (const nome of [MIGRATION_FILE, `${MIGRATION_FILE}.tmp`]) {
                try {
                    await Filesystem.deleteFile({ path: nome, directory: Directory.Data })
                } catch {
                    // Already gone: the migration is finished either way.
                }
            }
        },
        prepareWebStore: prepareOfficialWebStore,
    },
): TalosSqliteRuntime {
    let connection: TalosSqlConnection | null = null
    let connecting: Promise<TalosSqlConnection> | null = null

    async function establish(): Promise<TalosSqlConnection> {
        if (options.platform === 'web') {
            await options.prepareWebStore()
            await options.gateway.initWebStore()
        } else if (!await options.gateway.isSecretStored()) {
            // Debt S1: ask FIRST. A protected-and-locked key rejects here, which
            // is the whole point - no connection exists until the PIN is given.
            const databaseExists = () => options.gateway.isDatabase(TALOS_CHAT_DATABASE_NAME)
            const { secret, fresh } = await options.secret(databaseExists)
            // A new key over an existing database: a hard stop. The provider asks before creating one.
            if (fresh && await databaseExists()) {
                throw new Error('TALOS_CHAT_DB_KEY_MISSING: the encrypted chat database key is unavailable.')
            }
            await options.gateway.setEncryptionSecret(secret)
        }

        // Debt S1: a migration interrupted by a process kill left its data in a
        // file. Restore it BEFORE anything else touches the database.
        //
        // CR-CAND-01: this used to swallow a failed resume and walk on. The
        // next few lines then created a database — an EMPTY one, over the only
        // copy of the user's chats. The file survived, but nothing surfaced it:
        // what you saw was an app that had forgotten everything, silently.
        //
        // A pending migration is now a hard stop. While one exists, no
        // replacement database may be created under any circumstances.
        if (options.platform === 'native') await riprendiLaMigrazione(options)

        await options.gateway.addUpgradeStatement(TALOS_CHAT_DATABASE_NAME, TALOS_CHAT_DATABASE_UPGRADES)
        const consistent = await options.gateway.checkConnectionsConsistency()
        const exists = consistent && await options.gateway.isConnection(TALOS_CHAT_DATABASE_NAME, false)
        const crea = () => options.gateway.createConnection(
            TALOS_CHAT_DATABASE_NAME,
            options.platform === 'native',
            options.platform === 'native' ? 'secret' : 'no-encryption',
            TALOS_CHAT_DATABASE_VERSION,
            false,
        )
        let db = exists
            ? await options.gateway.retrieveConnection(TALOS_CHAT_DATABASE_NAME, false)
            : await crea()
        if (options.platform === 'native') db = await apriRimettendoIlNumero(options.gateway, db, crea)
        else if (!await db.isOpen()) await db.open()
        await db.execute('PRAGMA foreign_keys = ON;')
        connection = db
        return db
    }

    return {
        platform: options.platform,
        connect() {
            if (connection) return Promise.resolve(connection)
            if (!connecting) {
                connecting = establish().finally(() => { connecting = null })
            }
            // R1-6: fenced — a hung native connect froze "Preparing local
            // chat storage" forever with no Doctor evidence. The fence wraps
            // the CALLER's wait, never the in-flight establish (m6): a retry
            // after a timeout re-awaits the SAME connection attempt instead
            // of racing a second createConnection against it.
            return talosBridgeCall('TALOS_DB_CONNECT', () => connecting as Promise<TalosSqlConnection>, 20_000)
        },
        async persist() {
            if (options.platform === 'web') {
                await options.gateway.saveToStore(TALOS_CHAT_DATABASE_NAME)
            }
        },
        async close() {
            if (!connection) return
            if (await connection.isOpen()) await connection.close()
            await options.gateway.closeConnection(TALOS_CHAT_DATABASE_NAME, false)
            connection = null
        },
        /**
         * Debt S1 - re-lock. Closing the connection is not enough: the plugin
         * keeps the passphrase in encrypted preferences, so the database would
         * still open without the PIN. The secret leaves the device store too.
         */
        async forgetSecret() {
            if (connection) {
                if (await connection.isOpen()) await connection.close()
                await options.gateway.closeConnection(TALOS_CHAT_DATABASE_NAME, false)
                connection = null
            }
            if (options.platform === 'native') await options.gateway.clearEncryptionSecret()
        },
        /**
         * Debt S1 - legacy installs. Their passphrase was generated before this
         * existed and lives ONLY inside the plugin: it cannot be read, so it
         * cannot be wrapped with the PIN. The data is exported, the database is
         * destroyed and rebuilt under a key we control. Nothing is destroyed
         * before the export has succeeded.
         */
        async adoptManagedSecret(secret: string) {
            if (options.platform !== 'native') return
            if (!await options.gateway.isDatabase(TALOS_CHAT_DATABASE_NAME)) {
                // Nothing to carry over: just move the store onto our key.
                await options.gateway.clearEncryptionSecret()
                await options.gateway.setEncryptionSecret(secret)
                return
            }
            // An earlier journal still waiting may be the only copy of those chats: never write over it.
            if (await options.readMigration()) {
                throw new Error('TALOS_DB_ADOPT_FAILED: an earlier migration is still waiting to be restored, so nothing was changed.')
            }
            let payload: string
            try {
                const exported = await options.gateway.exportToJson(TALOS_CHAT_DATABASE_NAME)
                payload = JSON.stringify(exported)
            } catch (error) {
                throw new Error(`TALOS_DB_ADOPT_FAILED: export refused (${String(error)})`)
            }
            // CR-CAND-01: everything below this line is irreversible. Ask the
            // plugin whether it would accept this payload back BEFORE handing
            // it the delete. Failing here is safe — the user simply keeps the
            // database they already have.
            let importable = false
            try {
                importable = await options.gateway.isJsonValid(payload)
            } catch {
                importable = false
            }
            if (!importable) {
                throw new Error(
                    'TALOS_DB_ADOPT_FAILED: the export could not be validated, so nothing was deleted. Your database is untouched.',
                )
            }
            // SF-CRITICAL: the export used to live in this local variable alone.
            // Android kills backgrounded apps freely, and this runs while the
            // user waits on a modal — a kill between the delete and the import
            // destroyed every chat with the only copy in RAM. It goes to disk
            // first, and `establish()` resumes from it on the next launch.
            /*
             * ⛔ CIFRATO. Il giornale e una copia dell'INTERO database: in chiaro
             * abbassava, per la durata della migrazione, la protezione che l'app
             * mantiene tutto il resto del tempo. La chiave e quella NUOVA —
             * l'unica che esista ancora quando il giornale va riletto.
             */
            await options.persistMigration(await cifraGiornale(payload, secret))
            try {
                // SF-CRITICAL: deleting AFTER closeConnection can never work —
                // the plugin drops the connection from its dictionary and the
                // delete path retrieves it again. Delete first, close second.
                await options.gateway.deleteDatabase(TALOS_CHAT_DATABASE_NAME)
                if (connection) {
                    await options.gateway.closeConnection(TALOS_CHAT_DATABASE_NAME, false)
                    connection = null
                }
                await options.gateway.clearEncryptionSecret()
                await options.gateway.setEncryptionSecret(secret)
                await importaGiornale(options.gateway, payload)
            } catch (error) {
                throw new Error(`TALOS_DB_ADOPT_FAILED: ${String(error)} — your data is safe in the migration file and will be restored on the next launch.`)
            }
            await options.clearMigration()
        },
    }
}

export type { TalosSqlValue }
