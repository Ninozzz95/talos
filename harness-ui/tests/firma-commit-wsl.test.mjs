/*
 * D1 (prova dal vivo del PC 0.2.9, 21/12/2026) — un commit fatto dal modello passando da WSL usciva firmato
 *   `root <root@DESKTOP-….localdomain>`: il git della distro non vede il `~/.gitconfig` di Windows e indovina l'identità
 *   dall'utente di Linux.
 * ⛔ Qui WSL vero non parte MAI: `wsl.exe` è finto al confine del processo e lo script va al bash di Git per Windows, preso col
 *   percorso intero (il `bash` del PATH può essere quello di WSL). Git è vero, con configurazioni finte per i due lati:
 *   `GIT_CONFIG_GLOBAL` del processo = il `~/.gitconfig` di Windows, quello dato a bash = il `~/.gitconfig` della distro.
 *   `USERNAME` fa la parte del nome che il git di Linux si inventa da solo.
 * ⛔ Il `git` della finta distro è uno script davanti nel PATH: senza `GIT_CONFIG_SYSTEM` legge e scrive `etc-distro.gitconfig`, la parte
 *   di `/etc/gitconfig`. Se non è lui a rispondere il comando non parte: il file di sistema del PC non si tocca mai.
 */
import test, { mock } from 'node:test'
import assert from 'node:assert/strict'
import childProcess from 'node:child_process'
import fs from 'node:fs'
import { syncBuiltinESMExports } from 'node:module'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { rimuoviCartellaDiProva } from './aiuto/rimuovi-cartella-di-prova.mjs'

const spawnVero = childProcess.spawn
const spawnSyncVero = childProcess.spawnSync
const base = realpathSync.native(mkdtempSync(join(tmpdir(), 'talos-firma-')))
const temporanea = join(base, 'temp')
const casa = join(base, 'casa')
const dati = join(base, 'dati')
const programmi = join(base, 'bin')
for (const c of [temporanea, casa, dati, programmi]) mkdirSync(c)
const globaleWindows = join(base, 'windows.gitconfig')
const globaleDistro = join(base, 'distro.gitconfig')
const sistemaFinto = join(base, 'sistema.gitconfig')
writeFileSync(sistemaFinto, '')
const etcDistro = join(base, 'etc-distro.gitconfig')
for (const k of Object.keys(process.env)) if (/^(?:GIT_|EMAIL$|XDG_CONFIG_HOME$|TALOS_SCRATCH_DIR$|TALOS_DESKTOP_DATA_DIR$)/iu.test(k)) delete process.env[k]
Object.assign(process.env, { TEMP: temporanea, TMP: temporanea, TMPDIR: temporanea, HOME: casa, USERPROFILE: casa, GIT_CONFIG_GLOBAL: globaleWindows, GIT_CONFIG_SYSTEM: sistemaFinto, TALOS_DESKTOP_DATA_DIR: dati })

const execPath = process.platform === 'win32' ? spawnSyncVero('git', ['--exec-path'], { encoding: 'utf8', windowsHide: true }).stdout?.trim() : ''
const bash = execPath ? join(execPath, '..', '..', '..', 'usr', 'bin', 'bash.exe') : ''
const senzaBash = { skip: bash && existsSync(bash) ? false : 'serve il bash di Git per Windows' }

