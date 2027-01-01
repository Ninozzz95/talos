package ai.talos.agent

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Assume.assumeTrue
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder
import org.w3c.dom.Element
import java.io.File
import javax.xml.parsers.DocumentBuilderFactory

/**
 * ⛔⛔ Phone 0.1.56 — the FileProvider exposes ONLY the folders TALOS really
 * shares (follow-up of F-18, which narrowed `files-path`).
 *
 * `res/xml/file_paths.xml` decides which files the app can hand to another
 * app with a `content://` URI. A `path="."` turns a whole storage area into
 * something grantable: `external-path "."` was the root of shared storage,
 * `cache-path "."` the whole private cache (thumbnails, staged backups, the
 * plaintext of a session export…).
 *
 * Here the XML is compared with the code that really writes the shared files:
 * the declared set must be EXACTLY the set of folders the writers use, so a
 * writer moved without the XML (share breaks with `IllegalArgumentException:
 * Failed to find configured root`) or an XML widened without a writer (the
 * exposure grows silently) both turn red.
 *
 * Android guidance: https://developer.android.com/privacy-and-security/risks/file-providers
 * («avoid sharing a broad path range like `.` or `/`»).
 *
 * The writers are not a hand-written list: [chiamateNonApprovate] scans ALL
 * of `src` (`*.ts`, `*.vue`) and `android/app/src/main/java` (`*.kt`,
 * `*.java`) for the calls that turn a file into something another app can
 * read (`Share.share`, `Filesystem.getUri`, `getUriForFile`, `FileProvider`),
 * and every file with one must be in [APPROVATI] with the folders it shares.
 * A new sharer anywhere is red until it is declared here AND in the XML.
 *
 * The sources are read from `TALOS_FP_RADICE` when set (the `mobile/` folder
 * of a copy, used only to run mutants on copies), otherwise from this module.
 */
class TalosFileProviderRadiciTest {

    /** The `mobile/` folder: the unit tests run with the working dir in `android/app`. */
    private val radice: File = System.getenv("TALOS_FP_RADICE")
        ?.takeIf { it.isNotBlank() }
        ?.let { File(it) }
        ?: File("../..")

    private fun leggi(relativo: String): String {
        val f = File(radice, relativo)
        assertTrue("manca ${f.path}", f.isFile)
        return f.readText()
    }

    private data class Voce(val tag: String, val name: String, val path: String)

    private fun voci(): List<Voce> {
        val xml = File(radice, "android/app/src/main/res/xml/file_paths.xml")
        assertTrue("manca ${xml.path}", xml.isFile)
        val doc = DocumentBuilderFactory.newInstance().newDocumentBuilder().parse(xml)
        val radiceXml = doc.documentElement
        assertEquals("paths", radiceXml.tagName)
        val figli = radiceXml.childNodes
        return (0 until figli.length)
            .map { figli.item(it) }
            .filterIsInstance<Element>()
            .map { Voce(it.tagName, it.getAttribute("name"), it.getAttribute("path")) }
    }

    /** `tag:path` with the path normalised to end with exactly one `/`. */
    private fun chiave(tag: String, path: String) = "$tag:${path.trim().trimEnd('/')}/"

    @get:Rule
    val tmp = TemporaryFolder()

    /** A source file that shares files, and the FileProvider roots it uses. */
    private class Approvato(val radici: (TalosFileProviderRadiciTest) -> Set<String>, val perche: String)

