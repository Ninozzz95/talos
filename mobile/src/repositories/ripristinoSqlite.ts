import { talosContentOrigin } from '@/lib/tools/security'
import type { TalosSqlConnection, TalosSqlValue } from '@/persistence/sqliteTypes'
import {
    cloneJsonObject,
    normalizeChatSurface,
    normalizeChatTitle,
    normalizeRepositoryId,
    normalizeStationTitle,
    normalizeVaultDisplayName,
    normalizeVaultMediaType,
    normalizeVaultSha256,
    normalizeVaultSize,
    type TalosBackupRestoreRow,
} from '@/repositories/chatRepository'

/**
 * Una voce della copia prende il posto di quella presente, SUL POSTO.
 *
 * ⛔ Mai `INSERT OR REPLACE` né «cancella e riscrivi»: cancellare una chat porta
 * via i suoi messaggi (chiave esterna a cascata), compresi quelli scritti dopo
 * la copia. `ON CONFLICT(id) DO UPDATE` è una scrittura sola: o entra la voce
 * nuova, o resta intera la vecchia.
 *
 * Le create del repository non bastano: rinumerano, rimettono «da fare» ciò che
 * era fatto e perdono la data. Qui la voce torna com'era nella copia.
 */
type Campi = Record<string, TalosSqlValue | undefined>

async function rimetti(
    database: TalosSqlConnection,
    tabella: string,
    campi: Campi,
    fissi: readonly string[] = [],
): Promise<void> {
    // Un campo che la copia non ha resta com'è (o prende il valore di serie della tabella).
    const presenti = Object.entries(campi).filter((voce): voce is [string, TalosSqlValue] => voce[1] !== undefined)
    const nomi = presenti.map(([nome]) => nome)
    const aggiorna = nomi
        .filter((nome) => nome !== 'id' && nome !== 'created_at' && !fissi.includes(nome))
        .map((nome) => `${nome} = excluded.${nome}`)
    await database.run(
        `INSERT INTO ${tabella} (${nomi.join(', ')}) VALUES (${nomi.map(() => '?').join(', ')})
         ON CONFLICT(id) DO UPDATE SET ${aggiorna.join(', ')}`,
        presenti.map(([, valore]) => valore),
    )
}

/**
 * Oltre, un posto non è di una chat vera: la copia viene da fuori, e un numero
 * enorme non lascerebbe più spazio al messaggio dopo.
 */
const POSTO_MASSIMO = 1_000_000

/**
 * Il posto che il messaggio aveva nella copia, se nella chat di oggi è libero; se no in coda.
 *
 * ⛔ Mai prima di `ultimo`, il posto del messaggio che lo precede nella copia:
 * finita in coda la domanda, la risposta resterebbe sotto un'altra domanda.
 */
async function posto(database: TalosSqlConnection, sessionId: string, ordinal: unknown, ultimo: number): Promise<number> {
    if (typeof ordinal === 'number' && Number.isSafeInteger(ordinal) && ordinal >= 0
        && ordinal <= POSTO_MASSIMO && ordinal > ultimo) {
        const occupato = await database.query(
            'SELECT id FROM talos_chat_messages WHERE session_id = ? AND ordinal = ? LIMIT 1',
            [sessionId, ordinal],
        )
        if (occupato.length === 0) return ordinal
    }
    const righe = await database.query(
        'SELECT COALESCE(MAX(ordinal), -1) + 1 AS prossimo FROM talos_chat_messages WHERE session_id = ?',
        [sessionId],
    )
    return Number(righe[0]?.prossimo ?? 0)
}

const json = (valore: Record<string, unknown> | undefined): string => JSON.stringify(cloneJsonObject(valore))
const bit = (valore: boolean | undefined): number | undefined => valore === undefined ? undefined : Number(valore === true)

