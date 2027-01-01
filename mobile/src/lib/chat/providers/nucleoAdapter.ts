/**
 * One adapter for every provider the registry of the computer has and the chat of the phone did not (Z.AI, Groq, Mistral, xAI…).
 * The engine inside the app speaks to the provider with the same transports as the computer: here there is no address and no dialect.
 *
 *   POST /api/v1/chat-turns               {turnId, model, messages, tools?, reasoning?}   ->  202
 *   GET  /api/v1/chat-turns/{id}/events   `?after=` resumes after a drop
 *   POST /api/v1/chat-turns/{id}/stop
 *
 * Rules: a turn is posted ONCE (when the answer to the POST is lost, its events are followed instead); tools are only declared, the
 * phone runs them with its own permissions; the key travels by `sincronizzaFornitoreR4` and never with the turn.
 */
import type { TalosMobileProviderId } from '@/components/chat/mobileChatTypes'
import { modelloDelNucleo, riserveDelNucleo } from '@/lib/chat/modelliDelNucleo'
import { nucleoInPreparazione } from '@/lib/chat/nucleoInPreparazione'
import { mentreUsaR4 } from '@/lib/harness/r4/usoR4'
import type {
    TalosMobileCompletionInput,
    TalosMobileCompletionResult,
    TalosMobileProviderAdapter,
    TalosMobileProviderCatalog,
    TalosMobileProviderCredential,
    TalosProviderStreamHandlers,
} from '@/lib/chat/providerContracts'
import {
    emptyProviderResponse,
    requireProviderApiKey,
    TalosMobileProviderError,
    type TalosMobileProviderOperation,
} from '@/lib/chat/providerErrors'
import { talosCreaBozzeAttrezzi } from '@/lib/chat/providers/bozzeAttrezzi'
import { leggiLaChiave } from '@/lib/chat/providers/letturaChiave'
import { fraseNucleo, qualeFrase, type ErroreDelNucleo, type FraseNucleo } from '@/lib/chat/providers/nucleoTesti'
import { compatibleCompletionData } from '@/lib/chat/providers/openAiCompatibleAdapter'
import { talosFlatUsage } from '@/lib/chat/providers/usage'
import { RIMANDO } from '@/lib/chat/rimandoNucleo'
import { talosClienteR4, type TalosR4ClientePonte } from '@/lib/harness/r4/clienteR4'
import { leggiFlussoSse } from '@/lib/harness/r4/eventiR4'
import { fornitoreDelTelefonoR4, nomeDelFornitoreR4 } from '@/lib/harness/r4/fornitoriR4'
import { messaggioErroreModelloR4, ragionamentoR4, sincronizzaFornitoreR4 } from '@/lib/harness/r4/modelloR4'
import { talosR4Pronto } from '@/lib/harness/terminalePonte'
import { talosCurrentLocale } from '@/i18n'
import { classificaErroreFornitore } from '@/lib/kernel/compattazione'
import { getProviderKey } from '@/services/secureKeyStore'

const ROTTA = '/api/v1/chat-turns'
const ATTESA_PORTA_MS = 500
const TENTATIVI_PORTA = 40
/** Pauses between two attempts to follow the same turn again: reading again never generates again. */
const RIPRESE_MS = [250, 1_000, 2_000, 4_000, 8_000]

type Dati = Record<string, unknown>
type Dorme = (ms: number) => Promise<void>

const testo = (v: unknown): string => (typeof v === 'string' ? v : '')
const numero = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null)
const fermato = (): Error => Object.assign(new Error('Aborted'), { name: 'AbortError' })

/** A refusal of the engine itself: HTTP status and the code of its envelope. */
function rifiutoDellaBusta(stato: number, corpo: string): ErroreDelNucleo {
    let code = `HTTP_${stato}`
    let message = `HTTP ${stato}`
    try {
        const errore = (JSON.parse(corpo) as { error?: { code?: unknown, message?: unknown } }).error
        if (typeof errore?.code === 'string') { code = errore.code; message = testo(errore.message) || code }
    } catch { /* the status stays */ }
    return { code, message }
}

