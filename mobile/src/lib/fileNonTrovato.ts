/** `doesNotExist` nel plugin @capacitor/filesystem nativo (`FilesystemErrors.kt`), uguale su Android e iOS. */
const CODICE_NATIVO = 'OS-PLUG-FILE-0008'
/** Il plugin nel browser non ha codici: solo queste due frasi (`dist/esm/web.js`). */
const FRASI_WEB = new Set(['File does not exist.', 'Entry does not exist.'])

/**
 * Il file NON C'È, distinto da «non sono riuscito a leggerlo».
 *
 * ⛔ Se c'è un codice decide il codice: una frase che parla di file mancanti
 * dentro un altro guasto non basta per comportarsi come se il file non esistesse.
 */
export function fileNonTrovato(errore: unknown): boolean {
    const { code, message } = (errore ?? {}) as { code?: unknown, message?: unknown }
    if (typeof code === 'string' && code !== '') return code === CODICE_NATIVO
    return typeof message === 'string' && FRASI_WEB.has(message)
}
