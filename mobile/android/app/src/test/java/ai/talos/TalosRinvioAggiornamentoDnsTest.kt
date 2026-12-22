package ai.talos

import ai.talos.aggiornamenti.TalosRinvioRifiutato
import java.io.File
import java.net.InetAddress
import java.net.InetSocketAddress
import java.net.ServerSocket
import java.net.Socket
import java.net.SocketAddress
import java.net.UnknownHostException
import java.util.ArrayDeque
import java.util.Collections
import javax.net.SocketFactory
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Assert.fail
import org.junit.Test

/**
 * ⛔ 0.1.56 (11/12/2026): the app update's redirect walk connects to the address that was checked.
 *
 * `TalosRinvioAggiornamento` asked GitHub with HEAD through `HttpURLConnection`, which resolved the name on its own, with no
 * check at all: a name that answers public once and private the next time (DNS rebinding) aimed the HEAD at a machine on the
 * phone's own network. The model download closed the same gap with `TalosTransferDns` (commit ec70bb99a); the walk now goes
 * through that same guarded client, with no second rule set.
 *
 * No network: names are answered by a fake resolver, and the fake socket factory records the address OkHttp dials and carries
 * the bytes to a tiny HTTP server on this machine, so the real OkHttp path (resolver, connector, HTTP/1.1) runs end to end.
 */
class TalosRinvioAggiornamentoDnsTest {

    /** Answers each name from a queue: the next lookup may get a different answer, as a rebinding server does. */
    private class DnsCheCambia {
        val risposte = HashMap<String, ArrayDeque<Array<String>>>()
        val chiesti = Collections.synchronizedList(mutableListOf<String>())

        fun poi(host: String, vararg indirizzi: String) = apply {
            risposte.getOrPut(host) { ArrayDeque() }.add(arrayOf(*indirizzi))
        }

        val risolvi: (String) -> Array<InetAddress> = { host ->
            chiesti += host
            val coda = risposte[host] ?: throw UnknownHostException(host)
            val trovati = if (coda.size > 1) coda.poll() else coda.peek() ?: throw UnknownHostException(host)
            trovati.map { InetAddress.getByName(it) }.toTypedArray()
        }
    }

    /** An HTTP/1.1 server on the loopback that answers every request with [risposta] and closes the connection. */
    private class ServerFinto(private val risposta: String) {
        private val presa = ServerSocket(0, 50, InetAddress.getLoopbackAddress())
        val richieste = Collections.synchronizedList(mutableListOf<String>())
        val porta: Int get() = presa.localPort

        private val filo = Thread {
            while (!presa.isClosed) {
                val cliente = try { presa.accept() } catch (chiuso: Exception) { break }
                cliente.use {
                    val testa = StringBuilder()
                    val ingresso = it.getInputStream()
                    while (!testa.endsWith("\r\n\r\n")) {
                        val b = ingresso.read()
                        if (b < 0) break
                        testa.append(b.toChar())
                    }
                    richieste += testa.toString()
                    it.getOutputStream().write(risposta.toByteArray(Charsets.ISO_8859_1))
                    it.getOutputStream().flush()
                }
            }
        }.apply { isDaemon = true; start() }

        fun chiudi() = presa.close()
    }

    /** The phone's socket factory, faked: records the address the connector dials, then carries the bytes to [porta]. */
    private class PreseFinte(private val porta: Int) : SocketFactory() {
        val composti = Collections.synchronizedList(mutableListOf<InetSocketAddress>())

        override fun createSocket(): Socket = object : Socket() {
            override fun connect(endpoint: SocketAddress, timeout: Int) {
                composti += endpoint as InetSocketAddress
                super.connect(InetSocketAddress(InetAddress.getLoopbackAddress(), porta), timeout)
            }
        }

        override fun createSocket(host: String?, port: Int): Socket = throw UnsupportedOperationException()
        override fun createSocket(host: String?, port: Int, localHost: InetAddress?, localPort: Int): Socket =
            throw UnsupportedOperationException()
        override fun createSocket(host: InetAddress?, port: Int): Socket = throw UnsupportedOperationException()
        override fun createSocket(address: InetAddress?, port: Int, localAddress: InetAddress?, localPort: Int): Socket =
            throw UnsupportedOperationException()
    }

    private val firmato = "https://release-assets.example.com/github-production-release-asset/1/abc" +
        "?sp=r&se=2026-10-26T11%3A27%3A46Z&sig=x"
    private val server = ServerFinto(
        "HTTP/1.1 302 Found\r\nLocation: $firmato\r\nDate: Mon, 26 Oct 2026 10:27:46 GMT\r\n" +
            "Content-Length: 0\r\nConnection: close\r\n\r\n",
    )
    private val prese = PreseFinte(server.porta)
    // `.invalid` never resolves on a real resolver (RFC 6761): only the fake below can answer it.
    private val origine = "http://updates.talos.invalid/releases/download/mobile-v0.1.56/TALOS-0.1.56.apk"
    private val adesso = { 1_000_000L }

