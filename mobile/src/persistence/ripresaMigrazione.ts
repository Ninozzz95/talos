import { talosLogDeviceIssue } from '@/lib/talosDeviceLog'
import type { CapacitorSqliteRuntimeOptions, TalosCapacitorSqliteGateway } from '@/persistence/capacitorSqliteRuntime'
import { TALOS_CHAT_DATABASE_NAME } from '@/persistence/chatDatabaseSchema'
import { decifraGiornale, giornaleECifrato } from '@/persistence/giornaleMigrazione'
import type { TalosSqlConnection } from '@/persistence/sqliteTypes'

interface TabellaDelGiornale {
    nome: string
    righe: number
    colonna: string | null
    /** Prima e ultima riga, dalla loro prima colonna: dicono se le righe sono QUELLE, non solo quante. */
    campioni: string[]
}

type Stato = 'vuoto' | 'tornato' | 'in-uso'

/** Le tabelle del giornale che hanno righe: le vuote non promettono niente. */
function tabelleConRighe(giornale: { tables?: unknown }): TabellaDelGiornale[] {
    const tabelle = Array.isArray(giornale.tables) ? giornale.tables : []
    return tabelle.flatMap((tabella) => {
        const righe = Array.isArray(tabella.values) ? tabella.values as unknown[][] : []
        if (righe.length === 0) return []
        const colonna = tabella.schema?.[0]?.column
        return [{
            nome: String(tabella.name),
            righe: righe.length,
            colonna: typeof colonna === 'string' ? colonna : null,
            campioni: [righe[0]?.[0], righe.at(-1)?.[0]].filter((v): v is string => typeof v === 'string'),
        }]
    })
}

const traVirgolette = (nome: string) => `"${nome.replaceAll('"', '""')}"`

/**
 * Apre il database SENZA scalini e lo richiude.
 *
 * ⛔ Versione 0: il plugin applica gli scalini solo se la versione chiesta
 * supera quella su disco (`Database.java:305`), quindi così non cambia niente.
 * Una connessione che non si è aperta resta nel dizionario del plugin finché
 * non la si chiude: per questo si chiude prima e dopo, sempre.
 */
export async function conDatabaseSenzaScalini<T>(
    gateway: TalosCapacitorSqliteGateway,
    lavoro: (db: TalosSqlConnection) => Promise<T>,
): Promise<T> {
    await gateway.checkConnectionsConsistency()
    if (await gateway.isConnection(TALOS_CHAT_DATABASE_NAME, false)) {
        await gateway.closeConnection(TALOS_CHAT_DATABASE_NAME, false)
    }
    const db = await gateway.createConnection(TALOS_CHAT_DATABASE_NAME, true, 'secret', 0, false)
    try {
        await db.open()
        return await lavoro(db)
    } finally {
        await gateway.closeConnection(TALOS_CHAT_DATABASE_NAME, false)
    }
}

async function righeNelDatabase(db: TalosSqlConnection, tabella: string): Promise<number> {
    const esiste = await db.query(`SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?;`, [tabella])
    if (esiste.length === 0) return 0
    return Number((await db.query(`SELECT count(*) AS n FROM ${traVirgolette(tabella)};`))[0]?.n ?? 0)
}

async function campioniPresenti(db: TalosSqlConnection, tabella: TabellaDelGiornale): Promise<boolean> {
    if (tabella.colonna === null) return true
    for (const valore of tabella.campioni) {
        const trovata = await db.query(
            `SELECT 1 FROM ${traVirgolette(tabella.nome)} WHERE ${traVirgolette(tabella.colonna)} = ? LIMIT 1;`,
            [valore],
        )
        if (trovata.length === 0) return false
    }
    return true
}

/** Tabelle di SQLite, di Android e del plugin: le loro righe non le ha scritte nessuna persona. */
const NON_SONO_DATI = new Set(['android_metadata', 'sync_table'])

/** I titoli che TALOS dà da solo a una chat nuova: quello di oggi e quello delle versioni vecchie in italiano. */
const TITOLI_DI_SERIE = new Set<unknown>(['New chat', 'Nuova chat'])

/**
 * Le righe che TALOS scrive da solo, senza che nessuno abbia toccato niente:
 *  - il puntatore alla chat aperta;
 *  - la chat VUOTA che la barra (o l'app) crea quando si apre e non ne trova.
 *
 * Una chat smette di essere vuota appena porta qualcosa di qualcuno: un titolo
 * scritto a mano, un'altra superficie, dei metadati (Codice, l'archivio, l'ordine
 * scelto). Messaggi, allegati, attività e bozze hanno righe loro, e contano lì.
 */
const SCRITTE_DA_TALOS: Partial<Record<string, (riga: Record<string, unknown>) => boolean>> = {
    talos_chat_state: (riga) => riga.key === 'active_session_id',
    talos_chat_sessions: (riga) => TITOLI_DI_SERIE.has(riga.title)
        && (riga.surface ?? 'chat') === 'chat'
        && (riga.metadata_json ?? '{}') === '{}',
}

