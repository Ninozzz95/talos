/*
 * La barra del computer use non deve mai prendere un clic del modello né far fallire un compito (0.2.10). Prima di ogni input che arriva dal mouse vero, il
 * server dice al guscio dove va a finire e aspetta che la barra non sia lì; il guscio la sposta, o la nasconde per quella sola azione (`desktop/bolla-scansa.mjs`).
 * Messaggi: server ⇒ guscio `{ tipo: 'cu-barra', id, evita: { x, y, w, h, ovunque? } }` in pixel fisici, poi SEMPRE `{ tipo: 'cu-barra', id, finita: true }`;
 * guscio ⇒ server `{ tipo: 'cu-barra-pronta', id, libero, barra }` (`barra`: il numero della sua finestra per Windows, o `null`).
 *
 * Un guscio di prima di questa cura non risponde: si aspetta una volta sola e si va avanti come prima. Un guscio che di solito risponde e questa volta tace non
 * fa partire l'input: niente è successo, quindi non è un fallimento (`non-eseguita`) e il ciclo rilegge lo schermo e riprova.
 */
import { randomUUID } from 'node:crypto';

/** Tetto dell'attesa: il guscio risponde nello stesso giro, questo è per un guscio bloccato. */
export const ATTESA_BARRA_MS = 1_500;

const CLIC = new Set(['click', 'double_click', 'right_click']);
const numeri = (...n) => n.every(Number.isFinite);

/** `{ x, y }` o `{ x, y, w|width, h|height }` in pixel fisici ⇒ `{ x, y, w, h }`, o `null`. */
function rettangolo(r) {
  if (!r || !numeri(r.x, r.y)) return null;
  const w = r.w ?? r.width ?? 0; const h = r.h ?? r.height ?? 0;
  return numeri(w, h) && w >= 0 && h >= 0 ? { x: r.x, y: r.y, w, h } : null;
}

/**
 * Dove arriva il mouse vero per questo strumento dell'aiutante, o `null` se il mouse non si muove (tasti, pattern UIA in sottofondo, testo nel campo che ha già
 * il fuoco). In cua-driver il clic su un elemento va al suo centro (`tools/click.rs:694-745`), `scroll` senza punto al centro della finestra
 * (`tools/scroll.rs:265-320`), `type_text` su un elemento clicca il campo se il fuoco non arriva da solo (`tools/type_text.rs:296`).
 * Bersaglio ignoto, o fuori dalla finestra (cua lo porta in vista e poi lo preme, `tools/impl_.rs:85-105`): libera tutta la finestra (`ovunque`).
 */
export function zonaDellInput(strumento, args, zona, bordi) {
  if (args?.delivery_mode !== 'foreground') return null;
  const scorre = strumento === 'scroll';
  if (!scorre && !CLIC.has(strumento) && !(strumento === 'type_text' && args.element_token)) return null;
  const finestra = rettangolo(bordi); const z = rettangolo(zona);
  if (scorre && !z) return finestra && { x: finestra.x + finestra.w / 2, y: finestra.y + finestra.h / 2, w: 0, h: 0 };
  if (!finestra) return z;
  const cx = z ? z.x + z.w / 2 : NaN; const cy = z ? z.y + z.h / 2 : NaN;
  const dentro = cx >= finestra.x && cx <= finestra.x + finestra.w && cy >= finestra.y && cy <= finestra.y + finestra.h;
  return dentro ? z : { ...finestra, ovunque: true };
}

/**
 * @param {{ manda: (messaggio: object) => void, accesi: () => boolean, attesaMs?: number }} o  `accesi`: il guscio tiene i disegni, quindi la barra può esserci.
 */
export function creaBarraFuoriStrada({ manda, accesi, attesaMs = ATTESA_BARRA_MS }) {
  let numero = null; // la finestra della barra
  let risponde = false; // il guscio conosce questi messaggi
  let taciturno = false; // un guscio di prima: chiesto una volta, mai una risposta
  const attese = new Map(); // id → (libero: boolean | null) => void

  function chiedi(id, evita, segnale) {
    return new Promise((resolve) => {
      const chiudi = (esito) => { clearTimeout(timer); attese.delete(id); segnale?.removeEventListener?.('abort', basta); resolve(esito); };
      const basta = () => chiudi(null);
      const timer = setTimeout(() => chiudi(null), attesaMs);
      attese.set(id, chiudi);
      segnale?.addEventListener?.('abort', basta, { once: true });
      manda({ tipo: 'cu-barra', id, evita });
    });
  }

  return {
    /** Ogni messaggio del guscio passa di qui. */
    messaggio(m) {
      if (m?.tipo !== 'cu-barra-pronta' && m?.tipo !== 'cu-disegni-pronti') return;
      if (m.tipo === 'cu-disegni-pronti' && !('barra' in m)) return; // un guscio di prima
      risponde = true; taciturno = false;
      numero = Number.isSafeInteger(m.barra) && m.barra > 0 ? m.barra : null;
      if (m.tipo === 'cu-barra-pronta') attese.get(m.id)?.(m.libero === true);
    },
    /** Disegni spenti a metà: la barra non c'è più, chi aspettava va avanti. */
    spenti() { numero = null; for (const chiudi of [...attese.values()]) chiudi(true); },
    /** Il numero della finestra della barra che si scansa da sola: chi conta le finestre di TALOS che prendono i clic la salta. */
    finestra: () => (accesi() && risponde ? numero : null),
    /** Fa partire `invia` quando la barra non copre `zona`, e dopo dice al guscio che l'azione è finita. */
    async conLaBarraFuori(zona, segnale, invia) {
      if (!zona || !accesi() || taciturno) return invia();
      if (segnale?.aborted) return { ok: false, errore: 'aborted', dispatched: false };
      const id = randomUUID();
      try {
        const libero = await chiedi(id, zona, segnale);
        if (segnale?.aborted) return { ok: false, errore: 'aborted', dispatched: false };
        if (libero !== true && accesi()) {
          if (risponde) return { ok: false, errore: 'barra-in-mezzo', dispatched: false, barra: true };
          taciturno = true;
        }
        return await invia();
      } finally { manda({ tipo: 'cu-barra', id, finita: true }); }
    },
  };
}
