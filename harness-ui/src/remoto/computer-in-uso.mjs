/*
 * The 6-digit code says WHO the device is, so only the person confirms it. Computer use already skips TALOS' own windows, but TALOS opened
 * in an ordinary browser is a window like the others: while computer use works, and for a moment after its last step (a click can still be
 * arriving), the confirmation is refused. Owner 20/12/2026: with Full access the QR has no card, so this is the step that remains.
 */
export const CODA_DOPO_IL_PASSO_MS = 5_000;
let inCorso = 0;
let ultimoPasso = -Infinity;

export const computerInUso = (ora = Date.now()) => inCorso > 0 || ora - ultimoPasso < CODA_DOPO_IL_PASSO_MS;

export function segnaComputerInUso(ospite, { orologio = Date.now } = {}) {
  return async (nome, argomenti, opzioni = {}) => {
    if (opzioni.fase !== 'esegui') return ospite(nome, argomenti, opzioni);
    inCorso += 1;
    try { return await ospite(nome, argomenti, opzioni); } finally { inCorso -= 1; ultimoPasso = orologio(); }
  };
}
