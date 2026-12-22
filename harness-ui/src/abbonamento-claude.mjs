// Ospite desktop. Il processo possiede il dialogo, l'autenticazione e gli strumenti.
// TALOS traduce dati pubblici nel contratto della conversazione, mai richieste verso un provider.
import { randomUUID } from 'node:crypto';
import { isAbsolute, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { ambienteFiglio, eseguiClaude, trovaClaude } from './processo-claude.mjs';
import { oscuraFormeDiSegreto } from './forme-di-segreto.mjs';
import { livelloLetto, posizioneNelProgetto } from './kernel/talosHarness.mjs';
import { scrittureDelComando, soloLetture } from './kernel/scritture-della-shell.mjs';
import { eventoPerUsage, runStarted, runError, runFinished, textMessageStart, textMessageContent, textMessageEnd,
  reasoningMessageStart, reasoningMessageContent, reasoningMessageEnd, toolCallStart, toolCallArgs, toolCallResult } from './agui-events.mjs';

const modello = 'esterno:abbonamento-claude';
const evento = 'talos.abbonamento';
const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/iu;
const login = /authentication_failed|not logged in|please run (?:claude )?\/login|invalid api key|authentication required/iu;
const valido = v => typeof v === 'string' && v.length > 0 && v.length <= 256;
const sicuro = testo => oscuraFormeDiSegreto(testo).replace(/sk-ant-[a-z0-9_-]+/giu, '[…]');
const fallimento = codice => { throw Object.assign(new Error(codice), { codice }); };

// Cura 029, riga 308, D1. Gli strumenti di Claude Code che scrivono un file, col campo che nomina il percorso.
// Cancellare o spostare passa dalla shell, che chiede sempre con la carta.
const SCRITTURE = Object.freeze({ Write: 'file_path', Edit: 'file_path', MultiEdit: 'file_path', NotebookEdit: 'notebook_path' });
export const FUORI_DAL_PROGETTO = 'Outside the project folder: not allowed in this mode. Do not retry this path or work around it;'
  + ' write only inside the project folder, or tell the person that this needs a wider access level.';
// Cura 029, riga 308, D3: solo per il modello, davanti al primo messaggio dopo uno stop; la chat della persona non la vede.
export const NOTA_DOPO_LO_STOP = '[Note from TALOS, not written by the person: the person stopped the previous request.'
  + ' It is cancelled: do not resume or complete it. Answer only the new message below.]\n\n';
// Cura 029, riga 308, pezzo 4: «Riprendi da dove ti eri fermato» non ha parole della persona; a claude, con --resume, va questa
// richiesta esplicita (mai la nota dopo lo stop, che direbbe il contrario). La chat della persona non la vede.
export const RICHIESTA_DI_CONTINUARE = 'Continue the work that was interrupted: pick up exactly where you stopped and finish the previous request.';
// Solo i livelli in cui TALOS stesso lascia decidere alla persona una scrittura fuori mostrano la carta.
const LIVELLI_CHE_ESCONO = Object.freeze(['su-richiesta', 'accesso-pieno']);

/**
 * `null` se lo strumento non scrive o se il percorso finisce dentro la cartella della sessione, misurato con lo stesso confine degli
 * attrezzi di TALOS (`posizioneNelProgetto`: percorso vero, giunzioni, nomi corti, `..`, rete, unità diversa, relativo a `cartella`,
 * che è la cartella di lavoro di claude). Altrimenti il percorso più preciso che si sa dire. Un percorso mancante o illeggibile esce.
 */
export async function scritturaFuori(cartella, nome, input) {
  return Object.hasOwn(SCRITTURE, nome) ? confine(cartella, input?.[SCRITTURE[nome]]) : null;
}
async function confine(cartella, percorso) {
  if (typeof percorso !== 'string' || !percorso.trim() || percorso.includes('\0')) return { percorso: '', verificato: false };
  let posizione = null;
  try { posizione = await posizioneNelProgetto(cartella, percorso); } catch { /* non verificabile: fuori */ }
  if (posizione?.verificato === true && posizione.dentro === true) return null;
  return { percorso: posizione?.verificato === true && posizione.vero ? posizione.vero : percorso, verificato: posizione?.verificato === true };
}

// Cura 029, riga 308, D4. La shell di Claude non passa dal pavimento dei comandi di TALOS e chiede sempre: qui solo un AVVISO sulla carta.
// Giro 2 (revisione di c95bfecb5, M1-M2, B1-B5): ciò che il lettore non sa collocare non si mostra MAI come sicuro. L'avviso esce per:
// la cartella di lavoro (`cwd`, relativa al progetto) e i percorsi assoluti LETTERALI fuori; un bersaglio che il lettore dà per illeggibile
// (`$(...)`, variabile ignota, `xargs`, `cd -`, `cd` calcolato) o globale (`npm i -g`); un operando di un programma ignoto che finisce fuori
// o che sembra un percorso (`..`, `/`, `\`, `~`, `C:`, `$X`, `%X%`); PowerShell che il lettore non segue (chiamate .NET `[T]::`, Start-Process,
// Invoke-Expression, Invoke-Command, `&` calcolato, -EncodedCommand); i programmi che scrivono dove dice un'opzione (`sort -o`, `patch -o`,
// `split`, `cmake -B`); una temporanea per nome che non si sa espandere; e, nello stesso giro, ogni comando dopo un `cd` fuori, perché
// Claude Code tiene la cartella della shell fra una chiamata e l'altra (CHANGELOG 2.1.265: «a `cd` now persists across turns»).
const SHELL = Object.freeze(['Bash', 'PowerShell']);
const eShell = nome => typeof nome === 'string' && SHELL.some(s => s.toLowerCase() === nome.toLowerCase()); // B4: senza maiuscole
const diPowerShell = nome => nome.toLowerCase() === 'powershell';
export const NON_SO_DOVE = Object.freeze({ percorso: '', verificato: false });
const ASSOLUTI = process.platform === 'win32'
  ? /"((?:[a-z]:[\\/]|\\\\)[^"]*)"|'((?:[a-z]:[\\/]|\\\\)[^']*)'|(?<![\w\\/])((?:[a-z]:[\\/]|\\\\)[^\s"'<>|;&,)]*)/giu
  : /"(\/[^"]*)"|'(\/[^']*)'|(?<=^|[\s=(])(\/[^\s"'<>|;&,)]*)/gu;
