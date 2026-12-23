package ai.talos.remoto

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertThrows
import org.junit.Assert.assertTrue
import org.junit.Assume.assumeTrue
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder
import java.io.File
import java.nio.file.Files

/**
 * ⛔ Phone 0.1.56, verdict v3571 (MEDIUM): «open» in the Library went through `Share.share`, i.e. `ACTION_SEND` inside
 * `Intent.createChooser`. That is the Android Sharesheet, whose Direct Share row puts WhatsApp/Telegram contacts one tap
 * away from a person who only wanted to OPEN a file. Android's own guide: to open a file «don't call
 * `Intent.createChooser()`» (https://developer.android.com/training/sharing/send).
 *
 * The cure: `TalosRemotoFile.apriCon` launches `ACTION_VIEW` on its own (the «Open with» resolver, no people), only for a
 * copy under `cache/talos-open/`, never for a package or an executable. All data is fake.
 */
class TalosRemotoApriConTest {
    @get:Rule val tmp = TemporaryFolder()

    private val sorgenti = File("src/main/java")
    private fun leggi(rel: String) = File(sorgenti, rel).also { assertTrue("manca ${it.path}", it.isFile) }.readText().replace("\r\n", "\n")

    private fun cache(): File = tmp.newFolder("cache")
    private fun copia(cache: File, rel: String, byte: ByteArray = "PK\u0003\u0004word/document.xml".toByteArray()): File =
        File(cache, rel).apply { parentFile!!.mkdirs(); writeBytes(byte) }

    @Test
    fun `AC-01 una copia sotto talos-open si apre, col tipo della Libreria`() {
        val c = cache()
        val f = copia(c, "talos-open/0f3c/Bilancio.xlsx")
        assertEquals(f.canonicalFile, TalosRemotoFile.daAprire(c, "talos-open/0f3c/Bilancio.xlsx"))
        val xlsx = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
        assertEquals(xlsx, TalosRemotoFile.mimeDaAprire(f, xlsx))
        assertEquals("il tipo arriva minuscolo", xlsx, TalosRemotoFile.mimeDaAprire(f, " ${xlsx.uppercase()} "))
    }

    @Test
    fun `AC-02 fuori da talos-open niente, nemmeno con punti o percorsi assoluti`() {
        val c = cache()
        copia(c, "talos-open/0f3c/ok.docx")
        val segreto = copia(c, "sessione-in-chiaro.md", "segreto".toByteArray())
        copia(c, "remoto-file/${"a".repeat(64)}.bin")
        copia(c, "talos-openx/finto.docx")
        for (p in listOf(
            "talos-open/../sessione-in-chiaro.md", "talos-open/0f3c/../../sessione-in-chiaro.md", "sessione-in-chiaro.md",
            "remoto-file/${"a".repeat(64)}.bin", "talos-openx/finto.docx", "talos-open", "talos-open/0f3c", "talos-open/0f3c/manca.pdf",
            segreto.absolutePath, "",
        )) {
            val e = assertThrows("«$p» doveva essere rifiutato", TalosRemotoFile.ErroreFile::class.java) { TalosRemotoFile.daAprire(c, p) }
            assertEquals("«$p»", "BAD_MESSAGE", e.codice)
        }
    }

    @Test
    fun `AC-03 un link dentro talos-open che punta fuori viene rifiutato`() {
        val c = cache()
        val segreto = copia(c, "sessione-in-chiaro.md", "segreto".toByteArray())
        File(c, "talos-open/0f3c").mkdirs()
        val link = File(c, "talos-open/0f3c/innocuo.pdf").toPath()
        val fatto = runCatching { Files.createSymbolicLink(link, segreto.toPath()) }.isSuccess
        assumeTrue("link simbolici non permessi su questo sistema", fatto)
        assertThrows(TalosRemotoFile.ErroreFile::class.java) { TalosRemotoFile.daAprire(c, "talos-open/0f3c/innocuo.pdf") }
    }

