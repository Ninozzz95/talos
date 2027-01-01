/**
 * The card of `app_settings` (the model asks to change settings of TALOS): WHICH setting changes, from which value to which value, with the
 * words of the PC (`harness-ui/frontend/src/components/impostazioni-dalla-chat.js`: `righeDeiCambi`, `valoreInParole`, `frasiDiSicurezza`,
 * `creaBloccoCartaImpostazioni`). Pure: the drawing is in `TalosCodiceR4CambiImpostazioni.vue`, the buttons in `approvazioniR4.ts`.
 *
 * Secrets: keys, tokens and accounts are out of the catalogue of the PC (`harness-ui/src/impostazioni/catalogo-impostazioni.mjs`), so they
 * never reach the card. Second defence, as for the command of the card: every text that comes from outside goes through the same mask.
 */
import carta from './testi/app-settings-carta-r4.json'
import scelte from './testi/impostazioni-scelte-r4.json'
import valoriApp from './testi/app-valori-r4.json'
import valoriModello from './testi/modello-valori-r4.json'
import valoriVarie from './testi/varie-valori-r4.json'
import valoriSezioni from './testi/sezioni-valori-r4.json'
import permessi from './testi/chat-permessi-r4.json'
import { comandoPerLoSchermoR4 } from './maschereArgomentiR4'
import { nomeDelFornitoreR4 } from './fornitoriR4'
import { nomeModelloUmanoR4 } from './modelloR4'
import { nomeDelFornitoreR4 as etichettaDelServer } from './testiServerR4'

/** `senzaValori`: a change the phone cannot read, only its name is drawn. */
export interface CambioImpostazioneR4 { chiave: string; nome: string; ambito: string; prima: string; dopo: string; note: string[]; senzaValori?: boolean }
export interface AvvisoImpostazioniR4 { pericolo: boolean; gruppi: { titolo: string; voci: string[] }[]; coda: string }
export interface CartaImpostazioniR4 {
    badge: string; perche: string; nota: string; applica: string; nonOra: string
    avviso: AvvisoImpostazioniR4 | null
    cambi: CambioImpostazioneR4[]
}

type Oggetto = Record<string, unknown>
const TABELLE: Record<string, { it: Record<string, string>; en: Record<string, string> }> = {
    carta, scelte, app: valoriApp, modello: valoriModello, varie: valoriVarie, sezioni: valoriSezioni, permessi,
}
const italiano = (lingua: string) => /^it(?:-|$)/iu.test(lingua)
const oggetto = (v: unknown): Oggetto => (v && typeof v === 'object' && !Array.isArray(v) ? v as Oggetto : {})

/** The word of a key, or `null`: the raw key never reaches the screen. */
function parola(tabella: string, chiave: string, lingua: string): string | null {
    const t = TABELLE[tabella]
    const voci = italiano(lingua) ? t.it : t.en
    return Object.hasOwn(voci, chiave) ? voci[chiave] : Object.hasOwn(t.en, chiave) ? t.en[chiave] : null
}

/** One line, without control, bidi, zero-width and blank characters (U+2800, U+3164), and with the secrets masked. */
const pulito = (v: unknown) => comandoPerLoSchermoR4(String(v).replace(/\s+/gu, ' ').replace(/[\p{Cc}\p{Cf}\u2800\u3164]/gu, '').trim(), { dubbio: false })

/** The words the PC does not have: they live here because the tables in `testi/` are extracted from the PC, never written by hand. */
const PAROLE = {
    it: {
        pcCollegato: 'il PC collegato', nonDescrivibile: 'Un’altra impostazione che non so descrivere', fidata: 'Fidata', nonFidata: 'Non fidata',
        prezzoIgnoto: 'sconosciuto', unAltro: 'un altro carattere', altri: 'altri {n} caratteri',
    },
    en: {
        pcCollegato: 'the connected PC', nonDescrivibile: 'Another setting I can’t describe', fidata: 'Trusted', nonFidata: 'Not trusted',
        prezzoIgnoto: 'unknown', unAltro: '1 more character', altri: '{n} more characters',
    },
}
const mia = (lingua: string) => (italiano(lingua) ? PAROLE.it : PAROLE.en)

const VALORE_MASSIMO = 300
/** A value on the screen: cleaned and masked first, then cut, saying how much is missing. */
function aVideo(v: unknown, lingua: string): string {
    const lettere = [...pulito(v)]
    const mancano = lettere.length - VALORE_MASSIMO
    if (mancano <= 0) return lettere.join('')
    return `${lettere.slice(0, VALORE_MASSIMO).join('')}… (${mancano === 1 ? mia(lingua).unAltro : mia(lingua).altri.replace('{n}', String(mancano))})`
}

