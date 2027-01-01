import { talosCurrentLocale, talosT, talosTTesto } from '@/i18n'

const LUNGO = 120

/**
 * Un nome come si vede: una riga sola, senza controlli né segni che girano il verso della scrittura.
 *
 * ⛔ I nomi li scrivono anche i modelli e chi sta dall'altra parte: con un a capo o un segno di direzione la carta di
 * un'eliminazione direbbe un'altra cosa. Lo ZWJ resta solo dentro le emoji composte.
 */
export const nomePulito = (testo: string): string => testo
    .replace(/[\p{Cc}\p{Zl}\p{Zp}]/gu, ' ')
    .replace(/(?<![\p{Extended_Pictographic}\u{FE0F}\u{1F3FB}-\u{1F3FF}])\u200D|(?!\u200D)\p{Cf}/gu, '')
    .replace(/\s+/gu, ' ')
    .trim()

/** Lo stesso nome dentro una frase della carta: le virgolette della carta le mette solo la carta, e uno lungo si taglia. */
export function sullaScheda(testo: string, lungo = LUNGO): string {
    const lettere = [...nomePulito(testo).replace(/[«»“”]/gu, '"')]
    return (lettere.length > lungo ? `${lettere.slice(0, lungo - 1).join('')}…` : lettere.join('')) || '-'
}

export const mega = (bytes: number) => bytes >= 1e9 ? `${(bytes / 1e9).toFixed(1)} GB` : `${Math.round(bytes / 1e6)} MB`

/** I valori delle preferenze che hanno un nome nella lingua della persona. Gli altri (temi, voci, numeri) sono già nomi. */
const VALORI_COL_NOME = ['system', 'on', 'off', 'light', 'dark', 'download', 'notify']
export const valoreSullaScheda = (valore: string | null): string =>
    valore !== null && VALORI_COL_NOME.includes(valore) ? talosT(`azioniTalos.valori.${valore}`) : valore ?? '-'

/** Ogni frase di una carta passa da qui, così nessun valore ci entra senza pulizia. La carta è testo: un apostrofo resta un apostrofo. */
export const fraseDellaScheda = (chiave: string, valori: Record<string, string> = {}): string =>
    talosTTesto(`azioniTalos.${chiave}`, Object.fromEntries(Object.entries(valori).map(([nome, valore]) => [nome, sullaScheda(valore)])))

export function quandoSullaScheda(data: string | null): string {
    const quando = new Date(data ?? '')
    return Number.isNaN(quando.getTime()) ? '-' : new Intl.DateTimeFormat(talosCurrentLocale(), { dateStyle: 'medium', timeStyle: 'short' }).format(quando)
}
