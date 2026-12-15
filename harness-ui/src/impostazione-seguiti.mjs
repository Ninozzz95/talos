// @ts-check
/*
 * PROPOSTE DI SEGUITO (riga 238, 0.2.7) — l'interruttore «Suggest next messages» / «Proponi i prossimi messaggi» in Impostazioni → Chat.
 *
 * ⛔ SPENTO DI SERIE nel codice, per ora. L'owner ha scelto «acceso di serie, se funziona bene» (05/12/2026, giudice v3206): si accende
 *   di serie solo dopo la prova dal vivo coi due numeri che misura il giudice, il costo per giro e il tasso di token letti dalla cache.
 *   ⇒ LA RIGA CHE LO ACCENDE DI SERIE è `ACCESO_DI_SERIE` qui sotto: `false` → `true`, e nient'altro. Chi ha già salvato una scelta
 *   (il file esiste) tiene la sua; chi non l'ha mai toccato passa all'acceso. La prova `SEG-IMP-01` va girata col nuovo valore.
 * Un archivio a sé, non un campo di `impostazioni-chat.mjs`: la forma di quell'archivio (`{ blocchiVivi }`) è un contratto col
 *   telefono (`remoto/operazioni.mjs`, `chat.settings`) e con le prove; questa preferenza ha un'altra vita (letta a ogni fine giro).
 * Sta sul SERVER come «Uso del computer» e CodeMode (`impostazione-codemode.mjs`): la chiamata la decide il registro, quindi vale per
 *   ogni finestra, per la CLI e per il telefono. Come Claude Code (`claude-code-2026-12-02/CHANGELOG.md:1949`,
 *   `promptSuggestionEnabled: false` la spegne) e open-webui (`config.py:2353`, `ENABLE_FOLLOW_UP_GENERATION`, lì acceso di serie).
 * Due porte: la riga in Impostazioni → Chat (`GET/POST /api/v1/follow-up-settings`) e l'attrezzo `app_settings` del modello (voce
 *   `chat.followUps`, dietro la carta dei permessi fuori dall'Accesso pieno); dal telefono la stessa voce con `app-settings.apply`.
 */
import { readFile } from 'node:fs/promises';
import { readFileSync } from 'node:fs';
import { scriviAtomico } from './research-store.mjs';

export const SCHEMA_IMPOSTAZIONE_SEGUITI = 'talos.follow-up-settings.v1';
/** ⛔ La riga che l'owner cambia dopo la prova dal vivo (vedi sopra). */
export const ACCESO_DI_SERIE = false;
const DI_SERIE = Object.freeze({ acceso: ACCESO_DI_SERIE });

/** @param {string} messaggio */
const errore = (messaggio) => Object.assign(new Error(messaggio), { code: 'QUERY_INVALID' });

/** @param {any} valore */
function valida(valore) {
  if (!valore || typeof valore !== 'object' || Array.isArray(valore)) throw errore('Follow-up settings must be an object.');
  const chiavi = Object.keys(valore).filter((k) => k !== 'schema');
  if (chiavi.length !== 1 || chiavi[0] !== 'acceso' || typeof valore.acceso !== 'boolean') throw errore('Suggested next messages is true or false.');
  return { acceso: valore.acceso };
}

/** @param {{ file: string, avvisa?: (m: string) => void }} o */
export function creaImpostazioneSeguiti({ file, avvisa = (m) => console.warn(m) }) {
  if (typeof file !== 'string' || !file) throw errore('The follow-up settings file is required.');
  /** @type {{ acceso: boolean } | null} */
  let corrente = null;
  /* un file illeggibile non decide per la persona: vale il di serie, e lo si dice */
  /** @param {string} testo */
  const daTesto = (testo) => {
    try { return valida(JSON.parse(testo)); } catch (e) {
      avvisa(`[follow-up-settings] ${file} is unreadable (${/** @type {any} */ (e)?.code ?? /** @type {any} */ (e)?.message ?? e}): the default applies until it is saved again`);
      return { ...DI_SERIE };
    }
  };
  /** @param {string|null} testo */
  const carica = (testo) => (testo === null ? { ...DI_SERIE } : daTesto(testo));
  /** @param {any} e @returns {null} */
  const nonLetto = (e) => { if (e?.code !== 'ENOENT') avvisa(`[follow-up-settings] ${file} cannot be read (${e?.code}): the default applies`); return null; };
  const caricaSincrono = () => {
    if (corrente) return corrente;
    let testo = null;
    try { testo = readFileSync(file, 'utf8'); } catch (e) { testo = nonLetto(e); }
    corrente = carica(testo);
    return corrente;
  };
  /* chi scrive sta in fila: due salvataggi in corsa finiscono nell'ordine in cui sono arrivati */
  /** @type {Promise<unknown>} */
  let fila = Promise.resolve();
  return Object.freeze({
    /** Sincrono, a ogni fine giro: solo il vero `true` accende. */
    acceso: () => caricaSincrono().acceso === true,
    async leggi() {
      if (corrente) return { ...corrente };
      let testo = null;
      try { testo = await readFile(file, 'utf8'); } catch (e) { testo = nonLetto(e); }
      corrente ??= carica(testo);
      return { ...corrente };
    },
    /** @param {any} valore @returns {Promise<{ acceso: boolean }>} */
    scrivi(valore) {
      let nuovo;
      try { nuovo = valida(valore); } catch (e) { return Promise.reject(e); }
      const turno = fila.then(async () => {
        await scriviAtomico(file, `${JSON.stringify({ schema: SCHEMA_IMPOSTAZIONE_SEGUITI, ...nuovo }, null, 2)}\n`);
        corrente = nuovo;
        return { ...nuovo };
      });
      fila = turno.catch(() => {});
      return turno;
    },
  });
}