    @Test
    fun `AC-04 pacchetti ed eseguibili non si aprono mai, come apri`() {
        val c = cache()
        val elf = copia(c, "talos-open/1/strumento", byteArrayOf(0x7f, 0x45, 0x4c, 0x46, 2, 1, 1))
        val apkByte = copia(c, "talos-open/2/gioco.zip", "PK\u0003\u0004AndroidManifest.xml".toByteArray())
        val apkNome = copia(c, "talos-open/3/Gioco.APK")
        val script = copia(c, "talos-open/4/avvia.txt", "#!/system/bin/sh\nrm -rf /".toByteArray())
        val docx = copia(c, "talos-open/5/lettera.docx")
        for ((f, mime) in listOf(
            elf to "application/octet-stream", apkByte to "application/zip", apkNome to "application/zip",
            script to "text/plain", docx to "application/vnd.android.package-archive",
        )) {
            val e = assertThrows(f.name, TalosRemotoFile.ErroreFile::class.java) { TalosRemotoFile.mimeDaAprire(f, mime) }
            // Its own code: FILE_NOT_OPENABLE makes the Library offer «Condividi…», and a package is never shared instead.
            assertEquals(f.name, "FILE_PACKAGE_REFUSED", e.codice)
        }
        val apri = corpo(leggi("ai/talos/remoto/TalosRemotoFilePlugin.kt"), "apri")
        assertTrue("apri rifiuta un eseguibile col suo codice", apri.contains("ErroreFile(\"FILE_PACKAGE_REFUSED\""))
    }

    @Test
    fun `AC-05 un tipo malformato o assente lascia decidere i byte`() {
        val c = cache()
        val pdf = copia(c, "talos-open/1/referto", "%PDF-1.7\n".toByteArray())
        for (m in listOf(null, "", "pdf", "*/*", "text/html; charset=utf-8", "application/pdf\nX-Evil: 1")) {
            assertEquals("«$m»", "application/pdf", TalosRemotoFile.mimeDaAprire(pdf, m))
        }
    }

    /** The body of `fun <nome>(` up to the next `@PluginMethod`, without comment lines. */
    private fun corpo(testo: String, nome: String): String {
        val inizio = testo.indexOf("fun $nome(")
        assertTrue("$nome non trovata", inizio >= 0)
        val fine = testo.indexOf("@PluginMethod", inizio).takeIf { it > 0 } ?: testo.length
        return testo.substring(inizio, fine).lines().filterNot { it.trimStart().startsWith("*") || it.trimStart().startsWith("//") }.joinToString("\n")
    }

    @Test
    fun `AC-06 apriCon lancia ACTION_VIEW da solo, col permesso di lettura, dopo i controlli`() {
        val plugin = leggi("ai/talos/remoto/TalosRemotoFilePlugin.kt")
        val c = corpo(plugin, "apriCon")
        assertFalse("apriCon non usa il chooser (Sharesheet, contatti a un tocco)", c.contains("createChooser"))
        assertFalse("apriCon non manda: apre", c.contains("ACTION_SEND"))
        assertTrue(c.contains("Intent(Intent.ACTION_VIEW)"))
        assertTrue(Regex("""setDataAndType\(uriDi\(f\), TalosRemotoFile\.mimeDaAprire\(f, """).containsMatchIn(c))
        assertTrue(c.contains("addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)"))
        val controllo = c.indexOf("TalosRemotoFile.daAprire(context.cacheDir, ")
        assertTrue("apriCon passa da daAprire prima di tutto", controllo in 0 until c.indexOf("Intent(Intent.ACTION_VIEW)"))
        assertTrue(c.contains("avviaSulPrincipale(call, vista)"))
        val avvia = plugin.substring(plugin.indexOf("private fun avviaSulPrincipale("), plugin.indexOf("@PluginMethod\n    fun apri("))
        assertTrue("nessuna app: FILE_NOT_OPENABLE", Regex("""ActivityNotFoundException\)\s*\{\s*call\.reject\([^)]*"FILE_NOT_OPENABLE"\)""").containsMatchIn(avvia))
        // FILE_NOT_OPENABLE offre «Condividi…»: solo «nessuna app». Copia illeggibile o niente schermo: FILE_OPEN_FAILED.
        assertTrue("senza schermo: FILE_OPEN_FAILED", Regex("""activity \?: return call\.reject\([^)]*"FILE_OPEN_FAILED"\)""").containsMatchIn(avvia))
        assertTrue("errore di lettura: FILE_OPEN_FAILED", Regex("""catch \(e: Exception\)\s*\{\s*call\.reject\([^)]*"FILE_OPEN_FAILED"\)""").containsMatchIn(c))
        assertFalse("apriCon non dice mai «nessuna app» da sé", c.contains("FILE_NOT_OPENABLE"))
    }

