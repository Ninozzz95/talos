package ai.talos.agent

import java.io.File
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * N15 (13/10/2026) — il flusso nativo scavalca il CORS portando un token: ciò che si prova qui è che sia chiuso per
 * difetto. La lettura del flusso vero si prova sul Pad, contro il servizio vero.
 */
class TalosFlussoHttpPluginTest {
    @Test
    fun soloHttpsVersoUnHostAmmessoScrittoPerIntero() {
        assertTrue(TalosFlussoHttpPlugin.ammesso("https://api.openai.com/v1/responses"))
        assertTrue(TalosFlussoHttpPlugin.ammesso("https://API.OPENAI.COM:443/v1/responses"))

        // niente testo in chiaro
        assertFalse(TalosFlussoHttpPlugin.ammesso("http://api.openai.com/v1/responses"))
        // nessun altro host, nemmeno uno che gli somiglia
        assertFalse(TalosFlussoHttpPlugin.ammesso("https://api.openai.com.evil.example/v1/responses"))
        assertFalse(TalosFlussoHttpPlugin.ammesso("https://evil.example/api.openai.com"))
        assertFalse(TalosFlussoHttpPlugin.ammesso("https://sub.api.openai.com/v1/responses"))
        assertFalse(TalosFlussoHttpPlugin.ammesso("https://chatgpt.com/backend-api/codex/responses"))
        // niente credenziali nell'indirizzo (il trucco «host@altro-host»), niente porte strane, niente rete di casa
        assertFalse(TalosFlussoHttpPlugin.ammesso("https://api.openai.com@evil.example/v1/responses"))
        assertFalse(TalosFlussoHttpPlugin.ammesso("https://api.openai.com:8443/v1/responses"))
        assertFalse(TalosFlussoHttpPlugin.ammesso("https://127.0.0.1/v1/responses"))
        assertFalse(TalosFlussoHttpPlugin.ammesso("non è un indirizzo"))
        assertFalse(TalosFlussoHttpPlugin.ammesso(""))
    }

    /** Prova di struttura sul sorgente: i redirect non si seguono, il plugin è registrato, e niente del traffico va nel registro. */
    @Test
    fun nienteRedirectNienteRegistroEPluginRegistrato() {
        fun leggi(vararg percorsi: String) = percorsi.map { File(it) }.first { it.isFile }.readText()
        val sorgente = leggi(
            "src/main/java/ai/talos/agent/TalosFlussoHttpPlugin.kt",
            "app/src/main/java/ai/talos/agent/TalosFlussoHttpPlugin.kt",
        )
        assertTrue(sorgente.contains(".followRedirects(false)"))
        assertTrue(sorgente.contains(".followSslRedirects(false)"))
        assertFalse(sorgente.contains("Log."))
        val apri = sorgente.substringAfter("fun apri(call: PluginCall)").substringBefore("@PluginMethod")
        assertTrue(apri.indexOf("if (!ammesso(url))") in 0 until apri.indexOf("newCall"))
        val attivita = leggi("src/main/java/ai/talos/MainActivity.java", "app/src/main/java/ai/talos/MainActivity.java")
        assertTrue(attivita.contains("registerPlugin(ai.talos.agent.TalosFlussoHttpPlugin.class);"))
    }

    /** 0156 (row 251): only the limit header names cross the bridge, lower case, sorted, no repeats, capped. */
    @Test
    fun soloINomiDelleIntestazioniDeiLimiti() {
        val nomi = listOf(
            "Content-Type", "X-RateLimit-Remaining-Requests", "x-ratelimit-limit-tokens", "x-codex-primary-used-percent",
            "Retry-After", "retry-after-ms", "RateLimit-Policy", "authorization", "set-cookie", "x-request-id", "openai-organization",
            "x-ratelimit-limit-tokens",
        )
        assertEquals(
            listOf("ratelimit-policy", "retry-after", "retry-after-ms", "x-codex-primary-used-percent", "x-ratelimit-limit-tokens",
                "x-ratelimit-remaining-requests"),
            TalosFlussoHttpPlugin.nomiDeiLimiti(nomi),
        )
        assertEquals(emptyList<String>(), TalosFlussoHttpPlugin.nomiDeiLimiti(listOf("content-type", "date")))
        assertEquals(TalosFlussoHttpPlugin.NOMI_MASSIMI, TalosFlussoHttpPlugin.nomiDeiLimiti((1..100).map { "x-codex-n$it" }).size)
        assertEquals(TalosFlussoHttpPlugin.NOME_MASSIMO, TalosFlussoHttpPlugin.nomiDeiLimiti(listOf("x-codex-" + "a".repeat(200))).single().length)
    }

    /** Structure: the names go out on EVERY reply, before the success check, and never a header value. */
    @Test
    fun nomiSuOgniRispostaMaiIValori() {
        val sorgente = listOf("src/main/java/ai/talos/agent/TalosFlussoHttpPlugin.kt", "app/src/main/java/ai/talos/agent/TalosFlussoHttpPlugin.kt")
            .map { File(it) }.first { it.isFile }.readText()
        val risposta = sorgente.substringAfter("override fun onResponse(")
        val nomi = risposta.indexOf("manda(\"talosFlussoIntestazioni\"")
        assertTrue(nomi in 0 until risposta.indexOf("if (!risposta.isSuccessful)"))
        assertTrue(risposta.contains("nomiDeiLimiti(risposta.headers.names())"))
        // the only header VALUE that reaches the page is still retry-after, on a refusal
        assertEquals(1, Regex("""risposta\.header\(""").findAll(risposta).count())
    }
}
