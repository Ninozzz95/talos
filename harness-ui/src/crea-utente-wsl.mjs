/*
 * ⛔⛔ Riga 9 dell'owner (19/12/2026, «Tasto Crea utente») — la distro gira come root e non ha un utente normale: TALOS prepara il
 *   comando col nome proposto e apre il terminale di Windows con quel comando. La password la scrive la persona nel terminale:
 *   TALOS non la vede MAI (non passa da qui, non passa dal server). Poi «Ricontrolla» svuota i fatti della distro e la carta di
 *   root non torna.
 *
 * Sicurezza dell'apertura: la distro deve essere quella vera (lo stato di `GET /api/v1/wsl`), il nome passa la regola dei nomi
 *   Linux qui sotto, gli argomenti vanno come array e senza shell (`shell: false`). Mai una stringa della persona verso una shell:
 *   lo script per `sh -c` è fisso, il nome che ci entra è già passato dalla regola (niente spazi, `;`, `$`, virgolette).
 * Come gli altri: Claude Code e Codex non creano utenti; Hermes passa `--user uid:gid` solo su richiesta. TALOS apre il terminale e
 *   lascia la password alla persona, come `wsl --install` di Microsoft («Enter new UNIX username»).
 */
import { spawn as spawnVero } from 'node:child_process';

/** Il nome di un utente Linux: minuscole, cifre, `_` e `-`, al massimo 32 caratteri, mai «root». */
export const NOME_UTENTE_LINUX = /^[a-z_][a-z0-9_-]{0,31}$/u;
const NOME_DISTRO = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/u;

export function nomeUtenteLinuxValido(nome) {
  return typeof nome === 'string' && NOME_UTENTE_LINUX.test(nome) && nome !== 'root';
}

/** Lo script che gira in Linux come root: crea l'utente (la password la chiede `adduser` nel terminale) e lo mette fra chi può usare sudo. */
export function scriptCreaUtente(nome) {
  return `adduser ${nome} && usermod -aG sudo ${nome}`;
}

/** Gli argomenti di `wsl.exe`: `--exec` passa lo script a `sh` senza la shell predefinita della distro in mezzo. */
export function argomentiWslCreaUtente(distro, nome) {
  return ['-d', distro, '-u', 'root', '--exec', 'sh', '-c', scriptCreaUtente(nome)];
}

function erroreDiRichiesta(messaggio, code = 'QUERY_INVALID') {
  const errore = new Error(messaggio);
  errore.code = code;
  return errore;
}

/** Il corpo di «Crea utente»: SOLO `distro` (una di quelle vere) e `nome` (la regola dei nomi Linux). */
export function validaCreaUtente(corpo, distroVere) {
  const chiavi = Object.keys(corpo || {}).sort().join(',');
  if (chiavi !== 'distro,nome') throw erroreDiRichiesta('The body must hold only distro and nome.');
  const { distro, nome } = corpo;
  if (typeof distro !== 'string' || !NOME_DISTRO.test(distro) || !distroVere.includes(distro)) throw erroreDiRichiesta('Unknown WSL distribution.');
  if (!nomeUtenteLinuxValido(nome)) throw erroreDiRichiesta('Invalid Linux user name.');
  return { distro, nome };
}

/** Il corpo di «Ricontrolla adesso»: SOLO `distro`, una di quelle vere. */
export function validaRicontrolla(corpo, distroVere) {
  if (Object.keys(corpo || {}).join(',') !== 'distro' || !distroVere.includes(corpo.distro)) throw erroreDiRichiesta('Unknown WSL distribution.');
  return { distro: corpo.distro };
}

function avvia(spawnFn, programma, argomenti) {
  return new Promise((resolve) => {
    let figlio;
    try { figlio = spawnFn(programma, argomenti, { detached: true, stdio: 'ignore', windowsHide: false, shell: false }); }
    catch (errore) { resolve({ ok: false, errore }); return; }
    figlio.once('error', (errore) => resolve({ ok: false, errore }));
    figlio.once('spawn', () => { figlio.unref?.(); resolve({ ok: true }); });
  });
}

/**
 * I programmi per percorso assoluto, mai un nome nudo cercato anche nella cartella di lavoro: `%SystemRoot%\\System32` (ripiego
 * `C:\\Windows`) e `%LOCALAPPDATA%\\Microsoft\\WindowsApps\\wt.exe` (senza la variabile, niente Terminale di Windows).
 */
const CARTELLA_ASSOLUTA = /^[A-Za-z]:\\[^"%<>|^&;]*$/u;
export function percorsiWindows(env = process.env) {
  const cartella = (valore) => (typeof valore === 'string' && CARTELLA_ASSOLUTA.test(valore) ? valore.replace(/\\+$/u, '') : null);
  const sistema = `${cartella(env.SystemRoot) ?? 'C:\\Windows'}\\System32`;
  const app = cartella(env.LOCALAPPDATA);
  return { wsl: `${sistema}\\wsl.exe`, conhost: `${sistema}\\conhost.exe`, wt: app ? `${app}\\Microsoft\\WindowsApps\\wt.exe` : null };
}

/**
 * Apre il Terminale di Windows con la distro e lo script; se `wt.exe` manca, `conhost.exe` apre `wsl.exe` in una console vera.
 * Il ripiego non è `wsl.exe` da solo: staccato e con `stdio: 'ignore'` non ha console e legge da NUL, quindi `adduser` non
 * potrebbe chiedere la password. Non è nemmeno `cmd /c start`: cmd leggerebbe `&&` e `%` della riga. `conhost.exe` (programma
 * grafico) crea la console e passa la riga a `wsl.exe` senza interpretarla.
 * @returns {Promise<{aperto: true, via: 'wt'|'console'}>}
 */
export async function apriTerminaleCreaUtente({ distro, nome }, { spawnFn = spawnVero, env = process.env } = {}) {
  if (typeof distro !== 'string' || !NOME_DISTRO.test(distro)) throw erroreDiRichiesta('Unknown WSL distribution.');
  if (!nomeUtenteLinuxValido(nome)) throw erroreDiRichiesta('Invalid Linux user name.');
  const argomentiWsl = argomentiWslCreaUtente(distro, nome);
  const percorsi = percorsiWindows(env);
  if (percorsi.wt && (await avvia(spawnFn, percorsi.wt, ['new-tab', percorsi.wsl, ...argomentiWsl])).ok) return { aperto: true, via: 'wt' };
  if ((await avvia(spawnFn, percorsi.conhost, [percorsi.wsl, ...argomentiWsl])).ok) return { aperto: true, via: 'console' };
  throw erroreDiRichiesta('No Windows terminal could be opened.', 'WSL_STORE_UNAVAILABLE');
}

/**
 * Le tre scritture di `/api/v1/wsl`: la preferenza (corpo col SOLO `usaUtenteNormale`), «Crea utente» e «Ricontrolla adesso».
 * Le chiama `http-app.mjs`; il permesso è quello della rotta di WSL.
 */
export async function rispostaPostWsl(store, percorso, corpo) {
  if (percorso === '/api/v1/wsl/create-user') return store.creaUtente(corpo);
  if (percorso === '/api/v1/wsl/recheck') return store.ricontrolla(corpo);
  if (Object.keys(corpo || {}).length !== 1 || typeof corpo.usaUtenteNormale !== 'boolean') throw erroreDiRichiesta('Invalid body');
  store.imposta({ usaUtenteNormale: corpo.usaUtenteNormale });
  return store.stato();
}
