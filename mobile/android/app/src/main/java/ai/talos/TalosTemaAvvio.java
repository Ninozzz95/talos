package ai.talos;

import org.json.JSONException;
import org.json.JSONObject;

/**
 * Il tema scelto nell'app, letto da dove lo scrive la pagina (`src/stores/theme.ts`, chiave `talos.mobile.theme` di Capacitor
 * Preferences): serve alla schermata iniziale, che altrimenti segue il tema del dispositivo (lampo bianco, 31/12/2026).
 */
final class TalosTemaAvvio {
    static final String ARCHIVIO = "CapacitorStorage";
    static final String CHIAVE = "talos.mobile.theme";

    private TalosTemaAvvio() {}

    /** TRUE scuro, FALSE chiaro, null come il sistema: anche quando non c'è ancora una scelta o non si legge. */
    static Boolean scuro(final String salvato) {
        if (salvato == null) return null;
        try {
            final String modo = new JSONObject(salvato).optString("mode");
            if ("dark".equals(modo)) return Boolean.TRUE;
            if ("light".equals(modo)) return Boolean.FALSE;
            return null;
        } catch (JSONException illeggibile) {
            return null;
        }
    }
}
