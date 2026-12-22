/**
 * Chiavi negli indirizzi e nei testi letti: un modulo puro del nucleo, senza Node e senza rete (solo `URL`, `Set`, `Map` e stringhe),
 * perché lo usino uguale il PC e il telefono (giudice 10/12/2026, riga 160 del telefono: le foto delle pagine web nella Chat non
 * aprono un indirizzo che porta una chiave della persona). Spostato da `talosHarness.mjs` byte per byte, che lo riesporta: chi lo
 * importava da lì non cambia. Hermes fa lo stesso controllo prima di ogni lettura (`tools/web_tools_extract.py:102`).
 */

/** Giro 2 (giudice v2220): sotto questa lunghezza un valore non si confronta (le chiavi vere ne hanno 20 e più; un «1» o un «true»
 *  sotto un nome da credenziale bloccherebbe mezzo web). */
export const LUNGHEZZA_MINIMA_CHIAVE = 16

/**
 * Giro di cura 1 di «chiavi nel testo web» (revisore REV-01, giudice v2243): una passata di decodifica in percento che NON lancia mai.
 * `decodeURIComponent` lancia sull'intero testo per un solo «%» solitario, un `%ZZ` o un UTF-8 rotto (MDN, «URIError: malformed URI
 * sequence»), e una chiave codificata accanto passava. Qui ogni corsa di `%XX` si legge byte per byte: l'ASCII si decodifica, ogni
 * sequenza UTF-8 valida (RFC 3629, le stesse che accetta `decodeURIComponent`) insieme, ciò che è rotto resta com'è. Nessuna eccezione,
 * nemmeno dentro (un indirizzo ostile con migliaia di sequenze rotte costerebbe migliaia di eccezioni). Lineare. Come `unquote` di
 * Python, che Hermes usa (`tools/web_tools_extract.py:104`) e che non lancia mai.
 */
const SECONDO_BYTE_UTF8 = new Map([[0xe0, [0xa0, 0xbf]], [0xed, [0x80, 0x9f]], [0xf0, [0x90, 0xbf]], [0xf4, [0x80, 0x8f]]])
export function decodificaPercentoSenzaLanciare(testo) {
    return String(testo ?? '').replace(/(?:%[0-9a-f]{2})+/giu, (corsa) => {
        const byte = []
        for (let i = 0; i < corsa.length; i += 3) byte.push(parseInt(corsa.slice(i + 1, i + 3), 16))
        let fuori = ''
        for (let i = 0; i < byte.length;) {
            const b = byte[i]
            if (b < 0x80) { fuori += String.fromCharCode(b); i += 1; continue }
            const lunghezza = b >= 0xc2 && b <= 0xdf ? 2 : b >= 0xe0 && b <= 0xef ? 3 : b >= 0xf0 && b <= 0xf4 ? 4 : 0
            if (lunghezza > 0 && i + lunghezza <= byte.length) {
                const [minimo, massimo] = SECONDO_BYTE_UTF8.get(b) ?? [0x80, 0xbf]
                let valida = byte[i + 1] >= minimo && byte[i + 1] <= massimo
                for (let k = 2; valida && k < lunghezza; k += 1) valida = byte[i + k] >= 0x80 && byte[i + k] <= 0xbf
                if (valida) {
                    let punto = b & (lunghezza === 2 ? 0x1f : lunghezza === 3 ? 0x0f : 0x07)
                    for (let k = 1; k < lunghezza; k += 1) punto = (punto << 6) | (byte[i + k] & 0x3f)
                    fuori += String.fromCodePoint(punto)
                    i += lunghezza
                    continue
                }
            }
            fuori += corsa.slice(i * 3, i * 3 + 3)
            i += 1
        }
        return fuori
    })
}

/** Quante passate di decodifica si guardano: con tre, anche la tripla codifica (prima un limite dichiarato delle foto) è chiusa. */
export const PASSATE_DI_DECODIFICA = 3

