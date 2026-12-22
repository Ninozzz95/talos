/**
 * The TRUE path of a folder or file on this machine, the one every comparison of TALOS has to use.
 *
 * ⛔ Cura 029 (16/12/2026): `fs.realpathSync` (the JavaScript one) walks the path with lstat/readlink and keeps the spelling it
 *   was given, so `C:\PROGRA~1` stays `C:\PROGRA~1`; `fs.realpathSync.native` (GetFinalPathNameByHandle) answers
 *   `C:\Program Files`. Measured on this machine (sonda of the cura, 16/12): two spellings of the SAME folder compared as two
 *   different folders, so a project opened by its short name asked a card for its own files, and a short name of a blocked
 *   folder was not blocked (the blocked roots come from the native realpath, `remoto/cartelle-dispositivi.mjs`).
 * The order is the one of the CLI twin (`cli/src/security/real-path.ts`, `REFUSED`, `expandShortNames`): the native first; when it
 *   is REFUSED (the sandbox answers EPERM, misurato in mxc) the JavaScript walk; then on Windows every 8.3 segment still left is
 *   rebuilt by IDENTITY (the entry of the parent folder with the same dev+ino, exactly one match). Never an invented "more trusted"
 *   form: when nothing can be proved the path stays as it was written (`seNonSiProva: 'com-era'`), or the error is thrown back
 *   (`seNonSiProva: 'errore'`) where a throw already means "refuse" for the caller.
 * Competitors: gemini-cli `packages/core/src/utils/paths.ts:467-468` (native realpath on win32), Codex `dunce::canonicalize`
 *   (`codex-rs/config/src/loader/mod.rs:62`), Hermes `agent/file_safety.py:116` (`Path(...).resolve()`, None when it fails).
 */
import { existsSync, lstatSync, readdirSync, readlinkSync, realpathSync } from 'node:fs';
import { basename, dirname, isAbsolute, join, parse, relative, resolve, win32 } from 'node:path';
import { reteEstranea } from './kernel/file-namespace-contract.mjs'; // line 199: the network is recognised from the text

export const SEGMENTO_CORTO = /~\d/u;
const SEPARATORI = /[\\/]+/u;

/** The errors that mean "this way of asking was refused", not "the path is not there": the other way is tried. */
const RIFIUTI = new Set(['EPERM', 'EACCES', 'EISDIR', 'EINVAL', 'UNKNOWN', 'ENOTSUP', 'ENOSYS']);
const eUnRifiuto = (errore) => RIFIUTI.has(errore?.code);

export function haUnSegmentoCorto(percorso) {
  const { root } = win32.parse(percorso);
  return percorso.slice(root.length).split(SEPARATORI).some((segmento) => SEGMENTO_CORTO.test(segmento));
}

export const DISCO_VERO = Object.freeze({
  realpathNativo: (percorso) => realpathSync.native(percorso),
  realpathJs: (percorso) => realpathSync(percorso),
  elenca: (cartella) => readdirSync(cartella),
  // lstat, mai stat: un collegamento alla cartella (`Programmi` → `Program Files`) seguito è lo STESSO file, e due corrispondenze non provano niente
  identita: (percorso) => lstatSync(percorso, { bigint: true }),
  collegamento: (percorso) => readlinkSync(percorso),
});

/** Ogni segmento 8.3 sostituito dal nome lungo provato per identità; `null` se uno non si prova. */
export function espandiNomiCorti(percorso, disco = DISCO_VERO) {
  const { root } = win32.parse(percorso);
  let corrente = root;
  for (const segmento of percorso.slice(root.length).split(SEPARATORI).filter(Boolean)) {
    const prossimo = win32.join(corrente, segmento);
    if (!SEGMENTO_CORTO.test(segmento)) { corrente = prossimo; continue; }
    let nomi;
    let cercato;
    try {
      nomi = disco.elenca(corrente);
      cercato = disco.identita(prossimo);
    } catch {
      return null;
    }
    // una voce che si chiama davvero `note~1` è già il suo nome lungo
    if (nomi.includes(segmento)) { corrente = prossimo; continue; }
    // ino 0 = il filesystem non dà un'identità: non è una prova
    if (!cercato || cercato.ino === 0n) return null;
    const uguali = nomi.filter((nome) => {
      try {
        const voce = disco.identita(win32.join(corrente, nome));
        return voce.ino === cercato.ino && voce.dev === cercato.dev;
      } catch {
        return false;
      }
    });
    if (uguali.length !== 1) return null;
    corrente = win32.join(corrente, uguali[0]);
  }
  return corrente;
}

