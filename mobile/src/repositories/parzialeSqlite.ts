import type { TalosPartialReply, TalosPartialReplyFound } from '@/repositories/chatRepository'
import type { TalosSqlConnection, TalosSqlRow } from '@/persistence/sqliteTypes'

/**
 * Riga 319, punto 1: la risposta che sta arrivando, sul disco mentre arriva. Una riga per chat in `talos_chat_state` (nessuno
 * scalino dello schema), legata al messaggio della persona a cui risponde. La toglie la STESSA transazione che scrive qualunque
 * messaggio nella chat (`appendMessage`), quindi sul disco non possono stare insieme la risposta e il suo parziale.
 * L'elenco delle chat e la bozza leggono altre chiavi: il parziale non lo vedono.
 */
const PREFISSO = 'partial_reply:'
/** Il primo testo dopo tutte le chiavi col prefisso (`;` segue `:`): la ricerca usa l'indice della chiave primaria. */
const FINE = 'partial_reply;'

export const chiaveParziale = (sessionId: string): string => `${PREFISSO}${sessionId}`

/** Una riga di `talos_chat_state`, nuova o al posto di quella che c'era. */
export async function scriviStato(database: TalosSqlConnection, key: string, json: string, ora: string): Promise<void> {
    await database.run(
        `INSERT INTO talos_chat_state (key, value_json, updated_at)
         VALUES (?, ?, ?)
         ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json, updated_at = excluded.updated_at`,
        [key, json, ora],
    )
}

/** Tutte le chiavi che cominciano così (`prefisso` non vuoto), con l'indice della chiave primaria e senza i jolly di LIKE. */
export async function buttaConPrefisso(database: TalosSqlConnection, prefisso: string): Promise<void> {
    const fine = prefisso.slice(0, -1) + String.fromCharCode(prefisso.charCodeAt(prefisso.length - 1) + 1)
    await database.run('DELETE FROM talos_chat_state WHERE key >= ? AND key < ?', [prefisso, fine])
}

/** `righe`: le metà già diventate messaggi che la riga nuova sostituisce (`AppendChatMessageInput.replaces`). */
export async function buttaParziale(database: TalosSqlConnection, sessionId: string, righe: readonly string[] = []): Promise<void> {
    for (const id of righe) await database.run('DELETE FROM talos_chat_messages WHERE id = ? AND session_id = ?', [id, sessionId])
    await database.run('DELETE FROM talos_chat_state WHERE key = ?', [chiaveParziale(sessionId)])
}

/**
 * `null` toglie il parziale. Se la domanda non è più l'ultima della chat (cancellata, modificata) non si scrive niente; e nemmeno se
 * l'altra schermata ha già scritto la risposta intera dello stesso permesso: questa metà le resterebbe sotto per sempre.
 */
export async function salvaParziale(
    database: TalosSqlConnection, sessionId: string, userMessageId: string, reply: TalosPartialReply | null, ora: string,
): Promise<void> {
    if (!reply) return buttaParziale(database, sessionId)
    const [ultima] = await database.query(
        "SELECT id, ordinal FROM talos_chat_messages WHERE session_id = ? AND role = 'user' ORDER BY ordinal DESC LIMIT 1", [sessionId],
    )
    if (!ultima || ultima.id !== userMessageId) return
    const permesso = reply.metadata.tool_authorization_partial_of
    if (typeof permesso === 'string') {
        const [intera] = await database.query(
            `SELECT id FROM talos_chat_messages WHERE session_id = ? AND ordinal > ? AND role = 'assistant'
             AND instr(metadata_json, ?) > 0 LIMIT 1`,
            [sessionId, Number(ultima.ordinal), `"tool_authorization_checkpoint_id":${JSON.stringify(permesso)}`],
        )
        if (intera) return
    }
    await scriviStato(database, chiaveParziale(sessionId), JSON.stringify({ ...reply, user_message_id: userMessageId }), ora)
}

function leggi(row: TalosSqlRow): TalosPartialReplyFound | null {
    try {
        const v = JSON.parse(String(row.value_json)) as Record<string, unknown> | null
        const metadata = v?.metadata
        if (!v || v.user_message_id !== row.last_user_id || typeof v.content !== 'string' || typeof v.created_at !== 'string'
            || !metadata || typeof metadata !== 'object' || Array.isArray(metadata)) return null
        return {
            session_id: String(row.key).slice(PREFISSO.length),
            content: v.content,
            metadata: metadata as Record<string, unknown>,
            model_profile_id: typeof v.model_profile_id === 'string' ? v.model_profile_id : null,
            created_at: v.created_at,
        }
    } catch {
        return null
    }
}

/** I parziali ancora validi, e le chiavi di quelli che non lo sono più (chat sparita, domanda cambiata, riga illeggibile). */
export async function leggiParziali(database: TalosSqlConnection): Promise<{ validi: TalosPartialReplyFound[]; orfani: string[] }> {
    const rows = await database.query(
        `SELECT d.key, d.value_json,
                (SELECT m.id FROM talos_chat_messages m WHERE m.session_id = substr(d.key, ?) AND m.role = 'user'
                 ORDER BY m.ordinal DESC LIMIT 1) AS last_user_id
         FROM talos_chat_state d WHERE d.key >= ? AND d.key < ? ORDER BY d.key`,
        [PREFISSO.length + 1, PREFISSO, FINE],
    )
    const validi: TalosPartialReplyFound[] = []
    const orfani: string[] = []
    for (const row of rows) {
        const parziale = leggi(row)
        if (parziale) validi.push(parziale)
        else orfani.push(String(row.key))
    }
    return { validi, orfani }
}
