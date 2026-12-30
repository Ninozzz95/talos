/*
 * Riga 290, parte del PC (P036, reperto 10 della revisione Gemini del 02/12): formattare un disco cancella tutto quello che c'è sopra,
 * ma la domanda «Vuoi formattare il disco?» (o «Format the disk?», «Wipe the drive?», «Formattarlo ora?» sotto «Il disco nell'unità E:
 * non è formattato.») passava senza carta: il verbo «formattare» non era fra i verbi di cancellazione di protezioni.mjs. Qui, in un
 * modulo a sé (protezioni.mjs sta al tetto del cricchetto), la regola stretta: una DOMANDA della finestra con un verbo che formatta o
 * azzera, e la finestra nomina un disco, un'unità, una chiavetta, una scheda, una partizione o un volume.
 * Falsi allarmi tenuti fuori: «Vuoi formattare il testo?», «Applicare la formattazione?», «Format the document?» (nessun disco);
 * il passato («Il disco è stato formattato.») e il negato («Non formattare») non sono verbi di questa regola.
 * Modulo PURO: niente I/O, niente import.
 */
const VERBO_CHE_FORMATTA = /(?<![\p{L}\p{N}])(?<!(?:non|don't|do not) )(?:formatta(?:re|rlo|rla|rli|rle|rne)?|format(?:ting)?|wipe|wiping|inizializza(?:re|rlo|rla)?|initiali[sz]e)(?![\p{L}\p{N}])/iu;
const UN_DISCO = /(?<![\p{L}\p{N}])(?:dischi|disco|unità|chiavett[ae]|sched[ae](?: sd| di memoria)?|partizion[ei]|volum[ei]|disks?|drives?|partitions?|volumes?|usb|sd card|memory card)(?![\p{L}\p{N}])/iu;

/**
 * La finestra chiede di formattare (o azzerare) un disco?
 * @param {Array<{testo: string, domanda: boolean}>} frasi le frasi della finestra, come le dà frasiDi di protezioni.mjs
 * @returns {boolean}
 */
export function chiedeDiFormattareUnDisco(frasi) {
  if (!frasi.some((f) => UN_DISCO.test(f.testo))) return false;
  return frasi.some((f) => f.domanda && VERBO_CHE_FORMATTA.test(f.testo));
}
