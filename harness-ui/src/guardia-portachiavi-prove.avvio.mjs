/*
 * P045 (11/11/2026, judge v1407 condition 3) — the EFFECT of `guardia-portachiavi-prove.mjs`: imported ONLY by `server.mjs`, third
 * (after the program-search defence and the default kernel), so the ancestry read runs in parallel with the evaluation of every
 * other module and only the first keychain access waits for it. Cura dell'avvio (owner 11/11 09:04): the desktop shell also
 * PRELOADS it (`desktop/runtime.mjs`, `--import` after the bootstrap), so the read starts before the server's module graph is even
 * loaded — the ~0.9-1.5 s of loading hide it. Same URL, same module: the server's own import finds it already run, one read only.
 * It starts only when the server will open the system keychain
 * (no `memoria`, no `modulo:`) and no environment mark already decides: a test server on `memoria` and a marked run pay nothing.
 * Last round (owner 11/11 10:42): only in the MAIN thread. `--import` also runs in every Worker of the server
 * (`kernel/cancello-in-worker.mjs`, `process-output-store.mjs`; Node docs, measured by the controller 11/11): each one started a
 * cscript read of its own that nobody waits for. A Worker that opens the keychain itself still reads, at its first access.
 */
import { basename } from 'node:path';
import { isMainThread } from 'node:worker_threads';
import { avviaLetturaAntenati, segnoNellAmbiente } from './guardia-portachiavi-prove.mjs';

/** Pure: whether this thread starts the read now. */
export function deveLeggereGliAntenati({ env = process.env, principale = isMainThread } = {}) {
  const scelta = String(env.TALOS_HARNESS_UI_KEYRING ?? '').trim();
  return principale === true && scelta === '' && !segnoNellAmbiente(env);
}
export const LETTURA_ANTENATI_AVVIATA = deveLeggereGliAntenati();
if (LETTURA_ANTENATI_AVVIATA) void avviaLetturaAntenati();

/*
 * 20/12/2026, fast startup: this is the first module of the server's process, so what must come before everything else starts here:
 * the early listener, only in the main thread and only under the desktop shell (it checks it itself). The compiled cache is the one of the
 * shell, already on (`desktop/child-bootstrap.mjs`).
 * Awaited, then the server's modules are loaded in small pieces (`carica-a-pezzi.mjs`), so the socket answers while they load; Node then
 * finds them ready and `startServer` takes over the open socket. No early socket, no pieces: the start is the one of before.
 */
if (isMainThread && process.env.TALOS_HARNESS_UI_SEGRETI_DA === 'stdin' && basename(process.argv[1] ?? '') === 'server.mjs') {
  try {
    const { avviaAscoltoAnticipato } = await import('./ascolto-anticipato.mjs');
    if (await avviaAscoltoAnticipato()?.aperto) {
      const { caricaAPezzi } = await import('./carica-a-pezzi.mjs');
      const basta = (await import('./risolutore-di-avvio.mjs')).rispondiPerNode();
      try { await caricaAPezzi(new URL('../server.mjs', import.meta.url).href, { salta: import.meta.url }); } finally { setImmediate(basta); } // one turn more: `server.mjs` links its ~165 imports in it
    }
  } catch { /* the server starts as it always did */ }
}
