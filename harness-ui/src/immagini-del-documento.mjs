/*
 * Lavoro 11, P5 (29/11/2026) — le immagini di `document_create { images }`: percorsi del progetto che l'ospite legge per metterle nel
 *   documento («[image N]» nel corpo). ⛔ Solo dentro la cartella di lavoro (niente assoluti, niente «..», niente collegamenti che
 *   escono: si confronta il percorso vero), e solo byte che sono davvero un'immagine (PNG, JPEG, WebP, GIF): un segreto del progetto
 *   non entra in un documento travestito da foto. Nessuna lettura fuori ⇒ nessuna carta in più: vale la carta di document_create.
 * Precedenti: Codex `view_image` rifiuta i byte che non sono un'immagine; ChatGPT Slides «con immagini generate» (16/10/2026, F17).
 */
import { realpath, readFile, stat } from 'node:fs/promises';
import { isAbsolute, join, posix, relative, sep } from 'node:path';

import { leggiIntestazioneImmagine } from './kernel/immagine-da-guardare.mjs';

export const IMMAGINI_MASSIME = 12;
export const BYTE_MASSIMI_PER_IMMAGINE = 10 * 1024 * 1024;

const fuori = (detto) => `"${detto}" is not a picture inside the workspace. Use a workspace path, like "photos/wall.png". Nothing was created.`;

/** `{ ok:true, immagini:[{ numero, byte, mime, larghezza, altezza, relativo }] }` oppure `{ ok:false, esito }`. `relativo`: dal documento. */
export async function leggiImmaginiDelDocumento({ cartella, percorsi, cartellaDelDocumento = '', realpathFn = realpath, statFn = stat, readFileFn = readFile }) {
  if (!Array.isArray(percorsi)) return { ok: false, esito: '`images` must be a list of workspace paths. Nothing was created.' };
  if (percorsi.length > IMMAGINI_MASSIME) return { ok: false, esito: `At most ${IMMAGINI_MASSIME} pictures go into one document. Nothing was created.` };
  let radice;
  try { radice = await realpathFn(cartella); } catch { return { ok: false, esito: 'The workspace cannot be read. Nothing was created.' }; }
  const immagini = [];
  for (const [i, percorso] of percorsi.entries()) {
    if (typeof percorso !== 'string' || percorso.trim() === '') return { ok: false, esito: `Picture ${i + 1} is not a workspace path. Nothing was created.` };
    const detto = percorso.trim();
    const pezzi = detto.split(/[\\/]+/u);
    if (isAbsolute(detto) || /^[a-zA-Z]:/u.test(detto) || /^[\\/]/u.test(detto) || pezzi.includes('..')) return { ok: false, esito: fuori(detto) };
    let vero;
    try { vero = await realpathFn(join(radice, detto)); } catch { return { ok: false, esito: `"${detto}" does not exist. Check the path with "elenca". Nothing was created.` }; }
    const dentro = relative(radice, vero);
    if (dentro === '' || dentro.startsWith('..') || isAbsolute(dentro)) return { ok: false, esito: fuori(detto) };
    const info = await statFn(vero);
    if (!info.isFile()) return { ok: false, esito: `"${detto}" is not a file. Nothing was created.` };
    if (info.size > BYTE_MASSIMI_PER_IMMAGINE) return { ok: false, esito: `"${detto}" is too large for a document (more than 10 MB). Nothing was created.` };
    const byte = new Uint8Array(await readFileFn(vero));
    const intestazione = leggiIntestazioneImmagine(byte);
    if (!intestazione) return { ok: false, esito: `"${detto}" is not a PNG, JPEG, WebP or GIF image. Nothing was created.` };
    const nelProgetto = dentro.split(sep).join('/');
    immagini.push({ numero: i + 1, byte, mime: intestazione.mime, larghezza: intestazione.larghezza, altezza: intestazione.altezza,
      relativo: posix.relative(cartellaDelDocumento || '.', nelProgetto) });
  }
  return { ok: true, immagini };
}
