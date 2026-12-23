package ai.talos.agent.ponte

/**
 * ⛔⛔ Su QUALE transport parte un comando privilegiato (audit 11/12, riga 42: «legato al dispositivo con -s»).
 *
 * `adb shell` senza `-s` lascia scegliere alle regole globali di adb. Con la porta fissa e il TLS insieme fallisce con
 * «more than one device» (la stessa trappola di `chiudiLaPorta`, misurata il 2026-08-16); con un solo transport
 * ESTRANEO ma autorizzato, un comando che cambia un'impostazione finirebbe sull'altro telefono.
 *
 * Il NOSTRO transport è quello il cui indirizzo è di un'interfaccia di questo dispositivo — la regola di
 * [TalosIndirizziPropri], cioè di Shizuku (`AdbMdns.kt:59-72`) — e la porta fissa locale `127.0.0.1` lo è sempre.
 * Più transport propri sono lo stesso telefono: vince la porta fissa, che non dipende dal Wi-Fi. Nessun proprio = non
 * si esegue. Puro: si prova in JVM.
 */
object TalosBersaglioDiSe {

    sealed class Bersaglio {
        data class Legato(val indirizzo: String) : Bersaglio()
        object SoloEstranei : Bersaglio()
        object Nessuno : Bersaglio()
    }

    private const val LOCALE = "127.0.0.1"

    private fun ospite(indirizzo: String): String = indirizzo.substringBeforeLast(':')

    fun decidi(collegati: List<String>, propri: Set<String>): Bersaglio {
        if (collegati.isEmpty()) return Bersaglio.Nessuno
        val nostri = collegati.filter { ospite(it) == LOCALE || TalosIndirizziPropri.eProprio(ospite(it), propri) }
        val scelto = nostri.firstOrNull { ospite(it) == LOCALE } ?: nostri.firstOrNull()
        return scelto?.let { Bersaglio.Legato(it) } ?: Bersaglio.SoloEstranei
    }

    /**
     * La prima colonna di una riga di `adb devices`, se è davvero un `ip:porta` IPv4. ⛔ Un seriale USB o un nome mDNS
     * non si può confrontare con gli indirizzi propri, quindi non è un bersaglio: il riaggancio ne apre uno per indirizzo.
     */
    fun indirizzoDi(riga: String): String? {
        val primo = riga.split(Regex("\\s+")).firstOrNull()?.trim().orEmpty()
        if (primo.count { it == ':' } != 1) return null
        val porta = primo.substringAfterLast(':').toIntOrNull() ?: return null
        if (porta !in 1..65_535) return null
        return primo.takeIf { it.substringBeforeLast(':').isNotBlank() }
    }

    /** I transport in stato `device` (non `offline`, non `unauthorized`) con un indirizzo vero, in ordine. */
    fun collegatiDa(uscita: String): List<String> = uscita.lines().drop(1)
        .map { it.trim() }
        .filter { it.isNotEmpty() && it.split(Regex("\\s+")).getOrNull(1) == "device" }
        .mapNotNull { indirizzoDi(it) }
}
