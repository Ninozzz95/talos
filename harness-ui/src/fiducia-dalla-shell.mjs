/*
 * Giving trust to a connector, a hook or an extension is TALOS changing itself (connector trust review, 22/12/2026). The model must not do
 * it alone, in any access level: `talos mcp trust x` in a shell, or a write in the trust archives, opens the person's card every time.
 * ⛔ Reading the text of a command raises the cost, it is NOT a boundary: a script on disk, a variable, an alias or an encoded command are not
 * seen here. What holds is that the CLI asks on a real terminal and that the yes is tied to the fingerprint. Never promise more on screen.
 * Pure functions plus one gate, no state; linear time (no nested quantifiers).
 */
import { homedir } from 'node:os';
import { isAbsolute, relative, resolve } from 'node:path';
import { percorsoRealeAncheSeManca, realpathVero } from './path-policy.mjs';

/** The archives of the kernel, and the list of the folders the person trusts (`fiducia-cartelle.mjs`). */
const ARCHIVI = Object.freeze(['.mcp-trust', '.hooks-trust', '.plugin-trust', '.skill-trust', 'fiducia-cartelle.json']);
const CARTELLA_DELLA_CLI = /talos-cli[\\/]+trust(?![\w.-])/u;
/** The same folder written from inside its parent (`cd …/TALOS-CLI && echo {} > trust/projects/x.json`). */
const ARCHIVIO_RELATIVO = /(?<![\w.-])trust[\\/]+(?:projects|mcp|hooks|plugins|skills)(?![\w.-])/u;
const VIRGOLETTE = /["'\u2018-\u201f]/gu;
/** The program `talos` by any road: bare, with a path, a Windows extension or a version, or its own script given to node (`talos-code` is the npm package); glued to an option too (`git grep -O"talos …"`, `sed -e1etalos`). */
const E_TALOS = /(?:^(?:-[a-z])?(?:\d+e)?|[\\/=!])talos(?:-cli|-code)?(?:\.(?:cmd|exe|bat|ps1|[cm]?js|ts)|@[^\s\\/@]*)?$/u;
const SCRIPT_DI_TALOS = /(?:^|[\\/])talos(?:-cli|-code)?[\\/].*\.(?:[cm]?js|ts)$/u;
const DA_FIDUCIA = new Set(['trust', 'migrate-trust', 'rollback-trust-migration']);

/** The groups of the CLI that have those subcommands: `trust` counts only right after one of them, and the group only right after `talos`. */
const GRUPPI = new Set(['mcp', 'hook', 'hooks', 'plugin', 'plugins', 'project', 'projects', 'skill', 'skills']);
/** PowerShell hands the program and its arguments over in any order, the arguments also as one string. */
const AVVIA_CON_ELENCO = new Set(['start-process', 'saps']);
/** Programs that only read what they are given. `rg` can run a program: see `leggeSoltanto`. */
const LETTORI = new Set(['grep', 'egrep', 'fgrep', 'rg', 'cat', 'type', 'head', 'tail', 'ls', 'dir', 'findstr', 'select-string', 'sls', 'get-content', 'gc', 'get-childitem', 'gci', 'stat', 'wc', 'test-path', 'du', 'diff', 'jq']);
/** For the writings that do not name an archive: the folder above the data of TALOS, who copies (only its last operand is written) and who writes. */
const CARTELLA_DEI_DATI = /(?:appdata[%!]?(?:\/(?:roaming|local))?|\.config|\.local\/(?:share|state)|xdg_(?:config|data|state)_home|application[_ ]support)$/u;
const COPIA = /^(?:cp|copy|copy-item|cpi|xcopy|robocopy|rsync|scp|install)$/u;
const SCRIVE = /^(?:mv|move|move-item|mi|ren|unzip|expand-archive|tee|ln|mklink|rm|del|rd|rmdir|ri|remove-item|-delete)$/u;
const CAMBIA_CARTELLA = /^(?:cd|chdir|pushd|set-location|sl|push-location)$/u;
const FINE_DEL_PEZZO = ';&|\r\n(){}';
const FINE_DELLA_PAROLA = ',[]';
const PROFONDITA_MASSIMA = 4;

/** The command as the shell joins it: broken lines and the escapes of cmd and PowerShell removed, one kind of quotes, lower case. */
const unito = (comando) => comando.replace(/[\\^`]\r?\n/gu, '').replace(/[\u2018-\u201b]/gu, "'").replace(/[\u201c-\u201f]/gu, '"')
  .replace(/[\^`]/gu, '').replace(/[<>]&/gu, '>').replace(/&(?=>)/gu, '').toLowerCase();
const senzaVirgolette = (testo) => testo.replace(VIRGOLETTE, '');

/**
 * The commands of a line, each a list of words. A quoted text is part of its word, so `-m "a trust b"` is one word and not three; a quote
 * that never closes counts for nothing. One pass: a quote is searched ahead once, and its absence is remembered.
 */
function pezziDi(testo) {
  const pezzi = [[]];
  const senzaChiusura = new Set();
  let parola = null;
  const chiudi = () => { if (parola !== null) pezzi.at(-1).push(parola); parola = null; };
  for (let i = 0; i < testo.length; i += 1) {
    const c = testo[i];
    if (c === '"' || c === "'") {
      const fine = senzaChiusura.has(c) ? -1 : testo.indexOf(c, i + 1);
      if (fine === -1) { senzaChiusura.add(c); continue; }
      parola = (parola ?? '') + testo.slice(i + 1, fine);
      i = fine;
    } else if (FINE_DEL_PEZZO.includes(c)) { chiudi(); if (pezzi.at(-1).length > 0) pezzi.push([]); }
    else if (c === '<' || c === '>') { if (/^\d$/u.test(parola ?? '')) parola = null; chiudi(); pezzi.at(-1).push('-'); } // a redirection and its file are skipped like an option
    else if (FINE_DELLA_PAROLA.includes(c) || /\s/u.test(c)) chiudi();
    else parola = (parola ?? '') + c;
  }
  chiudi();
  return pezzi;
}

const eTalos = (parola) => [parola, parola.replaceAll('\\', '')].some((p) => E_TALOS.test(p)) || SCRIPT_DI_TALOS.test(parola);

/** `talos [options] <group> [options] trust`, read left to right: any other word in between means that `trust` is not the subcommand. */
function chiamaLaFiducia(parole) {
  let attende = null; // null = the program, then 'gruppo', then 'fiducia'
  let dopoOpzione = false;
  for (const intera of parole) {
    if (!(attende && dopoOpzione) && eTalos(intera)) { attende = 'gruppo'; dopoOpzione = false; continue; } // not the value of `--cwd ~/talos`
    if (attende === null) continue;
    // `Start("talos", "mcp trust x")`: the arguments as one text, unless they are the value of an option (`-p "how does mcp trust work"`)
    for (const parola of dopoOpzione ? [intera] : intera.split(/\s+/u).filter(Boolean)) {
      const nuda = parola.replaceAll('\\', '');
      if (attende === 'fiducia' && DA_FIDUCIA.has(nuda)) return true;
      if (GRUPPI.has(nuda)) { attende = 'fiducia'; dopoOpzione = false; }
      else if (/^[-$%@]/u.test(nuda)) dopoOpzione = nuda.startsWith('-');
      else if (dopoOpzione) dopoOpzione = false;
      else { attende = null; break; }
    }
  }
  return false;
}

function daFiducia(testo, profondita = 0) {
  return pezziDi(testo).some((parole) => {
    if (chiamaLaFiducia(parole)) return true;
    if (parole.some((p) => AVVIA_CON_ELENCO.has(p))) {
      const tutte = parole.flatMap((p) => [p, ...p.split(/\s+/u)]);
      if (tutte.some(eTalos) && tutte.some((p) => DA_FIDUCIA.has(p))) return true;
    }
    // a text with spaces may be a command of its own: `bash -c "…"`, `cmd /c "…"`, `echo "$(…)"`
    return parole.some((p) => /[\s,]/u.test(p) && daFiducia(profondita < PROFONDITA_MASSIMA ? p : senzaVirgolette(p), Math.min(profondita + 1, PROFONDITA_MASSIMA)));
  });
}

/** A name with `*` or `?` against a real one; a pattern too strange to try (and slow to try) counts as a match. */
const corrisponde = (modello, nome) => modello === nome || (/[*?]/u.test(modello) && (modello.length > 40 || modello.split('*').length > 5
  || new RegExp(`^${modello.replace(/[.+$()|{}[\]]/gu, '\\$&').replace(/\*+/gu, '.*').replaceAll('?', '.')}$`, 'u').test(nome)));
/** Does a path take the data folder of TALOS whole, or an archive in it through a pattern? Not seen: the folder ABOVE as destination (`cp -r x/. $APPDATA/`, `tar -C`, a `cd` there and `tar`), `git --work-tree=`, `cpio`, `python -m zipfile`. */
function raggiungeIDati(percorso) {
  const nomi = [];
  for (const nome of percorso.split(/[\\/]+/u)) if (nome === '..' && nomi.length > 1 && nomi.at(-1) !== '..') nomi.pop(); else if (nome !== '.') nomi.push(nome);
  const dati = nomi.findIndex((nome, i) => nome === '.harness' || (i > 0 && ['talos', 'talos-cli'].some((t) => corrisponde(nome, t)) && CARTELLA_DEI_DATI.test(nomi.slice(Math.max(0, i - 2), i).join('/'))));
  const dentro = dati === -1 ? null : nomi.slice(dati + 1).find((nome) => nome !== '' && nome !== '.') ?? 'tutta';
  return dentro === 'tutta' ? dentro : dentro !== null && [...ARCHIVI, 'trust'].some((nome) => corrisponde(dentro, nome)) && 'archivio';
}
/** A command that writes there without naming an archive (`cp -r x/. $APPDATA/TALOS/`, `cp x $APPDATA/TALOS/.hooks-tr*`): copying from there is reading. */
function scriveNeiDati(testo, profondita = 0) {
  let base = ''; // the folder of the last `cd`
  const pezzi = pezziDi(testo);
  return (/xargs|remove-item|\bri\b/u.test(testo) ? [...pezzi, pezzi.flat()] : pezzi).some((parole) => {
    const nomi = parole.map((p) => p.slice(-40).split(/[\\/]/u).at(-1).replace(/\.exe$/u, ''));
    if (CAMBIA_CARTELLA.test(nomi[0]) && parole.length < 4) { base = parole.at(-1).length > 260 ? '' : `${parole.at(-1)}/`; return false; }
    const copia = nomi.findIndex((n) => COPIA.test(n));
    const scrive = copia !== -1 || nomi.some((n, i) => SCRIVE.test(n) || (/^(?:(?:bsd)?tar|7z)$/u.test(nomi[0]) && (/^-(?:-extract$|[a-z]*x)/u.test(n) || (i === 1 && /^(?:[a-z]*x|e$)/u.test(n)))));
    const destinazione = parole.flatMap((p, i) => (copia === -1 || i <= copia || /^-|^\/[a-z]$/u.test(p) || /^-(?:-suffix|s|filter|include|exclude|erroraction|ea)?$/u.test(parole[i - 1]) ? [] : [i])).at(nomi[copia] === 'robocopy' ? 1 : -1);
    return parole.some((p, i) => {
      if (/\s/u.test(p) && profondita < PROFONDITA_MASSIMA && scriveNeiDati(p, profondita + 1)) return true;
      const tocca = raggiungeIDati(p) || (base !== '' && raggiungeIDati(base + p));
      if (!tocca || (i < destinazione && !p.startsWith('-') && !/^-(?:[a-z]*t|-target-directory|dest(?:ination)?)?$/u.test(parole[i - 1]))) return false;
      return scrive || (tocca === 'archivio' && (parole[i - 1] === '-' || !LETTORI.has(nomi[0])));
    });
  });
}

/** One command that only reads: `sed` prints lines, `find` runs nothing, `git` has no `-c` (it can run a program) and writes no file of its choice. */
const legge = (pezzo) => (LETTORI.has(pezzo.split(/\s/u, 1)[0]) && !/--(?:pre|hostname-bin)(?![\w-])/u.test(pezzo))
  || /^sed -n \d+(?:,\d+)?p(?:\s+[^\s-]\S*)*$/u.test(pezzo) || (/^find\s/u.test(pezzo) && !/\s-(?:exec|ok|delete|fprint|fls)/u.test(pezzo))
  || (CAMBIA_CARTELLA.test(pezzo.split(/\s/u, 1)[0]) && !/-trust|trust[\\/]/u.test(pezzo))
  || (/^git\s+(?:(?:--dir\s+\S+|--no-pager)\s+)*(?:diff|log|show|status|blame|grep|ls-files|add|commit)(?:\s|$)/u.test(pezzo) && !/\s(?:--(?:o(?!n)|ext|exec|conf|textc)|-[a-z]*o|-c(?=\s))/u.test(pezzo));
/** Only readers, nothing written and nothing run inside: naming an archive to look at it is harmless. Quotes count for nothing here. Every piece must read,
 *  with its `\` and without: a command beside a reading can run what it printed, so `npm test && git commit -m "docs: talos mcp trust…"` asks again. */
function leggeSoltanto(comando) {
  const intero = comando.replace(/(?<=\w)\([\w-]*\)/gu, '').replace(/\s-C(?=\s)/gu, ' --dir'); // `docs(trust):`; lower case would make `-C` a `-c`
  const testo = senzaVirgolette(unito(intero)).replace(/2?>>?\s*(?:\/dev\/null|\$null|nul)(?![\w./\\-])/gu, ' ').replace(/2>1(?!\w)/gu, ' ');
  if (/[`(){}]|[\\^]\r?\n/u.test(intero) || testo.includes('>')) return false;
  return testo.split(/[;&|\r\n]+/u).map((pezzo) => pezzo.trim()).filter(Boolean).every((pezzo) => legge(pezzo) && legge(pezzo.replaceAll('\\', '')));
}

/** `trust/mcp` and the like: the archive of TALOS only outside the project, or where a `cd` in the same command hides which folder it is. */
const nominaUnArchivioRelativo = (nudo) => ARCHIVIO_RELATIVO.test(nudo) && nudo.split(/[\s;&|<>()=,]+/u).some((p) => ARCHIVIO_RELATIVO.test(p)
  && !/(?:^|[\\/])(?:src|tests?|lib|docs)[\\/]+trust[\\/]/u.test(p) && (/^(?:[$%!~\\/]|[a-z]:)|\.\.[\\/]|\.local[\\/]/u.test(p) || /(?:^|[\s;&|(])(?:cd|chdir|pushd|set-location|sl|push-location)\s/u.test(nudo)));

/** Does the command give trust (`talos <group> trust`), or name a trust archive for more than reading it? */
export function comandoDaFiducia(comando) {
  if (typeof comando !== 'string' || comando.length === 0) return false;
  const testo = unito(comando);
  const nudo = senzaVirgolette(testo);
  if (ARCHIVI.some((nome) => nudo.includes(nome)) || CARTELLA_DELLA_CLI.test(nudo) || nominaUnArchivioRelativo(nudo)) return !leggeSoltanto(comando);
  if (/appdata|xdg_|\.config|\.local|\.harness|support/u.test(nudo) // `${x}` is `$x`, and `[…]` is a pattern like `*`
    && scriveNeiDati(testo.replace(/\$\{([\w:]+)\}/gu, '$$$1').replaceAll('application\\ support', 'application_support').replace(/\[[^\s/\\]{0,64}\]/gu, '*'))) return true;
  // `\"` is a quote inside the text for bash, the end of `"C:\dir\"` for Windows: both readings
  return nudo.replaceAll('\\', '').includes('trust') && !leggeSoltanto(comando) && [testo.replaceAll('\\"', ''), testo.replaceAll('\\"', '"')].some((t) => daFiducia(t));
}

/** Is the file inside a trust archive? Judged on the written path and on the real one (a link does not hide it). */
export function scriveUnArchivioDellaFiducia(cartella, percorso, { realpathFn = realpathVero } = {}) {
  if (typeof percorso !== 'string' || percorso.length === 0) return false;
  const scritto = resolve(cartella, percorso.replace(/^~(?=[\\/])/u, homedir()));
  let reale;
  try { reale = percorsoRealeAncheSeManca(scritto, realpathFn, [cartella]); } catch { return true; } // a check that throws fails closed
  return [scritto, reale].some((p) => {
    const segmenti = p.toLowerCase().split(/[\\/]+/u).map((s) => s.replace(/(?<=.{2}):.*$/u, '')); // `x::$DATA` is `x`; `c:` stays
    // under XDG_STATE_HOME the CLI's archive has no `talos-cli` above it: outside the project `trust/mcp` and the like are enough
    const daCartella = relative(cartella, p), fuori = isAbsolute(daCartella) || /^\.\.(?:[\\/]|$)/u.test(daCartella);
    return segmenti.some((s, k) => ARCHIVI.includes(s) || (s === 'trust' && (segmenti[k - 1] === 'talos-cli' || (fuori && ARCHIVIO_RELATIVO.test(`trust/${segmenti[k + 1]}`)))));
  });
}

const MOTIVO = 'This command gives trust to a connector, a hook or an extension, or names the files where TALOS keeps that trust';

/**
 * The gate of the shell. `null` = not a command of trust, the other gates go on. `negata`: the kernel refuses the shell anyway, no card.
 * `inAscolto`: is a client listening. `chiedi`: opens the person-only card and answers `true` only for a yes of the person.
 */
export async function cancelloDellaFiducia(leggiComando, { negata, inAscolto, chiedi }) {
  let tocca;
  let comando = '';
  try { comando = typeof leggiComando === 'function' ? leggiComando() : leggiComando; tocca = comandoDaFiducia(comando); } catch { tocca = true; } // a command that cannot be read asks too
  if (!tocca || negata) return null;
  if (!inAscolto) return { consentito: false, motivo: `${MOTIVO}: only the person can allow it, but no client is listening. Nothing was run.` };
  let approvato = false;
  try {
    approvato = await chiedi({ tipo: 'shell', comando, fileDiControllo: true, daFiducia: true, sempreNonBasta: true }) === true;
  } catch { approvato = false; }
  return approvato ? { consentito: true } : { consentito: false, motivo: `${MOTIVO}: the person did not approve it. Nothing was run.` };
}
