/**
 * ⭐ Riga 85 del registro (decisione dell'owner 11/11/2026 17:27, punto 2, «Sì per ora, in coda»; in coda per la 0.1.54): il telefono
 * SCRIVE la memoria della finestra del modello, come la carta «Memoria del modello» del PC. Fino a qui la leggeva soltanto: r4 la usa
 * (`finestra-di-ripiego.mjs`: la memoria scritta dalla persona vince su rotta, catalogo e misura prudente) e la rotta di scrittura
 * c'è anche sul telefono (`POST /api/v1/context-settings` con `finestreDeiModelli`, `impostazioni-contesto.mjs` con `fonteOspite`),
 * ma nessuna schermata dell'app la chiamava.
 *
 * COPIA FISSATA delle regole del PC @ 875961326 (`harness-ui/frontend/src/components/carta-memoria-modello.js`), provata contro le
 * funzioni vere (`tests/unit/harness/memoriaModelloR4.test.ts`):
 *   · `leggiMemoriaScritta` (:72-79) → `leggiMemoriaScrittaR4`; i limiti sono quelli del server (`finestra-di-ripiego.mjs:29-30`);
 *   · `memoriaInUso` (:48-60) → `memoriaInUsoR4`; `nomeInteroDelModello` (:33-39) → `nomeInteroDelModelloR4`;
 *   · `MOTORE_LOCALE` (:106): i modelli dei motori locali hanno la finestra VERA del motore e non si scrivono.
 * I testi sono quelli del PC (`testi/memoria-modello-r4.json`, estratti da `varie.js`).
 * Concorrenti: Hermes `agent/model_metadata.py:255-271` (`model.context_length` in config.yaml vince); Codex
 *   `models-manager/src/model_info.rs:18-26` (`model_context_window` dalla configurazione); DeepSeek
 *   `packages/client/ui-settings-models/src/client/locales.ts:56-57` (campo «Context window» per modello); pi
 *   `packages/coding-agent/src/core/provider-composer.ts:242` (`contextWindow` del modello, 128k di ripiego); Claude Code CHANGELOG.md:1709.
 */
import type { TalosR4ClientePonte } from './clienteR4'
import testi from './testi/memoria-modello-r4.json'

/** I limiti di ciò che la persona può scrivere (`finestra-di-ripiego.mjs` `FINESTRA_SCRITTA_MINIMA`/`MASSIMA`). */
export const MEMORIA_MINIMA_R4 = 4_096
export const MEMORIA_MASSIMA_R4 = 10_000_000

const URL_IMPOSTAZIONI = '/api/v1/context-settings'
const URL_MEMORIA_IN_USO = '/api/v1/context-settings/model-window'

/** I modelli dei motori locali: la loro memoria la dice il motore (gli stessi prefissi che salta `finestra-di-ripiego.mjs`). */
const MOTORE_LOCALE = /^(?:local|locale-ospite|lmstudio|ollama|llama\.cpp|esterno):/u
export const modelloConMemoriaScrivibileR4 = (id: unknown): id is string => typeof id === 'string' && id.trim() !== '' && !MOTORE_LOCALE.test(id)

const italiano = (lingua: string) => /^it(?:-|$)/iu.test(lingua)
const localeNumeri = (lingua: string) => (italiano(lingua) ? 'it-IT' : 'en-US')
export const numeroMemoriaR4 = (n: number, lingua: string) => n.toLocaleString(localeNumeri(lingua))

type Tabella = Record<string, string>
const TESTI = testi as unknown as { it: Tabella; en: Tabella }

/** `t('modelMemory.card.…')` del PC: la voce nella lingua, altrimenti l'inglese. */
export function testoMemoriaR4(chiave: string, lingua: string, valori?: Record<string, unknown>): string {
    const tabella = italiano(lingua) ? TESTI.it : TESTI.en
    const frase = (Object.hasOwn(tabella, chiave) ? tabella[chiave] : undefined) ?? (Object.hasOwn(TESTI.en, chiave) ? TESTI.en[chiave] : chiave)
    if (!valori) return frase
    return frase.replace(/\{([a-zA-Z0-9_]+)\}/g, (tutto, nome: string) => (nome in valori ? String(valori[nome]) : tutto))
}

/** Il plurale scelto dal numero, come `tn()` del PC. */
export function testoMemoriaPluraleR4(uno: string, molti: string, n: number, lingua: string, valori?: Record<string, unknown>): string {
    const regole = new Intl.PluralRules(italiano(lingua) ? 'it' : 'en')
    return testoMemoriaR4(regole.select(n) === 'one' ? uno : molti, lingua, valori)
}

/**
 * Quello che la persona ha scritto nel campo: `{ ok:true, valore }` (`null` = vuoto, torna automatica) o `{ ok:false, chiave }` col
 * messaggio da mostrare. Accetta le cifre col separatore delle migliaia delle due lingue (163.840, 163,840, 163 840).
 */
export function leggiMemoriaScrittaR4(testo: unknown): { ok: true; valore: number | null } | { ok: false; chiave: string } {
    const grezzo = String(testo ?? '').trim()
    if (grezzo === '') return { ok: true, valore: null }
    const cifre = /^\d{1,3}(?:[.,\s  ]\d{3})+$/u.test(grezzo) ? grezzo.replace(/[^\d]/gu, '') : grezzo
    const valore = /^\d{1,9}$/u.test(cifre) ? Number(cifre) : Number.NaN
    return Number.isSafeInteger(valore) && valore >= MEMORIA_MINIMA_R4 && valore <= MEMORIA_MASSIMA_R4
        ? { ok: true, valore } : { ok: false, chiave: 'modelMemory.card.invalid' }
}

