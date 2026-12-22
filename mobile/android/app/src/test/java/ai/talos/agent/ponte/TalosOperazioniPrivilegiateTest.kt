package ai.talos.agent.ponte

import ai.talos.agent.ponte.TalosOperazioniPrivilegiate.Esito
import ai.talos.agent.ponte.TalosOperazioniPrivilegiate.Richiesta
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * OPTIP-01..14 (audit 11/12, riga 42; rifatto sul codice di oggi, 0686b388d solo come riferimento).
 *
 * Prima `exec({ command })` prendeva da JavaScript un argv grezzo e ne controllava solo il primo programma: sotto `cmd`,
 * `settings`, `dumpsys` stava un mondo intero di sottocomandi, e gli argomenti li sceglieva chi stava nella WebView.
 * Questi casi provano il confine assumendo il JavaScript GIÀ compromesso: le operazioni note danno l'argv esatto che il
 * codice di oggi mandava, e tutto il resto diventa un rifiuto, cioè un comando che non parte.
 */
class TalosOperazioniPrivilegiateTest {

    private val io = "ai.talos.dev"

    private fun argv(r: Richiesta, pacchetto: String = io): List<String>? =
        (TalosOperazioniPrivilegiate.costruisci(r, pacchetto) as? Esito.Comando)?.argv

    private fun motivo(r: Richiesta, pacchetto: String = io): String? =
        (TalosOperazioniPrivilegiate.costruisci(r, pacchetto) as? Esito.Rifiuto)?.motivo

    @Test
    fun `OPTIP-01 gli interruttori danno l argv esatto di oggi`() {
        assertEquals(listOf("cmd", "wifi", "set-wifi-enabled", "enabled"), argv(Richiesta("wifi.set", acceso = true)))
        assertEquals(listOf("cmd", "wifi", "set-wifi-enabled", "disabled"), argv(Richiesta("wifi.set", acceso = false)))
        assertEquals(listOf("cmd", "bluetooth_manager", "enable"), argv(Richiesta("bluetooth.set", acceso = true)))
        assertEquals(listOf("cmd", "bluetooth_manager", "disable"), argv(Richiesta("bluetooth.set", acceso = false)))
        assertEquals(listOf("cmd", "connectivity", "airplane-mode", "enable"), argv(Richiesta("airplane.set", acceso = true)))
        assertEquals(listOf("cmd", "connectivity", "airplane-mode", "disable"), argv(Richiesta("airplane.set", acceso = false)))
        assertEquals(listOf("settings", "put", "global", "low_power", "1"), argv(Richiesta("powerSaving.set", acceso = true)))
        assertEquals(listOf("settings", "put", "global", "low_power", "0"), argv(Richiesta("powerSaving.set", acceso = false)))
    }

    @Test
    fun `OPTIP-02 un interruttore senza il suo booleano non e un comando`() {
        for (op in listOf("wifi.set", "bluetooth.set", "airplane.set", "powerSaving.set")) {
            assertEquals(op, "invalid-parameter", motivo(Richiesta(op)))
        }
    }

    @Test
    fun `OPTIP-03 il non disturbare accetta solo i quattro modi dello strumento`() {
        for (modo in listOf("off", "priority", "none", "alarms")) {
            assertEquals(listOf("cmd", "notification", "set_dnd", modo), argv(Richiesta("dnd.set", modo = modo)))
        }
        for (modo in listOf(null, "", "on", "PRIORITY", "off; reboot", "off reboot", "\$(reboot)")) {
            assertEquals("$modo", "invalid-parameter", motivo(Richiesta("dnd.set", modo = modo)))
        }
    }

    @Test
    fun `OPTIP-04 si leggono solo le quattro impostazioni di sistema che il codice legge`() {
        for (chiave in listOf("screen_brightness", "screen_brightness_mode", "screen_off_timeout", "accelerometer_rotation")) {
            assertEquals(listOf("settings", "get", "system", chiave), argv(Richiesta("setting.read", chiave = chiave)))
        }
        for (chiave in listOf(null, "adb_enabled", "install_non_market_apps", "screen_brightness;id", "../x")) {
            assertEquals("$chiave", "invalid-parameter", motivo(Richiesta("setting.read", chiave = chiave)))
        }
    }

