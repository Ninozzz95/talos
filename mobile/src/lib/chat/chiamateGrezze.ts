/*
 * Le chiamate agli strumenti scritte come TESTO, per i formati senza una coppia apre/chiude fissa.
 *
 * Il motore nativo legge le chiamate solo a risposta finita; nello stream i segni speciali arrivano come testo. Qui si
 * riconosce DOVE FINISCE una chiamata, e solo quello: ciò che non ha la forma di una chiamata resta testo della risposta.
 * Nessuna di queste viene eseguita. Grammatiche prese da llama.cpp (2026-12-02): `common/parsers/qwen3-coder.cpp:153-169`,
 * `chat-diff-analyzer.cpp:91-97`, `models/templates/`: Llama-3.1-8B-Instruct:76, Mistral-Nemo:57, Mistral-Small-3.2:89-94.
 */

/** Quanto è lunga la chiamata in testa; `ATTESA`: può ancora esserlo; `TESTO`: non è una chiamata. */
export const ATTESA = -1
export const TESTO = 0

export const FUNZIONE = '<function='
export const LLAMA = '<|python_tag|>'
export const MISTRAL = '[TOOL_CALLS]'

/** La fine della parentesi che si apre in `da` (stringhe comprese), o `ATTESA` se non si chiude. */
function fineBilanciata(testo: string, da: number, virgolette = '"'): number {
    let aperte = 0
    let stringa = false
    for (let i = da; i < testo.length; i += 1) {
        const c = testo[i]!
        if (c === virgolette[0] && testo.startsWith(virgolette, i)) {
            stringa = !stringa
            i += virgolette.length - 1
        } else if (stringa) {
            if (c === '\\' && virgolette === '"') i += 1
        } else if (c === '{' || c === '[' || c === '(') aperte += 1
        else if ((c === '}' || c === ']' || c === ')') && (aperte -= 1) === 0) return i + 1
    }
    return ATTESA
}

function dopoGliSpazi(testo: string, da: number): number {
    let i = da
    while (i < testo.length && /\s/.test(testo[i]!)) i += 1
    return i
}

/** Il testo da `da` in poi è finito prima di poter dire se comincia con `segno`. */
const aMeta = (testo: string, da: number, segno: string): boolean => segno.startsWith(testo.slice(da))

function fineFunzione(testo: string, chiudendo: boolean): number {
    const nome = /^<function=[\w.:/-]{1,128}(>?)/.exec(testo)
    if (!nome) return testo.length === FUNZIONE.length ? ATTESA : TESTO
    if (!nome[1]) return nome[0].length === testo.length ? ATTESA : TESTO
    let fine = TESTO
    let i = dopoGliSpazi(testo, nome[0].length)
    if (testo[i] === '{') {
        fine = fineBilanciata(testo, i)
        if (fine === ATTESA) return ATTESA
        i = dopoGliSpazi(testo, fine)
    }
    while (testo.startsWith('<parameter=', i)) {
        const chiuso = testo.indexOf('</parameter>', i)
        if (chiuso < 0) return ATTESA
        fine = chiuso + '</parameter>'.length
        i = dopoGliSpazi(testo, fine)
    }
    if (testo.startsWith('</function>', i)) {
        fine = i + '</function>'.length
        // Qwen Coder a volte salta `<tool_call>` e scrive solo la sua chiusura.
        i = dopoGliSpazi(testo, fine)
        if (testo.startsWith('</tool_call>', i)) return i + '</tool_call>'.length
        return !chiudendo && aMeta(testo, i, '</tool_call>') ? ATTESA : fine
    }
    if (['</function>', '<parameter=', '{'].some((segno) => aMeta(testo, i, segno))) return chiudendo && fine ? fine : ATTESA
    return fine
}

function fineLlama(testo: string, chiudendo: boolean): number {
    let fine = TESTO
    let i = dopoGliSpazi(testo, LLAMA.length)
    for (;;) {
        if (i === testo.length) return chiudendo && fine ? i : ATTESA
        const nome = /^[\w.]{0,128}/.exec(testo.slice(i, i + 128))![0]
        const apre = i + nome.length
        if (nome && apre === testo.length) return ATTESA
        if (testo[apre] !== (nome ? '(' : '{')) return fine
        const chiusa = fineBilanciata(testo, apre)
        if (chiusa === ATTESA) return ATTESA
        fine = chiusa
        // Più chiamate di fila sono separate da un punto e virgola.
        i = dopoGliSpazi(testo, fine)
        if (i === testo.length && !chiudendo) return ATTESA
        if (testo[i] !== ';') return fine
        i = dopoGliSpazi(testo, i + 1)
    }
}

