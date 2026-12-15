/*
 * M8 (13/12/2026) — «Output intero salvato · Apri». Quando un attrezzo ha stampato più di quanto entra nella chat, il kernel salva
 *   l'uscita intera in un file della chat (`uscite/<id>`) e al modello manda testa, coda e il percorso. Alla persona la riga lo dice
 *   nelle parole di casa, con un bottone che apre il file col programma predefinito del sistema.
 * - La riga nasce SOLO dal campo tipato `uscitaSalvata` dell'evento (`agui-events.mjs`, `uscitaSalvataValida`), mai dal testo.
 * - «Apri» manda al server solo il NOME del file: il server lo cerca dentro la cartella delle uscite di QUESTA chat
 *   (`session-registry.mjs`, `apriUscitaSalvata`), mai un percorso scelto dal client.
 * - Quando l'uscita NON è stata salvata (troppo grande, spazio della chat finito, scrittura fallita) la riga lo dice, senza bottone.
 */
import { t, tn } from './lingua.js';
import { uscitaSalvataDaMostrare } from './esito-comando.js';

const MOTIVO_IN_CHIAVE = Object.freeze({ 'troppo-grande': 'tooLarge', 'chat-piena': 'chatFull', scrittura: 'writeFailed' });

/**
 * Aggiunge la riga in coda al corpo dell'esito. Una volta sola per corpo.
 * @param {{ corpo: Element, uscitaSalvata: unknown, apri: (nome:string)=>unknown }} parti
 * @returns {Element|null} la riga aggiunta, o `null`
 */
export function segnaUscitaSalvata({ corpo, uscitaSalvata, apri }, opzioni = {}) {
  const uscita = uscitaSalvataDaMostrare(uscitaSalvata);
  if (!corpo || !uscita || corpo.dataset?.uscitaSalvata) return null;
  const documentObj = opzioni.document || corpo.ownerDocument || globalThis.document;
  corpo.dataset.uscitaSalvata = uscita.salvata ? uscita.nome : uscita.motivo;
  const riga = documentObj.createElement('p');
  riga.className = 'talos-tool-row__uscita-salvata talos-muted';
  const misura = [
    tn('chat.command.savedOutput.charsOne', 'chat.command.savedOutput.charsMany', uscita.caratteri, { n: uscita.caratteri.toLocaleString() }),
    tn('chat.command.savedOutput.linesOne', 'chat.command.savedOutput.linesMany', uscita.righe, { n: uscita.righe.toLocaleString() }),
  ].join(', ');
  if (!uscita.salvata) {
    riga.textContent = `${t(`chat.command.savedOutput.notSaved.${MOTIVO_IN_CHIAVE[uscita.motivo]}`)} · ${misura}`;
    corpo.append(riga);
    return riga;
  }
  const frase = documentObj.createElement('span');
  frase.textContent = `${t('chat.command.savedOutput.saved')} · `;
  frase.title = misura;
  const bottone = documentObj.createElement('button');
  bottone.type = 'button';
  bottone.textContent = t('chat.command.savedOutput.open');
  bottone.setAttribute('aria-label', `${t('chat.command.savedOutput.open')}: ${t('chat.command.savedOutput.saved')} (${misura})`);
  bottone.addEventListener('click', (evento) => {
    evento?.stopPropagation?.();
    if (typeof apri === 'function') apri(uscita.nome);
  });
  riga.append(frase, bottone);
  corpo.append(riga);
  return riga;
}
