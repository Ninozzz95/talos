import type { TalosCapacitorSqliteGateway } from '@/persistence/capacitorSqliteRuntime'
import { TALOS_CHAT_DATABASE_NAME, TALOS_CHAT_DATABASE_UPGRADES } from '@/persistence/chatDatabaseSchema'
import { conDatabaseSenzaScalini } from '@/persistence/ripresaMigrazione'
import type { TalosSqlConnection } from '@/persistence/sqliteTypes'

/** Ciò che uno scalino lascia nel database, letto dalle sue stesse istruzioni. */
function tracceDelloScalino(statements: readonly string[]): { colonne: Map<string, string[]>, tolte: string[] } {
    const colonne = new Map<string, string[]>()
    const tolte: string[] = []
    const aggiungi = (tabella: string, nomi: string[]) => {
        colonne.set(tabella, [...colonne.get(tabella) ?? [], ...nomi])
    }
    for (const statement of statements) {
        const aggiunta = /^ALTER TABLE (\w+) ADD COLUMN (\w+)/.exec(statement)
        if (aggiunta) aggiungi(aggiunta[1]!, [aggiunta[2]!])
        const creata = /^CREATE TABLE IF NOT EXISTS (\w+)/.exec(statement)
        if (creata) {
            aggiungi(creata[1]!, [...statement.matchAll(/^\s+(\w+) (?:TEXT|INTEGER|REAL|BLOB)\b/gm)].map((m) => m[1]!))
        }
        const tolta = /^DROP TABLE (\w+)/.exec(statement)
        if (tolta) tolte.push(tolta[1]!)
    }
    return { colonne, tolte }
}

async function scalinoGiaNelDatabase(db: TalosSqlConnection, statements: readonly string[]): Promise<boolean> {
    const { colonne, tolte } = tracceDelloScalino(statements)
    if (colonne.size === 0) return false
    const presenti = async (tabella: string) =>
        new Set((await db.query('SELECT name FROM pragma_table_info(?);', [tabella])).map((r) => String(r.name)))
    for (const [tabella, attese] of colonne) {
        const trovate = await presenti(tabella)
        if (attese.length === 0 || attese.some((nome) => !trovate.has(nome))) return false
    }
    for (const tabella of tolte) {
        if ((await presenti(tabella)).size > 0) return false
    }
    return true
}

/**
 * Un database fermato fra uno scalino e il suo numero di versione.
 *
 * Il plugin scrive il numero DOPO aver chiuso la transazione dello scalino
 * (`UtilsUpgrade.java:50-53`): un processo ucciso lì in mezzo lascia lo scalino
 * fatto e il numero vecchio, e al riavvio lo rifà. `ADD COLUMN` e `RENAME` non
 * si possono rifare: il database non si apriva più. Da questa versione il
 * numero sta dentro lo scalino e non può più succedere; questo aggiusta chi ci
 * è già finito.
 *
 * ⛔ Si muove il numero di UNO scalino, e solo se nel database c'è TUTTO quello
 * che lo scalino lascia. Uno scalino è una transazione sola: o c'è per intero, o
 * il guasto è un altro e non si tocca niente.
 */
async function rimettiIlNumero(gateway: TalosCapacitorSqliteGateway): Promise<boolean> {
    if (!await gateway.isDatabase(TALOS_CHAT_DATABASE_NAME)) return false
    return conDatabaseSenzaScalini(gateway, async (db) => {
        const versione = Number((await db.query('SELECT user_version FROM pragma_user_version;'))[0]?.user_version)
        const scalino = TALOS_CHAT_DATABASE_UPGRADES.find(({ toVersion }) => toVersion === versione + 1)
        if (!scalino || !await scalinoGiaNelDatabase(db, scalino.statements)) return false
        await db.execute(`PRAGMA user_version = ${scalino.toVersion};`)
        return true
    })
}

/** Apre il database; se uno scalino era rimasto senza numero lo rimette e riprova una volta sola. */
export async function apriRimettendoIlNumero(
    gateway: TalosCapacitorSqliteGateway,
    db: TalosSqlConnection,
    crea: () => Promise<TalosSqlConnection>,
): Promise<TalosSqlConnection> {
    try {
        if (!await db.isOpen()) await db.open()
        return db
    } catch (guasto) {
        // Il guasto che conta è il primo: se l'esame non riesce si dice quello.
        if (!await rimettiIlNumero(gateway).catch(() => false)) throw guasto
        const nuova = await crea()
        await nuova.open()
        return nuova
    }
}