function fineMistral(testo: string): number {
    const elenco = dopoGliSpazi(testo, MISTRAL.length)
    if (elenco === testo.length) return ATTESA
    if (testo[elenco] === '[') {
        const primo = dopoGliSpazi(testo, elenco + 1)
        if (primo < testo.length && testo[primo] !== '{' && testo[primo] !== ']') return TESTO
        return fineBilanciata(testo, elenco)
    }
    const nome = /^[\w.-]{1,128}/.exec(testo.slice(MISTRAL.length, MISTRAL.length + 128))
    if (!nome) return TESTO
    let i = MISTRAL.length + nome[0].length
    for (const segno of ['[CALL_ID]', '[ARGS]']) {
        if (aMeta(testo, i, segno)) return ATTESA
        if (!testo.startsWith(segno, i)) continue
        i += segno.length
        if (segno === '[CALL_ID]') while (/\w/.test(testo[i] ?? '')) i += 1
    }
    i = dopoGliSpazi(testo, i)
    if (i === testo.length) return ATTESA
    return testo[i] === '{' ? fineBilanciata(testo, i) : TESTO
}

/** `testo` comincia con uno dei tre segni qui sopra: quanto è lunga la chiamata. */
export function fineDellaChiamata(testo: string, chiudendo: boolean): number {
    if (testo.startsWith(FUNZIONE)) return fineFunzione(testo, chiudendo)
    return testo.startsWith(LLAMA) ? fineLlama(testo, chiudendo) : fineMistral(testo)
}

/**
 * La risposta è finita dentro un blocco mai chiuso: da dove ricomincia il testo vero. `null` se il blocco non era una
 * chiamata (allora è testo anche il segno), la lunghezza intera se è una chiamata troncata.
 */
export function fineDelBloccoAperto(corpo: string, gemma: boolean): number | null {
    const i = dopoGliSpazi(corpo, 0)
    if (i === corpo.length) return i
    if (corpo.startsWith(FUNZIONE, i)) {
        const fine = fineFunzione(corpo.slice(i), true)
        return fine === ATTESA ? corpo.length : fine === TESTO ? null : i + fine
    }
    const apre = gemma ? corpo.indexOf('{') : i
    if ((gemma && apre >= 0) || corpo[i] === '{' || corpo[i] === '[') {
        const fine = fineBilanciata(corpo, apre, gemma ? '<|"|>' : '"')
        // JSON rotto: dentro una chiamata non c'è mai una riga vuota, quindi dopo la prima è risposta.
        const vuota = /\n[ \t]*\n/.exec(corpo.slice(i))
        return fine !== ATTESA ? fine : vuota ? i + vuota.index : corpo.length
    }
    // GLM: `nome`, poi coppie `<arg_key>…</arg_key><arg_value>…</arg_value>`.
    const valore = corpo.lastIndexOf('</arg_value>')
    if (valore >= 0) return valore + '</arg_value>'.length
    return corpo[i] === '<' || gemma || /^\s*[\w.-]+\s*(?:$|<)/.test(corpo) ? corpo.length : null
}

/**
 * Dice, un carattere alla volta, se siamo dentro del codice Markdown: un blocco recintato o fra apici rovesci.
 *
 * Chi SPIEGA una chiamata la scrive lì, e deve potersi leggere. Un apice rovescio mai chiuso vale fino a fine riga.
 */
export function creaLettoreDelCodice(): (carattere: string) => boolean {
    let recinto = 0
    let segnoDelRecinto = ''
    let rigaDelRecinto = false
    let apice = 0
    let corsa = 0
    let segno = ''
    let riga = ''
    return (c) => {
        if (corsa > 0 && c !== segno) {
            if (recinto) {
                const chiude = rigaDelRecinto ? segno === '`' : corsa >= recinto && /^[ \t>]*$/.test(riga) && /\s/.test(c)
                if (segno === segnoDelRecinto && chiude) recinto = 0
            } else if (corsa > 2 && !apice && /^[ \t>]*(?:(?:[-*+]|\d{1,3}[.)])[ \t]+)?$/.test(riga)) {
                recinto = corsa
                segnoDelRecinto = segno
                rigaDelRecinto = true
            } else if (segno === '`') apice = !apice ? corsa : apice === corsa ? 0 : apice
            riga += segno
            corsa = 0
        }
        if (c === '`' || c === '~') {
            segno = c
            corsa += 1
        } else if (c === '\n') {
            riga = ''
            apice = 0
            rigaDelRecinto = false
        } else if (riga.length < 40) riga += c
        return recinto > 0 || apice > 0
    }
}
