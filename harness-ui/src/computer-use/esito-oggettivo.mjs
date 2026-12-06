/*
 * Quarto giro, PARTE 2 (giudice v2838-v2839; fonte `giudice/RICERCA-STATO-ARTE-COMPUTER-USE-2026-11-28.md`, tecniche 3, 4, 7 e 10).
 * Le regole pure che l'ospite del PC (`attrezzo.mjs`) usa per dire che cosa è successo DAVVERO dopo un'azione, senza il modello:
 * - `segniDellEffetto`: il confronto prima/dopo di finestra in primo piano, finestre nuove, titolo, valore e stato UIA dell'elemento,
 *   elenco degli elementi e pixel della finestra. Nessun segno = «nessun effetto», mai «OK» (tecnica 3; Anthropic: «Claude sometimes acts
 *   as if its actions succeeded without explicitly checking their results» [F2]; Hermes «suspected_noop», `tools/computer_use/tool.py:480-487`).
 * - `improntaDellAzione`: azione + bersaglio + cattura ridotta + titolo. La seconda uguale senza effetto porta un avviso fisso, la terza
 *   non parte (tecnica 3, «Recupera»; OSWorld-Human: «66% of steps are wasted by the agent being stuck in a loop» [F20]; OS-Symphony [F21]).
 * - `primoPianoNegato`: `bring_to_front` non è arrivato sulla finestra del compito. Se davanti c'è una finestra dello STESSO processo del
 *   compito (un dialogo che si è preso il primo piano) è `StolenByModal`; altrimenti `ForegroundRestricted` (tecnica 4; Microsoft Learn,
 *   «SetForegroundWindow»: «It is possible for a process to be denied the right to set the foreground window» [F10]). Mai un falso ok.
 * - `bersaglioElevato`: cua-driver rifiuta PRIMA di mandare l'input a una finestra con integrità più alta (UIPI: `input/mod.rs:130-159`,
 *   `input/mouse.rs:569-575`, `input/keyboard.rs:453-490`, codice `background_uipi_blocked` in `input/delivery.rs:336-337`, scorta
 *   `cua-0cdcec94`): qui il rifiuto diventa `ELEVATED_TARGET`, leggibile, e la finestra non riceve più nulla in questo compito.
 * - `eUnoStop`: il messaggio della persona che ferma («fermati», «stop», «basta»…), letto PRIMA DI OGNI AZIONE (tecnica 7 e barra, voce 10).
 * Senza dipendenze fuori da node:crypto: le prove le chiamano senza Windows.
 */
import { createHash } from 'node:crypto';

const corto = (t) => createHash('sha256').update(String(t)).digest('hex').slice(0, 24);

/* Le parole che fermano, in italiano e in inglese. Solo un messaggio CORTO che comincia con una di loro («fermati», «stop!», «basta così»,
   «ferma tutto»): «non fermarti» e «scrivi stop nel campo» non fermano. */
const PAROLE_DI_STOP = new Set(['fermati', 'ferma', 'fermo', 'fermatevi', 'stop', 'basta', 'alt', 'annulla', 'smetti', 'interrompi', 'halt', 'cancel', 'abort', 'esc']);
const PAROLE_MASSIME = 4;
export function eUnoStop(testo) {
  const parole = String(testo ?? '').toLowerCase().normalize('NFKC').replace(/[^\p{L}\p{N}\s]/gu, ' ').split(/\s+/u).filter(Boolean);
  return parole.length > 0 && parole.length <= PAROLE_MASSIME && PAROLE_DI_STOP.has(parole[0]);
}

/**
 * L'impronta di un'azione sullo schermo così com'è: tipo, bersaglio (ruolo e nome, o il punto a 8 pixel), tasti, testo (solo l'hash),
 * direzione, titolo della finestra e cattura ridotta. Due azioni con la stessa impronta sono la STESSA azione sullo STESSO schermo.
 */
export function improntaDellAzione({ azione, bersaglio = null, titolo = '', cattura = null }) {
  const a = azione ?? {};
  const punto = a.pixel ? [Math.round(a.pixel.x / 8), Math.round(a.pixel.y / 8)] : null;
  return corto(JSON.stringify([a.tipo ?? null, bersaglio ? [bersaglio.ruolo ?? null, bersaglio.nome ?? null] : null, punto,
    a.combinazione ?? null, typeof a.testo === 'string' ? corto(a.testo) : null, a.direzione ?? null, String(titolo ?? ''), cattura]));
}

