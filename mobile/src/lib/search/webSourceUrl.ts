/**
 * Forma canonica dell'indirizzo di una fonte web, separata da
 * `webSourceArchive.ts` perché la Libreria (`vaultLibrary.ts`) la usa
 * all'avvio, mentre l'archivio serve solo quando si cerca sul web e si carica
 * accanto al toolset (peso d'avvio, giudice 0.1.54).
 */
const MAX_URL_CHARS = 4_096

/**
 * WHATWG parse + serialize is the canonical identity boundary.
 *
 * Fragments identify a location inside one resource, not a second source. Query
 * strings remain: there is no provider-neutral rule for deciding which of
 * their parameters change the resource. Credentials never become tappable
 * Library metadata.
 */
export function canonicalTalosWebSourceUrl(value: unknown): string | null {
    if (typeof value !== 'string') return null
    const input = value.trim()
    if (!input || input.length > MAX_URL_CHARS) return null
    try {
        const url = new URL(input)
        if (url.protocol !== 'https:' && url.protocol !== 'http:') return null
        if (url.username !== '' || url.password !== '') return null
        url.hash = ''
        return url.toString()
    } catch {
        return null
    }
}
