/**
 * ⛔ K3-C Accoda (ledger `LEDGER-K3-ACCODA-2026-10-16.md`; owner 16/10: la striscia della chat, «Modifica» riporta nel compositore).
 * La coda del Codice la tiene r4 (`talos.coda {voci, inPausa}`, `legacy/app.js:12822`: nessuna copia propria). Qui le regole del
 * desktop @ `701c6c0d2` (invariate da `2161afb32`) (`components/coda-messaggi.js`), trascritte:
 *   · `normalizzaStatoCoda` → `statoCodaR4`;
 *   · le frasi di `descriviCoda` per una voce di sistema (risultato di un agente, esito di un Workflow, comando in sottofondo,
 *     dialogo fra agenti), con `descriviUscitaSfondo`, `descriviEsitoWorkflow`, `descriviDialogoAgente`; il risultato di un agente
 *     riusa `descriviRisultatoDelegaR4`. Una voce della persona resta il suo testo, come nella striscia della chat del mobile.
 */
import chat from './testi/chat-coda-r4.json'
import agenti from './testi/agenti-coda-r4.json'
import delTelefono from './testi/carte-del-telefono.json'
import { descriviRisultatoDelegaR4 } from './risultatiDelegaR4'
import { comandoPerLoSchermoR4 } from './maschereArgomentiR4'
import type { TalosCodaVoce } from '@/lib/chat/codaDelGiro'

type Tabella = Record<string, string>
const italiano = (lingua: string) => /^it(?:-|$)/iu.test(lingua)
const propria = (t: Tabella, k: string) => (Object.hasOwn(t, k) ? t[k] : undefined)
function t(chiave: string, lingua: string, valori?: Record<string, unknown>): string {
    const [area, ...resto] = chiave.split('.')
    const tabella = area === 'agenti' ? agenti : chat
    const nome = resto.join('.')
    const frase = propria((italiano(lingua) ? tabella.it : tabella.en) as Tabella, nome) ?? propria(tabella.en as Tabella, nome) ?? chiave
    return valori ? frase.replace(/\{([a-zA-Z0-9_]+)\}/g, (tutto, k: string) => (k in valori ? String(valori[k]) : tutto)) : frase
}

/** Le origini di cui il telefono sa comporre la frase dai fatti (il nucleo fino alla 0.2.9 conosce solo queste). */
const ORIGINI_CON_FRASE = ['delega', 'agent-dialogue', 'workflow', 'sfondo'] as const
/**
 * Riga 316, N1f: origini il cui `testo` è scritto per il MODELLO e non va mai a schermo. `ignota` è ogni origine che il telefono non
 * conosce ancora: il nucleo la omette solo per la persona (`statoCodaDi`), quindi una presente, anche nuova, non è mai della persona.
 */
const RISPOSTE_IN_RITARDO = ['risposta-domanda', 'risposta-permesso', 'risposta-piano'] as const
type RispostaInRitardo = typeof RISPOSTE_IN_RITARDO[number]
type OrigineRiservata = RispostaInRitardo | 'ignota'
type OrigineCodaR4 = typeof ORIGINI_CON_FRASE[number] | OrigineRiservata

function origineDi(valore: unknown): OrigineCodaR4 | null {
    if (valore === undefined || valore === null || valore === '') return null
    return ORIGINI_CON_FRASE.find((o) => o === valore) ?? RISPOSTE_IN_RITARDO.find((o) => o === valore) ?? 'ignota'
}
const eInRitardo = (o: OrigineCodaR4 | null | undefined): o is RispostaInRitardo => RISPOSTE_IN_RITARDO.some((r) => r === o)
const eRiservata = (o: OrigineCodaR4 | null | undefined): o is OrigineRiservata => o === 'ignota' || eInRitardo(o)
const testoLeggibile = (valore: unknown) => (typeof valore === 'string' && valore.trim() !== '' ? valore : null)

/** La `bolla` se c'è, altrimenti l'etichetta: `consegnata` toglie «è in attesa», che dopo la consegna sarebbe falso. */
function fraseRiservata(origine: OrigineRiservata, mostra: string | null | undefined, lingua: string, consegnata: boolean): string {
    if (mostra) return accorcia(mostra, LUNGHEZZA_TITOLO)
    const frasi = italiano(lingua) ? delTelefono.it : delTelefono.en
    if (origine === 'ignota') return frasi['queue.systemNotice']
    if (origine === 'risposta-piano') return consegnata ? frasi['queue.latePlanDelivered'] : frasi['queue.latePlanWaiting']
    if (origine === 'risposta-permesso') return consegnata ? frasi['queue.latePermissionDelivered'] : frasi['queue.latePermissionWaiting']
    return consegnata ? frasi['queue.lateAnswerDelivered'] : frasi['queue.lateAnswerWaiting']
}

