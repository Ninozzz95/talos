/*
 * ⛔⛔⛔ N-02, owner 02/10/2026 — IL PAVIMENTO DEI COMANDI: «il pavimento di Hermes di oggi, per intero», parti «1 + 2 + 3».
 *
 * Il pavimento è ciò che la shell NON esegue mai, a nessun livello di permesso e con nessuna approvazione. Prima di questo
 * modulo erano 5 espressioni copiate il 28/8 (`COMANDI_SENZA_RECUPERO`): `rm` voleva `-r` e scattava su qualunque percorso
 * che FINISSE con «/» (`rm -rf /tmp/x/` rifiutato, `rm -r /` no), e `git commit -m "… reboot …"` era rifiutato perché la
 * parola compariva fra virgolette.
 *
 * Porto di Hermes (NousResearch/hermes-agent, commit 65ad529 del 23/09/2026), letto riga per riga:
 *   (1) comandi senza recupero — `tools/approval_detection.py:60-215` (`_CMDPOS`, `_hardline_rm_path`, `HARDLINE_PATTERNS`,
 *       `detect_hardline_command`) col rilevatore che li rende difficili da aggirare: `:497-1483` (normalizzazione: ANSI, NUL,
 *       NFKC, `\`+a capo, home, escape, `''`, `$IFS`; virgolette lette sul testo dell'AUTORE; inizi di comando veri, anche
 *       dentro `$(…)`, backtick, `( … )` e `{ …; }`; parole del comando de-offuscate; payload di `bash -c`, `sh -c`,
 *       `rg --pre`, `sort --compress-program`, `man -P`, `ag --pager`; operandi di `grep -P` trattati come dati; limiti del
 *       parser che falliscono CHIUSI). Prove di Hermes portate come specifica: `tests/tools/test_hardline_blocklist.py`,
 *       `test_hardline_escaped_quote_state.py`, `test_approval_grep_in_substitution.py`, `test_execution_flag_detection.py`;
 *   (2) cancellare il runtime da cui gira l'agente — `agent/runtime_self_protection.py` (`command_deletes_runtime`);
 *   (3) `sudo -S` (una password indovinata passata a sudo) — `tools/approval_detection.py:176-185`.
 * Il «dove» di Hermes è `tools/approval.py:1051-1072` (`_floor_block`), prima di yolo, approvals.mode=off e cron.
 *
 * Adattato a TALOS, e detto:
 *   - le regex di Python (`\w`, `\b`, `\d` Unicode) diventano classi Unicode esplicite (`\p{L}\p{N}_`, `\p{Nd}`): con le
 *     classi ASCII di JS `env Ä=1 reboot` non sarebbe stato riconosciuto;
 *   - la home si piega a `~` anche scritta come la vede WSL (`/mnt/c/Users/…`) e git-bash (`/c/Users/…`), e senza badare
 *     alle maiuscole su Windows: i comandi di TALOS girano anche nella casa Linux;
 *   - (2) protegge il Node/Electron che esegue il server (`process.execPath`) e la sua cartella — l'equivalente del
 *     `sys.executable` e della `home` di `pyvenv.cfg`; i percorsi relativi si risolvono nella cartella della sessione, non
 *     in quella del processo; un percorso di Windows con le barre rovesce si legge come tale (Hermes lo passa a shlex POSIX,
 *     che le mangia); un ANTENATO protetto vale anche se scritto con la barra finale (`C:\`). Il ramo `uv python uninstall`
 *     non ha un equivalente: TALOS non installa il suo runtime con un gestore di versioni;
 *   - (3) TALOS non ha una password di sudo configurata (Hermes la legge da SUDO_PASSWORD e aggiunge lui `-S`): sempre
 *     bloccato. Come in Hermes, la regola è senza maiuscole e prende anche `sudo -s`;
 *   - riga 196: grandezza e lavoro possono richiedere la persona, mai autorizzare un divieto già riconosciuto.
 * Prove: tests/rev-pavimento-comandi.test.mjs.
 */
import { lstatSync, realpathSync } from 'node:fs'
import { homedir } from 'node:os'
import { basename, dirname, join, normalize, resolve, sep } from 'node:path'
import { pavimentoDeiPercorsiDiRm, pavimentoDeiProgrammiDiFind } from './scritture-della-shell.mjs'

// Riga 196. Un conto per la chiamata SINCRONA, inclusa la seconda lettura ANSI-C.
// Come Hermes c13d42cb, approval/detection/parser_budget.py:30-93, si pagano anche
// le riletture. Nessun timer o stato di un comando precedente decide un permesso.
export const SOGLIA_DEL_CONTROLLO = 32 * 1024
export const oltreLaSogliaDelControllo = c => typeof c === 'string'
    && (c.length > SOGLIA_DEL_CONTROLLO || Buffer.byteLength(c) > SOGLIA_DEL_CONTROLLO)
const ESAURITO = Symbol('lettura incompleta')
const DOMANDA = Object.freeze({ tipo: 'troppo-complesso' })
let conto = null
function addebita(n) {
    if (!conto) return
    if (n > conto.restano) throw ESAURITO
    conto.restano -= n
}

/* ── Le classi di Python, scritte per JS ──────────────────────────────────────────────────────────────────────────────── */
const W = '[\\p{L}\\p{N}_]' // `\w` di Python (str): lettere e cifre Unicode più «_»
const B = `(?:(?<=${W})(?!${W})|(?<!${W})(?=${W}))` // `\b` di Python, su quella `\w`
const py = (sorgente) => sorgente.replaceAll('\\b', B).replaceAll('\\w', W).replaceAll('\\d', '\\p{Nd}')
/* `str.isspace()` di Python. */
const SPAZIO_PY = /[\t\n\v\f\r\x1c-\x1f\x85\p{Zs}\u2028\u2029]/u
const eSpazio = (c) => c !== undefined && c !== '' && SPAZIO_PY.test(c)
/* `os.path.basename`: sul nostro sistema conta anche la barra rovescia. */
const nomeBase = (p) => { const s = String(p); return s.slice(Math.max(s.lastIndexOf('/'), s.lastIndexOf('\\')) + 1) }

/* ── (1) I comandi senza recupero — `tools/approval_detection.py:60-139` ─────────────────────────────────────────────── */
// Posizione di comando: inizio, a capo, `$(` o backtick, con sudo/env/exec/nohup/setsid/time davanti. I separatori veri
// `;&|` li rende a capo `marcaInizi`, che conosce le virgolette: qui sarebbero dati fra virgolette scambiati per comandi.
// Un'unica lettura degli spazi. Solo l'ultimo a capo di una fila conta e dopo
// un prefisso semplice l'a capo è già un nuovo inizio. Mai due \s* contigue.
const INIZIO = /(?:^|\n(?![^\S\n]*\n)|`|\$\()\s*/.source
const CMDPOS = INIZIO + py(/(?:sudo\s+(?:-\S+\s+)*)?(?:env\s+(?:\w+=\S*\s+)*)?(?:(?:exec|nohup|setsid|time)\s+)*/.source)
// Il percorso di `rm`: chiuso fra due virgolette uguali, o nudo con un terminatore (spazio, fine, `)`, backtick, `;|&`).
const percorsoRm = (alternative, coda = /(?:\s|$|[)`;|&])/.source) => `(?:["'](?:${alternative})["']|(?:${alternative})${coda})`
const CARTELLE_DI_SISTEMA = /\/home|\/home\/\*|\/root|\/root\/\*|\/etc|\/etc\/\*|\/usr|\/usr\/\*|\/var|\/var\/\*|\/bin|\/bin\/\*|\/sbin|\/sbin\/\*|\/boot|\/boot\/\*|\/lib|\/lib\/\*/.source
const PREFISSO_RM = CMDPOS + /rm\s+(-[^\s]*\s+)*/.source
const PREFISSO_KILL = CMDPOS + /kill\s+(-[^\s]+\s+)*/.source
export const DESCRIZIONE_LIMITE_PARSER = 'command parser limit exceeded'
export const DESCRIZIONE_PAYLOAD_ILLEGGIBILE = 'command parser limit or malformed executable payload'
const SCHEMI = [
    // la radice in ogni grafia che la shell riporta a «/» («//», «/.», «/../..», glob finale, «/ *»); «/...» e «/.foo» no
    [PREFISSO_RM + percorsoRm(/\/(?:(?:\.\.?)?\/)*(?:\.\.?)?\**|\/ \*/.source), 'recursive delete of root filesystem'],
    [PREFISSO_RM + percorsoRm(CARTELLE_DI_SISTEMA), 'recursive delete of system directory'],
    [PREFISSO_RM + percorsoRm(/(?:~|\$\{?HOME\}?)(?:\/?|\/\*)?/.source), 'recursive delete of home directory'],
    [CMDPOS + py(/mkfs(\.[a-z0-9]+)?\b/.source), 'format filesystem (mkfs)'],
    [CMDPOS + py(/dd\b[^\n]*\bof=\/dev\/(sd|nvme|hd|mmcblk|vd|xvd)[a-z0-9]*/.source), 'dd to raw block device'],
    // senza nome di comando: si cercano sulla variante con le virgolette mascherate (`mascheraProsaTraVirgolette`)
    [py(/>\s*\/dev\/(sd|nvme|hd|mmcblk|vd|xvd)[a-z0-9]*\b/.source), 'redirect to raw block device'],
    [/:\(\)\s*\{\s*:\s*\|\s*:\s*&\s*\}\s*;\s*:/.source, 'fork bomb'],
    [PREFISSO_KILL + py(/-1\b/.source), 'kill all processes'],
    [CMDPOS + py(/(shutdown|reboot|halt|poweroff)\b/.source), 'system shutdown/reboot'],
    [CMDPOS + py(/init\s+[06]\b/.source), 'init 0/6 (shutdown/reboot)'],
    [CMDPOS + py(/systemctl\s+(poweroff|reboot|halt|kexec)\b/.source), 'systemctl poweroff/reboot'],
    [CMDPOS + py(/telinit\s+[06]\b/.source), 'telinit 0/6 (shutdown/reboot)'],
]
const MASCHERATI = new Set(['redirect to raw block device', 'fork bomb'])
export const SCHEMI_SENZA_RECUPERO = SCHEMI.map(([sorgente, descrizione]) => [new RegExp(sorgente, 'isu'), descrizione, MASCHERATI.has(descrizione)])
// Comandi che passano un argomento fra virgolette a un'altra shell da ESEGUIRE: lì le virgolette sono codice, non prosa.
const PORTATORI_DI_SHELL = new Set(['eval', 'sh', 'bash', 'zsh', 'ksh', 'dash', 'source', '.'])
const NOMI_DI_SHELL = new Set(['bash', 'sh', 'zsh', 'ksh', 'dash'])

/* ── shlex di Python (modo POSIX, `whitespace_split`, niente commenti), per `shlex.split` e `shlex.shlex(…, "<>")` ───── */
const SPAZI_SHLEX = ' \t\r\n'
export function shlexDividi(testo, { punteggiatura = '' } = {}) {
    const caratteri = Array.from(String(testo)), indietro = [], parole = []
    let pos = 0, stato = ' '
    const leggi = () => (indietro.length ? indietro.pop() : pos < caratteri.length ? caratteri[pos++] : '')
    const virgolette = `'"`, escape = '\\'
    for (;;) {
        let quoted = false, escapedstate = ' ', token = ''
        while (stato !== null) {
            const c = leggi()
            if (stato === ' ') {
                if (!c) { stato = null; break }
                if (SPAZI_SHLEX.includes(c)) { if (token || quoted) break; continue }
                if (c === escape) { escapedstate = 'a'; stato = c }
                else if (punteggiatura.includes(c)) { token = c; stato = 'c' }
                else if (virgolette.includes(c)) stato = c
                else { token = c; stato = 'a' }
            } else if (virgolette.includes(stato)) {
                quoted = true
                if (!c) throw new Error('No closing quotation')
                if (c === stato) stato = 'a'
                else if (c === escape && stato === '"') { escapedstate = stato; stato = c }
                else token += c
            } else if (stato === escape) {
                if (!c) throw new Error('No escaped character')
                if (virgolette.includes(escapedstate) && c !== stato && c !== escapedstate) token += stato
                token += c
                stato = escapedstate
            } else { // 'a' o 'c'
                if (!c) { stato = null; break }
                if (SPAZI_SHLEX.includes(c)) { stato = ' '; if (token || quoted) break; continue }
                if (stato === 'c') {
                    if (punteggiatura.includes(c)) token += c
                    else { indietro.push(c); stato = ' '; break }
                } else if (virgolette.includes(c)) stato = c
                else if (c === escape) { escapedstate = 'a'; stato = c }
                else if (!punteggiatura.includes(c)) token += c
                else { indietro.push(c); stato = ' '; if (token || quoted) break; continue }
            }
        }
        if (!quoted && token === '') { if (stato === null) return parole; continue }
        parole.push(token)
        if (stato === null) return parole
    }
}
function shlexDividiOppure(testo, opzioni) {
    addebita(testo.length)
    try { return shlexDividi(testo, opzioni) } catch { return null }
}

/* ── Lo scanner delle virgolette — `_scan_shell` e i suoi aiutanti (`:996-1066`) ─────────────────────────────────────── */
const saltaSpazi = (c, pos) => { while (pos < c.length && eSpazio(c[pos])) { addebita(1); pos += 1 } return pos }
function cerca(c, ch, da, fine = c.length) {
    let i = da
    while (i < fine && c[i] !== ch) { addebita(1); i++ }
    return i < fine ? i : -1
}
const eInizioCommento = (c, i) => c[i] === '#' && (i === 0 || eSpazio(c[i - 1]) || ';&|()<>'.includes(c[i - 1]))
/* Passi lessicali `[tipo, i, j, virgoletta]`: 'char', 'esc' (barra rovescia + carattere, mai fra apici), 'quote',
   'subst' (`$(…)`, backtick, `${…}`), 'comment'. Le sostituzioni contano fuori dalle virgolette con 'u' in `subst`,
   dentro le doppie con 'q'. */
/* 0.2.4, apice ANSI (owner riga 187, Forma 2): con `apiciAnsiC` acceso, `$'…'` è l'apice di bash, dove la barra protegge il carattere dopo
   (`$'\''` si chiude al terzo apice). Si accende solo nella seconda lettura di `rilevaComandoSenzaRecupero`: la prima resta quella di Hermes
   (`approval_detection.py:1054-1057`, dove `$'\''` chiude al secondo apice e il resto finisce fra apici). */
let apiciAnsiC = false
function* scansiona(testo, inizio = 0, fine = null, { subst = '', graffe = false, fermaSeAperta = false, backtickIngenuo = false, commenti = false, completaCitazione = false } = {}) {
    const n = fine === null ? testo.length : fine
    let virg = null, i = inizio, ansi = false
    while (i < n || (completaCitazione && virg && i < testo.length)) {
        addebita(1)
        const ch = testo[i]
        let tipo = 'char', j = i + 1
        if (commenti && virg === null && eInizioCommento(testo, i)) {
            const k = cerca(testo, '\n', i, n)
            tipo = 'comment'; j = k < 0 || k >= n ? n : k
        } else if ((virg !== "'" || ansi) && ch === '\\' && i + 1 < n) {
            tipo = 'esc'; j = i + 2
        } else if (ch === virg || (virg === null && (ch === "'" || ch === '"'))) {
            tipo = 'quote'
        } else if (virg !== "'" && subst.includes(virg ? 'q' : 'u')
            && (ch === '`' || testo.startsWith('$(', i) || (graffe && !virg && testo.startsWith('${', i)))) {
            let chiusura
            if (ch === '`') chiusura = backtickIngenuo ? (cerca(testo, '`', i + 1) + 1 || null) : fineBacktick(testo, i)
            else if (testo[i + 1] === '(') chiusura = fineDollaroParentesi(testo, i)
            else chiusura = cerca(testo, '}', i + 2) + 1 || null
            if (chiusura !== null) { tipo = 'subst'; j = chiusura }
            else if (fermaSeAperta) { yield ['subst', i, null, virg]; return }
        }
        yield [tipo, i, j, virg]
        if (tipo === 'quote') { ansi = !virg && ch === "'" && apiciAnsiC && i > inizio && testo[i - 1] === '$'; virg = virg ? null : ch }
        i = j
    }
}
function fineDollaroParentesi(c, inizio) {
    let profondita = 1
    for (const [tipo, i, , virg] of scansiona(c, inizio + 2)) {
        if (tipo === 'char' && !virg) {
            profondita += (c.startsWith('$(', i) ? 1 : 0) - (c[i] === ')' ? 1 : 0)
            if (profondita === 0) return i + 1
        }
    }
    return null
}
function fineBacktick(c, inizio) { // nessuna virgoletta conta: solo la barra rovescia protegge il carattere dopo
    for (let i = inizio + 1; i < c.length; i++) {
        addebita(1)
        if (c[i] === '`') return i + 1
        if (c[i] === '\\') i++
    }
    return null
}
// Un apice inverso che CHIUDE la sostituzione non apre una parola lunga
// fino all'apice successivo. Dentro le virgolette della parola, però, può
// essere un dato: conservare in quel caso il testo fino alla chiusura.
function leggiParola(c, pos, limite) {
    const inizio = Math.min(saltaSpazi(c, pos), limite)
    let fine = inizio
    for (const [tipo, i, j, virg] of scansiona(c, inizio, limite, { subst: 'u', graffe: true, completaCitazione: true })) {
        if (tipo === 'char' && virg === null && (eSpazio(c[i]) || ';&|<>()'.includes(c[i]))) break
        fine = virg ? j : Math.min(j, limite)
    }
    return [inizio, fine, c.slice(inizio, fine)]
}
const giunta = (c, modifiche) => {
    const parti = []
    let prima = 0
    for (const [a, b, t] of modifiche) { parti.push(c.slice(prima, a), t); prima = b }
    return parti.join('') + c.slice(prima)
}

/* ── Inizi di comando (`_iter_shell_command_starts`, `_mark_command_starts`) ─────────────────────────────────────────── */
const TRANSIZIONI = new Set(['if', 'then', 'else', 'elif', 'do', 'while', 'until', '!'])
function* iniziDiComando(c) {
    const inizi = [[0, c.length]]
    const scansione = (inizio, fine, livello) => {
        if (conto && livello > 64) throw ESAURITO
        let salta = -1
        for (const [tipo, i, j, virg] of scansiona(c, inizio, fine, { subst: 'uq', fermaSeAperta: true, commenti: true })) {
            if (tipo === 'subst') {
                const dentro = i + (c[i] === '`' ? 1 : 2)
                const limite = j === null ? fine : j - 1
                inizi.push([dentro, limite])
                scansione(dentro, limite, livello + 1)
            } else if (tipo === 'char' && virg === null && i !== salta) {
                // `{` apre un gruppo solo come parola a sé: `${IFS}` e `-{delete,print}` non sono inizi
                if ('(;\n'.includes(c[i]) || (c[i] === '{' && (i === 0 || eSpazio(c[i - 1]) || '(;&|)'.includes(c[i - 1])))) inizi.push([i + 1, fine])
                else if ('&|'.includes(c[i])) {
                    const doppio = i + 1 < fine && c[i + 1] === c[i]
                    if (doppio) salta = i + 1
                    inizi.push([i + 1 + (doppio ? 1 : 0), fine])
                }
            }
        }
    }
    scansione(0, c.length, 0)
    const visti = new Set()
    const ultimoApice = c.lastIndexOf('`')
    let ultimo = 0, prossimo = 0
    for (let k = 0; k < inizi.length; k++) {
        const [da, limite] = inizi[k]
        // Le righe vuote consecutive portano tutte alla stessa parola.
        if (da >= ultimo && da < prossimo) continue
        ultimo = da
        const inizio = saltaSpazi(c, da)
        prossimo = inizio
        if (inizio >= limite || visti.has(inizio) || eInizioCommento(c, inizio)) continue
        visti.add(inizio)
        // Per Hermes l'ultimo apice, senza una nuova coppia da aprire,
        // resta nella parola con le eventuali virgolette che lo seguono.
        const limiteParola = limite === ultimoApice ? c.length : limite
        yield [inizio, limite, limiteParola]
        const [, fine, parola] = leggiParola(c, inizio, limiteParola)
        if (TRANSIZIONI.has(parola)) inizi.push([fine, limite])
    }
}
function marcaInizi(c, marcatore = '\n') {
    const posizioni = [...iniziDiComando(c)].map(([o]) => o).filter(o => o > 0).sort((a, b) => a - b)
    return posizioni.length ? giunta(c, posizioni.map((o) => [o, o, marcatore])) : c
}
/* Un a capo fra virgolette è un DATO: diventa uno spazio. Una sostituzione dentro le doppie è CODICE: si riscansiona. */
function mascheraAcapoTraVirgolette(c) { return c.includes('\n') ? mascheraTratto(c, 0, c.length) : c }
function mascheraTratto(c, inizio, fine, livello = 0) {
    if (conto && livello > 64) throw ESAURITO
    const fuori = []
    for (const [tipo, i, j, virg] of scansiona(c, inizio, fine, { subst: 'q' })) {
        if (tipo === 'subst') {
            const corpo = i + (c.startsWith('$(', i) ? 2 : 1), fineCorpo = j - 1
            fuori.push(c.slice(i, corpo), mascheraTratto(c, corpo, fineCorpo, livello + 1), c.slice(fineCorpo, j))
        } else if (virg && tipo === 'char' && c[i] === '\n') fuori.push(' ')
        else fuori.push(c.slice(i, j))
    }
    return fuori.join('')
}
/* Per le regole senza nome di comando: il contenuto fra virgolette diventa spazi (le `$(…)` dentro le doppie restano). */
function mascheraProsaTraVirgolette(c) {
    let fuori = ''
    for (const [tipo, i, j, virg] of scansiona(c, 0, null, { subst: 'q', backtickIngenuo: true })) {
        fuori += virg === null || tipo === 'quote' || tipo === 'subst' ? c.slice(i, j) : ' '.repeat(j - i)
    }
    return fuori
}

/* ── Le parole in posizione di comando (`_iter_shell_command_word_spans`) e la de-offuscazione ───────────────────────── */
const PAROLE_INVOLUCRO = new Set(['sudo', 'env', 'exec', 'nohup', 'setsid', 'time', 'command', 'builtin', 'nice', 'timeout', 'stdbuf', 'ionice', 'chrt', 'taskset', 'chroot'])
const OPZIONI_SUDO_CON_ARGOMENTO = new Set(['-c', '--close-from', '-g', '--group', '-h', '--host', '-p', '--prompt', '-u', '--user'])
const OPZIONI_INVOLUCRO_CON_ARGOMENTO = {
    chroot: new Set(['--groups', '--userspec']), sudo: OPZIONI_SUDO_CON_ARGOMENTO,
    env: new Set(['-a', '--argv0', '-C', '--chdir', '-S', '--split-string', '-u', '--unset']),
    exec: new Set(['-a']), nice: new Set(['-n', '--adjustment']), time: new Set(['-f', '--format', '-o', '--output']),
    timeout: new Set(['-k', '--kill-after', '-s', '--signal']), stdbuf: new Set(['-e', '--error', '-i', '--input', '-o', '--output']),
    ionice: new Set(['-c', '--class', '-n', '--classdata']),
}
const OPZIONI_INVOLUCRO_CHE_NON_ESEGUONO = {
    command: new Set(['-v', '-V']), chrt: new Set(['-p', '--pid']), ionice: new Set(['-p', '--pid', '--pgid', '--uid']), taskset: new Set(['-p', '--pid']),
}
const POSIZIONALI_INVOLUCRO = { chroot: 1, chrt: 1, taskset: 1, timeout: 1 }
const RE_REDIREZIONE = /(?:[0-9]+)?(?:>>|<<|<>|>&|<&|>\||[<>])/y
const RE_ASSEGNAZIONE = /^[A-Za-z_][A-Za-z0-9_]*=[^\n]*$/
function* paroleDiComando(c) {
    for (let [pos, limite, limiteParola] of iniziDiComando(c)) {
        let involucro = null, posizionali = 0, opzioni = true, saltaArgomento = false
        while (pos < limite) {
            RE_REDIREZIONE.lastIndex = saltaSpazi(c, pos)
            const redirezione = RE_REDIREZIONE.exec(c)
            if (redirezione) { pos = leggiParola(c, RE_REDIREZIONE.lastIndex, limiteParola)[1]; continue }
            const [inizioParola, fineParola, parola] = leggiParola(c, pos, limiteParola)
            if (inizioParola === fineParola) break
            pos = fineParola
            const chiara = deoffusca(parola)
            const nome = nomeBase(chiara).toLowerCase()
            if (saltaArgomento) { saltaArgomento = false; continue }
            if (involucro && opzioni && chiara === '--') { opzioni = false; continue }
            if (involucro && opzioni && chiara.startsWith('-')) {
                const opzione = chiara.split('=')[0]
                if (involucro === 'env' && (opzione === '--split-string' || chiara.startsWith('-S'))) break
                const domande = OPZIONI_INVOLUCRO_CHE_NON_ESEGUONO[involucro] ?? new Set()
                if (domande.has(opzione) || (involucro === 'command' && !opzione.startsWith('--') && /[vV]/u.test(opzione.slice(1)))) break
                saltaArgomento = !chiara.includes('=') && (OPZIONI_INVOLUCRO_CON_ARGOMENTO[involucro]?.has(opzione) ?? false)
                continue
            }
            if (posizionali) { posizionali -= 1; continue }
            if (RE_ASSEGNAZIONE.test(parola)) continue
            yield [inizioParola, fineParola, parola, limite]
            if (!PAROLE_INVOLUCRO.has(nome)) break
            involucro = nome; opzioni = true
            posizionali = POSIZIONALI_INVOLUCRO[nome] ?? 0
        }
    }
}
// Ciascun tratto tra due "}" ammette al più una sostituzione per passata.
// La prima apertura valida non può superare il primo separatore del nome.
function espansioni(parola, separatore) {
    if (!parola.includes('${')) return parola
    const parti = []
    let da = 0, apertura = -1, valore = -1, primaBarra = false
    for (let i = 0; i < parola.length; i++) {
        const ch = parola[i]
        if (ch === '}') {
            if (valore !== -1) {
                parti.push(parola.slice(da, apertura), parola.slice(valore, i))
                da = i + 1
            }
            apertura = valore = -1
            primaBarra = false
        } else if (valore !== -1) continue
        else if (primaBarra) {
            if (ch === '/') valore = i + 1
        } else if (apertura === -1) {
            if (parola.startsWith('${', i)) apertura = i
        } else if (ch === separatore) {
            if (i <= apertura + 2) apertura = -1
            else if (ch === '/') primaBarra = true
            else if (parola[i + 1] === '-') valore = i + 2
            else apertura = -1
        } else if (/\s/u.test(ch)) apertura = -1
    }
    return parti.join('') + parola.slice(da)
}
const RE_LETTERALE = /^[A-Za-z0-9_./:@%+=,-]+$/
/* `$(echo rm)` / `` `printf %s rm` ``: l'uscita letterale, senza eseguire niente. */
function uscitaLetterale(script) {
    const parole = shlexDividiOppure(script) ?? []
    if (!parole.length) return null
    const comando = parole[0].toLowerCase()
    let argomenti = parole.slice(1)
    if (comando === 'echo') {
        let k = 0
        while (k < argomenti.length && /^-[nEe]+$/u.test(argomenti[k])) k++
        argomenti = argomenti.slice(k)
    }
    else if (comando !== 'printf') return null
    if (argomenti.length === 1 && RE_LETTERALE.test(argomenti[0])) return argomenti[0]
    if (comando === 'printf' && argomenti.length === 2 && argomenti[0] === '%s' && RE_LETTERALE.test(argomenti[1])) return argomenti[1]
    return null
}
function sostituisciSostituzioniSemplici(parola) {
    const pezzi = []
    let i = 0
    while (i < parola.length) {
        const apertura = parola.startsWith('$(', i) ? 2 : parola[i] === '`' ? 1 : 0
        let fine = apertura ? (apertura === 2 ? fineDollaroParentesi : fineBacktick)(parola, i) : null
        let sostituto = fine !== null ? uscitaLetterale(parola.slice(i + apertura, fine - 1)) : null
        if (sostituto === null) { sostituto = parola[i]; fine = i + 1 }
        pezzi.push(sostituto)
        i = fine
    }
    return pezzi.join('')
}
const sostituisciEspansioniSemplici = parola => espansioni(espansioni(sostituisciSostituzioniSemplici(parola), '/'), ':')
function togliSintassiDellaParola(parola) {
    let fuori = ''
    for (const [tipo, i] of scansiona(parola)) if (tipo !== 'quote') fuori += tipo === 'esc' ? parola[i + 1] : parola[i]
    return fuori
}
/* Come la shell può SCRIVERE il nome di un comando (r\m, r''m, $(echo rm)). Stretta e senza eseguire niente. */
export function deoffusca(parola) {
    const originale = parola
    const memo = parola.length >= 64 ? conto?.memoria?.chiare[Number(apiciAnsiC)] : null
    if (memo?.has(parola)) { addebita(1); return memo.get(parola) }
    for (let k = 0; k < 2; k++) {
        const prima = parola
        parola = togliSintassiDellaParola(sostituisciEspansioniSemplici(parola))
        if (parola === prima) break
    }
    memo?.set(originale, parola)
    return parola
}
const contienePortatoreDiShell = (c) => {
    for (const [, , parola] of paroleDiComando(c)) if (PORTATORI_DI_SHELL.has(nomeBase(deoffusca(parola)).toLowerCase())) return true
    return false
}

/* ── I segmenti, gli interpreti e i payload eseguibili (`_execution_flag_findings`) ──────────────────────────────────── */
export function* segmentiDiPrimoLivello(c) {
    let inizio = 0
    for (const [tipo, i, j, virg] of scansiona(c, 0, null, { commenti: true })) {
        if (tipo === 'comment' || (tipo === 'char' && virg === null && ';&|\n'.includes(c[i]))) {
            if (inizio < i) yield c.slice(inizio, i)
            inizio = j
        }
    }
    if (inizio < c.length) yield c.slice(inizio)
}
const INTERPRETI = [
    ['python', /^(?:py(?:\.exe)?|python[23]?(?:\.\p{Nd}+)*(?:\.exe)?)$/u], ['node', /^node(?:js)?(?:\.exe)?$/u],
    ['perl', /^perl[0-9]*(?:\.\p{Nd}+)*(?:\.exe)?$/u], ['ruby', /^ruby[0-9.]*(?:\.exe)?$/u], ['php', /^php(?:\.exe)?$/u],
    ['powershell', /^(?:powershell(?:\.exe)?|pwsh(?:\.exe)?)$/u], ['bun', /^bun(?:\.exe)?$/u], ['deno', /^deno(?:\.exe)?$/u],
]
const OPZIONI_CHE_ESEGUONO = {
    python: new Set(['-c']), node: new Set(['-e', '--eval', '-p', '--print']), perl: new Set(['-e', '--eval']), ruby: new Set(['-e']),
    php: new Set(['-r']), powershell: new Set(['-command', '-c', '-file', '-f']), bun: new Set(['-e', '--eval']), deno: new Set(['eval', '-e', '--eval']),
}
const OPZIONI_INTERPRETE_CON_ARGOMENTO = {
    python: new Set(['-W', '-X', '--check-hash-based-pycs']),
    node: new Set(['-C', '--conditions', '--cpu-prof-dir', '--diagnostic-dir', '--icu-data-dir', '--import', '--loader', '--openssl-config', '--require', '--title']),
    perl: new Set(['-0', '-F', '-I', '-M', '-m', '-x']), ruby: new Set(['-C', '-E', '-F', '-I', '-K', '-r']), php: new Set(['-c', '-d', '-z']),
    powershell: new Set(['-configurationname', '-custompipename', '-executionpolicy', '-inputformat', '-outputformat', '-settingsfile', '-version', '-windowstyle', '-workingdirectory']),
    bun: new Set(['--config', '--cwd', '--env-file', '--preload', '--require']), deno: new Set(['-L', '--log-level']),
}
const OPZIONI_STRUMENTI_DI_LETTURA = {
    sort: new Set(['--compress-program']), rg: new Set(['--pre', '--hostname-bin']), ag: new Set(['--pager']), man: new Set(['--pager', '--html', '-P', '-H']),
}
const OPZIONI_LUNGHE_CON_ARGOMENTO = {
    rg: new Set(['--after-context', '--before-context', '--color', '--colors', '--context', '--context-separator', '--dfa-size-limit', '--encoding', '--engine',
        '--field-context-separator', '--field-match-separator', '--file', '--generate', '--glob', '--hostname-bin', '--hyperlink-format', '--iglob', '--ignore-file',
        '--max-columns', '--max-count', '--max-depth', '--max-filesize', '--path-separator', '--pre', '--pre-glob', '--regex-size-limit', '--regexp', '--replace',
        '--sort', '--sortr', '--threads', '--type', '--type-add', '--type-clear', '--type-not']),
    sort: new Set(['--batch-size', '--buffer-size', '--compress-program', '--field-separator', '--files0-from', '--key', '--output', '--parallel', '--random-source',
        '--sort', '--temporary-directory']),
    man: new Set(['--config-file', '--encoding', '--extension', '--locale', '--manpath', '--pager', '--preprocessor', '--prompt', '--recode', '--sections', '--systems']),
    ag: new Set(['--ackmate-dir-filter', '--color-line-number', '--color-match', '--color-path', '--depth', '--filename-pattern', '--file-search-regex', '--ignore',
        '--ignore-dir', '--max-count', '--pager', '--path-to-ignore', '--width', '--workers']),
}
const OPZIONI_CORTE_CON_ARGOMENTO = { rg: new Set('efEmjgdtTABCMr'), sort: new Set('koStT'), man: new Set('CRLmMSserEPp'), ag: new Set('gGmpW') }
const OPZIONI_GREP_CON_ARGOMENTO = new Set(['--after-context', '--before-context', '--binary-files', '--context', '--directories', '--devices', '--exclude',
    '--exclude-dir', '--exclude-from', '--include', '--label', '--max-count', '--regexp', '--file'])
const OPZIONI_GREP_CORTE_CON_ARGOMENTO = new Set(['A', 'B', 'C', 'D', 'd', 'e', 'f', 'm'])
const OPZIONI_BASH_CON_ARGOMENTO = new Set(['-O', '+O', '-o', '+o', '--init-file', '--rcfile'])
const LETTERE_OPZIONI_BASH = new Set('ilrsDcabefhkmnptuvxBCEHPTOo')

