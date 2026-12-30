/*
 * Riga 316, lotto N1b — LA CORREZIONE DEL GIRO.
 *
 * La persona scrive mentre il modello sta rispondendo e vuole essere letta adesso. Lo Stop chiuderebbe il giro; qui si taglia SOLO
 * la richiesta in corso: il testo già scritto resta in storia, la coda viene consegnata, lo stesso giro continua con una richiesta nuova.
 *
 * ⛔ Non è un AbortSignal, di proposito: lungo la strada (adattatore del fornitore, pianificatore, ganci del contesto) un segnale
 *   abortito vuol dire «fermato dalla persona». Qui il taglio è una voce in più nella gara del lettore del flusso.
 * ⛔ Lo stato vive nell'oggetto: uno per giro, lo crea chi avvia il giro e lo passa a `talosLavora` come `correzioneDelGiro`.
 */

/** Il codice dell'errore che porta il taglio dal lettore del flusso al ciclo del giro. Non arriva mai alla persona. */
export const CODICE_CORREZIONE = 'TURN_CORRECTED';

export const FRASE_CHIAMATA_CORRETTA = '⛔ You sent a new message before this call was complete: it was not run.';

/** Taglio senza niente da consegnare (la persona ha ritirato il messaggio, o la coda è in pausa): la storia non può finire su una
 *  risposta a metà, perché i modelli che non accettano un prefill rifiuterebbero la richiesta. */
export const NOTA_CONTINUA_DOPO_CORREZIONE = '[TALOS: your previous answer was cut off mid-stream to deliver a new message, but there is no message to deliver. If you were about to call a tool, it did not run: call it now. Continue exactly where it stopped, without repeating what you already wrote.]';

/** Ciò che la gara del lettore riceve quando vince il taglio. */
export const SENTINELLA_CORREZIONE = Symbol('correzione-del-giro');

export const erroreDellaCorrezione = () => Object.assign(
  new Error('The request was cut to deliver a new message.'),
  { code: CODICE_CORREZIONE, correzioneDelGiro: true },
);

export const eCorrezioneDelGiro = (errore) => errore?.correzioneDelGiro === true;

/** N1c, «Invia ora»: il motivo con cui un comando del giro va in sfondo perché la persona ha scritto (non perché ha toccato la sua riga). */
export const MOTIVO_SFONDO_DEL_MESSAGGIO = 'sfondo-del-messaggio';
/** Chi ha messo il comando in sfondo, letto dal segnale: diventa `daSfondo` nell'esito. */
export const chiHaMessoInSfondo = (segnale) => (segnale?.reason === MOTIVO_SFONDO_DEL_MESSAGGIO ? 'messaggio' : 'persona');
/** La frase che il modello legge nell'esito: il comando non è finito e può ancora cambiare i file. */
export const FRASE_SFONDO_DEL_MESSAGGIO = 'moved to the background because the person sent a new message. It is still running and can still change files: do not start it again';

export function creaCorrezioneDelGiro() {
  let finito = false;
  let segnaleStop = null;
  /** Una richiesta di correzione fatta quando non si poteva tagliare, e non ancora coperta da una consegna della coda. */
  let attesa = false;
  let flusso = null;
  const fermo = () => finito || segnaleStop?.aborted === true;

  return Object.freeze({
    /**
     * La porta di chi corregge. Prima si mette il messaggio in coda, poi si chiama questa.
     * - `'tagliata'`: il modello stava scrivendo, la richiesta si chiude ora e la coda parte subito;
     * - `'aspetta'`: il giro è vivo ma qui non si taglia (strumenti al lavoro, risposta già finita, richiesta non ancora aperta,
     *   un taglio già in corso): la coda parte al prossimo punto di consegna;
     * - `'niente'`: il giro è finito o fermato, non c'era nulla da tagliare.
     */
    chiedi() {
      if (fermo()) return 'niente';
      if (flusso === null || flusso.tagliato || flusso.strumentoPartito || flusso.finita()) {
        attesa = true;
        return 'aspetta';
      }
      flusso.taglia();
      return 'tagliata';
    },

    /* ——— Da qui in giù: solo il nucleo. ——— */

    /** Lo Stop del giro: da quando scatta, nessuna correzione taglia più niente. */
    collega(segnale) { segnaleStop = segnale ?? null; },
    /** Un attrezzo è partito mentre il modello scriveva: questa risposta si lascia finire. */
    strumentoPartito() { if (flusso !== null) flusso.strumentoPartito = true; },
    staTagliando: () => flusso?.tagliato === true,
    /** Si chiama PRIMA di leggere la coda: ciò che arriva dopo resta in attesa. Dice se una correzione stava aspettando. */
    prendiAttesa() { const cera = attesa; attesa = false; return cera; },
    finisci() { finito = true; flusso = null; },

    /**
     * Il lettore apre il suo flusso. `finita()` dice, in quell'istante, se la risposta è già completa (o rifiutata).
     * Una correzione rimasta in attesa taglia subito: la coda è cambiata dopo che questa richiesta era stata composta.
     */
    apriFlusso(finita) {
      let sveglia;
      const taglio = new Promise((risolvi) => { sveglia = () => risolvi(SENTINELLA_CORREZIONE); });
      const mio = { tagliato: false, strumentoPartito: false, finita, taglia() { mio.tagliato = true; sveglia(); } };
      flusso = mio;
      if (attesa && !fermo()) mio.taglia();
      return Object.freeze({
        taglio,
        tagliato: () => mio.tagliato && !fermo(),
        /** Da qui `chiedi()` non taglia più questo flusso. */
        chiudi() { if (flusso === mio) flusso = null; },
      });
    },
  });
}
