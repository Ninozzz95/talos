/*
 * La riga in cima a una lettura dell'agente (browser, fase 1, punto 5, 20/12/2026): chi guarda la copia testuale di una pagina deve
 * sapere che non è la pagina vera, o cerca un accesso e dei moduli che lì non possono esserci. Quando un motivo è già detto (il sito
 * vieta di essere mostrato, «qui sotto c'è il testo che ha letto l'agente») vince quello: due righe per lo stesso fatto sono rumore.
 */
import { t } from './lingua.js';

export function avvisoDellaLettura(scheda, modo, giaDetto) {
  if (giaDetto) return giaDetto;
  if (!scheda || scheda.tipo === 'viva' || scheda.rifiutata || modo === 'pagina' || !scheda.testo) return '';
  return t('browserVivo.textCopy');
}