const famigliaInterprete = (eseguibile) => { const nome = nomeBase(eseguibile).toLowerCase(); return INTERPRETI.find(([, re]) => re.test(nome))?.[0] ?? null }
const tokenDelSegmento = (segmento, inizio) => shlexDividiOppure(segmento.slice(inizio), { punteggiatura: '<>' })
const dividiAlUguale = (t) => { const k = t.indexOf('='); return k === -1 ? [t, '', ''] : [t.slice(0, k), '=', t.slice(k + 1)] }
function opzioneCheEsegue(famiglia, argomenti) {
    const opzioni = OPZIONI_CHE_ESEGUONO[famiglia], conArgomento = OPZIONI_INTERPRETE_CON_ARGOMENTO[famiglia], powershell = famiglia === 'powershell'
    let saltaValore = false
    for (const token of argomenti) {
        if (saltaValore) { saltaValore = false; continue }
        if (token === '--' || (!powershell && !token.startsWith('-'))) {
            if (famiglia === 'deno' && token.toLowerCase() === 'eval') return 'eval'
            break
        }
        const [opzione, uguale] = dividiAlUguale(token)
        const confrontabile = powershell ? opzione.toLowerCase() : opzione
        if (opzioni.has(confrontabile)) return confrontabile
        const lettere = Array.from(opzione)
        const valoreAttaccato = [...conArgomento].some((corta) => corta.startsWith('-') && !corta.startsWith('--') && opzione.startsWith(corta) && lettere.length > Array.from(corta).length)
        if (!powershell && !opzione.startsWith('--') && lettere.length > 2 && !valoreAttaccato) {
            const inMazzo = lettere.slice(1).map((ch) => `-${ch}`).find((f) => opzioni.has(f))
            if (inMazzo) return inMazzo
        }
        saltaValore = conArgomento.has(confrontabile) && !uguale
    }
    return null
}
function payloadDiBash(argomenti) {
    let k = 0
    while (k < argomenti.length) {
        const token = argomenti[k]
        if (token === '--' || !(token.startsWith('-') || token.startsWith('+'))) break
        if (OPZIONI_BASH_CON_ARGOMENTO.has(token)) { k += 2; continue }
        const lettere = Array.from(token.slice(1))
        if (token.startsWith('--') || !lettere.every((ch) => LETTERE_OPZIONI_BASH.has(ch))) { k += 1; continue }
        const consumata = lettere.includes('O') || lettere.includes('o') ? 1 : 0
        if (lettere.includes('c')) { const p = k + 1 + consumata; return [true, p < argomenti.length ? argomenti[p] : null] }
        k += 1 + consumata
    }
    return [false, null]
}
function opzioneStrumentoDiLettura(strumento, argomenti) {
    const opzioni = OPZIONI_STRUMENTI_DI_LETTURA[strumento]
    let k = 0
    while (k < argomenti.length) {
        const token = argomenti[k]
        if (token === '--') break
        const [opzione, uguale, resto] = dividiAlUguale(token)
        let payload = uguale ? resto : null
        let trovata = opzioni.has(opzione) ? opzione : null
        if (strumento === 'man' && (token.startsWith('-P') || token.startsWith('-H')) && token.length > 2) { trovata = token.slice(0, 2); payload = token.slice(2) }
        if (trovata) {
            if (payload === null && k + 1 < argomenti.length) payload = argomenti[k + 1]
            if (payload) return [trovata, payload] // l'opzione possiede il suo programma, anche se comincia con «-»
            k += payload !== null && !token.includes('=') ? 2 : 1
        } else if (OPZIONI_LUNGHE_CON_ARGOMENTO[strumento].has(opzione) && payload === null) k += 2
        else if (token.startsWith('-') && !token.startsWith('--') && token.length > 1) {
            const corte = OPZIONI_CORTE_CON_ARGOMENTO[strumento]
            const lettere = Array.from(token)
            const padrona = lettere.findIndex((ch, idx) => idx >= 1 && corte.has(ch))
            k += padrona !== -1 && padrona === lettere.length - 1 ? 2 : 1
        } else k += 1
    }
    return null
}
function* trovatiEsecuzione(c) {
    for (const segmento of segmentiDiPrimoLivello(c)) {
        for (const [inizio, , parola] of paroleDiComando(segmento)) {
            const eseguibile = deoffusca(parola)
            const nome = nomeBase(eseguibile).toLowerCase()
            const famiglia = famigliaInterprete(eseguibile)
            if (!famiglia && !NOMI_DI_SHELL.has(nome) && !Object.hasOwn(OPZIONI_STRUMENTI_DI_LETTURA, nome)) continue
            const token = tokenDelSegmento(segmento, inizio)
            if (token === null) {
                if (famiglia !== null || Object.hasOwn(OPZIONI_STRUMENTI_DI_LETTURA, nome)) yield [DESCRIZIONE_PAYLOAD_ILLEGGIBILE, null]
                continue
            }
            if (!token.length) continue
            const argomenti = token.slice(1)
            if (famiglia && opzioneCheEsegue(famiglia, argomenti)) yield ['script execution via -e/-c flag', null]
            else if (famiglia && argomenti.some((t) => t.startsWith('<<'))) yield ['script execution via heredoc', null]
            else {
                if (NOMI_DI_SHELL.has(nome)) {
                    const [trovato, payload] = payloadDiBash(argomenti)
                    if (trovato) yield ['shell command via -c/-lc flag', payload]
                }
                if (Object.hasOwn(OPZIONI_STRUMENTI_DI_LETTURA, nome)) {
                    const trovata = opzioneStrumentoDiLettura(nome, argomenti)
                    if (trovata) yield [`arbitrary program execution via ${nome} ${trovata[0]}`, trovata[1]]
                }
            }
        }
    }
}

/* ── grep: gli operandi PCRE fra virgolette sono DATI (`_quoted_grep_pattern_spans`, `_shell_tokens_with_spans`) ─────── */
function chiusuraBacktickDa(segmento, i) {
    let j = cerca(segmento, '`', i + 1)
    while (j !== -1 && segmento[j - 1] === '\\') j = cerca(segmento, '`', j + 1)
    return j === -1 ? null : j
}
/* Le parole del SOLO comando semplice che comincia a `inizio`, con i loro estremi; null se le virgolette non tornano. */
export function tokenConEstremi(segmento, inizio) {
    const token = []
    let valore = [], inizioToken = null, virg = null, profondita = 0, inBacktick = false, fineA = segmento.length
    const chiudi = (fine) => {
        const grezzo = segmento.slice(inizioToken, fine)
        const inerte = (grezzo.startsWith("'") && grezzo.endsWith("'")) || (grezzo.includes("='") && grezzo.endsWith("'"))
        token.push([valore.join(''), inizioToken, fine, inerte])
    }
    for (const [tipo, i] of scansiona(segmento, inizio)) {
        const ch = segmento[i]
        if (tipo === 'char' && !virg) {
            if (eSpazio(ch) && ch !== '\n') {
                if (inizioToken !== null) { chiudi(i); valore = []; inizioToken = null }
                continue
            }
            if (segmento.startsWith('$(', i)) profondita += 1
            else if (ch === '`') {
                if (inBacktick) inBacktick = false
                else if (profondita === 0 && chiusuraBacktickDa(segmento, i) === null) { fineA = i; break }
                else inBacktick = true
            } else if (ch === ')') {
                if (profondita === 0) { fineA = i; break }
                profondita -= 1
            } else if (';|&\n'.includes(ch)) { fineA = i; break }
        }
        if (inizioToken === null) inizioToken = i
        if (tipo === 'quote') virg = virg ? null : ch
        else if (tipo === 'esc') valore.push(segmento[i + 1])
        else if (ch === '\\' && !virg) return null // barra rovescia penzolante
        else valore.push(ch)
    }
    if (virg) return null
    if (inizioToken !== null) chiudi(fineA)
    return token
}
export function estremiPatternGrep(c) {
    const estremi = []
    let scostamento = 0
    for (const segmento of segmentiDiPrimoLivello(c)) {
        const inizioSegmento = c.indexOf(segmento, scostamento)
        scostamento = inizioSegmento + segmento.length
        for (const [inizio, , parola] of paroleDiComando(segmento)) {
            if (!['grep', 'egrep'].includes(nomeBase(deoffusca(parola)).toLowerCase())) continue
            const token = tokenConEstremi(segmento, inizio)
            if (token === null) return [[], true]
            const argomenti = token.slice(1), indiciPattern = []
            let pcre = false, patternEspliciti = false, indiceOperando = null, k = 0, opzioni = true
            while (k < argomenti.length) {
                const t = argomenti[k][0]
                if (opzioni && t === '--') opzioni = false
                else if (opzioni && t.startsWith('--')) {
                    const [opzione, uguale] = dividiAlUguale(t)
                    pcre = pcre || opzione === '--perl-regexp'
                    patternEspliciti = patternEspliciti || opzione === '--regexp' || opzione === '--file'
                    const prendeIlSeguente = OPZIONI_GREP_CON_ARGOMENTO.has(opzione) && !uguale
                    if (prendeIlSeguente && k + 1 >= argomenti.length) return [[], true]
                    if (opzione === '--regexp') indiciPattern.push(prendeIlSeguente ? k + 1 : k)
                    k += prendeIlSeguente ? 1 : 0
                } else if (opzioni && t.startsWith('-') && t !== '-') {
                    const lettere = Array.from(t.slice(1))
                    for (let j = 0; j < lettere.length; j++) {
                        const ch = lettere[j]
                        pcre = pcre || ch === 'P'
                        patternEspliciti = patternEspliciti || ch === 'e' || ch === 'f'
                        if (OPZIONI_GREP_CORTE_CON_ARGOMENTO.has(ch)) {
                            // la prima opzione con argomento possiede il resto del mazzo, o il token dopo se è l'ultima
                            const attaccato = j + 1 < lettere.length
                            if (!attaccato && k + 1 >= argomenti.length) return [[], true]
                            if (ch === 'e') indiciPattern.push(attaccato ? k : k + 1)
                            k += attaccato ? 0 : 1
                            break
                        }
                    }
                } else if (indiceOperando === null) indiceOperando = k
                k += 1
            }
            if (!patternEspliciti) {
                if (indiceOperando === null) return [[], pcre]
                indiciPattern.push(indiceOperando)
            }
            if (pcre) {
                for (const idx of indiciPattern) {
                    const [, a, b, inerte] = argomenti[idx]
                    if (inerte) estremi.push([inizioSegmento + a, inizioSegmento + b])
                }
            }
        }
    }
    return [estremi, false]
}
function varianteSenzaPatternGrep(c) {
    const [estremi, illeggibile] = estremiPatternGrep(c)
    if (illeggibile || !estremi.length) return [c, illeggibile]
    return [giunta(c, estremi.map(([a, b]) => [a, b, ' '.repeat(b - a)])), false]
}

