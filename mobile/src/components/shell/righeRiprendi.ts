import type { TalosLocalChatSession } from '@/repositories/chatRepository'
import { recentChatSessions } from '@/lib/chatListGestures'
import { talosIsEphemeralSessionId } from '@/lib/chat/ephemeralSession'
import { talosStatoDellaChat, TALOS_STATO_CHAT_CHIAVE, type TalosFontiStatoChat } from '@/lib/chat/statoDellaChat'
import { leggiSessioneAperta } from '@/lib/harness/r4/ultimaSessioneAperta'
import { talosR4Acceso, talosR4Disponibile } from '@/lib/harness/terminalePonte'

type Tipo = 'chat' | 'note-item' | 'research-report' | 'task-item' | 'codice-r4' | 'harness-session' | 'computer' | 'harness'
export interface RigaRipresa {
    kind: Tipo
    id: string
    title: string
    date: string
    pending?: boolean
    status?: string
    project?: string
}

export function chatRecenti(fonti: TalosFontiStatoChat, history: readonly TalosLocalChatSession[]): RigaRipresa[] {
    return recentChatSessions(history)
        .filter(s => !talosIsEphemeralSessionId(s.id) && s.persistence_mode !== 'temporary')
        .map(s => {
            const state = talosStatoDellaChat(fonti, s)
            return {
                kind: 'chat', id: s.id, title: s.title, date: s.updated_at,
                pending: state === 'aspetta-te',
                status: TALOS_STATO_CHAT_CHIAVE[state] ?? (s.has_draft ? 'chat.draftMarker' : undefined),
            }
        })
}

/**
 * A schermo spento il motore può essersi fermato. Una preferenza non prova
 * che una sessione esista ancora. In quel caso si offre l'elenco, senza
 * richiedere un avvio di r4 né aprire una connessione a un PC.
 */
export async function codiceRecente(): Promise<RigaRipresa[]> {
    if (!(await talosR4Disponibile())) return []
    const [acceso, ultima] = await Promise.all([talosR4Acceso(), leggiSessioneAperta()])
    const rows: RigaRipresa[] = []
    if (ultima && ultima.dove !== 'qui') {
        rows.push({ kind: 'computer', id: ultima.dove, title: '', date: '', pending: false })
    }
    if (!acceso) {
        if (ultima?.dove === 'qui') rows.push({ kind: 'harness', id: '', title: '', date: '' })
        return rows
    }
    const [{ leggiSessioniR4 }, { talosClienteR4 }] = await Promise.all([
        import('@/lib/harness/r4/elencoSessioniR4'), import('@/lib/harness/r4/clienteR4'),
    ])
    const sessioni = await leggiSessioniR4(talosClienteR4(), { tentativi: 1 })
    for (const s of sessioni) {
        rows.push({
            kind: 'codice-r4', id: s.id, title: s.title, date: s.updated_at,
            pending: s.stato.inAttesaApprovazione, project: s.progetto,
        })
    }
    return rows
}

export const chiaveRipresa = (r: RigaRipresa): string => `${r.kind}:${r.id}`
export function ordinaRecenti(items: RigaRipresa[]): RigaRipresa[] {
    return items.sort((a, b) => Number(!!b.pending) - Number(!!a.pending)
        || (Date.parse(b.date) || 0) - (Date.parse(a.date) || 0))
}