export const eCartaImpostazioniR4 = (azione: unknown) => oggetto(azione).tipo === 'app_settings'

/* The value of the window behind a public value of the catalogue, as `VALORI_DELLA_FINESTRA` of the PC */
const VALORI_DELLA_FINESTRA: Record<string, Record<string, string>> = {
    uiDensitySelect: { compact: 'compatta', comfortable: 'comoda' },
    uiLanguageSelect: { system: 'sistema' },
    stopWithAgentsSelect: { ask: 'chiedi', all: 'tutte', chatOnly: 'solo_chat' },
}
const DOVE: Record<string, [string, string]> = {
    auto: ['modello', 'permissions.automatic'], wsl2: ['app', 'sheets.permissions.where.wslName'], windows: ['app', 'sheets.permissions.where.windowsName'],
}
const FONTI: Record<string, string> = { duckduckgo: 'DuckDuckGo', tavily: 'Tavily', brave: 'Brave Search', searxng: 'SearXNG' }
const VOCI_MODELLO: Record<string, [string, string]> = {
    'conversation.model': ['carta', 'value.none'], 'conversation.planModel': ['carta', 'value.none'],
    'context.summaryModel': ['varie', 'compaction.card.sameAsConversation'], 'context.summaryFallback': ['varie', 'compaction.card.noBackup'],
}

/** Where the word of a value is: the same table as `CHIAVE_DEL_VALORE` of the PC. */
function doveSta(chiave: string, valore: string): [string, string] | null {
    switch (chiave) {
        case 'conversation.permissions': return ['permessi', `foot.permission.${valore}`]
        case 'conversation.reasoningEffort': return valore === 'default' ? DOVE.auto : ['app', `modelPicker.effort.${valore === 'none' ? 'off' : valore}`]
        case 'conversation.commandShell':
        case 'tools.defaultCommandShell': return Object.hasOwn(DOVE, valore) ? DOVE[valore] : null
        case 'tools.webSearchSource': return valore === 'custom' ? ['modello', 'settings.customEndpoint'] : valore === 'off' ? ['sezioni', 'searchSource.noSearch'] : null
        case 'context.engine': return valore === 'engine' ? ['app', 'settings.facts.yes'] : valore === 'legacy' ? ['app', 'settings.facts.no'] : null
        case 'models.localWindowFull': return ['varie', `localWindow.choice.${valore}.title`]
        default: return null
    }
}

/** `nomeDellaLinguaDaMostrare` of the PC, without the native name: the card needs only to say which language. */
function nomeLingua(codice: string, lingua: string): string {
    try {
        const nome = new Intl.DisplayNames([italiano(lingua) ? 'it' : 'en'], { type: 'language' }).of(codice) ?? codice
        return nome.charAt(0).toLocaleUpperCase(lingua) + nome.slice(1)
    } catch { return codice }
}

/** `valoreInParole` of the PC: a value nobody has a word for is shown as it is, never hidden. */
export function valoreImpostazioneR4(chiave: string, valore: unknown, nome: unknown, lingua: string): string {
    const tr = (tabella: string, k: string) => parola(tabella, k, lingua)
    if (typeof valore === 'boolean') return tr('app', valore ? 'settings.facts.yes' : 'settings.facts.no')!
    if (Object.hasOwn(VOCI_MODELLO, chiave)) {
        if (valore === null || valore === undefined) return tr(...VOCI_MODELLO[chiave])!
        if (valore === 'conversazione') return tr('varie', 'compaction.card.conversationModelOption')!
        return aVideo(nomeModelloUmanoR4(String(valore), lingua) || valore, lingua)
    }
    if (valore === null || valore === undefined) return tr('carta', 'value.none')!
    if (typeof valore === 'string') {
        if (chiave === 'conversation.folderTrust' && valore === 'trusted') return mia(lingua).fidata
        if (chiave === 'conversation.folderTrust' && valore === 'notTrusted') return mia(lingua).nonFidata
        if (chiave === 'language.replies' && valore !== 'auto') return aVideo(nomeLingua(valore, lingua), lingua)
        if (chiave === 'tools.webSearchSource' && Object.hasOwn(FONTI, valore)) return FONTI[valore]
        const campo = /^impostazioni\.field\.([A-Za-z0-9]+)\.title$/u.exec(String(oggetto(nome).chiave ?? ''))?.[1]
        const interno = campo && Object.hasOwn(VALORI_DELLA_FINESTRA, campo) ? VALORI_DELLA_FINESTRA[campo][valore] ?? valore : valore
        const dove = doveSta(chiave, valore)
        const trovata = campo ? tr('scelte', `field.${campo}.option.${interno}`) : dove && tr(...dove)
        if (trovata) return trovata
    }
    return aVideo(typeof valore === 'object' ? JSON.stringify(valore) : valore, lingua)
}

