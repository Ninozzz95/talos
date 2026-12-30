/*
 * Interfaccia generativa, blocco 2 (02/11/2026): gli attrezzi comuni dei disegnatori del PC.
 *
 * ⛔ Il testo del modello entra nella pagina SOLO come testo: `textContent`, `setAttribute` o `data-*`, MAI `innerHTML`
 *   (lo controlla una guardia statica sui sorgenti, `tests/unit/blocchi-pc.test.mjs`). Il lettore del nucleo lo ha già passato dalla
 *   funzione unica (`harness-ui/src/blocchi/testo-del-modello.mjs`): una riga dove serve, via controlli e invisibili, tetti.
 * ⛔ Nessun colore scritto qui: le classi portano i token del tema (`styles/blocchi.css`).
 */
import { linguaCorrenteDiT, LINGUA_DI_RISERVA, LINGUA_PSEUDO } from '../lingua.js';

/** Un elemento con classe e testo (sempre `textContent`). */
export function el(doc, tag, classe, testo) {
  const n = doc.createElement(tag);
  if (classe) n.className = classe;
  if (testo !== undefined && testo !== null) n.textContent = String(testo);
  return n;
}

const SVG = 'http://www.w3.org/2000/svg';
/** Un elemento SVG con i suoi attributi (mai markup). */
export function svg(doc, tag, attributi = {}) {
  const n = doc.createElementNS(SVG, tag);
  for (const [k, v] of Object.entries(attributi)) n.setAttribute(k, String(v));
  return n;
}

/** Un pulsante della grammatica di casa (`talos-button`), `type="button"`. */
export function tasto(doc, testo, variante = 'ghost', taglia = 'sm') {
  const b = el(doc, 'button', `talos-button talos-button--${variante} talos-button--${taglia}`, testo);
  b.type = 'button';
  return b;
}

/** La lingua dei numeri: quella dell'interfaccia (la pseudo-lingua scrive come l'inglese). */
export function linguaDeiNumeri() {
  const l = linguaCorrenteDiT();
  return l === LINGUA_PSEUDO || !l ? LINGUA_DI_RISERVA : l;
}

const formati = new Map();
function formato(lingua, chiave, opzioni) {
  const k = `${lingua}|${chiave}`;
  if (!formati.has(k)) formati.set(k, new Intl.NumberFormat(lingua, opzioni));
  return formati.get(k);
}

const VALUTE = typeof Intl.supportedValuesOf === 'function' ? new Set(Intl.supportedValuesOf('currency')) : null;

/** Il codice ISO 4217 in maiuscolo, o null se non è una valuta che esiste (riga 248): chi disegna scrive allora solo il numero. */
export function valutaValida(codice) {
  const c = typeof codice === 'string' ? codice.trim().toUpperCase() : '';
  return /^[A-Z]{3}$/u.test(c) && (!VALUTE || VALUTE.has(c)) ? c : null;
}

/** La valuta portata dall'unità di un grafico: solo un codice già in maiuscolo («USD»), così «kg» o «min» restano unità. */
export const valutaDellUnita = (unita) => (/^[A-Z]{3}$/u.test(unita ?? '') ? valutaValida(unita) : null);

/**
 * Un numero nella lingua dell'interfaccia. L'UNICO punto che scrive un importo (riga 248, decisione 276 dell'owner):
 * - la valuta viene dai dati (`valuta`, codice ISO) e la forma dalla lingua: in italiano il simbolo sta dopo, in inglese davanti;
 * - senza valuta, o con un codice che non esiste, solo il numero con due decimali: mai una valuta inventata;
 * - i decimali sono SEMPRE quelli della valuta secondo Intl (due per euro e dollaro, zero per lo yen), anche per un importo intero:
 *   in una colonna le cifre restano in fila;
 * - `useGrouping: 'always'`: l'italiano di Intl di serie non separa le migliaia dei numeri di quattro cifre.
 * Lo spazio prima del simbolo lo mette Intl ed è NON separabile (U+00A0, UIG-9.5): cifra e simbolo non vanno mai a capo separati.
 */
export function numero(v, tipo = 'numero', valuta = null, lingua = linguaDeiNumeri()) {
  if (typeof v !== 'number' || !Number.isFinite(v)) return String(v ?? '');
  if (tipo !== 'soldi') return formato(lingua, 'numero', { maximumFractionDigits: 6 }).format(v);
  const currency = valutaValida(valuta);
  if (currency) return formato(lingua, currency, { style: 'currency', currency, useGrouping: 'always' }).format(v);
  return formato(lingua, 'soldi', { minimumFractionDigits: 2, maximumFractionDigits: 2, useGrouping: 'always' }).format(v);
}

/** L'importo senza i separatori delle migliaia, com'è comodo scriverlo in un filtro («1234,50»): si cerca, non si mostra. */
export const importoDaCercare = (v, lingua = linguaDeiNumeri()) => formato(lingua, 'cerca', { minimumFractionDigits: 2, maximumFractionDigits: 2, useGrouping: false }).format(v);

/** Il testo di una cella o di un valore: numeri nella lingua, `null` come trattino. */
export function testoDelValore(v, tipo, valuta) {
  if (v === null || v === undefined) return '—';
  if (typeof v === 'number') return numero(v, tipo, valuta);
  return String(v);
}

/** Un valore di grafico con la sua unità: un codice di valuta diventa un importo, `%` sta attaccato, il resto dopo uno spazio. */
export function conUnita(y, unita, lingua) {
  const valuta = valutaDellUnita(unita);
  const n = numero(y, valuta ? 'soldi' : 'numero', valuta, lingua);
  if (!unita || valuta) return n;
  return unita === '%' ? `${n}%` : `${n} ${unita}`;
}

/** Le colonne che si allineano a destra (cifre). */
export const eNumerica = (tipo) => tipo === 'numero' || tipo === 'soldi';

/** Un elenco del blocco, anche parziale (mentre arriva un campo può mancare). */
export const lista = (v) => (Array.isArray(v) ? v : []);
