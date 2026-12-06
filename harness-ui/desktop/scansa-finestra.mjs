/*
 * Sopra-talos (giudice v3146 b, prova 3 della Sandbox del 03/12/2026): durante un compito di computer use TALOS si scansa. La principale si riduce
 * (resta nella barra delle applicazioni) e alla fine torna com era: massimizzata, a schermo intero o normale. Se era già ridotta o nel vassoio non si
 * tocca. Il server decide (`src/computer-use/attrezzo.mjs`, `scansaDelGuscio`: ridotta dal primo sguardo allo schermo, rimessa per ogni carta e alla
 * fine, anche dopo Ferma o un errore); il guscio obbedisce, e la rimette da solo se il server muore. Alla chiusura dell app non la rimostra: salva lo
 * stato di prima (Hermes `apps/desktop/electron/main.ts:17703-17706`, «that also re-shows the main window, which is wrong on the way out»).
 * Come UI-TARS (`apps/ui-tars/src/main/utils/agent.ts:72` e `:93`) e Hermes (`main.ts:12686` hide, `:12740-12750` restore); qui minimize e non hide,
 * così la persona la ritrova nella barra. Niente import di Electron: la finestra si passa (le prove la contano).
 */

/** @param {{ finestra: () => any, registro?: (riga: string) => void }} o */
export function creaScansa({ finestra, registro = () => {} }) {
  const chiedono = new Set(); // i server che adesso lavorano sullo schermo
  let prima = null; // { massimizzata, schermoIntero } solo se l'ha ridotta TALOS
  let chiuso = false;
  const viva = () => { const w = finestra(); return w && !w.isDestroyed() ? w : null; };

  function applica() {
    const w = viva();
    if (!w) { prima = null; return; }
    if (chiedono.size > 0 && !chiuso) {
      if (prima || w.isMinimized() || !w.isVisible()) return; // già fuori dai piedi: com era
      prima = { massimizzata: w.isMaximized(), schermoIntero: w.isFullScreen() };
      w.minimize(); registro('Computer use: la finestra di TALOS si riduce durante il compito.');
      return;
    }
    const p = prima; prima = null;
    if (!p || chiuso || !w.isMinimized()) return; // la persona l'ha già riaperta: com è
    w.restore();
    if (p.schermoIntero && !w.isFullScreen()) w.setFullScreen(true);
    else if (p.massimizzata && !w.isMaximized()) w.maximize();
    registro('Computer use: la finestra di TALOS torna com era.');
  }

  return {
    /** `proc.on('message')`: solo `{ tipo: 'scansati', ridotta: boolean }` di un server. */
    messaggio(da, m) {
      if (!da || m?.tipo !== 'scansati' || typeof m.ridotta !== 'boolean') return false;
      if (m.ridotta) chiedono.add(da); else chiedono.delete(da);
      applica();
      return true;
    },
    /** Il server è uscito o è caduto: nessuno può più dire «rimettila». */
    figlioUscito(da) { if (chiedono.delete(da)) applica(); },
    /** La persona l ha chiusa nel vassoio: la fine del compito non la rimostra. */
    lascia() { prima = null; },
    /** Per `salva`: massimizzata com era prima del compito, o null fuori da un compito. */
    massimizzata() { return prima ? prima.massimizzata : null; },
    /** L app esce: niente più movimenti. */
    chiudi() { chiuso = true; chiedono.clear(); prima = null; },
  };
}
