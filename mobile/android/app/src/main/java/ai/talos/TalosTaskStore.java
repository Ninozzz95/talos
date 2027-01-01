package ai.talos;

import android.content.Context;
import android.content.SharedPreferences;
import android.os.Build;
import android.os.SystemClock;
import android.os.UserManager;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyPermanentlyInvalidatedException;
import android.security.keystore.KeyProperties;
import android.util.Base64;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.security.KeyStore;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import java.util.TimeZone;

import javax.crypto.BadPaddingException;
import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;

/**
 * Le attività da eseguire, in un posto che un lavoro in background può leggere.
 *
 * <h2>Perché non basta il database</h2>
 *
 * ⛔ Il database di TALOS è cifrato con una chiave avvolta dal PIN, e il PIN
 * esiste soltanto nella testa di chi lo ha scelto — senza recupero, per
 * decisione dell'owner. Un lavoro che parte alle sette del mattino non ha modo
 * di chiederglielo.
 *
 * Quindi un'attività che deve girare quando nessuno guarda non può vivere solo
 * lì dentro. Ne serve una copia dove il sistema può arrivare da solo.
 *
 * <h2>Ma nemmeno in chiaro</h2>
 *
 * «Riassumi le mie note sul referto» è contenuto personale quanto una chat.
 * Metterlo in un file leggibile per comodità smentirebbe la promessa dell'app.
 *
 * Quindi si cifra con una chiave dell'**Android Keystore** che appartiene a
 * questa app: hardware-backed dove il telefono lo permette, e che non lascia
 * mai il processo. È la stessa posizione in cui vive già la chiave del database
 * **quando il blocco è spento** — cioè la postura di sicurezza non cambia, si
 * estende a un secondo contenitore.
 *
 * <h2>⛔ E quando il blocco è ACCESO</h2>
 *
 * Non si scrive niente qui. Con il blocco acceso la promessa è che senza il PIN
 * non si legge nulla, e una copia leggibile dal Keystore la contraddirebbe.
 * L'attività resta nel database e viene eseguita al primo sblocco: chi decide di
 * proteggere tutto accetta che «tutto» comprenda anche il lavoro automatico.
 * Sta al lato JavaScript non chiamare qui quando il blocco è acceso, e
 * all'interfaccia dirlo prima invece che dopo.
 */
final class TalosTaskStore {

    private static final String KEYSTORE = "AndroidKeyStore";
    private static final String KEY_ALIAS = "talos.tasks.v1";
    private static final String TRANSFORMATION = "AES/GCM/NoPadding";
    private static final int TAG_BITS = 128;
    private static final String PREFS = "talos.tasks";
    private static final String ENTRIES = "entries";
    private static final String OUTCOMES = "outcomes";
    /** In chiaro accanto al deposito: quante volte la chiave ha detto di no, e se si è dovuto ripartire. Niente di personale. */
    private static final String REFUSALS = "refusals";
    private static final String FIRST_REFUSAL = "firstRefusal";
    private static final String LAST_REFUSAL = "lastRefusal";
    private static final String RESTARTED = "restarted";
    /** Quanti esiti aspettano che TALOS si apra: oltre, se ne vanno i più vecchi. */
    private static final int ESITI_TENUTI = 100;

    /** Un'attività programmata, con tutto ciò che serve a eseguirla da sola. */
    static final class Entry {
        final String id;
        final String modelPath;
        final String instruction;
        final String title;
        /**
         * L'impronta dell'ultimo risultato.
         *
         * ⛔ Serve a `onlyIfChanged`, che è la risposta al difetto più citato di
         * «Pianificare» di ChatGPT: notifiche ripetute e inutili. Si conserva
         * l'impronta e non il testo perché per rispondere «è cambiato?» basta
         * il confronto, e tenere meno è sempre meglio.
         */
        String lastResultHash;
        final boolean onlyIfChanged;
        /** Il lavoro di Android e la notifica: scelto libero una volta, poi resta suo. */
        int number;
        long nextRunAtMillis;
        /** La ripetizione viaggia col lavoro: la volta dopo si calcola con TALOS chiuso. Vuota = una volta sola. */
        String repeatKind = "";
        String repeatAt = "";
        int[] repeatDays = new int[0];
        int repeatMinutes;
        /** Quando è partita la corsa in corso: chi finisce confronta questo, e un'attività tolta o cambiata intanto non parla. */
        long startedAt;
        int tries;

