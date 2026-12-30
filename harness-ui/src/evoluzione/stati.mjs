// @ts-check
/*
 * EV-1: la vita di una versione e di una creazione (architettura, cap. 8, «La vita di una versione»). La tabella è CHIUSA: un passaggio
 * che non sta qui è `passaggioNonAmmesso`, qualunque cosa chieda chi chiama.
 *
 * Regole che la tabella porta dentro, non accanto:
 * - verso ATTIVA si va SOLO con la persona dalla finestra del PC (`daFinestraPC === true`, il calcolo del lotto E: il guscio mette un
 *   gettone suo che la pagina non legge, e il telefono o la CLI non lo hanno). Il modello non ha nessun «attiva» (D4);
 * - `submit` diventa CONTROLLATA solo dal nucleo e col cancello verde; ROTTA si ripara al più `TETTI.riparazioni` volte;
 * - spegnere toglie potere e lo può fare anche il modello (`disable`); riaccendere è un clic della persona sul PC.
 * Il precedente è Hermes, che separa chi scrive da chi approva (`hermes-agent-2026-12-02/approval/gate.py:1499-1509`, il turno del
 * visore locale distinto dall'immissione di altri).
 */
import { TETTI } from './tetti.mjs';

export const STATI_DELLA_VERSIONE = Object.freeze(['BOZZA', 'IN_SCRITTURA', 'ROTTA', 'CONTROLLATA', 'IN_ANTEPRIMA', 'ATTIVA', 'IN_ATTESA',
  'SCARTATA', 'SOSTITUITA', 'IN_QUARANTENA']);
export const STATI_DELLA_CREAZIONE = Object.freeze(['ACCESA', 'SPENTA', 'ARCHIVIATA']);

const NO = Object.freeze({ ok: false, codice: 'passaggioNonAmmesso' });
const INIZIO = '—';

/**
 * Chi può fare il passaggio: `persona-pc` = la persona dalla finestra del PC; `cancello` = il nucleo col cancello verde;
 * `riparazione` = il modello entro il tetto delle riparazioni. Le righe sono quelle del capitolo 8, una per una.
 * `IN_SCRITTURA` + `write`/`patch` resta IN_SCRITTURA: è lo stesso stato mentre il modello scrive a pezzi (non un passaggio nuovo).
 * `IN_ATTESA` + `anteprimaAperta`: «si riprende dalla pagina Creazioni».
 * @type {Record<string, Record<string, { a: string, chi: string, buona?: true }>>}
 */
const VERSIONE = {
  [INIZIO]: { propose: { a: 'BOZZA', chi: 'modello' } },
  BOZZA: { write: { a: 'IN_SCRITTURA', chi: 'modello' }, patch: { a: 'IN_SCRITTURA', chi: 'modello' } },
  IN_SCRITTURA: {
    write: { a: 'IN_SCRITTURA', chi: 'modello' }, patch: { a: 'IN_SCRITTURA', chi: 'modello' },
    cancelloRosso: { a: 'ROTTA', chi: 'nucleo' }, submit: { a: 'CONTROLLATA', chi: 'cancello' },
  },
  ROTTA: { patch: { a: 'IN_SCRITTURA', chi: 'riparazione' } },
  CONTROLLATA: { anteprimaAperta: { a: 'IN_ANTEPRIMA', chi: 'server' } },
  IN_ANTEPRIMA: { attiva: { a: 'ATTIVA', chi: 'persona-pc' }, nonOra: { a: 'IN_ATTESA', chi: 'persona' }, scarta: { a: 'SCARTATA', chi: 'persona' } },
  IN_ATTESA: { anteprimaAperta: { a: 'IN_ANTEPRIMA', chi: 'server' }, scarta: { a: 'SCARTATA', chi: 'persona' } },
  ATTIVA: {
    provaDUsoSuperata: { a: 'ATTIVA', chi: 'server', buona: true },
    sostituita: { a: 'SOSTITUITA', chi: 'persona-pc' },
    quarantena: { a: 'IN_QUARANTENA', chi: 'server' },
  },
  SOSTITUITA: { tornaAQuesta: { a: 'ATTIVA', chi: 'persona-pc' } },
  SCARTATA: {},
  IN_QUARANTENA: {},
};

