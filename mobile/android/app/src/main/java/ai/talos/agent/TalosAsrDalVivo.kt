package ai.talos.agent

import ai.talos.TalosModelSeal
import android.content.Context
import com.k2fsa.sherpa.onnx.FeatureConfig
import com.k2fsa.sherpa.onnx.OnlineModelConfig
import com.k2fsa.sherpa.onnx.OnlineRecognizerConfig
import com.k2fsa.sherpa.onnx.OnlineTransducerModelConfig
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.Response
import org.apache.commons.compress.archivers.tar.TarArchiveInputStream
import org.apache.commons.compress.compressors.bzip2.BZip2CompressorInputStream
import java.io.BufferedInputStream
import java.io.File
import java.io.FileOutputStream
import java.io.FilterInputStream
import java.io.IOException
import java.io.InputStream
import java.nio.file.Files
import java.nio.file.StandardCopyOption
import java.security.MessageDigest
import java.util.concurrent.TimeUnit

/**
 * Live text (feature 029, owner 18/12/2026): Nemotron 3.5 ASR streaming 0.6B, 560 ms, int8, on the sherpa-onnx
 * OnlineRecognizer. Parakeet stays the default; this model is downloaded only when the user turns the switch on.
 *
 * The source, sizes and sha256 are fixed HERE as well as in `mobile/src/lib/voice/modelloNemotron.ts`: the page passes
 * them, and the native side refuses anything that differs (a page cannot point the app at another archive).
 * `tests/unit/voice/dalVivoNativo.test.ts` reads this file and checks the two copies agree.
 *
 * Like Handy (`managers/model/download.rs:139-153`): the archive is hashed in chunks and deleted on a mismatch; like Handy
 * (`managers/model.rs:1291-1302`) the extraction folder never survives a failure; the partial archive survives only a
 * network failure, to be resumed (see `scarica`).
 */
internal object TalosAsrDalVivo {
    const val INDIRIZZO =
        "https://github.com/k2-fsa/sherpa-onnx/releases/download/asr-models/sherpa-onnx-nemotron-3.5-asr-streaming-0.6b-560ms-int8-2026-06-11.tar.bz2"
    const val BYTE_ARCHIVIO = 475_271_763L
    const val SHA256_ARCHIVIO = "c6bf5e0df765f9d5b43bc9e0536d4b4b3e7d40bdf5ecf13e45f134c51c05ae3a"

    data class FileAtteso(val nome: String, val byte: Long, val sha256: String)

    val FILE = listOf(
        FileAtteso("encoder.int8.onnx", 657_601_403L, "012e9321373af99021415e0b0eb3ec827b4be3153be6f30d9b448fe65e896e68"),
        FileAtteso("decoder.int8.onnx", 14_978_075L, "19f9c98fc6d0a2c33a65a43b36fdb2e914c26c0aa9764be3aebc502a1e982fb0"),
        FileAtteso("joiner.int8.onnx", 9_504_438L, "4101c7c679a0bc30483794b27a059e34e79232aa2068d78d51231a22c8b0d7ce"),
        FileAtteso("tokens.txt", 131_440L, "729cc103155bafa785f9cd45746cd41cabe97eab7182fc04d594129587958f8a"),
    )

    /** The model only understands Italian when it is told so: the language is FORCED on every stream, never detected. */
    const val LINGUA = "it"

    /** Nemotron 3.5 streaming wants 128 mel bins (sherpa-onnx `FeatureConfig` defaults to 80). */
    const val DIMENSIONE_FEATURE = 128

    /** Half a second of silence after the stop: the 560 ms chunk needs it to give out the last words. */
    const val CODA_DI_SILENZIO = 8_000

    const val CARTELLA = "asr/nemotron"
    const val CODICE_IMPRONTA = "TALOS_ASR_DAL_VIVO_IMPRONTA"
    const val CODICE_FONTE = "TALOS_ASR_DAL_VIVO_FONTE"
    const val CODICE_SPAZIO = "TALOS_ASR_DAL_VIVO_SPAZIO"
    const val CODICE_ASSENTE = "TALOS_ASR_DAL_VIVO_ASSENTE"

    /** The folder every entry of the archive sits in: the four files are matched on the WHOLE entry name, never a basename. */
    const val CARTELLA_ARCHIVIO = "sherpa-onnx-nemotron-3.5-asr-streaming-0.6b-560ms-int8-2026-06-11"

    /**
     * Cap on what the decompressor may give out, skipped entries included: the four files (682,215,356 bytes) plus 128 MiB
     * for tar headers, test clips and README. An inflated archive stops here instead of filling the phone.
     */
    const val TETTO_ESTRATTO = 816_433_084L

