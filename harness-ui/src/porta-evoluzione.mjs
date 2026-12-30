// @ts-check
/*
 * La porta di Evolution nel nucleo (EV-1, lotto E, cablaggio; decisione del giudice del 14/12 su EVB-03: si inverte la dipendenza).
 * `server.mjs` importa SOLO questo file, che non contiene codice di Evolution e non importa niente: la CLI raggiunge `server.mjs`
 * (`src/config.mjs`, `new URL('../server.mjs', import.meta.url)`) e con lui questo file, mai `src/evoluzione/`.
 * Di serie la porta è vuota: `porteEvoluzione()` dà `{ acceso: false }` e oggetti vuoti, e il server fa esattamente ciò che faceva prima.
 * La riempie UNA volta sola il guscio del PC, prima del server, con un `--import` del figlio (`desktop/runtime.mjs`, `creaAvvioFiglio`,
 * → `src/evoluzione/avvio-desktop.mjs`), e solo a Evolution accesa. Il telefono e la CLI non caricano quel file: per loro resta vuota.
 */

/** @type {null | { acceso: true, perHttp: Record<string, unknown>, perNucleo: Record<string, unknown>, perRemoto: Record<string, unknown>, ferma?: (opzioni?: { attesaMassimaMs?: number }) => Promise<unknown> }} */
let registrate = null;

const soloOggetto = (v) => (v !== null && typeof v === 'object' && !Array.isArray(v) ? { ...v } : {});

/**
 * Le porte accese di Evolution, consegnate dal solo lato del PC. Una volta sola; porte spente o senza forma si rifiutano.
 * @param {{ acceso?: unknown, perHttp?: unknown, perNucleo?: unknown, perRemoto?: unknown, ferma?: unknown }} porte
 */
export function registraPorteEvoluzione(porte) {
  if (registrate !== null) throw new Error('Le porte di Evolution sono già registrate.');
  if (porte === null || typeof porte !== 'object' || porte.acceso !== true) throw new TypeError('Si registrano solo porte di Evolution accese.');
  registrate = Object.freeze({ acceso: true, perHttp: soloOggetto(porte.perHttp), perNucleo: soloOggetto(porte.perNucleo), perRemoto: soloOggetto(porte.perRemoto),
    ...(typeof porte.ferma === 'function' ? { ferma: /** @type {(opzioni?: { attesaMassimaMs?: number }) => Promise<unknown>} */ (porte.ferma) } : {}) }); // 17/12: shutdown hook, awaited by server.mjs
}

/** Ciò che `server.mjs` passa al nucleo, all'HTTP e al remoto: le porte registrate o, di serie, oggetti vuoti. */
export function porteEvoluzione() {
  return registrate ?? { acceso: false, perHttp: {}, perNucleo: {}, perRemoto: {} };
}
