/*
 * 05/11/2026 — PROGRAM RUNNER, BLOCK 1 of decision 234: the sandbox (recinto.mjs) + the keyed journal (giornale-chiave.mjs).
 *
 * For every agent() call of the program: the key is computed in CALL order (journal.beginRun().nextKey), the journal is
 * looked up; a hit is served with replayed: true and costs nothing (no spend reservation); a miss reserves spend, calls the
 * host, and records the result only when it succeeded. A failure to record never fails the run: it is counted in
 * usage.journal.recordFailures, written in the diagnostics, and the next run goes live for that call. Every diagnostic has
 * `message` (for the log: may hold absolute paths and fs text) and `safeMessage` (fixed English, no path: the one to give the model).
 *
 * The host receives (prompt, options, { signal, key, index, phase, label }): the key lets block 2 attach the call to its
 * activity; the signal aborts when the run ends (stop, cap, error), so the host can cancel its model call.
 *
 * REVIEW CURES (05/11): the live value is passed through the stable JSON before it is recorded and returned, so a live run and
 * a resumed run hand the program the SAME value ({z:1,a:2} came back as [z,a] live and [a,z] on replay; undefined, -0 and a
 * Date made every record fail). Two runs of this process asking the same key at once share ONE live call (the second waits
 * for the first; if the first fails, the second goes live itself): before, both paid.
 */
import { randomUUID } from 'node:crypto';

import { createKeyedJournal, safeDiagnosticMessage } from './giornale-chiave.mjs';
import { jsonStabile } from './json-stabile.mjs';

import { LIMITI_DEL_SERVER, apriRegistroDelProgramma, depositoNelloStore } from './programma-registro.mjs';
import { WorkflowProgramError, eseguiNelRecinto } from './recinto.mjs';
import { createWorkflowStore } from './store.mjs';

/** Live calls in flight in this process, by data root + workflow + key. */
const inFlight = new Map();

