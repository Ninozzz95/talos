/**
 * Why a turn ended with an error, in the app's language, when the server sent no `messageChiave` (that one wins, in `eventiR4.ts`).
 * The order: what the phone already says (`messaggioErroreModelloR4`: the kernel's own sentences and the known codes), then the code,
 * then the `classe` of the fault, then the PC's text rules. The rules and the words come from the PC (`testi/errori-giro-r4.json`,
 * made by `testi-server-r4.mjs --area errori-giro`), all of them and in the PC's order: a fault the PC puts in a
 * family whose words are not here keeps the original text, it never takes the words of a later family.
 * Only the Codice screen imports this file (through `useConversazioneR4.ts`), so the boot chunk does not carry it.
 */
import { oscuraFormeDiSegreto } from '../../../../../harness-ui/src/forme-di-segreto.mjs'
import { messaggioErroreModelloR4 } from './modelloR4'
import giro from './testi/errori-giro-r4.json'

interface RegolaDelGiro {
    voce: string
    codici: string[]
    testi: { sorgente: string; flag: string }[]
    prefissi?: string[]
    insieme?: boolean
}

export interface FraseDelGiroR4 {
    frase: string
    /** The text as the server sent it, secrets covered: shown small under the sentence. Null when the sentence replaces nothing. */
    dettaglio: string | null
}

const TETTO_DETTAGLIO = 600

/** The family of each class of fault (`erroreFornitorePubblico`, `runtime-owner-adapter.mjs`). A class not listed says nothing by itself. */
const FAMIGLIA_DELLA_CLASSE = new Map([
    ['traffico', 'turno.quota'],
    ['credito', 'turno.creditoInsufficiente'],
    ['limite-credito', 'turno.creditoInsufficiente'],
    ['limite-chiave', 'turno.limiteSpesaChiave'],
    ['credenziale', 'turno.credenzialeRifiutata'],
    ['rete', 'turno.rete'],
    ['timeout-fornitore', 'turno.rete'],
    ['guasto-fornitore', 'turno.rete'],
    ['flusso-interrotto', 'turno.rispostaInterrotta'],
    ['contesto', 'turno.contestoPieno'],
    ['modello-non-disponibile', 'turno.modelloNonDisponibile'],
    ['tutti-esclusi', 'turno.tuttiEsclusi'],
    ['risposta-vuota', 'turno.rispostaVuota'],
])

const REGOLE = (giro.regole as RegolaDelGiro[]).map((r) => ({ ...r, testi: r.testi.map((t) => new RegExp(t.sorgente, t.flag)) }))

function famigliaDelGiro(codice: string, classe: string | null, testo: string): string | null {
    const conCodice = codice ? `${codice} ${testo}` : testo
    const nelTesto = (r: typeof REGOLE[number]) => r.testi.some((re) => re.test(conCodice))
    const delCodice = codice && REGOLE.find((r) => (r.insieme
        ? r.codici.includes(codice) && nelTesto(r)
        : r.codici.includes(codice) || r.prefissi?.some((p) => codice.startsWith(p)) || r.testi.some((re) => re.test(codice))))
    if (delCodice) return delCodice.voce
    return FAMIGLIA_DELLA_CLASSE.get(classe ?? '') ?? REGOLE.find((r) => !r.insieme && nelTesto(r))?.voce ?? null
}

/** «cosa» and «perché» of a family; the two families that can name something (the provider, the reason) say it only when it is there. */
function paroleDellaFamiglia(voce: string, testo: string, voci: Record<string, string>): string | null {
    let cosa = voci[`${voce}.cosa`]
    let perche = voci[`${voce}.perche`]
    if (!cosa || !perche) return null
    if (voce === 'turno.chiaveMancante') {
        const nome = /The key for\s+(.+?)\s+is missing/iu.exec(testo)?.[1]
        cosa = nome ? cosa.replace('{nome}', () => nome) : voci[`${voce}.cosaSenzaNome`]
    } else if (voce === 'turno.rispostaVuotaDopoTentativi') {
        const motivo = /provider reason: ([^)]+)\)/u.exec(testo)?.[1]?.trim()
        const quale = !motivo ? 'percheSenzaMotivo' : motivo.includes('MALFORMED_FUNCTION_CALL') ? 'percheMalformata' : 'perche'
        perche = voci[`${voce}.${quale}`].replace('{motivo}', () => motivo ?? '')
    }
    return `${cosa} ${perche}`
}

export function fraseDelGiroR4(errore: { codice: string; classe?: string | null; testo: string }, lingua: string): FraseDelGiroR4 {
    const { codice, classe = null } = errore
    const testo = errore.testo.trim()
    const inglese = !lingua.toLowerCase().startsWith('it')
    // both languages: an English sentence the phone knows is the same as the original, and must still count as known
    const [detto, altra] = (inglese ? ['en', 'it'] : ['it', 'en']).map((l) => messaggioErroreModelloR4({ code: codice, message: testo }, l).trim())
    if (detto !== testo || altra !== testo) return { frase: detto, dettaglio: null }
    const voce = famigliaDelGiro(codice, classe, testo)
    const frase = voce && paroleDellaFamiglia(voce, testo, inglese ? giro.en : giro.it)
    if (!frase) return { frase: testo, dettaglio: null }
    const originale = oscuraFormeDiSegreto(testo) as string
    return { frase, dettaglio: originale ? originale.length > TETTO_DETTAGLIO ? `${originale.slice(0, TETTO_DETTAGLIO)}…` : originale : null }
}
