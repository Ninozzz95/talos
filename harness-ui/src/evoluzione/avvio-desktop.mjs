// @ts-check
/*
 * Il solo punto dove Evolution si registra nel server (EV-1, lotto E, cablaggio; decisione del giudice del 14/12 su EVB-03).
 * Lo carica soltanto il guscio del PC, come `--import` del figlio prima di `server.mjs` (`desktop/runtime.mjs`, `creaAvvioFiglio`), nello
 * stesso processo: la porta (`../porta-evoluzione.mjs`) è lo stesso modulo che importa il server. Nessun file della CLI né del telefono lo
 * nomina o lo importa (prove EVB-02/03 di `tests/evoluzione-spenta-byte.test.mjs`).
 * Registra SOLO a Evolution accesa (costante del codice, cartella dei dati del PC, scelta della persona: `interruttore.mjs`); spenta, o con
 * un errore, non registra niente e il server resta quello di prima.
 * 0.2.10: a costante accesa la scelta della persona si legge dal suo registro (`accensione.mjs`); se è spenta, o non si legge, si registra
 * solo la porta minima che dice lo stato e salva la scelta. A costante spenta quel file non si carica e non esiste nessuna rotta.
 */
import { registraPorteEvoluzione } from '../porta-evoluzione.mjs';
import { EVOLUZIONE_NEL_CODICE, porteDellEvoluzione } from './interruttore.mjs';

/**
 * @param {{ porte?: (o: { acceso: () => boolean, env: Record<string, unknown> }) => Promise<any>, registra?: (p: any) => void,
 *   env?: Record<string, unknown>, costante?: boolean }} [opzioni] le prove passano `porte`, `registra` e `costante`; di serie quelli veri
 * @returns {Promise<boolean>} Evolution accesa o no (la porta da spenta non conta come accesa)
 */
export async function registraSeAccesa({ porte = porteDellEvoluzione, registra = registraPorteEvoluzione, env = process.env,
  costante = EVOLUZIONE_NEL_CODICE } = {}) {
  let accese = null;
  let accensione = null;
  let scelta = { accesa: false, avviso: null };
  try {
    if (costante === true) {
      accensione = await import('./accensione.mjs');
      scelta = accensione.leggiAccensione(env?.TALOS_DESKTOP_DATA_DIR);
    }
    accese = await porte({ acceso: () => scelta.accesa === true, env });
  } catch { /* un errore non accende */ }
  if (accese?.acceso === true) { registra(accese); return true; }
  const cartellaDati = env?.TALOS_DESKTOP_DATA_DIR;
  if (accensione === null || typeof cartellaDati !== 'string' || cartellaDati.trim() === '') return false;
  if (scelta.avviso !== null) console.error(`[evoluzione] scelta della persona ${scelta.avviso}: Evolution resta spenta`);
  registra(accensione.creaPorteDaSpenta({ cartellaDati }));
  return false;
}

await registraSeAccesa();
