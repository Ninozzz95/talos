package ai.talos

import android.app.Activity
import android.util.Log
import android.view.Gravity
import android.view.ViewGroup
import android.webkit.RenderProcessGoneDetail
import android.webkit.WebView
import android.widget.TextView
import com.getcapacitor.WebViewListener
import java.util.concurrent.atomic.AtomicInteger

/**
 * ⛔ P012 (riga 52, 0.1.54; giallo del revisore, MEDIO) — LA WEBVIEW PRINCIPALE NON FA CADERE L'APP QUANDO IL SUO PROCESSO CADE.
 *
 * Android WebView ha un solo processo che disegna per tutta l'app (`artifact/TalosArtifactActivity.kt`, in testa): se una pagina
 * della finestra dell'artefatto lo fa cadere (sul PC, una cornice figlia che crea `RTCPeerConnection` sotto la lista delle
 * connessioni: `harness-ui/desktop/finestra-artefatto.mjs`, giro di sicurezza 3), cade anche la WebView di Capacitor. Il suo
 * `BridgeWebViewClient.onRenderProcessGone` (Capacitor 8.4.2) rende l'OR dei `WebViewListener` del ponte, di serie false, e con
 * false Android chiude il processo dell'app.
 * ⇒ Qui si dice true, come chiede `WebViewClient.onRenderProcessGone`: la WebView morta si stacca e si distrugge (non si può
 * riusare), poi UNA ricarica per vita del processo (`recreate()`: activity, ponte e WebView nuovi). Una seconda caduta non
 * ricarica più: un testo semplice dice di chiudere e riaprire l'app. Niente giro di ricariche: il conto non si azzera mai.
 * Hermes ricarica la finestra caduta con un tetto (`apps/desktop/electron/window-renderer-lifecycle.ts:13, :134`); il DeepSeek harness
 * chiude la vista caduta (`apps/desktop/src/platform-view.ts:169`).
 */
class TalosRendererCaduto(private val attivita: Activity) : WebViewListener() {

    // Il logo d'avvio (`MainActivity.tieniIlLogo`) se ne va qui e non in un ascolto suo: in MainActivity l'ascolto resta uno solo.
    override fun onPageCommitVisible(view: WebView, url: String) = viaIlLogo(view)

    override fun onReceivedError(webView: WebView) = viaIlLogo(webView)

    private fun viaIlLogo(vista: WebView) {
        vista.post { (attivita as? MainActivity)?.togliIlLogo() }
    }

    override fun onRenderProcessGone(webView: WebView, detail: RenderProcessGoneDetail): Boolean {
        Log.w(TAG, "renderer della WebView principale caduto (crash=${detail.didCrash()})")
        (webView.parent as? ViewGroup)?.removeView(webView)
        webView.destroy()
        if (ricaricaConsentita()) {
            attivita.recreate()
        } else {
            attivita.setContentView(TextView(attivita).apply {
                text = attivita.getString(R.string.talos_renderer_caduto)
                gravity = Gravity.CENTER
                setPadding(48, 48, 48, 48)
            })
        }
        return true
    }

    companion object {
        private const val TAG = "TalosRendererCaduto"
        const val RICARICHE_MASSIME = 1
        private val ricaricheFatte = AtomicInteger(0)

        fun ricaricaConsentita(): Boolean = ricaricheFatte.incrementAndGet() <= RICARICHE_MASSIME
    }
}
