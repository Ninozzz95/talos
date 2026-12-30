import { execFileSync } from 'node:child_process';
import { chmodSync } from 'node:fs';
import { basename, dirname } from 'node:path';

/*
 * Un file che c'è ma non si lascia LEGGERE, senza fingere l'errore: su Windows si nega a tutti la sola lettura dei dati (RD), altrove si
 * tolgono i permessi. Si può ancora rinominare: così una prova vede se il codice lo sposta o lo riscrive quando non dovrebbe.
 * Solo su file di prova. Torna la funzione che lo rende di nuovo leggibile.
 */
const TUTTI = '*S-1-1-0';
const icacls = (percorso, ...argomenti) => execFileSync('icacls', [basename(percorso), ...argomenti], { cwd: dirname(percorso), stdio: 'ignore', windowsHide: true });

export function rendiNonLeggibile(file) {
  if (process.platform !== 'win32') {
    chmodSync(file, 0o000);
    return () => chmodSync(file, 0o600);
  }
  icacls(file, '/deny', `${TUTTI}:(RD)`);
  return () => icacls(file, '/remove:d', TUTTI);
}

/** Un file che si legge ma non si può rinominare: su Windows si nega la cancellazione (sul file e dalla cartella), altrove la scrittura nella cartella. */
export function rendiNonSpostabile(file) {
  const cartella = dirname(file);
  if (process.platform !== 'win32') {
    chmodSync(cartella, 0o500);
    return () => chmodSync(cartella, 0o700);
  }
  icacls(file, '/deny', `${TUTTI}:(DE)`);
  icacls(cartella, '/deny', `${TUTTI}:(DC)`);
  return () => { icacls(file, '/remove:d', TUTTI); icacls(cartella, '/remove:d', TUTTI); };
}
