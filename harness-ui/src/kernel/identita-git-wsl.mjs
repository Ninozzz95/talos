/*
 * D1 (prova dal vivo del PC 0.2.9, 21/12/2026) — CHI FIRMA UN COMMIT FATTO PASSANDO DA WSL.
 *   Il git della distro non vede il `~/.gitconfig` di Windows; senza un'identità sua la inventa dall'utente di Linux, e il commit
 *   usciva `root <root@DESKTOP-….localdomain>`.
 *
 * La cura: l'identità di Windows entra al posto della configurazione di SISTEMA della distro (`GIT_CONFIG_SYSTEM`, git ≥ 2.32), cioè al
 *   gradino più basso di git. L'ordine che ne esce è quello di git, senza regole nostre:
 *     riga (`-c`, `GIT_AUTHOR_*`) > progetto > `~/.gitconfig` della distro > `/etc/gitconfig` della distro > git per Windows.
 *   ⇒ Ciò che la persona ha scritto apposta nel progetto o nella distro vince. ⛔ Non `GIT_AUTHOR_*` né `GIT_CONFIG_COUNT`: starebbero
 *   SOPRA il progetto, anche dopo un `cd` in un altro deposito o un `git config user.email` nella stessa riga.
 *   `user.useConfigOnly=true` spegne l'identità inventata: se non ce n'è nessuna, git si ferma e lo spiega.
 *   `EMAIL` della distro è della persona: sta dopo `user.email` di progetto e distro, ma davanti all'email di Windows (`conEmail`).
 *
 * Il file è di TALOS e sta nella cartella dati, `<dati>/cache/git-wsl`, accanto alle ombre di git (letture-su-richiesta.mjs): la radice
 *   segue `TALOS_DESKTOP_DATA_DIR` e, nella CLI, la sua cartella (`pinKernelScratchRoot`). ⛔ Mai in `%TEMP%`: lì una scrittura della shell
 *   non chiede il permesso (`scritturaDellaShellFuori`, `temporaneeVere`), e una configurazione di git può far partire programmi. Se la
 *   distro non lo legge (rete, `/mnt` assente) git si ferma e lo spiega. Le configurazioni della persona non si scrivono mai.
 * L'identità letta da Windows si tiene in memoria 30 secondi: chi la cambia la vede nei commit al più tardi mezzo minuto dopo.
 *
 * Una riga che scrive la configurazione di sistema (`--system`, o un gestore di pacchetti col suo postinst) deve arrivare a
 *   `/etc/gitconfig`: lì `GIT_CONFIG_SYSTEM` non si esporta, e lo mette solo una funzione `git` della riga, tranne che per i comandi con
 *   `--system`. Così il commit accanto resta firmato; il git lanciato da un ALTRO programma della stessa riga usa la distro, o si ferma.
 *
 * ⛔ Non coperti, e detti: un git della distro più vecchio della 2.32 ignora `GIT_CONFIG_SYSTEM`; `sudo git` riparte da un ambiente pulito;
 *   un `--system` o un gestore di pacchetti DENTRO uno script, che la riga non nomina, da root scrive ancora nel file di TALOS.
 */
