package ai.talos;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNotEquals;
import static org.junit.Assert.assertTrue;

import org.junit.Test;

import java.util.Calendar;
import java.util.HashSet;
import java.util.Set;
import java.util.TimeZone;

/** Le regole delle attività che partono da sole: il numero del lavoro e la volta dopo. */
public class TalosTaskRulesTest {

    private static final TimeZone ROMA = TimeZone.getTimeZone("Europe/Rome");
    private static final long ORA = 3_600_000L;

    private static long roma(int anno, int mese, int giorno, int ore, int minuti) {
        Calendar c = Calendar.getInstance(ROMA);
        c.clear();
        c.set(anno, mese - 1, giorno, ore, minuti, 0);
        return c.getTimeInMillis();
    }

    /** Con `hash % 1000` due attività diverse si prendevano lo stesso lavoro, e la seconda toglieva la prima in silenzio. */
    @Test
    public void dueAttivitaNonHannoMaiLoStessoNumero() {
        String a = "attivita-0";
        String b = null;
        for (int i = 1; b == null; i++) {
            if (TalosNotificationIds.task("attivita-" + i) == TalosNotificationIds.task(a)) b = "attivita-" + i;
        }
        Set<Integer> presi = new HashSet<>();
        presi.add(TalosTaskRules.number(a, presi));
        assertNotEquals(presi.iterator().next().intValue(), TalosTaskRules.number(b, presi));
    }

    @Test
    public void iNumeriRestanoNelLoroIntervalloEQuandoFinisconoSiDice() {
        Set<Integer> presi = new HashSet<>();
        for (int i = 0; i < 1000; i++) {
            int numero = TalosTaskRules.number("x" + i, presi);
            assertTrue(numero >= TalosNotificationIds.TASKS[0] && numero <= TalosNotificationIds.TASKS[1]);
            assertTrue("doppio " + numero, presi.add(numero));
        }
        assertEquals(TalosTaskRules.NESSUN_NUMERO, TalosTaskRules.number("ancora", presi));
    }

    @Test
    public void ogniGiornoAllaStessaOraAncheQuandoCambiaLOra() {
        long prima = roma(2027, 3, 27, 7, 0);
        long dopo = TalosTaskRules.next(prima, "daily", "07:00", null, 0, ROMA);
        assertEquals(roma(2027, 3, 28, 7, 0), dopo);
        assertEquals(23 * ORA, dopo - prima);
        assertEquals(roma(2027, 1, 5, 21, 30), TalosTaskRules.next(roma(2027, 1, 5, 8, 0), "daily", "21:30", null, 0, ROMA));
    }

    @Test
    public void iGiorniDellaSettimanaPartonoDallaDomenica() {
        long venerdi = roma(2027, 1, 1, 9, 0);
        assertEquals(roma(2027, 1, 3, 9, 0), TalosTaskRules.next(venerdi, "weekly", "09:00", new int[] {0}, 0, ROMA));
        assertEquals(roma(2027, 1, 8, 9, 0), TalosTaskRules.next(venerdi, "weekly", "09:00", new int[] {5}, 0, ROMA));
    }

    @Test
    public void ogniTantoSiContaDaQuandoEFinita() {
        assertEquals(1_000L + 30 * 60_000L, TalosTaskRules.next(1_000L, "interval", null, null, 30, ROMA));
    }

    @Test
    public void unaRegolaStortaNonHaUnaVoltaDopo() {
        assertEquals(0L, TalosTaskRules.next(1L, "", "07:00", null, 0, ROMA));
        assertEquals(0L, TalosTaskRules.next(1L, "daily", "25:00", null, 0, ROMA));
        assertEquals(0L, TalosTaskRules.next(1L, "daily", null, null, 0, ROMA));
        assertEquals(0L, TalosTaskRules.next(1L, "weekly", "07:00", new int[0], 0, ROMA));
        assertEquals(0L, TalosTaskRules.next(1L, "interval", null, null, 0, ROMA));
    }

    private static String separata(String contenuto, String ragionamento) throws org.json.JSONException {
        return new org.json.JSONObject().put("content", contenuto).put("reasoning", ragionamento).toString();
    }

    @Test
    public void ilRagionamentoNonEIlRisultato() throws org.json.JSONException {
        assertEquals("Piove.", TalosTaskRules.answer("penso piove.", separata(" Piove. ", "penso")));
        assertEquals("Piove.", TalosTaskRules.answer("x", separata("<think>penso</think>\nPiove.", "")));
        // Senza il parser resta il testo grezzo, e si pulisce lo stesso. Certi modelli hanno il tag d'apertura già nella domanda.
        assertEquals("Piove.", TalosTaskRules.answer("<THINK>penso</think>Piove.", null));
        assertEquals("Piove.", TalosTaskRules.answer("penso\n</think>\nPiove.", "storto"));
        assertEquals("Piove.", TalosTaskRules.answer("Piove.<think>aspetta, forse", null));
    }

    @Test
    public void soloRagionamentoEUnaRispostaVuota() throws org.json.JSONException {
        assertEquals("", TalosTaskRules.answer("<think>penso ancora", null));
        assertEquals("", TalosTaskRules.answer("<think>penso ancora", separata("", "penso ancora")));
        assertEquals("", TalosTaskRules.answer("<think>penso</think>  ", null));
        assertEquals("", TalosTaskRules.answer(null, null));
    }

    /** Le 02:30 del 25/10/2026 ci sono due volte: vale la prima, come in schedule.ts, o girerebbe due volte la stessa notte. */
    @Test
    public void lOraCheSiRipeteValeUnaVolta() {
        long prima = roma(2026, 10, 25, 1, 30) + ORA;
        assertEquals(prima, TalosTaskRules.next(roma(2026, 10, 24, 12, 0), "daily", "02:30", null, 0, ROMA));
        assertEquals(roma(2026, 10, 26, 2, 30), TalosTaskRules.next(prima, "daily", "02:30", null, 0, ROMA));
    }

    /** Lo stesso limite di `TROPPO_TARDI_MS` in taskSchedules.ts. */
    @Test
    public void oltreSeiOreNonParteInRitardo() {
        assertFalse(TalosTaskRules.tooLate(ORA, 7 * ORA));
        assertTrue(TalosTaskRules.tooLate(ORA, 7 * ORA + 1));
    }
}
