// @ts-check
/*
 * Quarto giro della cura urgente (giudice v2835): due interruttori SOLO DI PROVA per le prove dal vivo del computer use. Spenti di serie:
 * il prodotto non li accende mai, nessun file di impostazioni li tocca, nessuna rotta li espone.
 * - A, `TALOS_PROVE_CATTURE_DIR=<cartella>`: ogni cattura dell'aiutante si salva come immagine numerata in quella cartella (le prove dal
 *   vivo del 28/11 non avevano foto: l'aiutante non le scrive su disco).
 * - B, `TALOS_PROVE_PROFILO_CHROME=<cartella>`: ogni Chrome che il compito lancia riceve `--user-data-dir=<cartella>` (Chrome separato,
 *   mai quello della persona; sorgente di Chromium, `chrome/common/chrome_switches.cc`, `kUserDataDir`).
 * Guardie (le stesse per A e B): la cartella è un percorso assoluto sotto `C:\T\` (nessun «..» dopo la normalizzazione) E la cartella
 * dati del server è di prova anch'essa (`TALOS_DESKTOP_DATA_DIR` sotto `C:\T\`). Altrimenti la variabile si ignora con UNA riga nel log
 * del server, e niente si salva né si cambia.
 */
import { win32 } from 'node:path';

export const VARIABILE_CATTURE = 'TALOS_PROVE_CATTURE_DIR';
export const VARIABILE_PROFILO_CHROME = 'TALOS_PROVE_PROFILO_CHROME';
const RADICE_DI_PROVA = 'c:\\t\\';

/** Il percorso normalizzato se è assoluto e sta sotto C:\T\ (mai C:\T stessa), altrimenti null. */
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
 * Gli interruttori di prova letti dall'ambiente del server. Tornano `{ catture, profiloChrome }` (cartelle o null).
 * @param {Record<string, string | undefined>} [ambiente]
 * @param {{ registro?: (riga: string) => void }} [opzioni]
 * @returns {{ catture: string | null, profiloChrome: string | null }}
 */
export function interruttoriDiProva(ambiente = process.env, { registro = (riga) => console.warn(riga) } = {}) {
  const chiesti = [VARIABILE_CATTURE, VARIABILE_PROFILO_CHROME].filter((k) => typeof ambiente?.[k] === 'string' && ambiente[k] !== '');
  if (chiesti.length === 0) return { catture: null, profiloChrome: null };
  const datiDiProva = sottoCartellaDiProva(ambiente?.TALOS_DESKTOP_DATA_DIR) !== null;
  const leggi = (k) => {
    if (!chiesti.includes(k)) return null;
    const p = sottoCartellaDiProva(ambiente[k]);
    if (p && datiDiProva) return p;
    try {
      registro(`[computer-use] ${k} ignored: ${p ? 'the data folder (TALOS_DESKTOP_DATA_DIR) is not a test folder under C:\\T\\' : 'only an absolute folder under C:\\T\\ is accepted'}. Nothing is saved or changed.`);
    } catch { /* un log che non scrive non accende niente */ }
    return null;
  };
  return { catture: leggi(VARIABILE_CATTURE), profiloChrome: leggi(VARIABILE_PROFILO_CHROME) };
}
