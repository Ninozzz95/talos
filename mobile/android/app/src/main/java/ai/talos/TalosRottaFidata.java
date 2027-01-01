package ai.talos;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.SecureRandom;

/**
 * Riga 343, revisione E. `MainActivity` è esportata (è l'icona dell'app), quindi qualunque app può lanciarla con una rotta
 * dentro. Vale solo quella che porta il gettone di TALOS: casuale, salvato nell'app, mai mostrato. Senza, si apre TALOS e basta.
 * Classe pura, provata senza Android.
 */
final class TalosRottaFidata {

    private TalosRottaFidata() {}

    static String nuovoGettone() {
        final byte[] casuali = new byte[32];
        new SecureRandom().nextBytes(casuali);
        final StringBuilder fuori = new StringBuilder(casuali.length * 2);
        for (byte b : casuali) fuori.append(Character.forDigit((b >> 4) & 0xf, 16)).append(Character.forDigit(b & 0xf, 16));
        return fuori.toString();
    }

    /** La rotta se il gettone ricevuto è quello salvato, altrimenti `null`. Il confronto dura uguale ovunque sbagli. */
    static String accettata(String salvato, String rotta, String ricevuto) {
        if (salvato == null || salvato.isEmpty() || ricevuto == null || rotta == null || rotta.isEmpty()) return null;
        final boolean uguali = MessageDigest.isEqual(
                salvato.getBytes(StandardCharsets.UTF_8), ricevuto.getBytes(StandardCharsets.UTF_8));
        return uguali ? rotta : null;
    }
}
