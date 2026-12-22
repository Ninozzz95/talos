/**
 * The TRUE path of a folder or file on this machine, the one every comparison of TALOS has to use.
 *
 * ⛔ Cura 029 (16/12/2026): `fs.realpathSync` (the JavaScript one) walks the path with lstat/readlink and keeps the spelling it
 *   was given, so `C:\PROGRA~1` stays `C:\PROGRA~1`; `fs.realpathSync.native` (GetFinalPathNameByHandle) answers
 *   `C:\Program Files`. Measured on this machine (sonda of the cura, 16/12): two spellings of the SAME folder compared as two
 *   different folders, so a project opened by its short name asked a card for its own files, and a short name of a blocked
 *   folder was not blocked (the blocked roots come from the native realpath, `remoto/cartelle-dispositivi.mjs`).
 * The order is the one of the CLI twin (`cli/src/security/real-path.ts`, `REFUSED`, `expandShortNames`): the native first; when it
 *   is REFUSED (the sandbox answers EPERM, misurato in mxc) the JavaScript walk; then on Windows every 8.3 segment still left is
 *   rebuilt by IDENTITY (the entry of the parent folder with the same dev+ino, exactly one match). Never an invented "more trusted"
 *   form: when nothing can be proved the path stays as it was written (`seNonSiProva: 'com-era'`), or the error is thrown back
 *   (`seNonSiProva: 'errore'`) where a throw already means "refuse" for the caller.
 * Competitors: gemini-cli `packages/core/src/utils/paths.ts:467-468` (native realpath on win32), Codex `dunce::canonicalize`
 *   (`codex-rs/config/src/loader/mod.rs:62`), Hermes `agent/file_safety.py:116` (`Path(...).resolve()`, None when it fails).
 */
import { lstatSync, readdirSync, realpathSync } from 'node:fs';
import { win32 } from 'node:path';

export const SEGMENTO_CORTO = /~\d/u;
const SEPARATORI = /[\\/]+/u;

/** The errors that mean "this way of asking was refused", not "the path is not there": the other way is tried. */
const RIFIUTI = new Set(['EPERM', 'EACCES', 'EISDIR', 'EINVAL', 'UNKNOWN', 'ENOTSUP', 'ENOSYS']);
const eUnRifiuto = (errore) => RIFIUTI.has(errore?.code);

export function haUnSegmentoCorto(percorso) {
  const { root } = win32.parse(percorso);
  return percorso.slice(root.length).split(SEPARATORI).some((segmento) => SEGMENTO_CORTO.test(segmento));
}

export const DISCO_VERO = Object.freeze({
  realpathNativo: (percorso) => realpathSync.native(percorso),
  realpathJs: (percorso) => realpathSync(percorso),
  elenca: (cartella) => readdirSync(cartella),
  // lstat, mai stat: un collegamento alla cartella (`Programmi` → `Program Files`) seguito è lo STESSO file, e due corrispondenze non provano niente
  identita: (percorso) => lstatSync(percorso, { bigint: true }),
});

/** Ogni segmento 8.3 sostituito dal nome lungo provato per identità; `null` se uno non si prova. */
export function espandiNomiCorti(percorso, disco = DISCO_VERO) {
  const { root } = win32.parse(percorso);
  let corrente = root;
  for (const segmento of percorso.slice(root.length).split(SEPARATORI).filter(Boolean)) {
    const prossimo = win32.join(corrente, segmento);
    if (!SEGMENTO_CORTO.test(segmento)) { corrente = prossimo; continue; }
    let nomi;
    let cercato;
    try {
      nomi = disco.elenca(corrente);
      cercato = disco.identita(prossimo);
    } catch {
      return null;
    }
    // una voce che si chiama davvero `note~1` è già il suo nome lungo
    if (nomi.includes(segmento)) { corrente = prossimo; continue; }
    // ino 0 = il filesystem non dà un'identità: non è una prova
    if (!cercato || cercato.ino === 0n) return null;
    const uguali = nomi.filter((nome) => {
      try {
        const voce = disco.identita(win32.join(corrente, nome));
        return voce.ino === cercato.ino && voce.dev === cercato.dev;
      } catch {
        return false;
      }
    });
    if (uguali.length !== 1) return null;
    corrente = win32.join(corrente, uguali[0]);
  }
  return corrente;
}

/**
 * The true path of `percorso` (it must exist, like `realpathSync`): an error that is the true answer (ENOENT, ENOTDIR, ELOOP)
 * is thrown back as `realpathSync` did. `seNonSiProva`: what to give back when both ways are refused, `'com-era'` (the path as
 * it was written, the default) or `'errore'` (the native error is thrown).
 */
export function percorsoVero(percorso, { disco = DISCO_VERO, piattaforma = process.platform, seNonSiProva = 'com-era' } = {}) {
  if (piattaforma !== 'win32') return disco.realpathJs(percorso);
  let vero;
  try {
    vero = disco.realpathNativo(percorso);
  } catch (erroreNativo) {
    if (!eUnRifiuto(erroreNativo)) throw erroreNativo;
    try {
      vero = disco.realpathJs(percorso);
    } catch (erroreJs) {
      if (!eUnRifiuto(erroreJs)) throw erroreJs;
      if (seNonSiProva === 'errore') throw erroreNativo;
      return percorso;
    }
  }
  if (!haUnSegmentoCorto(vero)) return vero;
  return espandiNomiCorti(vero, disco) ?? vero;
}