import { createHash, randomUUID } from 'node:crypto'
import { mkdirSync, readFileSync, realpathSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import { radiceScratch } from '../scratch.mjs'
import { eseguiGitReale, leggiChiaviConValore } from './git-sicuro.mjs'
import { vistaLinux, vistaWindows } from './percorsi-casa-linux.mjs'

/* Una lettura costa un avvio di git: l'identità COMPLETA si tiene mezzo minuto; una che manca si richiede ogni volta, così vale appena scritta. */
const DURATA_IDENTITA_MS = 30_000
const lette = new Map()

/**
 * `{ nome, email }` che git per Windows userebbe in `cartella`, inclusioni condizionali comprese. ⛔ Senza gli ambiti `local` e `worktree`:
 * quelli il git della distro li legge da sé nel deposito giusto, e portati qui passerebbero agli altri depositi della riga.
 */
async function identitaDiWindows(cartella, adesso = Date.now()) {
    const tenuta = lette.get(cartella)
    if (tenuta && adesso - tenuta.quando < DURATA_IDENTITA_MS) return tenuta.identita
    const uscita = await eseguiGitReale(['config', '--show-scope', '--null', '--get-regexp', '^user\\.(name|email)$'], cartella)
    const identita = { nome: null, email: null }
    for (const { ambito, chiave, valore } of leggiChiaviConValore(uscita)) {
        if (ambito !== 'local' && ambito !== 'worktree') identita[chiave === 'user.name' ? 'nome' : 'email'] = valore || null
    }
    if (identita.nome && identita.email) lette.set(cartella, { quando: adesso, identita })
    else lette.delete(cartella)
    return identita
}

/**
 * Il file che fa da configurazione di sistema: `/etc/gitconfig` è incluso DOPO, quindi ciò che c'è scritto lì vince.
 * `conEmail`: la distro ha la variabile `EMAIL`, che git usa solo senza `user.email` e senza `useConfigOnly`. Il nome inventato resta
 * chiuso lo stesso: un `user.name` vuoto al gradino più basso fa fermare git («empty ident name») se nessuno ne dà uno vero.
 */
export function configurazioneDiSistema({ nome, email }, sistema = '/etc/gitconfig', conEmail = false) {
    const riga = (chiave, valore) => `\t${chiave} = "${valore.replace(/[\\"]/gu, '\\$&').replace(/\n/gu, '\\n')}"\n`
    const persona = conEmail ? riga('name', nome ?? '') : `\tuseConfigOnly = true\n${nome ? riga('name', nome) : ''}${email ? riga('email', email) : ''}`
    return `# Written by TALOS for the commands it runs in WSL. Safe to delete.\n[user]\n${persona}[include]\n\tpath = ${sistema}\n`
}

const contenuto = (file) => { try { return readFileSync(file, 'utf8') } catch { return null } }

/** Scrive il file (il nome è l'impronta del contenuto) e ne dà il percorso Windows. Riscritto solo se manca o è stato cambiato. */
function scriviConfigurazione(testo) {
    const cartella = join(dirname(radiceScratch()), 'git-wsl')
    mkdirSync(cartella, { recursive: true })
    const file = join(realpathSync.native(cartella), `${createHash('sha256').update(testo).digest('hex').slice(0, 16)}.gitconfig`)
    if (contenuto(file) === testo) return file
    const nuovo = `${file}.${randomUUID()}`
    try {
        writeFileSync(nuovo, testo)
        renameSync(nuovo, file)
    } catch (errore) {
        rmSync(nuovo, { force: true })
        // Su Windows la rinomina su un file aperto da altri dà EPERM: se un'altra conversazione l'ha appena scritto uguale, va bene quello.
        if (contenuto(file) !== testo) throw errore
    }
    return file
}

/* La riga nomina `--system` (git accetta anche le abbreviazioni) o un gestore di pacchetti. Un nome di troppo costa poco: la riga firma lo stesso. */
const SCRIVE_LA_CONFIGURAZIONE_DI_SISTEMA = /--sy(?:s|st|ste|stem)?(?![\w-])|(?<![\w.-])(?:apt|apt-get|aptitude|nala|dpkg|dpkg-reconfigure|dnf|yum|rpm|apk|pacman|zypper)(?![\w-])/u
const SOLO_IDENTITA_SCRITTA = 'export GIT_CONFIG_COUNT=1 GIT_CONFIG_KEY_0=user.useConfigOnly GIT_CONFIG_VALUE_0=true'

/**
 * Le righe di shell da mettere prima di `comando`. Se il file non c'è o la distro non lo legge (o la persona ha già un suo
 * `GIT_CONFIG_SYSTEM`) resta almeno il divieto di inventare l'identità: un errore chiaro, mai un commit «root».
 */
export async function preludioIdentitaGit(cartella, distro, comando = '') {
    const citati = ["''", "''"]
    try {
        const diWindows = vistaWindows(cartella, { distro })
        const identita = await identitaDiWindows(/^[A-Za-z]:/u.test(diWindows) ? diWindows : homedir()) // una cartella solo di Linux: vale la configurazione globale
        for (const [i, conEmail] of [false, true].entries()) {
            const file = vistaLinux(scriviConfigurazione(configurazioneDiSistema(identita, undefined, conEmail)), { distro })
            if (file) citati[i] = `'${file.replace(/'/gu, "'\\''")}'`
        }
    } catch { /* senza file vale il ramo `elif` */ }
    const conFunzione = SCRIVE_LA_CONFIGURAZIONE_DI_SISTEMA.test(comando)
    const usa = conFunzione ? 'talos_git_system=' : 'export GIT_CONFIG_SYSTEM='
    return `if [ -z "\${GIT_CONFIG_SYSTEM+x}" ] && [ -z "\${EMAIL-}" ] && [ -r ${citati[0]} ]; then ${usa}${citati[0]}\n`
        + `elif [ -z "\${GIT_CONFIG_SYSTEM+x}" ] && [ -n "\${EMAIL-}" ] && [ -r ${citati[1]} ]; then ${usa}${citati[1]}\n`
        + `elif [ -z "\${GIT_CONFIG_COUNT+x}" ]; then ${SOLO_IDENTITA_SCRITTA}; fi\n`
        + (conFunzione ? FUNZIONE_GIT : '')
}

/* Fra parentesi tonde: una sottoshell, quindi niente resta nella riga della persona; `exec git` prende il programma, non la funzione.
   Il divieto messo per gli ALTRI programmi della riga (`talos_git_solo`) qui si toglie: lo dà già il file, che lascia passare `EMAIL`. */
const FUNZIONE_GIT = `if [ -n "\${talos_git_system-}" ]; then
if [ -z "\${GIT_CONFIG_COUNT+x}" ]; then talos_git_solo=1; ${SOLO_IDENTITA_SCRITTA}; fi
git() (
for a; do case "$a" in --sy|--sys|--syst|--syste|--system) exec git "$@";; esac; done
if [ -n "\${talos_git_solo-}" ]; then unset GIT_CONFIG_COUNT; fi
export GIT_CONFIG_SYSTEM="$talos_git_system"
exec git "$@"
)
fi
`
