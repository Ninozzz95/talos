/*
 * 22/12/2026 (0.2.11): Windows shuts down, restarts or signs out with TALOS open. Two events reach a BrowserWindow, visible or hidden:
 *   - `query-session-end` is a QUESTION the user, or another app, can still cancel, and nobody tells us. Nothing is closed and nothing is
 *     blocked (no preventDefault): the server says when the lines already in the queue are on disk.
 *   - `session-end` is final. When its handler returns Windows may end the process at once, and Electron does it by itself. The orderly
 *     exit starts here, with a time shorter than the normal one.
 * Both WAIT INSIDE the handler, on purpose: while it has not returned, Windows does not go on. The server is a process of its own with no
 * window, so Windows may end it before the shell in the final step: the question is the last moment it is alive for sure.
 * The event loop is stopped meanwhile, so nothing here waits for a message or an `exit` event: the receipt is a file, the end is the pid.
 */
import { existsSync, mkdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { MARGINE_FIGLIO_MS, TETTO_DOMANDA_MS, TETTO_FINE_SESSIONE_MS } from './lifecycle.mjs';

const STESSA_DOMANDA_MS = 1_000; // every window gets the event, one right after the other: one wait is enough
const cella = new Int32Array(new SharedArrayBuffer(4));
function dormiDavvero(ms) { try { Atomics.wait(cella, 0, 0, ms); } catch { /* not allowed to sleep here: the loop just turns faster */ } }
function vivoDavvero(proc) {
  if (!proc.pid || proc.exitCode != null || proc.signalCode != null) return false;
  try { process.kill(proc.pid, 0); return true; } catch (errore) { return errore?.code === 'EPERM'; } // signal 0 only asks
}

export function creaFineSessione({ figli, cartella, esci, registra = () => {}, vivo = vivoDavvero, dormi = dormiDavvero, adesso = () => performance.now() }) {
  let finita = false; let ultimaRisposta = -Infinity; let numero = 0;
  const processi = () => [...figli].map(handle => handle.proc);
  function manda(proc, messaggio) { // a dead child or a closed channel is an answer, not an error
    try { if (!proc.connected) return false; proc.send(messaggio, () => {}); return true; } catch { return false; }
  }
  function aspetta(fatto, entro) {
    while (!fatto()) { if (adesso() >= entro) return false; dormi(10); }
    return true;
  }

  function domanda() {
    const inizio = adesso();
    if (finita || inizio - ultimaRisposta < STESSA_DOMANDA_MS) return;
    numero += 1;
    try {
      mkdirSync(cartella, { recursive: true }); // the cleaning of another TALOS may have removed it
      const attese = processi().map(proc => ({ proc, ricevuta: join(cartella, `salvato-${proc.pid}-${numero}`) }))
        .filter(({ proc, ricevuta }) => manda(proc, { tipo: 'salva', ricevuta }));
      const risposte = aspetta(() => attese.every(({ proc, ricevuta }) => existsSync(ricevuta) || !vivo(proc)), inizio + TETTO_DOMANDA_MS);
      for (const { ricevuta } of attese) rmSync(ricevuta, { force: true });
      registra(`Windows chiede di chiudere la sessione: scritture ${risposte ? 'concluse' : 'ancora in corso'} dopo ${Math.round(adesso() - inizio)} ms.`);
    } catch (errore) { registra('Fine della sessione, domanda: ' + (errore?.message ?? errore)); }
    ultimaRisposta = adesso();
  }

  function fine() {
    if (finita) return;
    finita = true;
    const inizio = adesso(); const chiusi = processi(); // `esci` may empty the set
    for (const proc of chiusi) manda(proc, { tipo: 'chiudi', entroMs: TETTO_FINE_SESSIONE_MS - MARGINE_FIGLIO_MS }); // first of all: the time is short
    try { esci(); } catch (errore) { registra('Fine della sessione, uscita: ' + (errore?.message ?? errore)); }
    const usciti = aspetta(() => !chiusi.some(vivo), inizio + TETTO_FINE_SESSIONE_MS);
    registra(`Windows chiude la sessione: servizio locale ${usciti ? 'uscito' : 'NON ancora uscito'} dopo ${Math.round(adesso() - inizio)} ms.`);
  }

  return Object.freeze({ domanda, fine, ascolta(finestra) { finestra.on('query-session-end', () => domanda()); finestra.on('session-end', () => fine()); } });
}
