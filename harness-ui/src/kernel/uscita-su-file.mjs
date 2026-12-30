/*
 * ⛔⛔ M8 — LE USCITE LUNGHE DEGLI ATTREZZI SU FILE (owner 11/12/2026, progetto `PROGETTO-M8-USCITE-LUNGHE-SU-FILE-2026-12-11.md`).
 *
 * Prima un esito lungo si tagliava nel mezzo (`uscitaUtile(…, 8_000, 0.5)` al punto unico del nucleo, 4.000 o 16.000 nei rami) e il
 * mezzo era perso: il modello rilanciava il comando per rivederlo. Ora, quando chi chiama passa `cartellaUscite` (PC e CLI):
 *   - il testo intero, REDATTO (forme larghe di `oscuraFormeDiSegreto` più i valori esatti delle chiavi note, condizione C5), si salva
 *     in `<cartellaStore>/uscite/<sessionId>/<attrezzo>-<sha256[:12]>.txt` (stesso contenuto ⇒ stesso nome ⇒ avviso identico byte per
 *     byte, e la cache del prompt del fornitore regge);
 *   - il modello vede testa (60%) e coda (25%) sui confini di riga, più fino a 12 righe del mezzo che sembrano errori, col loro numero
 *     di riga (15%): nessuno dei cinque concorrenti lo fa;
 *   - un avviso in inglese, DOPO le intestazioni di TALOS (`exit N [sandbox: …]`, `[TALOS output reference …]`, condizione C3), dice
 *     quanto è stato mostrato, dove sta il file e la chiamata `leggi` esatta per il mezzo;
 *   - se il salvataggio fallisce lo si dice, senza promettere un percorso (regola di `pagina-web-tagliata.mjs`).
 * Fonti dei concorrenti (aperte e lette per il progetto, §2): Hermes `tools/tool_result_storage.py` (soglia per attrezzo e per giro,
 *   impronta), Claude Code `CHANGELOG.md:9870` (file più anteprima), DeepSeek `packages/spill/spill-policy/src/index.ts:104-106`
 *   (deposito per sessione), pi `packages/coding-agent/src/core/tools/truncate.ts:11-12` (tetti di righe e byte).
 * ⛔ Senza `cartellaUscite` niente di questo modulo entra in gioco: TALOS-BANCO, mobile nativo e chi non passa la cartella restano bit
 *   per bit come prima (prova M8-08).
 */