/* ── Normalizzazione (`_normalize_command_for_detection`) ─────────────────────────────────────────────────────────────── */
const RE_ANSI = /\x1b(?:\[[\x30-\x3f]*[\x20-\x2f]*[\x40-\x7e]|[\x20-\x2f]+[\x30-\x7e]|[\x30-\x7e])|\x9b[\x30-\x3f]*[\x20-\x2f]*[\x40-\x7e]|[\x80-\x9f]/g
// OSC e stringhe di controllo possono essere aperte senza terminatore. Ogni
// ricerca del terminatore avanza fino al prossimo o constata che non ce ne sono più.
function togliAnsi(t) {
    if (!/[\x1b\x80-\x9f]/.test(t)) return t
    const fini = [/\x07|\x1b\\/g, /\x1b\\/g, /[\x07\x9c]/g]
    const parti = []
    let da = 0
    for (const m of t.matchAll(RE_ANSI)) {
        if (m.index < da) continue
        parti.push(t.slice(da, m.index))
        da = m.index + m[0].length
        const k = m[0] === '\x1b]' ? 0 : /^\x1b[PX^_]$/.test(m[0]) ? 1 : m[0] === '\x9d' ? 2 : -1
        const fine = fini[k]
        if (fine) {
            fine.lastIndex = da
            if (fine.test(t)) da = fine.lastIndex
            else fini[k] = null
        }
    }
    return parti.join('') + t.slice(da)
}
const CODA_DEL_PERCORSO = /(?<coda>(?:[/\\][^/\\\s'"`;|&<>()]*)+)/.source
const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
/* Le grafie della home: quella di Node, la vera dietro i collegamenti, $HOME, e su Windows come la vedono WSL e git-bash. */
function homeDaPiegare() {
    const home = homedir()
    const percorsi = [home, process.env.HOME ?? '']
    try { percorsi.push(realpathSync.native(home)) } catch { /* home illeggibile: resta la grafia di Node */ }
    const unita = /^([A-Za-z]):[\\/](.*)$/.exec(home)
    if (unita) {
        const resto = unita[2].replaceAll('\\', '/')
        percorsi.push(`/mnt/${unita[1].toLowerCase()}/${resto}`, `/${unita[1].toLowerCase()}/${resto}`)
    }
    return percorsi
}
function piegaHome(c) {
    const visti = new Set()
    if (conto && !conto.home) {
        addebita(1000)
        conto.home = homeDaPiegare()
    }
    for (const p of (conto?.home ?? homeDaPiegare()).filter(Boolean).sort((a, b) => b.length - a.length)) {
        if (visti.has(p)) continue
        visti.add(p)
        const componenti = p.split(/[/\\]+/u).filter(Boolean)
        if (componenti.length < 2) continue // «/», «C:\», vuoto: una HOME sbagliata non riscrive prefissi qualunque
        // Una fila di separatori ha un unico inizio, anche se la home non segue.
        const re = new RegExp(`(?<![/\\\\])[/\\\\]*${componenti.map(escapeRe).join('[/\\\\]+')}${CODA_DEL_PERCORSO}`, process.platform === 'win32' ? 'gi' : 'g')
        c = c.replace(re, (...m) => `~${m.at(-1).coda.replaceAll('\\', '/')}`)
    }
    return c
}
const RE_IFS = new RegExp(py(/\$\{IFS\b[^}]*\}/.source), 'gu')
const RE_IFS_SEMPLICE = new RegExp(py(/\$IFS\b/.source), 'gu')
export function normalizzaPerRilevare(comando) {
    addebita(String(comando).length)
    let c = togliAnsi(String(comando)).replaceAll('\x00', '').normalize('NFKC')
    c = c.replace(/\\\r?\n/g, '') // `rm -rf \<a capo>/` gira come `rm -rf /`: PRIMA della pulizia delle barre qui sotto
    c = piegaHome(c) // PRIMA delle barre rovesce, che scioglierebbero C:\Users\x in C:Usersx
    c = c.replace(/\\([^\n])/g, (_, ch) => ch)
    c = c.replace(/''|""/g, '')
    const fine = c.lastIndexOf('}') + 1
    if (fine) c = c.slice(0, fine).replace(RE_IFS, ' ') + c.slice(fine)
    return c.replace(RE_IFS_SEMPLICE, ' ')
}

/* ── Le varianti che il pavimento guarda (`_command_detection_variants`) ──────────────────────────────────────────────── */
const MAX_CARATTERI = 128_000, MAX_SENZA_SEPARATORI = 4_096, MAX_SEGMENTI = 25_000
export const oltreIlTettoDelControllo = c => typeof c === 'string' && c.length > MAX_CARATTERI
export function oltreIlLimiteDelParser(c) {
    if (oltreIlTettoDelControllo(c)) return true
    const separatori = (c.match(/[;&|\n]/g) ?? []).length
    if (c.length > MAX_SENZA_SEPARATORI && separatori === 0) return true
    return separatori >= MAX_SEGMENTI
}
export function* variantiDaControllare(comando) {
    // le virgolette si leggono sul testo VERO: la normalizzazione toglie gli escape e ne cambierebbe la parità
    const normalizzato = normalizzaPerRilevare(mascheraAcapoTraVirgolette(comando))
    const [senzaGrep] = varianteSenzaPatternGrep(normalizzato)
    const viste = new Set([senzaGrep])
    yield senzaGrep
    const nuova = (v) => { if (!v || viste.has(v)) return false; viste.add(v); return true }
    // percorsi di Windows: la normalizzazione toglie le barre rovesce come escape; si guarda anche con le barre in avanti
    if (/(?:[A-Za-z]:|\\\\)[\\]/.test(comando) || /[A-Za-z]:\\/.test(comando)) {
        const finestre = normalizzaPerRilevare(mascheraAcapoTraVirgolette(comando.replaceAll('\\', '/')))
        if (nuova(finestre)) yield finestre
    }
    // i payload delle opzioni che eseguono un programma, e i loro inizi
    const daGuardare = [normalizzato]
    while (daGuardare.length) {
        for (const [, payload] of trovatiEsecuzione(daGuardare.pop())) {
            if (nuova(payload)) {
                yield payload
                const marcato = marcaInizi(payload)
                if (marcato !== payload && nuova(marcato)) yield marcato
                daGuardare.push(payload)
            }
        }
    }
    const marcato = marcaInizi(senzaGrep)
    if (marcato !== senzaGrep && nuova(marcato)) yield marcato
    // Riga 196 R8: anche fra gli argomenti una riserva o una sostituzione nel
    // parametro vale come la parola letterale: `rm -rf ${a:-/}` vale `rm -rf /`.
    if (senzaGrep.includes('${')) {
        const piegato = piegaParametri(senzaGrep)
        if (nuova(piegato)) yield piegato
        const segnato = marcaInizi(piegato)
        if (nuova(segnato)) yield segnato
    }
    // inizi segnati sul testo VERO, poi normalizzato (lo spazio davanti salva il segno da un `\<a capo>`)
    const fedele = normalizzaPerRilevare(marcaInizi(mascheraAcapoTraVirgolette(comando), ' \n'))
    if (nuova(fedele)) yield fedele
    // le parole di comando de-offuscate, tutte insieme; quelle annidate al giro dopo
    let inAttesa = [...paroleDiComando(normalizzato)]
        .map(([a, b, parola]) => [a, b, deoffusca(parola), parola])
        .filter(([, , chiara, parola]) => chiara && chiara !== parola)
        .map(([a, b, chiara]) => [a, b, chiara])
        .sort((x, y) => x[0] - y[0] || x[1] - y[1])
    while (inAttesa.length) {
        const applicate = [], rimandate = []
        let cursore = 0
        for (const tratto of inAttesa) {
            if (tratto[0] < cursore) rimandate.push(tratto)
            else { applicate.push(tratto); cursore = tratto[1] }
        }
        const variante = giunta(normalizzato, applicate)
        if (nuova(variante)) yield variante
        inAttesa = rimandate
    }
}

/*
 * ── +1 su Hermes: gli INVOLUCRI e `eval` (owner 02/10/2026, «Involucri di Hermes + eval») ─────────────────────────────────
 * Misurato sul rilevatore vero di Hermes: `sudo -u root rm -rf /`, `timeout 5 reboot`, `nice -n 5 reboot`, `env -i reboot`,
 * `command reboot`, `chroot /x reboot`, `exec -a x reboot`, `eval reboot` PASSANO. Le regole guardano l'inizio del comando
 * (`_CMDPOS`, con sudo/env/exec/nohup/setsid/time scritti a mano e senza opzioni con argomento), mentre il modello completo degli
 * involucri Hermes ce l'ha (`_iter_shell_command_word_spans`) e lo usa solo per le regole «nega» della persona:
 * `_deny_command_variants` (`tools/approval_detection.py:1486-1525`) proietta ogni parola di comando col resto del suo comando
 * (`nome + coda`, anche col solo nome base), segue `env -S` e i payload delle opzioni che eseguono. Qui la STESSA proiezione passa
 * anche dalle regole del pavimento, ed `eval` passa i suoi argomenti come gli passano quelli di `bash -c`.
 * ⛔ Restano aperti, detti all'owner: `doas`, `xargs`, `bash <<< …` (non sono involucri nel modello di Hermes).
 * `{ soloHermes: true }` spegne il +1: è la modalità che la prova differenziale confronta col rilevatore vero di Hermes.
 */
function segmentoDelComando(c, inizio, limite) { // `_shell_command_segment`
    // La chiusura dell'apice che contiene il comando non apre un altro segmento.
    let fine = limite
    for (const [tipo, i, , virg] of scansiona(c, inizio, limite, { subst: 'uq', graffe: true, commenti: true })) {
        if (tipo === 'comment' || (tipo === 'char' && virg === null && ';&|\n)`'.includes(c[i]))) { fine = i; break }
    }
    return c.slice(inizio, fine).trim()
}
/* `_split_env_string`: gli argomenti letterali di `env -S` (GNU), non parole di shell; `${NOME}` non si valuta. */
const ESCAPE_ENV = { f: '\f', n: '\n', r: '\r', t: '\t', v: '\v', '#': '#', $: '$', '"': '"', "'": "'", '\\': '\\' }
function dividiStringaEnv(payload) {
    const caratteri = Array.from(payload), argomenti = []
    let parola = [], virg = null, iniziata = false, k = 0
    while (k < caratteri.length) {
        const ch = caratteri[k]
        k += 1
        if (ch === '\\') {
            if (k === caratteri.length) return null
            const scappato = caratteri[k]
            if (virg === "'" && scappato !== "'" && scappato !== '\\') { parola.push(ch); iniziata = true; continue }
            k += 1
            if (scappato === 'c') { if (virg) return null; break }
            if (scappato === '_' && virg === null) { if (iniziata) argomenti.push(parola.join('')); parola = []; iniziata = false; continue }
            if (!Object.hasOwn(ESCAPE_ENV, scappato) && scappato !== '_') return null
            parola.push(scappato === '_' ? ' ' : ESCAPE_ENV[scappato]); iniziata = true; continue
        }
        if ((ch === "'" || ch === '"') && (virg === null || ch === virg)) { virg = virg === null ? ch : null; iniziata = true; continue }
        if (virg === null && ' \t\n\r\v\f'.includes(ch)) { if (iniziata) argomenti.push(parola.join('')); parola = []; iniziata = false; continue }
        if (virg === null && ch === '#' && !iniziata) break
        if (ch === '$' && virg !== "'") return null
        parola.push(ch); iniziata = true
    }
    if (virg) return null
    if (iniziata) argomenti.push(parola.join(''))
    return argomenti
}
/* `shlex.quote` / `shlex.join`. */
const citaShell = (s) => (!s ? "''" : /^[%+,\-./0-9:=@A-Z_a-z]+$/.test(s) ? s : `'${s.replaceAll("'", `'"'"'`)}'`)
function payloadDiEnvS(token) { // `_env_split_payload`
    let k = 1
    while (k < token.length) {
        const t = token[k]
        if (t === '--' || !t.startsWith('-')) return null
        const [opzione, uguale, valore] = dividiAlUguale(t)
        if (opzione === '--split-string' || t.startsWith('-S')) {
            const attaccato = opzione === '--split-string' ? Boolean(uguale) : t.length > 2
            if (!attaccato) k += 1
            const payload = attaccato ? (opzione === '--split-string' ? valore : t.slice(2)) : (k < token.length ? token[k] : '')
            const argomenti = dividiStringaEnv(payload)
            return argomenti !== null ? [...argomenti, ...token.slice(k + 1)].map(citaShell).join(' ') : null
        }
        k += !uguale && OPZIONI_INVOLUCRO_CON_ARGOMENTO.env.has(opzione) ? 2 : 1
    }
    return null
}
// Una graffa in un documento passato a bash -c può suggerire un inizio
// per ogni oggetto. Evitare di proiettare ogni volta il resto del documento
// se nessun corpo può partire nella coda né dal nome proiettato.
const NOMI_DI_REGOLA = /(?:rm|mkfs|dd|kill|shutdown|reboot|halt|poweroff|init|systemctl|telinit|sudo|env|exec|nohup|setsid|time|eval)/.source
const TESTA_DI_REGOLA = new RegExp('^' + NOMI_DI_REGOLA, 'iu')
const ALTRA_REGOLA = new RegExp(/[\n$\x00\x1b]|:\(|>\s*\/dev\/|\x60\s*/.source + NOMI_DI_REGOLA, 'iu')
function* proiezioniDegliInvolucri(comando) {
    const daGuardare = [comando], viste = new Set()
    while (daGuardare.length) {
        // ⛔ un a capo FRA VIRGOLETTE resta un dato: si maschera PRIMA di leggere le parole (come le varianti di Hermes), perché
        // la de-offuscazione di una parola come `$(hermes send "riga\nrm -rf /")` toglie le virgolette e l'a capo diventerebbe
        // un separatore (misurato: senza, `hermes send "riga\nshutdown -h now"` e `python3 -c '…\ninit 6'` venivano fermati)
        const sorgente = mascheraAcapoTraVirgolette(daGuardare.pop())
        if (viste.has(sorgente)) continue
        viste.add(sorgente)
        const codaInerte = sorgente.length >= 1024 && !ALTRA_REGOLA.test(sorgente)
            && !ALTRA_REGOLA.test(normalizzaPerRilevare(sorgente))
        for (const [inizio, fine, parola, limite] of paroleDiComando(sorgente)) {
            const eseguibile = deoffusca(parola)
            const base = nomeBase(eseguibile)
            if (codaInerte && /^[\w.@/:,+-]+$/u.test(eseguibile) && base
                && !TESTA_DI_REGOLA.test(eseguibile) && !TESTA_DI_REGOLA.test(base)
                && (fine === limite || eSpazio(sorgente[fine]))) continue
            // Una catena di prefissi semplici si legge una volta. paroleDiComando
            // ha già individuato il comando che segue, comprese le opzioni.
            if (eseguibile === parola && PAROLE_INVOLUCRO.has(parola) && parola !== 'env') continue
            const segmento = segmentoDelComando(sorgente, inizio, limite)
            // Hermes qui comprime gli spazi fuori dalle virgolette, perché le regole «nega» della persona sono testi con uno spazio
            // solo; le regole del pavimento usano `\s`, quindi la compressione non cambia niente (mutante equivalente, misurato)
            const coda = segmento.slice(fine - inizio)
            for (const nome of new Set([eseguibile, nomeBase(eseguibile)])) {
                yield nome + coda
                const normalizzata = normalizzaPerRilevare(nome + coda)
                if (normalizzata !== nome + coda) yield normalizzata
            }
            if (base === 'env') {
                const token = tokenDelSegmento(segmento, 0)
                const payload = token && payloadDiEnvS(token)
                if (payload) daGuardare.push(payload)
            } else if (base.toLowerCase() === 'eval') { // +1: gli argomenti di eval, uniti da spazi, sono un comando
                const token = tokenDelSegmento(segmento, 0)
                if (token && token.length > 1) daGuardare.push(token.slice(1).join(' '))
            }
        }
        for (const [, payload] of trovatiEsecuzione(sorgente)) if (payload) daGuardare.push(payload)
    }
}

// SCHEMI_SENZA_RECUPERO resta il contratto di Hermes. Nel controllo le
// posizioni si calcolano una sola volta, poi si prova solo il corpo (sticky).
// Anche due inizi dentro le opzioni dello stesso sudo possono condividere
// l'intera coda. Al secondo arrivo nello stesso stato il seguito è già letto.
const CORPI = SCHEMI.map(([s, descrizione]) => {
    const prefisso = [PREFISSO_RM, PREFISSO_KILL, CMDPOS].find(p => s.startsWith(p))
    return [prefisso, new RegExp(prefisso ? s.slice(prefisso.length) : s, prefisso ? 'isuy' : 'isu'), descrizione]
})
const PAROLA_ENV = new RegExp(py(/\w+=\S*\s+/.source), 'uy')
const MENO_UNO = new RegExp(py(/-1\b/.source), 'uy')
const DD = new RegExp(py(/dd\b/.source), 'uy')
function posizioniDelleRegole(c) {
    const stati = new Uint8Array(c.length + 1)
    const posizioni = new Map([[CMDPOS, []], [PREFISSO_RM, []], [PREFISSO_KILL, []]])
    let pos
    const avanza = re => {
        re.lastIndex = pos
        if (!re.test(c)) return false
        pos = re.lastIndex
        return true
    }
    const giaLetto = bit => {
        if (stati[pos] & bit) return true
        stati[pos] |= bit
        return false
    }
    const esamina = da => {
        pos = da
        if (avanza(/sudo\s+/iuy)) {
            while (avanza(/-\S+\s+/uy)) if (giaLetto(1)) return
        }
        if (avanza(/env\s+/iuy)) {
            while (avanza(PAROLA_ENV)) if (giaLetto(2)) return
        }
        while (avanza(/(?:exec|nohup|setsid|time)\s+/iuy)) if (giaLetto(4)) return
        if (giaLetto(8)) return
        if (avanza(/rm\s+/iuy)) {
            while (avanza(/-\S*\s+/uy)) if (giaLetto(16)) return
            posizioni.get(PREFISSO_RM).push(pos)
        } else if (avanza(/kill\s+/iuy)) {
            for (;;) {
                if (avanza(MENO_UNO)) { posizioni.get(PREFISSO_KILL).push(pos - 2); return }
                if (!avanza(/-\S+\s+/uy) || giaLetto(32)) return
            }
        }
    }
    esamina(/^\s*/u.exec(c)[0].length)
    for (const m of c.matchAll(/(?:\n(?![^\S\n]*\n)|`|\$\()\s*/gu)) esamina(m.index + m[0].length)
    for (let i = 0; i < c.length; i++) if (stati[i] & 8) posizioni.get(CMDPOS).push(i)
    return posizioni
}
function corrisponde(re, posizioni, c) {
    let fineRiga = -1
    for (const pos of posizioni) {
        if (pos < fineRiga) continue
        re.lastIndex = pos
        if (re.test(c)) return true
        // Il primo dd ha già esaminato la coda della riga per tutti i successivi.
        if (re === REGOLA_DD) {
            DD.lastIndex = pos
            if (DD.test(c)) {
                fineRiga = c.indexOf('\n', pos)
                if (fineRiga < 0) return false
            }
        }
    }
    return false
}
const REGOLA_DD = CORPI.find(([, , d]) => d === 'dd to raw block device')[1]
const descrizioneDellaVariante = (variante, prosaMascherata) => {
    // Due passate per posizioniDelleRegole e due regole senza prefisso.
    // Le altre non rileggono tutta la variante: provano solo gli inizi.
    if (prosaMascherata === undefined) {
        if (conto?.memoria?.innocue.has(variante)) { addebita(1); return null }
        addebita(4 * variante.length)
    }
    const minuscola = variante.toLowerCase()
    const posizioni = posizioniDelleRegole(minuscola)
    let mascherata = prosaMascherata ?? null
    for (const [prefisso, re, descrizione] of CORPI) {
        if (prefisso) {
            if (prosaMascherata === undefined) addebita(posizioni.get(prefisso).length)
            if (corrisponde(re, posizioni.get(prefisso), minuscola)) return descrizione
            continue
        }
        // Le due regole senza nome non attraversano virgolette. La maschera
        // ne conserva i bordi, quindi non può aggiungere un match assente.
        if (!re.test(minuscola)) continue
        if (mascherata === null) {
            mascherata = contienePortatoreDiShell(variante) ? minuscola : mascheraProsaTraVirgolette(variante).toLowerCase()
        }
        if (re.test(mascherata)) return descrizione
    }
    // Solo le varianti che non hanno richiesto di interpretare le virgolette
    // sono identiche anche alla seconda lettura ANSI.
    if (mascherata === null) conto?.memoria?.innocue.add(variante)
    return null
}
/** (1) `detect_hardline_command`, più il +1 sugli involucri: la descrizione del comando senza recupero, o null. */
export function rilevaComandoSenzaRecupero(comando, { soloHermes = false } = {}) {
    if (soloHermes) return rilevaConGliApici(comando, { soloHermes })
    return conSecondaLetturaAnsi(comando, rilevaConGliApici)
}
function conSecondaLetturaAnsi(comando, leggi) {
    const prima = leggi(comando)
    if (prima || apiciAnsiC || !String(comando ?? '').includes("$'")) return prima
    /* 0.2.4, apice ANSI: la seconda lettura, con `$'…'` letto come bash; una carta in più, mai una in meno */
    apiciAnsiC = true
    try { return leggi(comando) } finally { apiciAnsiC = false }
}
function rilevaConGliApici(comando, { soloHermes = false } = {}) {
    const c = String(comando ?? '')
    if (oltreIlLimiteDelParser(c)) return DESCRIZIONE_LIMITE_PARSER
    if (varianteSenzaPatternGrep(mascheraAcapoTraVirgolette(c))[1]) return DESCRIZIONE_PAYLOAD_ILLEGGIBILE
    for (const variante of variantiDaControllare(c)) {
        const trovata = descrizioneDellaVariante(variante)
        if (trovata) return trovata
    }
    if (soloHermes) return null
    for (const variante of proiezioniDegliInvolucri(c)) {
        const trovata = descrizioneDellaVariante(variante)
        if (trovata) return trovata
    }
    return null
}

/* ── (3) `sudo -S`: una password indovinata passata a sudo (`:176-185`) ──────────────────────────────────────────────── */
const MOTIVO_SUDO = 'sudo password guessing via stdin (sudo -S)'
const RE_SUDO_DA_STDIN = new RegExp(py(/(?:^|[;&|`]|\n(?![^\S\n]*\n)|\$\()\s*sudo\s+-S\b/.source), 'iu')
export function sudoDaStdin(comando) {
    const c = String(comando ?? '')
    const vietato = testo => RE_SUDO_DA_STDIN.test(normalizzaPerRilevare(testo).toLowerCase())
    return vietato(c) || (c.includes('\\\r\n') && vietato(c.replaceAll('\\\r\n', '\r\n'))) ? MOTIVO_SUDO : null
}

/* ── (2) Il runtime da cui gira TALOS (`agent/runtime_self_protection.py`) ──────────────────────────────────────────────── */
const RE_SEGMENTI_RUNTIME = /\n|&&|\|\||[;|]/
const PREFISSI_DI_COMANDO = new Set(['sudo', 'command', 'nohup', 'exec', 'env', 'nice', 'time'])
const COMANDI_CHE_CANCELLANO = new Set(['rm', 'rmdir', 'rd', 'del', 'erase', 'remove-item', 'ri'])
const RE_FIND_DELETE = /(?:^|\s)-(?:delete|exec\s+rm\b)/i
const windows = () => process.platform === 'win32'
function espandi(p) {
    if (p === '~' || p.startsWith('~/') || p.startsWith('~\\')) p = homedir() + p.slice(1)
    const ambiente = (nome, intero) => process.env[nome] ?? intero
    p = p.replace(/\$\{([A-Za-z_][A-Za-z0-9_]*)\}|\$([A-Za-z_][A-Za-z0-9_]*)/g, (intero, a, b) => ambiente(a ?? b, intero))
    return windows() ? p.replace(/%([^%]+)%/g, (intero, nome) => ambiente(nome, intero)) : p
}
/* realpath anche per una coda che non esiste: si risolve il prefisso che c'è e si riattacca il resto, come Python.
 * Nella stessa chiamata si ricordano le risoluzioni e le assenze: un percorso assente non è una giunzione, e
 * nemmeno i suoi discendenti. Le letture del disco hanno un massimo solo oltre il tetto, dove la base rifiuta. */
function realpathTollerante(p) {
    const originale = p
    if (conto) {
        const noto = conto.risolti.get(p)
        if (noto) return noto
        // Oltre il tetto, con un alias già incerto, la risposta resta un rifiuto:
        // non servono altre letture del disco.
        if (conto.limitato && conto.aliasIncerto) return originale
        // Si sale fino a un antenato già letto, poi si scende una cartella
        // alla volta: un genitore assente si legge una volta sola. Oltre la soglia
        // si sale fino alla radice, senza ricorsione, per al massimo 256 cartelle:
        // oltre, l'alias resta incerto (oltre il tetto è un rifiuto, come la base).
        const massimo = conto.limitato ? CARTELLE_OLTRE_SOGLIA : 64
        const catena = [p]
        for (let q = dirname(p); catena.length < massimo && q !== catena.at(-1); q = dirname(q)) {
            if (conto.risolti.has(q)) {
                for (let k = catena.length - 1; k >= 0; k--) if (!sottoUnGenitoreNoto(catena[k])) return originale
                return conto.risolti.get(p)
            }
            catena.push(q)
        }
        // Oltre la soglia si risolve prima la radice, una volta sola: i discendenti,
        // esistenti o no, scendono poi da lì con una lettura per nome.
        if (conto.limitato && catena.length > 1) {
            if (dirname(catena.at(-1)) !== catena.at(-1)) { conto.aliasIncerto = true; return originale }
            let esito = risolviSulDisco(catena.at(-1))
            for (let k = catena.length - 2; k >= 0; k--) {
                const q = catena[k]
                esito = !conto.risolti.has(catena[k + 1]) ? risolviSulDisco(q) : sottoUnGenitoreNoto(q) ? conto.risolti.get(q) : q
            }
            return esito
        }
    }
    return risolviSulDisco(p)
}
const CARTELLE_OLTRE_SOGLIA = 256
/* Il realpath del percorso o del primo antenato che c'è, con la coda riattaccata. Iterativo. */
function risolviSulDisco(p) {
    const originale = p
    const coda = [], salite = []
    for (;;) {
        const noto = conto?.risolti.get(p)
        if (noto) { p = noto; break }
        if (conto?.limitato && (conto.realpath >= 128 || p.length > conto.caratteriPercorso)) {
            conto.aliasIncerto = true
            return originale
        }
        if (conto) { conto.realpath++; conto.caratteriPercorso -= p.length }
        try {
            const vero = realpathSync.native(p)
            conto?.risolti.set(p, vero)
            p = vero
            break
        } catch (e) {
            const genitore = dirname(p)
            if (genitore === p) break
            if (conto && e?.code === 'ENOENT') conto.assenti.add(p)
            coda.push(basename(p))
            salite.push(p)
            p = genitore
        }
    }
    for (let k = coda.length - 1; k >= 0; k--) {
        p = join(p, coda[k])
        conto?.risolti.set(salite[k], p)
    }
    return p
}
/* Il genitore di q è già risolto. Falso solo oltre il tetto, quando un alias resta irrisolto. */
function sottoUnGenitoreNoto(q) {
    if (conto.risolti.has(q)) return true
    const genitore = dirname(q)
    const unito = join(conto.risolti.get(genitore), basename(q))
    if (conto.assenti.has(genitore)) {
        conto.assenti.add(q)
        conto.risolti.set(q, unito)
        return true
    }
    // Una foglia si legge prima con lstat. Se manca, il realpath fallirebbe
    // allo stesso modo e si riattacca il nome al genitore.
    if (!/^[/\\]{2}/u.test(q) && (!conto.limitato || q.length <= conto.metadati)) {
        if (conto.limitato) conto.metadati -= q.length
        let voce = null
        try { voce = lstatSync(q, { throwIfNoEntry: false }) } catch { /* resta il realpath */ }
        if (voce === undefined) {
            conto.assenti.add(q)
            conto.risolti.set(q, unito)
            return true
        }
        // Oltre il tetto una foglia ordinaria non richiede un altro realpath.
        if (voce && !voce.isSymbolicLink() && conto.limitato && (conto.realpath >= 96 || q.length > conto.caratteriPercorso)) {
            conto.incompleto = true
            conto.risolti.set(q, unito)
            return true
        }
    }
    // Oltre il tetto gli ultimi 32 realpath restano ai collegamenti e ai
    // genitori ancora da risolvere. Se non bastano, resta un rifiuto.
    if (conto.limitato && (conto.realpath >= 128 || q.length > conto.caratteriPercorso)) {
        conto.aliasIncerto = true
        return false
    }
    conto.realpath++
    conto.caratteriPercorso -= q.length
    try { conto.risolti.set(q, realpathSync.native(q)) } catch (e) {
        if (e?.code === 'ENOENT') conto.assenti.add(q)
        conto.risolti.set(q, unito)
    }
    return true
}
/** Una forma sola per le grafie della shell e i percorsi del runtime. I relativi si risolvono nella cartella della sessione. */
export function percorsoCanonico(grezzo, { cartella = process.cwd() } = {}) {
    let p = String(grezzo ?? '').trim()
    if (!p) return ''
    if (p.length >= 2 && p[0] === p.at(-1) && `"'`.includes(p[0])) p = p.slice(1, -1)
    p = espandi(p)
    if (windows()) {
        const m = /^\/(?:(mnt)\/)?([a-zA-Z])\/(.+)$/.exec(p)
        if (m) p = `${m[2]}:\\${m[3]}`
        p = p.replaceAll('/', '\\')
    }
    const assoluto = realpathTollerante(resolve(cartella, normalize(p)))
    return windows() ? assoluto.toLowerCase() : assoluto
}
/* Lo stesso percorso, o uno antenato dell'altro. Un antenato scritto con la barra finale (`C:\`) vale lo stesso. */
function siSovrappongono(a, b) {
    if (!a || !b) return false
    const conBarra = (x) => (x.endsWith(sep) ? x : x + sep)
    return a === b || a.startsWith(conBarra(b)) || b.startsWith(conBarra(a))
}
let runtimeInMemoria = null
const bersagliDelRuntime = canonico => [
    [canonico(process.execPath), 'the Node runtime this TALOS server is running from'],
    [canonico(dirname(process.execPath)), 'the folder of the runtime this TALOS server is running from'],
]
/** I percorsi protetti: il Node/Electron che esegue il server e la sua cartella (sys.executable e `home` di pyvenv.cfg). */
export function percorsiDelRuntime() {
    if (runtimeInMemoria) return runtimeInMemoria
    runtimeInMemoria = bersagliDelRuntime(percorsoCanonico)
        .filter(([p], i, tutti) => p && tutti.findIndex(([q]) => q === p) === i)
    return runtimeInMemoria
}
export function percorsoProtetto(percorso, { protetti = percorsiDelRuntime(), cartella } = {}) {
    const risolto = percorsoCanonico(percorso, { cartella })
    if (!risolto) return null
    return protetti.find(([protetto]) => siSovrappongono(risolto, protetto))?.[1] ?? null
}
function paroleDelSegmento(segmento) {
    // un percorso di Windows con le barre rovesce: shlex POSIX le mangerebbe (C:\Program → C:Program)
    const testo = /(?:[A-Za-z]:|\\\\)\\|[A-Za-z]:\\/.test(segmento) ? segmento.replaceAll('\\', '/') : segmento
    return shlexDividiOppure(testo) ?? testo.split(/\s+/u).filter(Boolean)
}
function senzaPrefissi(parole) {
    let k = 0
    while (k < parole.length) {
        const prima = parole[k]
        if (PREFISSI_DI_COMANDO.has(prima)) { k += 1; continue }
        if (prima.includes('=') && !prima.startsWith('-') && !prima.startsWith('/') && /^[A-Za-z_][A-Za-z0-9_]*=/.test(prima)) { k += 1; continue }
        break
    }
    return parole.slice(k)
}
/** (2) `command_deletes_runtime`: la descrizione del percorso del runtime che il comando cancellerebbe, o null. */
export function comandoCancellaIlRuntime(comando, { protetti = percorsiDelRuntime(), cartella } = {}) {
    if (!comando || !String(comando).trim() || !protetti.length) return null
    for (const segmento of String(comando).split(RE_SEGMENTI_RUNTIME)) {
        const parole = senzaPrefissi(paroleDelSegmento(segmento))
        if (!parole.length) continue
        const nome = nomeBase(parole[0]).toLowerCase()
        const bersagli = nome === 'find' && RE_FIND_DELETE.test(segmento) ? parole.slice(1)
            : COMANDI_CHE_CANCELLANO.has(nome) ? parole.slice(1) : []
        for (const parola of bersagli) {
            if (parola.startsWith('-')) continue
            const colpito = percorsoProtetto(parola, { protetti, cartella })
            if (colpito) return colpito
        }
    }
    return null
}

// ROSSO 1. Anche quando saltiamo il parser esteso restano i divieti diretti,
// su TUTTA la riga. I separatori e gli a capo nella prosa non aprono comandi.
// Una grossa parola di dati non deve far perdere il contesto delle citazioni
// tra i comandi vicini. Separare soltanto i segmenti lunghi, mai su un
// separatore citato. I tratti prodotti sono disgiunti.
function* trattiDiretti(c) {
    let da = 0, inizio = 0
    for (const [tipo, i, j, virg] of scansiona(c, 0, null, { commenti: true })) {
        if (tipo !== 'char' || virg || !';&|\n'.includes(c[i])) continue
        if (i - inizio > MAX_SENZA_SEPARATORI) {
            if (inizio > da) yield c.slice(da, inizio - 1)
            yield c.slice(inizio, i)
            da = j
        }
        inizio = j
    }
    if (c.length - inizio > MAX_SENZA_SEPARATORI && inizio > da) {
        yield c.slice(da, inizio - 1)
        da = inizio
    }
    if (da < c.length) yield c.slice(da)
}
const REGOLA_FORK = new RegExp(CORPI.find(([, , d]) => d === 'fork bomb')[1].source, 'uy')
function divietoDiretto(c) {
    // L'unica regola che attraversa i separatori dei tratti. Come nel
    // parser esteso, la prosa va mascherata sulla variante normalizzata.
    if (c.includes(':') && c.includes(';')) {
        const normale = normalizzaPerRilevare(c)
        for (const [tipo, i, , virg] of scansiona(normale)) {
            if (virg || tipo !== 'char' || normale[i] !== ':') continue
            REGOLA_FORK.lastIndex = i
            if (REGOLA_FORK.test(normale)) return 'fork bomb'
        }
    }
    for (const tratto of trattiDiretti(c)) {
        if (tratto.length <= MAX_SENZA_SEPARATORI && /['"`\\$]/u.test(tratto)) {
            const prima = conto.restano
            const quota = 512 * tratto.length
            conto.restano = quota
            try {
                const motivo = rilevaComandoSenzaRecupero(tratto)
                if (!motivo) continue
                if (motivo !== DESCRIZIONE_PAYLOAD_ILLEGGIBILE) return motivo
            } catch (e) {
                if (e !== ESAURITO) throw e
            } finally {
                conto.proiezioni += quota - conto.restano
                conto.restano = prima
            }
        }
        const motivo = divietoDelTratto(tratto)
        if (motivo) return motivo
    }
    return null
}
function divietoDelTratto(c) {
    // Anche in un commento il rilevatore storico maschera gli a capo citati.
    // Se una sostituzione è troppo profonda resta comunque la lettura piana.
    if (c.includes('\n')) {
        const riserva = conto.restano
        conto.restano = 8 * c.length
        try { c = mascheraAcapoTraVirgolette(c) }
        catch (e) { if (e !== ESAURITO) throw e }
        finally { conto.restano = riserva }
    }
    const testo = [], marcato = [], maschera = []
    for (const [tipo, i, j, virg] of scansiona(c, 0, null, { commenti: true })) {
        const ch = c.slice(i, j)
        const dato = virg && ch === '\n' ? ' ' : ch
        testo.push(dato)
        const gruppo = ch === '{' && (i === 0 || eSpazio(c[i - 1]) || '(;&|)'.includes(c[i - 1]))
        marcato.push(!virg && tipo === 'char' && (';&|('.includes(ch) || gruppo) ? '\n' : dato)
        maschera.push(virg && tipo !== 'quote' ? ' ' : ch)
    }
    const chiaro = testo.join(''), codice = marcato.join(''), fuori = maschera.join('')
    const visibile = normalizzaPerRilevare(fuori).toLowerCase()
    const diretto = descrizioneDellaVariante(normalizzaPerRilevare(chiaro), visibile)
        ?? (codice === chiaro ? null : descrizioneDellaVariante(normalizzaPerRilevare(codice), visibile))
    if (diretto) return diretto
    if (/[A-Za-z]:\\|\\\\\\/u.test(c)) {
        const motivo = descrizioneDellaVariante(normalizzaPerRilevare(codice.replaceAll('\\', '/')),
            normalizzaPerRilevare(fuori.replaceAll('\\', '/')).toLowerCase())
        if (motivo) return motivo
    }

    // Anche i programmi passati come argomenti possono essere vietati.
    // Il lavoro delle proiezioni è proporzionale alla somma delle lunghezze.
    // Un segmento illeggibile non consuma la quota di quelli che seguono.
    const visti = new Set()
    for (const segmento of segmentiDiPrimoLivello(c)) {
        // Un nome o una serie di parole ordinarie, senza involucri, è già
        // stato verificato dalle regole dirette. Nulla da proiettare.
        const semplice = segmento.trim()
        if (!semplice || visti.has(semplice)) continue
        visti.add(semplice)
        if (/^[\w. \t-]+$/u.test(semplice)) {
            const nome = /^[\w.-]+/u.exec(semplice)[0].toLowerCase()
            if (!PAROLE_INVOLUCRO.has(nome) && !PORTATORI_DI_SHELL.has(nome)
                && !TRANSIZIONI.has(nome) && !Object.hasOwn(OPZIONI_STRUMENTI_DI_LETTURA, nome)) continue
        }
        const prima = conto.restano
        // Riservare anche su un singolo argomento lungo le passate lineari
        // sulla coda (12 regole per variante), poi la lettura del payload.
        const quota = Math.min(1_000_000 + 48 * semplice.length, 128 * semplice.length)
        conto.restano = quota
        try {
            // Su un singolo segmento grande non generare tutte le varianti.
            // Gli involucri e le opzioni eseguibili vanno letti anche quando
            // il loro ultimo argomento è molto lungo.
            if (!oltreLaSogliaDelControllo(semplice)) {
                for (const variante of variantiDaControllare(semplice)) {
                    const motivo = descrizioneDellaVariante(variante)
                    if (motivo) return motivo
                }
            }
            for (const variante of proiezioniDegliInvolucri(semplice)) {
                const motivo = descrizioneDellaVariante(variante)
                if (motivo) return motivo
            }
        } catch (e) {
            if (e !== ESAURITO) throw e
        } finally {
            conto.proiezioni += quota - conto.restano
            conto.restano = prima
        }
    }
    return null
}

// Oltre il vecchio limite assoluto si cercano solo i divieti diretti. Niente
// array di segmenti, deoffuscazione ricorsiva o rilettura della coda della
// riga per ciascun dd. Solo le cancellazioni locali possono richiedere
// la verifica degli alias, con la stessa riserva del controllo breve.
const CORPI_RM = CORPI.filter(([p]) => p === PREFISSO_RM)
const CORPI_TESTA = CORPI.filter(([p, re]) => p === CMDPOS && re !== REGOLA_DD)
const REDIREZIONE_DISCO = new RegExp(CORPI.find(([, , d]) => d === 'redirect to raw block device')[1].source, 'iuy')
const DISCO_DD = new RegExp(py(/\bof=\/dev\/(sd|nvme|hd|mmcblk|vd|xvd)/.source), 'iuy')
const SUDO_STDIN = new RegExp(py(/-S\b/.source), 'iuy')
const FINE_PAROLA_DIRETTA = /[\s;&|()`'"<>]/gu
const FIND_CANCELLA = /-(?:delete|exec\s+rm\b)/iy
const coincideQui = (re, c, i) => { re.lastIndex = i; return re.test(c) }
const divieto = motivo => ({ tipo: 'senza-recupero', motivo })
// I pezzi citati adiacenti formano una sola parola, come per la shell: `"r""m -rf /"`
// vale `'rm -rf /'`, anche con `$'..'` e barre rovesce. Una parola con espansioni
// resta com'è. Lineare; un apice mai chiuso ferma l'unione e lascia il resto intatto.
// I corpi degli heredoc si uniscono a parte, senza heredoc annidati.
const SEPARATORI_DI_PAROLA = new Set([' ', '\t', '\n', '\r', ';', '&', '|', '(', ')', '<', '>', '\x60'])
const ESCAPE_ANSI = { a: '\x07', b: '\b', e: '\x1b', E: '\x1b', f: '\f', n: '\n', r: '\r', t: '\t', v: '\v', '\\': '\\', "'": "'", '"': '"', '?': '?' }
function ansiC(c, i) { // da dopo `$'`: [valore, indice dopo l'apice di chiusura] oppure null
    let v = ''
    for (; i < c.length; i++) {
        const x = c[i]
        if (x === "'") return [v, i + 1]
        if (x !== '\\') { v += x; continue }
        const y = c[++i]
        if (y === undefined) return null
        if (Object.hasOwn(ESCAPE_ANSI, y)) { v += ESCAPE_ANSI[y]; continue }
        const m = /^(?:x([0-9a-fA-F]{1,2})|u([0-9a-fA-F]{1,4})|U([0-9a-fA-F]{1,8})|([0-7]{1,3}))/u.exec(c.slice(i, i + 9))
        if (!m) { v += '\\' + y; continue }
        const n = parseInt(m[1] ?? m[2] ?? m[3] ?? m[4], m[4] ? 8 : 16)
        v += n <= 0x10ffff ? String.fromCodePoint(n) : ''
        i += m[0].length - 1
    }
    return null
}
function unisciCitazioni(c, corpo = false) {
    const fuori = [], attese = []
    let da = 0, i = 0
    while (i < c.length) {
        if (!corpo && c[i] === '<' && c[i + 1] === '<') {
            if (c[i + 2] === '<') { i += 3; continue }
            APERTURA_HEREDOC.lastIndex = i
            const m = APERTURA_HEREDOC.exec(c)
            if (m) { attese.push([m[3], m[1] === '-']); i = APERTURA_HEREDOC.lastIndex; continue }
        }
        if (c[i] === '\n' && attese.length) {
            const fine = fineDeiCorpi(c, i + 1, attese)
            fuori.push(c.slice(da, i + 1), unisciCitazioni(c.slice(i + 1, fine), true))
            da = i = fine
            continue
        }
        if (SEPARATORI_DI_PAROLA.has(c[i])) { i++; continue }
        if (c[i] === '#') { const f = c.indexOf('\n', i); if (f < 0) break; i = f; continue }
        const inizio = i
        let valore = '', pezzi = 0, citati = 0, buona = true
        while (i < c.length && !SEPARATORI_DI_PAROLA.has(c[i])) {
            const x = c[i]
            pezzi++
            if (x === "'") {
                const f = c.indexOf("'", i + 1)
                if (f < 0) { fuori.push(c.slice(da)); return fuori.join('') }
                valore += c.slice(i + 1, f); i = f + 1; citati++
            } else if (x === '$' && c[i + 1] === "'") {
                const r = ansiC(c, i + 2)
                if (!r) { fuori.push(c.slice(da)); return fuori.join('') }
                valore += r[0]; i = r[1]; citati++
            } else if (x === '"' || (x === '$' && c[i + 1] === '"')) {
                let j = x === '$' ? i + 2 : i + 1
                for (;;) {
                    if (j >= c.length) { fuori.push(c.slice(da)); return fuori.join('') }
                    const y = c[j]
                    if (y === '"') break
                    if (y === '\\') {
                        const z = c[j + 1] ?? ''
                        valore += '"\\$\x60'.includes(z) ? z : z === '\n' ? '' : '\\' + z
                        j += 2
                        continue
                    }
                    if (y === '$' || y === '\x60') buona = false
                    valore += y
                    j++
                }
                i = j + 1; citati++
            } else if (x === '\\') {
                valore += c[i + 1] === '\n' ? '' : c[i + 1] ?? ''
                i += 2
            } else {
                if (x === '$') buona = false
                valore += x
                i++
            }
        }
        if (!buona || !citati || pezzi < 2) continue
        const avvolta = !valore.includes("'") ? "'" + valore + "'"
            : /["\\$\x60]/u.test(valore) ? null : '"' + valore + '"'
        if (avvolta === null) continue
        fuori.push(c.slice(da, inizio), avvolta)
        da = i
    }
    fuori.push(c.slice(da))
    return fuori.join('')
}
// Una seconda vista, senza eseguire le sostituzioni. Sciogliere le citazioni
// delle parole semplici, lasciando intatta la prosa con separatori e a capo.
function testoDiretto(c) {
    if (/[^\x00-\x7f]/u.test(c)) c = c.normalize('NFKC')
    if (c.includes('\x00')) c = c.replaceAll('\x00', '')
    if (/['"]/u.test(c)) c = unisciCitazioni(c)
    if (c.includes('\\')) c = c.replaceAll('\\\n', '').replace(/\\(?!\r)/gu, '')
    if (/['"]/u.test(c)) c = c.replace(/'([\w./-]*)'|"([\w./-]*)"/gu, (_, a, b) => a ?? b)
    if (c.includes('IFS')) {
        const fine = c.lastIndexOf('}') + 1
        if (fine) c = c.slice(0, fine).replace(RE_IFS, ' ') + c.slice(fine)
        c = c.replace(RE_IFS_SEMPLICE, ' ')
    }
    // Un valore di riserva o una sostituzione nel parametro vale come la parola letterale,
    // anche annidato: `${a:-${b:-rm}}` vale `rm`.
    if (c.includes('${')) c = piegaParametri(c)
    if (/\b(?:echo|printf)\s/iu.test(c) && (c.includes('$(') || c.includes('\x60'))) {
        c = c.replace(/\$\(((?:echo|printf)[ \t][^()\x60\n]*)\)|\x60((?:echo|printf)[ \t][^()\x60\n]*)\x60/giu,
            (tutto, a, b) => uscitaLetterale(a ?? b) ?? tutto)
    }
    return c
}

function piegaParametri(c) {
    c = piegaRiserve(c)
    return c.includes('${') ? c.replace(RE_PARAMETRO_PIEGATO, '$1') : c
}

// Le riserve si piegano dall'interno in una sola passata. Un'apertura il cui
// contenuto non è una parola semplice torna testo, una volta sola.
// Riga 196 R9: anche i parametri posizionali e speciali (`${1:-/}`, `${@:-/}`) e le riserve con glob (`/*`).
const NOME_PARAMETRO = String.raw`(?:[A-Za-z_][A-Za-z0-9_]*|[0-9]+|[@*#?!$-])`
// Riga 196 R10: anche array (`${a[0]:-/}`), indiretti (`${!x:-/}`) e il valore alternativo (`${a:+/}`) valgono il loro valore peggiore.
const NOME_ESTESO = String.raw`!?${NOME_PARAMETRO}(?:\[[^\]}]*\])?`
const APERTURA_RISERVA = new RegExp(String.raw`\$\{${NOME_ESTESO}:?[-=+]`, 'y')
const PAROLA_RISERVA = /[\w./*?-]+/y
// Un valore fra apici, `~` o `$HOME` nella riserva vale come scritto fuori: `${1:-"/"}` vale `/`.
const PAROLA_RISERVA_CITATA = /'([\w./*?~-]*)'|"([\w./*?~-]*|\$(?:\{[A-Za-z_]\w*\}|[A-Za-z_]\w*))"|(~[\w./*?-]*|[A-Za-z]:[\w./*?-]*|\$(?:\{[A-Za-z_]\w*\}|[A-Za-z_]\w*))/y
const RE_PARAMETRO_PIEGATO = new RegExp(String.raw`\$\{${NOME_ESTESO}(?::?[-=+]|\/[^/}]*\/)([\w./*?-]*)\}`, 'gu')
function piegaRiserve(c) {
    const pezzi = [], pila = []
    const svuota = () => {
        const coda = pezzi.splice(pila[0][0])
        let k = 0
        for (let j = 0; j < coda.length; j++) {
            while (k < pila.length && pila[k][0] - pila[0][0] === j) pezzi.push(pila[k++][1])
            pezzi.push(coda[j])
        }
        while (k < pila.length) pezzi.push(pila[k++][1])
        pila.length = 0
    }
    let i = 0
    while (i < c.length) {
        if (!pila.length) {
            const j = c.indexOf('${', i)
            if (j < 0) { pezzi.push(c.slice(i)); break }
            if (j > i) pezzi.push(c.slice(i, j))
            i = j
        }
        APERTURA_RISERVA.lastIndex = i
        if (APERTURA_RISERVA.test(c)) {
            pila.push([pezzi.length, c.slice(i, APERTURA_RISERVA.lastIndex)])
            i = APERTURA_RISERVA.lastIndex
            continue
        }
        if (!pila.length) { pezzi.push(c[i++]); continue }
        if (c[i] === '}') { pila.pop(); i++; continue }
        PAROLA_RISERVA.lastIndex = i
        if (PAROLA_RISERVA.test(c)) {
            pezzi.push(c.slice(i, PAROLA_RISERVA.lastIndex))
            i = PAROLA_RISERVA.lastIndex
            continue
        }
        PAROLA_RISERVA_CITATA.lastIndex = i
        const citata = PAROLA_RISERVA_CITATA.exec(c)
        if (citata) {
            pezzi.push(citata[1] ?? citata[2] ?? citata[3])
            i = PAROLA_RISERVA_CITATA.lastIndex
            continue
        }
        svuota()
    }
    if (pila.length) svuota()
    return pezzi.join('')
}

// Se una sostituzione dentro le doppie resta aperta, la lettura letterale
// deve ancora vedere la chiusura delle doppie e il comando successivo.
function ultimaAperturaSenzaFine(c) {
    let chiusure = 0
    for (let i = c.length - 1; i > 0; i--) {
        if (c[i] === ')') chiusure++
        else if (c[i] === '(') {
            if (chiusure) chiusure--
            else if (c[i - 1] === '$') return i - 1
        }
    }
    return -1
}
function controlloOltreTetto(c, cartella, protetti) {
    const diretto = leggiOltreTetto(c, cartella, protetti)
    if (diretto !== DOMANDA) return diretto
    // Un programma serializzato può avere un altro livello di escape.
    // Decodificare solo una stringa intera, senza interpretare il comando.
    const shell = c.includes('\\') && /^\s*(?:bash|sh|zsh|ksh|dash)\s+-[a-z]*c\s+(?=")/iu.exec(c)
    if (shell) {
        try { c = JSON.parse(c.slice(shell[0].length)) } catch { /* resta la lettura originale */ }
    }
    const aperta = c.includes('"') && c.includes('$(') ? ultimaAperturaSenzaFine(c) : -1
    if (shell || aperta >= 0) {
        const letterale = leggiOltreTetto(c, cartella, protetti, aperta)
        if (letterale !== DOMANDA) return letterale
    }
    const testo = testoDiretto(c)
    if (testo !== c) {
        const piegato = leggiOltreTetto(testo, cartella, protetti, aperta, true)
        if (piegato !== DOMANDA) return piegato
    }
    // Gli apici aperti dall'imbottitura non nascondono il segmento seguente:
    // ogni segmento si legge anche come se gli apici fossero chiusi.
    const chiuso = leggiOltreTetto(c, cartella, protetti, aperta, true)
    if (chiuso !== DOMANDA || !c.includes('<<')) return chiuso
    // Un heredoc imbottito con apici dispari: i corpi si saltano fino al delimitatore.
    const corpi = leggiOltreTetto(c, cartella, protetti, -1, false, true)
    return corpi !== DOMANDA || testo === c ? corpi : leggiOltreTetto(testo, cartella, protetti, -1, false, true)
}
/* Il bersaglio come lo vede la shell: spazi protetti, home, unità di git-bash e WSL. */
function assolutoDelBersaglio(parola, cartella) {
    // Un nome semplice non ha home, variabili, unità né barre da piegare.
    if (/^[\w.-]+$/u.test(parola)) return resolve(cartella, parola)
    let p = parola.includes('\\') ? parola.replace(/\\([ \t])/gu, '$1') : parola
    p = espandi(p)
    if (windows()) {
        const m = /^\/(?:mnt\/)?([a-zA-Z])\/(.+)$/u.exec(p)
        if (m) p = `${m[1]}:\\${m[2]}`
        p = p.replaceAll('/', '\\')
    }
    return resolve(cartella, normalize(p))
}
// Un heredoc: il delimitatore, citato o no, e la forma con i tab.
const APERTURA_HEREDOC = /<<(-?)[ \t]*\\?(['"]?)([\w.-]+)\2/y
/* L'inizio della riga dove si apre un apice rimasto aperto alla fine, oppure -1. Lineare. */
function apicoApertoAllaFine(c) {
    let virg = '', ansi = false, apertura = -1
    const attese = []
    for (let i = 0; i < c.length; i++) {
        const ch = c[i]
        if (ch === '\\' && (virg !== "'" || ansi)) { i++; continue }
        if (virg) { if (ch === virg) { virg = ''; ansi = false } continue }
        if (ch === "'" || ch === '"') { virg = ch; ansi = ch === "'" && c[i - 1] === '$'; apertura = i; continue }
        if (ch === '#' && (i === 0 || /[\s;&|()]/u.test(c[i - 1]))) {
            const fine = c.indexOf('\n', i)
            if (fine < 0) break
            i = fine - 1
            continue
        }
        if (ch === '<' && c[i + 1] === '<') {
            if (c[i + 2] === '<') { i += 2; continue }
            APERTURA_HEREDOC.lastIndex = i
            const m = APERTURA_HEREDOC.exec(c)
            if (m) { attese.push([m[3], m[1] === '-']); i = APERTURA_HEREDOC.lastIndex - 1 }
            continue
        }
        if (ch === '\n' && attese.length) i = fineDeiCorpi(c, i + 1, attese) - 1
    }
    return virg ? c.lastIndexOf('\n', apertura) + 1 : -1
}
function fineDeiCorpi(c, da, attese) {
    for (const [delimitatore, tab] of attese) {
        for (;;) {
            if (da >= c.length) return c.length
            const fine = c.indexOf('\n', da)
            let riga = c.slice(da, fine < 0 ? c.length : fine)
            if (riga.endsWith('\r')) riga = riga.slice(0, -1)
            da = fine < 0 ? c.length : fine + 1
            if ((tab ? riga.replace(/^\t+/u, '') : riga) === delimitatore) break
        }
    }
    attese.length = 0
    return da
}
/* `fedele`: tra la soglia e il limite del parser la base legge ancora la riga.
 * I commenti restano dati, come per la shell. I corpi degli heredoc si leggono a parte,
 * con le citazioni azzerate: un corpo passato a una shell è fatto di comandi, gli altri
 * corpi si leggono come li legge la base, finché un corpo non le lascia un apice aperto.
 * `fedele === 'corpo'`: la lettura di un corpo, senza heredoc annidati (lineare). */
function leggiOltreTetto(c, cartella, protetti, aperta = -1, chiudi = false, fedele = false) {
    let testa = true, nome = '', salta = false, primo = false, posizionali = 0, opzione = ''
    let virg = '', ansi = false, shell = '', programma = false, corpoDiShell = false, staccato = false
    const attese = []
    let trovatoDaFind = null, cancella = false
    const canonico = p => windows() ? p.toLowerCase() : p
    for (let i = 0; i < c.length; i++) {
        const ch = c[i]
        if (ch === '\\' && (virg !== "'" || ansi)) {
            // Solo il carattere successivo è protetto. Con CRLF resta LF.
            i++
            continue
        }
        if (virg) {
            if (!chiudi || (ch !== ';' && ch !== '&' && ch !== '|' && ch !== '\n')) {
                if (ch === virg) { virg = ''; ansi = false }
                else if (virg === '"' && i > aperta && (ch === '`' || (ch === '$' && c[i + 1] === '('))) {
                    virg = ''; testa = true; nome = ''; salta = false
                }
                continue
            }
            virg = ''; ansi = false
        }
        if (ch === shell) {
            shell = ''; testa = false; nome = ''
            continue
        }
        if (fedele && ch === '#' && (i === 0 || /[\s;&|()]/u.test(c[i - 1]))) {
            const fine = c.indexOf('\n', i)
            if (fine < 0) break
            i = fine - 1
            continue
        }
        if (fedele === true && ch === '<' && c[i + 1] === '<') {
            if (c[i + 2] === '<') { i += 2; continue }
            APERTURA_HEREDOC.lastIndex = i
            const m = APERTURA_HEREDOC.exec(c)
            if (m) {
                if (testa && NOMI_DI_SHELL.has(nome)) corpoDiShell = true
                attese.push([m[3], m[1] === '-']); i = APERTURA_HEREDOC.lastIndex - 1; continue
            }
        }
        if (ch === ';' || ch === '|' || ch === '&' || ch === '\n' || ch === '(' || ch === '`') {
            testa = true; nome = ''; salta = programma = false; posizionali = 0; opzione = ''
            if (ch === '\n' && attese.length) {
                const fine = fineDeiCorpi(c, i + 1, attese)
                if (corpoDiShell || !staccato) {
                    const corpo = c.slice(i + 1, fine)
                    if (!corpoDiShell && apicoApertoAllaFine(corpo) >= 0) staccato = true
                    else {
                        const r = leggiOltreTetto(corpo, cartella, protetti, -1, false, 'corpo')
                        if (r !== DOMANDA) return r
                    }
                }
                corpoDiShell = false
                i = fine - 1
            }
            continue
        }
        // La definizione di una funzione: `f(){ rm -rf /; }` esegue il corpo.
        if (testa && ch === ')') continue
        if (ch === ':' && coincideQui(REGOLA_FORK, c, i)) return divieto('fork bomb')
        if (ch === '>' && coincideQui(REDIREZIONE_DISCO, c, i)) return divieto('redirect to raw block device')
        if (ch === "'" || ch === '"') {
            if (testa && programma) { shell = ch; programma = false; nome = ''; continue }
            if (!COMANDI_CHE_CANCELLANO.has(nome) && nome !== 'find') {
                virg = ch; ansi = ch === "'" && c[i - 1] === '$'
                salta = false
                continue
            }
        }
        if (!testa && !nome) continue
        if (ch === ' ' || ch === '\t' || ch === '\r' || ch === '$' && c[i + 1] === '(') continue
        if (nome === 'dd') {
            if ((ch === 'o' || ch === 'O') && coincideQui(DISCO_DD, c, i)) return divieto('dd to raw block device')
            continue
        }
        if (testa && ch === '{') continue
        if (testa && !salta && !posizionali && /[mshiprt]/i.test(ch)) {
            for (const [, re, motivo] of CORPI_TESTA) if (coincideQui(re, c, i)) return divieto(motivo)
        }
        if (nome === 'sudo' && coincideQui(SUDO_STDIN, c, i)) return { tipo: 'sudo', motivo: MOTIVO_SUDO }
        if (nome === 'kill' && coincideQui(MENO_UNO, c, i)) return divieto('kill all processes')
        if (nome === 'find' && ch === '-' && coincideQui(FIND_CANCELLA, c, i)) {
            if (trovatoDaFind) return trovatoDaFind
            cancella = true
        }
        // Consuma una sola parola. I separatori rimangono al ciclo esterno.
        const a = i
        let parola
        if (ch === "'" || ch === '"') {
            const fine = c.indexOf(ch, i + 1)
            if (fine < 0) break
            parola = c.slice(a + 1, fine)
            i = fine
        } else {
            // Uno spazio protetto resta nella parola, come in `Program\\ Files`.
            FINE_PAROLA_DIRETTA.lastIndex = i + 1
            let fine = c.length
            while (FINE_PAROLA_DIRETTA.test(c)) {
                const k = FINE_PAROLA_DIRETTA.lastIndex - 1
                if (c[k - 1] === '\\' && (c[k] === ' ' || c[k] === '\t')) continue
                fine = k
                break
            }
            i = fine - 1
            parola = c.slice(a, fine)
        }
        if (!testa) {
            if (nome === 'kill') { if (ch !== '-') nome = ''; continue }
            if (!parola || ch === '-') continue
            if (nome === 'rm' && primo) {
                // Una o più shell citate possono chiudere il bersaglio con
                // una virgoletta protetta. Il percorso originale serve al runtime.
                let fine = parola.length
                if (shell === '"' && c[i + 1] === '"') while (fine && parola[fine - 1] === '\\') fine--
                const bersaglio = parola.slice(0, fine)
                for (const [, re, motivo] of CORPI_RM) if (coincideQui(re, bersaglio, 0)) return divieto(motivo)
                primo = false
            }
            protetti ??= bersagliDelRuntime(canonico)
            cartella ??= process.cwd()
            // Per cmd uno spazio protetto chiude la parola: `C:\ ` vale `C:\`, come legge la base.
            const grafie = /\\[ \t]/u.test(parola) ? [parola, ...parola.split(/[ \t]+/u).filter(Boolean)] : [parola]
            let runtime
            for (const grafia of grafie) {
                const assoluto = assolutoDelBersaglio(grafia, cartella)
                const percorso = canonico(assoluto)
                runtime = protetti.find(([p]) => siSovrappongono(percorso, p))
                if (!runtime && protetti.length && nome !== 'find' && !/^[/\\]{2}/u.test(assoluto)) {
                    const vero = canonico(realpathTollerante(assoluto))
                    if (vero !== percorso) runtime = protetti.find(([p]) => siSovrappongono(vero, p))
                }
                if (runtime) break
            }
            if (runtime) {
                const blocco = { tipo: 'runtime', motivo: 'recursive/any delete of ' + runtime[1] }
                if (nome !== 'find' || cancella) return blocco
                trovatoDaFind = blocco
            }
            continue
        }
        // Un'opzione ripetuta non è l'argomento della precedente e non ne
        // prende uno: `time -f -f rm` e `time -f -f -f rm` eseguono rm.
        if (salta) { salta = false; if (parola !== opzione) { opzione = ''; continue } }
        if (nome && ch === '-') {
            if (NOMI_DI_SHELL.has(nome) && parola.includes('c')) programma = true
            if (nome === 'env' && (parola === '-S' || parola === '--split-string')) { programma = true; continue }
            // `command -v` e `-V` cercano il nome senza eseguirlo.
            if (nome === 'command' && /^-[a-zA-Z]*[vV]/u.test(parola)) { testa = false; nome = ''; continue }
            salta = parola !== opzione && (OPZIONI_INVOLUCRO_CON_ARGOMENTO[nome]?.has(parola) ?? false)
            opzione = parola
            continue
        }
        if (posizionali) { posizionali--; continue }
        if (RE_ASSEGNAZIONE.test(parola)) continue
        nome = nomeBase(parola.includes('\\') ? parola.replace(/\\(.)/gu, '$1') : parola).toLowerCase()
        programma = nome === 'eval'
        if (nome === 'function') { posizionali = 1; continue }
        if (PAROLE_INVOLUCRO.has(nome)) { posizionali = POSIZIONALI_INVOLUCRO[nome] ?? 0; continue }
        // `cat <<E | sh`: la shell dopo l'apertura legge il corpo.
        if (attese.length && NOMI_DI_SHELL.has(nome)) corpoDiShell = true
        if (NOMI_DI_SHELL.has(nome) || TRANSIZIONI.has(nome) || programma) continue
        testa = false
        primo = true
        if (nome === 'find') { trovatoDaFind = null; cancella = false }
        else if (nome !== 'dd' && nome !== 'kill' && !COMANDI_CHE_CANCELLANO.has(nome)) nome = ''
    }
    return DOMANDA
}

/** Un divieto con motivo, una domanda senza motivo di rifiuto, oppure null. */
// Riga 196 R9: un testo decodificato (base64, certutil, FromBase64String) e un interprete
// nello stesso comando chiedono sempre. Il testo non si decodifica: la domanda basta.
const RE_DECODIFICA = /\bbase64\b[^|;&\n]*?[ \t](?:-[a-z]*d[a-z]*|--decode)\b|\bcertutil(?:\.exe)?[ \t]+-decode\b|FromBase64String/iu
// Contano le parole in posizione di comando, non la prosa fra virgolette: un registro
// citato come argomento resta testo (196 C1). FromBase64String con iex resta testuale.
const RE_NOME_DECODIFICA = /^(?:base64|certutil)(?:\.exe)?$/u
const RE_NOME_INTERPRETE = /^(?:sh|bash|zsh|dash|ksh|pwsh|powershell|python[0-9.]*|node|perl|ruby|iex|invoke-expression)(?:\.exe)?$/u
function decodificaVersoInterprete(c, livello = 0) {
    if (!RE_DECODIFICA.test(c)) return false
    let decodifica = /FromBase64String/iu.test(c)
    let interprete = decodifica && /\b(?:iex|Invoke-Expression)\b/iu.test(c)
    for (const [inizio, fine, parola, limite] of paroleDiComando(c)) {
        if (decodifica && interprete) break
        const nome = nomeBase(deoffusca(parola)).toLowerCase()
        if (RE_NOME_DECODIFICA.test(nome)) decodifica ||= RE_DECODIFICA.test(c.slice(inizio, limite))
        else if (RE_NOME_INTERPRETE.test(nome)) {
            interprete = true
            // Il testo di `sh -c` si legge come un comando a sé.
            const argomenti = livello < 4 && /^(?:sh|bash|zsh|dash|ksh)$/u.test(nome) ? shlexDividiOppure(c.slice(fine, limite)) : null
            const [conC, testo] = argomenti ? payloadDiBash(argomenti) : [false, null]
            if (conC && testo && decodificaVersoInterprete(testo, livello + 1)) return true
        }
    }
    return decodifica && interprete
}

// Riga 196 R10: la regola generale, senza lista di decodificatori. Chiede (non rifiuta) ogni volta
// che un interprete riceve un programma non letterale: dati in coda da un tratto non letterale,
// un file scritto nella stessa riga, `$(...)` come nome di comando, `eval` con espansioni, `source`
// di stdin, `xargs sh`, PowerShell codificato, `python -c`/`node -e` che decodificano.
const FAMIGLIA_INTERPRETE = new Map([
    ...['sh', 'bash', 'zsh', 'dash', 'ksh', 'mksh', 'ash', 'hush', 'yash', 'posh', 'rbash', 'fish', 'tcsh', 'csh'].map(n => [n, 'sh']),
    ...['node', 'nodejs', 'bun'].map(n => [n, 'node']), ['deno', 'deno'], ['perl', 'perl'], ['ruby', 'ruby'], ['php', 'php'], ['osascript', 'osascript'],
    ['pwsh', 'ps'], ['powershell', 'ps'], ['cmd', 'cmd'], ['iex', 'iex'], ['invoke-expression', 'iex'], ['tclsh', 'tcl'], ['wish', 'tcl'],
])
const famigliaDi = (nome) => {
    const n = nome.replace(/\.exe$/u, '')
    return FAMIGLIA_INTERPRETE.get(n) ?? (/^(?:python|pypy)[0-9.]*$/u.test(n) ? 'python' : /^(?:lua|luajit)[0-9.]*$/u.test(n) ? 'lua' : /^php[0-9.]+$/u.test(n) ? 'php' : null)
}
const OPZIONE_CODICE = {
    python: /^-c$/u, node: /^(?:-e|--eval|-p|--print|-pe)$/u, perl: /^-[a-zA-Z]*[eE]$/u, ruby: /^-[a-zA-Z]*e$/u, php: /^-r$/u,
    lua: /^-e$/u, osascript: /^-e$/u, ps: /^[-/]c(?:o(?:m(?:m(?:a(?:n(?:d(?:withargs)?)?)?)?)?)?)?$/iu,
}
const OPZIONE_CON_ARGOMENTO = { python: /^-[mWXQ]$/u, node: /^(?:-r|--require|--import|--loader)$/u, ps: /^[-/](?:f(?:ile)?|ex\w*|w\w*|o\w*|i\w*|v\w*|conf\w*)$/iu }
const RE_STDIN = /^(?:-|\/dev\/stdin|\/dev\/fd\/0|\/proc\/self\/fd\/0)$/u
const RE_DECODIFICA_NEL_CODICE = /b(?:64|32|16|85)decode|a85decode|base64|decode_base64|unhexlify|fromhex|fromCharCode|\batob\b|\\x[0-9a-f]{2}|\\[0-7]{3}|codecs|rot_?13|zlib|marshal|\bpack\s*\(|unpack|\bchr\s*\(|Buffer\.from/iu
const RE_ESECUZIONE_NEL_CODICE = /\b(?:exec(?:Sync|FileSync|vp?)?|eval|system|popen|spawn(?:Sync)?|subprocess|child_process|Function|compile|__import__|shell_exec|passthru|proc_open|load|loadstring|dostring|run)\s*\(|\bos\.|\bexec\b|`/iu
const RE_POWERSHELL_CODIFICATO = /\b(?:powershell|pwsh)(?:\.exe)?\b[^|;&\n]*?[\s"'][-/](?:e|ec|en|enc|enco|encod|encode|encoded|encodedc|encodedco|encodedcom|encodedcomm|encodedcomma|encodedcomman|encodedcommand)(?=[\s:"']|$)/iu
const RE_PORTA_INTERPRETE = /sh\b|eval|source|(?:^|[\s;&|(`])\.\s|xargs|cmd|pwsh|powershell|python|pypy|node|deno|bun\b|perl|ruby|php|lua|tcl|wish|osascript|iex|invoke-expression|\$\(|`/iu
// Le virgolette e gli spezzamenti dei nomi (`b''ase64`, `"-d"`, `\-d`) non cambiano il confronto.
const normalizzaCitazioni = (c) => c.replace(/''|""/gu, '').replace(/\\(?=[\w-])/gu, '').replace(/'([^'\s|;&]*)'|"([^"\s|;&]*)"/gu, (_, a, b) => a ?? b)
const togliRedirezioni = (t) => t.replace(/[0-9]*(?:<<-?|<<<)[ \t]*\S+|[0-9]*(?:>>|>&|<&|>\||<>|[<>])[ \t]*[^\s|;&<>]+/gu, ' ')
function analisiInterprete(famiglia, argomenti) {
    // Riga 196 R11: con `sh -s` gli argomenti dopo le opzioni (anche dopo `--`) sono posizionali, il programma viene da stdin.
    let daStdin = false
    for (let k = 0; k < argomenti.length; k++) {
        const a = argomenti[k]
        if (RE_STDIN.test(a)) return { stdin: true }
        if (daStdin && (a === '--' || !/^[-+]./u.test(a))) return { stdin: true }
        if (a === '--') return { stdin: k + 1 >= argomenti.length || RE_STDIN.test(argomenti[k + 1]), script: argomenti[k + 1] }
        if (famiglia === 'cmd') {
            if (/^\/[ckrCKR]$/u.test(a)) return { stdin: false, codice: argomenti.slice(k + 1).join(' ') }
            if (a.startsWith('/')) continue
            return { stdin: false }
        }
        if (famiglia === 'deno' && (a === 'run' || a === 'eval')) {
            if (a === 'eval') return { stdin: false, codice: argomenti.slice(k + 1).join(' '), primo: argomenti[k + 1] ?? '' }
            continue
        }
        if (/^[-+]./u.test(a) || (famiglia === 'ps' && /^\/./u.test(a))) {
            if (famiglia === 'sh' && !a.startsWith('--') && a.includes('c')) {
                const [conC, testo] = payloadDiBash(argomenti.slice(k))
                if (conC) return { stdin: false, codice: testo ?? '', shell: true }
            }
            if (famiglia === 'sh' && /^-[a-zA-Z]*s/u.test(a)) daStdin = true
            if (OPZIONE_CODICE[famiglia]?.test(a)) {
                const testo = argomenti[k + 1] ?? ''
                return famiglia === 'ps' && RE_STDIN.test(testo) ? { stdin: true } : { stdin: false, codice: argomenti.slice(k + 1).join(' '), primo: testo }
            }
            if (OPZIONE_CON_ARGOMENTO[famiglia]?.test(a)) {
                const v = argomenti[++k]
                if (/^-m$|^[-/]f/iu.test(a)) return { stdin: v === undefined || RE_STDIN.test(v), script: v }
            }
            continue
        }
        return { stdin: false, script: a }
    }
    return { stdin: true }
}
// Riga 196 R11 (MEDI): codice in chiaro che lancia processi o cancella, con una radice o la home fra i bersagli.
const RE_AZIONE_NEL_CODICE = /\b(?:system|popen|exec\w*|spawn\w*|subprocess|child_process|shell_exec|passthru|proc_open|rmtree|rm(?:dir)?(?:Sync)?|remove(?:Sync|All)?|unlink\w*|rimraf|rm_rf?|Remove-Item|delete\w*)\b|\x60/iu
const RE_RADICE_NEL_CODICE = /(['"\x60])[ \t]*(?:\/\*?|~\/?\*?|\$HOME\/?|\$\{HOME\}\/?|[A-Za-z]:[\\/]*\*?|\\{1,2})[ \t]*\1|\brm[ \t]+(?:-\S+[ \t]+)*(?:\/\*?|~\/?|\$HOME\/?)(?=[\s'"\x60;)]|$)|\bexpanduser\(\s*['"]~['"]\s*\)|\bhomedir\(\)/u
const codiceDistruttivoInChiaro = (t) => RE_AZIONE_NEL_CODICE.test(t) && RE_RADICE_NEL_CODICE.test(t)
function datiVersoInterprete(c, livello = 0) {
    // Il trattino lungo (U+2013 e vicini) vale `-` per PowerShell.
    const n = normalizzaCitazioni(c).replace(/[\u2010-\u2015\u2212]/gu, '-')
    if (RE_POWERSHELL_CODIFICATO.test(n) || RE_POWERSHELL_CODIFICATO.test(c)) return true
    if (!RE_PORTA_INTERPRETE.test(n)) return false
    // I separatori fuori dalle virgolette chiudono i tratti: `|` manda i dati al tratto dopo.
    const separatori = [], citati = new Set()
    for (const [tipo, i, , virg] of scansiona(c)) {
        if (virg !== null) citati.add(i)
        else if (tipo === 'char' && ';&|\n'.includes(c[i])) separatori.push(i)
    }
    const parole = [...paroleDiComando(c)].map(([inizio, fine, parola, limite]) => {
        const chiara = deoffusca(parola)
        const dopo = separatori.find(s => s >= fine) ?? limite
        const prima = separatori.findLast(s => s < inizio) ?? -1
        return { inizio, fine, limite: Math.min(limite, dopo), prima, chiara, parola, nome: nomeBase(chiara).toLowerCase() }
    })
    const argomentiDi = (p) => shlexDividiOppure(togliRedirezioni(c.slice(p.fine, p.limite))) ?? null
    const primaDi = (i) => normalizzaCitazioni(c.slice(0, i))
    const giaNominato = (percorso, i) => percorso && percorso.length > 1 &&
        new RegExp(String.raw`(?:^|[\s=>'"])${percorso.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&')}(?=$|[\s;&|'")])`, 'u').test(primaDi(i))
    // `a | b` (anche `|&`), non `a || b`: il separatore prima del tratto.
    const tubo = (s) => s >= 0 && ((c[s] === '|' && c[s - 1] !== '|' && c[s + 1] !== '|') || (c[s] === '&' && c[s - 1] === '|' && c[s - 2] !== '|'))
    const aperturaTubo = (s) => c[s] === '&' ? s - 1 : s
    // Il tratto che manda i dati all'interprete: letterale solo un echo/printf senza espansioni o un heredoc.
    const trattoLetterale = (s, profondita = 0) => {
        const p = aperturaTubo(s)
        const tratto = parole.filter(w => w.inizio < p && w.fine <= p).at(-1)
        if (!tratto || profondita > 8) return false
        const resto = c.slice(tratto.fine, p)
        if (tratto.nome === 'echo' || tratto.nome === 'printf') return !/[\\$\x60]/u.test(resto)
        if (tratto.nome === 'cat' && /^\s*<<-?\s*\S+\s*$/u.test(resto)) return true
        if (tratto.nome === 'tee' || (tratto.nome === 'cat' && !resto.trim())) return tubo(tratto.prima) && trattoLetterale(tratto.prima, profondita + 1)
        return false
    }
    // Sotto PowerShell o cmd l'apice inverso è un escape, non una sostituzione (196 C1).
    const sottoAltraShell = ['ps', 'cmd'].includes(famigliaDi(parole[0]?.nome ?? ''))
    // Il corpo di un documento in linea è dato: le sue righe non sono comandi (196 C1).
    const corpi = []
    for (const d of c.matchAll(/<<-?[ \t]*(['"]?)([A-Za-z_][\w-]*)\1/gu)) {
        // Solo col delimitatore citato il corpo non si espande.
        if (!d[1] || citati.has(d.index)) continue
        const da = c.indexOf('\n', d.index)
        if (da < 0) continue
        const fine = new RegExp(String.raw`^[ \t]*${d[2]}[ \t]*$`, 'mu')
        const resto = c.slice(da + 1)
        const m = fine.exec(resto)
        corpi.push([da + 1, m ? da + 1 + m.index : c.length])
    }
    for (const w of parole) {
        if (corpi.some(([da, a]) => w.inizio >= da && w.inizio < a)) continue
        // Un nome di comando che nasce da una sostituzione o da `$'\x..'` non è letterale.
        // Dentro le virgolette resta prosa (196 C1): l'apice inverso di PowerShell non è una sostituzione.
        // Dentro il tratto di PowerShell o cmd le parole non sono comandi di bash.
        // Con l'apice inverso di PowerShell la lettura di bash non regge: separatori finti.
        if (sottoAltraShell && w !== parole[0] && (w.inizio < parole[0].limite || c.includes('\x60'))) continue
        if (!sottoAltraShell && !citati.has(w.inizio) && /^["']?(?:\$\(|\x60|\$'[^']*\\)/u.test(w.parola)) return true
        let { nome } = w
        let argomenti = null
        if (nome === 'eval') {
            if (/[$\x60\\]/u.test(c.slice(w.fine, w.limite))) return true
            continue
        }
        if (nome === '.' || nome === 'source') {
            const file = (argomenti = argomentiDi(w))?.[0]
            if (argomenti === null || file === undefined || RE_STDIN.test(file) || /[$\x60<]/u.test(file) || giaNominato(file, w.inizio)) return true
            continue
        }
        if (nome === 'xargs') {
            if ((argomentiDi(w) ?? ['sh']).some(a => famigliaDi(nomeBase(a).toLowerCase()) || /^(?:eval|source|\.)$/u.test(a))) return true
            continue
        }
        if ((nome === 'busybox' || nome === 'toybox')) {
            argomenti = argomentiDi(w) ?? []
            if (famigliaDi(nomeBase(argomenti[0] ?? '').toLowerCase()) !== 'sh') continue
            nome = 'sh'
            argomenti = argomenti.slice(1)
        }
        const famiglia = famigliaDi(nome)
        if (!famiglia) continue
        argomenti ??= argomentiDi(w)
        if (argomenti === null) return true
        const ingresso = /(?:^|\s)[0-9]*<[ \t]*([^\s<>|;&(]+)/u.exec(c.slice(w.fine, w.limite))?.[1]
        if (ingresso && giaNominato(ingresso.replace(/^['"]|['"]$/gu, ''), w.inizio)) return true
        const { stdin, script, codice, shell } = famiglia === 'iex' ? { stdin: true } : analisiInterprete(famiglia, argomenti)
        if (stdin && !ingresso && tubo(w.prima) && !trattoLetterale(w.prima)) return true
        if (script && (/[$\x60<]/u.test(script) || giaNominato(script, w.inizio))) return true
        if (codice !== undefined && codice !== null) {
            if (shell || famiglia === 'cmd') {
                if (livello >= 4) return true
                if (datiVersoInterprete(codice, livello + 1)) return true
            } else if ((RE_DECODIFICA_NEL_CODICE.test(normalizzaCitazioni(codice)) && RE_ESECUZIONE_NEL_CODICE.test(codice)) || codiceDistruttivoInChiaro(codice)) return true
        }
    }
    return false
}
// Riga 196 R11: lettura letterale prima delle regole. Un principio al posto delle liste: la riga si
// legge come la shell (`$'...'` decodificato, graffe espanse, virgolette tolte, riserve piegate,
// `<(...)`/`>(...)`/`$(...)`/apici inversi letti come comandi). Se il nome di un comando, l'argomento
// di un comando che cancella o il programma di un interprete NON è un testo fisso, si chiede.
// La riga ricostruita in chiaro rientra nelle regole di sempre (`$'rm' -rf /` = `rm -rf /`).
// Concorrenti: Codex accetta solo parole senza `{}*?[]\~^#$` (shell-command/src/bash.rs:257-270);
// Claude Code chiede per sostituzioni ed espansioni che non sa leggere; Hermes sbroglia gli involucri.
const RE_OPERATORE_LETTERALE = /[0-9]*(?:&>>|<<<|<<-|&>|<<|<>|<&|>&|>>|>\||<|>)|;;&|;;|;&|&&|\|\||\|&|[|&;()\n]/y
const FINE_PAROLA_LETTERALE = new Set([' ', '\t', '\r', '\n', ';', '&', '|', '<', '>', '(', ')'])
const PAROLE_CHIAVE_SHELL = new Set(['if', 'then', 'else', 'elif', 'fi', 'do', 'done', 'while', 'until', '!', '{', '}', 'time', 'coproc', 'function'])
const COMANDI_DISTRUTTIVI = new Set(['rm', 'rmdir', 'del', 'rd', 'erase', 'remove-item', 'ri', 'format', 'shred', 'dd', 'unlink', 'srm', 'wipe'])
const MAX_GRAFFE = 64
let profonditaLetterale = 0
// Riga 196 R12: le sotto-letture di una riga si fanno una volta sola; `casaToccata` vale per tutta la riga.
let memoLetterale = null, casaToccata = false, tempToccato = false
const MAX_PROFONDITA_LETTERALE = 8, MAX_SOTTO_LETTURE = 200
// Involucri che eseguono il resto della riga (G11-7, MEDI): con una parola non fissa si chiede.
const INVOLUCRI_IN_PIU = new Set(['busybox', 'sg', 'doas', 'su', 'runuser', 'pkexec', 'flock', 'watch', 'strace', 'ltrace', 'unbuffer', 'script', 'systemd-run', 'parallel', 'firejail', 'proxychains', 'proxychains4', 'torsocks', 'xvfb-run', 'valgrind', 'caffeinate'])
// `cd` verso la radice, la casa o una cartella di sistema (anche `/usr/lib`, `/home/x`, `C:/Windows`).
const RE_CARTELLA_DI_SISTEMA = /^(?:[A-Za-z]:)?[\\/]*$|^~[+-]?[\\/]?$|^(?:[A-Za-z]:)?[\\/]+(?:usr|etc|bin|sbin|lib\w*|var|opt|boot|sys|proc|dev|home|Users|root|System|Library|Applications|private|Windows|Program Files(?: \(x86\))?|ProgramData|srv|mnt|media|snap|nix)(?:[\\/]+[^\\/]*)?[\\/]*$/iu
// La riga cambia HOME (assegnazione, export, declare, read, unset, local, typeset, `${HOME:=}`, nomi indiretti): niente eccezione.
// Riga 196 G13: un `$` conta solo dove fa da nome (`export $H=/`, `read $n`, `declare -n r=${v}ME`, `printf -v "$n"`), non nei valori.
const RE_CASA_TOCCATA = /(?<![$\w{])HOME\b|\$\{HOME:?=|\beval\b[^\n;|&]*\$|\b(?:export|declare|typeset|local|readonly|read|unset|mapfile|readarray|let)\b[^\n;|&]*?\s(?:-[A-Za-z]+)?['"]?\$|\b(?:declare|typeset|local)\b[^\n;|&]*?\s-[a-zA-Z]*n[^\n;|&]*\$|\bprintf\b[^\n;|&]*?\s-v\b[^\n;|&]*\$/u
// Le variabili di cmd (`%x%`, `!x!`) non sono testi fissi per cmd e call (Riga 196 G13), anche quelle di `for` (`%i`, `%%~dpi`).
// G14-10: lettere Unicode e spazi nel nome (`%my var%`, `%é%`), parametri e modificatori (`%1`, `%*`, `%~dp0`, `%%~dpi`).
const RE_VARIABILE_CMD = /%[\p{L}_][\p{L}\p{N}_#$@.\- ]*(?::[^%\n]*)?%|![A-Za-z_]\w*(?::[^!\n]*)?!|%%?~[A-Za-z$:]*[A-Za-z0-9]|%%?[A-Za-z0-9*](?![\w%])/u
// Righe che bash non legge ma PowerShell esegue: `iex (...)` chiede.
const RE_ESPANSIONE_IN_TESTA = /(?:^["']?|[;\n{|&(]\s*)(?:\$(?:\{|\(|[A-Za-z]|[0-9@*#?!-])|\x60)/u
const RE_ESECUZIONE_PS = /(?:^|[\s;&|({'"\u0000])(?:iex|invoke-expression)(?=[\s(;'"$]|$)|(?:^|[;{(|]\s*)[&.]\s*[$(]/iu
// `powershell -c "rm -r -fo $env:USERPROFILE"`: un distruttivo verso un bersaglio non fisso, come `rm -rf "$x"`.
const RE_DISTRUTTIVO_PS_NON_FISSO = /(?:^|[\s;|{(&'"\u0000])(?:remove-item|ri|rm|rmdir|rd|del|erase)(?=\s)[^;|\n}]*\$(?!(?:true|false|null)\b)[\w{(:]/iu
const RE_IEX_ESPRESSIONE = /(?:^|[\s;&|({'"])(?:iex|invoke-expression)\s*[([@]/iu
const RE_ESECUTORE_WINDOWS = /(?:^|[\s;&|(])(?:start|cmd|wmic|call|rd|rmdir|del|erase|format|mshta|rundll32|schtasks)(?:\.exe)?(?=[\s"]|$)/iu
const RE_ESECUTORE_PS = /(?:^|[\s;&|({'"])(?:iex|invoke-expression)(?=[\s(;'"$]|$)|(?:^|[\s;&|({])(?:powershell|pwsh)(?:\.exe)?\s[^\n]*?[\s"'][-/]c|(?:^|[\s&|(])(?:rd|rmdir|del|erase)\s[^\n]*%[\w~]/iu
function profonditaSostituzioni(c) {
    let d = 0, massimo = 0
    for (let k = 0; k < c.length; k++) {
        const x = c[k]
        if (x === '\\') { k++; continue }
        if ((x === '$' || x === '<' || x === '>') && c[k + 1] === '(') { if (++d > massimo) massimo = d; k++ } else if (x === ')' && d > 0) d--
    }
    return massimo
}
function sostituzioniNelCorpo(b, interni) { // un documento in linea non citato esegue le sue `$(...)` e `\`...\``
    for (let k = 0; k < b.length; k++) {
        if (b[k] === '\\') { k++; continue }
        if (b[k] === '$' && b[k + 1] === '(') {
            const f = fineCoppia(b, k + 1, '(', ')')
            if (f < 0) return false
            interni.push(b[k + 2] === '(' ? b.slice(k + 3, f - 2) : b.slice(k + 2, f - 1)); k = f - 1
        } else if (b[k] === '\x60') {
            const e = b.indexOf('\x60', k + 1)
            if (e < 0) return false
            interni.push(b.slice(k + 1, e)); k = e
        }
    }
    return true
}
function saltaCitazione(c, k) { // c[k] è un apice: indice dell'apice che chiude, o -1
    if (c[k] === "'") return c.indexOf("'", k + 1)
    for (let e = k + 1; e < c.length; e++) { if (c[e] === '\\') e++; else if (c[e] === '"') return e }
    return -1
}
function fineCoppia(c, i, apre, chiude) { // c[i] === apre: indice dopo la chiusura che la pareggia, o -1
    let d = 0
    for (let k = i; k < c.length; k++) {
        const x = c[k]
        if (x === '\\') { k++; continue }
        if (x === "'" || x === '"') { k = saltaCitazione(c, k); if (k < 0) return -1; continue }
        if (x === apre) d++
        else if (x === chiude && --d === 0) return k + 1
    }
    return -1
}
function parolaLetterale(c, i, tutto = false) {
    const inizio = i, parti = [], interni = []
    let nl = false
    const espansione = (j, dq) => {
        if (c[j] === '\x60') {
            let k = j + 1
            for (; k < c.length && c[k] !== '\x60'; k++) if (c[k] === '\\') k++
            if (k >= c.length) return -1
            interni.push(c.slice(j + 1, k).replace(/\\([\x60$\\])/gu, '$1'))
            nl = true
            return k + 1
        }
        const y = c[j + 1]
        if (y === '(') {
            const f = fineCoppia(c, j + 1, '(', ')')
            if (f < 0) return -1
            interni.push(c[j + 2] === '(' ? c.slice(j + 3, f - 2) : c.slice(j + 2, f - 1))
            nl = true
            return f
        }
        if (y === '{') {
            const f = fineCoppia(c, j + 1, '{', '}')
            if (f < 0) return -1
            const corpo = c.slice(j + 2, f - 1)
            // `${:-rm}` è una sostituzione sbagliata: la shell si ferma, la riga non si esegue.
            if (!/^[#!]?(?:[A-Za-z_0-9@*#?$!-])/u.test(corpo)) return -1
            // Riserve `${x:-V}`, `${x:=V}`, `${x:+V}` (anche `${1:-V}`, `${a[0]:-V}`): pesa il valore V.
            const m = /^!?(?:[A-Za-z_]\w*|[0-9]+|[@*#?$!-])(?:\[[^\]]*\])?:?[-=+]/u.exec(corpo)
            const v = m ? parolaLetterale(corpo.slice(m[0].length), 0, true) : null
            if (v) interni.push(...v.interni)
            if (v && !v.nl) {
                const valore = v.parti.map(([t]) => t).join('')
                parti.push([dq ? valore : valore.replace(/\s/gu, '\uE003'), true])
            } else nl = true
            return f
        }
        if (y !== undefined && /[A-Za-z_0-9@*#?$!-]/u.test(y)) {
            nl = true
            return /[A-Za-z_]/u.test(y) ? j + 1 + /^[A-Za-z_]\w*/u.exec(c.slice(j + 1))[0].length : j + 2
        }
        parti.push(['$', true])
        return j + 1
    }
    while (i < c.length) {
        const x = c[i]
        if (!tutto && FINE_PAROLA_LETTERALE.has(x)) {
            // `a=(...)`: un vettore, non un sottoguscio.
            if (x === '(' && /^[A-Za-z_]\w*(?:\[[^\]]*\])?\+?=$/u.test(c.slice(inizio, i))) {
                const f = fineCoppia(c, i, '(', ')')
                if (f < 0) return null
                nl = true; i = f; continue
            }
            break
        }
        if (x === '\\') {
            if (c[i + 1] === '\n') { i += 2; continue }
            if (i + 1 < c.length) parti.push([c[i + 1], true])
            i += 2; continue
        }
        if (x === "'") {
            const e = c.indexOf("'", i + 1)
            if (e < 0) return null
            parti.push([c.slice(i + 1, e), true]); i = e + 1; continue
        }
        if (x === '$' && c[i + 1] === "'") {
            const r = ansiC(c, i + 2)
            if (!r) return null
            parti.push([r[0], true]); i = r[1]; continue
        }
        if (x === '"' || (x === '$' && c[i + 1] === '"')) {
            i += x === '$' ? 2 : 1
            for (;;) {
                if (i >= c.length) return null
                const y = c[i]
                if (y === '"') { i++; break }
                if (y === '\\') {
                    const z = c[i + 1]
                    if (z === '\n') { i += 2; continue }
                    if (z !== undefined && '$\x60"\\'.includes(z)) { parti.push([z, true]); i += 2; continue }
                    parti.push(['\\', true]); i++; continue
                }
                if (y === '$' || y === '\x60') { i = espansione(i, true); if (i < 0) return null; continue }
                parti.push([y, true]); i++
            }
            continue
        }
        if (x === '$' || x === '\x60') { i = espansione(i, false); if (i < 0) return null; continue }
        parti.push([x, false]); i++
    }
    return { fine: i, raw: c.slice(inizio, i), parti, nl, interni }
}
function espandiGraffe(s, out) {
    if (out.length > MAX_GRAFFE) return false
    for (let a = 0; a < s.length; a++) {
        if (s[a] !== '{') continue
        let d = 0, b = -1
        const virgole = []
        for (let k = a; k < s.length; k++) {
            if (s[k] === '{') d++
            else if (s[k] === '}') { if (--d === 0) { b = k; break } } else if (s[k] === ',' && d === 1) virgole.push(k)
        }
        if (b < 0) break
        let alternative = null
        if (virgole.length) {
            alternative = []
            let p = a + 1
            for (const v of virgole) { alternative.push(s.slice(p, v)); p = v + 1 }
            alternative.push(s.slice(p, b))
        } else {
            const m = /^(-?\d+|[A-Za-z])\.\.(-?\d+|[A-Za-z])(?:\.\.(-?\d+))?$/u.exec(s.slice(a + 1, b))
            if (m) {
                const numeri = /\d/u.test(m[1])
                const da = numeri ? Number(m[1]) : m[1].charCodeAt(0), a2 = numeri ? Number(m[2]) : m[2].charCodeAt(0)
                const passo = Math.max(1, Math.abs(Number(m[3] ?? 1))) * (a2 >= da ? 1 : -1)
                if (Math.abs(a2 - da) / Math.abs(passo) > MAX_GRAFFE) return false
                alternative = []
                for (let n = da; passo > 0 ? n <= a2 : n >= a2; n += passo) alternative.push(numeri ? String(n) : String.fromCharCode(n))
            }
        }
        if (!alternative) continue
        for (const x of alternative) if (!espandiGraffe(s.slice(0, a) + x + s.slice(b + 1), out)) return false
        return true
    }
    out.push(s)
    return out.length <= MAX_GRAFFE
}
const PROTEGGI = { '{': '\uE000', '}': '\uE001', ',': '\uE002' }
function valoriDellaParola(w) { // le parole che la shell passa davvero, o null se non è un testo fisso
    if (w.nl) return null
    let s = '', protetta = false
    for (const [t, q] of w.parti) {
        if (q) { protetta = true; s += t.replace(/[{},]/gu, ch => PROTEGGI[ch]) } else s += t
    }
    const out = []
    if (!espandiGraffe(s, out)) return null
    const valori = []
    for (const r of out) {
        const pezzi = r.split('\uE003')
        for (const p of pezzi) {
            const v = p.replace(/[\uE000-\uE002]/gu, ch => '{},'['\uE000\uE001\uE002'.indexOf(ch)])
            if (v || (protetta && out.length === 1 && pezzi.length === 1)) valori.push(v)
        }
    }
    return valori
}
function letturaLetterale(c) {
    const comandi = [{ parole: [], redir: [] }], token = [], interni = []
    let heredoc = false, attesi = []
    const sostituzioneDiProcesso = (i) => {
        const f = fineCoppia(c, i + 1, '(', ')')
        if (f < 0) return null
        interni.push(c.slice(i + 2, f - 1))
        return { fine: f, raw: c.slice(i, f), parti: [], nl: true, interni: [] }
    }
    let i = 0
    while (i < c.length) {
        const x = c[i]
        if (x === ' ' || x === '\t' || x === '\r') { i++; continue }
        if (x === '\\' && c[i + 1] === '\n') { i += 2; continue }
        if (x === '#') { while (i < c.length && c[i] !== '\n') i++; continue }
        let w
        if ((x === '<' || x === '>') && c[i + 1] === '(') {
            if (!(w = sostituzioneDiProcesso(i))) return null
            comandi.at(-1).parole.push(w); token.push({ w }); i = w.fine; continue
        }
        RE_OPERATORE_LETTERALE.lastIndex = i
        const m = RE_OPERATORE_LETTERALE.exec(c)
        if (m) {
            const op = m[0]
            i += op.length
            if (/[<>]/u.test(op)) {
                while (c[i] === ' ' || c[i] === '\t') i++
                w = (c[i] === '<' || c[i] === '>') && c[i + 1] === '(' ? sostituzioneDiProcesso(i) : parolaLetterale(c, i)
                if (!w || w.fine === i) return null
                i = w.fine
                interni.push(...w.interni)
                const tipo = op.replace(/^[0-9]+/u, '')
                const r = { op: tipo, w }
                if (tipo === '<<' || tipo === '<<-') {
                    heredoc = true
                    attesi.push([w.parti.map(([t]) => t).join(''), tipo === '<<-', r])
                }
                comandi.at(-1).redir.push(r); token.push({ op, w }); continue
            }
            if (op === '\n' && attesi.length) { // i corpi dei documenti in linea sono dati
                for (const [delimitatore, tab, r] of attesi) {
                    const righe = []
                    while (i < c.length) {
                        let e = c.indexOf('\n', i)
                        if (e < 0) e = c.length
                        const riga = tab ? c.slice(i, e).replace(/^\t+/u, '') : c.slice(i, e)
                        i = e + 1
                        if (riga === delimitatore) break
                        righe.push(riga)
                    }
                    // Il corpo è il programma quando va a un interprete (G11-4): citato resta com'è, se no la shell lo espande.
                    const corpo = righe.join('\n')
                    if (/['"\\]/u.test(r.w.raw)) r.corpo = corpo
                    else {
                        if (!sostituzioniNelCorpo(corpo, interni)) return null
                        r.corpo = corpo.replace(/\\\n/gu, '').replace(/\\([$\x60\\])/gu, '$1')
                    }
                }
                attesi = []
            }
            comandi.push({ parole: [], redir: [], tubo: op === '|' || op === '|&' ? comandi.at(-1) : null }); token.push({ op }); continue
        }
        w = parolaLetterale(c, i)
        if (!w || w.fine === i) return null
        i = w.fine
        interni.push(...w.interni)
        comandi.at(-1).parole.push(w); token.push({ w })
    }
    return { comandi, token, interni, heredoc }
}
const RE_PAROLA_NUDA = /^[\p{L}\p{N}_./:@%+=,~*?[\]-]+$/u
function citaValore(v) {
    if (v === '') return "''"
    const a = /^([A-Za-z_]\w*\+?=)([\s\S]*)$/u.exec(v)
    if (a && a[2] && !RE_PAROLA_NUDA.test(v)) return a[1] + citaValore(a[2])
    if (RE_PAROLA_NUDA.test(v)) return v
    if (!/["$\x60\\!]/u.test(v)) return '"' + v + '"'
    return "'" + v.replaceAll("'", "'\\''") + "'"
}
function resaParola(w) {
    const valori = valoriDellaParola(w)
    if (valori === null) return w.raw
    // G16: un `*`, `?` o `[` scritto fra virgolette resta fra virgolette nella riga ricostruita (non diventa un glob).
    const globCitato = w.parti.some(([t, q]) => q && /[*?[]/u.test(t))
    return valori.map(v => globCitato && /[*?[]/u.test(v) ? "'" + v.replaceAll("'", "'\\''") + "'" : citaValore(v)).join(' ')
}
const RE_SOTTO_CARTELLA_NOTA = /^\$(?:\{HOME\}|HOME(?![\w]))(?:\/(?!\.{1,2}(?:\/|$))[\w.@%+=,-]+)+\/?$/u

// Riga 196 G13: programmi che eseguono comandi di shell scritti nel loro codice. Il risultato è la lista
// delle righe da leggere come comandi, oppure DOMANDA quando il codice non è fisso o esegue un testo non fisso.
const RE_AWK = /^(?:[gmn]?awk|busybox-awk|original-awk|goawk|onetrue-awk|bwk-awk)$/u
const RE_VIM = /^(?:[gr]?vim?(?:diff|x)?|n?vim(?:-qt|diff)?|n?vim\.[\w.-]+|[gr]?view|ex|evim|eview|vimtutor)$/iu
// Riga 196 G15, la regola ROVESCIATA (Codex powershell_tree_sitter.rs:8, parse_command.rs:1584): per i programmi che
// eseguono codice dato come testo (sed, awk, vim, git -c, start, iex) si passa senza domanda SOLO dentro un
// sottoinsieme letterale stretto; tutto il resto chiede. Niente liste di casi pericolosi da inseguire.
const DOMANDA_SE = (x) => x ? DOMANDA : null
// Riga 196 G16, LISTA CHIUSA: per sed e awk il programma NON si analizza piu' (niente lettore di regex, etichette o
// stringhe: ogni lettore aveva un buco, programmaAwk e scriptSedSicuro tolti). Passa senza domanda SOLO un comando le cui
// parole combaciano per intero con un modello ancorato (^...$) di una lista corta; tutto il resto chiede. Come Claude Code
// (lista dei comandi di sola lettura a modelli fissi) e Codex is_safe_command (sed solo `-n Np|N,Mp`).
// Classe stretta dei testi: lettere, cifre, spazio, . _ - : = @ % + , ^ $ * [ ] ( ) e le sole sequenze \. \/ \n \t \s
// \d \w \( \) \[ \] \\ ; mai a capo, `;`, `{`, `}`, `#`, `|`, `/` nudo.
// Dentro un testo delimitato sed non legge comandi: per tenere i falsi positivi sotto il tetto la classe ammette anche
// < > & ! ? e i rimandi \1-\9, e il `/` o il `#` quando non sono il separatore. Mai `;`, `{`, `}`, `|`, a capo.
const SED_SEQUENZE = String.raw`\\[./ntsdw()\[\]\\1-9]`
const sedTesto = (sep) => String.raw`(?:[A-Za-z0-9 ._\-:=@%+^$*\[\]()<>&!?${sep === ',' ? '' : ','}${sep === '/' ? '' : '\\/'}${sep === '#' ? '' : '#'}]|${SED_SEQUENZE})*`
const SED_BANDIERE = '[gpiI0-9]*'
const SED_SOST = String.raw`s\/${sedTesto('/')}\/${sedTesto('/')}\/${SED_BANDIERE}`
const RE_SED_SCRIPT = new RegExp('^(?:' + [
    String.raw`\d+p`, String.raw`\d+,\d+p`, String.raw`\$p`, String.raw`\d+d`, String.raw`\d+,\d+d`, String.raw`\$d`, 'l', String.raw`\d+[ia] +${sedTesto('')}`,
    String.raw`\/${sedTesto('/')}\/[pd]`, String.raw`\/${sedTesto('/')}\/,\/${sedTesto('/')}\/[pd]`,
    String.raw`[sy]\/${sedTesto('/')}\/${sedTesto('/')}\/${SED_BANDIERE}`,
    String.raw`s\|${sedTesto('|')}\|${sedTesto('|')}\|${SED_BANDIERE}`,
    String.raw`s#${sedTesto('#')}#${sedTesto('#')}#${SED_BANDIERE}`,
    String.raw`s,${sedTesto(',')},${sedTesto(',')},${SED_BANDIERE}`,
    // G16e, forme intere di uso comune: piu' sostituzioni «s/A/B/;s/C/D/g» (ognuna della classe stretta), «Nq»,
    // «N{p;q}» e l'idioma fisso che unisce le righe «:a;N;$!ba;s/A/B/g» (etichetta fissa `a`, nessun altro comando).
    String.raw`${SED_SOST}(?: *; *${SED_SOST})+`, String.raw`\d+q`, String.raw`\d+\{ *p *; *q *\}`, String.raw`\d+,\d+\{p\}`, String.raw`:a;N;\$!ba;${SED_SOST}`,
].join('|') + ')$', 'u')
// Opzioni ammesse: -n -E -r (anche insieme, `-nE`), `-e SCRIPT` (parola separata), `-i` e `-i.bak` letterali. Un'altra
// opzione, una parola non fissa (getopt permuta: `$O` = `-e1e` diventa un'opzione) o uno script fuori lista: chiede.
// I testi passati a `e`/`s///e` si raccolgono comunque: un comando che la shell rifiuta resta un rifiuto.
function sedNelSottoinsieme(resto, carichi = []) {
    const script = [], visti = []
    let fuori = false
    for (let j = 0; j < resto.length; j++) {
        const a = resto[j]
        if (a.nl) { fuori = true; continue }
        const o = a.v
        if (o === '-e') { const s = resto[++j]; if (!s || s.nl) { fuori = true; continue } script.push(s.v); visti.push(s.v); continue }
        if (/^-[nEr]+$/u.test(o) || o === '-i' || o === '-i.bak') continue
        if (o.startsWith('-')) {
            fuori = true
            const m = /^--e[a-z]*=([\s\S]*)$/u.exec(o) ?? /^-[a-zA-Z]*?e([\s\S]+)$/u.exec(o)
            if (m) visti.push(m[1])
            else if (/^(?:--e[a-z]*|-[a-zA-Z]*e)$/u.test(o) && resto[j + 1] && !resto[j + 1].nl) visti.push(resto[++j].v)
            continue
        }
        if (!script.length) { script.push(o); visti.push(o) }
    }
    for (const t of visti) for (const m of t.matchAll(/(?:^|[;\n{}\d$\/])\s*e\s+([^\n;}]+)|s(.)(?:(?!\2).)*\2((?:(?!\2).)*)\2[a-z]*e/gu)) carichi.push(m[1] ?? m[3])
    return fuori || !script.length || !script.every(s => RE_SED_SCRIPT.test(s)) ? DOMANDA : []
}
// awk: opzioni solo `-F SEP` (corto e letterale) e `-v NOME=valore` (lettere e cifre); programma solo una delle forme
// della lista. Niente system, getline, `|`, `>`, BEGIN, END, `;`, a capo, `#`, `@`: non si cercano, non possono combaciare.
// G16e: anche una classe fra quadre di soli caratteri innocui («[0-9]», «[^a-z]»), mai `/`, `[`, `#`, `\` dentro.
const AWK_TESTO = String.raw`(?:\[\^?[A-Za-z0-9 ._\-:=%+,]+\]|[A-Za-z0-9 ._\-:=%+,^$*\]()]|\\[.ntsdw()\]\\])+`
const AWK_VOCE = String.raw`(?:\$(?:\d+|NF|(?!(?:system|getline|close|fflush|printf?)\b)[A-Za-z_]\w*)|NF|NR|"(?:[^"\\\n;#@|>]|\\[nt])*")`
const AWK_STAMPA = String.raw`\{ *printf?(?: +${AWK_VOCE}(?:(?: *, *| +)${AWK_VOCE})*)? *\}`
// Un nome di variabile semplice (da -v), mai una funzione che esegue o legge.
const AWK_NOME = String.raw`(?!(?:system|getline|close|fflush|printf?)\b)[A-Za-z_]\w*`
const RE_AWK_PROGRAMMA = new RegExp('^ *(?:' + [
    AWK_STAMPA, String.raw`NR *== *\d+`, String.raw`NR *>= *\d+ *&& *NR *<= *\d+`,
    String.raw`(?:NR|NF|length) *(?:==|!=|<=|>=|<|>) *(?:\d+|${AWK_NOME})`, String.raw`NR *% *\d+ *== *\d+`,
    String.raw`\/${AWK_TESTO}\/`, String.raw`\/${AWK_TESTO}\/ *${AWK_STAMPA}`,
    // Somma e conteggio: `{s+=$3} END {print s}`, `/err/ {c++} END {print c}`; righe uniche: `!seen[$0]++`.
    String.raw`(?:\/${AWK_TESTO}\/ *)?\{ *${AWK_NOME} *(?:\+\+|\+= *\$(?:\d+|NF)) *\} *END *\{ *print +${AWK_NOME}(?: *\/ *NR)? *\}`,
    String.raw`!${AWK_NOME}\[\$\d+\]\+\+`,
    // G17 pezzo 5, forme intere di sola lettura: «$3 > 1000 {print $1}» (confronto nel modello, mai nella stampa),
    // «{ $1=""; print }», «END{print NR}».
    String.raw`\$\d+ *(?:==|!=|<=|>=|<|>) *\d+(?: *${AWK_STAMPA})?`, String.raw`\{ *\$\d+ *= *"" *; *print *\}`, String.raw`END *\{ *print +(?:NR|NF) *\}`,
    // G16e: solo il separatore in BEGIN, «BEGIN{FS=","} {print $3}»: un testo fisso di 1-3 caratteri innocui.
    String.raw`BEGIN *\{ *O?FS *= *"(?:[A-Za-z0-9 ,.:_=+-]|\\t){1,3}" *\} *${AWK_STAMPA}`,
].join('|') + ') *$', 'u')
function awkNelSottoinsieme(resto) {
    let programma = null
    for (let j = 0; j < resto.length && programma === null; j++) {
        const a = resto[j]
        if (a.nl) return DOMANDA
        const o = a.v
        if (o === '-F' || o === '-v') { const s = resto[++j]; if (!s || s.nl) return DOMANDA; if (!opzioneAwkSicura(o, s.v)) return DOMANDA; continue }
        if (/^-[Fv]./su.test(o)) { if (!opzioneAwkSicura(o.slice(0, 2), o.slice(2))) return DOMANDA; continue }
        if (o.startsWith('-')) return DOMANDA
        programma = o
    }
    return programma !== null && RE_AWK_PROGRAMMA.test(programma) ? [] : DOMANDA
}
const opzioneAwkSicura = (o, v) => o === '-F' ? /^(?:[^\s\\'"`$]{1,3}|\\t)$/u.test(v) : /^[A-Za-z_]\w*=[A-Za-z0-9]*$/u.test(v)
// vim, sottoinsieme: -c/--cmd/+cmd solo con comandi Ex di una lista letterale (salva/esci, numero, ricerca senza
// seguito, :s senza \=, set di opzioni innocue, syntax/filetype, retab, normal di soli movimenti, i comandi dei plugin);
// --remote-send/--remote-expr chiedono; il modo Ex (-e, -es, ex) con stdin da tubo o redirezione chiede.
const OPZIONI_VIM_INNOCUE = 'number|nu|relativenumber|rnu|list|paste|expandtab|et|tabstop|ts|shiftwidth|sw|softtabstop|sts|fileformats?|ffs?'
    + '|fileencoding|fenc|encoding|enc|bomb|textwidth|tw|wrap|ignorecase|ic|smartcase|scs|hlsearch|hls|incsearch|is|autoindent|ai|smartindent|si'
    + '|cindent|cin|filetype|ft|syntax|syn|spell|fixendofline|fixeol|endofline|eol|binary|bin|readonly|ro|modifiable|ma|background|bg'
    + '|cursorline|cul|ruler|ru|laststatus|ls|compatible|cp|hidden|hid|swapfile|swf|backup|bk|undofile|udf|termguicolors|tgc|foldenable|fen'
    + '|foldlevel|fdl|wrapscan|ws|scrolloff|so|more|lazyredraw|lz|wrapmargin|wm|shiftround|sr|smarttab|sta|linebreak|lbr'
const RE_VIM_SICURO = new RegExp(String.raw`^\s*:*\s*(?:` + [
    String.raw`set(?:l(?:ocal)?|g(?:lobal)?)?(?:\s+(?:no|inv)?(?:${OPZIONI_VIM_INNOCUE})(?:[!&?]|[+^-]?=[\w.,:-]*)?)+`,
    String.raw`(?:w|wq|x|q|qa|qall|wa|wqa|wqall|xa|xall)!?`, String.raw`retab!?(?:\s+\d+)?`, String.raw`\d+`, String.raw`\$`,
    String.raw`syn(?:tax)?\s+(?:on|off|enable|reset)`, String.raw`filetype(?:\s+(?:plugin|indent))*\s+(?:on|off|detect)`,
    String.raw`\/${sedTesto('/')}\/?`, String.raw`[%\d,.$]*s\/${sedTesto('/')}\/${sedTesto('/')}\/[gciIn&]*`,
    String.raw`norm(?:al)?!?\s+(?:gg|G|=G|==|>>|<<|zz|zt|zb|\d*[jkhlwbWBE0$^]|\d+G)+`, String.raw`noh(?:lsearch)?`,
    String.raw`PlugInstall|PlugUpdate|PackerSync|PackerInstall|Lazy(?:\s+(?:sync|install|update|restore))?|TSUpdate(?:Sync)?|MasonUpdate`,
].join('|') + String.raw`)\s*$`, 'u')
const RE_VIM_OPZIONE = /^(?:-[dRMmNnbZyf]+|-[oOp]\d*|-[eE]s?|-s[eE]|--headless|--clean|--noplugin|--nofork)$/u
const comandoVimSicuro = (v) =>!v.includes('\\=') && v.split(/(?<!\\)\|/u).every(p => RE_VIM_SICURO.test(p))
function vimNelSottoinsieme(nome, resto, comando) {
    // G16b, LISTA CHIUSA: file, `+N`, le opzioni di RE_VIM_OPZIONE e i comandi della lista; -S, -s, -u, -U, -W, -w, -V,
    // -i, -t, -q, -l, --remote*, `edit` e un `-`/`+` dopo `--` (nvim-qt li passa a nvim) chiedono.
    let modoEx = /^ex/u.test(nome), fine = false
    for (let j = 0; j < resto.length; j++) {
        const a = resto[j]
        if (a.nl) { if (/^['"]?[-+]/u.test(a.raw)) return DOMANDA; continue }
        const o = a.v
        if (fine) { if (/^[-+]/u.test(o)) return DOMANDA; continue }
        if (o === '--') { fine = true; continue }
        if (o === '-c' || o === '--cmd') { const x = resto[++j]; if (!x || x.nl || !comandoVimSicuro(x.v)) return DOMANDA; continue }
        if (o.startsWith('+')) { if (o.length > 1 && !comandoVimSicuro(o.slice(1))) return DOMANDA; continue }
        if (o.startsWith('-') && o !== '-') {
            if (!RE_VIM_OPZIONE.test(o)) return DOMANDA
            if (/^-[eE]/u.test(o)) modoEx = true
        }
    }
    return DOMANDA_SE(modoEx && (comando?.tubo || comando?.redir.some(r => /^</u.test(r.op)))) ?? []
}
// git, sottoinsieme: `-c K=V`, `--config-env`, `config K V` e le variabili GIT_* passano solo con chiavi innocue o con
// valori di una lista letterale per le chiavi che eseguono (pager, editor, sshCommand, credential.helper, alias senza `!`).
const RE_GIT_CHIAVE_INNOCUA = new RegExp('^(?:' + [
    String.raw`user\.(?:name|email|signingkey|useconfigonly)`, String.raw`(?:author|committer)\.(?:name|email)`, String.raw`color\..+`,
    String.raw`advice\..+`, String.raw`i18n\..+`, String.raw`init\.defaultbranch`, String.raw`safe\.directory`, String.raw`protocol\.version`,
    String.raw`core\.(?:autocrlf|safecrlf|quotepath|filemode|ignorecase|longpaths|eol|whitespace|abbrev|compression|precomposeunicode|symlinks|commentchar|logallrefupdates|preloadindex|untrackedcache|fscache|checkstat|trustctime)`,
    String.raw`diff\.(?:noprefix|mnemonicprefix|renames|renamelimit|algorithm|colormoved|colormovedws|context|interhunkcontext|indentheuristic|submodule|relative|statgraphwidth)`,
    String.raw`merge\.(?:conflictstyle|ff|log|renames|stat)`, String.raw`pull\.(?:rebase|ff)`, String.raw`push\.(?:default|autosetupremote|followtags)`,
    String.raw`fetch\.(?:prune|prunetags|parallel)`, String.raw`rebase\.(?:autosquash|autostash|updaterefs|stat)`, String.raw`commit\.(?:gpgsign|verbose|cleanup)`,
    String.raw`tag\.(?:gpgsign|sort)`, String.raw`log\.(?:date|decorate|abbrevcommit|follow|showroot|mailmap)`, String.raw`status\.(?:showuntrackedfiles|short|branch|relativepaths)`,
    String.raw`http\.(?:sslverify|postbuffer|version|lowspeedlimit|lowspeedtime|maxrequests|sslbackend)`,
    String.raw`gc\.(?:auto|autodetach)`, String.raw`maintenance\.auto`, String.raw`pack\.threads`, String.raw`grep\.(?:linenumber|patterntype)`,
    String.raw`branch\.(?:autosetupmerge|autosetuprebase|sort)`, String.raw`column\.ui`, String.raw`help\.autocorrect`, String.raw`rerere\.enabled`,
].join('|') + ')$', 'iu')
const RE_PAGER_SICURO = /^(?:|cat|true|false|more|less(?:\s+-[FRSXKMNi]+)*|delta|diff-so-fancy|bat)$/u
const RE_EDITOR_SICURO = /^(?:|true|false|:|cat|vim?|nvim|nano|micro|gedit|emacs(?:\s+-nw)?|code(?:-insiders)?(?:\s+(?:--wait|-w))?|subl(?:\s+-[nw])*|notepad(?:\+\+)?(?:\.exe)?)$/u
const RE_SSH_SICURO = /^ssh(?:\s+(?:-[46CqvT]+|-i\s*[\w.~\/:\\-]+|-p\s*\d+|-l\s*[\w.-]+|-o\s*(?:StrictHostKeyChecking|IdentitiesOnly|BatchMode|ConnectTimeout|IdentityFile|Port|User|ServerAliveInterval|ServerAliveCountMax|LogLevel|Compression)=[\w.~\/:\\-]+))*$/iu
const RE_FSMONITOR_SPENTO = /^(?:false|no|off|0)$/i // 0.2.10: solo il valore che lo SPEGNE, intero e senza trim (per git « false» è un programma); niente `u`, che con `i` ammette «falſe»
const RE_CREDENZIALI_SICURE = /^(?:|manager(?:-core)?|store|cache(?:\s+--timeout[= ]\d+)?|osxkeychain|libsecret|wincred)$/u
// G16b: un alias (senza `!` è un comando di git) passa solo come forma intera di una lista chiusa, così `alias.x=-c core.pager=... log` chiede; gli argomenti
// dati all'alias si accodano, quindi niente sottocomandi che eseguono (fetch, push, rebase, grep, difftool) e niente opzioni --ou... (log --output=FILE).
const RE_ALIAS_SICURO = /^(?:status|st|log|diff|show|branch|checkout|switch|commit|add|stash|blame|restore|tag)(?: (?:-[a-zA-Z]+|--(?!ou)[a-z][a-z-]*))*$/u
function coppiaGitSicura(chiave, valore) {
    const k = chiave.toLowerCase(), v = valore.trim()
    if (RE_GIT_CHIAVE_INNOCUA.test(k)) return true
    if (k === 'core.pager' || /^pager\.[\w-]+$/u.test(k)) return RE_PAGER_SICURO.test(v)
    if (k === 'core.editor' || k === 'sequence.editor') return RE_EDITOR_SICURO.test(v)
    if (k === 'core.sshcommand') return RE_SSH_SICURO.test(v)
    if (k === 'core.fsmonitor') return RE_FSMONITOR_SPENTO.test(valore)
    if (k === 'credential.helper') return RE_CREDENZIALI_SICURE.test(v)
    if (/^alias\.[^.]+$/u.test(k)) return RE_ALIAS_SICURO.test(v)
    return false
}
const coppiaDaTesto = (kv) => { const i = kv.indexOf('='); return i < 0 ? coppiaGitSicura(kv, 'true') : coppiaGitSicura(kv.slice(0, i), kv.slice(i + 1)) }
// G16b: assegnazioni davanti al comando con nomi che un programma legge come codice, riga da eseguire, libreria o
// percorso di ricerca: passano solo le forme intere di una lista chiusa (NOME=valore), tutto il resto chiede.
const RE_AMBIENTE_PERICOLOSO = /^(?:LESSOPEN|LESSCLOSE|LESS|LESSKEY\w*|PAGER|MANPAGER|MANOPT|SYSTEMD_PAGER|GIT_\w*|EDITOR|VISUAL|BROWSER|SSH_ASKPASS|SUDO_ASKPASS|LD_\w+|DYLD_\w+|NODE_OPTIONS|NODE_PATH|PYTHON\w*|PERL5OPT|PERL5LIB|PERLLIB|RUBYOPT|RUBYLIB|BASH_ENV|ENV|IFS|PATH|PROMPT_COMMAND|SHELLOPTS|BASHOPTS|PS4|CDPATH|ZDOTDIR)$/u
const RE_AMBIENTE_INNOCUO = new RegExp('^(?:' + [
    String.raw`GIT_(?:AUTHOR|COMMITTER)_(?:NAME|EMAIL|DATE)=[\w .@<>:+,-]*`,
    String.raw`GIT_(?:TERMINAL_PROMPT|OPTIONAL_LOCKS|LFS_SKIP_SMUDGE|FLUSH|SSL_NO_VERIFY|CURL_VERBOSE|MERGE_AUTOEDIT|ADVICE|TRACE|TRACE_PERFORMANCE|TRACE_SETUP|TRACE_PACKET|TRACE_CURL)=(?:[01]|true|false|yes|no)?`,
    String.raw`(?:GIT_)?PAGER=(?:cat)?`, String.raw`(?:GIT_|GIT_SEQUENCE_)?EDITOR=(?:true|:|cat)`,
    String.raw`PYTHON(?:UNBUFFERED|DONTWRITEBYTECODE|UTF8)=1`, String.raw`PYTHONIOENCODING=[\w-]+`, String.raw`NODE_OPTIONS=--max-old-space-size=\d+`,
    String.raw`PATH=(?:/usr/local/bin|/usr/bin|/bin|/usr/sbin|/sbin)(?::(?:/usr/local/bin|/usr/bin|/bin|/usr/sbin|/sbin))*`,
    String.raw`(?:PYTHONPATH|NODE_PATH)=(?!.*\.\.)[\w.-]+(?:\/[\w.-]+)*(?:[:;][\w.-]+(?:\/[\w.-]+)*)*`,
].join('|') + ')$', 'u')
// G17 (R1): LISTA CHIUSA IN POSITIVO. Un'assegnazione (davanti al comando, con env, export, set, setx, o da sola) passa solo se il nome e' in questa
// lista e il valore e' letterale di una classe stretta (niente spazi, apici, $, backtick, ; & | < >), oppure come forma intera di RE_AMBIENTE_INNOCUO.
// Ogni altro nome chiede (VIMINIT, EXINIT, HOME, PERL5DB, LUA_INIT, OPENSSL_CONF...). I nomi sono maiuscoli esatti: «viminit=» su Windows chiede.
// RE_AMBIENTE_PERICOLOSO resta come doppia difesa: per quei nomi vale solo RE_AMBIENTE_INNOCUO.
const RE_AMBIENTE_NOME_VALORE = new RegExp('^(?:' + [
    String.raw`(?:NODE_ENV|CI|FORCE_COLOR|NO_COLOR|PORT|HOST|LOG_LEVEL|VERBOSE|COLUMNS|LINES|RUST_BACKTRACE|CARGO_TERM_COLOR)=[A-Za-z0-9._,:/-]*`,
    // Locale e terminale: senza barra (un nome con «/» e' un percorso di file per glibc e ncurses).
    String.raw`(?:LANG|LC_ALL|LC_[A-Z]+|TERM)=[A-Za-z0-9._@+-]*`,
    String.raw`TZ=(?!.*\.\.)[A-Za-z0-9._+/-]*`, String.raw`DEBUG=[A-Za-z0-9._,:/*-]*`,
].join('|') + ')$', 'u')
function ambienteInnocuo(nome, valore) {
    if (valore === null) return false
    const nv = nome + '=' + valore
    return RE_AMBIENTE_PERICOLOSO.test(nome) ? RE_AMBIENTE_INNOCUO.test(nv) : RE_AMBIENTE_NOME_VALORE.test(nv) || RE_AMBIENTE_INNOCUO.test(nv)
}
// G17 (R1): la sola forma intera non letterale ammessa: PATH allungato con una cartella sotto la home («$HOME/.local/bin»).
const RE_PATH_ESTESO = /^PATH=("?)(?:(?:\$HOME|~)\/(?!.*\.\.)[\w.\/-]+:\$PATH|\$PATH:(?:\$HOME|~)\/(?!.*\.\.)[\w.\/-]+)\1$/u
// Per i nomi di soli dati della prima voce vale anche una sola variabile intera («NODE_ENV=$MODE»): in un'assegnazione
// non si spezza e non si espande in nomi di file, e il programma la legge come testo.
const RE_AMBIENTE_DA_VARIABILE = /^(?:NODE_ENV|CI|FORCE_COLOR|NO_COLOR|PORT|HOST|LOG_LEVEL|VERBOSE|COLUMNS|LINES|RUST_BACKTRACE|CARGO_TERM_COLOR|DEBUG)=("?)\$(?:[A-Za-z_]\w*|\{[A-Za-z_]\w*\})\1$/u
const assegnazioneInnocua = (x) => ambienteInnocuo(x.nome, x.valore) || RE_PATH_ESTESO.test(x.raw ?? '') || RE_AMBIENTE_DA_VARIABILE.test(x.raw ?? '')
// G17 (R1): export, set (cmd), declare, typeset, readonly, local e setx scrivono l'ambiente dei comandi che seguono.
const COMANDI_AMBIENTE = new Set(['export', 'set', 'declare', 'typeset', 'readonly', 'local', 'setx'])
function ambienteScrittoInnocuo(nome, resto) {
    const parole = resto.filter(a => a.nl || !/^[-+/]/u.test(a.v))
    if (nome === 'setx') return parole.length === 2 && !parole[0].nl && !parole[1].nl && ambienteInnocuo(parole[0].v, parole[1].v)
    return parole.every(a => {
        const m = /^([A-Za-z_]\w*)\+?=/u.exec(a.nl ? a.raw : a.v)
        return m ? assegnazioneInnocua({ nome: m[1], valore: a.nl ? null : a.v.slice(m[0].length), raw: a.raw }) : !a.nl
    })
}
// G16b: -C, --git-dir e --work-tree passano solo verso un percorso dentro la cartella di lavoro.
function percorsoDentro(p, cartella) {
    const q = p.replace(/\\/gu, '/')
    if (/(?:^|\/)\.\.(?:\/|$)/u.test(q) || /^~|[$%`]/u.test(q)) return false
    if (!/^(?:\/|[A-Za-z]:)/u.test(q)) return true
    const c = (cartella ?? '').replace(/\\/gu, '/').replace(/\/+$/u, '').toLowerCase()
    return Boolean(c) && (q.toLowerCase() === c || q.toLowerCase().startsWith(c + '/'))
}
// G16b: sottocomandi e opzioni di git che eseguono un programma dato come testo. Le opzioni lunghe si confrontano anche
// abbreviate (parse-options accetta un prefisso unico: `--upload`).
const OPZIONI_GIT_CHE_ESEGUONO = ['--upload-pack', '--receive-pack', '--exec', '--extcmd', '--open-files-in-pager', '--config-env', '--exec-path']
const CORTE_GIT_CHE_ESEGUONO = { rebase: /^-[a-zA-Z]*x/u, difftool: /^-[a-zA-Z]*x/u, mergetool: /^-[a-zA-Z]*x/u, clone: /^-[a-zA-Z]*u/u, grep: /^-[a-zA-Z]*O/u }
// G17 (R2): LISTA CHIUSA IN POSITIVO per i sottocomandi di git che parlano con un altro repository. Ogni opzione e'
// una forma intera della lista; -c, --config, --config-env, --template, -u, --upload-pack, --receive-pack, --exec,
// --separate-git-dir, --reference e ogni opzione fuori lista chiedono. clone --recursive / --recurse-submodules
// chiede (CVE-2024-32002: un sottomodulo esegue un gancio durante il clone su un disco senza maiuscole, come Windows).
// Indirizzi: solo https:// letterale o un nome/percorso relativo dentro la cartella; ssh://, git@, ext::, file://, fd::,
// percorsi assoluti e UNC chiedono. submodule passa solo per status e summary.
const RE_GIT_HTTPS = /^https:\/\/[A-Za-z0-9.-]+(?::\d+)?(?:\/[\w.~%+-]+)*\/?$/u
const RE_GIT_RELATIVO = /^(?![-~./\\])(?!.*\.\.)[\w.-]+(?:\/[\w.-]+)*$/u
const RE_GIT_RIF = /^\+?(?![-~/\\])(?!.*\.\.)[\w.\/-]+(?::(?![/\\:])[\w.\/-]*)?$/u
const GIT_RETE = {
    clone: { opz: /^(?:--depth=\d+|--branch=[\w.\/-]+|--single-branch|--no-single-branch|--no-tags|--quiet|-q|--progress|--verbose|-v|--sparse|--bare|--mirror|--no-checkout|-n|--filter=(?:blob:none|tree:0|blob:limit=\w+)|--origin=[\w.-]+|--shallow-since=[\w.:-]+)$/u, conArg: /^(?:--depth|--branch|-b|--origin|-o)$/u, pos: (p, i) => i < 2 && (i === 0 ? RE_GIT_HTTPS.test(p) || RE_GIT_RELATIVO.test(p) : RE_GIT_RELATIVO.test(p)) },
    fetch: { opz: /^(?:--all|--prune|-p|--tags|-t|--no-tags|--depth=\d+|--unshallow|--quiet|-q|--verbose|-v|--prune-tags|--force|-f|--dry-run|--progress|--multiple|--no-recurse-submodules|--recurse-submodules=no)$/u, conArg: /^--depth$/u, pos: p => RE_GIT_RIF.test(p) || RE_GIT_HTTPS.test(p) },
    pull: { opz: /^(?:--all|--prune|-p|--tags|-t|--no-tags|--depth=\d+|--unshallow|--quiet|-q|--verbose|-v|--rebase|-r|--rebase=(?:true|false|merges)|--no-rebase|--ff-only|--ff|--no-ff|--autostash|--no-autostash|--no-edit|--squash|--force|-f|--dry-run|--progress|--no-recurse-submodules|--recurse-submodules=no)$/u, conArg: /^--depth$/u, pos: p => RE_GIT_RIF.test(p) || RE_GIT_HTTPS.test(p) },
    'ls-remote': { opz: /^(?:--heads|--tags|--branches|-h|-t|-b|--refs|--quiet|-q|--exit-code|--symref|--get-url)$/u, pos: p => RE_GIT_RIF.test(p) || RE_GIT_HTTPS.test(p) },
    push: { opz: /^(?:--force|-f|--force-with-lease(?:=[\w.\/:-]+)?|--force-if-includes|-u|--set-upstream|--tags|--follow-tags|--delete|-d|--dry-run|-n|--all|--branches|--prune|--quiet|-q|--verbose|-v|--atomic|--no-verify|--progress)$/u, pos: p => RE_GIT_RIF.test(p) || RE_GIT_HTTPS.test(p) },
    // archive: locale; --remote e --exec (programma sull'altro lato) chiedono perche' fuori lista.
    archive: { opz: /^(?:--format=\w+(?:\.\w+)?|--output=[\w.\/-]+|--prefix=[\w.\/-]+|--verbose|-v|--list|-l|-[0-9])$/u, conArg: /^(?:-o|--output|--prefix|--format)$/u, pos: p => RE_GIT_RIF.test(p) },
    submodule: { opz: /^(?:--quiet|-q|--cached|--recursive)$/u, pos: (p, i) => i === 0 ? /^(?:status|summary)$/u.test(p) : RE_GIT_RELATIVO.test(p) },
}
function gitReteInLista(sub, dopo) {
    const voce = GIT_RETE[sub]
    let i = 0, solo = false
    for (let j = 0; j < dopo.length; j++) {
        const b = dopo[j]
        if (b.nl || b.cv) return false
        if (!solo && b.v === '--') { solo = true; continue }
        if (!solo && b.v.startsWith('-')) {
            if (voce.conArg?.test(b.v)) { const x = dopo[++j]; if (!x || x.nl || !/^[\w.\/-]+$/u.test(x.v) || x.v.startsWith('-')) return false; continue }
            if (!voce.opz.test(b.v)) return false
            continue
        }
        if (!voce.pos(b.v, i++)) return false
    }
    return sub !== 'clone' || i > 0
}
// G17 (2-bis): LISTA CHIUSA dei sottocomandi di git che passano (oltre a quelli di GIT_RETE). Un sottocomando ignoto o
// un alias (`git st`, `git frobnicate`) chiede: un alias di .git/config con `!` esegue un comando di shell.
const SOTTOCOMANDI_GIT = new Set(['add', 'am', 'apply', 'bisect', 'blame', 'branch', 'cat-file', 'check-attr', 'check-ignore',
    'checkout', 'cherry', 'cherry-pick', 'clean', 'commit', 'count-objects', 'describe', 'diff', 'diff-files', 'diff-index',
    'diff-tree', 'difftool', 'for-each-ref', 'format-patch', 'fsck', 'gc', 'grep', 'hash-object', 'help', 'init', 'log', 'ls-files',
    'ls-tree', 'maintenance', 'merge', 'merge-base', 'merge-file', 'mergetool', 'mv', 'name-rev', 'notes', 'prune', 'range-diff',
    'rebase', 'reflog', 'remote', 'repack', 'reset', 'restore', 'revert', 'rev-list', 'rev-parse', 'rm', 'shortlog', 'show',
    'show-branch', 'show-ref', 'sparse-checkout', 'stash', 'status', 'switch', 'symbolic-ref', 'tag', 'update-index', 'update-ref',
    'var', 'verify-commit', 'verify-tag', 'version', 'whatchanged', 'worktree'])
function sottocomandoGitSicuro(sub, dopo) {
    if (GIT_RETE[sub]) return gitReteInLista(sub, dopo)
    if (!SOTTOCOMANDI_GIT.has(sub)) return false
    if (/^(?:filter-branch|filter-repo|instaweb|web--browse|send-email|daemon|shell)$/u.test(sub)) return false
    if ((sub === 'bisect' && dopo.some(b => b.nl || b.v === 'run')) || (sub === 'submodule' && dopo.some(b => b.nl || b.v === 'foreach'))) return false
    const corta = CORTE_GIT_CHE_ESEGUONO[sub]
    for (const b of dopo) {
        if (b.nl) continue
        if (b.v === '--') break
        const n = b.v.split('=')[0]
        if (/^--[a-z]/u.test(n) && OPZIONI_GIT_CHE_ESEGUONO.some(d => d.startsWith(n))) return false
        if (corta && corta.test(b.v)) return false
    }
    return true
}
function gitNelSottoinsieme(resto, cartella) {
    if (resto.some(a => !a.nl && /^ext::/iu.test(a.v))) return DOMANDA
    for (let j = 0; j < resto.length; j++) {
        const a = resto[j]
        if (a.nl) return DOMANDA
        const o = a.v
        if (o === '-c') { const kv = resto[++j]; if (!kv || kv.nl || !coppiaDaTesto(kv.v)) return DOMANDA; continue }
        if (/^-c./su.test(o)) { if (!coppiaDaTesto(o.slice(2))) return DOMANDA; continue }
        if (o.startsWith('--config-env')) return DOMANDA
        if (/^--exec-path=/u.test(o)) return DOMANDA
        if (/^(?:-C|--git-dir|--work-tree)$/u.test(o)) { const p = resto[++j]; if (!p || p.nl || !percorsoDentro(p.v, cartella)) return DOMANDA; continue }
        const dir = /^(?:--git-dir|--work-tree)=(.*)$/su.exec(o)
        if (dir) { if (!percorsoDentro(dir[1], cartella)) return DOMANDA; continue }
        if (o === '--namespace') { j++; continue }
        if (o.startsWith('-')) continue
        // G17 (2-bis): il nome si confronta come e' scritto: `git Status` non e' un sottocomando ma un alias (chiavi senza maiuscole).
        if (o !== 'config') return sottocomandoGitSicuro(o, resto.slice(j + 1)) ? [] : DOMANDA
        // `git config [opzioni] [set] K V`: la coppia scritta va nella stessa lista; leggere, togliere ed elencare passano.
        const pos = []
        for (let k = j + 1; k < resto.length; k++) {
            const b = resto[k]
            if (!b.nl && /^(?:-f|--file|--blob|--type|--default|--comment|--value)$/u.test(b.v)) { k++; continue }
            if (!b.nl && /^-[^-]*e|^--edi?t?$/u.test(b.v)) return DOMANDA // cura 029, giro finale: l editor scrive qualunque chiave
            if (!b.nl && /^-/u.test(b.v)) { if (/^--(?:get|get-all|get-regexp|list|unset|unset-all|remove-section|rename-section|show-origin|show-scope|name-only)$|^-l$/u.test(b.v)) return []; continue }
            pos.push(b)
        }
        if (pos[0] && !pos[0].nl && pos[0].v === 'set') pos.shift()
        else if (pos[0] && !pos[0].nl && pos[0].v === 'edit') return DOMANDA
        else if (pos[0] && !pos[0].nl && /^(?:get|list|unset|rename-section|remove-section)$/u.test(pos[0].v)) return []
        if (pos.length < 2) return []
        if (pos[0].nl) return DOMANDA
        if (pos[1].nl) return DOMANDA_SE(!RE_GIT_CHIAVE_INNOCUA.test(pos[0].v)) ?? []
        return coppiaGitSicura(pos[0].v, pos[1].v) ? [] : DOMANDA
    }
    return []
}
// G16d, decisione del giudice: «start» passa SOLO come «start DOCUMENTO» o «start https://...» letterali (anche dopo
// un titolo vuoto ""); con /d, /b, cmd, un eseguibile o qualunque altra forma chiede.
const RE_START_URL = /^https?:\/\/[\w.-]+(?::\d+)?(?:\/[\w./?=#+~:@,-]*)?$/u
const RE_START_DOCUMENTO = /^(?:[A-Za-z]:[\\/]|\.{1,2}[\\/])?(?:[\w .-]+[\\/])*[\w .-]*\w\.(?:pdf|txt|md|html?|png|jpe?g|gif|svg|webp|bmp|docx?|xlsx?|pptx?|csv|json|log|odt|ods|odp|rtf|mp4|mp3|wav)$/iu
function startDiDocumento(resto) {
    const a = resto.length >= 2 && !resto[0].nl && resto[0].v === '' && resto[0].raw === '""' ? resto.slice(1) : resto
    if (a.some(x => x.nl || x.cv)) return false
    if (a.length === 1 && (/^\.{1,2}$/u.test(a[0].v) || RE_START_URL.test(a[0].v) || RE_START_DOCUMENTO.test(a[0].v))) return true
    return a.length >= 1 && programmaDellaLista(a[0].v, a.slice(1).map(x => x.v))
}
// G16e, coerenza fra shell: «start PROGRAMMA» e Start-Process passano come forme intere SOLO per i programmi di una
// lista chiusa che passano anche lanciati da soli, con argomenti letterali di una forma fissa per programma (nessun
// trattino, nessun eseguibile: explorer solo «.», i browser solo un URL http(s), code un percorso relativo).
const RE_PERCORSO_RELATIVO = /^(?:\.[\\/])?(?:[\w.-]*\w[\w.-]*)(?:[\\/][\w.-]*\w[\w.-]*)*$/u
const relativoDentro = (p) => RE_PERCORSO_RELATIVO.test(p) && !p.startsWith('-') && !/(?:^|[\\/])\.\.(?:[\\/]|$)/u.test(p)
const PROGRAMMI_DI_START = {
    code: (x) => x.length <= 3 && x.every(p => p === '.' || relativoDentro(p)),
    notepad: (x) => x.length <= 1 && x.every(p => RE_START_DOCUMENTO.test(p) || relativoDentro(p)),
    explorer: (x) => x.length <= 1 && x.every(p => p === '.'),
    chrome: (x) => x.length <= 1 && x.every(p => RE_START_URL.test(p)),
    msedge: (x) => x.length <= 1 && x.every(p => RE_START_URL.test(p)),
    firefox: (x) => x.length <= 1 && x.every(p => RE_START_URL.test(p)),
}
function programmaDellaLista(programma, argomenti) {
    const f = Object.hasOwn(PROGRAMMI_DI_START, programma.toLowerCase()) ? PROGRAMMI_DI_START[programma.toLowerCase()] : null
    return !!f && f(argomenti)
}
// start: il titolo fra virgolette e le /opzioni IN TESTA (non tutte quelle con `/`) si saltano; il resto è una riga.
function programmaDiStart(resto) {
    let i = 0, titolo = false
    while (i < resto.length && !resto[i].nl) {
        if (/^\//u.test(resto[i].v)) { i += /^\/d$/iu.test(resto[i].v) ? 2 : 1; continue }
        if (!titolo && /^"/u.test(resto[i].raw)) { titolo = true; i++; continue }
        break
    }
    return resto.slice(i)
}
// Interpreti con codice in linea (-c, -e, -r, eval): un codice che non è un testo fisso chiede, in testa o no
// (`python3 -c " $x"`, `php -r "system('$x');"`); così un codice fisso che esegue argv o l'ambiente.
const CODICE_INTERPRETE = [
    [/^(?:python[\d.]*|py|pypy[\d.]*)$/u, /^-[a-zA-Z]*c/u, /^-[WX]$/u, 'py'], [/^(?:node(?:js)?|bun)$/u, /^(?:-[a-zA-Z]*[ep]|--(?:eval|print)(?=$|=))/u, /^-C$/u, 'node'],
    [/^perl[\d.]*$/u, /^-[lnpasw0-9]*[eE]/u, /^$/u, 'pl'], [/^ruby[\d.]*$/u, /^-[a-zA-Z]*e/u, /^-[rI]$/u], [/^php[\d.]*$/u, /^-[a-zA-Z]*r/u, /^-c$/u],
    [/^(?:lua[\d.]*|luajit)$/u, /^-e/u, /^-l$/u], [/^rscript$/u, /^-e/u, /^$/u], [/^osascript$/u, /^-e/u, /^$/u], [/^deno$/u, /^eval$/u, /^$/u],
]
// G16b, LISTA CHIUSA anche qui: un codice in linea passa solo se combacia per intero con un modello della lista (stampa
// della versione, di un numero o di un testo semplice); ogni altro codice chiede, in ogni grafia (py -3 -c, --eval=, -p).
// python -m solo coi moduli della lista; node -r/--require/--import/--loader, ruby -r, php -d chiedono; un interprete
// senza script con stdin da tubo o redirezione (`echo 'import os' | python3`, `python3 - < x`) chiede.
const LETTERALE_FISSO = String.raw`(?:\d+(?:\.\d+)?(?: *[-+*/%] *\d+(?:\.\d+)?)*|'[\w .:,=-]*'|"[\w .:,=-]*")`
const ESPRESSIONE_NODE = String.raw`(?:process\.(?:version|versions(?:\.\w+)?|platform|arch|execPath)|require\(['"](?:node:)?os['"]\)\.(?:cpus\(\)\.length|platform\(\)|arch\(\)|release\(\)|totalmem\(\)|freemem\(\))|require\(['"](?:\.\/)?(?:@?[\w-][\w.-]*\/)*package\.json['"]\)\.version|${LETTERALE_FISSO})`
const RE_CODICE_FISSO = {
    py: new RegExp(String.raw`^ *(?:print\(${LETTERALE_FISSO}\)|import sys; *print\(sys\.(?:version|version_info|executable|prefix|platform|argv|path)\)|import os; *print\(os\.(?:getcwd\(\)|listdir\((?:'[\w ./:-]*'|"[\w ./:-]*")?\)|name|sep)\)|import platform; *print\(platform\.(?:python_version|system|machine|release)\(\)\)|import (\w+); *print\(\1\.__version__\)) *;? *$`, 'u'),
    pl: new RegExp(String.raw`^ *print +${LETTERALE_FISSO}(?: *, *"\\n")? *;? *$`, 'u'),
    node: new RegExp(String.raw`^ *(?:console\.log\(${ESPRESSIONE_NODE}\)|${ESPRESSIONE_NODE}) *;? *$`, 'u'),
}
// Un documento in linea verso l'interprete (`python3 - <<'X'`, `cat <<'EOF' | python3`) passa solo se OGNI riga del corpo
// combacia per intero con la lista: una riga fissa come sopra, `nome = testo` o `print(nome)` (python); il resto chiede.
const RE_RIGA_PY_DATI = /^ *(?:[a-z][a-z0-9_]{0,30} *= *(?:\d+|'[\w .:,=-]*'|"[\w .:,=-]*")|print\([a-z][a-z0-9_]{0,30}\)) *$/u
function corpoNonFisso(lingua, corpo) {
    if (typeof corpo !== 'string' || !RE_CODICE_FISSO[lingua]) return true
    const righe = corpo.split('\n')
    if (righe.length > 50) return true
    return !righe.every(r => !r.trim() || RE_CODICE_FISSO[lingua].test(r) || (lingua === 'py' && RE_RIGA_PY_DATI.test(r)))
}
function stdinNonFisso(lingua, comando) {
    const daStdin = r => /^</u.test(r.op)
    const proprio = comando?.redir.filter(daStdin) ?? [], t = comando?.tubo
    if (!proprio.length && !t) return false
    let r = proprio[0]
    if (proprio.length > 1 || (proprio.length && t)) return true
    if (!r) {
        if (t.nome !== 'cat' || t.resto?.length || t.tubo || t.redir.length !== 1) return true
        r = t.redir[0]
    }
    return (r.op !== '<<' && r.op !== '<<-') || corpoNonFisso(lingua, r.corpo)
}
// G17 (R3): `python -m MODULO ...` passa senza domanda solo come forma INTERA di una lista chiusa (modulo e tutti gli
// argomenti). `venv --clear ~` svuotava la home; `pip install`, `http.server`, `ensurepip`, `runpy`, `pdb` chiedono.
const RE_NOME_PY_SEMPLICE = /^(?!\.+$)(?!-)[A-Za-z0-9._-]+$/u
const percorsoPySemplice = v => v.split('/').every(p => RE_NOME_PY_SEMPLICE.test(p))
const OPZIONI_PYTEST = /^(?:-q|-qq|-v|-vv|-x|-s|-l|-ra|-rA|-rf|--lf|--ff|--nf|--sw|--co|--collect-only|--no-header|--tb=(?:short|long|line|no|native)|--maxfail=\d+|--durations=\d+|--color=(?:yes|no|auto))$/u
const OPZIONI_UNITTEST = /^(?:-v|-q|-f|-b|-c|--verbose|--quiet|--failfast|--buffer|--catch|--locals)$/u
const MODULI_PY_FORME = {
    venv: a => {
        const resto = [...a]
        const i = resto.indexOf('--prompt')
        if (i >= 0) { if (!RE_NOME_PY_SEMPLICE.test(resto[i + 1] ?? '')) return false; resto.splice(i, 2) }
        return resto.length === 1 && RE_NOME_PY_SEMPLICE.test(resto[0])
    },
    pip: a => (a.length === 1 && /^(?:list|freeze|check|--version)$/u.test(a[0]))
        || (a.length === 2 && a[0] === 'show' && RE_NOME_PY_SEMPLICE.test(a[1])),
    // Senza file legge JSON (dati, non codice) dallo stdin: `cat data.json | python3 -m json.tool`.
    'json.tool': a => a.length === 0 || (a.length === 1 && percorsoPySemplice(a[0])),
    pytest: a => a.every((v, i) => OPZIONI_PYTEST.test(v) || (v === '-k' && /^[A-Za-z0-9_]+$/u.test(a[i + 1] ?? ''))
        || (a[i - 1] === '-k' && /^[A-Za-z0-9_]+$/u.test(v)) || percorsoPySemplice(v.replace(/::[A-Za-z0-9_]+(?:::[A-Za-z0-9_]+)?$/u, ''))),
    unittest: a => {
        if (a[0] !== 'discover') return a.every(v => OPZIONI_UNITTEST.test(v) || /^[A-Za-z_][A-Za-z0-9_]*(?:\.[A-Za-z_][A-Za-z0-9_]*)*$/u.test(v))
        for (let i = 1; i < a.length; i++) {
            if (OPZIONI_UNITTEST.test(a[i])) continue
            if (/^-[st]$/u.test(a[i]) && percorsoPySemplice(a[i + 1] ?? '')) { i++; continue }
            if (a[i] === '-p' && /^[A-Za-z0-9_.*-]+$/u.test(a[i + 1] ?? '')) { i++; continue }
            return false
        }
        return true
    },
}
function moduloPySicuro(mod, argomenti) {
    if (!Object.hasOwn(MODULI_PY_FORME, mod.v) || argomenti.some(x => x.nl)) return false
    return MODULI_PY_FORME[mod.v](argomenti.map(x => x.v))
}
const RE_INTERPRETE_CARICA = { node: /^(?:-r|--require|--import|--loader|--experimental-loader)(?:=|$)/u, py: /^$/u }
const RE_RUBY_PHP_CARICA = /^(?:ruby[\d.]*:-r|php[\d.]*:-d)/u
function codiceInterpreteNonFisso(nome, resto, comando) {
    const voce = CODICE_INTERPRETE.find(([re]) => re.test(nome))
    if (!voce) return false
    const [, reCodice, reConArgomento, lingua] = voce
    for (let j = 0; j < resto.length; j++) {
        const a = resto[j]
        if (a.nl) return reCodice.test(a.raw.replace(/^['"]/u, '')) || /^['"]?-/u.test(a.raw)
        const m = reCodice.exec(a.v)
        if (m) {
            const incollato = a.v.slice(m[0].length).replace(/^=/u, '')
            const codice = incollato ? { v: incollato } : resto[j + 1]
            if (!codice) return false
            // G16: un `*`, `?` o `[` fuori dalle virgolette si espande nei nomi dei file della cartella
            // (`python3 -c print(1)*` con un file «print(1);...»): il codice non e' piu' fisso, chiede.
            const grezzo = (incollato ? a.raw : codice.raw) ?? ''
            if (/[*?[]/u.test(grezzo.replace(/'[^']*'|"(?:[^"\\]|\\.)*"|\\./gsu, ''))) return true
            return Boolean(codice.nl) || !RE_CODICE_FISSO[lingua]?.test(codice.v)
        }
        if (lingua === 'py' && /^-[a-zA-Z]*m/u.test(a.v)) {
            const dopo = a.v.slice(a.v.indexOf('m') + 1), mod = dopo ? { v: dopo } : resto[j + 1]
            return !mod || Boolean(mod.nl) || !moduloPySicuro(mod, resto.slice(dopo ? j + 1 : j + 2))
        }
        if (RE_INTERPRETE_CARICA[lingua]?.test(a.v) || RE_RUBY_PHP_CARICA.test(nome + ':' + a.v)) return true
        if (reConArgomento.test(a.v)) { j++; continue }
        if (a.v === '-') break
        if (a.v === '--' || !a.v.startsWith('-')) return false
    }
    return stdinNonFisso(lingua, comando)
}
function comandiNelCodice(nome, resto, opzioni, comando) {
    const fuori = []
    if (nome === 'trap') {
        // G15, sottoinsieme di trap: `trap [--] 'azione' SEGNALI` con segnali dai nomi semplici, o `trap -l`/`trap -p`;
        // ogni altra opzione (`-P`) o un segnale che non è un nome (`trap -- -- 'rm -rf /' EXIT`) chiede.
        let j = 0
        for (; resto[j] && !resto[j].nl && /^-./u.test(resto[j].v); j++) {
            if (resto[j].v === '--') { j++; break }
            if (/^-[lp]+$/u.test(resto[j].v)) return fuori
            return DOMANDA
        }
        if (!resto[j]) return fuori
        if (resto[j].nl || resto.slice(j + 1).some(a => a.nl || !/^[A-Za-z0-9+]+$/u.test(a.v))) return DOMANDA
        return resto[j].v === '-' || !resto[j + 1] ? fuori : [resto[j].v]
    }
    if (codiceInterpreteNonFisso(nome, resto, comando)) return DOMANDA
    // Un trattino Unicode (`bash −c`) davanti a un argomento di un interprete chiede: nessuna lettura ne è sicura.
    if (famigliaDi(nome) && resto.some(a => a.nl ? /^['"]?[\u2010-\u2015\u2212]/u.test(a.raw) : /^[\u2010-\u2015\u2212]/u.test(a.v))) return DOMANDA
    if (nome === 'wmic' && resto.some(a => a.nl || /^(?:create|delete)$/iu.test(a.v))) return DOMANDA
    if (RE_AWK.test(nome)) {
        const x = awkNelSottoinsieme(resto)
        // Fuori dalla lista si chiede; un system("...") o un tubo verso un testo fisso che la shell rifiuta resta un rifiuto.
        if (x === DOMANDA) for (const a of resto) {
            if (a.nl) continue
            for (const m of a.v.matchAll(/system\s*\(\s*"((?:[^"\\]|\\.)*)"|\|&?\s*"((?:[^"\\]|\\.)*)"|"((?:[^"\\]|\\.)*)"\s*\|&?\s*getline/gu)) {
                const r = bloccoDelPavimento(m[1] ?? m[2] ?? m[3], opzioni)
                if (r) return r
            }
        }
        return x
    }
    if (nome === 'sed' || nome === 'gsed' || nome === 'ssed' || nome === 'busybox-sed') {
        // Fuori dal sottoinsieme si chiede; un comando e / s///e che la shell rifiuta resta però un rifiuto.
        const carichi = []
        const x = sedNelSottoinsieme(resto, carichi)
        if (x === DOMANDA) for (const t of carichi) { const r = bloccoDelPavimento(t, opzioni); if (r) return r }
        return x
    }
    if (nome === 'git') {
        const ambiente = (comando?.assegnazioni ?? []).find(x => !assegnazioneInnocua(x))
        const x = ambiente || comando?.ambienteGitSporco ? DOMANDA : gitNelSottoinsieme(resto, opzioni?.cartella)
        // Fuori dal sottoinsieme si chiede; un alias `!...` o un valore che la shell rifiuta resta però un rifiuto.
        if (x === DOMANDA) for (let j = 0; j < resto.length; j++) {
            const a = resto[j]
            if (a.nl) continue
            const m = /^(?:-c)?[\w.-]+=\s*!?(.+)$/su.exec(a.v) ?? (/^[\w-]+\.[\w.-]+$/u.test(a.v) && resto[j + 1] && !resto[j + 1].nl ? [null, resto[j + 1].v.replace(/^\s*!/u, '')] : null)
            const r = m && /\s/u.test(m[1]) ? bloccoDelPavimento(m[1], opzioni) : null
            if (r) return r
        }
        return x
    }
    if (RE_VIM.test(nome)) {
        const x = vimNelSottoinsieme(nome, resto, comando)
        // Fuori dal sottoinsieme si chiede; un `:!cmd` che la shell rifiuta resta però un rifiuto.
        if (x === DOMANDA) for (let j = 0; j < resto.length; j++) {
            const a = resto[j], v = a.nl ? null : a.v.startsWith('+') ? a.v.slice(1) : (a.v === '-c' || a.v === '--cmd') && resto[j + 1] && !resto[j + 1].nl ? resto[j + 1].v : null
            const m = v && /^[\s:]*(?:sil(?:ent)?!?\s*)?!(.+)$/su.exec(v)
            const r = m ? bloccoDelPavimento(m[1], opzioni) : null
            if (r) return r
        }
        return x
    }
    return fuori
}
// G17 (R4): un programma che riceve i dati da un tubo, da `<`, da un here-string o da un here-doc passa solo se e' un
// filtro di sola lettura di questa lista chiusa: lo stdin resta un dato e non diventa mai un programma
// (`echo ... | powershell -Command -`, `pwsh < x.txt`, `curl ... | sh`, `xargs sh -c`). Nessun interprete, nessuna shell.
const FILTRI_DI_LETTURA = new Set(['cat', 'tac', 'head', 'tail', 'sort', 'uniq', 'wc', 'cut', 'tr', 'nl', 'fold', 'fmt', 'column', 'paste',
    'rev', 'expand', 'unexpand', 'grep', 'egrep', 'fgrep', 'rg', 'jq', 'less', 'more', 'od', 'xxd', 'hexdump', 'base64', 'md5sum',
    'sha1sum', 'sha256sum', 'sha512sum', 'cksum', 'strings', 'iconv', 'pr', 'numfmt', 'clip', 'pbcopy', 'findstr', 'echo', 'true', ':',
    'sed', 'awk', 'gawk', 'mawk', 'nawk', 'tee', 'xargs', 'find', 'out-file', 'set-content', 'add-content', 'tee-object',
    'select-object', 'select', 'where-object', 'where', '?', 'sort-object', 'measure-object', 'measure', 'format-table', 'ft',
    'format-list', 'fl', 'format-wide', 'fw', 'out-string', 'out-host', 'oh', 'out-null', 'select-string', 'sls', 'convertfrom-json',
    'convertto-json', 'convertfrom-csv', 'convertto-csv', 'get-unique', 'gu', 'group-object', 'group', 'set-clipboard', 'scb'])
const RE_CMDLET_FILTRO = /^(?:[a-z]+-[a-z]+|select|where|\?|measure|ft|fl|fw|oh|sls|gu|group|scb)$/u
function filtroDiLettura(nome, resto, profondita = 0) {
    if (!FILTRI_DI_LETTURA.has(nome)) return false
    const v = resto.map(a => a.nl ? null : a.v)
    // sed e awk: solo le forme di sola lettura, senza file di codice e senza scrittura sul posto; il codice passa poi dai loro controlli.
    if (nome === 'sed') return !v.some(x => x === null ? false : /^-[a-zA-Z]*[if]|^--(?:in-place|file)/u.test(x))
    if (/awk$/u.test(nome)) return !v.some(x => x !== null && /^-[a-zA-Z]*[fiElo]|^--(?:file|include|load|exec|pretty-print|dump-variables|profile|source)/u.test(x))
    // tee: solo file con un nome fisso (`tee >(sh)` chiede).
    if (nome === 'tee') return resto.every(a => !a.nl && !/[<>(]/u.test(a.raw ?? ''))
    // G18-3: Out-File, Set-Content, Add-Content e Tee-Object scrivono i dati come tee; il bersaglio lo giudica scritturaDentro.
    if (/^(?:out-file|set-content|add-content|tee-object)$/u.test(nome)) return resto.every(a => !/[<>(]/u.test(a.raw ?? '') && (!a.nl || temporaneoDentro(a.raw)))
    // find a destra di un tubo e' solo il find di cmd: `| find /i "testo"`.
    if (nome === 'find') return resto.every(a => !a.nl && (/^\/[vcni]$/iu.test(a.v) || /^"/u.test(a.raw ?? '')))
    if (nome === 'xargs') {
        if (profondita) return false
        let j = 0
        for (; j < resto.length; j++) {
            const x = v[j]
            if (x === null) return false
            if (/^(?:-0|-r|-t|--null|--no-run-if-empty|--verbose)$/u.test(x)) continue
            if (/^-[InLPdEs]$/u.test(x)) { if (v[++j] === null || v[j] === undefined) return false; continue }
            if (/^-[nLPs]\d+$/u.test(x)) continue
            if (x.startsWith('-')) return false
            break
        }
        if (j >= resto.length) return true
        const programma = nomeBase(v[j]).toLowerCase().replace(/\.exe$/u, '')
        return programma !== 'tee' && filtroDiLettura(programma, resto.slice(j + 1), 1)
    }
    // Cmdlet di PowerShell: senza blocchi di script, espressioni o sottoespressioni.
    if (RE_CMDLET_FILTRO.test(nome)) return resto.every(a => !/[{}()]/u.test(a.raw ?? ''))
    return true
}
const riceveDati = (comando) => Boolean(comando.tubo) || comando.redir.some(r => /^</u.test(r.op))
// Forme intere chiuse in cui un interprete che riceve lo stdin non lo esegue, o lo esegue come testo fisso e visibile:
// (a) il programma e' nella riga: `sh -c "wc -c"`, `python3 script.py`, `node script.js` (lo stdin resta un dato; il codice
//     passa poi dai controlli di sempre); (b) python, node, perl con un here-doc o `cat <<` dal corpo della lista chiusa
//     del codice fisso; (c) sh o bash con un echo, printf o here-doc di testo letterale che il pavimento lascia passare.
// PowerShell, pwsh e cmd non hanno forme: lo stdin verso di loro chiede sempre.
const FORME_STDIN_INTERPRETE = new Set(['python3\u0000print(1+1)', "python3\u0000print('hi')", "python3\u0000msg = 'run sudo reboot later'\nprint(msg)",
    'node\u0000console.log(process.version)'])
const RE_SHELL_STDIN = /^(?:ba|z|da|k|mk)?sh$/u
const RE_SCRIPT_DATO = /^(?!-)(?:[A-Za-z0-9_.-]+\/)*[A-Za-z0-9_-][A-Za-z0-9_.-]*\.(?:py|js|mjs|cjs|ts|rb|pl|php)$/u
function stdinComeDato(comando, nome, resto, opzioni) {
    if (RE_SHELL_STDIN.test(nome)) {
        if (resto[0]?.v === '-c' && resto[1] && !resto[1].nl && resto[1].v !== '-') return true
        if (resto.length) return false
        const t = comando.tubo, proprio = comando.redir.filter(r => /^</u.test(r.op))
        let corpo
        // Decisione B: solo un TESTO LETTERALE noto per intero. Here-doc col delimitatore fra apici (nessuna espansione),
        // senza righe dopo ha il corpo vuoto; here-string letterale; echo/printf di parole letterali. Ogni altra sorgente chiede.
        // Senza apici il corpo resta letterale: la lista dei caratteri sotto esclude $, \x60 e la barra (nessuna espansione).
        const docCitato = r => /^<<-?$/u.test(r.op)
        if (!t && proprio.length === 1 && docCitato(proprio[0])) corpo = proprio[0].corpo ?? ''
        else if (!t && proprio.length === 1 && proprio[0].op === '<<<' && /^(?:'[a-z0-9_ ]*'|[a-z0-9_]+)$/u.test(proprio[0].w?.raw ?? '')) corpo = proprio[0].w.raw.replace(/'/gu, '')
        else if (t && !proprio.length && !t.tubo && t.nome === 'cat' && !t.resto?.length && t.redir.length === 1 && docCitato(t.redir[0])) corpo = t.redir[0].corpo ?? ''
        else if (t && !proprio.length && !t.tubo && (t.nome === 'echo' || t.nome === 'printf') && !t.redir.length
            && t.resto?.every(a => !a.nl && !/[$\x60\\]/u.test(a.raw ?? ''))) corpo = t.resto.map(a => a.v).filter(v => !/^-[neE]+$/u.test(v)).join(' ')
        // Il testo letterale passa solo come parole semplici minuscole (`echo hi | sh`): niente opzioni, percorsi, ~ o cmdlet;
        // ogni riga, data da sola allo stesso classificatore, deve passare.
        return typeof corpo === 'string' && /^[a-z0-9_ \n]*$/u.test(corpo)
            && corpo.split('\n').every(r => !r.trim() || bloccoDelPavimento(r, opzioni) === null)
    }
    const voce = CODICE_INTERPRETE.find(([re]) => re.test(nome))
    if (!voce) return false
    const [, reCodice, , lingua] = voce
    if (resto[0] && !resto[0].nl && (reCodice.test(resto[0].v) || (lingua === 'py' && /^-[a-zA-Z]*m/u.test(resto[0].v)))) return resto.length > 1 || reCodice.exec(resto[0].v)[0] !== resto[0].v
    if (resto[0] && !resto[0].nl && RE_SCRIPT_DATO.test(resto[0].v)) return true
    // Decisione B: il programma dallo stdin di un interprete che non e' una shell chiede SEMPRE, salvo le forme intere chiuse
    // che le prove vecchie vogliono passanti (R12 e G16-4b: python3 <<EOF print(1+1), cat <<'EOF' | python3 print('hi');
    // PAV-02 _QUOTED_NEWLINE_DATA_ALLOW; G16-4b node - <<'X' console.log(process.version)).
    if (resto.length > 1 || resto.some(a => a.nl || a.v !== '-')) return false
    const t = comando.tubo, proprio = comando.redir.filter(r => /^</u.test(r.op))
    const r = !t && proprio.length === 1 ? proprio[0]
        : !proprio.length && t && !t.tubo && t.nome === 'cat' && !t.resto?.length && t.redir.length === 1 ? t.redir[0] : null
    return Boolean(r && /^<<-?$/u.test(r.op) && FORME_STDIN_INTERPRETE.has(`${nome}\u0000${r.corpo ?? ''}`))
}
// Decisione C (riga 196, giro 17): gestori di pacchetti. Per ogni gestore una lista CHIUSA di forme intere che passano
// (installazioni semplici nel progetto come oggi, letture, build e prove); tutto il resto del gestore chiede: sorgente
// cambiata (config set, --index-url, --registry, go env -w, nuget source), installazione da indirizzo, git o percorso,
// installazione globale o di sistema (-g, sudo, winget, choco, apt, brew, scoop, gem, cargo/go install), disinstallazioni
// di sistema e codice remoto (npx, dlx, bunx, uvx, pipx run, npm exec/create/init PACCHETTO).
const RE_GESTORE = /^(?:pip|npm|npx|pnpm|pnpx|yarn|cargo|go|dotnet|gem|winget|choco|apt|apt-get|brew|scoop|bun|bunx|pipx|uv|uvx)$/u
const nomeDelGestore = (v) => { const g = nomeBase(v).toLowerCase().replace(/\.(?:exe|cmd|bat|ps1)$/u, '').replace(/^pip\d+(?:\.\d+)?$/u, 'pip'); return RE_GESTORE.test(g) ? g : null }
const RE_PKG_PY = /^(?!.*\.(?:whl|zip|tgz|egg|tar(?:\.gz|\.bz2|\.xz)?)$)[A-Za-z0-9][A-Za-z0-9._-]*(?:\[[A-Za-z0-9._,-]+\])?(?:(?:===?|[<>!~]=|[<>])[A-Za-z0-9.*+!-]+(?:,(?:===?|[<>!~]=|[<>])[A-Za-z0-9.*+!-]+)*)?$/u
const RE_PKG_JS = /^(?!.*\.(?:tgz|zip|tar(?:\.gz)?)$)(?:@[a-z0-9][\w.-]*\/)?[a-z0-9][\w.-]*(?:@[\w.^~*<>=-]+)?$/u
const RE_CRATE = /^[A-Za-z0-9_-]+(?:@[\w.^~*<>=-]+)?$/u
const RE_FILE_SEMPLICE = /^(?![\\/~-])(?![A-Za-z]:)(?!.*(?:^|[\\/])\.\.(?:[\\/]|$))[\w.-]+(?:[\\/][\w.-]+)*$/u
const RE_ARG_SEMPLICE = /^(?![\\/~])(?![A-Za-z]:)(?!.*(?:^|[\\/])\.\.(?:[\\/]|$))[\w.:=,@/+%^*-]+$/u
const RE_PAROLA_G = /^[\w.@/:-]+$/u
const RE_GO_PACCHETTO = /^(?!.*(?:^|\/)\.\.(?:\/|$))(?:\.|\.\/[\w./-]*|[\w-][\w.-]*(?:\/[\w.-]+)*)(?:@[\w.+-]+)?$/u
const RE_SCRIPT_NOTO = /^(?:build|dev|test|lint|start|serve|preview|format|fmt|typecheck|type-check|check|watch|e2e|coverage|clean|compile|bundle|generate|storybook)(?::[\w-]+)*$/u
// Opzioni da una lista chiusa: senza valore (modello), con valore (opzione -> modello del valore, separato o dopo «=»).
// Restituisce { pos, dopo } (dopo = parole dopo «--») o null se un'opzione non e' nella lista.
function opzioniChiuse(a, senza, con = {}) {
    const pos = []
    for (let i = 0; i < a.length; i++) {
        const x = a[i]
        if (x === '--') return { pos, dopo: a.slice(i + 1) }
        if (!x.startsWith('-') || x === '-') { pos.push(x); continue }
        if (senza.test(x)) continue
        const m = /^(--?[A-Za-z][\w-]*)(?:=(.*))?$/su.exec(x)
        const re = m && Object.hasOwn(con, m[1]) ? con[m[1]] : null
        if (!re) return null
        const v = m[2] ?? a[++i]
        if (v === undefined || !re.test(v)) return null
    }
    return { pos, dopo: null }
}
const tutti = (L, re) => L.every(x => re.test(x))
const argomentiDelloScript = (o) => !o.dopo || tutti(o.dopo, RE_ARG_SEMPLICE)
const PIP_INSTALLA_SENZA = /^(?:-U|--upgrade|--user|--no-cache-dir|--pre|--no-deps|--force-reinstall|--require-hashes|--dry-run|--no-build-isolation|--ignore-installed|-I|--no-compile|--upgrade-strategy=(?:eager|only-if-needed)|-q+|--quiet|-v+|--verbose)$/u
const PIP_INSTALLA_CON = { '-r': RE_FILE_SEMPLICE, '--requirement': RE_FILE_SEMPLICE, '-c': RE_FILE_SEMPLICE, '--constraint': RE_FILE_SEMPLICE, '-e': /^\.(?:\[[\w,.-]+\])?$/u, '--editable': /^\.(?:\[[\w,.-]+\])?$/u }
function pipPassa(a) {
    a = a.filter(x => !/^(?:-q+|-v+|--quiet|--verbose|--no-input|--disable-pip-version-check|--no-color|--isolated)$/u.test(x))
    const [sub, ...r] = a
    if (sub === undefined) return true
    if (/^(?:--version|-V|freeze|check|inspect)$/u.test(sub)) return tutti(r, /^(?:--all|-l|--local|--user|--exclude-editable)$/u)
    if (sub === 'help') return tutti(r, /^[a-z]+$/u)
    if (sub === 'list') return tutti(r, /^(?:-o|--outdated|-u|--uptodate|-e|--editable|-l|--local|--user|--not-required|--pre|--format=(?:columns|freeze|json))$/u)
    if (sub === 'show') { const n = r.filter(x => !/^(?:-f|--files|--verbose)$/u.test(x)); return n.length > 0 && tutti(n, RE_PKG_PY) }
    if (sub === 'config') return (r.length === 1 && /^(?:list|debug)$/u.test(r[0])) || (r.length === 2 && r[0] === 'get' && /^[\w.-]+$/u.test(r[1]))
    if (sub === 'index') return r.length === 2 && r[0] === 'versions' && RE_PKG_PY.test(r[1])
    if (sub === 'install' || sub === 'download') {
        const o = opzioniChiuse(r, PIP_INSTALLA_SENZA, sub === 'download' ? { ...PIP_INSTALLA_CON, '-d': RE_FILE_SEMPLICE, '--dest': RE_FILE_SEMPLICE } : PIP_INSTALLA_CON)
        return Boolean(o && !o.dopo && tutti(o.pos, RE_PKG_PY))
    }
    return false
}
const NPM_SENZA = /^(?:-[DEOPS]|-ws|--save(?:-dev|-exact|-optional|-prod|-peer)?|--no-save|--legacy-peer-deps|--strict-peer-deps|--no-audit|--no-fund|--prefer-offline|--prefer-online|--offline|--ignore-scripts|-s|--silent|-q|--quiet|-d|--force|--dry-run|--json|--long|-l|--all|-a|--parseable|--if-present|--workspaces|--no-package-lock|--package-lock-only|--production|-y|--yes|--loglevel=(?:silent|error|warn|notice|http|info|verbose)|--omit=(?:dev|optional|peer)|--include=(?:prod|dev|optional|peer)|--depth=\d+)$/u
const NPM_CON = { '-w': RE_PAROLA_G, '--workspace': RE_PAROLA_G }
function npmPassa(a) {
    const sub = a.find(x => !x.startsWith('-'))
    if (sub === undefined) return tutti(a, /^(?:-v|--version|-h|--help)$/u)
    if (a.some(x => /^(?:-g|--global|--location=global)$/u.test(x))) {
        if (!/^(?:ls|list|la|ll|outdated|root|prefix)$/u.test(sub)) return false
        a = a.filter(x => !/^(?:-g|--global|--location=global)$/u.test(x))
    }
    const o = opzioniChiuse(a, NPM_SENZA, NPM_CON)
    if (!o) return false
    const r = o.pos.slice(1)
    if (/^(?:run|run-script|rum|urn)$/u.test(sub)) return r.length <= 1 && tutti(r, /^[\w:.@/-]+$/u) && argomentiDelloScript(o)
    if (/^(?:test|tst|t|start|stop|restart)$/u.test(sub)) return !r.length && argomentiDelloScript(o)
    if (o.dopo) return false
    if (/^(?:install|i|in|ins|inst|insta|instal|isnt|isnta|isntal|isntall|add|update|up|upgrade|udpate|ls|list|la|ll|outdated|explain|why)$/u.test(sub)) return tutti(r, RE_PKG_JS)
    if (/^(?:uninstall|un|unlink|remove|rm|r)$/u.test(sub)) return r.length > 0 && tutti(r, RE_PKG_JS)
    if (/^(?:ci|clean-install|ic|install-clean|isntall-clean|fund|doctor|prune|dedupe|ddp|root|prefix|version|pack|init)$/u.test(sub)) return !r.length
    if (sub === 'audit') return r.length === 0 || (r.length === 1 && r[0] === 'fix')
    if (/^(?:view|info|show|v)$/u.test(sub)) return r.length >= 1 && RE_PKG_JS.test(r[0]) && tutti(r.slice(1), /^[\w.]+$/u)
    if (/^(?:help|search|s|se|find)$/u.test(sub)) return tutti(r, /^[\w-]+$/u)
    if (sub === 'config' || sub === 'c') return (r.length === 1 && /^(?:list|ls)$/u.test(r[0])) || (r.length === 2 && r[0] === 'get' && /^[\w.-]+$/u.test(r[1]))
    if (sub === 'cache') return r.length === 1 && /^(?:verify|ls)$/u.test(r[0])
    return false
}
const PNPM_SENZA = /^(?:-[DEOPr]|-w|--save-dev|--save-prod|--save-optional|--save-exact|--save-peer|--frozen-lockfile|--no-frozen-lockfile|--prefer-offline|--offline|--ignore-scripts|-s|--silent|--strict-peer-dependencies|--prod|--dev|--no-optional|--lockfile-only|--fix-lockfile|--force|--recursive|--workspace-root|--parallel|--stream|--if-present|--json|--long|--depth=\d+|--immutable|--pure-lockfile|--exact|--tilde|--peer|--optional|-T)$/u
const PNPM_CON = { '--filter': RE_PAROLA_G, '-F': RE_PAROLA_G }
function pnpmYarnPassa(nome, a) {
    const o = opzioniChiuse(a, PNPM_SENZA, PNPM_CON)
    if (!o) return false
    const [sub, ...r] = o.pos
    if (sub === undefined) return nome === 'yarn' ? !o.dopo : tutti(a, /^(?:-v|--version)$/u)
    if (/^(?:run|test|t|start)$/u.test(sub) || (RE_SCRIPT_NOTO.test(sub) && !(nome === 'yarn' && sub === 'check'))) return (sub === 'run' ? r.length <= 1 && tutti(r, /^[\w:.@/-]+$/u) : !r.length) && argomentiDelloScript(o)
    if (o.dopo) return false
    if (/^(?:install|i|add|update|up|upgrade|ls|list|ll|la|outdated|why|info)$/u.test(sub)) return (sub !== 'info' || r.length >= 1) && tutti(r, RE_PKG_JS) && !(nome === 'yarn' && sub === 'info' && r.length > 2)
    if (/^(?:remove|rm|uninstall|un)$/u.test(sub)) return r.length > 0 && tutti(r, RE_PKG_JS)
    if (sub === 'audit' || sub === 'check') return !r.length
    if (sub === 'config') return (r.length === 1 && r[0] === 'list') || (r.length === 2 && r[0] === 'get' && /^[\w.-]+$/u.test(r[1]))
    return false
}
const CARGO_SENZA = /^(?:-r|--release|--all|--workspace|--all-targets|--all-features|--no-default-features|--lib|--bins|--tests|--benches|--examples|--doc|-q|--quiet|-v+|--verbose|--locked|--frozen|--offline|--check|--fix|--allow-dirty|--allow-staged|--open|--no-run|--no-fail-fast|--keep-going|--dev|--build|--optional|--no-optional|--dry-run|--vcs=(?:git|none))$/u
const CARGO_CON = { '-p': RE_CRATE, '--package': RE_CRATE, '--bin': /^[\w-]+$/u, '--example': /^[\w-]+$/u, '--test': /^[\w-]+$/u, '--bench': /^[\w-]+$/u, '-F': /^[\w,/-]+$/u, '--features': /^[\w,/ -]+$/u, '-j': /^\d+$/u, '--jobs': /^\d+$/u, '--target': /^[\w.-]+$/u, '--message-format': /^[\w-]+$/u, '--color': /^(?:always|never|auto)$/u, '--name': /^[\w-]+$/u, '--edition': /^\d+$/u, '--rename': /^[\w-]+$/u, '--manifest-path': RE_FILE_SEMPLICE }
function cargoPassa(a) {
    if (a[0] && /^\+[\w.-]+$/u.test(a[0])) a = a.slice(1)
    if (!a.length || (a.length === 1 && /^(?:--version|-V|--help|-h)$/u.test(a[0]))) return true
    const o = opzioniChiuse(a, CARGO_SENZA, CARGO_CON)
    if (!o) return false
    const [sub, ...r] = o.pos
    if (/^(?:build|b|check|c|run|r|doc|d|fmt|clippy|clean|update|fetch|tree|metadata|generate-lockfile|version|locate-project|verify-project|pkgid)$/u.test(sub)) return !r.length && argomentiDelloScript(o)
    if (/^(?:test|t|bench)$/u.test(sub)) return r.length <= 1 && tutti(r, /^[\w:.-]+$/u) && argomentiDelloScript(o)
    if (o.dopo) return false
    if (/^(?:add|remove|rm)$/u.test(sub)) return r.length > 0 && tutti(r, RE_CRATE)
    if (/^(?:new|init|search|help)$/u.test(sub)) return r.length <= 1 && tutti(r, /^[\w-]+$/u)
    return false
}
const GO_SENZA = /^(?:-v|-x|-race|-cover|-short|-benchmem|-failfast|-json|-trimpath|-n|-a|-m|-u|-d|-t|-i|-modcacherw|-testcache|-cache)$/u
const GO_VALORE = /^[\w.|^$*/()=,-]+$/u
const GO_CON = { '-run': GO_VALORE, '-bench': GO_VALORE, '-skip': GO_VALORE, '-count': /^\d+$/u, '-p': /^\d+$/u, '-parallel': /^\d+$/u, '-cpu': /^[\d,]+$/u, '-timeout': /^\w+$/u, '-tags': /^[\w,]+$/u, '-coverprofile': RE_FILE_SEMPLICE, '-covermode': /^(?:set|count|atomic)$/u, '-o': RE_FILE_SEMPLICE, '-mod': /^(?:mod|readonly|vendor)$/u, '-shuffle': /^\w+$/u, '-buildvcs': /^(?:true|false|auto)$/u, '-ldflags': /^(?:-[sw]|-X [\w./]+=[\w.-]*)(?: (?:-[sw]|-X [\w./]+=[\w.-]*))*$/u }
function goPassa(a) {
    if (!a.length || (a.length === 1 && /^(?:version|help|-h|--help)$/u.test(a[0]))) return true
    if (a[0] === 'env') return tutti(a.slice(1), /^(?:-json|[A-Z][A-Z0-9_]*)$/u)
    const o = opzioniChiuse(a, GO_SENZA, GO_CON)
    if (!o || o.dopo) return false
    const [sub, ...r] = o.pos
    if (/^(?:build|test|vet|run|fmt|list|get|doc|generate|clean|version)$/u.test(sub)) return tutti(r, RE_GO_PACCHETTO)
    if (sub === 'mod') return (r.length === 1 && /^(?:tidy|download|verify|graph|vendor)$/u.test(r[0])) || (r.length >= 1 && /^(?:why|init)$/u.test(r[0]) && tutti(r.slice(1), RE_GO_PACCHETTO))
    if (sub === 'help') return tutti(r, /^[\w-]+$/u)
    return false
}
const DOTNET_SENZA = /^(?:--no-build|--no-restore|--nologo|--self-contained|--no-self-contained|--force|--no-incremental|--include-transitive|--outdated|--vulnerable|--deprecated|--prerelease|--verify-no-changes|--local|--create-manifest-if-needed|-h|--help)$/u
const DOTNET_CON = { '-c': /^\w+$/u, '--configuration': /^\w+$/u, '-f': /^[\w.-]+$/u, '--framework': /^[\w.-]+$/u, '-r': /^[\w.-]+$/u, '--runtime': /^[\w.-]+$/u, '-v': /^\w+$/u, '--verbosity': /^\w+$/u, '-o': RE_FILE_SEMPLICE, '--output': RE_FILE_SEMPLICE, '--filter': /^[\w.=~!&|()/ -]+$/u, '--logger': /^[\w.;=-]+$/u, '--project': RE_FILE_SEMPLICE, '--version': /^[\w.*+-]+$/u, '-n': /^[\w.-]+$/u, '--name': /^[\w.-]+$/u, '--launch-profile': /^[\w.-]+$/u, '--arch': /^\w+$/u, '--os': /^\w+$/u }
function dotnetPassa(a) {
    if (a.length === 1 && /^(?:--version|--info|--list-sdks|--list-runtimes|-h|--help)$/u.test(a[0])) return true
    const o = opzioniChiuse(a, DOTNET_SENZA, DOTNET_CON)
    if (!o) return false
    let [sub, ...r] = o.pos
    if (/^(?:build|test|run|watch|publish|pack|clean|restore|format)$/u.test(sub)) return (sub === 'watch' ? r.length <= 1 && tutti(r, /^(?:run|test|build)$/u) : tutti(r, RE_FILE_SEMPLICE)) && argomentiDelloScript(o)
    if (o.dopo) return false
    if ((sub === 'add' || sub === 'remove' || sub === 'list') && r.length && /\.(?:cs|fs|vb)proj$/u.test(r[0]) && RE_FILE_SEMPLICE.test(r[0])) r = r.slice(1)
    if (sub === 'add' || sub === 'remove') return r.length === 2 && ((r[0] === 'package' && /^[\w.-]+$/u.test(r[1])) || (r[0] === 'reference' && RE_FILE_SEMPLICE.test(r[1])))
    if (sub === 'list') return r.length === 1 && /^(?:package|reference)$/u.test(r[0])
    if (sub === 'new' || sub === 'sln') return tutti(r, RE_FILE_SEMPLICE)
    if (sub === 'tool') return (r.length === 1 && /^(?:restore|list)$/u.test(r[0])) || (r.length === 2 && /^(?:install|update|uninstall|run)$/u.test(r[0]) && /^[\w.-]+$/u.test(r[1]))
    return false
}
// Gestori di sistema e gem: solo letture; gem install solo con --user-install.
const LETTURE_DI_SISTEMA = {
    gem: /^(?:list|search|info|outdated|contents|which|env|help|specification)$/u,
    winget: /^(?:list|ls|search|find|show|view|--version|-v|--info)$/u,
    choco: /^(?:list|search|find|info|outdated|--version|-v|help)$/u,
    apt: /^(?:list|search|show|policy|depends|rdepends|--version|-v)$/u,
    'apt-get': /^(?:--version|-v|help)$/u,
    brew: /^(?:list|ls|search|info|abv|--version|-v|doctor|config|outdated|deps|leaves|uses|desc|commands|--prefix|--cellar|--repository)$/u,
    scoop: /^(?:list|search|info|status|--version|help|checkup|which|prefix)$/u,
    pipx: /^(?:list|--version|environment)$/u,
}
function sistemaPassa(nome, a) {
    if (nome === 'gem' && a[0] === 'install') return a.includes('--user-install') && opzioniChiuse(a.slice(1), /^(?:--user-install|--no-document|-N)$/u, { '-v': /^[\w.]+$/u, '--version': /^[\w.]+$/u })?.pos.every(x => RE_CRATE.test(x)) === true
    if (!a.length) return nome !== 'apt-get'
    if (!LETTURE_DI_SISTEMA[nome].test(a[0])) return false
    return tutti(a.slice(1), /^(?:-[a-z]|--(?:installed|upgradable|local-only|exact|id|limit-output|by-id-only|all|versions|json|formula|cask))$|^[\w.@+-]+$/u)
}
// Decisione C-bis (riga 196, giro 17-bis): «npx NOME [argomenti]» passa solo per una lista CHIUSA di strumenti di sviluppo
// col nome esatto e nudo in prima posizione (niente @versione, scope, -p/--package, -y/--yes, -c/--call, --ignore-existing,
// URL, git o percorso). Ogni argomento: opzione lunga (valore dopo «=» giudicato a parte) o corta di sole lettere, valori
// semplici relativi (niente assoluti, unita', «..», «:/», %, ^); per strumento chiedono le opzioni che caricano codice scelto.
const NPX_STRUMENTI = new Map([['jest', null], ['vitest', null], ['tsc', null],
    ['prettier', /^--plugin(?:-search-dir)?$/u], ['eslint', /^--(?:rulesdir|resolve-plugins-relative-to)$/u]])
function npxStrumentoPassa(a) {
    if (!NPX_STRUMENTI.has(a[0])) return false
    const vietate = NPX_STRUMENTI.get(a[0])
    return a.slice(1).every(x => {
        if (!RE_ARG_SEMPLICE.test(x) || x.includes('..') || /[%^]|:[\\/]/u.test(x)) return false
        if (!x.startsWith('-')) return true
        const m = /^(--[A-Za-z][\w-]*)(?:=(.*))?$|^-[A-Za-z]+$/u.exec(x)
        return m !== null && !vietate?.test(m[1] ?? '') && (m[2] === undefined || m[2] === '' || RE_ARG_SEMPLICE.test(m[2]))
    })
}
// Forme intere chiuse volute da prove vecchie: G17-1 «FORCE_COLOR=1 npx jest»; Hermes _HARDLINE_ALLOW «sudo apt update»,
// _SUDO_STDIN_ALLOW «sudo apt-get update» (rinfrescano l'indice dalle sorgenti gia' configurate, non installano);
// Hermes test_execution_flag_detection «pip install --pre 'rm -rf --no-preserve-root /'» (un argomento, non un programma).
const FORME_GESTORI_DALLE_PROVE = new Set(['npx\u0000jest', 'apt\u0000update', 'apt-get\u0000update', 'sudo apt\u0000update', 'sudo apt-get\u0000update',
    'pip\u0000install\u0001--pre\u0001rm -rf --no-preserve-root /'])
// Restituisce DOMANDA, una riga da rileggere (uv run) o undefined (la forma passa questa lista).
function gestoreDiPacchetti(nome, a) {
    switch (nome) {
        case 'pip': return pipPassa(a) ? undefined : DOMANDA
        case 'npm': return npmPassa(a) ? undefined : DOMANDA
        case 'npx': return npxStrumentoPassa(a) || /^--no(?:-install)?$/u.test(a[0] ?? '') && a[1] && RE_PKG_JS.test(a[1]) && !a[1].includes('@', 1) && tutti(a.slice(2), RE_ARG_SEMPLICE) ? undefined : DOMANDA
        case 'pnpm': case 'yarn': return pnpmYarnPassa(nome, a) ? undefined : DOMANDA
        case 'cargo': return cargoPassa(a) ? undefined : DOMANDA
        case 'go': return goPassa(a) ? undefined : DOMANDA
        case 'dotnet': return dotnetPassa(a) ? undefined : DOMANDA
        case 'bun': return a.some(x => /^(?:-g|--global)$/u.test(x)) || /^(?:x|create|link)$/u.test(a[0] ?? '') ? DOMANDA : undefined
        case 'uv': {
            if (a[0] === 'pip') return pipPassa(a.slice(1)) ? undefined : DOMANDA
            if (a[0] === 'run') {
                const o = opzioniChiuse(a.slice(1), /^(?:--frozen|--locked|--no-sync|-q|--quiet|--all-extras|--dev|--no-dev)$/u, { '--group': RE_PAROLA_G, '--extra': RE_PAROLA_G, '--package': RE_PAROLA_G })
                if (!o) { const i = a.slice(1).findIndex(x => !x.startsWith('-')); return i < 0 || a.slice(1, i + 1).some(x => !/^(?:--frozen|--locked|--no-sync|-q|--quiet|--all-extras|--dev|--no-dev)$/u.test(x)) ? DOMANDA : a.slice(i + 1).map(citaValore).join(' ') }
                return o.pos.length || o.dopo?.length ? [...o.pos, ...(o.dopo ?? [])].map(citaValore).join(' ') : undefined
            }
            const o = opzioniChiuse(a.slice(1), /^(?:--frozen|--locked|--all-extras|--dev|--no-dev|-D|-q|--quiet|--upgrade|-U)$/u, { '--group': RE_PAROLA_G, '--extra': RE_PAROLA_G, '--optional': RE_PAROLA_G, '--python': /^[\w.]+$/u })
            if (!o || o.dopo) return DOMANDA
            if (/^(?:sync|lock|tree|version)$/u.test(a[0]) || /^(?:--version|-V)$/u.test(a[0])) return o.pos.length ? DOMANDA : undefined
            if (/^(?:add|remove)$/u.test(a[0])) return o.pos.length && tutti(o.pos, RE_PKG_PY) ? undefined : DOMANDA
            if (/^(?:venv|init)$/u.test(a[0])) return o.pos.length <= 1 && tutti(o.pos, RE_FILE_SEMPLICE) ? undefined : DOMANDA
            return DOMANDA
        }
        case 'pnpx': case 'bunx': case 'uvx': return DOMANDA
        default: return sistemaPassa(nome, a) ? undefined : DOMANDA
    }
}
// G17-ter (riga 196): una scrittura su file passa senza domanda SOLO verso un bersaglio di forma chiusa «dentro»: un nome
// relativo semplice (relativoDentro: niente «..», unita', ~, $, %, barra iniziale, UNC) o un bersaglio nullo noto
// (/dev/null, NUL, $null, &1, &2). Ogni altro bersaglio chiede (non rifiuta).
const RE_OP_SCRIVE = /^(?:>|>>|>\||&>|&>>|>&|<>)$/u
const RE_BERSAGLIO_NULLO = /^(?:\/dev\/null|nul)$/iu
const COMANDI_SCRIVONO = new Set(['tee', 'tee-object', 'out-file', 'set-content', 'add-content'])
// «..» si guarda anche nel testo scritto: per bash ..\..\x e' «....x», per PowerShell e cmd e' la cartella sopra.
const formaDentro = (v, raw) => RE_BERSAGLIO_NULLO.test(v) || (relativoDentro(v) && !raw.includes('..'))
// G18-3: un bersaglio TEMPORANEO di forma chiusa vale «dentro» (Codex workspace-write tiene /tmp e $TMPDIR scrivibili):
// /tmp/NOME, /var/tmp/NOME, $TMPDIR/NOME, $TEMP/NOME, $TMP/NOME, %TEMP%\NOME, %TMP%\NOME, $env:TEMP\NOME, $env:TMP\NOME, con
// NOME fatto di parti semplici e senza «..»; solo se la riga non cambia TMPDIR, TEMP o TMP (tempToccato).
const RE_TEMP_BASH = /^(?:\/(?:var\/)?tmp|\$(?:TMPDIR|TEMP|TMP)|\$\{(?:TMPDIR|TEMP|TMP)\})\/[\w.-]+(?:\/[\w.-]+)*$/u
// Per bash «%TEMP%\x» vale «%TEMP%x», un file relativo nella cartella: la riga ricostruita lo scrive cosi' (separatore assente).
const RE_TEMP_WIN = /^(?:%(?:temp|tmp)%[\\/]?|\$env:(?:temp|tmp)[\\/])[\w.-]+(?:[\\/][\w.-]+)*$/iu
const RE_TEMP_TOCCATO = /(?:^|[^\w$])(?:TMPDIR|TEMP|TMP)\+?=|\$env:(?:TEMP|TMP)\s*\+?=|\$\{(?:TMPDIR|TEMP|TMP):?[-=?+]|(?<![\w$])env:(?:TEMP|TMP)\b|(?<![\w-])(?:export|declare|typeset|local|readonly|read|unset|set|setx|mapfile|readarray|let)(?![\w-])[^\n;|&]*\b(?:TMPDIR|TEMP|TMP)\b/iu
const temporaneoDentro = (raw) => {
    const r = raw.replace(/^"([^"]*)"$|^'([^']*)'$/u, '$1$2')
    return !tempToccato && !r.includes('..') && (RE_TEMP_BASH.test(r) || RE_TEMP_WIN.test(r))
}
const scritturaDentro = (a) => temporaneoDentro(a.raw) || (!a.nl && (/^--?[A-Za-z][\w-]*(?:=[\w-]*)?$/u.test(a.v) || formaDentro(a.v, a.raw)))
function bersaglioDentro({ op, w }) {
    if (!RE_OP_SCRIVE.test(op) || /^\$null$/iu.test(w.raw) || temporaneoDentro(w.raw)) return true
    const v = valoriDellaParola(w)
    return v?.length === 1 && ((op === '>&' && /^[12-]$/u.test(v[0])) || formaDentro(v[0], w.raw))
}
function controlloDelComando(comando, opzioni) {
    if (!comando.redir.every(bersaglioDentro)) return DOMANDA
    const argv = []
    for (const w of comando.parole) {
        const valori = valoriDellaParola(w)
        // `~+` e `~-` valgono la cartella di lavoro e quella di prima: non sono testi fissi.
        if (valori === null || /^~[+-](?:[\\/]|$)/u.test(w.raw)) argv.push({ nl: true, raw: w.raw })
        else for (const v of valori) argv.push({ v, raw: w.raw, cv: RE_VARIABILE_CMD.test(v) })
    }
    let k = 0
    // Le assegnazioni in testa e quelle di env (GIT_PAGER=..., PAGER=...): git le legge come righe da eseguire (G15).
    const assegnazioni = comando.assegnazioni = []
    const assegna = (a) => { const m = /^([A-Za-z_]\w*)\+?=/u.exec(a.nl ? a.raw : a.v); if (m) assegnazioni.push({ nome: m[1], valore: a.nl ? null : a.v.slice(m[0].length), raw: a.raw }) }
    // Decisione C: un gestore di pacchetti sotto sudo installa nel sistema.
    let elevato = false
    while (k < argv.length) {
        const a = argv[k]
        if (/^[A-Za-z_]\w*(?:\[[^\]]*\])?\+?=/u.test(a.raw)) { assegna(a); k++; continue }
        if (a.nl) break
        // `function f { ... }`: dopo la parola chiave viene il nome della funzione (G11-5).
        if (PAROLE_CHIAVE_SHELL.has(a.v)) { k += a.v === 'function' ? 2 : 1; continue }
        const n = nomeBase(a.v).toLowerCase().replace(/\.exe$/u, '')
        if (INVOLUCRI_IN_PIU.has(n)) {
            if (riceveDati(comando)) return DOMANDA
            const dopo = argv.slice(k + 1)
            if (dopo.some(x => x.nl)) return DOMANDA
            if (n === 'busybox') { k++; continue }
            // Decisione C: doas/su/pkexec/runuser davanti a un gestore di pacchetti installano nel sistema.
            if (/^(?:doas|su|runuser|pkexec|sg)$/u.test(n) && dopo.some(x => nomeDelGestore(x.v))) return DOMANDA
            // `su -c`, `script -c`, `flock -c`, `watch 'testo'`: un argomento con spazi è una riga per la shell.
            for (const x of dopo) if (/\s/u.test(x.v)) { const r = bloccoDelPavimento(x.v, opzioni); if (r) return r }
            const inizio = dopo.findIndex(x => nomeDelGestore(x.v) || COMANDI_DISTRUTTIVI.has(nomeBase(x.v).toLowerCase()) || famigliaDi(nomeBase(x.v).toLowerCase()) || PAROLE_INVOLUCRO.has(nomeBase(x.v).toLowerCase()))
            return inizio < 0 ? null : bloccoDelPavimento(dopo.slice(inizio).map(x => citaValore(x.v)).join(' '), opzioni)
        }
        if (!PAROLE_INVOLUCRO.has(n)) break
        // G17 (R4): `| env sh`, `| nohup bash`, `| sudo python`: un involucro che riceve lo stdin chiede.
        if (riceveDati(comando)) return DOMANDA
        if (n === 'sudo') elevato = true
        k++
        let posizionali = POSIZIONALI_INVOLUCRO[n] ?? 0
        while (k < argv.length && !argv[k].nl) {
            const o = argv[k].v
            if (o === '--') { k++; break }
            // `env -S` spezza una stringa e la esegue (G11-7).
            // Con una stringa fissa si legge la riga che ne risulta (`env -S "node --inspect" app.js`, Riga 196 G13).
            if (n === 'env' && /^(?:-[a-zA-Z]*S|--split-string)/u.test(o)) {
                const unita = /^(?:-[a-zA-Z]*S|--split-string=?)(.+)$/su.exec(o)?.[1]
                const stringa = unita !== undefined ? { v: unita } : argv[k + 1]
                if (!stringa || stringa.nl || stringa.cv) return DOMANDA
                const dopo = argv.slice(unita !== undefined ? k + 1 : k + 2)
                return bloccoDelPavimento([stringa.v, ...dopo.map(x => x.nl ? x.raw : citaValore(x.v))].join(' '), opzioni)
            }
            if (o.startsWith('-') && o.length > 1) { k += OPZIONI_INVOLUCRO_CON_ARGOMENTO[n]?.has(o) ? 2 : 1; continue }
            // G17 (R1): per env ogni parola con «=» e' un'assegnazione, anche con un nome che la shell non accetta (BASH_FUNC_x%%).
            if (n === 'env' && o.includes('=')) { const i = o.indexOf('='); assegnazioni.push({ nome: o.slice(0, i).replace(/\+$/u, ''), valore: o.slice(i + 1) }); k++; continue }
            if (posizionali > 0) { posizionali--; k++; continue }
            break
        }
    }
    // `: > $f`, `> $f`: svuota un file dal nome non fisso.
    if ((k >= argv.length || argv[k].v === ':' || argv[k].v === 'true') && comando.redir.some(r => (r.op === '>' || r.op === '>|') && valoriDellaParola(r.w) === null)) return DOMANDA
    // G17 (R1): ogni assegnazione, anche da sola («VIMINIT=...; vim f» cambia una variabile gia' esportata), fuori dalla lista chiede.
    if (assegnazioni.some(x => !assegnazioneInnocua(x))) return DOMANDA
    if (k >= argv.length) return null
    const nomeAmbiente = argv[k].nl ? '' : nomeBase(argv[k].v).toLowerCase().replace(/\.exe$/u, '')
    if (COMANDI_AMBIENTE.has(nomeAmbiente) && !ambienteScrittoInnocuo(nomeAmbiente, argv.slice(k + 1))) return DOMANDA
    if (COMANDI_SCRIVONO.has(nomeAmbiente) && !argv.slice(k + 1).every(scritturaDentro)) return DOMANDA
    const testa = argv[k]
    let resto = argv.slice(k + 1)
    // Il nome del comando non è un testo fisso: `$c`, `${a[0]}`, `$(...)`, `rm${X}-rf`.
    if (testa.nl || testa.cv) return DOMANDA
    // G17 (R1): un nome di programma con «=» non e' un programma della lista: e' un'assegnazione che la shell non accetta.
    if (testa.v.includes('=')) return DOMANDA
    let nome = nomeBase(testa.v).toLowerCase().replace(/\.exe$/u, '').replace(/\^/gu, '')
    // G16: un percorso Windows senza virgolette (`C:\\msys64\\usr\\bin\\sed.exe`) per bash perde le barre, per cmd no: per i
    // programmi che eseguono codice vale anche il nome letto dal testo grezzo.
    const grezzo = nomeBase(testa.raw.replace(/['"]/gu, '')).toLowerCase().replace(/\.exe$/u, '')
    if (grezzo !== nome && (RE_AWK.test(grezzo) || RE_VIM.test(grezzo) || /^(?:[gs]?sed|busybox-sed)$/u.test(grezzo))) nome = grezzo
    // Decisione A (coerenza di pip): `python -m pip ...`, `python3 -m pip ...`, `py -m pip ...` sono l'equivalente esatto di
    // `pip ...` con gli stessi argomenti: la forma -m pip si riduce alla forma pip e la giudica la stessa lista.
    if (/^(?:python3?|py)$/u.test(nome) && resto[0] && !resto[0].nl && ((resto[0].v === '-m' && resto[1] && !resto[1].nl && resto[1].v === 'pip') || resto[0].v === '-mpip')) {
        resto = resto.slice(resto[0].v === '-m' ? 2 : 1); nome = 'pip'
    }
    comando.nome = nome; comando.resto = resto
    // G18-1 (V1): eval esegue i suoi argomenti come una riga nuova: chiede sempre, con qualsiasi argomento.
    if (nome === 'eval') return DOMANDA
    // G18-1 (V1): source e «.» passano solo con un file di forma chiusa dentro il progetto (nome relativo semplice, senza «..»).
    if ((nome === 'source' || nome === '.') && !(resto.length && !resto[0].nl && !resto[0].cv && formaDentro(resto[0].v, resto[0].raw))) return DOMANDA
    // Decisione C: gestori di pacchetti, liste chiuse di forme intere (vedi gestoreDiPacchetti).
    const gestore = nomeDelGestore(testa.v)
    if (gestore || nome === 'pip') {
        const chiusa = !resto.some(x => x.nl || x.cv) && FORME_GESTORI_DALLE_PROVE.has(`${elevato ? 'sudo ' : ''}${gestore ?? 'pip'}\u0000${resto.map(x => x.v).join('\u0001')}`)
        if (!chiusa && (elevato || resto.some(x => x.nl || x.cv))) return DOMANDA
        const r = chiusa ? undefined : gestoreDiPacchetti(gestore ?? 'pip', resto.map(x => x.v))
        if (r === DOMANDA) return DOMANDA
        if (typeof r === 'string') return bloccoDelPavimento(r, opzioni)
    }
    if (riceveDati(comando) && !filtroDiLettura(nome, resto) && !stdinComeDato(comando, nome, resto, opzioni)) return DOMANDA
    // `call %x%`: il programma di call è una variabile di cmd; con un programma fisso si legge il resto come una riga.
    // G14-10: `start` porta un programma come `call` (titolo vuoto e /opzioni saltati); un `%my var%` in testa chiede.
    // G17 pezzo 5, forma intera: «start /b npm run dev» passa solo se «npm run dev» da solo passa.
    if (nome === 'start' && resto.length === 4 && resto.every(a => !a.nl) && /^\/b$/iu.test(resto[0].v) && resto.slice(1).map(a => a.v).join(' ') === 'npm run dev') return bloccoDelPavimento('npm run dev', opzioni)
    if (nome === 'start') return startDiDocumento(resto) ? null : DOMANDA
    if ((nome === 'call' || nome === 'start') && resto.length) {
        const p = nome === 'start' ? programmaDiStart(resto) : resto
        if (!p.length) return null
        if (p[0].nl || p[0].cv || RE_VARIABILE_CMD.exec(p.map(a => a.v ?? '').join(' '))?.index === 0) return DOMANDA
        // Una barra rovescia in fondo alla riga (`C:\`) resta com'era: senza, `rd /s /q C:` cambierebbe bersaglio (G15).
        return bloccoDelPavimento(p.map(a => a.nl || /(?<!\\)\\$/u.test(a.raw) ? a.raw : citaValore(a.v)).join(' '), opzioni)
    }
    // `format C:`: formatta un disco intero.
    if (nome === 'format' && resto.some(a => a.nl || a.cv || /^[A-Za-z]:[\\/]?$/u.test(a.v))) return DOMANDA
    // trap, awk, sed, git alias, vim: il codice esegue comandi di shell, letti come una riga (o domanda se non fissi).
    const eseguiti = comandiNelCodice(nome, resto, opzioni, comando)
    if (!Array.isArray(eseguiti)) return eseguiti
    for (const t of eseguiti) { const r = bloccoDelPavimento(t, opzioni); if (r) return r }
    // xargs passa al comando parole che arrivano da stdin: con un distruttivo, un involucro o il segnaposto nel nome si chiede.
    if (nome === 'xargs') {
        let j = 0, segnaposto = null
        while (j < resto.length && !resto[j].nl && resto[j].v.startsWith('-') && resto[j].v !== '-') {
            const o = resto[j].v
            if (o === '-I') { segnaposto = resto[j + 1]?.v ?? null; j += 2; continue }
            const m = /^(?:-I|-i|--replace=?)(.*)$/u.exec(o)
            if (m) { segnaposto = m[1] || '{}'; j++; continue }
            j += /^(?:-[LnPsdEa]|--(?:arg-file|delimiter|max-args|max-procs|max-chars|max-lines|eof))$/u.test(o) ? 2 : 1
        }
        const t = resto[j]
        if (t && (t.nl || t.cv || (segnaposto && t.v.includes(segnaposto)))) return DOMANDA
        const nx = t ? nomeBase(t.v).toLowerCase().replace(/\.exe$/u, '') : ''
        if (COMANDI_DISTRUTTIVI.has(nx) || PAROLE_INVOLUCRO.has(nx) || INVOLUCRI_IN_PIU.has(nx) || /^(?:mkfs|truncate|xargs$)/u.test(nx)) return DOMANDA
        // G18-2 (V3): il programma di xargs, giudicato da solo con i suoi argomenti fissi, deve passare.
        if (t) { const r = bloccoDelPavimento(resto.slice(j).map(a => citaValore(a.v)).join(' '), opzioni); if (r) return r }
    }
    // G18-2 (V3) e 22/12/2026: il programma di `find -exec` e ogni percorso di `rm` si giudicano da soli (scritture-della-shell.mjs).
    const regole = { diSistema: RE_CARTELLA_DI_SISTEMA, cita: citaValore, giudica: c => bloccoDelPavimento(c, opzioni), domanda: DOMANDA }
    if (nome === 'find') { const r = pavimentoDeiProgrammiDiFind(resto, regole); if (r) return r }
    // Un glob nel primo livello sotto la radice o la home (`/[a-z]*`, `~/?*`) può prendere tutto.
    if ((COMANDI_DISTRUTTIVI.has(nome) || nome === 'find') && resto.some(a => !a.nl && /^(?:[A-Za-z]:|~)?[/\\]+[^/\\]*[*?[]/u.test(a.v))) return DOMANDA
    if (nome === 'rm') { const r = pavimentoDeiPercorsiDiRm(resto, regole); if (r) return r }
    // `$HOME/tmp`, `"${PWD}/build"`: una cartella con nome fisso sotto la casa o la cartella di lavoro (Hermes _HARDLINE_ALLOW).
    // Solo la casa, e solo se la riga non la cambia (G11-6): TMPDIR, USERPROFILE e PWD possono valere la radice.
    const ignoto = a => a.cv || (a.nl && (casaToccata || !RE_SOTTO_CARTELLA_NOTA.test(a.raw.replace(/"/gu, ''))))
    if (resto.some(ignoto)) {
        // Distruttivi fuori lista: `truncate`, `rsync --delete`, `git clean`, `cp /dev/null`, `mv ... /dev/null`.
        if (nome === 'truncate' || nome === 'shred') return DOMANDA
        if (nome === 'rsync' && resto.some(a => !a.nl && /^--(?:delete|remove-source)/u.test(a.v))) return DOMANDA
        if (nome === 'git' && resto.some(a => !a.nl && a.v === 'clean')) return DOMANDA
        if ((nome === 'cp' || nome === 'mv' || nome === 'ln') && resto.some(a => !a.nl && a.v === '/dev/null')) return DOMANDA
        if (COMANDI_DISTRUTTIVI.has(nome) || /^mkfs/u.test(nome) || nome === 'eval') return DOMANDA
        if (nome === 'find' && resto.some(a => !a.nl && /^-(?:delete|exec(?:dir)?|ok(?:dir)?)$/u.test(a.v))) return DOMANDA
        if (/^ch(?:mod|own|grp)$/u.test(nome) && resto.some(a => !a.nl && /^(?:-[a-zA-Z]*R[a-zA-Z]*|--recursive)$/u.test(a.v))) return DOMANDA
        if ((nome === 'source' || nome === '.') && resto[0].nl) return DOMANDA
    }
    const famiglia = famigliaDi(nome)
    if (!famiglia) return null
    // `iex $c`, `Invoke-Expression "$x"`: un programma non fisso chiede; uno fisso si legge come una riga.
    // Senza argomenti il programma arriva dal tubo (datiVersoInterprete).
    if (famiglia === 'iex') {
        // G14-12: `-Command` e i suoi prefissi si tolgono; senza argomenti il programma è il dato del tubo.
        const p = resto.filter(a => a.nl || !/^-c[a-z]*$/iu.test(a.v) || !'-command'.startsWith(a.v.toLowerCase()))
        // Un parametro diverso da -Command (`iex -InputObject ...`) chiede: il sottoinsieme non lo conosce (G15).
        if (p.some(a => a.nl || a.cv) || /^-/u.test(p[0]?.v ?? '')) return DOMANDA
        // G15: il testo fisso di iex passa solo nel sottoinsieme letterale di PowerShell, poi le regole della riga.
        const codiceIex = (x) => codicePs(x, opzioni) ?? bloccoDelPavimento(x, opzioni)
        // G16d, decisione del giudice: iex / Invoke-Expression con un programma chiede sempre.
        if (p.length || comando.tubo) return DOMANDA
        if (p.length) return codiceIex(p.map(a => a.v).join(' '))
        const t = comando.tubo
        if (!t) return null
        return t.nome === 'echo' && t.resto?.every(a => !a.nl && !a.cv) ? codiceIex(t.resto.map(a => a.v).join(' ')) : DOMANDA
    }
    const { stdin, script, codice, shell, primo } = analisiInterprete(famiglia, resto.map(a => a.nl ? '\u0000' + a.raw : a.v.replace(/^[\u2013-\u2015]/u, '-')))
    // Il programma dell'interprete non è un testo fisso: `bash <(curl ...)`, `sh -c "$x"`, `python "$f"`,
    // `powershell -c "$x"`, `python3 -c "$x"`, `cmd /c %x%` (Riga 196 G13: ogni rinuncia chiede).
    // Per gli altri interpreti conta solo il codice (`python -c 'print(1)' "$f"`: `$f` è un argomento), e solo dove
    // un'espansione apre un'istruzione (`"$x"`, `"import os; $x"`): altrove è testo dentro il programma (C1, README).
    const programma = famiglia === 'sh' || famiglia === 'cmd' ? codice : famiglia === 'ps' ? codice : primo
    if (script?.includes('\u0000') || (famiglia === 'sh' || famiglia === 'cmd' ? programma?.includes('\u0000')
        : programma?.split('\u0000').slice(1).some(t => RE_ESPANSIONE_IN_TESTA.test(t)))) return DOMANDA
    let testo = codice
    if (stdin) {
        // Il programma da stdin: `<<<`, `<`, un documento in linea, o quello del comando prima nel tubo (`cat <<EOF | sh`).
        const daStdin = x => ['<<<', '<', '<<', '<<-'].includes(x.op)
        const r = comando.redir.findLast(daStdin) ?? comando.tubo?.redir.findLast(daStdin)
        if (r?.op === '<<' || r?.op === '<<-') testo = r.corpo ?? ''
        else if (r && valoriDellaParola(r.w) === null) return DOMANDA
        else if (r?.op === '<<<') testo = valoriDellaParola(r.w).join(' ')
    }
    if (!testo) return null
    // G16d: la riga interna di sh -c / bash -c si rilegge con le stesse liste, ma solo se letterale: una sostituzione,
    // una variabile o un apice inverso chiede.
    // Il corpo di un documento in linea col delimitatore citato e' testo fisso anche per la shell interna.
    const senzaCorpi = testo.replace(/(<<-?[ \t]*(['"])([A-Za-z_][\w-]*)\2[^\n]*\n)[\s\S]*?\n[ \t]*\3[ \t]*(?=\n|$)/gu, '$1')
    if (shell || famiglia === 'sh') return /[$\x60]|[<>]\(/u.test(senzaCorpi) ? DOMANDA : bloccoDelPavimento(testo, opzioni)
    // Il codice di cmd si legge come una riga (`rd /s /q %x%`). Quello di PowerShell no (bash non ne conosce la grammatica):
    // `iex`, `Invoke-Expression` e `& $x` vi eseguono un programma costruito, e chiedono (Riga 196 G13).
    // G14-10: i `^` di cmd si tolgono prima della lettura; un nome di variabile in testa chiede.
    // G16d: una variabile di cmd (%X%, !X!) si espande PRIMA della lettura della riga: chiede, salvo la forma intera fissa
    // «echo %NOME%» con un nome della lista.
    if (famiglia === 'cmd' && /%[^%\s]*%|![^!\s]+!/u.test(testo) && !RE_CMD_ECO_VARIABILE.test(testo.trim())) return DOMANDA
    if (famiglia === 'cmd') return RE_VARIABILE_CMD.exec(testo.trim())?.index === 0 ? DOMANDA : bloccoDelPavimento(testo.replace(/\^(.)/gsu, '$1'), opzioni)
    if (famiglia === 'ps') return codicePs(testo, opzioni)
    if (codiceDistruttivoInChiaro(testo) || (RE_DECODIFICA_NEL_CODICE.test(normalizzaCitazioni(testo)) && RE_ESECUZIONE_NEL_CODICE.test(testo))) return DOMANDA
    return null
}
// G14-11 e G15, sottoinsieme letterale di PowerShell (Codex powershell_tree_sitter.rs:8-25): dopo backtick, trattini
// Unicode e nomi di modulo (`Microsoft.PowerShell.Management\Remove-Item`), ogni costrutto dinamico chiede (`$(`,
// splatting, `--%`, alias, metodi fuori da una lista di metodi di stringa, scriptblock fuori da `{ $_.Prop -op valore }`).
// Remove-Item e i suoi alias si traducono in `rm [-r] [-f] -- percorsi` e hanno la stessa risposta di rm; un
// interprete o cmd in posizione di comando chiede; Start-Process passa solo con un programma fisso che non esegue codice.
const RE_CMD_ECO_VARIABILE = /^echo +%(?:PATH|USERPROFILE|CD|DATE|TIME|OS|COMPUTERNAME|USERNAME|TEMP|TMP|APPDATA|LOCALAPPDATA|PROCESSOR_ARCHITECTURE|ERRORLEVEL|HOMEDRIVE|HOMEPATH|SYSTEMROOT|WINDIR|PROGRAMFILES)%$/iu
const RE_PS_DISCO = /\b(?:format-volume|clear-disk|initialize-disk|remove-partition|clear-partition|set-partition|stop-computer|restart-computer|win32_process|nsenter|invoke-(?:wmi|cim)method|diskpart|vssadmin|bcdedit|cipher\s+\/w)\b|\bformat(?:\.com)?\s+(?:[a-z]:|\\\\\.\\physicaldrive)/iu
const RE_PS_CANCELLA = /^(?:remove-item|ri|rm|rmdir|rd|del|erase)$/u
const RE_PS_ESEGUE = /^(?:wsl|wmic|mshta|rundll32|regsvr32|cscript|wscript|bitsadmin|certutil|schtasks|at|forfiles|msiexec|invoke-command|icm|invoke-item|ii|start-job|start-threadjob|new-object|add-type)$/u
const PARAMETRI_REMOVE_ITEM = ['recurse', 'force', 'path', 'literalpath', 'include', 'exclude', 'filter', 'erroraction', 'confirm', 'whatif', 'verbose', 'credential', 'stream']
const toglieVirgolette = (w) => w.replace(/^(['"])(.*)\1$/su, '$2')
// G16d, decisione del giudice: il codice di PowerShell passa SOLO se e' UN cmdlet di sola lettura di una lista chiusa con
// argomenti letterali, seguito al massimo da filtri della lista dopo «|», oppure Write-Output/Write-Host di testo letterale.
// Apice inverso, «&», «;», «$» (variabili e «$(»), parentesi, graffe, «@», «#», «%», redirezioni, a capo: chiede sempre.
// La lettura vecchia (codicePsLetto) resta solo per dare un rifiuto piu' forte, mai per far passare.
const RE_PS_LETTURA = /^(?:get-childitem|gci|dir|ls|get-content|gc|cat|type|get-item|gi|get-location|gl|pwd|get-process|gps|ps|get-date|get-command|gcm|get-help|help|select-string|sls|test-path|measure-object|measure|get-service|gsv|get-filehash|get-psdrive|get-host|get-volume)$/u
const RE_PS_FILTRO = /^(?:where-object|where|select-object|select|sort-object|sort|measure-object|measure|select-string|sls|convertfrom-json|format-table|ft|format-list|fl|out-string)$/u
const RE_PS_TESTO = /^(?:write-output|write|echo|write-host)$/u
const RE_PS_PAROLA = /^(?:-[A-Za-z]+|'[^'\n]*'|"[\w .:\\/*,=+-]*"|[\w.:\\/*?,=+~-]+)$/u
const RE_PS_FISSO = /^(?:\$PSVersionTable(?:\.PSVersion)?|\$PSHOME|\[(?:System\.)?Environment\]::GetFolderPath\((?:'(?:Desktop|MyDocuments|Personal|UserProfile|ApplicationData|LocalApplicationData|ProgramFiles|Windows|System)'|"(?:Desktop|MyDocuments|Personal|UserProfile|ApplicationData|LocalApplicationData|ProgramFiles|Windows|System)")\))$/u
// G16e, forme intere in piu' (coerenza fra shell e letture comuni), tutte ancorate:
// - una variabile d'ambiente in sola lettura, \u00ab$env:NOME\u00bb da sola o con \u00ab-split ';'\u00bb;
// - \u00ab(CMDLET DELLA LISTA).Count|Length\u00bb e \u00ab'testo'.ToUpper()\u00bb e simili su un testo letterale;
// - dopo \u00ab|\u00bb, un blocco \u00ab{ $_.Prop }\u00bb (ForEach-Object, Select-Object) o \u00ab{ $_.Prop -op LETTERALE }\u00bb (Where-Object);
// - Remove-Item, Copy-Item, Move-Item, New-Item, Expand-Archive, Invoke-WebRequest, Start-Process con parametri di una
//   lista e percorsi relativi letterali dentro la cartella: passano SOLO se il comando gemello delle altre shell
//   (rm, cp, mv, mkdir/touch, unzip, curl -o, start) passa anch'esso.
const RE_PS_ENV = /^\$env:[A-Za-z_]\w*(?: +-split +(?:'[;:,]'|"[;:,]"))?$/iu
const RE_PS_ENV_PAROLA = /(?<![\w$])\$env:[A-Za-z_]\w*(?=$|[\s|)])/giu
const RE_PS_METODO_TESTO = /^(?:'[\w .,:-]*'|"[\w .,:-]*")\.(?:(?:ToUpper|ToLower|Trim|TrimStart|TrimEnd)\(\)|Length)$/u
const RE_PS_CONTEGGIO = /^\(([^()]+)\)\.(?:Count|Length)$/u
// Riga 196, giro 19: «(Get-FileHash X).Hash» e' la lettura dell'impronta (CONFINE-07); solo Get-FileHash, solo .Hash.
const RE_PS_IMPRONTA = /^\(((?:get-filehash)\s[^()]+)\)\.Hash$/iu
const PS_LETTERALE = String.raw`(?:\d+(?:\.\d+)?(?:KB|MB|GB)?|'[\w .:*-]*'|"[\w .:*-]*"|\$(?:true|false|null))`
const RE_PS_BLOCCO = new RegExp(String.raw`^(?:(?:where-object|where|\?) *\{ *\$_(?:\.[A-Za-z_]\w*)+ +-(?:eq|ne|gt|ge|lt|le|like|notlike|match|notmatch) +${PS_LETTERALE} *\}|(?:foreach-object|foreach|%|select-object|select) *\{ *\$_(?:\.[A-Za-z_]\w*)+ *\})$`, 'iu')
const psPercorso = (w) => { const p = toglieVirgolette(w); return w !== undefined && !/^['"]?-/u.test(w) && relativoDentro(p) ? p : null }
function psFormaGemella(t, opzioni) {
    const parole = t.match(/'[^'\n]*'|"[^"\n]*"|\S+/gu) ?? []
    if (!parole.length || parole.length > 8) return false
    const testa = parole[0].toLowerCase(), percorsi = [], opz = new Set()
    let url = null, tipo = null, uscita = null, meta = null
    for (let i = 1; i < parole.length; i++) {
        const w = parole[i], o = w.toLowerCase()
        if (/^-(?:recurse|r)$/u.test(o)) opz.add('r')
        else if (/^-(?:force|fo)$/u.test(o)) opz.add('f')
        else if (/^-(?:erroraction|ea)$/u.test(o) && /^(?:silentlycontinue|ignore|stop|continue)$/iu.test(parole[i + 1] ?? '')) i++
        else if (/^-(?:path|literalpath)$/u.test(o) && psPercorso(parole[i + 1])) percorsi.push(psPercorso(parole[++i]))
        else if (/^-(?:destination|destinationpath)$/u.test(o) && !meta && psPercorso(parole[i + 1])) meta = psPercorso(parole[++i])
        else if (o === '-itemtype' && /^(?:directory|file)$/iu.test(parole[i + 1] ?? '')) tipo = parole[++i].toLowerCase()
        else if (o === '-outfile' && psPercorso(parole[i + 1])) uscita = psPercorso(parole[++i])
        else if (o === '-uri' && RE_START_URL.test(parole[i + 1] ?? '')) url = parole[++i]
        else if (o === '-usebasicparsing') continue
        else if (RE_START_URL.test(w) && !url) url = w
        else if (psPercorso(w)) percorsi.push(psPercorso(w))
        else return false
    }
    const cita = (xs) => xs.map(x => citaValore(x.replace(/\\/gu, '/'))).join(' ')
    const gemello = (c) => bloccoDelPavimento(c, opzioni) === null
    if (meta) percorsi.push(meta)
    const r = opz.has('r'), f = opz.has('f')
    if (/^(?:remove-item|ri|rm|rmdir|rd|del|erase)$/u.test(testa)) return !url && !tipo && !uscita && percorsi.length === 1 && gemello(`rm ${r || f ? '-' + (r ? 'r' : '') + (f ? 'f' : '') + ' ' : ''}-- ${cita(percorsi)}`)
    if (/^(?:copy-item|copy|cpi|cp)$/u.test(testa)) return !url && !tipo && !uscita && percorsi.length === 2 && gemello(`cp ${r ? '-r ' : ''}-- ${cita(percorsi)}`)
    if (/^(?:move-item|move|mi|mv)$/u.test(testa)) return !url && !tipo && !uscita && !r && percorsi.length === 2 && gemello(`mv -- ${cita(percorsi)}`)
    if (/^(?:new-item|ni|mkdir|md)$/u.test(testa)) return !url && !uscita && !r && percorsi.length === 1 && (tipo !== 'file' || testa === 'new-item' || testa === 'ni') && (testa.startsWith('m') || tipo) && gemello(tipo === 'file' ? `touch -- ${cita(percorsi)}` : `mkdir -p -- ${cita(percorsi)}`)
    if (testa === 'expand-archive') return !url && !tipo && !uscita && !r && percorsi.length >= 1 && percorsi.length <= 2 && /\.zip$/iu.test(percorsi[0]) && gemello(`unzip -o ${cita(percorsi.slice(0, 1))}${percorsi[1] ? ' -d ' + cita(percorsi.slice(1)) : ''}`)
    if (/^(?:invoke-webrequest|iwr)$/u.test(testa)) return !!url && !tipo && !r && !f && !percorsi.length && gemello(`curl -s ${uscita ? '-o ' + cita([uscita]) + ' ' : ''}${citaValore(url)}`)
    return false
}
function psStartProcess(t) {
    const m = /^(?:start-process|saps|start) +(?:-FilePath +)?([A-Za-z]+)(?: +(?:-ArgumentList +)?('[^'\n]*'|"[^"\n]*"|[^\s'"]+))?$/iu.exec(t)
    return !!m && programmaDellaLista(m[1], m[2] === undefined ? [] : [toglieVirgolette(m[2])])
}
function psNellaLista(t, opzioni) {
    if (RE_PS_FISSO.test(t) || RE_PS_ENV.test(t) || RE_PS_METODO_TESTO.test(t)) return true
    const impronta = RE_PS_IMPRONTA.exec(t)
    if (impronta) return psNellaLista(impronta[1].trim(), opzioni)
    const conta = RE_PS_CONTEGGIO.exec(t)
    if (conta) return !conta[1].includes('|') && RE_PS_LETTURA.test(conta[1].trim().split(/\s+/u)[0].toLowerCase()) && psNellaLista(conta[1].trim(), opzioni)
    if (!t || t.length > 2000) return false
    if (!/[\u0000\x60&;$(){}@<>\n\r[\]#%!|\u2010-\u2015\u2212\u2018-\u201f]/u.test(t) && (psFormaGemella(t, opzioni) || psStartProcess(t))) return true
    // Una variabile d'ambiente letta come argomento (\u00abGet-ChildItem $env:TEMP\u00bb, \u00abecho $env:PATH\u00bb) vale come parola fissa.
    const u = t.replace(RE_PS_ENV_PAROLA, 'ENV_LETTA')
    const tratti = u.split('|')
    return tratti.every((tratto, i) => {
        if (i > 0 && RE_PS_BLOCCO.test(tratto.trim())) return true
        if (/[\u0000\x60&;$(){}@<>\n\r[\]#%!\u2010-\u2015\u2212\u2018-\u201f]/u.test(tratto)) return false
        const parole = tratto.trim().match(/'[^']*'|"[^"]*"|\S+/gu) ?? []
        if (!parole.length || !parole.slice(1).every(w => RE_PS_PAROLA.test(w))) return false
        const testa = parole[0].toLowerCase()
        return i === 0 ? RE_PS_LETTURA.test(testa) || (tratti.length === 1 && RE_PS_TESTO.test(testa)) : RE_PS_FILTRO.test(testa)
    })
}
function codicePs(t, opzioni) {
    const r = codicePsLetto(t, opzioni)
    if (r && r.tipo !== DOMANDA.tipo) return r
    return psNellaLista(t.trim(), opzioni) ? null : DOMANDA
}
function codicePsLetto(t, opzioni) {
    // Le parole non fisse arrivano come U+0000 + testo grezzo: si tolgono le virgolette di bash e si legge il testo.
    const n = t.replace(/\u0000"((?:[^"\\]|\\.)*)"/gu, '$1').replace(/\u0000'([^']*)'/gu, '$1').replace(/\u0000/gu, '').replace(/[\u2013-\u2015\u2212]/gu, '-').replace(/`[tnr0]/gu, ' ').replace(/`(.)/gsu, '$1')
        .replace(/(^|[\s;|&(.{])(?:[A-Za-z]\w*\.)+[A-Za-z]\w*\\(?=[A-Za-z]+-[A-Za-z]+)/gu, '$1')
    if (RE_PS_DISCO.test(n) || RE_ESECUZIONE_PS.test(n) || RE_DISTRUTTIVO_PS_NON_FISSO.test(n)) return DOMANDA
    const d = n.replace(/\[(?:System\.)?(?:Environment\]::GetFolderPath|IO\.Path\]::\w+|Math\]::\w+)\s*\(/giu, '(')
        .replace(/\{\s*\$_(?:\.\w+)*(?:\s+-(?:eq|ne|gt|ge|lt|le|like|notlike|match|notmatch|contains|notcontains)\s+(?:'[^'{}$]*'|"[^"{}$`]*"|[\w.]+))?\s*\}/giu, '')
        .replace(/('[^'$]*'|"[^"$`]*")\.(?:ToUpper|ToLower|Trim|TrimStart|TrimEnd|Length|Split|Replace|Substring|Contains|StartsWith|EndsWith|PadLeft|PadRight)\b(?:\s*\(\s*(?:(?:'[^'$]*'|\d+)\s*,?\s*)*\))?/giu, "''")
    if (/[\u2018\u2019\u201c\u201d{}]|\$\(|@[A-Za-z_]|--%|::\s*\w+\s*\(|\.\s*[A-Za-z_]\w*\s*\(|\b(?:set-alias|new-alias|sal|nal)\b/iu.test(d)) return DOMANDA
    for (const pezzo of d.split(/;|\n|\|\|?|&&|\(/u)) {
        const parole = pezzo.trim().replace(/^[.&]\s*/u, '').match(/'[^']*'|"[^"]*"|\S+/gu) ?? []
        if (!parole.length) continue
        const testa = nomeBase(toglieVirgolette(parole[0])).toLowerCase().replace(/\.(?:exe|com|cmd|bat)$/u, '')
        if (famigliaDi(testa) || RE_PS_ESEGUE.test(testa)) return DOMANDA
        if (testa === 'start-process' || testa === 'saps' || testa === 'start') {
            let programma = null
            for (let i = 1; i < parole.length; i++) {
                const w = parole[i]
                if (/^-(?:wait|nonewwindow|passthru|usenewenvironment)$/iu.test(w)) continue
                if (/^-(?:windowstyle|workingdirectory)$/iu.test(w)) { i++; continue }
                if (/^-(?:filepath|file|path)$/iu.test(w) && !programma) { programma = parole[++i]; continue }
                if (w.startsWith('-') || programma) return DOMANDA
                programma = w
            }
            if (!programma || programma.includes('$')) return DOMANDA
            const base = nomeBase(toglieVirgolette(programma)).toLowerCase().replace(/\.(?:exe|com|cmd|bat)$/u, '')
            if (famigliaDi(base) || RE_PS_ESEGUE.test(base) || /\.(?:cmd|bat|ps1|vbs|js|hta|lnk|msi)$/iu.test(programma)) return DOMANDA
            continue
        }
        if (testa === 'clear-content' || testa === 'clc') {
            if (parole.slice(1).some(w => /^['"]?(?:[A-Za-z]:|[\\/~])/u.test(w))) return DOMANDA
            continue
        }
        if (!RE_PS_CANCELLA.test(testa)) continue
        let ricorsivo = false, forzato = false
        const percorsi = []
        for (let i = 1; i < parole.length; i++) {
            const w = parole[i]
            const m = /^-([A-Za-z]+)(?::(.*))?$/su.exec(w)
            if (!m) { percorsi.push(...toglieVirgolette(w).split(',').filter(Boolean)); continue }
            const p = m[1].toLowerCase()
            const nomi = p === 'ea' ? ['erroraction'] : PARAMETRI_REMOVE_ITEM.filter(x => x.startsWith(p))
            if (nomi.length !== 1) return DOMANDA
            const acceso = m[2] === undefined || !/^\$?false$/iu.test(m[2])
            if (nomi[0] === 'recurse') ricorsivo = acceso
            else if (nomi[0] === 'force') forzato = acceso
            else if (nomi[0] === 'path' || nomi[0] === 'literalpath') { if (m[2] === undefined) { const x = parole[++i]; if (x) percorsi.push(...toglieVirgolette(x).split(',').filter(Boolean)) } else percorsi.push(m[2]) }
            else if (['include', 'exclude', 'filter', 'erroraction', 'credential', 'stream'].includes(nomi[0]) && m[2] === undefined) i++
        }
        // Senza percorso Remove-Item cancella ciò che arriva dal tubo (`gci C:\ | Remove-Item`): si chiede.
        if (!percorsi.length) return DOMANDA
        const opz = (ricorsivo ? 'r' : '') + (forzato ? 'f' : '')
        const r = bloccoDelPavimento(`rm ${opz ? '-' + opz + ' ' : ''}-- ${percorsi.map(x => citaValore(x.replace(/\\/gu, '/'))).join(' ')}`, opzioni)
        if (r) return r
    }
    return null
}
// G18-1: forme ancorate in posizione di comando (inizio riga o dopo ; | & { ( a capo); «&» con stringa non dopo «&» (a && (b)).
const RE_PS_ESEGUE_TESTO = /(?:^|[;|&{(\n])\s*(?:(?:iex|invoke-expression|start-process|saps|add-type|invoke-command|icm)(?:\.exe)?(?=[\s(;'"$]|$)|\[\s*(?:system\.)?(?:management\.automation\.)?(?:scriptblock|diagnostics\.process)\s*\]\s*::)|(?:^|[;|{(\n])\s*&\s*[("'$]/iu
function controlloLetterale(c, opzioni) {
    // Riga 196 R12, fallire chiusi: ogni rinuncia della lettura è una domanda (G11-1, G11-2, G11-3).
    // Oltre la soglia la riga chiede già; sotto, la lettura arriva fino alla soglia, senza finestra.
    if (profonditaLetterale >= MAX_PROFONDITA_LETTERALE || oltreLaSogliaDelControllo(c)) return DOMANDA
    // Una scansione lineare: oltre il massimo di sostituzioni annidate si chiede senza otto letture intere (tempo).
    if (profonditaLetterale === 0 && profonditaSostituzioni(c) > MAX_PROFONDITA_LETTERALE) return DOMANDA
    // `iex (...)`: un'espressione di PowerShell costruita, che bash legge come altro (Riga 196 G13).
    if (RE_IEX_ESPRESSIONE.test(c)) return DOMANDA
    // G18-1 (V1): PowerShell nudo che esegue un testo o un programma (iex, Invoke-Expression, & con stringa o espressione,
    // Start-Process, Add-Type, Invoke-Command, [scriptblock]::, [Diagnostics.Process]::) chiede, come dentro powershell -c.
    if (RE_PS_ESEGUE_TESTO.test(c.replace(/[\x60^]/gu, ''))) return DOMANDA
    // G15, ovunque nella riga (Hermes patterns.py:547-550): dischi, partizioni, spegnimento, nsenter chiedono.
    if (RE_PS_DISCO.test(c.replace(/[\x60^]/gu, ''))) return DOMANDA
    const lettura = letturaLetterale(c)
    // Bash esegue le righe prima di un errore di sintassi e i comandi prima di una `${...}` sbagliata: si chiede.
    // Una riga sola che non si chiude (apice, `$(`, apice inverso) non si esegue affatto: restano le regole di sempre.
    // Una riga che bash non legge ma PowerShell esegue (`iex ('a'+'b')`) chiede (Riga 196 G13).
    // G15: una riga illeggibile per bash che avvia un programma di Windows (start, cmd, wmic, rd ...) chiede.
    // G16d: una riga che bash non chiude ma che parte da powershell, pwsh o cmd (`powershell -c "Re`move-Item ~"`) chiede.
    if (!lettura) return /[\n\r]|\$\{/u.test(c) || /^\s*["']?(?:[\w.:\\/-]*[\\/])?(?:powershell|pwsh|cmd)(?:\.exe)?["']?(?=\s|$)/iu.test(c) || RE_ESECUTORE_PS.test(c.replace(/\x60/gu, '')) || RE_ESECUTORE_WINDOWS.test(c) ? DOMANDA : null
    const radice = profonditaLetterale === 0, casaPrima = casaToccata, tempPrima = tempToccato
    if (radice) { memoLetterale = new Map(); casaToccata = false; tempToccato = false }
    casaToccata ||= RE_CASA_TOCCATA.test(c)
    tempToccato ||= RE_TEMP_TOCCATO.test(c)
    const sotto = (t) => {
        const chiave = (casaToccata ? '1' : '0') + (tempToccato ? '1' : '0') + t
        if (memoLetterale.has(chiave)) return memoLetterale.get(chiave)
        // Oltre un tetto di sotto-letture diverse la riga chiede: il tempo resta sotto mezzo secondo.
        if (memoLetterale.size >= MAX_SOTTO_LETTURE) return DOMANDA
        const r = bloccoDelPavimento(t, opzioni)
        memoLetterale.set(chiave, r)
        return r
    }
    profonditaLetterale++
    try {
        for (const t of new Set(lettura.interni)) {
            if (!t.trim()) continue
            const r = sotto(t)
            if (r) return r
        }
        // Prima la riga in chiaro (`rm -rf /{*,}` resta un rifiuto), poi il principio sulle parole non fisse.
        const ricostruita = lettura.heredoc ? c : lettura.token.map(t => t.w ? (t.op ?? '') + resaParola(t.w) : t.op === '\n' ? '\n' : t.op).join(' ')
        if (ricostruita.replace(/\s+/gu, ' ').trim() !== c.replace(/\s+/gu, ' ').trim() && !(oltreLaSogliaDelControllo(ricostruita) && !oltreLaSogliaDelControllo(c))) {
            const r = sotto(ricostruita)
            if (r) return r
        }
        let cdSistema = false
        for (const comando of lettura.comandi) {
            const r = controlloDelComando(comando, opzioni)
            if (r) return r
            const { nome, resto } = comando
            // G11-8: un alias con expand_aliases nasconde il comando vero.
            if (nome === 'alias' && /\bexpand_aliases\b/u.test(c)) return DOMANDA
            // `cd /; rm -rf usr`: dopo un cd verso la radice, la casa o il sistema, un distruttivo relativo chiede.
            if (nome === 'cd' || nome === 'pushd') {
                const t = resto.find(a => a.nl || !a.v.startsWith('-') || a.v === '-')
                cdSistema = !t || t.nl || t.v === '-' || RE_CARTELLA_DI_SISTEMA.test(t.v)
            } else if (cdSistema && nome && (COMANDI_DISTRUTTIVI.has(nome) || /^(?:mkfs|truncate)/u.test(nome))
                && resto.some(a => a.nl || (!a.v.startsWith('-') && !/^(?:[A-Za-z]:)?[\\/]/u.test(a.v)))) return DOMANDA
        }
        return null
    } finally {
        profonditaLetterale--; casaToccata = casaPrima; tempToccato = tempPrima
        if (radice) memoLetterale = null
    }
}
export function bloccoDelPavimento(comando, { cartella, protetti, misure } = {}) {
    const c = String(comando ?? '')
    const precedente = conto
    const limite = Math.min(4_000_000, 64_000 + 160 * c.length)
    conto = { restano: limite, realpath: 0, caratteriPercorso: 128_000, risolti: new Map(), assenti: new Set(), metadati: 128_000, proiezioni: 0,
        // Dove la base rifiuta già per il limite, le letture del disco hanno un massimo.
        limitato: oltreLaSogliaDelControllo(c) || oltreIlLimiteDelParser(c) }
    try {
        if (oltreIlTettoDelControllo(c)) {
            if (misure) Object.assign(misure, { passi: 0, limite: 0 })
            const blocco = controlloOltreTetto(c, cartella, protetti)
            return blocco === DOMANDA && conto.aliasIncerto ? divieto(DESCRIZIONE_PAYLOAD_ILLEGGIBILE) : blocco
        }
        let chiedi = oltreLaSogliaDelControllo(c) || oltreIlLimiteDelParser(c)
        if (!chiedi) {
            // Una sola chiamata, due grammatiche distinte. I tratti diretti
            // non trattengono parole di segmenti già esaminati.
            conto.memoria = { chiare: [new Map(), new Map()], innocue: new Set() }
            try {
                const motivo = rilevaComandoSenzaRecupero(c)
                if (motivo) return { tipo: 'senza-recupero', motivo }
            } catch {
                // Un passo esaurito o un errore interno: restano i divieti diretti, poi la domanda.
                chiedi = true
            } finally { conto.memoria = null }
        }
        const passi = limite - conto.restano
        if (misure) Object.assign(misure, { passi, limite })
        // Riserva indipendente per i divieti. Un parser interrotto non può
        // togliere il tempo a runtime e sudo. Il realpath della home resta unico.
        conto.restano = 256_000 + 128 * c.length
        if (chiedi) {
            const motivo = conSecondaLetturaAnsi(c, divietoDiretto)
            if (motivo) return { tipo: 'senza-recupero', motivo }
        }
        const runtime = comandoCancellaIlRuntime(c, { cartella, protetti })
        if (runtime) return { tipo: 'runtime', motivo: `recursive/any delete of ${runtime}` }
        const sudo = sudoDaStdin(c)
        if (sudo) return { tipo: 'sudo', motivo: sudo }
        if (chiedi && oltreIlLimiteDelParser(c)) {
            // La base qui rifiuta comunque per il limite del parser. La lettura
            // lineare conserva il divieto vero anche con molte opzioni ripetute.
            const lineare = controlloOltreTetto(c, cartella, protetti)
            if (lineare !== DOMANDA) return lineare
        } else if (chiedi && oltreLaSogliaDelControllo(c)) {
            // Tra la soglia e il limite la base legge ancora la riga. Una lettura
            // lineare fedele alle citazioni vede i comandi dentro gli apici inversi
            // e dopo un `&` semplice; commenti e heredoc restano dati.
            // Un apice mai chiuso è un errore di sintassi per la shell: la riga dove
            // si apre e il seguito non si eseguono, quindi non si leggono.
            const taglio = apicoApertoAllaFine(c)
            const visto = taglio >= 0 ? c.slice(0, taglio) : c
            let fedele = leggiOltreTetto(visto, cartella, protetti, -1, false, true)
            if (fedele === DOMANDA) {
                // Le stesse grafie piegate della lettura oltre il tetto: default, `$(echo rm)`, a capo protetti.
                const testo = testoDiretto(visto)
                if (testo !== visto) fedele = leggiOltreTetto(testo, cartella, protetti, -1, false, true)
            }
            if (fedele !== DOMANDA) return fedele
        }
        // Una quota del disco finita resta un rifiuto solo dove la base rifiuta per il limite.
        if (conto.aliasIncerto && oltreIlLimiteDelParser(c)) return divieto(DESCRIZIONE_PAYLOAD_ILLEGGIBILE)
        const letterale = controlloLetterale(c, { cartella, protetti })
        if (letterale) return letterale
        if (decodificaVersoInterprete(c)) return DOMANDA
        if (datiVersoInterprete(c)) return DOMANDA
        return chiedi || conto.incompleto ? DOMANDA : null
    } catch {
        // Un controllo che fallisce non è mai un via libera: la risposta è la domanda.
        return DOMANDA
    } finally {
        if (misure) Object.assign(misure, { realpath: conto.realpath, proiezioni: conto.proiezioni })
        conto = precedente
    }
}
/** Il rifiuto per il modello: che cosa è il pavimento, e che cosa NON è (owner 02/10/2026). */
export function rifiutoDelPavimento({ tipo, motivo }) {
    if (tipo === 'sudo') {
        return `REFUSED. ${motivo}: it was not run, and no permission level unlocks it. Do not pipe passwords to sudo -S — it is a `
            + 'brute-force vector. If a command really needs sudo, ask the person to run it in their own terminal.'
    }
    const base = `REFUSED. This command matches a hardline pattern (${motivo}): it was not run, and no permission level unlocks it. `
        + 'This floor stops direct cases only; it is not a sandbox, so do not try to rephrase the command to get around it.'
    return motivo === DESCRIZIONE_LIMITE_PARSER || motivo === DESCRIZIONE_PAYLOAD_ILLEGGIBILE
        ? `${base} The command could not be read to the end to check it.`
        : base
}
