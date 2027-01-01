import { afterEach, describe, expect, it, vi } from 'vitest'
import { effectScope, nextTick } from 'vue'
import type { TalosR4ClientePonte } from '@/lib/harness/r4/clienteR4'
import { useConversazioneR4 } from '@/composables/useConversazioneR4'
import testiDelServer from '@/lib/harness/r4/testi/server-r4.json'

/**
 * Riga 156: a turn of the Codice screen that ends with a provider error showed the server's raw English text, while the PC says the
 * right sentence. Every case goes through the real path of the screen (`useConversazioneR4` → `eventiR4` → the row of the error card).
 */
let lingua = 'it'
vi.mock('@/i18n', async (originale) => ({ ...(await originale<typeof import('@/i18n')>()), talosCurrentLocale: () => lingua }))

type Ascoltatore = (dati: Record<string, unknown>) => void
let scope = effectScope()
afterEach(() => { scope.stop(); scope = effectScope(); lingua = 'it' })

interface Carta { layer: string; code: string; message: string; dettaglio?: string }
async function cartaDi(errore: Record<string, unknown>, inLingua = 'it'): Promise<Carta> {
    lingua = inLingua
    const ascoltatori: Record<string, Ascoltatore[]> = {}
    let flusso = ''
    const ponte: TalosR4ClientePonte = {
        richiesta: async () => ({ stato: 200, corpo: '{"ok":true,"data":{"sessionId":"s1"}}' }),
        apriFlusso: async (f) => { flusso = f.id },
        chiudiFlusso: async () => {},
        addListener: async (evento, ascoltatore) => { (ascoltatori[evento] ??= []).push(ascoltatore); return { remove: async () => {} } },
    }
    const conv = scope.run(() => useConversazioneR4({ cliente: ponte, cartella: '/w', sessioneId: 's1', attesaRiapertura: () => 0 }))!
    await conv.apri()
    const eventi = [
        { type: 'RunStarted', runId: 'g', input: { consegna: 'fai' }, timestamp: 1792045692189, _sequenza: 1 },
        { type: 'RunError', runId: 'g', timestamp: 1792045692406, _sequenza: 2, ...errore },
    ]
    for (const e of eventi) for (const a of ascoltatori['r4Pezzo'] ?? []) a({ id: flusso, testo: `data: ${JSON.stringify(e)}\n\n` })
    await nextTick()
    const riga = conv.messaggi.value.at(-1)!
    const carta = riga.metadata.chat_error as Carta
    expect(riga.content).toBe(carta.message)
    return carta
}

const VUOTA = 'The model answered with neither text nor tools (3 times in a row; provider reason: STOP).'
/** One row for each family that arrived raw: the event as the core sends it, the sentence in Italian, the sentence in English. */
const FAMIGLIE: [string, Record<string, unknown>, string, string][] = [
    ['modello non disponibile', { code: 'PROVIDER_MODEL_UNAVAILABLE', classe: 'modello-non-disponibile', message: 'The provider no longer offers this model to this account: choose another model.' },
        'Il fornitore non offre più questo modello al tuo account. Il modello è stato ritirato', 'The provider no longer offers this model to your account. The model was retired'],
    ['tutti esclusi', { code: 'OPENROUTER_ALL_PROVIDERS_EXCLUDED', classe: 'tutti-esclusi', message: 'Every provider of this model is in your excluded list on OpenRouter.' },
        'Su OpenRouter non resta nessun fornitore per questo modello.', 'OpenRouter has no provider left for this model.'],
    ['restrizione del conto', { code: 'OPENROUTER_GUARDRAIL_BLOCKED', message: 'A guardrail on your OpenRouter account blocks every provider of this model.' },
        'Il tuo account OpenRouter non consente questo modello.', 'Your OpenRouter account does not allow this model.'],
    ['chiave mancante', { code: 'PROVIDER_KEY_MISSING', message: 'The key for Z.AI is missing: enter it in Model Lab → Providers.' },
        'Manca la chiave per Z.AI. Il modello scelto passa da un fornitore che vuole una chiave, e su questo dispositivo', 'The key for Z.AI is missing. The chosen model goes through a provider that needs a key, and there is none connected on this device.'],
    ['motore locale assente', { code: 'LOCAL_RUNTIME_NOT_CONFIGURED', message: 'Local engine not configured' },
        'Il motore dei modelli locali non c’è su questo dispositivo.', 'The local models engine is not on this device.'],
    ['contesto pieno', { code: 'internal-error', message: 'This endpoint\'s maximum context length exceeded: 131072 tokens (context_length_exceeded)' },
        'La conversazione non entra nella finestra del modello.', 'The conversation does not fit in the model’s window.'],
    ['risposta vuota dopo i tentativi', { code: 'PROVIDER_EMPTY_RESPONSE', message: VUOTA },
        'Il modello ha risposto senza testo e senza strumenti, anche dopo che TALOS gli ha chiesto di continuare e ha riprovato. Il fornitore ha chiuso la risposta con il motivo «STOP».',
        'The model answered with no text and no tools, even after TALOS asked it to continue and tried again. The provider closed the response with the reason “STOP”.'],
    ['risposta vuota', { code: 'fermato', message: '⛔ generation stopped without an answer and without exhausting the turns.' },
        'Il modello ha chiuso il turno senza dire niente', 'The model ended the turn without saying anything'],
    ['giri esauriti', { code: 'giri-esauriti', message: '⛔ turns exhausted: 5 of 5 used without closing the task. This is not a reasoning failure: a cap was reached.' },
        'L’invio ha usato tutte le richieste al modello che aveva, senza chiudere il compito.', 'This message used up the model requests it had, without finishing the task.'],
    ['risposta interrotta', { code: 'internal-error', classe: 'flusso-interrotto', message: 'terminated' },
        'La risposta del modello si è interrotta prima della fine.', 'The model’s response stopped before the end.'],
    ['credenziale rifiutata', { code: 'internal-error', classe: 'credenziale', message: 'Incorrect API key provided' },
        'Il fornitore ha rifiutato la chiave.', 'The provider rejected the key.'],
    ['credito', { code: 'internal-error', classe: 'credito', message: 'Payment needed' },
        'Il credito disponibile non copre questa richiesta.', 'The available credit does not cover this request.'],
    ['tetto della chiave', { code: 'internal-error', classe: 'limite-chiave', message: 'Key limit reached' },
        'Il limite di spesa della chiave è stato raggiunto.', 'The key’s spending limit has been reached.'],
    ['rete', { code: 'internal-error', message: 'fetch failed' },
        'Il collegamento con il modello si è interrotto.', 'The connection with the model was interrupted.'],
    ['traffico o credito', { code: 'internal-error', message: '429 Too Many Requests: rate limit exceeded' },
        'Il fornitore ha rifiutato la richiesta per limiti di traffico o di credito.', 'The provider rejected the request because of traffic or credit limits.'],
]

