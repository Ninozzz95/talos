import { describe, expect, it } from 'vitest'
import { talosChatsClosedText } from '@/lib/chat/chatChiuse'

const t = ((key: string) => key) as Parameters<typeof talosChatsClosedText>[1]

describe('talosChatsClosedText', () => {
    it('no error: the list speaks for itself', () => {
        for (const error of [null, undefined, '']) expect(talosChatsClosedText(error, t)).toBeNull()
    })

    it.each([
        'TALOS_CHAT_DB_KEY_MISSING: x', 'TALOS_DB_KEY_LOCKED', 'TALOS_DB_KEY_UNREADABLE: x',
        'Local chat storage is unavailable. TALOS_KEYSTORE_TIMEOUT',
    ])('%s: a sentence, not a code', (error) => {
        expect(talosChatsClosedText(error, t)).toBe('lock.chatsClosed')
    })

    it('any other error keeps its own words', () => {
        expect(talosChatsClosedText('sqlite locked', t)).toBe('sqlite locked')
    })
})
