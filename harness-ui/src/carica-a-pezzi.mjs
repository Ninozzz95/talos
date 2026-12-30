/*
 * 20/12/2026, fast startup (lane B): the socket opens ~75 ms after the process starts, but Node links the whole graph of `server.mjs` in ONE
 * synchronous stretch (~500 ms measured) and no answer leaves in the meantime. Here the same modules are loaded one import at a time, with a
 * turn of the event loop in between. The list is read from the sources themselves, top to bottom and children first, which is the order Node
 * evaluates them in: what has to come first in `server.mjs` (the defence of the program search, the default kernel) comes first here too,
 * and there is no second list to keep in step.
 * A piece that fails is not judged here: the server imports it again and gives its own honest error.
 */
import { readFileSync } from 'node:fs';

/* The modules whose own imports are loaded one by one too: the only ones that alone would block for more than ~130 ms. ⛔ Never one that is in
   an import cycle: opening it would evaluate the cycle from the other side (kept by `tests/ascolto-anticipato.test.mjs`). */
export const APERTI = Object.freeze(['./src/http-app.mjs', './src/galaxy-campi-elenco.mjs', './src/approvabile-fuori.mjs']);
const IMPORT_STATICO = /(?:^|;[ ])(?:import|export)\s(?:[^'";]*?\sfrom\s)?'(\.\.?\/[^']+\.mjs)'/gmu;
/** Pure: the modules a source imports from this project, in the order of the source. */
export function importRelativi(testo) { return [...testo.matchAll(IMPORT_STATICO)].map(([, nome]) => nome); }

const giroDelProcesso = () => new Promise((fatto) => { setImmediate(fatto); });
const leggiDalDisco = (url) => readFileSync(new URL(url), 'utf8');

/** `salta`: the module that is waiting for this function — importing it from here would wait for itself. */
export async function caricaAPezzi(urlServer, { salta, aperti = APERTI, importa = (url) => import(url), leggi = leggiDalDisco, respiro = giroDelProcesso }) {
  const daAprire = new Set(aperti.map((nome) => new URL(nome, urlServer).href));
  const visti = new Set([salta]);
  const carica = async (url) => {
    if (visti.has(url)) return;
    visti.add(url);
    if (url === urlServer || daAprire.has(url)) for (const nome of importRelativi(leggi(url))) await carica(new URL(nome, url).href);
    if (url === urlServer) return;
    await importa(url);
    await respiro();
  };
  try { await carica(urlServer); } catch { /* the server's own import says why */ }
}
