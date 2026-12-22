/**
 * VELOCITA V1.2, prima meta (riga 309 dell owner, 18/12/2026): la PRECONNESSIONE verso il fornitore scelto.
 *
 * Quando l utente apre una sessione, il primo giro paga DNS + TCP + TLS (da 2 a 4 andate e ritorni) prima ancora
 * che il modello riceva un byte. Qui quella spesa si anticipa: un `OPTIONS /` verso l ORIGINE del fornitore, sullo
 * STESSO dispatcher condiviso che useranno i giri (`dispatcherDiGenerazione`), cosi il socket caldo resta nel suo pool.
 *
 * Cosa NON parte mai di qui:
 *  · nessun corpo, nessuna chiave, nessuna intestazione dell utente: un `OPTIONS /` nudo, che nessun fornitore conta come
 *    richiesta al modello (zero token);
 *  · nessun dato della conversazione: si legge solo il nome del modello per trovarne l origine nel registro;
 *  · nessun errore verso chi chiama: una preconnessione fallita costa zero, il giro vero si apre la sua connessione.
 * Perche OPTIONS e non HEAD: undici chiude il socket dopo OGNI HEAD (`lib/dispatcher/client-h1.js`, «Close after a HEAD
 * request to interop with misbehaving servers», mcollina/undici#258), quindi un HEAD scalderebbe un socket buttato via
 * (misurato 18/12: HEAD + giro = 2 connessioni). OPTIONS non ha quella regola, e torna nel pool.
 * Proxy e certificati: il dispatcher e lo stesso dei giri (la sua classe e quella del dispatcher globale di Node,
 * cioe `EnvHttpProxyAgent` con HTTPS_PROXY; NODE_EXTRA_CA_CERTS lo legge Node stesso), quindi la strada e la stessa.
 */
import { REGISTRO_FORNITORI } from './provider-registry.mjs';
import { separaFonteModello } from './model-destination.mjs';

/** Una seconda apertura verso la stessa origine entro questa finestra non manda niente: il socket e ancora caldo. */
export const FINESTRA_PRECONNESSIONE_MS = 30_000;
const TETTO_PRECONNESSIONE_MS = 5_000;

/**
 * L origine (schema + host + porta) del fornitore di un modello, dal registro; `null` se non si sa.
 * @param {unknown} modello
 * @returns {string|null}
 */
export function origineDelFornitore(modello) {
  if (typeof modello !== 'string' || modello.trim() === '') return null;
  try {
    const { fonte } = separaFonteModello(modello);
    const base = REGISTRO_FORNITORI[fonte]?.baseUrl;
    return typeof base === 'string' && base ? new URL(base).origin : null;
  } catch {
    return null;
  }
}

/**
 * L origine da scaldare SOLO se e quella che il giro usera davvero, verso un fornitore che la persona ha scelto:
 *  · fornitore in cloud (origine `https:`), mai un motore locale;
 *  · con una chiave configurata (`haChiave`), cioe un fornitore che la persona ha attivato;
 *  · senza un indirizzo suo (`runtimeDi(fonte).endpointConfigured`, o la variabile d ambiente del registro): li l origine
 *    del registro NON e quella del giro, e non si contatta.
 * @param {{ haChiave: (fonte: string) => boolean, runtimeDi?: (fonte: string) => any, ambiente?: Record<string, string|undefined> }} dipendenze
 * @returns {(modello: unknown) => string|null}
 */
export function creaOrigineConsentita({ haChiave, runtimeDi = () => null, ambiente = process.env } = {}) {
  return function origineConsentita(modello) {
    const origine = origineDelFornitore(modello);
    if (!origine || !origine.startsWith('https://')) return null;
    try {
      const { fonte } = separaFonteModello(modello);
      if (typeof haChiave !== 'function' || haChiave(fonte) !== true) return null;
      if (runtimeDi(fonte)?.endpointConfigured === true) return null;
      if ((REGISTRO_FORNITORI[fonte]?.envIndirizzo ?? []).some((nome) => typeof ambiente?.[nome] === 'string' && ambiente[nome].trim() !== '')) return null;
      return origine;
    } catch {
      return null;
    }
  };
}

/**
 * @param {{ fetchDiRete?: typeof fetch, dispatcherFn: () => any, origineFn?: (modello: unknown) => string|null, ora?: () => number }} dipendenze
 * @returns {(modello: unknown) => Promise<boolean>} vero se ha aperto (o riscaldato) una connessione
 */
export function creaPreconnessione({ fetchDiRete = fetch, dispatcherFn, origineFn = origineDelFornitore, ora = Date.now } = {}) {
  const ultime = new Map();
  return async function preconnetti(modello) {
    let origine = null;
    try { origine = origineFn(modello); } catch { origine = null; }
    if (!origine) return false;
    const adesso = ora();
    if (adesso - (ultime.get(origine) ?? -Infinity) < FINESTRA_PRECONNESSIONE_MS) return false;
    ultime.set(origine, adesso);
    const dispatcher = typeof dispatcherFn === 'function' ? dispatcherFn() : null;
    try {
      const risposta = await fetchDiRete(`${origine}/`, {
        method: 'OPTIONS', redirect: 'manual', signal: AbortSignal.timeout(TETTO_PRECONNESSIONE_MS), ...(dispatcher ? { dispatcher } : {}),
      });
      /* Il corpo (di solito vuoto o un 404 corto) va LETTO fino in fondo: solo cosi il socket torna nel pool.
         Uno lungo si lascia cadere: costa il socket, mai la memoria. */
      const lunghezza = Number(risposta?.headers?.get?.('content-length') ?? 0);
      if (Number.isFinite(lunghezza) && lunghezza <= 65_536) await risposta?.arrayBuffer?.();
      else await risposta?.body?.cancel?.();
      /* undici rimette il socket nel pool un giro di eventi DOPO la fine del corpo: chi aspetta questa promessa trova
         gia il socket libero (misurato 18/12: senza questa attesa un giro immediato apriva una seconda connessione). */
      await new Promise((fatto) => setImmediate(fatto));
      return true;
    } catch {
      ultime.delete(origine);
      return false;
    }
  };
}