    @Test
    fun `AC-07 apri dei file del PC non passa piu dal chooser, condividi si`() {
        val plugin = leggi("ai/talos/remoto/TalosRemotoFilePlugin.kt")
        assertFalse(corpo(plugin, "apri").contains("createChooser"))
        assertTrue("condividi resta una condivisione voluta", corpo(plugin, "condividi").contains("createChooser(manda"))
    }

    @Test
    fun `AC-08 nessun createChooser attorno a un ACTION_VIEW in tutto il codice Android`() {
        val trovati = sorgenti.walkTopDown().filter { it.isFile && it.extension in setOf("kt", "java") }
            .flatMap { f -> chooserSuVista(f.readText()).map { "${f.relativeTo(sorgenti).invariantSeparatorsPath}:$it" } }.toList()
        assertTrue("createChooser attorno a ACTION_VIEW (o intent non riconoscibile): $trovati", trovati.isEmpty())
    }

    @Test
    fun `AC-09 lo scanner vede il chooser su VIEW e lascia stare quello su SEND`() {
        val rosso = """
            val vista = Intent(Intent.ACTION_VIEW).setDataAndType(uri, mime)
            avvia(Intent.createChooser(vista, null))
        """.trimIndent()
        val rossoJava = "Intent v = new Intent(Intent.ACTION_VIEW);\nstartActivity(Intent.createChooser(v, \"Apri\"));"
        val rossoInLinea = "startActivity(Intent.createChooser(Intent(Intent.ACTION_VIEW, uri), null))"
        val rossoLet = "Intent(Intent.ACTION_VIEW, uri)\n    .let { Intent.createChooser(it, null) }"
        val ignoto = "startActivity(Intent.createChooser(costruisci(), null))"
        val verde = "\"share\" -> Intent(Intent.ACTION_SEND)\n    .setType(\"text/plain\")\n    .let { Intent.createChooser(it, null) }\n" +
            "val manda = Intent(Intent.ACTION_SEND)\navvia(Intent.createChooser(manda, null))"
        for (t in listOf(rosso, rossoJava, rossoInLinea, rossoLet, ignoto)) assertEquals(t, 1, chooserSuVista(t).size)
        assertEquals(emptyList<Int>(), chooserSuVista(verde))
    }

    /**
     * Line numbers of every `createChooser(` whose wrapped intent is an `ACTION_VIEW`, or cannot be recognised. The intent
     * is the inline `Intent(Intent.ACTION_…`, the declaration of the named variable, or (for `it`) the nearest one above.
     */
    private fun chooserSuVista(testo: String): List<Int> =
        Regex("""createChooser\(\s*(Intent\(\s*Intent\.ACTION_[A-Z_]+|[A-Za-z_][A-Za-z0-9_]*)""").findAll(testo).mapNotNull { m ->
            val arg = m.groupValues[1]
            val prima = testo.substring(0, m.range.first)
            val azione = when {
                arg.startsWith("Intent(") -> arg
                arg == "it" -> Regex("""Intent\(\s*Intent\.ACTION_[A-Z_]+""").findAll(prima).lastOrNull()?.value
                else -> Regex("""\b$arg\s*=\s*(?:new\s+)?Intent\(\s*Intent\.ACTION_[A-Z_]+""").findAll(prima).lastOrNull()?.value
            }?.substringAfterLast("Intent.")
            if (azione == null || azione == "ACTION_VIEW") testo.substring(0, m.range.first).count { it == '\n' } + 1 else null
        }.toList()
}