/**
 * Per l'esportazione: la frase da scrivere al posto del testo per il modello, o `null` se il testo si scrive com'è (persona e origini
 * già note, `obiettivo` compresa: un giro partito da un obiettivo si esporta come sempre).
 */
export function fraseDellaConsegnaR4(consegna: { origine?: unknown; bolla?: unknown }, lingua: string): string | null {
    const origine = consegna.origine === 'obiettivo' ? null : origineDi(consegna.origine)
    return eRiservata(origine) ? fraseRiservata(origine, testoLeggibile((consegna.bolla as Record<string, unknown> | null | undefined)?.testo), lingua, true) : null
}

export interface VoceCodaR4 {
    id: string | null
    testo: string
    immagini: number
    mostra?: string
    origine?: OrigineCodaR4
    childId?: string | null
    runId?: string | null
    toolCallId?: string | null
    sfondo?: Record<string, unknown> | null
}
/**
 * `revisione` (riga 316): la manda solo il nucleo che sa modificare una voce sul posto; assente = PC di prima. `aspettaLaCarta`: un messaggio
 * è pronto, ma un permesso lo trattiene (gli altri valori del nucleo non hanno ancora una frase per il telefono: valgono come assente).
 */
export interface StatoCodaR4 { voci: VoceCodaR4[]; inPausa: boolean; revisione?: number; aspettaLaCarta?: 'permesso' }

/** Le parole della coda che il telefono ha di suo (`carte-del-telefono.json`). */
export function parolaDellaCodaR4(chiave: keyof typeof delTelefono.en, lingua: string): string {
    return (italiano(lingua) ? delTelefono.it : delTelefono.en)[chiave]
}

/** `normalizzaStatoCoda`: voci con un testo, pausa solo se c'è qualcosa da mettere in pausa. */
export function statoCodaR4(valore: unknown): StatoCodaR4 {
    const v = valore && typeof valore === 'object' ? valore as Record<string, unknown> : {}
    const voci = (Array.isArray(v.voci) ? v.voci : []).map((x): VoceCodaR4 => {
        if (typeof x === 'string') return { id: null, testo: x, immagini: 0 }
        const o = (x && typeof x === 'object' ? x : {}) as Record<string, unknown>
        const bolla = o.bolla as Record<string, unknown> | undefined
        const origine = origineDi(o.origine)
        // la striscia rilegge uno stato già normalizzato: per queste origini e per la persona (allegati) la bolla, ormai `mostra`, non si perde
        const giaMostrata = (!origine || eRiservata(origine)) && !testoLeggibile(bolla?.testo) ? testoLeggibile(o.mostra) : null
        return {
            id: typeof o.id === 'string' ? o.id : null,
            testo: typeof o.testo === 'string' ? o.testo : '',
            immagini: Number.isFinite(o.immagini) ? o.immagini as number : 0,
            ...(typeof bolla?.testo === 'string' && bolla.testo.trim() !== '' ? { mostra: bolla.testo } : {}),
            ...(giaMostrata ? { mostra: giaMostrata } : {}),
            ...(eRiservata(origine) ? { origine } : {}),
            ...(o.origine === 'delega' || o.origine === 'agent-dialogue' ? { origine: o.origine, childId: typeof o.childId === 'string' ? o.childId : null } : {}),
            ...(o.origine === 'workflow' ? { origine: 'workflow' as const, runId: typeof o.runId === 'string' ? o.runId : null } : {}),
            ...(o.origine === 'sfondo' ? { origine: 'sfondo' as const, toolCallId: typeof o.toolCallId === 'string' ? o.toolCallId : null, sfondo: o.sfondo && typeof o.sfondo === 'object' ? o.sfondo as Record<string, unknown> : null } : {}),
        }
    }).filter((x) => x.testo.trim() !== '' || eInRitardo(x.origine))
    return {
        voci,
        inPausa: Boolean(v.inPausa) && voci.length > 0,
        ...(Number.isSafeInteger(v.revisione) ? { revisione: v.revisione as number } : {}),
        ...(v.aspettaLaCarta === 'permesso' ? { aspettaLaCarta: 'permesso' as const } : {}),
    }
}

const LUNGHEZZA_TITOLO = 1000
function accorcia(testo: string, massimo: number): string {
    const pulito = String(testo ?? '').replace(/\s+/g, ' ').trim()
    return pulito.length > massimo ? `${pulito.slice(0, massimo - 1).trimEnd()}…` : pulito
}

