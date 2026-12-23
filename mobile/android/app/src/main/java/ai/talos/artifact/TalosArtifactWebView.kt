package ai.talos.artifact

/**
 * ⛔ P012 (riga 52, 0.1.54; giallo del revisore, ALTO): la lista delle connessioni (`TalosArtifactPathHandler.LISTA_CONNESSIONI`),
 * che chiude WebRTC nella finestra dell'artefatto, Chromium la applica di serie dalla 152 (Intent to Ship su blink-dev, Android
 * WebView compreso). Su una WebView più vecchia l'intestazione è ignorata in silenzio e WebRTC esce: la finestra non parte, come
 * senza MULTI_PROFILE (chiusa, mai un ripiego). Versione assente o illeggibile = chiusa. Parte pura, provata sulla JVM.
 */
object TalosArtifactWebView {
    const val MINIMA = 152

    /** `versionName` del pacchetto WebView attivo (`WebViewCompat.getCurrentWebViewPackage`), per esempio "152.0.7977.78". */
    fun versioneBasta(versionName: String?): Boolean {
        val nome = versionName ?: return false
        val maggiore = nome.substringBefore('.').trim().toIntOrNull() ?: return false
        return maggiore >= MINIMA
    }
}
