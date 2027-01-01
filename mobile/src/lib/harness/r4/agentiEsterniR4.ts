/**
 * Righe 321 e 322 (owner 30/12/2026, «anche da cli e mobile, ovviamente nucleo condiviso»): Claude e Antigravity dal dispositivo.
 * I programmi ufficiali girano sul COMPUTER, con l'accesso che la persona ha fatto lì; il dispositivo associato li sceglie e li guarda
 * attraverso il collegamento. Qui non passa mai una chiave né un accesso, e nessun programma parte dal dispositivo.
 * Contratto: `GET /api/v1/external-agents` e l'evento `talos.agente-esterno`. In questo file solo nomi, frasi e lettura dei dati.
 */
import type { VoceAgenteEsternoR4 } from './agenteEsternoChiave'

const italiano = (lingua: string) => /^it(?:-|$)/iu.test(lingua)

/** Il nome per la persona; l'elenco si chiama «Agenti sul computer», mai un nome di funzione col marchio (termini di Anthropic). */
const NOMI: Readonly<Record<string, string>> = Object.freeze({
    claude: 'Claude', 'abbonamento-claude': 'Claude', antigravity: 'Antigravity',
})
const PREFISSO = 'esterno:'

/** «esterno:abbonamento-claude» → «Claude»; `null` se il modello non è di un agente sul computer. */
export function nomeAgenteEsternoR4(modello: unknown): string | null {
    if (typeof modello !== 'string' || !modello.trim().startsWith(PREFISSO)) return null
    const id = modello.trim().slice(PREFISSO.length)
    if (Object.hasOwn(NOMI, id)) return NOMI[id]!
    // un agente che questa versione dell'app non conosce: parole, mai l'identificativo grezzo
    const parole = id.replace(/[-_]+/gu, ' ').trim()
    return parole ? parole[0]!.toUpperCase() + parole.slice(1) : null
}

/** Il modello com'è, salvo quelli di un agente sul computer, che hanno il loro nome. */
export const modelloLeggibileR4 = (modello: string): string => nomeAgenteEsternoR4(modello) ?? modello

