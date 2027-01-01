/**
 * Owner, 31/12/2026: a Z.AI key was saved and the chat could not use it. NUCLEO-CHAT: the providers of the registry answer in chat
 * through the engine of the app, with the contract of `harness-ui/src/turni-chat.mjs`.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'

const s = vi.hoisted(() => ({
    cliente: null as unknown, pronto: async (): Promise<boolean> => true, lingua: 'en', pausa: (): void => {},
    portachiavi: async (_id: string): Promise<string | null> => null,
}))
vi.mock('@/services/secureKeyStore', async (originale) => ({
    ...await originale<typeof import('@/services/secureKeyStore')>(), getProviderKey: (id: string) => s.portachiavi(id),
}))
vi.mock('@/lib/harness/r4/clienteR4', () => ({ talosClienteR4: () => s.cliente }))
vi.mock('@/lib/harness/terminalePonte', () => ({ talosR4Pronto: () => s.pronto(), talosR4Disponibile: async () => true }))
vi.mock('@/i18n', async (originale) => ({ ...await originale<typeof import('@/i18n')>(), talosCurrentLocale: () => s.lingua }))

import { ADATTATORI_DEL_NUCLEO } from '@/lib/chat/providerRegistry'
import { nucleoAdapter } from '@/lib/chat/providers/nucleoAdapter'
import { nucleoInPreparazione } from '@/lib/chat/nucleoInPreparazione'
import { runTalosMobilePromptEnhancement } from '@/lib/chat/promptEnhancement'
import { usoR4 } from '@/lib/harness/r4/usoR4'
import { classificaErroreFornitore } from '@/lib/kernel/compattazione'
import type { TalosMobileCompletionInput } from '@/lib/chat/providerContracts'
import type { TalosMobileProviderId } from '@/components/chat/mobileChatTypes'
import { busta, nucleoFinto, rifiuto, type Collegamento, type RichiestaVista } from '../../helpers/nucleoFinto'

const CHIAVE = 'credenziale-fittizia-del-telefono'
const ZAI = 'zai' as TalosMobileProviderId
const subito = { dorme: async () => {} }
const TRASPORTO = { request: async () => { throw new Error('the phone never calls the provider') } } as never

function domanda(altro: Record<string, unknown> = {}): TalosMobileCompletionInput {
    return {
        model: { id: 'glm-5', provider: ZAI, displayName: 'GLM', chatCompatibility: 'unknown', inputModalities: ['text'], outputModalities: ['text'], supportedParameters: ['tools'] },
        turns: [{ role: 'user', content: 'ciao' }], effort: 'off', thinking: false, ...altro,
    } as unknown as TalosMobileCompletionInput
}
const FINE = { type: 'done', finishReason: 'stop', replay: null }
const numerati = (...eventi: Array<Record<string, unknown>>) => eventi.map((e, i) => ({ seq: i + 1, ...e }))
const guasto = async (p: Promise<unknown>) => p.then(() => { throw new Error('it had to fail') }, (e: unknown) => e as Error & { code?: string, status?: number })
function monta(collegamenti: Collegamento[] = [], risponde?: (r: RichiestaVista) => { stato: number, corpo: string } | undefined) {
    const nucleo = nucleoFinto({ collegamenti, risponde })
    s.cliente = nucleo.cliente
    return nucleo
}
const chiedi = (input = domanda(), handlers: Record<string, unknown> = {}) =>
    nucleoAdapter(ZAI, subito).streamComplete!(input, { apiKey: CHIAVE } as never, { onChunk: () => {}, ...handlers } as never, TRASPORTO)

beforeEach(() => { s.pronto = async () => true; s.lingua = 'en'; s.portachiavi = async () => CHIAVE })

describe('NUCLEO-CHAT: one turn through the engine of the app', () => {
    it('NC-01 text, reasoning, tool drafts, tool calls and usage; the tools are only declared', async () => {
        const nucleo = monta([{ eventi: numerati(
            { type: 'reasoning', delta: 'penso' }, { type: 'text', delta: 'Guar' }, { type: 'text', delta: 'do.' },
            { type: 'tool_draft', index: 0, name: 'notes_find', characters: 5 }, { type: 'tool_draft', index: 0, name: 'notes_find', characters: 9 },
            { type: 'tool_calls', calls: [{ id: 'abc123def', type: 'function', function: { name: 'notes_find', arguments: '{"q":"x"}' } }] },
            { type: 'usage', prompt_tokens: 12, completion_tokens: 3, cost: null }, { type: 'done', finishReason: 'tool_calls', replay: null },
        ) }])
        const testi: string[] = []; const pensieri: string[] = []; const bozze: unknown[] = []
        const esito = await chiedi(domanda(), { onChunk: (t: string) => testi.push(t), onReasoning: (t: string) => pensieri.push(t), onBozzeAttrezzi: (b: unknown) => bozze.push(b) })
        expect(testi.join('')).toBe('Guardo.')
        expect(pensieri).toEqual(['penso'])
        expect(bozze.length).toBeGreaterThan(0)
        expect(esito).toMatchObject({ text: 'Guardo.', reasoning: 'penso', finishReason: 'tool_calls', toolCalls: [{ id: 'abc123def', name: 'notes_find', arguments: '{"q":"x"}' }] })
        // a cost nobody declared is absent, never zero
        expect(esito.usage).toMatchObject({ prompt_tokens: 12, completion_tokens: 3 })
        expect(esito.usage).not.toHaveProperty('cost')
        expect(nucleo.corpoDelGiro()).toMatchObject({ model: 'zai:glm-5', messages: [{ role: 'user', content: 'ciao' }] })
        expect(nucleo.ascoltatori()).toBe(0)
    })

    it('NC-02 a declared cost arrives', async () => {
        monta([{ eventi: numerati({ type: 'text', delta: 'ok' }, { type: 'usage', prompt_tokens: 1, completion_tokens: 1, cost: 0.002 }, FINE) }])
        expect((await chiedi()).usage).toMatchObject({ cost: 0.002 })
    })

    it('NC-03 after a drop it resumes with ?after=, repeats nothing and posts once', async () => {
        const tutti = numerati({ type: 'text', delta: 'uno ' }, { type: 'text', delta: 'due ' }, { type: 'text', delta: 'tre' }, FINE)
        const nucleo = monta([{ eventi: tutti.slice(0, 2), caduta: true }, { eventi: tutti.slice(1) }])
        expect((await chiedi()).text).toBe('uno due tre')
        expect(nucleo.giri()).toHaveLength(1)
        const id = nucleo.corpoDelGiro().turnId as string
        expect(id).toMatch(/^[A-Za-z0-9_-]{8,128}$/u)
        expect(nucleo.flussi).toEqual([`/api/v1/chat-turns/${id}/events`, `/api/v1/chat-turns/${id}/events?after=2`])
    })

    it('NC-04 a lost answer to the POST is never posted again: its events are followed', async () => {
        const nucleo = monta([{ eventi: numerati({ type: 'text', delta: 'ok' }, FINE) }], (r) => {
            if (r.percorso === '/api/v1/chat-turns' && r.corpo !== '{}') throw new Error('TALOS_R4_IRRAGGIUNGIBILE')
            return undefined
        })
        expect((await chiedi()).text).toBe('ok')
        expect(nucleo.giri()).toHaveLength(1)
    })

    it('NC-05 a turn the engine no longer knows has an unknown outcome, and the whole-answer path does not generate again', async () => {
        const nucleo = monta([{ stato: 404 }])
        const input = domanda()
        const adattatore = nucleoAdapter(ZAI, subito)
        const e = await guasto(adattatore.streamComplete!(input, { apiKey: CHIAVE } as never, { onChunk: () => {} }, TRASPORTO))
        expect(e.code).toBe('CHAT_TURN_LOST')
        expect(e.message).toContain('may have charged')
        expect(await guasto(adattatore.complete(input, { apiKey: CHIAVE } as never, TRASPORTO))).toBe(e)
        expect(nucleo.giri()).toHaveLength(1)
    })

    it('NC-20 the engine is in use for the whole turn, pauses included, and free as soon as it ends, also badly', async () => {
        const viste: number[] = []
        monta([{ eventi: numerati({ type: 'text', delta: 'ok' }, FINE) }], () => { viste.push(usoR4.inCorso); return undefined })
        await chiedi(domanda(), { onChunk: () => { viste.push(usoR4.inCorso) } })
        expect(viste.length).toBeGreaterThan(1)
        expect(viste.every((n) => n === 1)).toBe(true)
        expect(usoR4.inCorso).toBe(0)
        monta([{ stato: 404 }])
        await guasto(chiedi())
        expect(usoR4.inCorso).toBe(0)
    })

    it('NC-06 a connection that keeps dropping ends by itself', async () => {
        const nucleo = monta([])
        expect((await guasto(chiedi())).code).toBe('CHAT_TURN_LOST')
        expect(nucleo.flussi.length).toBeLessThanOrEqual(6)
        expect(nucleo.giri()).toHaveLength(1)
    })

    it('NC-07 Stop closes the stream and stops the turn in the engine', async () => {
        const nucleo = monta([{ eventi: numerati({ type: 'text', delta: 'ini' }), aperta: true }])
        const ferma = new AbortController()
        const e = await guasto(chiedi(domanda(), { signal: ferma.signal, onChunk: () => ferma.abort() }))
        expect(e.name).toBe('AbortError')
        const id = nucleo.corpoDelGiro().turnId as string
        expect(nucleo.richieste.at(-1)).toMatchObject({ metodo: 'POST', percorso: `/api/v1/chat-turns/${id}/stop` })
        expect(nucleo.chiusi).toHaveLength(1)
    })

    it('NC-08 Stop while the engine is still starting answers at once and sends nothing', async () => {
        const nucleo = monta()
        s.pronto = () => new Promise<boolean>(() => {})
        const ferma = new AbortController()
        const attesa = guasto(chiedi(domanda(), { signal: ferma.signal }))
        expect(nucleoInPreparazione.value).toBe('zai')
        ferma.abort()
        expect((await attesa).name).toBe('AbortError')
        expect(nucleo.richieste).toHaveLength(0)
    })

    it('NC-09 the opaque reasoning goes back unchanged, only to the provider that wrote it', async () => {
        const replay = { reasoning_content: 'firmato', talos_provider_state: { x: 1 } }
        monta([{ eventi: numerati({ type: 'text', delta: 'ok' }, { ...FINE, replay }) }])
        const primo = await chiedi()
        const turni = (blocchi: unknown) => [{ role: 'user', content: 'a' }, { role: 'assistant', content: 'ok', providerBlocks: blocchi }, { role: 'user', content: 'b' }]
        const eventi = numerati({ type: 'text', delta: 'ok' }, FINE)
        const suo = monta([{ eventi }])
        await chiedi(domanda({ turns: turni(primo.providerBlocks) }))
        expect(suo.corpoDelGiro().messages[1]).toMatchObject({ role: 'assistant', content: 'ok', ...replay })
        const altrui = monta([{ eventi }])
        await chiedi(domanda({ turns: turni([{ ...(primo.providerBlocks as unknown as Array<Record<string, unknown>>)[0], provider: 'groq' }]) }))
        expect(altrui.corpoDelGiro().messages[1]).not.toHaveProperty('reasoning_content')
        expect(altrui.corpoDelGiro().messages[1]).not.toHaveProperty('talos_provider_state')
    })

    it('NC-17 a tool call the provider cut is named by the engine and never handed to the tools', async () => {
        const tagliata = { type: 'tool_calls', calls: [], incomplete: [{ id: 'abc123def', name: 'notes_find' }] }
        monta([{ eventi: numerati({ type: 'text', delta: 'Cerco' }, { type: 'tool_draft', index: 0, name: 'notes_find', characters: 5 }, tagliata, { ...FINE, finishReason: 'length' }) }])
        const esito = await chiedi()
        expect(esito).toMatchObject({ text: 'Cerco', finishReason: 'length' })
        expect(esito).not.toHaveProperty('toolCalls')
        // nothing but the cut call: an error with its reason, not an empty answer
        monta([{ eventi: numerati(tagliata, { ...FINE, finishReason: 'length' }) }])
        expect((await guasto(chiedi())).message).not.toBe('it had to fail')
    })

    it('NC-18 the name of the model that wrote the opaque reasoning goes back to the engine with it', async () => {
        const replay = { reasoning_content: 'firmato', talos_replay_model: 'zai:glm-5' }
        const eventi = numerati({ type: 'text', delta: 'ok' }, { ...FINE, replay })
        monta([{ eventi }])
        const primo = await chiedi()
        const nucleo = monta([{ eventi }])
        await chiedi(domanda({ turns: [{ role: 'user', content: 'a' }, { role: 'assistant', content: 'ok', providerBlocks: primo.providerBlocks }, { role: 'user', content: 'b' }] }))
        expect(nucleo.corpoDelGiro().messages[1]).toMatchObject(replay)
    })

    it('NC-10 the key travels only on its own route', async () => {
        const nucleo = monta([{ eventi: numerati({ type: 'error', code: 'PROVIDER_REQUEST_ERROR', status: 500, retryAfterMs: null, message: `bad ${CHIAVE}`, uncertain: false }) }])
        const e = await guasto(chiedi())
        expect(e.message).not.toContain(CHIAVE)
        expect(nucleo.richieste.filter((r) => JSON.stringify(r).includes(CHIAVE)).map((r) => r.percorso)).toEqual(['/api/v1/providers/zai/key'])
    })
})

describe('NUCLEO-CHAT: when it cannot', () => {
    it('NC-11 an engine without the route says so, before anything is sent', async () => {
        const nucleo = monta([], (r) => (r.percorso === '/api/v1/chat-turns' ? { stato: 404, corpo: rifiuto('NOT_FOUND') } : undefined))
        const e = await guasto(chiedi())
        expect(e.code).toBe('TALOS_NUCLEO_SENZA_CHAT')
        expect(e.message).toContain('Update TALOS')
        expect(nucleo.giri()).toHaveLength(0)
        expect(nucleoInPreparazione.value).toBeNull()
    })

    it('NC-12 no engine in the app, and an engine whose port never opens', async () => {
        monta()
        s.pronto = async () => false
        expect((await guasto(chiedi())).code).toBe('TALOS_NUCLEO_ASSENTE')
        s.pronto = async () => true
        const nucleo = monta([], () => { throw new Error('TALOS_R4_IRRAGGIUNGIBILE') })
        const e = await guasto(chiedi())
        expect(e.message).toContain('Nothing was sent')
        expect(nucleo.richieste).toHaveLength(40)
    })

    // D2: the key is the one of the key store at the moment it is used, not the one read when the message left
    it.each([
        ['while the engine starts', 'attesa'], ['between the list of the engine and the delivery', 'elenco'],
    ])('NC-21 a key removed %s is not delivered, and the reason is said', async (_nome, quando) => {
        let chiave: string | null = CHIAVE
        let elenchi = 0
        const nucleo = monta([], (r) => {
            if (r.percorso !== '/api/v1/providers') return undefined
            elenchi += 1
            if (quando === 'attesa' && elenchi < 3) throw new Error('TALOS_R4_IRRAGGIUNGIBILE')
            if (quando === 'elenco') chiave = null
            return undefined
        })
        const adattatore = nucleoAdapter(ZAI, { dorme: async () => { chiave = null } })
        const e = await guasto(adattatore.streamComplete!(domanda(), { apiKey: CHIAVE, rileggiChiave: async () => chiave } as never, { onChunk: () => {} } as never, TRASPORTO))
        expect(e).toMatchObject({ message: 'TALOS_PROVIDER_KEY_REQUIRED', uiMessageKey: 'models.providerKeyRequired' }) // the words the controller shows
        expect(nucleo.richieste.filter((r) => r.metodo === 'POST')).toEqual([])
    })

    it('NC-22 a key replaced while the engine starts: the new one is delivered', async () => {
        let chiave = CHIAVE
        let elenchi = 0
        const nucleo = monta([{ eventi: numerati({ type: 'text', delta: 'ciao' }, FINE) }], (r) => {
            if (r.percorso === '/api/v1/providers' && ++elenchi < 2) throw new Error('TALOS_R4_IRRAGGIUNGIBILE')
            return undefined
        })
        const adattatore = nucleoAdapter(ZAI, { dorme: async () => { chiave = 'credenziale-fittizia-nuova' } })
        await adattatore.streamComplete!(domanda(), { apiKey: CHIAVE, rileggiChiave: async () => chiave } as never, { onChunk: () => {} } as never, TRASPORTO)
        expect(nucleo.richieste.filter((r) => r.percorso.endsWith('/key')).map((r) => r.corpo)).toEqual(['{"key":"credenziale-fittizia-nuova"}'])
    })

    // the screen pilot, the forge and «improve» of the Code screen read the key once and pass it as a string
    it.each([
        ['a caller with only a string', (): Promise<unknown> => chiedi()],
        ['«improve» of the Code screen', (): Promise<unknown> => runTalosMobilePromptEnhancement({
            profile: { id: 'zai:glm-5', label: 'GLM', provider: ZAI, model: 'glm-5', has_secret: true, enabled: true } as never,
            providerModel: domanda().model, apiKey: CHIAVE, endpoint: null, effort: 'off', thinking: false,
        } as never, 'scrivi una prova', TRASPORTO)],
    ])('NC-23 %s: a key removed in the meantime is not delivered', async (_nome, chiama) => {
        const nucleo = monta([], (r) => {
            if (r.percorso === '/api/v1/providers') s.portachiavi = async () => null
            return undefined
        })
        ADATTATORI_DEL_NUCLEO.set(ZAI, nucleoAdapter(ZAI)) // what `nucleoNellaChat.ts` does when the app opens
        const e = await guasto(chiama())
        expect(nucleo.richieste.map((r) => r.percorso), e.message).toContain('/api/v1/providers')
        expect(nucleo.richieste.filter((r) => r.metodo === 'POST')).toEqual([])
    })

    it.each([
        ['en', 'The Z.AI key could not be read from this device'], ['it', 'Non è stato possibile leggere la chiave di Z.AI'],
    ])('NC-24 a key store that does not answer is not a missing key (%s)', async (lingua, parole) => {
        s.lingua = lingua
        s.portachiavi = async () => { throw new Error('TALOS_KEYSTORE_GET_TIMEOUT') }
        const nucleo = monta()
        const e = await guasto(chiedi())
        expect(e.message).toContain(parole)
        expect(e.message).not.toMatch(/TALOS_|missing|manca/i)
        expect(e.code).toBe('TALOS_KEYSTORE_UNREADABLE')
        expect(classificaErroreFornitore(e)).toBeNull()
        expect(nucleo.richieste.filter((r) => r.metodo === 'POST')).toEqual([])
    })

    it.each([
        ['key', { status: 401 }, 'did not accept the key', 'non ha accettato la chiave'],
        ['credit', { status: 402 }, 'credit', 'credito'],
        ['limit', { status: 429, retryAfterMs: 12_000 }, 'in 12 seconds', 'fra 12 secondi'],
        ['model', { status: 404 }, 'does not have this model', 'non ha questo modello'],
        ['context', { status: 400, message: 'maximum context length is 8192 tokens' }, 'too long for this model', 'troppo lunga per questo modello'],
        ['unknown outcome', { status: null, uncertain: true }, 'outcome is unknown', 'esito non è noto'],
        ['missing key', { code: 'PROVIDER_KEY_MISSING' }, 'key is missing', 'Manca la chiave'],
        // T3: «it may have been charged» comes before every code of ours
        ['too long, maybe charged', { code: 'CHAT_TURN_TOO_LARGE', uncertain: true }, 'may have charged', 'potrebbe aver addebitato'],
        ['abandoned, maybe charged', { code: 'CHAT_TURN_ABANDONED', uncertain: true }, 'may have charged', 'potrebbe aver addebitato'],
        ['any code, maybe charged', { code: 'PROVIDER_KEY_MISSING', uncertain: true }, 'may have charged', 'potrebbe aver addebitato'],
        ['too long, nothing doubtful', { code: 'CHAT_TURN_TOO_LARGE' }, 'too long to be kept', 'troppo lunga per essere conservata'],
        // T4: a 403 is the key or a model that key may not use
        ['not allowed', { status: 403 }, 'key was not accepted, or this model is not allowed with this key', 'chiave non è accettata, oppure questo modello non è permesso con questa chiave'],
        ['an address that redirects', { code: 'PROVIDER_ADDRESS_REDIRECTS' }, 'address redirects elsewhere', 'indirizzo di Z.AI rimanda altrove'],
    ])('NC-13 %s: clear words in English and Italian', async (_nome, dati, en, it_) => {
        for (const [lingua, parole] of [['en', en], ['it', it_]]) {
            s.lingua = lingua
            monta([{ eventi: numerati({ type: 'error', code: 'PROVIDER_REQUEST_ERROR', status: null, retryAfterMs: null, message: 'boom', uncertain: false, ...dati }) }])
            const e = await guasto(chiedi())
            expect(e.message).toContain(parole)
            if (_nome === 'context') expect(e.code).toBe('CONTEXT_LENGTH_EXCEEDED')
        }
    })

    it('NC-19 a message or an attachment too large is not a full context: own words and code, no paid summary', async () => {
        for (const [lingua, parole] of [['en', 'message or an attachment is too large'], ['it', 'messaggio o un allegato è troppo grande']]) {
            s.lingua = lingua
            const nucleo = monta([], (r) => (r.percorso === '/api/v1/chat-turns' && r.corpo !== '{}' ? { stato: 413, corpo: rifiuto('PAYLOAD_LIMIT') } : undefined))
            const e = await guasto(chiedi())
            expect(e.message).toContain(parole)
            expect(e.code).toBe('PAYLOAD_LIMIT')
            // what the store asks before it pays for a summary and sends again (`stores/chat.ts`)
            expect(classificaErroreFornitore(e)).toBeNull()
            expect(nucleo.giri()).toHaveLength(1)
        }
    })

    it('NC-20 Stop during the pause between two attempts answers at once and stops the turn in the engine', async () => {
        const nucleo = monta([{ eventi: numerati({ type: 'text', delta: 'a' }), caduta: true }])
        const ferma = new AbortController()
        const inPausa = new Promise<void>((si) => { s.pausa = si })
        const risposta = guasto(nucleoAdapter(ZAI, { dorme: () => { s.pausa(); return new Promise(() => {}) } })
            .streamComplete!(domanda(), { apiKey: CHIAVE } as never, { onChunk: () => {}, signal: ferma.signal } as never, TRASPORTO))
        await inPausa
        ferma.abort()
        const e = await Promise.race([risposta, new Promise<{ name: string }>((si) => { setTimeout(() => si({ name: 'still in the pause' }), 500) })])
        expect(e.name).toBe('AbortError')
        expect(nucleo.richieste.filter((r) => r.percorso.endsWith('/stop'))).toHaveLength(1)
        expect(nucleo.flussi).toHaveLength(1)
    })

    it('NC-14 too many answers at once is a refusal of the engine, with its words', async () => {
        monta([], (r) => (r.percorso === '/api/v1/chat-turns' && r.corpo !== '{}' ? { stato: 429, corpo: rifiuto('CHAT_TURN_LIMIT') } : undefined))
        expect((await guasto(chiedi())).message).toContain('Too many answers')
    })
})

describe('NUCLEO-CHAT: the models', () => {
    it('NC-15 the list of the engine without the source in front, and the efforts it declares', async () => {
        monta([], (r) => (r.percorso === '/api/v1/providers/zai/models'
            ? { stato: 200, corpo: busta({ modelli: [{ id: 'zai:glm-5', nome: 'GLM 5', contextLength: 200_000, livelliRagionamento: ['none', 'high'] }, { nome: 'senza id' }] }) }
            : undefined))
        const { models } = await nucleoAdapter(ZAI, subito).listModels({ apiKey: CHIAVE } as never, TRASPORTO)
        expect(models).toHaveLength(1)
        expect(models[0]).toMatchObject({ id: 'glm-5', displayName: 'GLM 5', contextLength: 200_000, reasoning: { mandatory: false, supportedEfforts: ['none', 'high'] } })
    })

    it('NC-16 a refused list is an error to retry, not an empty list', async () => {
        monta([], (r) => (r.percorso.endsWith('/models') ? { stato: 502, corpo: rifiuto('PROVIDER_REQUEST_ERROR', 'down') } : undefined))
        await expect(nucleoAdapter(ZAI, subito).listModels({ apiKey: CHIAVE } as never, TRASPORTO)).rejects.toThrow('Z.AI')
    })
})
