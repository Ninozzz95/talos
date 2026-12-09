package ai.talos.aggiornamenti

import org.json.JSONArray
import org.json.JSONObject

/**
 * Le novità del cassetto, in inglese E italiano: `note-android.json` + `note-android.json.sig`, scritti e firmati dalla CI con la
 * chiave del manifesto. Forma: `{"version":"0.1.44","en":["…"],"it":["…"]}`, da 1 a 8 voci per lingua, ognuna di una riga sola e
 * al massimo 240 caratteri. Tutto ciò che non ha questa forma non si mostra: le note non bloccano mai l'aggiornamento.
 * Owner 02/12/2026 (v3053): un campo facoltativo `"security": true|false` segna una release di sicurezza (niente «Salta»); esce
 * come `"sicurezza": true` solo se vero. ⚠ La 0.1.51 rifiuta le note con un campo in più: la CI lo scrive solo quando serve.
 */
object TalosNoteAggiornamento {

    const val NOTE = "note-android.json"
    const val FIRMA = "note-android.json.sig"
    const val MASSIMO_BYTE = 16 * 1024
    private const val MASSIME_VOCI = 8
    private const val MASSIMI_CARATTERI = 240
    private val CAMPI = setOf("version", "en", "it")
    private const val SICUREZZA = "security"

    /** Le note normalizzate (`{"en":[…],"it":[…]}`), o null se non sono firmate, non sono di questa versione o non hanno la forma. */
    fun verificate(versione: String, byte: ByteArray, firmaBase64: String, pubblicaPem: String): String? {
        if (byte.size > MASSIMO_BYTE) return null
        if (!TalosFirmaAggiornamento.verifica(byte, firmaBase64, pubblicaPem)) return null
        val note = runCatching { JSONObject(String(byte, Charsets.UTF_8)) }.getOrNull() ?: return null
        val campi = note.keys().asSequence().toSet()
        if (campi != CAMPI && campi != CAMPI + SICUREZZA) return null
        val sicurezza = if (note.has(SICUREZZA)) (note.get(SICUREZZA) as? Boolean ?: return null) else false
        if (note.optString("version") != versione) return null
        val en = voci(note.opt("en")) ?: return null
        val it = voci(note.opt("it")) ?: return null
        val normalizzate = JSONObject().put("en", JSONArray(en)).put("it", JSONArray(it))
        if (sicurezza) normalizzate.put("sicurezza", true)
        return normalizzate.toString()
    }

    private fun voci(valore: Any?): List<String>? {
        val elenco = valore as? JSONArray ?: return null
        if (elenco.length() !in 1..MASSIME_VOCI) return null
        return (0 until elenco.length()).map { i ->
            val voce = elenco.opt(i) as? String ?: return null
            if (voce.isBlank() || voce.length > MASSIMI_CARATTERI || voce.any { it.isISOControl() }) return null
            voce.trim()
        }
    }
}
