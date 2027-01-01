package ai.talos;

import android.app.job.JobInfo;
import android.app.job.JobParameters;
import android.app.job.JobScheduler;
import android.app.job.JobService;
import android.content.ComponentName;
import android.content.Context;
import android.os.PersistableBundle;

import java.security.MessageDigest;
import java.util.Map;
import java.util.concurrent.Callable;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.locks.ReentrantLock;

/**
 * L'attività che si esegue da sola, all'ora giusta, con l'app chiusa.
 *
 * <h2>Perché è il pezzo che vale</h2>
 *
 * È la cosa che i concorrenti non fanno. «Pianificare» di ChatGPT gira su un
 * server, non può toccare il telefono, arriva al massimo una volta all'ora e
 * **va in letargo** se non apri l'app per un po'. Qui il lavoro è sul
 * dispositivo: il modello è già sul disco, il tempo lo decide il sistema, e non
 * c'è un abbonamento che conti quante attività puoi avere.
 *
 * <h2>Il vincolo che ha deciso la forma</h2>
 *
 * ⛔ Un `JobService` normale ha circa **dieci minuti** per finire. Si potrebbe
 * chiedere di più con un servizio in primo piano — e da Android 15 tutti i
 * servizi in primo piano dell'app si dividono **sei ore**, mentre da Android 16
 * un lavoro lungo può consumare la quota dell'app. Cioè: chiedere di più costa
 * a tutto il resto, download compresi.
 *
 * Quindi non si chiede di più: si **sta dentro**. Il tetto di token è calcolato
 * per finire comodamente in quella finestra, e un'attività che non ci sta viene
 * troncata e lo dice, invece di far pagare la sua lunghezza a tutta l'app.
 *
 * <h2>Niente WebView</h2>
 *
 * Questo lavoro gira nel processo dell'app ma **senza interfaccia**: la WebView
 * non esiste, e chiederle qualcosa significherebbe aspettare che qualcuno apra
 * l'app — cioè non essere automatici. Il modello si apre da qui, con lo stesso
 * motore della chat, e il testo prodotto viene messo da parte per quando
 * qualcuno tornerà.
 */
public class TalosTaskRunJob extends JobService {

    /**
     * Il tetto di token per un'attività automatica.
     *
     * MISURATO sul OnePlus Pad 3 con Qwen3-1.7B-Q8_0: circa 26 token al secondo
     * in generazione. 512 token sono quindi una ventina di secondi, più il
     * caricamento del modello e il prefill — largamente dentro i dieci minuti,
     * anche su un telefono tre volte più lento.
     *
     * Non è una preferenza estetica: è il numero che tiene l'attività dentro la
     * finestra economica del sistema invece di farla pagare a tutto il resto.
     */
    private static final int MAX_TOKENS = 512;

    /**
     * Quanto dopo l'ora il sistema può ancora scegliere il momento.
     *
     * Un `JobScheduler` non promette la puntualità al secondo — e non serve:
     * un'attività che riassume le notizie del mattino non cambia se arriva alle
     * 7:00 o alle 7:03. La puntualità esatta costerebbe `USE_EXACT_ALARM`, che
     * ha senso chiedere per una sveglia e non per questo.
     */
    private static final long FINESTRA_MS = 5 * 60 * 1000L;

    /** Le corse vive, per attività. Statico: il servizio nasce e muore col lavoro, il processo resta quello dell'app. */
    private static final Map<String, Corsa> CORSE = new ConcurrentHashMap<>();

    /** Una corsa: Android la può fermare, e allora si ferma anche il modello invece di farlo scrivere a vuoto. */
    static final class Corsa {
        private static final ReentrantLock MODELLO = new ReentrantLock(true);
        private boolean fermata;
        private TalosLlamaEngine motore;

        /**
         * ⛔ Un modello alla volta. Due attività allo stesso minuto ne aprivano due, e Android chiude l'app che finisce la
         * memoria. Il lucchetto copre da prima di aprire a dopo aver chiuso; chi viene fermato mentre aspetta non parte.
         */
        <T> T daSola(Callable<T> lavoro, T interrotta) throws Exception {
            MODELLO.lock();
            try {
                return fermata() ? interrotta : lavoro.call();
            } finally {
                try { chiude(); } finally { MODELLO.unlock(); }
            }
        }

