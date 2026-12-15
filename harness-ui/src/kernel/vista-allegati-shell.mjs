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
import { scrittureDelComando } from './scritture-della-shell.mjs'
import { confineDellaVista, luogoNelConfine } from './confine-allegati.mjs' // giro 2 (giudice v3313): il confine misurato sul disco

export const MOTIVO_VISTA_SOLA_LETTURA = 'REFUSED. The attached files in $TALOS_ALLEGATI are read-only: nothing was run. Read them (cat, head, sha256sum, a script that only reads), or copy one into the project and change the copy.'
export const MOTIVO_ALTRA_VISTA = 'REFUSED. Only the attached files of THIS chat can be read, through $TALOS_ALLEGATI: the folder of another chat and the attachment archive are closed. Nothing was run.'
export const MOTIVO_VISTA_INTERA = 'REFUSED. Use $TALOS_ALLEGATI whole, as the folder of the attached files of this chat: no parent folder (..), no piece of its path. Nothing was run.'

/* la variabile a pezzi: `%X:~0,60%`, `%X:\=\\%`, `${X:0:9}`, `${X%/*}`, `${#X}`, `$env:X.Substring(…)`, `$env:X[0]` */
const FORMA_NON_INTERA = /%TALOS_ALLEGATI:|\$\{[#!]?TALOS_ALLEGATI[:%#/^,@[]|\$\{[#!]TALOS_ALLEGATI|\$env:TALOS_ALLEGATI(?:\.[A-Za-z]|\[)/iu
/* `..` come pezzo di percorso (non `Report...pdf` né `v1..finale.docx`) */
const SALITA = /(?:^|[\\/\s"'=(,`])\.\.(?=$|[\\/\s"'),;&|`])/u
/* la cartella madre per nome: dirname, Split-Path, GetDirectoryName, `.Parent`, `.Directory(Name)`, i modificatori `%~d` `%~p` `%~s` `%~f` di for */
const MADRE = /\b(?:dirname|split-path|getdirectoryname)\b|\.(?:parent|directory(?:name)?)\b|%~[^%\s]*?[dpsf][^%\s]*?[a-z](?![a-z0-9_])/iu

const ATTRIBUTI = /(?:^|[\s;&|(])(?:attrib|icacls|cacls|takeown|chmod|chown|chattr|setfacl|set-itemproperty|sp|set-acl|fsutil|mklink|new-item)(?:\.exe)?(?=$|[\s;&|)])/iu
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

export function espandiLaVista(comando, cartellaVista) {
  let testo = String(comando ?? '')
  for (const forma of FORME_DELLA_VARIABILE) testo = testo.replace(forma, () => cartellaVista)
  return testo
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
  const espanso = espandiLaVista(originale, vista.cartella)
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
  if (ATTRIBUTI.test(espanso)) return { rifiuto: MOTIVO_VISTA_SOLA_LETTURA }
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
