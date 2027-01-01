package ai.talos;

import org.json.JSONObject;

import java.util.Calendar;
import java.util.Collection;
import java.util.TimeZone;

/** Le regole delle attività che partono da sole, senza Android: così si provano da sole. */
final class TalosTaskRules {

    static final int NESSUN_NUMERO = -1;

    /** Oltre questo ritardo non parte più: è «non partita». Lo stesso limite di `TROPPO_TARDI_MS` in taskSchedules.ts. */
    static final long TROPPO_TARDI_MS = 6 * 60 * 60 * 1000L;

    /** Quante volte si prova prima di dire che non è riuscita: senza un tetto un modello che non si apre riprova per sempre. */
    static final int TENTATIVI = 3;

    private TalosTaskRules() {}

    /**
     * Un numero libero, per il lavoro di Android e per la sua notifica. ⛔ Si sceglie una volta e si salva con l'attività:
     * ricavarlo dal nome (`hash % 1000`) ne dava lo stesso a due attività, e la seconda toglieva la prima senza dirlo.
     */
    static int number(String id, Collection<Integer> presi) {
        int primo = TalosNotificationIds.task(id);
        int quanti = TalosNotificationIds.TASKS[1] - TalosNotificationIds.TASKS[0] + 1;
        for (int salto = 0; salto < quanti; salto++) {
            int numero = TalosNotificationIds.TASKS[0] + (primo - TalosNotificationIds.TASKS[0] + salto) % quanti;
            if (!presi.contains(numero)) return numero;
        }
        return NESSUN_NUMERO;
    }

    /**
     * La prossima volta dopo `from`, o 0 se non ce n'è. La stessa regola di `talosNextRunAt` in schedule.ts: l'ora è quella
     * dell'orologio (anche quando cambia l'ora legale), 0 è domenica, «ogni tanto» si conta da quando è finita.
     */
    static long next(long from, String kind, String at, int[] days, int minutes, TimeZone zone) {
        if ("interval".equals(kind)) return minutes > 0 ? from + minutes * 60_000L : 0L;
        boolean settimanale = "weekly".equals(kind);
        if (!settimanale && !"daily".equals(kind)) return 0L;
        if (at == null || !at.matches("([01]?\\d|2[0-3]):[0-5]\\d")) return 0L;
        String[] parti = at.split(":");
        for (int salto = 0; salto <= 7; salto++) {
            Calendar giorno = Calendar.getInstance(zone);
            giorno.setTimeInMillis(from);
            giorno.add(Calendar.DAY_OF_MONTH, salto);
            giorno.set(Calendar.HOUR_OF_DAY, Integer.parseInt(parti[0]));
            giorno.set(Calendar.MINUTE, Integer.parseInt(parti[1]));
            giorno.set(Calendar.SECOND, 0);
            giorno.set(Calendar.MILLISECOND, 0);
            if (settimanale && !contiene(days, giorno.get(Calendar.DAY_OF_WEEK) - Calendar.SUNDAY)) continue;
            // La notte in cui torna l'ora solare la stessa ora c'è due volte: vale la prima, come in schedule.ts, o girerebbe due volte.
            Calendar prima = (Calendar) giorno.clone();
            prima.setTimeInMillis(giorno.getTimeInMillis() - zone.getDSTSavings());
            if (prima.get(Calendar.HOUR_OF_DAY) == giorno.get(Calendar.HOUR_OF_DAY)
                    && prima.get(Calendar.MINUTE) == giorno.get(Calendar.MINUTE)) giorno = prima;
            if (giorno.getTimeInMillis() > from) return giorno.getTimeInMillis();
        }
        return 0L;
    }

    /**
     * La risposta senza il ragionamento, che non va né nella notifica né nella pagina. `separata` è il JSON di `parseReply`;
     * se manca o è storto resta il testo grezzo. Il parser non toglie tutto: un ragionamento può restare senza il tag che lo
     * apre (è già nella domanda) o senza quello che lo chiude (la risposta è finita prima). Vuota vuol dire «nessun risultato».
     */
    static String answer(String grezza, String separata) {
        String testo = grezza == null ? "" : grezza;
        try {
            testo = new JSONObject(separata).optString("content", "");
        } catch (Exception senzaParser) {
            // Resta la grezza: si pulisce qui sotto.
        }
        testo = testo.replaceAll("(?is)<think>.*?</think>", "");
        testo = testo.replaceAll("(?is)^.*</think>", "");
        return testo.replaceAll("(?is)<think>.*$", "").trim();
    }

    static boolean tooLate(long previsto, long adesso) {
        return adesso - previsto > TROPPO_TARDI_MS;
    }

    private static boolean contiene(int[] giorni, int giorno) {
        if (giorni != null) for (int uno : giorni) if (uno == giorno) return true;
        return false;
    }
}