        Entry(String id, long nextRunAtMillis, String modelPath, String instruction,
              String title, String lastResultHash, boolean onlyIfChanged) {
            this.id = id;
            this.nextRunAtMillis = nextRunAtMillis;
            this.modelPath = modelPath;
            this.instruction = instruction;
            this.title = title;
            this.lastResultHash = lastResultHash;
            this.onlyIfChanged = onlyIfChanged;
            // Le righe scritte prima che il numero si salvasse usavano questa formula: il loro lavoro in Android ha ancora quello.
            this.number = TalosNotificationIds.task(id);
        }

        boolean repeats() {
            return !repeatKind.isEmpty();
        }

        /** Perché questa corsa non deve far girare il modello, o null se può. */
        String stop() {
            if (tries == 1 && TalosTaskRules.tooLate(nextRunAtMillis, startedAt)) return "missed";
            return tries > TalosTaskRules.TENTATIVI ? "failed" : null;
        }

        /** La volta dopo, contata da `from`; 0 se non ce n'è. */
        long nextAfter(long from) {
            return TalosTaskRules.next(from, repeatKind, repeatAt, repeatDays, repeatMinutes, TimeZone.getDefault());
        }

        JSONObject toJson() throws JSONException {
            JSONObject row = new JSONObject();
            row.put("id", id);
            row.put("nextRunAtMillis", nextRunAtMillis);
            row.put("modelPath", modelPath);
            row.put("instruction", instruction);
            row.put("title", title == null ? "" : title);
            row.put("lastResultHash", lastResultHash == null ? "" : lastResultHash);
            row.put("onlyIfChanged", onlyIfChanged);
            row.put("number", number);
            row.put("repeatKind", repeatKind);
            row.put("repeatAt", repeatAt);
            JSONArray giorni = new JSONArray();
            for (int giorno : repeatDays) giorni.put(giorno);
            row.put("repeatDays", giorni);
            row.put("repeatMinutes", repeatMinutes);
            row.put("startedAt", startedAt);
            row.put("tries", tries);
            return row;
        }

        static Entry fromJson(JSONObject row) {
            Entry entry = new Entry(
                    row.optString("id", ""),
                    row.optLong("nextRunAtMillis", 0L),
                    row.optString("modelPath", ""),
                    row.optString("instruction", ""),
                    row.optString("title", ""),
                    row.optString("lastResultHash", ""),
                    row.optBoolean("onlyIfChanged", false));
            entry.number = row.optInt("number", entry.number);
            entry.repeatKind = row.optString("repeatKind", "");
            entry.repeatAt = row.optString("repeatAt", "");
            JSONArray giorni = row.optJSONArray("repeatDays");
            entry.repeatDays = new int[giorni == null ? 0 : giorni.length()];
            for (int i = 0; i < entry.repeatDays.length; i++) entry.repeatDays[i] = giorni.optInt(i, -1);
            entry.repeatMinutes = row.optInt("repeatMinutes", 0);
            entry.startedAt = row.optLong("startedAt", 0L);
            entry.tries = row.optInt("tries", 0);
            return entry;
        }
    }

    /** Com'è andata una volta. Aspetta qui, cifrata, che TALOS si apra e la metta nella sua attività. */
    static final class Outcome {
        final String id;
        final long ranAtMillis;
        final String text;
        /** Vuoto se è andata bene, altrimenti `missed`, `model` o `failed`. */
        final String reason;

        Outcome(String id, long ranAtMillis, String text, String reason) {
            this.id = id;
            this.ranAtMillis = ranAtMillis;
            this.text = text;
            this.reason = reason;
        }

        String key() {
            return id + "@" + ranAtMillis;
        }
    }

    /** Il deposito intero, aperto per una modifica sola. */
    static final class State {
        final List<Entry> entries;
        final List<Outcome> outcomes;

        State(List<Entry> entries, List<Outcome> outcomes) {
            this.entries = entries;
            this.outcomes = outcomes;
        }

