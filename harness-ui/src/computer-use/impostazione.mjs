/*
 * «USO DEL COMPUTER» ACCESO O SPENTO, dalle Impostazioni e dal modello, senza riavviare. Viene dal giro 2 delle cure del 06/11/2026 (revisione
 * avversaria di sicurezza, difetto 5); qui con la decisione 310 dell'owner (06/11/2026): «computer use nel rilascio come "Anteprima" spento di
 * serie (acceso solo a mano) finché non sono chiusi i 2 critici e i 13 alti».
 *
 * Due porte, come «Blocchi vivi nelle risposte» (`impostazioni-chat.mjs`, da cui viene la forma del magazzino):
 * - la riga in Impostazioni → Strumenti, con l'etichetta «Anteprima» (`GET/POST /api/v1/computer-use/settings`,
 *   `frontend/src/components/computer-use-impostazione.js`);
 * - l'attrezzo `app_settings` del modello, voce `tools.computerUse` (gruppo «sicurezza»: carta fuori dall'Accesso pieno; in Accesso pieno,
 *   owner 20/12/2026, niente carta e il cambio si vede in chat con «Annulla»).
 * Il valore di serie è SPENTO (`diSerie` assente = false): una persona nuova, o senza il file, o con un file illeggibile, ha il computer use
 * spento. Solo una scelta salvata col vero `true` lo accende. `acceso()` è sincrono: il registro delle sessioni lo rilegge a OGNI giro e
 * l'ospite a OGNI chiamata (`interruttore.mjs`), quindi accendere e spegnere valgono senza riavviare; un compito già partito finisce col suo
 * freno e il suo «Ferma». Come Hermes, che decide il computer use dalla configurazione letta a ogni avvio dell'attrezzo
 * (`plugins/computer_use/__init__.py:90-95`) e accende o spegne i gruppi di attrezzi da un menu (`hermes_cli/tools_config.py:434-454`).
 */
import { readFile } from 'node:fs/promises';
import { readFileSync } from 'node:fs';
import { scriviAtomico } from '../research-store.mjs';

export const SCHEMA_IMPOSTAZIONE_COMPUTER_USE = 'talos.computer-use-settings.v1';

const errore = (messaggio) => Object.assign(new Error(messaggio), { code: 'QUERY_INVALID' });

/*
 * Decisione dell'owner 28/12/2026 («Interruttore, acceso»): `disegni` sono il bordo della finestra, i segni e la barra con «Ferma» durante un
 * compito. ACCESI DI SERIE: file che manca, file vecchio senza il campo e file illeggibile dicono tutti sì. Nel file il campo c'è solo da
 * spento, così una scelta di prima resta uguale byte per byte. Una scrittura può portare un campo solo: l'altro resta com'è.
 */
function valida(valore) {
  if (!valore || typeof valore !== 'object' || Array.isArray(valore)) throw errore('Computer use settings must be an object.');
  const chiavi = Object.keys(valore).filter((k) => k !== 'schema');
  if (!chiavi.length || chiavi.some((k) => !['acceso', 'disegni'].includes(k) || typeof valore[k] !== 'boolean')) throw errore('Computer use is true or false.');
  return Object.fromEntries(chiavi.map((k) => [k, valore[k]]));
}
/* dal disco la scelta principale c'è sempre: senza `acceso` il file non è nostro */
function dalFile(testo) {
  const v = valida(JSON.parse(testo));
  if (v.acceso === undefined) throw errore('Computer use is true or false.');
  return { disegni: true, ...v };
}
const perFile = ({ acceso, disegni }) => `${JSON.stringify({ schema: SCHEMA_IMPOSTAZIONE_COMPUTER_USE, acceso, ...(disegni ? {} : { disegni }) }, null, 2)}\n`;

/*
 * ⛔ Decisione 374 (07/11/2026): con un `custode` (`file-approvati.mjs`, uno per server) il valore viene dalla VERSIONE APPROVATA che il
 *   custode tiene in memoria, MAI dal file: un comando o un processo in sottofondo che cambia il file non accende il computer use. Si
 *   scrive attraverso il custode, che approva ciò che scrive. Senza custode (le prove vecchie, chi non lo passa) tutto com'era.
 */