/** Reads the events of one turn and keeps what they said across the drops: `segui` may be called again and never reads an event twice. */
function lettoreDelGiro(cliente: TalosR4ClientePonte, base: string, handlers: Partial<TalosProviderStreamHandlers>) {
    const { signal } = handlers
    const bozze = talosCreaBozzeAttrezzi(handlers.onBozzeAttrezzi)
    const caratteri = new Map<number, number>()
    const esito = { text: '', reasoning: '', usage: null as Record<string, number> | null, calls: [] as Dati[], replay: null as unknown }
    let ultimo = 0
    let resto = ''
    let fine: Dati | null = null

    const applica = (d: Dati): void => {
        const seq = numero(d.seq)
        if (seq !== null) {
            if (seq <= ultimo) return // already read before the drop
            ultimo = seq
        }
        if (d.type === 'text') { esito.text += testo(d.delta); handlers.onChunk?.(testo(d.delta)) }
        else if (d.type === 'reasoning') { esito.reasoning += testo(d.delta); handlers.onReasoning?.(testo(d.delta)) }
        else if (d.type === 'tool_draft') {
            const indice = numero(d.index) ?? 0
            const totale = numero(d.characters) ?? 0
            bozze.annota(indice, testo(d.name) || undefined, totale - (caratteri.get(indice) ?? 0))
            caratteri.set(indice, totale)
        } else if (d.type === 'tool_calls') esito.calls = Array.isArray(d.calls) ? d.calls as Dati[] : []
        // a cost the provider did not declare arrives as null, and the numbers-only filter leaves it out: «not available», never zero
        else if (d.type === 'usage') { const { seq: _seq, type: _type, ...uso } = d; esito.usage = talosFlatUsage(uso) }
        else if (d.type === 'done' || d.type === 'error') fine = d
    }
    const leggi = (pezzo: string): void => {
        resto += pezzo
        const taglio = resto.lastIndexOf('\n\n')
        if (taglio < 0) return
        const interi = resto.slice(0, taglio)
        resto = resto.slice(taglio + 2)
        for (const evento of leggiFlussoSse(interi)) if (!fine) applica(evento.dati)
    }

    /** Follows the turn until the stream closes. `null`: closed or dropped; otherwise the HTTP status of the refusal. */
    const segui = async (): Promise<number | null> => {
        const id = crypto.randomUUID()
        resto = ''
        let chiuso: (stato: number | null) => void = () => {}
        const attesa = new Promise<number | null>((fatto) => { chiuso = fatto })
        const mio = (f: (d: Dati) => void) => (d: Dati) => { if (d.id === id) f(d) }
        const ferma = (): void => chiuso(null)
        const ascolti: Array<{ remove(): Promise<void> }> = []
        try {
            ascolti.push(await cliente.addListener('r4Pezzo', mio((d) => { leggi(testo(d.testo)); if (fine) chiuso(null) })))
            ascolti.push(await cliente.addListener('r4Fine', mio(() => chiuso(null))))
            ascolti.push(await cliente.addListener('r4Errore', mio((d) => chiuso(Number(/^HTTP (\d+)$/u.exec(testo(d.motivo))?.[1]) || null))))
            if (signal?.aborted) return null
            signal?.addEventListener('abort', ferma, { once: true })
            await cliente.apriFlusso({ id, percorso: `${base}/events${ultimo ? `?after=${ultimo}` : ''}` })
            return await attesa
        } catch {
            return null
        } finally {
            signal?.removeEventListener('abort', ferma)
            await cliente.chiudiFlusso({ id }).catch(() => {})
            await Promise.all(ascolti.map((a) => a.remove().catch(() => {})))
        }
    }

    return { esito, segui, ultimo: (): number => ultimo, fine: (): Dati | null => fine }
}

