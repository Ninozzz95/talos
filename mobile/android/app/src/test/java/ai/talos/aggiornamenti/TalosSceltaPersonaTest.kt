package ai.talos.aggiornamenti

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * Owner 02/12/2026 (v3053, variante B): tre scelte per gli aggiornamenti automatici (Scarica e avvisa / Solo avvisa / Spento),
 * «Domani» rimanda di 24 ore, «Salta» vale per una versione sola e MAI per una di sicurezza. Il nativo decide quando scaricare da
 * solo e quando tacere la notifica con le stesse regole del cassetto (`appUpdates.ts`, `talosVersioneSaltata`).
 */
class TalosSceltaPersonaTest {

    @Test
    fun `SCELTA-01 scarica da solo solo con automatici E scarica-da-sola, oppure se lo chiede la persona`() {
        assertTrue(TalosSceltaPersona.scaricaSubito(dallaPersona = false, automatici = true, scaricaDaSola = true))
        assertFalse("Solo avvisa", TalosSceltaPersona.scaricaSubito(dallaPersona = false, automatici = true, scaricaDaSola = false))
        assertFalse("Spento", TalosSceltaPersona.scaricaSubito(dallaPersona = false, automatici = false, scaricaDaSola = true))
        assertTrue("«Scarica e installa»", TalosSceltaPersona.scaricaSubito(dallaPersona = true, automatici = false, scaricaDaSola = false))
    }

    @Test
    fun `SCELTA-02 la versione saltata tace, la successiva no, una di sicurezza mai`() {
        assertTrue(TalosSceltaPersona.tace("0.1.53", sicurezza = false, saltata = "0.1.53", rimandataFino = null, adesso = 0L))
        assertFalse(TalosSceltaPersona.tace("0.1.54", sicurezza = false, saltata = "0.1.53", rimandataFino = null, adesso = 0L))
        assertFalse(TalosSceltaPersona.tace("0.1.53", sicurezza = true, saltata = "0.1.53", rimandataFino = null, adesso = 0L))
        assertFalse(TalosSceltaPersona.tace(null, sicurezza = false, saltata = null, rimandataFino = null, adesso = 0L))
    }

    @Test
    fun `SCELTA-03 «Domani» tace fino all'ora detta, anche per la sicurezza, poi no`() {
        assertTrue(TalosSceltaPersona.tace("0.1.53", sicurezza = true, saltata = null, rimandataFino = 1_000L, adesso = 999L))
        assertFalse(TalosSceltaPersona.tace("0.1.53", sicurezza = true, saltata = null, rimandataFino = 1_000L, adesso = 1_000L))
    }

    @Test
    fun `SCELTA-04 sicurezza letta dalle note normalizzate, solo se e' proprio true`() {
        assertTrue(TalosSceltaPersona.sicurezza("""{"en":["A"],"it":["B"],"sicurezza":true}"""))
        assertFalse(TalosSceltaPersona.sicurezza("""{"en":["A"],"it":["B"],"sicurezza":"true"}"""))
        assertFalse(TalosSceltaPersona.sicurezza("""{"en":["A"],"it":["B"]}"""))
        assertFalse(TalosSceltaPersona.sicurezza(""))
    }

    @Test
    fun `SCELTA-05 un giorno sono 24 ore`() {
        assertEquals(24L * 60 * 60 * 1000, TalosSceltaPersona.UN_GIORNO_MS)
    }
}