export interface FinestraInUsoR4 { modello: string; finestra: number | null; fonte: string; letta: { finestra: number | null; fonte: string } | null }
export interface RigaInUsoR4 { uno: string; molti: string; n: number; catalogo?: number }

/** Quale memoria r4 usa ADESSO per il modello e da dove viene; `null` = il server non l'ha detto (niente riga). */
export function memoriaInUsoR4(risposta: Partial<FinestraInUsoR4> | null | undefined): RigaInUsoR4 | null {
    if (!risposta || !Number.isSafeInteger(risposta.finestra) || (risposta.finestra as number) <= 0) return null
    const n = risposta.finestra as number
    if (risposta.fonte === 'persona') {
        const letta = risposta.letta
        return letta && letta.fonte !== 'prudente' && Number.isSafeInteger(letta.finestra) && n > (letta.finestra as number)
            ? { uno: 'modelMemory.card.inUseWrittenAboveOne', molti: 'modelMemory.card.inUseWrittenAboveMany', n, catalogo: letta.finestra as number }
            : { uno: 'modelMemory.card.inUseWrittenOne', molti: 'modelMemory.card.inUseWrittenMany', n }
    }
    if (risposta.fonte === 'prudente') return { uno: 'modelMemory.card.inUsePrudentOne', molti: 'modelMemory.card.inUsePrudentMany', n }
    if (risposta.fonte === 'rotta' || risposta.fonte === 'catalogo') return { uno: 'modelMemory.card.inUseReadOne', molti: 'modelMemory.card.inUseReadMany', n }
    return null
}

/** La riga «quale memoria TALOS usa adesso», coi separatori della lingua; '' quando il server non l'ha detta. */
export function testoInUsoR4(riga: RigaInUsoR4 | null, lingua: string): string {
    if (!riga) return ''
    return testoMemoriaPluraleR4(riga.uno, riga.molti, riga.n, lingua,
        { n: numeroMemoriaR4(riga.n, lingua), ...(riga.catalogo !== undefined ? { catalogo: numeroMemoriaR4(riga.catalogo, lingua) } : {}) })
}

/**
 * Il nome INTERO col fornitore: «deepseek-v3.2» da solo confondeva DeepSeek diretto con lo stesso modello su OpenRouter. Un fornitore è un
 * nome semplice PRIMA dei due punti; un id con la barra e senza fornitore è di OpenRouter.
 */
export function nomeInteroDelModelloR4(id: unknown, nomeFornitore: (prefisso: string) => string | null, nome: string | null = null): string {
    const grezzo = String(id ?? '').trim()
    const prefisso = /^([a-z][a-z0-9-]*):(?=.)/u.exec(grezzo)?.[1] ?? null
    const resto = prefisso ? grezzo.slice(prefisso.length + 1) : grezzo
    const fornitore = prefisso ? (nomeFornitore(prefisso) ?? prefisso) : 'OpenRouter'
    return `${fornitore} · ${typeof nome === 'string' && nome.trim() ? nome.trim() : resto}`
}

type Cliente = Pick<TalosR4ClientePonte, 'richiesta'>

async function chiama(cliente: Cliente, metodo: 'GET' | 'POST', percorso: string, corpo?: unknown): Promise<any> {
    const risposta = await cliente.richiesta({ metodo, percorso, ...(corpo === undefined ? {} : { corpo: JSON.stringify(corpo) }) })
    let dati: any = null
    try { dati = JSON.parse(risposta.corpo) } catch { dati = null }
    if (risposta.stato < 200 || risposta.stato >= 300 || !dati?.data) {
        throw Object.assign(new Error('context-settings'), { code: dati?.error?.code ?? `HTTP_${risposta.stato}` })
    }
    return dati.data
}

const soloLeScritte = (data: any): Record<string, number> => {
    const grezze = data?.finestreDeiModelli
    if (!grezze || typeof grezze !== 'object' || Array.isArray(grezze)) return {}
    return Object.fromEntries(Object.entries(grezze).filter(([, token]) => Number.isSafeInteger(token))) as Record<string, number>
}

/** Le memorie scritte, come le legge r4 (`GET /api/v1/context-settings`). */
export async function leggiMemorieR4(cliente: Cliente): Promise<Record<string, number>> {
    return soloLeScritte(await chiama(cliente, 'GET', URL_IMPOSTAZIONI))
}

/**
 * Scrive (o, con `null`, toglie) la memoria di UN modello; le altre restano com'erano (`unisciFinestre` del server). Torna le memorie
 * come le ha salvate r4: lo stato a schermo lo scrive solo la risposta del server. Un modello locale non si manda nemmeno.
 */
export async function scriviMemoriaR4(cliente: Cliente, modello: string, valore: number | null): Promise<Record<string, number>> {
    if (!modelloConMemoriaScrivibileR4(modello)) throw Object.assign(new Error('context-settings'), { code: 'QUERY_INVALID' })
    return soloLeScritte(await chiama(cliente, 'POST', URL_IMPOSTAZIONI, { finestreDeiModelli: { [modello]: valore } }))
}

/** La memoria che r4 usa adesso per il modello (`GET /api/v1/context-settings/model-window`); `null` se non lo dice. */
export async function leggiMemoriaInUsoR4(cliente: Cliente, modello: string): Promise<FinestraInUsoR4 | null> {
    try {
        const data = await chiama(cliente, 'GET', `${URL_MEMORIA_IN_USO}?model=${encodeURIComponent(modello)}`)
        return data && data.modello === modello ? data as FinestraInUsoR4 : null
    } catch {
        return null
    }
}
