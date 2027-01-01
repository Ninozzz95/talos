package ai.talos;

import android.app.Notification;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.service.notification.StatusBarNotification;

import androidx.core.app.NotificationCompat;

import java.util.Arrays;
import java.util.List;
import java.util.UUID;

import ai.talos.remoto.TalosSveglia;

/**
 * Riga 343 (owner 31/12/2026, «anche le notifiche mobile, a regola d'arte»): le tre cose uguali in ogni notifica di TALOS,
 * scritte una volta sola: il simbolo, dove porta il tocco, che cosa si legge a schermo bloccato.
 */
public final class TalosNotificaAspetto {

    /** Il simbolo di TALOS, bianco su trasparente (Android usa solo la trasparenza): mai le icone generiche di Android. */
    public static final int ICONA = R.drawable.ic_tendina_talos;

    public static final String EXTRA_GETTONE = "ai.talos.extra.ROUTE_GETTONE";

    /** I canali i cui avvisi portano il titolo di una chat, una risposta o il nome di un lavoro. */
    private static final List<String> CON_DETTAGLI = Arrays.asList(
            TalosDoneNotification.CHANNEL_ID, TalosNotificationCentre.CHANNEL_CHAT, TalosNotificationCentre.CHANNEL_JOBS,
            TalosNotificationCentre.CHANNEL_ATTENTION, TalosNotificationCentre.CHANNEL_TRANSFERS);

    private TalosNotificaAspetto() {}

    /**
     * Il tocco. `codice` è l'id della notifica: due PendingIntent con lo stesso codice si sovrascrivono la rotta a vicenda.
     *
     * `unaVolta` per le notifiche che spariscono al tocco: un'attività ricreata col suo intent originale non deve riaprirle
     * (R-M5a bis, 11). Una notifica che resta (lavoro in corso, download) si tocca più volte e deve aprire ogni volta.
     */
    public static PendingIntent apri(Context context, int codice, String rotta, boolean unaVolta) {
        final Intent open = new Intent(context, MainActivity.class);
        // SINGLE_TOP so a running app is handed the intent instead of being rebuilt: recreating the activity would drop the
        // WebView, and with it every job still in flight.
        open.setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        if (rotta != null && !rotta.isEmpty()) {
            open.putExtra(TalosDoneNotification.EXTRA_ROUTE, rotta);
            open.putExtra(EXTRA_GETTONE, gettone(context));
            if (unaVolta) open.putExtra(TalosDoneNotification.EXTRA_NONCE, UUID.randomUUID().toString());
        }
        return PendingIntent.getActivity(
                context, codice, open, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    /** Il segno che la rotta l'ha scritta TALOS (`TalosRottaFidata`): lo mette chi crea il tocco, lo controlla `TalosDonePlugin`. */
    public static synchronized String gettone(Context context) {
        final SharedPreferences ricordi = context.getSharedPreferences("talos.route", Context.MODE_PRIVATE);
        String gettone = ricordi.getString("gettone", null);
        if (gettone == null || gettone.isEmpty()) {
            gettone = TalosRottaFidata.nuovoGettone();
            // `commit`: la notifica vive più del processo, il suo gettone dev'essere già sul disco quando esce.
            ricordi.edit().putString("gettone", gettone).commit();
        }
        return gettone;
    }

    /**
     * La rotta dentro un intent, solo se l'ha scritta TALOS; `null` per un'altra app e per una notifica nata prima del
     * gettone (già in tendina durante l'aggiornamento): in quei casi si apre TALOS e basta, senza errori.
     */
    static String rottaDi(Context context, Intent intent) {
        if (intent == null) return null;
        try {
            return TalosRottaFidata.accettata(
                    context.getSharedPreferences("talos.route", Context.MODE_PRIVATE).getString("gettone", null),
                    intent.getStringExtra(TalosDoneNotification.EXTRA_ROUTE),
                    intent.getStringExtra(EXTRA_GETTONE));
        } catch (RuntimeException illeggibile) {
            // Un'altra app può mettere negli extra oggetti che qui non si possono leggere: non è un tocco di TALOS.
            return null;
        }
    }

    /**
     * Titolo e testo da mostrare. Decisione owner 21/10/2026 («Sempre generiche col blocco»): col PIN di TALOS acceso anche gli
     * avvisi del telefono, come quelli del computer, dicono solo TALOS e il genere, anche a telefono sbloccato.
     */
    static String[] parole(Context context, String titolo, String testo, int genere) {
        return TalosNotificaTesto.parole(TalosSveglia.INSTANCE.riservata(context), titolo, testo,
                context.getString(R.string.talos_sveglia_pubblica_titolo), context.getString(genere));
    }

    /**
     * Il PIN di TALOS è stato acceso: gli avvisi già in tendina perdono titolo e risposta e tengono il tocco. In silenzio: la
     * persona li aveva già. Le parole sono quelle della loro versione pubblica. Quella del lavoro in corso la ridisegna
     * `TalosRunService.rinfresca`, quelle del computer `TalosSvegliaNotifiche.togliDettagli`.
     */
    public static void togliDettagli(Context context) {
        final NotificationManager manager = context.getSystemService(NotificationManager.class);
        if (manager == null) return;
        for (StatusBarNotification mostrata : manager.getActiveNotifications()) {
            final Notification prima = mostrata.getNotification();
            final String canale = prima.getChannelId();
            if (!CON_DETTAGLI.contains(canale)) continue;
            final CharSequence genere = prima.publicVersion == null
                    ? null : prima.publicVersion.extras.getCharSequence(Notification.EXTRA_TEXT);
            if (genere == null) {
                // Nata prima della versione pubblica: non si sa che cosa dica, si toglie.
                manager.cancel(mostrata.getTag(), mostrata.getId());
                continue;
            }
            try {
                manager.notify(mostrata.getTag(), mostrata.getId(), new NotificationCompat.Builder(context, canale)
                        .setSmallIcon(ICONA)
                        .setContentTitle(context.getString(R.string.talos_sveglia_pubblica_titolo))
                        .setContentText(genere)
                        .setContentIntent(prima.contentIntent)
                        .setAutoCancel(true)
                        .setSilent(true)
                        .build());
            } catch (RuntimeException rifiutata) {
                // Meglio un avviso in meno che il titolo di una chat in vista.
                manager.cancel(mostrata.getTag(), mostrata.getId());
            }
        }
    }

    /** A schermo bloccato: TALOS e il genere della notizia. Mai titoli di chat, domande, testo o nomi di file. */
    public static Notification pubblica(Context context, String canale, int genere) {
        return new NotificationCompat.Builder(context, canale)
                .setSmallIcon(ICONA)
                .setContentTitle(context.getString(R.string.talos_sveglia_pubblica_titolo))
                .setContentText(context.getString(genere))
                .build();
    }
}