    @Test
    fun `OPTIP-05 la scrittura vale chiave per chiave, nei limiti di oggi`() {
        assertEquals(
            listOf("settings", "put", "system", "screen_off_timeout", "30000"),
            argv(Richiesta("setting.write", chiave = "screen_off_timeout", valore = "30000")),
        )
        assertEquals(listOf("settings", "put", "system", "screen_off_timeout", "15000"),
            argv(Richiesta("setting.write", chiave = "screen_off_timeout", valore = "15000")))
        assertEquals(listOf("settings", "put", "system", "screen_off_timeout", "1800000"),
            argv(Richiesta("setting.write", chiave = "screen_off_timeout", valore = "1800000")))
        // Il Pad sale a 1745, il OnePlus 13 a 1352: la scala grezza NON è 0-255.
        assertEquals(listOf("settings", "put", "system", "screen_brightness", "873"),
            argv(Richiesta("setting.write", chiave = "screen_brightness", valore = "873")))
        assertEquals(listOf("settings", "put", "system", "accelerometer_rotation", "1"),
            argv(Richiesta("setting.write", chiave = "accelerometer_rotation", valore = "1")))
        assertEquals(listOf("settings", "put", "system", "screen_brightness_mode", "0"),
            argv(Richiesta("setting.write", chiave = "screen_brightness_mode", valore = "0")))
    }

    @Test
    fun `OPTIP-06 fuori dai limiti, o non un intero, non si scrive`() {
        val no = listOf(
            "screen_off_timeout" to "14000", "screen_off_timeout" to "1801000", "screen_off_timeout" to "30500",
            "screen_off_timeout" to "30", "screen_brightness" to "65536", "screen_brightness" to "-1",
            "screen_brightness" to "1e3", "screen_brightness" to "08", "accelerometer_rotation" to "2",
            "screen_brightness_mode" to "1", "screen_off_timeout" to "30000 ; reboot", "screen_brightness" to "",
            "screen_brightness" to null, "adb_enabled" to "1", "screen_brightness" to "50.5",
        )
        for ((chiave, valore) in no) {
            assertEquals("$chiave=$valore", "invalid-parameter",
                motivo(Richiesta("setting.write", chiave = chiave, valore = valore)))
        }
    }

    @Test
    fun `OPTIP-07 la percentuale della luminosita va da 0 a 100, anche coi decimali di String(p)`() {
        assertEquals(listOf("cmd", "display", "get-brightness", "--unit", "percentage"), argv(Richiesta("brightness.readPercent")))
        for (p in listOf("0", "50", "100", "33.333333333333336", "79.22")) {
            assertEquals(listOf("cmd", "display", "set-brightness", p, "--unit", "percentage"),
                argv(Richiesta("brightness.setPercent", valore = p)))
        }
        for (p in listOf(null, "", "100.5", "101", "-1", "1e-7", "50%", "50 --display 1", "NaN", "Infinity")) {
            assertEquals("$p", "invalid-parameter", motivo(Richiesta("brightness.setPercent", valore = p)))
        }
    }

    @Test
    fun `OPTIP-08 dumpsys solo sui quattro servizi che il codice legge`() {
        for (s in listOf("display", "power", "battery", "usagestats")) {
            assertEquals(listOf("dumpsys", s), argv(Richiesta("state.read", servizio = s)))
        }
        for (s in listOf(null, "", "package", "account", "activity", "power -a", "battery|sh")) {
            assertEquals("$s", "invalid-parameter", motivo(Richiesta("state.read", servizio = s)))
        }
    }

    @Test
    fun `OPTIP-09 l elenco delle app e una costante`() {
        assertEquals(
            listOf(
                "cmd", "package", "query-activities", "--brief",
                "-a", "android.intent.action.MAIN", "-c", "android.intent.category.LAUNCHER",
            ),
            argv(Richiesta("apps.list")),
        )
    }

