package ai.talos;

import static org.junit.Assert.assertArrayEquals;
import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;

import org.junit.Test;

/**
 * ⛔ D1 dell'uscita 0.1.52 (Pad, 08/12/2026 20:44:15): l'app si è chiusa con
 * `ForegroundServiceDidNotStartInTimeException` su `TalosRunService`, secondo messaggio nella stessa sessione del Codice.
 * Un `stopService` arrivato fra `startForegroundService` e il suo `onStartCommand` fa crollare l'app (Android, ActiveServices:
 * «Bringing down service while still waiting for start foreground»). Qui si prova la contabilità che lo impedisce, senza Android.
 */
public class TalosRunServiceRegistroTest {

    private static TalosRunServiceRegistro.Avvio acquisisci(TalosRunServiceRegistro r, String titolare) {
        final TalosRunServiceRegistro.Avvio esito = r.acquisisci(titolare, "TALOS", "lavora", "/?chat=" + titolare);
        if (esito == TalosRunServiceRegistro.Avvio.AVVIA_SERVIZIO) r.avvioChiesto();
        return esito;
    }

    @Test
    public void ilRilascioPrimaDiOnStartCommandNonFermaIlServizio() {
        final TalosRunServiceRegistro r = new TalosRunServiceRegistro();
        assertEquals(TalosRunServiceRegistro.Avvio.AVVIA_SERVIZIO, acquisisci(r, "codice:s1"));
        // il giro finisce prima che il filo principale arrivi a onStartCommand
        assertEquals(TalosRunServiceRegistro.Rilascio.ATTENDI_AVVIO, r.rilascia("codice:s1"));
        // onStartCommand chiama startForeground, poi vede che non resta nessuno e si ferma da solo
        assertEquals(TalosRunServiceRegistro.Comando.FERMATI, r.avviato(true));
    }

    @Test
    public void ilSecondoGiroDellaStessaSessioneNonFaCrollareLApp() {
        final TalosRunServiceRegistro r = new TalosRunServiceRegistro();
        // primo giro: avviato e concluso per bene
        acquisisci(r, "codice:s1");
        assertEquals(TalosRunServiceRegistro.Comando.RESTA, r.avviato(true));
        assertEquals(TalosRunServiceRegistro.Rilascio.FERMA_SERVIZIO, r.rilascia("codice:s1"));
        // secondo giro: il servizio è fermo, quindi si riavvia; il rilascio arriva subito dopo
        assertEquals(TalosRunServiceRegistro.Avvio.AVVIA_SERVIZIO, acquisisci(r, "codice:s1"));
        assertEquals(TalosRunServiceRegistro.Rilascio.ATTENDI_AVVIO, r.rilascia("codice:s1"));
        assertEquals(TalosRunServiceRegistro.Comando.FERMATI, r.avviato(true));
    }

    @Test
    public void conIlServizioGiaInPrimoPianoUnNuovoTitolareAggiornaSoloLaNotifica() {
        final TalosRunServiceRegistro r = new TalosRunServiceRegistro();
        acquisisci(r, "web");
        assertEquals(TalosRunServiceRegistro.Comando.RESTA, r.avviato(true));
        assertEquals(TalosRunServiceRegistro.Avvio.AGGIORNA_NOTIFICA, acquisisci(r, "codice:s1"));
        assertEquals(TalosRunServiceRegistro.Rilascio.MOSTRA_ALTRO, r.rilascia("codice:s1"));
        assertEquals("web", r.ultimo());
        assertEquals(TalosRunServiceRegistro.Rilascio.FERMA_SERVIZIO, r.rilascia("web"));
    }

    @Test
    public void dueAvviiInVoloSiFermaSoloDopoLUltimoOnStartCommand() {
        final TalosRunServiceRegistro r = new TalosRunServiceRegistro();
        acquisisci(r, "web");
        assertEquals(TalosRunServiceRegistro.Rilascio.ATTENDI_AVVIO, r.rilascia("web"));
        assertEquals(TalosRunServiceRegistro.Avvio.AVVIA_SERVIZIO, acquisisci(r, "codice:s1"));
        assertEquals(TalosRunServiceRegistro.Rilascio.ATTENDI_AVVIO, r.rilascia("codice:s1"));
        // il primo onStartCommand non può fermare: il secondo startForegroundService aspetta ancora il suo startForeground
        assertEquals(TalosRunServiceRegistro.Comando.ATTENDI_ALTRO_AVVIO, r.avviato(true));
        assertEquals(TalosRunServiceRegistro.Comando.FERMATI, r.avviato(true));
    }

