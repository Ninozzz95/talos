// @ts-check
/**
 * 22/12/2026: did the software signer sign any step of the history (`evoluzione/registro.jsonl`)? The proof is the history itself, not
 * the file of the software key, which can be deleted or replaced. `true`: a step says so. `false`: the history is whole and none does,
 * or there is no history. `null`, «not known»: it cannot be read, or a part of it is missing (broken chain, a step cut in half, a half
 * step dropped by the next write), and what is left names no software. Sources: hermes-agent-2026-12-02/tools/skill_ledger.py:470 (an
 * unavailable ledger is not evidence), hermes_cli/gateway_migrate_backends_host.py:986 (True / False when proven, None otherwise).
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { righeIntere, verificaCatena } from './registro.mjs';

/** @param {string} cartellaDati @returns {boolean | null} */
export function softwareHaFirmato(cartellaDati) {
  try {
    const testo = readFileSync(join(cartellaDati, 'evoluzione', 'registro.jsonl'), 'utf8');
    const { intere, coda } = righeIntere(testo);
    let recuperata = false;
    for (const grezza of [...intere, coda]) {
      let riga = null;
      try { riga = JSON.parse(grezza); } catch { /* the chain below says it is not whole */ }
      if (riga?.firma?.custodia === 'software') return true;
      if (riga?.codaRecuperata === true) recuperata = true;
    }
    // `false` does not prove that the history is whole: one that was deleted, or cut exactly at the end of a line, also answers «no».
    const { ok, troncata } = verificaCatena(testo);
    return ok && !troncata && !recuperata ? false : null;
  } catch (e) {
    return /** @type {NodeJS.ErrnoException} */ (e)?.code === 'ENOENT' ? false : null;
  }
}
