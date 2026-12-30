/*
 * I disegni sullo schermo durante l'uso del computer: il bordo della finestra, i segni (segno-finestra.mjs) e la barra con «Ferma»
 * (bolla-finestra.mjs). Owner 28/12/2026, «Interruttore, acceso»: accesi di serie, li spegne la persona dalle Impostazioni.
 *
 * A riposo non c'è NIENTE: nessuna finestra, nessuna scorciatoia presa, nessuna voce nel vassoio. Decide il server
 * (`src/computer-use/disegni-guscio.mjs`: uso del computer acceso, disegni accesi, un compito in corso) e lo dice con
 * `{ tipo: 'cu-disegni', attivi, subito? }`; qui si obbedisce e si risponde `{ tipo: 'cu-disegni-pronti', segno }` a pagine caricate, così il server
 * avvia l'aiutante senza il suo cursore e nessun evento arriva prima della barra. Come Hermes, che crea la finestrella dell'ascolto quando serve e
 * la chiude alla fine (`apps/desktop/electron/wake-indicator-window.ts:65,172`). Un server uscito o caduto toglie tutto subito.
 *
 * Alla fine di un compito la barra mostra il risultato: resta `graziaMs`, e finché la persona ci sta scrivendo al più altre `giriFuoco` volte.
 * Prima di ogni clic fisico il server dice dove va (`{ tipo: 'cu-barra', id, evita }`): la barra si toglie da lì (`bolla-scansa.mjs`) e solo dopo si
 * risponde `{ tipo: 'cu-barra-pronta', id, libero, barra }`. `barra`: il numero della sua finestra per Windows.
 * Niente import di Electron: bolla e segno si passano (le prove li contano).
 */
import { leggiZona } from './bolla-scansa.mjs';

/** @param {{ bolla: any, segno: any, alCambio?: () => void, registro?: (riga: string) => void, graziaMs?: number, giriFuoco?: number }} o */
export function creaDisegniComputerUse({ bolla, segno, alCambio = () => {}, registro = () => {}, graziaMs = 5000, giriFuoco = 6 }) {
  const chiedono = new Set(); // i server con un compito in corso
  let base = null; let generazione = null;
  let accesi = false; let chiuso = false; let timer = null; let caricamento = null;
  let scansataPer = null; // il server che ha fatto togliere la barra e non ha ancora detto «finita»

  function rispondi(da, m) {
    if (!da.connected) return;
    try { da.send({ ...m, barra: bolla.numero() }, () => {}); } catch { /* il server è uscito */ }
  }

  function barra(da, m) {
    if (typeof m.id !== 'string' || !m.id || m.id.length > 64) return false;
    if (m.finita === true) { bolla.scansa.finita(m.id); return true; }
    const zona = leggiZona(m.evita);
    let libero = false;
    if (zona) {
      scansataPer = da;
      try { libero = bolla.scansa.evita(m.id, zona); } catch { registro('Computer use: la barra non si è spostata.'); }
    }
    rispondi(da, { tipo: 'cu-barra-pronta', id: m.id, libero });
    return true;
  }

  function spegni() {
    clearTimeout(timer); timer = null;
    if (!accesi) return;
    accesi = false; caricamento = null;
    segno.accendi(false); bolla.accendi(false);
    alCambio();
  }

  function traPoco(giri) {
    clearTimeout(timer);
    timer = setTimeout(() => { if (giri > 0 && bolla.aFuoco()) traPoco(giri - 1); else spegni(); }, graziaMs);
    timer.unref?.();
  }

  /** ⇒ vero se il segno di TALOS può vedersi: solo allora il server aspetta il suo primo battito. */
  async function accendi() {
    clearTimeout(timer); timer = null;
    if (!accesi) { accesi = true; bolla.accendi(true); segno.accendi(true); alCambio(); }
    if (base === null) return false;
    if (!caricamento) {
      const mio = Promise.allSettled([bolla.aggiorna(base, generazione), segno.aggiorna(base, generazione)]).then((esiti) => {
        if (caricamento !== mio) return; // spenti nel frattempo: le finestre distrutte falliscono, ed è giusto
        caricamento = null;
        for (const e of esiti) if (e.status === 'rejected') registro('Computer use: un disegno sullo schermo non si è caricato.');
      });
      caricamento = mio;
    }
    await caricamento;
    return accesi && segno.usabile();
  }

  function togli(da, subito) {
    chiedono.delete(da);
    if (chiedono.size > 0) return;
    if (subito) spegni(); else if (accesi && !timer) traPoco(giriFuoco);
  }

  return {
    /** Dopo la principale, che ha il cookie: da dove si caricano le pagine. */
    aggiorna(nuovaBase, nuovaGenerazione) { base = nuovaBase; generazione = nuovaGenerazione; },
    /** `proc.on('message')`: solo `{ tipo: 'cu-disegni', attivi: boolean }` e `{ tipo: 'cu-barra', id }` di un server. */
    messaggio(da, m) {
      if (!chiuso && da && m?.tipo === 'cu-barra') return barra(da, m);
      if (chiuso || !da || m?.tipo !== 'cu-disegni' || typeof m.attivi !== 'boolean') return false;
      if (!m.attivi) { togli(da, m.subito === true); return true; }
      chiedono.add(da);
      void accendi().catch(() => false).then((pronto) => rispondi(da, { tipo: 'cu-disegni-pronti', segno: pronto }));
      return true;
    },
    /** Il server è uscito o è caduto: nessuno può più dire «fine». `attuale`: era quello mostrato, quindi il suo indirizzo non vale più. */
    figlioUscito(da, attuale) { if (attuale) base = null; if (scansataPer === da) { scansataPer = null; bolla.scansa.abbandona(); } if (chiedono.has(da)) togli(da, true); },
    accesi: () => accesi,
    /** L'app esce. */
    chiudi() { spegni(); chiuso = true; chiedono.clear(); },
  };
}
