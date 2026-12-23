package ai.talos.agent.ponte

/**
 * ⛔⛔ Il CATALOGO chiuso del ponte privilegiato (audit 11/12, riga 42; rifatto sul codice di oggi, 0686b388d solo come
 * riferimento).
 *
 * Prima `TalosPrivilegePlugin.exec` prendeva da JavaScript un argv grezzo e controllava solo il primo programma. Ma
 * `cmd`, `settings` e `dumpsys` sono moltiplicatori: sotto un nome ammesso sta un mondo di sottocomandi, e gli argomenti
 * li sceglieva la WebView, cioè il modello. In più `adb shell a b c` NON passa un array: unisce le parole con spazi e la
 * shell del telefono le interpreta, quindi un `;` dentro un argomento diventava un secondo comando.
 *
 * Adesso chi chiama nomina un'OPERAZIONE; l'argv lo costruisce questo file da costanti. Le sole parti variabili sono un
 * booleano, un modo da un insieme, una chiave da un elenco, un intero o una percentuale nei limiti della chiave, un
 * servizio da un elenco, e il pacchetto — che viene da `context.packageName`, mai dal chiamante. Il catalogo copre
 * ESATTAMENTE le chiamate che il TypeScript faceva l'11/12/2026: niente di più.
 *
 * Sotto il catalogo resta una seconda rete, [argvSicuro]: programma fra [PROGRAMMI] e ogni parola fatta solo di lettere,
 * cifre e `._/-`. Non è il confine — il confine è il `when` — ma è ciò che regge se un giorno una riga del catalogo
 * sbaglia.
 *
 * Fonti: la exec policy di Codex (`codex-rs/execpolicy`, programmi e argomenti dichiarati uno per uno) e Shizuku, che
 * espone servizi tipati invece di una shell. Puro: niente Android, si prova in JVM.
 */
object TalosOperazioniPrivilegiate {

    /** Ciò che arriva dal ponte JavaScript, già estratto dal `PluginCall`. */
    data class Richiesta(
        val op: String?,
        val acceso: Boolean? = null,
        val modo: String? = null,
        val chiave: String? = null,
        val valore: String? = null,
        val servizio: String? = null,
    )

    sealed class Esito {
        data class Comando(val argv: List<String>) : Esito()
        data class Rifiuto(val motivo: String) : Esito()
    }

    /** I programmi che il catalogo usa davvero. `pm` e `am` sono usciti: nessuna chiamata li usava. */
    val PROGRAMMI: Set<String> = setOf("cmd", "settings", "dumpsys")

    val OPERAZIONI: Set<String> = setOf(
        "wifi.set", "bluetooth.set", "airplane.set", "powerSaving.set", "dnd.set",
        "setting.read", "setting.write", "brightness.readPercent", "brightness.setPercent",
        "state.read", "apps.list", "assistant.setRole", "assistant.setVoiceInteraction", "assistant.setAssistant",
    )

    /** Gli stessi quattro di `z.enum` in `privilegedTools.ts`. */
    val MODI_DND: Set<String> = setOf("off", "priority", "none", "alarms")

    /** Le impostazioni `system` che `privilegedSources.ts` legge. */
    val CHIAVI_LEGGIBILI: Set<String> = setOf(
        "screen_brightness", "screen_brightness_mode", "screen_off_timeout", "accelerometer_rotation",
    )

    /** I servizi `dumpsys` che `privilegedSources.ts` legge. */
    val SERVIZI_DUMPSYS: Set<String> = setOf("display", "power", "battery", "usagestats")

    private const val ASSISTENTE = "ai.talos.agent.TalosAssistente"
    private val INTERO = Regex("^(0|[1-9][0-9]{0,6})$")
    private val PERCENTUALE = Regex("^(0|[1-9][0-9]{0,2})(\\.[0-9]{1,17})?$")
    private val PACCHETTO = Regex("^[A-Za-z][A-Za-z0-9_]*(\\.[A-Za-z][A-Za-z0-9_]*)+$")
    private val PAROLA = Regex("^[A-Za-z0-9._/-]+$")

