/*
 * Riga 8 del registro dell owner (PC 0.2.7), forma degli allegati grandi punto 4, condizioni c e d del giudice (v3214): la shell del modello
 * e la vista `$TALOS_ALLEGATI` di UNA chat. Funzioni pure: il nucleo le chiama prima del giudice dei permessi e dopo il comando.
 *
 * - `esameDellaVista` guarda il comando con la variabile espansa:
 *   · una scrittura, cancellazione, spostamento o cambio di attributi dentro la vista ⇒ rifiuto (lo stesso motivo di `scrivi` su un allegato);
 *   · un altra vista (un altra chat) o la cartella vera dell archivio ⇒ rifiuto (condizione d: lettura senza carta SOLO nella vista di questa chat);
 *   · una salita (`..`) dalla vista ⇒ rifiuto;
 *   · altrimenti il comando va al giudice col percorso VERO della vista, e con lui la `radice` di questa chat (giro 3, giudice v3315,
 *     strada B): per il giudice la radice è un area di SOLA LETTURA fuori dal progetto. Un operando che sta lì dentro (un file da leggere)
 *     non chiede; un programma che GIRA lì dentro (dopo un cd) gira fuori dallo spazio di lavoro e chiede come ogni cartella di fuori.
 *     Prima (giro 1-2) il giudice riceveva una cartella finta del progetto (`.talos-allegati`): un programma lanciato dalla vista contava
 *     come lanciato nel progetto, e saliva da sé nella vista di un altra chat (revisore di sicurezza del giro 2, punto 1).
 * - `nascondiLaVista` (condizione c): nell uscita verso il modello il percorso vero (che contiene `C:\Users\<nome>`, decisione 72) diventa
 *   `$TALOS_ALLEGATI`. Scelta la SOSTITUZIONE, non una vista fuori dal profilo: i dati di TALOS stanno nel profilo per scelta (decisione 43),
 *   una cartella fuori (per esempio `C:\ProgramData`) sarebbe leggibile da ogni utente del PC, e i collegamenti fissi vogliono lo stesso volume.
 *
 * Concorrenti: Codex sostituisce i segreti nell uscita dei comandi prima del modello (`codex-rs/core/src/exec.rs`, redazione), Hermes
 *   dà al modello un `@file:` invece del percorso (`gateway/session_ancillary.py:137-180`).
 */
import { lstatSync, readdirSync, realpathSync } from 'node:fs'
import { win32 } from 'node:path'
import { scrittureDelComando } from './scritture-della-shell.mjs'
import { bloccoDelPavimento } from './pavimento-comandi.mjs' // giro 19: la domanda del pavimento sulla propria vista
import { confineDellaVista, luogoNelConfine } from './confine-allegati.mjs' // giro 2 (giudice v3313): il confine misurato sul disco

export const MOTIVO_VISTA_SOLA_LETTURA = 'REFUSED. The attached files in $TALOS_ALLEGATI are read-only: nothing was run. Read them (type, cat, Get-Content, findstr, grep, Select-String on one file; other commands ask first), or copy one into the project and change the copy.'
export const MOTIVO_ALTRA_VISTA = 'REFUSED. Only the attached files of THIS chat can be read, through $TALOS_ALLEGATI: the folder of another chat and the attachment archive are closed. Nothing was run.'
export const MOTIVO_VISTA_VIRGOLETTE = 'REFUSED. The folder of the attached files has characters (such as % ! $ or an apostrophe) that cannot be quoted safely where this command uses $TALOS_ALLEGATI: nothing was run. Write "$TALOS_ALLEGATI/<name>" as one word in double quotes, or read the file with leggi.'
export const MOTIVO_VISTA_INTERA = 'REFUSED. Use $TALOS_ALLEGATI whole, as the folder of the attached files of this chat: no parent folder (..), no piece of its path. Nothing was run.'

