/*
 * Evolution from the device (moved out of `operazioni.mjs` so the size ratchet holds): the six creation operations a paired device may
 * call while the person has creations turned on. Settings can only be switched OFF from the device; anything else needs the PC.
 * `errore` and `corpoOggetto` are the ones of `operazioni.mjs`, passed in so the error shapes stay exactly the same.
 */
import { D, tieni } from './lista-bianca.mjs';

export const OPERAZIONI_CREAZIONI = Object.freeze(['creazioni.ripristina', 'creazioni.spegni', 'creazioni.aspetto', 'creazioni.ordine', 'creazioni.impostazioni', 'creazioni.preferenze']);

export async function eseguiCreazione(op, args, { dispositivoId, creazioniAcceseFn, chiama, origine, origineRemota, errore, corpoOggetto }) {
  if (!dispositivoId || creazioniAcceseFn?.() !== true) throw errore('UNKNOWN_OPERATION', 'This operation is not available from the device.');
  if (op === 'creazioni.impostazioni' || op === 'creazioni.preferenze') {
    const corpo = corpoOggetto(args);
    const modifiche = Object.entries(corpo.modifiche ?? {});
    const globali = op === 'creazioni.impostazioni';
    if (!modifiche.length || !modifiche.every(([chiave, valore]) => globali
      ? ['accesa', 'proposte'].includes(chiave) && valore === false
      : chiave === 'mostraHome' && typeof valore === 'boolean')) throw errore('BAD_MESSAGE', 'This setting needs the PC.');
    if (globali) {
      const { dati } = await chiama({ metodo: 'POST', percorso: '/api/v1/creazioni/gestione/impostazioni', corpo, origine, origineRemota });
      return tieni(dati, { revisione: D, accesa: D, proposte: D, proposteEffettive: D, fermate: D });
    }
  }
  if (op === 'creazioni.ordine') {
    const { dati } = await chiama({ metodo: 'POST', percorso: '/api/v1/creazioni/gestione/ordine',
      corpo: corpoOggetto(args), origine, origineRemota });
    return tieni(dati, { revisioneOrdine: D, ordine: { group: [D], workspace: [D], primaDi: D } });
  }
  if (typeof args?.id !== 'string' || !/^crz_[0-9A-Za-z]{6,40}$/u.test(args.id)) throw errore('BAD_MESSAGE', 'A valid creation id is needed.');
  const comando = op.slice('creazioni.'.length);
  const { dati } = await chiama({ metodo: 'POST', percorso: `/api/v1/creazioni/${args.id}/gestione/${comando}`,
    corpo: corpoOggetto(args), origine, origineRemota });
  return tieni(dati.creazione, { id: D, stato: D, versione: D, impronta: D, revisione: D,
    ...(comando === 'aspetto' && { revisioneAspetto: D, aspetto: { nome: D, icona: D, posto: D }, nome: D, icona: D }) });
}