import { createHash, randomUUID } from 'node:crypto'
import { mkdirSync, readdirSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { readdir, stat } from 'node:fs/promises'
import { join } from 'node:path'
import { eUnaPaginaSalvata, salvaTestoNelFile, testaECodaDellaPagina } from './pagina-web-tagliata.mjs'
import { SEGRETO_OSCURATO } from '../forme-di-segreto.mjs'
import { formeENomiInsieme } from './segreti-nel-testo.mjs'

/** C4: gli esiti di questi attrezzi non si salvano mai (sono già letture a pagine di un file o dei byte di un processo). */
export const ATTREZZI_MAI_SALVATI = Object.freeze(new Set(['leggi', 'process_output']))
/** Quanto testo un esecutore consegna al punto unico quando c'è la cartella (D3: oltre, la cattura stessa lo dice). */
export const TETTO_USCITA_INTERA = 4_000_000
/** D3: si salva un file solo sotto i 32 MB; oltre l'avviso rimanda a `process_output`. */
export const TETTO_FILE_USCITA = 32 * 1024 * 1024
/** Tetto per chat: oltre, «the chat's saved outputs are full». */
export const TETTO_USCITE_DELLA_CHAT = 256 * 1024 * 1024
/** Le tre forme dell'avviso, riconosciute dai lettori (CLI `output-store.ts`, r4, interfaccia): una riga, in testa al corpo. */
export const RE_USCITA_SALVATA = /^\[TALOS (?:saved this output|could not save this output|did not save this output)[^\n]*\]\n/u
/** Righe del mezzo che sembrano errori (progetto §3 punto 3). */
const RE_RIGA_DI_ERRORE = /error|fail|exception|denied|panic|✗|ERR!/iu
const RIGHE_DI_ERRORE_MAX = 12
const RIGA_DI_ERRORE_CARATTERI = 200

/*
 * D4/T5: la soglia scalata sulla finestra del modello. PC e CLI: 6% della finestra in caratteri (4 per token), pavimento 2.000, tetto
 *   16.000 (finestra 8K ⇒ 2.000, 200K ⇒ 16.000; finestra ignota ⇒ 16.000). Telefono: mai sotto 4.000, 8.000 con finestra da 16K.
 */
export function sogliaDellUscita({ finestraToken, telefono = false } = {}) {
    const finestra = Number.isFinite(finestraToken) && finestraToken > 0 ? finestraToken : null
    if (telefono) return finestra !== null && finestra < 16_000 ? 4_000 : 8_000
    if (finestra === null) return 16_000
    return Math.min(16_000, Math.max(2_000, Math.round(finestra * 4 * 0.06)))
}

/* Il tetto per giro (Hermes `enforce_turn_budget`): 25% della finestra in caratteri. Le chiamate di un giro girano in fila, quindi
   il conto è sequenziale: un esito sotto la soglia che porterebbe il giro oltre il tetto si salva lo stesso. */
export function budgetDelTurno({ finestraToken } = {}) {
    return Number.isFinite(finestraToken) && finestraToken > 0 ? Math.round(finestraToken * 4 * 0.25) : 200_000
}

/* Il nome: l'attrezzo leggibile più dodici cifre dell'impronta del testo redatto (D7, prova M8-10). */
export function nomeDellUscitaSalvata(attrezzo, testoRedatto) {
    const leggibile = String(attrezzo ?? '').toLowerCase().replace(/[^a-z0-9_-]+/gu, '-').replace(/^[-_]+|[-_]+$/gu, '').slice(0, 40) || 'uscita'
    return `${leggibile}-${createHash('sha256').update(String(testoRedatto)).digest('hex').slice(0, 12)}.txt`
}

/*
 * C5: la redazione PRIMA di scrivere su disco e prima del taglio («Redact before truncating», `computer-use/attrezzo.mjs`). I valori
 *   esatti delle chiavi note (i più lunghi prima: un valore che ne contiene un altro non lascia pezzi), poi le forme LARGHE
 *   (`oscuraFormeDiSegreto`, mai la variante `soloLaChiave`): `OPENAI_API_KEY=sk-…`, `DB_PASSWORD=hunter2xyz` di un `set`.
 */
export function oscuraPerIlFile(testo, valoriNoti = []) {
    let fuori = String(testo ?? '')
    const valori = [...(valoriNoti ?? [])].filter((v) => typeof v === 'string' && v.length > 0).sort((a, b) => b.length - a.length)
    for (const v of valori) fuori = fuori.split(v).join(SEGRETO_OSCURATO)
    return formeENomiInsieme(fuori) // coda 149 (a): anche «--token V» e «la password è V»
}

/*
 * C3: le righe di TALOS in testa all'esito restano in testa, e l'avviso va DOPO di loro. Solo forme strette, riga intera: un'uscita
 *   che comincia per caso con «[TALOS» senza una di queste forme resta corpo.
 */
const RIGHE_DI_TALOS_IN_TESTA = [
    /^\[TALOS output reference: [0-9a-f-]{36}; retained \d+ of \d+ bytes(?:; the retention limit was reached)?\.\](?: Read retained bytes with process_output\(\{"outputId":"[0-9a-f-]{36}"\}\); follow nextOffset, and select stderr separately\.)?\n/u,
    /^\[TALOS output retention failed \([A-Z0-9_]+\); the command already ran; do not rerun automatically\. Output reference: [0-9a-f-]{36}\.\]\n/u,
    /^\[TALOS output preview: \d+ UTF-16 code units observed across stdout\/stderr; the middle is not shown\.\]\n/u,
    /^\[TALOS output capture failed \([A-Z0-9_]+\): the command already ran; do not rerun automatically\. Some output was not delivered to the sink\.\]\n/u,
    /^\[TALOS output preview is not faithful: [^\n\]]*\]\n/u,
    /^\[TALOS cut this output: \d+ characters were produced and \d+ were removed from the MIDDLE \(start and end kept\)\. [^\n\]]*\]\n/u,
]
export const RE_CATTURA_TAGLIATA = /^\[TALOS (?:output preview: \d+ UTF-16 code units|cut this output: \d+ characters)/mu

/** `{ testa, intestazioni, corpo }`: la testa dell'attrezzo (`exit N …`), le righe di TALOS strette, il resto. */
export function dividiIntestazioni(testo, testaDellAttrezzo = null) {
    let resto = String(testo ?? '')
    let testa = ''
    if (testaDellAttrezzo) {
        const trovata = testaDellAttrezzo.exec(resto)?.[0]
        if (trovata) { testa = trovata; resto = resto.slice(trovata.length) }
    }
    let intestazioni = ''
    for (let giri = 0; giri < 8; giri++) {
        const forma = RIGHE_DI_TALOS_IN_TESTA.find((re) => re.test(resto))
        if (!forma) break
        const riga = forma.exec(resto)[0]
        intestazioni += riga
        resto = resto.slice(riga.length)
    }
    return { testa, intestazioni, corpo: resto }
}

const contaRighe = (testo) => (testo === '' ? 0 : testo.split('\n').length - (testo.endsWith('\n') ? 1 : 0))

/*
 * L'anteprima a tre parti. `riprendi` dice dove riprendere nel FILE (`offset` di riga base 1, o `byteOffset`), come `naviga`.
 */
export function anteprimaDellUscita(corpo, tetto) {
    const testo = String(corpo ?? '')
    const parteTestaCoda = Math.floor(tetto * 0.85)
    const { testa, coda, riprendi } = testaECodaDellaPagina(testo, parteTestaCoda, 0.6 / 0.85)
    const inizioMezzo = testa.length
    const fineMezzo = testo.length - coda.length
    const mezzo = testo.slice(inizioMezzo, fineMezzo)
    const aCapoPrima = (fino) => { let n = 0; for (let i = testo.indexOf('\n'); i >= 0 && i < fino; i = testo.indexOf('\n', i + 1)) n++; return n }
    const aCapoPrimaDelMezzo = aCapoPrima(inizioMezzo)
    const errori = []
    let spazio = Math.floor(tetto * 0.15)
    const righe = mezzo.split('\n')
    for (let i = 0; i < righe.length && errori.length < RIGHE_DI_ERRORE_MAX; i++) {
        if (!RE_RIGA_DI_ERRORE.test(righe[i])) continue
        const numero = aCapoPrimaDelMezzo + i + 1
        let riga = righe[i].trim()
        if (riga.length > RIGA_DI_ERRORE_CARATTERI) riga = `${riga.slice(0, RIGA_DI_ERRORE_CARATTERI)}…`
        const voce = `line ${numero}: ${riga}`
        if (voce.length + 1 > spazio) break
        spazio -= voce.length + 1
        errori.push(voce)
    }
    const tolti = mezzo.length
    const segno = errori.length
        ? `[… ${tolti} characters omitted here: see the note at the top. Lines from the omitted part that look like errors:]\n${errori.join('\n')}\n[… end of the lines from the omitted part …]`
        : `[… ${tolti} characters omitted here: see the note at the top …]`
    const primaRigaDellaCoda = aCapoPrima(fineMezzo) + 1
    return {
        testo: `${testa}\n\n${segno}\n\n${coda}`,
        righeInTesta: contaRighe(testa), primaRigaDellaCoda, righeDiErrore: errori.length, riprendi,
    }
}

async function usatoNellaCartella(cartella) {
    let totale = 0
    let voci = []
    try { voci = await readdir(cartella, { withFileTypes: true }) } catch { return 0 }
    for (const v of voci) {
        if (!v.isFile()) continue
        try { totale += (await stat(join(cartella, v.name))).size } catch { /* sparito nel frattempo */ }
    }
    return totale
}

/*
 * Il salvataggio e le parole. Torna `{ avviso, anteprima, uscitaSalvata }`: l'avviso è testo di TALOS (va FUORI dal confine dei dati),
 *   l'anteprima è contenuto esterno (va DENTRO), `uscitaSalvata` è il campo dell'evento per l'interfaccia (riga «Apri»).
 */
export async function salvaUscitaLunga({ cartella, attrezzo, corpo, soglia, valoriNoti = [], catturaTagliata = false, scriviFn, usatoFn = usatoNellaCartella }) {
    const redatto = oscuraPerIlFile(corpo, valoriNoti)
    const caratteri = redatto.length
    const righe = contaRighe(redatto)
    const vista = anteprimaDellUscita(redatto, soglia)
    const byte = Buffer.byteLength(redatto, 'utf8')
    const nomeFile = nomeDellUscitaSalvata(attrezzo, redatto)
    const tagliata = catturaTagliata
        ? ' The command printed more than TALOS keeps: the saved text has its start and its end, and process_output has the retained bytes.'
        : ''
    const mostrate = vista.riprendi.offset !== undefined
        ? `the start (lines 1-${vista.righeInTesta}), the end (from line ${vista.primaRigaDellaCoda})`
        : 'the start and the end of one very long line'
    const errori = vista.righeDiErrore ? ` and ${vista.righeDiErrore} line${vista.righeDiErrore === 1 ? '' : 's'} from the middle that look like errors` : ''
    let motivo = null
    if (byte > TETTO_FILE_USCITA) motivo = 'troppo-grande'
    else if ((await usatoFn(cartella)) + byte > TETTO_USCITE_DELLA_CHAT) motivo = 'chat-piena'
    let percorso = null
    if (!motivo) {
        percorso = await salvaTestoNelFile(cartella, nomeFile, redatto, scriviFn ? { scriviFn } : {})
        if (!percorso) motivo = 'scrittura'
    }
    let avviso
    if (percorso) {
        const come = vista.riprendi.offset !== undefined
            ? `leggi percorso="${percorso}" offset=${vista.riprendi.offset}`
            : `leggi percorso="${percorso}" byteOffset=${vista.riprendi.byteOffset}`
        avviso = `[TALOS saved this output: ${caratteri} characters, ${righe} lines. Shown here: ${mostrate}${errori}. Full output: "${percorso}". Read the omitted middle with ${come}, or search it with cerca; do not re-run the command to see it.${tagliata}]\n`
    }
    else if (motivo === 'scrittura') {
        avviso = `[TALOS could not save this output: ${caratteri} characters, ${righe} lines. Shown here: ${mostrate}${errori}. The omitted middle cannot be read back: narrow the command (for example with a filter) instead of re-running it as is.${tagliata}]\n`
    }
    else {
        const perche = motivo === 'troppo-grande'
            ? `it is ${byte} bytes, over the 32 MB limit for one saved output. Read the retained bytes with process_output (outputId of this command), or narrow the command`
            : "the chat's saved outputs are full (256 MB). Narrow the command (for example with a filter) instead of re-running it as is"
        avviso = `[TALOS did not save this output: ${perche}. ${caratteri} characters, ${righe} lines; shown here: ${mostrate}${errori}.${tagliata}]\n`
    }
    return {
        avviso,
        anteprima: vista.testo,
        uscitaSalvata: { percorso, caratteri, righe, ...(motivo ? { motivo } : {}) },
    }
}

/* Lettura senza carta (C2 sul PC, progetto §3 punto 6): un file vero, con un nome solo, DIRETTAMENTE in una delle cartelle della
   chat, su una strada senza collegamenti. Gli stessi controlli di `eUnaPaginaSalvata`, una cartella alla volta. */
export async function eUnFileSalvatoDellaChat(cartelle, percorsoAssoluto) {
    for (const c of cartelle ?? []) if (await eUnaPaginaSalvata(c, percorsoAssoluto)) return true
    return false
}

/* «Apri» della persona (PC): solo un nome della forma di `nomeDellUscitaSalvata`, mai un percorso. */
export const RE_NOME_USCITA_SALVATA = /^[a-z0-9][a-z0-9_-]{0,39}-[0-9a-f]{12}\.txt$/u

/*
 * ⛔ G1 A2 cura 3 (giudice v3777-v3778, 13/12/2026) — IL TETTO DEL TESTO DI UNA FIGLIA, uguale a quello che lo scanner legge.
 *
 * `testoDelRisultatoFiglio` (`confine-dati.mjs`) scansiona solo i primi `MAX_CARATTERI_SCANSIONE` (65.536) caratteri del testo grezzo,
 *   ma il modello riceveva il testo intero (la consegna della CLI, `list_children` con childId, il seguito di steer e continue): un
 *   ordine messo dopo i 64K arrivava al modello con `sospetto` vuoto. Ora OGNI via passa da qui PRIMA della neutralizzazione e
 *   della scansione: oltre il tetto il modello vede la testa e un segno di taglio esplicito, e il testo intero (redatto come le
 *   uscite di M8) si salva nella cartella delle uscite della chat MADRE, che `leggi` apre senza carta. Scanner e modello vedono lo
 *   stesso testo, perché il testo che esce da qui non supera mai il tetto.
 * Sincrona di proposito: chi la chiama (`testoRisultatoFiglio` del registro) è sincrono, e lo sono le sue tre strade.
 * Fonti: Hermes `tools/tool_result_storage.py` (soglia, file più anteprima), Hermes `agent/subagents/results.py` (il risultato della
 *   figlia rientra intero solo a richiesta), Claude Code `CHANGELOG.md:9870` (file più anteprima).
 */
export const TETTO_RISULTATO_FIGLIA = 65_536
export const ATTREZZO_RISULTATO_FIGLIA = 'child-result'

function usatoNellaCartellaSync(cartella) {
    let totale = 0
    let voci = []
    try { voci = readdirSync(cartella, { withFileTypes: true }) } catch { return 0 }
    for (const v of voci) {
        if (!v.isFile()) continue
        try { totale += statSync(join(cartella, v.name)).size } catch { /* sparito nel frattempo */ }
    }
    return totale
}

/* Lo stesso salvataggio di `salvaTestoNelFile`, sincrono: temporaneo nuovo (`wx`) rinominato sopra il nome finale; `null` se fallisce. */
function salvaTestoNelFileSync(cartella, nomeFile, testo, scriviFn = writeFileSync) {
    const finale = join(cartella, nomeFile)
    const temporaneo = join(cartella, `.${randomUUID()}.tmp`)
    try {
        mkdirSync(cartella, { recursive: true })
        scriviFn(temporaneo, testo, { encoding: 'utf8', flag: 'wx' })
        renameSync(temporaneo, finale)
        return finale
    } catch {
        try { rmSync(temporaneo, { force: true }) } catch { /* niente da togliere */ }
        return null
    }
}

function segnoDelTaglio({ caratteri, mostrati, percorso, riprendi, motivo }) {
    const misura = `[TALOS cut this sub-agent result: ${caratteri} characters, only the first ${mostrati} are shown above.`
    if (percorso) {
        const come = riprendi.offset !== undefined
            ? `leggi percorso="${percorso}" offset=${riprendi.offset}`
            : `leggi percorso="${percorso}" byteOffset=${riprendi.byteOffset}`
        return `${misura} Whole result: "${percorso}". Read the rest with ${come}, or search it with cerca.]`
    }
    const perche = motivo === 'troppo-grande' ? 'it is over the 32 MB limit for one saved file'
        : motivo === 'chat-piena' ? "the chat's saved outputs are full (256 MB)"
            : motivo === 'senza-cartella' ? 'this chat has no folder for saved outputs'
                : 'writing the file failed'
    return `${misura} The whole result was not saved (${perche}), so the rest cannot be read back: ask for a shorter result.]`
}

/**
 * Il testo della figlia che può arrivare al modello: intero fino a `TETTO_RISULTATO_FIGLIA` caratteri; oltre, la testa (sui confini
 *   di riga, mai a metà di un carattere), un a capo e il segno del taglio, in tutto MAI più del tetto.
 * @param {string} testo il riassunto grezzo (riassunto e motivo già uniti)
 * @param {{cartella?: string|null, valoriNoti?: string[], scriviFn?: Function, usatoFn?: Function}} [opzioni]
 * @returns {{testo: string, salvato: null | {percorso: string|null, caratteri: number, motivo?: string}}}
 */
export function tagliaRisultatoDellaFiglia(testo, { cartella = null, valoriNoti = [], scriviFn = writeFileSync, usatoFn = usatoNellaCartellaSync } = {}) {
    const grezzo = String(testo ?? '')
    if (grezzo.length <= TETTO_RISULTATO_FIGLIA) return { testo: grezzo, salvato: null }
    const redatto = oscuraPerIlFile(grezzo, valoriNoti)
    const caratteri = redatto.length
    const byte = Buffer.byteLength(redatto, 'utf8')
    let motivo = null
    if (byte > TETTO_FILE_USCITA) motivo = 'troppo-grande'
    else if (typeof cartella !== 'string' || cartella === '') motivo = 'senza-cartella'
    else if (usatoFn(cartella) + byte > TETTO_USCITE_DELLA_CHAT) motivo = 'chat-piena'
    let percorso = null
    if (!motivo) {
        percorso = salvaTestoNelFileSync(cartella, nomeDellUscitaSalvata(ATTREZZO_RISULTATO_FIGLIA, redatto), redatto, scriviFn)
        if (!percorso) motivo = 'scrittura'
    }
    /* Lo spazio del segno si misura col segno più lungo possibile: ogni numero scritto col valore più grande (i byte). */
    const lungoAlPiu = segnoDelTaglio({ caratteri: byte, mostrati: byte, percorso, riprendi: { byteOffset: byte }, motivo }).length
    const spazio = Math.max(0, TETTO_RISULTATO_FIGLIA - lungoAlPiu - 1)
    const { testa, riprendi } = testaECodaDellaPagina(redatto, spazio, 1)
    const segno = segnoDelTaglio({ caratteri, mostrati: testa.length, percorso, riprendi, motivo })
    return {
        testo: `${testa}\n${segno}`.slice(0, TETTO_RISULTATO_FIGLIA),
        salvato: { percorso, caratteri, ...(motivo ? { motivo } : {}) },
    }
}