    /**
     * GitHub answers a release download with a redirect to its asset host: the hops are followed by hand, https only, and only
     * towards these fixed hosts (`github.com` → `release-assets.githubusercontent.com`, formerly `objects.githubusercontent.com`).
     */
    val HOST_AMMESSI = setOf("github.com", "release-assets.githubusercontent.com", "objects.githubusercontent.com")
    const val PASSI_MASSIMI = 5

    /** Room for the archive and the extracted files at the same time, plus a margin. */
    val SPAZIO_NECESSARIO: Long get() = BYTE_ARCHIVIO + FILE.sumOf { it.byte } + 200L * 1024 * 1024

    class Rifiuto(val codice: String, messaggio: String = codice) : IOException(messaggio)

    fun cartella(context: Context): File = File(context.filesDir, CARTELLA)

    /** The page may only ask for exactly the archive and the files fixed here. */
    fun stessaFonte(indirizzo: String?, byte: Long?, sha256: String?, file: List<FileAtteso>): Boolean =
        indirizzo == INDIRIZZO && byte == BYTE_ARCHIVIO && sha256 == SHA256_ARCHIVIO && file == FILE

    fun primoFileMancante(cartella: File): String? =
        FILE.firstOrNull { f -> File(cartella, f.nome).let { !it.isFile || it.length() != f.byte } }?.nome

    fun configurazione(cartella: File, fili: Int): OnlineRecognizerConfig =
        OnlineRecognizerConfig(
            featConfig = FeatureConfig(sampleRate = TalosAsrLocalePlugin.CAMPIONAMENTO, featureDim = DIMENSIONE_FEATURE),
            modelConfig = OnlineModelConfig(
                transducer = OnlineTransducerModelConfig(
                    encoder = File(cartella, "encoder.int8.onnx").absolutePath,
                    decoder = File(cartella, "decoder.int8.onnx").absolutePath,
                    joiner = File(cartella, "joiner.int8.onnx").absolutePath,
                ),
                tokens = File(cartella, "tokens.txt").absolutePath,
                numThreads = fili.coerceIn(1, 8),
                provider = "cpu",
            ),
            // The page decides the end of the turn from the level (like Parakeet): no endpoint inside the recognizer.
            enableEndpoint = false,
            decodingMethod = "greedy_search",
        )

    /**
     * Downloads, checks, extracts and seals. `avanzamento(fase, fatti, totali)`: «scarico» with bytes, then «estrazione»
     * and «verifica». The extraction folder never survives; the partial archive survives ONLY a network failure, so the next
     * try resumes it (every byte is hashed again at the end), and is deleted on any refusal. The previous model is untouched.
     */
    fun installa(context: Context, cliente: OkHttpClient, avanzamento: (String, Long, Long) -> Unit): Map<String, Long> {
        val radice = File(context.filesDir, "asr").apply { mkdirs() }
        val parziale = File(radice, "nemotron.tar.bz2.partial")
        val estrazione = File(radice, "nemotron.extracting")
        if (parziale.length() > BYTE_ARCHIVIO) parziale.delete()
        val gia = if (parziale.isFile) parziale.length() else 0L
        // Before a single byte: room for what is still to download plus the extracted files, net of what is already here.
        if (radice.usableSpace < SPAZIO_NECESSARIO - gia) throw Rifiuto(CODICE_SPAZIO, "$CODICE_SPAZIO:${SPAZIO_NECESSARIO - gia}")
        try {
            scarica(cliente, parziale, avanzamento)
            avanzamento("estrazione", 0, 0)
            estrai(parziale, estrazione)
            parziale.delete()
            avanzamento("verifica", 0, 0)
            // every file was hashed while it was written (`estrai`); here only that all four are in place
            for (f in FILE) {
                val fatto = File(estrazione, f.nome)
                if (!fatto.isFile || fatto.length() != f.byte) throw Rifiuto(CODICE_IMPRONTA, "$CODICE_IMPRONTA:${f.nome}")
            }
            val finale = cartella(context)
            cancellaCartella(finale)
            finale.parentFile?.mkdirs()
            if (!estrazione.renameTo(finale)) throw IOException("rename")
            // The seal is valid only if it is born in a second AFTER the last change of the file (`TalosModelSeal`).
            val ultimo = FILE.maxOf { File(finale, it.nome).lastModified() }
            val manca = ultimo / 1000L * 1000L + 1100L - System.currentTimeMillis()
            if (manca > 0) Thread.sleep(manca)
            for (f in FILE) TalosModelSeal.seal(context, File(finale, f.nome), f.sha256, "nemotron-archive")
            return FILE.associate { it.nome to File(finale, it.nome).length() }
        } catch (rifiuto: Rifiuto) {
            parziale.delete()
            throw rifiuto
        } finally {
            cancellaCartella(estrazione)
        }
    }

