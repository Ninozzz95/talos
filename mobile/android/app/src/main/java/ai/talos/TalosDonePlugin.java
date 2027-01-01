package ai.talos;

import android.content.Intent;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * The JavaScript end of "it finished".
 *
 * Two directions, and both are needed. Outward: a research that ends while the
 * phone is in a pocket says so. Inward: tapping that notification has to land on
 * the page of the job it is about — the visual research of 2026-08-03 (§2.8)
 * names this specifically, and a notification that opens a generic chat has
 * spent the user's attention and given nothing back.
 *
 * The inward half is two cases and they are genuinely different. A COLD start
 * arrives as the launch intent, and JavaScript asks for it when it is ready
 * (`takeRoute`) — pushing at that moment would race the router's own boot. A
 * WARM one arrives while the app is already up, and there is nobody to ask, so
 * it is announced (`route`).
 */
@CapacitorPlugin(name = "TalosDone")
public class TalosDonePlugin extends Plugin {

    @PluginMethod
    public void notifyDone(PluginCall call) {
        String title = call.getString("title");
        String text = call.getString("text");
        if (title == null || text == null) {
            call.reject("title and text are required");
            return;
        }
        // Riga 343: con una chiave ogni lavoro ha la sua notifica; con l'id fisso la seconda ricerca finita cancellava la prima.
        String key = call.getString("key");
        TalosDoneNotification.post(
                getContext(),
                key == null || key.isEmpty()
                        ? call.getInt("id", TalosDoneNotification.RESEARCH_ID)
                        : TalosNotificationIds.centre(key),
                title,
                text,
                call.getString("route"));
        call.resolve();
    }

    /**
     * The route the app was opened with, if any — and only once.
     *
     * Cleared as it is read, because the launch intent outlives the launch: it
     * is still hanging on the activity after a rotation or a return from the
     * background, and a route that answers a second time would drag the person
     * back to a page they had deliberately left.
     */
    @PluginMethod
    public void takeRoute(PluginCall call) {
        JSObject result = new JSObject();
        Intent intent = getActivity() == null ? null : getActivity().getIntent();
        // Riga 343 (revisione E): solo le rotte scritte da TALOS. Un'altra app può aprire MainActivity, non scegliere la pagina.
        String route = TalosNotificaAspetto.rottaDi(getContext(), intent);
        if (route != null) {
            intent.removeExtra(TalosDoneNotification.EXTRA_ROUTE);
            // revisione R-M5a bis (11): un'attività ricreata col suo intent ORIGINALE non riapre una notifica già aperta
            if (TalosDoneNotification.giaConsumata(getContext(), intent)) route = null;
        }
        result.put("route", route);
        call.resolve(result);
    }

    /** The app was already running when the notification was tapped. */
    @Override
    protected void handleOnNewIntent(Intent intent) {
        super.handleOnNewIntent(intent);
        String route = TalosNotificaAspetto.rottaDi(getContext(), intent);
        if (route == null) return;
        intent.removeExtra(TalosDoneNotification.EXTRA_ROUTE);
        if (TalosDoneNotification.giaConsumata(getContext(), intent)) return;
        JSObject payload = new JSObject();
        payload.put("route", route);
        // ⛔ D-RM5-2 (dal Pad, 21/10/2026): processo morto ma task viva. L'attività è `singleTask`, quindi Android la ricrea con
        // l'intent VECCHIO (che `takeRoute` legge, vuoto) e consegna il nuovo qui, PRIMA che il JavaScript ascolti: l'evento
        // andava perso e il tocco sulla notifica apriva l'ultima pagina ricordata. Trattenuto finché un ascoltatore non c'è.
        notifyListeners("route", payload, true);
    }
}
