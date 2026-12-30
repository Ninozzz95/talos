/*
 * Il filo fra la vista viva e la pagina vera sul server: lo schermo che arriva, i gesti che partono, e QUANDO la pagina si chiude.
 *
 * ⛔ 20/12/2026 (browser, fase 1, punto 1). Fino a ieri la pagina si chiudeva a ogni `visibilitychange` verso `hidden`: bastava
 *   ridurre TALOS, o coprirlo con un'altra finestra, per perdere l'accesso appena fatto e il modulo a metà. La regola era nata il
 *   07/9 per non lasciare un Chromium acceso a chi ricarica, e confondeva «non mi guardano» con «se ne sono andati». Adesso:
 *     nascosta  ⇒ si ferma la TRASMISSIONE (il server smette di dipingere per nessuno); la pagina resta com'è;
 *     visibile  ⇒ la trasmissione riparte sulla stessa pagina;
 *     `pagehide` (finestra chiusa o ricaricata) ⇒ si chiude, con `sendBeacon`, che arriva anche a pagina morta;
 *     finestra morta senza avviso ⇒ ci pensa la scadenza del server (`src/browser-scadenza.mjs`).
 */
import { t } from './lingua.js';

const VISTA = '/api/v1/browser/vivo';

export function creaCollegamentoBrowser({
  sessione,
  suMessaggio,
  suFermo,
  suAssente, // la pagina vera non c'è più (scaduta, o il server è ripartito)
  documento = globalThis.document,
  finestra = globalThis.window,
  navigatore = globalThis.navigator,
  EventSourceFn = globalThis.EventSource,
  fetchFn = globalThis.fetch,
} = {}) {
  const coda = `?sessione=${encodeURIComponent(sessione)}`;
  let flusso = null;
  let avviato = false;
  let finito = false;

  function ferma() {
    const suo = flusso;
    flusso = null;
    try { suo?.close(); } catch { /* già chiuso */ }
  }

  /*
   * `EventSource` e non un WebSocket: la trasmissione va in una direzione sola (i gesti tornano con delle POST) e si riaggancia da
   * solo quando la rete singhiozza.
   */
  function segui() {
    if (!avviato || finito || flusso || documento?.visibilityState === 'hidden') return;
    const suo = new EventSourceFn(`${VISTA}/schermo${coda}`);
    flusso = suo;
    suo.onmessage = (evento) => {
      if (flusso !== suo) return; // un messaggio già in coda quando il flusso è stato chiuso
      let messaggio = null;
      try { messaggio = JSON.parse(evento.data); } catch { return; }
      if (messaggio?.codice === 'BROWSER_VIVO_SCHEDA_ASSENTE') {
        // ⛔ qui il riaggancio automatico chiederebbe per sempre una pagina che non c'è
        chiudi();
        suAssente?.();
        return;
      }
      suMessaggio?.(messaggio);
    };
    suo.onerror = () => { if (flusso === suo) suFermo?.(); };
  }

  function suVisibilita() { if (documento.visibilityState === 'hidden') ferma(); else segui(); }

  function suUscita() {
    const dove = `${VISTA}/chiudi${coda}`;
    try {
      if (navigatore?.sendBeacon) navigatore.sendBeacon(dove, new Blob([], { type: 'application/json' }));
      else void fetchFn(dove, { method: 'POST', keepalive: true });
    } catch { /* la finestra sta morendo: resta la scadenza del server */ }
  }

  documento?.addEventListener('visibilitychange', suVisibilita);
  finestra?.addEventListener('pagehide', suUscita);

  /** Smonta il filo, senza chiudere la pagina sul server: quello lo fa chi smonta la vista. */
  function chiudi() {
    finito = true;
    ferma();
    documento?.removeEventListener('visibilitychange', suVisibilita);
    finestra?.removeEventListener('pagehide', suUscita);
  }

  return { avvia() { avviato = true; segui(); }, chiudi };
}

/** Manda un gesto e, se non arriva, lo DICE: prima il rifiuto finiva in un `catch` vuoto e la pagina sembrava ignorare la persona. */
export async function inviaGestoVerificato(gesto, { invia, avvisa }) {
  try {
    await invia(gesto);
    return true;
  } catch {
    avvisa?.(t('browserVivo.gestureLost'));
    return false;
  }
}