/**
 * `descriviUscitaSfondo`: un comando in sottofondo finito, dai suoi fatti; qui serve la riga corta. ⛔ Cura 0.2.9 (giudice, 19/12/2026):
 * il comando va a schermo, quindi con la maschera dei comandi del telefono (`comandoPerLoSchermoR4`, come la riga dei Processi); prima
 * `curl -H "Authorization: Bearer sk-…" … &` finito a giro vivo mostrava il token nella striscia. Il modello legge il vero dal server.
 */
function rigaSfondo(fatti: unknown, lingua: string): string {
    const f = fatti && typeof fatti === 'object' ? fatti as Record<string, unknown> : {}
    const comando = typeof f.comando === 'string' && f.comando.trim() ? senzaRigaDiDubbio(f.comando.trim()) : null
    const codice = Number.isSafeInteger(f.codice) ? f.codice as number : null
    const fermato = f.fermatoDallaPersona === true
    const stato = fermato ? t('chat.background.stoppedByYou', lingua)
        : f.esito === 'riuscito' ? t('chat.background.completed', lingua, { codice: codice ?? 0 })
            : f.esito === 'fallito' ? (codice !== null ? t('chat.background.failed', lingua, { codice }) : t('chat.background.failedToRun', lingua))
                : typeof f.segnale === 'string' && f.segnale ? t('chat.background.terminatedSignal', lingua, { segnale: f.segnale }) : t('chat.background.terminated', lingua)
    return `${comando ?? t('chat.background.aCommand', lingua)}: ${stato}`
}

/**
 * Giro 2 (revisore): la maschera della carta mette in testa una riga di dubbio (in italiano) a un comando che non sa leggere, per esempio
 * uno lungo tagliato dal server dentro un apice; nella striscia di una riga quella frase prendeva il posto del comando. Qui si toglie la
 * prima riga solo se la maschera l'ha AGGIUNTA (il comando vero non comincia così): il valore resta coperto, i Processi non cambiano.
 */
function senzaRigaDiDubbio(vero: string): string {
    const coperto = comandoPerLoSchermoR4(vero)
    const a = coperto.indexOf('\n')
    return a > 0 && coperto.startsWith('[') && !vero.startsWith(coperto.slice(0, a)) ? coperto.slice(a + 1) : coperto
}

/** `STATI_RUN` (`grafo/comuni.js:46-53`): la parola dello stato di un run Workflow. */
const CHIAVI_RUN: Record<string, string> = {
    created: 'created', running: 'running', paused: 'paused', needs_attention: 'needsAttention', succeeded: 'succeeded', failed: 'failed',
    succeeded_with_set_aside: 'succeededWithSetAside', cancelled: 'cancelled', planned: 'planned', proposed: 'proposed', approved: 'approved',
    pausing: 'pausing', cancelling: 'cancelling',
}

/** `descriviEsitoWorkflow`: titolo e stato del run, o `null` per un contratto di un altro run o illeggibile. */
function esitoWorkflow(testo: string, runId: unknown, lingua: string): { titolo: string; stato: string } | null {
    if (testo.length > 1000000 || typeof runId !== 'string') return null
    try {
        const p = JSON.parse(testo.slice(testo.indexOf('\n') + 1)) as Record<string, unknown> | null
        if (p?.schema !== 'talos.workflow-outcome.v1' || p.runId !== runId || typeof p.stato !== 'string' || !Array.isArray(p.passi)) return null
        const stato = Object.hasOwn(CHIAVI_RUN, p.stato) ? t(`agenti.workflow.runState.${CHIAVI_RUN[p.stato]}`, lingua) : p.stato
        return { titolo: typeof p.titolo === 'string' && p.titolo.trim() ? p.titolo.trim() : t('chat.queue.workflow', lingua), stato }
    } catch {
        return null
    }
}

/** `descriviDialogoAgente`: chi parla e che cosa chiede o risponde; mai il JSON, mai gli id. */
function dialogoAgente(testo: string, sessioneId: string | null, lingua: string): { titolo: string; testo: string } | null {
    if (testo.length > 1000000) return null
    try {
        const p = JSON.parse(testo.slice(testo.indexOf('\n') + 1)) as Record<string, unknown> | null
        if (p?.schema !== 'talos.agent-dialogue.v1' || typeof p.questionUntrusted !== 'string' || typeof p.requestId !== 'string') return null
        if (p.direction === 'child-to-parent') return { titolo: t('chat.queue.questionFromSubAgent', lingua), testo: p.questionUntrusted }
        if (p.direction !== 'parent-to-child') return null
        if (sessioneId && sessioneId === p.parentId) {
            const prefisso = `The child's answer to requestId ${p.requestId}: `
            const risposta = p.questionUntrusted.startsWith(prefisso) ? p.questionUntrusted.slice(prefisso.length) : p.questionUntrusted
            return { titolo: t('chat.queue.answerFromSubAgent', lingua), testo: risposta }
        }
        return { titolo: t('chat.queue.questionFromMainAgent', lingua), testo: p.questionUntrusted }
    } catch {
        return null
    }
}

