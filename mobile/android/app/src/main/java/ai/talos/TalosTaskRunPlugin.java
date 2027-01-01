package ai.talos;

import android.app.NotificationManager;
import android.app.job.JobInfo;
import android.app.job.JobScheduler;
import android.content.Context;
import android.service.notification.StatusBarNotification;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import org.json.JSONException;

import java.util.HashSet;
import java.util.List;
import java.util.Set;

/**
 * Le attività che si eseguono da sole: da qui si programmano e si tolgono.
 *
 * <h2>Perché JobScheduler e non WorkManager</h2>
 *
 * Non per gusto: perché **questo progetto ha già un lavoro durevole in
 * background che funziona** — i download dei modelli, con il loro registro che
 * sopravvive alla morte del processo ({@link TalosModelTransferJob}). Aggiungere
 * WorkManager vorrebbe dire una seconda dipendenza e un secondo scheduler che
 * fanno la stessa cosa in due modi, e la prima volta che uno dei due si comporta
 * diversamente nessuno saprà quale guardare.
 *
 * <h2>⛔ Il vincolo che l'interfaccia deve dire prima, non dopo</h2>
 *
 * Con il blocco dell'app **acceso** qui non si programma niente. Il database è
 * cifrato con una chiave avvolta dal PIN, senza recupero: un lavoro che parte
 * alle sette del mattino non ha modo di chiederlo. Chi protegge tutto accetta
 * che «tutto» comprenda anche il lavoro automatico, e va detto quando si crea
 * l'attività — non scoperto la mattina in cui non è arrivata.
 *
 * Il lato JavaScript non chiama {@code schedule} quando il blocco è acceso, e
 * {@code clear} viene chiamato nel momento in cui il blocco si accende: una
 * copia leggibile senza PIN sopravvissuta all'accensione del blocco
 * smentirebbe la promessa.
 */
@CapacitorPlugin(name = "TalosTaskRun")
public class TalosTaskRunPlugin extends Plugin {

    /**
     * ⛔ Col Keystore che non risponde l'app riceve un rifiuto e riprova: un'eccezione che uscisse da qui la chiuderebbe, e un
     * elenco vuoto le farebbe credere che non c'è niente di programmato.
     */
    private static void colDeposito(PluginCall call, Runnable lavoro) {
        try {
            lavoro.run();
        } catch (TalosTaskStore.Occupato occupato) {
            call.reject("TALOS_TASK_STORE_BUSY");
        }
    }

    @PluginMethod
    public void schedule(PluginCall call) {
        colDeposito(call, () -> programma(call));
    }

    private void programma(PluginCall call) {
        final String id = call.getString("id");
        String modelPath = call.getString("modelPath");
        String instruction = call.getString("instruction");
        if (id == null || id.isEmpty() || modelPath == null || modelPath.isEmpty()
                || instruction == null || instruction.isEmpty()) {
            call.reject("TALOS_TASK_INCOMPLETE");
            return;
        }
        final long runAt = call.getLong("nextRunAtMillis", 0L);
        if (runAt <= 0L) {
            call.reject("TALOS_TASK_NO_TIME");
            return;
        }
        final Context context = getContext();
        final TalosTaskStore.Entry nuova = new TalosTaskStore.Entry(
                id, runAt, modelPath, instruction, call.getString("title", ""), "",
                Boolean.TRUE.equals(call.getBoolean("onlyIfChanged", false)));
        nuova.repeatKind = call.getString("repeatKind", "");
        nuova.repeatAt = call.getString("repeatAt", "");
        nuova.repeatMinutes = call.getInt("repeatMinutes", 0);
        JSArray giorni = call.getArray("repeatDays", new JSArray());
        nuova.repeatDays = new int[giorni.length()];
        for (int i = 0; i < nuova.repeatDays.length; i++) nuova.repeatDays[i] = giorni.optInt(i, -1);
        if (nuova.repeats() && nuova.nextAfter(runAt) <= 0L) {
            // Una ripetizione che non si sa calcolare girerebbe una volta e poi mai più, in silenzio.
            call.reject("TALOS_TASK_BAD_REPEAT");
            return;
        }

        final Set<Integer> esposte = notificheEsposte(context);
        final TalosTaskStore.Entry[] prima = new TalosTaskStore.Entry[1];
        final boolean[] pieno = new boolean[1];
        boolean scritta = TalosTaskStore.update(context, (state) -> {
            prima[0] = state.find(id);
            pieno[0] = !state.place(nuova, esposte);
            return !pieno[0];
        });
        if (!scritta) {
            call.reject(pieno[0] ? "TALOS_TASK_TOO_MANY" : "TALOS_TASK_NOT_SAVED");
            return;
        }

        String rifiuto = TalosTaskRunJob.arma(context, nuova);
        if (rifiuto != null) {
            // Com'era prima: un'attività che Android non ha preso non resta scritta come programmata.
            TalosTaskStore.update(context, (state) -> {
                state.entries.removeIf((entry) -> entry.id.equals(id));
                if (prima[0] != null) state.entries.add(prima[0]);
                return true;
            });
            call.reject("TALOS_TASK_REFUSED", rifiuto);
            return;
        }
        JSObject result = new JSObject();
        result.put("scheduled", true);
        result.put("inMillis", Math.max(0L, runAt - System.currentTimeMillis()));
        call.resolve(result);
    }

