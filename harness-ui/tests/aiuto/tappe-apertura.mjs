/*
 * The legs of opening a chat, measured in the page: click -> first event of the story -> end mark arrived -> end mark read by
 * the page -> veil gone -> last line painted. `tappeApertura` and `trasportoNudo` are sent to the browser as text: everything
 * they use must be inside them.
 */
export const CONFINE_STORIA = 'talos.fine-rigiocata';

/** Init script: it must run before the page's own code, because it stands between the page and its EventSource. */
export function tappeApertura(confine) {
  const Vera = window.EventSource; const b = { corrente: null, Vera }; window.__tappe = b;
  const segna = (nome) => { const c = b.corrente; if (c && c.da !== null) c[nome] ??= performance.now() - c.da; };
  window.EventSource = class extends Vera {
    constructor(...a) {
      super(...a); let finita = false;
      /* The page sets `onmessage` later, so this listener always runs first: the time is the arrival, not the work. */
      this.addEventListener('message', (e) => {
        if (finita) return; const testo = e.data; segna('primoEvento');
        if (testo.length > 2000 || !testo.includes(confine)) return;
        finita = true; segna('fineArrivata');
        /* The page queues the events and reads `data` when their turn comes. */
        Object.defineProperty(e, 'data', { configurable: true, get() { segna('fineLetta'); return testo; } });
      });
    }
  };
  b.arma = () => { b.corrente = { da: null }; };
  b.clic = (quando) => { if (b.corrente) b.corrente.da = quando; };
  b.veloCaduto = () => segna('veloCaduto');
  b.leggi = () => { const { da, ...tappe } = b.corrente ?? {}; return tappe; };
}

/** The same stream opened with nobody listening but a counter: server and transport alone. */
export function trasportoNudo([id, confine]) {
  return new Promise((ok, ko) => {
    const da = performance.now(); const s = new window.__tappe.Vera(`/api/v1/sessions/${encodeURIComponent(id)}/events`); let primo = null; let eventi = 0;
    s.onmessage = (e) => {
      primo ??= performance.now() - da; eventi += 1; if (e.data.length > 2000 || !e.data.includes(confine)) return;
      s.close(); ok({ primo, fine: performance.now() - da, eventi });
    };
    s.onerror = () => { s.close(); ko(new Error('the bare stream failed')); };
  });
}
