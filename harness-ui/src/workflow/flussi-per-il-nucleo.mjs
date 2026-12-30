/**
 * What the desktop host gives the shared kernel for the workflow programs (20/12/2026, KERNEL-BOUNDARY). The kernel is also the
 * CLI's and the phone's, so it imports nothing from `workflow/`: the host that gives `onFlussoFn` gives this object beside it, as
 * `flussiFn`. Without it, or with a piece missing, the kernel hides `workflow_run` and `workflow_guide` and refuses a call to them.
 *
 * Nothing is decided here: the four functions are the ones of `flussi-prova.mjs` (dry run), `flussi-sempre.mjs` (the key and the
 * check of an «always», tied to the program's sha256) and `flussi-accesso-pieno.mjs` (Full access read at the start).
 * The dry run is loaded at its first use: it brings the QuickJS sandbox, which no session without a program needs.
 */
import { CARTA_ACCESSO_PIENO, NOTA_ACCESSO_PIENO, flussoInAccessoPieno } from './flussi-accesso-pieno.mjs';
import { chiaveSempreFlusso, sempreCopreFlusso } from './flussi-sempre.mjs';

export const FLUSSI_PER_IL_NUCLEO = Object.freeze({
  provaASecco: async (richiesta) => (await import('./flussi-prova.mjs')).provaASecco(richiesta),
  chiaveSempreFlusso,
  sempreCopreFlusso,
  flussoInAccessoPieno,
  cartaAccessoPieno: CARTA_ACCESSO_PIENO,
  notaAccessoPieno: NOTA_ACCESSO_PIENO,
});