/** Da chiamare DENTRO la transazione di chi scrive. */
export async function rimettiVoceDelBackup(database: TalosSqlConnection, voce: TalosBackupRestoreRow): Promise<void> {
    switch (voce.section) {
        case 'sessions': {
            const { row } = voce
            const salvata = row.updated_at ?? row.created_at
            // Una chat che dopo la copia è andata avanti non torna indietro nell'elenco.
            const [ultima] = await database.query(
                'SELECT MAX(created_at) AS quando FROM talos_chat_messages WHERE session_id = ?', [row.id],
            )
            const quando = typeof ultima?.quando === 'string' ? ultima.quando : ''
            return rimetti(database, 'talos_chat_sessions', {
                id: normalizeRepositoryId(row.id),
                title: normalizeChatTitle(row.title),
                surface: normalizeChatSurface(row.surface),
                mode: row.mode,
                persistence_mode: row.persistence_mode,
                active_model_profile_id: row.active_model_profile_id,
                metadata_json: json(row.metadata),
                created_at: row.created_at,
                updated_at: quando > salvata ? quando : salvata,
            })
        }
        case 'messages': {
            const { row, ultimi } = voce
            const presente = await database.query('SELECT ordinal FROM talos_chat_messages WHERE id = ? LIMIT 1', [row.id])
            // Chi c'è già tiene la sua chat e il suo posto; un doppione di posto fermerebbe tutto.
            const ordinal = presente.length
                ? Number(presente[0]?.ordinal)
                : await posto(database, row.session_id, row.ordinal, ultimi?.get(row.session_id) ?? -1)
            await rimetti(database, 'talos_chat_messages', {
                id: normalizeRepositoryId(row.id),
                session_id: row.session_id,
                role: row.role,
                content: row.content,
                state: row.state,
                model_profile_id: row.model_profile_id,
                run_id: row.run_id,
                ordinal,
                metadata_json: json(row.metadata),
                created_at: row.created_at,
                updated_at: row.updated_at ?? row.created_at,
            }, ['session_id', 'ordinal'])
            ultimi?.set(row.session_id, ordinal)
            return
        }
        case 'vaultFiles': {
            const { row } = voce
            return rimetti(database, 'talos_vault_files', {
                id: normalizeRepositoryId(row.id),
                display_name: normalizeVaultDisplayName(row.display_name),
                media_type: normalizeVaultMediaType(row.media_type),
                size_bytes: normalizeVaultSize(row.size_bytes),
                private_uri: row.private_uri,
                status: row.status,
                trust: 'untrusted',
                sha256: normalizeVaultSha256(row.sha256),
                extracted_text: row.extracted_text,
                failure_code: row.failure_code,
                metadata_json: json(row.metadata),
                created_at: row.created_at,
                updated_at: row.updated_at ?? row.created_at,
            })
        }
        case 'notes': {
            const { row } = voce
            return rimetti(database, 'talos_notes', {
                id: normalizeRepositoryId(row.id),
                title: normalizeStationTitle(row.title),
                content: row.content,
                trust_level: 'untrusted',
                content_origin: talosContentOrigin(row.content_origin),
                pinned: bit(row.pinned),
                created_at: row.created_at,
                updated_at: row.updated_at ?? row.created_at,
            })
        }
        case 'tasks': {
            const { row } = voce
            return rimetti(database, 'talos_tasks', {
                id: normalizeRepositoryId(row.id),
                title: normalizeStationTitle(row.title),
                description: row.description,
                run_id: row.run_id,
                priority: row.priority,
                status: row.status,
                content_origin: talosContentOrigin(row.content_origin),
                schedule_json: row.schedule_json,
                instruction: row.instruction,
                last_run_at: row.last_run_at,
                paused: bit(row.paused),
                created_at: row.created_at,
                updated_at: row.updated_at ?? row.created_at,
            })
        }
        case 'memories': {
            const { row } = voce
            return rimetti(database, 'talos_memories', {
                id: normalizeRepositoryId(row.id),
                scope_type: row.scope_type,
                scope_id: row.scope_id,
                kind: row.kind,
                status: row.status,
                title: row.title,
                content: row.content,
                source: row.source,
                metadata_json: json(row.metadata),
                trust_level: 'untrusted',
                content_origin: talosContentOrigin(row.content_origin),
                last_used_at: row.last_used_at,
                created_at: row.created_at,
                updated_at: row.updated_at ?? row.created_at,
            })
        }
        case 'researchRuns': {
            const { row } = voce
            return rimetti(database, 'talos_research_runs', {
                id: normalizeRepositoryId(row.id),
                session_id: row.session_id,
                question: row.question,
                depth: row.depth,
                engine: row.engine,
                status: row.status,
                started_at: row.started_at,
                updated_at: row.updated_at,
            })
        }
    }
}