        Entry find(String id) {
            for (Entry entry : entries) if (entry.id.equals(id)) return entry;
            return null;
        }

        /**
         * Mette in fila un'attività. La stessa la SOSTITUISCE, col suo numero: due copie sarebbero due notifiche per un
         * lavoro solo. L'impronta resta: cambiare l'orario non è cambiare il risultato.
         *
         * @param esposte i numeri delle notifiche ancora da leggere: un'attività nuova non deve coprirle.
         * @return falso se non c'è più un numero libero.
         */
        boolean place(Entry nuova, Set<Integer> esposte) {
            Entry vecchia = find(nuova.id);
            if (vecchia != null) {
                nuova.number = vecchia.number;
                nuova.lastResultHash = vecchia.lastResultHash;
                entries.remove(vecchia);
            } else {
                Set<Integer> presi = new HashSet<>(esposte);
                for (Entry altra : entries) presi.add(altra.number);
                nuova.number = TalosTaskRules.number(nuova.id, presi);
                if (nuova.number == TalosTaskRules.NESSUN_NUMERO) return false;
            }
            return entries.add(nuova);
        }

        /**
         * Una corsa comincia. @return l'attività, o null se quel lavoro non è più il suo: tolta mentre aspettava, o rimessa
         * in fila con un altro numero.
         */
        Entry begin(String id, int numero, long adesso) {
            Entry entry = find(id);
            if (entry == null || entry.number != numero) return null;
            entry.tries++;
            entry.startedAt = adesso;
            return entry;
        }

        /**
         * Una corsa finisce: l'esito si salva sempre, poi una volta sola si toglie e una ripetuta passa alla prossima.
         *
         * @return falso se intanto è stata tolta o cambiata: quel risultato non è più di nessuno.
         */
        boolean end(Entry corsa, String testo, String motivo, String impronta, long adesso) {
            Entry entry = find(corsa.id);
            if (entry == null || entry.number != corsa.number || entry.startedAt != corsa.startedAt) return false;
            outcomes.add(new Outcome(corsa.id, corsa.startedAt, testo, motivo));
            if (motivo.isEmpty()) entry.lastResultHash = impronta;
            // Android può anticipare di qualche secondo: si conta dall'ora prevista, o la stessa volta girerebbe due volte.
            long dopo = entry.repeats() ? entry.nextAfter(Math.max(adesso, entry.nextRunAtMillis)) : 0L;
            if (dopo <= 0L) return entries.remove(entry);
            entry.nextRunAtMillis = dopo;
            entry.startedAt = 0L;
            entry.tries = 0;
            return true;
        }
    }

    /** @return falso per non scrivere niente. */
    interface Change {
        boolean apply(State state);
    }

    /** Apre ciò che è sigillato, o sigilla ciò che è aperto: nell'app è il Keystore, nelle prove è finto. */
    interface Chiave {
        String apri(String sigillato) throws Exception;
    }

    /**
     * Il Keystore adesso non risponde. ⛔ Non è un deposito vuoto: chi lo legge così ci scrive sopra e perde tutto. Quando non
     * risponderà più lo decide {@link TalosTaskKeyRules}.
     */
    static final class Occupato extends RuntimeException {
        Occupato(Exception causa) {
            super("TALOS_TASK_STORE_BUSY", causa);
        }
    }

    private TalosTaskStore() {}

    static synchronized List<Entry> read(Context context) {
        return entries(prefs(context).getString(ENTRIES, null), attenta(context, TalosTaskStore::decrypt));
    }

    static synchronized List<Outcome> outcomes(Context context) {
        return outcomes(prefs(context).getString(OUTCOMES, null), attenta(context, TalosTaskStore::decrypt));
    }

    static List<Entry> entries(String sigillate, Chiave chiave) {
        List<Entry> fuori = new ArrayList<>();
        JSONArray righe = righe(sigillate, chiave);
        for (int index = 0; index < righe.length(); index++) {
            JSONObject riga = righe.optJSONObject(index);
            Entry entry = riga == null ? null : Entry.fromJson(riga);
            if (entry != null && !entry.id.isEmpty()) fuori.add(entry);
        }
        return fuori;
    }

