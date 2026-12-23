import type { TalosMobileHttpTransport } from '@/lib/chat/httpTransport'
import type { ChatCompletionResult } from '@/stores/chat'
import { TalosMobileProviderError } from '@/lib/chat/providerErrors'
import { classificaErroreFornitore } from '@/lib/kernel/compattazione'
import { talosAttrezziPerLaFinestra } from '@/lib/tools/finestraPiccola'
import { creaFinestraMotoriEsterni } from '../../../../harness-ui/src/finestra-motori-esterni.mjs'

/*
 * Giudice, 20/12/2026: la finestra VERA di un modello di Ollama, letta col modulo del PC (`/api/ps`, poi `num_ctx` di `/api/show`),
 * nessuna seconda copia. Non dichiarata ⇒ `null`: mai un numero inventato. `num_ctx` non si manda mai: cambierebbe la memoria usata
 * sul computer della persona. Ollama dice la finestra solo a modello caricato: finché non si sa, si rilegge a ogni uso.
 * Caricato a richiesta, solo con Ollama.
 */
let tenuto: { endpoint: string | null, transport: TalosMobileHttpTransport, lettore: ReturnType<typeof creaFinestraMotoriEsterni> } | null = null
function lettoreDi(endpoint: string | null, transport: TalosMobileHttpTransport) {
    if (tenuto?.endpoint !== endpoint || tenuto?.transport !== transport) {
        const fetchImpl = async (url: string, { method = 'GET', headers, body }: RequestInit = {}) => {
            const { status, data } = await transport.request({ method: method as 'GET' | 'POST', url, headers: headers as Record<string, string>, connectTimeout: 3_000, readTimeout: 3_000, ...(body ? { data: JSON.parse(String(body)) } : {}) })
            return { ok: status >= 200 && status < 300, text: async () => typeof data === 'string' ? data : JSON.stringify(data) }
        }
        tenuto = { endpoint, transport, lettore: creaFinestraMotoriEsterni({ baseUrlFn: () => endpoint, fetchImpl: fetchImpl as unknown as typeof fetch }) }
    }
    return tenuto!.lettore
}

/** La finestra nota, o letta adesso se non si è mai vista; `null` se Ollama non la dice. */
export async function talosFinestraOllama(modello: string, endpoint: string | null, transport: TalosMobileHttpTransport): Promise<number | null> {
    const lettore = lettoreDi(endpoint, transport)
    return lettore.get(`ollama:${modello}`) ?? await lettore.rinfresca(`ollama:${modello}`)
}

/**
 * Una richiesta a Ollama. Il rifiuto «non entra» arriva a modello caricato, quando la finestra si può leggere: con una finestra piccola
 * si ritenta UNA volta con gli attrezzi in forma corta (la forma corta di una forma corta è lei stessa); se non basta, il rifiuto porta
 * i numeri come quello del motore del telefono, e lo store riassume o lo dice. Finestra non dichiarata ⇒ il rifiuto com'è.
 */
export async function talosRichiestaAOllama<T extends { name: string, description: string }>(modello: string, endpoint: string | null, transport: TalosMobileHttpTransport,
    attrezzi: T[], invia: (attrezzi: T[]) => Promise<ChatCompletionResult>, stima: (attrezzi: T[]) => number): Promise<ChatCompletionResult> {
    try {
        return await invia(attrezzi)
    } catch (errore) {
        const finestra = classificaErroreFornitore(errore) === 'contesto-pieno' ? await lettoreDi(endpoint, transport).rinfresca(`ollama:${modello}`) : null
        if (finestra === null) throw errore
        const corti = talosAttrezziPerLaFinestra(attrezzi, finestra)
        if (corti.some((attrezzo, i) => attrezzo.description !== attrezzi[i]!.description)) return talosRichiestaAOllama(modello, endpoint, transport, corti, invia, stima)
        const contati = Number(/request \((\d+) tokens\)/.exec((errore as Error).message)?.[1])
        throw new TalosMobileProviderError({ provider: 'ollama', operation: 'complete', message: 'TALOS_LOCAL_PROMPT_TOO_LONG', uiMessageKey: 'models.localPromptTooLongMeasured',
            uiMessageParameters: { required: String(contati || Math.max(finestra + 1, stima(attrezzi))), available: String(finestra) } })
    }
}
