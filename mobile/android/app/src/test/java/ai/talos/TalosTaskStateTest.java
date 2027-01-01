package ai.talos;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNotEquals;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertThrows;
import static org.junit.Assert.assertTrue;

import org.junit.Test;

import java.util.ArrayList;
import java.util.Collections;
import java.util.HashSet;

/** Che cosa succede a un'attività quando si mette in fila, parte, finisce o viene tolta intanto. */
public class TalosTaskStateTest {

    private static final long ORE_8 = 1_800_000_000_000L;

    private final TalosTaskStore.State stato = new TalosTaskStore.State(new ArrayList<>(), new ArrayList<>());

    private TalosTaskStore.Entry fila(String id) {
        TalosTaskStore.Entry entry = new TalosTaskStore.Entry(id, ORE_8, "/m.gguf", "fai", id, "", false);
        assertTrue(stato.place(entry, Collections.emptySet()));
        return entry;
    }

    /** Due nomi che la formula vecchia mandava sullo stesso lavoro. */
    private static String gemella(String id) {
        for (int i = 0; ; i++) {
            String altra = "gemella-" + i;
            if (TalosNotificationIds.task(altra) == TalosNotificationIds.task(id)) return altra;
        }
    }

    @Test
    public void dueAttivitaColVecchioNumeroUgualeRestanoDue() {
        TalosTaskStore.Entry a = fila("a");
        TalosTaskStore.Entry b = fila(gemella("a"));
        assertNotEquals(a.number, b.number);
        assertEquals(2, stato.entries.size());
    }

    @Test
    public void riprogrammareSostituisceEConservaNumeroEImpronta() {
        fila("a");
        TalosTaskStore.Entry b = fila(gemella("a"));
        b.lastResultHash = "x";
        TalosTaskStore.Entry nuova = fila(b.id);
        assertEquals(b.number, nuova.number);
        assertEquals("x", nuova.lastResultHash);
        assertEquals(2, stato.entries.size());
    }

    @Test
    public void unaNotificaDaLeggereTieneIlSuoNumero() {
        TalosTaskStore.Entry a = new TalosTaskStore.Entry("a", ORE_8, "/m.gguf", "fai", "a", "", false);
        assertTrue(stato.place(a, new HashSet<>(Collections.singletonList(TalosNotificationIds.task("a")))));
        assertNotEquals(TalosNotificationIds.task("a"), a.number);
    }

    @Test
    public void unaVoltaSolaFinisceColRisultatoSalvatoEFuoriDallaFila() {
        TalosTaskStore.Entry corsa = stato.begin("a", fila("a").number, ORE_8 + 1);
        assertNull(corsa.stop());
        assertTrue(stato.end(corsa, "ecco", "", "h", ORE_8 + 9));
        assertTrue(stato.entries.isEmpty());
        assertEquals("ecco", stato.outcomes.get(0).text);
        assertEquals(ORE_8 + 1, stato.outcomes.get(0).ranAtMillis);
    }

    @Test
    public void toltaMentreGiraNonLasciaNiente() {
        TalosTaskStore.Entry corsa = stato.begin("a", fila("a").number, ORE_8);
        stato.entries.clear();
        assertFalse(stato.end(corsa, "ecco", "", "h", ORE_8 + 9));
        assertTrue(stato.outcomes.isEmpty());
    }

    @Test
    public void cambiataMentreGiraIlRisultatoVecchioNonConta() {
        TalosTaskStore.Entry corsa = stato.begin("a", fila("a").number, ORE_8);
        fila("a");
        assertFalse(stato.end(corsa, "ecco", "", "h", ORE_8 + 9));
        assertEquals(1, stato.entries.size());
        assertTrue(stato.outcomes.isEmpty());
    }

    @Test
    public void unLavoroConUnAltroNumeroNonEIlSuo() {
        assertNull(stato.begin("a", fila("a").number + 1, ORE_8));
        assertNull(stato.begin("sparita", 4900, ORE_8));
    }

    /** Android può svegliare qualche secondo prima: la stessa volta non deve girare due volte. */
    @Test
    public void ripetutaPassaAllaVoltaDopoAncheSeParteInAnticipo() {
        TalosTaskStore.Entry a = fila("a");
        a.repeatKind = "daily";
        java.util.Calendar c = java.util.Calendar.getInstance();
        c.setTimeInMillis(ORE_8);
        c.set(java.util.Calendar.SECOND, 0);
        c.set(java.util.Calendar.MILLISECOND, 0);
        a.nextRunAtMillis = c.getTimeInMillis();
        a.repeatAt = c.get(java.util.Calendar.HOUR_OF_DAY) + ":" + String.format("%02d", c.get(java.util.Calendar.MINUTE));
        long prevista = a.nextRunAtMillis;
        TalosTaskStore.Entry corsa = stato.begin("a", a.number, prevista - 2_000);
        assertTrue(stato.end(corsa, "ecco", "", "h", prevista - 1_000));
        TalosTaskStore.Entry dopo = stato.find("a");
        assertTrue(dopo.nextRunAtMillis - prevista >= 23 * 3_600_000L);
        assertEquals(0, dopo.tries);
        assertEquals("h", dopo.lastResultHash);
        assertEquals(1, stato.outcomes.size());
    }