    static List<Outcome> outcomes(String sigillati, Chiave chiave) {
        List<Outcome> fuori = new ArrayList<>();
        JSONArray righe = righe(sigillati, chiave);
        for (int index = 0; index < righe.length(); index++) {
            JSONObject riga = righe.optJSONObject(index);
            if (riga == null || riga.optString("id", "").isEmpty()) continue;
            fuori.add(new Outcome(riga.optString("id"), riga.optLong("ranAtMillis", 0L),
                    riga.optString("text", ""), riga.optString("reason", "")));
        }
        return fuori;
    }

    private static JSONArray righe(String sigillate, Chiave chiave) {
        if (sigillate == null) return new JSONArray();
        try {
            return new JSONArray(chiave.apri(sigillate));
        } catch (BadPaddingException | JSONException | IllegalArgumentException rotto) {
            // Rotto per sempre (la chiave non è più quella, il testo è storto): si riparte vuoti, le attività stanno nel database.
            return new JSONArray();
        } catch (Exception momentaneo) {
            throw new Occupato(momentaneo);
        }
    }

    /**
     * Legge, cambia e scrive in un colpo solo. ⛔ Prima chi finiva un'attività riscriveva l'elenco letto minuti prima, e
     * una tolta o aggiunta intanto tornava com'era. Attività ed esiti stanno nella stessa scrittura: un risultato non si
     * perde fra le due.
     *
     * @return vero solo se la modifica è stata voluta ED è sul disco.
     * @throws Occupato se il deposito adesso non si legge: non si scrive niente.
     */
    static synchronized boolean update(Context context, Change change) {
        State state = new State(read(context), outcomes(context));
        if (!change.apply(state)) return false;
        try {
            JSONArray rows = new JSONArray();
            for (Entry entry : state.entries) rows.put(entry.toJson());
            JSONArray esiti = new JSONArray();
            for (Outcome outcome : state.outcomes.subList(
                    Math.max(0, state.outcomes.size() - ESITI_TENUTI), state.outcomes.size())) {
                JSONObject row = new JSONObject();
                row.put("id", outcome.id);
                row.put("ranAtMillis", outcome.ranAtMillis);
                row.put("text", outcome.text);
                row.put("reason", outcome.reason);
                esiti.put(row);
            }
            // Tutto o niente: mezzo elenco di attività è peggio di nessun elenco.
            Chiave chiave = attenta(context, TalosTaskStore::encrypt);
            String righe;
            try {
                righe = chiave.apri(rows.toString());
            } catch (TalosTaskKeyRules.Rifatta rifatta) {
                // La chiave rotta non c'è più: ciò che si stava scrivendo è ancora tutto qui, e va sotto quella nuova.
                righe = chiave.apri(rows.toString());
            }
            return prefs(context).edit()
                    .putString(ENTRIES, righe)
                    .putString(OUTCOMES, chiave.apri(esiti.toString()))
                    .commit();
        } catch (Exception refused) {
            return false;
        }
    }

    /** Tutto via, risultati compresi: il blocco è stato acceso, o l'utente ha tolto le attività. */
    static synchronized void clear(Context context) {
        prefs(context).edit().remove(ENTRIES).remove(OUTCOMES).remove(RESTARTED).commit();
    }

    /** Se il deposito è ripartito da vuoto e nessuno l'ha ancora detto alla persona. Risponde vero una volta sola. */
    static synchronized boolean takeRestarted(Context context) {
        SharedPreferences prefs = prefs(context);
        return prefs.getBoolean(RESTARTED, false) && prefs.edit().remove(RESTARTED).commit();
    }

    private static Chiave attenta(Context context, Chiave vera) {
        return TalosTaskKeyRules.attenta(vera, luogo(context), SystemClock::elapsedRealtime);
    }

