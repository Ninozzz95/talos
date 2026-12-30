/*
 * Riga 63 (a), owner 11/11/2026: chi scrive una nota nuova e ricarica la pagina perdeva titolo e testo, e nessun avviso lo fermava.
 * La bozza della nota nuova si salva qui mentre si scrive (con un ritardo breve, e subito quando la pagina se ne va), torna quando si
 * riapre «Nuova nota» e si cancella quando la nota è salvata o la persona la scarta con «Annulla».
 * ⛔ Resta su questo PC, come le bozze della chat (`bozze-salvate.js`): mai al server.
 * ⛔ Chiave sua, MAI `talos.bozze.v2`: quella la riscrive intera il campo della chat (`scriviBozze`), e due scrittori sulla stessa chiave
 *   si cancellano a vicenda. Lo stesso schema di lettura e scrittura: forma controllata, un errore dello spazio non rompe niente.
 */
export const CHIAVE_BOZZA_NOTA = 'talos.bozza-nota.v1';
export const RITARDO_BOZZA_MS = 400;
const VERSIONE = 1;
const TETTO_CARATTERI = 200_000;

/** Solo i campi di testo, solo se c'è qualcosa da tenere. */
function soloTesti(valori) {
  const tenuti = {};
  for (const [campo, valore] of Object.entries(valori ?? {})) {
    if (typeof valore === 'string' && valore.length <= TETTO_CARATTERI) tenuti[campo] = valore;
  }
  return Object.values(tenuti).some((v) => v.trim()) ? tenuti : null;
}

export function leggiBozzaNota(storage) {
  if (!storage) return null;
  try {
    const salvata = JSON.parse(storage.getItem(CHIAVE_BOZZA_NOTA) || 'null');
    if (salvata?.version !== VERSIONE || !salvata.valori || typeof salvata.valori !== 'object') return null;
    return soloTesti(salvata.valori);
  } catch { return null; }
}

export function scriviBozzaNota(storage, valori) {
  if (!storage) return false;
  const tenuti = soloTesti(valori);
  try {
    if (tenuti) storage.setItem(CHIAVE_BOZZA_NOTA, JSON.stringify({ version: VERSIONE, valori: tenuti }));
    else storage.removeItem(CHIAVE_BOZZA_NOTA);
    return true;
  } catch {
    try { storage.removeItem(CHIAVE_BOZZA_NOTA); } catch { /* niente */ }
    return false;
  }
}

export function cancellaBozzaNota(storage) {
  if (!storage) return false;
  try { storage.removeItem(CHIAVE_BOZZA_NOTA); return true; } catch { return false; }
}

/** Lo spazio del browser, se c'è: in Node e nei browser che lo negano resta `null`. */
export function spazioDelBrowser() {
  try { return globalThis.localStorage ?? null; } catch { return null; }
}

/**
 * Il salvataggio con ritardo. `cambia(valori)` a ogni tasto; `subito()` scrive quello in attesa; `cancella()` toglie la bozza.
 * Con una finestra, `pagehide` scrive subito: una ricarica dentro il ritardo non perde l'ultima parola.
 * @param {{ storage: Storage|null, ritardo?: number, orologio?: { setTimeout: Function, clearTimeout: Function }, finestra?: EventTarget|null }} o
 */
export function creaSalvataggioBozza(o) {
  const orologio = o.orologio ?? globalThis;
  const ritardo = o.ritardo ?? RITARDO_BOZZA_MS;
  let attesa = null;
  let daScrivere = null;
  function subito() {
    if (attesa !== null) { orologio.clearTimeout(attesa); attesa = null; }
    if (daScrivere) { scriviBozzaNota(o.storage, daScrivere); daScrivere = null; }
  }
  o.finestra?.addEventListener?.('pagehide', subito);
  return {
    cambia(valori) {
      daScrivere = valori;
      if (attesa !== null) orologio.clearTimeout(attesa);
      attesa = orologio.setTimeout(() => { attesa = null; subito(); }, ritardo);
    },
    subito,
    cancella() {
      if (attesa !== null) { orologio.clearTimeout(attesa); attesa = null; }
      daScrivere = null;
      cancellaBozzaNota(o.storage);
    },
    leggi: () => leggiBozzaNota(o.storage),
  };
}

/** Il salvataggio della bozza di UNO schermo delle Note, tenuto nel suo magazzino (la scrittura si rifà a ogni ridisegno); null per le altre sezioni. */
export function bozzaDelloSchermo(magazzino, chiave, storage, doc) {
  if (chiave !== 'note') return null;
  magazzino.bozzaSalvata ??= creaSalvataggioBozza({ storage: storage ?? spazioDelBrowser(), finestra: doc?.defaultView ?? null });
  return magazzino.bozzaSalvata;
}
