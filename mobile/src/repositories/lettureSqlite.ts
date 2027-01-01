import { normalizeTalosLibrarySearchText } from '@/lib/librarySearchText'
import { talosMessageSearchExcerpt, talosMessageSearchLimit } from '@/lib/chat/messageSearch'
import type { TalosMessageSearchHit, TalosSessionMeasure } from '@/repositories/chatRepository'
import type { TalosSqlConnection, TalosSqlRow } from '@/persistence/sqliteTypes'
import { boundedInteger, invalidRow, nullableString, requiredString } from '@/repositories/righeSqlite'

/** Letture su `talos_chat_messages` che non aprono la chat: la ricerca nel testo e la misura di una chat. */

export async function cercaMessaggi(
    database: TalosSqlConnection,
    needle: string,
    limit: ReturnType<typeof talosMessageSearchLimit>,
): Promise<TalosMessageSearchHit[]> {
    const pattern = `%${needle.replace(/[\\%_]/g, '\\$&')}%`
    const hits: TalosMessageSearchHit[] = []
    let cursor: { at: string; id: string } | null = null
    // SQLite LIKE folds ASCII only. Also inspect normalization candidates
    // (Unicode/control characters or repeated spaces), in bounded pages,
    // then apply the very same Library comparison as the memory repository.
    do {
        const rows: TalosSqlRow[] = await database.query(
            `SELECT id, session_id, content, created_at FROM talos_chat_messages
             WHERE role IN ('user', 'assistant')
               AND (content LIKE ? ESCAPE '\\' COLLATE NOCASE
                    OR content GLOB ? OR content LIKE '%  %')
               ${cursor ? 'AND (created_at < ? OR (created_at = ? AND id < ?))' : ''}
             ORDER BY created_at DESC, id DESC LIMIT 128`,
            [pattern, '*[^ -~]*', ...(cursor ? [cursor.at, cursor.at, cursor.id] : [])],
        )
        for (const row of rows) {
            const content = requiredString(row, 'content')
            if (!normalizeTalosLibrarySearchText(content).includes(needle)) continue
            hits.push({ sessionId: requiredString(row, 'session_id'), messageId: requiredString(row, 'id'),
                excerpt: talosMessageSearchExcerpt(content, needle) })
            if (hits.length >= limit) return hits
        }
        if (rows.length < 128) break
        const last = rows[rows.length - 1]!
        cursor = { at: requiredString(last, 'created_at'), id: requiredString(last, 'id') }
    } while (true)
    return hits
}

export async function misuraChat(database: TalosSqlConnection, sessionId: string): Promise<TalosSessionMeasure> {
    const [row] = await database.query(
        `SELECT COUNT(*) AS quanti, MAX(created_at) AS ultimo FROM talos_chat_messages
         WHERE session_id = ? AND role IN ('user', 'assistant')`,
        [sessionId],
    )
    if (!row) return invalidRow()
    return { messages: boundedInteger(row, 'quanti'), last_at: nullableString(row, 'ultimo') }
}
