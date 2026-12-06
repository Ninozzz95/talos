// @ts-check
/*
 * Interruttore C, SOLO DI PROVA (giudice v2842, 28/11/2026): `TALOS_PROVE_GETTONE_FILE=<file>`. L'app intera di prova crea il suo gettone a
 * caso in memoria (`main.mjs`, `avviaGuscio`): da fuori non si poteva far partire un compito e provare dal vivo che alone e barra restano
 * fuori dalle catture. Con l'interruttore il guscio scrive SOLO il gettone di questa istanza (quella che ha il blocco d'istanza singola) in
 * quel file, prima in un temporaneo e poi con un rename, e lo cancella quando l'app si chiude (`before-quit`, `will-quit` e l'uscita del
 * processo, che copre `app.exit`: Electron docs/api/app.md, «before-quit and will-quit events will not be emitted» per `app.exit`).
 * Il valore non va MAI nel registro né a schermo: nel registro c'è solo il percorso.
 * Guardie, le stesse di A e B (`src/computer-use/prove-dal-vivo.mjs`, `sottoCartellaDiProva`, copiata qui perché il guscio impacchettato
 * non vede `src/`; la prova GDP-6 tiene le due uguali): il file è un percorso assoluto sotto `C:\T\` E la cartella dati
 * (`TALOS_DESKTOP_DATA_DIR`) sta sotto `C:\T\` anch'essa. Altrimenti si ignora con UNA riga nel registro e nessun file nasce.
 * Spento di serie: nel prodotto la variabile non c'è e non esiste un file.
 */
import * as fsVero from 'node:fs';
import { dirname, win32 } from 'node:path';

export const VARIABILE_GETTONE = 'TALOS_PROVE_GETTONE_FILE';
const RADICE_DI_PROVA = 'c:\\t\\';
const nulla = () => {};

/** Il percorso normalizzato se è assoluto e sta sotto C:\T\ (mai C:\T stessa), altrimenti null. Gemella di `prove-dal-vivo.mjs`. */
export function sottoCartellaDiProva(valore) {
  if (typeof valore !== 'string' || !valore.trim() || valore.includes('\0')) return null;
  const v = valore.trim();
  if (!/^[a-z]:[\\/]/iu.test(v)) return null;
  const p = win32.normalize(v);
  if (p.split(/[\\/]/u).includes('..')) return null;
  const minuscolo = p.toLowerCase();
  return minuscolo.startsWith(RADICE_DI_PROVA) && minuscolo.length > RADICE_DI_PROVA.length ? p.replace(/[\\/]+$/u, '') : null;
}

/**
 * Scrive il gettone di QUESTA istanza nel file di prova, se l'interruttore vale. Torna `{ percorso, cancella }`: `percorso` è null quando
 * nessun file è stato scritto; `cancella()` toglie il file solo se contiene ancora questo gettone (mai quello di un'altra istanza).
 * @param {{ ambiente?: Record<string, string | undefined>, gettone: string, registro?: (riga: string) => void, fs?: typeof fsVero, pid?: number }} opzioni
 * @returns {{ percorso: string | null, cancella: () => void }}
 */
export function gettoneDiProva({ ambiente = process.env, gettone, registro = nulla, fs = fsVero, pid = process.pid }) {
  const spento = { percorso: null, cancella: nulla };
  const chiesto = ambiente?.[VARIABILE_GETTONE];
  if (typeof chiesto !== 'string' || chiesto === '') return spento;
  const scrivi = (riga) => { try { registro(riga); } catch { /* un registro che non scrive non accende niente */ } };
  const percorso = sottoCartellaDiProva(chiesto);
  const datiDiProva = sottoCartellaDiProva(ambiente?.TALOS_DESKTOP_DATA_DIR) !== null;
  if (!percorso || !datiDiProva) {
    scrivi(`[prove] ${VARIABILE_GETTONE} ignored: ${percorso ? 'the data folder (TALOS_DESKTOP_DATA_DIR) is not a test folder under C:\\T\\' : 'only an absolute file under C:\\T\\ is accepted'}. No file is written.`);
    return spento;
  }
  if (typeof gettone !== 'string' || !/^[a-f0-9]{64}$/u.test(gettone)) { scrivi(`[prove] ${VARIABILE_GETTONE} ignored: not the instance token. No file is written.`); return spento; }
  const temporaneo = `${percorso}.${pid}.tmp`;
  try {
    fs.mkdirSync(dirname(percorso), { recursive: true });
    fs.writeFileSync(temporaneo, gettone, { encoding: 'utf8', mode: 0o600 });
    fs.renameSync(temporaneo, percorso);
  } catch (errore) {
    try { fs.rmSync(temporaneo, { force: true }); } catch { /* niente da togliere */ }
    scrivi(`[prove] ${VARIABILE_GETTONE}: the token file was not written (${errore?.code ?? 'error'}).`);
    return spento;
  }
  scrivi(`[prove] ${VARIABILE_GETTONE}: the token of this test instance is in ${percorso}; it is removed when the app quits.`);
  /* chiamata da più uscite (before-quit, will-quit, exit): dopo la prima il file non c'è più e la lettura fallisce in silenzio */
  const cancella = () => {
    try { if (fs.readFileSync(percorso, 'utf8') === gettone) fs.rmSync(percorso, { force: true }); } catch { /* già tolto, o d'altri */ }
  };
  return { percorso, cancella };
}

/**
 * Collega la cancellazione a ogni uscita: `before-quit` (uscita normale, menu «Esci», WM_CLOSE con la finestra chiusa), `will-quit` e
 * l'uscita del processo (`app.exit` salta i due eventi). Hermes chiude le sue risorse su `will-quit` e ricorda che `app.exit` lo salta.
 * @param {{ app: { on: (evento: string, f: () => void) => unknown }, processo?: { on: (evento: string, f: () => void) => unknown }, cancella: () => void }} opzioni
 */
export function collegaCancellazione({ app, processo = process, cancella }) {
  app.on('before-quit', cancella);
  app.on('will-quit', cancella);
  processo.on('exit', cancella);
}