export async function eseguiProgramma({ source, args, workflowDataRoot, workflowId, runId, host, caps, spend, signal, onEvent, maxResultBytes, registro = false, store, rootSessionId, impronta, stima } = {}) {
  if (!host || typeof host.agent !== 'function') {
    throw new WorkflowProgramError('WORKFLOW_PROGRAM_INVALID_HOST', 'host.agent(prompt, options, ctx) is required');
  }
  const journal = createKeyedJournal({ workflowDataRoot, workflowId, ...(maxResultBytes ? { maxResultBytes } : {}) });
  await journal.sweepTemporaries();
  const keys = journal.beginRun(runId);
  const counts = { replayed: 0, live: 0, recordFailures: 0, shared: 0 };
  const extraDiagnostics = [];

  // G1 flows L1 (16/12): with `registro: true` (only true: cure 7), every live call is an agent-session Activity of a run of
  // kind «programma»; the value goes to the keyed journal INSIDE the Activity, before it is completed. Without it the path is
  // the old one. The record holds the run's lock until the run ends (cure 2 of 16/12).
  // Flussi L1 passo 2: the record is a run of kind «programma» of the workflow store (the server's own store when it passes
  // one; otherwise one opened here on the same data root and closed at the end).
  // A store already owned (another resume opened it first) is the same answer as a run already open: busy, never opened twice.
  const storeMio = registro === true && !store
    ? await createWorkflowStore({ workflowDataRoot, resultLimits: LIMITI_DEL_SERVER }).catch((error) => {
      if (error?.code !== 'WORKFLOW_STORE_OWNED') throw error;
      throw new WorkflowProgramError('WORKFLOW_PROGRAM_RUN_BUSY', 'the workflow store of this data root is held by another opener; this program run was not opened twice');
    })
    : null;
  let record = null;
  try {
    record = registro === true
      ? await apriRegistroDelProgramma({
        workflowDataRoot, workflowId, runId, esitoDelFiglio: host.esitoDelFiglio, rispostaDelFiglio: host.rispostaDelFiglio, fermaFiglio: host.fermaFiglio,
        deposito: depositoNelloStore({ store: store ?? storeMio, workflowDataRoot, workflowId, runId, rootSessionId: rootSessionId ?? randomUUID(), impronta, stima }), // G1 flows L2 d3: optional, into run_created
      })
      : null;
  } catch (error) {
    await storeMio?.close();
    throw error;
  }

  // Cure 7 of 16/12: options and prompt are checked, and the record chooses the node (an uncertain call is refused), BEFORE
  // the spend is reserved: a refused call costs nothing.
  const live = async (prompt, options, ctx, key) => {
    if (typeof host.controllaChiamata === 'function') host.controllaChiamata(prompt, options);
    const call = (extra = {}) => callHost(prompt, options, ctx, key, extra);
    if (!record) {
      await ctx.reserve();
      return call();
    }
    return record.esegui({
      key, index: ctx.index, label: ctx.label, phase: ctx.phase, signal: ctx.signal, chiama: call,
      servi: (risposta) => fissa(risposta, key), prenota: () => ctx.reserve(),
    });
  };

  const callHost = async (prompt, options, ctx, key, extra) => {
    const result = await host.agent(prompt, options, { signal: ctx.signal, key, index: ctx.index, phase: ctx.phase, label: ctx.label, ...extra });
    counts.live += 1;
    return fissa(result, key);
  };

  /** Stable JSON of a host answer (a live call or the adopted answer of a child that ended well), recorded under its key. */
  const fissa = async (result, key) => {
    const costUsd = typeof result?.costUsd === 'number' ? result.costUsd : undefined;
    let value;
    // A value JSON cannot hold fails the call, and the call still cost what the host reported.
    try { value = JSON.parse(jsonStabile(result?.value)); } catch (error) { throw Object.assign(error, { costUsd }); }
    try { await journal.record(key, { value, costUsd, runId }); } catch (error) {
      counts.recordFailures += 1;
      const code = typeof error?.code === 'string' ? error.code : 'WORKFLOW_REPLAY_RECORD_FAILED';
      // 0.2.4 block 4, item 3: a refusal the journal already diagnosed for this key (same code) is counted, not written twice.
      const told = journal.diagnostics.some((d) => d.code === code && d.key === key);
      if (!told && extraDiagnostics.length < 100) extraDiagnostics.push({ code, key, message: String(error?.message ?? error), safeMessage: safeDiagnosticMessage(code) });
    }
    return { value, costUsd };
  };

  const agent = async (prompt, options, ctx) => {
    const key = keys.nextKey(prompt, options);
    const hit = await journal.lookup(key);
    if (hit) {
      counts.replayed += 1;
      return { value: hit.value, costUsd: 0, replayed: true };
    }
    const slot = `${workflowDataRoot}\0${workflowId}\0${key}`;
    const other = inFlight.get(slot);
    if (other) {
      try {
        const value = await other;
        counts.shared += 1;
        return { value, costUsd: 0, replayed: true };
      } catch { /* the first caller failed: this one goes live itself */ }
    }
    const mine = live(prompt, options, ctx, key);
    const shared = mine.then((r) => r.value);
    shared.catch(() => {});
    inFlight.set(slot, shared);
    try {
      const { value, costUsd } = await mine;
      return { value, costUsd, replayed: false };
    } finally {
      if (inFlight.get(slot) === shared) inFlight.delete(slot);
    }
  };

  let outcome;
  let risultato = null;
  try {
    outcome = await eseguiNelRecinto({ source, args, agent, spend, caps, signal, onEvent });
    // the program ended with its value: the store run ends too (a doubtful call keeps it open for the next opening)
    // G1 flows L2 (e) part 2: the value becomes the run's final result; a value the store could not keep is said, never hidden
    if (outcome.outcome === 'ok') {
      const fine = await record?.finisci(outcome.value);
      if (fine?.risultato) risultato = fine.risultato;
      if (fine?.guasto) extraDiagnostics.push({ code: 'WORKFLOW_PROGRAM_VALUE_NOT_RECORDED', key: null, message: String(fine.guasto?.message ?? fine.guasto), safeMessage: 'The value of the program was not kept in the run record.' });
    }
    // G1 flows L2 d4: a run the PERSON stopped (abort reason 'user', session-registry fermaIFlussiDellaRadice) ends cancelled in
    // the store; any other abort (a dying process, a server closing) leaves the run open for the resume to reconcile.
    // A failure to write the cancel is said, never hidden.
    else if (outcome.outcome === 'stopped' && signal?.aborted && signal.reason === 'user') {
      try { await record?.annulla(); } catch (error) {
        extraDiagnostics.push({ code: 'WORKFLOW_PROGRAM_CANCEL_NOT_RECORDED', key: null, message: String(error?.message ?? error), safeMessage: 'The stop was not written in the run record.' });
      }
    }
  } finally {
    try { await record?.chiudi(); } finally { await storeMio?.close(); }
  }
  return { ...outcome, ...(risultato ? { risultato } : {}), usage: { ...outcome.usage, journal: { ...counts, repaired: journal.valuesRepaired } }, diagnostics: [...journal.diagnostics, ...extraDiagnostics] };
}