const senzaModello = (v: unknown) => v === null || v === undefined || v === 'conversazione'

/** The provider of a model id: the name before the colon; an id with a slash and no provider is of OpenRouter (`nomeInteroDelModelloR4`). */
function fonteDelModello(id: string): { fonte: string; resto: string } {
    const prefisso = /^([a-z][a-z0-9-]*):(?=.)/u.exec(id)?.[1]
    if (!prefisso) return { fonte: id.includes('/') ? 'openrouter' : '', resto: id }
    return { fonte: prefisso === 'locale-ospite' ? 'local' : prefisso, resto: id.slice(prefisso.length + 1) }
}

/**
 * The two sides of a change of model. The short name drops the provider, and the same model exists at more than one: when the provider
 * changes, or the two names read the same, both sides say it. On a remote PC `local` is the engine of the PC, not «on this device».
 */
function latiDelModello(c: Oggetto, lingua: string, remoto: boolean): [string, string] {
    const lato = (v: unknown) => ({ nome: valoreImpostazioneR4(String(c.chiave), v, c.nome, lingua), ...(senzaModello(v) ? { fonte: '', resto: '' } : fonteDelModello(String(v).trim())) })
    const prima = lato(c.prima), dopo = lato(c.dopo)
    const stessaFonte = prima.fonte === dopo.fonte
    if (stessaFonte && prima.nome !== dopo.nome) return [prima.nome, dopo.nome]
    const intero = ({ nome, fonte, resto }: typeof prima) => {
        if (!fonte) return nome
        const fornitore = fonte === 'local' && remoto ? etichettaDelServer({ id: 'local' }, lingua) : nomeDelFornitoreR4(fonte, lingua) ?? pulito(fonte)
        // the same provider too: only the whole id tells the two apart (never the path of a local file)
        return `${fornitore} · ${stessaFonte && fonte !== 'local' ? aVideo(resto, lingua) : nome}`
    }
    return [intero(prima), intero(dopo)]
}

const prezzo = (v: number) => `$${v === 0 ? '0' : v < 0.1 ? v.toFixed(3) : v.toFixed(2)}`
function prezzoInParole(p: unknown): string | null {
    const { in: entra, out: esce } = oggetto(p)
    return typeof entra === 'number' && typeof esce === 'number' && Number.isFinite(entra) && Number.isFinite(esce) && entra >= 0 && esce >= 0
        ? `${prezzo(entra)} → ${prezzo(esce)}` : null
}

const SFORZI = ['none', 'minimal', 'low', 'medium', 'high', 'xhigh', 'max']

/** The lines under a change: the price of a model, more or less reasoning. */
function noteDelCambio(c: Oggetto, lingua: string): string[] {
    const tr = (k: string) => parola('carta', k, lingua)!
    const note: string[] = []
    // the PC sends `prezzo` only for a model that costs; a side without a model has no price to say, a price it does not know is said
    if (c.prezzo && typeof c.prezzo === 'object' && c.dopo !== null && c.dopo !== undefined) {
        const noti = [prezzoInParole(oggetto(c.prezzo).prima), prezzoInParole(oggetto(c.prezzo).dopo)]
        const [prima, dopo] = noti.map((p) => p ?? mia(lingua).prezzoIgnoto)
        const solo = c.prima === null || c.prima === undefined || (!noti[0] && !noti[1])
        note.push(`${tr('price.row')}: ${solo ? dopo : tr('price.change').replace('{before}', () => prima).replace('{after}', () => dopo)}`)
    }
    if (c.chiave === 'conversation.reasoningEffort') {
        const a = SFORZI.indexOf(String(c.prima)), b = SFORZI.indexOf(String(c.dopo))
        if (a >= 0 && b >= 0 && a !== b) note.push(tr(b > a ? 'effort.up' : 'effort.down'))
    }
    return note
}

/** `frasiDiSicurezza` of the PC: one for each change that opens more, never for one that closes. */
const SICUREZZA: readonly [string, unknown, string][] = [
    ['conversation.permissions', 'fullAccess', 'card.security.permissions'], ['conversation.coordination', true, 'card.security.coordination'],
    ['tools.wslNormalUser', false, 'card.security.wslRoot'], ['updates.automatic', false, 'card.security.updates'],
]
const CITAZIONE_MASSIMA = 120

