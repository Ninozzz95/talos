package ai.talos.artifact

import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/** WEBVIEW-01..03 (P012, 0.1.54): sotto WebView 152 o con una versione ignota la finestra dell'artefatto non parte. */
class TalosArtifactWebViewTest {

    @Test
    fun `WEBVIEW-01 dalla 152 in su la finestra parte`() {
        for (v in listOf("152.0.7977.78", "152", "153.0.1.2", "200.1")) assertTrue(v, TalosArtifactWebView.versioneBasta(v))
    }

    @Test
    fun `WEBVIEW-02 sotto la 152 resta chiusa`() {
        for (v in listOf("151.0.7871.99", "120.0.6099.230", "15.2", "1")) assertFalse(v, TalosArtifactWebView.versioneBasta(v))
    }

    @Test
    fun `WEBVIEW-03 versione assente o illeggibile resta chiusa`() {
        for (v in listOf(null, "", " ", "beta", ".152", "x152.0")) assertFalse(v.toString(), TalosArtifactWebView.versioneBasta(v))
    }
}
