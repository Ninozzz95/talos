package ai.talos;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertSame;
import static org.junit.Assert.assertThrows;
import static org.junit.Assert.assertTrue;

import org.junit.Test;

import java.security.GeneralSecurityException;
import java.security.UnrecoverableKeyException;

import javax.crypto.AEADBadTagException;

/** Una chiave rotta per sempre non è un telefono che adesso non risponde: la prima si butta, il secondo si aspetta. */
public class TalosTaskKeyRulesTest {

    private static final long MINUTO = 60_000L;
    private static final long ORA = 60 * MINUTO;
    private static final String PIENO = "[{\"id\":\"mattina\",\"number\":4,\"nextRunAtMillis\":9}]";

    /** Sta per l'eccezione che Android documenta come definitiva: quella vera qui non c'è. */
    private static final class Definitiva extends GeneralSecurityException {}

    /** Un telefono finto. {@code deposito} e {@code storia} sopravvivono al riavvio, come le preferenze. */
    private static final class Telefono implements TalosTaskKeyRules.Luogo {
        boolean sbloccato = true;
        boolean chiaveBloccata;
        long adesso = 1_000 * ORA;
        String deposito = PIENO;
        Exception guasto;
        int buttate;
        TalosTaskKeyRules.Storia storia = TalosTaskKeyRules.Storia.NESSUNA;

        @Override public boolean sbloccato() { return sbloccato; }
        @Override public TalosTaskKeyRules.Storia storia() { return storia; }
        @Override public void ricorda(TalosTaskKeyRules.Storia nuova) { storia = nuova; }
        @Override public boolean definitivo(Throwable uno) { return uno instanceof Definitiva; }
        @Override public void butta() throws Exception {
            if (chiaveBloccata) throw new GeneralSecurityException("busy");
            buttate++;
            deposito = null;
            guasto = null;
            storia = TalosTaskKeyRules.Storia.NESSUNA;
        }

        TalosTaskStore.Chiave chiave() {
            return TalosTaskKeyRules.attenta((testo) -> {
                if (guasto != null) throw guasto;
                return testo;
            }, this, () -> adesso);
        }

        int legge() {
            return TalosTaskStore.entries(deposito, chiave()).size();
        }

        void rifiuta() {
            assertThrows(TalosTaskStore.Occupato.class, this::legge);
            assertEquals(PIENO, deposito);
            assertEquals(0, buttate);
        }
    }

    private static Telefono rotto(Exception guasto) {
        Telefono telefono = new Telefono();
        telefono.guasto = guasto;
        return telefono;
    }

    @Test
    public void unGuastoCheAndroidDaPerDefinitivoSiRiconosceSubito() {
        Telefono telefono = rotto(new Definitiva());
        assertEquals(0, telefono.legge());
        assertEquals(1, telefono.buttate);
        assertEquals(null, telefono.deposito);
    }

    @Test
    public void ancheQuandoStaDentroUnAltraEccezione() {
        Telefono telefono = rotto(new UnrecoverableKeyException());
        telefono.guasto.initCause(new Definitiva());
        assertEquals(0, telefono.legge());
        assertEquals(1, telefono.buttate);
    }

    @Test
    public void centoLettureNelloStessoMinutoSonoUnRifiutoSolo() {
        Telefono telefono = rotto(new UnrecoverableKeyException());
        for (int volta = 0; volta < 100; volta++) {
            telefono.rifiuta();
            telefono.adesso += 500;
        }
        assertEquals(1, telefono.storia.momenti);
    }

    @Test
    public void moltiMomentiInPocoTempoNonBastano() {
        Telefono telefono = rotto(new UnrecoverableKeyException());
        for (int volta = 0; volta < 8; volta++) {
            telefono.rifiuta();
            telefono.adesso += 31 * MINUTO;
        }
    }

    @Test
    public void pochiMomentiInMoltoTempoNonBastano() {
        Telefono telefono = rotto(new UnrecoverableKeyException());
        for (int volta = 0; volta < 3; volta++) {
            telefono.rifiuta();
            telefono.adesso += 48 * ORA;
        }
    }