/**
 * Giro 2 (giudice v2217-v2220, forma B): l'indirizzo contiene il VALORE esatto di una delle chiavi? Si guarda ogni forma data (com'è e
 * normalizzata: chi normalizza abbassa le maiuscole del nome del sito) e, se si legge come indirizzo, ogni suo pezzo (utente, parola
 * d'ordine, sito, percorso, query, ogni parametro come lo legge il server, frammento); ognuno com'è e dopo ogni passata della decodifica
 * che non lancia, fino a `PASSATE_DI_DECODIFICA` (una chiave non ha spazi, quindi il «+» non conta). Solo sì o no: mai quale chiave, mai
 * dove. Revisione avversaria della riga 160 (F1, F7): oltre al valore esatto si confrontano le finestre di `FINESTRA_CHIAVE` caratteri
 * della chiave e delle sue varianti (`finestreDelleChiavi`) con ogni testo ridotto a `[a-z0-9]` dopo NFKC e minuscole, e con i valori
 * dei parametri messi in fila: così cadono base64, base64url, hex, la chiave rovesciata, in minuscolo, a larghezza piena, spezzata in
 * pezzi di almeno `FINESTRA_CHIAVE` caratteri o con separatori aggiunti. Le finestre valgono solo per i valori da chiave
 * (`valoreDaChiave`): un percorso di file o una parola comune resta col solo confronto esatto (revisione della cura, F-A).
 * Limiti dichiarati (revisione della cura, F-B; non si curano con una lista di forme vietate, che non si chiude mai): una chiave spezzata
 * in pezzi più corti di `FINESTRA_CHIAVE` caratteri (anche su più richieste, o separati da pezzi esca), con un carattere intercalato
 * dopo ogni carattere, in ROT13 o un altro cifrario banale, in doppio base64, base32, hex della chiave rovesciata, base64 dell'UTF-16,
 * con omoglifi di altri alfabeti, cifrata o trasformata in altri modi non si riconosce. La cura strutturale è togliere la chiave dal
 * contesto prima che il modello la veda (`testoSenzaChiavi`), come Hermes `agent/redact.py:73-83`.
 */
export function indirizzoConUnaChiave(forme, valori) {
    if (!valori || valori.size === 0) return false
    const pezzi = []
    for (const forma of forme) {
        const intera = String(forma ?? '')
        pezzi.push(intera)
        let u = null
        try { u = new URL(intera) } catch { /* illeggibile come indirizzo: vale la forma intera */ }
        if (u) {
            pezzi.push(u.username, u.password, u.hostname, u.pathname, u.search, u.hash)
            for (const [nome, valore] of u.searchParams) pezzi.push(nome, valore)
            pezzi.push([...u.searchParams.values()].join(''))
        }
    }
    const testi = new Set()
    for (const pezzo of pezzi) {
        let t = pezzo
        if (!t || testi.has(t)) continue
        testi.add(t)
        for (let passata = 0; passata < PASSATE_DI_DECODIFICA; passata += 1) {
            const dopo = decodificaPercentoSenzaLanciare(t)
            if (dopo === t) break
            t = dopo
            testi.add(t)
        }
    }
    for (const valore of valori) for (const testo of testi) if (testo.includes(valore)) return true
    return testiConUnaFinestra(testi, finestreDelleChiavi(valori))
}

/**
 * Revisione avversaria della riga 160, F1: quanti caratteri di fila di una chiave bastano a riconoscerla (in `[a-z0-9]`, dopo NFKC e
 * minuscole). Venti caratteri presi da una chiave casuale non compaiono per caso nel web vero; sotto, i prefissi pubblici delle chiavi
 * (`sk-ant-api03-`) peserebbero troppo.
 */
export const FINESTRA_CHIAVE = 20

const ridotto = (testo) => String(testo).normalize('NFKC').toLowerCase().replace(/[^a-z0-9]+/gu, '')