    private static final String ESITI = "[{\"id\":\"a\",\"ranAtMillis\":7,\"text\":\"ecco\",\"reason\":\"\"}]";

    /** ⛔ Un Keystore che per un attimo non risponde non è un deposito vuoto: scriverci sopra perderebbe i risultati. */
    @Test
    public void ilKeystoreCheNonRispondeNonSvuotaIlDeposito() {
        for (Exception guasto : new Exception[] {
                new java.security.KeyStoreException("busy"), new java.security.ProviderException("busy"),
                new java.security.UnrecoverableKeyException("busy"), new java.security.InvalidKeyException("busy")}) {
            TalosTaskStore.Chiave ferma = (sigillato) -> { throw guasto; };
            assertThrows(TalosTaskStore.Occupato.class, () -> TalosTaskStore.outcomes(ESITI, ferma));
            assertThrows(TalosTaskStore.Occupato.class, () -> TalosTaskStore.entries("[]", ferma));
        }
        assertEquals("ecco", TalosTaskStore.outcomes(ESITI, (sigillato) -> sigillato).get(0).text);
    }

    @Test
    public void unDepositoRottoPerSempreRiparteVuoto() {
        assertTrue(TalosTaskStore.outcomes("x", (sigillato) -> { throw new javax.crypto.AEADBadTagException(); }).isEmpty());
        assertTrue(TalosTaskStore.outcomes("non json", (sigillato) -> sigillato).isEmpty());
        assertTrue(TalosTaskStore.entries(null, (sigillato) -> { throw new java.security.KeyStoreException(); }).isEmpty());
    }

    /** Due modelli insieme in memoria fanno chiudere l'app: la seconda attività aspetta, e se Android la ferma non parte. */
    @Test(timeout = 20_000)
    public void unModelloAllaVolta() throws Exception {
        java.util.concurrent.CountDownLatch dentro = new java.util.concurrent.CountDownLatch(1);
        java.util.concurrent.CountDownLatch via = new java.util.concurrent.CountDownLatch(1);
        java.util.concurrent.atomic.AtomicInteger insieme = new java.util.concurrent.atomic.AtomicInteger();
        java.util.concurrent.atomic.AtomicInteger massimo = new java.util.concurrent.atomic.AtomicInteger();
        java.util.concurrent.ExecutorService due = java.util.concurrent.Executors.newFixedThreadPool(3);
        java.util.concurrent.Callable<String> lavoro = () -> {
            massimo.accumulateAndGet(insieme.incrementAndGet(), Math::max);
            dentro.countDown();
            via.await();
            insieme.decrementAndGet();
            return "fatta";
        };
        TalosTaskRunJob.Corsa fermata = new TalosTaskRunJob.Corsa();
        java.util.concurrent.Future<String> una = due.submit(() -> new TalosTaskRunJob.Corsa().daSola(lavoro, "fermata"));
        dentro.await();
        java.util.concurrent.Future<String> altra = due.submit(() -> new TalosTaskRunJob.Corsa().daSola(lavoro, "fermata"));
        java.util.concurrent.Future<String> terza = due.submit(() -> fermata.daSola(lavoro, "fermata"));
        Thread.sleep(200);
        fermata.ferma();
        via.countDown();
        assertEquals("fatta", una.get());
        assertEquals("fatta", altra.get());
        assertEquals("fermata", terza.get());
        assertEquals(1, massimo.get());
        due.shutdown();
    }

    @Test
    public void inRitardoDiOltreSeiOreEDopoTreProveSiFerma() {
        TalosTaskStore.Entry a = fila("a");
        assertEquals("missed", stato.begin("a", a.number, ORE_8 + 7 * 3_600_000L).stop());
        TalosTaskStore.Entry b = fila("b");
        for (int i = 0; i < TalosTaskRules.TENTATIVI; i++) assertNull(stato.begin("b", b.number, ORE_8 + i).stop());
        assertEquals("failed", stato.begin("b", b.number, ORE_8 + 9).stop());
    }
}