        synchronized boolean fermata() {
            return fermata;
        }

        synchronized void ferma() {
            fermata = true;
            if (motore != null) motore.cancel();
        }

        synchronized void apre(TalosLlamaEngine aperto) {
            motore = aperto;
        }

        /** Chiudere e fermare si escludono: un `cancel` su un motore già chiuso toccherebbe memoria resa. */
        synchronized void chiude() {
            if (motore != null) motore.close();
            motore = null;
        }
    }

    static boolean running(String id) {
        return CORSE.containsKey(id);
    }

    /**
     * Mette in mano ad Android la prossima volta di un'attività.
     *
     * ⛔ Un rifiuto del sistema NON deve uccidere l'applicazione. MISURATO il 2026-08-06: `setPersisted(true)` senza
     * `RECEIVE_BOOT_COMPLETED` lancia, e l'eccezione ha portato giù il processo con l'app in primo piano. Qui passano regole
     * che cambiano da una versione di Android all'altra: il rifiuto torna a chi chiama, che lo dice alla persona.
     *
     * @return null se Android l'ha preso, altrimenti il motivo.
     */
    static String arma(Context context, TalosTaskStore.Entry entry) {
        JobScheduler scheduler = context.getSystemService(JobScheduler.class);
        if (scheduler == null) return "TALOS_TASK_NO_SCHEDULER";
        PersistableBundle extras = new PersistableBundle();
        extras.putString("taskId", entry.id);
        long ritardo = Math.max(0L, entry.nextRunAtMillis - System.currentTimeMillis());
        try {
            int esito = scheduler.schedule(new JobInfo.Builder(
                    entry.number, new ComponentName(context, TalosTaskRunJob.class))
                    .setMinimumLatency(ritardo)
                    .setOverrideDeadline(ritardo + FINESTRA_MS)
                    // Sopravvive al riavvio: un'attività dimenticata perché il
                    // telefono si è spento nella notte è un'attività che non ci si
                    // fida più a programmare.
                    .setPersisted(true)
                    .setExtras(extras)
                    .build());
            return esito == JobScheduler.RESULT_SUCCESS ? null : "TALOS_TASK_REFUSED";
        } catch (RuntimeException rifiutata) {
            return rifiutata.getMessage() == null ? "TALOS_TASK_REFUSED" : rifiutata.getMessage();
        }
    }

    /**
     * Toglie da Android ogni lavoro di quell'attività, e ferma il modello se sta già scrivendo. ⛔ Si guarda fra i lavori e non
     * nel deposito: eliminare deve riuscire anche quando il deposito non si apre.
     *
     * @return vero se ad Android non ne resta nessuno.
     */
    static boolean disarma(Context context, String id) {
        Corsa corsa = CORSE.get(id);
        if (corsa != null) corsa.ferma();
        JobScheduler scheduler = context.getSystemService(JobScheduler.class);
        if (scheduler == null) return false;
        for (JobInfo lavoro : scheduler.getAllPendingJobs()) if (eDi(lavoro, id)) scheduler.cancel(lavoro.getId());
        for (JobInfo lavoro : scheduler.getAllPendingJobs()) if (eDi(lavoro, id)) return false;
        return true;
    }

    private static boolean eDi(JobInfo lavoro, String id) {
        return TalosTaskRunJob.class.getName().equals(lavoro.getService().getClassName())
                && id.equals(lavoro.getExtras().getString("taskId"));
    }