    @Test
    public void unAvvioInVoloConUnTitolareVivoResta() {
        final TalosRunServiceRegistro r = new TalosRunServiceRegistro();
        acquisisci(r, "web");
        acquisisci(r, "codice:s1");
        assertEquals(TalosRunServiceRegistro.Rilascio.MOSTRA_ALTRO, r.rilascia("web"));
        assertEquals(TalosRunServiceRegistro.Comando.RESTA, r.avviato(true));
        assertEquals(TalosRunServiceRegistro.Comando.RESTA, r.avviato(true));
        assertEquals(TalosRunServiceRegistro.Rilascio.FERMA_SERVIZIO, r.rilascia("codice:s1"));
    }

    @Test
    public void startForegroundRifiutatoNessunoResta() {
        final TalosRunServiceRegistro r = new TalosRunServiceRegistro();
        acquisisci(r, "codice:s1");
        assertEquals(TalosRunServiceRegistro.Comando.FERMATI, r.avviato(false));
        assertNull(r.ultimo());
        assertEquals(TalosRunServiceRegistro.Rilascio.NIENTE, r.rilascia("codice:s1"));
        // e il prossimo titolare riparte da un servizio fermo, non da uno «in primo piano» immaginario
        assertEquals(TalosRunServiceRegistro.Avvio.AVVIA_SERVIZIO, acquisisci(r, "web"));
    }

    @Test
    public void unAvvioNonRiuscitoNonLasciaIlTitolare() {
        final TalosRunServiceRegistro r = new TalosRunServiceRegistro();
        assertEquals(TalosRunServiceRegistro.Avvio.AVVIA_SERVIZIO, r.acquisisci("web", "TALOS", "", null));
        r.avvioFallito("web");
        assertNull(r.ultimo());
        assertEquals(TalosRunServiceRegistro.Rilascio.NIENTE, r.rilascia("web"));
    }

    @Test
    public void ilBudgetFinitoNonFermaConUnAvvioInVolo() {
        final TalosRunServiceRegistro r = new TalosRunServiceRegistro();
        acquisisci(r, "web");
        r.avviato(true);
        assertTrue(r.scaduto());
        acquisisci(r, "codice:s1");
        assertFalse(r.scaduto());
        assertNull(r.ultimo());
    }

    /** Riga 343: con più lavori insieme titolo, passo e pagina devono essere sempre dello STESSO lavoro. */
    @Test
    public void conDueLavoriTitoloPassoEPaginaSonoDelloStesso() {
        final TalosRunServiceRegistro r = new TalosRunServiceRegistro();
        r.acquisisci("web", "Viaggio", "Scrivo la risposta", "/?chat=a");
        r.acquisisci("codice:s1", "Sistema i test", "Al lavoro", "/harness/s1");
        assertTrue(r.aggiorna("web", "Viaggio", "Cerco nel web", "/?chat=a"));
        // l'aggiornamento di chi sta sotto non sposta l'ultimo arrivato
        assertArrayEquals(new String[] { "Sistema i test", "Al lavoro", "/harness/s1" }, r.testi(r.ultimo()));
        r.rilascia("codice:s1");
        // chi resta torna con le SUE ultime parole e la SUA pagina
        assertArrayEquals(new String[] { "Viaggio", "Cerco nel web", "/?chat=a" }, r.testi(r.ultimo()));
        r.rilascia("web");
        assertFalse(r.aggiorna("web", "Viaggio", "Tardi", "/?chat=a"));
        assertNull(r.ultimo());
    }

    @Test
    public void dopoLoStopUnNuovoTitolareRiavviaIlServizio() {
        final TalosRunServiceRegistro r = new TalosRunServiceRegistro();
        acquisisci(r, "web");
        r.avviato(true);
        assertEquals(TalosRunServiceRegistro.Rilascio.FERMA_SERVIZIO, r.rilascia("web"));
        assertEquals(TalosRunServiceRegistro.Avvio.AVVIA_SERVIZIO, acquisisci(r, "web"));
        r.avviato(true);
        r.distrutto();
        assertEquals(TalosRunServiceRegistro.Avvio.AVVIA_SERVIZIO, acquisisci(r, "codice:s1"));
    }
}
