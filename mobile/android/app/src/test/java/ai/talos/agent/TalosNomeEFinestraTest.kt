package ai.talos.agent

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * ⛔⛔ Riga 18, cure del revisore avversario (09/12/2026).
 *
 * Punto 1: il nome di un campo per le protezioni è il suggerimento, l'etichetta collegata o la descrizione, mai il contenuto; il
 * contenuto si manda a parte, e mai per un campo segreto. Punto 2: i testi della finestra che contano per le protezioni (un prezzo)
 * e il segno che la finestra è un dialogo che galleggia sopra l'app. Punto 4: un cursore si imposta, non si scorre.
 */
class TalosNomeEFinestraTest {
    @Test
    fun `NOME-01 il nome del campo viene da suggerimento, etichetta collegata o descrizione, in quest ordine`() {
        assertEquals("Importo", talosNomeDelCampo(" Importo ", "Quanto", "Campo"))
        assertEquals("Quanto", talosNomeDelCampo(null, " Quanto ", "Campo"))
        assertEquals("Campo", talosNomeDelCampo("  ", null, "Campo"))
        assertEquals("", talosNomeDelCampo(null, null, null))
    }

    @Test
    fun `NOME-02 il contenuto c e solo se il campo non e segreto e non mostra il suggerimento`() {
        assertEquals("10", talosContenutoDelCampo(" 10 ", "Importo", mostraIlSuggerimento = false, segreto = false))
        assertEquals("", talosContenutoDelCampo("hunter2", "Password", mostraIlSuggerimento = false, segreto = true))
        assertEquals("", talosContenutoDelCampo("Importo", "Importo", mostraIlSuggerimento = true, segreto = false))
        // un sistema che dà il suggerimento come testo senza dirlo
        assertEquals("", talosContenutoDelCampo("Importo", "Importo", mostraIlSuggerimento = false, segreto = false))
        assertEquals("", talosContenutoDelCampo(null, null, mostraIlSuggerimento = false, segreto = false))
        assertEquals(200, talosContenutoDelCampo("x".repeat(500), null, mostraIlSuggerimento = false, segreto = false).length)
    }

    @Test
    fun `FIN-01 un prezzo e un simbolo di valuta accanto a una cifra, o una sigla dopo l importo`() {
        for (t in listOf("Totale 23,50 €", "€ 4,99 al mese", "$9.99/month", "4,99€", "Total: 12.00 EUR", "£3", "1.234,56 euro", "CHF 20")) {
            assertTrue(t, talosHaUnPrezzo(t))
        }
        for (t in listOf("Eliminare definitivamente 1 file?", "Volume 50%", "Versione 12.3", "Ore 10:30", "eurozona", "", "3 elementi")) {
            assertFalse(t, talosHaUnPrezzo(t))
        }
    }

    @Test
    fun `FIN-02 la finestra galleggia se e piu piccola dello schermo in larghezza E altezza e non tocca il bordo`() {
        // un dialogo al centro di uno schermo 1600x2560
        assertTrue(talosFinestraGalleggiante(160, 900, 1440, 1600, 1600, 2560))
        // ricontrollo del revisore (2c): il dialogo di Android in verticale è largo PROPRIO il 95% dello schermo
        assertTrue(talosFinestraGalleggiante(40, 900, 1560, 1600, 1600, 2560))
        // l'app a tutto schermo
        assertFalse(talosFinestraGalleggiante(0, 0, 1600, 2560, 1600, 2560))
        // metà destra dello schermo diviso: alta come lo schermo
        assertFalse(talosFinestraGalleggiante(800, 0, 1600, 2560, 1600, 2560))
        // metà destra sotto la barra di stato: staccata in alto, ma alta quasi come lo schermo
        assertFalse(talosFinestraGalleggiante(800, 80, 1599, 2560, 1600, 2560))
        // una finestra stretta e bassa ma incollata a destra
        assertFalse(talosFinestraGalleggiante(800, 900, 1600, 1600, 1600, 2560))
        // un pannello in fondo largo come lo schermo
        assertFalse(talosFinestraGalleggiante(0, 1800, 1600, 2560, 1600, 2560))
        // misure che non si leggono: non è un dialogo
        assertFalse(talosFinestraGalleggiante(0, 0, 0, 0, 0, 0))
    }

    @Test
    fun `FIN-03 i testi della finestra si tagliano e si contano`() {
        val testi = talosTestiDellaFinestra(listOf("  Totale 23,50 € ", "", "Totale 23,50 €", "y".repeat(400)) + List(30) { "$it €" })
        assertEquals("Totale 23,50 €", testi.first())
        assertEquals(160, testi[1].length)
        assertEquals(TALOS_MAX_TESTI_FINESTRA, testi.size)
    }
}