    @Override
    public boolean onStartJob(JobParameters params) {
        final Context context = getApplicationContext();
        final String id = params.getExtras() == null ? null : params.getExtras().getString("taskId");
        if (id == null || id.isEmpty()) return false;

        final Corsa corsa = new Corsa();
        CORSE.put(id, corsa);
        new Thread(() -> {
            boolean riprovare = false;
            TalosTaskStore.Entry ripetuta = null;
            try {
                Esito esito = corsa.daSola(() -> esegui(context, id, params.getJobId(), corsa), Esito.DA_RIPROVARE);
                riprovare = esito.riprovare;
                ripetuta = esito.ripetuta;
            } catch (Throwable caduta) {
                // Un'eccezione che risalisse da qui ucciderebbe il processo dell'app mentre nessuno guarda. Si riprova, e i
                // tentativi hanno un tetto: all'ultimo l'attività dice che non è riuscita.
                riprovare = true;
            } finally {
                CORSE.remove(id, corsa);
            }
            // La volta dopo usa lo stesso numero, quindi sostituisce questo lavoro: per ultima, quando non c'è più niente da fermare.
            // Se Android la rifiuta resta nel deposito senza lavoro, e TALOS la rimette in fila (o lo dice) quando si apre.
            if (ripetuta != null) arma(context, ripetuta);
            jobFinished(params, riprovare);
        }, "talos-task-" + id).start();
        return true;
    }

    @Override
    public boolean onStopJob(JobParameters params) {
        // Il sistema si è ripreso lo slot. Si riproverà: l'attività non è
        // fallita, è stata interrotta, e le due cose non si dicono uguali.
        String id = params.getExtras() == null ? null : params.getExtras().getString("taskId");
        Corsa corsa = id == null ? null : CORSE.get(id);
        if (corsa == null) return false;
        corsa.ferma();
        return true;
    }

    private static final class Esito {
        static final Esito FINITA = new Esito(false, null);
        static final Esito DA_RIPROVARE = new Esito(true, null);
        final boolean riprovare;
        final TalosTaskStore.Entry ripetuta;

        Esito(boolean riprovare, TalosTaskStore.Entry ripetuta) {
            this.riprovare = riprovare;
            this.ripetuta = ripetuta;
        }
    }

    private static Esito esegui(Context context, String id, int numero, Corsa corsa) {
        final long partita = System.currentTimeMillis();
        final TalosTaskStore.Entry[] presa = new TalosTaskStore.Entry[1];
        boolean scritta = TalosTaskStore.update(context, (state) -> (presa[0] = state.begin(id, numero, partita)) != null);
        final TalosTaskStore.Entry entry = presa[0];
        if (entry == null) return Esito.FINITA;
        if (!scritta) return Esito.DA_RIPROVARE;
        String ferma = entry.stop();
        if (ferma != null) return chiudi(context, entry, "", ferma);

        /*
         * ⛔ Un file che non è un modello non si apre nemmeno.
         *
         * Lo stesso controllo del selettore: un proiettore multimodale è un
         * GGUF valido con cui non si parla. E un modello tolto intanto si dice,
         * invece di fallire ogni giorno alla stessa ora senza un perché.
         */
        if (!TalosLlamaEngine.isConversational(entry.modelPath)) return chiudi(context, entry, "", "model");

        TalosLlamaEngine engine = TalosLlamaEngine.open(
                context, entry.modelPath, 4, 4096, 0, false);
        if (engine == null) {
            // Memoria occupata, quantizzazione non supportata: la prima cambia da sola, quindi si riprova, ma non per sempre.
            return entry.tries >= TalosTaskRules.TENTATIVI ? chiudi(context, entry, "", "failed") : Esito.DA_RIPROVARE;
        }
        corsa.apre(engine);
        if (corsa.fermata()) return Esito.DA_RIPROVARE;

        String risultato = null;
        String prompt = engine.chatPrompt(
                new String[] { "user" },
                new String[] { entry.instruction },
                null,
                false);
        String separata = null;
        if (prompt != null && !prompt.isEmpty()) {
            risultato = engine.generateBlocking(prompt, MAX_TOKENS, TalosLlamaEngine.Mode.CHAT);
            // Prima di chiudere: il formato in cui parla questo modello lo sa il motore aperto.
            if (risultato != null && !corsa.fermata()) separata = engine.parseReply(risultato);
        }
        // I gigabyte tornano SUBITO: tenere un modello aperto dopo aver finito è
        // il modo migliore per farsi uccidere il processo, o per far uccidere qualcos'altro.
        corsa.chiude();
        // Fermata a metà: quello che ha scritto è un pezzo, non il risultato.
        if (corsa.fermata()) return Esito.DA_RIPROVARE;
        String risposta = TalosTaskRules.answer(risultato, separata);
        return chiudi(context, entry, risposta, risposta.isEmpty() ? "failed" : "");
    }

