/*
 * ⛔⛔ 0.2.4, BLOCCO 3 (decisione dell'owner 17/11/2026 13:40, richiesta 154; forma `desktop/in-corso/FORMA-024-B3-SCRIVE-NEL-PROGETTO-
 *   2026-11-18.md`): IN «SCRIVE NEL PROGETTO» CHIEDONO ANCHE I COMANDI CHE SCRIVONO O CANCELLANO FUORI DAL PROGETTO.
 *
 * Questo modulo dice DOVE un comando della shell scrive, a parole: i bersagli che il testo nomina (redirezioni, `rm`, `cp`, `mv`, `tee`,
 * `sed -i`, `tar -x -C`, `curl -o`, `git -C`, i cmdlet di PowerShell, i comandi di cmd…), dopo involucri, variabili note, `cd` e i testi
 * dati a un'altra shell (`bash -c`, `cmd /c`, `powershell -Command`/`-EncodedCommand`, `eval`). Non legge il disco: il dentro/fuori lo
 * misura il cancello (`talosHarness.mjs`, `scritturaDellaShellFuori`) con la stessa `posizioneFn` di `scrivi` (percorso vero, collegamenti
 * e giunzioni, la casa Linux misurata dal servente).
 * Le parole le legge il lettore di `cancellazioni-critiche.mjs` (`__lettoreDeiComandi`), prestato e non copiato: una shell letta in un
 * modo solo.
 *
 * Esito: `{ bersagli: [{ percorso, scritto, cartella, come }], illeggibili: [{ scritto, come }], globali: [{ comando, come }] }`.
 *   - `bersagli`: percorsi assoluti (a parole) dove il comando scrive o cancella; `cartella` vera se il bersaglio è una cartella (allora
 *     «Consenti in questa cartella» ricorda lei, non la madre).
 *   - `illeggibili`: un bersaglio in posizione di scrittura che non si sa dire (variabile ignota, `$(…)`, `cd -`, `xargs rm`, troppo
 *     annidato, errore del lettore): il cancello CHIEDE «non so dove» (come Codex `codex-rs/shell-command/src/bash.rs:30-31` e Claude Code
 *     `CHANGELOG.md:4699`: si fallisce chiusi).
 *   - `globali`: un'installazione fuori per natura (`npm i -g`, `pip install` senza un ambiente del progetto, `cargo install`, `apt
 *     install`…): carta «non so dove», col comando a parole.
 * Eccezioni (forma §3, una per una, giudice v2188): la cartella temporanea per NOME (`$TMPDIR`, `%TEMP%`, `$env:TMP`, `/tmp`,
 *   `$(mktemp)`) se il testo non la riassegna; i dispositivi (`/dev/null`, `NUL`, `$null`, `/dev/stdout`…). Il percorso vero della
 *   temporanea lo confronta il cancello. Le cache degli strumenti (`~/.npm`, `~/.cache/pip`) non sono nel testo: qui non si guardano.
 * Fonti (19/11/2026): Codex `codex-rs/protocol/src/permissions.rs:837-852` (progetto + `/tmp` + `$TMPDIR` scrivibili di serie),
 *   `sandboxing/src/seatbelt_base_policy.sbpl:18-21` (`/dev/null`); Hermes `tools/approval_detection.py:62-68` (per `cp`/`mv` il bersaglio
 *   è l'ultimo argomento, per `>`/`tee` sempre) e `:352-355` (le redirezioni e `tee` verso i posti delicati); Claude Code doc permission-
 *   modes (acceptEdits: `mkdir touch rm rmdir mv cp sed` e `Set-Content Add-Content Clear-Content Remove-Item` solo dentro) e
 *   `CHANGELOG.md:3172` (la destinazione di `tee`), `:4932` (`/dev/null`).
 * ⛔ NON È UN ISOLAMENTO: un programma che scrive da sé (`node script.mjs`, `python -c "open(…)"`, `make`) non si vede. È la rete del
 *   testo, come acceptEdits di Claude Code; il confine vero è la sandbox del sistema (Codex, Cursor). Detto anche nella scheda.
 */
import { statSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { __lettoreDeiComandi as L } from './cancellazioni-critiche.mjs'
import { portaInRete, senzaFornitore } from './file-namespace-contract.mjs' // riga 199 (0.2.5): la rete si riconosce dal testo
import { SCHEMA_CHIAVI_DA_CARTA } from './git-sicuro.mjs' // lavoro 06g: un solo elenco delle chiavi che avviano un programma
const CHIAVI_DA_CARTA = new RegExp(SCHEMA_CHIAVI_DA_CARTA, 'iu')
const WIN = { platform: 'win32' }
const { comandiSemplici, separaHeredoc, senzaInvolucri, cartellaDopo, argomentoDelCd, bersaglioAssoluto, contesto, ricordaAssegnazioni,
  sostituzioniDi, nomeDelComando, decodificaPowerShell, legateNelTesto, SHELL_POSIX, SHELL_POWERSHELL, COMANDI_CHE_SPOSTANO,
  OPZIONE_COMANDO_PS, OPZIONE_CODIFICATA_PS, OPZIONI_PS_CON_VALORE } = L

const TETTO_ANNIDAMENTO = 4
const TETTO_COMANDI = 2000
const GLOB = /[*?[]/u

/** Un testo che PUÒ scrivere: senza nessuno di questi segni un errore del lettore non dà carta (rumore), con uno sì (sicurezza). */
const SEMBRA_SCRIVERE = /[>]|\b(?:rm|rmdir|unlink|shred|mkdir|md|touch|truncate|chmod|chown|chgrp|chattr|mv|move|cp|copy|xcopy|robocopy|install|ln|mklink|rsync|scp|dd|tee|sed|perl|tar|unzip|7z|7za|curl|wget|find|xargs|git|npm|pnpm|yarn|bun|pip\d*(?:\.\d+)?|pipx|uv|cargo|go|gem|dotnet|brew|apt|apt-get|dnf|yum|pacman|apk|zypper|snap|choco|winget|scoop|make|del|erase|rd|ren|rename|set-content|add-content|clear-content|out-file|new-item|remove-item|copy-item|move-item|rename-item|expand-archive|compress-archive|export-csv|export-clixml|start-transcript|tee-object|invoke-webrequest|invoke-restmethod|iwr|irm|start-bitstransfer|sc|ac|clc|ni|ri|cpi|mi|rni|epcsv|eval|iex|invoke-expression|bash|sh|zsh|cmd|powershell|pwsh)\b/iu

/** I dispositivi che non sono file: scriverci non tocca il disco (Codex `seatbelt_base_policy.sbpl:18-21`, gemini-cli `.sb:84-86`). */
const DISPOSITIVO = /^(?:\/dev\/(?:null|stdout|stderr|tty|fd\/\d+)|(?:\\\\\.\\)?nul:?|con:?|\$null)$/iu
/** La cartella temporanea scritta per NOME (forma §3, E1): `$TMPDIR/…`, `${TEMP}`, `%TMP%\…`, `$env:TEMP\…`, `/tmp/…`, `/var/tmp/…`. */
const TEMPORANEA_PER_NOME = /^(?:\$\{?(TMPDIR|TEMP|TMP)\}?|%(TEMP|TMP)%|\$env:(TEMP|TMP|TMPDIR))(?=$|[\\/])/iu
const TEMPORANEA_DI_POSIX = /^\/(?:var\/)?tmp(?=$|\/)/u
/*
 * Giro 2 (revisore B3, S1): la temporanea per nome vale solo se il RESTO non può risalire: nessun pezzo `..` e niente che la shell
 *   espande ancora (`$X`, `%X%`, apici inversi, glob, graffe: `X=..; > $TEMP/$X/…`, `/tmp/.?/…`). Altrimenti il bersaglio si
 *   risolve e si misura come ogni altro (`%TEMP%\..\Roaming\…\Startup\a.bat` chiede), come Hermes che esenta la temporanea solo dopo
 *   `realpath` (`tools/approval_detection.py:1519-1525`). Windows risolve solo i pezzi fatti di `.` o `..` (Microsoft Learn, «File path
 *   formats on Windows», «Evaluate relative components»): `..a`, `a..b` e `...` sono nomi, e restano nella temporanea.
 */
const RESTO_CHE_ESPANDE = /[$%`*?[{]/u
/*
 * Giro 3 (owner 19/11/2026 08:23, giudice v2229): esenti SOLO le espansioni che non possono dare `..`: `$RANDOM`, `${RANDOM}`, `%RANDOM%`
 *   (un numero; non se il testo nomina RANDOM in altro modo o il servente lo ha nell'ambiente: `unset RANDOM` le toglie il senso,
 *   manuale di bash «Bash Variables», e in cmd `set RANDOM=…` vince), `$$` (fuori da `$env:`, dove è l'ultima parola della riga prima)
 *   e un glob `*`/`?` nell'ULTIMO pezzo con almeno un segno che non è un punto (`out-*.log` non prende mai `..`; `.?`, `*` sì).
 */
const RANDOM_ESPANSO = /\$\{RANDOM\}|\$RANDOM(?!\w)|%RANDOM%/giu
/* in PowerShell `$RANDOM` è una variabile qualsiasi: `$RANDOM = '..'`, `$RANDOM += …` la riassegnano */
const randomFermo = (ctx) => (ctx.randomNelTesto ??= (ctx.testo.match(/RANDOM/giu) ?? []).length === (ctx.testo.match(RANDOM_ESPANSO) ?? []).length
  && !/\$\{?RANDOM\}?\s*(?:[-+*/%]|\?\?)?=(?!=)/iu.test(ctx.testo) && !Object.keys(ctx.ambiente ?? {}).some((k) => k.toUpperCase() === 'RANDOM'))
function restoFermo(resto, ctx, conDollari = true) {
  let r = randomFermo(ctx) ? resto.replace(RANDOM_ESPANSO, 'N') : resto
  if (conDollari) r = r.replace(/\$\$/gu, 'N')
  const pezzi = r.split(/[\\/]/u)
  const ultimo = pezzi.pop()
  if (pezzi.includes('..') || ultimo === '..' || RESTO_CHE_ESPANDE.test(pezzi.join('/')) || /[$%`[{]/u.test(ultimo)) return false
  return !/[*?]/u.test(ultimo) || /[^.*?]/u.test(ultimo)
}
const MKTEMP = /^\$\(\s*mktemp\b([^)]*)\)$/u

/*
 * Giro 3, le graffe di bash (revisore B3: `cp k $TEMP/{..,..}/x`, `"$TEMP"/{.,..}/{.,..}/Roaming/x/` uscivano senza carta, già nella
 *   0.2.3): oltre al testo com'è si leggono i testi con le graffe aperte, la più interna per prima (manuale di bash «Brace Expansion»:
 *   una virgola fuori dalle virgolette, mai `${…}`). Sul testo e non sulle parole: su Windows il lettore spezza le graffe come blocchi di
 *   PowerShell. Più di TETTO_GRAFFE testi: `null` (chiede «non so dove»). Le parti con spazi o virgolette non si aprono (`'{"a":1,"b":2}'`).
 */
const TETTO_GRAFFE = 32
const GRAFFA = /(?<!\$)\{([^{}\s'"]*,[^{}\s'"]*)\}/u
function testiConLeGraffeAperte(testo) {
  if (!GRAFFA.test(testo)) return []
  let testi = [testo]
  for (let giri = 0; testi.some((t) => GRAFFA.test(t)); giri += 1) {
    testi = [...new Set(testi.flatMap((t) => { const m = GRAFFA.exec(t); return m ? m[1].split(',').map((x) => t.slice(0, m.index) + x + t.slice(m.index + m[0].length)) : [t] }))]
    if (testi.length > TETTO_GRAFFE || giri > TETTO_GRAFFE) return null
  }
  return testi
}

/*
 * Giro 3, il collegamento creato e usato nello stesso comando (revisore B3: `ln -s .. $TEMP/su && echo x > $TEMP/su/x`, `mklink /J g
 *   ..\fuori && echo x > g\a`, già nella 0.2.3): il disco non lo ha ancora, quindi il cancello non lo vede. Si ricorda il nome e dove porta;
 *   ogni bersaglio DOPO, sotto quel nome, si misura anche lì (in più, mai al posto: se il nome era già una cartella vera, vale lei).
 *   Dove porta: `ln -s` e `mklink`/`mklink /D` dalla cartella del collegamento, `ln` senza `-s`, `ln -sr`, `mklink /J` e `/H` dalla
 *   cartella del comando; `New-Item` in tutte e due. Come Hermes, che misura il bersaglio dopo `realpath` (`tools/approval_detection.py:1519-1525`).
 */
function ricordaCollegamento(nome, verso, ctx, qui, daDove) {
  const n = bersaglioAssoluto(nome, ctx, qui)
  if (!n || verso === undefined) return
  const versi = verso === null ? [null] : daDove.map((d) => bersaglioAssoluto(verso, ctx, d === 'madre' ? ctx.p.dirname(n) : qui))
  for (const v of versi) (ctx.collegamenti ??= []).push({ nome: n, verso: v ?? null })
  ctx.versione += 1
}
function viaICollegamenti(s, opzioni, ctx, qui, esito) {
  if ((ctx.viaCollegamento ?? 0) >= TETTO_ANNIDAMENTO) return
  const a = bersaglioAssoluto(s, ctx, qui)
  if (!a) return
  const confronta = (x) => (ctx.windows ? x.toLowerCase() : x)
  for (const { nome, verso } of [...ctx.collegamenti]) {
    const sotto = confronta(a) === confronta(nome) ? '' : confronta(a).startsWith(confronta(nome).replace(/[\\/]?$/u, ctx.windows ? '\\' : '/')) ? a.slice(nome.length) : null
    if (sotto === null) continue
    if (verso === null) { esito.illeggibili.push({ scritto: s, come: 'collegamento' }); continue }
    ctx.viaCollegamento = (ctx.viaCollegamento ?? 0) + 1
    aggiungi(ctx.p.join(verso, sotto), opzioni, ctx, qui, esito)
    ctx.viaCollegamento -= 1
  }
}

/* ── i comandi che scrivono ─────────────────────────────────────────────────────────────────────────────────────────────── */

/*
 * Su Windows `/x/…` e `/mnt/x/…` hanno due letture (vedi `discoLocale` in `cancellazioni-critiche.mjs`): per un programma POSIX (il
 * `rm` di Git, che il servente trova sul PATH: i comandi partono in cmd, `shellDeiComandi`) è il disco `x:`; per un cmdlet di PowerShell
 * e per i comandi di cmd è la cartella `\x\…` del disco corrente. Ogni comando si legge con la regola del suo programma; un `cd` con la
 * regola di PowerShell/cmd se il testo ne usa uno.
 */
const DEL_SISTEMA_WINDOWS = new Set(['set-content', 'sc', 'add-content', 'ac', 'clear-content', 'clc', 'out-file', 'new-item', 'ni', 'remove-item', 'ri',
  'copy-item', 'cpi', 'move-item', 'mi', 'rename-item', 'rni', 'expand-archive', 'compress-archive', 'export-csv', 'epcsv', 'export-clixml', 'start-transcript',
  'tee-object', 'invoke-webrequest', 'iwr', 'invoke-restmethod', 'irm', 'start-bitstransfer', 'set-location', 'sl', 'push-location', 'pop-location',
  'del', 'erase', 'rd', 'md', 'ren', 'rename', 'copy', 'xcopy', 'robocopy', 'move', 'mklink'])
/** Gli argomenti alla PowerShell (`-Path`, `-Recurse`…): `rm`, `cp`, `mv`, `mkdir` scritti così sono gli alias dei cmdlet. */
const STILE_PS = /^-(?:path|literalpath|lp|destination|filepath|force|recurse|itemtype|value|outfile|pspath)\b/iu
const CANCELLA_TUTTI = new Set(['rm', 'rmdir', 'unlink', 'shred', 'srm'])
const DI_CMD = new Set(['del', 'erase', 'rd', 'md', 'ren', 'rename', 'copy', 'xcopy', 'robocopy', 'move', 'mklink'])
/* Cura $TEMP di PowerShell: un comando è di PowerShell se è un suo cmdlet o alias (quelli di DEL_SISTEMA_WINDOWS che non sono di cmd), un
   Verbo-Nome con uno dei verbi di PowerShell più usati per scrivere, o se sta nel testo dato a powershell/pwsh/iex. Le variabili
   d'ambiente lì si scrivono `$Env:<nome>` (Microsoft Learn «about_Environment_Variables», letto il 19/11/2026). */
const DI_POWERSHELL = new Set([...DEL_SISTEMA_WINDOWS].filter((n) => !DI_CMD.has(n)))
const VERBO_NOME_PS = /^(?:add|clear|copy|export|import|invoke|move|new|out|remove|rename|set|start|tee|write|expand|compress|get|push|pop|select|format|convertto|send|save)-[a-z]+$/u
/** Le opzioni che prendono un valore (che NON è il bersaglio), per comando POSIX. */
const VALORI = {
  mkdir: ['-m', '--mode', '--context'], touch: ['-r', '--reference', '-d', '--date', '-t'], truncate: ['-s', '--size', '-r', '--reference'],
  cp: ['-S', '--suffix'], mv: ['-S', '--suffix'], ln: ['-S', '--suffix'], install: ['-m', '--mode', '-o', '--owner', '-g', '--group', '-S', '--suffix'],
  rsync: ['-e', '--rsh', '-f', '--filter', '--exclude', '--include', '--exclude-from', '--include-from', '--files-from', '--chmod', '--chown', '-B', '--block-size', '--port', '--timeout', '--rsync-path', '--password-file', '--bwlimit', '--max-size', '--min-size'],
  scp: ['-P', '-i', '-F', '-o', '-l', '-S', '-c', '-J'], chmod: ['--reference'], chown: ['--reference', '--from'], chgrp: ['--reference'],
  tee: [], sed: ['-l', '--line-length'], tar: ['-T', '--files-from', '-X', '--exclude-from', '-b', '--blocking-factor', '-H', '--format', '-I', '--use-compress-program', '--exclude', '--owner', '--group', '--mode', '--mtime', '--transform', '--strip-components'],
}
/** Le opzioni corte di curl che prendono un valore (`-sSLo f`: la `o` è l'ultima del gruppo e prende la parola dopo). */
const CURL_CORTE_CON_VALORE = new Set([...'oDcHdXuAebFTxwmKErYyzCUPQt'])
/** I sotto-comandi di git che non scrivono niente: con `-C fuori` non chiedono. */
const GIT_CHE_LEGGE = new Set(['status', 'log', 'diff', 'show', 'rev-parse', 'ls-files', 'ls-tree', 'ls-remote', 'blame', 'grep', 'describe', 'shortlog', 'cat-file', 'help', 'version', 'whatchanged', 'rev-list', 'name-rev', 'for-each-ref', 'show-ref', 'check-ignore', 'count-objects', 'var'])
const INSTALLA = new Set(['install', 'i', 'add', 'uninstall', 'un', 'remove', 'rm', 'r', 'link', 'ln', 'update', 'up', 'upgrade', 'unlink'])
/** Gestori di pacchetti del sistema: ogni installazione o rimozione scrive fuori per natura. */
const DEL_SISTEMA = new Map([
  ['brew', ['install', 'uninstall', 'remove', 'rm', 'upgrade', 'reinstall', 'link', 'unlink', 'tap', 'untap']],
  ['apt', ['install', 'remove', 'purge', 'upgrade', 'full-upgrade', 'dist-upgrade', 'autoremove']], ['apt-get', ['install', 'remove', 'purge', 'upgrade', 'dist-upgrade', 'autoremove']],
  ['dnf', ['install', 'remove', 'erase', 'upgrade', 'update', 'reinstall']], ['yum', ['install', 'remove', 'erase', 'upgrade', 'update', 'reinstall']],
  ['zypper', ['install', 'in', 'remove', 'rm', 'update', 'up']], ['apk', ['add', 'del', 'upgrade']], ['snap', ['install', 'remove', 'refresh']],
  ['choco', ['install', 'uninstall', 'upgrade']], ['winget', ['install', 'uninstall', 'upgrade']], ['scoop', ['install', 'uninstall', 'update']],
  ['pipx', ['install', 'uninstall', 'upgrade', 'inject', 'reinstall']], ['gem', ['install', 'uninstall', 'update']],
  ['go', ['install']], ['cargo', ['install', 'uninstall']],
])

/* ── le parole ──────────────────────────────────────────────────────────────────────────────────────────────────────────── */

/**
 * Le duplicazioni di canale non aprono file (`2>&1`, `>&2`, `1>&-`): via. `&>`/`&>>` (bash) e `*>` (PowerShell) mandano tutto a un file:
 * diventano `>`/`>>`. `|&` è una pipe. Fatto sul testo intero: fra virgolette si perde al più una carta in meno su un testo che non è un
 * comando, mai un bersaglio (il pezzo dopo `>` resta).
 */
/* giro 5: la cifra davanti a `>&`/`<&` è il canale solo se la parola comincia con lei, come in bash (`uniq -f1>&2 a b` tiene `-f1`) */
function senzaDuplicazioni(testo) {
  return testo.replace(/(?:(?<![^\s;&|()])\d+)?>&(?:\d+|-)(?![\w./\\~$])/gu, ' ').replace(/(?:(?<![^\s;&|()])\d+)?<&(?:\d+|-)/gu, ' ').replace(/&>>/gu, ' >> ').replace(/&>/gu, ' > ')
    .replace(/\*>>/gu, ' >> ').replace(/\*>/gu, ' > ').replace(/\|&/gu, '|').replace(/>&(?=[^\s\d-])/gu, '> ')
    .replace(/>&\s+(?=[^\s\d-]|\d+[^\s\d]|-\S)/gu, '> ') // chiusura: `>& FUORI` (bash 3.6.4) è un file, come `>&FUORI`
}

const REDIREZIONE_SOLA = /^\d*(?:>>|>\||>|<>)$/u
const REDIREZIONE_ATTACCATA = /^\d*(?:>>|>\||>|<>)(.+)$/su
/**
 * Le redirezioni di un comando: le parole tolte e i bersagli. `> f`, `>>f`, `2>f`, `>|f`, `<>f`; una `>` dentro una parola senza spazi
 * (`echo hi>out.txt`) è una redirezione. Una parola con spazi era fra virgolette: è testo, non si guarda (un messaggio «a -> b»).
 * ⛔⛔ 0.2.6 giro 4 (giudice v3143 punto 1): anche la `>` che il lettore ha visto FUORI dagli apici (`w.redirezione`) in una parola che
 *   comincia con `-` o `<` o che ha uno spazio fra virgolette (`git log -n1>gl.txt`, `type <a.txt>ty.txt`, `echo "a b">eb.txt`): cmd,
 *   PowerShell e bash la eseguono come redirezione, e prima nessuno dei due lettori la vedeva (Sola lettura col «sempre» scriveva).
 */
/* giro 4: dopo `>` la shell apre ogni file fino all'altra `>` (`>a.txt>C:\fuori\x` li apre tutti e due) e il nome finisce a `<`
   (`>C:\fuori\x<\..\..\progetto\a` scrive in C:\fuori\x): ogni pezzo è un bersaglio, intero e fino a `<`, mai uno in meno. Un pezzo
   vuoto in fondo (`>a>`, `>`) vuol dire che il bersaglio è la parola dopo, letta allo stesso modo: torna quante parole ha preso. */
function bersagliDopo(resto, comando, j, bersagli) {
  for (let presi = 0, r = resto; ; r = comando[j + presi].testo, presi += 1) {
    const pezzi = r.split(/>+\|?/u)
    for (const p of pezzi) for (const b of p.includes('<') ? [p, p.slice(0, p.indexOf('<'))] : [p]) if (b) bersagli.push(b)
    if (pezzi.at(-1) !== '' || !comando[j + presi]) return presi
  }
}
function staccaRedirezioni(comando) {
  const parole = []
  const bersagli = []
  for (let i = 0; i < comando.length; i += 1) {
    const w = comando[i]
    const t = w.testo
    if (w.gruppo !== undefined || w.sostituzione && w.redirezione === undefined) { parole.push(w); continue } // giro 5: `$(a)>x$(b)` scrive x
    if (REDIREZIONE_SOLA.test(t)) { i += bersagliDopo('', comando, i + 1, bersagli); continue }
    const attaccata = REDIREZIONE_ATTACCATA.exec(t)
    if (attaccata) { i += bersagliDopo(attaccata[1], comando, i + 1, bersagli); continue }
    const vecchia = !/\s/u.test(t) && /[^<>]>/u.test(t) && !/^<|^-/u.test(t)
    const k = vecchia ? t.search(/>/u) : t[w.redirezione] === '>' ? w.redirezione : -1
    if (k !== -1) {
      /* la cifra in coda resta nella parola fuori dalla forma di prima: `uniq -f1>nul a b` tiene `-f1` (`-f` si prenderebbe `a`) */
      parole.push({ ...w, testo: vecchia ? t.slice(0, k).replace(/\d+$/u, '') : t.slice(0, k) })
      i += bersagliDopo(t.slice(k).replace(/^>>?\|?/u, ''), comando, i + 1, bersagli)
      continue
    }
    parole.push(w)
  }
  return { parole: parole.filter((w) => w.testo !== ''), bersagli }
}

/** Gli operandi POSIX: le parole senza trattino, saltando il valore delle opzioni che lo prendono; dopo `--` tutto è operando. */
function operandiPosix(argomenti, conValore = []) {
  const valori = new Set(conValore)
  const fuori = []
  let opzioni = true
  for (let i = 0; i < argomenti.length; i += 1) {
    const a = argomenti[i]
    if (opzioni && a === '--') { opzioni = false; continue }
    if (opzioni && a.startsWith('-') && a.length > 1) {
      const nome = a.startsWith('--') ? a.split('=')[0] : a
      if (valori.has(nome) && !a.includes('=') && (a.startsWith('--') || a.length === 2)) i += 1
      continue
    }
    fuori.push(a)
  }
  return fuori
}
/** Il valore di un'opzione (`-t X`, `-tX`, `--target-directory=X`, `--target-directory X`), o `undefined`. */
function valoreDi(argomenti, corte, lunghe) {
  for (let i = 0; i < argomenti.length; i += 1) {
    const a = argomenti[i]
    if (a === '--') break
    for (const l of lunghe) { if (a === l) return argomenti[i + 1] ?? null; if (a.startsWith(`${l}=`)) return a.slice(l.length + 1) }
    for (const c of corte) { if (a === c) return argomenti[i + 1] ?? null; if (a.startsWith(c) && !a.startsWith('--') && a.length > c.length) return a.slice(c.length) }
  }
  return undefined
}
const haOpzione = (argomenti, re) => argomenti.some((a) => re.test(a))

/**
 * I parametri di un cmdlet: `-Nome valore`, `-Nome:valore`; i nomi si abbreviano (PowerShell accetta ogni prefisso univoco): `nomi` dà i
 * nomi interi, e vale ogni prefisso di almeno due lettere. Le parole senza trattino che non sono il valore di un parametro noto sono
 * posizionali. Un parametro ignoto davanti a una parola: la parola conta anche come posizionale (una carta in più, mai in meno).
 */
const PS_PERCORSO = ['path', 'literalpath', 'pspath', 'filepath', 'destination', 'destinationpath', 'outfile', 'lp']
const PS_VALORE_NON_PERCORSO = ['value', 'itemtype', 'type', 'encoding', 'filter', 'include', 'exclude', 'erroraction', 'credential', 'stream', 'delimiter', 'inputobject', 'uri', 'method', 'body', 'headers', 'contenttype', 'useragent', 'compressionlevel', 'newname', 'name', 'source', 'width']
function parametriPs(argomenti) {
  const nominati = new Map()
  const posizionali = []
  const prende = (nome, elenco) => elenco.find((n) => n === nome || (nome.length >= 2 && n.startsWith(nome)))
  for (let i = 0; i < argomenti.length; i += 1) {
    const a = argomenti[i]
    const m = /^-([A-Za-z]+)(?::(.*))?$/su.exec(a)
    if (!m) { posizionali.push(a); continue }
    const nome = m[1].toLowerCase()
    const intero = prende(nome, PS_PERCORSO) ?? prende(nome, PS_VALORE_NON_PERCORSO)
    const valore = m[2] !== undefined ? m[2] : (argomenti[i + 1] !== undefined && !/^-[A-Za-z]/u.test(argomenti[i + 1]) ? argomenti[i + 1] : undefined)
    if (intero) {
      if (m[2] === undefined && valore !== undefined) i += 1
      if (valore !== undefined) nominati.set(intero, [...(nominati.get(intero) ?? []), valore])
    }
  }
  return { nominati, posizionali, percorsi: (nomi) => nomi.flatMap((n) => nominati.get(n) ?? []) }
}

/* ── la lettura ─────────────────────────────────────────────────────────────────────────────────────────────────────────── */

/**
 * Dove scrive un comando della shell, a parole. Mai un'eccezione: un errore è un bersaglio illeggibile, se il testo può scrivere.
 * Riga 8 (PC 0.2.7), giro 2 (giudice v3313): `osserva`, facoltativo, riceve OGNI comando semplice con la cartella dove gira (dopo `cd`,
 * `pushd`, `Set-Location`; `null` se non si sa) e le sue parole, più `risolvi` che dà il percorso assoluto di una parola da lì. Lo usa la
 * vista degli allegati (`vista-allegati-shell.mjs`) per misurare sul disco ogni posto che il comando raggiunge. Senza `osserva` niente cambia.
 */
export function scrittureDelComando(comando, { cartella, home = homedir(), piattaforma = process.platform, ambiente = process.env, osserva = null, letture = false } = {}) {
  const esito = { bersagli: [], illeggibili: [], globali: [], chiaviDiGit: [], operandi: [] }
  const testo = String(comando ?? '')
  if (testo.trim() === '' || typeof cartella !== 'string' || cartella === '') return esito
  try {
    const ctx = contesto({ cartella, home: typeof home === 'string' ? home : '', piattaforma, ambiente, progettiCritici: [] })
    ctx.osserva = typeof osserva === 'function' ? osserva : null
    ctx.letture = letture === true // decisione owner 17/12 16:41: in «Scrive nel progetto» anche gli operandi di una lettura si misurano
    ctx.conto = { letture: 0, lavoro: 0, espansi: 0, glob: 0 }
    ctx.perDisco = new Map()
    ctx.legate = legateNelTesto(testo)
    ctx.bash = !ctx.windows
    ctx.cdCambiaDisco = true
    ctx.comandiLetti = 0
    ctx.visti = new Set()
    ctx.versione = 0 // cresce a ogni comando che può dare un valore a una variabile: un bersaglio uguale dopo può valere un altro posto
    ctx.temporanea = temporaneaDi(ambiente, ctx)
    ctx.testo = testo
    leggiTesto(testo, ctx, cartella, 0, esito)
    const aperti = testiConLeGraffeAperte(testo)
    if (aperti === null) { if (SEMBRA_SCRIVERE.test(testo)) esito.illeggibili.push({ scritto: testo.slice(0, 120), come: 'troppo-complesso' })
      else if (!soloLetture(testo, { piattaforma })) esito.operandi.push({ scritto: testo.slice(0, 120), come: 'troppo-complesso' }) } // chiusura: operandi mai aperti
    else for (const t of aperti) {
      Object.assign(ctx, { locali: undefined, forIgnoti: undefined, collegamenti: undefined, perDisco: new Map(), versione: ctx.versione + 1 })
      leggiTesto(t, ctx, cartella, 0, esito)
    }
  } catch {
    if (SEMBRA_SCRIVERE.test(testo)) esito.illeggibili.push({ scritto: testo.slice(0, 120), come: 'troppo-complesso' })
  }
  return esito
}

function temporaneaDi(ambiente, ctx) {
  const da = (n) => { const v = Object.entries(ambiente ?? {}).find(([k]) => (ctx.windows ? k.toUpperCase() : k) === n)?.[1]; return typeof v === 'string' && v !== '' ? v : null }
  return da('TMPDIR') ?? da('TEMP') ?? da('TMP') ?? (ctx.windows ? tmpdir() : '/tmp')
}

/*
 * 0.2.4, giro dopo i revisori (giudice v2311): il testo si legge ANCHE con gli apici del guscio che lo esegue, come le cancellazioni
 * (`cancellazioni-critiche.mjs`, `conGliApiciDelGuscio`): `x=$'\''; echo hi > ~/.bashrc` (bash), `echo it's & echo hi > Q:\fuori\x.txt`
 * (cmd) davano 0 bersagli. La lettura di sempre resta e viene prima; un'altra si fa solo se le parole cambiano: mai un bersaglio in meno.
 * Ritocco v3195: anche `\"` e `\'` portano la lettura POSIX (`mytool d/f:\"z` scrive il flusso `"z`; la lettura di sempre dava `d/f:\z`).
 */
const PROVA_DEL_GUSCIO = { posix: /\$['"]|\\["']/u, cmd: /['^]/u, powershell: /''|`/u }
function leggiTesto(testo, ctx, dove, profondita, esito) {
  leggiTestoCon(testo, ctx, dove, profondita, esito, null)
  if (profondita > TETTO_ANNIDAMENTO) return
  const daLeggere = senzaDuplicazioni(separaHeredoc(testo).testo)
  const gusci = (!ctx.windows ? ['posix'] : ctx.dentroPowerShell ? ['powershell'] : ['cmd', 'posix']).filter((g) => PROVA_DEL_GUSCIO[g].test(daLeggere))
  const firma = (apici) => JSON.stringify(comandiSemplici(daLeggere, apici).map((c) => ({ ...c })))
  const diSempre = gusci.length ? firma(!ctx.windows) : ''
  for (const g of gusci) if (firma(g) !== diSempre) leggiTestoCon(testo, ctx, dove, profondita, esito, g)
}
function leggiTestoCon(testo, ctx, dove, profondita, esito, apici) {
  if (profondita > TETTO_ANNIDAMENTO) { if (SEMBRA_SCRIVERE.test(testo)) esito.illeggibili.push({ scritto: testo.slice(0, 120), come: 'troppo-annidato' }); return }
  const { testo: senzaCorpi, corpi } = separaHeredoc(testo)
  if (apici === null) for (const corpo of corpi) leggiTesto(corpo, ctx, dove, profondita + 1, esito)
  let cartella = dove
  const pila = []
  const daParte = []
  let daRiprendere = 0
  let precedente = null
  const comandi = conIlPuntoEVirgolaDiCmd(comandiSemplici(senzaDuplicazioni(senzaCorpi), apici ?? !ctx.windows), ctx)
  const conIlSistema = ctx.windows && comandi.some((c) => DEL_SISTEMA_WINDOWS.has(nomeDelComando(c[0]?.testo ?? '')))
  /* Riga 8, giro 3: in cmd `&` separa due comandi che girano UNO DOPO L ALTRO e le parentesi non aprono una sottoshell: un `cd` vale per
     tutto ciò che segue (misurato il 07/12/2026: `cd .. & cd` stampa la madre). La regola di bash resta per bash e PowerShell. */
  const comeCmd = ctx.windows && !((ctx.dentroPowerShell ?? 0) > 0) && apici !== 'posix'
  for (const [indice, comando] of comandi.entries()) {
    ctx.comeIlSistema = false
    if ((ctx.comandiLetti += 1) > TETTO_COMANDI) { esito.illeggibili.push({ scritto: testo.slice(0, 120), come: 'troppo-complesso' }); return }
    /* la regola di bash: la cartella messa da parte prima di una sottoshell o di una lista in sottofondo torna dopo di lei */
    if (!comeCmd) {
      for (; daRiprendere > 0 && daParte.length; daRiprendere -= 1) cartella = daParte.pop()
      for (let k = 0; k < (comando.salvaPrima ?? 0); k += 1) daParte.push(cartella)
      daRiprendere = comando.ripristinaDopo ?? 0
    }
    if (ctx.windows) dividiCdAttaccato(comando) // riga 8, giro 3 (giudice v3315 c): `cd..`, `chdir..`, `pushd..`, `cd\`, `cd=..` sono un cd
    /* giro 4 della cura (rilettura avversaria, punto 2): PowerShell prende — – ― ‒ in testa per il trattino di un parametro
       (`Remove-Item —LiteralPath:C:\x`): la parola si legge col trattino vero, la lunghezza non cambia */
    if (ctx.windows || (ctx.dentroPowerShell ?? 0) > 0) for (const w of comando) if (TRATTINO_DI_POWERSHELL.test(w.testo)) w.testo = w.testo.replace(TRATTINO_DI_POWERSHELL, '-')
    for (const w of comando) for (const dentro of sostituzioniDi(w.testo)) leggiTesto(dentro, ctx, cartella, profondita + 1, esito)
    for (const w of comando) if (w.gruppo !== undefined) leggiTesto(w.gruppo, ctx, cartella, profondita + 1, esito)
    if (comando.some((w) => w.testo.includes('=')) || /^(?:for|do|read|set|export)$/iu.test(comando[0]?.testo ?? '')) ctx.versione += 1
    ricordaAssegnazioni(comando, ctx, cartella)
    ricordaMktemp(comando, ctx)
    ctx.diPowerShell = (ctx.dentroPowerShell ?? 0) > 0 || DI_POWERSHELL.has(nomeDelComando(comando[0]?.testo ?? '')) || VERBO_NOME_PS.test(nomeDelComando(comando[0]?.testo ?? ''))
    /* giro 4: gli elenchi con la virgola solo nei comandi di PowerShell e di cmd; per cat, cp, grep di POSIX la virgola è un carattere del nome */
    ctx.elenchi = ctx.diPowerShell || (ctx.windows && (ELENCHI_DI_WINDOWS.has(nomeDelComando(comando[0]?.testo ?? '')) || /^[a-z]+-[a-z]+$/u.test(nomeDelComando(comando[0]?.testo ?? '')) || comando.some((w) => STILE_PS.test(w.testo))))
    const { parole: senzaRedirezioni, bersagli: redirezioni } = staccaRedirezioni(comando)
    for (const r of redirezioni) aggiungi(r, { come: 'redirezione' }, ctx, cartella, esito)
    const tolti = senzaInvolucri(senzaRedirezioni, ctx, cartella)
    if (tolti.testo !== undefined) { leggiTesto(tolti.testo, ctx, tolti.cartella, profondita + 1, esito); precedente = null; continue }
    const parole = argomentiComeCmd(tolti.parole, ctx) // giro 6: `copy a,b`, `del a=b` sono due argomenti per cmd
    const qui = tolti.cartella
    const sopra = precedente
    precedente = parole
    if (parole.length === 0) continue
    if (ctx.osserva) ctx.osserva({ cartella: qui, parole, risolvi: (s) => bersaglioAssoluto(s, ctx, qui) }) // riga 8: ogni comando, da dove gira
    const nome = nomeDelComando(parole[0].testo)
    const argomenti = parole.slice(1).map((w) => w.testo)
    if (COMANDI_CHE_SPOSTANO.has(nome) || nome === 'popd' || nome === 'pop-location') {
      if (ctx.bash && (comando.primaDiPipe || comando.dopoPipe)) continue // in bash un `cd` in una pipe gira in una sottoshell
      if (nome === 'popd' || nome === 'pop-location') { cartella = pila.length ? pila.pop() : null; continue }
      if (nome === 'pushd' || nome === 'push-location') pila.push(cartella)
      ctx.comeIlSistema = conIlSistema
      const verso = argomentoDelCd(parole, ctx)
      const prima = cartella
      cartella = CALCOLATO.test(String(verso ?? '')) ? null : cartellaDopo(verso, ctx, cartella) // giro 7: `cd "${PWD%/*}"`, `cd (Split-Path $PWD)`
      /* giro 3 della cura (revisione ROSSO, punto 5): `cd`, `Set-Location`, `sl`, `chdir` senza cartella (o con sole opzioni) portano nella
         casa in bash e in PowerShell 7, e restano qui in cmd: dove gira il comando dopo non si sa, e una lettura chiede (non verificata) */
      if (ctx.letture === true && (verso === null || verso === undefined)) cartella = null
      /* giro unico (C-R1, A-R2): come 4.1 per il bersaglio, una cartella `\\<altro>\C$\…` (o lunga) dopo `cd` è sulla rete, non `C:` */
      const cdInRete = ctx.windows && cartella && !portaInRete(cartella, WIN) && /^(?:[\\/]{2}|[$%])/u.test(senzaFornitore(String(verso ?? ''))) ? portaInRete(L.espanso(verso, ctx, prima) ?? '', WIN) : null
      if (cdInRete) cartella = cdInRete.breve
      ctx.comeIlSistema = false
      if (ctx.osserva) { const dove = cartella; ctx.osserva({ cartella: dove, parole, risolvi: (s) => bersaglioAssoluto(s, ctx, prima) }) } // riga 8: dove porta il cd
      continue
    }
    if ((/^(?:source|\.)$/u.test(parole[0].testo) && !/^\(/u.test(parole[1]?.testo ?? '')) || /[\\/]activate(?:\.bat|\.ps1|\.fish|\.csh)?$/iu.test(parole[0].testo)) {
      ricordaAmbientePython(parole, ctx, qui)
      continue
    }
    ctx.comeIlSistema = ctx.windows && (DEL_SISTEMA_WINDOWS.has(nome) || argomenti.some((a) => STILE_PS.test(a)))
    leggiComando(nome, parole, argomenti, { ctx, qui, profondita, esito, comando, sopra })
    ctx.tuboVersoInterprete = nelTuboVersoUnInterprete(comandi, indice)
    try { operandiDelComando(nome, parole, ctx, qui, testo, esito, apici === 'cmd', comando) } finally { ctx.tuboVersoInterprete = false }
    ctx.comeIlSistema = false
  }
}

/*
 * Riga 8 (PC 0.2.7), giro 3 (giudice v3315, punto c; revisore di sicurezza del giro 2, punto 1): cmd chiude il nome di `cd`, `chdir` e `pushd`
 * al primo `.`, `\`, `/`, `,`, `;`, `=` (misurato il 07/12/2026 su cmd.exe: `cd..`, `CD..`, `chdir..`, `pushd..`, `cd\`, `cd/d X`, `cd.\..`,
 * `cd,..`, `cd=..` cambiano cartella; `popd..` no), e PowerShell ha le funzioni `cd..` e `cd\`. Prima `cd..` restava un programma ignoto e la
 * cartella non cambiava: un comando dopo sembrava girare ancora nella vista. Ora la parola si divide in `cd` e il suo argomento.
 */
const CD_ATTACCATO = /^(cd|chdir|pushd)([.\\/,;=][\s\S]*)$/iu
function dividiCdAttaccato(comando) {
  const m = comando.length > 0 ? CD_ATTACCATO.exec(comando[0].testo) : null
  if (!m) return
  const verso = m[2].replace(/^[,;=]+/u, '')
  comando.splice(0, 1, { ...comando[0], testo: m[1] }, ...(verso === '' ? [] : [{ ...comando[0], testo: verso }]))
}

/** `D=$(mktemp -d)`: la variabile vale una cartella nuova nella temporanea (senza `-p`/`--tmpdir`/un modello con la barra). */
function ricordaMktemp(comando, ctx) {
  for (const w of comando) {
    const m = /^([A-Za-z_][\w]*)=(.*)$/su.exec(w.testo)
    const t = m ? MKTEMP.exec(m[2]) : null
    if (t && !/(?:^|\s)(?:-p|--tmpdir)|[\\/]/u.test(t[1])) (ctx.locali ??= new Map()).set(ctx.windows ? m[1].toUpperCase() : m[1], [ctx.p.join(ctx.temporanea, 'mktemp.nuova')])
  }
}

/** `source .venv/bin/activate`, `.venv\Scripts\activate`, `& venv\Scripts\Activate.ps1`: l'ambiente Python dei comandi dopo. */
function ricordaAmbientePython(parole, ctx, qui) {
  const script = parole.map((w) => w.testo).find((t) => /[\\/]activate(?:\.bat|\.ps1|\.fish|\.csh)?$/iu.test(t))
  if (!script) return
  const assoluto = bersaglioAssoluto(script, ctx, qui)
  ctx.ambientePython = assoluto ? ctx.p.dirname(ctx.p.dirname(assoluto)) : null
}

/**
 * Un bersaglio scritto: i dispositivi e la temporanea per nome non contano; il resto diventa un percorso assoluto, o illeggibile. Un glob
 * si giudica sulla cartella prima del primo pezzo con jolly, e sulla madre se il pezzo può prendere `..` (`.*`, `.?`, `[.]…`).
 */
const TRATTINO_DI_POWERSHELL = /^[\u2012-\u2015]/u
/* i cmdlet e gli alias di PowerShell che leggono, e i comandi di cmd: dividono gli argomenti sulle virgole (findstr /D: sui punti e virgola) */
const ELENCHI_DI_WINDOWS = new Set([...DI_CMD, 'type', 'gc', 'gci', 'dir', 'sls', 'select-string', 'findstr', 'more', 'get-content', 'get-childitem',
  'get-item', 'gi', 'test-path', 'resolve-path', 'rvpa', 'import-csv', 'ipcsv', 'get-filehash', 'format-hex', 'fhx', 'pushd', 'popd'])
/* giro 6 della cura (rilettura avversaria, punti 2 e 3): i comandi interni di cmd dividono gli argomenti su `,` `;` `=` e tab (misurato:
   `copy f1,f3` crea f3, `del d1=d2` cancella i due file). La parola si divide PRIMA di sapere chi è la sorgente e chi la destinazione:
   `copy package.json,A\y` scrive A\y. E per cmd il `;` non chiude il comando: `copy x;A\y` si legge anche intero. */
const ARGOMENTI_DI_CMD = new Set(['copy', 'move', 'del', 'erase', 'rd', 'rmdir', 'ren', 'rename', 'md', 'mkdir', 'type', 'mklink', 'dir'])
const SEPARATORI_DI_CMD = /[,;=\t]/u
function argomentiComeCmd(parole, ctx) {
  if (!ctx.windows || parole.length < 2 || !ARGOMENTI_DI_CMD.has(nomeDelComando(parole[0].testo)) || !parole.slice(1).some((w) => SEPARATORI_DI_CMD.test(w.testo))) return parole
  return [parole[0], ...parole.slice(1).flatMap((w) => w.testo.split(SEPARATORI_DI_CMD).filter((p) => p !== '').map((p) => ({ ...w, testo: p })))]
}
/* cmd non chiude un comando sul `;`: un comando interno chiuso col `;` (`puntoEVirgola`) si legge ANCHE unito ai pezzi che seguono */
function conIlPuntoEVirgolaDiCmd(comandi, ctx) {
  if (!ctx.windows || (ctx.dentroPowerShell ?? 0) > 0) return comandi
  const fuori = []
  comandi.forEach((c, i) => {
    if (c.puntoEVirgola === true && i + 1 < comandi.length && ARGOMENTI_DI_CMD.has(nomeDelComando(c[0]?.testo ?? ''))) {
      const unito = c.map((w) => ({ ...w }))
      for (let j = i + 1; j < comandi.length; j += 1) { unito.push(...comandi[j].map((w) => ({ ...w }))); if (comandi[j].puntoEVirgola !== true) break }
      if (c.dopoPipe) unito.dopoPipe = true
      fuori.push(unito)
    }
    fuori.push(c)
  })
  return fuori
}
/* i soli lettori puri: un pezzo di un elenco diviso sulle virgole è `soloLetto` solo in questi (in una copia può essere la destinazione) */
const LETTORI_PURI = new Set(['type', 'gc', 'get-content', 'findstr', 'sls', 'select-string', 'dir', 'gci', 'get-childitem', 'more', 'test-path',
  'resolve-path', 'rvpa', 'get-filehash', 'format-hex', 'fhx', 'import-csv', 'ipcsv'])
/* punto 5: un interprete che legge il tubo esegue il contenuto letto prima (`cat A/x | bash`): quegli operandi non sono letture */
/* giro 7 (rilettura del giro 6, punto 3): anche busybox (ogni applet), npx, pnpx, bunx, sqlite3 (`.shell`), osascript */
/* giro finale (rilettura del giro 7, punto 3): anche tclsh, Rscript, dc, ed, m4, at, batch, ssh, jshell, uvx, julia, psql, expect,
   duckdb, pythonw e i loro vicini (ash, wish, R, ex, crontab, parallel, gdb, mysql, groovy...) */
const INTERPRETI_DEL_TUBO = /^(?:bash|sh|zsh|dash|ksh|mksh|ash|yash|posh|fish|csh|tcsh|elvish|xonsh|nu|node|nodejs|deno|bun|python[\d.]*w?|py|pyw|pypy[\d.]*|perl|ruby|irb|php|lua|luajit|pwsh|powershell|cmd|iex|invoke-expression|xargs|parallel|source|\.|wsl|busybox|npx|pnpx|bunx|uvx|sqlite3|duckdb|psql|mysql|sqlcmd|osascript|tclsh[\d.]*|wish[\d.]*|expect|rscript|r|julia|jshell|groovy|scala|guile|dc|ed|ex|m4|at|batch|crontab|ssh|gdb|cscript|wscript|mshta)$/u
/* giro finale (punto 3, forma generale): dietro un involucro noto si guarda il comando che c'è dopo, opzioni e valori compresi
   (`sudo -u root bash`, `strace -f -o log bash`, `ionice -c 3 sh`): ogni parola che è un interprete basta */
const INVOLUCRI_DEL_TUBO = /^(?:&|sudo|doas|su|runuser|pkexec|gosu|env|command|exec|builtin|nohup|time|nice|ionice|chrt|taskset|numactl|stdbuf|unbuffer|timeout|setsid|strace|ltrace|valgrind|firejail|unshare|nsenter|chroot|flock|xvfb-run|systemd-run|fakeroot|eatmydata|torsocks|proxychains\d*|caffeinate|script)$/u
/* i gestori di pacchetti che lanciano un programma: `npm exec`, `npm x`, `pnpm --silent dlx`, `yarn dlx`, `bun x`, `pnpm exec` */
const GESTORI_CHE_LANCIANO = /^(?:npm|pnpm|yarn|bun)$/u
/* awk col programma preso dallo stdin (`awk -f -`, `-f /dev/stdin`): il programma è il testo letto da A, e `system()` lancia comandi.
   `awk '{print}'` resta una lettura: il programma è nel comando, non in A. Giro finale (punto 4): gawk prende anche le opzioni lunghe
   abbreviate (`--fil -`, `--fi -`, `--exe -`); `make -f -` e `--makefile=-` sono la stessa cosa per make */
const AWK = /^(?:awk|gawk|mawk|nawk|make|gmake)$/u
const DALLO_STDIN = '(?:-|/dev/stdin|/dev/fd/0|/proc/self/fd/0)'
const OPZIONE_DEL_PROGRAMMA = '(?:-[fEi]|--f(?:i(?:l(?:e)?)?)?|--e(?:x(?:e(?:c)?)?)?|--in(?:c(?:l(?:u(?:d(?:e)?)?)?)?)?|--makefile)'
function programmaDalloStdin(argomenti) {
  return argomenti.some((a, k) => (new RegExp(`^${OPZIONE_DEL_PROGRAMMA}$`, 'u').test(a) && new RegExp(`^${DALLO_STDIN}$`, 'u').test(argomenti[k + 1] ?? ''))
    || new RegExp(`^${OPZIONE_DEL_PROGRAMMA}=?${DALLO_STDIN}$`, 'u').test(a))
}
/* giro finale (punto 3): sed col comando `e` (`sed e`, `sed -n 1e`, `/x/e`) o col segno `e` di una sostituzione (`s/a/b/e`) lancia
   come comando il testo letto; `sed -f -` prende il programma dallo stdin. `sed 's/a/b/'` e `sed -e 's/e/E/g'` restano letture */
const SED = /^(?:sed|gsed)$/u
const COMANDO_E_DI_SED = /(?:^|[;\n{}])\s*(?:(?:[\d$]+|\/(?:\\.|[^/])*\/)(?:\s*,\s*(?:[\d$]+|\/(?:\\.|[^/])*\/))?)?\s*!?\s*e(?=\s|;|\}|$)/u
const SOSTITUZIONE_DI_SED = /s([^\\\n\w\s])(?:\\.|(?!\1)[^\\])*\1(?:\\.|(?!\1)[^\\])*\1([A-Za-z\d]*)/gu
function sedCheLancia(argomenti) {
  if (programmaDalloStdin(argomenti)) return true
  const programmi = []
  argomenti.forEach((a, k) => {
    if (/^(?:-e|--expression)$/u.test(a)) programmi.push(argomenti[k + 1] ?? '')
    else if (/^(?:-e.|--expression=)/u.test(a)) programmi.push(a.replace(/^(?:-e|--expression=)/u, ''))
  })
  if (programmi.length === 0) programmi.push(argomenti.find((a, k) => !a.startsWith('-') && !/^(?:-[fl]|--(?:file|line-length))$/u.test(argomenti[k - 1] ?? '')) ?? '')
  return programmi.some((p) => COMANDO_E_DI_SED.test(p) || [...p.matchAll(SOSTITUZIONE_DI_SED)].some((m) => m[2].includes('e')))
}
/* giro 7 (punto 2): un elenco ricorsivo (`gci -Recurse A | gc`, `dir /s A | …`) dato a un comando che non è un filtro di testo legge
   ogni file sotto A, i segreti compresi, e segue i collegamenti: nessuna lettura. `ls -R A` da solo stampa i nomi e resta una lettura */
const ELENCHI = /^(?:gci|get-childitem|dir|ls|tree)$/u
const FILTRI_DI_TESTO = /^(?:grep|egrep|fgrep|findstr|head|tail|wc|sort|uniq|cut|tr|less|more|measure-object|measure|sort-object|format-table|ft|format-list|fl|out-string|out-host|oh)$/u
const OPZIONE_RICORSIVA_PS = /^-(?:r(?:e(?:c(?:u(?:r(?:s(?:e)?)?)?)?)?)?|de(?:p(?:t(?:h)?)?)?)(?::[\s\S]*)?$/iu
/* giro finale (rilettura del giro 7, punto 2): anche un elenco NON ricorsivo (`gci A | gc`, `Get-ChildItem A | Select-String K`,
   `ls A | xargs cat`) dato a un comando che non è un filtro di testo legge i file di A, A/.env compreso. `select Name` senza graffe
   passa solo i nomi */
const SCELTA_DEI_NOMI = /^(?:select-object|select|where-object|where|\?)$/u
/* il nome di un comando come lo vede la shell: `b\ash` è `bash` per POSIX; `$SHELL`, `${SHELL}`, `$(…)` non si sanno */
const nomiDelComando = (parola) => [nomeDelComando(parola), nomeDelComando(parola.replace(/\\(?=[^\\/])/gu, ''))]
const nomeIgnoto = (parola) => /^[$`]/u.test(parola)
function nelTuboVersoUnInterprete(comandi, i) {
  const elenco = ELENCHI.test(nomeDelComando(comandi[i]?.[0]?.testo ?? ''))
  for (let j = i + 1; j < comandi.length && comandi[j].dopoPipe === true; j += 1) {
    const parole = comandi[j].map((w) => w.testo)
    const primo = nomeDelComando(parole[0] ?? '')
    if (elenco && !FILTRI_DI_TESTO.test(primo) && !(SCELTA_DEI_NOMI.test(primo) && !parole.some((p) => /[{}]/u.test(p)))) return true
    let dietroUnInvolucro = false
    for (let k = 0; k < parole.length; k += 1) {
      const nomi = nomiDelComando(parole[k])
      if (nomi.some((n) => INTERPRETI_DEL_TUBO.test(n))) return true
      if (nomeIgnoto(parole[k]) && (k === 0 || !/^-/u.test(parole[k - 1]))) return true
      const n = nomi[0]
      if (GESTORI_CHE_LANCIANO.test(n) && /^(?:dlx|exec|x)$/u.test(parole.slice(k + 1).find((p) => !p.startsWith('-')) ?? '')) return true
      if (AWK.test(n) && programmaDalloStdin(parole.slice(k + 1))) return true
      if (SED.test(n) && sedCheLancia(parole.slice(k + 1))) return true
      if (INVOLUCRI_DEL_TUBO.test(n)) { dietroUnInvolucro = true; continue }
      if (!dietroUnInvolucro && !/^-|^[A-Za-z_]\w*=/u.test(parole[k]) && !/^\d+$/u.test(parole[k])) break
    }
  }
  return false
}
/*
 * Giro 7 (rilettura del giro 6, punti 1 e 2): una copia o una ricerca RICORSIVA da A non è mai una lettura coperta dalla chiave di A,
 * con o senza -L: legge ogni file sotto A (anche `A/.env`, che il cancello non vede per nome) e, con -L, --follow o su Windows, segue i
 * collegamenti che da A portano fuori. rg cerca in tutta una cartella: è ricorsivo se un percorso non è un file (o se manca: la
 * cartella dove gira). Restano letture `cat A/x`, `type A\x`, `rg foo A\x.md`, `findstr foo A\*.md` (il jolly di findstr senza /s
 * resta in A).
 */
const SOSTITUZIONE_DI_PROCESSO = /[<>]\(/u
function unFile(p, ctx, qui) {
  if (qui === null || /[*?[\]{}$%`~]/u.test(p)) return false
  try { return statSync(ctx.p.resolve(qui, p)).isFile() } catch { return false }
}
function letturaRicorsiva(nome, parole, ctx, qui) {
  const n = String(nome).toLowerCase().replace(/\.exe$/u, '')
  const argomenti = parole.slice(1).map((w) => w.testo)
  if (/^[ef]?grep$/u.test(n)) {
    return argomenti.some((a, k) => /^-[A-Za-z]*[rR]/u.test(a) || /^--(?:recursive|dereference-recursive|directories=recurse)$/u.test(a)
      || /^-drecurse$/u.test(a) || (/^(?:-d|--directories)$/u.test(a) && argomenti[k + 1] === 'recurse'))
  }
  if (n === 'rg') {
    if (argomenti.some((a) => /^-[A-Za-z]*L/u.test(a) || a === '--follow')) return true
    const modelli = indiciDelModello(nome, parole, ctx.windows)
    const percorsi = parole.filter((w, k) => k > 0 && !modelli.has(k) && !w.testo.startsWith('-')).map((w) => w.testo)
    return percorsi.length === 0 || !percorsi.every((p) => unFile(p, ctx, qui))
  }
  /* giro finale (rilettura del giro 7, punto 1): `diff -r A .` legge ogni file sotto A (A/.env compreso) e segue i collegamenti;
     `git diff --no-index A B` fa lo stesso quando un percorso è una cartella. `diff a.txt b.txt` e `git diff` restano letture */
  if (n === 'diff') return argomenti.some((a) => /^-[A-Za-z]*[rR]/u.test(a) || a === '--recursive')
  if (n === 'git' && argomenti.includes('--no-index')) {
    return !argomenti.filter((a, k) => k > 0 && !a.startsWith('-')).every((p) => unFile(p, ctx, qui))
  }
  if (n === 'findstr') return argomenti.some((a) => /^[/-]s$/iu.test(a))
  if (n === 'cp') return argomenti.some((a) => /^-[A-Za-z]*[rRa]/u.test(a) || /^--(?:recursive|archive)$/u.test(a))
  if (/^(?:copy-item|cpi|copy|sls|select-string)$/u.test(n)) return argomenti.some((a) => OPZIONE_RICORSIVA_PS.test(a) && !/^-de/iu.test(a))
  return false
}
function aggiungi(scritto, { cartella = false, come }, ctx, qui, esito) {
  if (scritto === null || scritto === undefined || scritto === '') { esito.illeggibili.push({ scritto: '?', come }); return }
  const s = String(scritto)
  /* giro 4 della cura (rilettura avversaria, punti 1 e 5): su Windows ogni elemento di un elenco è un posto. PowerShell divide gli argomenti
     sulle virgole (`Remove-Item src,C:\x`, `Get-Content a,C:\x`), cmd sulle virgole e sui punti e virgola, findstr `/D:a;C:\x` sui punti
     e virgola. Si misura la parola intera E ogni pezzo: una carta in più, mai una in meno. */
  if (ctx.elenchi === true && /[,;]/u.test(s)) {
    const primaPezzo = ctx.pezzoDiElenco
    ctx.pezzoDiElenco = true // giro 6: il pezzo lo sa, e non è `soloLetto` fuori dai lettori puri
    try { for (const pezzo of s.split(/[,;]/u)) if (pezzo !== '') aggiungi(pezzo, { cartella, come }, ctx, qui, esito) } finally { ctx.pezzoDiElenco = primaPezzo }
  }
  /* lo stesso bersaglio scritto più volte dallo stesso posto si legge una volta (`rm -rf ../$a ../$a …`: mille parole, un posto) */
  const chiave = `${qui}\u0000${s}\u0000${cartella}\u0000${ctx.comeIlSistema === true}\u0000${ctx.versione}\u0000${ctx.diPowerShell === true}\u0000${ctx.soloLetto === true}`
  if (ctx.visti.has(chiave)) return
  ctx.visti.add(chiave)
  if (DISPOSITIVO.test(s)) return
  /* ⛔ via 31 (giudice 04/12 10:34): su Windows `nome:flusso` scrive uno stream NTFS nascosto (`a.txt:s`, `b::$DATA`; `..:x` misurato 04/12:
     errore in cmd, PowerShell, Node): chiede ogni flusso di una redirezione o di un bersaglio. G1 (giudice v3193, ritocchi v3194 e v3195): un OPERANDO
     chiede se il pezzo prima del «:» comincia con `.` o ha `\` `/`, senza virgolette né graffe; dopo il «:» chiede sempre, salvo due casi: in testa
     SOLO uno spazio ASCII (`"net/http: fix"`; buco ammesso: `"d/f: z"` passa), un secondo «:» fuori da `::$TIPO` e `nome:$TIPO` (`tests/x.py::test`).
     Tab, virgoletta (letterale: la shell l'ha già tolta) o spazio Unicode in testa chiedono (NTFS scrive `f:"z`). Chiedono `..:x`, `.\x:y`, `d/f:z`,
     `"d/f:a b"`, `d/f:{z}`, `'d/f:"z'`, `x/b::$DATA`; `{"p":"a/b"}`, `HEAD:main`, `8080:80` no. Niente prova «il file c'è»: anche un file nuovo prende un flusso.
     Non sono flussi la lettera di unità (`C:x`), `$env:X`, `Env:X`. Codex `no_reparse_dir.rs:103`. */
  const nudo = ctx.windows ? s.replace(/^(?:\$\{?env|[A-Za-z]|env|variable|function|alias):/iu, '') : ''
  const due = nudo.indexOf(':', Math.max(nudo.lastIndexOf('\\'), nudo.lastIndexOf('/')) + 1) // il «:» dell'ultimo pezzo
  const flussoDiOperando = () => /^\.|[\\/]/u.test(nudo.slice(0, due)) && !/["'`{}]/u.test(nudo.slice(0, due))
    && !/^ |:(?![$_]\w)/u.test(nudo.slice(due + 1)) // fra apici `$` arriva come `_` (`'x/b::$DATA'`)
  if (due >= 0 && (come !== 'operando' || flussoDiOperando())) { esito.illeggibili.push({ scritto: s, come }); return }
  if (ctx.collegamenti) viaICollegamenti(s, { cartella, come }, ctx, qui, esito)
  const perNome = TEMPORANEA_PER_NOME.exec(s)
  /* cura $TEMP di PowerShell (owner 09:33, giudice v2239): lì `$TEMP`, `${TEMP}`, `$TMP` sono variabili di PowerShell, non l'ambiente:
     non sono la temporanea e, se il testo non le assegna, non si sa dove portano. Vale solo `$env:TEMP`. */
  if (perNome?.[1] !== undefined && ctx.diPowerShell && ![...(ctx.locali?.keys() ?? [])].some((k) => k.toUpperCase() === perNome[1].toUpperCase())) {
    esito.illeggibili.push({ scritto: s, come })
    return
  }
  if (perNome && restoFermo(s.slice(perNome[0].length), ctx, perNome[3] === undefined)) {
    const nome = (perNome[1] ?? perNome[2] ?? perNome[3]).toUpperCase()
    const riassegnata = [...(ctx.locali?.keys() ?? [])].some((k) => k.toUpperCase() === nome) || ctx.legate?.has(nome)
    if (!riassegnata) return
  }
  const diPosix = TEMPORANEA_DI_POSIX.exec(s)
  if (diPosix && restoFermo(s.slice(diPosix[0].length), ctx)) return
  if (MKTEMP.test(s) && !/(?:^|\s)(?:-p|--tmpdir)|[\\/]/u.test(MKTEMP.exec(s)[1])) return
  if (CALCOLATO.test(s)) { esito.illeggibili.push({ scritto: s, come }); return } // chiusura: `${PWD%/*}`, `${PWD/a/b}` non si sanno
  let assoluto = bersaglioAssoluto(s, ctx, qui)
  if (assoluto === null) { esito.illeggibili.push({ scritto: s, come }); return }
  /* ⛔ Riga 199 (0.2.5, reperti 4.1 e 4.2): la lettura delle cancellazioni porta ogni `\\x\C$` a `C:` (apposta, per la carta critica) e
     Node legge `\\\ospite` come `C:\ospite`; per una SCRITTURA la condivisione amministrativa di un altro computer (anche il nostro nome
     con un dominio dopo) e le tre barre sono la rete, come le aprono cmd e PowerShell: il bersaglio è la forma `\\ospite\…`. */
  const diRete = ctx.windows && /^(?:[\\/]{2}|[$%])/u.test(senzaFornitore(s)) &&!portaInRete(assoluto, WIN) ? portaInRete(L.espanso(s, ctx, qui) ?? '', WIN) : null
  if (diRete) assoluto = diRete.breve
  let suCartella = cartella || /[\\/]$/u.test(s)
  const pezzi = assoluto.split(/[\\/]/u)
  const k = pezzi.findIndex((p, i) => i > 0 && GLOB.test(p))
  if (k > 0) {
    let base = pezzi.slice(0, k).join(ctx.windows ? '\\' : '/') || (ctx.windows ? '\\' : '/')
    if (/^[.[?]/u.test(pezzi[k])) base = ctx.p.dirname(base)
    if (/^[A-Za-z]:$/u.test(base)) base += '\\'
    assoluto = base
    suCartella = true
  } else if (GLOB.test(ctx.p.basename(s)) && !GLOB.test(ctx.p.basename(assoluto))) {
    /* `bersaglioAssoluto` ha tolto la coda fatta di jolly e punti (`*`, `.*`): resta la cartella, o la madre se la coda prende `..` */
    suCartella = true
    if (/^[.[?]/u.test(s.split(/[\\/]/u).pop())) assoluto = ctx.p.dirname(assoluto)
  }
  esito.bersagli.push({ percorso: assoluto, scritto: s, cartella: suCartella, come, ...(ctx.pezzoDiElenco === true && come === 'operando' ? { pezzoDiElenco: true } : {}) })
}
const globale = (esito, comando, come) => { esito.globali.push({ comando, come }) }
/* ⛔⛔ 0.2.6, chiusura (giudice v3151): la CLASSE (certutil, `sort -o`, `uniq a FUORI`). Si approva da solo solo ciò che il lettore capisce per
   intero: una lettura dell'elenco chiuso (o echo) passa come prima; di ogni altro comando ogni operando (parola senza trattino, valore di
   `--x=`, `-x:`, `/X:` o di un'opzione corta attaccata se sembra un percorso; mai il programma, che gira e non si scrive) va in `esito.operandi`, e col
   confine chiede se sta fuori o non si sa risolvere. Fuori conto: URL, interruttori di cmd, il testo che un'altra shell rilegge;
   fra apici singoli (e in cmd) `$` non si espande; `$(cat <<'EOF'…)` vale il suo testo. Claude Code chiede così; Codex isola. */
const CAT_HEREDOC = /^\$\(\s*cat\s+<<-?\s*(['"]?)([A-Za-z_]\w*)\1\s*\n([\s\S]*?)\n\s*\2\s*\)$/u
const NUMERI = /\$(?:[?#$!]|(?:LASTEXITCODE|true|false|null|RANDOM|SECONDS|LINENO)\b)|%(?:ERRORLEVEL|DATE|TIME|RANDOM)%/giu // mai un percorso
/* ⛔⛔ 0.2.6, giro 7 (giudice v3156): col confine passa da solo solo un comando di cui il lettore riconosce OGNI parola, come la Sola lettura.
   Non si riconoscono: un testo che un'altra shell rilegge coi suoi operandi (`sh -c '…"$1"' a FUORI`, anche dopo `find -exec`), lo stdin
   di `xargs`, `eval`/`iex`, un programma calcolato (`& $c`, `& (gcm X)`, `. (…)`, `${C:\x} = …`, `[IO.File]::X(…)`), `${…}` con un operatore, `(Split-Path $PWD)`,
   la cartella di un cd che non si sa; in un grappolo di opzioni corte (`-uo../x`, `-at..`) il valore può cominciare dopo ogni lettera. La
   condizione di `for`/`if`/`while` (`for ($i = 0; …)`) non è un operando: il corpo si legge da sé. Codex `bash.rs:27`. */
const CALCOLATO = /\$\{(?!(?:env:)?[A-Za-z_]\w*\})|^\(/iu
const conTesto = (w, i, parole) => (SHELL_POSIX.has(nomeDelComando(w.testo)) || nomeDelComando(w.testo) === 'cmd') && parole.slice(i + 1, i ? i + 2 : undefined).some((x) => /^-[A-Za-z]*c[A-Za-z]*$|^\/[ckr]$/iu.test(x.testo))
/* su Windows `$x`, `$x.y`, `$i++` in testa sono espressioni di PowerShell (`$values | …`, `$i -lt 9`, `$x = …`); con una parola dopo è `& $c 'testo'` */
const programmaNoto = (p, dopo, windows) => !/[$`%]|^[([]|::|\w\(/u.test(p) || (windows && /^\$[A-Za-z_][\w:]*(?:\.\w+|\+\+|--)*$/u.test(p) && !/^[^-=+*/%]/u.test(dopo ?? '-'))
function operandiDelComando(nome, parole, ctx, qui, testo, esito, cmd, comando) {
  const nonSo = (scritto) => { esito.operandi.push({ scritto: scritto.slice(0, 120), come: 'operando' }) }
  if (/^(?:eval|iex|invoke-expression|xargs)$/u.test(nome) || /(?:^|[;|{\n]|&&)\s*[&.]\s*\(/u.test(testo) || parole.some((w, i) => conTesto(w, i, parole))) return nonSo(testo)
  if (SHELL_POSIX.has(nome) || SHELL_POWERSHELL.has(nome) || /^(?:cmd|echo|printf|write-output|write-host|for|foreach|while|until|if|elseif|switch)$/u.test(nome) || GRAFFA.test(testo) || (ctx.letture !== true && unComandoCheLegge(comando, ctx.windows))) return
  if (!programmaNoto(parole[0].testo, parole[1]?.testo, ctx.windows)) nonSo(parole[0].testo)
  const visti = ctx.visti
  const gia = new Set(esito.bersagli.map((b) => b.scritto))
  const dove = { bersagli: esito.operandi, illeggibili: esito.operandi }
  ctx.visti = (ctx.vistiOperandi ??= new Set()) // un operando già letto non nasconde un bersaglio vero dopo (lo stesso testo)
  /* giro 4 della cura (rilettura avversaria, punto 3): un operando di un comando che, tolte le redirezioni, solo legge (o di una copia
     senza collegamenti, che scrive solo la destinazione, misurata a parte) è `soloLetto`: la carta può offrire la chiave di LETTURA. Un
     programma che gira (`node A/x`), un collegamento (`cp -l`) o un comando ignoto no. Lo stesso testo letto da un programma dopo è un
     operando a parte (`soloLetto` è nella chiave di `aggiungi`): `cat A/x; node A/x` non si copre con la lettura. */
  const { parole: nude } = staccaRedirezioni(comando)
  const prima = ctx.soloLetto
  /* giro 6 (punto 5): se un interprete più avanti nel tubo legge lo stdin (`cat A/x | bash`), il contenuto letto gira: nessuna lettura */
  /* giro 7: una lettura ricorsiva, o un testo con una sostituzione di processo (`bash <(cat A/x)`), non è mai una lettura; il segno
     `maiLettura` lo dice anche al cancello, che altrimenti darebbe la carta di lettura al comando intero (`letturaMaiCoperta`) */
  const maiLettura = ctx.letture === true && (ctx.tuboVersoInterprete === true || SOSTITUZIONE_DI_PROCESSO.test(ctx.testo ?? '')
    || letturaRicorsiva(nome, parole, ctx, qui))
  ctx.soloLetto = ctx.letture === true && !maiLettura
    && (unComandoCheLegge(Object.assign([...nude], { sfondo: comando.sfondo }), ctx.windows) || copiaSenzaCollegamenti(nome, parole))
  const n0 = esito.operandi.length
  try {
    if (qui === null || ctx.p.resolve(qui) !== ctx.p.resolve(ctx.cartella)) { // dopo un cd: dove gira
      const n = esito.operandi.length
      aggiungi(qui, { cartella: true, come: 'operando' }, ctx, qui, dove)
      /* riga 8, giro 3: la cartella dove il programma gira; `leggeSoltanto` se, tolte le redirezioni (bersagli misurati a parte), è una lettura */
      const { parole: senzaRedirezioni } = staccaRedirezioni(comando)
      const leggeSoltanto = unComandoCheLegge(Object.assign([...senzaRedirezioni], { sfondo: comando.sfondo }), ctx.windows)
      for (let k = n; k < esito.operandi.length; k += 1) Object.assign(esito.operandi[k], { daDoveGira: true, ...(leggeSoltanto ? { leggeSoltanto: true } : {}) })
    }
    const modelli = ctx.letture === true ? indiciDelModello(nome, parole, ctx.windows) : new Set()
    parole.forEach(({ testo: p }, i) => {
      if (modelli.has(i)) return // il modello di grep, rg, findstr, Select-String è un testo da cercare, non un percorso
      /* giro 3 della cura (revisione ROSSO, punto 6): dove gira bash (wsl, la CLI su Linux e Mac, Git Bash) `\.` vale `.`: `.\./.\./x` sale
         di due cartelle, che il lettore di Windows legge `././././x`. Se la parola letta da bash sale, il posto non si sa: la carta. */
      if (ctx.letture === true && i > 0 && saleConLeBarreDiBash(p, testo)) return nonSo(p)
      /* punto 7: `git show HEAD:../x`, `git cat-file -p HEAD:../x` leggono la storia del repo sopra il progetto */
      if (ctx.letture === true && i > 0 && /^git(?:\.exe)?$/u.test(nome) && /^(?![A-Za-z]:[\\/])[^\s:]*:/u.test(p) && p.slice(p.indexOf(':') + 1).split(/[\\/]/u).includes('..')) return nonSo(p)
      const lunga = /^(?:--[^\s=:]+|-[A-Za-z][\w-]*)[=:]([\s\S]+)$/u.exec(p)?.[1] ?? (ctx.windows ? /^\/[A-Za-z]+:([\s\S]+)$/u.exec(p)?.[1] : undefined)
      const corte = lunga === undefined && /^-[A-Za-z]/u.test(p) ? Array.from({ length: /^-[A-Za-z]+/u.exec(p)[0].length - 1 }, (_, k) => p.slice(k + 2)) : []
      const valori = i === 0 ? [] : lunga !== undefined ? [lunga] : p.startsWith('-') || (ctx.windows && /^\/[\w?-]+$/u.test(p)) ? corte : [p]
      for (let t of valori) {
        if ((t !== p && !/[\\/~$%`]|^\.\.(?::|$)/u.test(t)) || /^[a-z][a-z0-9+.-]+:\/\//iu.test(t) || gia.has(t)) continue
        const doc = CAT_HEREDOC.exec(t)
        if (doc) t = doc[3]
        if (doc ? doc[1] : cmd || (testo.includes(`'${p}'`) && testo.split(p).length === testo.split(`'${p}'`).length)) t = t.replace(/[$`]/gu, '_')
        aggiungi(t.replace(NUMERI, '_'), { come: 'operando' }, ctx, qui, dove)
      }
    })
    /* giro 6 (punto 2): un pezzo di un elenco diviso sulle virgole è `soloLetto` solo in un lettore puro (in una copia è la destinazione) */
    if (ctx.soloLetto) for (let k = n0; k < esito.operandi.length; k += 1) if (esito.operandi[k].pezzoDiElenco !== true || LETTORI_PURI.has(nome)) esito.operandi[k].soloLetto = true
    if (maiLettura) esito.maiLettura = true
  } finally { ctx.visti = visti; ctx.soloLetto = prima }
}
/* giro 7: vero se una parte del comando legge in modo ricorsivo, dà quel che legge a un interprete o ha una sostituzione di processo.
   Il cancello allora non dà la carta di lettura al comando intero: decide ogni operando (`soloLetto`) */
export function letturaMaiCoperta(comando, { cartella, piattaforma = process.platform } = {}) {
  try { return scrittureDelComando(comando, { cartella, piattaforma, letture: true }).maiLettura === true } catch { return true }
}
/* le copie che scrivono SOLO la destinazione: niente collegamenti (`cp -l`, `cp -s`, `cp -a`, `copy /l`), niente sessioni remote */
function copiaSenzaCollegamenti(nome, parole) {
  const argomenti = parole.slice(1).map((w) => w.testo)
  /* giro 6 (punto 4): GNU `cp -r`/`-R`/`--recursive` copia i collegamenti come collegamenti (BSD e macOS lo stesso con -R): una copia
     ricorsiva è senza collegamenti solo con -L o --dereference (e niente -P, -d, -a, -H, che non sono nell elenco) */
  if (nome === 'cp') {
    const opzioni = argomenti.filter((a) => a.startsWith('-') && a !== '-')
    if (!opzioni.every((a) => /^-[rRfivnuL]+$|^--(?:recursive|force|interactive|verbose|no-clobber|update|dereference)$/u.test(a))) return false
    /* giro 7 (rilettura del giro 6, punto 1): con -L o --dereference la copia ricorsiva segue i collegamenti che da A portano fuori e
       si porta dietro `A/.env`: una copia ricorsiva non è mai senza collegamenti */
    return !opzioni.some((a) => /^-[^-]*[rR]|^--recursive$/u.test(a))
  }
  if (nome === 'copy') return argomenti.every((a) => !/^\/l$/iu.test(a))
  if (nome === 'copy-item' || nome === 'cpi') return argomenti.every((a) => !/^-(?:tos|froms)/iu.test(a))
  return false
}

/*
 * Decisione owner 17/12/2026 16:41 (letture fuori dal progetto): il primo argomento non opzione di grep, egrep, fgrep, rg, findstr e
 * Select-String è il MODELLO da cercare (`grep -r "/api/" src`), non un percorso: non si misura. Con -e, --regexp, -f, --file,
 * -Pattern il modello è il valore che segue (si salta quello), e ogni argomento libero resta un percorso da misurare.
 */
/*
 * Giro 3 della cura (revisione avversaria ROSSO, punti 2 e 3). Le regole vere dei programmi, e nel dubbio la parola è un percorso:
 * - grep e rg rimescolano le opzioni (getopt, clap): un -e/-f/--regexp/--file PRIMA di `--`, in qualunque punto, dice che non c è un modello
 *   libero; dopo `--` ogni parola è libera (`-e` lì è un file). Le lettere corte si leggono una per una (`-rf X`: X è il FILE dei modelli,
 *   da misurare; `-ie X`: X è il modello). Solo le opzioni che PRENDONO di sicuro un valore lo prendono (grep 3.11 e rg 14 --help): un
 *   opzione ignota non ne prende, così il modello vero, se c è, si misura come un percorso (una carta in più, mai una in meno).
 * - findstr: gli interruttori (`/X` o `-X`) non prendono MAI la parola dopo; solo /C:, /G:, /F:, /D:, /A: hanno un valore, attaccato coi due
 *   punti. Con /C: o /G: non c è un modello libero.
 * - Select-String: -Pattern (anche abbreviato, `-Pat`, o `-Pattern:x`) è il modello; i parametri col valore lo prendono; la prima parola
 *   libera è il modello solo senza -Pattern.
 */
const CERCATORI = /^(?:grep|egrep|fgrep|rg|findstr|select-string|sls)(?:\.exe)?$/u
const CORTE_COL_VALORE = { grep: 'ABCDdefm', rg: 'ABCEMTdefgjmrt' }
const LUNGHE_COL_VALORE = /^--(?:include|exclude|exclude-dir|exclude-from|glob|iglob|type|type-not|type-add|max-count|context|after-context|before-context|max-depth|label|directories|devices|encoding|replace|threads|max-columns|pre|pre-glob|sort|sortr|max-filesize|ignore-file|path-separator|engine|binary-files|group-separator)$/u
/* le opzioni lunghe di GNU grep 3.11 e di rg 14 (`--help`), per leggere i prefissi come getopt */
const LUNGHE_DI_GREP = ('after-context basic-regexp before-context binary binary-files byte-offset color colour context count devices directories '
  + 'exclude exclude-dir exclude-from extended-regexp file files-with-matches files-without-match fixed-strings help ignore-case no-ignore-case '
  + 'include initial-tab invert-match label line-buffered line-number line-regexp max-count no-filename no-messages null null-data only-matching '
  + 'perl-regexp quiet recursive dereference-recursive regexp silent text version with-filename word-regexp files glob iglob type type-not '
  + 'type-add max-depth encoding replace threads max-columns pre pre-glob sort sortr max-filesize ignore-file path-separator engine '
  + 'group-separator').split(' ').map((o) => `--${o}`)
const PARAMETRI_PS_COL_VALORE = ['path', 'literalpath', 'encoding', 'context', 'include', 'exclude', 'inputobject', 'culture']
function indiciDelModello(nome, parole, windows) {
  const salta = new Set()
  const n = String(nome).toLowerCase().replace(/\.exe$/u, '')
  if (!CERCATORI.test(n)) return salta
  const liberi = []
  let modelloDato = false
  if (n === 'findstr') {
    for (let i = 1; i < parole.length; i += 1) {
      const p = parole[i].testo
      if (p.length > 1 && (p.startsWith('-') || (windows && p.startsWith('/')))) { if (/^[/-][cg]:/iu.test(p)) modelloDato = true; continue }
      liberi.push(i)
    }
  } else if (n === 'select-string' || n === 'sls') {
    for (let i = 1; i < parole.length; i += 1) {
      const p = parole[i].testo
      const m = /^-([A-Za-z]+)(:[\s\S]*)?$/u.exec(p)
      if (!m) { liberi.push(i); continue }
      const nm = m[1].toLowerCase()
      if (nm.length >= 3 && 'pattern'.startsWith(nm)) { modelloDato = true; if (m[2] !== undefined) salta.add(i); else { salta.add(i + 1); i += 1 } continue }
      if (m[2] === undefined && PARAMETRI_PS_COL_VALORE.some((v) => v.startsWith(nm))) i += 1
    }
  } else {
    const corte = CORTE_COL_VALORE[n === 'rg' ? 'rg' : 'grep']
    let dopo = false
    for (let i = 1; i < parole.length; i += 1) {
      const p = parole[i].testo
      if (dopo || p === '-' || !p.startsWith('-')) { liberi.push(i); continue }
      if (p === '--') { dopo = true; continue }
      if (p.startsWith('--')) {
        const uguale = p.indexOf('=')
        const scritta = uguale < 0 ? p : p.slice(0, uguale)
        /* giro 4 della cura (rilettura avversaria, punto 4): getopt prende ogni prefisso univoco di un opzione lunga (`--fil X` è
           `--file X`, `--rege=X` è `--regexp=X`). Un prefisso di più opzioni fra cui --regexp o --file: nessun modello libero, ogni
           parola si misura (getopt rifiuta l ambiguità, la carta in più non costa) */
        const candidate = LUNGHE_DI_GREP.filter((o) => o.startsWith(scritta))
        const lunga = LUNGHE_DI_GREP.includes(scritta) || candidate.length !== 1 ? scritta : candidate[0]
        if (lunga === scritta && candidate.length > 1 && candidate.some((o) => o === '--regexp' || o === '--file')) { modelloDato = true; continue }
        if (lunga === '--regexp') { modelloDato = true; if (uguale < 0) { salta.add(i + 1); i += 1 } else salta.add(i) }
        else if (lunga === '--file') { modelloDato = true; if (uguale < 0) i += 1 }
        else if (lunga === '--files') modelloDato = true // `rg --files ~`: nessun modello, ogni parola libera è una cartella da elencare
        else if (uguale < 0 && LUNGHE_COL_VALORE.test(lunga)) i += 1
        continue
      }
      for (let k = 1; k < p.length; k += 1) {
        const c = p[k]
        if (!corte.includes(c)) continue
        const resto = p.slice(k + 1)
        if (c === 'e') { modelloDato = true; if (resto === '') { salta.add(i + 1); i += 1 } else salta.add(i) } // `-ve X` o `-vX`: il modello
        else if (c === 'f') { modelloDato = true; if (resto === '') i += 1 } // il FILE dei modelli: si misura
        else if (resto === '') i += 1
        break
      }
    }
  }
  if (!modelloDato && liberi.length) salta.add(liberi[0])
  return salta
}

/* Punto 6: la parola come la legge bash (fuori dagli apici semplici `\X` vale `X`) sale con `..`, e il testo non la scrive già così */
function saleConLeBarreDiBash(p, testo) {
  if (!p.includes('\\') || (testo.includes(`'${p}'`) && testo.split(p).length === testo.split(`'${p}'`).length)) return false
  const diBash = p.replace(/\\([\s\S])/gu, (_, c) => c)
  return diBash !== p && diBash.split('/').includes('..')
}

function leggiComando(nome, parole, argomenti, { ctx, qui, profondita, esito, comando, sopra }) {
  const metti = (s, opzioni = {}) => aggiungi(s, { come: nome, ...opzioni }, ctx, qui, esito)
  const rileggi = (t, dentro = qui, powershell = 0) => {
    const prima = ctx.dentroPowerShell ?? 0
    ctx.dentroPowerShell = powershell // bash e cmd dentro PowerShell sono bash e cmd; PowerShell dentro tutto è PowerShell
    try { leggiTesto(t, ctx, dentro, profondita + 1, esito) } finally { ctx.dentroPowerShell = prima }
  }
  const ps = parametriPs(argomenti)
  const stilePs = argomenti.some((a) => STILE_PS.test(a))

  /* il testo che un'altra shell eseguirà */
  if (SHELL_POSIX.has(nome)) {
    const i = argomenti.findIndex((a) => /^-[A-Za-z]*c[A-Za-z]*$/u.test(a))
    if (i >= 0 && argomenti[i + 1] !== undefined) rileggi(argomenti[i + 1] === '--' ? argomenti[i + 2] ?? '' : argomenti[i + 1])
    return
  }
  if (nome === 'cmd') {
    const i = argomenti.findIndex((a) => /^\/[ckr]$/iu.test(a))
    if (i >= 0) rileggi(argomenti.slice(i + 1).join(' '))
    return
  }
  if (SHELL_POWERSHELL.has(nome)) {
    for (let i = 0; i < argomenti.length; i += 1) {
      const a = argomenti[i]
      if (OPZIONE_CODIFICATA_PS.test(a)) { const t = decodificaPowerShell(argomenti[i + 1]); if (t === null) esito.illeggibili.push({ scritto: a, come: nome }); else rileggi(t, qui, 1); return }
      if (OPZIONE_COMANDO_PS.test(a)) { rileggi(argomenti.slice(i + 1).join(' '), qui, 1); return }
      if (/^[-/]f(?:i(?:l(?:e)?)?)?$/iu.test(a)) return // `-File script.ps1`: lo script scrive da sé (limite dichiarato)
      if (OPZIONI_PS_CON_VALORE.test(a)) { i += 1; continue }
      if (/^[-/]/u.test(a)) continue
      rileggi(argomenti.slice(i).join(' '), qui, 1) // `powershell.exe` senza nome esegue il primo argomento come -Command
      return
    }
    return
  }
  if (nome === 'eval' || nome === 'iex' || nome === 'invoke-expression') { rileggi(argomenti.join(' '), qui, nome === 'eval' ? 0 : 1); return }

  /* POSIX e alias di PowerShell e di cmd */
  if (CANCELLA_TUTTI.has(nome) || (nome === 'ri' || nome === 'remove-item' || nome === 'del' || nome === 'erase' || nome === 'rd')) {
    const ricorsivo = nome === 'rmdir' || nome === 'rd' || haOpzione(argomenti, /^-(?:[a-zA-Z]*[rR][a-zA-Z]*|-recursive|recurse)$|^\/s$/iu)
    if (stilePs || nome === 'ri' || nome === 'remove-item') { for (const p of [...ps.percorsi(['path', 'literalpath', 'pspath', 'lp']), ...ps.posizionali]) metti(p, { cartella: ricorsivo }); return }
    if (DI_CMD.has(nome)) { for (const a of argomenti) if (!/^\/[A-Za-z]{1,3}(?::\S*)?$/u.test(a)) metti(a, { cartella: ricorsivo }); return }
    for (const a of operandiPosix(argomenti)) metti(a, { cartella: ricorsivo })
    return
  }
  if (nome === 'mkdir' || nome === 'md') {
    if (stilePs) { for (const p of [...ps.percorsi(['path', 'literalpath']), ...ps.posizionali]) metti(p, { cartella: true }); return }
    for (const a of nome === 'md' ? argomenti.filter((x) => !/^\/[A-Za-z]$/u.test(x)) : operandiPosix(argomenti, VALORI.mkdir)) metti(a, { cartella: true })
    return
  }
  if (nome === 'touch' || nome === 'truncate') { for (const a of operandiPosix(argomenti, VALORI[nome])) metti(a); return }
  if (nome === 'chmod' || nome === 'chown' || nome === 'chgrp' || nome === 'chattr') {
    const ricorsivo = haOpzione(argomenti, /^-[a-zA-Z]*R[a-zA-Z]*$|^--recursive$/u)
    const operandi = operandiPosix(argomenti.filter((a) => !/^[-+=][rwxXstugoa]+$/u.test(a)), VALORI[nome] ?? [])
    const conRiferimento = argomenti.some((a) => a.startsWith('--reference'))
    for (const a of conRiferimento ? operandi : operandi.slice(1)) metti(a, { cartella: ricorsivo })
    return
  }
  if (nome === 'mv' || nome === 'move' || nome === 'mi' || nome === 'move-item') {
    if (stilePs || nome === 'mi' || nome === 'move-item') { for (const p of [...ps.percorsi(['path', 'literalpath', 'destination']), ...ps.posizionali]) metti(p); return }
    if (nome === 'move') { for (const a of argomenti) if (!/^\/-?[A-Za-z]$/u.test(a)) metti(a); return }
    const t = valoreDi(argomenti, ['-t'], ['--target-directory'])
    if (t !== undefined) metti(t, { cartella: true })
    for (const a of operandiPosix(argomenti, ['-t', '--target-directory', ...VALORI.mv])) metti(a) // chi sposta via toglie: anche le sorgenti
    return
  }
  if (nome === 'cp' || nome === 'copy' || nome === 'cpi' || nome === 'copy-item' || nome === 'install' || nome === 'ln' || nome === 'xcopy' || nome === 'robocopy' || nome === 'mklink') {
    if (stilePs || nome === 'cpi' || nome === 'copy-item') { const d = ps.percorsi(['destination']); if (d.length) d.forEach((x) => metti(x)); else if (ps.posizionali[1] !== undefined) metti(ps.posizionali[1]); else metti('.', { cartella: true }); return }
    if (nome === 'copy' || nome === 'xcopy' || nome === 'robocopy') {
      const operandi = argomenti.filter((a) => !/^\/[A-Za-z]+(?::\S*)?$/u.test(a) && a !== '+')
      const dest = nome === 'copy' ? (operandi.length > 1 ? operandi.at(-1) : '.') : (operandi[1] ?? '.')
      metti(dest, { cartella: nome !== 'copy' })
      if (nome === 'robocopy' && haOpzione(argomenti, /^\/(?:move|mov|purge|mir)$/iu)) metti(operandi[0] ?? '.', { cartella: true })
      return
    }
    if (nome === 'mklink') {
      const operandi = argomenti.filter((a) => !/^\/[A-Za-z]$/u.test(a))
      metti(operandi[0])
      if (operandi[0] !== undefined) ricordaCollegamento(operandi[0], operandi[1], ctx, qui, [argomenti.some((a) => /^\/[jh]$/iu.test(a)) ? 'qui' : 'madre'])
      return
    }
    const t = valoreDi(argomenti, ['-t'], ['--target-directory'])
    const operandi = operandiPosix(argomenti, ['-t', '--target-directory', ...(VALORI[nome] ?? [])])
    if (nome === 'ln') { // il nome si mette PRIMA di ricordarlo: creare un collegamento che porta fuori non scrive fuori
      if (t === undefined && operandi.length === 0) return
      metti(t !== undefined ? t : operandi.length === 1 ? '.' : operandi.at(-1), { cartella: t !== undefined || operandi.length !== 2 || haOpzione(argomenti, /^-[a-zA-Z]*[rR][a-zA-Z]*$|^--recursive$/u) })
      const daDove = [haOpzione(argomenti, /^-[a-zA-Z]*s[a-zA-Z]*$|^--symbolic$/u) && !haOpzione(argomenti, /^-[a-zA-Z]*r[a-zA-Z]*$|^--relative$/u) ? 'madre' : 'qui']
      const nomeIn = (d, v) => ctx.p.join(d, ctx.p.basename(v.replace(/[\\/]+$/u, '')))
      if (t) operandi.forEach((v) => ricordaCollegamento(nomeIn(t, v), v, ctx, qui, daDove))
      else if (operandi.length === 1) ricordaCollegamento(nomeIn('.', operandi[0]), operandi[0], ctx, qui, daDove)
      else if (operandi.length === 2) ricordaCollegamento(operandi[1], operandi[0], ctx, qui, daDove)
      else operandi.slice(0, -1).forEach((v) => ricordaCollegamento(nomeIn(operandi.at(-1), v), v, ctx, qui, daDove))
      return
    }
    if (t !== undefined) { metti(t, { cartella: true }); return }
    if (nome === 'install' && haOpzione(argomenti, /^-[a-zA-Z]*d[a-zA-Z]*$|^--directory$/u)) { operandi.forEach((a) => metti(a, { cartella: true })); return }
    if (operandi.length === 0) return
    if (nome === 'ln' && operandi.length === 1) { metti('.', { cartella: true }); return }
    metti(operandi.at(-1), { cartella: operandi.length > 2 || haOpzione(argomenti, /^-[a-zA-Z]*[rR][a-zA-Z]*$|^--recursive$/u) })
    return
  }
  if (nome === 'rsync' || nome === 'scp') {
    const operandi = operandiPosix(argomenti, VALORI[nome])
    const remoto = (x) => /^[^\\/]{2,}:/u.test(x) || /^[^\\/:]+@/u.test(x) || /^rsync:\/\//u.test(x)
    if (operandi.length && !remoto(operandi.at(-1))) metti(operandi.at(-1), { cartella: true })
    if (nome === 'rsync' && argomenti.includes('--remove-source-files')) operandi.slice(0, -1).filter((x) => !remoto(x)).forEach((x) => metti(x))
    for (const a of argomenti) { const m = /^--(?:log-file|backup-dir|partial-dir|temp-dir)=(.+)$/su.exec(a); if (m) metti(m[1]) }
    return
  }
  if (nome === 'dd') { for (const a of argomenti) if (a.startsWith('of=')) metti(a.slice(3)); return }
  if (nome === 'tee') { for (const a of operandiPosix(argomenti)) metti(a); return }
  if (nome === 'tee-object') { for (const p of [...ps.percorsi(['filepath', 'literalpath', 'path']), ...ps.posizionali.slice(0, 1)]) metti(p); return }
  if (nome === 'sed' || nome === 'perl') {
    const inPosto = argomenti.some((a) => /^--in-place(?:=|$)/u.test(a) || (/^-[A-Za-z]*i/u.test(a) && !a.startsWith('--')))
    if (!inPosto) return
    const conScript = argomenti.some((a) => /^-[A-Za-z]*[ef]$|^--(?:expression|file)(?:=|$)/u.test(a) || (nome === 'perl' && /^-[A-Za-z]*e/u.test(a)))
    const operandi = operandiPosix(argomenti, nome === 'sed' ? ['-e', '--expression', '-f', '--file', ...VALORI.sed] : ['-e', '-E', '-M', '-m', '-I'])
    for (const a of conScript ? operandi : operandi.slice(1)) metti(a)
    return
  }
  if (nome === 'tar' || nome === 'bsdtar') {
    const primo = argomenti[0] ?? ''
    const gruppi = argomenti.filter((a) => /^-[A-Za-z]+$/u.test(a)).join('') + (/^[A-Za-z]+$/u.test(primo) ? primo : '')
    const estrae = /x/u.test(gruppi) || argomenti.some((a) => a === '--extract' || a === '--get')
    const crea = /[cru]/u.test(gruppi) || argomenti.some((a) => a === '--create' || a === '--append' || a === '--update')
    let archivio = valoreDi(argomenti, ['-f'], ['--file'])
    let dove = valoreDi(argomenti, ['-C'], ['--directory'])
    /* `-xzf a.tar`, `xvf a.tar`, `-cfC out.tar dir`: le lettere con valore prendono le parole dopo il gruppo, nell'ordine */
    const gruppo = argomenti.findIndex((a) => /^-?[A-Za-z]*[fC][A-Za-z]*$/u.test(a) && !a.startsWith('--') && (a.startsWith('-') || a === primo))
    if (gruppo >= 0) {
      const lettere = [...argomenti[gruppo].replace(/^-/u, '')].filter((c) => c === 'f' || c === 'C')
      lettere.forEach((c, j) => { const v = argomenti[gruppo + 1 + j]; if (c === 'f' && archivio === undefined) archivio = v; if (c === 'C' && dove === undefined) dove = v })
    }
    if (estrae) metti(dove ?? '.', { cartella: true })
    if (crea && archivio !== undefined && archivio !== '-') metti(archivio)
    return
  }
  if (nome === 'unzip') { const d = valoreDi(argomenti, ['-d'], []); metti(d ?? '.', { cartella: true }); return }
  if ((nome === '7z' || nome === '7za' || nome === '7zr') && /^[xe]$/u.test(argomenti[0] ?? '')) { const o = argomenti.find((a) => /^-o/u.test(a)); metti(o ? o.slice(2) : '.', { cartella: true }); return }
  if (nome === 'expand-archive' || nome === 'compress-archive') { const d = ps.percorsi(['destinationpath', 'destination']); if (d.length) d.forEach((x) => metti(x, { cartella: nome === 'expand-archive' })); else metti(ps.posizionali[1] ?? '.', { cartella: nome === 'expand-archive' }); return }
  if (['set-content', 'sc', 'add-content', 'ac', 'clear-content', 'clc', 'out-file', 'export-csv', 'epcsv', 'export-clixml', 'rename-item', 'ren', 'rni', 'rename'].includes(nome)) {
    if ((nome === 'ren' || nome === 'rename') && !stilePs) { const operandi = argomenti.filter((a) => !/^\/[A-Za-z]$/u.test(a)); if (operandi[0] !== undefined) metti(operandi[0]); return }
    const p = ps.percorsi(['path', 'literalpath', 'filepath', 'pspath', 'lp'])
    for (const x of p.length ? p : ps.posizionali.slice(0, 1)) metti(x)
    return
  }
  if (nome === 'new-item' || nome === 'ni') {
    const p = ps.percorsi(['path', 'literalpath'])
    const base = p.length ? p : ps.posizionali.slice(0, 1)
    const nomi = ps.nominati.get('name') ?? []
    if (!base.length && nomi.length) nomi.forEach((n) => metti(n))
    for (const b of base) { metti(b, { cartella: nomi.length > 0 }); for (const n of nomi) metti(ctx.p.join(b, n)) }
    if (/^(?:symboliclink|junction|hardlink)$/iu.test((ps.nominati.get('itemtype') ?? ps.nominati.get('type') ?? [''])[0])) {
      const i = argomenti.findIndex((a) => /^-target(?::|$)/iu.test(a))
      const verso = i >= 0 ? (/:/u.test(argomenti[i]) ? argomenti[i].slice(argomenti[i].indexOf(':') + 1) : argomenti[i + 1]) : (ps.nominati.get('value') ?? [])[0]
      for (const b of base) ricordaCollegamento(nomi.length ? ctx.p.join(b, nomi[0]) : b, verso ?? null, ctx, qui, ['qui', 'madre'])
    }
    return
  }
  if (nome === 'start-transcript') { const p = [...ps.percorsi(['path', 'literalpath', 'outputdirectory']), ...ps.posizionali.slice(0, 1)]; if (p.length) p.forEach((x) => metti(x)); else metti(ctx.p.join(ctx.home || '~', 'Documents'), { cartella: true }); return }
  if (['invoke-webrequest', 'iwr', 'invoke-restmethod', 'irm', 'start-bitstransfer'].includes(nome) || ((nome === 'curl' || nome === 'wget') && argomenti.some((a) => /^-outf/iu.test(a)))) {
    for (const x of ps.percorsi(['outfile', 'destination'])) metti(x)
    return
  }
  if (nome === 'curl') {
    const dirUscita = valoreDi(argomenti, [], ['--output-dir'])
    const base = dirUscita ?? '.'
    for (let i = 0; i < argomenti.length; i += 1) {
      const a = argomenti[i]
      if (a === '--') break
      const lunga = /^--(output|dump-header|cookie-jar|trace|trace-ascii|stderr|libcurl|etag-save|hsts|alt-svc)(?:=(.*))?$/su.exec(a)
      if (lunga) { const v = lunga[2] ?? argomenti[++i]; if (v !== undefined && v !== '-') metti(lunga[1] === 'output' && dirUscita !== undefined ? ctx.p.join(dirUscita, v) : v); continue }
      if (a === '--remote-name' || a === '--remote-name-all') { metti(base, { cartella: true }); continue }
      if (/^-[A-Za-z0-9#]+$/u.test(a) && !a.startsWith('--')) {
        const lettere = a.slice(1)
        for (let j = 0; j < lettere.length; j += 1) {
          const c = lettere[j]
          if (c === 'O' || c === 'J') { metti(base, { cartella: true }); continue }
          if (CURL_CORTE_CON_VALORE.has(c)) {
            const v = j < lettere.length - 1 ? lettere.slice(j + 1) : argomenti[++i]
            if ((c === 'o' || c === 'D' || c === 'c') && v !== undefined && v !== '-') metti(c === 'o' && dirUscita !== undefined ? ctx.p.join(dirUscita, v) : v)
            break
          }
        }
      } else if (/^--[a-z-]+$/u.test(a) && /^--(?:header|data|request|user|user-agent|referer|form|upload-file|proxy|max-time|config|cert|range|retry|connect-timeout|url|data-binary|data-raw|data-urlencode|cacert|key|resolve|limit-rate|max-filesize|write-out)$/u.test(a)) i += 1
    }
    return
  }
  if (nome === 'wget') {
    const o = valoreDi(argomenti, ['-O'], ['--output-document'])
    const p = valoreDi(argomenti, ['-P'], ['--directory-prefix'])
    const log = valoreDi(argomenti, ['-o', '-a'], ['--output-file', '--append-output'])
    if (o !== undefined && o !== '-') metti(p !== undefined && o !== null && !ctx.p.isAbsolute(o) ? ctx.p.join(p, o) : o)
    else if (o === undefined) metti(p ?? '.', { cartella: true })
    if (log !== undefined) metti(log)
    return
  }
  if (nome === 'find') {
    const percorsi = []
    for (const a of argomenti) { if (/^[-(!]/u.test(a)) break; percorsi.push(a) }
    const scrive = argomenti.some((a, i) => a === '-delete' || /^-f(?:print0?|printf|ls)$/u.test(a)
      || (/^-(?:exec|execdir|ok|okdir)$/u.test(a) && SEMBRA_SCRIVERE.test(argomenti[i + 1] ?? '') && !/^(?:grep|cat|ls|echo|head|tail|wc|stat|file)$/u.test(argomenti[i + 1] ?? '')))
    if (scrive) for (const p of percorsi.length ? percorsi : ['.']) metti(p, { cartella: true })
    argomenti.forEach((a, i) => { if (/^-f(?:print0?|printf|ls)$/u.test(a)) metti(argomenti[i + 1]) })
    return
  }
  if (nome === 'xargs') {
    let i = 0
    for (; i < argomenti.length; i += 1) { const a = argomenti[i]; if (!a.startsWith('-')) break; if (/^-(?:[IiLlnPsdEa]|-(?:replace|max-lines|max-args|max-procs|max-chars|delimiter|eof|arg-file))$/u.test(a)) i += 1 }
    const dentro = argomenti.slice(i)
    if (!dentro.length) return
    const interno = nomeDelComando(dentro[0])
    leggiComando(interno, dentro.map((testo) => ({ testo })), dentro.slice(1), { ctx, qui, profondita, esito, comando, sopra })
    if (!SEMBRA_SCRIVERE.test(interno) || /^(?:grep|cat|ls|echo|head|tail|wc|stat|file|git)$/u.test(interno)) return
    if ((interno === 'cp' || interno === 'ln' || interno === 'install') && dentro.some((a) => a === '-t' || a.startsWith('--target-directory'))) return
    /* `find D … | xargs rm`: i nomi vengono da sotto D */
    if (comando.dopoPipe && sopra && nomeDelComando(sopra[0]?.testo ?? '') === 'find') {
      const percorsi = []
      for (const w of sopra.slice(1)) { if (/^[-(!]/u.test(w.testo)) break; percorsi.push(w.testo) }
      for (const p of percorsi.length ? percorsi : ['.']) metti(p, { cartella: true })
      return
    }
    esito.illeggibili.push({ scritto: `xargs ${dentro.join(' ')}`.slice(0, 120), come: 'xargs' })
    return
  }
  if (nome === 'git') { leggiGit(argomenti, metti, ctx, qui, esito); return }
  if (['npm', 'pnpm', 'yarn', 'bun', 'npx'].includes(nome)) { leggiNpm(nome, argomenti, metti, esito); return }
  if (/^pip\d*(?:\.\d+)?$/u.test(nome) || ((/^python\d*(?:\.\d+)?$/u.test(nome) || nome === 'py') && argomenti.includes('-m') && /^pip\d*$/u.test(argomenti[argomenti.indexOf('-m') + 1] ?? ''))) {
    leggiPip(parole[0].testo, /^pip/u.test(nome) ? argomenti : argomenti.slice(argomenti.indexOf('-m') + 2), metti, ctx, qui, esito)
    return
  }
  if (nome === 'uv') {
    if (argomenti[0] === 'tool' && /^(?:install|uninstall|upgrade)$/u.test(argomenti[1] ?? '')) globale(esito, `uv tool ${argomenti[1]}`, 'uv')
    else if (argomenti[0] === 'pip' && /^(?:install|uninstall|sync)$/u.test(argomenti[1] ?? '') && argomenti.includes('--system')) globale(esito, 'uv pip --system', 'uv')
    return
  }
  if (nome === 'dotnet' && argomenti[0] === 'tool' && /^(?:install|uninstall|update)$/u.test(argomenti[1] ?? '')) {
    const percorso = valoreDi(argomenti, [], ['--tool-path'])
    if (percorso !== undefined) metti(percorso, { cartella: true })
    else if (argomenti.some((a) => a === '-g' || a === '--global')) globale(esito, `dotnet tool ${argomenti[1]} -g`, 'dotnet')
    return
  }
  if (nome === 'make' && argomenti.includes('install')) {
    const dentroDi = argomenti.map((a) => /^(?:DESTDIR|PREFIX|prefix)=(.+)$/su.exec(a)?.[1]).filter(Boolean)
    if (dentroDi.length) dentroDi.forEach((d) => metti(d, { cartella: true }))
    else globale(esito, 'make install', 'make')
    return
  }
  if (DEL_SISTEMA.has(nome)) {
    const sotto = argomenti.find((a) => !a.startsWith('-'))
    const azioni = DEL_SISTEMA.get(nome)
    if (azioni.includes(sotto)) {
      if (nome === 'cargo') { const r = valoreDi(argomenti, [], ['--root']); if (r !== undefined) { metti(r, { cartella: true }); return } }
      if (nome === 'gem') { const r = valoreDi(argomenti, ['-i'], ['--install-dir']); if (r !== undefined) { metti(r, { cartella: true }); return } }
      globale(esito, `${nome} ${sotto ?? ''}`.trim(), nome)
    }
  }
  if (nome === 'pacman' && argomenti.some((a) => /^-[A-Za-z]*[SRU]/u.test(a))) globale(esito, 'pacman', 'pacman')
}

/** git: `-C D`, `--git-dir`, `--work-tree` con un sotto-comando che scrive; `clone`, `init`, `worktree add`, `config --global`. */
function leggiGit(argomenti, metti, ctx, qui, esito) {
  let i = 0
  const cartelle = []
  /* lavoro 06g: le chiavi che avviano un programma, dette per nome (una chiave scritta con una variabile vale come una di loro) */
  const daCarta = (k) => { const chiave = String(k ?? '').split('=')[0]; if (CHIAVI_DA_CARTA.test(chiave) || ESPANDE.test(chiave)) esito.chiaviDiGit.push(chiave) }
  for (; i < argomenti.length; i += 1) {
    const a = argomenti[i]
    if (a === '-C') { cartelle.push(argomenti[++i]); continue }
    if (a === '-c' || a === '--config-env') { daCarta(argomenti[++i]); continue }
    if (a.startsWith('--config-env=')) { daCarta(a.slice(13)); continue }
    if (a === '--namespace' || a === '--exec-path') { i += 1; continue }
    const dir = /^--(?:git-dir|work-tree)(?:=(.*))?$/su.exec(a)
    if (dir) { cartelle.push(dir[1] ?? argomenti[++i]); continue }
    if (a.startsWith('-')) continue
    break
  }
  /* `git -C a -C b`: ogni -C relativo si legge dal precedente */
  let base = qui
  const assolute = []
  for (const c of cartelle) {
    if (c === undefined || c === null) { assolute.push(null); continue }
    const nuova = base === null ? null : cartellaDopo(c, ctx, base)
    assolute.push(nuova)
    base = nuova
  }
  const sotto = argomenti[i]
  const resto = argomenti.slice(i + 1)
  if (sotto === undefined) return
  const dove = cartelle.length ? base : qui
  const mettiDa = (s, opzioni) => { if (dove === null) { esito.illeggibili.push({ scritto: `git -C ${cartelle.join(' ')}`, come: 'git' }); return } aggiungi(s, { come: 'git', ...opzioni }, ctx, dove, esito) }
  if (sotto === 'config') {
    /* lavoro 06g: rinominare una sezione o aprire il file nell'editor può scrivere qualunque chiave (git-config.adoc:95, :101) */
    const operandi = operandiPosix(resto, ['-f', '--file', '--blob', '--type', '--default', '--comment', '--value'])
    const intera = resto.find((a) => /^(?:--edit|-e|--rename-section)$/u.test(a)) ?? (/^(?:edit|rename-section)$/u.test(operandi[0] ?? '') ? operandi[0] : undefined)
    if (intera !== undefined) esito.chiaviDiGit.push(`config ${intera.replace(/^-+/u, '')}`)
    const legge = resto.some((a) => /^--(?:get|get-all|get-regexp|get-urlmatch|list|show-origin|show-scope|name-only)$|^-l$/u.test(a)) || resto.filter((a) => !a.startsWith('-')).length < 2 && !resto.some((a) => /^--(?:unset|unset-all|remove-section|rename-section|add|replace-all|edit)$|^-e$/u.test(a))
    if (legge) return
    daCarta(/^(?:set|unset)$/u.test(operandi[0] ?? '') ? operandi[1] : operandi[0])
    const file = valoreDi(resto, ['-f'], ['--file'])
    if (file !== undefined) { mettiDa(file); return }
    if (resto.includes('--global')) { metti(ctx.p.join(ctx.home || '~', '.gitconfig')); return }
    if (resto.includes('--system')) { globale(esito, 'git config --system', 'git'); return }
    if (cartelle.length) mettiDa('.', { cartella: true })
    return
  }
  if (sotto === 'clone') {
    const operandi = operandiPosix(resto, ['-o', '--origin', '-b', '--branch', '-u', '--upload-pack', '--reference', '--reference-if-able', '--separate-git-dir', '--depth', '--shallow-since', '--shallow-exclude', '-j', '--jobs', '-c', '--config', '--filter', '--template', '--server-option', '--bundle-uri'])
    const destinazione = operandi[1] ?? (operandi[0] ? operandi[0].replace(/[\\/]+$/u, '').split(/[\\/:]/u).pop().replace(/\.git$/u, '') : null)
    if (destinazione) mettiDa(destinazione, { cartella: true })
    resto.forEach((a, j) => { if (a === '-c' || a === '--config') daCarta(resto[j + 1]); else if (/^--config=/u.test(a)) daCarta(a.slice(9)) })
    const separata = valoreDi(resto, [], ['--separate-git-dir'])
    if (separata !== undefined) mettiDa(separata, { cartella: true })
    return
  }
  if (sotto === 'init') { const operandi = operandiPosix(resto, ['-b', '--initial-branch', '--template', '--separate-git-dir', '--object-format', '--shared']); mettiDa(operandi[0] ?? '.', { cartella: true }); return }
  if (sotto === 'worktree' && resto[0] === 'add') { const operandi = operandiPosix(resto.slice(1), ['-b', '-B', '--reason']); if (operandi[0]) mettiDa(operandi[0], { cartella: true }) }
  if (sotto === 'archive' || sotto === 'format-patch' || sotto === 'bundle' || sotto === 'diff') {
    const o = valoreDi(resto, ['-o'], ['--output', '--output-directory'])
    if (o !== undefined) mettiDa(o, { cartella: sotto === 'format-patch' })
    if (sotto === 'bundle' && resto[0] === 'create' && resto[1]) mettiDa(resto[1])
    if (sotto !== 'worktree') return
  }
  if (GIT_CHE_LEGGE.has(sotto)) return
  if ((sotto === 'branch' || sotto === 'tag' || sotto === 'remote' || sotto === 'stash' && resto[0] === 'list') && resto.every((a) => /^-(?:a|r|l|v|vv|-list|-all|-remotes|-verbose)$/u.test(a))) return
  if (cartelle.length) mettiDa('.', { cartella: true })
}

/** npm, pnpm, yarn, bun: le installazioni globali scrivono fuori; `--prefix D`, `-C D`, `--cwd D` portano il lavoro in D. */
function leggiNpm(nome, argomenti, metti, esito) {
  const altrove = valoreDi(argomenti, nome === 'pnpm' ? ['-C'] : [], ['--prefix', '--cwd', '--dir'])
  const sotto = argomenti.find((a) => !a.startsWith('-') && a !== altrove)
  const globaleScritto = argomenti.some((a) => a === '-g' || a === '--global' || a === '--location=global' || a === '--global=true')
  if (nome === 'yarn' && sotto === 'global' && /^(?:add|remove|upgrade)$/u.test(argomenti[argomenti.indexOf('global') + 1] ?? '')) { globale(esito, 'yarn global', nome); return }
  if (nome === 'npm' && sotto === 'config' && /^(?:set|delete|edit|fix)$/u.test(argomenti[argomenti.indexOf('config') + 1] ?? '')) {
    if (!argomenti.some((a) => a === '--location=project' || a === '-L=project')) metti('~/.npmrc')
    return
  }
  if (!INSTALLA.has(sotto ?? '')) return
  if (altrove !== undefined) { metti(altrove, { cartella: true }); return }
  if (globaleScritto || (nome === 'npm' && (sotto === 'link' || sotto === 'ln') && argomenti.filter((a) => !a.startsWith('-')).length === 1)) globale(esito, `${nome} ${sotto} -g`, nome)
}

/**
 * pip: dentro un ambiente del progetto (l'eseguibile scritto con il suo percorso, un `activate` nello stesso testo, `VIRTUAL_ENV` del
 * servente) scrive lì; `-t/--target`, `--prefix`, `--root` dove dicono; `--user` e un pip del sistema scrivono fuori (forma §3: nessuna
 * fonte lo esenta, quindi chiede).
 */
function leggiPip(eseguibile, argomenti, metti, ctx, qui, esito) {
  const sotto = argomenti.find((a) => !a.startsWith('-'))
  if (sotto === 'download' || sotto === 'wheel') { const d = valoreDi(argomenti, sotto === 'download' ? ['-d'] : ['-w'], sotto === 'download' ? ['--dest'] : ['--wheel-dir']); metti(d ?? '.', { cartella: true }); return }
  if (sotto !== 'install' && sotto !== 'uninstall') return
  if (argomenti.includes('--dry-run')) return
  const dove = valoreDi(argomenti, ['-t'], ['--target', '--prefix', '--root'])
  if (dove !== undefined) { metti(dove, { cartella: true }); return }
  if (argomenti.includes('--user')) { globale(esito, 'pip install --user', 'pip'); return }
  if (/[\\/]/u.test(eseguibile)) { const e = bersaglioAssoluto(eseguibile, ctx, qui); if (e) { metti(ctx.p.dirname(ctx.p.dirname(e)), { cartella: true }); return } }
  if (typeof ctx.ambientePython === 'string') { metti(ctx.ambientePython, { cartella: true }); return }
  const daServente = Object.entries(ctx.ambiente ?? {}).find(([k]) => k === 'VIRTUAL_ENV')?.[1]
  if (typeof daServente === 'string' && daServente !== '') { metti(daServente, { cartella: true }); return }
  globale(esito, `pip ${sotto}`, 'pip')
}

/*
 * Riga 252, elenco chiuso (decisione 220): vero solo se OGNI comando semplice è un comando che legge soltanto, con opzioni ammesse.
 *   Tutto il resto (un comando ignoto, uno script, un interprete, una variabile, una sostituzione, un glob dove un'opzione scrive) è
 *   «dubbio». Le redirezioni le misura `scrittureDelComando`. Come Codex (`execpolicy/examples/example.codexpolicy:17-52`: `ls`, `cat`,
 *   `head` passano, `cp` chiede) e Claude Code (`CHANGELOG.md:8841`: `find -exec`/`-delete` non sono più letture; `:6893`: certe opzioni
 *   di `file` chiedono; `:3635`: un glob negli argomenti chiede). Due letture (con e senza la barra rovescia come fuga): devono dire sì tutte e due.
 * ⛔⛔ 0.2.6, giro 3 (giudice v3134 punto 1): l'elenco è di cose AMMESSE anche per le opzioni. Ogni programma dice le sue: brevi, brevi
 *   col valore, lunghe PER INTERO (Git prende `--open` per `--open-files`: niente confronto per prefisso), switch `/x` di Windows (su
 *   Windows ogni parola che comincia con `/` deve essere in elenco: il sort.exe scrive con `/O`), parametri di PowerShell per intero.
 *   Il resto non è lettura: `@` in testa a una parola o dopo una virgola (sotto-espressione, splat, here-string di PowerShell), `x(`
 *   attaccato, `&` da solo, una redirezione che non va a nul. Come Codex (`powershell_parser.ps1:118-151` e `:158-168`: solo parole
 *   letterali, niente sotto-espressioni, splat, redirezioni, operatori di chiamata), Claude Code (`CHANGELOG.md:1465`: `sort -o` non è
 *   una lettura) e Hermes (`approval/detection/git_options.py:9-10`: un'opzione col valore si porta via la parola dopo).
 */
const elenco = (testo) => testo.split(' ').filter(Boolean)
const lunghe = (testo) => new Map(elenco(testo).map((n) => [`--${n.replace(/=$/u, '')}`, n.endsWith('=')]))
const S = (brevi, valore = '', lunghe_ = '', barre = '', ps = '') => ({ brevi, valore, lunghe: lunghe(lunghe_), barre: elenco(barre), ps: elenco(ps) })
function operandiAmmessi(argomenti, { brevi, valore, lunghe: ammesse, ps }) {
  const operandi = []
  const prendeValore = (i) => i + 1 < argomenti.length && !argomenti[i + 1].startsWith('-') // un valore col trattino si giudica come opzione
  for (let i = 0; i < argomenti.length; i += 1) {
    const a = argomenti[i]
    if (a === '--') { operandi.push(...argomenti.slice(i + 1)); break }
    if (/^-[a-z]/iu.test(a) && ps.includes(a.slice(1).split(':')[0].toLowerCase())) continue
    if (a.startsWith('--')) { const n = a.split('=')[0]; if (!ammesse.has(n)) return null; if (ammesse.get(n) && !a.includes('=') && prendeValore(i)) i += 1; continue }
    if (a.startsWith('-') && a.length > 1) {
      for (let k = 1; k < a.length; k += 1) {
        if (valore.includes(a[k])) { if (k === a.length - 1 && prendeValore(i)) i += 1; break }
        if (!brevi.includes(a[k])) return null
      }
      continue
    }
    operandi.push(a)
  }
  return operandi
}
const TESTA = S('qvz0123456789', 'nc', 'lines= bytes= quiet silent verbose zero-terminated')
const GREP = S('rRnilLcvwxEFGPohHsqIzZaUb', 'eABCmfd', 'recursive dereference-recursive line-number ignore-case files-with-matches files-without-match count invert-match word-regexp line-regexp extended-regexp fixed-strings basic-regexp perl-regexp only-matching no-filename with-filename no-messages quiet silent text null byte-offset include= exclude= exclude-dir= color= colour= max-count= after-context= before-context= context= regexp= file= binary-files=')
const ELENCA = S('laAhRtrSd1FGinsXUcuBQpogk', '', 'all almost-all human-readable recursive reverse directory classify color= sort= time-style= group-directories-first full-time')
const SOMME = S('bctwz', '', 'binary check text tag quiet status strict warn zero')
const LEGGI_PS = S('', '', '', '', 'path literalpath totalcount head first tail last raw encoding readcount delimiter')
const CERCA_PS = S('', '', '', '', 'pattern path literalpath simplematch casesensitive context allmatches notmatch list quiet encoding include exclude')
const FIGLI_PS = S('', '', '', '', 'path literalpath recurse filter include exclude name file directory force depth hidden')
const LOG = S('0123456789pise', 'nSGL', 'oneline graph decorate= all stat shortstat numstat name-only name-status patch no-patch no-merges merges reverse follow first-parent abbrev-commit no-color color= format= pretty= date= since= until= after= before= author= committer= grep= max-count= skip= relative-date summary topo-order date-order full-history left-right cherry-pick boundary source branches tags remotes numbered email')
const SOLA_LETTURA = {
  cat: S('nbAsvETet', '', 'number number-nonblank show-all squeeze-blank show-ends show-tabs show-nonprinting'), head: TESTA, tail: TESTA,
  wc: S('lwcmL', '', 'lines words bytes chars max-line-length'), grep: GREP, egrep: GREP, fgrep: GREP,
  findstr: S('', '', '', '/b /e /l /r /s /i /x /v /n /m /o /p /offline /c: /g: /f: /d: /a:'), nl: S('', 'bnwvsi'), tr: S('cdsCt'), cmp: S('bls', 'in'), comm: S('123'),
  cut: S('sz', 'bcdf', 'complement only-delimited bytes= characters= delimiter= fields='), stat: S('Lft', 'c', 'format= printf= dereference terse'),
  diff: S('uNqwbBiyrcpEaTs', 'UC', 'unified= brief recursive side-by-side ignore-all-space ignore-space-change ignore-blank-lines ignore-case new-file color= text'),
  du: S('shacbkmxL', 'd', 'max-depth= summarize human-readable all total apparent-size'), ls: ELENCA, dir: { ...ELENCA, barre: elenco('/s /b /w /p /q /x /l /n /c /r /4 /a /o /ad /a-d /a: /o: /t:') },
  pwd: S('LP'), echo: S('neE'), printf: S(''), type: S(''), true: S(''), md5sum: SOMME, sha1sum: SOMME, sha256sum: SOMME, sha512sum: SOMME,
  basename: S('az', 's', 'multiple suffix= zero'), dirname: S('z', '', 'zero'), cd: S('LPe', '', '', '/d'),
  realpath: S('emLPqsz', '', 'canonicalize-existing canonicalize-missing logical physical quiet strip no-symlinks zero relative-to= relative-base='),
  'get-content': LEGGI_PS, gc: LEGGI_PS, 'select-string': CERCA_PS, sls: CERCA_PS, 'get-childitem': FIGLI_PS, gci: FIGLI_PS,
  'measure-object': S('', '', '', '', 'line word character sum average maximum minimum property ignorewhitespace'), 'set-location': S('', '', '', '', 'path literalpath'), sl: S('', '', '', '', 'path literalpath'),
  /* giro 4 della cura (rilettura avversaria, punto 3): `… | Select-Object -First 3` e `pushd A && dir` solo leggono */
  'select-object': S('', '', '', '', 'first last skip skiplast index unique property excludeproperty expandproperty'),
  pushd: S('', '', '', ''), popd: S(''), 'push-location': S('', '', '', '', 'path literalpath stackname'), 'pop-location': S('', '', '', '', 'stackname'),
  sort: S('bdfghiMnRrsuVcCz', 'ktS', 'ignore-leading-blanks dictionary-order ignore-case general-numeric-sort ignore-nonprinting month-sort human-numeric-sort numeric-sort random-sort reverse version-sort check stable unique zero-terminated key= field-separator= buffer-size=', '/r'),
  uniq: S('cdDiuz', 'fsw', 'count repeated all-repeated ignore-case unique zero-terminated skip-fields= skip-chars= check-chars='),
  find: S('', '', '', '/i /v /c /n /off /offline', 'name iname path ipath type maxdepth mindepth size mtime mmin newer empty print print0 not o a and or regex iregex wholename readable l h p'),
  sed: S('nEr', '', 'quiet silent'),
  rg: S('niwlcvFSsuLHNoUPxqI', 'ABCmeMtTgf', 'line-number ignore-case smart-case case-sensitive word-regexp files-with-matches files-without-match count invert-match fixed-strings hidden no-ignore follow no-heading heading with-filename no-filename only-matching vimgrep json files multiline pcre2 type= type-not= glob= iglob= max-count= max-columns= context= after-context= before-context= regexp= color= sort= sortr= stats max-depth= null trim column no-line-number'),
}
const GIT_SOLA_LETTURA = {
  status: S('sbvz', 'u', 'short branch porcelain= long verbose ignored untracked-files= show-stash ahead-behind no-ahead-behind renames no-renames'), log: LOG, show: LOG, shortlog: LOG,
  diff: S('pwbRuzaW', 'UM', 'stat shortstat numstat name-only name-status cached staged no-color color= word-diff= ignore-all-space ignore-space-change ignore-blank-lines ignore-cr-at-eol unified= check summary exit-code quiet minimal patience histogram diff-filter= no-renames find-renames relative merge-base raw no-prefix text full-index'),
  blame: S('wselfntp', 'LMC', 'porcelain line-porcelain incremental show-email show-name show-number root date= reverse'),
  'ls-files': S('cdmoisukvtz', 'xX', 'cached deleted modified others ignored stage unmerged killed exclude-standard full-name error-unmatch directory no-empty-directory eol exclude= exclude-from= recurse-submodules'),
  'rev-parse': S('q', '', 'show-toplevel abbrev-ref git-dir git-common-dir absolute-git-dir verify short= is-inside-work-tree is-inside-git-dir is-bare-repository show-prefix show-cdup symbolic-full-name symbolic quiet all branches tags'),
  grep: S('nilLcvwxEFPhHIaozpW0123456789', 'eABCfm', 'line-number ignore-case files-with-matches files-without-match count invert-match word-regexp full-name extended-regexp fixed-strings perl-regexp basic-regexp cached untracked recurse-submodules heading break show-function function-context no-color color= max-depth= context= after-context= before-context= and or not all-match only-matching column null quiet exclude-standard text max-count='),
  describe: S('', '', 'tags always abbrev= dirty long exact-match all match= exclude= contains first-parent candidates='),
}
export const __regoleDiSolaLettura = Object.freeze({ programmi: SOLA_LETTURA, git: GIT_SOLA_LETTURA }) // per la prova di proprietà
const GREP_NUM = new RegExp(`^-[${GREP.brevi}]*\\d+[${GREP.brevi}]*$`, 'u') // GNU grep: cifre fra opzioni senza valore = contesto (`-in1`, `-1n`, `-c1`)
const SENZA_GLOB = new Set(['sort', 'uniq', 'find', 'sed', 'rg', 'git']) // un glob può diventare un'opzione che scrive (`-o…`)
const DOPO = { uniq: (o) => o.length <= 1, sed: (o) => /^(?:\d+|\$)(?:,(?:\d+|\$))?p$/u.test(o[0] ?? '') }
const ESPANDE = /\$[\w{(]|`|%[^%\s]+%/u
/* Via B della cura 0.2.7 (giudice v3217, terzo giro ROSSO): `git -C D`, `--git-dir`, `--work-tree` NON sono letture, come su 7165b06c4 (la
   carta «fuori dal progetto», il rifiuto della Sola lettura): il nucleo non apre più il deposito che colpiscono (il controllo stesso, su un
   clone parziale, faceva partire il suo uploadpack). */
const barraAmmessa = (a, barre) => { const b = a.toLowerCase(); return barre.some((x) => (x.endsWith(':') ? b.startsWith(x) : b === x)) }
function unComandoCheLegge(comando, windows) {
  if (comando.sfondo || comando.some((w) => w.gruppo !== undefined || w.sostituzione || ESPANDE.test(w.testo) || /[@!+*?]\(/u.test(w.testo))) return false
  const { parole: resto, bersagli } = staccaRedirezioni(comando)
  if (!bersagli.every((b) => DISPOSITIVO.test(b))) return false
  const parole = []
  for (let i = 0; i < resto.length; i += 1) {
    if (/^\d*<$/u.test(resto[i].testo)) { i += 1; continue }
    if (!/^\d*<[^<>(&]/u.test(resto[i].testo)) parole.push(resto[i].testo)
  }
  if (parole.length === 0) return true
  const nome = parole[0].toLowerCase().replace(/\.exe$/u, '')
  const git = nome === 'git'
  const s = git ? (Object.hasOwn(GIT_SOLA_LETTURA, parole[1] ?? '') ? GIT_SOLA_LETTURA[parole[1]] : null) : (Object.hasOwn(SOLA_LETTURA, nome) ? SOLA_LETTURA[nome] : null)
  const argomenti = parole.slice(git ? 2 : 1)
  if (s === null || (SENZA_GLOB.has(nome) && parole.some((p) => GLOB.test(p)))) return false
  if (windows && argomenti.some((a) => /^\/./u.test(a) && !barraAmmessa(a, s.barre))) return false
  const operandi = operandiAmmessi(s === GREP ? argomenti.map((a) => (GREP_NUM.test(a) ? a.replace(/\d+/u, '') : a)).filter((a) => a !== '-') : argomenti, s)
  return operandi !== null && (Object.hasOwn(DOPO, nome) ? DOPO[nome](operandi) : true)
}
/*
 * ⛔⛔ 0.2.6, giro 2 (giudice v3126 punto 1): le due letture di sempre seguono gli apici di POSIX, ma cmd.exe, la shell vera dei comandi
 *   su Windows (`shellDeiComandi`: `shell: true` = ComSpec), non tratta `'` come apice: `echo ' & git clean -fx & echo '` era «un echo»
 *   e cmd ne esegue tre. Ora il testo si legge ANCHE con gli apici di ogni shell che può eseguirlo (Windows: cmd, PowerShell se ComSpec
 *   è lei, bash; altrove bash, dove `$'\''` tiene l'apice), come `leggiTesto` qui sopra: basta UNA lettura con un comando fuori elenco e
 *   non è sola lettura. PowerShell prende per apici e trattini anche ‘ ’ ‚ ‛ “ ” „ – — ―, che il lettore non conosce: su Windows un testo
 *   che ne ha uno non è sola lettura. Come Codex (`codex-rs/shell-command/src/command_safety/powershell_tree_sitter.rs:18-26`, chiude
 *   su quegli stessi caratteri) e Hermes (`approval/detection/ansi_c.py:1-7`, l'apice di `$'…'` letto come lo legge bash).
 */
const GUSCI_VERI = { win32: ['cmd', 'powershell', 'posix'] }
const ALIAS_DI_POWERSHELL = /[–-―‘-„]/u
export function soloLetture(comando, { piattaforma = process.platform } = {}) {
  const testo = String(comando ?? '')
  if (testo.trim() === '' || /<<|[<>]\(|(?:^|[\s,])@/u.test(testo)) return false // giro 3: `@` fuori dagli apici, in testa o dopo una virgola
  if (piattaforma === 'win32' && ALIAS_DI_POWERSHELL.test(testo)) return false
  try {
    return [true, false, ...(GUSCI_VERI[piattaforma] ?? ['posix'])].every((posix) => { const c = comandiSemplici(senzaDuplicazioni(testo), posix); return c.length > 0 && c.every((x) => unComandoCheLegge(x, piattaforma === 'win32')) })
  } catch { return false }
}

/*
 * ⛔⛔ Cura 0.2.7 (giudice v3208, buco trovato dalla CLI): le letture di git che il nucleo guarda prima di lasciarle passare. Restituisce le
 *   invocazioni di git di un testo che, tolte le opzioni globali e l'ambiente davanti a git, è fatto solo di letture (lo stesso elenco chiuso
 *   di `soloLetture`, le stesse letture di ogni shell); `null` se non lo è (allora decidono i livelli, come prima). Per ognuna:
 *   - `opzioni`: le `-c` della riga, da rigiocare in `git config` (la riga vince sul deposito); mai `-p`/`--paginate`;
 *   - `ambiente`: `GIT_CONFIG_COUNT/KEY_n/VALUE_n` scritti davanti a git;
 *   - `ignoto`: la configurazione non si sa dal testo (un valore con `$`, `%X%` o un backtick; `--exec-path=`; `--config-env`; un'altra
 *     variabile davanti a git, tranne lingua, terminale e `PAGER=cat`; un `set`/`export GIT_*` prima): il nucleo chiede, mai il silenzio;
 *   - `alias`: il sotto-comando non è un comando interno di git né una lettura (un alias della configurazione può eseguire qualunque cosa).
 * ⛔⛔ VIA B (giudice v3217: il terzo giro è stato ROSSO, il controllo stesso apriva il deposito colpito e su un clone parziale ne faceva
 *   partire l'uploadpack in tutti i 7 livelli). Le forme che portano git in un deposito DIVERSO dalla cartella della chat tornano fuori dalle
 *   letture e si comportano esattamente come su 7165b06c4 (la carta «fuori dal progetto», il rifiuto della Sola lettura): `-C`,
 *   `--git-dir`, `--work-tree`, `--bare`, `GIT_DIR=`/`GIT_WORK_TREE=` davanti a git, e un `cd`/`chdir`/`pushd`/`popd`/`Set-Location`/
 *   `Push-Location`/`Pop-Location`/`cd..\x` nella riga ⇒ `null`. Il nucleo non apre mai un altro deposito; resta il cancello della cartella
 *   della chat (ganci, firme, sottomoduli, clone parziale: `programmiDiUnaLettura`), che chiude difetti vecchi.
 *   Come Codex, che ammette da solo solo sequenze di parole semplici (`codex-rs/shell-command/src/bash.rs:22-29`), Hermes, che legge le
 *   opzioni globali col valore prima del sotto-comando (`approval/detection/self_repo_guard.py:53-55`), e Claude Code, per cui `-C`,
 *   `--git-dir`, `GIT_DIR`/`GIT_WORK_TREE` portano git fuori dalla sua cartella (`CHANGELOG.md:7366`).
 */
const GIT_GLOBALI_SEMPLICI = new Set(['--no-pager', '-P', '-p', '--paginate', '--no-replace-objects', '--literal-pathspecs', '--glob-pathspecs', '--noglob-pathspecs', '--icase-pathspecs', '--no-optional-locks', '--no-advice'])
const GIT_GLOBALI_CON_VALORE = new Set(['-c', '--namespace', '--exec-path', '--config-env'])
/* via B: le globali che portano git in un altro deposito (o fanno della cartella un deposito nudo); con loro la riga non è una lettura */
const GIT_GLOBALI_ALTROVE = new Set(['-C', '--git-dir', '--work-tree', '--bare'])
const AMBIENTE_DEL_BERSAGLIO = /^(?:GIT_CONFIG_COUNT|GIT_CONFIG_(?:KEY|VALUE)_\d+)$/u
const AMBIENTE_ALTROVE = /^(?:GIT_DIR|GIT_WORK_TREE)$/u
const AMBIENTE_INNOCUO = /^(?:LANG|LANGUAGE|LC_[A-Z]+|TZ|TERM|NO_COLOR|GIT_OPTIONAL_LOCKS|GIT_TERMINAL_PROMPT)$/u
/* `git --list-cmds=builtins` (Git 2.55): un alias con uno di questi nomi git lo ignora */
const GIT_INTERNI = new Set(('add am annotate apply archive backfill bisect blame branch bugreport bundle cat-file check-attr check-ignore check-mailmap check-ref-format checkout checkout-index cherry cherry-pick clean clone column commit commit-graph commit-tree config count-objects credential describe diagnose diff diff-files diff-index diff-pairs diff-tree difftool fast-export fast-import fetch fetch-pack fmt-merge-msg for-each-ref for-each-repo format-patch fsck gc grep hash-object help history hook index-pack init init-db interpret-trailers last-modified log ls-files ls-remote ls-tree mailinfo mailsplit maintenance merge merge-base merge-file merge-index merge-tree mktag mktree multi-pack-index mv name-rev notes pack-objects pack-refs patch-id prune prune-packed pull push range-diff read-tree rebase receive-pack reflog refs remote repack replace replay repo rerere reset restore rev-list rev-parse revert rm send-pack shortlog show show-branch show-index show-ref sparse-checkout stage stash status stripspace switch symbolic-ref tag unpack-file unpack-objects update-index update-ref update-server-info upload-archive upload-pack var verify-commit verify-pack verify-tag version whatchanged worktree write-tree').split(' '))
/* Giro 2 (GIALLO del revisore, costo zero in carte): un git in sottofondo (`&`, che in cmd è «poi») e un git che scrive l'uscita in un file
   (`> out.txt`) si guardano come gli altri: la risposta aggiunge al massimo la carta di un deposito con un programma. */
function unGitInLettura(comando, windows) {
  if (comando.some((w) => w.gruppo !== undefined || w.sostituzione || /[@!+*?]\(/u.test(w.testo))) return null
  const { parole: resto } = staccaRedirezioni(comando)
  const parole = []
  for (let i = 0; i < resto.length; i += 1) {
    if (/^\d*<$/u.test(resto[i].testo)) { i += 1; continue }
    if (!/^\d*<[^<>(&]/u.test(resto[i].testo)) parole.push(resto[i])
  }
  let k = 0
  while (k < parole.length && /^[A-Za-z_]\w*=/u.test(parole[k].testo)) k += 1
  if (k === parole.length || parole[k].testo.toLowerCase().replace(/\.exe$/u, '') !== 'git') return k === 0 && unComandoCheLegge(comando, windows) ? true : null
  const inv = { opzioni: [], ambiente: {}, ignoto: false }
  for (const w of parole.slice(0, k)) {
    const [nome, valore] = [w.testo.slice(0, w.testo.indexOf('=')), w.testo.slice(w.testo.indexOf('=') + 1)]
    if (AMBIENTE_ALTROVE.test(nome)) return null // via B: `GIT_DIR=x git status` come su 7165b06c4
    if (AMBIENTE_DEL_BERSAGLIO.test(nome) && !ESPANDE.test(valore)) inv.ambiente[nome] = valore
    else if (!AMBIENTE_INNOCUO.test(nome) && !(/^(?:GIT_)?PAGER$/u.test(nome) && /^(?:cat)?$/u.test(valore))) inv.ignoto = true
  }
  let i = k + 1
  for (; i < parole.length; i += 1) {
    const a = parole[i].testo
    if (GIT_GLOBALI_SEMPLICI.has(a)) continue
    const unita = /^(--[a-z-]+)=([\s\S]*)$/u.exec(a)
    const nome = unita ? unita[1] : a
    if (GIT_GLOBALI_ALTROVE.has(nome)) return null // via B: `git -C D`, `--git-dir`, `--work-tree`, `--bare` come su 7165b06c4
    if (nome === '--exec-path' && !unita) continue // senza valore stampa la cartella e basta
    if (!GIT_GLOBALI_CON_VALORE.has(nome)) break
    const valore = unita ? unita[2] : parole[++i]?.testo
    if (valore === undefined) return null
    if (nome === '--exec-path' || nome === '--config-env' || ESPANDE.test(valore)) inv.ignoto = true
    else if (nome === '-c') inv.opzioni.push('-c', valore)
  }
  const sotto = parole[i]?.testo
  if (sotto === undefined || sotto.startsWith('-')) return null
  /* rumore (decisione 375): `storia` = la lettura guarda solo commit e riferimenti, mai i file dell'albero (i filtri clean/process non partono) */
  if (unComandoCheLegge(Object.assign([{ testo: 'git' }, ...parole.slice(i)], { sfondo: false }), windows)) return /^(?:log|show|shortlog|rev-parse)$/u.test(sotto) ? { ...inv, storia: true } : inv
  return /^[a-z0-9][\w.-]*$/iu.test(sotto) && !GIT_INTERNI.has(sotto.toLowerCase()) ? { ...inv, alias: sotto.toLowerCase() } : null
}
export function invocazioniDiGitInLettura(comando, { piattaforma = process.platform } = {}) {
  const testo = String(comando ?? '')
  if (!/\bgit\b/iu.test(testo) || /<<|[<>]\(|(?:^|[\s,])@/u.test(testo) || (piattaforma === 'win32' && ALIAS_DI_POWERSHELL.test(testo))) return null
  const viste = new Map()
  const windows = piattaforma === 'win32'
  try {
    for (const posix of [true, false, ...(GUSCI_VERI[piattaforma] ?? ['posix'])]) {
      const comandi = comandiSemplici(senzaDuplicazioni(testo), posix)
      if (comandi.length === 0) return null
      let ambienteIgnoto = false
      for (const c of comandi) {
        if (cambiaCartella(c)) return null // via B: git dopo un cd colpisce un altro deposito, come su 7165b06c4 (`comandoCheSoloLegge`)
        /* giro 2: `set GIT_DIR=…&& git status` (cmd), `export GIT_DIR=…; git status` (bash): configurazione ignota, la carta chiede */
        const parole = staccaRedirezioni(c).parole.map((w) => w.testo)
        if (/^(?:set|export)$/iu.test(parole[0] ?? '') && parole.length > 1 && parole.slice(1).every((p) => /^"?GIT_\w*=/iu.test(p))) { ambienteIgnoto = true; continue }
        const letto = unGitInLettura(c, windows)
        if (letto === null) return null
        if (letto !== true) { const v = ambienteIgnoto ? { ...letto, ignoto: true } : letto; viste.set(JSON.stringify(v), v) }
      }
    }
  } catch { return null }
  return viste.size ? [...viste.values()] : null
}
/* Un comando che cambia cartella: `cd`/`chdir`/`pushd`/`popd`/`Set-Location`/`sl`/`Push-Location`/`Pop-Location`, e il `cd..\x` attaccato di cmd
   (giro 2, GIALLO: `chdir` e `pushd` prima sfuggivano). Via B: la riga non è più una lettura per il cancello di git. */
function cambiaCartella(comando) {
  const nome = staccaRedirezioni(comando).parole[0]?.testo ?? ''
  return /^(?:cd|chdir|pushd|popd|set-location|sl|push-location|pop-location)$/iu.test(nome) || /^(?:cd|chdir)[.\\/]/iu.test(nome)
}
/* 22/12/2026: due pezzi del pavimento (`pavimento-comandi.mjs`, già al suo tetto di righe) che dicono DOVE cancella un `rm` e che cosa
   avvia un `find -exec`. Le regole restano là e arrivano come argomento, così i due moduli non si importano a vicenda:
   `giudica(comando)` è il pavimento con le opzioni della chiamata, `cita` rimette le virgolette, `domanda` è il suo «non so».
   `argomenti` sono le parole già lette: `v` il valore, `raw` il testo, `nl`/`cv` se il valore non si sa. Esito: il verdetto o null. */
/* `rm -rf x /`, `parallel rm -rf ::: /`: la regola di sempre guarda solo il primo percorso; gli altri li prendeva il controllo del runtime,
   e solo col progetto sullo stesso disco di Node. Ogni percorso di sistema si giudica da solo. */
export function pavimentoDeiPercorsiDiRm(argomenti, { diSistema, cita, giudica, domanda }) {
  const fissi = argomenti.filter((a) => !a.nl && !a.cv)
  const percorsi = fissi.filter((a) => !a.v.startsWith('-'))
  if (percorsi.length < 2) return null
  const daGiudicare = new Set(percorsi.filter((a) => diSistema.test(a.v)).map((a) => (a.v.startsWith('~') ? a.raw : cita(a.v))))
  if (daGiudicare.size > 32) return domanda
  const opzioni = fissi.filter((a) => /^-./u.test(a.v)).map((a) => cita(a.v)).join(' ')
  for (const percorso of daGiudicare) {
    const r = giudica(`rm ${opzioni} ${percorso}`)
    if (r) return r
  }
  return null
}
/* G18-2 (V3): find -exec/-execdir/-ok/-okdir PROG ... ; o + passa solo se PROG con i suoi argomenti fissi passa da solo. */
export function pavimentoDeiProgrammiDiFind(argomenti, { cita, giudica, domanda }) {
  for (let i = 0; i < argomenti.length; i++) {
    if (argomenti[i].nl || !/^-(?:exec(?:dir)?|ok(?:dir)?)$/u.test(argomenti[i].v)) continue
    let fine = argomenti.findIndex((a, x) => x > i && !a.nl && (a.v === ';' || a.v === '+'))
    if (fine < 0) fine = argomenti.length
    const prog = argomenti.slice(i + 1, fine)
    if (!prog.length || prog.some((a) => a.nl || a.cv)) return domanda
    const r = giudica(prog.map((a) => cita(a.v)).join(' '))
    if (r) return r
    i = fine
  }
  return null
}
