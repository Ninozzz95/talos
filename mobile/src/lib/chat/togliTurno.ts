import { talosT } from '@/i18n'
import { TALOS_TURN_UNDO_MS } from '@/stores/chat'
import { useTalosMobileToasts } from '@/stores/toasts'

/**
 * «Elimina» su un messaggio: la coppia domanda-risposta sparisce subito e per 5 secondi c'è «Annulla» (owner 13/09/2026). La stessa
 * costante regge l'avviso e la cancellazione. La usano il bottone della chat e `talos_action`.
 *
 * @returns false = non si è tolto niente (una risposta in corso, o il messaggio non è nella chat a schermo).
 */
export function talosTogliTurnoConAnnulla(
    chat: { hideMessageTurn(messageId: string): string | null, undoMessageTurn(token: string): boolean },
    messageId: string,
): boolean {
    const token = chat.hideMessageTurn(messageId)
    if (!token) return false
    useTalosMobileToasts().push({
        message: talosT('chat.turnDeleted'),
        durationMs: TALOS_TURN_UNDO_MS,
        action: { label: talosT('common.undo'), run: () => { chat.undoMessageTurn(token) } },
    })
    return true
}
