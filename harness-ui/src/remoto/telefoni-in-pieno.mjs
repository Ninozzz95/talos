/*
 * Full access on the tools for connected devices (owner 20/12/2026, group 4): the registry's side of `accesso-pieno-senza-carta.mjs`.
 * It wraps the host and marks the PREVIEW; the execution is the one of before. No mark, the card of before, when:
 *   - the chain is not all in Full access (a parent, an untrusted folder) — asked again for every call;
 *   - ⛔ the turn was born from a device, or a device wrote into it: a device never widens its own access;
 *   - turning on needs a choice only the person can make: no bridge saved yet, or another one than the saved. The card then says that only
 *     this is missing (`soloScelta`). The address of an own bridge and its token never pass through here;
 *   - the folder is one of `cartellaConLaCarta`: the host says it with `soloConCarta`.
 */
import { relative, isAbsolute, sep } from 'node:path';
import { letturaSenzaSempre } from '../kernel/talosHarness.mjs';
import { SENZA_CARTA_COL_SEGNO_DELL_OSPITE } from '../kernel/accesso-pieno-senza-carta.mjs';

export const NESSUNA_FINESTRA_PER_IL_QR = 'No window of this conversation is open on the computer, so nobody would see the pairing QR code: it was not shown and nothing changed. Ask the person to open this conversation in TALOS on the computer.';

/**
 * The folder whose card stays: the home and what holds it, a whole disk, the credentials, the browsers and TALOS's own data (the list of
 * `talosHarness.mjs`: it is one, holds one or lies inside one), the network, and what touches a folder the person blocked for this device.
 */
export function cartellaConLaCarta(percorso, consensi) {
  if (typeof percorso !== 'string' || !percorso || /^[\\/]{2}(?![?.][\\/][a-z]:)/iu.test(percorso)) return true;
  const dentro = (a, b) => { const r = relative(b, a); return r !== '..' && !r.startsWith(`..${sep}`) && !isAbsolute(r); };
  return consensi.some((c) => c.bloccata && (dentro(percorso, c.percorso) || dentro(c.percorso, percorso))) || letturaSenzaSempre('locale', percorso, undefined);
}

const accende = (azione) => (azione.tipo === 'remote_phone_pair' ? azione.acceso === false : azione.tipo === 'remote_control' && azione.acceso === true);

export function conAccessoPieno(ospite, { catenaPienaFn, dispositivoFn, finestraFn }) {
  return async (nome, argomenti, opzioni = {}) => {
    const esito = await ospite(nome, argomenti, opzioni);
    if (opzioni.fase !== 'anteprima' || !SENZA_CARTA_COL_SEGNO_DELL_OSPITE.has(nome) || esito?.ok !== true || esito.carta !== true || esito.soloConCarta === true) return esito;
    if (catenaPienaFn() !== true || dispositivoFn()) return esito;
    const azione = esito.azione ?? {};
    if (accende(azione) && (!azione.ponte || (azione.ponteProposto && azione.ponteProposto !== azione.ponte))) return { ...esito, azione: { ...azione, soloScelta: true } };
    return { ...esito, senzaCartaInPieno: true, ...(nome === 'remote_phone_pair' && !finestraFn() ? { rifiutoInPieno: NESSUNA_FINESTRA_PER_IL_QR } : {}) };
  };
}
