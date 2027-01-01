package ai.talos

import org.junit.Assert.assertEquals
import org.junit.Test

/** `MainActivity.paginaATuttoSchermo` scrive un campo privato di Capacitor: se un aggiornamento lo cambia, lo si sa qui. */
class TalosAvvioLogoTest {
    @Test
    fun `Capacitor ha ancora il campo che allarga la pagina`() {
        val barre = Class.forName("com.getcapacitor.plugin.SystemBars", false, javaClass.classLoader)
        assertEquals(Boolean::class.javaPrimitiveType, barre.getDeclaredField("hasViewportCover").type)
    }
}