export function nucleoAdapter(
    provider: TalosMobileProviderId,
    { dorme = (ms: number) => new Promise<void>((fatto) => { setTimeout(fatto, ms) }) }: { dorme?: Dorme } = {},
): TalosMobileProviderAdapter {
    if (!fornitoreDelTelefonoR4(provider)?.chiave) {
        throw new TalosMobileProviderError({
            provider: 'openai', operation: 'complete', message: 'TALOS_PROVIDER_UNSUPPORTED',
            uiMessageKey: 'models.providerUnsupported', uiMessageParameters: { provider },
        })
    }
    /** A stream that failed: the router then asks for the whole answer with the same input, and that would be a second generation. */
    const falliti = new WeakMap<TalosMobileCompletionInput, unknown>()

    const conLaFrase = (operation: TalosMobileProviderOperation, frase: FraseNucleo, code: string, status?: number, valori: Record<string, string> = {}): TalosMobileProviderError => {
        const lingua = talosCurrentLocale()
        return new TalosMobileProviderError({
            provider, operation, code, ...(status === undefined ? {} : { status }),
            message: fraseNucleo(frase, lingua, { provider: nomeDelFornitoreR4(provider, lingua) ?? provider, ...valori }),
        })
    }

    const errore = (operation: TalosMobileProviderOperation, e: ErroreDelNucleo, chiave: string): TalosMobileProviderError => {
        const message = chiave ? e.message.replaceAll(chiave, '***') : e.message
        const status = numero(e.status) ?? undefined
        const pieno = classificaErroreFornitore({ message, code: e.code, status }) === 'contesto-pieno'
        const frase = qualeFrase({ ...e, message }, pieno)
        // the store recognises a full context by its code, whatever language the sentence is in
        const code = frase === 'contesto' ? 'CONTEXT_LENGTH_EXCEEDED' : e.code
        if (frase) return conLaFrase(operation, frase, code, status, { seconds: String(Math.ceil((e.retryAfterMs ?? 0) / 1_000)) })
        const parole = messaggioErroreModelloR4({ code: e.code, message }, talosCurrentLocale())
        return parole === message
            ? conLaFrase(operation, 'generico', code, status, { detail: message })
            : new TalosMobileProviderError({ provider, operation, code, message: parole, ...(status === undefined ? {} : { status }) })
    }

    /** Engine on, port open, key delivered, route present. Nothing has gone to the provider yet. */
    async function prepara(
        operation: TalosMobileProviderOperation,
        credential: TalosMobileProviderCredential,
        signal?: AbortSignal,
    ): Promise<{ cliente: TalosR4ClientePonte, chiave: string }> {
        let chiave = requireProviderApiKey(provider, operation, credential)
        // read again at the moment of each delivery: starting the engine takes seconds, and the person may remove or replace the key.
        // A caller that passes only a string (screen pilot, forge, «improve») gets the same: here, once for all of them
        const rileggiChiave = credential.rileggiChiave ?? (() => getProviderKey(provider))
        const daConsegnare = async (): Promise<string | null> => {
            const letta = await leggiLaChiave(provider, operation, rileggiChiave)
            chiave = letta ?? chiave
            return letta
        }
        // a list read in the background says nothing in the chat: another provider may be answering there
        if (operation === 'complete') nucleoInPreparazione.value = provider
        try {
            if (!await talosR4Pronto()) throw conLaFrase(operation, 'assente', 'TALOS_NUCLEO_ASSENTE')
            const cliente = talosClienteR4()
            for (let tentativo = 1; ; tentativo += 1) {
                if (signal?.aborted) throw fermato()
                let consegnata: boolean
                try {
                    consegnata = await sincronizzaFornitoreR4(cliente, provider, { chiave: daConsegnare, indirizzo: null })
                } catch (guasto) {
                    if (guasto instanceof TalosMobileProviderError) throw guasto // it already says it in clear words
                    const e = guasto as { message?: unknown, code?: unknown }
                    if (e.message !== 'TALOS_R4_IRRAGGIUNGIBILE') {
                        throw errore(operation, { code: testo(e.code) || 'TALOS_NUCLEO', message: testo(e.message) }, chiave)
                    }
                    if (tentativo >= TENTATIVI_PORTA) throw conLaFrase(operation, 'spento', 'TALOS_R4_IRRAGGIUNGIBILE')
                    await dorme(ATTESA_PORTA_MS)
                    continue
                }
                // removed meanwhile: the same clear sentence as a key that was never there
                if (!consegnata) requireProviderApiKey(provider, operation, { apiKey: null })
                break
            }
            // an empty request starts nothing: an engine that has the route refuses it (400), an older one does not know it (404)
            const prova = await cliente.richiesta({ metodo: 'POST', percorso: ROTTA, corpo: '{}' })
                .catch(() => { throw conLaFrase(operation, 'spento', 'TALOS_R4_IRRAGGIUNGIBILE') })
            if ([404, 405, 503].includes(prova.stato)) throw conLaFrase(operation, 'vecchio', 'TALOS_NUCLEO_SENZA_CHAT')
            return { cliente, chiave }
        } finally {
            if (operation === 'complete' && nucleoInPreparazione.value === provider) nucleoInPreparazione.value = null
        }
    }

    function corpoDelGiro(turnId: string, input: TalosMobileCompletionInput): string {
        // only the shape of the messages and of the tools is taken from here: the address and the dialect are the engine's
        const dati = compatibleCompletionData({ provider: provider as 'deepseek', baseUrl: '', metadata: 'basic' }, input, true) as Dati
        const messages = dati.messages as Dati[]
        // one message per assistant turn, in order: each one takes back its own opaque reasoning, only if this same provider wrote it
        const delModello = input.turns.filter((turno) => turno.role === 'assistant')
        messages.filter((m) => m.role === 'assistant').forEach((messaggio, i) => {
            const blocco = (delModello[i]?.providerBlocks as Dati[] | undefined)?.find((b) => b?.type === RIMANDO && b.provider === provider)
            if (blocco?.replay && typeof blocco.replay === 'object') Object.assign(messaggio, blocco.replay)
        })
        const livelli = input.model.reasoning?.supportedEfforts ?? []
        return JSON.stringify({
            turnId, model: `${provider}:${input.model.id}`, messages,
            ...(Array.isArray(dati.tools) ? { tools: dati.tools } : {}),
            ...(livelli.length ? { reasoning: ragionamentoR4(input.effort) } : {}),
        })
    }

    /** The engine does not rest until the turn is over, the pauses between one connection and the next included. */
    const genera = (...turno: Parameters<typeof unGiro>): Promise<TalosMobileCompletionResult> => mentreUsaR4(() => unGiro(...turno))

    async function unGiro(
        input: TalosMobileCompletionInput,
        credential: TalosMobileProviderCredential,
        handlers: Partial<TalosProviderStreamHandlers>,
    ): Promise<TalosMobileCompletionResult> {
        const { signal } = handlers
        // Stop answers at once also while the engine is still starting
        const fermo = new Promise<never>((_, no) => { signal?.addEventListener('abort', () => no(fermato()), { once: true }) })
        const { cliente, chiave } = await Promise.race([prepara('complete', credential, signal), fermo])
        if (signal?.aborted) throw fermato()

        const turnId = crypto.randomUUID()
        const base = `${ROTTA}/${turnId}`
        const lettore = lettoreDelGiro(cliente, base, handlers)
        const { esito } = lettore

        let consegnato = true
        const inizio = await cliente.richiesta({ metodo: 'POST', percorso: ROTTA, corpo: corpoDelGiro(turnId, input) })
            .catch(() => { consegnato = false; return null })
        if (inizio && inizio.stato !== 202) throw errore('complete', rifiutoDellaBusta(inizio.stato, inizio.corpo), chiave)

        for (let giro = 0; !lettore.fine() && !signal?.aborted; giro += 1) {
            const prima = lettore.ultimo()
            const stato = await lettore.segui()
            if (lettore.fine() || signal?.aborted) break
            if (lettore.ultimo() > prima) giro = 0
            // the engine no longer knows this turn: nobody can say how it ended, and only the person may ask again
            if (stato === 404 || stato === 410 || giro >= RIPRESE_MS.length) break
            // Stop does not wait for the pause to end: the race is lost at once and the stop leaves below
            await Promise.race([dorme(RIPRESE_MS[giro]), fermo]).catch(() => {})
        }
        if (signal?.aborted) {
            void cliente.richiesta({ metodo: 'POST', percorso: `${base}/stop`, corpo: '{}' }).catch(() => {})
            throw fermato()
        }
        const chiusura = lettore.fine()
        if (!chiusura) throw errore('complete', { code: consegnato ? 'CHAT_TURN_LOST' : 'CHAT_TURN_UNKNOWN', message: '', uncertain: true }, chiave)
        if (chiusura.type === 'error') {
            throw errore('complete', {
                code: testo(chiusura.code) || 'PROVIDER_REQUEST_ERROR', message: testo(chiusura.message),
                status: numero(chiusura.status), retryAfterMs: numero(chiusura.retryAfterMs), uncertain: chiusura.uncertain === true,
            }, chiave)
        }
        const finishReason = testo(chiusura.finishReason) || null
        const toolCalls = esito.calls.flatMap((c) => {
            const f = c.function as Dati | undefined
            return testo(f?.name) ? [{ id: testo(c.id), name: testo(f?.name), arguments: testo(f?.arguments) }] : []
        })
        if (!esito.text.trim() && !toolCalls.length) {
            if (chiusura.refused) throw conLaFrase('complete', 'rifiuto', 'TALOS_MODEL_REFUSED')
            throw emptyProviderResponse(provider, 'complete', finishReason)
        }
        return {
            text: esito.text, model: input.model.id, finishReason, usage: esito.usage,
            ...(esito.reasoning ? { reasoning: esito.reasoning } : {}),
            ...(toolCalls.length ? { toolCalls } : {}),
            ...(chiusura.replay ? { providerBlocks: [{ type: RIMANDO, provider, replay: chiusura.replay }] } : {}),
        }
    }

    return {
        provider,
        requiresSecret: true,
        requiresEndpoint: false,
        async listModels(credential): Promise<TalosMobileProviderCatalog> {
            const { cliente, chiave } = await prepara('list_models', credential)
            const risposta = await cliente.richiesta({ metodo: 'GET', percorso: `/api/v1/providers/${provider}/models` })
                .catch(() => { throw conLaFrase('list_models', 'spento', 'TALOS_R4_IRRAGGIUNGIBILE') })
            // 404 on purpose for a provider without a catalog: its models are those of the registry
            if (risposta.stato === 404) return { provider, models: riserveDelNucleo(provider) }
            if (risposta.stato < 200 || risposta.stato >= 300) throw errore('list_models', rifiutoDellaBusta(risposta.stato, risposta.corpo), chiave)
            const elenco = (JSON.parse(risposta.corpo) as { data?: { modelli?: unknown } }).data?.modelli
            const modelli = (Array.isArray(elenco) ? elenco : []).flatMap((v) => modelloDelNucleo(provider, v) ?? [])
            return { provider, models: modelli.length ? modelli : riserveDelNucleo(provider) }
        },
        async complete(input, credential) {
            if (falliti.has(input)) throw falliti.get(input)
            return genera(input, credential, {})
        },
        async streamComplete(input, credential, handlers) {
            try {
                return await genera(input, credential, handlers)
            } catch (guasto) {
                falliti.set(input, guasto)
                throw guasto
            }
        },
    }
}