    /**
     * Resumes like Handy (`managers/model/download.rs:234-236`): `Range` from what is on disk; a 206 counts only if its
     * Content-Range starts exactly there and ends at the archive's size, a 200 means the server ignored the Range and the
     * file starts again from zero. Whatever the path, the sha256 at the end covers every byte of the file.
     */
    private fun scarica(cliente: OkHttpClient, destinazione: File, avanzamento: (String, Long, Long) -> Unit) {
        val conto = MessageDigest.getInstance("SHA-256")
        var gia = if (destinazione.isFile) destinazione.length() else 0L
        if (gia > 0) aggiungiAlConto(destinazione, conto)
        var fatti = gia
        var ultimoAvviso = gia
        avanzamento("scarico", fatti, BYTE_ARCHIVIO)
        if (gia < BYTE_ARCHIVIO) {
            val richiesta = Request.Builder().url(INDIRIZZO).apply { if (gia > 0) header("Range", "bytes=$gia-") }.build()
            apri(cliente, richiesta).use { risposta ->
                val ripresa = gia > 0 && risposta.code == 206 &&
                    risposta.header("Content-Range") == "bytes $gia-${BYTE_ARCHIVIO - 1}/$BYTE_ARCHIVIO"
                if (!ripresa) {
                    if (risposta.code == 200) {
                        gia = 0L
                        fatti = 0L
                        ultimoAvviso = 0L
                        conto.reset()
                    } else {
                        // a 206 that does not start exactly at our offset: the partial is not trusted any more
                        if (risposta.code == 206) destinazione.delete()
                        throw IOException("HTTP ${risposta.code}")
                    }
                }
                risposta.body.byteStream().use { ingresso ->
                    FileOutputStream(destinazione, gia > 0).use { uscita ->
                        val tampone = ByteArray(1 shl 16)
                        while (true) {
                            val letti = ingresso.read(tampone)
                            if (letti < 0) break
                            fatti += letti
                            // never more than the declared size: a longer body is not our archive
                            if (fatti > BYTE_ARCHIVIO) throw Rifiuto(CODICE_IMPRONTA, "$CODICE_IMPRONTA:size")
                            conto.update(tampone, 0, letti)
                            uscita.write(tampone, 0, letti)
                            if (fatti - ultimoAvviso >= BYTE_ARCHIVIO / 100) {
                                ultimoAvviso = fatti
                                avanzamento("scarico", fatti, BYTE_ARCHIVIO)
                            }
                        }
                    }
                }
            }
        }
        avanzamento("scarico", fatti, BYTE_ARCHIVIO)
        if (fatti != BYTE_ARCHIVIO || esadecimale(conto.digest()) != SHA256_ARCHIVIO) {
            destinazione.delete()
            throw Rifiuto(CODICE_IMPRONTA, "$CODICE_IMPRONTA:archive")
        }
    }

    /**
     * Follows at most PASSI_MASSIMI hops by hand (OkHttp's own following is off in `cliente()`): every hop, the first one
     * included, must be https and go to a host fixed in HOST_AMMESSI, otherwise nothing is downloaded.
     */
    private fun apri(cliente: OkHttpClient, prima: Request): Response {
        var richiesta = prima
        repeat(PASSI_MASSIMI) {
            val indirizzo = richiesta.url
            if (!indirizzo.isHttps || indirizzo.host !in HOST_AMMESSI) throw Rifiuto(CODICE_FONTE, "$CODICE_FONTE:${indirizzo.host}")
            val risposta = cliente.newCall(richiesta).execute()
            if (!risposta.isRedirect) return risposta
            val dove = risposta.header("Location")
            risposta.close()
            val prossimo = dove?.let { indirizzo.resolve(it) } ?: throw IOException("redirect")
            richiesta = richiesta.newBuilder().url(prossimo).build()
        }
        throw IOException("redirects")
    }

    private fun aggiungiAlConto(file: File, conto: MessageDigest) {
        file.inputStream().use { ingresso ->
            val tampone = ByteArray(1 shl 16)
            while (true) {
                val letti = ingresso.read(tampone)
                if (letti < 0) break
                conto.update(tampone, 0, letti)
            }
        }
    }

    private fun esadecimale(byte: ByteArray): String = byte.joinToString("") { "%02x".format(it) }

