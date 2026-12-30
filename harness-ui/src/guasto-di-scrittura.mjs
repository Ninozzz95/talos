/*
 * 25/12/2026: a durable chat record refused by the disk no longer closes TALOS.
 *
 * `broadcast` hands back the promise of the durable write, and most of its callers never look at it: when the disk refused the
 * record (ENOSPC) Node ended the whole server for an unhandled rejection. `guarda` attaches one handler that says the failure in
 * the server log and hands back THE SAME promise: whoever awaits it still receives the rejection, so a save that must succeed
 * still fails closed.
 *
 * The log line carries only the kind of event and the error code, never the message, a path, an id or any content. The same
 * failure is said once every ten minutes and the next line counts what was left unsaid, as Codex does with `last_logged_error`
 * (codex-rs/rollout/src/recorder.rs:1840-1853: an error is logged again only when it changes).
 */
const INTERVALLO_MS = 10 * 60_000;
const TETTO_COPPIE = 200;
const NOME = /^[\w.:-]{1,80}$/;
const CODICE = /^[A-Z][A-Z0-9_]{0,63}$/;

const semplice = (valore, forma) => typeof valore === 'string' && forma.test(valore);

/** `orologio` in milliseconds, monotonic by default: a change of the computer's clock neither silences nor repeats a line. */
export function creaGuardiaDiScrittura({ orologio = () => performance.now(), scrivi = (riga) => console.error(riga), tettoCoppie = TETTO_COPPIE } = {}) {
  const dette = new Map(); // 'kind|code' → { alle, taciute }, oldest line first
  /* The error already said for an event: a promise derived from a guarded one brings the same pair, and is not counted twice. */
  const giaDetto = new WeakMap();

  function diciGuasto(evento, errore) {
    if (evento !== null && typeof evento === 'object') {
      if (giaDetto.has(evento) && giaDetto.get(evento) === errore) return;
      giaDetto.set(evento, errore);
    }
    const tipo = semplice(evento?.type, NOME) ? evento.type : 'UNKNOWN';
    const cosa = tipo === 'CUSTOM' && semplice(evento.name, NOME) ? `${tipo} ${evento.name}` : tipo;
    const codiceLetto = errore?.code;
    const codice = semplice(codiceLetto, CODICE) ? codiceLetto : 'UNKNOWN';
    const chiave = `${cosa}|${codice}`;
    const adesso = orologio();
    const prima = dette.get(chiave);
    if (prima && adesso - prima.alle < INTERVALLO_MS) { prima.taciute += 1; return; }
    dette.delete(chiave);
    if (dette.size >= tettoCoppie) dette.delete(dette.keys().next().value);
    dette.set(chiave, { alle: adesso, taciute: 0 });
    scrivi(`[session-store] durable record not saved: ${cosa} (${codice})${prima?.taciute ? `; ${prima.taciute} more like this since the last line` : ''}`);
  }

  return function guarda(promessa, evento) {
    /* The handler itself never throws: its own failure would be the unhandled rejection it is here to prevent. */
    promessa.catch((errore) => { try { diciGuasto(evento, errore); } catch { /* the log is news only */ } });
    return promessa;
  };
}

/** One for the whole process: the log it writes to is one. */
export const guardaScrittura = creaGuardiaDiScrittura();
