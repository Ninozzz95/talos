package ai.talos;

import static org.junit.Assert.assertArrayEquals;
import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertTrue;

import org.junit.Test;

/** Riga 343, revisione C e G: che cosa si legge in tendina col PIN di TALOS acceso, e il markdown di un'attività pianificata. */
public class TalosNotificaTestoTest {
    @Test
    public void colPinDiTalosRestanoSoloIlNomeEIlGenere() {
        assertArrayEquals(new String[] { "TALOS", "Risposte" },
                TalosNotificaTesto.parole(true, "Viaggio a Matera", "Il treno parte alle 9", "TALOS", "Risposte"));
    }

    @Test
    public void senzaPinSiLeggonoTitoloETesto() {
        assertArrayEquals(new String[] { "Viaggio a Matera", "Il treno parte alle 9" },
                TalosNotificaTesto.parole(false, "Viaggio a Matera", "Il treno parte alle 9", "TALOS", "Risposte"));
    }

    @Test
    public void iSegniDelMarkdownNonSiVedono() {
        assertEquals("Notizie di oggi La borsa sale, il pane costa quattro tre euro. Primo Secondo",
                TalosNotificaTesto.senzaMarkdown("## Notizie di oggi\n\nLa **borsa** _sale_, il `pane` costa ~~quattro~~ *tre* euro.\n\n- Primo\n* Secondo"));
        assertEquals("Leggi la guida e la foto", TalosNotificaTesto.senzaMarkdown("> Leggi [la guida](https://esempio.it/a_b) e ![la foto](x.png)"));
        assertEquals("print(1) Fine", TalosNotificaTesto.senzaMarkdown("```python\nprint(1)\n```\n\n---\n\n1. Fine"));
        assertEquals("Voce Euro Pane 3", TalosNotificaTesto.senzaMarkdown("| Voce | Euro |\n|---|:---:|\n| Pane | 3 |"));
    }

    @Test
    public void cioCheNonEMarkdownRestaComE() {
        assertEquals("il file nome_del_file.txt fa 2 * 3 * 4 e 5 > 4", TalosNotificaTesto.senzaMarkdown("il file nome_del_file.txt fa 2 * 3 * 4 e 5 > 4"));
        assertEquals("", TalosNotificaTesto.senzaMarkdown(null));
        assertEquals("", TalosNotificaTesto.senzaMarkdown("  \n "));
    }

    @Test
    public void unTestoLunghissimoSiAccorciaSenzaRompereUnaFaccina() {
        StringBuilder lungo = new StringBuilder();
        for (int i = 0; i < 5000; i++) lungo.append("\uD83D\uDE00");
        String corto = TalosNotificaTesto.senzaMarkdown(lungo.toString());
        assertTrue(corto.length() <= TalosNotificaTesto.MASSIMO);
        assertTrue(corto.endsWith("\uDE00…"));
    }
}
