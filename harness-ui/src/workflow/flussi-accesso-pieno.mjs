/**
 * G1 flows, 0.2.10 (20/12/2026). Owner's law of 12/10/2026: Full access never asks, except for saved credentials and critical
 * deletions (decision 155). `workflow_run` is neither, so with Full access a program starts without the approval card.
 *
 * This decides ONE start, right before it happens: it reads the session's level again here (the same live reader the kernel
 * uses before each tool), so a level lowered while the dry run was working brings the card back. Only the exact level counts;
 * a reader that throws or answers something else means «card». The program, the model's arguments, the host's preview and the
 * saved consents are not parameters on purpose: none of them can declare the level.
 *
 * No card also means that nobody is there to notice a Stop or a Plan switch that came during the dry run, so both are checked
 * here and refuse. Synchronous: nothing can change between this answer and the start. It gives no consent to the children.
 *
 * Sources (read on 20/12/2026): codex-2026-12-02/codex-rs/core/src/exec_policy.rs:908-912 (AskForApproval::Never allows the
 * command and relies on the sandbox); claude-code-2026-12-02/CHANGELOG.md:3574 (a tool that asked in bypass mode was fixed as a bug).
 */

/** The value of `carta` for a start nobody was asked about: never 'persona', which means that the person said yes. */
export const CARTA_ACCESSO_PIENO = 'accesso-pieno';

/** Said to the model in the result, so that it does not tell the person that they approved the run. */
export const NOTA_ACCESSO_PIENO = 'Full access: started without asking. Tell the person what is running and that they can stop it.';

/** @returns {{ pieno: boolean, rifiuto?: string }} `pieno: false` = the usual card; `rifiuto` = nothing starts. */
export function flussoInAccessoPieno({ livelloDelGiro, livelloLetto, permessiCorrentiFn, modalitaOperativaCorrenteFn, giroCreazione, segnaleStop }) {
  if (giroCreazione) return { pieno: false }; // a creation's turn was not started by the person: it asks at every level
  let livello = livelloDelGiro;
  if (typeof permessiCorrentiFn === 'function') {
    try { livello = livelloLetto(permessiCorrentiFn()?.livelloAccesso); } catch { livello = null; }
  }
  if (livello !== 'accesso-pieno') return { pieno: false };
  if (segnaleStop?.aborted) return { pieno: false, rifiuto: 'The person stopped the turn.' };
  if (typeof modalitaOperativaCorrenteFn === 'function') {
    let modalita = null;
    try { modalita = modalitaOperativaCorrenteFn(); } catch { /* unreadable: treated as Plan */ }
    if (modalita !== 'normale') return { pieno: false, rifiuto: 'Plan mode is on now: a program cannot start.' };
  }
  return { pieno: true };
}