describe('the error of a turn, in the app language', () => {
    it.each(FAMIGLIE)('FDG-01 %s: the sentence in both languages, the original text in the details', async (_nome, errore, it, en) => {
        for (const [l, attesa] of [['it', it], ['en', en]]) {
            const carta = await cartaDi(errore, l)
            expect(carta.message.slice(0, attesa.length)).toBe(attesa)
            expect(carta.message).not.toMatch(/\{\w+\}|undefined|telefono|computer|\bserver\b|\bphone\b/u)
            expect(carta.code).toBe(errore.code)
            expect(carta.dettaglio).toBe(errore.message)
        }
    })

    it('FDG-02 a code nobody knows keeps the original text, without details; the class and the text rules do not invent a family', async () => {
        for (const errore of [{ code: 'TOOL_CRASH', message: 'Boom' }, { code: 'internal-error', classe: 'fornitore', message: 'Something odd happened' }, { message: 'Boom' }]) {
            const carta = await cartaDi(errore)
            expect(carta.message).toBe(errore.message)
            expect(carta.dettaglio).toBeUndefined()
        }
    })

    it('FDG-03 internal-error with the class «traffico» says the limit, whatever the text; the code wins over the class', async () => {
        expect((await cartaDi({ code: 'internal-error', classe: 'traffico', message: 'Slow down' })).message).toMatch(/^Il fornitore ha rifiutato la richiesta per limiti di traffico/u)
        expect((await cartaDi({ code: 'giri-esauriti', classe: 'traffico', message: 'x' })).message).toMatch(/^L’invio ha usato tutte le richieste/u)
        expect((await cartaDi({ code: 'internal-error', classe: 'credenziale', message: 'fetch failed' })).message).toMatch(/^Il fornitore ha rifiutato la chiave/u)
    })

    it('FDG-04 `messageChiave` always wins, over the code, the class and the text', async () => {
        const errore = { code: 'giri-esauriti', classe: 'traffico', messageChiave: 'server.providerOutcome.interrupted', message: 'HTTP 429 rate limit: the provider response was interrupted.' }
        const carta = await cartaDi(errore)
        expect(carta.message).toBe(testiDelServer.it['providerOutcome.interrupted'])
        expect(carta.message).not.toMatch(/limiti di traffico|tutte le richieste|HTTP 429/u)
        expect(carta.dettaglio).toBeUndefined()
    })

    it('FDG-05 an event without a code is told by its class or by its text', async () => {
        expect(await cartaDi({ message: 'connect ECONNREFUSED 10.0.0.2:443' })).toMatchObject({ code: 'RUN_ERROR', dettaglio: 'connect ECONNREFUSED 10.0.0.2:443' })
        expect((await cartaDi({ message: 'connect ECONNREFUSED 10.0.0.2:443' })).message).toMatch(/^Il collegamento con il modello si è interrotto/u)
        expect((await cartaDi({ classe: 'traffico', message: 'Slow down' })).message).toMatch(/limiti di traffico/u)
        expect((await cartaDi({ message: 'Too much traffic at the provider.' })).message).toBe('Troppo traffico presso il fornitore.')
    })

    it('FDG-06 what the phone already says is not replaced: the kernel sentence stays, in both languages, without details', async () => {
        const errore = { code: 'PROVIDER_REQUEST_ERROR', classe: 'traffico', message: 'Too much traffic at the provider.' }
        expect(await cartaDi(errore)).toEqual({ layer: 'provider', code: errore.code, message: 'Troppo traffico presso il fornitore.' })
        expect(await cartaDi(errore, 'en')).toEqual({ layer: 'provider', code: errore.code, message: errore.message })
    })

    it('FDG-07 the details never carry a key, and stay short', async () => {
        const chiave = `sk-proj-${'a1B2c3D4'.repeat(5)}`
        const carta = await cartaDi({ code: 'internal-error', classe: 'credenziale', message: `Incorrect API key provided: ${chiave}. ${'more words '.repeat(200)}` })
        expect(carta.dettaglio).toContain('Incorrect API key provided')
        expect(carta.dettaglio).not.toContain(chiave.slice(0, 20))
        expect(carta.dettaglio!.length).toBeLessThanOrEqual(601)
    })

    it('FDG-08 a fault the PC gives to a family whose words are not here keeps the original, never the words of a later family', async () => {
        const errore = { code: 'internal-error', message: 'paging file is too small, then fetch failed' }
        expect((await cartaDi(errore)).message).toBe(errore.message)
    })
})
