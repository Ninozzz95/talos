/**
 * What a permission card asks, for the types the PC says with a short phrase and a datum (`harness-ui/src/kernel/frasi-della-carta.mjs`:
 * «It wants to create a note» + «Shopping list»). The phone said the generic «wants to change something» for all of them.
 *
 * The order: the key of the PC when the phone knows it, in the language of the phone; then the phrase of the type, for a PC that sends no
 * key or a newer one; then the phrase made from the data of the event, for the cards the PC draws by itself (`fraseDaiDatiR4.ts`); then
 * the words of the PC as they are; then nothing, and the caller says the generic phrase.
 *
 * The words are the ones of the PC (`testi/server-permessi-r4.json`, extracted, never written by hand). The datum comes from the model:
 * it is shown as plain text on one line, with nothing hidden in it, with the secrets masked and with a visible cut.
 */
import { testoDelServerR4 } from './testiServerR4'
import { nomeDiRipiegoAttrezzoR4, nomeUmanoAttrezzoR4 } from './agentiR4'
import { fraseDaiDatiR4 } from './fraseDaiDatiR4'
import { comandoPerLoSchermoR4 } from './maschereArgomentiR4'

const PREFISSO = 'server.perm.'
/** The types with a phrase. A list of its own: the dictionary also holds variants and pieces (`policy_on`, `mode_ask`) that are not types. */
const TIPI_CON_FRASE: ReadonlySet<unknown> = new Set([
    'generate_image',
    'library_rename', 'library_delete', 'library_export', 'library_context_policy_update',
    'notes_create', 'notes_update', 'notes_delete',
    'tasks_create', 'tasks_update', 'tasks_delete', 'tasks_complete',
    'memory_write', 'memory_update', 'memory_delete',
    'research_rename', 'research_pause', 'research_resume', 'research_cancel', 'research_delete', 'research_deposit',
    'tool_create', 'computer_use_places_remove',
    'cerca', 'steer_child', 'continue_child',
])

/** The PC cuts a title at 80 characters and a text at 120; a rename carries two titles and an arrow, and must fit whole. */
const LIMITE_DATO = 200
const LIMITE_FRASE = 240
/** No more than this is read from a text of the server: what follows would be cut anyway. */
const LETTURA_MASSIMA = 4000

/** One line of plain text, without control, bidi, zero-width and blank characters, with the secrets masked; the cut is visible. */
function suUnaRiga(grezzo: unknown, limite: number): string {
    if (typeof grezzo !== 'string' && !(typeof grezzo === 'number' && Number.isFinite(grezzo))) return ''
    const intero = String(grezzo)
    const letto = intero.slice(0, LETTURA_MASSIMA)
        .replace(/[\s\u0085]+/gu, ' ')
        .replace(/[\p{Cc}\p{Cf}\p{Default_Ignorable_Code_Point}\u2800\u3164]/gu, '')
        .replace(/ {2,}/gu, ' ')
        .trim()
    if (!letto) return ''
    const lettere = [...comandoPerLoSchermoR4(letto, { dubbio: false })]
    if (lettere.length <= limite && intero.length <= LETTURA_MASSIMA) return lettere.join('')
    return `${lettere.slice(0, limite - 1).join('').trimEnd()}…`
}

/** A Markdown code span that holds any text: the fence is longer than every run of backticks in it (`spanDiCodice` of the PC). */
function spanDiCodice(testo: string): string {
    const recinto = '`'.repeat(Math.max(0, ...(testo.match(/`+/gu) ?? []).map((fila) => fila.length)) + 1)
    const spazio = testo.startsWith('`') || testo.endsWith('`') ? ' ' : ''
    return `${recinto}${spazio}${testo}${spazio}${recinto}`
}

/** The parameters of the phrase: every text on one line; the tool of a call written as text has its readable name. */
function valori(azione: Record<string, unknown>, lingua: string): Record<string, unknown> {
    const p = azione.fraseParams
    const puliti: Record<string, unknown> = {}
    if (p && typeof p === 'object' && !Array.isArray(p)) {
        for (const [nome, valore] of Object.entries(p)) puliti[nome] = typeof valore === 'string' ? suUnaRiga(valore, LIMITE_DATO) : valore
    }
    if (azione.tipo === 'chiamata-dal-testo' && puliti.nome) puliti.nome = nomeUmanoAttrezzoR4(puliti.nome, lingua) || nomeDiRipiegoAttrezzoR4(puliti.nome)
    return puliti
}

function sola(azione: Record<string, unknown>, lingua: string, remoto: boolean, inCodice: boolean): string {
    if (typeof azione.fraseChiave === 'string') {
        const detta = testoDelServerR4(azione.fraseChiave, valori(azione, lingua), '', lingua, { remoto })
        // a hole nobody filled is not a phrase
        if (detta && !/\{[a-zA-Z0-9_]+\}/u.test(detta)) return detta
    }
    if (TIPI_CON_FRASE.has(azione.tipo)) return testoDelServerR4(`${PREFISSO}${String(azione.tipo)}`, null, '', lingua, { remoto })
    const daiDati = fraseDaiDatiR4(azione, lingua, (valore) => {
        const riga = suUnaRiga(valore, LIMITE_DATO)
        return riga && inCodice ? spanDiCodice(riga) : riga
    })
    if (daiDati) return testoDelServerR4(`server.asks.${daiDati.nome}`, daiDati.valori, '', lingua, { remoto })
    return typeof azione.frase === 'string' ? suUnaRiga(azione.frase, LIMITE_FRASE) : ''
}

/**
 * The phrase of the card with its datum («Vuole creare una nota: Lista della spesa»), or `''` when neither the phone nor the PC has one.
 * `inCodice`: for the exported Markdown, where the datum stays inside a code span.
 */
export function fraseDellaCartaR4(azione: Record<string, unknown>, lingua: string, { remoto = false, inCodice = false }: { remoto?: boolean; inCodice?: boolean } = {}): string {
    const frase = sola(azione, lingua, remoto, inCodice)
    const dato = frase ? suUnaRiga(azione.datoDellaCarta, LIMITE_DATO) : ''
    return dato ? `${frase}: ${inCodice ? spanDiCodice(dato) : dato}` : frase
}
