package ai.talos.agent

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Assume.assumeTrue
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder
import java.io.File
import java.nio.file.Files

/**
 * ⛔⛔ F-18 — «condividi» un file della Libreria non deve poter far uscire un
 * file privato qualunque dell'app.
 *
 * Il confine di `condividiFile` era tutta `filesDir`, e sotto `filesDir` sta
 * anche la chiave RSA del ponte adb (`ponte-adb/.android/adbkey`). Qui si prova
 * che passa SOLO ciò che sta davvero nella Libreria (`talos-vault/files/`) o fra
 * le copie col nome vero (`cacheDir/talos-condivisi/`), dopo la
 * canonicalizzazione: niente `..`, niente collegamenti simbolici, niente
 * cartelle sorelle col nome che comincia uguale.
 *
 * Tutti i dati sono finti: i file contengono una «x».
 */
class TalosFileCondivisibileTest {

    @get:Rule
    val cartella = TemporaryFolder()

    private val filesDir: File by lazy { cartella.newFolder("files") }
    private val cacheDir: File by lazy { cartella.newFolder("cache") }

    private fun scrivi(radice: File, relativo: String): File {
        val f = File(radice, relativo)
        f.parentFile?.mkdirs()
        f.writeText("x")
        return f
    }

    // ── fileDellaLibreria: il percorso che arriva da JavaScript ──────────────

    @Test
    fun `un file della Libreria passa ed e' quello giusto`() {
        val atteso = scrivi(filesDir, "talos-vault/files/0b1c.md")
        val trovato = fileDellaLibreria(filesDir, "talos-vault/files/0b1c.md")
        assertNotNull(trovato)
        assertEquals(atteso.canonicalPath, trovato!!.canonicalPath)
    }

    @Test
    fun `la chiave del ponte adb non e' condivisibile`() {
        scrivi(filesDir, "ponte-adb/.android/adbkey")
        assertNull(fileDellaLibreria(filesDir, "ponte-adb/.android/adbkey"))
    }

    @Test
    fun `un file nella radice di filesDir non passa`() {
        scrivi(filesDir, "stato.json")
        assertNull(fileDellaLibreria(filesDir, "stato.json"))
    }

    @Test
    fun `le schede delle fonti accanto alla Libreria non passano`() {
        scrivi(filesDir, "talos-vault/cards/abc.png")
        assertNull(fileDellaLibreria(filesDir, "talos-vault/cards/abc.png"))
    }

    @Test
    fun `un punto-punto che esce dalla Libreria non passa`() {
        scrivi(filesDir, "ponte-adb/.android/adbkey")
        assertNull(fileDellaLibreria(filesDir, "talos-vault/files/../../ponte-adb/.android/adbkey"))
    }

    @Test
    fun `un percorso che risale sopra filesDir non passa`() {
        scrivi(cartella.root, "fuori.txt")
        assertNull(fileDellaLibreria(filesDir, "../fuori.txt"))
    }

    @Test
    fun `la cartella della Libreria stessa non e' un file da mandare`() {
        File(filesDir, "talos-vault/files").mkdirs()
        assertNull(fileDellaLibreria(filesDir, "talos-vault/files"))
        assertNull(fileDellaLibreria(filesDir, "talos-vault/files/"))
    }

    @Test
    fun `una cartella sorella col nome che comincia uguale non passa`() {
        scrivi(filesDir, "talos-vault/files-altro/x.md")
        assertNull(fileDellaLibreria(filesDir, "talos-vault/files-altro/x.md"))
    }

    @Test
    fun `un percorso vuoto o con il carattere nullo non passa`() {
        assertNull(fileDellaLibreria(filesDir, ""))
        assertNull(fileDellaLibreria(filesDir, "talos-vault/files/a.md\u0000.png"))
    }