/** @type {Record<string, Record<string, { a: string, chi: string }>>} */
const CREAZIONE = {
  ACCESA: { spegni: { a: 'SPENTA', chi: 'chiunque' } },
  SPENTA: { accendi: { a: 'ACCESA', chi: 'persona-pc' }, archivia: { a: 'ARCHIVIATA', chi: 'persona' } },
  ARCHIVIATA: { ripristina: { a: 'SPENTA', chi: 'persona' } },
};

/** @param {unknown} attore una stringa (`modello`, `nucleo`, `server`, `persona`) o `{ chi, daFinestraPC }` */
function normalizza(attore) {
  if (typeof attore === 'string') return { chi: attore, daFinestraPC: false };
  if (attore && typeof attore === 'object' && typeof (/** @type {any} */ (attore).chi) === 'string') {
    return { chi: /** @type {any} */ (attore).chi, daFinestraPC: /** @type {any} */ (attore).daFinestraPC === true };
  }
  return { chi: '', daFinestraPC: false };
}

/** La riga della tabella, letta solo per chiavi proprie (niente `toString` o `constructor` presi dal prototipo). */
function riga(tabella, stato, evento) {
  const da = Object.hasOwn(tabella, stato) ? tabella[stato] : null;
  return da && Object.hasOwn(da, evento) ? da[evento] : null;
}

/**
 * @param {{ chi: string, daFinestraPC: boolean }} a
 * @param {string} chi
 * @param {{ cancelloVerde?: unknown, riparazioni?: unknown }} contesto
 */
function ammesso(a, chi, contesto) {
  switch (chi) {
    case 'chiunque': return ['modello', 'persona', 'server', 'nucleo'].includes(a.chi);
    case 'persona-pc': return a.chi === 'persona' && a.daFinestraPC === true;
    case 'cancello': return a.chi === 'nucleo' && contesto.cancelloVerde === true;
    case 'riparazione': return a.chi === 'modello';
    default: return a.chi === chi;
  }
}

/**
 * Un passaggio di una versione.
 * @param {string|null} stato lo stato di ora (`null` prima di `propose`)
 * @param {string} evento
 * @param {unknown} attore
 * @param {{ cancelloVerde?: unknown, riparazioni?: unknown }} [contesto] `cancelloVerde` per `submit`; `riparazioni` già fatte per la ROTTA
 * @returns {{ ok: true, stato: string, buona?: true } | { ok: false, codice: 'passaggioNonAmmesso', motivo?: string }}
 */
export function passaggio(stato, evento, attore, contesto = {}) {
  const r = riga(VERSIONE, stato === null ? INIZIO : String(stato), String(evento));
  if (!r) return NO;
  const a = normalizza(attore);
  if (!ammesso(a, r.chi, contesto ?? {})) return NO;
  if (r.chi === 'riparazione') {
    const fatte = contesto?.riparazioni;
    if (typeof fatte !== 'number' || !Number.isInteger(fatte) || fatte < 0 || fatte >= TETTI.riparazioni) return { ...NO, motivo: 'riparazioni' };
  }
  return r.buona ? { ok: true, stato: r.a, buona: true } : { ok: true, stato: r.a };
}

/**
 * Un passaggio della creazione intera: ACCESA ⇄ SPENTA ⇄ ARCHIVIATA (DA_RIADATTARE è solo di L3, capitolo 7, fuori da EV-1).
 * @param {string} stato
 * @param {string} evento
 * @param {unknown} attore
 */
export function passaggioDellaCreazione(stato, evento, attore) {
  const r = riga(CREAZIONE, String(stato), String(evento));
  if (!r || !ammesso(normalizza(attore), r.chi, {})) return NO;
  return { ok: true, stato: r.a };
}