    /**
     * Il valore ammesso per ogni chiave scrivibile, nei limiti che il TypeScript manda oggi:
     * timeout 15-1800 s in millisecondi interi; luminosità grezza sulla scala del telefono (Pad 1745, OnePlus 13 1352);
     * rotazione 0/1; modo luminosità solo 0, l'unico che si scrive (spegnere l'automatica).
     */
    private fun scrivibile(chiave: String, n: Long): Boolean = when (chiave) {
        "screen_off_timeout" -> n in 15_000L..1_800_000L && n % 1_000L == 0L
        "screen_brightness" -> n in 0L..65_535L
        "accelerometer_rotation" -> n == 0L || n == 1L
        "screen_brightness_mode" -> n == 0L
        else -> false
    }

    private fun interruttore(r: Richiesta, si: List<String>, no: List<String>): List<String>? =
        r.acceso?.let { if (it) si else no }

    /** Da un'operazione e i suoi parametri a un argv fisso, o il motivo per cui non parte. */
    fun costruisci(r: Richiesta, pacchetto: String): Esito {
        val op = r.op?.takeIf { it in OPERAZIONI } ?: return Esito.Rifiuto("operation-not-allowed")
        val argv: List<String>? = when (op) {
            "wifi.set" -> interruttore(r,
                listOf("cmd", "wifi", "set-wifi-enabled", "enabled"), listOf("cmd", "wifi", "set-wifi-enabled", "disabled"))
            "bluetooth.set" -> interruttore(r,
                listOf("cmd", "bluetooth_manager", "enable"), listOf("cmd", "bluetooth_manager", "disable"))
            "airplane.set" -> interruttore(r,
                listOf("cmd", "connectivity", "airplane-mode", "enable"), listOf("cmd", "connectivity", "airplane-mode", "disable"))
            // ⛔ `settings put global low_power` e non `cmd power set-mode`: è ciò che la ROM del Pad guarda (2026-08-09).
            "powerSaving.set" -> interruttore(r,
                listOf("settings", "put", "global", "low_power", "1"), listOf("settings", "put", "global", "low_power", "0"))
            "dnd.set" -> r.modo?.takeIf { it in MODI_DND }?.let { listOf("cmd", "notification", "set_dnd", it) }
            "setting.read" -> r.chiave?.takeIf { it in CHIAVI_LEGGIBILI }?.let { listOf("settings", "get", "system", it) }
            "setting.write" -> {
                val chiave = r.chiave
                val valore = r.valore
                val n = valore?.takeIf { INTERO.matches(it) }?.toLong()
                if (chiave != null && valore != null && n != null && scrivibile(chiave, n)) {
                    listOf("settings", "put", "system", chiave, valore)
                } else null
            }
            "brightness.readPercent" -> listOf("cmd", "display", "get-brightness", "--unit", "percentage")
            "brightness.setPercent" -> r.valore
                ?.takeIf { PERCENTUALE.matches(it) && it.toDouble() in 0.0..100.0 }
                ?.let { listOf("cmd", "display", "set-brightness", it, "--unit", "percentage") }
            "state.read" -> r.servizio?.takeIf { it in SERVIZI_DUMPSYS }?.let { listOf("dumpsys", it) }
            "apps.list" -> listOf(
                "cmd", "package", "query-activities", "--brief",
                "-a", "android.intent.action.MAIN", "-c", "android.intent.category.LAUNCHER",
            )
            // ⛔ Il ruolo assistente si dà solo a sé stessi: pacchetto e servizio vengono dal nativo.
            "assistant.setRole", "assistant.setVoiceInteraction", "assistant.setAssistant" -> {
                if (!PACCHETTO.matches(pacchetto)) return Esito.Rifiuto("invalid-package")
                when (op) {
                    "assistant.setRole" -> listOf("cmd", "role", "add-role-holder", "android.app.role.ASSISTANT", pacchetto)
                    "assistant.setVoiceInteraction" ->
                        listOf("settings", "put", "secure", "voice_interaction_service", "$pacchetto/$ASSISTENTE")
                    else -> listOf("settings", "put", "secure", "assistant", "$pacchetto/$ASSISTENTE")
                }
            }
            else -> null
        }
        argv ?: return Esito.Rifiuto("invalid-parameter")
        return if (argvSicuro(argv)) Esito.Comando(argv) else Esito.Rifiuto("unsafe-argument")
    }

    /**
     * La seconda rete: programma del catalogo e nessuna parola che la shell del telefono possa interpretare
     * (spazi, `;`, `|`, `&`, `$`, virgolette, a capo, glob, `~`).
     */
    fun argvSicuro(argv: List<String>): Boolean =
        argv.isNotEmpty() && argv[0] in PROGRAMMI && argv.all { PAROLA.matches(it) }
}