/** @param {{ file: string, diSerie?: boolean, avvisa?: (m: string) => void, custode?: { custodisce: Function, testo: Function, scrivi: Function } | null }} o */
export function creaImpostazioneComputerUse({ file, diSerie = false, avvisa = (m) => console.warn(m), custode = null } = {}) {
  if (typeof file !== 'string' || !file) throw errore('The computer use settings file is required.');
  if (custode && !custode.custodisce(file)) throw errore('The computer use settings file is not kept by the given keeper.');
  const DI_SERIE = Object.freeze({ acceso: diSerie === true, disegni: true });
  let corrente = null;
  /* una scrittura alla volta: con un campo solo si parte da ciò che vale in quel momento; poi si avvisa chi segue il cambio */
  let fila = Promise.resolve();
  const seguaci = new Set();
  const quandoCambia = (fn) => { seguaci.add(fn); return () => { seguaci.delete(fn); }; };
  const inFila = (valore, scrivi) => {
    let parte;
    try { parte = valida(valore); } catch (e) { return Promise.reject(e); }
    const turno = fila.then(async () => {
      const nuovo = await scrivi(parte);
      for (const fn of seguaci) { try { fn({ ...nuovo }); } catch (e) { avvisa(`[computer-use-settings] a listener failed: ${e?.message ?? e}`); } }
      return { ...nuovo };
    });
    fila = turno.catch(() => {});
    return turno;
  };
  /* un file illeggibile non decide per la persona: vale il valore di serie del PC, e lo si dice */
  const daTesto = (testo) => {
    try { return dalFile(testo); } catch (e) {
      avvisa(`[computer-use-settings] ${file} is unreadable (${e?.code ?? e?.message ?? e}): the PC default holds until it is saved again`);
      return { ...DI_SERIE };
    }
  };
  if (custode) {
    let ultimoTesto;
    let ultimo = null;
    const approvato = () => {
      const testo = custode.testo(file);
      if (ultimo === null || testo !== ultimoTesto) { ultimoTesto = testo; ultimo = testo === null ? { ...DI_SERIE } : daTesto(testo); }
      return ultimo;
    };
    return Object.freeze({
      acceso: () => approvato().acceso === true,
      disegni: () => approvato().disegni !== false,
      quandoCambia,
      async leggi() { return { ...approvato() }; },
      scrivi: (valore) => inFila(valore, async (parte) => {
        const nuovo = { ...approvato(), ...parte };
        await custode.scrivi(file, perFile(nuovo));
        return nuovo;
      }),
    });
  }
  const nonLetto = (e) => { if (e?.code !== 'ENOENT') avvisa(`[computer-use-settings] ${file} cannot be read (${e?.code}): the PC default holds`); return null; };
  const caricaSincrono = () => {
    if (corrente) return corrente;
    let testo = null;
    try { testo = readFileSync(file, 'utf8'); } catch (e) { testo = nonLetto(e); }
    corrente = testo === null ? { ...DI_SERIE } : daTesto(testo);
    return corrente;
  };
  return Object.freeze({
    /** Sincrono, a ogni chiamata dell'attrezzo: solo il vero `true` accende. */
    acceso: () => caricaSincrono().acceso === true,
    /** Sincrono, a ogni compito: i disegni sullo schermo, accesi finché la persona non li spegne. */
    disegni: () => caricaSincrono().disegni !== false,
    quandoCambia,
    async leggi() {
      if (corrente) return { ...corrente };
      let testo = null;
      try { testo = await readFile(file, 'utf8'); } catch (e) { testo = nonLetto(e); }
      corrente ??= testo === null ? { ...DI_SERIE } : daTesto(testo);
      return { ...corrente };
    },
    scrivi: (valore) => inFila(valore, async (parte) => {
      const nuovo = { ...caricaSincrono(), ...parte };
      await scriviAtomico(file, perFile(nuovo));
      corrente = nuovo;
      return nuovo;
    }),
  });
}
