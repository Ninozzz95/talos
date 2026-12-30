/**
 * MCP of one turn: how it opens, and who closes it. Moved out of `agent-service.mjs` (size ratchet, 22/12/2026), same behaviour.
 *
 * The turn takes its MCP servers in `preparaMcpDelTurno`, long before the main `try` of the session whose `finally` closes
 * them. An exception in between (the `talos.mcp-avvio` event, the plugins, Forge) skipped that `finally`: the MCP turn stayed
 * open (`turniAperti` stuck, the idle timer never started). `conGuardiaMcp` closes it in that case. From `affidata` on, the
 * `finally` does it, so it is closed exactly once.
 */
import { randomUUID } from 'node:crypto';
import { segnaTappa } from './velocita/sonde.mjs';

/** Runs `avviaDentro(opzioni, guardia)`; on an exception raised before the hand-over it closes the MCP turn, then rethrows. */
export async function conGuardiaMcp(avviaDentro, opzioni) {
  const guardia = { chiudi: null, affidata: false };
  try {
    return await avviaDentro(opzioni, guardia);
  } catch (errore) {
    if (!guardia.affidata && guardia.chiudi) { try { await guardia.chiudi(); } catch { /* the real cause stays the error above */ } }
    throw errore;
  }
}

/**
 * Connects the MCP servers of the turn, or closes the ones left alive by earlier turns when this turn has none.
 * `chiudiMcp` is always defined (it does nothing when no server was prepared).
 */
export async function preparaMcpDelTurno({
  cartella, cartellaTrustMcp, solaLetturaDelega, onElicitazioneMcp, cacheMcp, segnaleStop, preparaFn, onEvento, runId, guardia,
}) {
  if (!cartellaTrustMcp || solaLetturaDelega) {
    /* No trust folder in this turn (the folder got a "No") or a read-only delegation: no server is connected, so the clients
       still alive from earlier turns are closed here, as they would be without the cache. */
    if (cacheMcp) await cacheMcp.chiudiTutti();
    return { toolMcp: undefined, chiamaToolMcpFn: undefined, chiudiMcp: async () => {} };
  }
  segnaTappa(runId, null, 'mcp-inizio');
  const preparato = await preparaFn({ cartella, cartellaTrust: cartellaTrustMcp, ...(typeof onElicitazioneMcp === 'function' ? { onElicitazione: onElicitazioneMcp } : {}),
    ...(cacheMcp ? { cacheMcp } : {}), ...(segnaleStop ? { segnaleStop } : {}) });
  guardia.chiudi = preparato.chiudiTutti; // before the event below: an exception there must close the turn too
  segnaTappa(runId, null, 'mcp-fine', { server: Array.isArray(preparato.esiti) ? preparato.esiti.length : 0 });
  /*
   * Owner 17/10/2026 ("notice in chat + state in Extensions"): servers that did not start ended in `falliti` and were dropped
   *   silently here, so the person did not know that a server was down, nor why. Like Codex ("MCP client for `x` failed to
   *   start: ...", `tui/src/chatwidget/tests/mcp_startup.rs:536-565`) the outcome of every server becomes a DURABLE event: the
   *   chat says which one does not start (once, until the outcome changes), the Extensions page reads it next to the server.
   *   It blocks nothing: the session goes on with the servers that started. A delegation that edits and a Workflow step start
   *   MCP too (only limited delegations skip it, `delegation-contract.mjs:22-24`): the event goes in THEIR session.
   */
  if (Array.isArray(preparato.esiti) && preparato.esiti.length > 0) {
    await onEvento({ type: 'CUSTOM', name: 'talos.mcp-avvio', value: { id: randomUUID(), esiti: preparato.esiti } }, { durable: true });
  }
  return { toolMcp: preparato.toolMcp, chiamaToolMcpFn: preparato.chiamaToolMcpFn, chiudiMcp: preparato.chiudiTutti };
}
