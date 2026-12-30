/*
 * ⛔ Coda 149 (a), 25/12/2026 — I SEGRETI SCRITTI CON LO SPAZIO.
 *
 * `oscuraFormeDiSegreto` copre `--token=V` e `password: V`; «--token V», `"--password","V"` e «la password è V» restavano in chiaro nel
 *   risultato tagliato di una figlia e nelle uscite salvate su file. Questa è una funzione PURA (un testo dentro, un testo fuori, niente
 *   file né uscite né figlie) e oggi la chiama solo `oscuraPerIlFile`: carta, schermo, telefono e terminale restano come sono.
 * Fonti (aperte): Hermes `agent/redact.py:236-259` (virgolette col tetto di 512, nomi, opzioni con lo spazio), `:264-272` (liste di
 *   argomenti); Codex `codex-rs/secrets/src/sanitizer.rs:10-12` copre solo `:` e `=`. La prosa non la copre nessuno dei due.
 *
 * RESTA IN CHIARO (limiti dichiarati):
 *   - prosa: «la password è ciliegia» (parola comune, anche maiuscola o col trattino, come «è obbligatoria»), `"correct horse battery"`,
 *     un valore sotto i 6 caratteri, più di 3 parole fra il nome e il verbo, «is now V», «is set to V»;
 *   - `--password ciliegia` seguito da un'altra parola, da `> file`, `2>&1` o `# nota`: è uguale a «--password legge da stdin»; e
 *     `--password password`, le parole degli aiuti;
 *   - ciò che ha la forma di un segnaposto anche fra apici: `'$Hunter2xyz'`, `"[hunter2xyz]"`;
 *   - nella prosa, un apostrofo dentro un valore fra apici: «è 'hunter2'xyz9'» lascia `xyz9'`, «is 'it's V'» resta intero;
 *   - dentro una stringa JSON: il valore dopo un a capo semplice scritto `\n`; in un JSON annidato due volte `\\n--password V`, e il
 *     valore dopo l'a capo della shell (`--password \` e V sotto);
 *   - un valore fra virgolette che contiene `", "`, `":"`, `":1` o `"}`: ci si ferma lì, perché è uguale alla fine di una stringa JSON.
 *     Il JSON che comincia il valore si copre intero (`'{"k":"V"}'`), ma V resta se un nome è la sola virgola (`'{",":"V"}'`), con le
 *     virgolette interne protette alla maniera di PowerShell (`` "{`"k`":`"V`"}" ``) o di cmd (`"{""k"":""V""}"`), e con qualcosa
 *     davanti (`'x={"k":"V"}'`, `' {"k":"V"}'`);
 *   - un valore fra virgolette con spazi, più lungo di 4.096 caratteri: se ne coprono circa 512;
 *   - `"a`"b c"` di PowerShell: resta ` c"`;
 *   - `--password`, un a capo semplice e `V; echo`: dopo l'a capo il valore vale solo da solo sulla riga, o davanti a un'altra opzione;
 *   - un codice colore attaccato all'opzione (`ESC[1m--password V`, `--passwordESC[0m V`) o da solo davanti a V; attaccato a V si copre;
 *   - i nomi non riconosciuti: `--with-*`, `--skip-*`, `--pw`, `--jwt`, `--auth`, `--pin`, `--master-key`;
 *   - oltre 4 MB la cattura toglie il mezzo dell'uscita PRIMA della redazione (`process-output-capture.mjs:38`, `boundedView`): se il
 *     taglio cade fra l'opzione e il valore, o dentro il valore, ciò che sta dopo il taglio non ha più il suo nome davanti e resta. La
 *     parte prima del taglio si copre. Tutti gli altri tagli (anteprima, 64K, spazio del padre) avvengono DOPO la redazione.
 * SI COPRE ANCHE SE NON È UN SEGRETO: `--secret id=…`, `--private-key ./k.pem`, `--credentials ./file`, `--key createdAt`, codice come
 *   `${opts.password}`, un valore attaccato a `..`, `&` o `||`, «the token is "expired"», «is GitHub», una data in prosa.
 *
 * Tempo lineare: ogni valore si legge una volta sola e poi si salta; le espressioni hanno tetti e nessun quantificatore annidato libero.
 */