    /**
     * La fine di una volta: il risultato si salva SEMPRE nell'attività, anche con le notifiche spente e anche quando non è
     * cambiato niente; la notifica è un di più. Una volta sola: si toglie. Ripetuta: si prepara la prossima.
     */
    private static Esito chiudi(Context context, TalosTaskStore.Entry corsa, String testo, String motivo) {
        final boolean riuscita = motivo.isEmpty();
        final String impronta = riuscita ? impronta(testo) : "";
        final TalosTaskStore.Entry[] ripetuta = new TalosTaskStore.Entry[1];
        // Lo stesso lucchetto del deposito: se intanto si accende il blocco, la notifica non può uscire dopo che è stato svuotato.
        synchronized (TalosTaskStore.class) {
            boolean salvata = TalosTaskStore.update(context, (state) -> {
                if (!state.end(corsa, testo, motivo, impronta, System.currentTimeMillis())) return false;
                ripetuta[0] = state.find(corsa.id);
                return true;
            });
            if (!salvata) {
                // Tolta: finita qui. Non scritta sul disco: si riprova, il tetto dei tentativi vale anche per questo.
                return new Esito(TalosTaskStore.read(context).stream().anyMatch((entry) ->
                        entry.id.equals(corsa.id) && entry.startedAt == corsa.startedAt), null);
            }
            /*
             * `onlyIfChanged`: un'attività che dice ogni mattina la stessa cosa insegna a ignorare le sue notifiche, e da
             * quel momento non serve più a niente. Si confronta l'impronta, non il testo.
             */
            if (!(riuscita && corsa.onlyIfChanged && impronta.equals(corsa.lastResultHash) && !impronta.isEmpty())) {
                final boolean mancata = "missed".equals(motivo);
                // Riga 343 (revisione G): il testo del modello esce senza i segni del markdown; un'attività fallita non è un lavoro concluso.
                final int genere = riuscita ? R.string.talos_canale_finiti_nome
                        : mancata ? R.string.talos_attivita_mancata_pubblica : R.string.talos_attivita_errore_pubblica;
                final String pulito = riuscita ? TalosNotificaTesto.senzaMarkdown(testo) : context.getString(mancata
                        ? R.string.talos_attivita_non_partita
                        : "model".equals(motivo) ? R.string.talos_attivita_senza_modello : R.string.talos_attivita_non_riuscita);
                avvisa(context, corsa, pulito.isEmpty() ? context.getString(genere) : pulito, genere);
            }
        }
        return new Esito(false, ripetuta[0]);
    }

    private static void avvisa(Context context, TalosTaskStore.Entry entry, String testo, int genere) {
        try {
            TalosDoneNotification.post(
                    context,
                    // Il numero salvato con l'attività: due attività non si coprono la notifica a vicenda.
                    entry.number,
                    entry.title == null || entry.title.isEmpty() ? context.getString(R.string.talos_attivita_senza_titolo) : entry.title,
                    testo,
                    // Dove porta il tocco: l'attività che l'ha prodotto. Una
                    // notifica che apre la schermata iniziale fa ricominciare la
                    // ricerca di ciò che aveva appena annunciato.
                    "/tasks/" + entry.id,
                    genere);
        } catch (RuntimeException rifiutata) {
            // Il risultato è già salvato: senza la notifica lo si trova nell'attività.
        }
    }

    private static String impronta(String testo) {
        try {
            MessageDigest digest = MessageDigest.getInstance("SHA-256");
            byte[] somma = digest.digest(testo.trim().getBytes("UTF-8"));
            StringBuilder fuori = new StringBuilder();
            for (byte b : somma) fuori.append(String.format("%02x", b));
            return fuori.toString();
        } catch (Exception impossibile) {
            // Senza impronta ogni esito conta come cambiato: si notifica di
            // più, che è l'errore innocuo dei due.
            return "";
        }
    }
}