/**
 * The true path of `percorso` (it must exist, like `realpathSync`): an error that is the true answer (ENOENT, ENOTDIR, ELOOP)
 * is thrown back as `realpathSync` did. `seNonSiProva`: what to give back when both ways are refused, `'com-era'` (the path as
 * it was written, the default) or `'errore'` (the native error is thrown).
 */
export function percorsoVero(percorso, { disco = DISCO_VERO, piattaforma = process.platform, seNonSiProva = 'com-era' } = {}) {
  if (piattaforma !== 'win32') return disco.realpathJs(percorso);
  let vero;
  try {
    vero = disco.realpathNativo(percorso);
  } catch (erroreNativo) {
    if (!eUnRifiuto(erroreNativo)) throw erroreNativo;
    try {
      vero = disco.realpathJs(percorso);
    } catch (erroreJs) {
      if (!eUnRifiuto(erroreJs)) throw erroreJs;
      if (seNonSiProva === 'errore') throw erroreNativo;
      return percorso;
    }
  }
  if (!haUnSegmentoCorto(vero)) return vero;
  return espandiNomiCorti(vero, disco) ?? vero;
}

/* ─── Moved here from `path-policy.mjs` as they were (22/12/2026, size ratchet): three functions that only walk a path. ─── */

/** Il percorso REALE anche di un file che non esiste ancora: si risale al primo antenato esistente, lo si risolve (symlink/junction), si riattacca il resto. */
export function percorsoRealeAncheSeManca(assoluto, realpathFn, radici = []) {
  /* ⛔ Riga 199 (0.2.5): un posto su un altro computer fuori dalle `radici` (cartella, casa) non si apre per saperne il percorso vero:
     `existsSync`/`realpath` sono già il contatto SMB, prima della carta. Resta com'è scritto, come oggi con l'ospite spento, e nomi di
     controllo, credenziali e cartelle bloccate si confrontano a parole. I dischi di questa macchina scritti per esteso si misurano. */
  if (reteEstranea(assoluto, radici)) return assoluto;
  const resto = [];
  let corrente = assoluto;
  while (!existsSync(corrente)) {
    const padre = dirname(corrente);
    if (padre === corrente) return assoluto; // radice del volume inesistente: niente da risolvere
    resto.unshift(basename(corrente));
    corrente = padre;
  }
  return resolve(realpathFn(corrente), ...resto);
}