/**
 * C'è qualcosa da perdere? Guarda OGNI tabella del database, non solo quelle
 * del giornale: un giornale vecchio non sa niente delle righe nate dopo di lui.
 *
 * ⛔ Nel dubbio la risposta è sì: non contano solo le righe di `SCRITTE_DA_TALOS`.
 */
async function haDati(db: TalosSqlConnection): Promise<boolean> {
    for (const { name } of await db.query(`SELECT name FROM sqlite_master WHERE type = 'table';`)) {
        const nome = String(name)
        if (nome.startsWith('sqlite_') || NON_SONO_DATI.has(nome)) continue
        const daSolo = SCRITTE_DA_TALOS[nome]
        const righe = await db.query(`SELECT * FROM ${traVirgolette(nome)}${daSolo ? '' : ' LIMIT 1'};`)
        if (daSolo ? !righe.every(daSolo) : righe.length > 0) return true
    }
    return false
}

async function statoDelDatabase(db: TalosSqlConnection, attese: TabellaDelGiornale[]): Promise<Stato> {
    if (!await haDati(db)) return 'vuoto'
    for (const tabella of attese) {
        const righe = await righeNelDatabase(db, tabella.nome)
        if (righe < tabella.righe || !await campioniPresenti(db, tabella)) return 'in-uso'
    }
    return 'tornato'
}

async function guardaIlDatabase(gateway: TalosCapacitorSqliteGateway, payload: string): Promise<Stato> {
    if (!await gateway.isDatabase(TALOS_CHAT_DATABASE_NAME)) return 'vuoto'
    const attese = tabelleConRighe(JSON.parse(payload) as { tables?: unknown })
    return conDatabaseSenzaScalini(gateway, (db) => statoDelDatabase(db, attese))
}

/**
 * Rimette il giornale nel database e CONTROLLA che le righe ci siano.
 *
 * ⛔ `importFromJson` che si risolve non basta: sopra un database che ha già le
 * tabelle alla stessa versione risponde `changes: 0` senza scrivere niente
 * (`CapacitorSQLite.java:1230`), ed è lo stato in cui lo lascia un processo
 * fermato fra lo schema e le righe. `overwrite` lo fa ripartire da capo.
 */
export async function importaGiornale(gateway: TalosCapacitorSqliteGateway, payload: string): Promise<void> {
    if (!await gateway.isJsonValid(payload)) {
        throw new Error('the exported payload is not a database the plugin will accept')
    }
    const giornale = JSON.parse(payload) as { tables?: unknown }
    const applied = await gateway.importFromJson(JSON.stringify({ ...giornale, overwrite: true }))
    // A negative count is the plugin's documented error sentinel.
    if (applied.changes < 0) {
        throw new Error(`the import reported ${applied.changes} applied changes`)
    }
    const attese = tabelleConRighe(giornale)
    if (attese.length === 0) return
    await conDatabaseSenzaScalini(gateway, async (db) => {
        for (const { nome, righe } of attese) {
            const tornate = await righeNelDatabase(db, nome)
            if (tornate < righe) throw new Error(`${nome} has ${tornate} rows of ${righe} after the import`)
        }
    })
}

/**
 * A pending migration is data that exists ONLY in that file. Either it goes
 * back into the database or the boot stops here — there is no third branch
 * where we carry on with an empty store and hope someone notices.
 */
async function orStop<T>(step: () => Promise<T>): Promise<T> {
    try {
        return await step()
    } catch (error) {
        throw new Error(
            `TALOS_DB_MIGRATION_PENDING: your data is safe in the migration file but could not be restored (${String(error)}). `
            + 'TALOS will not open a new database over it. Retrying re-reads the same file, so the attempt is safe to repeat.',
        )
    }
}

/**
 * Il giornale c'è, non si legge, e nel database non c'è niente: un'app vuota lo
 * nasconderebbe. ⛔ Riprovare può non bastare mai, e il testo non promette niente.
 */
const illeggibile = (motivo: string) => new Error(
    `TALOS_DB_MIGRATION_PENDING: TALOS_DB_MIGRATION_UNREADABLE: ${motivo}, and there are no chats in the database. `
    + 'TALOS stops here instead of opening empty. The file was not changed.',
)

/** Il giornale da riprendere, o `null` se non c'è niente da fare. */
async function giornaleInSospeso(options: CapacitorSqliteRuntimeOptions): Promise<string | null> {
    const letto = await orStop(() => options.readMigration())
    if (letto !== '') return letto
    // Il file c'è ma è vuoto. Col database al suo posto non manca niente; senza,
    // le chat non si sa dove siano.
    if (!await orStop(() => options.gateway.isDatabase(TALOS_CHAT_DATABASE_NAME))) {
        throw illeggibile('the migration file is empty')
    }
    talosLogDeviceIssue('TALOS_DB_MIGRATION_EMPTY', 'the migration journal is empty; the existing database was opened as it is')
    return null
}