/** One box at most: the suspicious reason of the model (quoted), and what touches security. */
function avviso(a: Oggetto, cambi: Oggetto[], lingua: string): AvvisoImpostazioniR4 | null {
    const tr = (k: string) => parola('carta', k, lingua)!
    const minacce = Array.isArray(oggetto(a.avvisi).minacce) ? oggetto(a.avvisi).minacce as unknown[] : []
    const sicurezza = cambi.flatMap((c) => SICUREZZA.filter(([k, v]) => c.chiave === k && c.dopo === v).map(([, , frase]) => tr(frase)))
    const gruppi: AvvisoImpostazioniR4['gruppi'] = []
    if (minacce.length) {
        const lettere = [...(typeof a.ragione === 'string' ? pulito(a.ragione) : '')]
        const citata = lettere.length > CITAZIONE_MASSIMA ? `${lettere.slice(0, CITAZIONE_MASSIMA - 1).join('').trimEnd()}…` : lettere.join('')
        const codici = minacce.map((m) => (typeof m === 'string' ? parola('carta', `card.threat.${m.replace(/-([a-z0-9])/gu, (_, c: string) => c.toUpperCase())}`, lingua) : null)
            ?? tr('card.threatOther'))
        gruppi.push({ titolo: tr('card.threatsTitle'), voci: [...(citata ? [tr('card.threatQuote').replace('{ragione}', () => citata)] : []), ...new Set(codici)] })
    }
    if (sicurezza.length) gruppi.push({ titolo: tr('card.securityTitle'), voci: minacce.length ? sicurezza : [...sicurezza, tr('card.proposedByModel')] })
    return gruppi.length ? { pericolo: minacce.length > 0, gruppi, coda: minacce.length ? tr('card.threatApproveOnly') : '' } : null
}

/**
 * The card, or `null` when no change can be read: then the generic card stays. A change without a name shows its key (which setting, always);
 * one without a key, next to one that can be read, has its own row, so nobody approves more than what is on the screen.
 * `remoto`: the session is on another PC (`pcRemoto` of the screen); `azione.dove` does not tell, it is «pc» in the core of the phone too.
 */
export function cartaImpostazioniR4(azione: unknown, lingua: string, { remoto = false }: { remoto?: boolean } = {}): CartaImpostazioniR4 | null {
    const a = oggetto(azione)
    const tutti = eCartaImpostazioniR4(a) && Array.isArray(a.cambi) ? a.cambi.map(oggetto) : []
    const siLegge = (c: Oggetto) => typeof c.chiave === 'string' && c.chiave !== ''
    const letti = tutti.filter(siLegge)
    if (!letti.length) return null
    const tr = (k: string) => parola('carta', k, lingua)!
    const sospetta = Array.isArray(oggetto(a.avvisi).minacce) && (oggetto(a.avvisi).minacce as unknown[]).length > 0
    return {
        badge: tr('card.badge'), applica: tr('card.apply'), nonOra: tr('card.notNow'),
        perche: !sospetta && typeof a.ragione === 'string' ? pulito(a.ragione) : '',
        // «also in Full access» is false from the PC 0.2.10 (no card there), and the phone does not know the version of the core
        nota: '',
        avviso: avviso(a, letti, lingua),
        cambi: tutti.map((c) => {
            if (!siLegge(c)) return { chiave: '', nome: mia(lingua).nonDescrivibile, ambito: '', prima: '', dopo: '', note: [], senzaValori: true }
            const chiave = String(c.chiave)
            const [prima, dopo] = Object.hasOwn(VOCI_MODELLO, chiave) ? latiDelModello(c, lingua, remoto)
                : [c.prima, c.dopo].map((v) => valoreImpostazioneR4(chiave, v, c.nome, lingua))
            const nomi = oggetto(c.nome)
            const nome = [italiano(lingua) ? nomi.it : nomi.en, nomi.en].find((n) => typeof n === 'string' && n.trim())
            return {
                chiave, nome: pulito(nome ?? chiave), prima, dopo, note: noteDelCambio(c, lingua),
                ambito: c.ambito === 'app' ? (remoto ? mia(lingua).pcCollegato : tr('scope.app')) : c.ambito === 'conversation' ? tr('scope.conversation') : '',
            }
        }),
    }
}

/** The changes on one line, for the transcript. */
export function cambiInRigaR4(carta: CartaImpostazioniR4): string {
    return `${carta.badge}: ${carta.cambi.map((c) => (c.senzaValori ? c.nome : `${c.nome}${c.ambito ? ` (${c.ambito})` : ''} ${c.prima} → ${c.dopo}`)).join('; ')}`
}
