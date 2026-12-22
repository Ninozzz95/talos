package ai.talos.aggiornamenti

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

/**
 * ⛔ D-UPD-1 (26/10/2026): uno scaricamento abbandonato PER SEMPRE tornava «riprova» a JobScheduler, all'infinito e senza una
 * parola sullo schermo. I motivi definitivi diventano la fase FALLITA con `scaricamento:<motivo>` (il cassetto lo dice come
 * scaricamento); quelli passeggeri restano un nuovo tentativo.
 */
class TalosMotivoScaricamentoTest {

    @Test
    fun `UPD-MOT-01 la release tolta, i 403 che non passano e i rinvii rifiutati sono definitivi`() {
        assertEquals("scaricamento:gone", TalosMotivoScaricamento.definitivo("gone"))
        assertEquals("scaricamento:forbidden", TalosMotivoScaricamento.definitivo("forbidden"))
        assertEquals("scaricamento:rinvio-senza-indirizzo", TalosMotivoScaricamento.definitivo("rinvio-senza-indirizzo"))
        assertEquals("scaricamento:rinvio-non-sicuro", TalosMotivoScaricamento.definitivo("rinvio-non-sicuro"))
        assertEquals("scaricamento:troppi-rinvii", TalosMotivoScaricamento.definitivo("troppi-rinvii"))
    }

    /**
     * ⛔ 0.1.56: an address refused at connect (`TalosTransferDns`, DNS rebinding or a private answer) ends the runner with its
     * `TALOS_WEB_URL_BLOCKED:*` code, and the walk throws it as a refused redirect. It is final: asking the same resolver again is
     * no cure. A name that does not resolve (`TALOS_WEB_ADDRESS_NOT_FOUND`) is a network fault and stays retryable.
     */
    @Test
    fun `UPD-MOT-03 un indirizzo rifiutato alla connessione e' definitivo, col suo codice`() {
        assertEquals("scaricamento:TALOS_WEB_URL_BLOCKED:address", TalosMotivoScaricamento.definitivo("TALOS_WEB_URL_BLOCKED:address"))
        assertEquals("scaricamento:TALOS_WEB_URL_BLOCKED:hostname", TalosMotivoScaricamento.definitivo("TALOS_WEB_URL_BLOCKED:hostname"))
        assertNull(TalosMotivoScaricamento.definitivo("TALOS_WEB"))
        assertNull(TalosMotivoScaricamento.definitivo("TALOS_WEB_URL_BLOCKED:"))
        assertNull(TalosMotivoScaricamento.definitivo("TALOS_WEB_ADDRESS_NOT_FOUND"))
        assertNull(TalosMotivoScaricamento.definitivo("talos_web_url_blocked:address"))
    }

    @Test
    fun `UPD-MOT-02 rete, limiti, fermate e file cambiato si riprovano`() {
        for (passeggero in listOf("stopped", "io", "unreachable", "rate-limited", "file-changed", "qualcosa-di-nuovo")) {
            assertNull(passeggero, TalosMotivoScaricamento.definitivo(passeggero))
        }
        assertNull(TalosMotivoScaricamento.definitivo(null))
    }
}
