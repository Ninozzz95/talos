package ai.talos.agent

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * ⛔⛔ Riga 18 (ASS-151 e ASS-163, decisione 133 dell'owner): il testo di un campo segreto non si legge mai.
 *
 * Il tipo segreto si riconosce da classe E variante insieme (`TYPE_NUMBER_VARIATION_PASSWORD` = `TYPE_TEXT_VARIATION_URI` = 0x10), e
 * il nome di un campo segreto è suggerimento o descrizione, mai il testo. I valori sono quelli di `android.text.InputType`
 * (developer.android.com, InputType): 0x1 testo, 0x2 numero; 0x80 password, 0x90 password visibile, 0xe0 password web; 0x10 password
 * numerica o URI.
 */
class TalosCampoSegretoTest {
    @Test
    fun `SEG-01 le quattro varianti password sono segrete`() {
        assertTrue(talosTipoSegreto(0x81)) // textPassword
        assertTrue(talosTipoSegreto(0x91)) // textVisiblePassword: isPassword() NON la segna
        assertTrue(talosTipoSegreto(0xe1)) // textWebPassword
        assertTrue(talosTipoSegreto(0x12)) // numberPassword
        assertTrue(talosTipoSegreto(0x4081)) // con un flag accanto (TYPE_TEXT_FLAG_CAP_SENTENCES 0x4000): i flag stanno fuori dalle due maschere
    }

    @Test
    fun `SEG-02 testo normale, indirizzo, URI e numero non sono segreti`() {
        assertFalse(talosTipoSegreto(0))
        assertFalse(talosTipoSegreto(0x1)) // testo
        assertFalse(talosTipoSegreto(0x21)) // email
        assertFalse(talosTipoSegreto(0x11)) // URI: stesso valore di variante della password numerica, ma classe testo
        assertFalse(talosTipoSegreto(0x2)) // numero
        assertFalse(talosTipoSegreto(0x3)) // telefono
        assertFalse(talosTipoSegreto(0x90)) // variante password senza classe: non è un campo di testo
    }

    @Test
    fun `SEG-03 il nome di un campo segreto è il suggerimento o la descrizione, mai il testo`() {
        assertEquals("Password", talosEtichettaDelCampoSegreto("  Password ", "Campo accesso"))
        assertEquals("Campo accesso", talosEtichettaDelCampoSegreto(null, "Campo accesso"))
        assertEquals("Campo accesso", talosEtichettaDelCampoSegreto("   ", " Campo accesso "))
        assertEquals("", talosEtichettaDelCampoSegreto(null, null))
    }
}