function byteUtf8(testo) {
    const byte = []
    for (const c of testo) {
        const p = c.codePointAt(0)
        if (p < 0x80) byte.push(p)
        else if (p < 0x800) byte.push(0xc0 | (p >> 6), 0x80 | (p & 63))
        else if (p < 0x10000) byte.push(0xe0 | (p >> 12), 0x80 | ((p >> 6) & 63), 0x80 | (p & 63))
        else byte.push(0xf0 | (p >> 18), 0x80 | ((p >> 12) & 63), 0x80 | ((p >> 6) & 63), 0x80 | (p & 63))
    }
    return byte
}

const BASE64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'
/** Solo i gruppi interi di 3 byte: l'ultimo carattere di un gruppo a metà dipende da ciò che segue, quindi non si confronta. */
function base64Interi(byte) {
    let fuori = ''
    for (let i = 0; i + 2 < byte.length; i += 3) {
        const n = (byte[i] << 16) | (byte[i + 1] << 8) | byte[i + 2]
        fuori += BASE64[n >> 18] + BASE64[(n >> 12) & 63] + BASE64[(n >> 6) & 63] + BASE64[n & 63]
    }
    return fuori
}

/** Un JWT (il token ChatGPT): intestazione e spesso l'inizio del contenuto sono uguali per tutti, quindi si confronta solo la firma. */
const JWT = /^eyJ[\w-]*\.[\w-]*\.([\w-]+)$/u

const PERCORSO_DI_FILE = /^(?:[a-z]:[\\/]|\\\\|~[\\/]|\.{1,2}[\\/])/iu
const PEZZO_DI_PERCORSO_POSIX = /^[A-Z]?[a-z0-9._ -]*$/u
const INDIRIZZO = /^[a-z][a-z0-9+.-]*:\/\//iu
const PAROLA = /^(?:[A-Z]?[a-z]{1,24}|[A-Z]{1,24}|\d{1,4})$/u
/* cura 5 (F-R3): anche il CamelCase (`ManagedIdentityCredential`), parole unite: niente finestre, resta il confronto esatto */
const PAROLE_IN_CAMELCASE = /^(?:[A-Z][a-z]{1,24}){2,}$/u

/**
 * Revisione della cura della riga 160, F-A: un percorso di file. Un'unità (`C:\`), una cartella di rete (`\\server`), la casa (`~/`), un
 * percorso relativo (`./`, `../`): nessun base64 o chiave a caso comincia così. Un percorso POSIX (`/home/…`) comincia con lo `/`, che
 * può aprire anche un base64: vale percorso solo se l'ultimo pezzo ha un'estensione (il `.` non è base64) o se ogni pezzo è fatto come
 * un nome di cartella (al più una maiuscola in testa), mai come un pezzo a caso.
 */
export function valoreDaPercorso(valore) {
    const v = String(valore ?? '').trim()
    if (PERCORSO_DI_FILE.test(v)) return true
    if (!v.startsWith('/') || v.startsWith('//')) return false
    const pezzi = v.slice(1).split('/').filter(Boolean)
    if (pezzi.length === 0) return false
    return /\.[a-z0-9]{1,8}$/iu.test(pezzi.at(-1)) || pezzi.every((p) => PEZZO_DI_PERCORSO_POSIX.test(p))
}

/** F-A: parole comuni unite da `_`, `-`, `.`, `/`, `\` o spazi (`application_default_credentials`, `Mario Rossi`), al più numeri corti;
 *  con `camelCase` (di serie) anche un pezzo in CamelCase. Il corpo della chiave di un fornitore non lo conta (`valoreDaChiave`). */
export function parolaComune(valore, camelCase = true) {
    const pezzi = String(valore ?? '').trim().split(/[\s_.\\/-]+/u).filter(Boolean)
    return pezzi.length > 0 && pezzi.some((p) => /[a-z]/iu.test(p)) && pezzi.every((p) => PAROLA.test(p) || (camelCase && PAROLE_IN_CAMELCASE.test(p)))
}

