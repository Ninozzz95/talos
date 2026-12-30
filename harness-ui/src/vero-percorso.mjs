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
import { basename, dirname, isAbsolute, join, parse, posix, relative, resolve, win32 } from 'node:path';
import { JOLLY, combaciatoreDelSegmento } from './combaciatori-di-glob.mjs';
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
/** The options of a command that moves (`cd /d`, `Set-Location -Path`): never a name. */
export const OPZIONE_DELLO_SPOSTAMENTO = /^(?:\/d|--|-(?:path|literalpath|lp|pspath|passthru))$/iu;
/** Past this many different names in one command the rules ask («troppo complesso») instead of reading them all. */
export const TETTO_DEI_NOMI = 30_000;
/**
 * 0.2.10: the names one piece of a command may open: the piece itself, what stands after a glued option (`-T.netrc`, `-sT.netrc`,
 * `-InFile:.netrc`), after the first `@` (`@id_rsa`, `nome@id_rsa`), after an initial `+` and around a `+` that splits a name (`copy /b
 * a.txt+id_rsa`), before the `:` of a volume (`-v ~/.npmrc:/x`), and the path of a `file:` address. Always added, never in place of the
 * piece. Only for a command: a file tool opens the name as it is written.
 */
export function lettureDelPezzo(pezzo) {
  const p = String(pezzo ?? '');
  if (/^file:[\\/]/iu.test(p)) {
    let via = p.replace(/^file:[\\/]+(?:(?:localhost|127\.0\.0\.1)(?=[\\/]))?[\\/]*/iu, '');
    try { via = decodeURIComponent(via); } catch { /* a wrong `%`: as it is written */ }
    return [p, /^(?:[A-Za-z]:|[~$%])/u.test(via) ? via : `/${via}`];
  }
  if (p.includes('://') || OPZIONE_DELLO_SPOSTAMENTO.test(p) || !/^[+-]|@|[^+]\+[^+]|..:(?:[\\/]|[A-Za-z]:)/su.test(p)) return [p];
  const lettere = /^-([A-Za-z]+)/u.exec(p)?.[1].length ?? 0;
  const tagli = [1, 2, 3].filter((k) => k <= lettere).concat(lettere > 3 && /[@~$%\\/]/u.test(p[lettere + 1] ?? '') ? [lettere] : [], (/^-[A-Za-z][\w-]*(?=:)/u.exec(p)?.[0].length ?? []), /^\+../su.test(p) ? 0 : []);
  const resti = [p, ...tagli.map((k) => p.slice(k + 1))];
  const dopo = (r) => (/^\w[^@]*@(?:\{[^{},]*\}$|[\w.-]{2,}:[^:])/u.test(r) ? r : r.slice(r.indexOf('@') + 1)); // not `git@host:path` nor `main@{1}`
  const divisi = new Set([...new Set([...resti, ...resti.map(dopo)])].flatMap((r) => [r, ...r.split(/(?<=[^+])\+(?=[^+])/u)]));
  return [...new Set([...divisi].flatMap((r) => [r, /^(.{2,}?):(?=[\\/]|[A-Za-z]:)/su.exec(r)?.[1] ?? r]))].filter((r) => r !== '');
}
/** The command with the home written `~`, when the name of the home has a space or another sign that splits a command (`C:\Users\Mario Rossi`): so its paths stay whole, also inside nested quotes. */
export function conLaCasaBreve(comando, home) {
  if (typeof comando !== 'string' || typeof home !== 'string' || !/[\s;|&<>()`"'=,]/u.test(home)) return comando;
  const scritta = (t) => [...t].map((c) => (/[\\/]/u.test(c) ? '[\\\\/]{1,2}' : /[A-Za-z0-9]/u.test(c) ? c : `[\\\\^\`]?\\u{${c.codePointAt(0).toString(16)}}`)).join('');
  const [, disco, resto] = /^(?:([A-Za-z]):)?(.*?)[\\/]*$/su.exec(home);
  const radice = disco ? `(?:[\\\\/]{2}[?.][\\\\/])?(?:${disco}:|[\\\\/](?:mnt[\\\\/])?${disco})` : '';
  return comando.replace(new RegExp(`${radice}${scritta(resto)}(?=$|[\\\\/\\s;|&<>()\`"',])`, process.platform === 'win32' ? 'giu' : 'gu'), '~');
}
const PAROLA_CHE_SPOSTA = /^(?:(?:cd|chdir)(?=$|[.\\/])|(?:pushd|popd|sl|set-location|push-location|pop-location)$)/iu;
/**
 * 0.2.10: does the command read a secret, a credential of the home, a short name or a wildcard that is not on the card, or a name of the card
 * from another folder (`cd ../altro && cat .env`)? Then the yes is for that command only. The project is not known here (the kernel and the
 * registry must write the same key), so a relative name is judged as if the command started in the home.
 */
export function leggeAltroOltreLaCarta(scritto, percorso, casa, regole) {
  const comando = conLaCasaBreve(scritto, casa);
  const espansa = (p) => regole.conLaHomeEspansa(regole.comeDiscoLocale(p, casa), casa);
  const forma = (p) => { const f = espansa(p).replace(/\\/gu, '/').replace(/^(?:\.\/)+/u, ''); return process.platform === 'win32' ? f.toLowerCase() : f; };
  const lette = new Map(regole.nomiDelComando(comando).map((l) => [forma(l), l]));
  const mete = [...new Set(regole.elenchiDelComando(comando).flatMap((e) => e.flatMap((p, i) => (!PAROLA_CHE_SPOSTA.test(p) ? []
    : /[.\\/]/u.test(p) ? [p.replace(/^[a-z]+/iu, '')] : [e.slice(i + 1, i + 4).find((q) => !OPZIONE_DELLO_SPOSTAMENTO.test(q)) ?? '']))))];
  if (lette.size > TETTO_DEI_NOMI || mete.length > 16 || mete.some((m) => m === '' || /^-|[$%*?\uE000]/u.test(espansa(m)))) return true; // where it goes is not known
  /* from a folder, also without the leading `../`: from a project inside the home they lead to the home */
  const postiDa = (da, p) => regole.lettureDelDisco(espansa(p)).flatMap((l) => [resolve(da, l), ...(l.startsWith('..') ? [resolve(da, l.replace(/^(?:\.\.[\\/]*)+/u, ''))] : [])]);
  const cartelle = new Set([resolve(casa)]);
  for (const m of mete) for (const da of [...cartelle]) { postiDa(da, m).forEach((c) => cartelle.add(c)); if (cartelle.size > 64) return true; }
  if (mete.length > 0 && lette.size * cartelle.size > TETTO_DEI_NOMI) return true;
  const dellaCarta = new Set(percorso.split(/ (?:→|=) /u).flatMap((p) => [p, ...regole.nomiDelComando(conLaCasaBreve(p, casa))]).map(forma)); // `link → .env` is one file: both names are on the card
  const altraVia = (f) => mete.length === 1 && f.startsWith('../') && dellaCarta.has(posix.join(forma(mete[0]), f)); // `cd sub && cat ../.env` is the `.env` of the card
  return [...lette].some(([f, l]) => (dellaCarta.has(f) ? mete.length > 0 && !/^(?:\/|[a-z]:)/iu.test(f)
    : !altraVia(f) && (regole.classeDelPezzo(l, casa) !== null || SEGMENTO_CORTO.test(l) || regole.eUnGlob(l) || [...cartelle].some((da) => postiDa(da, l).some((posto) => regole.credenzialeSottoLaCasa(posto, casa))))));
}
/** An error that is not «it is not there» counts as there: the rules fail closed. */
const eSulDisco = (p) => { try { lstatSync(p); return true; } catch (errore) { return errore?.code !== 'ENOENT' && errore?.code !== 'ENOTDIR'; } };
/** POSIX programs whose `*` is opened by bash, or by the programs of Git: it leaves out the names that begin with a dot. */
const SENZA_I_PUNTI = /^(?:ls|cat|head|tail|wc|du|grep|sort|file|stat|echo|printf|expr|for)$/u;
/** A block of PowerShell (there `cat` and `ls` are its own): not `${x}`, `{}` nor the braces of bash (`{a,b}`, `{1..3}`). Read without the quoted texts. */
const BLOCCO = /(?<!\$)\{(?!\}|[^\s{}]*(?:,|\.\.)[^\s{}]*\})/u;
const TETTO_DELLE_CARTELLE = 64;
/**
 * 0.2.10: every name a wildcard of the command may open, nested commands too, whatever the first secret of the command is. A relative one is tried in
 * the folder of the start and in EVERY folder named by a `cd`, wherever it stands (nested commands, comments, heredocs): the order is not followed.
 * Accepted limit: with a `cd ~` in the same command a wildcard may ask even if it opens elsewhere.
 * The credentials of the home are a closed list: each one the wildcard may name is looked for by its own name, and only what stands INSIDE it is read
 * from the disk (`oltre`: a limit was reached there). Then (`altri`) the names of a secret, since a link may lead there: these are read from the disk,
 * within the same time.
 */
