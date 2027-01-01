import type { TalosTranslate } from '@/i18n/contracts'

/**
 * What the chat surfaces say while the archive is closed, or `null` when it is not: an empty list would read as «no
 * chats». The store keeps the code, which the Doctor needs; a person reads the sentence.
 */
export function talosChatsClosedText(persistenceError: string | null | undefined, t: TalosTranslate): string | null {
    if (!persistenceError) return null
    return /TALOS_(?:(?:CHAT_)?DB_KEY|KEYSTORE)_/.test(persistenceError) ? t('lock.chatsClosed') : persistenceError
}
