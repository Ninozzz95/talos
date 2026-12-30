/*
 * ⛔⛔ F009 — LA PREFERENZA DELL'UTENTE DI WSL (owner 01/10/2026: «come gli altri, insieme», impostazione «accesa»).
 *
 * Una sola scelta: quando la distro esegue come root ma ha anche un utente normale, i comandi girano come quell'utente
 * (`wsl -d <distro> -u <utente>`, `kernel/utente-wsl.mjs`). È la forma di Hermes (`docker_run_as_host_user`, opt-in in
 * `tools/environments/docker.py:498-509`), qui accesa di partenza per decisione dell'owner. TALOS non crea utenti da solo: dalla riga 9 (19/12/2026) apre il terminale, la password la scrive la persona.
 *
 * Il file sta accanto a `.search-source.json` (stessa cartella dati, stessa scrittura su temporaneo + rename).
 * ⛔ Un file mancante o illeggibile vale «accesa»: è il valore scelto dall'owner, ed è il verso più prudente.
 */
import { existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { userInfo } from 'node:os';
import { validaCreaUtente, validaRicontrolla } from './crea-utente-wsl.mjs';

const RIPOSO_APERTURA_MS = 10_000;

export class PreferenzeWslError extends Error {
  constructor(code, message) { super(message); this.code = code; }
}

function leggiFile(percorso) {
  if (!percorso || !existsSync(percorso)) return null;
  try {
    const dati = JSON.parse(readFileSync(percorso, 'utf8'));
    return dati && typeof dati === 'object' && !Array.isArray(dati) ? dati : null;
  } catch { return null; }
}

function scriviFile(percorso, dati) {
  if (!percorso) return;
  const tmp = `${percorso}.tmp-${process.pid}`;
  writeFileSync(tmp, `${JSON.stringify(dati, null, 2)}\n`);
  renameSync(tmp, percorso);
}

/**
 * @param {object} deps
 * @param {string|null} [deps.file] il JSON della preferenza
 * @param {(preferenze: {usaUtenteNormale: boolean}) => Promise<object>} [deps.statoFn] i fatti di WSL per quella preferenza
 *   (`statoWsl` del kernel); assente ⇒ `{ disponibile: false }`
 */
/* Riga 9 (owner 19/12/2026): il nome di Windows da cui l'interfaccia propone il nome Linux; `null` se il sistema non lo dice. */
function utenteWindowsDiSistema() {
  try { return userInfo().username || null; } catch { return process.env.USERNAME || null; }
}

/**
 * Riga 9 (owner 19/12/2026, «Tasto Crea utente»): `apriTerminaleFn` apre il terminale (`crea-utente-wsl.mjs`), `dimenticaFn(distro)`
 * svuota i fatti tenuti per quella distro (`dimenticaFattiWsl`). Le distro vere sono quelle dello stato, mai quelle del corpo.
 */
export function createPreferenzeWslStore({ file = null, statoFn = null, apriTerminaleFn = null, dimenticaFn = null, utenteWindowsFn = utenteWindowsDiSistema, adessoFn = Date.now } = {}) {
  let inMemoria = null; // senza file (prove, server senza cartella dati) la scelta vive finché vive il processo

  /** Sincrona: la legge il registro a ogni comando. */
  function leggi() {
    const dati = file ? leggiFile(file) : inMemoria;
    return { usaUtenteNormale: dati?.usaUtenteNormale !== false };
  }

  function imposta({ usaUtenteNormale } = {}) {
    if (typeof usaUtenteNormale !== 'boolean') throw new PreferenzeWslError('QUERY_INVALID', 'usaUtenteNormale must be true or false.');
    if (file) scriviFile(file, { usaUtenteNormale });
    else inMemoria = { usaUtenteNormale };
    return leggi();
  }

  async function stato() {
    const preferenze = leggi();
    const wsl = typeof statoFn === 'function' ? await statoFn(preferenze) : { disponibile: false };
    return { preferenze, wsl, utenteWindows: utenteWindowsFn() };
  }

  const distroVere = async () => { const { wsl } = await stato(); return wsl?.disponibile === true && typeof wsl.distro === 'string' ? [wsl.distro] : []; };
  function nonPronto() { return new PreferenzeWslError('WSL_STORE_UNAVAILABLE', 'Creating a WSL user is not available here.'); }

  let ultimaApertura = -Infinity; // riga 9: al massimo un terminale ogni 10 s, anche da una finestra impazzita
  async function creaUtente(corpo) {
    const richiesta = validaCreaUtente(corpo, await distroVere());
    if (typeof apriTerminaleFn !== 'function') throw nonPronto();
    if (adessoFn() - ultimaApertura < RIPOSO_APERTURA_MS) throw new PreferenzeWslError('WSL_CREATE_USER_TOO_SOON', 'Wait a few seconds before opening another terminal.');
    ultimaApertura = adessoFn();
    return { ...(await apriTerminaleFn(richiesta)), ...richiesta };
  }

  async function ricontrolla(corpo) {
    const { distro } = validaRicontrolla(corpo, await distroVere());
    if (typeof dimenticaFn !== 'function') throw nonPronto();
    dimenticaFn(distro);
    return stato();
  }

  return { leggi, imposta, stato, creaUtente, ricontrolla };
}