    /**
     * ⛔ Riesce anche se il deposito non si apre o non si scrive: senza il suo lavoro in Android un'attività non parte. La riga
     * rimasta lì la toglie l'app quando il deposito risponde di nuovo, perché non trova più la sua attività.
     */
    @PluginMethod
    public void cancel(PluginCall call) {
        final String id = call.getString("id");
        if (id == null || id.isEmpty()) {
            call.resolve();
            return;
        }
        try {
            TalosTaskStore.update(getContext(), (state) -> state.entries.removeIf((entry) -> entry.id.equals(id)));
        } catch (TalosTaskStore.Occupato occupato) {
            // Basta togliere il lavoro, qui sotto.
        }
        JSObject result = new JSObject();
        result.put("cancelled", TalosTaskRunJob.disarma(getContext(), id));
        call.resolve(result);
    }

    /** Le partenze si erano rotte e sono ripartite da capo: risponde sì una volta sola, a chi lo sta per dire alla persona. */
    @PluginMethod
    public void takeRestarted(PluginCall call) {
        JSObject result = new JSObject();
        result.put("restarted", TalosTaskStore.takeRestarted(getContext()));
        call.resolve(result);
    }

    /**
     * Tutto via: si chiama quando il blocco dell'app viene ACCESO.
     *
     * ⛔ Non è una pulizia opzionale. Da quel momento la promessa è che senza il
     * PIN non si legga nulla, e una copia che il sistema può aprire da solo la
     * contraddirebbe. Vale anche per i risultati già scritti in una notifica.
     */
    @PluginMethod
    public void clearAll(PluginCall call) {
        Context context = getContext();
        synchronized (TalosTaskStore.class) {
            TalosTaskStore.clear(context);
            NotificationManager notifiche = context.getSystemService(NotificationManager.class);
            if (notifiche != null) for (int numero : notificheEsposte(context)) notifiche.cancel(numero);
        }
        JobScheduler scheduler = context.getSystemService(JobScheduler.class);
        if (scheduler != null) {
            // Dai lavori di Android e non dal deposito: così se ne va anche uno rimasto senza la sua riga.
            for (JobInfo lavoro : scheduler.getAllPendingJobs()) {
                if (TalosTaskRunJob.class.getName().equals(lavoro.getService().getClassName())) scheduler.cancel(lavoro.getId());
            }
        }
        call.resolve();
    }

    /** Cosa è programmato adesso — per mostrarlo, e per provarlo. */
    @PluginMethod
    public void scheduled(PluginCall call) {
        colDeposito(call, () -> elenca(call));
    }

    private void elenca(PluginCall call) {
        JobScheduler scheduler = getContext().getSystemService(JobScheduler.class);
        JSArray rows = new JSArray();
        for (TalosTaskStore.Entry entry : TalosTaskStore.read(getContext())) {
            JSObject row = new JSObject();
            row.put("id", entry.id);
            row.put("nextRunAtMillis", entry.nextRunAtMillis);
            row.put("title", entry.title);
            row.put("onlyIfChanged", entry.onlyIfChanged);
            // ⛔ L'istruzione NON esce di qui. È contenuto personale, e chi
            // chiede «cosa è programmato» vuole sapere quando, non cosa.
            row.put("hasResult", entry.lastResultHash != null && !entry.lastResultHash.isEmpty());
            row.put("running", TalosTaskRunJob.running(entry.id));
            row.put("armed", scheduler != null && scheduler.getPendingJob(entry.number) != null);
            row.put("startedAt", entry.startedAt);
            rows.put(row);
        }
        JSObject result = new JSObject();
        result.put("tasks", rows);
        call.resolve(result);
    }

    /** Com'è andata mentre TALOS era chiuso. Restano qui finché l'app non dice di averli messi al sicuro. */
    @PluginMethod
    public void outcomes(PluginCall call) {
        colDeposito(call, () -> racconta(call));
    }

    private void racconta(PluginCall call) {
        JSArray rows = new JSArray();
        for (TalosTaskStore.Outcome outcome : TalosTaskStore.outcomes(getContext())) {
            JSObject row = new JSObject();
            row.put("key", outcome.key());
            row.put("id", outcome.id);
            row.put("ranAtMillis", outcome.ranAtMillis);
            row.put("text", outcome.text);
            row.put("ok", outcome.reason.isEmpty());
            if (!outcome.reason.isEmpty()) row.put("reason", outcome.reason);
            rows.put(row);
        }
        JSObject result = new JSObject();
        result.put("outcomes", rows);
        call.resolve(result);
    }

    @PluginMethod
    public void forgetOutcomes(PluginCall call) {
        colDeposito(call, () -> dimentica(call));
    }

    private void dimentica(PluginCall call) {
        final List<String> chiavi;
        try {
            chiavi = call.getArray("keys", new JSArray()).toList();
        } catch (JSONException storte) {
            call.reject("TALOS_TASK_INCOMPLETE");
            return;
        }
        boolean[] cera = new boolean[1];
        boolean tolti = TalosTaskStore.update(getContext(), (state) ->
                cera[0] = state.outcomes.removeIf((outcome) -> chiavi.contains(outcome.key())));
        if (cera[0] && !tolti) call.reject("TALOS_TASK_NOT_SAVED");
        else call.resolve();
    }

    private static Set<Integer> notificheEsposte(Context context) {
        Set<Integer> numeri = new HashSet<>();
        NotificationManager notifiche = context.getSystemService(NotificationManager.class);
        if (notifiche == null) return numeri;
        for (StatusBarNotification una : notifiche.getActiveNotifications()) {
            int numero = una.getId();
            if (numero >= TalosNotificationIds.TASKS[0] && numero <= TalosNotificationIds.TASKS[1]) numeri.add(numero);
        }
        return numeri;
    }
}
