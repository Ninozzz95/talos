/*
 * Righe 121, 123 e 124 (22/12/2026): un file ROTTO (byte nulli dopo un crash, JSON troncato, forma che non è la nostra) prima di essere
 * riscritto si mette da parte col suo nome più `.rotto-<data>`. Mai cancellato, mai sopra un altro `.rotto-`.
 * ⛔ Un file che non si LEGGE (permesso, occupato da un altro programma) non è rotto: non si sposta e non si riscrive.
 * `desktop/runtime.mjs` ne ha una copia: il guscio sta in un pacchetto che non vede `src` (`desktop/tests/origine-rovinata.test.mjs`).
 */
import { lstatSync, renameSync } from 'node:fs';

/** Rinomina il file accanto e torna il nome nuovo; lancia se non ci riesce. La rinomina sposta un collegamento, non ciò a cui porta. */
export function mettiDaParte(file, { adesso = Date.now, rinomina = renameSync } = {}) {
  const base = `${file}.rotto-${new Date(adesso()).toISOString().replace(/[:.]/gu, '-')}`;
  let accanto = base;
  for (let n = 2; lstatSync(accanto, { throwIfNoEntry: false }); n += 1) accanto = `${base}-${n}`;
  rinomina(file, accanto);
  return accanto;
}

/**
 * Da chiamare subito prima di riscrivere `file`. `guasto` è l'esito dell'ultima lettura: `null` (sano o assente), `'rotto'`, oppure
 * l'errore di chi non è riuscito a leggerlo. Se lancia, `file` non si riscrive.
 */
export function prontoDaRiscrivere(file, guasto, avvisa, deps) {
  if (!guasto) return;
  if (guasto !== 'rotto') throw guasto;
  let accanto;
  try { accanto = mettiDaParte(file, deps); } catch (e) {
    if (e?.code === 'ENOENT') return; // non c'è più: niente da conservare
    throw e;
  }
  avvisa(`[damaged-file] ${file} was damaged: it is kept as ${accanto}, and a new one is written`);
}
