/**
 * What a temporary chat says when it is empty.
 *
 * Owner 2026-07-31, after two attempts that did not satisfy: the welcome has to
 * be ABOUT being in incognito, and it has to be a SET rather than one line —
 * the ordinary welcome cycles, and a temporary chat that always says the same
 * sentence reads like a warning label instead of the app talking.
 *
 * Seeded by the session id, so the line is stable inside one chat and different
 * between chats. Deterministic on purpose: a phrase that changed on every
 * re-render would be noise, and one that never changed would be furniture.
 *
 * Only describe TALOS history here. The selected model can change within a
 * session, so ChatScreen explains online delivery or local use separately.
 */
const LINES: Readonly<Record<string, readonly string[]>> = {
    it: [
        'Questa chat non compare nella cronologia di TALOS.',
        'TALOS non aggiunge questa conversazione alla cronologia.',
        'Non troverai questa chat nella cronologia di TALOS.',
        'Questa conversazione resta fuori dalla cronologia di TALOS.',
    ],
    en: [
        'This chat won’t appear in your TALOS history.',
        'TALOS won’t add this conversation to your chat history.',
        'You won’t find this chat in your TALOS history.',
        'This conversation stays out of your TALOS history.',
    ],
}

/** A small, stable hash: same id in, same line out, for as long as the chat lives. */
function seedOf(sessionId: string): number {
    let hash = 0
    for (let index = 0; index < sessionId.length; index += 1) {
        hash = (hash * 31 + sessionId.charCodeAt(index)) | 0
    }
    return Math.abs(hash)
}

export function talosTemporaryWelcome(sessionId: string | null, locale: string): string {
    const lines = LINES[locale.slice(0, 2).toLowerCase()] ?? LINES.en!
    if (!sessionId) return lines[0]!
    return lines[seedOf(sessionId) % lines.length]!
}
