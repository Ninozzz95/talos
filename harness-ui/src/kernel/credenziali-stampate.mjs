/*
 * 28/12/2026, 0.2.10: the commands that PRINT a credential saved on this computer. Reading its file (`cat ~/.config/gh/hosts.yml`) asked a person
 *   also in Full access (owner 16/10/2026, decision 161); `gh auth token` gave the same secret with no question.
 *
 * A closed list: the command and its subcommand, never a word found in the text. Where each one comes from:
 *   Hermes `agent/redact_headers.py:27-33` (gh, gcloud, op, pass, gopass, vault print token, security, secret-tool) and `hermes_cli/git_credentials.py:14-15`
 *   (git credential fill), Codex `codex-rs/model-provider/src/amazon_bedrock/auth.rs:386` (aws export-credentials), Claude Code `examples/gateway/aws/setup.sh:539`
 *   (aws ecr get-login-password); the manuals of the programs for `gh auth status --show-token`, `aws configure get`, `git credential-<helper> get`,
 *   `az account get-access-token` and `npm config get`.
 *
 * The answer has the shape of `motivoDaChiedere` (path-policy.mjs), which passes its own readers of the shell as `regole`: the two files never import each other.
 * ⛔ Not covered, and said: a command put together at run time (`$x = 'gh'; & $x auth token`), an alias, a script file that runs one of these, a program that
 *   asks the same saved credential through its own library, secrets kept by a remote service (`vault kv get`, `gcloud secrets versions access`).
 */
import { segmentiDiPrimoLivello } from './pavimento-comandi.mjs'

/** program → [subcommand, what one of the words must also look like] */
const COMANDI = Object.freeze({
    gh: [['auth token'], ['auth status', /^(?:--show-token|-[a-z]*t[a-z]*)$/u]],
    gcloud: [['auth print-access-token'], ['auth print-identity-token'], ['auth application-default print-access-token']],
    aws: [['configure export-credentials'], ['configure get', /(?:^|\.)aws_(?:secret_access_key|session_token)$/u], ['ecr get-login-password']],
    git: [['credential fill'], ['credential-* get']],
    az: [['account get-access-token']],
    npm: [['config get', /(?:^|:)_(?:authToken|auth|password)$/iu], ['get', /(?:^|:)_(?:authToken|auth|password)$/iu]],
    op: [['read'], ['item get']],
    pass: [['show']],
    gopass: [['show']],
    vault: [['print token']],
    security: [['find-generic-password', /^-[a-z]*[gw]$/u], ['find-internet-password', /^-[a-z]*[gw]$/u]],
    'secret-tool': [['lookup']],
})
/** What may stand before the program, in the same piece of the command. */
const PASSANO = new Set(['sudo', 'env', 'command', 'exec', 'builtin', 'time', 'timeout', 'nohup', 'nice', 'winpty', 'wsl', 'xargs', 'if', 'then', 'elif', 'else', 'while', 'until', 'do', 'try', 'finally', 'return', '!', '{'])
/** `NAME=value gh …` and `$name = gh …`: the readers of the shell split at `=`, so it is seen on the text. */
const ASSEGNA = /^[^"']*?(?:^|\s)\$?[A-Za-z_][\w:]*\s*=/u
/** Nested texts (substitutions, interpreters) read for one command; past it, outside Full access, the guard already says «too complex». */
const TESTI_MASSIMI = 64

/** Where the program is, or -1: only options with their value, assignments and the words above may come before it. */
function postoDelProgramma(parole, assegna, regole) {
    for (let i = 0; i < parole.length; i += 1) {
        const nome = regole.nomeDelComando(parole[i])
        if (Object.hasOwn(COMANDI, nome) || nome.startsWith('git-credential')) return i
        if (regole.stampaSoltanto(parole[i])) return -1
        /* the word after `-c` / `-Command` is a command, not the value of an option */
        const valore = i > 0 && parole[i - 1].startsWith('-') && !/^-c/iu.test(parole[i - 1])
        if (!assegna && !valore && !PASSANO.has(nome) && !/^(?:-|\d+[smhd]?$)/u.test(parole[i])) return -1
    }
    return -1
}

/** The subcommand, in order; between its words only options, each with at most two words of value (`-c name=value` is read as two). */
function haIlSottocomando(argomenti, sottocomando) {
    const attese = sottocomando.split(' ')
    let valori = 0
    for (const parola of argomenti) {
        if (parola === attese[0] || (attese[0] === 'credential-*' && parola.startsWith('credential-'))) {
            attese.shift()
            if (attese.length === 0) return true
            valori = 0
        } else if (parola.startsWith('-')) valori = 2
        else if ((valori -= 1) < 0) return false
    }
    return false
}

function comandoRiconosciuto(parole, assegna, regole) {
    const posto = postoDelProgramma(parole, assegna, regole)
    if (posto === -1) return null
    let nome = regole.nomeDelComando(parole[posto])
    const argomenti = parole.slice(posto + 1)
    if (nome.startsWith('git-')) { argomenti.unshift(nome.slice(4)); nome = 'git' }
    const trovato = COMANDI[nome].find(([sottocomando, forma]) => haIlSottocomando(argomenti, sottocomando) && (!forma || argomenti.some((a) => forma.test(a))))
    return trovato ? `${nome} ${trovato[0]}` : null
}

/** The signal for the card when `testo` runs a command that prints a saved credential, or `null`. It evaluates the text, it runs nothing. */
export function credenzialeStampata(testo, regole) {
    const testi = new Set([String(testo ?? '')])
    for (const uno of testi) { // a Set also visits what is added on the way
        const scritto = regole.senzaCorpiDiHeredoc(uno)
        for (const pezzo of segmentiDiPrimoLivello(scritto)) {
            const assegna = ASSEGNA.test(pezzo)
            /* `C:\bin\gh.exe`: for cmd and PowerShell `\` separates folders, for bash it is an escape: both readings */
            for (const barraDiWindows of pezzo.includes('\\') ? [false, true] : [false]) {
                const segmenti = new Map()
                for (const { segmento, testo: parola } of regole.paroleDellaShell(pezzo, { barraDiWindows })) {
                    if (!segmenti.has(segmento)) segmenti.set(segmento, [])
                    segmenti.get(segmento).push(parola)
                }
                for (const parole of segmenti.values()) {
                    const percorso = comandoRiconosciuto(parole, assegna, regole)
                    if (percorso) return { classe: 'segreto', percorso, perche: 'credenziale-stampata' }
                }
            }
        }
        if (testi.size < TESTI_MASSIMI) for (const dentro of [...regole.sostituzioniDiComando(scritto), ...regole.comandiDegliInterpreti(scritto)]) testi.add(dentro)
    }
    return null
}
