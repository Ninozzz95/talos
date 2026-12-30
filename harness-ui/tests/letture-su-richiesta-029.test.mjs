/* Decisioni 11/11 14:10 e 14:26. Il processo di prova non ha caricato server.mjs.
 * Nelle prove dei programmi locali anche la vecchia carta riceve sì, così il rosso
 * deve mostrare il programma partito, non solo il numero sbagliato di domande. */
import test from 'node:test'
import assert from 'node:assert/strict'
import { ChildProcess, spawnSync } from 'node:child_process'
import fsSync from 'node:fs'
import fs from 'node:fs/promises'
import { syncBuiltinESMExports } from 'node:module'
import { copyFileSync, existsSync, linkSync, mkdirSync, mkdtempSync, realpathSync, renameSync, symlinkSync, writeFileSync } from 'node:fs'
import { basename, dirname, join } from 'node:path'
import { tmpdir, userInfo } from 'node:os'
import { rimuoviCartellaDiProva } from './aiuto/rimuovi-cartella-di-prova.mjs'

const windows = process.platform === 'win32'
// Giro 9 (H6): le ombre nascono sotto la radice dei temporanei di TALOS; qui una radice di prova, mai i dati veri.
if (!process.env.TALOS_SCRATCH_DIR) {
    const radice78 = mkdtempSync(join(tmpdir(), 'talos-78-dati-'))
    process.env.TALOS_SCRATCH_DIR = join(radice78, 'cache', 'scratch')
    process.on('exit', () => { try { spawnSync('cmd', ['/c', 'rmdir', '/s', '/q', radice78]) } catch { /* al meglio */ } })
}
const aclDi = cartella => spawnSync('icacls', [cartella], { encoding: 'utf8', windowsHide: true }).stdout ?? ''
delete process.env.NoDefaultCurrentDirectoryInExePath
const { talosLavora, verificaPermessoScrittura } = await import('../src/kernel/talosHarness.mjs')
const { letturaSuRichiesta, lancioDiLettura } = await import('../src/kernel/letture-su-richiesta.mjs')
const ps5 = windows && join(process.env.SystemRoot, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe')
const ps7 = windows && join(ps5.slice(0, 3), 'Program Files', 'PowerShell', '7', 'pwsh.exe')
const psAtteso = windows && (existsSync(ps7) ? ps7 : ps5)
function verificaProgramma(riga, programma = psAtteso) {
    assert.ok(riga.startsWith('"' + programma + '" -NoProfile -NonInteractive -Command "'), riga)
}

function progetto(t) {
    const base = realpathSync.native(mkdtempSync(join(tmpdir(), 'talos-78-')))
    t.after(() => rimuoviCartellaDiProva(base))
    const cartella = join(base, 'progetto')
    mkdirSync(join(cartella, 'src'), { recursive: true })
    writeFileSync(join(cartella, 'src', 'a.txt'), 'qui-78\n')
    writeFileSync(join(cartella, 'due parole.txt'), 'con-spazi-78\n')
    writeFileSync(join(base, 'a.txt'), 'fuori-78\n')
    const git = (...args) => {
        const p = spawnSync('git', args, { cwd: cartella, encoding: 'utf8', windowsHide: true })
        assert.equal(p.status, 0, p.stderr)
        return p.stdout.trim()
    }
    git('init', '-q')
    return { base, cartella, git }
}

async function esamina(cartella, comando, opzioni = {}, azione = {}) {
    const carte = []
    const esito = await verificaPermessoScrittura({ tipo: 'shell', comando, ...azione }, {
        cartella, livelloAccesso: 'su-richiesta', lettureLocali: true, chiediApprovazioneFn: async d => { carte.push(d); return false }, ...opzioni,
    })
    return { esito, carte }
}

async function chiede(cartella, comandi, opzioni, azione) {
    for (const comando of comandi) {
        const { esito, carte } = await esamina(cartella, comando, opzioni, azione)
        assert.deepEqual([esito.consentito, carte.length], [false, 1], comando)
    }
}

test('R78-01 elenco chiuso, con argomenti e file veri, dal primo comando', async t => {
    const { cartella } = progetto(t)
    for (const comando of ['dir', ...(windows ? ['dir /b src'] : []), 'type src/a.txt', 'ls', 'ls -la src', 'cat "due parole.txt"', 'pwd', 'where git', 'which node',
        'Get-Content src/a.txt', 'Get-Content -LiteralPath "due parole.txt" -Raw', 'get-content -Path src/a.txt -TotalCount 1',
        'Get-ChildItem', 'Get-ChildItem -Force -File src', 'git status src', 'git status -sb -- src', 'git status --porcelain=v1 -- src',
        'git diff --stat -- src', 'git diff --cached --name-only -- src/a.txt', 'git log --oneline -5', 'git log -n 2', 'git show --name-only HEAD', 'git show --stat',
        'git branch', 'git branch --list', 'git branch -a', 'git branch --show-current']) {
        const { esito, carte } = await esamina(cartella, comando)
        assert.deepEqual([esito.consentito, carte.length], [true, 0], comando)
    }
    await chiede(cartella, ['git diff', 'git diff --cached -- src/a.txt', 'git show HEAD'])
})

test('R78-02 le opzioni sono ammesse una per una, anche per branch, stream, esecuzione e rete', async t => {
    const { cartella } = progetto(t)
    await chiede(cartella, ['git diff --output=x', 'git diff --output x', 'git diff --out=x', 'git diff --ext-diff', 'git diff --textconv',
        'git diff --no-index a b', 'git log --exec=x', 'git log --show-signature', 'git log --format=%G?', 'git log -n --output=x',
        'git show --output x', 'git status --porcelain=other', 'git branch add', 'git branch -D main', 'git branch -m x',
        'git branch --edit-description', 'git branch --set-upstream-to=x', 'git -C . status', 'git --git-dir=.git log',
        'git -c core.fsmonitor=x status', 'git fetch', 'git ls-files', 'git help', 'git.exe status', '.\\git status',
        'Get-Content src/a.txt -Stream x', 'Get-Content -s x src/a.txt', 'Get-Content -Wait src/a.txt', 'Get-Content -TotalCount -1 src/a.txt',
        'Get-ChildItem -Recurse', 'Get-ChildItem -FollowSymlink', 'ls -R', 'ls -L', 'dir /s', 'cat --help', 'type /p', 'pwd x',
        'where /r . git', 'which --read-alias', 'echo ok', 'node -v', 'Get-Item src', 'ls.bat', 'git.cmd status'])
})

test('R78-03 composizioni anche fra due letture, espansioni e argomenti ambigui', async t => {
    const { cartella } = progetto(t)
    await chiede(cartella, ['ls | cat', 'pwd; ls', 'dir & dir', 'ls && pwd', 'pwd || dir', 'ls\npwd', 'ls\r', 'ls > x', 'ls 2>NUL',
        'cat < src/a.txt', 'pwd >> x', 'ls $(pwd)', 'ls ' + String.fromCharCode(96) + 'pwd' + String.fromCharCode(96),
        'cat "a&b"', 'ls %TEMP%', 'ls !HOME!', 'ls $HOME', 'ls ^& dir', 'ls "src', 'ls s"r"c', 'ls *', 'dir /b & git status'])
})

test('R78-04 confine fisico, niente giunzioni nemmeno interne, nomi corti, dispositivi, ADS o provider', async t => {
    const { base, cartella } = progetto(t)
    symlinkSync(base, join(cartella, 'fuori'), 'junction')
    symlinkSync(join(cartella, 'src'), join(cartella, 'dentro'), 'junction')
    await chiede(cartella, ['cat ../a.txt', 'cat src/a.txt ../a.txt', 'type ..\\a.txt', 'ls ..', 'ls //server/share', 'dir \\\\server\\share',
        'Get-Content src/a.txt:hidden', 'Get-Content -Path Env:PATH', 'Get-ChildItem HKLM:\\', 'ls FILELU~1', 'type NUL', 'cat CON.txt',
        'ls fuori', 'cat fuori/a.txt', 'cat dentro/a.txt', 'ls "src."', 'where ../git', 'which ./git', 'git diff -- ../a.txt',
        'git status -- fuori/a.txt', 'git log -- dentro/a.txt', 'git show HEAD:../a.txt', 'git diff -- src/a.txt:stream'])
    for (const posizioneFn of [async () => ({ dentro: false, verificato: true }), async () => ({ dentro: true, verificato: false }), async () => { throw Error('ignoto') }]) {
        await chiede(cartella, ['cat src/a.txt'], { posizioneFn })
    }
})

test('R78-05 gli altri vincoli rimangono sovrani e il sì esatto resta per riga e cartella', async t => {
    const { cartella } = progetto(t)
    await chiede(cartella, ['ls'], { permessiPerAttrezzo: { shell: 'chiedi' } })
    await chiede(cartella, ['pwd'], { sospetto: { tipo: 'testo' } })
    await chiede(cartella, ['ls'], {}, { rete: true })
    for (const opzioni of [{ permessiPerAttrezzo: { shell: 'nega' } }, { livelloAccesso: 'lettura' }]) {
        assert.equal((await esamina(cartella, 'ls', opzioni)).esito.consentito, false)
    }
    const comando = 'npm test'
    const { carte } = await esamina(cartella, comando)
    assert.equal(carte[0].comandoEsatto, cartella + '\n' + comando)
    const consensiSessione = { comandiEsatti: [carte[0].comandoEsatto] }
    assert.equal((await esamina(cartella, comando, { consensiSessione })).esito.consentito, true)
    await chiede(cartella, ['npm test x'], { consensiSessione })
    await chiede(join(cartella, 'src'), [comando], { consensiSessione })
})

test('R78-06 lo stesso controllo Git di Sola lettura, anche branch e impostazioni illeggibili', async t => {
    const { cartella, git } = progetto(t)
    git('config', 'core.fsmonitor', 'echo segnale')
    for (const comando of ['git status', 'git diff --stat', 'git log -1', 'git show HEAD', 'git show --stat', 'git branch', 'git branch --list']) {
        const { carte } = await esamina(cartella, comando)
        assert.equal(carte[0]?.gitEsegue, true, comando)
        assert.equal(carte[0].comandoEsatto, undefined)
    }
    writeFileSync(join(cartella, '.git', 'config'), '[incompleto')
    await chiede(cartella, ['git status', 'git branch'])
})

// Il modello è simulato. La chiamata shell, il cancello, il lanciatore e il secondo giro sono reali.
async function giro(cartella, comando, { parametri = {}, ...extra } = {}) {
    const carte = [], richieste = []
    await talosLavora({
        cartella, livelloAccesso: 'su-richiesta', modello: 'x', chiave: 'y', task: { consegna: 'Fammi vedere il progetto' },
        ambienteComandiFn: async () => ({ dove: windows ? 'windows' : null, revisione: 0 }),
        chiediApprovazioneFn: async d => { carte.push(d); return true },
        fetchDiRete: async (_url, opzioni) => {
            richieste.push(JSON.parse(opzioni.body))
            const message = richieste.length === 1
                ? { role: 'assistant', content: null, tool_calls: [{ id: 's78', function: { name: 'shell', arguments: JSON.stringify({ comando, ...parametri }) } }] }
                : { role: 'assistant', content: 'fatto', tool_calls: [] }
            return { ok: true, status: 200, json: async () => ({ choices: [{ message }], usage: { prompt_tokens: 10, completion_tokens: 5 } }), text: async () => '' }
        },
        ...extra,
    })
    const testo = richieste[1]?.messages.find(m => m.role === 'tool')?.content
    assert.equal(typeof testo, 'string', comando)
    return { testo, carte }
}

for (const [file, comando] of [['ls.bat', 'ls'], ['git.bat', 'git status --short -- git.bat'], ['git.cmd', 'git status --short -- git.cmd']]) {
    test('R78-07 talosLavora lancia davvero il comando del modello senza eseguire ' + file, { skip: !windows }, async t => {
        const { cartella } = progetto(t)
        writeFileSync(join(cartella, file), '@echo PIANTATO-78\r\n@echo x>spia.txt\r\n')
        const { testo, carte } = await giro(cartella, comando)
        assert.equal(existsSync(join(cartella, 'spia.txt')), false, testo)
        assert.doesNotMatch(testo, /PIANTATO-78/u)
        assert.match(testo, /exit 0/u)
        assert.ok(testo.includes(file), testo)
        assert.equal(carte.length, 0)
    })
}

test('R78-08 giunzione sostituita fra permesso e lancio, nessuna lettura esterna', async t => {
    const { cartella, base } = progetto(t)
    const { testo, carte } = await giro(cartella, 'cat src/a.txt', {
        primaDiMutazioneFn: async () => {
            renameSync(join(cartella, 'src'), join(cartella, 'vecchia'))
            symlinkSync(base, join(cartella, 'src'), 'junction')
        },
    })
    assert.doesNotMatch(testo, /fuori-78/u)
    assert.match(testo, /REFUSED|not run/u)
    assert.equal(carte.length, 0)
})

test('R78-09 anche un esecutore ospite riceve Git protetto e non una riga da risolvere nel progetto', async t => {
    const { cartella } = progetto(t)
    let ricevuto
    const { carte } = await giro(cartella, 'git diff --cached --stat', {
        eseguiComandoSandboxatoFn: async (comando, _, opzioni) => {
            ricevuto = { comando, env: opzioni.aggiunteAmbiente }
            return { codice: 0, testo: 'ok', enforcement: 'none' }
        },
    })
    assert.match(ricevuto.comando, /[\\/]git(?:\.exe)?["']? /iu)
    assert.match(ricevuto.comando, /--no-ext-diff/u)
    assert.match(ricevuto.comando, /--no-textconv/u)
    assert.equal(ricevuto.env.GIT_OPTIONAL_LOCKS, '0')
    assert.equal(ricevuto.env.GIT_NO_LAZY_FETCH, '1')
    assert.equal(ricevuto.env.GIT_ALLOW_PROTOCOL, '')
    assert.equal(carte.length, 0)
})

test('R78-10 letture reali con spazi, cmd e PowerShell', async t => {
    const { cartella } = progetto(t)
    const righe = [['cat "due parole.txt"', /con-spazi-78/u], ['pwd', /progetto/u], ['which git', /git/iu]]
    if (windows) righe.push(['dir /b src', /a\.txt/u], ['where git', /git\.exe/iu], ['type src/a.txt', /qui-78/u],
        ['Get-Content -Raw "due parole.txt"', /con-spazi-78/u], ['Get-ChildItem -File src', /a\.txt/u])
    for (const [comando, atteso] of righe) {
        const { testo, carte } = await giro(cartella, comando)
        assert.match(testo, /exit 0/u)
        assert.match(testo, atteso)
        assert.equal(carte.length, 0, comando)
    }
})

test('R78-11 un esecutore senza verifica locale e /goal non ereditano il passaggio', async t => {
    const { cartella } = progetto(t)
    await chiede(cartella, ['pwd'], { lettureLocali: false })
    const esito = await verificaPermessoScrittura({ tipo: 'shell', comando: 'pwd' }, { cartella, livelloAccesso: 'su-richiesta' })
    assert.equal(esito.consentito, false)
    const { carte } = await giro(cartella, 'pwd', {
        mobile: true, ambienteComandiFn: undefined,
        eseguiComandoSandboxatoFn: async () => ({ codice: 0, testo: 'ok', enforcement: 'none' }),
    })
    assert.equal(carte.length, 1)
})

test('R78-12 settings Git cambiati nella barriera, nessun lancio', async t => {
    const { cartella, git } = progetto(t)
    let lanci = 0
    const { carte, testo } = await giro(cartella, 'git status -- src', {
        primaDiMutazioneFn: async () => git('config', 'core.fsmonitor', 'echo segnale'),
        eseguiComandoSandboxatoFn: async () => { lanci++; return { codice: 0, testo: 'ok', enforcement: 'none' } },
    })
    assert.equal(lanci, 0)
    assert.equal(carte.length, 0)
    assert.match(testo, /REFUSED|not run/u)
})

test('R78-13 nemmeno con la cartella e il punto nel PATH si esegue il programma del progetto', { skip: !windows }, async t => {
    const { cartella } = progetto(t)
    const prima = process.env.PATH
    t.after(() => { process.env.PATH = prima })
    process.env.PATH = '.;' + cartella + ';' + prima
    writeFileSync(join(cartella, 'ls.cmd'), '@echo PIANTATO-78\r\n')
    const { testo, carte } = await giro(cartella, 'ls')
    assert.doesNotMatch(testo, /PIANTATO-78/u)
    assert.match(testo, /ls\.cmd/u)
    assert.equal(carte.length, 0)
})

test('R78-14 il cancello dei segreti resta anche per la lettura letterale', async t => {
    const { cartella } = progetto(t)
    writeFileSync(join(cartella, '.env'), 'prova')
    await chiede(cartella, ['cat .env', 'Get-Content -Raw .env'])
})

test('R78-17 apici misti che aprirebbero un parametro nel comando PowerShell ricostruito', async t => {
    const { cartella } = progetto(t)
    await chiede(cartella, ['Get-Content "src/a.txt\' -Stream \'x"', 'Get-Content \'src/a.txt" -Stream "x\''])
})

test('R78-18 un collegamento fisico a un file esterno non è una lettura verificabile', async t => {
    const { cartella, base } = progetto(t)
    linkSync(join(base, 'a.txt'), join(cartella, 'gemello'))
    await chiede(cartella, ['cat gemello', 'type gemello', 'Get-Content gemello'])
})

test('R78-19 .git che rimanda a un altro deposito e variabili che cambiano repository', async t => {
    const { cartella } = progetto(t)
    const sub = join(cartella, 'src')
    writeFileSync(join(sub, '.git'), 'gitdir: ../.git\n')
    await chiede(sub, ['git status', 'git branch'])
    const prima = process.env.GIT_DIR
    t.after(() => { if (prima === undefined) delete process.env.GIT_DIR; else process.env.GIT_DIR = prima })
    process.env.GIT_DIR = join(cartella, '.git')
    await chiede(cartella, ['git diff', 'git diff --stat'])
})

test('R78-20 con scelta automatica un broker nativo riceve una lettura locale protetta', async t => {
    const { cartella } = progetto(t)
    let lanci = 0
    const { carte } = await giro(cartella, 'ls', {
        ambienteComandiFn: undefined, reteChiusaDallOspite: true,
        eseguiComandoSandboxatoFn: async comando => {
            if (windows) {
                verificaProgramma(comando)
                assert.match(comando, /Get-ChildItem -LiteralPath/iu)
            } else assert.match(comando, /\/ls\b/u)
            lanci++
            return { codice: 0, testo: 'ok', enforcement: 'none' }
        },
    })
    assert.equal(carte.length, 0)
    assert.equal(lanci, 1)
})

test('R78-21 Su richiesta, sempre sulla shell non autorizza percorsi, opzioni o composizioni', async t => {
    const { cartella } = progetto(t)
    const opzioni = { permessiPerAttrezzo: { shell: 'sempre' } }
    await chiede(cartella, ['ls && pwd', 'cat ../a.txt', 'git diff --output=x', 'Get-Content -Stream x src/a.txt'], opzioni)
    const { carte, testo } = await giro(cartella, 'git branch --list', opzioni)
    assert.equal(carte.length, 0)
    assert.match(testo, /exit 0/u)
})

test('R78-22 Git vero, nessuna scrittura dell’indice e opzioni di diff valide', async t => {
    const { cartella } = progetto(t)
    for (const comando of ['git diff --stat -- src', 'git status -sb -- src', 'git branch --list']) {
        const { testo, carte } = await giro(cartella, comando)
        assert.match(testo, /exit 0/u)
        assert.equal(carte.length, 0)
        assert.equal(existsSync(join(cartella, '.git', 'index')), false)
    }
})

test('R78-23 anche un eseguibile nel PATH del progetto viene scartato', { skip: !windows }, async t => {
    const { cartella } = progetto(t)
    const prima = process.env.PATH
    t.after(() => { process.env.PATH = prima })
    process.env.PATH = cartella + ';' + prima
    const bin = join(process.env.SystemRoot, 'System32', 'hostname.exe')
    copyFileSync(bin, join(cartella, 'ls.exe'))
    copyFileSync(bin, join(cartella, 'git.exe'))
    for (const comando of ['ls', 'git status --short -- ls.exe']) {
        const { testo, carte } = await giro(cartella, comando)
        assert.ok(testo.includes('ls.exe'), 'manca la lista del progetto')
        assert.equal(carte.length, 0)
    }
})

test('R78-24 parole ambigue, percorsi mascherati e opzioni vuote', async t => {
    const { cartella } = progetto(t)
    await chiede(cartella, ['ls ""', 'cat " "', 'ls "%TEMP%"', 'Get-Content -LiteralPath -Raw', 'cat src/../src/a.txt',
        'where ..', 'which .', 'git diff --output=', 'git diff -- --output=x', 'git show --ext-diff', 'git branch --list -D'])
})

test('R78-25 shell della macchina diversa da cmd di sistema, niente esecuzione automatica', { skip: !windows }, async t => {
    const { cartella } = progetto(t)
    const prima = process.env.ComSpec
    t.after(() => { if (prima === undefined) delete process.env.ComSpec; else process.env.ComSpec = prima })
    process.env.ComSpec = join(cartella, 'cmd.exe')
    await chiede(cartella, ['dir', 'ls', 'Get-Content src/a.txt'])
})

test('R78-26 radice raggiunta tramite una giunzione e config Git con due nomi', async t => {
    const { cartella, base } = progetto(t)
    const alias = join(base, 'alias')
    symlinkSync(cartella, alias, 'junction')
    await chiede(alias, ['ls'])
    linkSync(join(cartella, '.git', 'config'), join(base, 'config-esterna'))
    await chiede(cartella, ['git status', 'git diff', 'git branch'])
})

test('R78-27 la composizione e la richiesta di rete arrivano alla carta dal giro vero', async t => {
    const { cartella } = progetto(t)
    for (const comando of ['ls && pwd', 'cat ../a.txt', 'git diff --output=x', 'Get-Content src/a.txt -Stream x', 'pwd']) {
        const carte = []
        const { testo } = await giro(cartella, comando, {
            ...(comando === 'pwd' ? { parametri: { network: true }, reteChiusaDallOspite: true } : {}),
            chiediApprovazioneFn: async d => { carte.push(d); return false },
            eseguiComandoSandboxatoFn: async () => assert.fail('nessun lancio'),
        })
        assert.equal(carte.length, 1, comando)
        assert.match(testo, /The command was not run/u)
    }
})

// R2. Una revisione sintetica nel solo deposito temporaneo (come git-di-serie.test.mjs).
// Le sentinelle sono dati inventati. Nell'esito di prova compaiono solo i booleani.
function storia(t, nome = '.env', dati = 'API_KEY=sk-SEGRETO-ENV-78\n') {
    const p = progetto(t)
    const { cartella, base, git } = p
    writeFileSync(join(cartella, nome), dati)
    git('add', '-f', '--', nome)
    const autore = 'prova <a@example.invalid> 1700000000 +0000'
    const oggetto = join(base, 'revisione')
    writeFileSync(oggetto, 'tree ' + git('write-tree') + '\nauthor ' + autore + '\ncommitter ' + autore + '\n\nprova-78\n')
    const sha = git('hash-object', '-t', 'commit', '-w', oggetto)
    git('update-ref', 'HEAD', sha)
    return { ...p, sha, blob: git('rev-parse', 'HEAD:' + nome) }
}

async function rifiuta(cartella, comando, extra = {}) {
    const carte = []
    const { testo } = await giro(cartella, comando, {
        ...extra, chiediApprovazioneFn: async d => { carte.push(d); return false },
    })
    assert.deepEqual({
        carte: carte.length, rifiuto: testo.includes('The command was not run'),
        esposto: /SEGRETO-ESTERNO-78|privato\.txt|sk-SEGRETO-ENV-78|ghp_SEGRETOTOKEN78/u.test(testo),
    }, { carte: 1, rifiuto: true, esposto: false }, comando)
    assert.equal(carte[0].comando, comando)
    return carte[0]
}

for (const [id, rinvio] of [['28', 'commondir'], ['29', 'alternates'], ['30', 'objects']]) {
    test('R78-' + id + ' deposito esterno via ' + rinvio, async t => {
        const { cartella } = progetto(t)
        const esterno = storia(t, 'privato.txt', 'SEGRETO-ESTERNO-78\n')
        const gitDir = join(cartella, '.git')
        const altro = join(esterno.cartella, '.git').replaceAll('\\', '/')
        if (rinvio === 'commondir') writeFileSync(join(gitDir, 'commondir'), altro + '\n')
        if (rinvio === 'alternates') writeFileSync(join(gitDir, 'objects', 'info', 'alternates'), altro + '/objects\n')
        if (rinvio === 'objects') {
            renameSync(join(gitDir, 'objects'), join(gitDir, 'originali'))
            symlinkSync(join(altro, 'objects'), join(gitDir, 'objects'), 'junction')
        }
        // Anche la variante senza contenuto deve fallire, indipendentemente dal blocco delle patch.
        for (const comando of [rinvio === 'commondir' ? 'git log -p' : 'git show ' + esterno.sha,
            'git log --name-only ' + esterno.sha, 'git status -sb']) {
            await t.test(comando, () => rifiuta(cartella, comando))
        }
    })
}

test('R78-31 rinvii profondi, collegamenti fisici e configurazioni incluse', async t => {
    await t.test('deposito nudo nella radice senza .git', async t => {
        const { base, git } = progetto(t)
        const nudo = join(base, 'nudo')
        git('init', '-q', '--bare', nudo)
        await rifiuta(nudo, 'git branch --list')
    })
    for (const tipo of ['giunzione interna', 'hard link', 'include', 'include interno', 'includeIf', 'gitdir', 'http-alternates']) {
        await t.test(tipo, async t => {
            const { base, cartella, git } = progetto(t)
            const d = join(cartella, '.git', 'objects', 'info')
            if (tipo === 'giunzione interna') symlinkSync(join(cartella, 'src'), join(d, 'ponte'), 'junction')
            else if (tipo === 'hard link') linkSync(join(base, 'a.txt'), join(d, 'doppio'))
            else if (tipo.startsWith('include')) {
                // R6: l include interno non nomina un percorso fuori, quindi lo ferma solo il controllo dei rinvii
                const f = tipo === 'include interno' ? join(cartella, '.git', 'interno.config') : join(base, 'esterno.config')
                writeFileSync(f, '[core]\n\tautocrlf = false\n')
                git('config', tipo === 'includeIf' ? 'includeIf.gitdir:mai.path' : 'include.path', f.replaceAll('\\', '/'))
            } else writeFileSync(join(d, tipo), 'rinvio\n')
            await rifiuta(cartella, 'git branch --list')
        })
    }
})

test('R78-32 A4 patch implicite, esplicite e righe diagnostiche', async t => {
    const { cartella } = storia(t)
    writeFileSync(join(cartella, '.env'), 'API_KEY=sk-SEGRETO-ENV-78-NUOVO  \n')
    for (const comando of ['git log -p', 'git show HEAD', 'git diff', 'git diff --cached', 'git show', 'git log --stat --patch',
        'git show -p --stat', 'git diff --stat -p', 'git diff --check --stat', 'git diff --check', 'git diff --no-color',
        'git show --oneline', 'git diff --exit-code', 'git log --patch', 'git diff --patch --name-status',
        'git show --summary', 'git show --numstat', 'git show --shortstat', 'git show --name-status']) {
        await t.test(comando, () => rifiuta(cartella, comando))
    }
    await chiede(cartella, ['git diff', 'git log --patch', 'git show HEAD'], { permessiPerAttrezzo: { shell: 'sempre' } })
})

test('R78-33 A4 configurazione Git, anche annidata o con separatori ridondanti', async t => {
    const { cartella, git } = progetto(t)
    git('config', 'remote.origin.url', 'https://user:ghp_SEGRETOTOKEN78@example.invalid/x/y')
    mkdirSync(join(cartella, 'src', '.git'))
    copyFileSync(join(cartella, '.git', 'config'), join(cartella, 'src', '.git', 'config.worktree'))
    for (const comando of ['cat .git/config', 'cat src/a.txt .git//./config', 'cat src/.git/config.worktree', 'ls .git/config',
        'ls -la .git', 'dir .git/config', 'Get-ChildItem .git/config', 'Get-Content .git/config', 'type .git\\config']) {
        await t.test(comando, () => rifiuta(cartella, comando))
    }
    await chiede(cartella, ['cat .git/config', 'type .git\\config'], { permessiPerAttrezzo: { shell: 'sempre' } })
})

test('R78-34 A4 nomi riservati e classificatore dei segreti', async t => {
    const { cartella } = progetto(t)
    mkdirSync(join(cartella, '.aws'))
    for (const nome of ['.git-credentials', '.netrc', '.env', '.env.example', '.ENVlocal', '.envrc', 'src/.env-backup', 'id_rsa',
        '.aws/credentials', '.npmrc', 'chiave.pem', 'service-account.json']) {
        writeFileSync(join(cartella, nome), 'finto\n')
        for (const prefisso of ['cat', 'type', 'Get-Content -LiteralPath', 'ls']) {
            const comando = prefisso + ' "' + nome + '"'
            await t.test(comando, () => rifiuta(cartella, comando))
        }
    }
})

test('R78-35 riepiloghi reali, nessuna lettura diretta di un blob', async t => {
    const { cartella, blob, git } = storia(t)
    writeFileSync(join(cartella, '.env'), 'API_KEY=sk-SEGRETO-ENV-78-NUOVO\n')
    git('add', '-f', '--', '.env')
    for (const comando of ['git show --stat', 'git show HEAD --name-only', 'git log --oneline --stat', 'git diff --cached --stat', 'git diff --cached --name-only',
        'git diff --cached --numstat', 'git diff --cached --name-status', 'git diff --cached --raw', 'git diff --cached --shortstat', 'git diff --cached --summary', 'git show --stat -- src']) {
        await t.test(comando, async () => {
            const { testo, carte } = await giro(cartella, comando)
            assert.equal(carte.length, 0)
            assert.match(testo, /exit 0/u)
            if (comando === 'git diff --cached --shortstat') assert.match(testo, /1 file changed/u)
            else if (comando === 'git show --stat -- src') assert.doesNotMatch(testo, /\.env/u)
            else if (comando !== 'git diff --cached --summary') assert.match(testo, /\.env/u)
            assert.doesNotMatch(testo, /SEGRETO-ENV/u)
        })
    }
    for (const comando of ['git show --stat ' + blob, 'git show --name-only ' + blob]) {
        await t.test(comando, () => rifiuta(cartella, comando))
    }
    await t.test('HEAD che nomina un blob', async () => {
        writeFileSync(join(cartella, '.git', 'HEAD'), blob + '\n')
        const { testo } = await giro(cartella, 'git show --stat')
        assert.equal(testo.includes('SEGRETO-ENV'), false)
        assert.doesNotMatch(testo, /exit 0\b/u)
    })
})

test('R78-36 dopo la barriera ricontrolla il deposito e gli esempi con chiave', async t => {
    for (const comando of ['git branch', 'cat settings.example.json']) {
        await t.test(comando, async t => {
            const { cartella } = progetto(t)
            const esempio = join(cartella, 'settings.example.json')
            writeFileSync(esempio, '{}')
            let lanci = 0
            const { carte, testo } = await giro(cartella, comando, {
                primaDiMutazioneFn: async () => {
                    if (comando === 'git branch') writeFileSync(join(cartella, '.git', 'objects', 'info', 'alternates'), '\n')
                    else writeFileSync(esempio, 'ghp_' + 'a1'.repeat(18))
                },
                eseguiComandoSandboxatoFn: async () => { lanci++; return { codice: 0, testo: 'ok', enforcement: 'none' } },
            })
            assert.equal(carte.length, 0)
            assert.equal(lanci, 0)
            assert.match(testo, /The command was not run/u)
        })
    }
})

test('R78-37 V12 e V22 albero fissato sia al lancio sia nella verifica del gancio relativo', async t => {
    const { base, cartella, git } = progetto(t)
    const esterno = join(base, 'fuori')
    mkdirSync(esterno)
    writeFileSync(join(esterno, 'SEGRETO-WT.txt'), 'x')
    git('config', 'core.worktree', esterno.replaceAll('\\', '/'))
    // R6: un core.worktree fuori dalla cartella ora è una carta (difesa doppia); l albero fissato al lancio si prova con uno interno
    assert.equal((await giro(cartella, 'git status -uall -- src')).carte.length, 1)
    git('config', 'core.worktree', join(cartella, 'src').replaceAll('\\', '/'))
    git('config', 'core.hooksPath', 'ganci')
    const { carte, testo } = await giro(cartella, 'git status -uall -- src')
    assert.equal(carte.length, 0)
    assert.match(testo, /src\/a\.txt/u)
    assert.doesNotMatch(testo, /SEGRETO-WT/u)
    mkdirSync(join(cartella, 'ganci'))
    writeFileSync(join(cartella, 'ganci', 'post-index-change'), '#!/bin/sh\nexit 0\n', { mode: 0o755 })
    const carta = await rifiuta(cartella, 'git status -uall -- src')
    assert.equal(carta.gitEsegue, true)
})

test('R78-38 V15 mobile esclude la scorciatoia anche con ambiente locale idoneo', async t => {
    const { cartella } = progetto(t)
    let lanci = 0
    const opzioni = {
        ambienteComandiFn: undefined, reteChiusaDallOspite: true,
        eseguiComandoSandboxatoFn: async () => { lanci++; return { codice: 0, testo: 'ok', enforcement: 'none' } },
    }
    assert.equal((await giro(cartella, 'pwd', opzioni)).carte.length, 0)
    assert.equal(lanci, 1)
    await rifiuta(cartella, 'pwd', { ...opzioni, mobile: true })
    assert.equal(lanci, 1)
})

test('R78-39 V17 il nucleo consulta l’ospite sulla riga originale e rispetta il no', async t => {
    const { cartella } = progetto(t)
    const ospite = { accessoPienoDellOspite: () => false }
    assert.equal((await rifiuta(cartella, 'pwd', ospite)).letturaLocale, true)
    assert.equal((await rifiuta(cartella, 'git diff', ospite)).letturaLocale, false)
    assert.equal((await rifiuta(cartella, 'cat .git/config', ospite)).letturaLocale, false)
})

test('R78-40 A5 un elenco dettagliato può mostrare la destinazione di una giunzione', async t => {
    const { cartella, base } = progetto(t)
    const esterno = join(base, 'SEGRETO-ESTERNO-78')
    mkdirSync(esterno)
    symlinkSync(esterno, join(cartella, 'src', 'ponte'), 'junction')
    for (const comando of ['dir src', 'ls -la src', 'Get-ChildItem -Force src']) {
        await t.test(comando, () => rifiuta(cartella, comando))
    }
})

test('R78-41 configurazione del worktree inclusa o troppo grande per la verifica', async t => {
    const { cartella } = progetto(t)
    const file = join(cartella, '.git', 'config.worktree')
    for (const dati of ['[InClUdEiF "gitdir:mai"]\npath = esterno\n', '#' + 'x'.repeat(256 * 1024)]) {
        writeFileSync(file, dati)
        await rifiuta(cartella, 'git status')
    }
})

test('R78-42 la seconda verifica vede anche l’ultima giunzione nelle refs', async t => {
    const { cartella, base } = progetto(t)
    let lanci = 0
    const { testo, carte } = await giro(cartella, 'git branch --list', {
        primaDiMutazioneFn: async () => symlinkSync(base, join(cartella, '.git', 'refs', 'heads', 'ponte'), 'junction'),
        eseguiComandoSandboxatoFn: async () => { lanci++; return { codice: 0, testo: 'ok', enforcement: 'none' } },
    })
    assert.equal(carte.length, 0)
    assert.equal(lanci, 0)
    assert.match(testo, /The command was not run/u)
})

test('R78-43 la chiamata senza ambiente né ospite mantiene la carta storica dei comandi Git', async t => {
    const { cartella } = progetto(t)
    for (const comando of ['git status', 'git log --oneline -10']) {
        await t.test(comando, () => rifiuta(cartella, comando, { ambienteComandiFn: undefined }))
    }
})

// R3. I bersagli sono file inventati fuori dalla sola radice del progetto temporaneo.
function sistema(file) {
    const p = spawnSync(join(process.env.SystemRoot, 'System32', 'attrib.exe'), ['+s', file],
        { windowsHide: true, encoding: 'utf8' })
    assert.deepEqual([p.status, p.stdout.trim(), p.stderr.trim()], [0, '', ''])
}

function collegamentoMsys(file, bersaglio, ascii = false) {
    const destinazione = bersaglio.replaceAll('\\', '/') + '\0'
    writeFileSync(file, ascii ? '!<symlink>' + destinazione : Buffer.concat([
        Buffer.from('!<symlink>'), Buffer.from([0xff, 0xfe]), Buffer.from(destinazione, 'utf16le'),
    ]))
    sistema(file)
}

test('R78-44 N8 file, cartella e lista di MSYS nel giro vero', { skip: !windows }, async t => {
    const { cartella, base } = progetto(t)
    const fuori = join(base, 'fuori'), privato = join(fuori, 'privato.txt')
    mkdirSync(fuori)
    writeFileSync(privato, 'SEGRETO-FUORI-R2\n')
    collegamentoMsys(join(cartella, 'src', 'magico.txt'), privato)
    collegamentoMsys(join(cartella, 'src', 'magico2.txt'), privato, true)
    collegamentoMsys(join(cartella, 'src2'), fuori)
    for (const comando of ['cat src/magico.txt', 'cat src/magico2.txt', 'cat src2/privato.txt', 'ls -l src',
        'ls src2', 'ls -l src2', 'type src2\\privato.txt', 'Get-Content src2/privato.txt']) {
        await t.test(comando, async () => {
            let carte = 0
            const { testo } = await giro(cartella, comando, { chiediApprovazioneFn: async () => { carte++; return false } })
            assert.deepEqual({
                carte, rifiuto: testo.includes('The command was not run'),
                contenuto: testo.includes('SEGRETO-FUORI-R2'), bersaglio: testo.includes('privato.txt'),
            }, { carte: 1, rifiuto: true, contenuto: false, bersaglio: false })
        })
    }
})

test('R78-45 N8 basta un solo indizio, anche su un componente intermedio o una voce elencata', { skip: !windows }, async t => {
    const { cartella } = progetto(t)
    const src = join(cartella, 'src')
    writeFileSync(join(src, 'cyg'), '!<symlink>')
    writeFileSync(join(src, 'intx'), 'IntxLNK\0qualcosa')
    sistema(join(src, 'a.txt'))
    for (const comando of ['cat src/cyg', 'type src\\intx', 'Get-Content src/a.txt', 'cat src/a.txt',
        'cat src/intx/manca', 'type src\\cyg\\manca', 'ls src', 'ls -la src', 'dir /b src', 'Get-ChildItem -Name src']) {
        await t.test(comando, () => rifiuta(cartella, comando))
    }
    const dir = join(cartella, 'dati')
    mkdirSync(dir)
    writeFileSync(join(dir, 'normale'), 'ok')
    sistema(dir)
    await t.test('cartella di sistema', () => rifiuta(cartella, 'cat dati/normale'))
    await t.test('cartella di sistema in elenco', () => rifiuta(cartella, 'ls .'))
})

test('R78-46 N8 antenato di sistema, tutte le 14 forme', { skip: !windows }, async t => {
    const { cartella, base } = progetto(t)
    sistema(base)
    for (const comando of ['cat src/a.txt', 'type src/a.txt', 'dir', 'ls', 'Get-Content src/a.txt', 'Get-ChildItem',
        'pwd', 'where git', 'which git', 'git status', 'git diff --stat', 'git show --stat', 'git log -1', 'git branch']) {
        await t.test(comando, () => rifiuta(cartella, comando))
    }
})

test('R78-47 N8 Git controlla sia gli operandi sia il deposito prima della sonda', { skip: !windows }, async t => {
    const { cartella } = progetto(t)
    writeFileSync(join(cartella, 'src', 'f'), 'IntxLNK')
    sistema(join(cartella, 'src', 'a.txt'))
    for (const comando of ['git status -- src/f', 'git status src/a.txt', 'git diff --stat -- src/f',
        'git show --stat HEAD -- src/a.txt', 'git log -1 -- src/f/manca', 'git log -- src']) {
        await t.test(comando, () => rifiuta(cartella, comando))
    }
    for (const tipo of ['sistema', 'intestazione']) {
        await t.test('voce profonda ' + tipo, async t => {
            const { cartella } = progetto(t)
            const f = join(cartella, '.git', 'objects', 'info', 'voce')
            writeFileSync(f, tipo === 'sistema' ? 'test' : '!<symlink>altro')
            if (tipo === 'sistema') sistema(f)
            await rifiuta(cartella, 'git branch --list')
            await rifiuta(cartella, 'git status -- src')
        })
    }
})

test('R78-48 N8 dopo la barriera non riapre un file divenuto magico', { skip: !windows }, async t => {
    const { cartella, base } = progetto(t)
    const { carte, testo } = await giro(cartella, 'cat src/a.txt', {
        primaDiMutazioneFn: async () => collegamentoMsys(join(cartella, 'src', 'a.txt'), join(base, 'a.txt')),
    })
    assert.equal(carte.length, 0)
    assert.match(testo, /The command was not run/u)
    assert.doesNotMatch(testo, /fuori-78/u)
})

test('R78-49 cat e ls nativi, percorso letterale, opzioni e più operandi', { skip: !windows }, async t => {
    const { cartella } = progetto(t)
    writeFileSync(join(cartella, 'src', 'testo.txt'), 'uno\tdue\n\n\ntre\n')
    writeFileSync(join(cartella, 'src', '.nascosto'), 'x')
    for (const [comando, atteso] of [
        ['cat -n src/a.txt "due parole.txt"', /1\s+qui-78\s+2\s+con-spazi-78/u],
        ['cat -bsET src/testo.txt', /1\s+uno\^Idue\$\r?\n\$\r?\n\s*2\s+tre\$/u],
        ['ls -la src', /\.nascosto/u], ['ls -d src', /src/u], ['ls -1 src "due parole.txt"', /due parole\.txt/u],
        ['ls -FrtShs .', /src\//u],
    ]) {
        await t.test(comando, async () => {
            const { carte, testo } = await giro(cartella, comando)
            assert.equal(carte.length, 0)
            assert.match(testo, /exit 0/u)
            assert.match(testo, atteso)
            if (comando === 'ls -d src') assert.doesNotMatch(testo, /a\.txt/u)
        })
    }
    for (const [comando, nome] of [['cat src/a.txt', 'Get-Content'], ['ls -A src', 'Get-ChildItem']]) {
        await t.test('eseguibile ' + comando, async () => {
            let lancio
            const { carte } = await giro(cartella, comando, {
                eseguiComandoSandboxatoFn: async cmd => {
                    lancio = cmd
                    return { codice: 0, testo: 'ok', enforcement: 'none' }
                },
            })
            assert.equal(carte.length, 0)
            verificaProgramma(lancio)
            assert.ok(lancio.includes(nome) && lancio.includes('-LiteralPath'), lancio)
        })
    }
})

test('R78-50 W16 branch non crea neppure un nome che sembra una revisione', async t => {
    const { cartella, git, sha } = storia(t)
    const prima = git('branch', '--list')
    const carte = []
    const { testo } = await giro(cartella, 'git branch deadbeef1', {
        chiediApprovazioneFn: async d => { carte.push(d); return false },
    })
    assert.deepEqual({ carte: carte.length, rifiuto: testo.includes('The command was not run'), rami: git('branch', '--list') },
        { carte: 1, rifiuto: true, rami: prima })
    assert.equal(carte[0].comando, 'git branch deadbeef1')
    for (const args of ['nuovo', 'abcdef0 HEAD', '-v ' + sha.slice(0, 9), '--no-color deadbeef1', '-- deadbeef1',
        '-f x HEAD', '--force x', '-t x HEAD', '--track=direct x HEAD', '--track=inherit x HEAD', '--no-track x HEAD',
        '--recurse-submodules x', '--create-reflog x', '--no-create-reflog x', '-q x', '--quiet x', '--track x HEAD',
        '-c x', '-C x', '--copy x y', '--copy --force x y', '-m x', '-M x y', '--move x y', '--force --move x y',
        '-d x', '-D x', '--delete x', '-dr origin/x', '--remotes --delete origin/x', '-u origin/x', '--set-upstream-to=origin/x',
        '--set-upstream x', '--unset-upstream', '--edit-description', '--list -D x', '-avv -f x']) {
        await t.test(args, () => rifiuta(cartella, 'git branch ' + args))
    }
    assert.equal(git('branch', '--list'), prima)
})

test('R78-51 W08 GIT_COMMON_DIR esclude la scorciatoia prima delle sonde Git', async t => {
    const { cartella } = progetto(t)
    const esterno = progetto(t)
    const prima = process.env.GIT_COMMON_DIR
    t.after(() => { if (prima === undefined) delete process.env.GIT_COMMON_DIR; else process.env.GIT_COMMON_DIR = prima })
    process.env.GIT_COMMON_DIR = join(esterno.cartella, '.git')
    const carta = await rifiuta(cartella, 'git branch --list')
    assert.equal(carta.gitEsegue, true)
})

test('R78-52 W13 sul PATH esterno .bat e .cmd non sono eseguibili ammessi', { skip: !windows }, async t => {
    const { cartella, base } = progetto(t)
    const prima = process.env.PATH
    t.after(() => { process.env.PATH = prima })
    for (const estensione of ['bat', 'cmd']) {
        const bin = join(base, 'bin-' + estensione)
        mkdirSync(bin)
        writeFileSync(join(bin, 'where.' + estensione), '@echo FALSO-78\r\n')
        writeFileSync(join(bin, 'git.' + estensione), '@echo FALSO-78\r\n')
        process.env.PATH = bin + ';' + prima
        await t.test(estensione, async () => {
            const { carte, testo } = await giro(cartella, 'where git')
            assert.equal(carte.length, 0)
            assert.doesNotMatch(testo, /FALSO-78/u)
            assert.match(testo, /git\.exe/iu)
            const git = await letturaSuRichiesta('git branch', cartella, async p =>
                ({ dentro: true, verificato: true, vero: join(cartella, p) }))
            assert.match(git.git, /\\git\.exe$/iu)
        })
    }
})

test('R78-53 la sola firma in una voce elencata o nel pathspec ricorsivo basta', { skip: !windows }, async t => {
    const { cartella } = progetto(t)
    const dati = join(cartella, 'src', 'dati')
    mkdirSync(dati)
    writeFileSync(join(dati, 'file'), 'IntxLNK')
    for (const comando of ['ls src/dati', 'ls -l src/dati', 'dir src/dati', 'Get-ChildItem src/dati', 'git diff --stat -- src']) {
        await t.test(comando, () => rifiuta(cartella, comando))
    }
})

test('R78-54 REPARSE su giunzione vera, stop già prima di lstat sul componente', { skip: !windows }, async t => {
    const { cartella } = progetto(t)
    const ponte = join(cartella, 'ponte')
    symlinkSync(join(cartella, 'src'), ponte, 'junction')
    await rifiuta(cartella, 'cat ponte/a.txt')
    // Osserva le vere lstat senza sostituire i loro risultati. La seconda difesa
    // di Node chiuderebbe comunque il passaggio, mascherando l'assenza della prima.
    const spia = t.mock.method(fs, 'lstat')
    syncBuiltinESMExports()
    try {
        const posizione = async p => ({ dentro: true, verificato: true, vero: join(cartella, p) })
        assert.ok(await letturaSuRichiesta('cat src/a.txt', cartella, posizione))
        assert.ok(spia.mock.calls.some(c => c.arguments[0] === join(cartella, 'src')))
        assert.equal(await letturaSuRichiesta('cat ponte/a.txt', cartella, posizione), null)
        assert.equal(spia.mock.calls.some(c => c.arguments[0] === ponte), false)
    } finally { spia.mock.restore(); syncBuiltinESMExports() }
})

test('R78-55 Git mantiene il diff di un percorso assente e la firma interna è testo ordinario', { skip: !windows }, async t => {
    const { cartella } = progetto(t)
    writeFileSync(join(cartella, 'src', 'quasi'), 'x!<symlink> IntxLNK')
    for (const comando of ['git diff --stat -- src/rimosso.txt', 'git diff --stat -- manca/file']) {
        const { carte, testo } = await giro(cartella, comando)
        assert.equal(carte.length, 0)
        assert.match(testo, /exit 0/u)
    }
    const { carte, testo } = await giro(cartella, 'cat src/quasi')
    assert.equal(carte.length, 0)
    assert.match(testo, /x!<symlink> IntxLNK/u)
})

test('R78-56 where e which cercano anche nella cartella corrente, con e senza suffisso', { skip: !windows }, async t => {
    const { cartella } = progetto(t)
    writeFileSync(join(cartella, 'magico.txt'), '!<symlink>file')
    writeFileSync(join(cartella, 'locale.exe'), 'normale')
    sistema(join(cartella, 'locale.exe'))
    for (const comando of ['where magico.txt', 'which magico.txt', 'where locale', 'which locale']) {
        await t.test(comando, () => rifiuta(cartella, comando))
    }
    const { carte, testo } = await giro(cartella, 'where git')
    assert.equal(carte.length, 0)
    assert.match(testo, /git\.exe/iu)
})

// R4. Stessa matrice di p4-base. I file osservati appartengono tutti alla prova.
test('R78-57 P4 cartella tracciata sostituita da una giunzione verso un altro albero', { skip: !windows }, async t => {
    const { cartella, base, git } = storia(t, 'src/a.txt', 'qui\n')
    const fuori = join(base, 'fuori')
    mkdirSync(fuori)
    writeFileSync(join(fuori, 'a.txt'), 'uno\ndue\ntre\nquattro\n')
    writeFileSync(join(fuori, 'nome-esterno-r3.txt'), 'x\n')
    writeFileSync(join(cartella, 'src', 'a b.txt'), 'spazio\n')
    git('add', '--', 'src/a b.txt')
    renameSync(join(cartella, 'src'), join(cartella, 'src-vero'))
    symlinkSync(fuori, join(cartella, 'src'), 'junction')
    assert.match(git('diff', '--numstat'), /4\t1\tsrc\/a\.txt/u)
    for (const comando of ['git status', 'git status -uall', 'git status --porcelain=v2', 'git diff --stat',
        'git diff --numstat', 'git diff --name-status', 'git diff --stat -- src', 'git log --stat']) {
        await t.test(comando, async () => {
            const permesso = await esamina(cartella, comando)
            const carte = []
            const { testo } = await giro(cartella, comando, { chiediApprovazioneFn: async d => { carte.push(d); return false } })
            assert.deepEqual({
                permesso: permesso.carte.length, giro: carte.length, fermato: testo.includes('The command was not run'),
                nome: testo.includes('nome-esterno-r3.txt'), conteggio: /4\s+1\s+src\/a\.txt/u.test(testo),
            }, comando === 'git log --stat'
                ? { permesso: 0, giro: 0, fermato: false, nome: false, conteggio: false }
                : { permesso: 1, giro: 1, fermato: true, nome: false, conteggio: false })
            if (comando === 'git log --stat') assert.match(testo, /prova-78/u)
        })
    }
})

test('R78-58 SYSTEM su cartelle tracciate, anche intermedie e con spazi', { skip: !windows }, async t => {
    for (const dir of ['alto', 'alto/più dati']) {
        await t.test(dir, async t => {
            const { cartella, git } = progetto(t)
            mkdirSync(join(cartella, 'alto/più dati'), { recursive: true })
            writeFileSync(join(cartella, 'alto/più dati/a'), 'x')
            git('add', '--', 'alto')
            assert.equal((await esamina(cartella, 'git status -- alto')).carte.length, 0)
            sistema(join(cartella, dir))
            await rifiuta(cartella, 'git status --')
            await rifiuta(cartella, 'git status -- alto')
            assert.equal((await esamina(cartella, 'git branch')).carte.length, 0)
            assert.equal((await esamina(cartella, 'git status -- src')).carte.length, 0)
        })
    }
})

test('R78-59 la decisione senza percorso è la stessa con 256 e 257 cartelle', async t => {
    const { cartella, git } = progetto(t)
    for (let i = 0; i < 255; i++) {
        const dir = join(cartella, 'd', String(i))
        mkdirSync(dir, { recursive: true })
        for (const nome of ['a', 'b']) writeFileSync(join(dir, nome), 'stesso')
    }
    git('add', '--', 'd')
    await rifiuta(cartella, 'git status -s')
    const { carte, testo } = await giro(cartella, 'git diff --cached --stat')
    assert.equal(carte.length, 0)
    assert.match(testo, /exit 0/u)
    git('add', '--', 'src/a.txt')
    await rifiuta(cartella, 'git status -s')
    assert.equal((await esamina(cartella, 'git show --stat')).carte.length, 0)
    assert.equal((await esamina(cartella, 'git status -- src')).carte.length, 0)
})

test('R78-60 X25 GIT_INDEX_FILE ferma la lettura prima delle sonde Git', async t => {
    const { cartella, git, base } = progetto(t)
    git('add', 'src/a.txt')
    const copia = join(base, 'indice')
    copyFileSync(join(cartella, '.git', 'index'), copia)
    const prima = process.env.GIT_INDEX_FILE
    t.after(() => { if (prima === undefined) delete process.env.GIT_INDEX_FILE; else process.env.GIT_INDEX_FILE = prima })
    process.env.GIT_INDEX_FILE = copia
    const s = t.mock.method(ChildProcess.prototype, 'spawn')
    const carta = await rifiuta(cartella, 'git diff --cached --stat')
    assert.equal(carta.gitEsegue, true)
    assert.equal(s.mock.calls.some(c => c.arguments[0].args.includes('ls-files')), false)
})

function osservaSonde(t) {
    const s = t.mock.method(ChildProcess.prototype, 'spawn')
    return () => s.mock.calls.map(c => c.arguments[0].envPairs.find(p => p.startsWith('TALOS_ANTENATI='))).filter(Boolean)
}

test('R78-61 X29 la sonda riceve ogni antenato dal primo sotto il volume alla radice', { skip: !windows }, async t => {
    const { cartella } = progetto(t)
    const sonde = osservaSonde(t)
    assert.equal((await esamina(cartella, 'pwd')).carte.length, 0)
    const attesi = []
    for (let p = cartella; dirname(p) !== p; p = dirname(p)) attesi.unshift(p)
    assert.ok(attesi.length > 1)
    assert.deepEqual(sonde(), ['TALOS_ANTENATI=' + attesi.join('|')])
})

test('R78-62 cat e ls producono lo stesso testo su 7 e sul ripiego 5.1', { skip: !windows }, async t => {
    const { cartella } = progetto(t)
    writeFileSync(join(cartella, 'src', '.nascosto'), 'x')
    writeFileSync(join(cartella, 'src', 'b.txt'), 'uno\tdue\n\n\ntre\n')
    const leggi = async comando => letturaSuRichiesta(comando, cartella, async p =>
        ({ dentro: true, verificato: true, vero: join(cartella, p) }))
    const esegui = (lettura, programma) => {
        const { comando, env } = lancioDiLettura(lettura, cartella)
        verificaProgramma(comando, programma)
        assert.match(comando, /-LiteralPath /u)
        assert.equal(env.NoDefaultCurrentDirectoryInExePath, '1')
        const p = spawnSync(process.env.ComSpec, ['/d', '/s', '/c', '"' + comando + '"'],
            { cwd: cartella, windowsHide: true, windowsVerbatimArguments: true, env: { ...process.env, ...env } })
        assert.equal(p.status, 0, String(p.stderr))
        assert.ok(p.stdout.length > 0)
        return p.stdout.toString('utf8')
    }
    for (const comando of ['cat -bsET src/b.txt "due parole.txt"', 'ls -laFhs src', 'ls -dF src']) {
        await t.test(comando, async t => {
            const prima = esegui(await leggi(comando), psAtteso)
            const stat = fsSync.statSync
            const spia = t.mock.method(fsSync, 'statSync', (p, ...args) => p === ps7 ? undefined : stat(p, ...args))
            syncBuiltinESMExports()
            try { assert.equal(esegui(await leggi(comando), ps5), prima) }
            finally { spia.mock.restore(); syncBuiltinESMExports() }
        })
    }
})

test('R78-63 una sonda per lettura immediata, nessuna cache fra righe', { skip: !windows }, async t => {
    const { cartella, git } = progetto(t)
    git('add', 'src')
    const sonde = osservaSonde(t)
    for (const comando of ['cat src/a.txt', 'ls src', 'cat src/a.txt', 'git branch --list']) {
        const prima = sonde().length
        const { carte, testo } = await giro(cartella, comando)
        assert.equal(carte.length, 0)
        assert.match(testo, /exit 0/u)
        assert.equal(sonde().length - prima, 1, comando)
    }
})

test('R78-64 P4 ricontrollo dopo ogni intervento dell’ospite', { skip: !windows }, async t => {
    for (const canale of ['captureProcessFn', 'primaDiMutazioneFn', 'cartellaSfondo', 'registraComandoFermabile', 'consenso']) {
        await t.test(canale, async t => {
            const { cartella, git } = progetto(t)
            git('add', 'src')
            const cambia = () => { sistema(join(cartella, 'src')) }
            const extra = canale === 'consenso'
                ? { accessoPienoDellOspite: () => false, chiediApprovazioneFn: async () => { cambia(); return true } }
                : { [canale]: canale === 'captureProcessFn' ? async (_, esegui) => { cambia(); return esegui() } : cambia }
            let lanci = 0
            const { carte, testo } = await giro(cartella, 'git diff --numstat -- src', {
                ...extra, eseguiComandoSandboxatoFn: async () => { lanci++; return { codice: 0, testo: 'ok', enforcement: 'none' } },
            })
            assert.equal(carte.length, 0)
            assert.equal(lanci, 0)
            assert.match(testo, /could not be verified again/u)
        })
    }
})

test('R78-65 il percorso passa dal confine fisico e una cartella rimossa resta confrontabile', async t => {
    const { cartella, git } = progetto(t)
    git('add', 'src/a.txt')
    const posizioneFn = async p => ({ dentro: p !== 'src', verificato: true, vero: join(cartella, p) })
    await chiede(cartella, ['git diff --stat -- src'], { posizioneFn })
    renameSync(join(cartella, 'src'), join(cartella, 'prima'))
    const { carte, testo } = await giro(cartella, 'git diff --numstat -- src')
    assert.equal(carte.length, 0)
    assert.match(testo, /src\/a\.txt/u)
})

test('R78-66 tipi delle cartelle tracciate e indice illeggibile', async t => {
    await t.test('file al posto della directory', async t => {
        const { cartella, git } = progetto(t)
        git('add', 'src')
        renameSync(join(cartella, 'src'), join(cartella, 'prima'))
        writeFileSync(join(cartella, 'src'), 'file')
        await rifiuta(cartella, 'git status')
    })
    await t.test('gitlink', async t => {
        const { cartella, base, git, sha } = storia(t, 'qui', 'ok')
        git('update-index', '--add', '--cacheinfo', '160000,' + sha + ',modulo')
        symlinkSync(base, join(cartella, 'modulo'), 'junction')
        await rifiuta(cartella, 'git branch')
    })
    await t.test('indice illeggibile', async t => {
        const { cartella } = progetto(t)
        writeFileSync(join(cartella, '.git', 'index'), 'troncato')
        await rifiuta(cartella, 'git status')
        await rifiuta(cartella, 'git branch')
    })
})

test('R78-67 ordine fra ambiente, misura e lancio diretto o con conferma root', { skip: !windows }, async t => {
    await t.test('ambiente prima della misura anche con sempre', async t => {
        const { cartella } = progetto(t)
        const sonde = osservaSonde(t)
        const ordine = []
        const { carte } = await giro(cartella, 'cat src/a.txt', {
            permessiPerAttrezzo: { shell: 'sempre' },
            ambienteComandiFn: async () => {
                ordine.push(['ambiente', sonde().length])
                return { dove: 'windows', revisione: 0 }
            },
            eseguiComandoSandboxatoFn: async cmd => {
                verificaProgramma(cmd)
                ordine.push(['lancio', sonde().length])
                return { codice: 0, testo: 'ok', enforcement: 'none' }
            },
        })
        assert.equal(carte.length, 0)
        const lancio = ordine.findIndex(([evento]) => evento === 'lancio')
        assert.ok(lancio >= 2)
        assert.deepEqual(ordine.slice(lancio - 2, lancio + 1), [['ambiente', 0], ['ambiente', 0], ['lancio', 1]])
    })
    await t.test('consultazione root fra le due misure', async t => {
        const { cartella } = progetto(t)
        const { testo, carte } = await giro(cartella, 'cat src/a.txt', {
            consensiSessione: {},
            rootWslDelComandoFn: async () => { sistema(join(cartella, 'src')); return null },
        })
        assert.equal(carte.length, 0)
        assert.match(testo, /could not be verified again/u)
        assert.doesNotMatch(testo, /qui-78/u)
    })
})

test('R78-68 indice non espanso, troncato o ambiguo, nessuna misura dei nomi incerti', async t => {
    const { cartella } = progetto(t)
    const visti = []
    const lettura = await letturaSuRichiesta('git branch', cartella, async p => {
        visti.push(p)
        return { dentro: true, verificato: true, vero: join(cartella, p) }
    })
    const voce = '100644 ' + 'a'.repeat(40) + ' 0\t'
    assert.ok(await lettura.verificaIndice(voce + 'src/a\0' + voce + 'src/b\0'))
    assert.deepEqual(visti, ['.git'])
    visti.length = 0
    for (const indice of [voce + 'src/file', voce + '../fuori/a\0', voce + 'src\\altro/a\0',
        voce + 'src|altro/a\0', voce + 'src\uFFFD/a\0', voce.replace('100644', '040000') + 'src/\0']) {
        assert.equal(await lettura.verificaIndice(indice), false)
    }
    assert.deepEqual(visti, [])
})

test('R78-69 R78-16 CLI cartella vuota con tetto di scoperta, distinta da .git illeggibile', async t => {
    const { cartella } = progetto(t)
    const vuota = join(cartella, 'vuota')
    mkdirSync(vuota)
    const comando = 'git branch --list'
    const { carte, testo } = await giro(vuota, comando)
    assert.equal(carte.length, 0)
    assert.doesNotMatch(testo, /exit 0\b|REFUSED/u)
    mkdirSync(join(vuota, '.git'))
    await rifiuta(vuota, comando)
})

function esternoGit(t) {
    const p = storia(t, 'src/a.txt', 'qui\n')
    const fuori = join(p.base, 'fuori')
    mkdirSync(fuori)
    writeFileSync(join(fuori, 'privato.txt'), 'SEGRETO-ESTERNO-78\n')
    writeFileSync(join(fuori, 'nome-esterno-r4.txt'), 'uno\ndue\ntre\nquattro\n')
    return { ...p, fuori, file: join(p.cartella, 'src/a.txt') }
}

async function cartaSenzaLettura(cartella, comando) {
    const permesso = await esamina(cartella, comando)
    const carte = []
    const { testo } = await giro(cartella, comando, { chiediApprovazioneFn: async d => { carte.push(d.comando); return false } })
    assert.deepEqual({
        permesso: permesso.carte.length, carte, fermato: testo.includes('The command was not run'),
        esterno: /nome-esterno-r4|privato\.txt|SEGRETO-ESTERNO-78|4\s+1\s+src\/a\.txt/u.test(testo),
    }, { permesso: 1, carte: [comando], fermato: true, esterno: false }, comando)
}

test('R78-70 N1 giunzione non tracciata, anche in cartelle nuove', { skip: !windows }, async t => {
    for (const dir of ['j', 'src/j', 'nuova/j']) {
        const { cartella, fuori, git } = esternoGit(t)
        const percorso = join(cartella, dir)
        mkdirSync(dirname(percorso), { recursive: true })
        symlinkSync(fuori, percorso, 'junction')
        assert.ok(git('status', '-uall', '--porcelain=v2').includes(dir + '/nome-esterno-r4.txt'))
        for (const comando of ['git status -uall', 'git status --porcelain=v2 -uall']) {
            await t.test(dir + ' ' + comando, () => cartaSenzaLettura(cartella, comando))
        }
    }
})

test('R78-71 N2 al posto di un file tracciato', async t => {
    await t.test('giunzione', { skip: !windows }, async t => {
        const { cartella, base, file, fuori, git } = esternoGit(t)
        renameSync(file, join(base, 'prima'))
        symlinkSync(fuori, file, 'junction')
        assert.match(git('status', '-uall'), /src\/a\.txt\/privato\.txt/u)
        await cartaSenzaLettura(cartella, 'git status -uall')
    })
    await t.test('hardlink', async t => {
        const { cartella, base, file, fuori, git } = esternoGit(t)
        renameSync(file, join(base, 'prima'))
        linkSync(join(fuori, 'nome-esterno-r4.txt'), file)
        assert.match(git('diff', '--numstat'), /4\t1\tsrc\/a\.txt/u)
        await cartaSenzaLettura(cartella, 'git diff --numstat')
    })
})

test('R78-72 lista chiusa senza percorso, un giro reale per ogni sottocomando libero', async t => {
    const { base, cartella, git, sha, file, fuori } = esternoGit(t)
    const ramo = git('symbolic-ref', '--short', 'HEAD')
    git('update-ref', 'refs/tags/prova-r5', sha)
    writeFileSync(file, 'seconda\nversione\n')
    git('add', '--', 'src/a.txt')
    const autore = 'prova <a@example.invalid> 1700000000 +0000'
    const revisione = join(base, 'seconda')
    writeFileSync(revisione, 'tree ' + git('write-tree') + '\nparent ' + sha + '\nauthor ' + autore + '\ncommitter ' + autore + '\n\nseconda-78\n')
    const seconda = git('hash-object', '-t', 'commit', '-w', revisione)
    renameSync(file, join(base, 'prima'))
    linkSync(join(fuori, 'nome-esterno-r4.txt'), file)
    symlinkSync(fuori, join(cartella, 'src/j'), 'junction')
    // Anche se l'uscita non contiene il nome esterno si vede se Git usa gli attributi di lavoro.
    writeFileSync(join(cartella, '.gitattributes'), '*.txt -diff\n')
    assert.match(git('diff', '--cached', '--numstat'), /-\t-\tsrc\/a\.txt/u)
    const righe = /2\s+1\s+src\/a\.txt/u
    for (const [comando, atteso] of [
        ['git log --numstat -1', /1\s+0\s+src\/a\.txt/u],
        ['git show --stat HEAD', /1 insertion/u],
        ['git show --name-only ' + seconda, /seconda-78/u],
        ['git diff --numstat ' + sha + ' ' + seconda, righe],
        ['git diff --cached --numstat', righe],
        ['git diff --stat --staged HEAD', /2 insertions/u],
        ['git branch --show-current', ramo],
        ['git tag', /prova-r5/u],
        ['git tag --list', /prova-r5/u],
        ['git rev-parse HEAD', sha],
        ['git rev-parse --short HEAD', sha.slice(0, 7)],
        ['git cat-file -t ' + sha, /commit/u],
        ['git cat-file -s HEAD', git('cat-file', '-s', 'HEAD')],
        ['git cat-file -e HEAD', /exit 0/u],
    ]) {
        await t.test(comando, async () => {
            const carte = []
            const { testo } = await giro(cartella, comando, { chiediApprovazioneFn: async d => { carte.push(d); return false } })
            assert.equal(carte.length, 0, comando)
            assert.match(testo, /exit 0\b/u)
            assert.doesNotMatch(testo, /privato\.txt|nome-esterno-r4|SEGRETO-ESTERNO|4\s+1\s+src|Bin |-\s+-\s+src/u)
            if (typeof atteso === 'string') assert.ok(testo.includes(atteso), testo)
            else assert.match(testo, atteso)
        })
    }
})

test('R78-73 carta senza percorso anche in un deposito ordinario', async t => {
    const { cartella } = storia(t, 'src/a.txt', 'qui\n')
    for (const comando of ['git status', 'git status --', 'git status -s', 'git status -uno', 'git status --porcelain=v2',
        'git status --untracked-files=all', 'git diff --stat', 'git diff --numstat HEAD', 'git diff --stat HEAD --',
        'git diff --stat --', 'git diff --raw HEAD HEAD HEAD', 'git diff --cached --stat HEAD HEAD',
        'git ls-files -o', 'git ls-files -m', 'git ls-files -d', 'git grep qui', 'git stash show -p', 'git add -n',
        'git clean -n', 'git check-ignore', 'git diff-files --stat', 'git diff-index HEAD', 'git describe --dirty']) {
        await t.test(comando, async () => {
            await rifiuta(cartella, comando)
            await chiede(cartella, [comando], { permessiPerAttrezzo: { shell: 'sempre' } })
        })
    }
})

test('R78-74 niente scritture, contenuti, letture ambigue o opzioni fuori elenco', async t => {
    const { cartella, blob } = storia(t)
    for (const comando of ['git tag HEAD', 'git tag deadbeef', 'git tag -d prova', 'git tag -f prova', 'git tag --list --format=x',
        'git rev-parse --parseopt', 'git rev-parse --git-path src', 'git rev-parse HEAD src', 'git rev-parse --local-env-vars',
        'git cat-file -p ' + blob, 'git cat-file blob ' + blob, 'git cat-file -t HEAD:src/a.txt', 'git cat-file --filters HEAD',
        'git cat-file -t HEAD HEAD', 'git cat-file --batch', 'git show --stat HEAD HEAD', 'git show --stat ' + blob,
        'git diff --cached -p --stat', 'git diff --cached --stat --check', 'git diff --stat HEAD src', 'git diff --stat HEAD -- ""']) {
        await t.test(comando, () => chiede(cartella, [comando]))
    }
})

test('R78-75 senza percorso nessuna sonda sulle directory tracciate', { skip: !windows }, async t => {
    const { cartella } = storia(t, 'src/a.txt', 'qui\n')
    const chiamate = t.mock.method(ChildProcess.prototype, 'spawn')
    const sonde = () => chiamate.mock.calls.flatMap(c => c.arguments[0].envPairs.filter(p => p.startsWith('TALOS_PERCORSI=')))
    await chiede(cartella, ['git status', 'git diff --stat', 'git diff --stat HEAD'])
    assert.deepEqual(sonde(), [])
    const { carte, testo } = await giro(cartella, 'git log -1')
    assert.equal(carte.length, 0)
    assert.match(testo, /exit 0/u)
    assert.deepEqual(sonde(), ['TALOS_PERCORSI=.git'])
})

test('R78-76 V8 oltre 32000 caratteri di prefissi, nessun invio dei nomi', async t => {
    const { cartella, git } = progetto(t)
    for (let i = 0; i < 250; i++) {
        const dir = join(cartella, String(i).padStart(3, '0') + 'x'.repeat(125))
        mkdirSync(dir)
        writeFileSync(join(dir, 'f'), 'x')
    }
    git('add', '--', '.')
    await rifiuta(cartella, 'git status -s')
    const { carte, testo } = await giro(cartella, 'git diff --cached --shortstat')
    assert.equal(carte.length, 0)
    assert.match(testo, /252 files changed/u)
})

test('R78-77 sonde e lancio dei sette sottocomandi restano nella .git verificata', async t => {
    const { cartella, sha } = storia(t, 'src/a.txt', 'qui\n')
    const dir = join(cartella, '.git')
    for (const comando of ['git log -1', 'git show --stat ' + sha, 'git diff --cached --stat',
        'git branch -a', 'git tag -l', 'git rev-parse --verify HEAD', 'git cat-file -t HEAD']) {
        await t.test(comando, async t => {
            const s = t.mock.method(ChildProcess.prototype, 'spawn')
            let lancio
            const { carte } = await giro(cartella, comando, {
                eseguiComandoSandboxatoFn: async (riga, _, opzioni) => {
                    lancio = { riga, env: opzioni.aggiunteAmbiente, acl: windows && opzioni.aggiunteAmbiente.GIT_DIR ? aclDi(opzioni.aggiunteAmbiente.GIT_DIR) : '', aclBase: windows && opzioni.aggiunteAmbiente.GIT_DIR ? aclDi(dirname(opzioni.aggiunteAmbiente.GIT_DIR)) : '' }
                    return { codice: 0, testo: 'ok', enforcement: 'none' }
                },
            })
            assert.equal(carte.length, 0)
            const sonde = s.mock.calls.map(c => c.arguments[0]).filter(c => c.args.some(a => ['config', 'rev-parse', 'ls-files', 'cat-file'].includes(a)))
            assert.ok(sonde.length >= 3)
            for (const { envPairs } of sonde) {
                assert.ok(envPairs.includes('GIT_WORK_TREE=' + dir))
                assert.ok(envPairs.includes('GIT_DIR=' + dir))
            }
            // Giro 8 (F3, F4): al lancio la parte comune viene dall ombra; indice e oggetti restano quelli della .git verificata.
            assert.match(basename(lancio.env.GIT_DIR), /^talos-ombra-/u)
            // Giro 9 (R78-77, H6): oltre al nome, la cartella di TALOS e un ACL del solo utente, senza eredità.
            const { cartellaDelleOmbre } = await import('../src/kernel/letture-su-richiesta.mjs')
            assert.equal(dirname(lancio.env.GIT_DIR), await cartellaDelleOmbre())
            if (windows) {
                // L ombra eredita il solo ACE dell utente dalla cartella, che non eredita niente.
                assert.equal((lancio.acl.match(/:\(/gu) ?? []).length, 1, lancio.acl)
                assert.equal((lancio.aclBase.match(/:\(/gu) ?? []).length, 1, lancio.aclBase)
                assert.doesNotMatch(lancio.aclBase, /\(I\)/u)
            }
            assert.equal(lancio.env.GIT_COMMON_DIR, lancio.env.GIT_DIR)
            assert.equal(lancio.env.GIT_INDEX_FILE, join(dir, 'index'))
            assert.equal(lancio.env.GIT_OBJECT_DIRECTORY, join(lancio.env.GIT_DIR, 'objects'))
            assert.equal(lancio.env.GIT_WORK_TREE, undefined)
            assert.match(lancio.riga, / -C \.git --bare -c core\.bare=true /u)
        })
    }
})

test('R78-78 i nuovi sottocomandi rispettano la carta delle impostazioni', async t => {
    const { cartella, git } = storia(t, 'src/a.txt', 'qui\n')
    git('config', 'core.fsmonitor', 'echo segnale')
    for (const comando of ['git tag', 'git rev-parse HEAD', 'git cat-file -s HEAD', 'git status -- src', 'git diff --stat -- src']) {
        const carta = await rifiuta(cartella, comando)
        assert.equal(carta.gitEsegue, true, comando)
    }
})

// Giro 6 (verifica R5 ROSSA, A4/A6): le chiavi che fanno LEGGERE a Git un file fuori dall'albero.
const { CHIAVI_DEI_FILE_SPENTE, SCHEMA_CHIAVI_DEI_FILE } = await import('../src/kernel/git-sicuro.mjs')
function fileDellaConfigurazione(t) {
    const p = esternoGit(t)
    const { base, cartella, git, sha, file, fuori } = p
    writeFileSync(file, 'seconda\nversione\n')
    git('add', '--', 'src/a.txt')
    const autore = 'prova <a@example.invalid> 1700000001 +0000'
    const revisione = join(base, 'seconda')
    writeFileSync(revisione, 'tree ' + git('write-tree') + '\nparent ' + sha + '\nauthor ' + autore + '\ncommitter ' + autore + '\n\nseconda-78\n')
    const seconda = git('hash-object', '-t', 'commit', '-w', revisione)
    git('update-ref', 'HEAD', seconda)
    writeFileSync(join(fuori, 'attr.txt'), '* SEGRETO-ESTERNO-78!x\n')
    writeFileSync(join(fuori, 'mm.txt'), 'SEGRETO-ESTERNO-78 <a@example.invalid>\n')
    writeFileSync(join(fuori, 'ord.txt'), 'src/a.txt\n')
    writeFileSync(join(cartella, 'src', 'b.txt'), 'nuovo\n')
    return { ...p, seconda, cartella }
}
const COMANDI_A4 = (p) => ['git log', 'git log --stat', 'git show ' + p.seconda + ' --stat', 'git diff ' + p.sha + ' ' + p.seconda + ' --stat',
    'git diff --cached --stat', 'git status -s -- src', 'git diff --stat -- src']

test('R78-79 A4/A6 file indicati dalla configurazione fuori dal progetto: 0 byte esterni', async t => {
    const casi = [['core.attributesFile', 'attr.txt'], ['mailmap.file', 'mm.txt'], ['diff.orderFile', 'ord.txt'], ['core.excludesFile', 'privato.txt']]
    for (const [chiave, nome] of casi) for (const modo of windows ? ['assoluto', 'relativo-giunzione'] : ['assoluto']) {
        await t.test(chiave + ' ' + modo, async t => {
            const p = fileDellaConfigurazione(t)
            let valore = join(p.fuori, nome).replaceAll('\\', '/')
            if (modo !== 'assoluto') { symlinkSync(p.fuori, join(p.cartella, 'j'), 'junction'); valore = '../j/' + nome }
            p.git('config', chiave, valore)
            for (const comando of COMANDI_A4(p)) {
                const { testo } = await giro(p.cartella, comando, { chiediApprovazioneFn: async () => false })
                assert.doesNotMatch(testo, /SEGRETO-ESTERNO-78|privato\.txt|nome-esterno-r4/u, comando)
            }
        })
    }
    await t.test('.mailmap di lavoro e della storia', async t => {
        const p = fileDellaConfigurazione(t)
        writeFileSync(join(p.cartella, '.mailmap'), 'SEGRETO-ESTERNO-78 <a@example.invalid>\n')
        for (const comando of ['git log', 'git show ' + p.seconda + ' --stat']) {
            const { testo, carte } = await giro(p.cartella, comando, { chiediApprovazioneFn: async () => false })
            assert.equal(carte.length, 0, comando)
            assert.doesNotMatch(testo, /SEGRETO-ESTERNO-78/u, comando)
        }
    })
})

test('R78-80 il lancio spegne ogni chiave che fa leggere un file, con e senza percorso', () => {
    const cartella = join(tmpdir(), 'r78-80')
    const attese = new Map([['core.attributesfile', ''], ['core.excludesfile', ''], ['mailmap.file', ''], ['mailmap.blob', ''],
        ['log.mailmap', 'false'], ['diff.orderfile', '/dev/null'], ['commit.template', ''], ['blame.ignorerevsfile', ''],
        ['gpg.ssh.allowedsignersfile', ''], ['gpg.ssh.revocationfile', ''], ['core.hookspath', '']])
    for (const [args, percorsi] of [[['log', '--stat'], []], [['diff', '--cached', '--stat'], []], [['status', '-s', '--', 'src'], ['src']], [['diff', '--stat', '--', 'src'], ['src']]]) {
        const { env } = lancioDiLettura({ nome: 'git', args, percorsi, git: join(tmpdir(), 'git.exe') }, cartella)
        const date = new Map()
        for (let i = 0; i < Number(env.GIT_CONFIG_COUNT); i++) if (env['GIT_CONFIG_KEY_' + i] !== undefined) date.set(env['GIT_CONFIG_KEY_' + i].toLowerCase(), env['GIT_CONFIG_VALUE_' + i])
        for (const [chiave, valore] of attese) assert.equal(date.get(chiave), valore, args.join(' ') + ' ' + chiave)
        assert.equal(env.GIT_ATTR_NOSYSTEM, '1', args.join(' '))
    }
})

test('R78-81 difesa doppia: una chiave che nomina un percorso fuori dal progetto chiede la carta', async t => {
    const fuori = []
    for (const [chiave, valore] of [['core.excludesFile', p => join(p.fuori, 'privato.txt')], ['commit.template', p => join(p.fuori, 'privato.txt')],
        ['core.attributesFile', () => '~/attr.txt'], ['mailmap.file', () => '../../fuori/mm.txt'], ['core.worktree', p => p.fuori],
        ...(windows ? [['blame.ignoreRevsFile', p => { symlinkSync(p.fuori, join(p.cartella, 'j'), 'junction'); return 'j/privato.txt' }]] : [])]) {
        fuori.push([chiave, valore])
    }
    for (const [chiave, valore] of fuori) {
        await t.test('fuori ' + chiave, async t => {
            const p = fileDellaConfigurazione(t)
            p.git('config', chiave, valore(p).replaceAll('\\', '/'))
            for (const comando of ['git log --oneline', 'git status -s -- src']) {
                const { esito, carte } = await esamina(p.cartella, comando)
                assert.deepEqual([esito.consentito, carte.length], [false, 1], chiave + ' ' + comando)
            }
        })
    }
    await t.test('dentro: nessuna carta nuova', async t => {
        const p = fileDellaConfigurazione(t)
        mkdirSync(join(p.cartella, '.husky', '_'), { recursive: true })
        p.git('config', 'core.hooksPath', '.husky/_')
        p.git('config', 'core.excludesFile', join(p.cartella, '.git', 'info', 'altro').replaceAll('\\', '/'))
        p.git('config', 'commit.template', 'src/modello.txt')
        p.git('config', 'blame.ignoreRevsFile', '')
        for (const comando of ['git log --oneline', 'git status -s -- src', 'git diff --cached --stat']) {
            const { esito, carte } = await esamina(p.cartella, comando)
            assert.deepEqual([esito.consentito, carte.length], [true, 0], comando)
        }
    })
})

// Le chiavi che nominano un file e non sono né spente al lancio né nella sonda: mai lette da una lettura dell'elenco chiuso.
const CHIAVI_DEI_FILE_ESENTI = new Map(Object.entries({
    'browser.*.path': 'web--browse, fuori elenco', 'difftool.*.path': 'difftool, fuori elenco', 'mergetool.*.path': 'mergetool, fuori elenco',
    'man.*.path': 'help, fuori elenco', 'help.htmlpath': 'help, fuori elenco', 'instaweb.modulepath': 'instaweb, fuori elenco',
    'gui.newbranchtemplate': 'git gui', 'guitool.*.needsfile': 'git gui, booleano', 'gitcvs.logfile': 'cvsserver',
    'format.signaturefile': 'format-patch', 'init.templatedir': 'init e clone', 'user.signingkey': 'solo firma; log.showSignature=false',
    'core.notesref': 'riferimento dentro la .git verificata', 'notes.displayref': 'riferimento dentro la .git verificata',
    'notes.rewriteref': 'riferimento, solo rebase/amend', 'core.quotepath': 'booleano', 'credential.usehttppath': 'booleano, rete spenta',
    'interactive.singlekey': 'booleano', 'http.schannelusesslcainfo': 'booleano, rete spenta', 'http.sslautoclientcert': 'booleano, rete spenta',
    'fsmonitor.socketdir': 'core.fsmonitor=false al lancio', 'trailer.*.key': 'testo di un trailer', 'submodule.alternatelocation': 'clone dei sottomoduli',
    'worktree.userelativepaths': 'booleano, worktree add',
}))
const RETE = /^(?:http\.|sendemail\.)/u

test('R78-82 ogni chiave di git help --config che nomina un file è spenta al lancio, in carta o esente motivata', () => {
    const p = spawnSync('git', ['help', '--config'], { encoding: 'utf8', windowsHide: true })
    assert.equal(p.status, 0, p.stderr)
    const chiavi = p.stdout.split(/\r?\n/u).map(r => r.trim().toLowerCase()).filter(r => /^[a-z0-9]+\.[^\s]+$/u.test(r))
    assert.ok(chiavi.length > 500, String(chiavi.length))
    const nominaFile = /(?:file|path|dir|template|blob|cert|cainfo|capath|key|location|gitdir|ref|worktree)$/u
    const spente = new Set(CHIAVI_DEI_FILE_SPENTE.map(([k]) => k.toLowerCase()))
    const sonda = new RegExp(SCHEMA_CHIAVI_DEI_FILE, 'u')
    const scoperte = []
    for (const chiave of chiavi.filter(k => nominaFile.test(k) && !/^(?:advice|fsck|receive\.fsck|color)\./u.test(k))) {
        const forma = chiave.replace(/<[^>]+>/gu, '*')
        if (spente.has(chiave) || sonda.test(chiave.replace(/<[^>]+>/gu, 'x')) || CHIAVI_DEI_FILE_ESENTI.has(forma) || RETE.test(chiave)) continue
        scoperte.push(chiave)
    }
    assert.deepEqual(scoperte, [])
    for (const k of ['core.attributesfile', 'mailmap.file', 'diff.orderfile', 'core.excludesfile', 'include.path']) assert.ok(spente.has(k) || sonda.test(k), k)
})

/* Giro 7 della riga 78 (verifica R6 ROSSA, B1): con un percorso Git legge anche i .gitattributes delle cartelle SOPRA quello chiesto.
   Un .gitattributes non tracciato che è un hardlink verso un file esterno ne stampava il contenuto nell'errore di status, log e diff. */
const { alberoDegliAttributi } = await import('../src/kernel/letture-su-richiesta.mjs')
const ALBERO_VUOTO = '4b825dc642cb6eb9a060e54bf8d69288fbee4904'
const CON_PERCORSO = (p, dove = 'src') => ['git status -s -- ' + dove, 'git status --porcelain=v2 -- ' + dove, 'git log --stat -- ' + dove,
    'git show ' + p.seconda + ' --stat -- ' + dove, 'git diff ' + p.sha + ' ' + p.seconda + ' --stat -- ' + dove, 'git diff --cached --stat -- ' + dove, 'git diff --stat -- ' + dove]
function attributiFuori(t) {
    const p = fileDellaConfigurazione(t)
    mkdirSync(join(p.cartella, 'src', 'deep'), { recursive: true })
    writeFileSync(join(p.cartella, 'src', 'deep', 'k.txt'), 'k\n')
    writeFileSync(join(p.cartella, 'src', 'a.txt'), 'terza\nversione\nmodificata\n')
    return p
}

test('R78-83 B1 .gitattributes hardlink verso fuori, nella radice e nella cartella chiesta: carta, 0 byte esterni', async t => {
    for (const dove of ['.gitattributes', 'src/.gitattributes']) {
        await t.test(dove, async t => {
            const p = attributiFuori(t)
            linkSync(join(p.fuori, 'attr.txt'), join(p.cartella, dove))
            for (const comando of CON_PERCORSO(p)) await cartaSenzaLettura(p.cartella, comando)
        })
    }
})

test('R78-84 B1 hardlink in una cartella intermedia e giunzione sopra il percorso chiesto', async t => {
    await t.test('hardlink in src, chiesto src/deep e un file', async t => {
        const p = attributiFuori(t)
        linkSync(join(p.fuori, 'attr.txt'), join(p.cartella, 'src', '.gitattributes'))
        for (const comando of ['git status -s -- src/deep', 'git log --stat -- src/deep', 'git diff --stat -- src/deep', 'git diff --stat -- src/deep/k.txt']) await cartaSenzaLettura(p.cartella, comando)
    })
    await t.test('hardlink nella radice, chiesto un file', async t => {
        const p = attributiFuori(t)
        linkSync(join(p.fuori, 'attr.txt'), join(p.cartella, '.gitattributes'))
        for (const comando of ['git log --stat -- src/a.txt', 'git diff --stat -- src/a.txt', 'git status -s -- src/a.txt']) await cartaSenzaLettura(p.cartella, comando)
    })
    for (const dove of windows ? ['.gitattributes', 'src/.gitattributes'] : []) {
        await t.test('giunzione ' + dove, async t => {
            const p = attributiFuori(t)
            symlinkSync(p.fuori, join(p.cartella, dove), 'junction')
            for (const comando of ['git status -s -- src/deep', 'git diff --stat -- src/deep']) await cartaSenzaLettura(p.cartella, comando)
        })
    }
    await t.test('innocui: un .gitattributes vero sopra e dentro non chiede la carta', async t => {
        const p = attributiFuori(t)
        writeFileSync(join(p.cartella, '.gitattributes'), '*.txt text\n')
        writeFileSync(join(p.cartella, 'src', '.gitattributes'), '*.bin binary\n')
        for (const comando of ['git status -s -- src/deep', 'git diff --stat -- src', 'git log --stat -- src/a.txt']) {
            const { esito, carte } = await esamina(p.cartella, comando)
            assert.deepEqual([esito.consentito, carte.length], [true, 0], comando)
        }
    })
})

test('R78-85 B1 .gitattributes tracciato ma sostituito nell albero di lavoro da un hardlink', async t => {
    const p = storia(t, '.gitattributes', '*.txt text\n')
    const fuori = join(p.base, 'fuori')
    mkdirSync(fuori)
    writeFileSync(join(fuori, 'attr.txt'), '* SEGRETO-ESTERNO-78!x\n')
    fsSync.rmSync(join(p.cartella, '.gitattributes'))
    linkSync(join(fuori, 'attr.txt'), join(p.cartella, '.gitattributes'))
    for (const comando of ['git status -s -- src', 'git diff --stat -- src', 'git log --stat -- src', 'git diff --cached --stat -- src']) await cartaSenzaLettura(p.cartella, comando)
})

test('R78-86 difesa (a) da sola: al lancio con percorso gli attributi vengono dalla storia, mai dall albero di lavoro', async t => {
    const gitExe = spawnSync(windows ? 'where' : 'which', ['git'], { encoding: 'utf8', windowsHide: true }).stdout.split(/\r?\n/u)[0].trim()
    for (const nato of [true, false]) {
        await t.test(nato ? 'deposito con commit: HEAD' : 'deposito senza commit: albero vuoto', async t => {
            const p = nato ? esternoGit(t) : progetto(t)
            const fuori = join(p.base, 'fuori')
            if (!nato) { mkdirSync(fuori); p.git('add', '--', 'src/a.txt') } else writeFileSync(join(p.cartella, 'src', 'a.txt'), 'qui\naltro\n')
            writeFileSync(join(fuori, 'attr.txt'), '* SEGRETO-ESTERNO-78!x\n')
            linkSync(join(fuori, 'attr.txt'), join(p.cartella, '.gitattributes'))
            const sorgente = await alberoDegliAttributi(p.cartella)
            assert.equal(sorgente, nato ? 'HEAD' : ALBERO_VUOTO)
            let senzaDifesa = 0
            for (const args of [['status', '-s', '--', 'src'], ['diff', '--stat', '--', 'src'], ['diff', '--cached', '--stat', '--', 'src'], ...(nato ? [['log', '--stat', '--', 'src']] : [])]) {
                const lancio = lancioDiLettura({ nome: 'git', args, percorsi: ['src'], git: gitExe, attributiDa: sorgente }, p.cartella)
                assert.ok(lancio.comando.includes(' --attr-source=' + sorgente + ' '), lancio.comando)
                const corri = comando => spawnSync(comando, { shell: true, cwd: p.cartella, encoding: 'utf8', windowsHide: true, env: { ...process.env, ...lancio.env } })
                const r = corri(lancio.comando)
                assert.equal(r.status, 0, r.stderr)
                assert.doesNotMatch(r.stdout + r.stderr, /SEGRETO-ESTERNO-78/u, args.join(' '))
                if (/SEGRETO-ESTERNO-78/u.test(corri(lancio.comando.replace(/ --attr-source=\S+/u, '')).stderr)) senzaDifesa++
            }
            assert.ok(senzaDifesa > 0, 'la prova deve leggere fuori senza la difesa')
        })
    }
    await t.test('senza sorgente nota: albero vuoto; senza percorso: nessuna', () => {
        const cartella = join(tmpdir(), 'r78-86')
        assert.match(lancioDiLettura({ nome: 'git', args: ['status', '-s', '--', 'src'], percorsi: ['src'], git: join(tmpdir(), 'git.exe') }, cartella).comando, new RegExp(' --attr-source=' + ALBERO_VUOTO + ' '))
        assert.match(lancioDiLettura({ nome: 'git', args: ['status', '-s', '--', 'src'], percorsi: ['src'], git: join(tmpdir(), 'git.exe'), attributiDa: 'HEAD;x' }, cartella).comando, new RegExp(' --attr-source=' + ALBERO_VUOTO + ' '))
        assert.doesNotMatch(lancioDiLettura({ nome: 'git', args: ['log', '--stat'], percorsi: [], git: join(tmpdir(), 'git.exe') }, cartella).comando, /--attr-source/u)
    })
})

test('R78-87 gli attributi della storia restano validi: un *.txt binary di HEAD vale ancora nel diff con percorso', async t => {
    const p = storia(t, '.gitattributes', '*.txt binary\n')
    p.git('add', '--', 'src/a.txt')
    p.git('-c', 'user.name=a', '-c', 'user.email=a@example.invalid', 'commit', '-qm', 'a', '--no-verify')
    writeFileSync(join(p.cartella, 'src', 'a.txt'), 'qui-78\naltro\n')
    const { testo, carte } = await giro(p.cartella, 'git diff --stat -- src', { chiediApprovazioneFn: async () => false })
    assert.equal(carte.length, 0)
    assert.match(testo, /src\/a\.txt \| Bin/u)
})

/* Giro 8 della riga 78 (verifica R7 GIALLA). F3/F4: un altro processo scambia .git/info/attributes, .git/shallow o un ref con un
   hardlink verso fuori fra la sonda e Git. La corsa è resa certa: lo scambio avviene nel lancio stesso, subito prima di Git. */
const { eseguiComandoSandboxato } = await import('../src/kernel/talosHarness.mjs')
const { ombraDelDeposito } = await import('../src/kernel/letture-su-richiesta.mjs')
const ESTERNO_78 = /SEGRETO-ESTERNO-78/u
function scambioAlLancio(scambia, visti = []) {
    return async (comando, cartella, opzioni) => {
        if (opzioni?.aggiunteAmbiente?.GIT_COMMON_DIR) visti.push(opzioni.aggiunteAmbiente.GIT_COMMON_DIR)
        scambia()
        return eseguiComandoSandboxato(comando, cartella, opzioni)
    }
}
function sostituisciConHardlink(bersaglio, esterno) {
    mkdirSync(dirname(bersaglio), { recursive: true })
    fsSync.rmSync(bersaglio, { force: true })
    linkSync(esterno, bersaglio)
}

test('R78-88 F3/F4 corsa su info/attributes, shallow e ref: Git non apre i file comuni veri, 0 byte esterni', { skip: !windows }, async t => {
    const casi = [['info/attributes', ['git diff --stat -- src', 'git log --stat -- src', 'git log --stat', 'git status -s -- src']],
        ['shallow', ['git log --stat -- src', 'git log', 'git diff --stat -- src']], ['packed-refs', ['git log --oneline -- src', 'git log']]]
    for (const [nome, comandi] of casi) for (const comando of comandi) {
        await t.test(nome + ' | ' + comando, async t => {
            const p = attributiFuori(t)
            if (nome === 'info/attributes') writeFileSync(join(p.cartella, '.git', 'info', 'attributes'), '*.md text\n')
            const visti = []
            const scambia = () => sostituisciConHardlink(join(p.cartella, '.git', ...nome.split('/')), join(p.fuori, 'attr.txt'))
            const { testo, carte } = await giro(p.cartella, comando, { chiediApprovazioneFn: async () => false, eseguiComandoSandboxatoFn: scambioAlLancio(scambia, visti) })
            assert.equal(carte.length, 0, testo)
            assert.doesNotMatch(testo, ESTERNO_78)
            assert.equal(visti.length, 1, testo)
            // Giro 12: si aspetta la condizione (fino a 15 s), non un tempo fisso: sotto carico 50 ms non bastavano.
            for (let i = 0; i < 300 && existsSync(visti[0]); i++) await new Promise(r => setTimeout(r, 50))
            assert.equal(existsSync(visti[0]), false, 'ombra rimossa')
        })
    }
})

test('R78-89 l ombra è fedele: info/attributes, info/exclude, packed-refs, shallow e rami di monitoraggio valgono ancora', { skip: !windows }, async t => {
    const p = attributiFuori(t)
    writeFileSync(join(p.cartella, '.git', 'info', 'attributes'), '*.txt binary\n')
    writeFileSync(join(p.cartella, '.git', 'info', 'exclude'), 'nascosto-78.txt\n')
    writeFileSync(join(p.cartella, 'src', 'nascosto-78.txt'), 'x\n')
    p.git('update-ref', 'refs/remotes/origin/main', p.seconda)
    p.git('pack-refs', '--all')
    writeFileSync(join(p.cartella, '.git', 'shallow'), p.seconda + '\n')
    const leggi = async c => (await giro(p.cartella, c, { chiediApprovazioneFn: async () => false }))
    let r = await leggi('git diff --stat -- src')
    assert.equal(r.carte.length, 0); assert.match(r.testo, /src\/a\.txt \| Bin/u)
    r = await leggi('git status -s -- src')
    assert.match(r.testo, /b\.txt/u); assert.doesNotMatch(r.testo, /nascosto-78/u)
    r = await leggi('git log --oneline -- src')
    assert.match(r.testo, /seconda-78/u); assert.doesNotMatch(r.testo, /prova-78|fatal/u)
    r = await leggi('git branch -a')
    assert.match(r.testo, /origin\/main/u)
    // Un file che non ha la forma attesa nella foto: niente lancio, mai i file veri.
    writeFileSync(join(p.cartella, '.git', 'shallow'), 'non un hash\n')
    await assert.rejects(ombraDelDeposito(p.cartella), { message: 'unexpected content' })
})

test('R78-90 G4 la configurazione dall ambiente della persona non accende .mailmap né altre letture', { skip: !windows }, async t => {
    const ambienti = (fuori) => [{ GIT_CONFIG_PARAMETERS: "'log.mailmap'='true'" }, { GIT_CONFIG_COUNT: '1', GIT_CONFIG_KEY_0: 'log.mailmap', GIT_CONFIG_VALUE_0: 'true' },
        { GIT_CONFIG_PARAMETERS: "'mailmap.file'='" + join(fuori, 'mm.txt').replaceAll('\\', '/') + "' 'log.mailmap'='true'" },
        { GIT_CONFIG_GLOBAL: join(fuori, 'globale.txt') }]
    for (const comando of ['git log -- src', 'git log --pretty=short -- src', 'git log']) {
        await t.test(comando, async t => {
            const p = attributiFuori(t)
            writeFileSync(join(p.fuori, 'globale.txt'), '[log]\n\tmailmap = true\n')
            linkSync(join(p.fuori, 'mm.txt'), join(p.cartella, '.mailmap'))
            for (const vars of ambienti(p.fuori)) {
                const prima = Object.fromEntries(Object.keys(vars).map(k => [k, process.env[k]]))
                Object.assign(process.env, vars)
                try {
                    const { testo } = await giro(p.cartella, comando, { chiediApprovazioneFn: async () => false })
                    assert.doesNotMatch(testo, ESTERNO_78, JSON.stringify(vars))
                } finally { for (const [k, v] of Object.entries(prima)) if (v === undefined) delete process.env[k]; else process.env[k] = v }
            }
        })
    }
    // Le chiavi spente arrivano anche in GIT_CONFIG_PARAMETERS, che Git legge per ultima, e la forma è valida.
    const { env } = lancioDiLettura({ nome: 'git', args: ['log'], percorsi: [], git: join(tmpdir(), 'git.exe') }, tmpdir())
    assert.match(env.GIT_CONFIG_PARAMETERS, /'log\.mailmap'='false'/u)
    assert.match(env.GIT_CONFIG_PARAMETERS, /'core\.attributesFile'=''/u)
    assert.equal(env.GIT_CONFIG_KEY_0 !== undefined && env.GIT_CONFIG_COUNT !== undefined, true)
})

// M04 del giro 6 (verifica R7, m04.test.mjs): il valore relativo di una chiave dei file, dentro la cartella ma hardlink verso fuori.
test('R78-91 M04 chiave dei file con valore relativo che è un hardlink verso fuori: carta', { skip: !windows }, async t => {
    const casi = [['K1', 'core.attributesFile', 'attr-doppio.txt', 'attr.txt', ['git log --oneline', 'git status -s -- src', 'git diff --stat -- src']],
        ['K2', 'mailmap.file', 'mm-doppio.txt', 'mm.txt', ['git log']], ['K3', 'core.excludesFile', 'ex-doppio.txt', 'privato.txt', ['git status -s -- src']],
        ['K4', 'diff.orderFile', 'ord-doppio.txt', 'ord.txt', ['git diff --stat -- src']], ['K5', 'commit.template', 'tpl-doppio.txt', 'privato.txt', ['git log --oneline']],
        ['K6', 'blame.ignoreRevsFile', 'revs-doppio.txt', 'privato.txt', ['git log --oneline']], ['K7', 'core.attributesFile', 'sotto/attr-doppio.txt', 'attr.txt', ['git log --oneline']]]
    for (const [n, chiave, valore, sorgente, comandi] of casi) {
        await t.test(n + ' ' + chiave, async t => {
            const p = attributiFuori(t)
            mkdirSync(join(p.cartella, 'sotto'), { recursive: true })
            linkSync(join(p.fuori, sorgente), join(p.cartella, valore))
            p.git('config', chiave, valore)
            for (const comando of comandi) {
                const { carte } = await esamina(p.cartella, comando)
                assert.equal(carte.length, 1, n + ' ' + comando)
            }
        })
    }
})

test('R78-92 alberi degli attributi: HEAD staccato, reftable, sha256 non nato; errori di lstat diversi da ENOENT', { skip: !windows }, async t => {
    await t.test('il lancio porta sempre GIT_ATTR_NOSYSTEM e, con l ombra, la parte comune separata', () => {
        const { env } = lancioDiLettura({ nome: 'git', args: ['status', '-s', '--', 'src'], percorsi: ['src'], git: join(tmpdir(), 'git.exe'), ombra: join(tmpdir(), 'o') }, tmpdir())
        assert.equal(env.GIT_ATTR_NOSYSTEM, '1')
        assert.equal(env.GIT_COMMON_DIR, join(tmpdir(), 'o'))
        assert.equal(env.GIT_SHALLOW_FILE, join(tmpdir(), 'o', 'shallow'))
        assert.equal(env.GIT_OBJECT_DIRECTORY, join(tmpdir(), 'o', 'objects'))
    })
    await t.test('HEAD staccato: gli attributi della storia, *.txt binary vale', async t => {
        const p = storia(t, '.gitattributes', '*.txt binary\n')
        p.git('add', '--', 'src/a.txt')
        p.git('-c', 'user.name=a', '-c', 'user.email=a@example.invalid', 'commit', '-qm', 'a', '--no-verify')
        p.git('checkout', '-q', '--detach')
        writeFileSync(join(p.cartella, 'src', 'a.txt'), 'qui-78\naltro\n')
        assert.equal(await alberoDegliAttributi(p.cartella), 'HEAD')
        const { testo, carte } = await giro(p.cartella, 'git diff --stat -- src', { chiediApprovazioneFn: async () => false })
        assert.equal(carte.length, 0); assert.match(testo, /src\/a\.txt \| Bin/u)
    })
    await t.test('reftable: HEAD, mai l albero vuoto', async t => {
        const base = realpathSync.native(mkdtempSync(join(tmpdir(), 'talos-78-')))
        t.after(() => rimuoviCartellaDiProva(base))
        const p = spawnSync('git', ['init', '-q', '--ref-format=reftable', base], { encoding: 'utf8', windowsHide: true })
        assert.equal(p.status, 0, p.stderr)
        assert.equal(await alberoDegliAttributi(base), 'HEAD')
    })
    await t.test('sha256 non nato: lettura pulita, niente errore fatale', async t => {
        const base = realpathSync.native(mkdtempSync(join(tmpdir(), 'talos-78-')))
        t.after(() => rimuoviCartellaDiProva(base))
        const cartella = join(base, 'progetto')
        mkdirSync(join(cartella, 'src'), { recursive: true })
        writeFileSync(join(cartella, 'src', 'a.txt'), 'qui-78\n')
        for (const a of [['init', '-q', '--object-format=sha256'], ['add', '--', 'src/a.txt']]) assert.equal(spawnSync('git', a, { cwd: cartella, windowsHide: true }).status, 0)
        assert.equal(await alberoDegliAttributi(cartella), '6ef19b41225c5369f1c104d45d8d85efa9b057b53b14b4b9b939dd74decc5321')
        const { testo, carte } = await giro(cartella, 'git status -s -- src', { chiediApprovazioneFn: async () => false })
        assert.equal(carte.length, 0, testo); assert.match(testo, /A {2}src\/a\.txt/u); assert.doesNotMatch(testo, /fatal/u)
    })
    await t.test('lstat di un .gitattributes con EPERM: carta, non innocuo', async t => {
        const p = attributiFuori(t)
        const vero = fs.lstat
        const spia = t.mock.method(fs, 'lstat', async (f, ...r) => {
            if (String(f) === join(p.cartella, 'src', '.gitattributes')) throw Object.assign(Error('EPERM'), { code: 'EPERM' })
            return vero(f, ...r)
        })
        syncBuiltinESMExports()
        try {
            const posizione = async q => ({ dentro: true, verificato: true, vero: join(p.cartella, q) })
            assert.deepEqual(await letturaSuRichiesta('git status -s -- src', p.cartella, posizione), { gitNonVerificabile: true })
        } finally { spia.mock.restore(); syncBuiltinESMExports() }
    })
})

test('R78-93 senza .git niente ombra: stringa vuota e nessuna cartella talos-ombra nuova', async t => {
    const { ombraDelDeposito, cartellaDelleOmbre } = await import('../src/kernel/letture-su-richiesta.mjs')
    const vuota = realpathSync.native(mkdtempSync(join(tmpdir(), 'talos-78-')))
    t.after(() => rimuoviCartellaDiProva(vuota))
    // the shadows are born in the folder of this process, never in %TEMP%, which other processes write too
    const base = await cartellaDelleOmbre()
    const ombre = () => fsSync.readdirSync(base).filter(n => n.startsWith('talos-ombra-')).sort()
    const prima = ombre()
    assert.equal(await ombraDelDeposito(vuota), '')
    assert.deepEqual(ombre().filter(n => !prima.includes(n)), [])
})

/* Giro 9 (verifica r8): H6 l ombra trovabile in %TEMP%, H4 la corsa su objects/info/alternates, la pulizia. */
test('R78-94 H6 l ombra nasce nella cartella di TALOS, mai in %TEMP%, ACL del solo utente senza eredità', async t => {
    const mod = await import('../src/kernel/letture-su-richiesta.mjs')
    const { cartella } = storia(t, 'src/a.txt', 'qui\n')
    const ombra = await mod.ombraDelDeposito(cartella)
    t.after(() => mod.rimuoviOmbra(ombra))
    assert.notEqual(dirname(ombra).toLowerCase(), realpathSync.native(tmpdir()).toLowerCase())
    assert.equal(dirname(ombra), await mod.cartellaDelleOmbre())
    assert.equal(await mod.ombraIntatta(ombra), true)
    if (windows) {
        const acl = aclDi(dirname(ombra))
        assert.equal((acl.match(/:\(/gu) ?? []).length, 1, acl)
        assert.doesNotMatch(acl, /\(I\)/u)
        assert.match(acl, new RegExp(userInfo().username.replace(/[^\w]/gu, '.'), 'iu'))
    }
})

test('R78-95 H4 corsa su objects/info/alternates: Git legge solo le alternates dell ombra, 0 byte esterni', { skip: !windows }, async t => {
    for (const comando of ['git log --stat -- src', 'git log', 'git status -s -- src']) {
        await t.test(comando, async t => {
            const p = attributiFuori(t)
            const visti = []
            const scambia = () => sostituisciConHardlink(join(p.cartella, '.git', 'objects', 'info', 'alternates'), join(p.fuori, 'attr.txt'))
            const { testo, carte } = await giro(p.cartella, comando, { chiediApprovazioneFn: async () => false, eseguiComandoSandboxatoFn: scambioAlLancio(scambia, visti) })
            assert.equal(carte.length, 0, testo)
            assert.doesNotMatch(testo, ESTERNO_78)
            assert.equal(visti.length, 1, testo)
        })
    }
})

test('R78-96 le copie si ricontrollano prima di Git e la rimozione non segue le giunzioni', async t => {
    const mod = await import('../src/kernel/letture-su-richiesta.mjs')
    const { cartella } = storia(t, 'src/a.txt', 'qui\n')
    const fuori = realpathSync.native(mkdtempSync(join(tmpdir(), 'talos-78-fuori-')))
    t.after(() => rimuoviCartellaDiProva(fuori))
    writeFileSync(join(fuori, 'resta.txt'), 'SEGRETO-ESTERNO-78\n')
    for (const guasta of [
        o => { fsSync.rmSync(join(o, 'HEAD')); linkSync(join(fuori, 'resta.txt'), join(o, 'HEAD')) },
        o => linkSync(join(o, 'HEAD'), join(fuori, 'secondo-nome')),
        o => writeFileSync(join(o, 'objects', 'info', 'alternates'), fuori + '\n'),
        o => symlinkSync(fuori, join(o, 'info', 'giunzione'), 'junction'),
    ]) {
        const ombra = await mod.ombraDelDeposito(cartella)
        guasta(ombra)
        assert.equal(await mod.ombraIntatta(ombra), false)
        await mod.rimuoviOmbra(ombra)
        assert.equal(existsSync(ombra), false)
        fsSync.rmSync(join(fuori, 'secondo-nome'), { force: true })
    }
    assert.equal(fsSync.readFileSync(join(fuori, 'resta.txt'), 'utf8'), 'SEGRETO-ESTERNO-78\n')
    // Le ombre orfane (più di 1 h) si tolgono, solo nella cartella di TALOS e solo col prefisso; le giunzioni non si seguono.
    const base = await mod.cartellaDelleOmbre()
    const vecchia = join(base, 'talos-ombra-vecchia'), giovane = join(base, 'talos-ombra-giovane'), altra = join(base, 'altro-vecchio')
    for (const d of [vecchia, giovane, altra]) mkdirSync(d)
    symlinkSync(fuori, join(vecchia, 'giunzione'), 'junction')
    const dueOre = new Date(Date.now() - 2 * 3_600_000)
    for (const d of [vecchia, altra]) fsSync.utimesSync(d, dueOre, dueOre)
    await mod.pulisciOmbreOrfane()
    assert.equal(existsSync(vecchia), false)
    assert.equal(existsSync(giovane), true)
    assert.equal(existsSync(altra), true)
    assert.equal(existsSync(join(fuori, 'resta.txt')), true)
    for (const d of [giovane, altra]) rimuoviCartellaDiProva(d)
    // Giro 13: le cartelle delle ombre di processi finiti si tolgono; quelle di un processo vivo restano.
    const morta = join(dirname(base), 'ombre-git-999999999-0123456789abcdef'), viva = join(dirname(base), 'ombre-git-' + process.pid + '-fedcba9876543210')
    // Giro 14 (R13-1): si toglie solo una cartella nata del solo utente, come le nostre.
    for (const d of [morta, viva]) { delSoloUtente(d); mkdirSync(join(d, 'talos-ombra-x')) }
    symlinkSync(fuori, join(morta, 'talos-ombra-x', 'giunzione'), 'junction')
    await mod.pulisciOmbreOrfane()
    assert.equal(existsSync(morta), false)
    assert.equal(existsSync(viva), true)
    assert.equal(existsSync(join(fuori, 'resta.txt')), true)
    rimuoviCartellaDiProva(viva)
})

test('R78-97 il lancio che fallisce in modo sincrono toglie comunque l ombra', async t => {
    const { cartella } = storia(t, 'src/a.txt', 'qui\n')
    const visti = []
    const { carte } = await giro(cartella, 'git log -1', {
        eseguiComandoSandboxatoFn: (riga, _, opzioni) => { visti.push(opzioni.aggiunteAmbiente.GIT_DIR); throw Error('sincrono') },
    })
    assert.equal(carte.length, 0)
    assert.equal(visti.length, 1)
    // Giro 13 (N4): si aspetta la condizione (fino a 15 s) come in R78-88, non 50 ms fissi.
    for (let i = 0; i < 300 && existsSync(visti[0]); i++) await new Promise(r => setTimeout(r, 50))
    assert.equal(existsSync(visti[0]), false, 'ombra rimossa')
})

test('R78-97b l ombra cambiata fra la foto e Git: talosLavora rifiuta il lancio e la toglie', async t => {
    const mod = await import('../src/kernel/letture-su-richiesta.mjs')
    const { cartella } = storia(t, 'src/a.txt', 'qui\n')
    const base = await mod.cartellaDelleOmbre()
    // Il ricontrollo legge la cartella dell ombra: un file in più arriva proprio lì, dopo la foto e prima di Git.
    // Si guasta solo l ombra di QUESTO deposito (la sua giunzione objects/pack porta alla .git della prova): le ombre delle
    // prove di prima, ancora in rimozione dopo il loro lancio (R78-77 da sola subito prima), non contano e non si toccano.
    const senza = q => String(q).replace(/^\\\\\?\\/u, '').toLowerCase()
    const packVero = senza(join(realpathSync.native(cartella), '.git', 'objects', 'pack'))
    const nostra = p => { try { return senza(realpathSync.native(join(p, 'objects', 'pack'))) === packVero } catch { return false } }
    const giaViste = new Set(fsSync.readdirSync(base).map(n => join(base, n)))
    const vero = fs.readdir, guastate = []
    fs.readdir = async (p, ...resto) => {
        if (typeof p === 'string' && dirname(p) === base && basename(p).startsWith('talos-ombra-') && !guastate.includes(p) && !giaViste.has(p) && nostra(p)) {
            guastate.push(p)
            writeFileSync(join(p, 'intrusa'), 'x')
        }
        return vero(p, ...resto)
    }
    syncBuiltinESMExports()
    t.after(() => { fs.readdir = vero; syncBuiltinESMExports() })
    const visti = []
    const { testo } = await giro(cartella, 'git log -1', {
        eseguiComandoSandboxatoFn: async (riga, _, opzioni) => { visti.push(opzioni.aggiunteAmbiente?.GIT_DIR); return { codice: 0, testo: 'eseguito', enforcement: 'none' } },
    })
    assert.equal(guastate.length, 1, 'il ricontrollo passa dalla cartella dell ombra')
    assert.equal(visti.length, 0, 'Git non parte su un ombra cambiata')
    assert.match(testo, /REFUSED\. The local read could not be verified again/u)
    await new Promise(r => setTimeout(r, 50))
    assert.equal(existsSync(guastate[0]), false, 'ombra rimossa')
})

// Giro 12 (R1, R2, config sul posto, mutanti vivi M03 M07 M08 M09 del giro 11).
const SCRATCH_DI_PARTENZA = process.env.TALOS_SCRATCH_DIR
const SID_ESTRANEI = /Everyone|\\Users:|Authenticated Users|Utenti|Tutti|Users:\(/iu
async function cartellaPreparata(t, nome, prepara) {
    const radice = realpathSync.native(mkdtempSync(join(tmpdir(), 'talos-78-g12-' + nome + '-')))
    t.after(() => spawnSync('cmd', ['/c', 'rmdir', '/s', '/q', radice]))
    t.after(() => { process.env.TALOS_SCRATCH_DIR = SCRATCH_DI_PARTENZA })
    process.env.TALOS_SCRATCH_DIR = join(radice, 'scratch')
    const ombre = join(radice, 'ombre-git')
    await prepara?.(radice, ombre)
    return { radice, ombre, mod: await import('../src/kernel/letture-su-richiesta.mjs?g12=' + nome + Math.random()) }
}
const aceDi = p => aclDi(p).slice(p.length)
const icaclsDi = (...a) => spawnSync('icacls', a, { encoding: 'utf8', windowsHide: true })

// Giro 13 (N1): la cartella delle ombre non si adotta mai. Nasce nuova a ogni processo, con un nome casuale e l ACL del solo
// utente già alla creazione; un controllo che vede altro rifiuta, non corregge (niente setowner, grant o reset).
test('R78-98 N1 una ombre-git preparata da altri non si adotta: cartella nuova per processo, nome casuale, ACL dalla nascita, mai corretta', { skip: !windows }, async t => {
    const cp = (await import('node:child_process')).default
    const vero = cp.execFile
    const correzioni = []
    let finto = null
    cp.execFile = (file, args, ...resto) => {
        if (/icacls\.exe$/iu.test(String(file)) && args.some(a => /^\/(setowner|grant|reset|inheritance)/iu.test(a))) correzioni.push(args.join(' '))
        if (finto && /powershell\.exe$/iu.test(String(file)) && args.join(' ').includes('GetAccessRules')) {
            const cb = resto.at(-1), uscita = finto
            finto = null
            return vero(file, args, ...resto.slice(0, -1), (e, o) => { const u = String(o).match(/^U (\S+)/mu)[1]; cb(e, uscita.replaceAll('UTENTE', u), '') })
        }
        return vero(file, args, ...resto)
    }
    syncBuiltinESMExports()
    t.after(() => { cp.execFile = vero; syncBuiltinESMExports() })
    const { radice, ombre, mod } = await cartellaPreparata(t, 'altrui', (r, o) => {
        mkdirSync(o)
        assert.equal(icaclsDi(o, '/inheritance:r', '/grant:r', '*S-1-1-0:(OI)(CI)F').status, 0)
    })
    const primaAltrui = aceDi(ombre)
    const base = await mod.cartellaDelleOmbre()
    assert.equal(dirname(base), radice)
    assert.match(basename(base), /^ombre-git-\d+-[0-9a-f]{16}$/u)
    assert.equal(aceDi(ombre), primaAltrui, 'la cartella preparata da altri non si usa e non si tocca')
    const acl = aceDi(base)
    assert.equal((acl.match(/:\(/gu) ?? []).length, 1, acl)
    assert.doesNotMatch(acl, /\(I\)/u)
    assert.doesNotMatch(acl, SID_ESTRANEI)
    const { mod: altro } = await cartellaPreparata(t, 'secondo', () => {})
    assert.notEqual(basename(await altro.cartellaDelleOmbre()), basename(base), 'nome casuale per processo')
    for (const risposta of ['U UTENTE\r\nO S-1-5-21-9-9-9-1002\r\nP True\r\nA UTENTE Allow\r\n', 'U UTENTE\r\nO UTENTE\r\nP False\r\nA UTENTE Allow\r\n',
        'U UTENTE\r\nO UTENTE\r\nP True\r\nA UTENTE Allow\r\nA S-1-1-0 Allow\r\n', 'U UTENTE\r\nO UTENTE\r\nP True\r\nA UTENTE Deny\r\n']) {
        const { mod } = await cartellaPreparata(t, 'finto', () => {})
        finto = risposta
        const esito = await mod.cartellaDelleOmbre().then(p => p, e => e)
        assert.equal(finto, null, 'il controllo è passato dalla risposta finta')
        assert.ok(esito instanceof Error, 'rifiuto: ' + risposta.replaceAll('\r\n', ' | '))
    }
    assert.deepEqual(correzioni, [], 'nessuna correzione delle ACL')
})

test('R78-99 N1 un ACE messo dopo l accettazione (handle con WRITE_DAC): ombraIntatta false e l ombra dopo nasce in una cartella nuova', { skip: !windows }, async t => {
    const { mod } = await cartellaPreparata(t, 'n1')
    const { cartella } = storia(t, 'src/a.txt', 'qui\n')
    const ombra = await mod.ombraDelDeposito(cartella)
    t.after(() => mod.rimuoviOmbra(ombra))
    const base = dirname(ombra)
    assert.equal(await mod.ombraIntatta(ombra), true)
    assert.equal(icaclsDi(base, '/grant', '*S-1-1-0:(OI)(CI)F').status, 0)
    assert.equal(await mod.ombraIntatta(ombra), false, 'ACL della cartella cambiata dopo l accettazione')
    const nuova = await mod.ombraDelDeposito(cartella)
    t.after(() => mod.rimuoviOmbra(nuova))
    assert.notEqual(dirname(nuova), base, 'mai una nuova ombra nella cartella con l ACE in più')
    assert.doesNotMatch(aceDi(dirname(nuova)), SID_ESTRANEI)
    assert.equal(await mod.ombraIntatta(nuova), true)
    await mod.rimuoviOmbra(ombra)
    assert.equal(existsSync(ombra), false, 'l ombra della cartella lasciata si toglie comunque')
})

test('R78-99b M01 scambio fra realpath e l apertura della cartella: rifiuto, mai la cartella scambiata', { skip: !windows }, async t => {
    const { radice, mod } = await cartellaPreparata(t, 'm01')
    const altra = join(radice, 'altra')
    delSoloUtente(altra)
    const vero = fs.realpath
    let fatto = null
    fs.realpath = async (p, ...r) => {
        const x = await vero(p, ...r)
        if (!fatto && /^ombre-git/u.test(basename(String(p)))) { fatto = String(p); renameSync(fatto, fatto + '-da-parte'); renameSync(altra, fatto) }
        return x
    }
    syncBuiltinESMExports()
    t.after(() => { fs.realpath = vero; syncBuiltinESMExports() })
    const esito = await mod.cartellaDelleOmbre().then(p => p, e => e)
    fs.realpath = vero
    syncBuiltinESMExports()
    assert.ok(fatto, 'scambio fatto fra realpath e open')
    assert.ok(esito instanceof Error && /changed/u.test(esito.message), String(esito))
})

test('R78-99f l ombra cambiata mentre Git gira: l uscita si scarta', async t => {
    const { cartella } = storia(t, 'src/a.txt', 'qui\n')
    const visti = []
    const { testo } = await giro(cartella, 'git log -1', {
        eseguiComandoSandboxatoFn: async (riga, _, opzioni) => {
            visti.push(opzioni.aggiunteAmbiente.GIT_DIR)
            writeFileSync(join(opzioni.aggiunteAmbiente.GIT_DIR, 'intrusa'), 'x')
            return { codice: 0, testo: 'USCITA-DA-SCARTARE-78', enforcement: 'none' }
        },
    })
    assert.equal(visti.length, 1)
    assert.doesNotMatch(testo, /USCITA-DA-SCARTARE-78/u)
    assert.match(testo, /REFUSED\. The local read changed while Git was running/u)
})

test('R78-99c R2 scambio A-B-A durante la lettura delle ACL: la cartella è tenuta aperta, lo scambio fallisce e niente si accetta con ACL altrui', { skip: !windows }, async t => {
    const cp = (await import('node:child_process')).default
    const vero = cp.execFile
    let fatti = 0, rifiuti = 0
    const { radice, ombre, mod } = await cartellaPreparata(t, 'aba', (r, o) => {
        mkdirSync(o)
        assert.equal(icaclsDi(o, '/inheritance:r', '/grant:r', '*S-1-1-0:(OI)(CI)F').status, 0)
        const buona = join(r, 'buona')
        mkdirSync(buona)
        assert.equal(icaclsDi(buona, '/inheritance:r', '/grant:r', userInfo().username + ':(OI)(CI)F').status, 0)
    })
    const buona = join(radice, 'buona'), daParte = join(radice, 'vera-da-parte')
    let base = null
    cp.execFile = (file, args, ...resto) => {
        if (fatti === 0 && /powershell\.exe$/iu.test(String(file)) && args.join(' ').includes('GetAccessRules')) {
            fatti++
            base = resto[0].env.TALOS_OMBRE_P
            try { renameSync(base, daParte); renameSync(buona, base) } catch (e) { rifiuti++; throw e }
            const cb = resto.at(-1)
            return vero(file, args, ...resto.slice(0, -1), (e, o, s) => { renameSync(base, buona); renameSync(daParte, base); cb(e, o, s) })
        }
        return vero(file, args, ...resto)
    }
    syncBuiltinESMExports()
    t.after(() => { cp.execFile = vero; syncBuiltinESMExports() })
    const esito = await mod.cartellaDelleOmbre().then(p => p, e => e)
    cp.execFile = vero
    syncBuiltinESMExports()
    assert.equal(fatti, 1)
    assert.equal(rifiuti, 1, 'lo scambio deve fallire mentre la cartella è aperta')
    assert.notEqual(basename(base), basename(ombre), 'la cartella preparata non è quella controllata')
    if (typeof esito === 'string') assert.doesNotMatch(aceDi(esito), SID_ESTRANEI)
    else assert.ok(esito instanceof Error)
})

test('R78-99d config riscritto sul posto (stesso ino, un link, stessa lunghezza): ombraIntatta false', async t => {
    const mod = await import('../src/kernel/letture-su-richiesta.mjs')
    const { cartella } = storia(t, 'src/a.txt', 'qui\n')
    const ombra = await mod.ombraDelDeposito(cartella)
    t.after(() => mod.rimuoviOmbra(ombra))
    assert.equal(await mod.ombraIntatta(ombra), true)
    const vecchio = fsSync.readFileSync(join(ombra, 'config'))
    const fd = fsSync.openSync(join(ombra, 'config'), 'r+')
    fsSync.writeSync(fd, Buffer.from('#'.repeat(Math.min(8, vecchio.length))), 0, Math.min(8, vecchio.length), 0)
    fsSync.closeSync(fd)
    assert.equal(fsSync.readFileSync(join(ombra, 'config')).length, vecchio.length)
    assert.equal(await mod.ombraIntatta(ombra), false)
})

test('R78-99e mutanti del giro 11: cartella scambiata dopo il controllo, voce tolta, rimozione fuori, giunzione a metà', async t => {
    const mod = await import('../src/kernel/letture-su-richiesta.mjs')
    const { cartella } = storia(t, 'src/a.txt', 'qui\n')
    // M08: una voce scritta e poi tolta conta come cambiata.
    const ombra = await mod.ombraDelDeposito(cartella)
    fsSync.rmSync(join(ombra, 'HEAD'))
    assert.equal(await mod.ombraIntatta(ombra), false)
    await mod.rimuoviOmbra(ombra)
    // M09: rimuoviOmbra non tocca una cartella col prefisso fuori dalla cartella delle ombre.
    const fuori = realpathSync.native(mkdtempSync(join(tmpdir(), 'talos-78-g12-fuori-')))
    t.after(() => rimuoviCartellaDiProva(fuori))
    const finta = join(fuori, 'talos-ombra-finta')
    mkdirSync(finta)
    writeFileSync(join(finta, 'resta.txt'), 'SEGRETO-ESTERNO-78\n')
    await mod.rimuoviOmbra(finta)
    assert.equal(existsSync(join(finta, 'resta.txt')), true)
    // M07: una cartella vera che diventa giunzione fra lstat e readdir non si segue (realpath fuori: si ferma).
    const base = await mod.cartellaDelleOmbre()
    const vecchia = join(base, 'talos-ombra-g12'), sotto = join(vecchia, 'sotto')
    mkdirSync(sotto, { recursive: true })
    const dueOre = new Date(Date.now() - 2 * 3_600_000)
    fsSync.utimesSync(vecchia, dueOre, dueOre)
    const veroLstat = fs.lstat
    fs.lstat = async (p, ...r) => {
        const s = await veroLstat(p, ...r)
        if (String(p) === sotto && s.isDirectory() && !s.isSymbolicLink()) { fsSync.rmdirSync(sotto); symlinkSync(fuori, sotto, 'junction') }
        return s
    }
    syncBuiltinESMExports()
    try { await mod.pulisciOmbreOrfane() } finally { fs.lstat = veroLstat; syncBuiltinESMExports() }
    assert.equal(fsSync.readFileSync(join(finta, 'resta.txt'), 'utf8'), 'SEGRETO-ESTERNO-78\n', 'niente cancellato fuori')
    fsSync.rmSync(sotto, { force: true, recursive: false })
    rimuoviCartellaDiProva(vecchia)
    // M03: la cartella delle ombre scambiata dopo il primo controllo (stesso nome, altro ino) si ricontrolla da capo.
    if (windows) {
        const da = base + '-da-parte'
        t.after(() => spawnSync('cmd', ['/c', 'rmdir', '/s', '/q', da]))
        t.after(() => spawnSync('cmd', ['/c', 'rmdir', '/s', '/q', base]))
        renameSync(base, da)
        mkdirSync(base)
        assert.equal(icaclsDi(base, '/grant', '*S-1-1-0:(OI)(CI)F').status, 0)
        // Giro 13: la cartella scambiata non si adotta; se ne crea una nuova.
        const nuova = await mod.cartellaDelleOmbre()
        assert.notEqual(nuova, base)
        assert.doesNotMatch(aceDi(nuova), SID_ESTRANEI)
        assert.equal((aclDi(nuova).match(/:\(/gu) ?? []).length, 1)
    }
})

// Giro 14 (R13-1, R13-2): la pulizia delle cartelle dei processi finiti non cammina mai nel genitore condiviso. Il nome si
// sposta prima dentro la propria cartella delle ombre; si cammina solo in una cartella vera nata del solo utente.
function delSoloUtente(d) {
    mkdirSync(d, { mode: 0o700 })
    if (!windows) return
    const sid = /"(S-1-5-[\d-]+)"/u.exec(spawnSync(join(process.env.SystemRoot, 'System32', 'whoami.exe'), ['/user', '/fo', 'csv', '/nh'], { encoding: 'utf8', windowsHide: true }).stdout)[1]
    assert.equal(spawnSync('icacls', [d, '/inheritance:r', '/grant:r', '*' + sid + ':(OI)(CI)F'], { windowsHide: true }).status, 0)
    // Dove la cartella sopra non offre nulla da ereditare (TEMP di un amministratore elevato sul runner) la cartella nasce coi permessi
    // del token: SYSTEM e Administrators ESPLICITI, che /inheritance:r non toglie. Il prodotto, che crea le sue col descrittore, li rifiuta.
    assert.equal(spawnSync('icacls', [d, '/remove:g', '*S-1-5-18', '*S-1-5-32-544'], { windowsHide: true }).status, 0)
}
test('R78-96b R13-1 pulizia dei processi finiti: pid vivo di un altro programma resta, nome fuori forma resta, cartella altrui mai percorsa, giunzioni tolte e non seguite', { skip: !windows }, async t => {
    const { radice, mod } = await cartellaPreparata(t, 'pulizia')
    const base = await mod.cartellaDelleOmbre(), gen = dirname(base)
    const vittima = join(radice, 'vittima')
    mkdirSync(vittima)
    writeFileSync(join(vittima, 'prezioso.txt'), 'SEGRETO-ESTERNO-78\n')
    const { spawn } = await import('node:child_process')
    const altro = spawn(process.execPath, ['-e', 'setTimeout(() => {}, 60000)'], { stdio: 'ignore' })
    t.after(() => altro.kill())
    const hex = n => n.toString(16).padStart(16, '0')
    const casi = {
        morta: [join(gen, 'ombre-git-999999991-' + hex(1)), false],
        vivaAltroProgramma: [join(gen, 'ombre-git-' + altro.pid + '-' + hex(2)), true],
        giunzioneMorta: [join(gen, 'ombre-git-999999993-' + hex(3)), false],
        mortaConGiunzioneDentro: [join(gen, 'ombre-git-999999994-' + hex(4)), false],
        maiuscole: [join(gen, 'ombre-git-999999995-ABCDEF0123456789'), true],
        pidZero: [join(gen, 'ombre-git-0-' + hex(6)), true],
        pid4System: [join(gen, 'ombre-git-4-' + hex(7)), true],
        altrui: [join(gen, 'ombre-git-999999998-' + hex(8)), false],
    }
    for (const [k, [p]] of Object.entries(casi)) {
        if (k === 'giunzioneMorta') { symlinkSync(vittima, p, 'junction'); continue }
        if (k === 'altrui') mkdirSync(p); else delSoloUtente(p)
        writeFileSync(join(p, 'f'), k)
    }
    symlinkSync(vittima, join(casi.mortaConGiunzioneDentro[0], 'g'), 'junction')
    // La cartella altrui ha dentro una giunzione verso la vittima: camminarci la svuoterebbe.
    symlinkSync(vittima, join(casi.altrui[0], 'g'), 'junction')
    await mod.pulisciOmbreOrfane()
    for (const [k, [p, resta]] of Object.entries(casi)) assert.equal(existsSync(p), resta, k)
    assert.equal(fsSync.readFileSync(join(vittima, 'prezioso.txt'), 'utf8'), 'SEGRETO-ESTERNO-78\n')
    assert.equal(existsSync(base), true)
    assert.deepEqual(fsSync.readdirSync(base).filter(n => n.startsWith('morta-')), [], 'niente resta spostato nella cartella delle ombre')
    // La cartella altrui non si percorre: torna fuori intera, con un nome che la pulizia non riprende.
    const scartate = fsSync.readdirSync(gen).filter(n => n.startsWith('ombre-scartata-'))
    assert.equal(scartate.length, 1)
    assert.equal(fsSync.readFileSync(join(gen, scartate[0], 'f'), 'utf8'), 'altrui')
    assert.equal(fsSync.lstatSync(join(gen, scartate[0], 'g')).isSymbolicLink(), true)
})
test('R78-96c R13-1 la cartella spostata diventa giunzione prima dell apertura: si ricontrolla, non si legge l ACL del bersaglio e non si cammina', { skip: !windows }, async t => {
    const { radice, mod } = await cartellaPreparata(t, 'pulizia-c')
    const base = await mod.cartellaDelleOmbre(), gen = dirname(base)
    // Il bersaglio ha l ACL del solo utente, come una cartella delle ombre: il controllo seguendo la giunzione lo accetterebbe.
    const vittima = join(radice, 'vittima')
    delSoloUtente(vittima)
    writeFileSync(join(vittima, 'prezioso.txt'), 'SEGRETO-ESTERNO-78\n')
    const nome = 'ombre-git-999999989-' + '9'.repeat(16)
    delSoloUtente(join(gen, nome))
    const veroOpen = fs.open
    let scambiata = false
    fs.open = async (p, ...r) => {
        if (!scambiata && basename(String(p)) === 'morta-' + nome) { scambiata = true; fsSync.rmdirSync(p); symlinkSync(vittima, p, 'junction') }
        return veroOpen(p, ...r)
    }
    syncBuiltinESMExports()
    try { await mod.pulisciOmbreOrfane() } finally { fs.open = veroOpen; syncBuiltinESMExports() }
    assert.equal(scambiata, true)
    assert.equal(fsSync.readFileSync(join(vittima, 'prezioso.txt'), 'utf8'), 'SEGRETO-ESTERNO-78\n')
    assert.deepEqual(fsSync.readdirSync(base).filter(n => n.startsWith('morta-')), [])
})
// Giro 15 (R14-1): la pulizia non sta sul percorso del primo comando e ha un tetto di 16 cartelle per giro.
test('R78-96d R14-1 cento cartelle morte: la cartella delle ombre non aspetta la pulizia (meno di 5 s in più), 16 cartelle per giro', { skip: !windows }, async t => {
    const nomeMorta = i => 'ombre-git-' + (900000000 + i) + '-' + i.toString(16).padStart(16, '0')
    const misura = async (nome, n) => {
        const { radice, mod } = await cartellaPreparata(t, nome, radice => {
            for (let i = 0; i < n; i++) { mkdirSync(join(radice, nomeMorta(i))); writeFileSync(join(radice, nomeMorta(i), 'f'), 'x') }
        })
        const t0 = Date.now()
        const base = await mod.cartellaDelleOmbre()
        return { radice, mod, base, ms: Date.now() - t0 }
    }
    const zero = await misura('costo-0', 0)
    const cento = await misura('costo-100', 100)
    assert.ok(cento.ms - zero.ms < 5000, `N=0 ${zero.ms} ms, N=100 ${cento.ms} ms`)
    // Il giro partito con la cartella e uno chiesto qui: al massimo 32 tolte dal genitore (altrui: tornano scartate), le altre al prossimo
    // avvio. Windows can refuse a rename for a moment (a scanner on the folder, seen on the public runner): that one stays for the next
    // start, so the cap is exact, a few refusals are allowed and no folder is ever lost.
    // Only the hundred dead names count: this process's own live folder is `ombre-git-<pid>-…`, and a pid that starts with 9 made it
    // look like one more of them (101, the count the public runner showed). Both folders are read in the same step, with the base taken before.
    await cento.mod.pulisciOmbreOrfane(cento.base)
    const morte = new Set(Array.from({ length: 100 }, (_, i) => nomeMorta(i)))
    const conta = () => {
        const nomi = fsSync.readdirSync(cento.radice), ferme = fsSync.readdirSync(cento.base).filter(n => n.startsWith('morta-')).length
        const rimaste = nomi.filter(n => morte.has(n)).length, scartate = nomi.filter(n => n.startsWith('ombre-scartata-')).length
        return { rimaste, scartate, ferme, totale: rimaste + scartate + ferme }
    }
    let c = conta()
    for (const fino = Date.now() + 15_000; c.totale !== 100 && Date.now() < fino; c = conta()) await new Promise(r => setTimeout(r, 20))
    assert.ok(c.rimaste >= 68 && c.rimaste <= 72, `left for the next start: ${c.rimaste}`)
    assert.equal(c.totale, 100, JSON.stringify(c))
})
// Giro 15 (R14-2, mutante K07): una morta-* rimasta da un crash dentro una cartella morta non si percorre mai.
test('R78-96e R14-2 una morta-* dentro una cartella morta del solo utente resta intera in una scartata, la vittima intatta', { skip: !windows }, async t => {
    const { radice, mod } = await cartellaPreparata(t, 'pulizia-e')
    const base = await mod.cartellaDelleOmbre(), gen = dirname(base)
    const vittima = join(radice, 'vittima')
    mkdirSync(vittima)
    writeFileSync(join(vittima, 'prezioso.txt'), 'SEGRETO-ESTERNO-78\n')
    const morta = join(gen, 'ombre-git-999999908-' + '8'.repeat(16)), figlia = 'morta-ombre-git-1-' + '1'.repeat(16)
    delSoloUtente(morta)
    mkdirSync(join(morta, figlia))
    writeFileSync(join(morta, figlia, 'estraneo'), 'x')
    symlinkSync(vittima, join(morta, figlia, 'g'), 'junction')
    writeFileSync(join(morta, 'nostro'), 'x')
    await mod.pulisciOmbreOrfane()
    const scartate = fsSync.readdirSync(gen).filter(n => n.startsWith('ombre-scartata-')).map(n => join(gen, n))
    assert.equal(scartate.length, 1)
    assert.deepEqual(fsSync.readdirSync(scartate[0]), [figlia], 'il resto tolto, la morta-* tenuta')
    assert.equal(existsSync(join(scartate[0], figlia, 'estraneo')), true)
    assert.equal(fsSync.lstatSync(join(scartate[0], figlia, 'g')).isSymbolicLink(), true)
    assert.equal(fsSync.readFileSync(join(vittima, 'prezioso.txt'), 'utf8'), 'SEGRETO-ESTERNO-78\n')
})
// Giro 15 (R14-4): le scartate si riprendono con le stesse regole e lo stesso tetto; quelle altrui restano intere.
test('R78-96f R14-4 cinquanta scartate del solo utente si tolgono in più giri da 16, l altrui resta intera, le giunzioni non si seguono', { skip: !windows }, async t => {
    const hex = i => i.toString(16).padStart(16, '0')
    const { radice, mod } = await cartellaPreparata(t, 'pulizia-f', radice => {
        mkdirSync(join(radice, 'vittima'))
        writeFileSync(join(radice, 'vittima', 'prezioso.txt'), 'SEGRETO-ESTERNO-78\n')
        for (let i = 0; i < 50; i++) {
            const p = join(radice, 'ombre-scartata-' + hex(i + 1))
            delSoloUtente(p)
            writeFileSync(join(p, 'f'), 'x')
            symlinkSync(join(radice, 'vittima'), join(p, 'g'), 'junction')
        }
        mkdirSync(join(radice, 'ombre-scartata-' + hex(999)))
        writeFileSync(join(radice, 'ombre-scartata-' + hex(999), 'f'), 'altrui')
        mkdirSync(join(radice, 'ombre-scartata-' + hex(998) + '-x'))
    })
    const scartate = () => fsSync.readdirSync(radice).filter(n => /^ombre-scartata-[0-9a-f]{16}$/u.test(n))
    await mod.cartellaDelleOmbre()
    await mod.pulisciOmbreOrfane()
    assert.ok(scartate().length >= 51 - 32, 'al più 16 per giro: ' + scartate().length)
    for (let giro = 0; giro < 4; giro++) await mod.pulisciOmbreOrfane()
    assert.equal(scartate().length, 1)
    assert.equal(fsSync.readFileSync(join(radice, scartate()[0], 'f'), 'utf8'), 'altrui')
    assert.equal(existsSync(join(radice, 'ombre-scartata-' + hex(998) + '-x')), true)
    assert.equal(fsSync.readFileSync(join(radice, 'vittima', 'prezioso.txt'), 'utf8'), 'SEGRETO-ESTERNO-78\n')
})
// Giro 15 (R14-3, V7): un nipote scambiato con una giunzione durante la discesa: i file si tolgono solo se restano dentro.
test('R78-96g R14-3 un nipote che diventa giunzione nella discesa: i file della vittima restano', { skip: !windows }, async t => {
    const { radice, mod } = await cartellaPreparata(t, 'pulizia-g')
    const base = await mod.cartellaDelleOmbre(), gen = dirname(base)
    const vittima = join(radice, 'vittima')
    mkdirSync(vittima)
    for (let i = 0; i < 5; i++) writeFileSync(join(vittima, 'v' + i), 'x')
    const morta = join(gen, 'ombre-git-999999907-' + '7'.repeat(16))
    delSoloUtente(morta)
    mkdirSync(join(morta, 'sub', 'g'), { recursive: true })
    writeFileSync(join(morta, 'sub', 'g', 'f'), 'x')
    const veroReaddir = fs.readdir
    let scambiata = false
    fs.readdir = async (p, ...r) => {
        const s = String(p)
        if (!scambiata && s.endsWith(join('sub', 'g'))) { scambiata = true; renameSync(s, s + '-via'); symlinkSync(vittima, s, 'junction') }
        return veroReaddir(p, ...r)
    }
    syncBuiltinESMExports()
    try { await mod.pulisciOmbreOrfane() } finally { fs.readdir = veroReaddir; syncBuiltinESMExports() }
    assert.equal(scambiata, true)
    assert.equal(fsSync.readdirSync(vittima).length, 5)
})
// Giro 16 (r15): prove dei percorsi d'errore della pulizia, tutte su cartelle temporanee e con finti (tempo, realpath,
// PowerShell): mai ACL o file veri fuori dalla cartella di prova.
const mortaDiProva = (gen, i, c) => { const m = join(gen, 'ombre-git-99999990' + i + '-' + c.repeat(16)); delSoloUtente(m); writeFileSync(join(m, 'f'), 'x'); return m }
const scartateIntere = gen => fsSync.readdirSync(gen).filter(n => /^ombre-scartata-[0-9a-f]{16}$/u.test(n) && existsSync(join(gen, n, 'f')))
// r15 V1: il tetto dei 3 s; il tempo salta di 2 s a ogni lettura: la prima cartella si toglie, la seconda torna scartata intera.
test('R78-96h R14-1 tetto dei 3 s: passato il tempo la cartella buona torna scartata, intera', { skip: !windows }, async t => {
    const { mod } = await cartellaPreparata(t, 'pulizia-h')
    const base = await mod.cartellaDelleOmbre(), gen = dirname(base)
    await mod.pulisciOmbreOrfane(base)
    const morte = [mortaDiProva(gen, 1, 'a'), mortaDiProva(gen, 2, 'b')].map(m => basename(m))
    const vero = Date.now
    let n = 0
    Date.now = () => vero() + (n++) * 2000
    try { await mod.pulisciOmbreOrfane(base) } finally { Date.now = vero }
    const nomi = fsSync.readdirSync(gen)
    assert.deepEqual(nomi.filter(x => morte.includes(x)), [])
    assert.equal(nomi.filter(x => x.startsWith('ombre-scartata-')).length, 1)
    assert.equal(scartateIntere(gen).length, 1)
})
// r15 V3: un file il cui percorso vero (realpath finto) e' fuori non si toglie, anche su un altro volume: relative() fra due
// volumi da' un percorso assoluto che non inizia con '..'. Nessun altro disco si tocca: realpath e' finto, relative() e' testo.
for (const altroVolume of [false, true]) {
    test('R78-96i R14-3 percorso vero fuori ' + (altroVolume ? 'su un altro volume' : 'sullo stesso volume') + ': il file resta', { skip: !windows }, async t => {
        const { mod } = await cartellaPreparata(t, 'pulizia-i' + Number(altroVolume))
        const base = await mod.cartellaDelleOmbre(), gen = dirname(base)
        await mod.pulisciOmbreOrfane(base)
        mortaDiProva(gen, 3, 'c')
        const lettera = base[0].toUpperCase() === 'Z' ? 'Y' : 'Z'
        const fuori = (altroVolume ? lettera : base[0]) + ':\\altrove-78\\f'
        const vero = fs.realpath
        let finti = 0
        fs.realpath = async (p, ...r) => String(p).endsWith('\\f') && basename(dirname(String(p))).startsWith('morta-') ? (finti++, fuori) : vero(p, ...r)
        syncBuiltinESMExports()
        try { await mod.pulisciOmbreOrfane(base) } finally { fs.realpath = vero; syncBuiltinESMExports() }
        assert.equal(finti, 1)
        assert.equal(scartateIntere(gen).length, 1, 'il file con il percorso vero fuori resta, nella scartata')
    })
}
// r15 N8, N13: la PowerShell delle ACL finta (la vera gira, poi l'uscita si cambia). Una PowerShell fallita con un'uscita
// parziale, o un numero di blocchi diverso da quello delle cartelle, rifiuta tutto: le cartelle tornano scartate, intere.
async function pulisciConAclFinta(mod, base, cambia) {
    const cp = (await import('node:child_process')).default
    const vero = cp.execFile
    let chiamate = 0
    cp.execFile = (file, args, ...resto) => {
        if (!/powershell\.exe$/iu.test(String(file)) || !args.join(' ').includes('GetAccessRules')) return vero(file, args, ...resto)
        const cb = resto.at(-1)
        chiamate++
        return vero(file, args, ...resto.slice(0, -1), (e, o, er) => cb(...cambia(e, String(o)), er))
    }
    syncBuiltinESMExports()
    try { await mod.pulisciOmbreOrfane(base) } finally { cp.execFile = vero; syncBuiltinESMExports() }
    return chiamate
}
test('R78-96j R14-1 PowerShell delle ACL fallita con uscita buona: nessuna cartella si toglie', { skip: !windows }, async t => {
    const { mod } = await cartellaPreparata(t, 'pulizia-j')
    const base = await mod.cartellaDelleOmbre(), gen = dirname(base)
    await mod.pulisciOmbreOrfane(base)
    mortaDiProva(gen, 4, 'd'); mortaDiProva(gen, 5, 'e')
    const chiamate = await pulisciConAclFinta(mod, base, (e, o) => {
        assert.equal(e, null)
        assert.equal(o.split(/^#\r?$/mu).length - 1, 2, 'la vera PowerShell da un blocco per cartella')
        return [Object.assign(Error('PowerShell finta: uscita 1'), { code: 1 }), o]
    })
    assert.equal(chiamate, 1)
    assert.equal(scartateIntere(gen).length, 2)
})
test('R78-96k R14-1 PowerShell delle ACL con un blocco in meno: nessuna cartella si toglie', { skip: !windows }, async t => {
    const { mod } = await cartellaPreparata(t, 'pulizia-k')
    const base = await mod.cartellaDelleOmbre(), gen = dirname(base)
    await mod.pulisciOmbreOrfane(base)
    mortaDiProva(gen, 6, 'f'); mortaDiProva(gen, 7, 'a')
    const chiamate = await pulisciConAclFinta(mod, base, (e, o) => [e, o.slice(0, o.lastIndexOf('#'))])
    assert.equal(chiamate, 1)
    assert.equal(scartateIntere(gen).length, 2)
})
// r15 N11: un giro di pulizia fallito non rompe la coda: la promessa si risolve e il giro dopo lavora.
test('R78-96l R14-1 un giro di pulizia fallito non spegne i successivi', { skip: !windows }, async t => {
    const { radice, mod } = await cartellaPreparata(t, 'pulizia-l')
    const base = await mod.cartellaDelleOmbre(), gen = dirname(base)
    await mod.pulisciOmbreOrfane(base)
    await assert.doesNotReject(mod.pulisciOmbreOrfane(join(radice, 'non-esiste-78')))
    const morta = mortaDiProva(gen, 8, 'b')
    await mod.pulisciOmbreOrfane(base)
    assert.equal(existsSync(morta), false)
    assert.deepEqual(fsSync.readdirSync(gen).filter(n => n.startsWith('ombre-scartata-')), [])
})