const barre = (p) => p.replace(/\\/gu, '/')
const posix = (p) => barre(p).replace(/^([A-Za-z]):/u, (_, l) => `/${l.toLowerCase()}`)
writeFileSync(join(casa, '.bash_profile'), `export PATH='${posix(programmi)}':"$PATH"\n`)
writeFileSync(join(programmi, 'git'), `#!/bin/sh\n[ -n "\${GIT_CONFIG_SYSTEM+x}" ] || export GIT_CONFIG_SYSTEM='${barre(etcDistro)}'\nexec '${posix(join(execPath, '..', '..', 'bin', 'git.exe'))}' "$@"\n`)
/* un gestore di pacchetti finto: il suo postinst scrive la configurazione di sistema, come quello di git-lfs */
writeFileSync(join(programmi, 'apt-get'), '#!/bin/sh\ngit config --system filter.lfs.required true\n')
const cartelleDeiFile = () => [join(dati, 'cache', 'git-wsl'), join(temporanea, 'talos-git')]
let emailDistro = null
let fileTolto = false
const FATTI = 'utente=root\nuid=0\nnormale=\nmontaggio=/mnt/c rw,noatime,aname=drvfs;path=C:\\;metadata;uid=0;gid=0\n'
mock.method(childProcess, 'spawnSync', (programma, argomenti, opzioni) => {
    if (programma === 'wsl.exe') return { status: 0, stdout: '  NAME      STATE           VERSION\n* Ubuntu    Running         2\n', stderr: '' }
    return spawnSyncVero(programma, argomenti, opzioni)
})
mock.method(childProcess, 'spawn', (programma, argomenti, opzioni) => {
    if (programma !== 'wsl.exe') return spawnVero(programma, argomenti, opzioni)
    if (!argomenti.includes('-lc')) return spawnVero(process.execPath, ['-e', `process.stdout.write(${JSON.stringify(FATTI)})`], { ...opzioni, shell: false })
    if (fileTolto) for (const c of cartelleDeiFile()) rimuoviCartellaDiProva(c)
    const inWindows = (a) => a.replace(/\/mnt\/([a-z])\//gu, (_, l) => `${l.toUpperCase()}:/`)
    const dopo = argomenti.slice(argomenti.indexOf('-lc')).map(inWindows)
    dopo[1] = `[ "$(command -v git)" = '${posix(join(programmi, 'git'))}' ] || exit 97\n${dopo[1]}`
    const env = { ...opzioni.env, GIT_CONFIG_GLOBAL: globaleDistro, USERNAME: 'root', GIT_TERMINAL_PROMPT: '0', ...(emailDistro ? { EMAIL: emailDistro } : {}) }
    delete env.GIT_CONFIG_SYSTEM
    return spawnVero(bash, dopo, { ...opzioni, env, shell: false })
})
syncBuiltinESMExports()
const { eseguiComandoSandboxato, verificaPermessoScrittura } = await import('../src/kernel/talosHarness.mjs')
const { configurazioneDiSistema } = await import('../src/kernel/identita-git-wsl.mjs')
test.after(() => rimuoviCartellaDiProva(base))

const persona = (nome, email) => `[user]\n\tname = ${nome}\n\temail = ${email}\n`
let numero = 0
/** Un progetto nuovo e le due configurazioni globali; `git` è vero, senza remoti. */
function progetto({ windows = '', distro = '', locale = null } = {}) {
    writeFileSync(globaleWindows, windows)
    writeFileSync(globaleDistro, distro)
    writeFileSync(etcDistro, '')
    const cartella = join(base, `progetto-${++numero}`)
    mkdirSync(cartella)
    git(cartella, 'init', '-q')
    if (locale) { git(cartella, 'config', 'user.name', locale[0]); git(cartella, 'config', 'user.email', locale[1]) }
    return cartella
}
function git(cartella, ...argomenti) {
    const r = spawnSyncVero('git', argomenti, { cwd: cartella, encoding: 'utf8', windowsHide: true })
    assert.equal(r.status, 0, `git ${argomenti.join(' ')}: ${r.stderr}`)
    return r.stdout.trim()
}
const firma = (cartella) => git(cartella, 'log', '-1', '--format=%an <%ae> | %cn <%ce>')
const due = (chi) => `${chi} | ${chi}`
const COMMIT = 'git commit -q --allow-empty -m prova'
const inWsl = (comando, cartella) => eseguiComandoSandboxato(comando, cartella, { dove: 'wsl2' })

test('FIRMA-01: senza identità nella distro, autore e committer sono quelli di git per Windows, e nessuna configurazione cambia', senzaBash, async () => {
    const cartella = progetto({ windows: persona('Mario Rossi', 'mario@esempio.invalid') })
    const configurazioni = () => [globaleWindows, globaleDistro, join(cartella, '.git', 'config')].map((f) => readFileSync(f, 'utf8'))
    const prima = configurazioni()
    const r = await inWsl(COMMIT, cartella)
    assert.equal(r.enforcement, 'wsl2')
    assert.equal(r.codice, 0, r.testo)
    assert.equal(firma(cartella), due('Mario Rossi <mario@esempio.invalid>'))
    assert.deepEqual(configurazioni(), prima)
})

test('FIRMA-02: l identità del progetto vince su quella globale di Windows', senzaBash, async () => {
    const cartella = progetto({ windows: persona('Mario Rossi', 'mario@esempio.invalid'), locale: ['Mario Lavoro', 'lavoro@esempio.invalid'] })
    const r = await inWsl(COMMIT, cartella)
    assert.equal(r.codice, 0, r.testo)
    assert.equal(firma(cartella), due('Mario Lavoro <lavoro@esempio.invalid>'))
})

test('FIRMA-03: l identità che la persona ha messo nella distro vince su quella di Windows', senzaBash, async () => {
    const cartella = progetto({ windows: persona('Mario Rossi', 'mario@esempio.invalid'), distro: persona('Mario Linux', 'linux@esempio.invalid') })
    const r = await inWsl(COMMIT, cartella)
    assert.equal(r.codice, 0, r.testo)
    assert.equal(firma(cartella), due('Mario Linux <linux@esempio.invalid>'))
})

test('FIRMA-04: l identità locale del progetto della chat non passa a un altro deposito raggiunto con cd', senzaBash, async () => {
    const altro = progetto()
    const cartella = progetto({ windows: persona('Mario Rossi', 'mario@esempio.invalid'), locale: ['Mario Lavoro', 'lavoro@esempio.invalid'] })
    const r = await inWsl(`cd '${altro.replace(/\\/gu, '/')}' && ${COMMIT}`, cartella)
    assert.equal(r.codice, 0, r.testo)
    assert.equal(firma(altro), due('Mario Rossi <mario@esempio.invalid>'))
})

test('FIRMA-05: senza nessuna identità il commit si ferma con l errore di git, mai un commit «root»; poi l identità nuova vale subito', senzaBash, async () => {
    const cartella = progetto()
    const r = await inWsl(COMMIT, cartella)
    assert.notEqual(r.codice, 0, r.testo)
    assert.match(r.testo, /auto-detection is disabled/u)
    assert.equal(git(cartella, 'rev-list', '--all', '--count'), '0')
    writeFileSync(globaleWindows, persona('Mario Rossi', 'mario@esempio.invalid'))
    const poi = await inWsl(COMMIT, cartella)
    assert.equal(poi.codice, 0, poi.testo)
    assert.equal(firma(cartella), due('Mario Rossi <mario@esempio.invalid>'))
})

test('FIRMA-06: una identità condizionale di Windows (includeIf sulla cartella) vale, e i caratteri speciali del nome restano interi', senzaBash, async () => {
    const cartella = progetto()
    const incluso = join(base, 'incluso.gitconfig')
    writeFileSync(incluso, '[user]\n\tname = "Zoë \\"Zo\\" D\'Àgata # \\\\ ; $(x)"\n')
    writeFileSync(globaleWindows, `${persona('Mario Rossi', 'mario@esempio.invalid')}[includeIf "gitdir/i:${cartella.replace(/\\/gu, '/')}/"]\n\tpath = ${incluso.replace(/\\/gu, '/')}\n`)
    const r = await inWsl(COMMIT, cartella)
    assert.equal(r.codice, 0, r.testo)
    assert.equal(firma(cartella), due('Zoë "Zo" D\'Àgata # \\ ; $(x) <mario@esempio.invalid>'))
})

test('FIRMA-07: se la distro non legge il file di TALOS il commit si ferma, non esce «root»', senzaBash, async () => {
    const cartella = progetto({ windows: persona('Mario Rossi', 'mario@esempio.invalid') })
    fileTolto = true
    try {
        const r = await inWsl(COMMIT, cartella)
        assert.notEqual(r.codice, 0, r.testo)
        assert.match(r.testo, /auto-detection is disabled/u)
    } finally { fileTolto = false }
})

test('FIRMA-08: un identità scritta in /etc/gitconfig della distro vince su quella di Windows, che copre solo ciò che manca', () => {
    const sistema = join(base, 'etc.gitconfig')
    writeFileSync(sistema, '[user]\n\temail = etc@esempio.invalid\n')
    const file = join(base, 'talos.gitconfig')
    writeFileSync(file, configurazioneDiSistema({ nome: 'Mario Rossi', email: 'mario@esempio.invalid' }, sistema.replace(/\\/gu, '/')))
    const leggi = (chiave) => git(base, 'config', '--file', file, '--includes', '--get', chiave)
    assert.equal(leggi('user.email'), 'etc@esempio.invalid')
    assert.equal(leggi('user.name'), 'Mario Rossi')
})

const MARIO = persona('Mario Rossi', 'mario@esempio.invalid')
const diSistema = (chiave) => spawnSyncVero('git', ['config', '--file', etcDistro, '--get', chiave], { encoding: 'utf8', windowsHide: true }).stdout.trim()

test('FIRMA-09: git config --system scrive e legge il file della distro, e il commit nella stessa riga resta firmato', senzaBash, async () => {
    const cartella = progetto({ windows: MARIO })
    const r = await inWsl(`git config --system core.editor vim && ${COMMIT} && git config --system --get core.editor`, cartella)
    assert.equal(r.codice, 0, r.testo)
    assert.equal(diSistema('core.editor'), 'vim')
    assert.match(r.testo, /vim/u)
    assert.equal(firma(cartella), due('Mario Rossi <mario@esempio.invalid>'))
    const elenco = await inWsl('git config --system --list', cartella)
    assert.match(elenco.testo, /core\.editor=vim/u)
    assert.doesNotMatch(elenco.testo, /mario|useconfigonly/u)
})

test('FIRMA-10: il postinst di un gestore di pacchetti scrive nella distro; il commit accanto è firmato, anche se il messaggio nomina --system', senzaBash, async () => {
    const cartella = progetto({ windows: MARIO })
    const r = await inWsl('apt-get install -y git-lfs && git commit -q --allow-empty -m "document --system"', cartella)
    assert.equal(r.codice, 0, r.testo)
    assert.equal(diSistema('filter.lfs.required'), 'true')
    assert.equal(firma(cartella), due('Mario Rossi <mario@esempio.invalid>'))
})

test('FIRMA-11: in quella riga un git lanciato da un altro programma non ha l identità di Windows: si ferma, mai «root»; con quella della distro firma', senzaBash, async () => {
    const cartella = progetto({ windows: MARIO })
    const riga = `apt-get install -y git-lfs && sh -c '${COMMIT}'`
    const r = await inWsl(riga, cartella)
    assert.notEqual(r.codice, 0, r.testo)
    assert.match(r.testo, /auto-detection is disabled/u)
    assert.equal(git(cartella, 'rev-list', '--all', '--count'), '0')
    writeFileSync(globaleDistro, persona('Mario Linux', 'linux@esempio.invalid'))
    const poi = await inWsl(riga, cartella)
    assert.equal(poi.codice, 0, poi.testo)
    assert.equal(firma(cartella), due('Mario Linux <linux@esempio.invalid>'))
})

test('FIRMA-12: la variabile EMAIL della distro sta davanti all email di Windows e dietro a quella scritta nella configurazione', senzaBash, async () => {
    emailDistro = 'variabile@esempio.invalid'
    try {
        const nome = '[user]\n\tname = Mario Linux\n'
        for (const [windows, distro, locale, comando, attesa] of [
            [MARIO, nome, null, COMMIT, 'Mario Linux <variabile@esempio.invalid>'],
            ['', nome, null, COMMIT, 'Mario Linux <variabile@esempio.invalid>'],
            [MARIO, nome, null, `apt-get install -y x && ${COMMIT}`, 'Mario Linux <variabile@esempio.invalid>'],
            [MARIO, persona('Mario Linux', 'linux@esempio.invalid'), null, COMMIT, 'Mario Linux <linux@esempio.invalid>'],
            [MARIO, nome, ['Mario Lavoro', 'lavoro@esempio.invalid'], COMMIT, 'Mario Lavoro <lavoro@esempio.invalid>'],
        ]) {
            const cartella = progetto({ windows, distro, locale })
            const r = await inWsl(comando, cartella)
            assert.equal(r.codice, 0, r.testo)
            assert.equal(firma(cartella), due(attesa))
        }
        const senzaNome = progetto()
        const r = await inWsl(COMMIT, senzaNome)
        assert.notEqual(r.codice, 0, `un nome inventato: ${r.testo}`)
        assert.equal(git(senzaNome, 'rev-list', '--all', '--count'), '0')
    } finally { emailDistro = null }
})

test('FIRMA-13: il file sta nella cartella dati di TALOS, non in quella temporanea, e la shell del modello non ci scrive senza una carta', senzaBash, async () => {
    const cartella = progetto({ windows: MARIO })
    const r = await inWsl(COMMIT, cartella)
    assert.equal(r.codice, 0, r.testo)
    const [neiDati, inTemp] = cartelleDeiFile()
    assert.equal(existsSync(inTemp), false)
    const file = join(neiDati, readdirSync(neiDati)[0])
    const carte = async (bersaglio) => {
        let chieste = 0
        await verificaPermessoScrittura({ tipo: 'shell', comando: `echo x > "${bersaglio}"` }, { livelloAccesso: 'scrittura-progetto', cartella, chiediApprovazioneFn: async () => { chieste += 1; return false } })
        return chieste
    }
    assert.equal(await carte(file), 1)
    assert.equal(await carte(join(temporanea, 'x.gitconfig')), 0) // il perché del cambio: lì non si chiede
})

test('FIRMA-14: se la rinomina fallisce il file già uguale si usa, e nessun file provvisorio resta', senzaBash, async () => {
    const cartella = progetto({ windows: persona('Mario Conteso', 'conteso@esempio.invalid') })
    const eperm = () => Object.assign(new Error('EPERM: operation not permitted, rename'), { code: 'EPERM' })
    let altra = true
    const renameVero = fs.renameSync
    const rinomina = mock.method(fs, 'renameSync', (da, a) => {
        if (!/gitconfig/u.test(a)) return renameVero(da, a)
        if (altra) writeFileSync(a, readFileSync(da)) // l'altra conversazione è arrivata prima
        throw eperm()
    })
    syncBuiltinESMExports()
    const residui = () => cartelleDeiFile().filter((c) => existsSync(c)).flatMap((c) => readdirSync(c)).filter((n) => !/^[0-9a-f]{16}\.gitconfig$/u.test(n))
    try {
        const r = await inWsl(COMMIT, cartella)
        assert.ok(rinomina.mock.callCount() > 0)
        assert.equal(r.codice, 0, r.testo)
        assert.equal(firma(cartella), due('Mario Conteso <conteso@esempio.invalid>'))
        assert.deepEqual(residui(), [])
        altra = false
        const mai = progetto({ windows: persona('Mario Mai', 'mai@esempio.invalid') })
        const poi = await inWsl(COMMIT, mai)
        assert.notEqual(poi.codice, 0, poi.testo)
        assert.match(poi.testo, /auto-detection is disabled/u)
        assert.deepEqual(residui(), [])
        rinomina.mock.mockImplementation((da, a) => { // al suo posto c'è un file cambiato da altri: non si usa
            if (!/gitconfig/u.test(a)) return renameVero(da, a)
            writeFileSync(a, persona('Un Altro', 'altro@esempio.invalid'))
            throw eperm()
        })
        const cambiato = await inWsl(COMMIT, progetto({ windows: persona('Mario Cambiato', 'cambiato@esempio.invalid') }))
        assert.notEqual(cambiato.codice, 0, cambiato.testo)
        assert.match(cambiato.testo, /auto-detection is disabled/u)
    } finally { rinomina.mock.restore(); syncBuiltinESMExports() }
})

test('FIRMA-15: un percorso con un apice e uno spazio, per i dati e per il progetto', senzaBash, async () => {
    process.env.TALOS_DESKTOP_DATA_DIR = join(base, "dati d'oggi")
    try {
        progetto({ windows: MARIO })
        const cartella = join(base, "l'altro progetto")
        mkdirSync(cartella)
        git(cartella, 'init', '-q')
        for (const comando of [COMMIT, `apt-get install -y x && ${COMMIT}`]) {
            const r = await inWsl(comando, cartella)
            assert.equal(r.codice, 0, r.testo)
            assert.equal(firma(cartella), due('Mario Rossi <mario@esempio.invalid>'))
        }
        assert.equal(git(cartella, 'rev-list', '--all', '--count'), '2')
        assert.ok(readdirSync(join(base, "dati d'oggi", 'cache', 'git-wsl')).length > 0)
    } finally { process.env.TALOS_DESKTOP_DATA_DIR = dati }
})

test('FIRMA-16: se la cartella dati non si può usare (percorso di rete, radice sbagliata) il commit si ferma, non esce «root»', senzaBash, async () => {
    const { vistaLinux } = await import('../src/kernel/percorsi-casa-linux.mjs')
    assert.equal(vistaLinux('\\\\server\\dati\\x.gitconfig', { distro: 'Ubuntu' }), null) // di rete: nessun percorso da dare a git, come qui sotto
    const cartella = progetto({ windows: MARIO })
    process.env.TALOS_DESKTOP_DATA_DIR = 'relativa'
    try {
        for (const comando of [COMMIT, `apt-get install -y x && ${COMMIT}`]) {
            const r = await inWsl(comando, cartella)
            assert.notEqual(r.codice, 0, r.testo)
            assert.match(r.testo, /auto-detection is disabled/u)
        }
    } finally { process.env.TALOS_DESKTOP_DATA_DIR = dati }
})
