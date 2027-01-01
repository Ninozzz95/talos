package ai.talos;

import java.util.regex.Pattern;

/** Riga 343: le parole di una notifica nativa. Classe pura, provata senza Android. */
final class TalosNotificaTesto {

    /** Come `ANTEPRIMA_MASSIMA` in `testoNotifica.ts`: la stessa lunghezza da qualunque parte nasca la notifica. */
    static final int MASSIMO = 180;
    /** Oltre non si guarda: in tendina ne entrano 180, e una risposta può essere lunghissima. */
    private static final int LETTI = 4000;

    private static final Pattern RECINTO = Pattern.compile("(?m)^[ \\t]*(?:```|~~~).*$");
    private static final Pattern RIGA_DI_TABELLA = Pattern.compile("(?m)^[ \\t]*\\|[ \\t:|-]*$");
    private static final Pattern RIGA_DIVISORIA = Pattern.compile("(?m)^[ \\t]*(?:-{3,}|\\*{3,}|_{3,})[ \\t]*$");
    private static final Pattern INIZIO_RIGA = Pattern.compile("(?m)^[ \\t]*(?:>[ \\t]?)*(?:#{1,6}[ \\t]+|[-*+][ \\t]+|\\d{1,3}[.)][ \\t]+)?");
    private static final Pattern RIGA_CON_CELLE = Pattern.compile("(?m)^\\|.*$");
    private static final Pattern COLLEGAMENTO = Pattern.compile("!?\\[([^\\[\\]\\n]{0,300})\\]\\([^()\\s]{0,2000}\\)");
    private static final Pattern FORTE = Pattern.compile("(\\*\\*|~~)(?=\\S)([^\\n]{1,400}?)(?<=\\S)\\1");
    private static final Pattern CORSIVO = Pattern.compile("\\*(?=[^\\s*])([^*\\n]{1,400})(?<=\\S)\\*");
    /** Il trattino basso conta solo ai bordi di una parola: `nome_del_file` resta com'è. */
    private static final Pattern BASSO = Pattern.compile("(?<![\\p{L}\\p{N}_])(__?)(?=[^\\s_])([^\\n]{1,400}?)(?<=[^\\s_])\\1(?![\\p{L}\\p{N}_])");
    private static final Pattern CODICE = Pattern.compile("`{1,2}([^`\\n]{1,400})`{1,2}");

    private TalosNotificaTesto() {}

    /** Titolo e testo da mostrare. Col PIN di TALOS acceso restano il nome dell'app e il genere, anche a telefono sbloccato. */
    static String[] parole(boolean riservata, String titolo, String testo, String nome, String genere) {
        return riservata ? new String[] { nome, genere } : new String[] { titolo, testo };
    }

    /** Il testo di un'attività pianificata nasce ad app chiusa, dove il markdown del TypeScript non c'è. */
    static String senzaMarkdown(String testo) {
        if (testo == null) return "";
        String t = testo.length() > LETTI ? testo.substring(0, LETTI) : testo;
        t = t.replace("\r\n", "\n").replace('\r', '\n');
        t = RECINTO.matcher(t).replaceAll("");
        t = RIGA_DI_TABELLA.matcher(t).replaceAll("");
        t = RIGA_DIVISORIA.matcher(t).replaceAll("");
        t = INIZIO_RIGA.matcher(t).replaceAll("");
        final java.util.regex.Matcher celle = RIGA_CON_CELLE.matcher(t);
        final StringBuffer senzaCelle = new StringBuffer();
        while (celle.find()) {
            celle.appendReplacement(senzaCelle, java.util.regex.Matcher.quoteReplacement(celle.group().replace('|', ' ')));
        }
        t = celle.appendTail(senzaCelle).toString();
        t = COLLEGAMENTO.matcher(t).replaceAll("$1");
        t = CODICE.matcher(t).replaceAll("$1");
        t = FORTE.matcher(t).replaceAll("$2");
        t = CORSIVO.matcher(t).replaceAll("$1");
        t = BASSO.matcher(t).replaceAll("$2");
        t = t.replaceAll("\\s+", " ").trim();
        if (t.length() <= MASSIMO) return t;
        int fine = MASSIMO - 1;
        // Mai a metà di una faccina: resterebbe un quadratino.
        if (Character.isHighSurrogate(t.charAt(fine - 1))) fine--;
        return t.substring(0, fine).trim() + "…";
    }
}