/** Un percorso che porta fuori dalla macchina (o nel namespace NT): mai da toccare qui. Solo la stringa. */
export function eDiRete(percorso) {
  const s = String(percorso).replace(/\//gu, '\\');
  if (/^\\\\\?\\[A-Za-z]:\\/u.test(s)) return false; // `\\?\C:\…` è il disco locale scritto per esteso
  return s.startsWith('\\\\') || s.startsWith('\\??\\');
}

/**
 * Dove porta DAVVERO un percorso locale, a parole: `lstat` + `readlink`, un pezzo alla volta, mai la destinazione aperta.
 * Un pezzo che non esiste chiude il cammino (il resto si tiene com'è scritto). `null` = un salto porta in rete.
 * ⛔ S3 (revisione di Performance su 1f5c8695a): oltre i 40 salti il cammino non sa dove arriva, e Windows segue le giunzioni fino a 63.
 *   Prima si dava `null`, che chi legge prende per «niente da dire»: ora `OLTRE_IL_TETTO`, e chi legge chiede «troppo complesso».
 */
export const OLTRE_IL_TETTO = Symbol('oltre-il-tetto-dei-salti');
export function percorsoVeroAParole(assoluto, { lstatSync: lstatFn, readlinkSync: readlinkFn }) {
  let davanti = assoluto;
  for (let salti = 0; salti <= 40; salti += 1) {
    if (eDiRete(davanti)) return null;
    const { root } = parse(davanti);
    const pezzi = davanti.slice(root.length).split(/[\\/]+/u).filter(Boolean);
    let corrente = root;
    let deviato = false;
    for (let i = 0; i < pezzi.length; i += 1) {
      corrente = join(corrente, pezzi[i]);
      let info;
      try { info = lstatFn(corrente); } catch { return davanti; }
      if (!info.isSymbolicLink()) continue;
      let bersaglio;
      try { bersaglio = String(readlinkFn(corrente)); } catch { return davanti; }
      if (eDiRete(bersaglio)) return null;
      const locale = bersaglio.replace(/^\\\\\?\\(?=[A-Za-z]:\\)/u, '');
      davanti = join(resolve(dirname(corrente), locale), ...pezzi.slice(i + 1));
      deviato = true;
      break;
    }
    if (!deviato) return davanti;
  }
  return OLTRE_IL_TETTO;
}

/* ─── 0.2.9 (22/12/2026): the 8.3 short name of a blocked root, of an attachment and of a secret. ─── */

/**
 * Cura 130 (22/12/2026): a blocked root written with an 8.3 short name (`C:\Users\RUNNER~1\…`), by its true name; any other root stays as
 * it is, without touching the disk (the store of the devices already keeps the native real path). `null`: it cannot be proved, and the
 * caller must refuse. A root on another computer is not opened (line 199). The search of the kernel excludes this name too.
 */
export function radiceBloccataVera(radice, realpathFn = (p) => percorsoVero(p, { seNonSiProva: 'errore' })) {
  if (process.platform !== 'win32' || typeof radice !== 'string' || !haUnSegmentoCorto(radice) || reteEstranea(radice, [])) return radice;
  try {
    const vera = percorsoRealeAncheSeManca(radice, realpathFn);
    return haUnSegmentoCorto(vera) && existsSync(vera) && espandiNomiCorti(vera) === null ? null : vera;
  } catch { return null; }
}

/** Is `assoluto` its own true path, with no link on the way? An 8.3 short name (`C:\Users\RUNNER~1\…`) is the same file, not a link: it is written long by identity (lstat, links not followed). */
export function eIlSuoPercorsoVero(assoluto) {
  const scritto = process.platform === 'win32' && haUnSegmentoCorto(assoluto) ? espandiNomiCorti(assoluto) : assoluto;
  return scritto !== null && realpathSync.native(assoluto).toLowerCase() === scritto.toLowerCase();
}

/*
 * ⛔ 0.2.9 (22/12/2026), the 8.3 SHORT NAME of a secret: `ENV~1` opens `.env`, `SSH~1\config` opens `.ssh\config`, `CREDEN~1.JSO` opens
 *   `credentials.json`, and the rules judged only the name as written. On Windows, a written name with a `~<digit>` is expanded by
 *   IDENTITY (`espandiNomiCorti`: one entry of the parent folder with the same dev+ino, no link followed, no file opened) and the long
 *   name goes through the SAME rules. Nothing there: the answer of before. There, but the long name cannot be proved: ask.
 *   Never a network path: listing it would be a contact before the yes.
 *   The rules live in `path-policy.mjs`, which passes them (`isPathInside`, `regole`, `giudica`): the two files never import each other.
 */
/** A disk that answers each question once: a command may name the same folder many times. */
export function discoConMemoria(disco) {
  const ricorda = (chiedi) => {
    const viste = new Map();
    return (p) => {
      if (!viste.has(p)) { try { viste.set(p, { valore: chiedi(p) }); } catch (errore) { viste.set(p, { errore }); } }
      const { valore, errore } = viste.get(p);
      if (errore) throw errore;
      return valore;
    };
  };
  return { elenca: ricorda(disco.elenca), identita: ricorda(disco.identita), collegamento: ricorda(disco.collegamento) };
}
/** These errors do not say «nothing is there»: something may be, so it counts as there. */
const NON_DICE_CHE_MANCA = new Set(['EPERM', 'EACCES', 'EBUSY']);
/** The segments of an absolute place as Windows opens it: `ENV~1::$DATA`, `ENV~1.` and `ENV~1 ` open the same file, so the stream and the final dots and spaces go away. */
const segmentiDelPosto = (posto) => posto.slice(parse(posto).root.length).split(SEPARATORI).map((s) => s.replace(/:.*$/su, '').replace(/[. ]+$/u, '')).filter(Boolean);
const camminata = (p, disco) => percorsoVeroAParole(p, { lstatSync: disco.identita, readlinkSync: disco.collegamento });
/** Can `posto` stand inside the folder `casa` (links already walked)? By identity of each folder above it, so any spelling counts; in doubt, yes. */
export function puoStareSotto(posto, casa, disco) {
  const vero = camminata(join(parse(posto).root, ...segmentiDelPosto(posto)), disco);
  if (typeof vero !== 'string') return true;
  let cercata = null;
  try {
    cercata = disco.identita(casa);
    return ['', ...segmentiDelPosto(vero)].some((_, i, s) => { // from the root down: the home is met before a name that is not there
      const { dev, ino } = disco.identita(join(parse(vero).root, ...s.slice(0, i + 1)));
      return ino === 0n || (ino === cercata.ino && dev === cercata.dev);
    });
  } catch (errore) { return cercata === null || errore?.code !== 'ENOENT'; }
}
/** The long name of an absolute place; `undefined` = nothing to add (no short name, network, nothing there); `null` = there, not proved. */
export function nomeLungoDelPosto(posto, { cartella, disco, isPathInside }) {
  if (process.platform !== 'win32' || !SEGMENTO_CORTO.test(posto) || eDiRete(posto) || reteEstranea(posto, [])) return undefined;
  const { root } = parse(posto);
  const segmenti = segmentiDelPosto(posto);
  const ultimoCorto = segmenti.findLastIndex((s) => SEGMENTO_CORTO.test(s));
  if (ultimoCorto === -1) return undefined;
  const corto = join(root, ...segmenti.slice(0, ultimoCorto + 1));
  /* the folder is walked first, its links read and not followed: `net\ENV~1`, with `net` a link to another computer, would be a contact before the yes */
  const sopra = camminata(dirname(corto), disco);
  if (sopra === null) return undefined;
  if (sopra === OLTRE_IL_TETTO) return null;
  try { disco.identita(corto); } catch (errore) { if (!NON_DICE_CHE_MANCA.has(errore?.code)) return undefined; }
  const provato = espandiNomiCorti(corto, disco);
  if (provato === null) {
    /* only the project folder itself is short (`RUNNER~1\project`) and cannot be proved: the names inside it are long already */
    const radice = typeof cartella === 'string' && cartella !== '' ? resolve(cartella) : null;
    return radice !== null && isPathInside(radice, posto) && !SEGMENTO_CORTO.test(relative(radice, posto)) ? undefined : null;
  }
  const lungo = join(provato, ...segmenti.slice(ultimoCorto + 1));
  return lungo.toLowerCase() === posto.toLowerCase() ? undefined : lungo;
}
/** The long spelling of a folder that may be short (the project, the home); as written when there is nothing to add or it cannot be proved. */
export const cartellaLunga = (p, disco, isPathInside) => (typeof p === 'string' && p !== '' ? nomeLungoDelPosto(resolve(p), { cartella: p, disco, isPathInside }) ?? p : p);
/** What `giudica` (the same rules) says of the long name of `scritto`, or `null`. A relative name stays relative: the folders above the project are not judged. */
export function segretoDalNomeCorto(scritto, { cartella, home, luoghi, disco, giudica, regole }) {
  const { isPathInside, lettureDelDisco, comeDiscoLocale, conLaHomeEspansa, postiPossibili } = regole;
  const progetto = cartellaLunga(cartella, disco, isPathInside);
  const casa = cartellaLunga(home, disco, isPathInside);
  for (const lettura of lettureDelDisco(comeDiscoLocale(scritto.trim().replace(/^["'`]+|["'`]+$/gu, ''), home))) {
    const espanso = conLaHomeEspansa(lettura, home);
    if (espanso === '' || eDiRete(espanso) || espanso.includes('://')) continue;
    for (const posto of postiPossibili(espanso, { cartella, luoghi, casa: home, seguiIlCd: true })) {
      const lungo = nomeLungoDelPosto(posto, { cartella, disco, isPathInside });
      if (lungo === undefined) continue;
      if (lungo === null) return { classe: 'segreto', percorso: scritto };
      const nome = isAbsolute(espanso) || typeof progetto !== 'string' || progetto === '' ? lungo : relative(progetto, lungo) || lungo;
      const motivo = giudica({ percorso: nome, cartella: progetto, home: casa });
      if (!motivo) continue;
      const { frase, fraseChiave, fraseParams, ...segnalazione } = motivo; // the sentence is written again for the tool that asked
      return { ...segnalazione, percorso: `${scritto} = ${motivo.percorso}` };
    }
  }
  return null;
}
