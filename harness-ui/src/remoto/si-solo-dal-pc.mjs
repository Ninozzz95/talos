/*
 * THE YES THAT COUNTS ONLY FROM THE COMPUTER (owner 20/12/2026, at every access level): pairing a new device, turning remote control on,
 * opening a folder for a device, unblocking one the person blocked. Whoever holds a paired phone must not widen its own access.
 * The device keeps the card and its no; every other card is answered from it as before.
 */
const DA_SOLO_SUL_PC = new Set(['remote_phone_pair', 'remote_phone_folder_allow', 'remote_phone_folder_unblock']);
/* ⛔ Only a card that says `acceso: false` turns remote control off: without the field it counts as one that turns it on. */
const siSoloDalPc = (azione) => DA_SOLO_SUL_PC.has(azione?.tipo) || (azione?.tipo === 'remote_control' && azione.acceso !== false);

/** The card with what a device shows in place of the yes: `frase` in English, `fraseChiave` for the two languages (i18n `server`). */
export const conSiSoloDalPc = (azione) => (siSoloDalPc(azione)
  ? { ...azione, siSoloSulPC: { fraseChiave: 'server.approval.onlyOnComputer', frase: 'To allow this, answer on the computer. From here you can only deny it.' } }
  : azione);

/**
 * The refusal of a yes that does not come from the computer, or null. `confermatoDa` is stamped by the route (`http-app.mjs`), never by the
 * body; a shape nobody knows is not the computer. Absent, or `terminale` = a caller inside this process: the person at the terminal of the
 * CLI, on this computer (an automatic yes of the CLI carries its reason, and the registry already turns it into a no on these cards).
 */
export function rifiutoDelSiDaUnDispositivo(azione, si, confermatoDa) {
  if (!si || confermatoDa === undefined || ['finestra-pc', 'terminale'].includes(confermatoDa?.tipo) || !siSoloDalPc(azione)) return null;
  return { erroreAvvio: 'You can allow this only on the computer. From this device you can only deny it.', code: 'APPROVAL_ANSWER_FORBIDDEN', reason: 'permission-yes-only-on-computer' };
}
