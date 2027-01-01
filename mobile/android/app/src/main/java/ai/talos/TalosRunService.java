package ai.talos;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.os.Build;
import android.os.IBinder;

import androidx.core.app.NotificationCompat;

/**
 * R-1b — the thing that keeps a long operation alive.
 *
 * Owner 2026-07-26: leaving the app while an answer was being written produced
 * "network error". The streaming path is `fetch` INSIDE the WebView, and Android
 * suspends a backgrounded WebView — so the request did not fail, it was killed.
 * No amount of retry logic fixes that, because nothing was holding the process.
 *
 * A foreground service is what holds it. The notification is not decoration:
 * Android requires it, and it is also the honest thing — an app doing work you
 * cannot see, on your battery, should say so.
 *
 * Deliberately NOT started for every message. A two-second reply that flashes a
 * persistent notification is worse than the problem; the JavaScript side starts
 * this only when an operation is genuinely long (a tool round, or streaming that
 * outlives a threshold).
 */
public class TalosRunService extends Service {

    static final String CHANNEL_ID = "talos.run";
    private static final int NOTIFICATION_ID = TalosNotificationIds.RUN;

    /**
     * ⛔ F4 (14/10/2026; ledger `LEDGER-CODICE-SENZA-PONTE-2026-10-13.md` §15) — CHI tiene acceso il servizio, per nome.
     *
     * Prima c'era un solo padrone, il JavaScript (`longRunKeeper.ts`, che conta i suoi custodi: KEEPER-01). Ma sul Pad la
     * WebView in secondo piano è congelata: un giro del Codice finito con l'app sulla Home non lo vedeva nessuno, e la
     * notifica restava accesa dopo il lavoro. Ora la fine del giro del Codice la vede il nativo
     * (`ai.talos.terminal.TalosCodiceCustode`, titolare `codice:<sessione>`), il JavaScript è il titolare `web`, e il
     * servizio si ferma solo quando non resta nessuno: lo `stop` del JavaScript non spegne più il giro del Codice.
     * L'ultimo arrivato dà titolo e testo alla notifica.
     *
     * ⛔ D1 dell'uscita 0.1.52 (Pad, 08/12/2026): i titolari e gli avvii in volo li conta {@link TalosRunServiceRegistro},
     * perché uno `stopService` prima dello `startForeground` di un avvio fa crollare l'app. Sempre sotto il lucchetto della classe.
     */
    private static final TalosRunServiceRegistro REGISTRO = new TalosRunServiceRegistro();

