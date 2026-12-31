import { resolve } from 'node:path';
import { scriviAtomico } from './research-store.mjs';

// Le finestre Desktop e gli strumenti dell'agente passano dallo stesso server.
// La coda deve comprendere anche la lettura, altrimenti due scritture atomiche
// possono comunque partire dalla stessa versione e perdere un campo modificato.
const code = new Map();

export async function inCodaArchivio(percorso, operazione) {
  // Il lettore dello store traduce un id non valido nel suo consueto *_NOT_FOUND.
  if (!percorso) return operazione();
  const assoluto = resolve(percorso);
  const chiave = process.platform === 'win32' ? assoluto.toLowerCase() : assoluto;
  const precedente = code.get(chiave);
  // L'errore resta al suo chiamante. Il prossimo tentativo rilegge l'ultimo file valido.
  const corrente = (precedente ?? Promise.resolve()).then(operazione, operazione);
  code.set(chiave, corrente);
  try {
    return await corrente;
  } finally {
    if (code.get(chiave) === corrente) code.delete(chiave);
  }
}

export function salvaVoce(percorso, voce, deps) {
  return scriviAtomico(percorso, JSON.stringify(voce, null, 2), deps);
}
