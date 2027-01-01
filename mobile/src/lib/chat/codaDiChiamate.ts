import { comeChiamata, recuperaBlocchiToolCode, talosIsPlainToolDetailsLine, talosRecuperaChiamateNude } from '@/lib/chat/localToolCalls'

/*
 * Da quali posizioni, fino alla fine, un testo PUÒ essere fatto di sole chiamate. Rileggere tutto il resto per ogni graffa è quadratico:
 * 1,7 s a 77 mila caratteri. Qui si legge una volta sola, dalla fine all'inizio: ogni posizione usa ciò che si sa già di quelle dopo.
 *
 * ⛔ È un setaccio, non la decisione. Un «no» è certo; un «sì» va confermato da `talosRecuperaChiamateNude`, che resta la sola a dire
 * che cos'è una chiamata. Nei casi strani (tre apici attaccati a un oggetto, un inizio in mezzo a un blocco TOOL_CODE) dice «sì».
 */

const NO = 0
/** Nessuna parola, ma nemmeno una chiamata. */
const VUOTO = 1
const FORSE = 2

const APICI = '```'
/** Un riquadro senza contenuto se ne va con la chiamata, e con lui la parola che gli sta accanto («json»). */
const RIQUADRO_VUOTO = /```[^\n`{]*\n\s*(?=```)/y
/** Tolto l'oggetto che segue, gli apici potrebbero aprire un riquadro che adesso non si vede. */
const APICI_E_OGGETTO = /`\{|```[^\n`{]*(?:\n\s*)?\{/y
const PRIMA_CHIAVE = /\{\s*["}]/y
/** Un pezzo di JSON che non attraversa un oggetto: una stringa intera, una graffa, o ciò che sta in mezzo. */
const PEZZO = /"[^"\\]*(?:\\[^][^"\\]*)*"|[{}]|[^"{}]+/y

const combacia = (regola: RegExp, testo: string, da: number): RegExpExecArray | null => {
    regola.lastIndex = da
    return regola.exec(testo)
}
const eJson = (testo: string): boolean => {
    try { JSON.parse(testo); return true }
    catch { return false }
}

/** Il testo con gli strumenti scritti a righe cancellati da spazi, così le posizioni restano quelle; `dubbi`, i tratti da confermare. */
function cancellaLeRighe(testo: string, offerti: ReadonlySet<string>): { testo: string, ultima: number, dubbi: Array<[number, number]> } {
    const blocchi: Array<[number, number]> = []
    recuperaBlocchiToolCode(testo, offerti, blocchi)
    const righe = testo.split('\n')
    const inizi: number[] = []
    let posto = 0
    for (const riga of righe) { inizi.push(posto); posto += riga.length + 1 }

    let ultima = -1
    const cancella = (i: number): void => {
        righe[i] = ' '.repeat(righe[i]!.length)
        ultima = Math.max(ultima, inizi[i]!)
    }
    for (const [da, a] of blocchi) for (let i = da; i < a; i += 1) cancella(i)
    // Tolto un blocco in fondo, la riga che resta ultima perde gli spazi: può diventare leggibile.
    const resto = righe.join('\n').trimEnd()
    // Chi comincia dentro un blocco ne vede righe che qui sono cancellate.
    const dubbi = blocchi.map(([da, a]): [number, number] => [inizi[da + 1]!, inizi[a] ?? testo.length])
    resto.split('\n').forEach((riga, i) => {
        const pulita = riga.trimStart()
        if (!talosIsPlainToolDetailsLine(pulita) || talosRecuperaChiamateNude(pulita, offerti, true).text !== '') return
        if (talosIsPlainToolDetailsLine(riga)) cancella(i)
        // Uno spazio insolito davanti la rende prosa, ma sparisce per chi comincia dai blocchi che la precedono.
        else dubbi.push([resto.slice(0, inizi[i]).trimEnd().length, inizi[i]!])
    })
    return { testo: righe.join('\n'), ultima, dubbi }
}

export function talosDoveSoloChiamate(originale: string, offerti: ReadonlySet<string>): (inizio: number) => boolean {
    const { testo, ultima, dubbi } = cancellaLeRighe(originale, offerti)
    const n = testo.length
    const parola = new Uint8Array(n)
    for (const trovata of testo.matchAll(/[\p{L}\p{N}]+/gu)) parola.fill(1, trovata.index, trovata.index + trovata[0].length)
    // Da una graffa che non si chiude in poi il testo resta com'è: contano solo i riquadri già vuoti.
    const ferme = parola.slice()
    for (const trovato of testo.matchAll(/```[^\n`]*(?=\n\s*```)/g)) ferme.fill(0, trovato.index, trovato.index + trovato[0].length)
    const ultimaFerma = ferme.lastIndexOf(1)

    const stato = new Uint8Array(n + 1)
    stato[n] = VUOTO
    /** Per ogni posizione fuori da una stringa, la prima graffa che chiude senza che qui dopo se ne sia aperta una; -1 se manca. */
    const chiude = new Int32Array(n + 1).fill(-1)
    let inStringa = -1
    let dopoBarra = -1
    const valido = new Uint8Array(n)
    let prossimaParola = n
    let prossimiApici = n

    /** L'oggetto con quelli annidati ridotti a `{}`: ogni carattere si legge una volta. `null` se uno di quelli è già rotto. */
    const guscio = (da: number): string | null => {
        if (!combacia(PRIMA_CHIAVE, testo, da)) return null
        let preso = '{'
        for (let i = da + 1; ;) {
            const pezzo = combacia(PEZZO, testo, i)![0]
            if (pezzo === '{') {
                if (!valido[i]) return null
                preso += '{}'
                i = chiude[i + 1]! + 1
                continue
            }
            preso += pezzo
            if (pezzo === '}') return preso
            i += pezzo.length
        }
    }
    const oggetto = (da: number, fine: number): number => {
        const preso = guscio(da)
        const chiamata = preso !== null && comeChiamata(preso, offerti, true) !== null
        valido[da] = chiamata || (preso !== null && eJson(preso)) ? 1 : 0
        const dopo = stato[fine + 1]!
        if (chiamata) return dopo === NO ? NO : FORSE
        if (prossimiApici < fine) return FORSE
        return prossimaParola < fine ? NO : dopo
    }

    for (let i = n - 1; i >= 0; i -= 1) {
        const c = testo[i]
        const fine = chiude[i + 1]!
        const primaInStringa = inStringa
        inStringa = c === '"' ? fine : c === '\\' ? dopoBarra : inStringa
        dopoBarra = primaInStringa
        chiude[i] = c === '}' ? i : c === '"' ? primaInStringa : c !== '{' ? fine : fine < 0 ? -1 : chiude[fine + 1]!

        if (parola[i]) prossimaParola = i
        else if (c === '{') stato[i] = fine >= 0 ? oggetto(i, fine) : i > ultimaFerma ? VUOTO : NO
        else if (c === '`') {
            if (testo.startsWith(APICI, i)) prossimiApici = i
            const vuoto = combacia(RIQUADRO_VUOTO, testo, i)
            stato[i] = combacia(APICI_E_OGGETTO, testo, i) ? FORSE : Math.max(stato[i + 1]!, vuoto ? stato[i + vuoto[0].length]! : NO)
        } else stato[i] = stato[i + 1]!
    }
    for (const [da, a] of dubbi)stato.fill(FORSE, da, a)

    return (inizio) => stato[inizio] === FORSE || (stato[inizio] === VUOTO && inizio <= ultima)
        // `^` vale anche dopo un ritorno a capo diverso da `\n`: lì la riga di uno strumento non era stata vista.
        || (originale[inizio] !== '{' && inizio > 0 && originale[inizio - 1] !== '\n')
}