const TESTI = {
    it: {
        passato: 'TALOS ha passato il compito a {nome}, in cloud', passatoQui: 'TALOS ha passato il compito a {nome}',
        lavora: 'Lavora sul computer: lo trovi fra gli agenti della sessione.',
        // senza un esito dal computer la frase non lo inventa; {token} è vuoto o «, 18.204 token»
        finito: 'Il lavoro di {nome} è terminato{token}: l’esito è fra gli agenti della sessione.',
        finito_riuscito: '{nome} ha finito il compito{token}: la risposta è fra gli agenti della sessione.',
        finito_fallito: '{nome} non ha finito il compito{token}: il motivo è fra gli agenti della sessione.',
        finito_fermato: 'Il lavoro di {nome} è stato fermato{token}. Lo trovi fra gli agenti della sessione.',
        token: ', {n} token',
        programma: 'Il programma dell’agente',
        ESTERNO_SPENTO: '{nome} è spento. Accendilo sul computer, nelle impostazioni di TALOS, poi riprova.',
        ESTERNO_ASSENTE: '{nome} non è installato sul computer. Installalo lì, poi riprova.',
        ESTERNO_LOGIN: '{nome} chiede l’accesso. Apri il suo programma sul computer, accedi, poi riprova.',
        ESTERNO_LOGIN_claude: 'Claude chiede l’accesso. Sul computer apri un terminale, scrivi claude e accedi con /login, poi riprova.',
        ESTERNO_LOGIN_antigravity: 'Antigravity chiede l’accesso. Sul computer apri un terminale, scrivi agy login e accedi col tuo account Google, poi riprova.',
        ESTERNO_LIMITE: '{nome} ha raggiunto il limite del tuo piano. Aspetta che si azzeri o scegli un altro modello.',
        ESTERNO_VERSIONE: 'La versione di {nome} sul computer è troppo vecchia. Aggiornala lì, poi riprova.',
        ESTERNO_CONTESTO: '{nome} non può lavorare su questa richiesta. Controlla che la cartella sia fidata, manda solo testo o scegli un altro modello.',
        ESTERNO_AVVIO: '{nome} non è partito sul computer. Aprilo lì una volta per controllare che funzioni, poi riprova.',
        ESTERNO_TIMEOUT: '{nome} non ha risposto in tempo. Riprova o scegli un altro modello.',
        ESTERNO_ANNULLATO: '{nome} è stato fermato. Manda di nuovo la richiesta per ricominciare.',
        ESTERNO_DISPOSITIVO: '{nome} non può lavorare qui dal dispositivo, perché alcune cartelle sono bloccate per i dispositivi. Usa il computer.',
        ESTERNO_MODO: '{nome} non chiedeva il permesso prima di agire, quindi TALOS l’ha fermato. Aggiornalo sul computer, poi riprova.',
        ESTERNO_SENZA_PERMESSO: '{nome} ha agito senza chiedere il permesso, quindi TALOS l’ha fermato. Controlla sul computer che cosa ha cambiato e le regole nelle sue impostazioni.',
        ESTERNO_ALTRO: '{nome} si è fermato sul computer prima di finire. Riprova; se succede ancora, aggiornalo sul computer.',
    },
    en: {
        passato: 'TALOS handed the task to {nome}, in the cloud', passatoQui: 'TALOS handed the task to {nome}',
        lavora: 'It works on the computer: you’ll find it among the session’s agents.',
        finito: '{nome}’s work is over{token}: the outcome is among the session’s agents.',
        finito_riuscito: '{nome} finished the task{token}: the answer is among the session’s agents.',
        finito_fallito: '{nome} did not finish the task{token}: the reason is among the session’s agents.',
        finito_fermato: '{nome}’s work was stopped{token}. You’ll find it among the session’s agents.',
        token: ', {n} tokens',
        programma: 'The agent’s program',
        ESTERNO_SPENTO: '{nome} is off. Turn it on from the computer, in the TALOS settings, then try again.',
        ESTERNO_ASSENTE: '{nome} is not installed on the computer. Install it there, then try again.',
        ESTERNO_LOGIN: '{nome} needs you to sign in. Open its program on the computer, sign in, then try again.',
        ESTERNO_LOGIN_claude: 'Claude needs you to sign in. On the computer open a terminal, type claude and sign in with /login, then try again.',
        ESTERNO_LOGIN_antigravity: 'Antigravity needs you to sign in. On the computer open a terminal, type agy login and sign in with your Google account, then try again.',
        ESTERNO_LIMITE: '{nome} has reached the limit of your plan. Wait for it to reset or choose another model.',
        ESTERNO_VERSIONE: 'The version of {nome} on the computer is too old. Update it there, then try again.',
        ESTERNO_CONTESTO: '{nome} can’t work on this request. Check that the folder is trusted, send only text or choose another model.',
        ESTERNO_AVVIO: '{nome} didn’t start on the computer. Open it there once to check that it works, then try again.',
        ESTERNO_TIMEOUT: '{nome} didn’t answer in time. Try again or choose another model.',
        ESTERNO_ANNULLATO: '{nome} was stopped. Send the request again to start over.',
        ESTERNO_DISPOSITIVO: '{nome} can’t work here from the device, because some folders are blocked for devices. Use the computer.',
        ESTERNO_MODO: '{nome} was not asking before acting, so TALOS stopped it. Update it on the computer, then try again.',
        ESTERNO_SENZA_PERMESSO: '{nome} acted without asking for permission, so TALOS stopped it. On the computer, check what it changed and the rules in its settings.',
        ESTERNO_ALTRO: '{nome} stopped on the computer before finishing. Try again; if it happens again, update it on the computer.',
    },
} as const
type Chiave = keyof typeof TESTI.it

function testo(chiave: Chiave, lingua: string, valori: Record<string, string> = {}): string {
    return TESTI[italiano(lingua) ? 'it' : 'en'][chiave].replace(/\{(\w+)\}/gu, (tutto, k: string) => valori[k] ?? tutto)
}