    @After
    fun chiudi() = server.chiudi()

    private fun rifiutato(codice: String, blocco: () -> Unit) {
        try {
            blocco()
            fail("doveva rifiutare con $codice")
        } catch (rifiuto: TalosRinvioRifiutato) {
            assertEquals(codice, rifiuto.motivo)
        }
    }

    @Test
    fun `UPD-DNS-01 la risoluzione dopo la firma scaduta che risponde privato e' rifiutata, e non si compone nulla`() {
        // First walk: public answer, the HEAD reaches the server and the signed address comes back.
        // Second walk (the signature expired, the runner resolves again): the same name now answers the home network.
        val dns = DnsCheCambia().poi("updates.talos.invalid", "18.239.83.12").poi("updates.talos.invalid", "192.168.1.1")

        val primo = TalosScaricamentoAggiornamento.rinvio(origine, dns.risolvi, prese, adesso)
        assertEquals(firmato, primo.url)
        assertEquals(1_000_000L + 3_600_000L, primo.deadlineMs)

        rifiutato("TALOS_WEB_URL_BLOCKED:address") {
            TalosScaricamentoAggiornamento.rinvio(origine, dns.risolvi, prese, adesso)
        }
        assertEquals("solo l'indirizzo controllato e' stato composto",
            listOf(InetSocketAddress(InetAddress.getByName("18.239.83.12"), 80)), prese.composti.toList())
        assertEquals(1, server.richieste.size)
        assertTrue(server.richieste.single(), server.richieste.single().startsWith("HEAD /releases/download/"))
        assertTrue(server.richieste.single().contains("Accept-Encoding: identity"))
        assertEquals(listOf("updates.talos.invalid", "updates.talos.invalid"), dns.chiesti.toList())
    }

    @Test
    fun `UPD-DNS-02 un nome che risponde privato, anche in parte, non viene mai composto`() {
        for (risposta in listOf(arrayOf("10.0.0.1"), arrayOf("18.239.83.12", "192.168.1.1"), arrayOf("169.254.169.254"))) {
            val dns = DnsCheCambia().poi("updates.talos.invalid", *risposta)
            rifiutato("TALOS_WEB_URL_BLOCKED:address") {
                TalosScaricamentoAggiornamento.rinvio(origine, dns.risolvi, prese, adesso)
            }
        }
        assertTrue(prese.composti.isEmpty())
        assertTrue(server.richieste.isEmpty())
    }

    @Test
    fun `UPD-DNS-03 un nome che non si risolve resta un guasto di rete, non un rifiuto`() {
        try {
            TalosScaricamentoAggiornamento.rinvio(origine, DnsCheCambia().risolvi, prese, adesso)
            fail("doveva lanciare")
        } catch (rifiuto: TalosRinvioRifiutato) {
            fail("un nome che non si risolve non è un rifiuto: ${rifiuto.motivo}")
        } catch (atteso: UnknownHostException) {
            // network fault: the runner waits and retries
        }
        assertTrue(prese.composti.isEmpty())
    }

    /**
     * ⛔ The side-by-side copy's test source (`http://127.0.0.1:<port>` through `adb reverse`) is a loopback literal: since
     * ec70bb99a the runner refuses it at connect, and now the walk does too, before any socket. Kept visible here on purpose.
     */
    @Test
    fun `UPD-DNS-04 la fonte di prova su 127_0_0_1 e' rifiutata alla connessione, senza chiedere al resolver`() {
        val dns = DnsCheCambia()
        rifiutato("TALOS_WEB_URL_BLOCKED:address") {
            TalosScaricamentoAggiornamento.rinvio("http://127.0.0.1:4391/download/v0.1.90/TALOS-0.1.90.apk", dns.risolvi, prese, adesso)
        }
        assertTrue(dns.chiesti.isEmpty())
        assertTrue(prese.composti.isEmpty())
    }

    /** The hook: the update's walk is built on the guarded client and never opens a connection that resolves on its own. */
    @Test
    fun `UPD-DNS-05 il passo dell'aggiornamento passa dal client protetto`() {
        val scaricamento = File("src/main/java/ai/talos/TalosScaricamentoAggiornamento.kt").readText()
        val rinvio = File("src/main/java/ai/talos/aggiornamenti/TalosRinvioAggiornamento.kt").readText()
        for ((percorso, sorgente) in listOf("TalosScaricamentoAggiornamento.kt" to scaricamento, "TalosRinvioAggiornamento.kt" to rinvio)) {
            assertFalse("$percorso non deve aprire una connessione che risolve da sola", sorgente.contains("openConnection("))
            assertFalse("$percorso non deve usare HttpURLConnection", sorgente.contains("HttpURLConnection"))
        }
        assertTrue(scaricamento.contains("TalosTransferDns("))
        assertTrue(scaricamento.contains("TalosTransferDns.client("))
        assertTrue(scaricamento.contains("refusal()"))
    }
}
