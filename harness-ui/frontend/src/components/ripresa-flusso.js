/*
 * Riga 309, VELOCITÀ V1 (18/12/2026), quick win 5 «flusso verso il client» — QUANDO riaprire il flusso degli eventi di una sessione.
 *
 * - Prima caduta: la riprende l'EventSource da solo, dopo il `retry:` del server (250 ms, `src/http-lifecycle.mjs`
 *   `RIPRESA_SSE_MS`) e con `Last-Event-ID`: niente buchi né doppioni.
 * - Cadute di fila senza un'apertura in mezzo: il flusso si chiude e si riapre a mano con un riposo che cresce (1, 2, 4, 8, 10 s),
 *   così un PC spento non riceve quattro tentativi al secondo per sempre.
 * - `online` e il ritorno alla scheda (`visibilitychange` con `visible`): si riapre SUBITO, senza aspettare il riposo.
 * Chi riapre (`riapri`) riparte dall'ultima sequenza vista (`?after=`), perché un EventSource nuovo non manda `Last-Event-ID`.
 * Codex riprende il suo flusso di eventi MCP con un'attesa fissa di 1 s e al più 3 tentativi
 * (`codex-rs/app-server/src/request_processors/mcp_event_stream.rs:29-30`, TALOS-RICERCHE/concorrenti/codex-2026-12-02): qui la prima
 * ripresa è a 250 ms, le seguenti riposano, e non ci si arrende mai finché la chat è aperta.
 */
export const ATTESE_RIPRESA_MS = Object.freeze([1000, 2000, 4000, 8000, 10000]);

export function creaRipresaFlusso({
  riapri,
  daRiaprire,
  finestra = globalThis.window,
  documento = globalThis.document,
  pianifica = (fn, ms) => globalThis.setTimeout(fn, ms),
  annulla = (id) => globalThis.clearTimeout(id),
  attese = ATTESE_RIPRESA_MS,
} = {}) {
  let cadute = 0;
  let timer = null;
  const fermaTimer = () => { if (timer !== null) { annulla(timer); timer = null; } };
  const ora = () => {
    fermaTimer();
    if (!daRiaprire()) return false;
    riapri();
    return true;
  };
  const suOnline = () => { ora(); };
  const suVisibilita = () => { if (documento?.visibilityState === 'visible') ora(); };
  finestra?.addEventListener?.('online', suOnline);
  documento?.addEventListener?.('visibilitychange', suVisibilita);
  return Object.freeze({
    /** Il flusso si è aperto: il conto delle cadute riparte. */
    aperto() { cadute = 0; fermaTimer(); },
    /** Il flusso è caduto ed EventSource sta riprovando: la prima volta lo lascia fare, poi chiude e riposa. Torna i ms di riposo, o 0. */
    caduto(chiudi) {
      cadute += 1;
      if (cadute === 1) return 0;
      chiudi();
      const ms = attese[Math.min(cadute - 2, attese.length - 1)];
      fermaTimer();
      timer = pianifica(() => { timer = null; if (daRiaprire()) riapri(); }, ms);
      return ms;
    },
    ora,
    smonta() {
      fermaTimer();
      finestra?.removeEventListener?.('online', suOnline);
      documento?.removeEventListener?.('visibilitychange', suVisibilita);
    },
  });
}
