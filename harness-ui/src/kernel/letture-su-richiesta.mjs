/* D11-1426. Una riga semplice, senza interpretare una lingua di shell.
 * Il lettore della Sola lettura ha un altro contratto (anche sequenze e pipe).
 * Il broker della CLI riceve testo: si ricompone solo da parole verificate. */
import { execFile } from 'node:child_process'
import { lstat, mkdir, mkdtemp, open, opendir, readdir, readFile, readlink, realpath, rename, rmdir, symlink, unlink, writeFile } from 'node:fs/promises'
import { userInfo } from 'node:os'
import { constants as COSTANTI, realpathSync, statSync } from 'node:fs'
import { createHash, randomBytes } from 'node:crypto'
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from 'node:path'
import { promisify } from 'node:util'
import { risolviProgrammaSenzaCartella, VARIABILE_DIFESA_RICERCA } from '../difesa-ricerca-programmi.mjs'
import { percorsoPowershell, radiceDiSistema } from '../taskkill-di-sistema.mjs'
import { radiceScratch } from '../scratch.mjs'
import { eUnFileSegreto } from '../path-policy.mjs'
import { aggiunteConChiaviSpente, ARGOMENTI_DIFF_SICURI, CHIAVI_DEI_FILE_SPENTE } from './git-sicuro.mjs'

const windows = process.platform === 'win32'
const opzioni = elenco => new Set(elenco.split(' '))
const STORIA = '--stat --shortstat --numstat --name-only --name-status --oneline --no-color --no-patch --patch --summary --abbrev-commit --pretty=short --pretty=oneline -p -s'
const GIT = {
    status: opzioni('-s -b -sb -bs -uno -uall --short --branch --porcelain --porcelain=v1 --porcelain=v2 --long --untracked-files=no --untracked-files=normal --untracked-files=all'),
    diff: opzioni('--stat --shortstat --numstat --name-only --name-status --no-color --check --cached --staged --summary --raw --patch --no-renames --no-ext-diff --no-textconv --exit-code --quiet --ignore-space-change --ignore-all-space -p -w -b'),
    log: opzioni(STORIA + ' --all --graph --decorate --no-decorate --no-merges --first-parent --reverse'),
    show: opzioni(STORIA),
    branch: opzioni('--list --show-current --all --remotes --verbose --no-color -a -r -v -vv -av -avv'),
    tag: opzioni('--list -l'),
    'rev-parse': opzioni('--short --verify --abbrev-ref'),
    'cat-file': opzioni('-t -s -e'),
}
const GIT_SOLO_DEPOSITO = ['-C', '.git', '--bare', '-c', 'core.bare=true']
const NUMERO = /^[1-9]\d{0,4}$/u
const REVISIONE = /^(?:HEAD|[0-9a-f]{7,64})$/u
const RIEPILOGHI = {
    diff: opzioni('--stat --shortstat --numstat --name-only --name-status --summary --raw'),
    show: opzioni('--stat --name-only'),
}

function gitSemplice([sotto, ...args]) {
    if (!Object.hasOwn(GIT, sotto)) return null
    const percorsi = []
    const lettura = { nome: 'git', args: [sotto, ...args], percorsi }
    // Un nome dopo branch o tag può creare un riferimento. Solo opzioni di elenco.
    if (sotto === 'branch' || sotto === 'tag') return args.every(a => GIT[sotto].has(a)) ? lettura : null
    if (sotto === 'rev-parse' || sotto === 'cat-file') {
        const forma = (sotto === 'rev-parse' && args.length === 1) || (args.length === 2 && GIT[sotto].has(args[0]))
        return forma && REVISIONE.test(args.at(-1)) ? lettura : null
    }
    const revisioni = []
    let dopo = false, riepilogo = false, contenutoGit = false
    for (let i = 0; i < args.length; i++) {
        const a = args[i]
        if (!dopo && GIT[sotto].has(a)) {
            // --check stampa anche la riga incriminata. --stat non annulla -p.
            if (a === '-p' || a === '--patch' || a === '--check') contenutoGit = true
            if (RIEPILOGHI[sotto]?.has(a)) riepilogo = true
            continue
        }
        if (!dopo && a === '--') { dopo = true; continue }
        if (!dopo && sotto === 'log') {
            if (a === '-n' && NUMERO.test(args[i + 1])) { i++; continue }
            if (/^(?:-n?|--max-count=)[1-9]\d{0,4}$/u.test(a)) continue
        }
        if (!dopo && sotto !== 'status' && REVISIONE.test(a)) {
            revisioni.push(a)
            continue
        }
        if (!dopo && sotto !== 'status') return null
        percorsi.push(a)
    }
    if (!percorsi.length) {
        // Un separatore finale da solo non restringe l'albero. Nessuna sonda
        // può certificare un'intera copia di lavoro prima di lasciarla a Git.
        const indice = args.includes('--cached') || args.includes('--staged')
        switch (sotto) {
            case 'log': break
            case 'show':
                if (revisioni.length > 1) return null
                if (revisioni.length && revisioni[0] !== 'HEAD') lettura.commit = revisioni[0]
                break
            case 'diff':
                if (indice ? revisioni.length > 1 : revisioni.length !== 2) return { gitNonVerificabile: true }
                break
            default: return { gitNonVerificabile: true }
        }
    } else if (sotto === 'show' && revisioni.some(a => a !== 'HEAD')) contenutoGit = true
    // Resta il vincolo separato sui contenuti, anche per patch implicite.
    lettura.contenutoGit = contenutoGit || Boolean(RIEPILOGHI[sotto] && !riepilogo)
    return lettura
}

function fileSemplice(nome, args) {
    const percorsi = [], opzioni = []
    let esplicito = false
    for (let i = 0; i < args.length; i++) {
        const a = args[i]
        if ((nome === 'ls' && /^-[aAlh1dstSrFt]+$/u.test(a))
            || (windows && nome === 'dir' && /^\/(?:a|ad|a-d|b|w|l|n|4|o:n)$/iu.test(a))
            || (nome === 'cat' && /^-[nbsET]+$/u.test(a))
            || (nome === 'get-childitem' && /^-(?:force|file|directory|name|hidden)$/iu.test(a))
            || (nome === 'get-content' && /^-raw$/iu.test(a))) {
            opzioni.push(a)
        } else if (nome === 'get-content' && /^-(?:totalcount|first|tail)$/iu.test(a)) {
            if (!NUMERO.test(args[i + 1])) return null
            opzioni.push(a, args[++i])
        } else if (nome.startsWith('get-') && /^-(?:literalpath|path)$/iu.test(a)) {
            if (esplicito || i + 1 === args.length) return null
            esplicito = true
            percorsi.push(args[++i])
        } else {
            percorsi.push(a)
        }
    }
    if (nome.startsWith('get-') && percorsi.length > 1) return null
    if (['type', 'cat', 'get-content'].includes(nome) && !percorsi.length) return null
    return { nome, args: [...opzioni, ...percorsi], opzioni, percorsi }
}