/** Bit per carattere (entropia di Shannon) di un testo. */
function entropia(testo) {
    const conti = new Map()
    for (const c of testo) conti.set(c, (conti.get(c) ?? 0) + 1)
    let h = 0
    for (const n of conti.values()) h -= (n / testo.length) * Math.log2(n / testo.length)
    return h
}
/** Sotto questa entropia (bit per carattere, sulla forma ridotta) un valore è troppo ripetitivo per essere una chiave a caso: misurata
 *  su 100.000 chiavi finte, nessuna di 16 o 18 caratteri alfanumerici resta sotto 2,5 (con 3 ne restavano 320 su 100.000). */
export const ENTROPIA_MINIMA_CHIAVE = 2.5
/** 22/12/2026: per un valore che sta in un POSTO da segreto. Di 2.000.000 di password a caso di 16 minuscole (Apple, Google) 61 stanno
 *  sotto 2,5, la più bassa a 2,22: senza segno uscivano in maiuscole e in base64. Sotto 2 restano le maschere e i riempimenti. */
const ENTROPIA_MINIMA_SEGNATO = 2

/** Cura 3 (F-A3): le chiavi nella forma di un fornitore, prefisso pubblico e corpo opaco. Come i prefissi di Hermes
 *  (`agent/redact.py:135-190`). Il corpo può essere di una sola classe (il 4% degli ID AWS `AKIA…` è di sole maiuscole). */
const PREFISSO_DI_FORNITORE = /^(?:AKIA|ASIA|AIza|sk-|sk_(?:live|test)_|rk_(?:live|test)_|gh[opsur]_|github_pat_|glpat-|xox[abprs]-|xapp-|hf_|npm_|pypi-|r8_|gsk_|xai-|pplx-|dop_v1_|SG\.|ya29\.)/u
const SEPARATORI = /[\s_.\\/-]+/u
const pezziDi = (testo) => String(testo ?? '').trim().split(SEPARATORI).filter(Boolean)

/**
 * Revisione della cura della riga 160, F-A: un valore (o un suo pezzo senza spazi, come la chiave dopo «Bearer») è da chiave, cioè le
 * sue finestre non compaiono per caso nel web vero? Almeno `LUNGHEZZA_MINIMA_CHIAVE` caratteri, senza spazi; non un percorso di file,
 * non un indirizzo; almeno `ENTROPIA_MINIMA_CHIAVE` bit per carattere sulla forma ridotta. Poi: nella forma di un fornitore
 * (`PREFISSO_DI_FORNITORE`) con un corpo di almeno 12 caratteri che non sia fatto di parole, sì (cura 3, F-A3: anche di una sola classe);
 * altrimenti non parole comuni e almeno due classi fra minuscole, maiuscole e cifre. Il `\` non esclude più (cura 3, F-A3: il 21% delle
 * password con simboli lo ha; i percorsi di Windows li prende già `valoreDaPercorso`). Un percorso come `GOOGLE_APPLICATION_CREDENTIALS`
 * no, e una ricerca su «application default credentials» non si rifiuta. Il confronto ESATTO resta per ogni valore. Come la regola
 * generica di gitleaks, che chiede un'entropia minima (`config/gitleaks.toml`, `generic-api-key`).
 */
export function valoreDaChiave(valore) {
    const v = typeof valore === 'string' ? valore.trim() : ''
    if (v.length < LUNGHEZZA_MINIMA_CHIAVE || /\s/u.test(v)) return false
    if (valoreDaPercorso(v) || INDIRIZZO.test(v) || entropia(ridotto(v)) < ENTROPIA_MINIMA_CHIAVE) return false
    const corpo = v.replace(PREFISSO_DI_FORNITORE, '')
    if (corpo !== v) return corpo.length >= 12 && !(pezziDi(corpo).length >= 2 && parolaComune(corpo, false))
    if (parolaComune(v)) return false
    return Number(/[a-z]/u.test(v)) + Number(/[A-Z]/u.test(v)) + Number(/[0-9]/u.test(v)) >= 2
}

