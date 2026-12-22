package ai.talos.agent

import java.io.File

/**
 * ⛔⛔ F-18 (audit 11/12) — QUALI FILE «CONDIVIDI» PUÒ FAR USCIRE.
 *
 * Il confine di `condividiFile` era tutta `filesDir`, e `file_paths.xml`
 * esponeva `files-path path="."`. Sotto `filesDir` però non c'è solo la
 * Libreria: c'è la chiave RSA del ponte adb (`ponte-adb/.android/adbkey`) e lo
 * stato dei plugin. Un percorso relativo che ci puntasse passava il controllo e
 * diventava un `content://` concesso a un'altra app.
 *
 * Ora le radici condivisibili sono due, e solo due:
 *  - [CARTELLA_LIBRERIA] sotto `filesDir`, dove la Libreria scrive davvero
 *    (`src/services/attachmentFileStore.ts`, `PRIVATE_PREFIX`);
 *  - [CARTELLA_COPIE_CONDIVISE] sotto `cacheDir`, dove `condividiFile` mette la
 *    copia col nome vero del file.
 *
 * Il confronto è CANONICO e col separatore finale: regge ai `..`, ai
 * collegamenti simbolici che uscirebbero dal sottoalbero e alle cartelle
 * sorelle col nome che comincia uguale (`talos-vault/files-altro/`).
 *
 * Puro e senza `Context`: lo prova `TalosFileCondivisibileTest` su JVM.
 */
internal const val CARTELLA_LIBRERIA = "talos-vault/files"

/** La cartella della cache dove va la copia col nome vero (vedi `condividiFile`). */
internal const val CARTELLA_COPIE_CONDIVISE = "talos-condivisi"

/**
 * Vero solo se [file], canonico, sta STRETTAMENTE sotto [radice] canonica: la
 * radice stessa non conta, e un errore di lettura del percorso vale «fuori».
 */
internal fun dentroLaCartella(radice: File, file: File): Boolean = try {
    file.canonicalPath.startsWith(radice.canonicalPath + File.separator)
} catch (_: java.io.IOException) {
    false
} catch (_: SecurityException) {
    false
}

/**
 * Il file della Libreria indicato da [percorso] (relativo a [filesDir], come il
 * `private_uri` della Libreria), oppure null se il percorso esce dalla Libreria.
 * Se il file esista davvero lo guarda chi chiama: qui si decide solo il confine.
 */
internal fun fileDellaLibreria(filesDir: File, percorso: String): File? {
    if (percorso.isEmpty() || percorso.indexOf('\u0000') >= 0) return null
    val file = File(filesDir, percorso)
    return if (dentroLaCartella(File(filesDir, CARTELLA_LIBRERIA), file)) file else null
}

/**
 * L'ultima guardia prima di `FileProvider.getUriForFile`: il file che sta per
 * diventare un `content://` è nella Libreria o fra le copie col nome vero, e
 * da nessun'altra parte.
 */
internal fun condivisibile(filesDir: File, cacheDir: File, file: File): Boolean =
    dentroLaCartella(File(filesDir, CARTELLA_LIBRERIA), file) ||
        dentroLaCartella(File(cacheDir, CARTELLA_COPIE_CONDIVISE), file)

/**
 * Phone 0.1.56 — vero se [autorita] e' quella del NOSTRO FileProvider
 * (`<pacchetto>.fileprovider`, come in `AndroidManifest.xml`). `condividiUri`
 * rigira a un'altra app un `content://` col nostro permesso di lettura: un URI
 * nostro passerebbe un file privato senza il controllo di [condivisibile], che
 * fa solo `condividiFile`. L'eventuale utente davanti (`10@...`) non conta.
 */
internal fun uriDelNostroProvider(autorita: String?, pacchetto: String): Boolean {
    val host = autorita?.substringAfterLast('@')?.trim().orEmpty()
    return host.isNotEmpty() && host.equals("$pacchetto.fileprovider", ignoreCase = true)
}