    @Test
    fun `un collegamento simbolico nella Libreria verso la chiave non passa`() {
        val chiave = scrivi(filesDir, "ponte-adb/.android/adbkey")
        val libreria = File(filesDir, "talos-vault/files").apply { mkdirs() }
        val link = File(libreria, "innocuo.md")
        // Su Windows senza la modalità sviluppatore un collegamento non si crea:
        // la prova si salta lì, e gira dove gira il CI (Linux).
        val creato = try {
            Files.createSymbolicLink(link.toPath(), chiave.toPath()); true
        } catch (_: Exception) {
            false
        }
        assumeTrue("collegamenti simbolici non disponibili qui", creato)
        assertNull(fileDellaLibreria(filesDir, "talos-vault/files/innocuo.md"))
    }

    // ── condivisibile: l'ultima guardia prima di getUriForFile ───────────────

    @Test
    fun `il file della Libreria e la sua copia col nome vero sono condivisibili`() {
        val originale = scrivi(filesDir, "talos-vault/files/0b1c.md")
        val copia = scrivi(cacheDir, "talos-condivisi/Relazione.md")
        assertTrue(condivisibile(filesDir, cacheDir, originale))
        assertTrue(condivisibile(filesDir, cacheDir, copia))
    }

    @Test
    fun `la chiave del ponte non e' condivisibile nemmeno come file gia' risolto`() {
        val chiave = scrivi(filesDir, "ponte-adb/.android/adbkey")
        assertFalse(condivisibile(filesDir, cacheDir, chiave))
    }

    @Test
    fun `il resto della cache non e' condivisibile da qui`() {
        val scaricato = scrivi(cacheDir, "remoto-file/abc.bin")
        val radiceCache = scrivi(cacheDir, "qualcosa.txt")
        assertFalse(condivisibile(filesDir, cacheDir, scaricato))
        assertFalse(condivisibile(filesDir, cacheDir, radiceCache))
    }

    @Test
    fun `un percorso che non si sa risolvere vale fuori, non dentro`() {
        // Il carattere nullo fa fallire la canonicalizzazione (IOException):
        // nel dubbio il file NON esce, anche se il testo comincia con la Libreria.
        assertFalse(condivisibile(filesDir, cacheDir, File(filesDir, "talos-vault/files/a\u0000.md")))
        assertFalse(dentroLaCartella(File(filesDir, "talos-vault/files"), File(filesDir, "talos-vault/files/a\u0000.md")))
    }

    @Test
    fun `una copia che esce dalla sua cartella con il punto-punto non passa`() {
        scrivi(filesDir, "ponte-adb/.android/adbkey")
        val fuga = File(cacheDir, "talos-condivisi/../../files/ponte-adb/.android/adbkey")
        assertFalse(condivisibile(filesDir, cacheDir, fuga))
    }

    /*
     * Phone 0.1.56 — `condividiUri` rigira un `content://` scelto dalla persona
     * col permesso di lettura NOSTRO. Un URI del nostro stesso FileProvider
     * vorrebbe dire concedere a un'altra app un file privato che `condividiFile`
     * non ha controllato: si rifiuta, e i file nostri passano da `condividiFile`.
     */
    @Test
    fun `un uri del nostro FileProvider non si rigira`() {
        assertTrue(uriDelNostroProvider("ai.talos.fileprovider", "ai.talos"))
        // l'autorita' puo' portare l'utente davanti (`10@...`) e le maiuscole non contano
        assertTrue(uriDelNostroProvider("10@ai.talos.fileprovider", "ai.talos"))
        assertTrue(uriDelNostroProvider("AI.Talos.FileProvider", "ai.talos"))
    }

    @Test
    fun `gli uri delle altre app e del selettore passano`() {
        assertFalse(uriDelNostroProvider("com.android.providers.media.documents", "ai.talos"))
        assertFalse(uriDelNostroProvider("com.google.android.apps.docs.storage", "ai.talos"))
        // un'altra app col nome che comincia o finisce come il nostro
        assertFalse(uriDelNostroProvider("ai.talos.fileprovider.altro", "ai.talos"))
        assertFalse(uriDelNostroProvider("x.ai.talos.fileprovider", "ai.talos"))
        // la variante di prova (`ai.talos.dev`) e' un'altra app
        assertFalse(uriDelNostroProvider("ai.talos.dev.fileprovider", "ai.talos"))
        assertFalse(uriDelNostroProvider(null, "ai.talos"))
        assertFalse(uriDelNostroProvider("", "ai.talos"))
    }
}
