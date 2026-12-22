/*
 * VELOCITA V1.2 (riga 309), il preriscaldo della cache al tasto. Mentre la persona scrive, l interfaccia chiede al server di preparare la
 * cache del modello (`POST /api/v1/cache-prewarm`), cosi la risposta parte prima. E solo un ottimizzazione: ogni errore si tace.
 *
 * Regole (il server ha le sue, questa e la cortesia del client per non sprecare chiamate):
 * - una chiamata dopo 300 ms di quiete dei tasti (debounce);
 * - mai entro 4 minuti dall ultimo giro della sessione: la cache del fornitore vive 5 minuti, dopo un giro e ancora calda;
 * - mai entro 270 s dall ultimo preriscaldo della stessa sessione (lo stesso tetto del server);
 * - mai a interruttore spento: `/api/v1/cache-prewarm-settings` si legge una volta, poi si segue l evento della carta delle impostazioni;
 * - mai senza una sessione vera, mai con la casella vuota.
 */
export const QUIETE_MS = 300;
export const DOPO_IL_GIRO_MS = 4 * 60 * 1000;
export const TETTO_SESSIONE_MS = 270 * 1000;
export const EVENTO_IMPOSTAZIONE = 'talos:preriscaldo-cache';
const URL_IMPOSTAZIONE = '/api/v1/cache-prewarm-settings';

export function creaPreriscaldoAlTasto({
  invia,
  fetchFn = globalThis.fetch?.bind(globalThis),
  documento = globalThis.document,
  ora = () => Date.now(),
  imposta = (f, ms) => setTimeout(f, ms),
  annulla = (id) => clearTimeout(id),
} = {}) {
  /* null finche la lettura non risponde: nessuna chiamata a interruttore ignoto */
  let acceso = null;
  let attesa = null;
  let ultimo = null; // { sessionId, testo } dell ultimo tasto
  const giri = new Map(); // sessione -> ora dell ultimo giro
  const preriscaldi = new Map(); // sessione -> ora dell ultimo preriscaldo chiesto

  const sessioneVera = (id) => typeof id === 'string' && id.length > 0;
  const testoVero = (testo) => typeof testo === 'string' && testo.trim().length > 0;

  function puo(sessionId, adesso) {
    if (acceso !== true || !sessioneVera(sessionId)) return false;
    const giro = giri.get(sessionId);
    if (giro !== undefined && adesso - giro < DOPO_IL_GIRO_MS) return false;
    const prima = preriscaldi.get(sessionId);
    if (prima !== undefined && adesso - prima < TETTO_SESSIONE_MS) return false;
    return true;
  }

  function scatta() {
    attesa = null;
    const fermo = ultimo;
    const adesso = ora();
    if (!fermo || !testoVero(fermo.testo) || !puo(fermo.sessionId, adesso)) return;
    preriscaldi.set(fermo.sessionId, adesso); // segnato alla partenza: un errore non apre la porta a una raffica
    try { Promise.resolve(invia?.(fermo.sessionId)).catch(() => {}); } catch { /* solo un ottimizzazione */ }
  }

  function alTasto({ sessionId, testo } = {}) {
    ultimo = { sessionId, testo };
    if (attesa !== null) { annulla(attesa); attesa = null; }
    if (!testoVero(testo) || !puo(sessionId, ora())) return;
    attesa = imposta(scatta, QUIETE_MS);
  }

  function segnaGiro(sessionId) {
    if (attesa !== null) { annulla(attesa); attesa = null; }
    if (sessioneVera(sessionId)) giri.set(sessionId, ora());
  }

  const suCambio = (evento) => { if (typeof evento?.detail?.acceso === 'boolean') acceso = evento.detail.acceso; };
  documento?.documentElement?.addEventListener?.(EVENTO_IMPOSTAZIONE, suCambio);

  const pronto = (async () => {
    try {
      const risposta = await fetchFn(URL_IMPOSTAZIONE, { method: 'GET', credentials: 'same-origin', headers: { Accept: 'application/json' } });
      const dati = await risposta.json().catch(() => null);
      /* un evento della carta arrivato prima vince: e piu fresco */
      if (risposta.ok && typeof dati?.data?.acceso === 'boolean' && acceso === null) acceso = dati.data.acceso;
    } catch { /* interruttore ignoto: nessuna chiamata */ }
  })();

  return {
    alTasto,
    segnaGiro,
    pronto,
    distruggi() {
      if (attesa !== null) annulla(attesa);
      attesa = null;
      documento?.documentElement?.removeEventListener?.(EVENTO_IMPOSTAZIONE, suCambio);
    },
  };
}
