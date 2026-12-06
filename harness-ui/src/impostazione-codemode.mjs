/*
 * CodeMode (decisione 265, rifatto sulla 0.2.6) — «UNISCI I PASSI IN UN PICCOLO PROGRAMMA» / «Combine steps into a small program», SPENTA
 * di serie. Accesa, il modello riceve l'attrezzo `run_script` (`kernel/esegui-script.mjs`): scrive un JavaScript corto che chiama gli
 * attrezzi, e ogni chiamata passa dagli stessi permessi e dalle stesse carte di una chiamata diretta.
 *
 * Sta sul SERVER come «Uso del computer» (`computer-use/impostazione.mjs`): il registro la legge a ogni giro (`codeModeAccesoFn`), quindi
 * vale dal giro dopo, senza riavviare. Come Codex (`codex-rs/features/src/lib.rs:1423-1426`, `code_mode`, `default_enabled: false`) e
 * Claude Code (`CHANGELOG.md:1409`, «an experimental opt-in»).
 * Due porte: la carta in Impostazioni → Strumenti (`GET/POST /api/v1/code-mode-settings`) e l'attrezzo `app_settings` del modello (voce
 * `tools.codeMode`, dietro la carta dei permessi fuori dall'Accesso pieno).
 */
import { readFile } from 'node:fs/promises';
import { readFileSync } from 'node:fs';
import { scriviAtomico } from './research-store.mjs';

export const SCHEMA_IMPOSTAZIONE_CODEMODE = 'talos.code-mode-settings.v1';
const DI_SERIE = Object.freeze({ acceso: false });

const errore = (messaggio) => Object.assign(new Error(messaggio), { code: 'QUERY_INVALID' });

function valida(valore) {
  if (!valore || typeof valore !== 'object' || Array.isArray(valore)) throw errore('Code mode settings must be an object.');
  const chiavi = Object.keys(valore).filter((k) => k !== 'schema');
  if (chiavi.length !== 1 || chiavi[0] !== 'acceso' || typeof valore.acceso !== 'boolean') throw errore('Code mode is true or false.');
  return { acceso: valore.acceso };
}

/** @param {{ file: string, avvisa?: (m: string) => void }} o */
export function creaImpostazioneCodeMode({ file, avvisa = (m) => console.warn(m) } = {}) {
  if (typeof file !== 'string' || !file) throw errore('The code mode settings file is required.');
  let corrente = null;
  /* un file illeggibile non accende niente: vale lo spento, e lo si dice */
  const daTesto = (testo) => {
    try { return valida(JSON.parse(testo)); } catch (e) {
      avvisa(`[code-mode-settings] ${file} is unreadable (${e?.code ?? e?.message ?? e}): code mode stays off until it is saved again`);
      return { ...DI_SERIE };
    }
  };
  const carica = (testo) => (testo === null ? { ...DI_SERIE } : daTesto(testo));
  const nonLetto = (e) => { if (e?.code !== 'ENOENT') avvisa(`[code-mode-settings] ${file} cannot be read (${e?.code}): code mode stays off`); return null; };
  const caricaSincrono = () => {
    if (corrente) return corrente;
    let testo = null;
    try { testo = readFileSync(file, 'utf8'); } catch (e) { testo = nonLetto(e); }
    corrente = carica(testo);
    return corrente;
  };
  /* chi scrive sta in fila: due salvataggi in corsa finiscono nell'ordine in cui sono arrivati */
  let fila = Promise.resolve();
  return Object.freeze({
    /** Sincrono, a ogni giro: solo il vero `true` accende. */
    acceso: () => caricaSincrono().acceso === true,
    async leggi() {
      if (corrente) return { ...corrente };
      let testo = null;
      try { testo = await readFile(file, 'utf8'); } catch (e) { testo = nonLetto(e); }
      corrente ??= carica(testo);
      return { ...corrente };
    },
    scrivi(valore) {
      let nuovo;
      try { nuovo = valida(valore); } catch (e) { return Promise.reject(e); }
      const turno = fila.then(async () => {
        await scriviAtomico(file, `${JSON.stringify({ schema: SCHEMA_IMPOSTAZIONE_CODEMODE, ...nuovo }, null, 2)}\n`);
        corrente = nuovo;
        return { ...nuovo };
      });
      fila = turno.catch(() => {});
      return turno;
    },
  });
}
