/*
 * 16/12/2026 — G1 flows, lot L1: the real host for agent(prompt, options) of a program.
 *
 * A child starts through the SAME port as delega_sottotask: `delega(task, folder, options)` has the shape of the session
 * registry's onDelega (catalog agent, model check, solo-start cap, then subagentOrchestrator.delegaSottoTask), which answers
 * at once with { esito: 'avviato', childId } or { esito: 'rifiutato', codice, motivo }. The child's answer arrives later:
 * `attendiConclusione(childId, { signal })` waits for it (wired to the registry's onFiglioConclusoFn in L2).
 * Options: agente, schema, sforzo, modello, modalita ('lettura' only: 'modifica' arrives with the worktree in L7), label,
 * phase. No new model tool, no change to delega_sottotask, its profiles or the prompt prefix.
 */
import { eModelloLocale, nomeDelModelloChiesto } from '../kernel/chiamata-nel-testo.mjs';
import { WorkflowProgramError } from './recinto.mjs';

const OPZIONI = new Set(['agente', 'schema', 'sforzo', 'modello', 'modalita', 'label', 'phase']);

function opzioneNonValida(message) {
  return new WorkflowProgramError('WORKFLOW_PROGRAM_OPTION_INVALID', message);
}

/** Checks agent() options and maps them to the delega_sottotask names. */
export function opzioniDelFiglio(options = {}) {
  if (options === null || typeof options !== 'object' || Array.isArray(options)) throw opzioneNonValida('agent() options must be an object');
  for (const name of Object.keys(options)) {
    if (!OPZIONI.has(name)) throw opzioneNonValida(`agent() does not know the option «${name}»`);
  }
  const modalita = options.modalita ?? 'lettura';
  if (modalita === 'modifica') {
    throw new WorkflowProgramError('WORKFLOW_PROGRAM_WRITE_NOT_YET',
      'agent() with modalita «modifica» is not available yet: program children are read-only until isolated worktrees arrive (L7)');
  }
  if (modalita !== 'lettura') throw opzioneNonValida('agent() modalita must be «lettura»');
  for (const name of ['agente', 'sforzo', 'modello']) {
    if (options[name] !== undefined && (typeof options[name] !== 'string' || options[name].length === 0 || options[name].length > 200)) {
      throw opzioneNonValida(`agent() option «${name}» must be a short text`);
    }
  }
  if (options.schema !== undefined && (options.schema === null || typeof options.schema !== 'object')) throw opzioneNonValida('agent() option «schema» must be a JSON schema object');
  return {
    modalita: 'lettura',
    ...(options.agente !== undefined ? { agente: options.agente } : {}),
    ...(options.schema !== undefined ? { formaRisultato: options.schema } : {}),
    ...(options.sforzo !== undefined ? { sforzo: options.sforzo } : {}),
    ...(options.modello !== undefined ? { modello: options.modello } : {}),
  };
}

/** Checks prompt and options before any spend is reserved (esegui-programma asks this first, cure 7 of 16/12). */
export function controllaChiamata(prompt, options) {
  const opzioni = opzioniDelFiglio(options ?? {});
  if (typeof prompt !== 'string' || prompt.length === 0) throw opzioneNonValida('agent() needs a prompt');
  return opzioni;
}

function fermato() {
  return Object.assign(new WorkflowProgramError('WORKFLOW_PROGRAM_STOPPED', 'the agent() call was stopped'), { name: 'AbortError' });
}

/** Resolves with `promessa`, or rejects as stopped as soon as `signal` aborts (the promise keeps running: the caller handles it). */
function finoAlloStop(promessa, signal) {
  if (!signal) return promessa;
  if (signal.aborted) return Promise.reject(fermato());
  let togli;
  const stop = new Promise((_ok, ko) => {
    const ferma = () => ko(fermato());
    signal.addEventListener('abort', ferma, { once: true });
    togli = () => signal.removeEventListener('abort', ferma);
  });
  return Promise.race([promessa, stop]).finally(togli);
}

function valoreDi(fine, childId) {
  if (fine?.esito !== 'succeeded') {
    // cure C2: a child stopped at its own spend cap comes back with its code and a clear reason the program can read
    throw Object.assign(new WorkflowProgramError(typeof fine?.codice === 'string' ? fine.codice : 'WORKFLOW_PROGRAM_CHILD_FAILED',
      `the child agent ended with «${String(fine?.esito ?? 'unknown')}»${typeof fine?.motivo === 'string' && fine.motivo ? `: ${fine.motivo}` : ''}`),
      { costUsd: typeof fine?.costUsd === 'number' ? fine.costUsd : undefined });
  }
  return { value: fine.valore !== undefined ? fine.valore : fine.testo ?? null, costUsd: typeof fine.costUsd === 'number' ? fine.costUsd : undefined, childId };
}

