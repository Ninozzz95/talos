/**
 * Telefono 0.1.57: cinque avvisi del nucleo che il PC mostrava e il telefono no. Le regole sono quelle dei componenti del PC in
 * `harness-ui/frontend/src/components/`: `avviso-controllo-spento.js`, `avviso-file-computer-use.js`, `worktree-da-unire.js`,
 * `nota-riga-in-attesa.js` e `creaNotaJournalRiparato` (`compattazione-legacy.js`). Le parole sono le sue, dal generatore
 * (`testi/chat-avvisi-r4.json`, `testi/app-worktree-r4.json`); la riga in attesa porta la chiave del server (`testiServerR4.ts`).
 */
import avvisi from './testi/chat-avvisi-r4.json'
import worktree from './testi/app-worktree-r4.json'
import separatore from './testi/chat-separatore-r4.json'
import nota from './testi/chat-nota-r4.json'
import { suUnaRigaR4 } from './agentiR4'
import { testoDi } from './senzaCartaR4'
import { testoDelCampoR4 } from './testiServerR4'
import type { VoceAvvisoNucleoR4 } from './avvisiNucleoChiave'

type Voce<T extends VoceAvvisoNucleoR4['tipo']> = Extract<VoceAvvisoNucleoR4, { tipo: T }>
type Valore = Record<string, unknown>

const COPIE_PER_FILE_PREDEFINITE = 10
const AVVIO = 'server.computerUseFiles.setAsideAtStart'
const AVVIO_SPOSTATI = 'server.computerUseFiles.movedAsideAtStart'
const CHIUSI = 'server.computerUseFiles.fingerprintUnreadable'
const TOLTE = 'server.computerUseFiles.oldCopiesRemoved'

const oggetto = (v: unknown): v is Valore => typeof v === 'object' && v !== null && !Array.isArray(v)
const testo = (v: unknown) => (typeof v === 'string' ? v : '')
const quanti = (v: unknown) => (Number.isSafeInteger(v) && (v as number) >= 0 ? v as number : null)
const haNomi = (v: unknown) => Array.isArray(v) && v.some((x) => typeof x === 'string' && x !== '')

function controlloSpento(v: Valore): Voce<'controllo-spento'> | null {
    const codice = testo(v.codice)
    if (!codice) return null
    const file = testo(v.percorso)
    // mai un percorso intero: il PC scrive il nome solo se è relativo alla cartella
    const percorso = file && !/^(?:[/\\]|[A-Za-z]:)/u.test(file) ? suUnaRigaR4(file) || null : null
    return {
        tipo: 'controllo-spento', chiave: `${String(v.runId ?? '')}|${String(v.giro ?? '')}|${percorso ?? ''}`,
        codice: codice === 'compilatore-assente' || codice === 'libreria-assente' ? codice : 'errore-interno',
        perche: testo(v.perche), percorso,
    }
}

function fileComputerUse(v: Valore): Voce<'file-computer-use'> | null {
    const chiave = testo(v.idAvviso)
    if (!chiave) return null
    const altre = (Array.isArray(v.altreChiavi) ? v.altreChiavi : []).filter(oggetto)
    const trova = (nome: string) => altre.find((a) => a.chiave === nome)
    const tolte = trova(TOLTE)
    const max = quanti((tolte?.params as Valore | null | undefined)?.max)
    const voce: Voce<'file-computer-use'> = {
        tipo: 'file-computer-use', chiave,
        rimessi: haNomi(v.file), copie: haNomi(v.copie), nonRimessi: haNomi(v.nonRimessi),
        allAvvio: trova(AVVIO) ? 'resta-spento' : trova(AVVIO_SPOSTATI) ? 'spostati' : null,
        chiusi: Boolean(trova(CHIUSI)), copieTenute: tolte ? max || COPIE_PER_FILE_PREDEFINITE : null, testo: testo(v.testo),
    }
    // niente che si possa dire: senza questo la riga direbbe che un file non è stato rimesso
    return voce.rimessi || voce.nonRimessi || voce.allAvvio || voce.chiusi ? voce : null
}

function worktreeDaUnire(v: Valore): Voce<'worktree-da-unire'> | null {
    const ramo = testo(v.ramo).trim()
    const percorso = testo(v.percorso).trim()
    if (!ramo || !percorso) return null
    return { tipo: 'worktree-da-unire', chiave: JSON.stringify([testo(v.childId), ramo, percorso, testo(v.commit), v.sporco === true]), ramo, percorso }
}