    /**
     * Only the four files come out, matched on the whole entry name «CARTELLA_ARCHIVIO/<file>»; every other plain entry
     * (test clips, README) is skipped. Like Hermes (`hermes_cli/archive_safe.py:35-48`, `:165-168`) a dangerous name, a link
     * or a device stops the WHOLE archive, skipped entries included. Each file goes to «<name>.part» while it is hashed,
     * then is moved atomically to its name: a half-written file never carries the final name.
     */
    private fun estrai(archivio: File, cartella: File) {
        cancellaCartella(cartella)
        cartella.mkdirs()
        val attesi = FILE.associateBy { "$CARTELLA_ARCHIVIO/${it.nome}" }
        val scritti = HashSet<String>()
        TarArchiveInputStream(IngressoLimitato(BZip2CompressorInputStream(BufferedInputStream(archivio.inputStream(), 1 shl 16)), TETTO_ESTRATTO)).use { tar ->
            while (true) {
                val voce = tar.nextEntry ?: break
                if (!nomeSicuro(voce.name)) throw Rifiuto(CODICE_IMPRONTA, "$CODICE_IMPRONTA:name")
                if (voce.isSymbolicLink || voce.isLink) throw Rifiuto(CODICE_IMPRONTA, "$CODICE_IMPRONTA:link")
                if (voce.isCharacterDevice || voce.isBlockDevice || voce.isFIFO || voce.isSparse) throw Rifiuto(CODICE_IMPRONTA, "$CODICE_IMPRONTA:type")
                if (!voce.isFile && !voce.isDirectory) throw Rifiuto(CODICE_IMPRONTA, "$CODICE_IMPRONTA:type")
                val atteso = attesi[voce.name] ?: continue
                if (!voce.isFile) throw Rifiuto(CODICE_IMPRONTA, "$CODICE_IMPRONTA:type")
                if (!scritti.add(atteso.nome)) throw Rifiuto(CODICE_IMPRONTA, "$CODICE_IMPRONTA:duplicate")
                if (voce.size != atteso.byte) throw Rifiuto(CODICE_IMPRONTA, "$CODICE_IMPRONTA:${atteso.nome}")
                val temporaneo = File(cartella, "${atteso.nome}.part")
                val conto = MessageDigest.getInstance("SHA-256")
                var scrittiQui = 0L
                FileOutputStream(temporaneo).use { uscita ->
                    val tampone = ByteArray(1 shl 16)
                    while (true) {
                        val letti = tar.read(tampone)
                        if (letti < 0) break
                        scrittiQui += letti
                        if (scrittiQui > atteso.byte) throw Rifiuto(CODICE_IMPRONTA, "$CODICE_IMPRONTA:${atteso.nome}")
                        conto.update(tampone, 0, letti)
                        uscita.write(tampone, 0, letti)
                    }
                    uscita.fd.sync()
                }
                if (scrittiQui != atteso.byte || esadecimale(conto.digest()) != atteso.sha256) throw Rifiuto(CODICE_IMPRONTA, "$CODICE_IMPRONTA:${atteso.nome}")
                Files.move(temporaneo.toPath(), File(cartella, atteso.nome).toPath(), StandardCopyOption.ATOMIC_MOVE)
            }
        }
        if (scritti.size != FILE.size) throw Rifiuto(CODICE_IMPRONTA, "$CODICE_IMPRONTA:missing")
    }

    /** Like Hermes `normalize_archive_parts`: no empty name, no absolute path, no backslash, no drive letter, no «..» segment. */
    private fun nomeSicuro(nome: String): Boolean =
        !nome.isEmpty() && !nome.startsWith('/') && !nome.contains('\\') && !Regex("^[A-Za-z]:").containsMatchIn(nome) &&
            nome.split('/').none { it == ".." }

    /** Counts every byte the decompressor gives out, skipped entries included, and stops past the cap. */
    private class IngressoLimitato(ingresso: InputStream, private val tetto: Long) : FilterInputStream(ingresso) {
        private var letti = 0L

        override fun read(): Int = super.read().also { if (it >= 0) conta(1L) }

        override fun read(b: ByteArray, off: Int, len: Int): Int = super.read(b, off, len).also { if (it > 0) conta(it.toLong()) }

        override fun skip(n: Long): Long = super.skip(n).also { if (it > 0) conta(it) }

        override fun markSupported(): Boolean = false

        private fun conta(quanti: Long) {
            letti += quanti
            if (letti > tetto) throw Rifiuto(CODICE_IMPRONTA, "$CODICE_IMPRONTA:inflated")
        }
    }

    /** Removes the model files and the folder; returns how many model files went away. */
    fun rimuovi(context: Context): Int {
        val qui = cartella(context)
        var tolti = 0
        for (f in FILE) if (File(qui, f.nome).let { it.isFile && it.delete() }) tolti += 1
        cancellaCartella(qui)
        return tolti
    }

    /** Plain files only, one level: the folders here are ours and hold no links. */
    private fun cancellaCartella(cartella: File) {
        cartella.listFiles()?.forEach { if (it.isFile) it.delete() }
        cartella.delete()
    }

    fun cliente(): OkHttpClient = OkHttpClient.Builder()
        .connectTimeout(30, TimeUnit.SECONDS)
        .readTimeout(60, TimeUnit.SECONDS)
        .followRedirects(false)
        .followSslRedirects(false)
        .build()
}
