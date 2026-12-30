/**
 * Quando una scheda del browser pilotato se ne va da sé, e CHI lo controlla.
 *
 * ⛔ 20/12/2026 (browser, fase 1, punto 2). Due difetti nello stesso posto:
 *   1. dieci minuti per tutti: chi stava compilando un modulo e cambiava finestra per un quarto d'ora lo trovava vuoto;
 *   2. la scadenza si guardava SOLO aprendo un'altra pagina: con la finestra morta senza avviso (processo ucciso, computer sospeso)
 *      il suo Chromium restava acceso finché qualcuno non ne apriva una. Adesso c'è un controllo periodico, che vive quanto le schede.
 */

/** Chi ha solo guardato: dieci minuti, il tempo di leggere una pagina. */
export const INATTIVITA_MS = 10 * 60 * 1000;
/** Chi ha cliccato o scritto: là dentro può esserci un modulo a metà o un accesso appena fatto. */
export const INATTIVITA_INTERAGITA_MS = 60 * 60 * 1000;
export const CONTROLLO_MS = 60 * 1000;

/** La rotella no: scorrere è leggere, e non lascia niente da perdere. */
const GESTI_CHE_LASCIANO_QUALCOSA = new Set(['clic', 'tasto']);

export function creaScadenza({
  inattivitaMs = INATTIVITA_MS,
  inattivitaInteragitaMs = Math.max(inattivitaMs, INATTIVITA_INTERAGITA_MS),
  controlloMs = CONTROLLO_MS,
  orologio = () => Date.now(),
  intervallo = setInterval,
  fermaIntervallo = clearInterval,
} = {}) {
  let controllo = null;

  const scadenza = {
    tocca(scheda) { scheda.toccataA = orologio(); },

    segnaGesto(scheda, tipo) {
      scadenza.tocca(scheda);
      if (GESTI_CHE_LASCIANO_QUALCOSA.has(tipo)) scheda.interagita = true;
    },

    /** Una scheda seguita non scade: una pagina ferma non manda fotogrammi, ma davanti c'è una persona. */
    scaduta(scheda) {
      if (scheda.ferma) return false;
      return orologio() - scheda.toccataA > (scheda.interagita ? inattivitaInteragitaMs : inattivitaMs);
    },

    /** `giro` chiude le scadute; `restano` dice se c'è ancora qualcosa da sorvegliare. Un controllo solo, e non tiene vivo il processo. */
    sorveglia(giro, restano) {
      if (controllo !== null) return;
      controllo = intervallo(async () => {
        await giro();
        if (!restano()) scadenza.smetti();
      }, controlloMs);
      controllo?.unref?.();
    },

    smetti() {
      if (controllo === null) return;
      fermaIntervallo(controllo);
      controllo = null;
    },
  };
  return scadenza;
}