function rigaInAttesa(v: Valore): Voce<'riga-in-attesa'> | null {
    const chiave = testo(v.id)
    const voce: Voce<'riga-in-attesa'> = {
        tipo: 'riga-in-attesa', chiave, salvata: v.stato === 'adottata',
        message: testo(v.message), messageChiave: testo(v.messageChiave) || null, messageParams: v.messageParams,
    }
    return chiave && testoDelCampoR4(voce, 'message', 'en') ? voce : null
}

const CAMPI_JOURNAL = ['riparato', 'completata', 'righeScartate', 'byteScartati', 'backup', 'errore', 'buco', 'rinumerate', 'scrittaAltrove']

function journalRiparato(v: Valore): Voce<'journal-riparato'> | null {
    if (!CAMPI_JOURNAL.some((campo) => v[campo] !== undefined && v[campo] !== null)) return null
    const fallita = v.riparato === false
    const buco = !fallita && oggetto(v.buco) ? { finoAlGiro: quanti(v.buco.recuperataFinoAlGiro), partiLasciate: quanti(v.buco.deltaScartati) ?? 1 } : null
    const righeScartate = quanti(v.righeScartate)
    const byteScartati = quanti(v.byteScartati)
    const backup = testo(v.backup) || null
    const errore = testo(v.errore) || null
    const doppie = quanti(v.doppie) || null
    const scrittaAltrove = !fallita && v.scrittaAltrove === true
    return {
        tipo: 'journal-riparato',
        // la stessa riparazione, rigiocata, è la stessa riga (`chiaveRiparazione` del PC)
        chiave: JSON.stringify([!fallita, backup, righeScartate, byteScartati, errore, buco?.finoAlGiro ?? null, scrittaAltrove, doppie]),
        fallita, errore, scrittaAltrove, buco, righeScartate, byteScartati, backup,
        rimesseInOrdine: !fallita && quanti(v.rinumerate) ? doppie ?? quanti(v.rinumerate) : null,
    }
}

const LETTORI = new Map<unknown, (v: Valore) => VoceAvvisoNucleoR4 | null>([
    ['talos.controllo-spento', controlloSpento],
    ['talos.file-computer-use-ripristinati', fileComputerUse],
    ['talos.worktree-da-unire', worktreeDaUnire],
    ['talos.riga-in-attesa', rigaInAttesa],
    ['talos.journal-riparato', journalRiparato],
])

/** L'evento diventa la voce della riga; `null` se non è uno dei cinque o se è storto. */
export function voceAvvisoNucleoR4(evento: Record<string, unknown>): VoceAvvisoNucleoR4 | null {
    return oggetto(evento.value) ? LETTORI.get(evento.name)?.(evento.value) ?? null : null
}

/**
 * Lo stesso avviso, arrivato di nuovo: `true` se la riga si riscrive dov'è. L'avviso dei file cresce con quello che il custode trova;
 * la riga in attesa passa da «aspetta» a «salvata» e mai indietro; gli altri sono la stessa cosa detta due volte.
 */
export function siRiscriveR4(prima: VoceAvvisoNucleoR4, dopo: VoceAvvisoNucleoR4): boolean {
    if (prima.tipo === 'riga-in-attesa' && dopo.tipo === 'riga-in-attesa') return dopo.salvata || !prima.salvata
    return dopo.tipo === 'file-computer-use'
}

export interface TestiAvvisoNucleoR4 {
    titolo?: string
    riga: string
    /** Sempre a vista sotto la riga. */
    spiegazione?: string
    /** Richiusi: `apri` è la parola che li apre. */
    dettagli?: { apri: string; testo: string }
    /** Richiuso, in carattere fisso: il testo del server, o il percorso della copia. */
    tecnico?: { apri: string; testo: string }
    /** Qualcosa non è andato o non è protetto: l'icona cambia. */
    attenzione: boolean
}

