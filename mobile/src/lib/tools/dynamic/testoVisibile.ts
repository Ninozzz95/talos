/**
 * Titolo e descrizione di uno strumento finiscono nella carta di permesso: un a capo, un segno che inverte il verso della
 * scrittura o un carattere invisibile potrebbero fingere un altro testo o un altro pulsante.
 *
 * ⛔ Si vieta ciò che NON si vede, mai una scrittura vera: i giuntori restano fra lettere delle scritture che li usano
 * (persiano, lingue indiane) e dentro le emoji composte; i selettori restano dietro il segno che cambiano.
 */
export type CampoDiTesto = 'titolo' | 'descrizione'

const SCRITTURE_COI_GIUNTORI = [
    'Arab', 'Syrc', 'Mong', 'Nkoo', 'Deva', 'Beng', 'Guru', 'Gujr', 'Orya', 'Taml', 'Telu', 'Knda', 'Mlym', 'Sinh', 'Khmr', 'Mymr', 'Tibt',
].map((nome) => `\\p{scx=${nome}}`).join('')

const LEGITTIMI = [
    `(?<=(?!\\p{Default_Ignorable_Code_Point})(?=[\\p{L}\\p{M}])[${SCRITTURE_COI_GIUNTORI}])[\\u200C\\u200D]`,
    '(?<=[\\p{Extended_Pictographic}\\p{Emoji_Modifier}\\uFE0F])\\u200D(?=\\p{Extended_Pictographic})',
    '(?<=\\p{Emoji})[\\uFE0E\\uFE0F]',
    '(?<=\\p{Script=Han})[\\u{E0100}-\\u{E01EF}]',
    '(?<=\\p{Script=Mongolian})[\\u180B-\\u180F]',
    // Le bandiere di Scozia, Galles e Inghilterra: bandiera nera, etichette, chiusura.
    '\\u{1F3F4}[\\u{E0030}-\\u{E0039}\\u{E0061}-\\u{E007A}]{1,6}\\u{E007F}',
]
const VIETATI = '[\\p{Cc}\\p{Cs}\\p{Default_Ignorable_Code_Point}\\p{Bidi_Control}\\u2028\\u2029\\u2800\\uFFF9-\\uFFFB]'
const A_CAPO = '\\r?\\n'

const REGOLE: Record<CampoDiTesto, RegExp> = {
    titolo: new RegExp(`${LEGITTIMI.join('|')}|(${VIETATI})`, 'gu'),
    descrizione: new RegExp(`${LEGITTIMI.join('|')}|${A_CAPO}|(${VIETATI})`, 'gu'),
}

/** Il primo segno vietato, come `U+202E`, oppure `null` se il testo è tutto visibile. */
export function segnoVietato(testo: string, campo: CampoDiTesto): string | null {
    for (const trovato of testo.matchAll(REGOLE[campo])) {
        if (trovato[1]) return `U+${trovato[1].codePointAt(0)!.toString(16).toUpperCase().padStart(4, '0')}`
    }
    return null
}

/** Il testo già salvato, senza i segni vietati. Un testo pulito torna identico; se non resta niente vale `riserva`. */
export function testoRipulito(testo: string, campo: CampoDiTesto, riserva: string): string {
    if (!segnoVietato(testo, campo)) return testo
    const pulito = testo.replace(REGOLE[campo], (segno: string, vietato?: string) => (
        vietato ? (/[\t-\r\u0085\u2028\u2029]/u.test(vietato) ? ' ' : '') : segno
    ))
    return pulito.replace(/ {2,}/gu, ' ').trim() || riserva
}