function leggi(comando) {
    if (typeof comando !== 'string' || comando.length > 4096 || /[^a-zA-Z0-9_./\\ :="'\t-]/u.test(comando)) return null
    // Virgolette solo attorno alla parola intera. Niente escape, espansioni o concatenazioni.
    const parole = comando.trim().match(/"[^"]*"|'[^']*'|[^ \t"']+/gu)
    if (!parole || parole.length > 64 || parole.join(' ') !== comando.trim().replace(/[ \t]+/gu, ' ')) return null
    const nome = parole.shift().toLowerCase()
    const args = parole.map(p => /^['"]/u.test(p) ? p.slice(1, -1) : p)
    if (args.some(p => /['"\t]/u.test(p))) return null
    switch (nome) {
        case 'git': return gitSemplice(args)
        case 'dir': case 'ls': case 'cat': case 'type': case 'get-content': case 'get-childitem':
            return fileSemplice(nome, args)
        case 'pwd': return args.length === 0 ? { nome, args, percorsi: [] } : null
        case 'where': case 'which': {
            if (args.length !== 1 || !/^[a-zA-Z0-9_][a-zA-Z0-9_.-]*$/u.test(args[0])) return null
            if (!windows) return { nome, args, percorsi: [] }
            // where.exe cerca anche qui. PATHEXT amplia solo i nomi da verificare,
            // mai le estensioni dei programmi che TALOS può lanciare.
            const suffissi = (process.env.PATHEXT || '.COM;.EXE;.BAT;.CMD').split(';').filter(Boolean)
            if (suffissi.some(s => !/^\.[a-z0-9]+$/iu.test(s))) return null
            return { nome, args, percorsi: [args[0], ...suffissi.map(s => args[0] + s)] }
        }
        default: return null
    }
}

const DISPOSITIVO = /^(?:con|prn|aux|nul|com\d|lpt\d)(?:\.|$)/iu
const RETE = /^[\\/]{2}/u
const fuori = r => r === '..' || r.startsWith('..' + sep) || isAbsolute(r)

function percorsoAmmesso(cartella, percorso) {
    if (!percorso || /^[- ]/u.test(percorso) || RETE.test(percorso) || (!windows && percorso.includes('\\'))) return false
    const locale = windows ? percorso.replace(/^[a-z]:[\\/]/iu, '') : percorso
    if (/[:=]/u.test(locale) || (windows && /^[\\/]/u.test(locale))) return false
    const parti = locale.split(/[\\/]/u)
    if (parti.some(p => p !== '.' && (/[. ]$/u.test(p) || DISPOSITIVO.test(p)))) return false
    return !fuori(relative(cartella, resolve(cartella, percorso)))
}

// Gli pseudo-link di Cygwin e Interix possono essere file ordinari per Node.
// Non aprire un hard link neppure per leggere la firma. Dieci byte bastano.
async function intestazioneSicura(file, stato) {
    if (!stato.isFile() || stato.nlink !== 1) return false
    if (!windows || stato.size < 7) return true
    const fd = await open(file, 'r')
    try {
        const { buffer, bytesRead } = await fd.read(Buffer.alloc(10), 0, 10, 0)
        const testa = buffer.toString('latin1', 0, bytesRead)
        return bytesRead === Math.min(10, stato.size) && !testa.startsWith('!<symlink>') && !testa.startsWith('IntxLNK')
    } finally { await fd.close() }
}

async function interno(cartella, percorso, posizione) {
    const assoluto = resolve(cartella, percorso)
    const r = relative(cartella, assoluto)
    // lstat dall'alto, senza seguire neanche una giunzione che torna dentro il progetto.
    let qui = cartella
    for (const parte of r ? r.split(sep) : []) {
        qui = join(qui, parte)
        let voce
        try { voce = await lstat(qui) }
        catch (e) {
            if (e.code !== 'ENOENT') return false
            break // es. un file cancellato nel diff, il confine verifica il prefisso esistente
        }
        if (!voce.isDirectory() && (qui !== assoluto || !await intestazioneSicura(qui, voce))) return false
    }
    const misura = await posizione(percorso)
    return misura?.dentro === true && misura.verificato === true && misura.vero === assoluto
}

// Anche con NoDefaultCurrentDirectoryInExePath, PATH può contenere "." o la cartella
// per esteso. Mai .bat/.cmd, mai un binario del progetto, nemmeno attraverso un link.
function programma(nome, cartella) {
    return risolviProgrammaSenzaCartella(nome, {
        env: { PATH: process.env.PATH, PATHEXT: '.exe' },
        eFile(file) {
            if (RETE.test(file) || (windows && !/^[a-z]:[\\/]/iu.test(file))) return false
            try {
                const vero = realpathSync.native(file)
                return fuori(relative(cartella, file)) && fuori(relative(cartella, vero)) && statSync(vero).isFile()
            } catch { return false }
        },
    })
}

// Niente discesa ricorsiva automatica: prima si esamina la voce, poi si apre
// la cartella. Una scansione incompleta, anche per il limite, richiede la carta.
const MASSIMO_VOCI = 16_384
async function senzaRinvii(gitDir) {
    const cartelle = [gitDir]
    let viste = 0
    while (cartelle.length) {
        const dir = cartelle.pop()
        for await (const voce of await opendir(dir)) {
            if (++viste > MASSIMO_VOCI || /^(?:commondir|gitdir|alternates|http-alternates|\.git)$/iu.test(voce.name)) return false
            const file = join(dir, voce.name)
            const stato = await lstat(file)
            if (stato.isDirectory()) cartelle.push(file)
            else if (!await intestazioneSicura(file, stato)) return false
            else if (/^config(?:\.worktree)?$/iu.test(voce.name)) {
                // Prima di git config, che seguirebbe anche le inclusioni condizionali.
                if (stato.size > 256 * 1024 || /\[\s*include/iu.test(await readFile(file, 'latin1'))) return false
            }
        }
    }
    return true
}

async function depositoLocale(radice, posizione) {
    // Anche la sonda delle impostazioni aprirebbe il deposito nominato da un file .git.
    if (['GIT_DIR', 'GIT_COMMON_DIR', 'GIT_WORK_TREE', 'GIT_INDEX_FILE', 'GIT_OBJECT_DIRECTORY',
        'GIT_ALTERNATE_OBJECT_DIRECTORIES'].some(k => process.env[k] !== undefined)) return false
    if (!await interno(radice, '.git', posizione)) return false
    const gitDir = join(radice, '.git')
    let stato
    try { stato = await lstat(gitDir) }
    catch (e) {
        if (e.code !== 'ENOENT') return false
        // Senza .git, Git può ancora riconoscere un deposito nudo nella radice.
        try { await lstat(join(radice, 'HEAD')); return false }
        catch (errore) { return errore.code === 'ENOENT' ? 'assente' : false }
    }
    return stato.isDirectory() && await senzaRinvii(gitDir)
}

// dir e ls -l possono stampare il bersaglio di un collegamento accanto al nome.
function elenca({ nome, opzioni }) {
    return nome === 'dir' || nome === 'get-childitem' || (nome === 'ls' && (windows || opzioni.some(a => a.includes('l'))))
}

async function elencoLocale(radice, lettura) {
    const { nome, percorsi } = lettura
    const ricorsivo = windows && nome === 'git'
    if (!ricorsivo && !elenca(lettura)) return true
    let viste = 0
    const cartelle = (percorsi.length || ricorsivo ? percorsi : ['.']).map(p => resolve(radice, p))
    while (cartelle.length) {
        const dir = cartelle.pop()
        let directory
        try { directory = await lstat(dir) }
        catch (e) {
            if (ricorsivo && e.code === 'ENOENT') continue
            throw e
        }
        if (!directory.isDirectory()) continue
        for await (const voce of await opendir(dir)) {
            if (++viste > MASSIMO_VOCI || voce.isSymbolicLink()) return false
            if (!windows) continue
            const file = join(dir, voce.name)
            const stato = await lstat(file)
            if (!stato.isDirectory()) {
                if (!await intestazioneSicura(file, stato)) return false
            } else if (ricorsivo) cartelle.push(file)
        }
    }
    return true
}

// lstat non espone tutti i bit Win32. Una sola sonda per verifica, dall'alto,
// prima di realpath e prima di aprire file. I percorsi sono dati, mai codice.
// Nei nomi Windows "|" è vietato. Un errore o una risposta parziale chiude il passaggio.
const eseguiFile = promisify(execFile)
const SONDA_ATTRIBUTI = String.raw`
$ErrorActionPreference = 'Stop'
$vietati = [IO.FileAttributes]::System -bor [IO.FileAttributes]::ReparsePoint
foreach ($p in $env:TALOS_ANTENATI.Split('|')) {
    if ([IO.File]::GetAttributes($p) -band $vietati) { exit 1 }
}
$viste = 0
$cartelle = [Collections.Generic.Stack[string]]::new()
foreach ($rel in $env:TALOS_PERCORSI.Split('|')) {
    $qui = $env:TALOS_RADICE
    $dir = $true
    foreach ($parte in $rel.Split('\')) {
        if (!$parte) { continue }
        if (!$dir) { exit 1 }
        $qui = [IO.Path]::Combine($qui, $parte)
        try { $a = [IO.File]::GetAttributes($qui) }
        catch [IO.FileNotFoundException], [IO.DirectoryNotFoundException] { $dir = $false; break }
        if ($a -band $vietati) { exit 1 }
        $dir = $a -band [IO.FileAttributes]::Directory
    }
    if ($dir -and $env:TALOS_DISCESA -ne 'no') { $cartelle.Push($qui) }
}
while ($cartelle.Count) {
    foreach ($p in [IO.Directory]::EnumerateFileSystemEntries($cartelle.Pop())) {
        if (++$viste -gt ${MASSIMO_VOCI}) { exit 1 }
        $a = [IO.File]::GetAttributes($p)
        if ($a -band $vietati) { exit 1 }
        if ($env:TALOS_DISCESA -eq 'git' -and ($a -band [IO.FileAttributes]::Directory)) { $cartelle.Push($p) }
    }
}
[Console]::Write('ok')
`

function powershellDiSistema(radice) {
    const sistema = percorsoPowershell()
    // Solo le due sedi di sistema, indipendenti dal PATH e dalla cartella del modello.
    const ps7 = join(sistema.slice(0, 3), 'Program Files', 'PowerShell', '7', 'pwsh.exe')
    const ps = statSync(ps7, { throwIfNoEntry: false })?.isFile() ? ps7 : sistema
    return fuori(relative(radice, ps)) && fuori(relative(radice, realpathSync.native(ps))) ? ps : null
}

async function attributiSicuri(radice, antenati, lettura) {
    if (!antenati.length || radice.includes('|')) return false
    const percorsi = lettura.percorsi.map(p => relative(radice, resolve(radice, p)) || '.')
    if (lettura.nome === 'git') percorsi.push('.git')
    const ps = powershellDiSistema(radice)
    if (!ps) return false
    const elenco = percorsi.join('|') || '.'
    const { stdout, stderr } = await eseguiFile(ps, ['-NoProfile', '-NonInteractive', '-Command', SONDA_ATTRIBUTI], {
        cwd: dirname(ps), windowsHide: true, timeout: 10_000, maxBuffer: 4096,
        env: {
            SystemRoot: process.env.SystemRoot, TEMP: process.env.TEMP, TMP: process.env.TMP,
            POWERSHELL_TELEMETRY_OPTOUT: '1', POWERSHELL_UPDATECHECK: 'Off',
            TALOS_ANTENATI: antenati.join('|'), TALOS_RADICE: radice, TALOS_PERCORSI: elenco,
            TALOS_DISCESA: lettura.nome === 'git' ? 'git' : elenca(lettura) ? 'elenco' : 'no',
        },
    })
    return stdout === 'ok' && !stderr
}

// Giro 7 (B1): con un percorso Git legge anche i .gitattributes delle cartelle SOPRA quello chiesto, e ne stampa
// le righe sbagliate. Difesa (b): dalla radice alla cartella chiesta ognuno è assente o un file vero (nlink 1, niente link).
async function attributiInnocui(file) {
    let stato
    try { stato = await lstat(file) }
    catch (e) { return e.code === 'ENOENT' }
    return !stato.isSymbolicLink() && await intestazioneSicura(file, stato)
}
async function attributiSulPercorso(radice, percorsi) {
    const viste = new Set()
    for (const p of percorsi) {
        const parti = relative(radice, resolve(radice, p)).split(sep).filter(Boolean)
        let qui = radice
        for (let i = 0; ; i++) {
            if (!viste.has(qui)) {
                viste.add(qui)
                if (!await attributiInnocui(join(qui, '.gitattributes'))) return false
            }
            if (i >= parti.length) break
            qui = join(qui, parti[i])
            let voce
            try { voce = await lstat(qui) }
            catch (e) {
                if (e.code === 'ENOENT') break
                return false
            }
            if (!voce.isDirectory()) break
        }
    }
    return true
}

// Difesa (a): al lancio con percorso gli attributi vengono dalla storia (--attr-source), mai dall'albero di lavoro.
// attr.tree=HEAD in un deposito senza commit torna all'albero di lavoro (misurato su 2.55.0.windows.3), --attr-source
// con un albero che non c'è è un errore fatale: senza commit si usa l'albero vuoto. Ogni errore di stima resta sicuro.
export const ALBERI_VUOTI = Object.freeze({ sha1: '4b825dc642cb6eb9a060e54bf8d69288fbee4904', sha256: '6ef19b41225c5369f1c104d45d8d85efa9b057b53b14b4b9b939dd74decc5321' })
const SORGENTE_ATTRIBUTI = /^(?:HEAD|[0-9a-f]{40}|[0-9a-f]{64})$/u
export async function alberoDegliAttributi(radice) {
    const gitDir = join(radice, '.git')
    const leggiPiccolo = async nome => { try { return (await readFile(join(gitDir, nome), 'latin1')).slice(0, 256 * 1024) } catch { return '' } }
    const vuoto = /^\s*objectformat\s*=\s*sha256\s*$/imu.test(await leggiPiccolo('config')) ? ALBERI_VUOTI.sha256 : ALBERI_VUOTI.sha1
    const testa = (await leggiPiccolo('HEAD')).trim()
    if (/^[0-9a-f]{40,64}$/u.test(testa)) return 'HEAD'
    const ref = /^ref: (refs\/\S+)$/u.exec(testa)?.[1]
    if (!ref || ref.split('/').includes('..')) return 'HEAD' // fatale se non nasce: mai l'albero di lavoro
    try { await lstat(join(gitDir, 'reftable')); return 'HEAD' } catch { /* file sciolti */ }
    try { if ((await lstat(join(gitDir, ref))).isFile()) return 'HEAD' } catch { /* forse impaccato */ }
    return (await leggiPiccolo('packed-refs')).split('\n').some(r => r.trimEnd().endsWith(' ' + ref)) ? 'HEAD' : vuoto
}

// Giro 8 (F3, F4): fra la sonda e Git un altro processo può scambiare .git/info/attributes, .git/shallow o un ref con un
// hardlink a un file fuori, e Git ne stampa le righe sbagliate (--attr-source non copre info/attributes). Al lancio la parte
// comune della .git viene da un'ombra: GIT_DIR e GIT_COMMON_DIR puntano a una cartella nuova con le copie fotografate (lstat, apertura,
// fstat: stesso file, nlink 1, contenuto nella forma attesa), gli oggetti e l'indice restano quelli veri
// (GIT_OBJECT_DIRECTORY, GIT_INDEX_FILE). Solo GIT_COMMON_DIR non basta: i ref (packed-refs, refs/) Git li legge dalla
// GIT_DIR anche con GIT_COMMON_DIR nell'ambiente (misurato su 2.55.0.windows.3).
// Git non apre più i file comuni veri; un file che cambia durante la foto fa fallire la lettura, mai una fuga.
const FORME = {
    ref: /^(?:[0-9a-f]{40}|[0-9a-f]{64}|ref: refs\/[^\s\\]+)\n?$/u,
    impaccati: /^(?:# pack-refs with:[^\n]*\n)?(?:(?:[0-9a-f]{40}|[0-9a-f]{64}) refs\/[^\s\\]+\n|\^(?:[0-9a-f]{40}|[0-9a-f]{64})\n)*$/u,
    hash: /^(?:(?:[0-9a-f]{40}|[0-9a-f]{64})\n)*$/u,
    innesti: /^(?:(?:[0-9a-f]{40}|[0-9a-f]{64})(?: (?:[0-9a-f]{40}|[0-9a-f]{64}))*\n)*$/u,
}
async function fotografia(file, massimo, forma) {
    let prima
    try { prima = await lstat(file, { bigint: true }) }
    catch (e) { if (e.code === 'ENOENT') return null; throw e }
    if (!prima.isFile() || prima.nlink !== 1n || prima.size > BigInt(massimo)) throw Error('not a plain file')
    const h = await open(file, 'r')
    try {
        const s = await h.stat({ bigint: true })
        if (!s.isFile() || s.nlink !== 1n || s.ino !== prima.ino || s.dev !== prima.dev || s.size > BigInt(massimo)) throw Error('file changed')
        const dati = await h.readFile()
        if (dati.length > massimo || (forma && !forma.test(dati.toString('latin1')))) throw Error('unexpected content')
        return dati
    } finally { await h.close() }
}
async function copiaDeiRef(da, rel, conta, ombra) {
    const stato = await lstat(da)
    if (!stato.isDirectory() || stato.isSymbolicLink()) throw Error('refs')
    await ombra.cartella(rel)
    for await (const voce of await opendir(da)) {
        if (++conta.voci > MASSIMO_VOCI || !/^[^\\/:*?"<>|]+$/u.test(voce.name)) throw Error('refs')
        const sorgente = join(da, voce.name), meta = join(rel, voce.name)
        const tipo = await lstat(sorgente)
        if (tipo.isDirectory() && !tipo.isSymbolicLink()) await copiaDeiRef(sorgente, meta, conta, ombra)
        else await ombra.scrivi(meta, await fotografia(sorgente, 4096, FORME.ref) ?? '')
    }
}
// Giro 9 (H6): in %TEMP% l'ombra si trovava leggendo la cartella (anche dalle sandbox con Modify su %TEMP%) e un hardlink ci
// entrava dopo la copia. Ora nasce in una cartella di TALOS (accanto ai temporanei, mai in %TEMP%) con un solo ACE, l'utente
// corrente, senza eredità: lo stampo di icacls della cura Kali (`proteggiSoloUtente`). La cartella si controlla una volta per
// processo (ACL, proprietario) e poi a ogni ombra per identità (dev, ino): una cartella scambiata non vale più.
// Giro 9 (H4): Git legge le alternates di GIT_OBJECT_DIRECTORY. La cartella degli oggetti ora è nell'ombra: info/ vuota e nostra,
// giunzioni verso le cartelle 00..ff e pack vere (gli oggetti restano quelli veri, il file delle alternates vero non si apre più).
const PREFISSO_OMBRA = 'talos-ombra-'
const UN_ORA = 3_600_000
let cartellaOmbre = null
const ombreVive = new Map()
const icacls = args => new Promise((fatto, errore) => execFile(join(radiceDiSistema(process.env.SystemRoot), 'System32', 'icacls.exe'), args,
    { windowsHide: true, timeout: 10_000, encoding: 'latin1', env: { SystemRoot: radiceDiSistema(process.env.SystemRoot) } },
    (e, uscita) => e ? errore(e) : fatto(String(uscita))))
// Giro 12 (R1): proprietario e ACE per SID (icacls dà nomi, non SID). Righe U (utente corrente), O (proprietario),
// P (eredità tolta), A per ogni regola. Si accetta solo: un ACE, Allow, dell'utente corrente; eredità tolta; proprietario
// l'utente, Administrators o SYSTEM. Giro 13 (N1): altrimenti si rifiuta, mai si corregge.
const powershell5 = () => join(radiceDiSistema(process.env.SystemRoot), 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe')
// Giro 15 (R14-1): una sola PowerShell per tutte le cartelle di un giro di pulizia (i percorsi separati da '|', vietato nei nomi
// di Windows); ogni cartella ha il suo blocco '#', un errore su una lascia il suo blocco senza proprietario (rifiutata).
const statoAclDi = percorsi => new Promise(fatto => execFile(powershell5(),
    ['-NoProfile', '-NonInteractive', '-Command', "$s=[System.Security.Principal.SecurityIdentifier]; $u='U '+[System.Security.Principal.WindowsIdentity]::GetCurrent().User.Value; foreach ($p in $env:TALOS_OMBRE_P.Split('|')) { '#'; $u; try { $a=[System.IO.Directory]::GetAccessControl($p); 'O '+$a.GetOwner($s).Value; 'P '+$a.AreAccessRulesProtected; foreach ($r in $a.GetAccessRules($true, $true, $s)) { 'A '+$r.IdentityReference.Value+' '+$r.AccessControlType } } catch { } }"],
    { windowsHide: true, timeout: 20_000, env: { ...process.env, TALOS_OMBRE_P: percorsi.join('|') } }, (e, uscita) => {
        const blocchi = e ? [] : String(uscita).trim().split(/^#\r?$/mu).slice(1).map(b => b.trim().split(/\r?\n/u).map(r => r.trim().split(' ')))
        fatto(percorsi.map((_, i) => {
            const righe = blocchi.length === percorsi.length ? blocchi[i] : []
            const primo = k => righe.find(r => r[0] === k)?.[1] ?? null
            return { utente: primo('U'), proprietario: primo('O'), protetta: primo('P') === 'True', ace: righe.filter(r => r[0] === 'A').map(r => ({ sid: r[1], tipo: r[2] })) }
        }))
    }))
const statoAcl = percorso => statoAclDi([percorso]).then(r => r[0])
// Giro 13 (N1): la cartella nasce con il descrittore giusto (proprietario l'utente, un solo ACE dell'utente, eredità tolta)
// in una sola chiamata di sistema: nessun momento con le ACL ereditate in cui un altro account possa aprirla con WRITE_DAC.
const creaDelSoloUtente = percorso => new Promise((fatto, errore) => execFile(powershell5(),
    ['-NoProfile', '-NonInteractive', '-Command', "$ErrorActionPreference='Stop'; $u=[System.Security.Principal.WindowsIdentity]::GetCurrent().User; if (Test-Path -LiteralPath $env:TALOS_OMBRE_P) { throw 'exists' }; $d=New-Object System.Security.AccessControl.DirectorySecurity; $d.SetOwner($u); $d.SetAccessRuleProtection($true, $false); $d.AddAccessRule((New-Object System.Security.AccessControl.FileSystemAccessRule($u, 'FullControl', 'ContainerInherit,ObjectInherit', 'None', 'Allow'))); [void][System.IO.Directory]::CreateDirectory($env:TALOS_OMBRE_P, $d)"],
    { windowsHide: true, timeout: 20_000, env: { ...process.env, TALOS_OMBRE_P: percorso } }, e => e ? errore(Error('shadow folder')) : fatto()))
const proprietarioBuono = s => !!s.utente && (s.proprietario === s.utente || s.proprietario === 'S-1-5-32-544' || s.proprietario === 'S-1-5-18')
const delSoloUtente = s => proprietarioBuono(s) && s.protetta && s.ace.length === 1 && s.ace[0].sid === s.utente && s.ace[0].tipo === 'Allow'
// Fuori da Windows: 0700 dalla creazione (mkdir col modo), dell'utente.
const posixDelSoloUtente = s => (s.mode & 0o077) === 0 && (typeof process.getuid !== 'function' || s.uid === process.getuid())
// Giro 13 (N1): l'ACL letta all'accettazione si ricontrolla prima di ogni uso (icacls, veloce: stesso testo o niente).
const aclAttuale = c => process.platform === 'win32' ? icacls([c.percorso]).catch(() => null) : lstat(c.percorso).then(s => posixDelSoloUtente(s) ? 'ok' : null, () => null)
async function cartellaIntatta(c) {
    if (!c || !await identitaIntatta(c).catch(() => false)) return false
    const acl = await aclAttuale(c)
    return acl !== null && acl === c.acl
}
async function identitaIntatta(c) {
    const s = await lstat(c.percorso, { bigint: true })
    return s.isDirectory() && !s.isSymbolicLink() && s.ino === c.ino && s.dev === c.dev
}
const PREFISSO_CARTELLA = 'ombre-git-'
const basiNostre = new Set()
export async function cartellaDelleOmbre() {
    if (cartellaOmbre && await cartellaIntatta(cartellaOmbre)) return cartellaOmbre.percorso
    cartellaOmbre = null
    // Giro 13 (N1): mai adottare una cartella che esiste già (un altro account poteva crearla e tenerla aperta con WRITE_DAC):
    // una nuova a ogni processo (e dopo ogni cambio), nome casuale col pid, che non deve esistere.
    const genitore = dirname(radiceScratch())
    await mkdir(genitore, { recursive: true })
    const voluta = join(genitore, PREFISSO_CARTELLA + process.pid + '-' + randomBytes(8).toString('hex'))
    if (process.platform === 'win32') await creaDelSoloUtente(voluta)
    else await mkdir(voluta, { mode: 0o700 })
    const prima = await lstat(voluta, { bigint: true })
    if (!prima.isDirectory() || prima.isSymbolicLink()) throw Error('shadow folder')
    const percorso = await realpath(voluta)
    // Giro 12 (R2): su Windows la cartella resta aperta senza condivisione (UV_FS_O_EXLOCK, 0x10000000) per tutto il controllo:
    // nessun altro la apre con DELETE, quindi nessuno la rinomina o la scambia (A-B-A) mentre si leggono le ACL per percorso.
    const maniglia = process.platform === 'win32' ? await open(percorso, COSTANTI.O_RDONLY | 0x10000000) : null
    let dopo, acl
    try {
        const tenuta = maniglia ? await maniglia.stat({ bigint: true }) : prima
        if (process.platform === 'win32' ? !delSoloUtente(await statoAcl(percorso)) : !posixDelSoloUtente(await lstat(percorso))) throw Error('shadow folder ACL')
        acl = await aclAttuale({ percorso })
        if (acl === null) throw Error('shadow folder ACL')
        dopo = await lstat(percorso, { bigint: true })
        if (dopo.ino !== prima.ino || dopo.dev !== prima.dev || dopo.ino !== tenuta.ino || dopo.dev !== tenuta.dev || dopo.isSymbolicLink()) throw Error('shadow folder changed')
    } finally { await maniglia?.close() }
    cartellaOmbre = { percorso, ino: dopo.ino, dev: dopo.dev, acl }
    basiNostre.add(percorso)
    // All'avvio (prima ombra del processo) via le ombre orfane di più di 1 h e le cartelle dei processi finiti, solo qui.
    // Giro 15 (R14-1): senza attenderla, il primo comando non aspetta mai la pulizia.
    pulisciOmbreOrfane(percorso)
    return percorso
}
const processoVivo = pid => { try { process.kill(pid, 0); return true } catch (e) { return e.code === 'EPERM' } }
// Giro 15 (R14-1): le pulizie vanno in fila (mai due sugli stessi nomi) e ciascuna ha un tetto: 16 cartelle, poi 3 s per
// toglierle dopo il controllo delle ACL; il resto torna fuori come scartata e si riprende al prossimo avvio.
const TETTO_PULIZIA = 16, TEMPO_PULIZIA = 3_000
let pulizie = Promise.resolve()
export function pulisciOmbreOrfane(base) {
    pulizie = pulizie.then(() => pulisciUnGiro(base)).catch(() => {})
    return pulizie
}
async function pulisciUnGiro(data) {
    const base = data ?? await cartellaDelleOmbre()
    for (const nome of await readdir(base)) {
        if (!nome.startsWith(PREFISSO_OMBRA) || ombreVive.has(join(base, nome))) continue
        const s = await lstat(join(base, nome)).catch(() => null)
        if (s && Date.now() - s.mtimeMs > UN_ORA) await rimuoviSenzaSeguire(join(base, nome), base).catch(() => {})
    }
    // Giro 13: le cartelle delle ombre dei processi finiti (il pid nel nome), mai seguendo giunzioni.
    // Giro 14 (R13-1): mai camminare nel genitore condiviso (lì un altro account scambia il nome con una giunzione fra un
    // controllo e l'altro). Prima un rename DENTRO la propria cartella (del solo utente: lì nessuno sostituisce il nome; un
    // rename sposta la giunzione, non ciò a cui punta), poi si cammina solo se è una cartella vera nata del solo utente.
    // Giro 15 (R14-4): anche le scartate di un giro passato si riprendono con le stesse regole (prima le cartelle dei processi
    // finiti, poi le scartate), solo quelle già presenti all'inizio del giro: una scartata di questo giro non si ripassa.
    const genitore = dirname(base), nomi = await readdir(genitore)
    const morte = nomi.filter(nome => { const pid = Number(/^ombre-git-(\d+)-[0-9a-f]{16}$/u.exec(nome)?.[1]); return pid && pid !== process.pid && !processoVivo(pid) })
    const spostate = []
    for (const nome of [...morte, ...nomi.filter(n => /^ombre-scartata-[0-9a-f]{16}$/u.test(n))].slice(0, TETTO_PULIZIA)) {
        const dentro = join(base, PREFISSO_MORTA + nome)
        try { await rename(join(genitore, nome), dentro) } catch { continue }
        const s = await lstat(dentro, { bigint: true }).catch(() => null)
        if (s?.isSymbolicLink()) await unlink(dentro).catch(() => rmdir(dentro)).catch(() => {})
        else spostate.push({ dentro, s })
    }
    const buone = await morteDelSoloUtente(spostate).catch(() => [])
    const inizio = Date.now()
    for (const [i, { dentro }] of spostate.entries()) {
        if (buone[i] === true && Date.now() - inizio < TEMPO_PULIZIA) {
            for (const figlio of await readdir(dentro).catch(() => [])) {
                if (!figlio.startsWith(PREFISSO_MORTA)) await rimuoviSenzaSeguire(join(dentro, figlio), dentro).catch(() => {})
            }
            await rmdir(dentro).catch(() => {})
        }
        // Quello che non è nostro (o non si è tolto) torna fuori come scartata: un altro giro, mai seguendo giunzioni.
        await rename(dentro, join(genitore, 'ombre-scartata-' + randomBytes(8).toString('hex'))).catch(() => {})
    }
}
const PREFISSO_MORTA = 'morta-'
// La cartella spostata è vera (non un punto di rimando, nemmeno messo dopo: su Windows resta aperta senza condivisione,
// così nessuno ci mette un punto di rimando mentre si leggono le ACL) e nata del solo utente come le nostre.
// Giro 15 (R14-1): tutte le cartelle del giro restano aperte senza condivisione mentre una sola PowerShell legge le ACL.
async function morteDelSoloUtente(spostate) {
    const maniglie = []
    try {
        const vere = await Promise.all(spostate.map(async ({ dentro, s: prima }) => {
            if (!prima?.isDirectory()) return false
            const maniglia = process.platform === 'win32' ? await open(dentro, COSTANTI.O_RDONLY | 0x10000000).catch(() => null) : null
            if (maniglia) maniglie.push(maniglia); else if (process.platform === 'win32') return false
            const tenuta = maniglia ? await maniglia.stat({ bigint: true }) : prima
            const dopo = await lstat(dentro, { bigint: true })
            if (dopo.isSymbolicLink() || !dopo.isDirectory() || dopo.ino !== prima.ino || dopo.dev !== prima.dev || tenuta.ino !== prima.ino || tenuta.dev !== prima.dev) return false
            return process.platform === 'win32' ? true : posixDelSoloUtente(dopo)
        }).map(p => p.catch(() => false)))
        if (process.platform !== 'win32' || !vere.includes(true)) return vere
        const acl = await statoAclDi(spostate.map(c => c.dentro))
        return vere.map((v, i) => v === true && delSoloUtente(acl[i]))
    } finally { await Promise.all(maniglie.map(m => m.close().catch(() => {}))) }
}
// Mai dentro una giunzione o un link: si toglie il collegamento, non ciò a cui punta.
async function rimuoviSenzaSeguire(percorso, base) {
    let s
    try { s = await lstat(percorso) } catch (e) { if (e.code === 'ENOENT') return; throw e }
    if (s.isSymbolicLink()) { await unlink(percorso).catch(() => rmdir(percorso)); return }
    // Giro 15 (R14-3): anche un file si toglie solo se il suo percorso vero resta dentro (un genitore diventato giunzione).
    // Giro 16 (r15): fra due volumi relative() dà un percorso assoluto, che non inizia con '..': anche quello è fuori.
    const r = relative(base, await realpath(percorso))
    if (r.startsWith('..') || isAbsolute(r)) throw Error('outside the shadow folder')
    if (!s.isDirectory()) { await unlink(percorso); return }
    for (const nome of await readdir(percorso)) await rimuoviSenzaSeguire(join(percorso, nome), base)
    await rmdir(percorso)
}
const impronta = dati => createHash('sha256').update(dati).digest('hex')
const senzaPrefisso = p => resolve(String(p).replace(/^\\\\\?\\/u, '')).toLowerCase()
export async function ombraDelDeposito(radice) {
    const gitDir = join(radice, '.git')
    // Senza .git non c'è niente da fotografare: stringa vuota, nessuna ombra (Git non trova un deposito o legge quello nudo
    // della radice, già passato dalla sonda).
    try { await lstat(gitDir) } catch (e) { if (e.code === 'ENOENT') return ''; throw e }
    const base = await cartellaDelleOmbre()
    const ombra = await mkdtemp(join(base, PREFISSO_OMBRA))
    const fatte = new Map([['', { cartella: true }]])
    ombreVive.set(ombra, fatte)
    try {
        // Giro 13 (N1): identità e ACL della cartella ricontrollate a ogni ombra, dopo averla creata.
        if (dirname(ombra) !== cartellaOmbre?.percorso || !await cartellaIntatta(cartellaOmbre)) throw Error('shadow folder changed')
        const scrivi = async (rel, dati) => {
            await writeFile(join(ombra, rel), dati, { flag: 'wx' })
            fatte.set(rel, { ino: (await lstat(join(ombra, rel), { bigint: true })).ino, impronta: impronta(dati) })
        }
        const cartella = async rel => { await mkdir(join(ombra, rel)); fatte.set(rel, { cartella: true }) }
        const c = async (nome, massimo, forma, controllo) => {
            const dati = await fotografia(join(gitDir, nome), massimo, forma)
            if (dati === null) return
            if (controllo && !controllo(dati.toString('latin1'))) throw Error(nome)
            await scrivi(nome, dati)
        }
        // Un deposito reftable non ha la forma copiata qui: la carta, come nella sonda.
        try { await lstat(join(gitDir, 'reftable')); throw Error('reftable') } catch (e) { if (e.code !== 'ENOENT') throw e }
        // Le alternates vere: la sonda le rifiuta già; qui di nuovo, e l'ombra non ne ha.
        if (await fotografia(join(gitDir, 'objects', 'info', 'alternates'), 64 * 1024) !== null) throw Error('alternates')
        await c('HEAD', 4096, FORME.ref)
        await c('config', 256 * 1024, null, t => !/\[\s*include/iu.test(t))
        await c('packed-refs', 64 * 1024 * 1024, FORME.impaccati)
        await c('shallow', 16 * 1024 * 1024, FORME.hash)
        await cartella('info')
        await c(join('info', 'exclude'), 1024 * 1024)
        await c(join('info', 'attributes'), 1024 * 1024)
        await c(join('info', 'grafts'), 16 * 1024 * 1024, FORME.innesti)
        try { await copiaDeiRef(join(gitDir, 'refs'), 'refs', { voci: 0 }, { scrivi, cartella, ombra }) }
        catch (e) { if (e.code !== 'ENOENT') throw e; await cartella('refs') }
        await cartella('objects')
        await cartella(join('objects', 'info'))
        const oggetti = join(gitDir, 'objects')
        let voci = 0
        try {
            for await (const voce of await opendir(oggetti)) {
                if (!/^(?:[0-9a-f]{2}|pack)$/u.test(voce.name)) continue
                if (++voci > 300) throw Error('objects')
                const vera = join(oggetti, voce.name), s = await lstat(vera)
                if (!s.isDirectory() || s.isSymbolicLink()) throw Error('objects')
                await symlink(vera, join(ombra, 'objects', voce.name), 'junction')
                fatte.set(join('objects', voce.name), { giunzione: vera })
            }
        } catch (e) { if (e.code !== 'ENOENT') throw e }
        return ombra
    } catch (e) { await rimuoviOmbra(ombra); throw e }
}
// Subito prima di Git: la cartella delle ombre è la stessa, ogni voce dell'ombra è quella scritta (file: stesso ino, un solo
// link; giunzioni: stesso bersaglio; cartelle: vere), e non c'è niente in più.
export async function ombraIntatta(ombra) {
    const fatte = ombreVive.get(ombra)
    if (!fatte || !cartellaOmbre || dirname(ombra) !== cartellaOmbre.percorso) return false
    try {
        if (!await cartellaIntatta(cartellaOmbre)) return false
        let viste = 0
        const guarda = async rel => {
            const atteso = fatte.get(rel)
            if (!atteso) return false
            viste++
            const qui = join(ombra, rel), s = await lstat(qui, { bigint: true })
            if (atteso.giunzione) return s.isSymbolicLink() && senzaPrefisso(await readlink(qui)) === senzaPrefisso(atteso.giunzione)
            if (atteso.cartella) {
                if (!s.isDirectory() || s.isSymbolicLink()) return false
                for (const nome of await readdir(qui)) if (!await guarda(rel ? join(rel, nome) : nome)) return false
                return true
            }
            // Giro 12: anche l impronta, così una riscrittura sul posto (stesso ino, un link) non passa.
            return s.isFile() && !s.isSymbolicLink() && s.nlink === 1n && s.ino === atteso.ino && impronta(await readFile(qui)) === atteso.impronta
        }
        return await guarda('') && viste === fatte.size
    } catch { return false }
}
export async function rimuoviOmbra(ombra) {
    if (!ombra) return
    ombreVive.delete(ombra)
    const base = dirname(ombra)
    if (!basename(ombra).startsWith(PREFISSO_OMBRA) || !basiNostre.has(base)) return
    await rimuoviSenzaSeguire(ombra, base).catch(() => {})
}
// Giro 8 (G4): l'ambiente della persona (GIT_CONFIG_PARAMETERS, GIT_CONFIG_COUNT/KEY_n/VALUE_n) non arriva alla lettura:
// le sole chiavi di ambito command sono quelle spente qui, anche in GIT_CONFIG_PARAMETERS, che Git legge per ultima e vince.
const apice = t => "'" + String(t).replaceAll("'", "'\\''") + "'"
function configurazioneDellaLettura() {
    const aggiunte = aggiunteConChiaviSpente({}, ['core.fsmonitor', ...CHIAVI_DEI_FILE_SPENTE])
    const coppie = []
    for (let i = 0; i < Number(aggiunte.GIT_CONFIG_COUNT); i++) coppie.push(apice(aggiunte['GIT_CONFIG_KEY_' + i]) + '=' + apice(aggiunte['GIT_CONFIG_VALUE_' + i]))
    return { ...aggiunte, GIT_CONFIG_PARAMETERS: coppie.join(' ') }
}

// ls-files --sparse --stage -z è già eseguito per le impostazioni. Niente
// gitlink (160000), directory sparse (040000) o dati incompleti. Nessun accesso ai nomi.
function indiceSenzaRinvii(indice) {
    if (!indice) return indice === ''
    if (!indice.endsWith('\0')) return false
    for (const voce of indice.slice(0, -1).split('\0')) {
        const dati = /^(?:100644|100755|120000) [0-9a-f]{40,64} [0-3]\t(.+)$/u.exec(voce)
        if (!dati || /[\\|\uFFFD]/u.test(dati[1]) || dati[1].split('/').some(p => !p || p === '.' || p === '..')) return false
    }
    return true
}

export async function letturaSuRichiesta(comando, cartella, posizione, primaDellaSonda) {
    const lettura = leggi(comando)
    if (!lettura || lettura.gitNonVerificabile) return lettura
    // Un cambio d'ambiente interrompe il giro anche se la lettura è innocua.
    if (primaDellaSonda) await primaDellaSonda()
    const incerta = lettura.nome === 'git' ? { gitNonVerificabile: true } : null
    if (!cartella || !isAbsolute(cartella) || RETE.test(cartella)) return incerta
    try {
        if (windows && process.env.ComSpec?.toLowerCase() !== join(process.env.SystemRoot, 'System32', 'cmd.exe').toLowerCase()) return incerta
        const radice = resolve(cartella)
        // Prima di realpath, anche per la radice: seguire una giunzione può già aprire una condivisione.
        const antenati = []
        for (let d = radice; dirname(d) !== d; d = dirname(d)) antenati.push(d)
        if (lettura.percorsi.some(p => !percorsoAmmesso(radice, p))) return incerta
        antenati.reverse()
        if (windows && !await attributiSicuri(radice, antenati, lettura)) return incerta
        for (const d of antenati) if ((await lstat(d)).isSymbolicLink()) return incerta
        if (await realpath(radice) !== radice) return incerta
        for (const p of lettura.percorsi) {
            if (!await interno(radice, p, posizione)) return incerta
            // Anche gli esempi .env e tutti i dati privati di Git richiedono la carta.
            if (resolve(radice, p).split(sep).some(parte => /^\.(?:git$|env)/iu.test(parte))
                || eUnFileSegreto(p, { cartella: radice })) return incerta
        }
        if (!await elencoLocale(radice, lettura)) return incerta
        if (lettura.nome === 'git' && lettura.percorsi.length && !await attributiSulPercorso(radice, lettura.percorsi)) return incerta
        if (lettura.nome === 'git') {
            const deposito = await depositoLocale(radice, posizione)
            if (!deposito) return incerta
            const git = programma('git', radice)
            // Anche il Git interrogato prima del consenso deve essere quello esterno.
            lettura.ambienteGit = { PATH: dirname(git), GIT_CEILING_DIRECTORIES: dirname(radice), GIT_WORK_TREE: radice }
            lettura.git = git
            if (lettura.percorsi.length) lettura.attributiDa = await alberoDegliAttributi(radice)
            if (!lettura.percorsi.length) {
                // Anche le sonde delle impostazioni restano nella .git verificata.
                const dir = join(radice, '.git')
                lettura.ambienteGit.GIT_DIR = dir
                lettura.ambienteGit.GIT_WORK_TREE = dir
                lettura.verificaIndice = async (indice, conAlbero = true, tipoOggetto) => {
                    if (deposito === 'assente') return !conAlbero && indice === null && !lettura.commit
                    if (!conAlbero || !indiceSenzaRinvii(indice)) return false
                    // show di un blob ne stampa il contenuto anche con --stat.
                    return !lettura.commit || await tipoOggetto(lettura.commit) === 'commit'
                }
            }
        }
        return lettura
    } catch { return incerta }
}

// Si conservano i timeout, lo streaming, il tracciamento e l'eventuale broker dell'ospite.
// I soli apici prodotti qui racchiudono parole della grammatica sopra o nomi assoluti.
function quota(p) {
    if (/["'$%!^&|<>;\x60\r\n]/u.test(p)) throw Error('unsafe program path')
    return windows ? '"' + p + '"' : "'" + p + "'"
}

// I soli frammenti di codice sono costanti. leggi esclude apici interni,
// espansioni e metacaratteri anche nelle parole tra virgolette.
function catWindows(path, flag) {
    const leggi = 'Get-Content -LiteralPath ' + path + ' -Encoding UTF8 -ErrorAction Stop'
    if (!flag) return leggi
    const passi = []
    if (flag.includes('s')) passi.push('$salta = $vuota -and !$_.Length', '$vuota = !$_.Length', 'if ($salta) { return }')
    passi.push('$riga = $_')
    if (flag.includes('T')) passi.push("$riga = $riga.Replace([string][char]9, '^I')")
    if (flag.includes('E')) passi.push("$riga += '$'")
    const numera = "$riga = ('{0,6}' -f (++$n)) + [char]9 + $riga"
    if (flag.includes('b')) passi.push('if ($_.Length) { ' + numera + ' }')
    else if (flag.includes('n')) passi.push(numera)
    return '$n = 0; $vuota = $false; ' + leggi + ' | ForEach-Object { ' + passi.join('; ') + '; $riga }'
}

function lsWindows(path, flag) {
    const diretto = flag.includes('d')
    const tutti = /[aA]/u.test(flag)
    let script = (diretto ? 'Get-Item' : 'Get-ChildItem') + ' -LiteralPath ' + path + ' -ErrorAction Stop'
    if (diretto || tutti) script += ' -Force'
    else script += " | Where-Object { !$_.Name.StartsWith('.') }"
    const ordine = flag.match(/[St]/gu)?.at(-1)
    script += ' | Sort-Object ' + (ordine === 'S' ? 'Length' : ordine === 't' ? 'LastWriteTime' : 'Name')
    if (Boolean(ordine) !== flag.includes('r')) script += ' -Descending'
    // Una voce per riga anche senza -1, come ls quando l'uscita è catturata.
    const campi = []
    if (flag.includes('s')) campi.push('[math]::Ceiling($_.Length / 1KB)')
    // In 7 manca la sesta colonna di 5.1 (link, già esclusi dalla sonda).
    if (flag.includes('l')) campi.push("$_.Mode.PadRight(6, '-')", flag.includes('h') ? "('{0:N1} KiB' -f ($_.Length / 1KB))" : '$_.Length', '$_.LastWriteTime')
    const classe = flag.includes('F') ? "if ($_.PSIsContainer) { $nome += '/' } elseif ($_.Extension -in '.exe','.cmd','.bat','.com') { $nome += '*' }; " : ''
    return script + ' | ForEach-Object { $nome = $_.Name; ' + classe + '@(' + [...campi, '$nome'].join(', ') + ") -join ' ' }"
}

export function lancioDiLettura(lettura, cartella) {
    if (lettura.contenutoGit || lettura.gitNonVerificabile) return null
    const { nome, args, percorsi, opzioni } = lettura
    const env = windows ? { [VARIABILE_DIFESA_RICERCA]: '1' } : {}
    try {
        if (nome === 'git') {
            const [sotto, ...resto] = args
            const sicuri = ['diff', 'log', 'show'].includes(sotto) ? ARGOMENTI_DIFF_SICURI : []
            // Senza pathspec, anche attributi e percorsi relativi di Git devono
            // restare separati dalla copia di lavoro. ^0 forza il tipo al lancio.
            const deposito = !percorsi.length
            const commit = a => windows ? '"' + a + '^0"' : "'" + a + "^0'"
            let parole
            if (sotto === 'show') {
                const opzioni = resto.slice(0, resto.length - percorsi.length).filter(a => a !== '--' && !REVISIONE.test(a))
                parole = [...opzioni.map(quota), commit(lettura.commit ?? 'HEAD'), '--', ...percorsi.map(quota)]
            } else if (deposito && (sotto === 'diff' || sotto === 'log')) {
                parole = resto.filter(a => a !== '--').map(a => REVISIONE.test(a) ? commit(a) : quota(a))
                parole.push('--')
            } else parole = resto.map(quota)
            const attributi = '--attr-source=' + (SORGENTE_ATTRIBUTI.test(lettura.attributiDa ?? '') ? lettura.attributiDa : ALBERI_VUOTI.sha1)
            const comando = [quota(lettura.git), '--no-pager', '--literal-pathspecs', ...(deposito ? GIT_SOLO_DEPOSITO : [attributi]), sotto, ...sicuri, ...parole].join(' ')
            const ombra = lettura.ombra ? { GIT_DIR: lettura.ombra, GIT_COMMON_DIR: lettura.ombra, GIT_INDEX_FILE: join(cartella, '.git', 'index'),
                GIT_OBJECT_DIRECTORY: join(lettura.ombra, 'objects'), GIT_SHALLOW_FILE: join(lettura.ombra, 'shallow') } : {}
            return { comando, env: { ...env, ...configurazioneDellaLettura(), GIT_ATTR_NOSYSTEM: '1',
                GIT_CEILING_DIRECTORIES: dirname(cartella), ...(deposito ? { GIT_DIR: join(cartella, '.git') } : { GIT_WORK_TREE: cartella }), ...ombra,
                GIT_ALLOW_PROTOCOL: '', GIT_NO_LAZY_FETCH: '1', GIT_TERMINAL_PROMPT: '0' } }
        }
        if (windows && (nome === 'dir' || nome === 'type')) {
            return { comando: [nome, ...opzioni, ...percorsi.map(p => quota(p.replaceAll('/', '\\')))].join(' '), env: { ...env, DIRCMD: '' } }
        }
        if (windows && nome === 'pwd') return { comando: 'cd', env }
        if (windows && (nome === 'cat' || nome === 'ls' || nome.startsWith('get-'))) {
            const path = (percorsi.length ? percorsi : ['.']).map(p => "'" + p + "'").join(',')
            const flag = opzioni.join('')
            const script = nome === 'cat' ? catWindows(path, flag)
                : nome === 'ls' ? lsWindows(path, flag)
                : [nome, ...opzioni].join(' ') + ' -LiteralPath ' + path
            const ps = nome.startsWith('get-') ? percorsoPowershell() : powershellDiSistema(cartella)
            if (!ps) return null
            return { comando: quota(ps) + ' -NoProfile -NonInteractive -Command "' + script + '"', env }
        }
        const eseguibile = programma(windows && nome === 'which' ? 'where' : nome, cartella)
        return { comando: [quota(eseguibile), ...args.map(quota)].join(' '), env }
    } catch { return null }
}
