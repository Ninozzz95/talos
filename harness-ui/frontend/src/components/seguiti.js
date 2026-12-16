// @ts-check
/*
 * PROPOSTE DI SEGUITO (riga 238, 0.2.7) — la finestra. Il server manda `talos.seguiti` (`harness-ui/src/seguiti.mjs`) a giro concluso,
 *   solo con l'interruttore acceso; qui:
 *   - lo STATO dell'interruttore, condiviso fra la riga delle Impostazioni (`seguiti-impostazione.js`) e la chat (`legacy/app.js`):
 *     acceso ⇒ il segnaposto del compositore smette di proporre le frasi fisse dell'ultimo attrezzo e aspetta quelle del modello;
 *     spento ⇒ tutto come prima (`suggerimentoDaUltimoAttrezzo`);
 *   - la seconda lettura del testo NON FIDATO dell'evento (tetti, comandi in testa, le maschere della carta): il server l'ha già fatta,
 *     ma la finestra non si fida di un evento solo perché arriva dal suo server (una rigiocata, un server di un'altra versione);
 *   - i pulsanti sotto l'ultima risposta, nella grammatica delle «scelte che diventano un tuo messaggio» dei blocchi
 *     (`blocchi/scelte.js`: `talos-button--secondary talos-button--sm` in una fila che va a capo). Costruiti elemento per elemento,
 *     solo `textContent`: niente HTML del modello. Come ChatGPT e open-webui (`ResponseMessage.svelte:1684`, solo sotto l'ultimo
 *     messaggio finito): il clic manda il messaggio.
 */

export const MASSIMO_TAB = 400;
export const MASSIMO_PULSANTE = 60;
export const SELETTORE_PULSANTI_SEGUITI = '[data-c="SuggestedNext"]';

/** @type {{ acceso: boolean | null }} */
const stato = { acceso: null };
/** L'interruttore come l'ha detto il server l'ultima volta (`null` = non ancora letto: vale lo spento, come oggi). */
export function seguitiAccesi() { return stato.acceso === true; }
/** @param {boolean} acceso */
export function segnaSeguitiAccesi(acceso) { stato.acceso = acceso === true; }

/**
 * Secondo giro (revisione, difetto 5; giudice v3218 punto 6): il modello (`app_settings`) o il telefono possono SPEGNERE l'interruttore
 * senza che la finestra lo sappia. La chat lo rilegge dal server a fine giro quando lo crede acceso: spento ⇒ torna la frase fissa del Tab,
 * senza riaprire Impostazioni → Chat. Torna lo stato letto, o `null` se il server non risponde (la finestra resta com'era).
 * @param {typeof fetch} [fetchFn]
 * @returns {Promise<boolean | null>}
 */
export async function rileggiSeguitiAccesi(fetchFn = globalThis.fetch?.bind(globalThis)) {
  if (typeof fetchFn !== 'function') return null;
  try {
    const risposta = await fetchFn('/api/v1/follow-up-settings', { method: 'GET', credentials: 'same-origin', headers: { Accept: 'application/json' } });
    const dati = await risposta.json().catch(() => null);
    if (!risposta.ok || typeof dati?.data?.acceso !== 'boolean') return null;
    segnaSeguitiAccesi(dati.data.acceso);
    return dati.data.acceso;
  } catch { return null; }
}

/**
 * @param {unknown} testo
 * @param {number} tetto
 * @param {(t: string) => unknown} maschera
 */
function voceMostrabile(testo, tetto, maschera) {
  if (typeof testo !== 'string') return null;
  const v = testo.trim();
  if (!v || [...v].length > tetto || /^[!/]/u.test(v)) return null;
  if (/[\u0000-\u0009\u000B-\u001F\u007F‪-‮⁦-⁩]/u.test(v)) return null;
  let mascherato;
  try { mascherato = maschera(v); } catch { return null; }
  return mascherato === v ? v : null;
}

/**
 * Il valore dell'evento, riletto: la voce del Tab (≤400) e i pulsanti (≤60, senza a capo, al più 3).
 * @param {any} valore
 * @param {{ maschera?: (t: string) => unknown }} [o]
 * @returns {{ tab: string | null, pulsanti: string[] }}
 */
export function pulisciSeguitiDellEvento(valore, { maschera = (t) => t } = {}) {
  if (!valore || typeof valore !== 'object' || valore.schema !== 'talos.seguiti.v1') return { tab: null, pulsanti: [] };
  const tab = voceMostrabile(valore.tab, MASSIMO_TAB, maschera);
  const pulsanti = [];
  for (const p of Array.isArray(valore.pulsanti) ? valore.pulsanti : []) {
    const v = voceMostrabile(p, MASSIMO_PULSANTE, maschera);
    if (v && !v.includes('\n') && !pulsanti.includes(v)) pulsanti.push(v);
    if (pulsanti.length === 3) break;
  }
  return { tab, pulsanti };
}

/**
 * La fila dei pulsanti. `onScegli(testo)` al clic (o Invio/Spazio, che sono il clic di un `button`).
 * @param {Document} documento
 * @param {string[]} pulsanti
 * @param {{ etichetta: string, titolo: (t: string) => string, onScegli: (t: string) => void }} o
 */
export function creaPulsantiSeguiti(documento, pulsanti, { etichetta, titolo, onScegli }) {
  const fila = documento.createElement('div');
  fila.className = 'talos-seguiti';
  fila.dataset.c = 'SuggestedNext';
  fila.setAttribute('role', 'group');
  fila.setAttribute('aria-label', etichetta);
  for (const testo of pulsanti) {
    const tasto = documento.createElement('button');
    tasto.type = 'button';
    tasto.className = 'talos-button talos-button--secondary talos-button--sm talos-seguiti__voce';
    tasto.textContent = testo;
    tasto.title = titolo(testo);
    tasto.dataset.seguito = testo;
    tasto.addEventListener('click', () => onScegli(testo));
    fila.append(tasto);
  }
  return fila;
}

/** Via i pulsanti dei seguiti (primo tasto, invio, giro nuovo): sono di un momento solo. @param {ParentNode} radice */
export function togliPulsantiSeguiti(radice) {
  for (const fila of radice.querySelectorAll(SELETTORE_PULSANTI_SEGUITI)) fila.remove();
}
