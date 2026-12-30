/*
 * Riga 108 (22/12/2026, 0.2.10): la frase della carta quando l'azione cambia le impostazioni. Dice quante sono e come si chiamano, coi
 *   nomi che la persona legge nelle Impostazioni. I valori non si leggono nemmeno: una chiave d'accesso non può finire in una barra.
 */
import { tn } from './lingua.js';
import { eCartaImpostazioni, nomeImpostazione } from './impostazioni-dalla-chat.js';

/** `null` quando l'azione non è una carta di impostazioni, o non porta nessun cambio: chi chiama tiene la sua frase. */
export function fraseCambioImpostazioni(azione) {
  const cambi = eCartaImpostazioni(azione) && Array.isArray(azione.cambi) ? azione.cambi : [];
  if (!cambi.length) return null;
  const nomi = new Set();
  let ignote = 0;
  for (const cambio of cambi) {
    const nome = nomeImpostazione(cambio?.chiave, cambio?.nome);
    if (nome) nomi.add(nome); else ignote += 1;
  }
  const frase = tn('appSettings.card.wantsChangeOne', 'appSettings.card.wantsChangeMany', cambi.length);
  if (!nomi.size) return frase;
  const elenco = [...nomi];
  if (ignote) elenco.push(tn('appSettings.card.otherOne', 'appSettings.card.otherMany', ignote));
  return `${frase}: ${elenco.join(', ')}`;
}
