/*
 * Revisione avversaria della fase 8, REV8-06 (01/11/2026 notte) — IL PREZZO sulla carta di `app_settings` (D4: prima → dopo, dollari per
 *   milione di token). Prima la funzione stava dentro `server.mjs` (non si provava) e controllava solo il prezzo d'ingresso: un modello
 *   col prezzo d'USCITA assente diventava `Number(null) = 0` ⇒ «$0.00» in uscita, cioè «gratis», detto alla persona che decide.
 * ⇒ Un prezzo vale solo se TUTTI E DUE i numeri ci sono, sono finiti e non negativi; altrimenti `null`, e la carta e l'esito dicono
 *   «price unknown». Un valore negativo (un listino «variabile», come quello di un router) è sconosciuto, mai un prezzo.
 */

/** Un numero di prezzo letto dal catalogo (dollari per token): finito e ≥ 0, o `null`. `null`/`''`/assente non diventano mai 0. */
function prezzoValido(grezzo) {
  if (grezzo === null || grezzo === undefined || grezzo === '' || typeof grezzo === 'boolean') return null;
  const n = Number(grezzo);
  return Number.isFinite(n) && n >= 0 ? n : null;
}

/**
 * Dalle capacità di un modello (`readModelCapabilities`: `prezzoPrompt`, `prezzoCompletion`, dollari per token) al prezzo per milione
 * `{ in, out }`, o `null` se anche uno solo dei due manca o non è un prezzo.
 */
export function prezzoPerMilione(capacita) {
  const ingresso = prezzoValido(capacita?.prezzoPrompt);
  const uscita = prezzoValido(capacita?.prezzoCompletion);
  return ingresso === null || uscita === null ? null : { in: ingresso * 1e6, out: uscita * 1e6 };
}

/**
 * Riga 31 (owner 11/12/2026, Q1): il prezzo della LETTURA DALLA CACHE per milione (`prezzoCacheRead` del catalogo, dollari per token),
 *   o `null` se il catalogo non lo dice. La carta della finestra di lavoro lo usa per il costo di un messaggio a cache calda: senza il
 *   prezzo vero il numero non si scrive (mai uno sconto indovinato). Arrotondato al milionesimo: 0.0000003 x 1e6 non da 0.29999...
 */
export function prezzoCacheLetturaPerMilione(capacita) {
  const lettura = prezzoValido(capacita?.prezzoCacheRead);
  return lettura === null ? null : Math.round(lettura * 1e12) / 1e6;
}