/**
 * Il giornale in chiaro, o `null` se non si può leggere: rovinato, tagliato, o
 * cifrato con una chiave che su questo telefono non c'è più.
 *
 * ⛔ Una chiave chiusa dal PIN o un deposito che non risponde NON sono un
 * giornale illeggibile: quegli errori passano come sono, e si riprova.
 */
async function apriIlGiornale(options: CapacitorSqliteRuntimeOptions, letto: string): Promise<string | null> {
    /*
     * ⛔⛔ La chiave si chiede SOLO se il giornale è cifrato.
     *
     * Risolverla a ogni avvio potrebbe far comparire la richiesta del PIN dove
     * oggi non compare, e un giornale in sospeso è raro. Quando c'è ed è
     * cifrato, invece, la persona deve comunque sbloccare: il database che sta
     * per tornare dentro è protetto dalla stessa chiave.
     *
     * ⛔ E un giornale VECCHIO in chiaro passa di qui INTATTO. Chi aggiorna
     * TALOS con una migrazione a metà ha il database già distrutto: non saperlo
     * leggere sarebbe la perdita di tutte le sue chat durante un aggiornamento
     * fatto per proteggerle.
     */
    let chiave: string | null = null
    if (giornaleECifrato(letto)) {
        try {
            chiave = await (options.journalKey?.()
                ?? options.secret(() => options.gateway.isDatabase(TALOS_CHAT_DATABASE_NAME)).then(({ secret }) => secret))
        } catch (errore) {
            if (String(errore).includes('TALOS_DB_JOURNAL_KEY_MISSING')) return null
            throw errore
        }
    }
    try {
        const chiaro = chiave === null ? letto : await decifraGiornale(letto, chiave)
        return await options.gateway.isJsonValid(chiaro) ? chiaro : null
    } catch {
        return null
    }
}

/** Il database si apre com'è e il giornale cambia posto: può essere l'unica copia di qualcosa. */
async function mettiDaParte(options: CapacitorSqliteRuntimeOptions, motivo: string): Promise<void> {
    talosLogDeviceIssue('TALOS_DB_MIGRATION_KEPT', `${motivo}; the journal was put aside`)
    try {
        await options.setAsideMigration?.()
    } catch (errore) {
        talosLogDeviceIssue('TALOS_DB_MIGRATION_KEPT', `the journal could not be put aside and stays where it is: ${String(errore)}`)
    }
}

/**
 * Riprende una migrazione interrotta, se ce n'è una.
 *
 * ⛔ Prima si GUARDA il database, perché `overwrite` lo cancella:
 * - vuoto: l'importazione si era fermata a metà, si rifà;
 * - ha già le righe del giornale: è il giornale a essere avanzato;
 * - è in uso ma quelle righe non le ha tutte: non si tocca, non si blocca
 *   nessuno, e il giornale si mette da parte perché può essere l'unica copia.
 *
 * Un giornale illeggibile va da parte solo se il database ha già dei dati.
 *
 * ⛔ La riprende SOLO l'app. La barra è un'altra finestra sullo stesso file, e
 * due importazioni insieme si cancellano le righe a vicenda: lei si ferma e
 * riprova quando il giornale non c'è più (`lib/barra/attesaMigrazione.ts`).
 */
export async function riprendiLaMigrazione(options: CapacitorSqliteRuntimeOptions): Promise<void> {
    const letto = await giornaleInSospeso(options)
    if (letto === null) return
    if (options.isBar?.()) {
        await orStop(() => Promise.reject(new Error('the TALOS app has to finish the migration, not the bar')))
    }
    const chiaro = await apriIlGiornale(options, letto)
    if (chiaro === null) {
        const pieno = await orStop(async () => await options.gateway.isDatabase(TALOS_CHAT_DATABASE_NAME)
            && await conDatabaseSenzaScalini(options.gateway, haDati))
        if (!pieno) throw illeggibile('the migration file cannot be read')
        await mettiDaParte(options, 'the migration journal cannot be read and the database has its own data')
        return
    }

    await orStop(async () => {
        let stato = await guardaIlDatabase(options.gateway, chiaro)
        if (stato === 'vuoto') {
            // ⛔ Si rilegge un attimo prima di cancellare: fra il primo sguardo e
            // qui può esserci stato uno sblocco col PIN, cioè tutto il tempo che serve.
            const adesso = await options.readMigration()
            if (adesso === null) return
            if (adesso !== letto) throw new Error('the migration file changed while it was being restored')
            stato = await guardaIlDatabase(options.gateway, chiaro)
        }
        if (stato === 'in-uso') {
            await mettiDaParte(options, 'the database is in use and lacks some rows of the migration journal')
            return
        }
        if (stato === 'vuoto') await importaGiornale(options.gateway, chiaro)
        await options.clearMigration()
    })
}