/*
 * Owner decision 3 (16/12), cure R2 of 17/12: a child on a LOCAL model holds the one local turn of this process from its
 * start to its end (one local engine on the machine): the other local calls wait in call order, a stopped one leaves the
 * queue. A model is local by its provider, as the rest of the server tells it (kernel/chiamata-nel-testo.mjs eModelloLocale:
 * `local:`, `locale-ospite:` or a provider whose catalog is `runtime-locale`), never by the model name. A call with no
 * `modello` runs on the parent's model (`modelloDelPadre`, a text or a function read at each call). Cloud children keep
 * the program's own cap (meta.maxAgents in the sandbox).
 *
 * Cure A1 of the lot verification (17/12): «local» is decided on the RESOLVED model. Only the delegation knows the model
 * behind a catalog agent or a profile (`agente` wins over `modello` in onDelega), so before the child starts the host asks
 * nothing of the program: up front a call counts as local when it names an agent or when its model is unknown (no
 * `modello` and no known parent model), and the delegation then tells the real model through
 * `delega(..., { signal, modelloRisolto })`: `await modelloRisolto(model or null for the parent model)` takes the local turn
 * for a local model (also when the program declared a cloud one) and gives it back for a cloud one, before the child starts.
 */
// both are process state, declared in kernel/stato-della-sessione.mjs: they empty when the local children end
let turnoLocaleOccupato = false;
const attesaDelTurnoLocale = new Set(); // a Set keeps the insertion order: the queue is served first in, first out

function lasciaIlTurno() {
  let lasciato = false;
  return () => {
    if (lasciato) return;
    lasciato = true;
    const [prossimo] = attesaDelTurnoLocale;
    if (prossimo) { attesaDelTurnoLocale.delete(prossimo); prossimo(); } else turnoLocaleOccupato = false;
  };
}

/** Resolves with the release of the local turn once it is ours; rejects as stopped (and leaves the queue) on abort. */
function prendiIlTurnoLocale(signal) {
  if (!turnoLocaleOccupato) {
    turnoLocaleOccupato = true;
    return Promise.resolve(lasciaIlTurno());
  }
  return new Promise((ok, ko) => {
    const via = () => { attesaDelTurnoLocale.delete(entra); ko(fermato()); };
    const entra = () => { signal?.removeEventListener('abort', via); ok(lasciaIlTurno()); };
    attesaDelTurnoLocale.add(entra);
    signal?.addEventListener('abort', via, { once: true });
  });
}

/*
 * Cure A2 of the lot verification (17/12): a stopped call answers at once, but its local turn passes on only once the
 * stopped child is really still (fermaFiglio resolved, or the child ended), with a bound so that a child that never
 * answers cannot hold the one local engine forever. Before, the turn passed on at the stop and two local children ran
 * together while the first one was stopping (probe s-tetto T7, peak 2).
 */
export const TURNO_DOPO_LO_STOP_MS = 30_000;

/** The local turn of one agent() call: taken at most once, given back at most once (up front, at the resolution, at the end). */
function turnoDellaChiamata(signal) {
  let lascia = null;
  return {
    async prendi() { if (!lascia) lascia = await prendiIlTurnoLocale(signal); },
    tiene() { return lascia !== null; },
    lascia() { const via = lascia; lascia = null; via?.(); },
    /** Hands the turn over to `promessa`: it is given back when the promise settles, or after the bound. */
    finché(promessa) {
      const via = lascia;
      lascia = null;
      const fine = Promise.resolve(promessa).catch(() => {}); // settled or failed, never an unhandled rejection
      if (!via) return;
      const tetto = setTimeout(via, TURNO_DOPO_LO_STOP_MS);
      tetto.unref?.();
      fine.then(() => { clearTimeout(tetto); via(); });
    },
  };
}

/*
 * Review cures of 16/12 (giro 3, passo 1):
 *   - the stop reaches the child: a stopped run never starts a child, the delegation gets the signal, and a child that was
 *     started is stopped through `fermaFiglio(childId)` when the signal aborts (the stop and an error that ends the run inside
 *     parallel() both abort it), also when the delegation answers after the stop;
 *   - a child started but whose id could not be written to the record is stopped (best effort) and the call ends as
 *     WORKFLOW_PROGRAM_CHILD_NOT_RECORDED, which the record turns into an UNCERTAIN attempt, never a failed one;
 *   - `rispostaDelFiglio(childId)` gives the answer of a child that already ended well (resume after a crash).
 */