/**
 * Cura 4 delle chiavi (revisione della cura 3, F-R1, F-A5, F-T1): i valori che chi chiama sa segreti dal POSTO in cui stanno (sul PC un
 * nome d'ambiente che FINISCE come un segreto: `DB_PASSWORD`, `BORG_PASSPHRASE`, `APP_SECRET`, `GH_TOKEN`) tengono le finestre anche se
 * `valoreDaChiave` non li riconosce: parole (`xxxx-xxxx-xxxx-xxxx` di Apple, una passphrase con `!` o `+`), una sola classe (20
 * minuscole, 24 maiuscole, un TOTP senza cifre, 20 cifre), com'è e senza separatori. Mai un JWT (si confronta la sua firma) o un valore
 * troppo ripetitivo (`ENTROPIA_MINIMA_SEGNATO`); i percorsi e gli indirizzi non hanno finestre comunque (`finestreDelleChiavi`). Il segno
 * vale per l'INSIEME di valori che lo porta (F-T1: niente stato del modulo, un insieme nuovo non eredita i segni di un altro) e non esce
 * mai; `copiaDeiValori` lo tiene nella copia. Vero se segnato.
 */
const SEGNATI = new WeakMap()
export function segnaValoreDaSegreto(valori, valore) {
    const v = String(valore ?? '').trim()
    if (!(valori instanceof Set) || v.split(/\s+/u).some((pezzo) => JWT.test(pezzo)) || entropia(ridotto(v)) < ENTROPIA_MINIMA_SEGNATO) return false
    if (!SEGNATI.has(valori)) SEGNATI.set(valori, new Set())
    SEGNATI.get(valori).add(v)
    return true
}

/** Una copia dei valori (un `Set` o un elenco) con i soli valori che `tieni` accetta, e i segni di `segnaValoreDaSegreto` che restano. */
export function copiaDeiValori(valori, tieni = () => true) {
    const copia = new Set([...(valori ?? [])].filter(tieni))
    const segni = SEGNATI.get(valori)
    if (segni) SEGNATI.set(copia, new Set([...segni].filter((v) => copia.has(v))))
    return copia
}

/** Cura 4 (F-A6): un segnaposto, cioè un solo carattere ripetuto, anche coi separatori (`XXXXX-XXXXX-XXXXX-XXXXX` di actions/setup-node,
 *  `****************`): non è una chiave, e le sue finestre (20 «x» di fila) fermerebbero ogni numero mascherato. Cura 5 (F-A8): anche
 *  dopo il prefisso di un fornitore (`sk-xxxx…`, `hf_xxxx…`), un modello `<YOUR_API_TOKEN_HERE>` e gli esempi pubblici della
 *  documentazione AWS (come l'elenco di gitleaks); una chiave vera che ci somiglia resta chiave. */
const ESEMPI_PUBBLICI = new Set(['AKIAIOSFODNN7' + 'EXAMPLE', 'wJalrXUtnFEMI/K7MDENG/' + 'bPxRfiCYEXAMPLEKEY'])
export function valoreSegnaposto(valore) {
    const v = String(valore ?? '').trim()
    if (ESEMPI_PUBBLICI.has(v) || /^<[A-Z][A-Z0-9_ -]*>$/u.test(v)) return true
    const r = v.replace(PREFISSO_DI_FORNITORE, '').toLowerCase().replace(/[\s_.\\/-]+/gu, '')
    return r.length > 0 && /^(.)\1*$/su.test(r)
}

/**
 * Le finestre di ogni chiave e delle sue varianti, per lunghezza: la chiave e la chiave rovesciata (`FINESTRA_CHIAVE`), l'hex dei suoi
 * byte (il doppio) e il base64 ai tre allineamenti (un terzo in più); base64url è lo stesso dopo la riduzione a `[a-z0-9]`. Una variante
 * più corta della finestra vale intera, se ha almeno `LUNGHEZZA_MINIMA_CHIAVE` caratteri. Si calcolano una volta per insieme di valori,
 * pezzo per pezzo (separati dagli spazi) e solo per i pezzi da chiave (`valoreDaChiave`, F-A); un valore segnato da
 * `segnaValoreDaSegreto` anche intero, com'è e senza separatori (cura 4). Mai sui percorsi e sugli indirizzi, anche con spazi.
 */
