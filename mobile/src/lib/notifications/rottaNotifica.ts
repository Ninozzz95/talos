/**
 * Riga 343: dove porta il tocco su una notifica. Senza importazioni, perché lo usa anche l'avvio dell'app (`App.vue`).
 * `chat` esce dalla query: la pagina è `/`, quale chat si vede lo decide il controller.
 */
export interface TalosRottaNotifica {
    readonly path: string
    readonly query: Record<string, string>
    readonly chat: string | null
}

export function talosLeggiRottaNotifica(indirizzo: string): TalosRottaNotifica | null {
    const [path, search] = indirizzo.split('?')
    if (!path) return null
    const query = search ? Object.fromEntries(new URLSearchParams(search)) : {}
    if (path !== '/') return { path, query, chat: null }
    const { chat, ...resto } = query
    return { path, query: resto, chat: chat || null }
}

const SUPERFICIE_CHAT = 'chat:'

/** `/?chat=<id>`: `followNotificationRoute` (App.vue) apre quella chat, anche ad app chiusa. */
export function talosRottaDellaChat(id: string): string {
    return `/?chat=${encodeURIComponent(id)}`
}

/** La superficie di un evento (`chat:<id>`) dice già a quale chat appartiene; `null` per tutto il resto. */
export function talosRottaDellaSuperficie(superficie: string | null | undefined): string | null {
    if (!superficie?.startsWith(SUPERFICIE_CHAT)) return null
    const id = superficie.slice(SUPERFICIE_CHAT.length)
    return id === '' ? null : talosRottaDellaChat(id)
}