export function nomiDaiJolly(comando, { home, grafie, voci, altri, regole: r, cartella, luoghi }) {
  const win = process.platform === 'win32';
  const conIPunti = /\b(?:powershell|pwsh|iex|invoke-expression)\b|dotglob|glob_?dots|globignore/iu.test(comando); // there `cat` and `ls` are of PowerShell
  const [nomi, testi, parole, cartelle] = [new Set(), [[comando, 0]], new Set(), new Set(luoghi?.cartelle ?? [])];
  let oltre = false;
  for (const [testo, livello] of testi) { // it grows with the nested commands
    const t = r.senzaCorpiDiHeredoc(testo);
    if (livello > 0) r.nomiDelComando(testo).forEach((n) => nomi.add(n));
    /* the text around has already read the plain `cd` of a nested command, not the ones with quotes: these start from every folder known so far */
    const somma = livello > 0 && /["']|\\ /u.test(testo) ? [...cartelle] : [];
    for (const c of r.luoghiDelComando(testo, { cartella, home, somma }).cartelle) if (cartelle.size < TETTO_DELLE_CARTELLE) cartelle.add(c);
    const blocco = conIPunti || BLOCCO.test(t.replace(/'[^']*'|"[^"]*"/gu, ''));
    const lette = [{}, ...(/[\\%!]/u.test(t) ? [{ barraDiWindows: true, variabiliDiCmd: true }] : [])].flatMap((g) => r.paroleDellaShell(t, g)).filter((p) => !p.chiamata && !r.stampaSoltanto(p.comando));
    for (const { testo: p, comando: chi } of lette) {
      const punti = win && (blocco || p.includes('(') || !SENZA_I_PUNTI.test(r.nomeDelComando(chi)));
      (p.includes('{') ? r.formeDellaParola(p).parole : [p]).flatMap(lettureDelPezzo).filter(r.eUnGlob).forEach((l) => parole.add(`${punti ? 1 : 0}${l}`));
    }
    const interpreti = r.comandiDegliInterpreti(t);
    const interni = [...r.sostituzioniDiComando(t), ...interpreti];
    if (interpreti.troppi || (livello > 3 && interni.length > 0)) oltre ||= /[*?[{]|[^\s'"\\<]['"\\]+[^\s'"\\]/u.test(t); // a name written plainly is already among the words of the command
    else testi.push(...interni.map((i) => [i, livello + 1]));
  }
  const dove = { cartella, luoghi: { ...luoghi, dischi: luoghi?.dischi ?? [], cartelle: [...cartelle] }, casa: home, seguiIlCd: true, radiceDelDisco: true };
  const posti = new Set();
  for (const chiave of parole) {
    const parola = chiave.slice(1);
    if (parola.includes(JOLLY) && parola.replace(/[*?[\]/\uE000]/gu, '').length <= 1) continue;
    for (const p of r.lettureDelDisco(r.comeDiscoLocale(parola, home)).map((l) => r.conLaHomeEspansa(l, home))) {
      if (p === '' || p.includes('://') || eDiRete(p)) continue;
      r.postiPossibili(p, dove).forEach((posto) => posti.add(chiave[0] + (win ? posto.replaceAll('\\', '/') : posto)));
    }
  }
  const segmenti = (p) => p.split(/[\\/]+/u).filter(Boolean);
  const credenziali = grafie.flatMap((c) => voci.map((v) => `${win ? c.replaceAll('\\', '/') : c}/${v}`)).map((intera) => [intera, segmenti(intera)]);
  const bilancio = { cartelle: 0, nomi: 0, cache: new Map(), orologio: () => performance.now(), scadenza: performance.now() + 100 };
  const espandi = (posto, puntiNascosti) => r.candidatiDelGlob(posto, { home, elenca: r.elencaDalDisco, puntiNascosti, bilancio });
  const proprie = new Set();
  for (const posto of posti) {
    const s = segmenti(posto.slice(1));
    const combacia = s.map((x) => combaciatoreDelSegmento(x, posto[0] === '1'));
    for (const [intera, v] of credenziali) {
      if (s.length < v.length || !v.every((n, i) => combacia[i](n))) continue;
      const resto = s.slice(v.length).join('/');
      const nome = resto === '' ? intera : `${intera}/${resto}`;
      if (!r.eUnGlob(resto)) { if (!proprie.has(nome) && eSulDisco(nome)) proprie.add(nome); continue; }
      const { candidati, troppe, illeggibile } = espandi(nome, posto[0] === '1');
      oltre ||= troppe || illeggibile;
      candidati.forEach((c) => proprie.add(c));
    }
  }
  [...proprie].sort().forEach((n) => nomi.add(n));
  const scaduto = () => bilancio.orologio() > bilancio.scadenza;
  if (altri) for (const posto of posti) {
    if (scaduto()) break;
    for (const c of espandi(posto.slice(1), posto[0] === '1').candidati) { if (scaduto()) break; if (r.classeDelPezzo(c, home) !== null) nomi.add(c); }
  }
  return { nomi: [...nomi], oltre };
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