/* la variabile a pezzi: `%X:~0,60%`, `%X:\=\\%`, `${X:0:9}`, `${X%/*}`, `${#X}`, `$env:X.Substring(…)`, `$env:X[0]` */
const FORMA_NON_INTERA = /%TALOS_ALLEGATI:|\$\{[#!]?TALOS_ALLEGATI[:%#/^,@[]|\$\{[#!]TALOS_ALLEGATI|\$env:TALOS_ALLEGATI(?:\.[A-Za-z]|\[)/iu
/* `..` come pezzo di percorso (non `Report...pdf` né `v1..finale.docx`) */
const SALITA = /(?:^|[\\/\s"'=(,`])\.\.(?=$|[\\/\s"'),;&|`])/u
/* la cartella madre per nome: dirname, Split-Path, GetDirectoryName, `.Parent`, `.Directory(Name)`, i modificatori `%~d` `%~p` `%~s` `%~f` di for */
const MADRE = /\b(?:dirname|split-path|getdirectoryname)\b|\.(?:parent|directory(?:name)?)\b|%~[^%\s]*?[dpsf][^%\s]*?[a-z](?![a-z0-9_])/iu

const ATTRIBUTI = /(?:^|[\s;&|(])(?:attrib|icacls|cacls|takeown|chmod|chown|chattr|setfacl|set-itemproperty|sp|set-acl|fsutil|mklink|new-item)(?:\.exe)?(?=$|[\s;&|)])/iu
/* Riga 196, giro 19: le scritture di .NET (`[IO.File]::WriteAllText`, `::Copy`, `::new`, `(Get-Item x).Delete()`, `$t::Move`) non hanno
   bersagli che `scrittureDelComando` sappia leggere: in un comando che usa la vista potrebbero scrivere lì, quindi si rifiuta (si fallisce
   chiusi, come per un bersaglio illeggibile). Le letture di .NET (Read*, Exists, Get*, OpenRead, OpenText, Enumerate*) restano libere. */
const SCRITTURA_NET = /\[\s*(?:system\.)?(?:io(?:\.\w+)*|microsoft\.visualbasic\.fileio\.\w+)\s*\]\s*::\s*(?!(?:read\w*|exists|get\w*|openread|opentext|enumerate\w*|combine|join)\b)\w|\$[\w:]+\s*::\s*\w|\bnew-object\s+(?:-typename\s+)?['"]?(?:system\.)?io\.|\.(?:copyto|moveto|delete|create(?:text|subdirectory)?|appendtext|openwrite|encrypt|decrypt|set(?:accesscontrol|attributes|\w*time\w*))\s*\(/iu
/* Riga 196, giro 20 (revisione ROSSA del giro 19): `SCRITTURA_NET` è una lista di divieti e si scavalca con le parentesi
   (`([IO.File])::WriteAllText`), col nome tra virgolette (`[IO.File]::'Delete'`, `.'Delete'()`), o con forme che non conosce
   (`.Replace(`, `.Open(`, `.IsReadOnly = $false`). `normaleNet` toglie parentesi, virgolette, spazi e `System.` prima dell esame;
   `SCRITTURA_SU_FILE` aggiunge le forme dei file (`.Open*(`, `.Replace(` su Get-Item, ogni assegnazione a una proprietà: `.IsReadOnly =`). */
const SCRITTURA_SU_FILE = /\.\s*open\w*\s*\(|\(\s*(?:get-item|gi|get-childitem|gci|dir|ls)\b[^()]*\)\s*\.\s*(?:replace|encrypt|decrypt)\s*\(|(?:[)\]}]|\$\w+(?::\w+)?)\s*\.\s*\w+\s*(?:[-+*/%]|\?\?)?=(?!=)/iu
function normaleNet(testo) {
  let t = String(testo ?? '').replace(/\[\s*system\s*\.\s*/giu, '[').replace(/\[\s*([\w.]+)\s*\]/gu, '[$1]')
  for (let prima = ''; prima !== t;) { prima = t; t = t.replace(/\(\s*(\[[\w.]+\])\s*\)/gu, '$1') }
  return t.replace(/(?<!\s)\s*::\s*/gu, '::').replace(/::(['"])(\w+)\1/gu, '::$2').replace(/\.\s*(['"])(\w+)\1/gu, '.$2').toLowerCase()
}
/* La lista delle LETTURE (una lista di permessi, mai di divieti; nel dubbio si chiede), come il parser letterale di Codex */
const LETTURE_STATICHE = new Map([['[io.file]', new Set(['readalltext', 'readallbytes', 'readalllines', 'readlines', 'exists'])], ['[io.path]', new Set(['getfilename', 'getextension', 'combine', 'getfullpath'])]])
const PROPRIETA_LETTE = new Set(['length', 'count', 'hash', 'name', 'fullname'])
/** Vero solo se ogni uso di .NET o di un membro nel testo è una lettura della lista: ogni `::`, ogni `.Metodo(`, ogni assegnazione a una
 *  proprietà, ogni proprietà fuori lista, `$var::`, `[tipo]'...'`, `% Metodo`, i nomi dinamici e gli accenti gravi fanno restare la domanda. */
export function usiNetSoloLetture(testo) {
  const t = normaleNet(testo)
  if (t.includes('`')) return false
  for (const m of t.matchAll(/::/gu)) {
    const tipo = /(\[[\w.]+\])$/u.exec(t.slice(0, m.index))?.[1]
    const nome = /^\w+/u.exec(t.slice(m.index + 2))?.[0]
    if (!tipo || !nome || !LETTURE_STATICHE.get(tipo)?.has(nome)) return false
  }
  if (/\[[a-z_][\w.]*\]\s*['"$(]/u.test(t)) return false // un cast: `[IO.FileInfo]'a'`, `[type]$x`
  if (/\.\s*[$('"]/u.test(t)) return false // un nome dinamico: `.$m()`, `.('Delete')()`, `."$x"()`
  if (/\.\s*\w+\s*\(/u.test(t)) return false // un metodo: nessuno è nella lista
  if (/\.\s*\w+\s*(?:[-+*/%]|\?\?)?=(?!=)/u.test(t)) return false // un assegnazione a una proprietà, anche di una della lista
  for (const m of t.matchAll(/(?:[)\]}]|\$\w+(?::\w+)?)\s*\.\s*(\w+)/gu)) if (!PROPRIETA_LETTE.has(m[1])) return false
  if (/(?:^|[|;&{(\s])(?:%|foreach(?:-object)?)\s+(?:-m\w*\s+)?['"]?[a-z_]/u.test(t)) return false // `% Delete`: un metodo senza parentesi
  return true
}
const FORME_DELLA_VARIABILE = [/\$\{TALOS_ALLEGATI\}/gu, /\$env:TALOS_ALLEGATI\b/giu, /%TALOS_ALLEGATI%/giu, /\$TALOS_ALLEGATI\b/gu]

const barre = (p) => String(p).replace(/\\/gu, '/')
const normale = (p) => barre(p).replace(/\/+$/u, '').toLowerCase()
const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&')
/** Le grafie di un percorso di Windows: con le barre all indietro o in avanti, e come lo vede WSL (`/mnt/c/...`). */
function grafie(percorso) {
  const avanti = barre(percorso).replace(/\/+$/u, '')
  const forme = new Set([avanti, avanti.replace(/\//gu, '\\')])
  const disco = /^([A-Za-z]):\//u.exec(avanti)
  if (disco) forme.add(`/mnt/${disco[1].toLowerCase()}${avanti.slice(2)}`)
  return [...forme].sort((a, b) => b.length - a.length)
}

/*
 * 029 (giudice 17/12 11:50): il percorso entrava SENZA virgolette. Con uno spazio o una `&` nel nome del profilo (`C:\Users\Mario Rossi\…`)
 * `type %TALOS_ALLEGATI%\a.txt` diventava due comandi in cmd, due argomenti in bash e PowerShell. Ora il percorso entra fra le virgolette
 * della shell che lo esegue; dentro virgolette che il comando ha già entra nudo; quando non si può rendere sicuro l espansione si rifiuta
 * (`null` ⇒ `esameDellaVista` rifiuta col suo motivo), mai un passaggio in silenzio. Un percorso «piano» (lettere, cifre, `_ . : \ / + ~ -`)
 * entra come prima. Il testo che va al giudice e quello che gira restano LO STESSO testo (righe 124-131).
 * - Windows, forme `%X%`, `$X`, `${X}`: gira in cmd (`shell: true` = ComSpec) o, dopo `comandoConLaVistaInWsl`, in bash. Doppie virgolette
 *   attorno alla parola intera (la coda resta dentro: la traduzione per WSL la segue fino alla virgoletta), che valgono uguali in cmd e in
 *   bash; fuori `% ! " $ \``, che cmd o bash espandono anche fra doppie. Il contesto si legge con le regole di cmd (solo `"`, `^` fuori) E con
 *   quelle di bash: se non concordano (`\"`, `^"`) si rifiuta. Barre finali tolte: `"C:\x\"` sarebbe una virgoletta protetta.
 * - Windows, forma `$env:X` (PowerShell): apici attorno alla parola, nudo dentro apici già aperti; fuori gli speciali di PowerShell e di cmd
 *   e l apice (raddoppiato non resterebbe uguale al percorso che il giudice cerca), e una coda con `$` (gli apici la spegnerebbero).
 * - Linux e telefono: apici attorno al percorso (sh unisce `'…'/a.txt`); con un apice dentro, doppie se non ha `$ \` " \ !`.
 * Concorrenti: Hermes `tools/environments/local.py` (`shlex.quote` dei percorsi), Codex `shlex::try_join`, Claude Code `shell-quote`.
 */
const PERCORSO_PIANO = /^[\p{L}\p{N}_.:\\/+~-]*$/u
const CODA_DELLA_PAROLA = /^[^\s"'<>|&;()`^]*/u
const FINE_DELLA_PAROLA = /^(?:$|[\s<>|&;()])/u
// Giro 2 (giudice, revisione GIALLA): PowerShell chiude i suoi testi anche su ‘ ’ ‚ ‛ “ ” „ (O’Brien rompeva gli apici e passava un
// Remove-Item); le virgolette larghe ＂ ＇ diventano " ' nei programmi che leggono la riga in ANSI. Rifiutate in tutte e due le forme.
const VIRGOLETTE_STRANE = '\u2018-\u201E\uFF02\uFF07'
const SPECIALI_FRA_DOPPIE = new RegExp(`[%!"$\`${VIRGOLETTE_STRANE}]`, 'u')
const SPECIALI_POWERSHELL = new RegExp(`[%!"$\`;{}|&<>^()#',${VIRGOLETTE_STRANE}]`, 'u')
const SPECIALI_SH_FRA_DOPPIE = /[$`"\\!]/u

/** cmd: dove si apre il `"…"` che contiene `fino` (-1 = fuori)? Solo `"` apre e chiude; fuori, `^` protegge il carattere dopo. */
function aperturaDelleDoppieDiCmd(testo, fino) {
  let apertura = -1
  for (let i = 0; i < fino; i += 1) {
    if (apertura >= 0) { if (testo[i] === '"') apertura = -1 }
    else if (testo[i] === '^') i += 1
    else if (testo[i] === '"') apertura = i
  }
  return apertura
}
/** sh: `fuori`, `doppie` o `apici` (la barra protegge fuori dagli apici). */
function contestoSh(testo, fino) {
  let stato = 'fuori'
  for (let i = 0; i < fino; i += 1) {
    const c = testo[i]
    if (stato === 'apici') { if (c === "'") stato = 'fuori' }
    else if (c === '\\') i += 1
    else if (stato === 'doppie') { if (c === '"') stato = 'fuori' }
    else if (c === "'") stato = 'apici'
    else if (c === '"') stato = 'doppie'
  }
  return stato
}

/** Il testo che prende il posto di UNA occorrenza, e quanti caratteri della coda consuma; `null` = non si può rendere sicuro. */
function sostituto(testo, occ, percorso, windows) {
  const dopo = testo.slice(occ.a)
  const coda = CODA_DELLA_PAROLA.exec(dopo)[0]
  const oltre = dopo.slice(coda.length)
  if (occ.powershell) {
    if (!windows || SPECIALI_POWERSHELL.test(percorso) || testo.includes('\\"') || testo.includes('""')) return null
    // Giro 2: gli apici si contano solo nel testo fra doppie di cmd che contiene la variabile; un apice prima di quel testo (`echo it's &`),
    // in un altro testo fra doppie o un accento grave prima: nel dubbio si rifiuta.
    const apertura = aperturaDelleDoppieDiCmd(testo, occ.da)
    const prima = testo.slice(apertura + 1, occ.da)
    if (/'/u.test(testo.slice(0, apertura + 1)) || (apertura < 0 && /'/u.test(prima)) || prima.includes('`')) return null
    const apiciAperti = (prima.match(/'/gu) ?? []).length % 2 === 1
    if (apiciAperti) return { testo: percorso, consumati: 0 }
    // Giro 2: dopo la parola, `"` vale come fine solo se chiude le doppie di cmd aperte prima (`$env:X"\a.txt"` si rifiuta, come per cmd).
    const fine = FINE_DELLA_PAROLA.test(oltre) || (apertura >= 0 && /^"(?:$|[\s<>|&;()])/u.test(oltre))
    if (/[$`]/u.test(coda) || !fine) return null
    return { testo: `'${percorso}${coda}'`, consumati: coda.length }
  }
  const sh = contestoSh(testo, occ.da)
  if (!windows) {
    if (sh === 'doppie') return SPECIALI_SH_FRA_DOPPIE.test(percorso) ? null : { testo: percorso, consumati: 0 }
    if (sh === 'apici') return percorso.includes("'") ? null : { testo: percorso, consumati: 0 }
    if (!percorso.includes("'")) return { testo: `'${percorso}'`, consumati: 0 }
    return SPECIALI_SH_FRA_DOPPIE.test(percorso) ? null : { testo: `"${percorso}"`, consumati: 0 }
  }
  if (SPECIALI_FRA_DOPPIE.test(percorso) || (sh === 'apici' && percorso.includes("'"))) return null
  // Giro 2: `%%X%%` (call, for) espande due volte; fra doppie che non si aprono subito prima della variabile (`cmd /c "type %X%"`,
  // `powershell -Command "…"`, `python -c "…"`) la riga la rilegge un altro programma, che spezzerebbe il percorso nudo: nel dubbio si
  // rifiuta. `type "%X%\a.txt"`, un solo argomento fra doppie, resta come era.
  if (testo[occ.da - 1] === '%') return null
  const apertura = aperturaDelleDoppieDiCmd(testo, occ.da)
  if (apertura >= 0 && apertura !== occ.da - 1) return null
  if (apertura >= 0) return sh === 'fuori' ? null : { testo: percorso, consumati: 0 }
  if (sh === 'doppie' || !FINE_DELLA_PAROLA.test(oltre)) return null
  return { testo: `"${`${percorso}${coda}`.replace(/\\+$/u, '')}"`, consumati: coda.length }
}

/**
 * Il comando con `$TALOS_ALLEGATI` (in ogni forma) al posto del percorso vero, fra le virgolette giuste; `null` quando non si può fare in
 * modo sicuro (il chiamante rifiuta). `piattaforma` dice la shell: `win32` cmd (o bash in WSL), il resto sh.
 */
export function espandiLaVista(comando, cartellaVista, { piattaforma = process.platform } = {}) {
  const testo = String(comando ?? '')
  const percorso = String(cartellaVista)
  const trovate = []
  FORME_DELLA_VARIABILE.forEach((forma, i) => { for (const m of testo.matchAll(forma)) trovate.push({ da: m.index, a: m.index + m[0].length, powershell: i === 1 }) })
  if (trovate.length === 0) return testo
  trovate.sort((x, y) => x.da - y.da)
  if (PERCORSO_PIANO.test(percorso)) {
    let fuori = '', da = 0
    for (const occ of trovate) { if (occ.da < da) continue; fuori += testo.slice(da, occ.da) + percorso; da = occ.a }
    return fuori + testo.slice(da)
  }
  let fuori = '', da = 0
  for (const occ of trovate) {
    if (occ.da < da) return null // una seconda occorrenza dentro la coda già messa fra virgolette
    const s = sostituto(testo, occ, percorso, piattaforma === 'win32')
    if (s === null) return null
    fuori += testo.slice(da, occ.da) + s.testo
    da = occ.a + s.consumati
  }
  return fuori + testo.slice(da)
}

/** L ambiente delle variabili che il comando può nominare per arrivare all archivio (`%APPDATA%\TALOS\...`), espanso solo per il controllo. */
function espandiAmbiente(testo, ambiente) {
  return testo
    .replace(/%([A-Za-z_][A-Za-z0-9_]*)%/gu, (tutto, nome) => (typeof ambiente[nome] === 'string' ? ambiente[nome] : tutto))
    .replace(/\$env:([A-Za-z_][A-Za-z0-9_]*)/giu, (tutto, nome) => (typeof ambiente[nome] === 'string' ? ambiente[nome] : tutto))
    .replace(/\$\{?([A-Za-z_][A-Za-z0-9_]*)\}?/gu, (tutto, nome) => (typeof ambiente[nome] === 'string' ? ambiente[nome] : tutto))
    .replace(/(^|[\s"'=])~(?=[\\/])/gu, (tutto, prima) => (typeof ambiente.USERPROFILE === 'string' ? `${prima}${ambiente.USERPROFILE}` : tutto))
}

/**
 * `vista`: `{ cartella, radiciProtette: [radice delle viste, radice dell archivio] }`. Ritorna `{ rifiuto }` oppure `{ comando }` per il giudice.
 */
export function esameDellaVista(comando, vista, { cartella, ambiente = process.env, piattaforma = process.platform } = {}) {
  const originale = String(comando ?? '')
  if (!vista || typeof vista.cartella !== 'string' || vista.cartella === '') return { comando: originale }
  const radice = vista.cartella // giro 3: va al giudice con ogni comando, anche con quello che non la nomina (una giunzione, un percorso a mano)
  const espanso = espandiLaVista(originale, vista.cartella, { piattaforma })
  if (espanso === null) return { rifiuto: MOTIVO_VISTA_VIRGOLETTE } // 029: il percorso non entra sicuro fra le virgolette di questa shell
  const nostra = normale(vista.cartella)
  const perIlControllo = barre(espandiAmbiente(espanso, { ...ambiente, TALOS_ALLEGATI: vista.cartella })).toLowerCase().replace(/\/{2,}/gu, '/')
  const nomina = perIlControllo.includes(nostra) || [...grafie(vista.cartella)].some((g) => perIlControllo.includes(barre(g).toLowerCase()))
  /* condizione d: le altre viste e l archivio vero, anche scritti per esteso o con le variabili dell ambiente */
  for (const radice of Array.isArray(vista.radiciProtette) ? vista.radiciProtette : []) {
    if (typeof radice !== 'string' || radice === '') continue
    for (const forma of grafie(radice)) {
      const r = barre(forma).toLowerCase()
      let da = perIlControllo.indexOf(r)
      while (da !== -1) {
        const dopo = perIlControllo.slice(da)
        const dentroLaNostra = dopo.startsWith(nostra) && /^(?:$|[/\s"'`;&|)<>])/u.test(dopo.slice(nostra.length))
        if (!dentroLaNostra) return { rifiuto: MOTIVO_ALTRA_VISTA }
        da = perIlControllo.indexOf(r, da + 1)
      }
    }
  }
  /* la variabile si usa INTERA, come cartella: niente pezzi (`%X:~0,60%`, `${X:0:9}`, `${X%/*}`), niente cartella madre (`..`, dirname,
     Split-Path, `.Parent`, `%~dpI`): portano fuori dalla vista (condizione d) e mostrano il profilo (condizione c) */
  if (FORMA_NON_INTERA.test(originale)) return { rifiuto: MOTIVO_VISTA_INTERA }
  if (nomina && (SALITA.test(espanso) || MADRE.test(espanso))) return { rifiuto: MOTIVO_ALTRA_VISTA }
  /*
   * Giro 2, cura di struttura (scelta A): ogni comando semplice, dalla cartella dove gira davvero (dopo cd, pushd, Set-Location, popd), con
   * ogni sua parola risolta in percorso assoluto, e i bersagli delle scritture: tutto si misura sul disco (`luogoNelConfine`). Un posto
   * della cartella comune fuori dalla nostra vista ⇒ rifiuto; scrivere nella nostra ⇒ rifiuto; una cartella che non si sa dopo un cd in un
   * comando che usa la vista ⇒ rifiuto (si fallisce chiusi). Vale per ogni comando, anche quello che non nomina la vista (una giunzione).
   */
  const confine = confineDellaVista(vista)
  let altra = false, toccaLaNostra = false, cartellaIgnota = false, osservati = 0
  const luogo = (p) => { const l = luogoNelConfine(p, confine); if (l === 'altra') altra = true; else if (l === 'nostra') toccaLaNostra = true; return l }
  const osserva = ({ cartella: qui, parole, risolvi }) => {
    osservati += 1
    if (qui === null) { cartellaIgnota = true; return }
    luogo(qui)
    for (const { testo } of parole) {
      for (const pezzo of pezziDiUnaParola(testo)) {
        let assoluto = null
        try { assoluto = /^\\\\/u.test(pezzo) ? pezzo : risolvi(daWsl(pezzo)) } catch { assoluto = null }
        if (typeof assoluto === 'string' && assoluto !== '') luogo(assoluto)
      }
    }
  }
  let letto
  try { letto = scrittureDelComando(espanso, { cartella, piattaforma, ambiente: { ...ambiente, TALOS_ALLEGATI: vista.cartella }, osserva }) } catch { return { rifiuto: MOTIVO_VISTA_SOLA_LETTURA } }
  const toccati = (letto.bersagli ?? []).map((b) => (typeof b === 'string' ? b : b?.percorso ?? '')).filter(Boolean)
  const scriveNellaNostra = toccati.map((b) => luogo(b)).includes('nostra')
  if (altra) return { rifiuto: MOTIVO_ALTRA_VISTA }
  const usaLaVista = nomina || toccaLaNostra
  if (usaLaVista && (cartellaIgnota || (osservati === 0 && originale.trim() !== ''))) return { rifiuto: MOTIVO_ALTRA_VISTA }
  /* i bersagli sono le scritture (rm, del, mv, redirezioni, la destinazione di copy); gli operandi sono letture e restano liberi */
  if (scriveNellaNostra) return { rifiuto: MOTIVO_VISTA_SOLA_LETTURA }
  if (!usaLaVista) return { comando: originale, eseguire: originale, radice }
  const netNormale = normaleNet(espanso)
  if (ATTRIBUTI.test(espanso) || SCRITTURA_NET.test(espanso) || SCRITTURA_NET.test(netNormale) || SCRITTURA_SU_FILE.test(netNormale)) return { rifiuto: MOTIVO_VISTA_SOLA_LETTURA }
  /* un bersaglio che non si legge (una variabile ignota, un sotto-comando) in un comando che usa la vista: potrebbe essere la vista */
  if ((letto.illeggibili ?? []).length > 0) return { rifiuto: MOTIVO_VISTA_SOLA_LETTURA }
  if (!nomina) return { comando: originale, eseguire: originale, nomina: false, radice }
  /* `eseguire`: cmd.exe non espande `$TALOS_ALLEGATI` (la forma della riga al modello), quindi il comando parte con il percorso già scritto.
     Giro 3 (strada B): il giudice riceve lo STESSO testo che gira, col percorso vero; nessuna cartella finta del progetto. */
  return { comando: espanso, eseguire: espanso, nomina: true, radice }
}

/** Una parola e i valori che porta (`--file=x`, `-Path:x`, `/X:x`, `if=x`): ognuno può essere un percorso. */
function pezziDiUnaParola(testo) {
  const t = String(testo ?? '')
  if (t === '' || /^[a-z][a-z0-9+.-]+:\/\//iu.test(t)) return []
  const pezzi = [t]
  const valore = /^(?:--?[^\s=:]+|\/[A-Za-z]+|[A-Za-z_]\w*)[=:](.+)$/su.exec(t)?.[1]
  if (valore && !/^[A-Za-z]:[\\/]/u.test(t)) pezzi.push(valore)
  return pezzi
}
/** `/mnt/c/x` (WSL) ⇒ `C:\x`: il disco di Windows visto da Linux è lo stesso posto. */
const daWsl = (p) => String(p).replace(/^\/mnt\/([A-Za-z])(?=\/|$)/u, (_, l) => `${l.toUpperCase()}:`).replace(/^([A-Za-z]:)$/u, '$1\\')

/**
 * Il comando che gira in WSL: il percorso di Windows della vista (con ciò che segue fino alla fine della parola) diventa `/mnt/<lettera>/…`
 * con le barre in avanti, e `TALOS_ALLEGATI` si esporta (l ambiente di Windows non passa a wsl.exe). Senza vista il comando resta identico.
 */
export function comandoConLaVistaInWsl(comando, cartellaVista) {
  if (typeof comando !== 'string' || typeof cartellaVista !== 'string' || !/^[A-Za-z]:[\\/]/u.test(cartellaVista)) return comando
  const avanti = barre(cartellaVista).replace(/\/+$/u, '')
  const inWsl = `/mnt/${avanti[0].toLowerCase()}${avanti.slice(2)}`
  const forme = [avanti, avanti.replace(/\//gu, '\\')].map(escapeRe).join('|')
  const tradotto = comando.replace(new RegExp(`(?:${forme})((?:[\\\\/][^\\s"'<>|&;]*)?)`, 'giu'), (_, coda) => inWsl + coda.replace(/\\/gu, '/'))
  return `export TALOS_ALLEGATI='${inWsl.replace(/'/gu, "'\\''")}'\n${tradotto}`
}

/*
 * Riga 196, giro 19 (decisione 375: niente rumore in più sui propri allegati). Il pavimento (`pavimento-comandi.mjs`) chiede per ogni
 * percorso assoluto e per `$env:X` seguito da altro: la propria vista, già esaminata da `esameDellaVista` (niente scrittura lì, niente altra
 * vista, niente cartella madre), gli arrivava così e chiedeva una carta per una lettura. Qui, SOLO per il pavimento e SOLO dopo quell esame,
 * la vista (col percorso vero, come la scrive `esameDellaVista`) diventa il nome chiuso `TALOS_ALLEGATI` e la cartella del progetto scritta
 * per esteso diventa relativa. Il resto della riga (programmi, rete, redirezioni fuori, `..`) il pavimento lo giudica come prima.
 */
const NOME_PER_IL_PAVIMENTO = 'TALOS_ALLEGATI'
export function testoPerIlPavimento(comandoVisto, cartellaVista, cartella) {
  let testo = String(comandoVisto ?? '')
  /* senza vista (null) solo la cartella del progetto: la seconda lettura, dove la vista resta assoluta e una scrittura lì chiede ancora */
  if (typeof cartellaVista === 'string' && /^[A-Za-z]:[\\/]./u.test(cartellaVista)) for (const forma of grafie(cartellaVista)) testo = testo.replace(new RegExp(`${escapeRe(forma)}(?=$|[\\\\/\\s"'\`;&|)<>])`, 'giu'), NOME_PER_IL_PAVIMENTO)
  if (typeof cartella === 'string' && /^[A-Za-z]:[\\/]./u.test(cartella)) {
    for (const forma of grafie(cartella)) testo = testo.replace(new RegExp(`${escapeRe(forma)}[\\\\/](?=[\\w.-])`, 'giu'), '')
  }
  return testo
}

/*
 * Riga 196, giro 23 (decisione dell owner 17/12 14:39, «Solo letture semplici»; revisione ROSSA del giro 22: `sort {[a]*,-o} ~/.bashrc a.txt`
 * con le graffe di bash, `type <vista>\a.txt C:\Windows\win.ini > <progetto>\out.txt`, `copy <vista>\a.txt+C:\Windows\win.ini` passavano
 * con 0 carte). La domanda cade SOLO per sei letture: type, cat, Get-Content (gc), findstr, grep, Select-String (sls), ognuna su UN solo
 * file, tutto dentro la vista (controllato sul disco), con poche opzioni note che non scrivono e non scendono nelle cartelle.
 * sort, copy, Copy-Item, dir, ls, where, more, forfiles, .NET, `cd` nella vista, head, sha256sum, ogni altro programma: la domanda resta.
 * Fuori dalle virgolette niente jolly né espansioni (`*` `?` `[` `]` `{` `}` `~`), niente liste (`,` `+`), niente `(` `)`, `$`, `@`.
 */
const SEPARATORI = ';&|\r\n'
const NUMERO = /^\d+$/u
/* un opzione anche coi trattini unicode, che PowerShell legge come `-` */
const OPZIONE = /^[-/\u2010-\u2015\u2212\ufe58\ufe63\uff0d]/u
const LETTURE_SEMPLICI = new Map([
  ['type', {}],
  ['cat', { segni: /^-n$/u }],
  ['get-content', { segni: /^-raw$/u, conNumero: /^-(?:totalcount|tail|head|first|last)$/u, conNome: /^-encoding$/u, conPercorso: /^-(?:path|literalpath|lp)$/u }],
  ['findstr', { modello: true, segni: /^\/[inv]$/u, modelloDentro: /^\/c:./u }],
  ['grep', { modello: true, segni: /^-[invcw]+$/u }],
  ['select-string', { modello: true, segni: /^-(?:simplematch|casesensitive)$/u, conModello: /^-pattern$/u, conPercorso: /^-(?:path|literalpath)$/u }],
])
LETTURE_SEMPLICI.set('gc', LETTURE_SEMPLICI.get('get-content'))
LETTURE_SEMPLICI.set('sls', LETTURE_SEMPLICI.get('select-string'))
/** La parola come la legge la shell: senza virgolette e senza `\` (`"/o"`, `''-o`, `\-delete` sono opzioni). */
const comeLaShell = (g) => g.replace(/["'\\]/gu, '').toLowerCase()
/** Le parole di un comando semplice: le virgolette restano nel testo grezzo. */
function paroleDelComando(testo) {
  const parole = []
  let q = null, inizio = -1
  for (let i = 0; i <= testo.length; i++) {
    const c = testo[i]
    if (q) { if (c === q) q = null; else if (c === undefined) return null; continue }
    if (c === undefined || /\s/u.test(c)) {
      if (inizio !== -1) parole.push({ grezzo: testo.slice(inizio, i), da: inizio }), inizio = -1
      continue
    }
    if (inizio === -1) inizio = i
    if (c === '"' || c === "'") q = c
  }
  return parole
}
const valore = (p) => p.replace(/["']/gu, '')
const senzaVirgoletteEsterne = (t) => { const s = t.trim(); return s.length >= 2 && s.startsWith('"') && s.endsWith('"') ? s.slice(1, -1) : s }
/*
 * Riga 196, giro 25 (MEDIO 2 del giro 24: U+0085, che PowerShell prende per uno spazio e `\s` no). Regole di struttura, non liste:
 * fuori dal nome di un file della vista solo ASCII stampabile (niente tab); nel nome solo lettere, segni, cifre e `. _ - ( ) [ ] spazio`.
 * I sosia di virgolette e trattini (anche quelli che Unicode chiama lettere, come U+02BC) chiudono la strada anche dentro il nome.
 */
const NOME_DEL_FILE = /^[\p{L}\p{M}\p{N}._\-()[\] ]+$/u
const SOSIA = /[\u00ab\u00b4\u00bb\u02b9-\u02bc\u02c8\u02ee\u2010-\u2015\u2018-\u201f\u2032-\u2037\u2039\u203a\u2212\u300c-\u300f\ufe58\ufe63\uff02\uff07\uff0d]/u
/*
 * Riga 196, giro 26 (MEDIO della revisione del giro 25): con la code page ANSI 1252, Windows converte per best-fit lettere e segni come
 * U+01C0, U+01C3, U+02BA, U+0300, U+0302, U+0303, U+0332 in `| ! " \` ^ ~ _`. Niente lista di sosia (infinita): sulla strada senza carta
 * ogni carattere del testo GREZZO (non normalizzato) deve fare andata e ritorno esatto in Windows-1252. L insieme si costruisce dalla
 * tabella 1252 (i 256 byte decodificati), mai a mano; se il decodificatore manca, l insieme resta vuoto e la carta arriva sempre.
 */
const REPERTORIO_1252 = (() => {
  try {
    const d = new TextDecoder('windows-1252')
    return d.encoding === 'windows-1252' ? new Set(d.decode(Uint8Array.from({ length: 256 }, (_, i) => i))) : new Set()
  } catch { return new Set() }
})()
const tuttoIn1252 = (t) => { for (const c of t) if (!REPERTORIO_1252.has(c)) return false; return true }
const LINEA_SENZA_CARTA = /^[\x20-\x7e\p{L}\p{M}\p{N}]*$/u // una sola classe: niente ritorni all indietro esponenziali
const FILE_DELLA_VISTA = new RegExp(`^${NOME_PER_IL_PAVIMENTO}[\\\\/][^\\\\/:*?"'<>|%$~{}[\\],+;&\`@()]+(?:[\\\\/][^\\\\/:*?"'<>|%$~{}[\\],+;&\`@()]+)*$`, 'iu')
/** Un file dentro la vista (il nome chiuso `TALOS_ALLEGATI\...`), mai la vista stessa, controllato anche sul disco. */
function fileDellaVista(parola, cartellaVista) {
  const v = valore(parola)
  if (typeof cartellaVista !== 'string' || !FILE_DELLA_VISTA.test(v)) return false
  const parti = v.split(/[\\/]/u).slice(1)
  if (parti.some((p) => p === '' || /^\.+$/u.test(p) || /[. ]$/u.test(p) || DISPOSITIVI.test(p))) return false
  if (!parti.every((p) => NOME_DEL_FILE.test(p) && !SOSIA.test(p))) return false // giro 25: l alfabeto del nome, mai un sosia
  const pieno = win32.resolve(cartellaVista, ...parti)
  if (!dentroDi(pieno, cartellaVista) || pieno.toLowerCase() === win32.resolve(cartellaVista).toLowerCase()) return false
  try { if (!dentroDi(realpathSync.native(pieno), realpathSync.native(cartellaVista))) return false } catch (e) { if (e?.code !== 'ENOENT') return false }
  return true
}
/** Una delle sei letture, con al più UN percorso, che deve essere un file della vista. */
function letturaSemplice(regola, parole, cartellaVista) {
  let modello = regola.modello !== true
  const percorsi = []
  for (let i = 1; i < parole.length; i++) {
    const g = parole[i].grezzo
    const a = comeLaShell(g), dopo = parole[i + 1]?.grezzo
    if (OPZIONE.test(a)) {
      if (regola.segni?.test(a)) continue
      if (regola.modelloDentro?.test(a) && !modello) { modello = true; continue }
      if (dopo === undefined || OPZIONE.test(comeLaShell(dopo))) return false
      if (regola.conNumero?.test(a) && NUMERO.test(dopo)) { i += 1; continue }
      if (regola.conNome?.test(a) && /^[\w-]+$/u.test(dopo)) { i += 1; continue }
      if (regola.conModello?.test(a) && !modello) { modello = true; i += 1; continue }
      if (regola.conPercorso?.test(a)) { percorsi.push(parole[i + 1]); i += 1; continue }
      return false
    }
    if (!modello) { modello = true; continue }
    percorsi.push(parole[i])
  }
  return percorsi.length <= 1 && percorsi.every((p) => fileDellaVista(p.grezzo, cartellaVista)) ? percorsi : null
}
/* giro 24 (MEDIO 1): fuori dal nome del file già controllato dentro la vista, solo ASCII stampabile (PowerShell legge come virgolette
   e trattini anche ‘ ’ ‚ ‛ “ ” „ – — ―; un modello non ASCII chiede la carta) */
const SOLO_ASCII = /^[\x20-\x7e]*$/u
const senzaLeParole = (t, parole) => [...parole].sort((a, b) => b.da - a.da).reduce((r, p) => r.slice(0, p.da) + r.slice(p.da + p.grezzo.length), t)
function comandoSoloLettura(pezzo, profondita, opzioni) {
  const t = pezzo.trim()
  if (t === '') return true
  const parole = paroleDelComando(t)
  if (!parole || parole.length === 0) return false
  const primo = parole[0].grezzo
  if (/["'$[]/u.test(primo)) return false // .NET (`[IO.File]::...`), un nome tra virgolette o una variabile: la domanda resta
  const nome = primo.toLowerCase().replace(/\.exe$/u, '')
  const resto = (k) => parole[k] ? t.slice(parole[k].da) : ''
  if (nome === 'cmd') {
    let k = 1
    while (parole[k] && /^\/[dqs]$/iu.test(parole[k].grezzo)) k += 1
    if (!parole[k] || !/^\/c$/iu.test(parole[k].grezzo) || !SOLO_ASCII.test(t.slice(0, parole[k].da))) return false
    return soloLettureNote(senzaVirgoletteEsterne(resto(k + 1)), profondita + 1, opzioni)
  }
  if (nome === 'powershell' || nome === 'pwsh') {
    let k = 1
    while (parole[k] && /^-(?:noprofile|nop|nologo|noninteractive|noni)$/iu.test(parole[k].grezzo)) k += 1
    if (parole[k] && /^-(?:c|command)$/iu.test(parole[k].grezzo)) k += 1
    else if (!parole[k] || parole[k].grezzo.startsWith('-')) return false
    if (!SOLO_ASCII.test(t.slice(0, parole[k].da))) return false
    return soloLettureNote(senzaVirgoletteEsterne(resto(k)), profondita + 1, opzioni)
  }
  const regola = LETTURE_SEMPLICI.get(nome)
  const letti = regola === undefined ? null : letturaSemplice(regola, parole, opzioni.cartellaVista)
  return Array.isArray(letti) && SOLO_ASCII.test(senzaLeParole(t, letti))
}
/** Vero solo se ogni comando semplice del testo (la vista col nome chiuso `TALOS_ALLEGATI`) è una lettura della lista; nel dubbio falso. */
export function soloLettureNote(testo, profondita = 0, opzioni = {}) {
  const t = String(testo ?? '')
  if (profondita > 4 || t.trim() === '') return false
  if (/[`$@]|\\"|%[^%\s]+%/u.test(t)) return false
  /* giro 24: virgolette e trattini tipografici, spazi non ASCII (`trim` li toglierebbe), caratteri di controllo: la domanda resta */
  if (!LINEA_SENZA_CARTA.test(t) || SOSIA.test(t)) return false // giro 25: tab, a capo, \p{Cc}, \p{Cf}, \p{Z} non spazio, sosia
  if (!tuttoIn1252(t)) return false // giro 26: solo il repertorio di Windows-1252, niente best-fit verso `| ! " ^ ~ _`
  const pezzi = []
  let q = null, da = 0
  for (let i = 0; i < t.length; i++) {
    const c = t[i]
    if (q === '"') { if (c === '"') q = null; else if (c === "'") return false; continue }
    /* tra apici: per cmd.exe (la shell vera) non sono virgolette, quindi un separatore, `^`, `>` lì dentro: la domanda resta */
    if (q === "'") { if (c === "'") q = null; else if (c === '"' || SEPARATORI.includes(c) || '^<>'.includes(c)) return false; continue }
    if (c === '"' || c === "'") { q = c; continue }
    if ('^<>=*?[]{}~(),+'.includes(c)) return false // giro 23: niente jolly, graffe, liste, gruppi fuori dalle virgolette
    if (SEPARATORI.includes(c)) { pezzi.push(t.slice(da, i)); da = i + 1 }
  }
  if (q) return false
  pezzi.push(t.slice(da))
  return pezzi.some((p) => p.trim() !== '') && pezzi.every((p) => comandoSoloLettura(p, profondita, opzioni))
}
/*
 * Riga 196, giro 21 (RADICE-08: `cd /d "%TALOS_ALLEGATI%" && type nota.txt > "<progetto>\uscita.txt"`). Una sola `>` o `>>` IN FONDO
 * alla riga; la destinazione si legge dal comando VERO (la vista scritta per esteso), mai dal testo del pavimento (lì il progetto è
 * relativo), e deve essere un percorso assoluto dentro il progetto e fuori dalla vista, anche sul disco (giunzioni, collegamenti fisici).
 * `2>`, `>&`, due redirezioni, una relativa, `:flusso`, `%VAR%`, `..`: la `>` resta nel testo e la domanda con lei.
 */
function redirezioneFinale(testo) {
  const t = String(testo ?? '')
  let q = false, pos = -1
  for (let i = 0; i < t.length; i++) {
    if (t[i] === '"') { q = !q; continue }
    if (q || t[i] !== '>') continue
    if (pos !== -1) return null // una seconda redirezione
    pos = i
    if (t[i + 1] === '>') i += 1
  }
  if (pos === -1 || /[0-9&]$/u.test(t.slice(0, pos))) return null // `2>`, `&>`
  const dopo = t.slice(pos + (t[pos + 1] === '>' ? 2 : 1))
  const m = /^[ \t]*("[^"]*"|[^\s"&|<>^;()]+)\s*$/u.exec(dopo) // `>&1`, `> a & b`, `> a\nb`: niente
  return m ? { prima: t.slice(0, pos), destinazione: m[1].replace(/"/gu, '') } : null
}
const DISPOSITIVI = /^(?:con|prn|aux|nul|com[1-9¹²³]|lpt[1-9¹²³]|conin\$|conout\$)(?:[ .].*)?$/iu
const dentroDi = (percorso, radice) => { const p = win32.resolve(percorso).toLowerCase(), r = win32.resolve(radice).toLowerCase().replace(/\\+$/u, ''); return p === r || p.startsWith(`${r}\\`) }
function destinazioneNelProgetto(destinazione, cartellaVista, cartella) {
  if (typeof cartella !== 'string' || typeof cartellaVista !== 'string' || !/^[A-Za-z]:[\\/]/u.test(destinazione)) return false
  /* cura 130: the `~1` of an 8.3 short name is no expansion when it is in the project folder itself (`C:\Users\RUNNER~1\...`); any other
     `~`, and any `~` after the project folder, keeps the card. The real paths are compared below as before. */
  const colProgetto = barre(destinazione.slice(0, cartella.length)).toLowerCase() === barre(cartella).toLowerCase()
  if (/~(?!\d)/u.test(destinazione) || (colProgetto ? destinazione.slice(cartella.length) : destinazione).includes('~')) return false
  if (/[%$*?<>|^`]/u.test(destinazione) || destinazione.slice(2).includes(':') || destinazione.split(/[\\/]/u).some((p) => p === '..' || p === '.')) return false
  if (destinazione.split(/[\\/]/u).some((p) => DISPOSITIVI.test(p))) return false // giro 22: `LPT1`, `PRN`, `sub\CON.log` sono dispositivi
  const pieno = win32.resolve(destinazione)
  if (!dentroDi(pieno, cartella) || win32.resolve(cartella).toLowerCase() === pieno.toLowerCase() || dentroDi(pieno, cartellaVista)) return false
  try {
    const madre = realpathSync.native(win32.dirname(pieno))
    if (!dentroDi(madre, realpathSync.native(cartella)) || dentroDi(madre, realpathSync.native(cartellaVista))) return false
  } catch { return false } // una cartella che non c è o non si legge: la domanda resta
  try {
    const s = lstatSync(pieno)
    if (s.isSymbolicLink() || s.nlink > 1 || s.isDirectory()) return false // un collegamento (anche fisico, come i file della vista)
  } catch (e) { if (e?.code !== 'ENOENT') return false }
  return true
}
/** Il testo del pavimento per la lista dei permessi: senza la `>` finale solo se la sua destinazione (dal comando vero) è nel progetto. */
function testoSenzaLaRedirezioneFinale(comandoVero, cartellaVista, cartella) {
  const perIlPavimento = testoPerIlPavimento(comandoVero, cartellaVista, cartella)
  const vera = redirezioneFinale(comandoVero), delPavimento = redirezioneFinale(perIlPavimento)
  if (!vera || !delPavimento || !destinazioneNelProgetto(vera.destinazione, cartellaVista, cartella)) return perIlPavimento
  return delPavimento.prima
}
/*
 * Riga 196, giro 24 (revisione del giro 23). MEDIO 2: `TALOS_ALLEGATI\x.txt` scritto a mano (senza `%` né `$env:`) è per la shell una
 * cartella del progetto (una giunzione lì porta fuori): resta nel comando dopo le forme della variabile ⇒ la domanda resta.
 * BASSO 2: cmd cerca i programmi prima nella cartella corrente: un `findstr.bat` (o `grep` per bash) nel progetto chiude la strada.
 */
const LETTORI_NEL_PROGETTO = /^(?:type|cat|findstr|grep|gc|sls|select-string|get-content)(?:\.(?:bat|cmd|exe|com|ps1|vbs|vbe|js|jse|wsf|wsh|msc))?$/iu
function stradaSenzaCartaChiusa(comandoVero, cartellaVista, cartella) {
  const resto = grafie(cartellaVista).reduce((r, forma) => r.replace(new RegExp(escapeRe(forma), 'giu'), ''), comandoVero)
  /* giro 25 (MEDIO 1): cmd e PowerShell tolgono le virgolette dentro una parola (`TALOS_"ALLEGATI"`, `TALOS_'ALLEGATI'`, `TALOS^_...`) */
  if (!tuttoIn1252(resto)) return true // giro 26: il comando grezzo, senza la vista, solo nel repertorio di Windows-1252
  if (/talos_allegati/iu.test(resto.replace(/["'^`\u2018-\u201f\u00ab\u00bb\u2039\u203a\uff02\uff07]/gu, ''))) return true
  if (typeof cartella !== 'string') return true
  try { return readdirSync(cartella).some((n) => LETTORI_NEL_PROGETTO.test(n)) } catch (e) { return e?.code !== 'ENOENT' }
}
/** Riga 196, giro 21: la sola regola usata da talosHarness (e dai test) per chiedere la carta su un comando di shell che passa la vista. */
export function laVistaChiedeLaDomanda(pavimento, esame, cartellaVista, cartella) {
  if (pavimento?.tipo === 'troppo-complesso') return !laDomandaDelPavimentoCade(esame, cartellaVista, cartella)
  /* giro 21: `replace`, `compact`, `forfiles` scritti SENZA `cmd /c`: il pavimento non chiede (null), ma la riga nomina la vista; la
     carta arriva se un suo comando semplice non è una lettura nota (o uno script del progetto, che lì gira già senza carta) */
  if (pavimento != null || esame?.nomina !== true || esame.rifiuto || typeof esame.comando !== 'string' || typeof cartellaVista !== 'string') return false
  if (stradaSenzaCartaChiusa(esame.comando, cartellaVista, cartella)) return true
  /* giro 22: anche qui ogni uso di .NET o di un membro deve essere una lettura della lista, come nel ramo troppo-complesso */
  if (!usiNetSoloLetture(testoPerIlPavimento(esame.comando, cartellaVista, cartella))) return true
  return !soloLettureNote(testoSenzaLaRedirezioneFinale(esame.comando, cartellaVista, cartella), 0, { cartella, cartellaVista })
}
/**
 * Riga 196, giro 19 (decisione 375): la domanda del pavimento (`troppo-complesso`) su una riga che usa la PROPRIA vista, gia' passata
 * da `esameDellaVista`, cade solo se il pavimento passa col nome chiuso E con la vista assoluta (seconda lettura: un programma che scrive
 * li', `prettier --write`, `tsc --outDir`, chiede ancora). Giro 20: e solo se ogni uso di .NET o di un membro e' nella lista delle letture
 * (`usiNetSoloLetture`); le scritture note di .NET verso la vista le rifiuta gia' l esame (`SCRITTURA_NET`, `SCRITTURA_SU_FILE`).
 */
export function laDomandaDelPavimentoCade(esame, cartellaVista, cartella) {
  if (esame?.nomina !== true || esame.rifiuto || typeof esame.comando !== 'string' || typeof cartellaVista !== 'string') return false
  if (stradaSenzaCartaChiusa(esame.comando, cartellaVista, cartella)) return false
  /* giro 20: ogni uso di .NET o di un membro deve essere una lettura della lista, sul testo dove la vista è il nome chiuso */
  if (!usiNetSoloLetture(testoPerIlPavimento(esame.comando, cartellaVista, cartella))) return false
  /* giro 21: e ogni comando semplice, anche dentro cmd /c, powershell -Command e forfiles /c, è una lettura nota (lista di permessi) */
  if (!soloLettureNote(testoSenzaLaRedirezioneFinale(esame.comando, cartellaVista, cartella), 0, { cartella, cartellaVista })) return false
  if (bloccoDelPavimento(testoPerIlPavimento(esame.comando, cartellaVista, cartella), { cartella }) !== null) return false
  return bloccoDelPavimento(testoPerIlPavimento(esame.comando, null, cartella), { cartella }) === null
}

/** Condizione c: il percorso vero della vista non arriva mai al modello. */
export function nascondiLaVista(testo, cartellaVista, { conIlProfilo = false } = {}) {
  if (typeof testo !== 'string' || typeof cartellaVista !== 'string' || cartellaVista === '') return testo
  /* giro 2: anche le barre raddoppiate di JSON e di Python (`C:\\Users\\…`) e la forma di Git Bash (`/c/Users/…`) */
  let fuori = testo.replace(reUscita(cartellaVista), () => '$TALOS_ALLEGATI')
  /* e, nei comandi che usano la vista, il profilo che la contiene (`C:\Users\<nome>`) in ogni grafia: un pezzo del percorso non porta il nome.
     ⛔ COSMETICO, detto nel rapporto: `echo %USERPROFILE%` e la nota della cartella di lavoro lo mostravano già. Solo lì, per non cambiare
     l uscita degli altri comandi (un percorso del progetto riscritto romperebbe PowerShell e WSL, che non espandono `%USERPROFILE%`). */
  const profilo = conIlProfilo ? profiloDellaVista(cartellaVista) : null
  if (profilo) fuori = fuori.replace(reUscita(profilo, '(?![\\p{L}\\p{N}_.-])'), () => '%USERPROFILE%')
  return fuori
}

/** Le grafie di un percorso nell uscita di un comando: quelle di `grafie`, le barre raddoppiate (JSON, Python) e la forma di Git Bash/MSYS. */
function grafieNellUscita(percorso) {
  const forme = new Set(grafie(percorso))
  const avanti = barre(percorso).replace(/\/+$/u, '')
  forme.add(avanti.replace(/\//gu, '\\\\'))
  forme.add(avanti.replace(/\//gu, '\\\\\\\\'))
  const disco = /^([A-Za-z]):\//u.exec(avanti)
  if (disco) forme.add(`/${disco[1].toLowerCase()}${avanti.slice(2)}`)
  return [...forme].sort((a, b) => b.length - a.length)
}
const reUscita = (percorso, dopo = '') => new RegExp(`(?:${grafieNellUscita(percorso).map(escapeRe).join('|')})${dopo}`, 'giu')
/** `…\Users\<nome>` dentro il percorso della vista: il pezzo che porta il nome utente (decisione 72). */
function profiloDellaVista(cartellaVista) {
  const avanti = barre(cartellaVista)
  const m = /^(.*?\/users\/[^/]+)(?=\/)/iu.exec(avanti)
  return m ? m[1] : null
}

/*
 * Riga 8, seconda porta di Impostazioni › Dati (regola delle due porte): `allegati_spazio`, sola lettura. Quanto usa l archivio degli
 * allegati, il tetto, lo spazio libero sul disco, le chat più pesanti. Dietro il ponte (una riga nel catalogo). Lo offre solo l ospite che
 * porta `spazioAllegatiFn` (il PC). Pulire resta della persona, dalle Impostazioni.
 */
export const NOME_SPAZIO_ALLEGATI = 'allegati_spazio'
export const DEFINIZIONE_SPAZIO_ALLEGATI = Object.freeze({
    name: NOME_SPAZIO_ALLEGATI,
    description: 'Read-only: how much space the attached files of TALOS use (used, limit, free disk space, the heaviest chats). '
        + 'Use it when the person asks about attachment space or an upload was refused for space. Cleaning is done by the person in Settings > Security and privacy > Attachment space.',
    input_schema: { type: 'object', properties: {}, required: [] },
})
