package ai.talos.agent.ponte

import ai.talos.agent.ponte.TalosBersaglioDiSe.Bersaglio
import org.junit.Assert.assertEquals
import org.junit.Test

/**
 * SE-01..07 (audit 11/12, riga 42: «legato al dispositivo con -s»). `adb shell` senza `-s` lascia scegliere il transport
 * alle regole globali di adb: con la porta fissa E il TLS insieme fallisce con «more than one device», e con un solo
 * transport ESTRANEO autorizzato un comando che cambia un'impostazione finirebbe sull'altro telefono. Il bersaglio è
 * quello il cui indirizzo è di un'interfaccia di QUESTO dispositivo (la regola di `TalosIndirizziPropri`, cioè di
 * Shizuku), e se non c'è non si esegue.
 */
class TalosBersaglioDiSeTest {

    private val propri = setOf("192.168.1.95", "127.0.0.1", "fe80::1")

    @Test
    fun `SE-01 un solo transport proprio e il bersaglio`() {
        assertEquals(Bersaglio.Legato("192.168.1.95:37755"), TalosBersaglioDiSe.decidi(listOf("192.168.1.95:37755"), propri))
    }

    @Test
    fun `SE-02 porta fissa e TLS insieme sono lo stesso telefono - vince la porta fissa, non c e ambiguita`() {
        assertEquals(
            Bersaglio.Legato("127.0.0.1:5555"),
            TalosBersaglioDiSe.decidi(listOf("192.168.1.95:37755", "127.0.0.1:5555"), propri),
        )
    }

    @Test
    fun `SE-03 un estraneo prima del proprio non viene scelto`() {
        assertEquals(
            Bersaglio.Legato("192.168.1.95:37755"),
            TalosBersaglioDiSe.decidi(listOf("192.168.1.43:41234", "192.168.1.95:37755"), propri),
        )
    }

    @Test
    fun `SE-04 solo estranei - si chiude, non si indovina`() {
        assertEquals(Bersaglio.SoloEstranei, TalosBersaglioDiSe.decidi(listOf("192.168.1.43:41234"), propri))
    }

    @Test
    fun `SE-05 nessun transport - nessun bersaglio`() {
        assertEquals(Bersaglio.Nessuno, TalosBersaglioDiSe.decidi(emptyList(), propri))
    }

    @Test
    fun `SE-06 la porta fissa locale e propria anche se il sistema non da indirizzi`() {
        assertEquals(Bersaglio.Legato("127.0.0.1:5555"), TalosBersaglioDiSe.decidi(listOf("127.0.0.1:5555"), emptySet()))
        assertEquals(Bersaglio.SoloEstranei, TalosBersaglioDiSe.decidi(listOf("192.168.1.95:37755"), emptySet()))
    }

    @Test
    fun `SE-07 dalle righe di adb devices contano solo quelle in stato device con un indirizzo vero`() {
        val uscita = listOf(
            "List of devices attached",
            "192.168.1.43:41234\tunauthorized",
            "192.168.1.95:37755\toffline",
            "adb-ABC123-xyz._adb-tls-connect._tcp\tdevice",
            "127.0.0.1:5555\tdevice",
            "",
        ).joinToString("\n")
        assertEquals(listOf("127.0.0.1:5555"), TalosBersaglioDiSe.collegatiDa(uscita))
    }
}