import { maiMenoDi, oscuraFormeComePrima, oscuraFormeDiSegreto, piuCoperto, SEGRETO_OSCURATO } from '../forme-di-segreto.mjs'

/* in una stringa JSON l a capo è scritto `\n`: la sua «n» non è una lettera del nome, quella di `C:\\n--x` sì */
const OPZIONE = /(?:(?<![\p{L}\p{N}_-])|(?<=(?<!\\)(?:\\\\){0,8}\\[nrt]))(?:--|(?<![)}\]])-)([A-Za-z][\w-]{0,80})(?![\w-])/gu
/* il nome FINISCE con una di queste parole: `--password-file`, `--max-tokens`, `--tokenizer` no; `--no-password` non ha un valore */
const NOME_DI_SEGRETO = /^(?!(?:no|ask|with|skip|show)[-_])(?:.*[-_])?(?:(?:db)?(?:passwords?|passwd|pass|pwd)|passphrases?|token|api[-_]?keys?|secrets?|(?:client|auth|access|session)[-_]?(?:secret|token)|(?:access|private|secret|encryption|signing)[-_]?key|credentials?|bearer)$/iu
/* `--key` da solo è anche un nome di campo: vale solo davanti a un valore con forma di segreto */
const PRIMA_PAROLA = /["'`“\\\s,^-]{1,220}([^\s"'`”\\,]{1,200})/yu
const SEPARATORE = /[ \t]*\r?\n[ \t]*|[ \t]+(?:[\\`^]\r?\n[ \t]*|(?:\\\\|[`^])(?:\\r)?\\n(?:[ \t]|\\t)*)?/yu
const SEPARATORE_DI_LISTA = /((?:\\|\\{3})?["'`])(?:\s{0,200},\s{0,200}((?:\\|\\{3})?["'`])|[ \t]{1,200}(\1))/yu
const SEPARATORE_YAML = /["']?[ \t]{0,200}\r?\n[ \t]{0,200}-[ \t]{1,20}/yu
const VOCE_YAML = /(?:^|\n)[ \t]{0,200}-[ \t]{1,20}["']?$/u
const VOCE_DI_FLUSSO = /[ \t]{0,20},[ \t]{0,20}(?:((?:\\|\\{3})?["'])|([^\s,[\]{}"'`]{1,4096})(?=[ \t]{0,20}[,\]]))/yu
const ALTRA_OPZIONE = /--?(?:[A-Za-z]|(?=\s|$))/yu
const APRE = /(?:\\|\\{3})?["']|“/yu
/* la virgoletta dopo il nome chiude una stringa di fuori: `"tool --password " + pw` */
const CHIUDE_LA_STRINGA_DI_FUORI = /[ \t]*(?:\r?\n|$|\+[ \t]|,[ \t"']|[}\]]{1,9}(?:[,\s]|$))/yu
/* dopo una `"`: ciò che in un JSON, anche annidato, può seguire la fine di una stringa */
const CONTINUA_JSON = /(?:\s|\\{1,3}[nrt]){0,400}(?:$|[}\]](?:[\s,}\]"'`\\]|$)|[,:](?:\s|\\{1,3}[nrt]){0,400}(?:\\{0,7}"|[[{]|-?\d|(?:true|false|null)\b))/yu
/* un valore che comincia come un JSON, `{"k":…` o `[1,{\"k\":…`, fino alla sua prima virgoletta */
const PRIMA_VIRGOLETTA_INTERNA = /[{[](?:[^"'\\]|\\{1,7}[nrt]){0,200}(\\{0,7})"/yu
/* segnaposti e variabili intere, non valori */
const NON_VALORE = /(?:\$\{\{[^{}\n]{1,80}\}\}|\$\{[\w:]{1,80}\}|\$(?:env:)?\w{1,80}|%\w{1,80}%|<[^<>\n]{1,80}>|\[[^[\]\n"':]{1,80}\]|\{\{?[^{}\n"':]{1,80}\}?\}|\*{3,80})(?=\.?(?:[\s"'`,;|&)\]}\\]|$))/iyu
/* `$(cat f)`, `(Get-Secret x)`, `$(DB_PASSWORD)`: un comando o una variabile, non un valore */
const COMANDO_FRA_PARENTESI = /\$?\([A-Za-z-]{1,40}[\s)]|\$\([\w-]{1,80}\)/yu
const FINE_DEL_VALORE = /\.?(?:\\{0,3}["'`]|[\s,;:|&)\]}]|$)/yu
const PAROLA = /\S+/yu
const CARATTERI_ORDINARI = /[^\s\\"'`^]+/yu
/* dopo una virgoletta dentro una parola: chiude ciò che contiene la parola, `"tool --password V","n":1` */
const DOPO_LA_VIRGOLETTA_DI_FUORI = /\.?(?:$|[\s,;:|&)\]}]|\\[nrt])/yu
const SOLO_LETTERE = /^(\p{L}+)[.:]{0,3}$/u
/* dopo una parola di sole lettere: solo qui è un valore e non una frase */
const SEGUITO_DI_UN_COMANDO = /[ \t]*(?:\r?\n|$|[|;&)]|(?:\\r)?\\n)|[ \t]+(?:--?[A-Za-z]|[\\`^]\r?\n)|\\{0,3}["'`]/yu
/* dopo un a capo semplice un valore è solo sulla riga, o lo segue un altra opzione */
const SOLA_SULLA_RIGA = /[;,.)\]}"'`|&]{0,6}[ \t]{0,200}(?:\r?\n|$)|[ \t]{1,200}(?:--?[A-Za-z]|[\\`^]\r?\n)/yu
/* `percorso:riga:`, `42:…`, date, ore, `HTTP/1.1`, il prompt `utente@host:~$` */
const RIGA_DI_LOG = /^(?:\d+:|\S{0,300}?:\d+:|\d{4}-\d\d-\d\d(?:$|[T.,;)])|HTTP\/\d|[\w.-]{1,64}@[\w.-]{1,255}:\S*[$#%>]$)/iu
/* i segnaposti degli aiuti, e le congiunzioni («--password e --token») */
const PAROLE_DI_AIUTO = new Set(['string', 'value', 'text', 'token', 'password', 'secret', 'key',
    'e', 'ed', 'o', 'od', 'oppure', 'ma', 'con', 'è', 'and', 'or', 'but', 'with', 'is'])

const da = (re, testo, i) => { re.lastIndex = i; return re.exec(testo) }
const eTutto = (re, testo) => da(re, testo, 0)?.[0].length === testo.length
const senzaSeparatori = (nome) => nome.replace(/[-_]/gu, '').toLowerCase()
/* quante delle barre davanti a una virgoletta sono sue: 0 per `"`, 1 per `\"`, 3 per `\\\"`. Le altre sono testo, sempre in numero pari:
   fermandosi prima delle sue, un JSON resta valido. */
const barreSue = (barre) => ((barre + 1) & -(barre + 1)) - 1
/* la `"` appena prima di `i` è la fine di una stringa JSON */
const chiudeUnaStringaJson = (testo, i) => testo[i - 1] === '"' && da(CONTINUA_JSON, testo, i) !== null

function fineDellaRiga(testo, i) {
    const n = testo.indexOf('\n', i)
    if (n < 0) return testo.length
    return n > i && testo[n - 1] === '\r' ? n - 1 : n
}

/* Dove si chiude la virgoletta `apre`: `{ chiude }`, o -1 con la `fine` di ciò che si copre lo stesso. Sulla stessa riga chiude la prima
   virgoletta uguale entro 4096 caratteri; più giù (entro `sotto`) solo se dopo di lei finisce la parola, così una virgoletta aperta per
   sbaglio non si porta via le righe dopo. Non si esce mai dalla stringa JSON che la contiene. `tagliata`: la parola in `fine` va finita. */
function chiusura(testo, inizio, apre, sotto = 512) {
    const sue = apre.length - 1
    const segno = apre[sue] === '“' ? '”' : apre[sue]
    /* '{"k":"V"}': le virgolette del JSON scritto nel valore (stesse barre della prima) non chiudono la stringa di fuori */
    const interna = da(PRIMA_VIRGOLETTA_INTERNA, testo, inizio)
    const sueInterne = interna && !chiudeUnaStringaJson(testo, inizio + interna[0].length) ? barreSue(interna[1].length) : -1
    let taglio = -1
    let capo = -1
    const aperta = (limite) => ({ chiude: -1, fine: taglio < 0 ? limite : taglio, tagliata: taglio >= 0 })
    for (let j = inizio; ; j++) {
        if (capo < 0 && taglio < 0 && j >= inizio + 512) taglio = j
        const tetto = inizio + (capo < 0 ? 4097 : sotto)
        let q = j
        while (q < tetto && testo[q] === '\\') q++
        if (q >= tetto) {
            if (capo < 0 && taglio < 0) taglio = j
            return aperta(capo)
        }
        if (q >= testo.length) return aperta(capo < 0 ? testo.length : capo)
        const barre = barreSue(q - j)
        if (testo[q] === segno && barre === sue) {
            return capo < 0 || da(FINE_DEL_VALORE, testo, q + 1) ? { chiude: q - sue } : aperta(capo)
        }
        if (testo[q] === '\n' && capo < 0) {
            capo = q > inizio && testo[q - 1] === '\r' ? q - 1 : q
            if (sotto === 0 || sue > 0) return aperta(capo)
        } else if (barre !== sueInterne && (segno !== '"' || barre < sue) && testo[q] === '"' && chiudeUnaStringaJson(testo, q + 1)) {
            return aperta(capo < 0 ? q - barre : capo)
        }
        j = q
    }
}

const fineSenzaChiusura = (testo, { fine, tagliata }) => (tagliata ? fineDellaParola(testo, fine, true) : fine)

/* un backtick aperto prima, sulla stessa riga: quello dopo il valore lo chiude, non protegge lo spazio */
const backtickAperto = (testo, i) => testo.slice(Math.max(0, i - 300), i).split('\n').at(-1).split('`').length % 2 === 0

/* La fine della parola che comincia in `i`. In un comando la parola continua dopo uno spazio protetto e dentro le virgolette; `inProsa` no. */
function fineDellaParola(testo, i, inProsa = false) {
    let aperto = null
    let j = i
    while (j < testo.length) {
        CARATTERI_ORDINARI.lastIndex = j
        if (CARATTERI_ORDINARI.test(testo)) { j = CARATTERI_ORDINARI.lastIndex; continue }
        let q = j
        while (testo[q] === '\\') q++
        const c = testo[q] ?? ''
        const barre = q - j
        if (!inProsa && c === ' ' && barre > 0) { j = q + 1; continue }
        if (c === '' || /\s/u.test(c)) { j = q; break }
        if (barre % 2 === 1 && (c === 'n' || (c === 'r' && testo.startsWith('\\n', q + 1)))) { j = q - 1; break } // l a capo scritto
        if (c === '`') aperto ??= !inProsa && backtickAperto(testo, i)
        if (!inProsa && testo[q + 1] === ' ' && (c === '^' || (c === '`' && !aperto))) { j = q + 2; continue }
        if (c === '`') aperto = !aperto
        if (c === '"' || c === "'" || c === '`') {
            const sue = barreSue(barre)
            if ((j > i && da(DOPO_LA_VIRGOLETTA_DI_FUORI, testo, q + 1)) || chiudeUnaStringaJson(testo, q + 1)) { j = q - sue; break }
            const { chiude } = inProsa || c === '`' ? { chiude: -1 } : chiusura(testo, q + 1, testo.slice(q - sue, q + 1), 0)
            const dopo = chiude + sue + 1
            if (chiude >= 0 && (c === '"' || da(FINE_DEL_VALORE, testo, dopo))) { j = dopo; continue }
        }
        j = '"\'`^'.includes(c) ? q + 1 : q
    }
    while (j > i && ';|&),]}'.includes(testo[j - 1])) j--
    return j
}

/* Un valore fra virgolette che comincia in `i`: `{ contenuto, fine }`, con `contenuto` null se non si chiude. */
function fraVirgolette(testo, i, apre) {
    const prima = chiusura(testo, i + apre.length, apre)
    if (prima.chiude < 0) return { contenuto: null, fine: fineSenzaChiusura(testo, prima) }
    let fine = prima.chiude + apre.length
    /* lo stesso valore continua: 'it'\''s' della shell, "a""b" di PowerShell e cmd */
    for (;;) {
        const salto = (apre === "'" && da(/\\{1,2}''/yu, testo, fine)?.[0].length)
            || (/^["']$/u.test(apre) && testo[fine] === apre && !da(FINE_DEL_VALORE, testo, fine + 1) ? 1 : 0)
        if (salto === 0) break
        const altra = chiusura(testo, fine + salto, apre)
        if (altra.chiude < 0) return { contenuto: null, fine: fineSenzaChiusura(testo, altra) }
        fine = altra.chiude + 1
    }
    if (!da(FINE_DEL_VALORE, testo, fine)) fine = Math.max(fine, fineDellaParola(testo, fine))
    return { contenuto: testo.slice(i + apre.length, prima.chiude), fine }
}

/* L'elemento di una lista che comincia in `inizio`, dopo la sua virgoletta: si copre dentro, e la virgoletta resta. */
function dentroLeVirgolette(testo, inizio, apre) {
    if (testo[inizio] === '-' || chiudeUnaStringaJson(testo, inizio)) return null
    const trovata = chiusura(testo, inizio, apre)
    const fine = trovata.chiude < 0 ? fineSenzaChiusura(testo, trovata) : trovata.chiude
    if (fine === inizio || (trovata.chiude >= 0 && da(/\s{0,200}:/yu, testo, fine + apre.length))) return null
    return eTutto(NON_VALORE, testo.slice(inizio, fine)) ? null : { da: inizio, a: fine }
}

const nonEUnValore = (testo, i) => da(ALTRA_OPZIONE, testo, i) || da(NON_VALORE, testo, i) || da(COMANDO_FRA_PARENTESI, testo, i)

/* `"--password","V"`, `"--password" "V"`, e in YAML `[--password, V]` */
function valoreInUnaLista(testo, prima, dopo) {
    const separatore = da(SEPARATORE_DI_LISTA, testo, dopo)
    if (separatore) return dentroLeVirgolette(testo, dopo + separatore[0].length, separatore[2] ?? separatore[3])
    const voce = da(VOCE_DI_FLUSSO, testo, dopo)
    if (!voce) return valoreYaml(testo, prima, dopo)
    const fine = dopo + voce[0].length
    const inizio = fine - (voce[2]?.length ?? 0)
    if (nonEUnValore(testo, inizio) || PAROLE_DI_AIUTO.has(voce[2]?.toLowerCase())) return null
    const riga = testo.slice(Math.max(0, prima - 200), prima).split('\n').at(-1)
    if (riga.lastIndexOf('[') <= riga.lastIndexOf(']')) return null
    return voce[1] ? dentroLeVirgolette(testo, inizio, voce[1]) : { da: inizio, a: fine }
}

/* `- --password` e sotto `- V` */
function valoreYaml(testo, prima, dopo) {
    const separatore = da(SEPARATORE_YAML, testo, dopo)?.[0]
    if (!separatore || !VOCE_YAML.test(testo.slice(Math.max(0, prima - 222), prima))) return null
    const i = dopo + separatore.length
    const apre = da(APRE, testo, i)?.[0]
    if (apre) return dentroLeVirgolette(testo, i + apre.length, apre)
    const riga = testo.slice(i, Math.min(fineDellaRiga(testo, i), i + 4096)).trimEnd()
    const parole = riga.split(/[ \t]+/u)
    if (riga === '' || nonEUnValore(testo, i) || parole[0].endsWith(':')) return null
    return parole.length === 1 || parole.some(haFormaDiSegreto) ? { da: i, a: i + riga.length } : null
}

/* `--password V`, con V fra virgolette o no, sulla stessa riga o dopo un a capo. */
function valoreDopoLoSpazio(testo, dopo, nome) {
    const separatore = da(SEPARATORE, testo, dopo)?.[0]
    if (!separatore) return null
    const aCapo = /^[ \t]*\r?\n/u.test(separatore)
    const i = dopo + separatore.length
    if (i >= testo.length || nonEUnValore(testo, i)) return null
    const valeDopoLACapo = (parola, fine) => haFormaDiSegreto(parola) && !RIGA_DI_LOG.test(parola) && da(SOLA_SULLA_RIGA, testo, fine)
    const apre = da(APRE, testo, i)?.[0]
    if (apre) {
        const inizio = i + apre.length
        if (da(CHIUDE_LA_STRINGA_DI_FUORI, testo, inizio) || chiudeUnaStringaJson(testo, inizio)) return null
        const { contenuto, fine } = fraVirgolette(testo, i, apre)
        if (contenuto === null ? fine === inizio : contenuto === '' && fine === inizio + apre.length) return null
        if (contenuto !== null && eTutto(NON_VALORE, contenuto)) return null
        if (aCapo && !valeDopoLACapo(contenuto ?? testo.slice(inizio, fine), fine)) return null
        return { da: i, a: fine }
    }
    const fine = fineDellaParola(testo, i)
    const parola = testo.slice(i, fine)
    if (!/[\p{L}\p{N}]/u.test(parola)) return null
    if (aCapo) return valeDopoLACapo(parola, fine) ? { da: i, a: fine } : null
    if (parola.length <= 81 && senzaSeparatori(parola) === senzaSeparatori(nome)) return null // `--api-key API_KEY` di un aiuto
    const lettere = SOLO_LETTERE.exec(parola)?.[1]
    if (lettere && (separatore !== ' ' || PAROLE_DI_AIUTO.has(lettere.toLowerCase())
        || !da(SEGUITO_DI_UN_COMANDO, testo, i + lettere.length))) return null
    return { da: i, a: fine }
}

function valoreDellOpzione(testo, trovata, dopo) {
    const nome = trovata[1].replace(/([a-z0-9])([A-Z])/gu, '$1_$2') // `-AdminPassword`
    const vale = NOME_DI_SEGRETO.test(nome)
        || (nome.toLowerCase() === 'key' && haFormaDiSegreto(da(PRIMA_PAROLA, testo, dopo)?.[1] ?? ''))
    return vale ? valoreInUnaLista(testo, trovata.index, dopo) ?? valoreDopoLoSpazio(testo, dopo, nome) : null
}

/* ---- la forma di un segreto, per la prosa e per il valore dopo un a capo semplice ---- */
const PAROLA_COMUNE = /^(?:\p{Lu}+|\p{Lu}?\p{Ll}+)(?:[-'’/_](?:\p{Lu}+|\p{Lu}?\p{Ll}+))*$/u
const PAROLA_TECNICA = /^(?:base\d\d|sha-?\d{1,3}|utf-?\d{1,2}|o?auth-?\d|md\d|[hre]s\d{3}|aes-?\d{3}|x\.?509|ed25519|\d{1,4}-(?:bit|byte|char|digit|day|hour|minute)s?)(?:-\p{L}+)*$/iu
const CODICE_O_INDIRIZZO = /^(?:(?:process\.env|import\.meta\.env|os\.environ)\b|[\w$.]+\(\)|[a-z][a-z0-9+.-]*:\/\/)/iu
const PERCORSO = /^(?:[A-Za-z]:|~|\.{1,2})?[\\/][\w.~\\/-]*$|^[a-z_.-]+\d{0,2}(?:[\\/][a-z_.-]+\d{0,2})+$/u
const NOME_DI_FILE = /^[\w.~:\\/@-]+\.(?:json|ya?ml|env|txt|md|[cm]?[jt]s|[jt]sx|py|toml|ini|cfg|conf|pem|key|crt|cer|p12|pfx|jks|log|xml|html|css|sh|ps1|bat|cmd|exe|zip|rs|go|java|kt|vue|lock|csv|db|sqlite|properties|gpg|kdbx)$/iu

function eCodiceOPercorso(parola) {
    if (parola.length > 200) return false
    return eTutto(NON_VALORE, parola) || CODICE_O_INDIRIZZO.test(parola) || NOME_DI_FILE.test(parola)
        || (PERCORSO.test(parola) && !/[^\\/]{20}/u.test(parola))
}

function haFormaDiSegreto(parola) {
    if (parola.length < 6 || /\s/u.test(parola)) return false
    const nuda = parola.replace(/[.,;:!?*_]{1,6}$/u, '') // «obbligatoria!» e «**mai misurato**» restano parole
    if (nuda.length <= 200 && (PAROLA_COMUNE.test(nuda) || PAROLA_TECNICA.test(nuda))) return false
    return !eCodiceOPercorso(parola) && /\d|[!@#$%^&*+=~]|.\p{Lu}/u.test(nuda)
}

const NOME_IN_PROSA = "(?:password|passphrase|passwd|token|api[ _-]?key|secret|chiave api|chiave segreta|parola d['’]ordine)"
const PROSA = new RegExp(`(?<![\\p{L}\\p{N}])${NOME_IN_PROSA}["'\`*_]{0,3}((?:[ \\t]{1,3}[\\p{L}\\p{N}'’._-]{1,20}){0,3}?)`
    + "[ \\t]{1,3}(?:è|é|e['’]|e\\u0300|e\\u0301|is|was|era|sarà|sara\\u0300)[*_]{0,3}:?[ \\t]{1,3}([*_]{0,3})(?=\\S)", 'giu')
const FRASE_FRA_VIRGOLETTE = /(\\|\\{3})?(["'`“«‘])([^\n"'`“”«»‘’]{1,203})(["'`”»’])/yu
const SI_CHIUDE_CON = { '“': '”', '«': '»', '‘': '’' }
const APERTURA_IN_PROSA = /(?:\\|\\{3})?["'`]|[(“«‘]/yu
const VALORI_DEL_LINGUAGGIO = new Set(['null', 'none', 'true', 'false', 'undefined'])
/* «the token limit is 128000»: una misura, non un segreto */
const MISURA = /(?:^|[ \t])(?:limit|count|budget|usage|total|length|size|cost|window|limite|conteggio|numero|totale|lunghezza|costo|uso|consumo|finestra)(?=[ \t]|$)/iu

/* Ciò che sta fra due virgolette uguali, senza le barre della seconda; null se non si chiudono sulla riga entro 200 caratteri. */
function fraseFraVirgolette(testo, i) {
    const [, barre = '', apre, dentro, chiude] = da(FRASE_FRA_VIRGOLETTE, testo, i) ?? []
    if (!apre || chiude !== (SI_CHIUDE_CON[apre] ?? apre)) return null
    const sue = barreSue(/\\*$/u.exec(dentro)[0].length)
    const frase = dentro.slice(0, dentro.length - sue)
    if (sue !== barre.length || frase.length > 200 || frase.includes('\\n')) return null
    return { frase, inizio: i + barre.length + 1 }
}

function valoreNellaProsa(testo, i, paroleInMezzo, conAsterischi) {
    let inizio = i
    for (let k = 0; k < 2; k++) {
        inizio += da(APERTURA_IN_PROSA, testo, inizio)?.[0].length ?? 0
        if (inizio > i && chiudeUnaStringaJson(testo, inizio)) return null
    }
    const quotata = fraseFraVirgolette(testo, i)
    if (quotata && (quotata.frase.length > 3 || /\s/u.test(quotata.frase))) {
        const { frase } = quotata
        const vale = /\s/u.test(frase) ? frase.split(/\s+/u).some((p) => haFormaDiSegreto(p) && !RIGA_DI_LOG.test(p))
            : !VALORI_DEL_LINGUAGGIO.has(frase.toLowerCase()) && !eCodiceOPercorso(frase) && !/^--[a-z][a-z-]{0,80}$/iu.test(frase)
        return vale ? { da: quotata.inizio, a: quotata.inizio + frase.length } : null
    }
    if (da(NON_VALORE, testo, i) || CODICE_O_INDIRIZZO.test(da(PAROLA, testo, i)?.[0] ?? '')) return null
    let fine = fineDellaParola(testo, inizio, true)
    const coda = conAsterischi ? '.,;:)]}"\'`”»’*_' : '.,;:)]}"\'`”»’'
    while (fine > inizio && coda.includes(testo[fine - 1])) {
        fine--
        if (testo[fine] !== '"') continue
        let barre = 0
        while (fine - barre > inizio && testo[fine - barre - 1] === '\\') barre++
        fine -= barreSue(barre)
    }
    const parola = testo.slice(inizio, fine)
    if (MISURA.test(paroleInMezzo) && /^[\d.,_]+[km]?$/iu.test(parola)) return null
    return haFormaDiSegreto(parola) ? { da: inizio, a: fine } : null
}

/* Scorre il testo con `re` e copre ciò che `trova` indica; dopo un valore coperto si riparte dalla sua fine. */
function copri(testo, re, trova) {
    let fuori = ''
    let copiato = 0
    re.lastIndex = 0
    for (let m = re.exec(testo); m; m = re.exec(testo)) {
        const qui = re.lastIndex
        const valore = trova(m, qui)
        re.lastIndex = valore ? valore.a : qui
        if (!valore) continue
        fuori += testo.slice(copiato, valore.da) + SEGRETO_OSCURATO
        copiato = valore.a
    }
    return copiato === 0 ? testo : fuori + testo.slice(copiato)
}

/* Forme e nomi sul testo com'è, uniti per posizione: le forme coprono anche il «--token» incollato alla chiave, e i nomi letti solo dopo non
   saprebbero più che il valore seguente è un segreto. La regola di prima è sempre una delle letture: ciò che copriva resta coperto. */
export function formeENomiInsieme(testo) {
    const forme = oscuraFormeDiSegreto(testo), prima = oscuraFormeComePrima(testo), nomi = oscuraSegretiNelTesto(testo)
    if (forme === testo && prima === testo) return nomi
    const oggi = piuCoperto(testo, oscuraSegretiNelTesto(forme), nomi)
    return maiMenoDi(testo, oggi, oscuraSegretiNelTesto(prima))
}

/**
 * Copre i segreti scritti con lo spazio: opzioni di un comando, liste di argomenti, prosa. Il nome resta, il valore no.
 * @param {string} testo
 * @returns {string} lo stesso testo se non c'è niente da coprire
 */
export function oscuraSegretiNelTesto(testo) {
    if (typeof testo !== 'string' || testo === '') return testo
    const senzaOpzioni = copri(testo, OPZIONE, (m, dopo) => valoreDellOpzione(testo, m, dopo))
    return copri(senzaOpzioni, PROSA, (m, dopo) => valoreNellaProsa(senzaOpzioni, dopo, m[1], m[2] !== ''))
}
