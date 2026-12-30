/*
 * The local engine at start-up (AVVIO FULMINE, 2026-12-20). Asking the packaged llama-server which graphics cards it sees starts one or two
 * processes: `spawnSync` stopped the whole shell for that long at every start. Now the answer of the last probe is kept in the data
 * directory, tied to the app version, the preference and the two executables (path, size, time), and checked again after the page is up.
 * The file never names an executable: the path always comes from `percorsi`, the file only says which of the two. A missing engine and a
 * probe that failed or timed out are never kept, so they are asked again at the next start, as before.
 */
import { readdir, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { readFileSync, renameSync, statSync, writeFileSync } from 'node:fs';
import { MOTIVO_NESSUNA_SCHEDA, scegliMotoreLocaleSenzaFermare } from './runtime.mjs';

function impronta({ percorsi, preferenza, versione }) {
  const di = file => { const { size, mtimeMs } = statSync(file); return [file, size, Math.round(mtimeMs)]; };
  return JSON.stringify([versione, preferenza, di(percorsi.localRuntime.vulkan), di(percorsi.localRuntime.cpu)]);
}
const affidabile = scelta => (scelta?.variante === 'vulkan' && scelta.dispositivi.length > 0) || (scelta?.variante === 'cpu' && scelta.motivo === MOTIVO_NESSUNA_SCHEDA);

/** @returns {object|null} the saved choice, with the path of THIS package */
export function leggiMotoreSalvato(file, { percorsi, preferenza, versione }) {
  try {
    const salvato = JSON.parse(readFileSync(file, 'utf8')); const { variante, dispositivi, motivo } = salvato.scelta;
    if (salvato.schema !== 1 || salvato.impronta !== impronta({ percorsi, preferenza, versione }) || !['vulkan', 'cpu'].includes(variante)
      || typeof motivo !== 'string' || !Array.isArray(dispositivi) || !dispositivi.every(d => typeof d === 'string')) return null;
    const scelta = { percorso: percorsi.localRuntime[variante], variante, dispositivi, motivo };
    return affidabile(scelta) ? scelta : null;
  } catch { return null; }
}
export function salvaMotore(file, opzioni, scelta) {
  try {
    if (!affidabile(scelta)) return false;
    const { variante, dispositivi, motivo } = scelta;
    writeFileSync(file + '.tmp', JSON.stringify({ schema: 1, impronta: impronta(opzioni), scelta: { variante, dispositivi, motivo } }) + '\n');
    renameSync(file + '.tmp', file); return true;
  } catch { return false; }
}

/**
 * The choice the server starts with, and `riverifica` when it came from the file: call it once the page is up.
 * @returns {Promise<{ motoreLocale: object|undefined, riverifica: null | (() => Promise<{ cambiata:boolean, scelta:object }>) }>}
 */
export async function motoreAllAvvio({ file, percorsi, preferenza, versione, env = process.env, scegli = scegliMotoreLocaleSenzaFermare }) {
  const opzioni = { percorsi, preferenza, versione };
  const daSondare = percorsi.localRuntime && !env.TALOS_LLAMA_SERVER_PATH?.trim() && preferenza !== 'cpu';
  if (!daSondare) return { motoreLocale: await scegli({ percorsi, preferenza, env }), riverifica: null };
  const salvato = leggiMotoreSalvato(file, opzioni);
  if (!salvato) { const scelta = await scegli({ percorsi, preferenza, env }); salvaMotore(file, opzioni, scelta); return { motoreLocale: scelta, riverifica: null }; }
  return { motoreLocale: salvato, riverifica: async () => {
    const scelta = await scegli({ percorsi, preferenza, env });
    const cambiata = scelta.variante !== salvato.variante || JSON.stringify(scelta.dispositivi) !== JSON.stringify(salvato.dispositivi);
    /* an answer that cannot be trusted removes the old one's right to speak: the next start asks again */
    if (cambiata && !salvaMotore(file, opzioni, scelta)) { try { writeFileSync(file, '{}\n'); } catch { /* the next check says it again */ } }
    return { cambiata, scelta };
  } };
}

/** The compile cache of the server (`child-bootstrap.mjs`) has one folder per app version: the ones of other versions are never read again. */
export async function potaCacheCodice(cartella, versione) {
  try { for (const nome of await readdir(cartella)) if (nome !== versione) await rm(join(cartella, nome), { recursive: true, force: true }); } catch { /* not there, or in use: next start */ }
}