    @Test
    fun `OPTIP-10 il ruolo assistente si da solo a se stessi, col pacchetto del nativo`() {
        assertEquals(listOf("cmd", "role", "add-role-holder", "android.app.role.ASSISTANT", io),
            argv(Richiesta("assistant.setRole")))
        assertEquals(listOf("settings", "put", "secure", "voice_interaction_service", "$io/ai.talos.agent.TalosAssistente"),
            argv(Richiesta("assistant.setVoiceInteraction")))
        assertEquals(listOf("settings", "put", "secure", "assistant", "$io/ai.talos.agent.TalosAssistente"),
            argv(Richiesta("assistant.setAssistant")))
        // Anche se il chiamante prova a mettere un pacchetto suo nei campi, non decide niente.
        assertEquals(listOf("cmd", "role", "add-role-holder", "android.app.role.ASSISTANT", "ai.talos"),
            argv(Richiesta("assistant.setRole", chiave = "com.evil", valore = "com.evil", servizio = "com.evil"), pacchetto = "ai.talos"))
    }

    @Test
    fun `OPTIP-11 un pacchetto nativo non valido chiude invece di finire nella shell`() {
        for (p in listOf("", "ai", "ai.talos;reboot", "ai.talos dev", "1ai.talos", "ai..talos")) {
            assertEquals(p, "invalid-package", motivo(Richiesta("assistant.setRole"), pacchetto = p))
        }
    }

    @Test
    fun `OPTIP-12 un operazione fuori catalogo non gira, comprese le vecchie forme grezze`() {
        for (op in listOf(null, "", "exec", "probe", "screen.brake", "pm", "am", "sh", "cmd", "settings", "shell", "wifi.SET")) {
            assertEquals("$op", "operation-not-allowed", motivo(Richiesta(op)))
        }
    }

    @Test
    fun `OPTIP-13 ogni argv del catalogo passa la rete di sotto - programma ammesso e parole senza metacaratteri`() {
        val tutte = listOf(
            Richiesta("wifi.set", acceso = true), Richiesta("bluetooth.set", acceso = false),
            Richiesta("airplane.set", acceso = true), Richiesta("powerSaving.set", acceso = true),
            Richiesta("dnd.set", modo = "alarms"), Richiesta("setting.read", chiave = "screen_brightness"),
            Richiesta("setting.write", chiave = "screen_brightness", valore = "1745"),
            Richiesta("brightness.readPercent"), Richiesta("brightness.setPercent", valore = "33.5"),
            Richiesta("state.read", servizio = "usagestats"), Richiesta("apps.list"),
            Richiesta("assistant.setRole"), Richiesta("assistant.setVoiceInteraction"), Richiesta("assistant.setAssistant"),
        )
        assertEquals(TalosOperazioniPrivilegiate.OPERAZIONI.size, tutte.map { it.op }.toSet().size)
        for (r in tutte) {
            val a = argv(r)!!
            assertTrue("${r.op}: programma ${a[0]}", a[0] in TalosOperazioniPrivilegiate.PROGRAMMI)
            assertTrue("${r.op}: $a", TalosOperazioniPrivilegiate.argvSicuro(a))
        }
    }

    @Test
    fun `OPTIP-14 la rete di sotto respinge da sola programmi e parole pericolose`() {
        assertTrue(TalosOperazioniPrivilegiate.argvSicuro(listOf("settings", "get", "system", "screen_brightness")))
        val cattivi = listOf(
            emptyList(), listOf("sh", "-c", "id"), listOf("pm", "grant", "x", "y"), listOf("am", "start", "x"),
            listOf("settings", "get", "system", "a;reboot"), listOf("settings", "get", "system", "a b"),
            listOf("cmd", "wifi", "\$(id)"), listOf("cmd", "wifi", "`id`"), listOf("cmd", "wifi", "a|b"),
            listOf("cmd", "wifi", "a&b"), listOf("cmd", "wifi", "a>b"), listOf("cmd", "wifi", "a\nb"),
            listOf("cmd", "wifi", "'a'"), listOf("cmd", "wifi", "\"a\""), listOf("cmd", "wifi", ""),
            listOf("cmd", "wifi", "a*"), listOf("cmd", "wifi", "~"),
        )
        for (a in cattivi) assertEquals("$a", false, TalosOperazioniPrivilegiate.argvSicuro(a))
    }
}