export function creaHostDelegato({ delega, attendiConclusione, esitoDelFiglio, fermaFiglio, cartella, modelloDelPadre } = {}) {
  if (typeof delega !== 'function' || typeof attendiConclusione !== 'function') {
    throw new WorkflowProgramError('WORKFLOW_PROGRAM_INVALID_HOST', 'delega and attendiConclusione are required');
  }
  const modelloDelPadreOra = () => (typeof modelloDelPadre === 'function' ? modelloDelPadre() : modelloDelPadre);
  // an unknown model counts as local: the one local engine is never shared on a guess
  const eLocale = (modello) => typeof modello !== 'string' || eModelloLocale(nomeDelModelloChiesto(modello));
  const localePrevisto = (opzioni) => opzioni.agente !== undefined || eLocale(opzioni.modello ?? modelloDelPadreOra());
  const ferma = async (childId) => {
    if (typeof fermaFiglio !== 'function') return false;
    try { await fermaFiglio(childId); return true; } catch { return false; }
  };
  /** Stops a child; when the stop does not reach it and the call holds the local turn, waits for the child to end. */
  const finoAFermo = (childId, tiene) => ferma(childId).then((fermo) => (fermo || !tiene ? undefined : attendiConclusione(childId, {})));
  /** Starts the child through the delegation port and waits for its answer (the stop reaches it at every step). */
  async function avviaEAttendi(prompt, opzioni, ctx, signal, turno) {
    if (signal?.aborted) throw fermato();
    const modelloRisolto = async (modello) => {
      if (signal?.aborted) throw fermato();
      if (eLocale(modello ?? modelloDelPadreOra())) await turno.prendi(); else turno.lascia();
    };
    const delegazione = Promise.resolve(delega(prompt, cartella, opzioni, { signal, modelloRisolto }));
    let avvio;
    try { avvio = await finoAlloStop(delegazione, signal); } catch (error) {
      // a child the delegation starts after the stop is stopped as soon as its id is known, and keeps the turn until still
      const tiene = turno.tiene();
      turno.finché(delegazione.then((tardi) => (tardi?.esito === 'avviato' && typeof tardi.childId === 'string'
        ? finoAFermo(tardi.childId, tiene) : undefined)));
      throw error;
    }
    if (avvio?.esito !== 'avviato' || typeof avvio.childId !== 'string') {
      throw new WorkflowProgramError(typeof avvio?.codice === 'string' ? avvio.codice : 'WORKFLOW_PROGRAM_CHILD_REFUSED',
        `the child agent was not started: ${String(avvio?.motivo ?? 'refused')}`);
    }
    const childId = avvio.childId;
    if (typeof ctx.registraFiglio === 'function') {
      try { await ctx.registraFiglio(childId); } catch (error) {
        const fermatoDavvero = await ferma(childId);
        throw Object.assign(new WorkflowProgramError('WORKFLOW_PROGRAM_CHILD_NOT_RECORDED',
          `the child agent started but its id could not be recorded: ${String(error?.message ?? error)}`), { childId, fermatoDavvero });
      }
    }
    const suStop = () => { turno.finché(finoAFermo(childId, turno.tiene())); };
    if (signal?.aborted) { suStop(); throw fermato(); }
    signal?.addEventListener('abort', suStop, { once: true });
    try {
      return valoreDi(await finoAlloStop(Promise.resolve(attendiConclusione(childId, { signal })), signal), childId);
    } finally { signal?.removeEventListener('abort', suStop); }
  }

  return {
    ...(typeof esitoDelFiglio === 'function' ? { esitoDelFiglio } : {}),
    ...(typeof fermaFiglio === 'function' ? { fermaFiglio: ferma } : {}),
    controllaChiamata,
    async rispostaDelFiglio(childId, { signal } = {}) {
      return valoreDi(await finoAlloStop(Promise.resolve(attendiConclusione(childId, { signal })), signal), childId);
    },
    async agent(prompt, options, ctx = {}) {
      const opzioni = controllaChiamata(prompt, options);
      const signal = ctx.signal instanceof AbortSignal ? ctx.signal : undefined;
      if (signal?.aborted) throw fermato();
      const turno = turnoDellaChiamata(signal);
      if (localePrevisto(opzioni)) await turno.prendi();
      try { return await avviaEAttendi(prompt, opzioni, ctx, signal, turno); } finally { turno.lascia(); }
    },
  };

}
