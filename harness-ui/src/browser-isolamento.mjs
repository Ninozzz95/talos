/**
 * Una scheda del browser pilotato nasce SOLO dentro un contesto suo.
 *
 * ⛔ 20/12/2026 (browser, fase 1, punto 6). Il contesto predefinito di Chromium è comune: due sessioni che ci aprono due pagine si
 *   scambiano cookie, localStorage e sessionStorage, cioè gli accessi. Prima, se `Target.createBrowserContext` falliva, la pagina si
 *   apriva lì dentro lo stesso e nessuno lo diceva. Un confine che cade in silenzio non è un confine: qui o c'è, o la pagina non si apre.
 */
import { apriSchedaVuota } from './browser-vivo.mjs';

export const SENZA_ISOLAMENTO = 'BROWSER_VIVO_SENZA_ISOLAMENTO';

function erroreSenzaIsolamento(causa) {
  const e = new Error('The browser could not create a separate space for this session, so the page was not opened');
  e.code = SENZA_ISOLAMENTO;
  if (causa) e.cause = causa;
  return e;
}

/** Torna `{ sessionId, targetId, contestoId }`; lancia `BROWSER_VIVO_SENZA_ISOLAMENTO` se il contesto separato non c'è. */
export async function apriSchedaIsolata(cdp) {
  let contestoId = null;
  try {
    contestoId = (await cdp.invia('Target.createBrowserContext', { disposeOnDetach: true }))?.browserContextId ?? null;
  } catch (causa) { throw erroreSenzaIsolamento(causa); }
  if (!contestoId) throw erroreSenzaIsolamento();
  try {
    return { ...(await apriSchedaVuota(cdp, { browserContextId: contestoId })), contestoId };
  } catch (causa) {
    // la scheda non è nata: il contesto creato per lei non lo userebbe più nessuno
    await cdp.invia('Target.disposeBrowserContext', { browserContextId: contestoId }).catch(() => {});
    throw causa;
  }
}
