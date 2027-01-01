package ai.talos;

import java.util.function.LongSupplier;

import javax.crypto.BadPaddingException;

/**
 * Quando la chiave delle attività è rotta per sempre, senza Android: così si prova da sola.
 *
 * ⛔ Nel dubbio il guasto è momentaneo: buttare un deposito che domani si sarebbe riaperto perde i risultati non ancora letti,
 * aspettare ancora un po' non perde niente.
 */
final class TalosTaskKeyRules {

    /** Quanti rifiuti, in momenti diversi, fanno un guasto che non passa. */
    static final int MOMENTI = 4;

    /** Due rifiuti più vicini di così sono lo stesso momento: un'apertura dell'app legge il deposito più volte di fila. */
    static final long DISTANZA_MS = 30 * 60 * 1000L;

    /** A telefono acceso, dal primo all'ultimo rifiuto deve passare almeno tanto: una giornata storta non basta. */
    static final long DURATA_MS = 24 * 60 * 60 * 1000L;

    private TalosTaskKeyRules() {}

    /** I rifiuti di fila, senza una lettura riuscita in mezzo. */
    static final class Storia {
        static final Storia NESSUNA = new Storia(0, 0L, 0L);

        final int momenti;
        final long primo;
        final long ultimo;

        Storia(int momenti, long primo, long ultimo) {
            this.momenti = momenti;
            this.primo = primo;
            this.ultimo = ultimo;
        }

        Storia dopo(long adesso) {
            if (momenti == 0) return new Storia(1, adesso, adesso);
            if (adesso < ultimo) {
                // Il telefono è stato riavviato: il tempo già contato resta, e si aggiunge quello passato da allora.
                return adesso < DISTANZA_MS ? this : new Storia(momenti + 1, primo - ultimo, adesso);
            }
            return adesso - ultimo < DISTANZA_MS ? this : new Storia(momenti + 1, primo, adesso);
        }

        boolean perSempre() {
            return momenti >= MOMENTI && ultimo - primo >= DURATA_MS;
        }
    }

    /** Il telefono, visto da qui. */
    interface Luogo {
        /** Sbloccato almeno una volta da quando è acceso: prima di allora un rifiuto è la normalità. */
        boolean sbloccato();

        /** ⛔ Non dipende dalla chiave e sopravvive al riavvio, o il conto ripartirebbe ogni volta. */
        Storia storia();

        void ricorda(Storia storia);

        /** Vero se Android documenta proprio questo guasto (senza guardarne la causa) come definitivo. */
        boolean definitivo(Throwable guasto);

        /**
         * Toglie la chiave, il deposito e la storia. ⛔ Prima la chiave: se lancia, il deposito è ancora lì com'era. E la
         * storia nella stessa scrittura, o al primo rifiuto la chiave nuova sembrerebbe già rotta.
         */
        void butta() throws Exception;
    }

    /** Buttato tutto: chi legge riparte da vuoto, chi scrive può riprovare con la chiave nuova. */
    static final class Rifatta extends IllegalArgumentException {
        Rifatta(Exception causa) {
            super("key replaced", causa);
        }
    }

    /**
     * La stessa chiave, che però si ricorda dei rifiuti e riconosce quando non serve più aspettare.
     *
     * @param orologio da quanto il telefono è acceso. ⛔ Mai l'ora del giorno: la rete la corregge, e un'ora diventa un giorno.
     */
    static TalosTaskStore.Chiave attenta(TalosTaskStore.Chiave vera, Luogo luogo, LongSupplier orologio) {
        return (testo) -> {
            try {
                String fuori = vera.apri(testo);
                if (luogo.storia().momenti > 0) luogo.ricorda(Storia.NESSUNA);
                return fuori;
            } catch (BadPaddingException | IllegalArgumentException illeggibile) {
                throw illeggibile;
            } catch (Exception guasto) {
                if (!perSempre(guasto, luogo, orologio.getAsLong())) throw guasto;
                try {
                    luogo.butta();
                } catch (Exception restaLi) {
                    // Non si è lasciata togliere: vale ancora come momentaneo, e alla prossima lettura si riprova.
                    throw guasto;
                }
                throw new Rifatta(guasto);
            }
        };
    }

    private static boolean perSempre(Exception guasto, Luogo luogo, long adesso) {
        if (!luogo.sbloccato()) return false;
        for (Throwable uno = guasto; uno != null; uno = uno.getCause()) if (luogo.definitivo(uno)) return true;
        Storia prima = luogo.storia();
        Storia dopo = prima.dopo(adesso);
        if (dopo != prima) luogo.ricorda(dopo);
        return dopo.perSempre();
    }
}
