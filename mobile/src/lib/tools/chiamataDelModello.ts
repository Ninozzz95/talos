/*
 * ⭐ 0.1.54 — La chiamata del modello coi nomi del PC: ciò che serve SOLO quando il modello chiama un attrezzo.
 *
 * Stava in `nomiDelPc.ts`, che legge l'avvio (impostazioni, etichette, consensi): così la frase del nome di prima e
 * l'ingresso del dispatch pesavano sul pezzo d'avvio senza servire alla prima schermata (verify-initial-chunk sopra
 * i 669.000 byte). Si carica col toolset (`toolset.ts` lo ri-esporta, `chatController` lo prende da lì con l'import
 * dinamico). La tabella dei nomi resta UNA, in `nomiDelPc.ts`: qui la si legge e basta.
 *
 * Concorrenti: Codex risolve il prefisso vecchio `mcp__` all'ingresso del dispatch e non altrove
 * (`codex-rs/core/src/tools/handlers/mcp.rs:55,177`); pi agent carica gli attrezzi solo quando servono
 * (`packages/coding-agent/src/core/tools/index.ts:95`).
 */

import { talosNomeDiPrima } from '@/lib/tools/nomiDelPc'

/**
 * Gli attrezzi INTERNI del telefono che il modello vede sotto un altro nome: restano attrezzi veri (interruttore,
 * consenso, rischio propri) ma non si offrono col loro nome.
 */
export const TALOS_AZIONI_DI_RESEARCH_CONTROL = Object.freeze({
    pause: 'research_pause',
    resume: 'research_resume',
    cancel: 'research_cancel',
} as const)

const INTERNI_DI_RESEARCH_CONTROL: ReadonlySet<string> = new Set(Object.values(TALOS_AZIONI_DI_RESEARCH_CONTROL))

export function talosEInternoDiResearchControl(nome: string): boolean {
    return INTERNI_DI_RESEARCH_CONTROL.has(nome)
}

/** La frase del PC (`fraseAttrezzoRinominato` in `talosHarness.mjs`), parola per parola. */
export function talosFraseNomeDiPrima(nome: string): string | null {
    const vecchio = talosNomeDiPrima(nome)
    if (!vecchio) return null
    return `${nome} was replaced by ${vecchio.nuovo}. Call ${vecchio.nuovo} with arguments like ${vecchio.esempio}. Nothing was done.`
}

export interface TalosChiamataDelModello {
    readonly id: string
    readonly name: string
    readonly arguments: string
}

/**
 * All'ingresso del dispaccio, come il PC: `research_control {id, action}` diventa l'attrezzo interno di
 * quell'azione con `{id}`. Tutto il resto passa invariato. Un `action` assente o sbagliato resta
 * `research_control`, che non è eseguibile: il modello riceve un errore che nomina le tre azioni.
 */
export function talosChiamataPerIlTelefono<T extends TalosChiamataDelModello>(chiamata: T): T {
    if (chiamata.name !== 'research_control') return chiamata
    let argomenti: unknown
    try {
        argomenti = JSON.parse(chiamata.arguments || '{}')
    } catch {
        return chiamata
    }
    if (!argomenti || typeof argomenti !== 'object' || Array.isArray(argomenti)) return chiamata
    const { action, ...resto } = argomenti as Record<string, unknown>
    const interno = typeof action === 'string'
        ? (TALOS_AZIONI_DI_RESEARCH_CONTROL as Record<string, string>)[action]
        : undefined
    if (!interno || !Object.prototype.hasOwnProperty.call(TALOS_AZIONI_DI_RESEARCH_CONTROL, action as string)) {
        return chiamata
    }
    return { ...chiamata, name: interno, arguments: JSON.stringify(resto) }
}

export const TALOS_RESEARCH_CONTROL_AZIONE_SBAGLIATA
    = 'research_control needs "action": one of "pause", "resume" or "cancel", and the research "id". Nothing was done.'

/**
 * La chiamata del modello, all'ingresso del dispatch (preflight ED esecuzione: devono decidere uguale).
 *
 * - un nome di prima non esegue niente: riceve la frase del PC col nome nuovo (`talosHarness.mjs`, «Un nome vecchio
 *   chiamato direttamente non esegue niente»);
 * - `research_control` diventa l'azione interna, o la frase che dice cosa manca;
 * - tutto il resto passa com'è.
 */
export function talosChiamataDalModello<T extends TalosChiamataDelModello>(
    chiamata: T,
): { chiamata: T } | { frase: string } {
    const frase = talosFraseNomeDiPrima(chiamata.name)
    if (frase) return { frase }
    if (chiamata.name !== 'research_control') return { chiamata }
    const tradotta = talosChiamataPerIlTelefono(chiamata)
    return tradotta.name === 'research_control' ? { frase: TALOS_RESEARCH_CONTROL_AZIONE_SBAGLIATA } : { chiamata: tradotta }
}
