package ai.talos.aggiornamenti

import org.json.JSONObject

/**
 * Owner 02/12/2026 (v3053, variante B): le regole della persona sulla versione nuova, senza contesto (provabili sulla JVM).
 * Le stesse del cassetto in `appUpdates.ts` (`talosVersioneSaltata`, `talosRimandaADomani`): il nativo le usa per decidere se
 * scaricare da solo e se tacere la notifica.
 */
internal object TalosSceltaPersona {

    const val UN_GIORNO_MS = 24L * 60 * 60 * 1000

    /** «Scarica e avvisa» scarica da solo; «Solo avvisa» e «Spento» no; «Scarica e installa» della persona sempre. */
    fun scaricaSubito(dallaPersona: Boolean, automatici: Boolean, scaricaDaSola: Boolean): Boolean =
        dallaPersona || (automatici && scaricaDaSola)

    /** Niente notifica: la versione è quella saltata (mai una di sicurezza), o la persona ha detto «Domani» e domani non è ancora. */
    fun tace(versione: String?, sicurezza: Boolean, saltata: String?, rimandataFino: Long?, adesso: Long): Boolean =
        (versione != null && saltata == versione && !sicurezza) || (rimandataFino != null && rimandataFino > adesso)

    /** Le note normalizzate (`TalosNoteAggiornamento`) dicono «sicurezza» solo con un `true` vero. */
    fun sicurezza(note: String): Boolean =
        note.isNotEmpty() && runCatching { JSONObject(note).opt("sicurezza") == true }.getOrDefault(false)
}