/**
 * Il testo di una voce nella striscia. Della persona: ciò che ha scritto (la frase, non i file allegati), com'è nella chat. Di
 * sistema: la frase intera del desktop (`descriviCoda` → `titoloTesto` senza la spiegazione).
 */
export function testoVoceCodaR4(voce: unknown, opzioni: { sessioneId: string | null; lingua: string }): string {
    const v = statoCodaR4({ voci: [voce] }).voci[0]
    return v ? testoDellaVoce(v, opzioni) : ''
}

function testoDellaVoce(v: VoceCodaR4, { sessioneId, lingua }: { sessioneId: string | null; lingua: string }): string {
    if (!v.origine) return v.mostra ?? v.testo
    // di una risposta in ritardo si legge solo di che cosa è: la scelta sta già sulla sua carta
    if (eRiservata(v.origine)) return fraseRiservata(v.origine, eInRitardo(v.origine) ? null : v.mostra, lingua, false)
    const delega = v.origine === 'delega' ? descriviRisultatoDelegaR4(v.testo, v.childId, lingua) : null
    const workflow = v.origine === 'workflow' ? esitoWorkflow(v.testo, v.runId, lingua) : null
    const dialogo = v.origine === 'agent-dialogue' ? dialogoAgente(v.testo, sessioneId, lingua) : null
    const origine = v.origine === 'delega' ? t('chat.queue.agentResultPrefix', lingua)
        : v.origine === 'workflow' ? t('chat.queue.workflowOutcomePrefix', lingua)
            : v.origine === 'sfondo' ? t('chat.queue.backgroundEndPrefix', lingua)
                : `${dialogo?.titolo ?? t('chat.queue.agentMessage', lingua)} · `
    const testo = delega ? `${delega.titolo}: ${delega.testo}` : workflow ? `${workflow.titolo}: ${workflow.stato}`
        : v.origine === 'workflow' ? t('chat.queue.workflow', lingua) : v.origine === 'sfondo' ? rigaSfondo(v.sfondo, lingua)
            : v.origine === 'agent-dialogue' ? (dialogo?.testo ?? '') : (v.mostra ?? v.testo)
    if (v.origine === 'agent-dialogue' && !testo.trim()) return origine.replace(/ · $/u, '')
    return `${origine}«${accorcia(testo, LUNGHEZZA_TITOLO)}»`
}

/**
 * Le voci per `TalosMobileCodaDelGiro`: con l'id (un'azione su una voce senza id non avrebbe a chi rivolgersi), il testo detto,
 * e `modificabile` solo per la persona (un risultato di un agente non si riscrive). Una risposta in ritardo parte da sé e a coda in moto non
 * si vede; in pausa (dopo un riavvio) la fa partire solo la persona: allora c'è, col solo «Invia ora».
 */
export function vociDellaStrisciaR4(stato: unknown, { sessioneId, lingua, ora }: { sessioneId: string | null; lingua: string; ora: string }): TalosCodaVoce[] {
    const { voci, inPausa } = statoCodaR4(stato)
    return voci.filter((v): v is VoceCodaR4 & { id: string } => typeof v.id === 'string' && v.id !== '' && (inPausa || !eInRitardo(v.origine)))
        .map((v) => ({
            id: v.id, testo: testoDellaVoce(v, { sessioneId, lingua }), creataAlle: ora, modificabile: !v.origine,
            ...(eInRitardo(v.origine) ? { toglibile: false } : {}),
        }))
}

/** L'azione della striscia (`descriviCoda`): a giro vivo la voce INDIRIZZA il giro (r4 la fa entrare come correzione), a giro fermo parte. */
export function azioneCodaR4(giroVivo: boolean): 'indirizza' | 'invia-ora' {
    return giroVivo ? 'indirizza' : 'invia-ora'
}

/**
 * ⛔ UI-113 (owner 29/10/2026 notte, «Come la riga del PC»): a chat ferma, con la coda non in pausa e fatta SOLO di risultati di agenti,
 * quei risultati non svegliano la chat (dopo uno Stop, contratto CONTRATTO-FERMA-TUTTE): partono col prossimo messaggio della persona.
 * Allora la riga sotto la coda lo dice, come la riga «Fermati N agenti» (PC `stopMenu.lineByYou`), invece di «Parte appena TALOS è libero».
 */
export function partonoColProssimoR4(stato: StatoCodaR4, giroVivo: boolean): boolean {
    return !giroVivo && !stato.inPausa && stato.voci.length > 0 && stato.voci.every((v) => v.origine === 'delega')
}