/** Di quale agente parla un errore: dal parametro del computer, altrimenti dalle sue parole; `null` se non lo dice. */
function agenteDellErrore(errore: { message?: string; params?: Record<string, unknown> }): string | null {
    const detto = [errore.params?.agente, errore.params?.nome, errore.message].filter((x) => typeof x === 'string').join(' ')
    return /antigravity/iu.test(detto) ? 'antigravity' : /claude/iu.test(detto) ? 'claude' : null
}

/** La frase di un codice `ESTERNO_*`, che dice cosa fare; `null` per ogni altro codice (lo dicono le tabelle di sempre). */
export function fraseErroreEsternoR4(errore: { code?: string; message?: string; params?: Record<string, unknown> }, lingua: string): string | null {
    const code = errore.code ?? ''
    if (!code.startsWith('ESTERNO_')) return null
    const agente = agenteDellErrore(errore)
    const nome = agente ? NOMI[agente]! : testo('programma', lingua)
    const precisa = `${code}_${agente ?? ''}`
    const chiave = [precisa, code].find((k) => Object.hasOwn(TESTI.it, k)) ?? 'ESTERNO_ALTRO'
    return testo(chiave as Chiave, lingua, { nome })
}

/** I token come li manda il computer, `{ingresso, uscita}` (la forma degli agenti in cloud), o già sommati; `null` se non li dice. */
function tokenTotali(grezzo: unknown): number | null {
    const g = grezzo as { ingresso?: unknown; uscita?: unknown } | null | undefined
    const totale = typeof grezzo === 'number' ? grezzo : typeof g?.ingresso === 'number' && typeof g.uscita === 'number' ? g.ingresso + g.uscita : null
    return totale !== null && Number.isSafeInteger(totale) && totale > 0 ? totale : null
}

const ESITI = ['riuscito', 'fallito', 'fermato'] as const
const ID_SESSIONE = /^(?!\.+$)[A-Za-z0-9._:-]{1,200}$/u

/** L'evento `talos.agente-esterno` della madre; `null` se è un altro evento o se è storto. */
export function voceAgenteEsternoR4(evento: unknown): VoceAgenteEsternoR4 | null {
    const e = evento as { type?: unknown; name?: unknown; value?: unknown } | null
    if (!e || typeof e !== 'object' || e.type !== 'CUSTOM' || e.name !== 'talos.agente-esterno') return null
    const v = e.value as Record<string, unknown> | null
    if (!v || typeof v !== 'object' || (v.fase !== 'avvio' && v.fase !== 'fine')) return null
    if (typeof v.sessioneFiglia !== 'string' || !ID_SESSIONE.test(v.sessioneFiglia)) return null
    const agente = typeof v.agente === 'string' ? v.agente : ''
    const nome = Object.hasOwn(NOMI, agente) ? NOMI[agente]! : typeof v.nome === 'string' ? v.nome.replace(/[\p{C}\s]+/gu, ' ').trim().slice(0, 60) : ''
    if (!nome) return null
    const esito = v.fase === 'fine' ? ESITI.find((x) => x === v.esito) ?? null : null
    return { fase: v.fase, agente, nome, inCloud: v.inCloud === true, token: tokenTotali(v.token), esito, sessioneFiglia: v.sessioneFiglia }
}

/** Le due righe della chat: chi ha il compito, e a che punto è. */
export function righeAgenteEsternoR4(voce: VoceAgenteEsternoR4, lingua: string): { cosa: string; stato: string } {
    const nome = voce.nome
    const token = voce.token === null ? '' : testo('token', lingua, { n: new Intl.NumberFormat(italiano(lingua) ? 'it-IT' : 'en-US', { useGrouping: true }).format(voce.token) })
    return {
        cosa: testo(voce.inCloud ? 'passato' : 'passatoQui', lingua, { nome }),
        stato: voce.fase === 'avvio' ? testo('lavora', lingua)
            : testo(voce.esito ? `finito_${voce.esito}` : 'finito', lingua, { nome, token }),
    }
}