    /** `rotta`: la pagina dell'app che il tocco apre (la chat, la ricerca o la sessione del Codice al lavoro); `null` = l'app com'è. */
    public static synchronized boolean acquisisci(Context context, String titolare, String title, String text, String rotta) {
        if (REGISTRO.acquisisci(titolare, title, text, rotta) == TalosRunServiceRegistro.Avvio.AGGIORNA_NOTIFICA) {
            // Già in primo piano: un avvio nuovo porterebbe solo un obbligo nuovo di startForeground.
            mostra(context);
            return true;
        }
        try {
            // Riga 343: le parole non viaggiano nell'intent. Le legge onStartCommand dal registro, dove sono sempre le ultime.
            final Intent intent = new Intent(context, TalosRunService.class);
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                context.startForegroundService(intent);
            } else {
                context.startService(intent);
            }
            REGISTRO.avvioChiesto();
            return true;
        } catch (Exception failure) {
            // Reported, never thrown: the work continues without the keeper.
            REGISTRO.avvioFallito(titolare);
            return false;
        }
    }

    /** Nuove parole per un titolare che c'è già; la notifica cambia solo se è il suo turno (l'ultimo arrivato). */
    public static synchronized boolean aggiorna(Context context, String titolare, String title, String text, String rotta) {
        if (!REGISTRO.aggiorna(titolare, title, text, rotta)) return false;
        if (!titolare.equals(REGISTRO.ultimo())) return true;
        return mostra(context);
    }

    /** Il titolare se ne va. Se era l'ultimo il servizio si ferma; altrimenti la notifica torna a chi resta. */
    public static synchronized void rilascia(Context context, String titolare) {
        final TalosRunServiceRegistro.Rilascio esito = REGISTRO.rilascia(titolare);
        if (esito == TalosRunServiceRegistro.Rilascio.FERMA_SERVIZIO) {
            try {
                context.stopService(new Intent(context, TalosRunService.class));
            } catch (Exception ignored) {
                // Nothing else to do: the service is either gone already or will go with the process.
            }
            togli(context);
        } else if (esito == TalosRunServiceRegistro.Rilascio.MOSTRA_ALTRO) {
            mostra(context);
        }
        // ATTENDI_AVVIO: un avvio deve ancora chiamare startForeground; lo stop lo fa il suo onStartCommand (stopSelf(startId)).
    }

    /** Il PIN di TALOS è stato acceso o spento: un lavoro già in corso cambia subito parole. Senza lavori non si mostra niente. */
    public static synchronized void rinfresca(Context context) {
        if (REGISTRO.ultimo() != null) mostra(context);
    }

    /** Ridisegna la notifica con le parole dell'ultimo titolare. Sempre sotto il lucchetto della classe. */
    private static boolean mostra(Context context) {
        try {
            ensureChannel(context);
            final NotificationManager manager = context.getSystemService(NotificationManager.class);
            if (manager != null) manager.notify(NOTIFICATION_ID, build(context, REGISTRO.testi(REGISTRO.ultimo())));
            return true;
        } catch (Exception failure) {
            return false;
        }
    }

    /**
     * ⛔ Riga 343: un aggiornamento arrivato fra l'avvio e il suo `startForeground` pubblica la notifica da solo; se poi Android
     * rifiuta il primo piano, nessuno la toglieva e restava «Lavoro in corso» senza lavoro. A servizio vivo Android ignora
     * questa chiamata: la notifica se ne va col servizio.
     */
    private static void togli(Context context) {
        try {
            final NotificationManager manager = context.getSystemService(NotificationManager.class);
            if (manager != null) manager.cancel(NOTIFICATION_ID);
        } catch (Exception ignored) {
            // Il lavoro e lo stop non dipendono da una notifica.
        }
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        // ⛔ D1 0.1.52: startForeground PRIMA di ogni altra decisione, sempre: è l'obbligo che ogni startForegroundService
        // lascia a questo onStartCommand, anche quando il titolare se n'è già andato.
        boolean inPrimoPiano = false;
        final TalosRunServiceRegistro.Comando comando;
        // Riga 343: tutto sotto il lucchetto, così fra le parole lette qui e startForeground non ne passano di più nuove.
        synchronized (TalosRunService.class) {
            try {
                ensureChannel(this);
                final Notification notification = build(this, REGISTRO.testi(REGISTRO.ultimo()));
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
                    // Android 14+ demands the type be declared at start, and it must
                    // match the manifest or the service is refused outright.
                    startForeground(NOTIFICATION_ID, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC);
                } else {
                    startForeground(NOTIFICATION_ID, notification);
                }
                inPrimoPiano = true;
            } catch (Exception rifiuto) {
                // Android 12+: ForegroundServiceStartNotAllowedException; 15+: budget di dataSync finito. Il lavoro continua
                // senza custode (come quando l'avvio stesso è rifiutato), ma l'app non crolla per una notifica.
            }
            comando = REGISTRO.avviato(inPrimoPiano);
            if (!inPrimoPiano) togli(this);
        }
        if (comando == TalosRunServiceRegistro.Comando.FERMATI) {
            // Nessuno resta e nessun altro avvio aspetta: ci si ferma da soli, ora che startForeground è stato chiamato.
            // stopSelf(startId) non ferma niente se nel frattempo è arrivato un avvio più nuovo: deciderà il suo onStartCommand.
            if (inPrimoPiano) {
                try {
                    stopForeground(STOP_FOREGROUND_REMOVE);
                } catch (Exception ignored) {
                    // stopSelf below is what matters.
                }
            }
            stopSelf(startId);
        }

        // NOT_STICKY: if Android kills us anyway, it must not resurrect the
        // service on its own. The run's state is on disk, and the app decides
        // whether to resume — a service that restarts itself without the app
        // would hold a notification for work nobody is doing.
        return START_NOT_STICKY;
    }

    /**
     * Android 15+ gives a `dataSync` service a SIX-HOUR budget per day, and
     * calls this when it runs out. An app that does not stop itself within a
     * few seconds is killed with `ForegroundServiceDidNotStopInTimeException` —
     * a crash, not a warning.
     *
     * This service was written before that rule and had no override at all, on
     * a build targeting SDK 36. Found on 2026-07-31 by a review that was
     * looking at something else entirely: the six-hour budget is SHARED, so a
     * future model download on this path would spend it and crash the app on
     * the way out.
     *
     * Stopping is the only correct answer — the budget is gone and no amount of
     * asking gets it back. The work itself is not cancelled here: its state
     * lives on disk and the WebView keeps running while the app is in front.
     * What is lost is the guarantee that it survives being backgrounded, and
     * that is exactly what the notification was claiming, so the notification
     * goes with it rather than lying for the rest of the day.
     */
    @Override
    public void onTimeout(int startId, int fgsType) {
        stopKeeper();
    }

    /** API 34's single-argument form; kept so the behaviour is not version-shaped. */
    @Override
    public void onTimeout(int startId) {
        stopKeeper();
    }

    private void stopKeeper() {
        // Il budget è finito per tutti: nessun titolare può più dire che il lavoro è protetto.
        final boolean subito;
        synchronized (TalosRunService.class) {
            subito = REGISTRO.scaduto();
        }
        try {
            // minSdk is 26, so the constant form is always available.
            stopForeground(STOP_FOREGROUND_REMOVE);
        } catch (Exception ignored) {
            // Stopping must happen regardless; a failure here must not prevent
            // stopSelf() below, which is the part that avoids the crash.
        }
        // Con un avvio in volo lo stop lo fa il suo onStartCommand (startForeground rifiutato ⇒ FERMATI): fermarsi prima
        // del suo startForeground farebbe crollare l'app (D1 0.1.52).
        if (subito) stopSelf();
    }

    @Override
    public void onDestroy() {
        synchronized (TalosRunService.class) {
            REGISTRO.distrutto();
        }
        super.onDestroy();
    }

    static void ensureChannel(Context context) {
        ensureChannel(context, false);
    }

    static void ensureChannel(Context context, boolean rinomina) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return;
        final NotificationManager manager = context.getSystemService(NotificationManager.class);
        if (manager == null || (!rinomina && manager.getNotificationChannel(CHANNEL_ID) != null)) return;
        // `rinomina` solo da `TalosNotificationCentre.refreshNames` (lingua dell'app); gli altri creano soltanto se manca (N0, D-N0-6).
        final NotificationChannel channel = new NotificationChannel(
                CHANNEL_ID, context.getString(R.string.talos_canale_in_corso_nome), NotificationManager.IMPORTANCE_LOW);
        channel.setDescription(context.getString(R.string.talos_canale_in_corso_descrizione));
        // LOW, and no sound or vibration: this reports work, it does not
        // interrupt. A notification that buzzes for every long answer is one the
        // user turns off, and then they cannot see the work at all.
        channel.setSound(null, null);
        channel.enableVibration(false);
        channel.setShowBadge(false);
        manager.createNotificationChannel(channel);
    }

    /** `parole`: titolo, testo e pagina del titolare; `null` quando se n'è già andato, e allora la notifica sta per sparire. */
    static Notification build(Context context, String[] parole) {
        final int genere = R.string.talos_canale_in_corso_nome;
        final String[] mostrate = parole == null
                ? new String[] { context.getString(R.string.talos_sveglia_pubblica_titolo), context.getString(genere) }
                : TalosNotificaAspetto.parole(context, parole[0], parole[1], genere);
        final String title = mostrate[0];
        final String text = mostrate[1];
        final String rotta = parole == null ? null : parole[2];

        return new NotificationCompat.Builder(context, CHANNEL_ID)
                .setContentTitle(title)
                .setContentText(text)
                .setSmallIcon(TalosNotificaAspetto.ICONA)
                .setContentIntent(TalosNotificaAspetto.apri(context, NOTIFICATION_ID, rotta, false))
                .setVisibility(NotificationCompat.VISIBILITY_PRIVATE)
                .setPublicVersion(TalosNotificaAspetto.pubblica(context, CHANNEL_ID, R.string.talos_canale_in_corso_nome))
                .setOngoing(true)
                .setSilent(true)
                .setPriority(NotificationCompat.PRIORITY_LOW)
                .setForegroundServiceBehavior(NotificationCompat.FOREGROUND_SERVICE_IMMEDIATE)
                .build();
    }
}