/**
 * Che cosa è cambiato fra prima e dopo un'azione. Ogni lato: `{ davanti, finestre: Set, titolo, elemento: {valore, selezionato}|null,
 * elementi: string|null, pixel: 'uguale'|'cambiato'|null }`. `null` vuol dire «non letto» e non conta né come cambio né come uguale;
 * `elemento: undefined` nel dopo vuol dire «letto, e l'elemento non c'è più».
 * @returns {string[]} i segni, in ordine fisso; vuoto = nessun effetto osservato
 */
export function segniDellEffetto(prima, dopo) {
  const segni = [];
  if (!prima || !dopo) return segni;
  if (prima.davanti != null && dopo.davanti != null && prima.davanti !== dopo.davanti) segni.push('finestra-davanti');
  if (prima.finestre instanceof Set && dopo.finestre instanceof Set && [...dopo.finestre].some((id) => !prima.finestre.has(id))) segni.push('finestre-nuove');
  // quinto giro (c): la finestra su cui si è agito (un dialogo: «Apri», «Salva con nome») non c'è più: il pulsante l'ha chiusa
  if (prima.davanti != null && prima.finestre instanceof Set && prima.finestre.has(prima.davanti) && dopo.finestre instanceof Set && !dopo.finestre.has(prima.davanti)) segni.push('finestra-chiusa');
  if (typeof prima.titolo === 'string' && typeof dopo.titolo === 'string' && prima.titolo !== dopo.titolo) segni.push('titolo');
  const ep = prima.elemento; const ed = dopo.elemento;
  if (ep && ed && (ep.valore ?? null) !== (ed.valore ?? null)) segni.push('valore');
  if (ep && ed && (ep.selezionato ?? null) !== (ed.selezionato ?? null)) segni.push('selezione');
  if (ep && 'elemento' in dopo && ed === undefined) segni.push('elemento-sparito');
  if (typeof prima.elementi === 'string' && typeof dopo.elementi === 'string' && prima.elementi !== dopo.elementi) segni.push('elementi');
  if (dopo.pixel === 'cambiato') segni.push('pixel');
  return segni;
}
/* I segni che dicono «l'elemento ha fatto ciò che l'azione chiedeva»: la proprietà riletta dopo il pattern UIA (tecnica 1). */
export const SEGNI_DELLA_PROPRIETA = Object.freeze(['valore', 'selezione']);

/** L'impronta corta dell'elenco degli elementi (ruolo, nome, valore, stato): cambia se la finestra cambia, non per un indice rinumerato. */
export function improntaDegliElementi(elementi) {
  if (!Array.isArray(elementi)) return null;
  return corto(JSON.stringify(elementi.filter(Boolean).map((e) => [e.role ?? null, e.label ?? null, e.value ?? null, e.selected ?? null, e.enabled ?? null])));
}

/**
 * Perché `bring_to_front` non è arrivato. `risposta` è quella dell'aiutante (`tools/bring_to_front.rs:183-195`: `code`
 * `foreground_unavailable`, `actual_foreground_window_id`); `finestre` l'elenco di `list_windows` letto subito dopo.
 * @returns {{ codice: 'StolenByModal'|'ForegroundRestricted', finestra: object|null }}
 */
export function primoPianoNegato(risposta, { finestre = [], pidDelCompito = new Set(), finestraDelCompito = null } = {}) {
  const id = risposta?.dati?.actual_foreground_window_id;
  const davanti = Number.isInteger(id) ? (finestre ?? []).find((w) => w?.window_id === id) ?? null : null;
  const stesso = Boolean(davanti) && davanti.window_id !== finestraDelCompito?.window_id
    && (pidDelCompito.has(davanti.pid) || davanti.pid === finestraDelCompito?.pid);
  return stesso ? { codice: 'StolenByModal', finestra: davanti } : { codice: 'ForegroundRestricted', finestra: davanti };
}

/** Il rifiuto UIPI di cua-driver (bersaglio a integrità più alta), dal codice o dal testo dell'errore. */
export function bersaglioElevato(risposta) {
  if (!risposta || risposta.ok) return false;
  if (risposta.dati?.code === 'background_uipi_blocked') return true;
  return /\bUIPI\b|higher[- ]integrity/iu.test(String(risposta.errore ?? ''));
}