    @Test
    public void rifiutiLontaniFraLoroVoglionoDireRottaEAlloraSiRiparte() {
        Telefono telefono = rotto(new UnrecoverableKeyException());
        for (int volta = 0; volta < 3; volta++) {
            telefono.rifiuta();
            telefono.adesso += 8 * ORA;
        }
        assertEquals(0, telefono.legge());
        assertEquals(1, telefono.buttate);
        // La chiave nuova parte senza colpe: un suo singulto è di nuovo un singulto.
        assertEquals(0, telefono.storia.momenti);
        telefono.deposito = PIENO;
        assertEquals(1, telefono.legge());
        telefono.guasto = new UnrecoverableKeyException();
        assertThrows(TalosTaskStore.Occupato.class, telefono::legge);
        assertEquals(PIENO, telefono.deposito);
    }

    @Test
    public void unaLetturaRiuscitaAzzeraIlConto() {
        Telefono telefono = rotto(new UnrecoverableKeyException());
        for (int volta = 0; volta < 3; volta++) {
            telefono.rifiuta();
            telefono.adesso += 2 * ORA;
        }
        telefono.guasto = null;
        assertEquals(1, telefono.legge());
        telefono.guasto = new UnrecoverableKeyException();
        telefono.rifiuta();
        assertEquals(1, telefono.storia.momenti);
    }

    @Test
    public void ilTelefonoAppenaAccesoNonSiContaMai() {
        Telefono telefono = rotto(new Definitiva());
        telefono.sbloccato = false;
        for (int volta = 0; volta < 10; volta++) {
            telefono.rifiuta();
            telefono.adesso += 24 * ORA;
        }
        assertEquals(0, telefono.storia.momenti);
    }

    @Test
    public void unRiavvioNonPerdeIlTempoGiaContatoENeNeInventa() {
        TalosTaskKeyRules.Storia prima = new TalosTaskKeyRules.Storia(3, 40 * ORA, 58 * ORA);
        assertEquals(prima, prima.dopo(5 * MINUTO));
        TalosTaskKeyRules.Storia presto = prima.dopo(5 * ORA);
        assertEquals(4, presto.momenti);
        assertEquals(23 * ORA, presto.ultimo - presto.primo);
        assertFalse(presto.perSempre());
        assertTrue(presto.dopo(6 * ORA).perSempre());
    }

    @Test
    public void seiOreDiRifiutiSenzaRiavvioNonBastano() {
        Telefono telefono = rotto(new UnrecoverableKeyException());
        for (int volta = 0; volta < 12; volta++) {
            telefono.rifiuta();
            telefono.adesso += ORA;
        }
    }

    @Test
    public void seLaChiaveNonSiLasciaTogliereIlDepositoResta() {
        Telefono telefono = rotto(new Definitiva());
        telefono.chiaveBloccata = true;
        telefono.rifiuta();
        telefono.chiaveBloccata = false;
        assertEquals(0, telefono.legge());
    }

    @Test
    public void unTestoStortoNonAccusaLaChiave() {
        Telefono telefono = rotto(new AEADBadTagException());
        assertEquals(0, telefono.legge());
        assertEquals(0, telefono.buttate);
        assertEquals(0, telefono.storia.momenti);
    }

    /** Anche sigillare passa di qui: con il deposito vuoto una chiave rotta si vede solo scrivendo. */
    @Test
    public void chiScriveSaCheLaChiaveERifattaEPuoRiprovare() throws Exception {
        Telefono telefono = rotto(new Definitiva());
        TalosTaskStore.Chiave chiave = telefono.chiave();
        Exception prima = telefono.guasto;
        TalosTaskKeyRules.Rifatta rifatta = assertThrows(TalosTaskKeyRules.Rifatta.class, () -> chiave.apri("righe"));
        assertSame(prima, rifatta.getCause());
        assertEquals("righe", chiave.apri("righe"));
        assertTrue(telefono.buttate == 1);
    }
}
