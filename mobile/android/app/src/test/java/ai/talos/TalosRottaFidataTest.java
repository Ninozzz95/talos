package ai.talos;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertNotEquals;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;

import org.junit.Test;

/** Riga 343, revisione E: MainActivity è esportata, quindi un'altra app può mandarle una rotta. Vale solo quella col gettone di TALOS. */
public class TalosRottaFidataTest {
    private static final String GETTONE = TalosRottaFidata.nuovoGettone();

    @Test
    public void laRottaColGettoneDiTalosPassa() {
        assertEquals("/?chat=viaggio", TalosRottaFidata.accettata(GETTONE, "/?chat=viaggio", GETTONE));
    }

    @Test
    public void senzaGettoneOColGettoneSbagliatoNonPassa() {
        assertNull(TalosRottaFidata.accettata(GETTONE, "/?chat=viaggio", null));
        assertNull(TalosRottaFidata.accettata(GETTONE, "/?chat=viaggio", ""));
        assertNull(TalosRottaFidata.accettata(GETTONE, "/?chat=viaggio", GETTONE.substring(1)));
        assertNull(TalosRottaFidata.accettata(GETTONE, "/?chat=viaggio", TalosRottaFidata.nuovoGettone()));
    }

    @Test
    public void primaCheTalosNeAbbiaUnoNonPassaNiente() {
        assertNull(TalosRottaFidata.accettata(null, "/", null));
        assertNull(TalosRottaFidata.accettata("", "/", ""));
        assertNull(TalosRottaFidata.accettata(null, "/", GETTONE));
    }

    @Test
    public void unaRottaVuotaNonEUnaRotta() {
        assertNull(TalosRottaFidata.accettata(GETTONE, null, GETTONE));
        assertNull(TalosRottaFidata.accettata(GETTONE, "", GETTONE));
    }

    @Test
    public void ilGettoneELungoEOgniVoltaDiverso() {
        assertTrue(GETTONE.matches("[0-9a-f]{64}"));
        assertNotEquals(GETTONE, TalosRottaFidata.nuovoGettone());
    }
}
