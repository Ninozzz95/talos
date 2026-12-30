/*
 * 0.2.10, fast start: the last conversation can open before its row of the list has arrived, so for a moment the page does not know its
 * model nor its permission and shows the default ones. A message sent in that moment waits in the field, in plain sight, and leaves by
 * itself ONCE when the row is here; if the person has changed the words or the conversation in the meantime it stays in the field.
 */
export function creaInvioInAttesa() {
  let attesa = null;
  return {
    /** The contract of this conversation is not known until `arrivo` settles (also badly: the server holds the true one and starts the turn with it). */
    segna(sessionId, arrivo) {
      if (sessionId === null) return;
      const mia = { sessionId, invia: null }; attesa = mia;
      const fine = () => { if (attesa !== mia) return; attesa = null; mia.invia?.(); };
      void Promise.resolve(arrivo).then(fine, fine);
    },
    /** True: do not send now. `adesso` reads the open conversation and the words; `invia` is called later only if both are the same. */
    trattieni(adesso, invia) {
      const prima = adesso();
      if (!attesa || attesa.sessionId !== prima.sessionId) return false;
      attesa.invia = () => { const dopo = adesso(); if (dopo.sessionId === prima.sessionId && dopo.testo === prima.testo) invia(); };
      return true;
    },
  };
}

/** A draft kept for this conversation and words typed before it came back: both stay, the older first. */
export function unisciBozza(salvata, scritta) {
  if (!scritta.trim() || scritta.startsWith(salvata)) return scritta.trim() ? scritta : salvata;
  return `${salvata}\n${scritta}`;
}