const finestreGiaFatte = new WeakMap()
function finestreDelleChiavi(valori) {
    const fatte = finestreGiaFatte.get(valori)
    const segnati = SEGNATI.get(valori)
    if (fatte && fatte.quanti === valori.size && fatte.segnati === (segnati?.size ?? 0)) return fatte.perLunghezza
    const perLunghezza = new Map()
    const aggiungi = (variante, lunghezza) => {
        if (variante.length < LUNGHEZZA_MINIMA_CHIAVE) return
        const l = Math.min(lunghezza, variante.length)
        let insieme = perLunghezza.get(l)
        if (!insieme) perLunghezza.set(l, (insieme = new Set()))
        for (let i = 0; i + l <= variante.length; i += 1) insieme.add(variante.slice(i, i + l))
    }
    const basi = new Set()
    for (const valore of valori) {
        const v = String(valore).trim()
        if (valoreDaPercorso(v) || INDIRIZZO.test(v)) continue
        if (segnati?.has(v)) basi.add(v).add(v.replace(new RegExp(SEPARATORI.source, 'gu'), '')) // cura 4: ogni valore segnato, intero
        for (const pezzo of v.split(/\s+/u)) {
            const base = JWT.exec(pezzo)?.[1] ?? pezzo
            if (valoreDaChiave(base)) basi.add(base)
        }
    }
    for (const base of basi) {
        const r = ridotto(base)
        aggiungi(r, FINESTRA_CHIAVE)
        aggiungi([...r].reverse().join(''), FINESTRA_CHIAVE)
        const byte = byteUtf8(base)
        aggiungi(byte.map((b) => b.toString(16).padStart(2, '0')).join(''), FINESTRA_CHIAVE * 2)
        for (let a = 0; a < 3; a += 1) aggiungi(ridotto(base64Interi(byte.slice(a))), Math.ceil((FINESTRA_CHIAVE * 4) / 3))
    }
    finestreGiaFatte.set(valori, { quanti: valori.size, segnati: segnati?.size ?? 0, perLunghezza })
    return perLunghezza
}

/** Un testo, ridotto a `[a-z0-9]` dopo NFKC e minuscole, contiene una delle finestre? */
function testiConUnaFinestra(testi, perLunghezza) {
    if (perLunghezza.size === 0) return false
    const ridotti = new Set()
    for (const testo of testi) ridotti.add(ridotto(testo))
    for (const t of ridotti) {
        for (const [l, insieme] of perLunghezza) for (let i = 0; i + l <= t.length; i += 1) if (insieme.has(t.slice(i, i + l))) return true
    }
    return false
}

/** Il segno che prende il posto di una chiave della persona in un testo letto dallo schermo (computer use). */
export const SEGNO_CHIAVE_NASCOSTA = '[one of your keys, hidden]'

/**
 * 0.2.4, chiavi in ricerca e Chrome: un testo letto (lo schermo del computer use) senza le chiavi della persona. Ogni valore esatto,
 * il più lungo prima (un pezzo non copre mai il valore che lo contiene), diventa `SEGNO_CHIAVE_NASCOSTA`, come Hermes
 * `redact_registered_vault_values` (`agent/redact.py:73-83`). Se dopo resta una chiave in un'altra forma (codificata in percento: lo dice
 * `indirizzoConUnaChiave`, lo stesso aiuto degli indirizzi), il testo intero diventa il segno. Senza valori il testo torna identico.
 */
export function testoSenzaChiavi(testo, valori) {
    if (typeof testo !== 'string' || testo === '' || !valori || valori.size === 0) return testo
    let fuori = testo
    for (const valore of [...valori].sort((a, b) => b.length - a.length)) if (fuori.includes(valore)) fuori = fuori.split(valore).join(SEGNO_CHIAVE_NASCOSTA)
    return indirizzoConUnaChiave([fuori], valori) ? SEGNO_CHIAVE_NASCOSTA : fuori
}