    /** The folders of the Library and of the named copies, read from their constants. */
    private fun radiciCondivisibile(): Set<String> {
        val condivisibile = leggi("android/app/src/main/java/ai/talos/agent/TalosFileCondivisibile.kt")
        val libreria = Regex("""CARTELLA_LIBRERIA\s*=\s*"([^"]+)"""").find(condivisibile)?.groupValues?.get(1)
        val copie = Regex("""CARTELLA_COPIE_CONDIVISE\s*=\s*"([^"]+)"""").find(condivisibile)?.groupValues?.get(1)
        assertTrue("CARTELLA_LIBRERIA non trovata", libreria != null)
        assertTrue("CARTELLA_COPIE_CONDIVISE non trovata", copie != null)
        return setOf(chiave("files-path", libreria!!), chiave("cache-path", copie!!))
    }

    private fun radiceRemoto(): Set<String> {
        val remoto = leggi(REMOTO)
        val cartella = Regex("""val cartella: File get\(\) = File\(context\.cacheDir, "([^"]+)"\)""")
            .find(remoto)?.groupValues?.get(1)
        assertTrue("cartella di TalosRemotoFilePlugin non trovata", cartella != null)
        // Phone 0.1.56: apriCon apre anche la copia della Libreria, e solo sotto la cartella di TalosRemotoFile.daAprire.
        val apriCon = Regex("""fun daAprire\(cache: File, percorso: String\): File \{\s*val base = File\(cache, "([^"]+)"\)""")
            .find(leggi("android/app/src/main/java/ai/talos/remoto/TalosRemotoFile.kt"))?.groupValues?.get(1)
        assertTrue("cartella di TalosRemotoFile.daAprire non trovata", apriCon != null)
        return setOf(chiave("cache-path", cartella!!), chiave("cache-path", apriCon!!))
    }

    /**
     * A Capacitor service stages in `Directory.Cache`: its roots are the leading folders of its template paths.
     * The source of a rename is not one: the file leaves that folder before anything is shared
     * (see `un file del computer si condivide solo dopo lo spostamento`).
     */
    private fun radiciTs(relativo: String): Set<String> =
        Regex("""`([A-Za-z0-9._-]+)/""").findAll(codice(leggi(relativo)).replace(ORIGINE_RENAME, ""))
            .map { chiave("cache-path", it.groupValues[1]) }.toSet()

    companion object {
        private const val PLUGIN = "android/app/src/main/java/ai/talos/agent/TalosDevicePlugin.kt"
        private const val REMOTO = "android/app/src/main/java/ai/talos/remoto/TalosRemotoFilePlugin.kt"
        private const val APRI = "src/services/openVaultFile.ts"
        private const val ESPORTA = "src/services/sessionExportDelivery.ts"

        /** Only this exact line of openVaultFile.ts: any other use of `talos-export/` still counts as a root. */
        private val ORIGINE_RENAME = Regex("""const from = `talos-export/\$\{percorso\.split\('/'\)\.pop\(\)\}`""")

        /** Text-only shares: they hand over a string, never a file. */
        private val SOLO_TESTO = setOf("src/components/talos/notes/noteExport.ts", "src/lib/chat/messageShare.ts")

        /**
         * ⛔ Every file that may share a file. Adding one is a security review:
         * its folder goes in `file_paths.xml` too, never a whole root.
         */
        private val APPROVATI: Map<String, Approvato> = linkedMapOf(
            PLUGIN to Approvato({ it.radiciCondivisibile() }, "condividiFile: Libreria e copie col nome, dopo condivisibile()"),
            REMOTO to Approvato({ it.radiceRemoto() }, "i file scaricati dal PC, apri/condividi; apriCon della Libreria (talos-open)"),
            APRI to Approvato({ it.radiciTs(APRI) }, "apri con un'altra app (Share.share files)"),
            ESPORTA to Approvato({ it.radiciTs(ESPORTA) }, "esportazione della sessione (Share.share url)"),
            // getUri of `talos-export/` goes to the native SAF save (saveFile), not to a FileProvider.
            "src/services/saveVaultFileToDevice.ts" to Approvato({ emptySet() }, "salvataggio SAF, nessun FileProvider"),
        ) + SOLO_TESTO.associateWith { Approvato({ emptySet() }, "solo testo") }

        /** Outside our code: the Camera plugin and the WebView chooser (see the camera test below). */
        private val FUORI_DAL_CODICE = setOf("external-files-path:Pictures/")

        private val CHIAMATA = Regex("""Share\.share\s*\(|Filesystem\.getUri\s*\(|getUriForFile\s*\(|\bFileProvider\b""")

        /**
         * The code without comments: whole comment lines (slash-slash, slash-star, star,
         * `<!--`) and the ` // …` tail of a line go. A block regex is not used
         * on purpose: the wildcard MIME strings («star slash star») in the code
         * would end a block comment in the wrong place.
         */
        private fun codice(testo: String): String = testo.lines().joinToString("\n") { riga ->
            val t = riga.trimStart()
            if (t.startsWith("//") || t.startsWith("/*") || t.startsWith("*") || t.startsWith("<!--")) "" else riga.replace(Regex("""\s//\s.*$"""), "")
        }

        private fun sorgenti(radice: File): Sequence<Pair<String, File>> {
            val cartelle = listOf("src" to setOf("ts", "vue"), "android/app/src/main/java" to setOf("kt", "java"))
            return cartelle.asSequence().flatMap { (cartella, estensioni) ->
                File(radice, cartella).walkTopDown().filter { it.isFile && it.extension in estensioni }
                    .map { it.relativeTo(radice).invariantSeparatorsPath to it }
            }
        }

        /** `file:riga` of every sharing call in a file that is NOT approved. */
        internal fun chiamateNonApprovate(radice: File, approvati: Set<String>): List<String> =
            sorgenti(radice).filter { (rel, _) -> rel !in approvati }.flatMap { (rel, f) ->
                codice(f.readText()).lines().withIndex().filter { CHIAMATA.containsMatchIn(it.value) }
                    .map { "$rel:${it.index + 1}: ${it.value.trim()}" }
            }.toList()

        /** The approved files that really contain a sharing call (an empty list entry is stale). */
        internal fun conChiamata(radice: File): Set<String> =
            sorgenti(radice).filter { (_, f) -> CHIAMATA.containsMatchIn(codice(f.readText())) }.map { it.first }.toSet()
    }

    /** The folders the writers really use, read from their sources. */
    private fun scrittori(): Map<String, String> {
        val out = linkedMapOf<String, String>()
        for ((file, a) in APPROVATI) for (r in a.radici(this)) out[r] = "$file (${a.perche})"
        for (r in FUORI_DAL_CODICE) out[r] = "Camera / BridgeWebChromeClient"
        return out
    }

    @Test
    fun `nessun file fuori elenco rende condivisibile un file`() {
        val fuori = chiamateNonApprovate(radice, APPROVATI.keys)
        assertTrue(
            "chiamate che condividono file fuori dall'elenco APPROVATI (aggiungerle QUI e in file_paths.xml, " +
                "con la loro sottocartella):\n${fuori.joinToString("\n")}",
            fuori.isEmpty(),
        )
    }

    @Test
    fun `l elenco approvato non ha voci morte`() {
        val vivi = conChiamata(radice)
        val morti = APPROVATI.keys.filter { it !in vivi }
        assertTrue("voci di APPROVATI senza piu' chiamate (toglierle, e la loro cartella dall'XML): $morti", morti.isEmpty())
    }

    @Test
    fun `chi condivide solo testo non passa url ne file`() {
        for (rel in SOLO_TESTO) {
            assertFalse(
                "$rel condivide solo testo: `url:`/`files:` lo farebbe uscire dall'elenco «solo testo»",
                Regex("""\b(url|files)\s*\??\s*:""").containsMatchIn(codice(leggi(rel))),
            )
        }
        assertFalse(
            "saveVaultFileToDevice.ts e' un salvataggio SAF: non passa dal foglio di condivisione",
            Regex("""Share\.share""").containsMatchIn(codice(leggi("src/services/saveVaultFileToDevice.ts"))),
        )
    }

    @Test
    fun `la scansione vede un condivisore nuovo e ignora i commenti`() {
        val finto = tmp.newFolder("mobile")
        File(finto, "src/services").mkdirs()
        File(finto, "src/services/condivisioneFinta.ts").writeText(
            """
            await Filesystem.writeFile({ path: 'talos-x/finto.txt', data: 'x', directory: Directory.Cache })
            const { uri } = await Filesystem.getUri({ path: 'talos-x/finto.txt', directory: Directory.Cache })
            await Share.share({ files: [uri] })
            """.trimIndent(),
        )
        File(finto, "src/services/soloCommento.ts").writeText("// Share.share({ files }) e FileProvider\n * getUriForFile(x)\nconst a = 1 // FileProvider\n")
        File(finto, "android/app/src/main/java/x").mkdirs()
        File(finto, "android/app/src/main/java/x/Finto.kt").writeText("val u = FileProvider.getUriForFile(c, a, f)\n")
        val trovate = chiamateNonApprovate(finto, emptySet())
        assertEquals(trovate.toString(), 2, trovate.count { it.startsWith("src/services/condivisioneFinta.ts:") })
        assertEquals(trovate.toString(), 1, trovate.count { it.startsWith("android/app/src/main/java/x/Finto.kt:") })
        assertTrue(trovate.toString(), trovate.none { it.startsWith("src/services/soloCommento.ts") })
        assertTrue(chiamateNonApprovate(finto, setOf("src/services/condivisioneFinta.ts", "android/app/src/main/java/x/Finto.kt")).isEmpty())
    }

    /*
     * ⛔ `allowEditing: true` makes @capacitor/camera's LegacyCameraFlow copy
     * the photo to a temp file in the ROOT of `getCacheDir()`
     * (LegacyCameraFlow.java:549) and hand it to the editor with a FileProvider
     * URI. The cache root is no longer declared in `file_paths.xml`, so the
     * edit would fail with «Failed to find configured root» — and declaring it
     * again would re-expose the whole cache. Today `nativeCamera.ts` asks for
     * `allowEditing: false`; anything else must come with a new cache-path.
     */
    @Test
    fun `la fotocamera non chiede mai la modifica, che scrive nella radice della cache`() {
        val trovate = sorgenti(radice).flatMap { (rel, f) ->
            codice(f.readText()).lines().withIndex()
                .filter { Regex("""allowEditing\s*:(?!\s*false\b)""").containsMatchIn(it.value) }
                .map { "$rel:${it.index + 1}" }
        }.toList()
        assertTrue("allowEditing diverso da false (la copia va nella radice della cache, non dichiarata): $trovate", trovate.isEmpty())
    }

    @Test
    fun `ogni copia condivisa ha la sua sottocartella e se ne va`() {
        val esporta = codice(leggi(ESPORTA))
        assertTrue(
            "$ESPORTA: ogni esportazione nella sua sottocartella `talos-sessione/<ora>-<id>/`",
            Regex("""const folder = `talos-sessione/\$\{Date\.now\(\)\}-\$\{newTalosMobileId\(\)\}`""").containsMatchIn(esporta),
        )
        assertTrue(
            "$ESPORTA: si toglie la SUA sottocartella (rmdir recursive)",
            Regex("""const remove = \(\) => void Filesystem\.rmdir\(\{\s*path:\s*folder,[^}]*recursive:\s*true""").containsMatchIn(esporta),
        )
        // 31/12: the chosen app reads the file after the sheet has closed, so the copy goes after a limit, not at once.
        assertTrue("$ESPORTA: il limite e' di dieci minuti", esporta.contains("const STAGED_EXPORT_TTL_MS = 10 * 60_000"))
        assertTrue("$ESPORTA: la copia se ne va alla scadenza", esporta.contains("setTimeout(remove, STAGED_EXPORT_TTL_MS)"))
        assertTrue(
            "$ESPORTA: se la condivisione non parte la copia se ne va subito",
            Regex("""catch \(error\) \{\s*remove\(\)\s*throw error""").containsMatchIn(esporta),
        )
        assertTrue(
            "$ESPORTA: l'esportazione seguente toglie le copie scadute rimaste",
            esporta.contains("void removeExpiredExports(filesystem)") && esporta.contains("age >= STAGED_EXPORT_TTL_MS"),
        )
        assertTrue("$ESPORTA: il nome passa da nomeSicuro", esporta.contains("nomeSicuro("))
        val apri = codice(leggi(APRI))
        assertTrue(
            "$APRI: ogni apertura nella sua sottocartella `talos-open/<id>/`",
            Regex("""`talos-open/\$\{newTalosMobileId\(\)\}/""").containsMatchIn(apri),
        )
    }

    /** `talos-export/` stays private: its file is moved to `talos-open/<id>/`, and only that path gets an URI. */
    @Test
    fun `un file del computer si condivide solo dopo lo spostamento`() {
        val apri = codice(leggi(APRI))
        assertEquals("$APRI: `talos-export/` solo come origine dello spostamento", 1, Regex("talos-export").findAll(apri).count())
        assertTrue("$APRI: origine dello spostamento cambiata", ORIGINE_RENAME.containsMatchIn(apri))
        assertTrue(
            "$APRI: il file va spostato in `path`",
            apri.contains("Filesystem.rename({ from, to: path, directory: Directory.Cache, toDirectory: Directory.Cache })"),
        )
        val percorsi = Regex("""const path = (.*)""").findAll(apri).map { it.groupValues[1] }.toList()
        assertTrue("$APRI: `path` fuori da talos-open: $percorsi", percorsi.isNotEmpty() && percorsi.all { it.startsWith("`talos-open/") })
        val uri = Regex("""Filesystem\.getUri\((.*)\)""").findAll(apri).map { it.groupValues[1] }.toList()
        assertTrue("$APRI: getUri di un percorso diverso da `path`: $uri", uri.isNotEmpty() && uri.all { it == "{ path, directory: Directory.Cache }" })
        assertTrue("talos-export non si dichiara mai", voci().none { it.path.trim().startsWith("talos-export") })
    }

    @Test
    fun `condividiUri rifiuta gli uri del nostro FileProvider prima di rigirarli`() {
        val plugin = codice(leggi(PLUGIN))
        val inizio = plugin.indexOf("fun condividiUri(")
        assertTrue("condividiUri non trovata", inizio >= 0)
        val corpo = plugin.substring(inizio, plugin.indexOf("\n    fun ", inizio + 1).takeIf { it > 0 } ?: plugin.length)
        val guardia = corpo.indexOf("uriDelNostroProvider(uri.authority")
        val invio = corpo.indexOf("Intent.ACTION_SEND")
        assertTrue("condividiUri non chiama uriDelNostroProvider(uri.authority, ...)", guardia >= 0)
        assertTrue("uriDelNostroProvider deve venire prima dell'intent", invio < 0 || guardia < invio)
    }

    @Test
    fun `nessuna voce espone una radice intera`() {
        val voci = voci()
        assertTrue("file_paths.xml senza voci", voci.isNotEmpty())
        for (v in voci) {
            val p = v.path.trim()
            assertFalse("${v.tag} \"${v.name}\": path vuoto o radice («$p»)", p in setOf("", ".", "./", "/"))
            assertFalse("${v.tag} \"${v.name}\": «..» nel path", p.split('/').any { it == ".." || it == "." })
            assertTrue("${v.tag} \"${v.name}\": il path deve finire con «/» («$p»)", p.endsWith("/"))
            assertFalse("${v.tag} \"${v.name}\": root-path vietato", v.tag == "root-path")
            assertFalse("${v.tag} \"${v.name}\": external-path = memoria condivisa intera", v.tag == "external-path")
        }
        assertEquals("nomi doppi", voci.size, voci.map { it.name }.toSet().size)
    }

    @Test
    fun `le voci sono esattamente le cartelle degli scrittori`() {
        val dichiarate = voci().map { chiave(it.tag, it.path) }.toSortedSet()
        val attese = scrittori().keys.toSortedSet()
        assertEquals(
            "file_paths.xml contro gli scrittori: mancanti=${attese - dichiarate}, in piu'=${dichiarate - attese}",
            attese, dichiarate,
        )
    }

    @Test
    fun `l esportazione della sessione non scrive nella radice della cache`() {
        val testo = leggi(ESPORTA)
        assertFalse(
            "$ESPORTA scrive ancora `path: artifact.fileName` (radice della cache)",
            Regex("""path:\s*artifact\.fileName""").containsMatchIn(testo),
        )
    }

    @Test
    fun `la fotocamera scatta davvero in getExternalFilesDir Pictures`() {
        val camera = File(radice, "node_modules/@capacitor/camera/android/src/main/java/com/capacitorjs/plugins/camera/CameraUtils.java")
        val chooser = File(radice, "node_modules/@capacitor/android/capacitor/src/main/java/com/getcapacitor/BridgeWebChromeClient.java")
        assumeTrue("node_modules assenti: controllo saltato", camera.isFile && chooser.isFile)
        for (f in listOf(camera, chooser)) {
            assertTrue(
                "${f.name}: la foto non va piu' in getExternalFilesDir(Pictures), riallineare file_paths.xml",
                f.readText().contains("getExternalFilesDir(Environment.DIRECTORY_PICTURES)"),
            )
        }
    }

    /** Same matching FileProvider does: a file is grantable if it is under a declared root. */
    private fun coperto(area: String, relativo: String): Boolean =
        voci().filter { it.tag == area }.any { v ->
            val r = v.path.trim().trimEnd('/')
            r.isEmpty() || r == "." || relativo == r || relativo.startsWith("$r/")
        }

    @Test
    fun `i file condivisi sono coperti e il resto della cache no`() {
        assertTrue(coperto("cache-path", "talos-open/0f3c/referto.pdf"))
        assertTrue(coperto("cache-path", "talos-condivisi/nota.md"))
        assertTrue(coperto("cache-path", "remoto-file/abc.bin"))
        assertTrue(coperto("cache-path", "talos-sessione/0f3c/talos-sessione-1.md"))
        assertTrue(coperto("files-path", "talos-vault/files/x.pdf"))
        assertTrue(coperto("external-files-path", "Pictures/JPEG_1_.jpg"))

        assertFalse("radice della cache esposta", coperto("cache-path", "sessione-in-chiaro.md"))
        assertFalse("talos-export e' interno (SAF), non va esposto", coperto("cache-path", "talos-export/b.bin"))
        assertFalse("miniature esposte", coperto("cache-path", "talos-thumbnails/a.png"))
        assertFalse("radice di filesDir esposta", coperto("files-path", "ponte-adb/.android/adbkey"))
        assertFalse("memoria condivisa esposta", coperto("external-path", "DCIM/foto.jpg"))
    }
}