/** Le parole della riga, le stesse del PC. `remoto`: il nucleo è quello di un PC collegato, e «questo computer» resta detto così. */
export function testiAvvisoNucleoR4(voce: VoceAvvisoNucleoR4, lingua: string, { remoto = false }: { remoto?: boolean } = {}): TestiAvvisoNucleoR4 {
    const di = (chiave: string, valori?: Record<string, string>) => testoDi(avvisi, chiave, lingua, valori)
    const conta = (uno: string, molti: string, n: number) => di(n === 1 ? uno : molti, { n: String(n) })
    const conDettagli = (riga: string, dettagli: string, delServer: string): TestiAvvisoNucleoR4 => ({
        riga, attenzione: true, dettagli: { apri: testoDi(separatore, 'context.separator.details', lingua), testo: dettagli },
        ...(delServer ? { tecnico: { apri: testoDi(nota, 'note.serverText', lingua), testo: delServer } } : {}),
    })
    if (voce.tipo === 'worktree-da-unire') {
        return { riga: testoDi(worktree, 'worktree.toMerge', lingua, { ramo: voce.ramo, percorso: voce.percorso }), attenzione: false }
    }
    if (voce.tipo === 'riga-in-attesa') return { riga: testoDelCampoR4(voce, 'message', lingua, { remoto }) ?? voce.message, attenzione: false }
    if (voce.tipo === 'controllo-spento') {
        const motivo = di(voce.codice === 'compilatore-assente' ? 'writeCheck.reasonCompiler'
            : voce.codice === 'libreria-assente' ? 'writeCheck.reasonLibrary' : 'writeCheck.reasonInternal')
        const riga = voce.percorso ? di('writeCheck.rowFile', { file: voce.percorso }) : di('writeCheck.row')
        return conDettagli(riga, di('writeCheck.details', { motivo }), voce.perche)
    }
    if (voce.tipo === 'file-computer-use') {
        const riga = voce.chiusi ? 'rowLocked' : (voce.rimessi && voce.copie) || voce.allAvvio ? 'row' : voce.rimessi ? 'rowPutBack' : 'rowNotPutBack'
        const frasi: string[] = []
        if (voce.rimessi) frasi.push(di('computerUseFiles.detailsPutBack'))
        if (voce.rimessi && voce.copie) frasi.push(di('computerUseFiles.detailsKept'))
        if (voce.allAvvio) frasi.push(di(voce.allAvvio === 'spostati' ? 'computerUseFiles.detailsMovedAtStart' : 'computerUseFiles.detailsAtStart'))
        if (voce.nonRimessi) frasi.push(di('computerUseFiles.detailsNotPutBack'))
        if (voce.chiusi) frasi.push(di('computerUseFiles.detailsLocked'))
        if (voce.copieTenute !== null) frasi.push(di('computerUseFiles.detailsOldCopies', { max: String(voce.copieTenute) }))
        return conDettagli(di(`computerUseFiles.${riga}`), frasi.join(' '), voce.testo)
    }
    const [riga, spiegazione] = frasiDelJournal(voce, di, conta, lingua)
    return {
        titolo: di(voce.fallita ? 'context.recovery.titleNotRecovered' : 'context.recovery.titleRecovered'), riga, spiegazione, attenzione: voce.fallita,
        ...(voce.backup ? { tecnico: { apri: di('context.recovery.whereIsCopy'), testo: voce.backup } } : {}),
    }
}

/** La frase e il suo perché, nell'ordine del PC: non riuscita, scritta altrove, rimessa in ordine, buco, righe scartate. */
function frasiDelJournal(voce: Voce<'journal-riparato'>, di: (chiave: string, valori?: Record<string, string>) => string,
    conta: (uno: string, molti: string, n: number) => string, lingua: string): [string, string] {
    if (voce.fallita) {
        return [di('context.recovery.repairFailed'),
            voce.errore ? di('context.recovery.systemAnswered', { e: voce.errore }) : di('context.recovery.noLineDiscarded')]
    }
    if (voce.scrittaAltrove) return [di('context.recovery.writtenElsewhere'), di('context.recovery.writtenElsewhereWhy')]
    if (voce.rimesseInOrdine !== null) {
        return [conta('context.recovery.reorderedOne', 'context.recovery.reorderedMany', voce.rimesseInOrdine), di('context.recovery.reorderedWhy')]
    }
    if (voce.buco) {
        return [voce.buco.finoAlGiro === null ? di('context.recovery.upToLastPoint') : di('context.recovery.upToTurn', { g: String(voce.buco.finoAlGiro) }),
            conta('context.recovery.missingPartOne', 'context.recovery.missingPartsMany', voce.buco.partiLasciate)]
    }
    return [voce.righeScartate === null ? di('context.recovery.afterInterruption')
        : conta('context.recovery.discardedOne', 'context.recovery.discardedMany', voce.righeScartate),
    voce.byteScartati === null ? di('context.recovery.restIntact')
        : di('context.recovery.discardedAtEnd', { b: voce.byteScartati.toLocaleString(/^it(?:-|$)/iu.test(lingua) ? 'it-IT' : 'en-US') })]
}
