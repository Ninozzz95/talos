// @ts-check
/*
 * Riga 316, N1c — un messaggio scritto mentre TALOS lavora: `messageDuringRun`.
 *   `'subito'` (di serie, scelta dell'owner): entra appena finisce il passo in corso;
 *   `'fine'`: resta in coda e parte quando il lavoro è finito. «Invia ora» vale in tutti e due i casi, per la voce scelta.
 * Sta sul SERVER, un archivio a sé, come «Proponi i prossimi messaggi» (`impostazione-seguiti.mjs`): la consegna la decide il registro,
 *   quindi vale per ogni finestra e per il telefono. Un valore che non si conosce vale `'subito'`, mai un messaggio tenuto fermo.
 * Porta: `GET/POST /api/v1/message-during-run-settings`.
 * T4 (25/12/2026): lo stesso file lo legge e lo scrive anche il terminale, in un altro processo. Prima il valore letto restava in memoria
 *   per sempre; ora a ogni sguardo si guardano solo data e grandezza del file, e si rilegge quando sono cambiate. Un file rotto, a metà o
 *   chiuso da un altro programma lascia l'ultimo valore buono (`'subito'` se non ce n'è mai stato uno), e si dice una volta.
 */
import { readFileSync, statSync } from 'node:fs';
import { scriviAtomico } from './research-store.mjs';

export const SCHEMA_MESSAGGI_DURANTE_IL_LAVORO = 'talos.message-during-run-settings.v1';
export const DURANTE_IL_LAVORO_DI_SERIE = 'subito';
const VALORI = new Set(['subito', 'fine']);

/** @param {string} messaggio */
const errore = (messaggio) => Object.assign(new Error(messaggio), { code: 'QUERY_INVALID' });

/** @param {string} testo @returns {{ valore?: string, perche?: string }} */
function daTesto(testo) {
  try {
    const valore = JSON.parse(testo)?.messageDuringRun;
    return VALORI.has(valore) ? { valore } : { perche: 'unknown value' };
  } catch { return { perche: 'not valid JSON' }; }
}

/** @param {{ file: string, avvisa?: (m: string) => void, leggiTesto?: (file: string) => string }} o */
export function creaImpostazioneMessaggiDuranteIlLavoro({ file, avvisa = (m) => console.warn(m), leggiTesto = (f) => readFileSync(f, 'utf8') }) {
  if (typeof file !== 'string' || !file) throw errore('The message-during-run settings file is required.');
  let corrente = DURANTE_IL_LAVORO_DI_SERIE;
  /** @type {string | null} data e grandezza dell'ultima lettura; null = da leggere */
  let firma = null;
  let detto = '';
  const avviso = (/** @type {any} */ perche) => {
    if (detto === String(perche)) return;
    detto = String(perche);
    avvisa(`[message-during-run] ${file} cannot be used (${perche}): the last choice TALOS could read applies until it is saved again`);
  };
  function aggiorna() {
    try {
      /* la firma si prende PRIMA di leggere: se qualcuno scrive nel mezzo, allo sguardo dopo è diversa e si rilegge */
      const stato = statSync(file, { bigint: true, throwIfNoEntry: false });
      if (!stato) { corrente = DURANTE_IL_LAVORO_DI_SERIE; firma = null; detto = ''; return; }
      const adesso = `${stato.mtimeNs}:${stato.size}`;
      if (adesso === firma) return;
      const letto = daTesto(leggiTesto(file));
      firma = adesso;
      if (letto.valore) { corrente = letto.valore; detto = ''; } else avviso(letto.perche);
    } catch (/** @type {any} */ e) { avviso(e?.code ?? 'not readable'); }
  }
  /* chi scrive sta in fila: due salvataggi in corsa finiscono nell'ordine in cui sono arrivati */
  /** @type {Promise<unknown>} */
  let fila = Promise.resolve();
  return Object.freeze({
    /** Sincrono: il registro lo chiede ogni volta che il nucleo guarda la coda. */
    valore() { aggiorna(); return corrente; },
    async leggi() { aggiorna(); return { messageDuringRun: corrente }; },
    /** @param {any} valore @returns {Promise<{ messageDuringRun: string }>} */
    scrivi(valore) {
      const scelto = valore?.messageDuringRun;
      if (!VALORI.has(scelto)) return Promise.reject(errore('A message sent while TALOS works is delivered "subito" or at the "fine".'));
      const turno = fila.then(async () => {
        await scriviAtomico(file, `${JSON.stringify({ schema: SCHEMA_MESSAGGI_DURANTE_IL_LAVORO, messageDuringRun: scelto }, null, 2)}\n`);
        corrente = scelto;
        firma = null;
        return { messageDuringRun: scelto };
      });
      fila = turno.catch(() => {});
      return turno;
    },
  });
}