const PS_OPACO = /\[[\w.`]+\]\s*::|\b(?:Start-Process|Invoke-Expression|Invoke-Command)\b|(?:^|[;|{(\n&])\s*(?:start|saps|iex|icm)(?![\w-])|(?:^|[;|{(\n]|&&)\s*&\s*(?:[$(]|["'][^"'\n]*\$)|\b(?:pwsh|powershell)(?:\.exe)?\b[^;|\n]*\s-(?:e|ec|en\w*)\b/iu;
const SCRIVE_DOVE_DICE = /(?:^|[;|&(\n]|\$\()\s*(?:(?:sort|patch)\b[^;|&\n]*\s(?:-o|--output)\b|c?split\b|cmake\b[^;|&\n]*\s-B)/iu;
// Giro 3 (revisione ROSSA di d0b5c3cfa): la lista degli interpreti si aggirava (python3.12, env python, "python", n`ode, bash x.sh,
// echo ... | python). La regola si ROVESCIA, come M1 del giro 2: la carta è nuda solo se OGNI comando della catena è (a) una lettura
// (`soloLetture`), (b) uno scrittore che il lettore della shell segue (bersagli misurati dopo, tutti dentro) o (c) un attrezzo di build
// onesto che scrive nel progetto. Ogni altro programma: «non so dove scrive». Il nome si legge per struttura: senza apici, backtick,
// `&`, `--%`, prefissi (env, nohup, timeout, exec, command, sudo, time, nice), estensione; un nome con un percorso (`./git.ps1`) e un
// assegnamento davanti (`PATH=./bin git`) non sono mai il programma dell'elenco. Lo standard input (`|`, `<`, heredoc) va solo ai filtri.
// Tre avvisi col motivo: registro e avvio automatico, dati fuori dal PC, script del progetto (npm, make, git con gli hook: Claude può
// prima cambiare package.json o .git/hooks senza avviso; nemmeno Claude Code li approva da sé). La carta chiede comunque ogni volta.
export const AVVISO_SISTEMA = Object.freeze({ ...NON_SO_DOVE, motivo: 'sistema' });
export const AVVISO_RETE = Object.freeze({ ...NON_SO_DOVE, motivo: 'rete' });
export const AVVISO_SCRIPT = Object.freeze({ ...NON_SO_DOVE, motivo: 'script' });
// Giro 4 (revisione ROSSA di ee07aec85): quando il lettore non sa leggere con certezza, la carta avvisa. Due motivi nuovi: un comando
// che chiede i permessi di amministratore (sudo, gsudo, runas: mai tolti in silenzio come prefisso) e una scrittura dentro .git/
// (config, hooks, info/attributes), che fa eseguire codice al prossimo git status (fsmonitor, core.pager, diff.external, textconv).
export const AVVISO_ELEVA = Object.freeze({ ...NON_SO_DOVE, motivo: 'eleva' });
export const AVVISO_GIT = Object.freeze({ ...NON_SO_DOVE, motivo: 'git' });
const PREFISSI = new Set(['env', 'nohup', 'timeout', 'exec', 'command', 'time', 'nice']);
// Giro 7 (rilettura del giro 6): dopo un prefisso restano nude solo le opzioni che non nominano un programma, una stringa, una cartella o
// un file; le altre avvisano. `env -S` e `--split-string` eseguono una stringa (anche nel gruppo `-vS`), `-P` cerca il programma in una
// cartella, `-C`/`--chdir` cambia la cartella; `time -o` scrive un file. sudo e doas non sono prefissi: avvisano «eleva»; xargs e stdbuf
// non stanno nell'elenco e avvisano già. Come Codex, che approva `env`, `nice`, `timeout` solo se il comando dopo è sicuro.
// Giro 8 (rilettura del giro 7): un elenco chiuso per prefisso. `corte` sono le lettere senza argomento, `conArg` quelle che prendono la
// parola dopo (o il resto del gruppo: `-uFOO`, `-iu FOO`), `lunghe` le opzioni lunghe intere (true = prendono un argomento, dopo `=`
// o nella parola dopo). `env -u echo sh` lancia sh, non echo; ogni opzione che non sta qui (anche abbreviata) avvisa.
const OPZIONI_PREFISSO = {
  // giro 9: `env -i`, `env -` e `--ignore-environment` tolgono PATH come `env -u PATH`: fuori dall'elenco, quindi avvisano
  env: { corte: 'v0', conArg: 'ua', lunghe: { null: false, debug: false, unset: true, argv0: true } },
  nohup: { corte: '', conArg: '', lunghe: {}, trattino: true },
  timeout: { corte: 'v', conArg: 'sk', lunghe: { foreground: false, 'preserve-status': false, verbose: false, signal: true, 'kill-after': true } },
  exec: { corte: 'cl', conArg: '', lunghe: {} },
  command: { corte: 'pvV', conArg: '', lunghe: {} },
  time: { corte: 'pvq', conArg: 'f', lunghe: { portability: false, verbose: false, quiet: false, format: true } },
  nice: { corte: '', conArg: 'n', lunghe: { adjustment: true } },
};
// Quante parole dopo `o` prende l'opzione (0 o 1), 'script' (env -S, -P, -C, --split-string, --chdir) o 'ignoto' (non si conosce).
function opzioneDelPrefisso(pre, o) {
  const s = OPZIONI_PREFISSO[pre];
  if (o === '-') return s.trattino ? 0 : 'ignoto'; // `env -` è `env -i`
  if (pre === 'nice' && /^-\d+$/u.test(o)) return 0;
  if (o.startsWith('--')) {
    const [nome, ...resto] = o.slice(2).split('=');
    if (pre === 'env' && nome && ['split-string', 'chdir'].some(n => n.startsWith(nome))) return 'script';
    if (!Object.hasOwn(s.lunghe, nome)) return 'ignoto';
    if (!s.lunghe[nome]) return resto.length ? 'ignoto' : 0;
    return resto.length ? 0 : 1;
  }
  for (let i = 1; i < o.length; i += 1) {
    const c = o[i];
    if (s.corte.includes(c)) continue;
    if (s.conArg.includes(c)) return i + 1 < o.length ? 0 : 1;
    return pre === 'env' && /[SPC]/u.test(o.slice(i)) ? 'script' : 'ignoto'; // giro 9: `-iS'sh'` resta «script» anche senza -i nell'elenco
  }
  return 0;
}
const ELEVA = new Set(['sudo', 'gsudo', 'runas', 'doas', 'pkexec']);
// Giro 4: ogni comando di rete avvisa, anche un GET semplice. Claude Code chiede per i comandi di rete (CHANGELOG 2.1.x: «read-only
// commands on Windows accessing network paths without a permission prompt» era un difetto) e Codex chiede l'approvazione anche per
// `curl https://example.com` (codex-rs/tui/src/bottom_pane/approval_overlay.rs:1456, con la regola di rete da aggiungere).
const WEB = new Set(['curl', 'wget', 'invoke-webrequest', 'iwr', 'invoke-restmethod', 'irm', 'start-bitstransfer', 'bitsadmin', 'aria2c', 'http', 'https', 'xh']);
const ECO = new Set(['echo', 'printf', 'write-output', 'write-host']);
const FINDSTR_INNOCUA = /^[/-](?:[beilmnoprsvx/-]|a:[0-9a-f]{2})*(?:c:[\s\S]*)?$/u; // giro 10: sulle minuscole, vedi classeDi
const SEGUITI = new Set(['rm', 'rmdir', 'unlink', 'mkdir', 'md', 'touch', 'truncate', 'mv', 'cp', 'chmod', 'unzip', 'tee', 'del', 'erase', 'rd', 'copy', 'xcopy',
  'robocopy', 'move', 'ren', 'rename', 'set-content', 'add-content', 'ac', 'clear-content', 'clc', 'out-file', 'new-item', 'ni', 'remove-item', 'ri', 'copy-item',
  'cpi', 'move-item', 'mi', 'rename-item', 'rni', 'expand-archive', 'compress-archive', 'export-csv', 'epcsv', 'export-clixml', 'tee-object', 'cd', 'chdir', 'pushd',
  'popd', 'set-location', 'sl', 'push-location', 'pop-location', 'echo', 'printf',
  'write-output', 'write-host', 'start-sleep', 'sleep', 'true', ':', 'tsc']);
const FILTRI = new Set(['cat', 'grep', 'egrep', 'fgrep', 'rg', 'sort', 'uniq', 'head', 'tail', 'wc', 'cut', 'tr', 'tee', 'less', 'more', 'column', 'jq', 'nl', 'findstr',
  'select-string', 'sls', 'select-object', 'select', 'where-object', 'where', '?', 'sort-object', 'measure-object', 'measure', 'format-table', 'ft', 'format-list', 'fl',
  'out-string', 'out-null', 'out-file', 'set-content', 'add-content', 'tee-object', 'foreach-object', '%', 'convertfrom-json', 'convertto-json']);
const GIT_LEGGE = new Set(['status', 'log', 'diff', 'show', 'blame', 'rev-parse', 'ls-files', 'describe', 'shortlog', 'version', '--version']);
const BUILD = { cargo: ['--version'], go: ['version'], dotnet: ['--version'] };
const CAMBIA = new Set(['cd', 'chdir', 'pushd', 'sl', 'set-location', 'push-location']);
const VERSIONE_NUDA = new Set(['node', 'npm', 'npx', 'git', 'python', 'py', 'tsc', 'go', 'deno', 'bun', 'pnpm', 'yarn', 'java', 'dotnet', 'rustc',
  'cmake', 'ctest', 'make', 'ninja']); // giro 6: solo --version e --help (`make version` esegue la regola version del Makefile)
// Giro 5: tsc legge tsconfig.json (outDir anche fuori) con -p, --project, -b, --build e quando non ha file da compilare.
const tscDelProgetto = al => al.some(x => /^(?:-p|--project|-b|--build)(?:=|$)/u.test(x))
  || !al.some(x => /\.(?:[cm]?[jt]sx?)$/u.test(x) || /^(?:--noemit|--version|-v|--help|-h|--showconfig|--init|--all)$/u.test(x));
// Giro 4: go build e go vet lanciano il programma che nomina un'opzione (-toolexec, -vettool, -exec, -overlay; il linker esterno di
// -ldflags; un percorso in -gcflags o -asmflags). Le opzioni stanno dopo il comando di go, quindi si guardano tutte le parole.
function goLanciaUnProgramma(a) {
  return a.some((x, k) => {
    const m = /^--?(toolexec|vettool|exec|overlay|ldflags|gcflags|asmflags)(?:=(.*))?$/su.exec(x);
    if (!m) return false;
    if (['toolexec', 'vettool', 'exec', 'overlay'].includes(m[1])) return true;
    const v = m[2] ?? a[k + 1] ?? '';
    return m[1] === 'ldflags' ? /extld|linker|[\\/~]/iu.test(v) : /[\\/~]|\.\./u.test(v);
  });
}
// Le letture di git che non stanno nell'elenco perché lo stesso comando, con altri argomenti, scrive (giro 4: etichette sbagliate).
const gitElenca = al => (al[0] === 'branch' && al.slice(1).every(x => /^(?:-[arvl]+|-vv|--(?:all|remotes|list|verbose|show-current))$/u.test(x)))
  || (al[0] === 'stash' && al.length === 2 && al[1] === 'list') || (al[0] === 'remote' && al.slice(1).every(x => /^(?:-v|--verbose)$/u.test(x)));
const BUILD_SCRIPT = { cargo: ['build', 'check'], dotnet: ['build'] }; // build.rs e i target di MSBuild sono codice del progetto (giudice, giro 3)
const SCRIPT = new Set(['npm', 'pnpm', 'yarn', 'bunx', 'npx', 'make', 'gmake', 'nmake', 'mingw32-make']);
const RETE = new Set(['scp', 'sftp', 'ftp', 'nc', 'ncat', 'netcat', 'telnet', 'socat']);
function paroleDi(testo, ps) {
  const out = []; let cur = null, q = null;
  for (let i = 0; i < testo.length; i += 1) {
    const ch = testo[i];
    if (q) { if (ch === q) q = null; else if (ch !== '`' || !ps) cur += ch; continue; }
    if (ch === '"' || ch === "'") { q = ch; cur ??= ''; continue; }
    if (ch === (ps ? '`' : '\\')) { cur = (cur ?? '') + (testo[i + 1] ?? ''); i += 1; continue; }
    if (/\s/u.test(ch)) { if (cur !== null) out.push(cur); cur = null; continue; }
    cur = (cur ?? '') + ch;
  }
  if (cur !== null) out.push(cur);
  return out.filter(p => p !== '--%');
}
// I comandi della catena (senza i corpi degli heredoc), ognuno col suo standard input; `null` se il testo esegue codice dentro un altro.
function catena(comando, ps) {
  if (/\$\(|[<>]\(/u.test(comando) || (!ps && comando.includes('`'))) return null;
  if (!ps && /\\\r?\n/u.test(comando)) return null; // giro 4: bash toglie barra e a capo, `.\<a capo>./fuori` è `../fuori`
  const righe = comando.split(/\r?\n/u), tenute = [];
  for (let k = 0; k < righe.length; k += 1) {
    tenute.push(righe[k]);
    if (ps) continue;
    // giro 4: il delimitatore è la parola intera; solo `EOF`, `'EOF'` e `"EOF"` si sanno chiudere come bash (`"E"OF` chiude a `EOF`)
    for (const m of righe[k].matchAll(/(?<!<)<<(?!<)(-?)[ \t]*([^\s;&|<>()]*)/gu)) {
      const fine = /^(['"])([\w.-]+)\1$/u.exec(m[2])?.[2] ?? (/^[\w.-]+$/u.test(m[2]) ? m[2] : null);
      if (fine === null) return null;
      while (k + 1 < righe.length && (m[1] ? righe[k + 1].replace(/^\t+/u, '') : righe[k + 1]) !== fine) k += 1;
      k += 1;
    }
  }
  const testo = tenute.join('\n'), pezzi = [];
  let cur = '', q = null, daTubo = false, dopoE = false; // giro 6: `dopoE`, il pezzo parte solo se quello prima è riuscito (&&)
  const chiudi = (tubo, e = false) => { pezzi.push({ testo: cur, daTubo, dopoE }); cur = ''; daTubo = tubo; dopoE = e; };
  for (let i = 0; i < testo.length; i += 1) {
    const ch = testo[i];
    if (q) { if (ch === q) q = null; cur += ch; continue; }
    if (ch === '"' || ch === "'") { q = ch; cur += ch; continue; }
    if (ch === (ps ? '`' : '\\')) { cur += ch + (testo[i + 1] ?? ''); i += 1; continue; }
    // `2>&1`, `&>`, `>|` restano redirezioni, non separatori
    if ((ch === '&' || ch === '|') && (testo[i - 1] === '>' || (ch === '&' && testo[i + 1] === '>'))) { cur += ch; continue; }
    if (ch === '|') { const doppio = testo[i + 1] === '|'; if (doppio) i += 1; chiudi(!doppio); continue; }
    if (';&(){}\n'.includes(ch)) { const e = ch === '&' && testo[i + 1] === '&'; if (e) i += 1; chiudi(false, e); continue; }
    cur += ch;
  }
  chiudi(false);
  return pezzi.filter(p => p.testo.trim() !== '');
}
const valore = (parole, k) => parole[k]?.includes(':') && /^-\w+:/u.test(parole[k]) ? parole[k].replace(/^-\w+:/u, '') : parole[k + 1];
// Un comando della catena: null (nudo), oppure 'sistema', 'rete', 'script', 'ignoto'.
function classeDi({ testo, daTubo }, ps) {
  // le redirezioni non sono parole del programma; il loro bersaglio lo misura il lettore
  const parole = paroleDi(testo.replace(/\d*>{1,2}\|?&?\s*(?:"[^"]*"|'[^']*'|[^\s"'<>|;&]+)|<+\s*(?:"[^"]*"|'[^']*'|[^\s"'<>|;&]+)/gu, ' '), ps);
  const dallIngresso = daTubo || /</u.test(testo.replace(/"[^"]*"|'[^']*'/gu, ''));
  let prefisso = false;
  while (parole.length && PREFISSI.has(parole[0].toLowerCase())) {
    const pre = parole.shift().toLowerCase();
    prefisso ||= parole.length > 0; // `env` da solo stampa l'ambiente, come printenv (`env | sort`)
    while (parole.length && /^-|^\d[\w.]*$/u.test(parole[0])) {
      const o = parole.shift();
      if (o === '--') break; // dopo `--` viene il programma
      if (/^\d/u.test(o)) continue;
      const presa = opzioneDelPrefisso(pre, o); // giro 7: `env -S'sh -c id'` era una parola sola e spariva
      if (typeof presa === 'string') return presa;
      const arg = presa ? parole.shift() : o.replace(/^--[^=]*=|^-[^u]*u/u, ''); // giro 8: `env -u echo sh`, `echo` è il nome tolto
      if (arg === undefined || (pre === 'env' && /^path$/iu.test(arg))) return 'ignoto'; // `env -u PATH git`: dove si cerca git non si sa
    }
  }
  if (prefisso && !parole.length) return 'ignoto'; // giro 7: niente programma dopo il prefisso (`env -Ssh`, `env -i`): mai nudo
  if (!parole.length || (ps && parole.length === 1 && /^\$[\w:]+$/u.test(parole[0]))) return null; // `$env:PATH` si legge e basta
  if (/^[A-Za-z_]\w*=/u.test(parole[0]) || /[\\/]/u.test(parole[0])) return 'ignoto';
  const p = parole[0].toLowerCase().replace(/\.(?:exe|cmd|bat|ps1|com)$/u, ''), a = parole.slice(1), al = a.map(x => x.toLowerCase());
  if (ELEVA.has(p)) return 'eleva'; // giro 4
  if (WEB.has(p) || (p === 'git' && /^(?:fetch|pull|clone|ls-remote)$/u.test(al[0] ?? ''))) return 'rete'; // giro 4: anche il GET semplice
  // giro 4: in PowerShell `x,..\fuori` è una lista; uno scrittore con una virgola fuori dagli apici (per echo, solo nella redirezione) avvisa
  const senzaApici = testo.replace(/"[^"]*"|'[^']*'/gu, '');
  if (ps && SEGUITI.has(p) && (ECO.has(p) ? /[<>][^<>]*,/u.test(senzaApici) : senzaApici.includes(','))) return 'ignoto';
  if (p === 'unzip' && a.some(x => /^-[^-]*:/u.test(x))) return 'ignoto'; // `-:` accetta voci con ../
  // giro 9: findstr /f: e /g: (anche `-f:`, `/F:/`, `/if:`) leggono l'elenco dei file o dei modelli da un file o dallo standard input
  // (`echo ..\..\x | findstr /f:/ .`): i percorsi veri non si vedono, come con xargs. /d: cerca in altre cartelle.
  // Giro 10: elenco chiuso, fail-closed. findstr attacca le opzioni (`/a:0f/f:/`, `/i/f:/`, `/i-f:/`, `/a:0fi/f:/`): un argomento che parte
  // da `/` o `-` è nudo solo se fatto di lettere innocue (b e i l m n o p r s v x), separatori `/` `-` e `a:` con due cifre esadecimali,
  // con in fondo al più `c:testo` (findstr prende come testo tutto il resto dell'argomento: `/c:x/f:/` cerca «x/f:/»)
  if (p === 'findstr' && al.some(x => /^[/-]/u.test(x) && !FINDSTR_INNOCUA.test(x))) return 'ignoto';
  if (p === 'go' && goLanciaUnProgramma(a)) return 'ignoto';
  // giro 5: cd, pushd, Set-Location senza cartella (o con sole opzioni: `cd -L`, `cd --`) portano nella cartella dell'utente, `cd -` in
  // quella di prima: i comandi dopo non si misurano più dal progetto
  if (CAMBIA.has(p) && (a.some(x => x === '-' || x === '+' || x === '') || a.every(x => x.startsWith('-')))) return 'ignoto'; // `cd ""`, `cd +` di PowerShell
  // giro 6: con una variabile (anche $null, $args, $_ di PowerShell: vuote, cd va a casa), `~`, un backtick, `@` o un disco senza cartella
  // (`Set-Location C:`) non si sa dove si va
  if (CAMBIA.has(p) && a.some(x => /[$`~%]|^@|^[a-z]:(?![\\/])/iu.test(x))) return 'ignoto';
  if (p === 'robocopy' && al.some(x => /^[/-]job:/u.test(x))) return 'ignoto'; // giro 5: il file .rcj decide sorgente, destinazione e /MIR
  if (p === 'tsc' && (tscDelProgetto(al) || a.some(x => x.startsWith('@')))) return 'script'; // giro 5: tsconfig.json; giro 6: `@opzioni.txt`
  if (p === 'go' && /^(?:build|vet|test|run|mod|get|install)$/u.test(al[0] ?? '')) return 'rete'; // giro 5: moduli e toolchain di go.mod
  if ((p === 'reg' && /^(?:add|delete|import|copy|load|unload|restore)$/u.test(al[0] ?? '')) || p === 'regedit' || p === 'setx'
    || (p === 'schtasks' && al.some(x => /^[/-](?:create|change)$/u.test(x))) || ['register-scheduledtask', 'set-scheduledtask', 'new-service', 'set-service'].includes(p)
    || (p === 'sc' && /^(?:create|config|delete)$/u.test(al[0] ?? ''))) return 'sistema';
  if (RETE.has(p) || (p === 'rsync' && a.some(x => /^[^-/\\.][^/\\]*:|^rsync:\/\//u.test(x))) || (p === 'git' && /^(?:push|send-email)$/u.test(al[0] ?? ''))) return 'rete';
  if (dallIngresso && !FILTRI.has(p)) return 'ignoto';
  // `node --version`; giro 6: solo per i programmi dell'elenco (bazelisk legge .bazeliskrc e scarica, mvn .mvn/jvm.config, cargo rust-toolchain.toml)
  // `version` come sottocomando solo per go e git (`yarn version` e `npm version` cambiano package.json ed eseguono gli script)
  if (a.length === 1 && (/^--(?:version|help)$/u.test(al[0]) || (al[0] === 'version' && (p === 'go' || p === 'git')))) return VERSIONE_NUDA.has(p) ? null : 'script';
  // giro 6: git --ext-diff e --textconv eseguono i programmi che la config del repo nomina (diff.external, diff.<driver>.textconv)
  if (p === 'git' && al.some(x => /^--(?:ext-diff|textconv)$/u.test(x))) return 'script';
  if (p === 'date' && a.length && a.every(x => x.startsWith('+'))) return null; // giro 6: `date +%Y%m%d` stampa e basta
  // giro 6: anche il glob tra apici (`find . -name "*.js"`) arriva al programma così com'è
  // giro 6: un argomento (non un'opzione) con caratteri speciali arriva qui già senza espansioni (regola strutturale): il lettore
  // ne giudica il posto, non il testo (`grep -rn '$HOME' src`, `find . -name "*.js"`); i percorsi si misurano dopo in leggeFuori
  if (soloLetture(parole.map((x, i) => (/[\s"'$`*?[\]{}|\\]/u.test(x) ? (i > 0 && !/^[-/]/u.test(x) ? 'x' : `'${x.replaceAll("'", '')}'`) : x)).join(' '))) return null;
  if (p === 'git') return a.length && !a[0].startsWith('-') ? (GIT_LEGGE.has(al[0]) || gitElenca(al) ? null : 'script') : al[0] === '--no-pager' && GIT_LEGGE.has(al[1]) ? null : 'ignoto';
  if (SCRIPT.has(p)) return 'script';
  if (Object.hasOwn(BUILD, p)) return BUILD[p].includes(al[0]) ? null : BUILD_SCRIPT[p]?.includes(al[0]) ? 'script' : 'ignoto';
  // giro 4: cmake configura (CMakeLists.txt può lanciare execute_process), costruisce e installa: script del progetto; -P ed -E
  // eseguono quel che dice la riga. Solo --version e --help (sopra) restano nudi. Le opzioni si leggono come sono scritte (-P, -E).
  if (p === 'cmake') return a.some(x => /^-[PE]/u.test(x)) ? 'ignoto' : 'script';
  return SEGUITI.has(p) ? null : 'ignoto';
}
// Il flusso alternativo di NTFS (`e.txt:stream`) che il lettore dà per illeggibile: nudo se il file sta nel progetto e nessun cd lo sposta.
const FLUSSO = /^(?![a-z]:)(?!.*\.\.)(?=[^:]*[.\\/])[\w. -]+(?:[\\/][\w. -]+)*:[\w.-]+(?::\$DATA)?$/iu;
const SPOSTA = /(?:^|[\s;&|({])(?:cd|chdir|pushd|popd|set-location|sl|push-location|pop-location)\b/iu;
async function soloFlussiDentro(cartella, dove, illeggibili, comando) {
  if (SPOSTA.test(comando) || !illeggibili.length) return false;
  for (const i of illeggibili) {
    if (!FLUSSO.test(i.scritto ?? '')) return false;
    const posizione = await posizioneNelProgetto(cartella, resolve(dove, i.scritto.split(':')[0])).catch(() => null);
    if (!(posizione?.verificato === true && posizione.dentro === true)) return false;
  }
  return true;
}
function classeDellaCatena(comando, ps) {
  const pezzi = catena(comando, ps);
  if (!pezzi || pezzi.length > 64) return 'ignoto';
  const classi = new Set(pezzi.map(x => classeDi(x, ps)));
  return ['eleva', 'sistema', 'rete', 'ignoto', 'script'].find(c => classi.has(c)) ?? null;
}
// Provider di PowerShell che non sono file, anche col nome completo (`Microsoft.PowerShell.Core\Registry::`): registro e certificati
// cambiano il sistema; Env: resta «non so dove».
// Giro 4: ogni disco di PowerShell che non è una lettera (Temp:, Function:, Alias:, Variable:, Env:, HKCU:, un disco fatto con New-PSDrive)
// avvisa: Temp: scrive nella temporanea dell'utente, Function: e Alias: cambiano nella stessa riga cosa fa un comando «di lettura».
// Fuori dagli apici ogni `Nome:`; tra apici solo se dopo i due punti non c'è uno spazio (`"Fatto: ok"` è testo). Mai `$env:`, `a.txt:s`, `https://`.
const PS_DISCO = /(?<![\w$.:\\/`{-])[a-z_][\w-]+:(?!\/\/)/iu;
const PS_DISCO_TRA_APICI = /(?<![\w$.:\\/`{-])[a-z_][\w-]+:(?!\s|\/\/)/iu;
// Giro 6: `git show HEAD:src/a.js` passa `HEAD:` a git, non a un disco di PowerShell (i programmi esterni non leggono i dischi)
const senzaRevDiGit = comando => comando.split(/([;|&()\n]+)/u)
  .map(p => (/^\s*git(?:\.exe)?\s/iu.test(p) ? p.replace(/(?<=\s)[\w.~^@{}/-]+:(?=[^\s:'"]*(?:\s|$))/gu, '') : p)).join('');
const discoNonFile = c => { const comando = senzaRevDiGit(c); return PS_DISCO.test(comando.replace(/"[^"]*"|'[^']*'/gu, ' ')) || PS_DISCO_TRA_APICI.test(comando); };
// Giro 4: PowerShell prende ‘ ’ ‚ ‛ “ ” „ ‟ per apici e – — ― per trattini (come soloLetture, scritture-della-shell.mjs:1029-1033).
// Giro finale: anche U+0085 (NEL). PowerShell lo prende come spazio, i `\s` di questo file no (paroleDi, testiPerIlLettore, incerto).
const PS_TIPOGRAFICI = /[\u0085\u2013-\u2015\u2018-\u201F]/u;
// I testi che il lettore delle scritture legge per il rifiuto: il comando, in Bash anche senza le righe spezzate, in PowerShell anche
// con gli apici dritti e, per ogni lista con la virgola fuori dagli apici, una variante per posizione (ogni elemento al posto della lista).
function testiPerIlLettore(comando, ps) {
  if (!ps) return [...new Set([comando, comando.replace(/\\\r?\n/gu, '')])];
  const dritto = comando.replace(/[\u2018-\u201B]/gu, "'").replace(/[\u201C-\u201F]/gu, '"').replace(/[\u2013-\u2015]/gu, '-');
  const parole = []; let cur = '', q = null;
  for (const ch of dritto) {
    if (q) { if (ch === q) q = null; cur += ch; continue; }
    if (ch === '"' || ch === "'") { q = ch; cur += ch; continue; }
    if (/\s/u.test(ch)) { parole.push(cur, ch); cur = ''; continue; }
    cur += ch;
  }
  parole.push(cur);
  const liste = parole.map(p => {
    const el = []; let e = '', qq = null;
    for (const ch of p) { if (qq) { if (ch === qq) qq = null; } else if (ch === '"' || ch === "'") qq = ch; else if (ch === ',') { el.push(e); e = ''; continue; } e += ch; }
    el.push(e);
    const davanti = /^-\w+:/u.exec(el[0])?.[0] ?? '';
    return el.map((x, i) => (i && davanti ? davanti + x : x));
  });
  const n = Math.min(16, Math.max(...liste.map(l => l.length)));
  const out = new Set([comando, dritto]);
  for (let i = 0; n > 1 && i < n; i += 1) out.add(liste.map(l => l[Math.min(i, l.length - 1)]).join(''));
  return [...out];
}
const PS_SISTEMA = /(?:^|[\s'"(=,:])(?:[\w.]+\\)?(?:HKCU|HKLM|HKCR|HKU|HKCC|Cert|WSMan|Registry:):/iu;
const ARGOMENTO_CHE_ESCE =/^(?:\.\.|[\\/~]|[a-z]:)|\$[\w{(]/iu; // giro 6: `%h%` non si espande in Bash né in PowerShell
// B1: la temporanea per nome vale la temporanea espansa (rifiutata se lo è quella); se il nome non si sa espandere, la carta avvisa.
const TEMPORANEA = /(?<![\w$%/.:\\-])(?:\$\{(TMPDIR|TEMP|TMP)\}|\$(TMPDIR|TEMP|TMP)(?!\w)|%(TMPDIR|TEMP|TMP)%|\$\{?env:(TMPDIR|TEMP|TMP)\}?(?!\w)|\/(?:var\/)?tmp(?=$|[/\s"'`;&|)<>]))/giu;
function conLaTemporanea(comando, ps) {
  let ignota = false;
  const testo = comando.replace(TEMPORANEA, (tutto, a, b, c, d) => {
    if (ps && (a ?? b)) return tutto; // in PowerShell `$TEMP` non è l'ambiente: il lettore la dà già per illeggibile
    const nome = a ?? b ?? c ?? d;
    const v = nome ? process.env[nome.toUpperCase()] : (process.platform === 'win32' ? tmpdir() : tutto);
    if (typeof v !== 'string' || /[\s"'`$%;&|<>()]/u.test(v) || !(process.platform === 'win32' ? isAbsolute(v) : v.startsWith('/'))) { ignota = true; return tutto; }
    return process.platform === 'win32' ? v.replaceAll('\\', '/') : `/.${v}`; // `/./tmp`: il lettore non la esenta più per nome
  });
  return { testo, ignota };
}
const cartellaDelComando = (cartella, input) => typeof input?.cwd === 'string' && input.cwd.trim() ? resolve(cartella, input.cwd) : cartella; // B5
// Giro 5. Bash: fuori dagli apici singoli la barra rovescia toglie sé stessa (`.\./x` è `../x`, `.gi\t` è `.git`). Con `resta`, il
// testo fuori dagli apici singoli con le barre ancora dentro: se ce n'è una, il percorso non è quello scritto.
function senzaEscapeDiBash(testo, resta = false) {
  let out = '', q = null;
  for (let i = 0; i < testo.length; i += 1) {
    const ch = testo[i];
    if (q === "'") { if (ch === q) q = null; else if (!resta) out += ch; continue; }
    if (ch === "'" && !q) { q = ch; continue; }
    if (ch === '"') q = q ? null : '"';
    if (ch === '\\' && !resta) { out += testo[i + 1] ?? ''; i += 1; continue; }
    out += ch;
  }
  return out;
}
// Giro 5: le parole e i loro pezzi come li apre Windows: senza punti e spazi finali, senza maiuscole, `:flusso` a parte.
const pezziDi = testo => testo.split(/[\s'"`;&|(){}<>]+/u).flatMap(w => w.split(/[\\/=,:]+/u).map(s => (/^\.+$/u.test(s) ? s : s.replace(/[. ]+$/u, '')).toLowerCase()));
// Un glob che comincia col punto (`.gi?`, `.g*`, `.gi[t]`, `.*`) nomina .git se, letto come glob, lo prende.
const prendeGit = s => new RegExp(`^${s.replace(/[.+^${}()|\\]/gu, '\\$&').replace(/\*/gu, '.*').replace(/\?/gu, '.').replace(/\[!/gu, '[^')}$`, 'u').test('.git');
const globDiGit = s => /^\.[^.]*[?*[]/u.test(s) && prendeGit(s);
// Giro 6: anche senza il punto (`*git`, `?git`, `[.]git`, `*it`, `*`; il `*` di PowerShell prende i nomi col punto): il primo pezzo del
// percorso, dopo `.` e `..`, che letto come glob prende .git.
const globInTesta = testo => testo.split(/[\s'"`;&|(){}<>=,:]+/u).some(w => {
  const s = w.split(/[\\/]+/u).find(x => x !== '.' && x !== '..') ?? '';
  try { return /[?*[]/u.test(s) && prendeGit(s.toLowerCase()); } catch { return true; }
});
const nominaGit = testo => pezziDi(testo).some(s => s === '.git' || s.startsWith('git~') || (() => { try { return globDiGit(s); } catch { return true; } })())
  || globInTesta(testo);
// Un nome corto 8.3 (`PROGRA~1`) in un percorso relativo: `HEAD~1` da solo no, un percorso assoluto lo misura già il confine.
// Anche i pezzi che Windows riscrive: solo punti oltre `..` (`...`, `....`), un punto finale (`b.` apre `b`), in PowerShell un flusso col
// separatore dopo (`a.txt:..\\fuori`).
const nomeCorto = (testo, ps) => testo.split(/[\s'"`;&|(){}<>]+/u).some(w => !ASSOLUTO.test(w) && !/^\w+:\/\//u.test(w)
  && ((/[\\/]/u.test(w) && w.split(/[\\/=,:]+/u).some(s => /^[^~\s.]{1,6}~\d+(?:\.[^.]{0,3})?$/u.test(s)))
    || w.split(/[\\/=]+/u).some(s => /^\.{3,}$|[^.]\.$/u.test(s)) || (ps && /^[^:\\/]+:[^\\/]*[\\/]/u.test(w) && !/^-\w+:/u.test(w))));
// Giro 6: il nome corto si cerca dove c'è un percorso: non nel testo di echo, printf, Write-Host e Write-Output senza redirezione
// (`echo "Done."`), non in `rev:percorso` di git (`git show HEAD~1:src/a.js`) se il percorso non ha `..`.
const REV_PERCORSO = /^[\w.~^@{}/-]+:(?![^:]*(?:^|[\\/:])\.\.(?:[\\/]|$))[^:]*$/u;
const senzaApici = testo => testo.replace(/"[^"]*"|'[^']*'/gu, '');
function nomeCortoNellaCatena(comando, ps) {
  const pezzi = catena(comando, ps);
  if (!pezzi) return nomeCorto(comando, ps);
  return pezzi.some(({ testo }) => {
    const p = (paroleDi(testo, ps)[0] ?? '').toLowerCase();
    if (ECO.has(p) && !/[<>]/u.test(senzaApici(testo))) return false;
    let w = testo.split(/\s+/u);
    if (p === 'git') w = w.filter(x => !REV_PERCORSO.test(x) && !OPZIONI_DI_TESTO_GIT.test(x));
    if (MOTIVO.has(p)) w = senzaMotivo(w, p);
    return nomeCorto(w.join(' '), ps);
  });
}
// Giro 6: il motivo di grep e rg (`grep -rn "e.g." src`) e il testo di `git log --grep="fix."` non sono percorsi. Il motivo è la
// prima parola senza trattino, solo se prima ci sono soltanto gruppi di lettere senza `f` (`-f FILE` legge un file); per
// Select-String solo il valore di -Pattern.
const OPZIONI_DI_TESTO_GIT = /^--(?:grep|author|committer|format|pretty)=/u;
const MOTIVO = new Set(['grep', 'egrep', 'fgrep', 'rg', 'select-string', 'sls']);
function senzaMotivo(w, p) {
  if (p === 'select-string' || p === 'sls') return w.filter((x, i) => !/^-pattern$/iu.test(w[i - 1] ?? ''));
  const i = w.findIndex((x, j) => j > 0 && !x.startsWith('-'));
  return i > 0 && w.slice(1, i).every(x => /^-[a-eg-z]+$/iu.test(x)) ? w.filter((x, j) => j !== i) : w;
}
// Giro 6, regola strutturale come Codex (shell-command/src/bash.rs:264-270: una parola con `$`, `~`, `\` o backtick non è mai letterale;
// command_safety/powershell_tree_sitter.rs:399-425: i backtick di PowerShell si tolgono prima di giudicare). Una parola che, tolti gli
// apici, tiene ancora una variabile o un'espansione (`$` fuori dagli apici singoli di Bash, anche `$'..'`, `$".."`, `$@`, `$_`, `$null`),
// un backtick, una `~` in testa, una barra rovescia di Bash fuori dagli apici, un `<` o una `@` in testa (file di risposta, splatting)
// non è il percorso scritto: la carta avvisa. Il testo di echo, printf, Write-Host e Write-Output senza redirezione né tubo può tenere
// `$` e barre. Solo in PowerShell `$true $false $null $? $lastexitcode` e `$_.Nome` restano costanti o elementi del tubo (non per cd).
const AUTOMATICHE = /^\$(?:_|psitem)\.\w|^\$(?:true|false|null|lastexitcode|\?)(?![\w:])/iu;
function pezzoIncerto(testo, ps, stampa) {
  let q = null, inizio = true;
  for (let i = 0; i < testo.length; i += 1) {
    const ch = testo[i], primo = inizio;
    inizio = false;
    if (q === "'") { if (ch === "'") q = null; continue; }
    if (ch === '`') return true;
    if (ch === '$') { if (stampa || (ps && AUTOMATICHE.test(testo.slice(i)))) continue; return true; }
    if (q === '"') { if (ch === '"') q = null; else if (ch === '\\' && !ps) i += 1; continue; } // Bash: tra doppi apici la barra resta
    if (ch === "'" || ch === '"') { q = ch; continue; }
    if (/\s/u.test(ch)) { inizio = true; continue; }
    if (ch === '\\' && !ps) { if (!stampa) return true; i += 1; continue; }
    // giro 7: `< a.txt` con un nome letterale (lettere, cifre, `.`, `-`, barre) lo misura leggeFuori; `< $X`, `<~`, `<(...)` restano incerti
    if (ch === '<') { if (testo[i + 1] !== '<') { if (/[\s\d]/u.test(testo[i - 1] ?? ' ') && /^\s*[\w./\\-]+(?:[\s;&|)]|$)/u.test(testo.slice(i + 1))) continue; return true; } i += testo[i + 2] === '<' ? 2 : 1; continue; } // `<<EOF`, `<<<` no
    // giro 7: il testo di echo stampa la casa (`echo ~`) e basta
    if ((ch === '~' && !stampa && (primo || /[=:]/u.test(testo[i - 1]))) || (ch === '@' && primo)) return true;
  }
  return false;
}
// Giro 9: in PowerShell `gc (gc elenco.txt)` o `-Path (type x)` prende il percorso da un file: l'argomento è un dato, non il percorso
// scritto. Solo la lettura tra parentesi messa dopo una parola: `(gc a.txt) | sls x` non avvisa per questa regola.
// Giro 10: anche con più parentesi e spazi (`gc ((gc x))`, `gc ( ( gc x ) )`). Un echo in testa al pezzo stampa e basta
// (`echo (gc a.txt)` nudo come prima del giro 9); dentro una parentesi no (`gc -Path (echo (gc x))` avvisa). `$t = (gc a.txt)`,
// `(gc a.txt).Length`, `if (gc a.txt)` e `foreach ($l in (gc a.txt))` avvisavano già prima del giro 9 per altre regole (`$`, le graffe).
// Giro 11: regola chiusa invece dell'elenco dei nomi vietati. `gc (& gc x)`, `gc (findstr . x)`, `gc (git show HEAD:x)` leggevano
// nudi: una `(` o `@(` messa come argomento di una parola (anche `-Path:(`) avvisa sempre, qualunque cosa contenga (`$(` la ferma
// già catena). Resta solo echo in testa, e quel che sta dentro la sua parentesi passa per la stessa regola.
// Giro 12: `=` e `@` escono dalle esclusioni. In PowerShell `x=(gc list.txt)` sono due argomenti (`gc -Delimiter x=(gc list.txt)`
// leggeva nudo), e così `x=@(`, `==(`, `= (`. Anche la graffa attaccata a una parola (`x={(gc list.txt)}`); `& {(`, `if (..) {(`
// no. `$x = (..)` avvisa per la `$`, `@{a=(..)}` per la `@` in testa.
const LETTURA_ANNIDATA = /(?:[^\s;&|({]|[^\s;&|(]\{)\s*@?\(/u;
const ECO_IN_TESTA = /(^|[;&|\r\n])(\s*)(?:echo|write-output|write-host)\s+(?=\()/giu;
// Giro 13: un `#` in testa a una parola apre un commento fino a fine riga, e l'apice lì dentro non apre niente. Chi toglie gli apici
// (senzaApici, pezzoIncerto) lo prendeva aperto fino alla riga dopo: `gc a.txt #'` a capo `gc -Delimiter x (gc list.txt) #'` leggeva
// nudo. Come Codex (powershell_tree_sitter.rs:273-287, il `#` vale solo al confine di una parola), un commento con un apice o un
// backtick nel resto della riga avvisa; `git log --oneline # nota` resta nudo. La riga finisce solo al `\n`: più lunga, avvisa di più.
// Giro finale: il confine comprende U+0085 (NEL, spazio in PowerShell, fuori da `\s` di JavaScript) e l'apice che chiude
// (`gc 'a.txt'#'` apre il commento). In Bash `'a'#` resta una parola: lì si avvisa un po' di più, mai di meno.
function commentoConApici(comando, ps) {
  const fuga = ps ? '`' : '\\';
  let q = null;
  for (let i = 0; i < comando.length; i += 1) {
    const ch = comando[i];
    if (q) { if (ch === q) q = null; else if (ch === fuga && q === '"') i += 1; continue; }
    if (ch === fuga) { i += 1; continue; }
    if (ch === "'" || ch === '"') { q = ch; continue; }
    if (ch === '#' && /^$|[\s\u0085'";&|(){}]/u.test(comando[i - 1] ?? '') && /['"`]/u.test(comando.slice(i + 1).split('\n')[0])) return true;
  }
  return false;
}
function incerto(comando, ps) {
  const pezzi = catena(comando, ps);
  if (!pezzi || commentoConApici(comando, ps)) return true;
  if (ps && LETTURA_ANNIDATA.test(senzaApici(comando).replace(ECO_IN_TESTA, '$1$2'))) return true;
  return pezzi.some(({ testo, daTubo }, k) => {
    const parole = paroleDi(testo, ps);
    if (ps && parole.length === 1 && /^\$[\w:]+$/u.test(parole[0])) return false; // `$env:PATH` si legge e basta
    const stampa = ECO.has((parole[0] ?? '').toLowerCase()) && !daTubo && !pezzi[k + 1]?.daTubo && !/[<>]/u.test(senzaApici(testo));
    return pezzoIncerto(testo, ps, stampa);
  });
}
// Giro 5: una lettura fuori avvisa come `cat /etc/passwd`: un argomento che parte da `~`, che nomina una variabile (la cartella
// dell'utente, `$HOME`, `%USERPROFILE%`, `$env:USERPROFILE`) o un `..` che, misurato dalla cartella del comando, esce o non si misura.
// Giro 6: le variabili, `@` e i backtick li giudica la regola strutturale (sopra). Qui anche `<percorso`, le liste di PowerShell
// (`a.txt,..\x`), `-Path:C:..\x`, l'opzione attaccata (`-f../x`), `rev:../x`; dopo `cd cartella` del progetto `..` si misura da lì,
// finché la catena va avanti con && o col tubo (con `;` il cd può non essere riuscito; tra parentesi e graffe non vale).
// Giro 7: su Windows `\x` e `/x` partono dalla radice del disco: in PowerShell e cmd `\Users` è `C:\Users`, in Git Bash `/c/x` è `C:\x`
// e `/etc`, `/proc`, `/` la cartella di Git. Torna il percorso da misurare, '' (fuori, non si misura) o null (non è un percorso dalla radice).
// Le opzioni dei comandi di cmd (`dir /s`, `findstr /i`, `/a:h`) non sono percorsi; `find` di Bash invece è quello di Unix (`find /`).
// Giro 8: `dir` non sta qui: in Git Bash è come ls (`dir /c`) e in PowerShell è Get-ChildItem (`dir /Users` legge C:\Users).
const OPZIONI_CMD = new Set(['findstr', 'find', 'where', 'tree', 'more', 'fc', 'comp', 'attrib', 'xcopy', 'robocopy', 'icacls', 'cmd', 'tasklist']);
const MODELLO_PRIMO = new Set(['sed', 'awk', 'findstr']); // `sed -n '/a/p'`
// Giro 8 (rilettura del giro 7): le parole che sono dati e non percorsi. grep, rg e Select-String: il modello sta nel primo argomento
// libero solo se ogni opzione si conosce; una parola dopo -Path, -LiteralPath, -f, -g si misura sempre (`sls -Path \Users\x .`
// passava nuda). Con -Pattern, -e, --regexp, -f o `rg --files` nessun argomento libero è il modello. Le lettere sono sensibili alle
// maiuscole: `grep -F` è un interruttore, `-f` prende un file. Poi la `/` come separatore: `cut -d /`, `sort -t/`, `git log --grep=/fix`.
const GREP_VALORE = { grep: 'efmABCdD', egrep: 'efmABCdD', fgrep: 'efmABCdD', rg: 'efmABCdgtTrEjM' };
const GREP_INTERRUTTORI = new Set(['color', 'colour', 'ignore-case', 'line-number', 'no-line-number', 'count', 'files-with-matches', 'files-without-match',
  'recursive', 'fixed-strings', 'extended-regexp', 'basic-regexp', 'perl-regexp', 'word-regexp', 'line-regexp', 'invert-match', 'no-filename',
  'with-filename', 'only-matching', 'quiet', 'silent', 'hidden', 'no-ignore', 'smart-case', 'case-sensitive', 'json', 'vimgrep', 'heading',
  'no-heading', 'text', 'no-messages', 'column', 'trim', 'stats']);
const SLS_INTERRUTTORI = new Set(['casesensitive', 'simplematch', 'quiet', 'list', 'notmatch', 'allmatches', 'raw', 'noemphasis']);
const SLS_VALORE = new Set(['path', 'literalpath', 'pspath', 'lp', 'include', 'exclude', 'encoding', 'context', 'culture']);
const SEPARATORI = { cut: ['d', 'delimiter', 'output-delimiter'], sort: ['t', 'field-separator'], git: ['grep'] };
function datiDi(p, parole) {
  const dati = new Set(), liberi = [];
  let nominato = false, conosciute = true;
  if (SEPARATORI[p]) {
    for (const [k, x] of parole.entries()) {
      if (x.startsWith('--')) {
        const [nome, ...resto] = x.slice(2).split('=');
        if (nome.length > 1 && SEPARATORI[p].includes(nome)) dati.add(resto.length ? k : k + 1);
      } else if (x.startsWith('-') && SEPARATORI[p].includes(x[1])) dati.add(x.length > 2 ? k : k + 1); // `-d/` o `-d /`
    }
    return dati;
  }
  const grep = GREP_VALORE[p], sls = p === 'select-string' || p === 'sls';
  if (!grep && !sls) return dati;
  for (let k = 1; k < parole.length; k += 1) {
    const x = parole[k];
    if (x === '--' && grep) { liberi.push(...parole.slice(k + 1).map((_, i) => k + 1 + i)); break; }
    if (!x.startsWith('-') || x.length < 2) { liberi.push(k); continue; }
    if (sls) {
      const m = /^-([\w-]+)(:.*)?$/su.exec(x), nome = m?.[1].toLowerCase();
      if (nome === 'pattern') { nominato = true; dati.add(m[2] ? k : k + 1); if (!m[2]) k += 1; } else if (SLS_VALORE.has(nome)) { if (!m[2]) k += 1; } else if (!SLS_INTERRUTTORI.has(nome)) conosciute = false;
      continue;
    }
    if (x.startsWith('--')) {
      const [nome, ...resto] = x.slice(2).split('=');
      if (nome === 'regexp' || nome === 'file') { nominato = true; if (nome === 'regexp') dati.add(resto.length ? k : k + 1); if (!resto.length) k += 1; } else if (nome === 'files' && p === 'rg') nominato = true;
      else if (!resto.length && !GREP_INTERRUTTORI.has(nome)) conosciute = false;
      continue;
    }
    for (let i = 1; i < x.length; i += 1) {
      if (grep.includes(x[i])) {
        if (x[i] === 'e' || x[i] === 'f') nominato = true;
        if (x[i] === 'e') dati.add(i + 1 < x.length ? k : k + 1);
        if (i + 1 === x.length) k += 1;
        break;
      }
      if (!/[A-Za-z0-9]/u.test(x[i])) { conosciute = false; break; }
    }
  }
  if (!nominato && conosciute && liberi.length) dati.add(liberi[0]);
  return dati;
}
const DISPOSITIVI = /^\/dev\/(?:null|stdin|stdout|stderr|fd\/\d+)$/u;
function dallaRadice(e, ps, p) {
  if (process.platform !== 'win32' || !/^[\\/]/u.test(e) || (!ps && e.startsWith('\\')) || DISPOSITIVI.test(e)) return null;
  if (OPZIONI_CMD.has(p) && !(p === 'find' && !ps) && /^\/{1,2}[a-z?][^\\/]*$/iu.test(e)) return null;
  if (p === 'dir' && ps && /^\/[a-z?](?::[a-z-]+|-?[a-z])?$/iu.test(e)) return null; // giro 8: dir di PowerShell è gci, `/s`, `/a:h` e `/o-d` no
  if (/^[\\/]{2}/u.test(e)) return '';
  if (ps) return e;
  const disco = /^\/([a-z])(?:\/(.*))?$/isu.exec(e);
  return disco ? `${disco[1]}:\\${disco[2] ?? ''}` : '';
}
async function leggeFuori(cartella, dove, comando, ps) {
  const pezzi = catena(comando, ps) ?? [], gruppi = /[(){}]/u.test(senzaApici(comando));
  let qui = dove, noto = true, uscito = false;
  const pila = []; // giro 8: le cartelle dei pushd verificati dentro il progetto
  for (const [k, { testo, daTubo, dopoE }] of pezzi.entries()) {
    if (qui !== dove && !daTubo && !dopoE) noto = false;
    const parole = paroleDi(testo, ps), p = (parole[0] ?? '').toLowerCase();
    if (ECO.has(p)) continue;
    const modello = MODELLO_PRIMO.has(p) && !parole.some(x => /^-(?:e|-regexp|f|-file)$/u.test(x)) // il primo argomento è il modello
      ? parole.findIndex((x, i) => i > 0 && !x.startsWith('-') && !/^\d+$/u.test(x)) : -1;
    const dati = datiDi(p, parole);
    if ((p === 'popd' || p === 'pop-location') && parole.length === 1) { // giro 8: torna dove era il pushd (pila vuota: popd fallisce e resta)
      if (pila.length) qui = pila.pop();
      else if (qui !== dove) { noto = false; uscito = true; } // `cd src && popd`: dopo un cd la pila non si ricostruisce
      continue;
    }
    if (CAMBIA.has(p) || p === 'popd' || p === 'pop-location') {
      const arg = parole.slice(1), nuova = CAMBIA.has(p) && noto && !gruppi && !daTubo && !pezzi[k + 1]?.daTubo && arg.length === 1
        && /^[\w.\\/-]+$/u.test(arg[0]) && !arg[0].startsWith('-') ? resolve(qui, arg[0]) : null;
      const posizione = nuova ? await posizioneNelProgetto(cartella, nuova).catch(() => null) : null;
      if (posizione?.verificato === true && posizione.dentro === true) { if (p === 'pushd' || p === 'push-location') pila.push(qui); qui = nuova; continue; }
      noto = false;
      uscito = true; // giro 7: fuori dal progetto o dove non si sa (`cd /`, `cd \Users`, popd)
    }
    for (const [j, w] of parole.entries()) {
      if (j === 0) continue;
      const tieneModello = j === modello || dati.has(j) || (ps && /^-(?:replace|ireplace|creplace|i?c?match|notmatch|split|like|notlike)$/iu.test(parole[j - 1]))
        || (MODELLO_PRIMO.has(p) && /^(?:-e|--regexp)$/u.test(parole[j - 1]));
      const v = w.replace(/^\d*<+/u, '').replace(/^--?[\w-]+[=:]/u, '');
      const elementi = (ps ? v.split(',') : [v]).flatMap(e => [e, ...(/^-[a-z][^~]/iu.test(e) ? [e.slice(2)] : []), // `cut -d~`: dopo l'opzione la tilde non si espande
        ...(/^[^:\\/]+:/u.test(e) && !/^[a-z]:[\\/]/iu.test(e) ? [e.slice(e.indexOf(':') + 1)] : [])]);
      for (const e of elementi) {
        if (e.startsWith('~') || /^[a-z]:(?![\\/])/iu.test(e)) return true; // `~\.ssh`, `C:..\x`: la casa, la cartella corrente del disco
        const radice = tieneModello || /^[a-z][\w+.-]*:\/\//iu.test(v) ? null : dallaRadice(e, ps, p); // un indirizzo `https://` non è un percorso
        if (radice !== null) {
          const posizione = radice ? await posizioneNelProgetto(cartella, resolve(qui, radice)).catch(() => null) : null;
          if (!(posizione?.verificato === true && posizione.dentro === true)) return true;
          continue;
        }
        if (uscito && e && !e.startsWith('-')) return true; // giro 7: dopo un cd fuori ogni argomento si legge fuori
        if (!/(?:^|[\\/])\.\.(?:[\\/]|$)/u.test(e)) continue;
        if (!noto) return true;
        const posizione = await posizioneNelProgetto(cartella, resolve(qui, e)).catch(() => null);
        if (!(posizione?.verificato === true && posizione.dentro === true)) return true;
      }
    }
  }
  return false;
}
function leggi(comando, dove, osserva) {
  try { return scrittureDelComando(comando, { cartella: dove, ...(osserva ? { osserva } : {}) }); } catch { return null; }
}
export async function comandoFuori(cartella, nome, input) {
  if (!eShell(nome) || typeof input?.command !== 'string') return null;
  const candidati = typeof input.cwd === 'string' && input.cwd.trim() ? [input.cwd] : [];
  for (const m of input.command.matchAll(ASSOLUTI)) candidati.push(m[1] ?? m[2] ?? m[3]);
  for (const percorso of candidati.slice(0, 32)) {
    if (!percorso || percorso.includes('\0')) continue;
    let posizione = null;
    try { posizione = await posizioneNelProgetto(cartella, percorso); } catch { /* non verificabile: fuori */ }
    if (posizione?.verificato === true && posizione.dentro === true) continue;
    return { percorso: posizione?.verificato === true && posizione.vero ? posizione.vero : percorso, verificato: posizione?.verificato === true };
  }
  const ps = diPowerShell(nome);
  const classe = classeDellaCatena(input.command, ps); // giro 3
  if (classe === 'eleva') return AVVISO_ELEVA; // giro 4
  if (classe === 'sistema' || (ps && PS_SISTEMA.test(input.command))) return AVVISO_SISTEMA;
  if (classe === 'rete') return AVVISO_RETE;
  if ((ps && PS_OPACO.test(input.command)) || SCRIVE_DOVE_DICE.test(input.command)) return NON_SO_DOVE; // M2, B2
  if (ps && (PS_TIPOGRAFICI.test(input.command) || discoNonFile(input.command))) return NON_SO_DOVE; // giro 2-bis: Env:; giro 4
  const visto = ps ? input.command.replace(/`([\s\S])/gu, (_, c) => c) : input.command; // giro 6: PowerShell toglie i backtick (`.g`it`)
  if (!soloLetture(input.command) && [input.command, ps ? visto : senzaEscapeDiBash(input.command)].some(nominaGit)) return AVVISO_GIT; // giro 4, 5, 6
  if (incerto(input.command, ps)) return classe === 'script' ? AVVISO_SCRIPT : NON_SO_DOVE; // giro 6: regola strutturale
  if (nomeCortoNellaCatena(visto, ps)) return NON_SO_DOVE; // giro 5: GIT~1, PROGRA~1: non si sa cosa apre
  if (await leggeFuori(cartella, cartellaDelComando(cartella, input), visto, ps)) return NON_SO_DOVE; // giro 5, 6
  const { testo, ignota } = conLaTemporanea(input.command, ps);
  const letto = ignota ? null : leggi(testo, cartellaDelComando(cartella, input));
  if (!letto || letto.globali?.length) return NON_SO_DOVE; // B1, M1
  for (const b of (letto.bersagli ?? []).slice(0, 32)) { // giro 4: anche `cd .git` o il nome corto GIT~1
    const posizione = await posizioneNelProgetto(cartella, b.percorso).catch(() => null);
    if (nominaGit(posizione?.vero || b.percorso || '')) return AVVISO_GIT;
  }
  if (letto.illeggibili?.length && !await soloFlussiDentro(cartella, cartellaDelComando(cartella, input), letto.illeggibili, input.command)) return NON_SO_DOVE;
  const operandi = letto.operandi ?? [];
  if (operandi.length > 32) return NON_SO_DOVE;
  for (const o of operandi) {
    if (/\$[\w{(]/u.test(o.scritto ?? '')) return NON_SO_DOVE; // giro 6: `%h%n` non si espande in Bash né in PowerShell
    let posizione = null;
    try { posizione = typeof o.percorso === 'string' ? await posizioneNelProgetto(cartella, o.percorso) : null; } catch { /* non verificabile */ }
    if (posizione?.verificato === true && posizione.dentro === false) return { percorso: posizione.vero || o.percorso, verificato: true };
    // giro 3: `cmake ..` da build/ resta nel progetto; un argomento che sembra uscire e non si misura dentro avvisa ancora (B2)
    if (ARGOMENTO_CHE_ESCE.test(o.scritto ?? '') && !(posizione?.verificato === true && posizione.dentro === true)) return NON_SO_DOVE;
  }
  return classe === 'ignoto' ? NON_SO_DOVE : classe === 'script' ? AVVISO_SCRIPT : null; // giro 3: la regola rovesciata
}
// B3: la cartella dove la shell resta dopo il comando (l'ultimo posto letto, con un comando vuoto in coda), fuori o non misurabile.
export async function restaFuori(cartella, nome, input) {
  if (!eShell(nome) || typeof input?.command !== 'string') return false;
  let ultima = null;
  const letto = leggi(`${input.command}\n${diPowerShell(nome) ? '$null' : ':'}`, cartellaDelComando(cartella, input), o => { ultima = o.cartella; });
  return !letto || (typeof ultima === 'string' ? await confine(cartella, ultima) !== null : false);
}

// Cura 029, riga 308, D1 (giudice v3999). La shell che SCRIVE, CANCELLA o SPOSTA fuori (redirezioni, rm, mv, cp, tee, Remove-Item,
// Move-Item, Set-Content, Out-File...) vale come una scrittura fuori: in «Scrive nel progetto» si rifiuta d'ufficio, prima della carta.
// I bersagli li legge lo stesso lettore della shell di TALOS (`scrittureDelComando`, anche `..` e i `cd` letti), il dentro/fuori lo
// misura lo stesso confine (`posizioneNelProgetto`: percorso vero, giunzioni, nomi corti). La temporanea per nome (`/tmp`, `$TMPDIR`,
// `%TEMP%`, `$env:TEMP`) si legge anche espansa: fuori dal progetto si rifiuta come la temporanea scritta per intero. Un bersaglio che il
// testo non sa dire (variabile ignota, `$(...)`) non si rifiuta qui: va alla carta con l'avviso «non so dove» (`comandoFuori`).
export async function shellScriveFuori(cartella, nome, input) {
  if (!eShell(nome) || typeof input?.command !== 'string') return null;
  const dove = cartellaDelComando(cartella, input);
  const ps = diPowerShell(nome);
  for (const comando of new Set(testiPerIlLettore(input.command, ps).flatMap(c => [c, conLaTemporanea(c, ps).testo]))) {
    for (const b of leggi(comando, dove)?.bersagli ?? []) {
      const fuori = await confine(cartella, b.percorso);
      if (fuori) return fuori;
    }
  }
  return null;
}

// Cura 029, riga 308, R2. Uno strumento che TALOS non conosce (anche ogni MCP, `mcp__*`) con un percorso fuori vale come una scrittura
// fuori: si guardano i campi il cui nome finisce in «path» o «paths» (anche array) e ogni stringa di primo livello che è un percorso assoluto,
// con lo stesso confine. Ingresso non oggetto, percorso non stringa, vuoto o troppi percorsi: fuori. Le letture note e la shell no.
const NOTI = Object.freeze([...Object.keys(SCRITTURE), ...SHELL, 'Read', 'Glob', 'Grep']);
const ASSOLUTO = /^(?:[a-z]:[\\/]|[\\/])/iu;
export async function sconosciutoFuori(cartella, nome, input) {
  if (NOTI.includes(nome)) return null;
  if (!input || typeof input !== 'object' || Array.isArray(input)) return { percorso: '', verificato: false };
  const candidati = [];
  for (const [chiave, valore] of Object.entries(input)) {
    if (/paths?$/i.test(chiave)) candidati.push(...(Array.isArray(valore) && valore.length ? valore : [Array.isArray(valore) ? '' : valore]));
    else if (typeof valore === 'string' && ASSOLUTO.test(valore)) candidati.push(valore);
  }
  if (candidati.length > 32) return { percorso: '', verificato: false };
  for (const percorso of candidati) {
    const fuori = await confine(cartella, percorso);
    if (fuori) return fuori;
  }
  return null;
}

// Tratteniamo solo un eventuale prefisso, senza accumulare il valore durante lo stream.
function filtroDiCanale() {
  let coda = '', oscura = false;
  return (testo, fine = false) => {
    let dati = coda + testo;
    coda = '';
    if (oscura) dati = dati.replace(/^[a-z0-9_-]+/iu, '');
    oscura = !fine && ((!dati && oscura) || /sk-ant-[a-z0-9_-]*$/iu.test(dati));
    if (!fine && !oscura) {
      coda = dati.match(/(?:s|sk|sk-|sk-a|sk-an|sk-ant)$/iu)?.[0] ?? '';
      if (coda) dati = dati.slice(0, -coda.length);
    }
    return sicuro(dati.replace(/sk-ant-[a-z0-9_-]*/giu, '[…]'));
  };
}

function usoPubblico(u) {
  const valido = n => Number.isSafeInteger(n) && n >= 0;
  if (!valido(u?.input_tokens) || !valido(u?.output_tokens)) return null;
  const cache = valido(u.cache_read_input_tokens) ? u.cache_read_input_tokens : null;
  const scritti = valido(u.cache_creation_input_tokens) ? u.cache_creation_input_tokens : 0;
  return { prompt_tokens: u.input_tokens + (cache ?? 0) + scritti, completion_tokens: u.output_tokens, cached_tokens: cache };
}

function limitePubblico(dato) {
  if (!['allowed', 'allowed_warning', 'rejected'].includes(dato?.status)) return null;
  const { status, rateLimitType, utilization, resetsAt, overageStatus, overageResetsAt } = dato;
  return { status,
    ...(['allowed', 'allowed_warning', 'rejected'].includes(overageStatus) ? { overageStatus } : {}),
    ...(Number.isSafeInteger(overageResetsAt) && overageResetsAt > 0 && overageResetsAt < 1e11 ? { overageResetsAt } : {}),
    ...(typeof rateLimitType === 'string' && /^[a-z0-9_]{1,48}$/u.test(rateLimitType) ? { rateLimitType } : {}),
    ...(Number.isFinite(utilization) && utilization >= 0 ? { utilization } : {}),
    ...(Number.isSafeInteger(resetsAt) && resetsAt > 0 && resetsAt < 1e11 ? { resetsAt } : {}) };
}

function flusso({ onEvento, runId, threadId, id, cartella, chiediApprovazioneFn, solaLettura, accesso, puoUscire }) {
  let detto = '', messaggio, ragionamento, limite, consumo, iniziata = false;
  const parziali = new Set(), strumenti = new Map();
  const filtri = { text: filtroDiCanale(), thinking: filtroDiCanale() };
  const stato = (fase, extra = {}) => onEvento({ type: 'CUSTOM', name: evento, value: {
    fase, runId, at: new Date().toISOString(), ...(iniziata ? { threadId, id, cartella } : {}), ...extra,
    ...(accesso ? { accesso } : {}),
    ...(limite ? { limite } : {}),
    ...(fase === 'fine' && consumo ? { uso: consumo } : {}),
  } });
  function chiudi() {
    const resto = messaggio ? filtri.text('', true) : filtri.thinking('', true);
    if (resto && messaggio) {
      detto += resto;
      onEvento(textMessageContent({ messageId: messaggio, delta: resto }));
    }
    if (resto && ragionamento) onEvento(reasoningMessageContent({ messageId: ragionamento, delta: resto }));
    if (ragionamento) onEvento(reasoningMessageEnd({ messageId: ragionamento }));
    if (messaggio) onEvento(textMessageEnd({ messageId: messaggio }));
    ragionamento = messaggio = null;
  }
  function scrivi(tipo, testo) {
    if (typeof testo !== 'string') fallimento('ESTERNO_PROTOCOLLO');
    if (!testo) return;
    const delta = filtri[tipo](testo);
    if (tipo === 'thinking') {
      if (messaggio) chiudi();
      if (!ragionamento) onEvento(reasoningMessageStart({ messageId: ragionamento = randomUUID() }));
      if (delta) onEvento(reasoningMessageContent({ messageId: ragionamento, delta }));
    } else {
      if (ragionamento) chiudi();
      if (!messaggio) onEvento(textMessageStart({ messageId: messaggio = randomUUID() }));
      detto += delta;
      if (delta) onEvento(textMessageContent({ messageId: messaggio, delta }));
    }
  }
  function strumento(blocco, completo) {
    if (!valido(blocco.id) || !valido(blocco.name)) fallimento('ESTERNO_PROTOCOLLO');
    if (!strumenti.has(blocco.id)) {
      chiudi();
      const toolCallId = randomUUID();
      strumenti.set(blocco.id, { toolCallId, nome: blocco.name });
      onEvento(toolCallStart({ toolCallId, toolCallName: sicuro(blocco.name), avviatoA: Date.now() }));
    }
    const s = strumenti.get(blocco.id);
    if (s.nome !== blocco.name) fallimento('ESTERNO_PROTOCOLLO');
    if (completo && !s.argomenti && blocco.input) {
      s.argomenti = true;
      onEvento(toolCallArgs({ toolCallId: s.toolCallId, delta: sicuro(JSON.stringify(blocco.input)) }));
    }
    return s;
  }
  function risultato(b) {
    const s = strumenti.get(b.tool_use_id);
    if (!s || s.finito) return;
    s.finito = true;
    const testo = Array.isArray(b.content) ? b.content.filter(c => c?.type === 'text').map(c => c.text).join('\n') : b.content;
    onEvento(toolCallResult({ toolCallId: s.toolCallId, messageId: randomUUID(),
      content: typeof testo === 'string' ? sicuro(testo) : '', isError: b.is_error === true }));
  }
  let cdFuori = false; // B3: la cartella della shell di claude resta fra le chiamate dello stesso processo
  async function permesso(r) {
    const dettaglio = JSON.stringify(r.input, null, 2);
    // Nessun consenso su dati parziali o oscurati. Non accettare suggerimenti di regole persistenti.
    if (dettaglio.length > 65536 || sicuro(dettaglio) !== dettaglio || /[.]credentials[.]json|CLAUDE_CODE_OAUTH_TOKEN/iu.test(dettaglio)) return false;
    // D1: prima della sola lettura, perché anche lì il rifiuto deve dire il perché, a Claude e alla persona.
    const fuori = await scritturaFuori(cartella, r.tool_name, r.input) ?? await shellScriveFuori(cartella, r.tool_name, r.input)
      ?? await sconosciutoFuori(cartella, r.tool_name, r.input);
    if (fuori && (solaLettura || !puoUscire)) {
      const s = strumento({ id: r.tool_use_id, name: r.tool_name, input: r.input }, true);
      s.finito = true;
      onEvento(toolCallResult({ toolCallId: s.toolCallId, messageId: randomUUID(), content: FUORI_DAL_PROGETTO, isError: true }));
      stato('fuori', { percorso: sicuro(fuori.percorso), toolCallId: s.toolCallId });
      return { rifiuto: FUORI_DAL_PROGETTO };
    }
    if (solaLettura && !['Read', 'Glob', 'Grep'].includes(r.tool_name)) return false;
    const s = strumento({ id: r.tool_use_id, name: r.tool_name, input: r.input }, true);
    // D4: per la shell solo l'avviso sulla carta. B3: dopo un cd fuori in questo giro, ogni comando della shell avvisa.
    const avviso = fuori ?? await comandoFuori(cartella, r.tool_name, r.input) ?? (cdFuori && eShell(r.tool_name) ? NON_SO_DOVE : null);
    if (!cdFuori && await restaFuori(cartella, r.tool_name, r.input)) cdFuori = true;
    return chiediApprovazioneFn({ tipo: 'abbonamento', toolCallId: s.toolCallId, nome: sicuro(r.tool_name),
      dettaglio, soloUnaVolta: true, sempreNonBasta: true,
      ...(avviso ? { fuoriDalProgetto: { percorso: sicuro(avviso.percorso), verificato: avviso.verificato, ...(avviso.motivo ? { motivo: avviso.motivo } : {}) } } : {}) });
  }
  function ricevi(m) {
    if (m.error === 'rate_limit') return 'ESTERNO_LIMITE';
    if (m.error === 'authentication_failed' || (m.type === 'result' && m.is_error && login.test([m.result, ...(m.errors ?? [])].join(' ')))) return 'ESTERNO_LOGIN';
    if (m.type === 'rate_limit_event') {
      limite = limitePubblico(m.rate_limit_info);
      if (limite) stato('limite');
    } else if (m.type === 'system' && m.subtype === 'init') {
      if (m.session_id !== id) return 'ESTERNO_PROTOCOLLO';
      stato('avvio');
    } else if (m.type === 'stream_event') {
      const e = m.event;
      if (!valido(e?.type)) return 'ESTERNO_PROTOCOLLO';
      if (e.type === 'message_start') parziali.clear();
      if (e.type === 'content_block_start' && e.content_block?.type === 'tool_use') strumento(e.content_block, false);
      if (e.type === 'content_block_delta') {
        if (!valido(e.delta?.type)) return 'ESTERNO_PROTOCOLLO';
        const tipo = { text_delta: 'text', thinking_delta: 'thinking' }[e.delta.type];
        if (tipo) { parziali.add(tipo); scrivi(tipo, e.delta[tipo]); }
      }
      if (e.type === 'message_stop') chiudi();
    } else if (m.type === 'assistant' || m.type === 'user') {
      if (!Array.isArray(m.message?.content)) return 'ESTERNO_PROTOCOLLO';
      for (const b of m.message.content) {
        if (m.type === 'user') { if (b.type === 'tool_result') risultato(b); continue; }
        if (b.type === 'tool_use') strumento(b, true);
        // Il riepilogo dell'assistente ripete anche i blocchi già ricevuti in streaming.
        if (['text', 'thinking'].includes(b.type) && !parziali.has(b.type)) scrivi(b.type, b[b.type]);
      }
    } else if (m.type === 'result') {
      if (m.is_error === true || m.subtype !== 'success') return limite?.status === 'rejected' ? 'ESTERNO_LIMITE' : 'ESTERNO_RICHIESTA';
      if (m.is_error !== false || m.session_id !== id) return 'ESTERNO_PROTOCOLLO';
      chiudi();
      if (!detto && m.result) scrivi('text', m.result);
      const uso = usoPubblico(m.usage);
      if (uso) onEvento(eventoPerUsage(uso));
      // D2 (giudice v3999): con l'abbonamento si mostra l'utilizzo, token e giri, mai una cifra in denaro.
      if (uso) consumo = { token: uso.prompt_tokens + uso.completion_tokens,
        ...(Number.isSafeInteger(m.num_turns) && m.num_turns > 0 ? { giri: m.num_turns } : {}) };
      // D2: total_cost_usd è una stima a prezzo API, non una spesa dell'abbonamento: non esce dal ponte, così nessuna somma la vede.
    }
    if (!iniziata && ['assistant', 'result'].includes(m.type)) {
      iniziata = true;
      stato('sessione');
    }
  }
  return { ricevi, permesso, chiudi, stato, testo: () => detto };
}

// Categoria d'accesso indicata dai soli nomi. Con la lista chiusa di ambienteFiglio (Cura 2 riga 308) chiavi API, bearer, cloud e
// profili non arrivano più a claude: l'unico nome d'accesso che passa è CLAUDE_CODE_OAUTH_TOKEN, quindi resta il solo ramo 'oauth'.
// Impostazioni gestite, gateway e helper restano di competenza della CLI.
function accessoDaNomi(nomi) {
  const nome = k => process.platform === 'win32' ? k.toUpperCase() : k;
  return nomi.some(k => nome(k) === 'CLAUDE_CODE_OAUTH_TOKEN') ? 'oauth' : undefined;
}

export function creaAgenteDesktop({ claudeCodeEsterno = false, env = process.env, spawnFn, timeoutMs } = {}) {
  const acceso = claudeCodeEsterno === true;
  const ambiente = acceso ? ambienteFiglio(env) : null;
  const accesso = accessoDaNomi(ambiente ? Object.keys(ambiente) : []);
  return {
    modello,
    accesso: () => accesso,
    stato: () => acceso ? (trovaClaude(ambiente) ? 'installato' : 'assente') : undefined,
    async avvia(input) {
      const { checkpointSessionId: threadId, onEvento, task, testoDellaPersona: testo, segnaleStop: signal, eventi = [] } = input;
      const cartella = input.cartellaCreazioni ?? input.cartella;
      const runId = randomUUID();
      const precedente = eventi.findLast(e => e?.type === 'CUSTOM' && e.name === evento && e.value?.fase === 'sessione'
        && e.value.threadId === threadId && e.value.cartella === cartella)?.value;
      const id = precedente?.id ?? randomUUID();
      // D3: l'ultimo giro di questa conversazione si è chiuso con lo stop della persona. Un giro dopo chiude con un altro esito: una volta sola.
      const ultimoGiro = eventi.findLast(e => e?.type === 'RunFinished' || e?.type === 'RunError');
      const dopoLoStop = Boolean(precedente) && ultimoGiro?.type === 'RunError' && ultimoGiro.code === 'fermato';
      // Pezzo 4: la ripresa senza messaggio (il registro la segna solo per «Riprendi», mai per avvisi, deleghe o code) continua la
      // sessione di claude che c'è già; senza una sessione da riprendere resta il rifiuto di sempre.
      const riprendi = input.ripresaSenzaMessaggio === true && Boolean(precedente) && typeof testo === 'string' && !testo.trim();
      const solaLettura = ['lettura', 'ricerca'].includes(input.livelloAccesso) || input.modalitaOperativa === 'piano';
      const puoUscire = LIVELLI_CHE_ESCONO.includes(livelloLetto(input.livelloAccesso));
      const f = flusso({ onEvento, runId, threadId, id, cartella, chiediApprovazioneFn: input.chiediApprovazioneFn, solaLettura, accesso, puoUscire });
      onEvento(runStarted({ threadId, runId, input: task, contesto: { cartella, modello, permessi: input.permessi,
        modalitaOperativa: input.modalitaOperativa, progetto: task?.progetto ?? null } }));
      try {
        if (!acceso) fallimento('ESTERNO_SPENTO');
        if (!uuid.test(id) || !isAbsolute(cartella) || input.agentRole === 'child' || input.nessunoDavanti || input.mobile
          || input.nonFidata || task?.immagini?.length || typeof testo !== 'string' || (!testo.trim() && !riprendi)) fallimento('ESTERNO_CONTESTO');
        const comando = trovaClaude(ambiente, cartella);
        if (!comando) fallimento('ESTERNO_ASSENTE');
        await eseguiClaude({ comando, ambiente, cwd: cartella, id, ripresa: Boolean(precedente), testo: riprendi ? RICHIESTA_DI_CONTINUARE : dopoLoStop ? NOTA_DOPO_LO_STOP + testo : testo, solaLettura, signal,
          ricevi: f.ricevi, permesso: f.permesso, spawnFn, timeoutMs });
        f.chiudi();
        f.stato('fine');
        const detto = f.testo();
        const messaggiFinali = [...(input.messaggiIniziali ?? [])];
        if (!riprendi && messaggiFinali.at(-1)?.role !== 'user') messaggiFinali.push({ role: 'user', content: testo });
        messaggiFinali.push({ role: 'assistant', content: detto });
        onEvento(runFinished({ threadId, runId, outcome: { type: 'success' }, result: { detto } }));
        return { threadId, runId, ok: true, esito: { comeFinita: 'concluso', detto, messaggiFinali }, erroreInterno: null };
      } catch (e) {
        f.chiudi();
        input.chiudiCarta?.();
        const code = signal?.aborted ? 'fermato' : e?.codice ?? 'ESTERNO_AVVIO';
        const message = code === 'fermato' ? 'Stopped on request.'
          : code === 'ESTERNO_LOGIN' ? 'Open a terminal, run claude and enter /login.' : 'External agent stopped.';
        onEvento(runError({ code, message }));
        return { threadId, runId, ok: false, esito: null, codiceErrore: code, erroreInterno: message };
      }
    },
  };
}
