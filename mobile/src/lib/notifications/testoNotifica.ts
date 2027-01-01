import { talosIsEphemeralSessionId } from '@/lib/chat/ephemeralSession'
import { TALOS_NOMI_DI_PRIMA, talosNomeAttuale } from '@/lib/tools/nomiDelPc'
import { TALOS_TOOL_LABEL_KEYS, talosDynamicToolFallbackLabel } from '@/lib/tools/toolLabels'

/**
 * ⛔⛔ Riga 343 (owner 31/12/2026): la notifica diceva «tool_details». Le parole di una notifica nascono QUI, mai dal nome
 * con cui il modello chiama lo strumento: fuori dall'app non c'è niente attorno che lo spieghi.
 */
export type TalosTraduttoreNotifica = (chiave: string, parametri?: Record<string, string | number>) => string

/**
 * Lo strumento, detto a una persona. Uno sconosciuto, uno di un connettore o uno creato dalla persona o dal modello ha una
 * frase generica: nella chat il nome tecnico aiuta a riconoscerlo (`talosEtichettaUmana`), in una notifica no.
 */
export function talosStrumentoPerNotifica(nome: string, t: TalosTraduttoreNotifica): string {
    const attuale = talosNomeAttuale(nome)
    const chiave = Object.hasOwn(TALOS_TOOL_LABEL_KEYS, attuale) ? TALOS_TOOL_LABEL_KEYS[attuale] : undefined
    const tradotta = chiave ? t(chiave) : ''
    if (tradotta && tradotta !== chiave) return tradotta
    return t(talosDynamicToolFallbackLabel(attuale) === null ? 'workNotification.tool' : 'workNotification.customTool')
}

/** Un giro di strumenti in una frase sola. Le azioni uguali si contano: «e altre 2 azioni» deve essere un numero vero. */
export function talosFraseDelGiro(nomi: readonly string[], t: TalosTraduttoreNotifica): string {
    if (nomi.length === 0) return t('workNotification.answering')
    const label = talosStrumentoPerNotifica(nomi[0]!, t)
    const n = nomi.length - 1
    if (n === 0) return label
    return t(n === 1 ? 'workNotification.andOthersOne' : 'workNotification.andOthersMany', { label, n })
}

/** Il titolo di una chat: mai quello di una temporanea, mai il segnaposto di una chat senza nome. */
export function talosTitoloChatPerNotifica(
    chat: { id: string; titolo: string | null | undefined; daIntitolare: boolean },
    t: TalosTraduttoreNotifica,
): string {
    if (talosIsEphemeralSessionId(chat.id)) return t('chat.temporaryChat')
    const titolo = chat.titolo?.trim() ?? ''
    return titolo === '' || chat.daIntitolare ? t('chat.newChat') : titolo
}

const ANTEPRIMA_MASSIMA = 180

/**
 * Il testo nomina uno strumento col suo nome interno? Contano solo i nomi VERI, interi: «web search», «spese_casa.pdf» o una
 * variabile della persona non lo sono. Un nome che è anche una parola («naviga») conta solo scritto come codice.
 */
function nominaUnoStrumento(testo: string, chiamati: readonly string[]): boolean {
    const vero = (nome: string) => Object.hasOwn(TALOS_TOOL_LABEL_KEYS, nome) || Object.hasOwn(TALOS_NOMI_DI_PRIMA, nome)
        || chiamati.some((chiamato) => chiamato.toLowerCase() === nome)
    const minuscolo = testo.toLowerCase()
    if (/(?<![\p{L}\p{N}_])(?:mcp__|dynamic:)[a-z0-9]/u.test(minuscolo)) return true
    for (const [parola] of minuscolo.matchAll(/[\p{L}\p{N}]+(?:_+[\p{L}\p{N}]+)+/gu)) {
        // I fornitori aggiungono una data in coda (`web_search_20250305`).
        if (vero(parola) || vero(parola.replace(/_\d+$/, ''))) return true
    }
    for (const [, apici, chiamata] of minuscolo.matchAll(/`([\p{L}\p{N}-]+)`|([\p{L}\p{N}-]+)\(/gu)) {
        if (vero(apici ?? chiamata!)) return true
    }
    return false
}

/**
 * Le prime parole di una risposta, senza segni di markdown. Di una chat temporanea si dice solo che la risposta c'è, e così
 * quando il testo nomina uno strumento (`chiamati`: quelli partiti in questo giro, anche dei connettori) o è solo ragionamento.
 */
export async function talosAnteprimaPerNotifica(
    idChat: string, testo: string, t: TalosTraduttoreNotifica, chiamati: readonly string[] = [],
): Promise<string> {
    if (talosIsEphemeralSessionId(idChat)) return t('workNotification.replyReady')
    const { testoResoDelMarkdown } = await import('@/lib/chat/testoReso')
    const senzaRagionamento = testo.replace(/^\s*<think(?:ing)?>[\s\S]*?(?:<\/think(?:ing)?>|$)/i, '')
    const reso = testoResoDelMarkdown(senzaRagionamento).replace(/\s+/g, ' ').trim()
    if (reso === '' || nominaUnoStrumento(senzaRagionamento, chiamati) || nominaUnoStrumento(reso, chiamati)) return t('workNotification.replyReady')
    return reso.length > ANTEPRIMA_MASSIMA ? `${reso.slice(0, ANTEPRIMA_MASSIMA - 3)}…` : reso
}

/**
 * Un permesso che aspetta: l'azione con le parole della scheda, e in quale chat. Di una temporanea si dice solo che TALOS aspetta,
 * e così quando l'azione porta il nome interno di uno strumento.
 */
export function talosParoleDelPermesso(
    permesso: { azione: string; temporanea: boolean; chat: Parameters<typeof talosTitoloChatPerNotifica>[0] },
    t: TalosTraduttoreNotifica,
): { title: string; body: string } {
    const title = t('workNotification.permissionTitle')
    const apri = t('workNotification.permissionOpen')
    if (permesso.temporanea || talosIsEphemeralSessionId(permesso.chat.id)) return { title, body: apri }
    const azione = permesso.azione.trim().replace(/[.…]+$/, '')
    const frase = azione === '' || nominaUnoStrumento(azione, []) ? apri : `${azione}${/[?!]$/.test(azione) ? '' : '.'} ${apri}`
    return { title, body: `${frase}\n${t('workNotification.permissionChat', { name: talosTitoloChatPerNotifica(permesso.chat, t) })}` }
}
