package ai.talos;

import java.util.ArrayList;
import java.util.LinkedHashMap;

/**
 * ⛔ D1 dell'uscita 0.1.52 (Pad, 08/12/2026 20:44:15) — la contabilità di {@link TalosRunService}, senza Android.
 *
 * L'app si è chiusa con `ForegroundServiceDidNotStartInTimeException` al secondo messaggio di una sessione del Codice.
 * Ogni `startForegroundService` obbliga il servizio a chiamare `startForeground` nel SUO `onStartCommand`; se nel frattempo
 * arriva uno `stopService` (il giro è già finito: `TalosCodiceCustode.lascia` aspettava solo il lucchetto di `segui`, o
 * il JavaScript ha rilasciato), Android abbatte il servizio prima di quella chiamata e fa crollare l'app
 * (ActiveServices.bringDownServiceLocked: «Bringing down service while still waiting for start foreground»).
 * Il difetto c'era già nella 0.1.51: il codice del servizio è identico.
 *
 * ⇒ Tre regole:
 *   1. finché c'è un avvio senza il suo `onStartCommand` nessuno chiama `stopService`: si ferma il servizio da solo,
 *      DOPO aver chiamato `startForeground` (`stopSelf(startId)`);
 *   2. con il servizio già in primo piano un nuovo titolare aggiorna la notifica e basta: niente avvio nuovo, quindi
 *      niente obbligo nuovo (e niente `ForegroundServiceStartNotAllowedException` con l'app in secondo piano);
 *   3. un `startForeground` rifiutato non lascia titolari convinti di essere protetti.
 *
 * Non è sincronizzata: la usa solo {@link TalosRunService}, sempre sotto il lucchetto della sua classe.
 */
final class TalosRunServiceRegistro {
    /** Che cosa fare dopo `acquisisci`. */
    enum Avvio { AVVIA_SERVIZIO, AGGIORNA_NOTIFICA }
    /** Che cosa fare dopo `rilascia`. */
    enum Rilascio { NIENTE, MOSTRA_ALTRO, FERMA_SERVIZIO, ATTENDI_AVVIO }
    /** Che cosa fa `onStartCommand` dopo aver provato `startForeground`. */
    enum Comando { RESTA, FERMATI, ATTENDI_ALTRO_AVVIO }

    /** Chi tiene acceso il servizio, per nome; l'ultimo arrivato dà titolo, testo e pagina alla notifica. */
    private final LinkedHashMap<String, String[]> titolari = new LinkedHashMap<>();
    /** `startForegroundService` chiesti e non ancora arrivati al loro `onStartCommand`. */
    private int avviiInAttesa;
    /** Il servizio ha chiamato `startForeground` e nessuno lo ha fermato dopo. */
    private boolean inPrimoPiano;

    /** Riga 343: ogni titolare porta anche la SUA pagina, così il tocco apre sempre il lavoro di cui si legge il titolo. */
    Avvio acquisisci(String titolare, String title, String text, String rotta) {
        titolari.remove(titolare);
        titolari.put(titolare, new String[] { title, text, rotta });
        return inPrimoPiano ? Avvio.AGGIORNA_NOTIFICA : Avvio.AVVIA_SERVIZIO;
    }

    /** `startForegroundService` è tornato senza errori: il suo `onStartCommand` arriverà. */
    void avvioChiesto() {
        avviiInAttesa++;
    }

    /** `startForegroundService` ha lanciato: il titolare non è protetto. */
    void avvioFallito(String titolare) {
        titolari.remove(titolare);
    }

    boolean aggiorna(String titolare, String title, String text, String rotta) {
        if (!titolari.containsKey(titolare)) return false;
        titolari.put(titolare, new String[] { title, text, rotta });
        return true;
    }

    Rilascio rilascia(String titolare) {
        if (titolari.remove(titolare) == null) return Rilascio.NIENTE;
        if (!titolari.isEmpty()) return Rilascio.MOSTRA_ALTRO;
        // Regola 1: un avvio in volo deve ancora chiamare startForeground; lo stop lo fa lui, dopo.
        if (avviiInAttesa > 0) return Rilascio.ATTENDI_AVVIO;
        inPrimoPiano = false;
        return Rilascio.FERMA_SERVIZIO;
    }

    /** Da `onStartCommand`, dopo `startForeground`: `riuscito` è falso se Android l'ha rifiutato. */
    Comando avviato(boolean riuscito) {
        if (avviiInAttesa > 0) avviiInAttesa--;
        if (!riuscito) titolari.clear(); // regola 3
        if (riuscito && !titolari.isEmpty()) {
            inPrimoPiano = true;
            return Comando.RESTA;
        }
        if (avviiInAttesa > 0) return Comando.ATTENDI_ALTRO_AVVIO;
        inPrimoPiano = false;
        return Comando.FERMATI;
    }

    /** Il budget di `dataSync` è finito: nessuno è più protetto. `true` se il servizio può fermarsi adesso. */
    boolean scaduto() {
        titolari.clear();
        inPrimoPiano = false;
        return avviiInAttesa == 0;
    }

    /** `onDestroy`: il prossimo titolare deve riavviare il servizio, non solo aggiornare una notifica che non c'è. */
    void distrutto() {
        inPrimoPiano = false;
    }

    String ultimo() {
        final ArrayList<String> nomi = new ArrayList<>(titolari.keySet());
        return nomi.isEmpty() ? null : nomi.get(nomi.size() - 1);
    }

    String[] testi(String titolare) {
        return titolare == null ? null : titolari.get(titolare);
    }
}