    private static TalosTaskKeyRules.Luogo luogo(Context context) {
        final SharedPreferences prefs = prefs(context);
        return new TalosTaskKeyRules.Luogo() {
            @Override
            public boolean sbloccato() {
                UserManager utente = context.getSystemService(UserManager.class);
                return utente != null && utente.isUserUnlocked();
            }

            @Override
            public TalosTaskKeyRules.Storia storia() {
                return new TalosTaskKeyRules.Storia(
                        prefs.getInt(REFUSALS, 0), prefs.getLong(FIRST_REFUSAL, 0L), prefs.getLong(LAST_REFUSAL, 0L));
            }

            @Override
            public void ricorda(TalosTaskKeyRules.Storia storia) {
                prefs.edit().putInt(REFUSALS, storia.momenti)
                        .putLong(FIRST_REFUSAL, storia.primo).putLong(LAST_REFUSAL, storia.ultimo).commit();
            }

            /** Le due sole che Android dà per definitive: «permanently invalidated» e «corrupted and could not be recovered». */
            @Override
            public boolean definitivo(Throwable guasto) {
                return guasto instanceof KeyPermanentlyInvalidatedException
                        || (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU
                        && guasto instanceof android.security.KeyStoreException
                        && ((android.security.KeyStoreException) guasto).getNumericErrorCode()
                        == android.security.KeyStoreException.ERROR_KEY_CORRUPTED);
            }

            @Override
            public void butta() throws Exception {
                KeyStore store = KeyStore.getInstance(KEYSTORE);
                store.load(null);
                store.deleteEntry(KEY_ALIAS);
                SharedPreferences.Editor scrittura = prefs.edit();
                // Senza niente dentro non si è perso niente: non c'è nulla da raccontare.
                if (prefs.contains(ENTRIES) || prefs.contains(OUTCOMES)) scrittura.putBoolean(RESTARTED, true);
                scrittura.remove(ENTRIES).remove(OUTCOMES)
                        .remove(REFUSALS).remove(FIRST_REFUSAL).remove(LAST_REFUSAL).commit();
            }
        };
    }

    private static SharedPreferences prefs(Context context) {
        return context.getApplicationContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    /**
     * La chiave, o null se non c'è mai stata. ⛔ `getKey` e non `getEntry`: quello risponde null anche quando il Keystore ha un
     * guasto, e chi lo crede «non c'è» ne fa una nuova sopra; questo lancia.
     */
    private static SecretKey existingKey() throws Exception {
        KeyStore store = KeyStore.getInstance(KEYSTORE);
        store.load(null);
        return (SecretKey) store.getKey(KEY_ALIAS, null);
    }

    private static SecretKey key() throws Exception {
        SecretKey existing = existingKey();
        if (existing != null) return existing;
        KeyGenerator generator = KeyGenerator.getInstance(
                KeyProperties.KEY_ALGORITHM_AES, KEYSTORE);
        generator.init(new KeyGenParameterSpec.Builder(
                KEY_ALIAS,
                KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT)
                .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
                // ⛔ Nessuna autenticazione richiesta: se ne servisse una, un
                // lavoro che parte alle sette del mattino non potrebbe leggere
                // niente — che è esattamente ciò che questa classe esiste per
                // evitare. La protezione qui è «solo questa app, su questo
                // telefono», non «solo con un dito sul sensore».
                .setUserAuthenticationRequired(false)
                .build());
        return generator.generateKey();
    }

    private static String encrypt(String plain) throws Exception {
        Cipher cipher = Cipher.getInstance(TRANSFORMATION);
        cipher.init(Cipher.ENCRYPT_MODE, key());
        byte[] sealed = cipher.doFinal(plain.getBytes("UTF-8"));
        // Il vettore di inizializzazione viaggia col testo cifrato: non è un
        // segreto, e senza di lui il testo non si riapre.
        return Base64.encodeToString(cipher.getIV(), Base64.NO_WRAP)
                + ":" + Base64.encodeToString(sealed, Base64.NO_WRAP);
    }

    private static String decrypt(String sealed) throws Exception {
        int separator = sealed.indexOf(':');
        if (separator < 0) throw new IllegalArgumentException("malformed");
        byte[] iv = Base64.decode(sealed.substring(0, separator), Base64.NO_WRAP);
        byte[] body = Base64.decode(sealed.substring(separator + 1), Base64.NO_WRAP);
        SecretKey chiave = existingKey();
        if (chiave == null) throw new IllegalArgumentException("key lost");
        Cipher cipher = Cipher.getInstance(TRANSFORMATION);
        cipher.init(Cipher.DECRYPT_MODE, chiave, new GCMParameterSpec(TAG_BITS, iv));
        return new String(cipher.doFinal(body), "UTF-8");
    }
}
