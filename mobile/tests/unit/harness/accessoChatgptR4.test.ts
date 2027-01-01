import { describe, expect, it, vi } from 'vitest'
import { effectScope } from 'vue'
import { useConversazioneR4 } from '@/composables/useConversazioneR4'
import { applicaEventoR4, conversazioneDaEventi, type ConversazioneR4, type OpzioniEventiR4 } from '@/lib/harness/r4/eventiR4'

// the app dictionary: the Code conversation asks it for the PC wording (here a marker, to see the key went through it)
vi.mock('@/i18n', async (originale) => ({
    ...(await originale<typeof import('@/i18n')>()),
    talosT: (chiave: string) => (chiave.startsWith('chat.chatgptAccess.') ? `T:${chiave}` : chiave),
}))

/**
 * Row 19 of the 0.1.53 audit (decision 116 C, «the ChatGPT renewal trace»): the phone renewed and resumed, but said nothing. As on the
 * PC: while the sign-in is renewed mid-turn, a live row «Renewing your ChatGPT sign-in · N s» (`talos.provider-retry`, channel
 * `rinnovo-accesso`, never stored); after it, a quiet one-line row that stays in the history (`talos.accesso-chatgpt`, stored, one
 * per `at`), in the PC wording.
 */
const RUN = 'r1'
const avvio = { type: 'RunStarted', runId: RUN, threadId: 't1', input: { consegna: 'Fai la prova' } }
const fine = { type: 'CUSTOM', name: 'talos.fine-rigiocata', value: null }
const rinnovo = (fase: 'invio' | 'fine', campi: Record<string, unknown> = {}) => ({
    type: 'CUSTOM', name: 'talos.provider-retry',
    value: { schema: 'talos.provider-retry.v1', canale: 'rinnovo-accesso', runId: RUN, threadId: 't1', requestId: 'q1', fase, tentativo: 1, tentativiMassimi: 1, at: 1_765_000_000_000, ...campi },
})
const accesso = (campi: Record<string, unknown> = {}) => ({
    type: 'CUSTOM', name: 'talos.accesso-chatgpt',
    value: { schema: 'talos.accesso-chatgpt.v1', threadId: 't1', runId: RUN, esito: 'ripreso', allInvio: false, testo: 'The ChatGPT sign-in had expired: renewed, picking up from here', at: '2026-12-10T19:00:00.000Z', ...campi },
})
const applica = (eventi: Record<string, unknown>[], opzioni: OpzioniEventiR4 = {}, da?: ConversazioneR4) =>
    eventi.reduce((c, e) => applicaEventoR4(c, e, opzioni), da ?? conversazioneDaEventi([]))
const quiete = (c: ConversazioneR4) => c.messaggi.filter((m) => m.id.startsWith('accesso-chatgpt:'))

describe('the ChatGPT plan limit in Code: the engine waits, and says until when', () => {
    const limite = (fase: string, campi: Record<string, unknown> = {}) => ({
        type: 'CUSTOM', name: 'talos.provider-retry',
        value: { schema: 'talos.provider-retry.v1', runId: RUN, threadId: 't1', requestId: 'q1', giro: 1, fase, modello: 'gpt-5.5', tentativo: 2, tentativiMassimi: 6, httpStatus: 429, attesaMs: 60_000, retryAt: 1_798_722_000_000, motivo: 'limite-del-piano', ...campi },
    })
    const attesa = { requestId: 'q1', riprendeAlle: 1_798_722_000_000, tentativo: 1, totale: 5 }

    it('ACG-L1 set while it waits, from the history too, and gone when it tries again or the turn ends', () => {
        expect(applica([avvio, limite('attesa')]).attesaDelPiano).toEqual(attesa)
        expect(applica([avvio, limite('attesa'), fine]).attesaDelPiano).toEqual(attesa)
        for (const dopo of [limite('invio'), limite('fine'), { type: 'RunFinished', runId: RUN }]) {
            expect(applica([avvio, fine, limite('attesa'), dopo]).attesaDelPiano ?? null).toBeNull()
        }
        expect(applica([avvio, limite('attesa'), limite('fine', { requestId: 'altra' })]).attesaDelPiano).toEqual(attesa)
    })

    it('ACG-L2 another reason, a time that is not one, or no open turn: nothing invented', () => {
        for (const campi of [{ motivo: undefined }, { httpStatus: 503 }, { retryAt: 'presto' }, { retryAt: null }, { retryAt: 9e15 }, { schema: 'altro' }, { runId: 'r9' }]) {
            expect(applica([avvio, fine, limite('attesa', campi)]).attesaDelPiano ?? null).toBeNull()
        }
        expect(applica([fine, limite('attesa')]).attesaDelPiano ?? null).toBeNull()
    })
})

describe('the ChatGPT renewal trace in Code (116)', () => {
    it('ACG-01 the quiet row: one line, from the history too, once per `at`, in the app language through its key', () => {
        const chiavi: string[] = []
        const opzioni: OpzioniEventiR4 = { testoDaChiave: (chiave, riserva) => { chiavi.push(chiave); return `«${chiave}»${riserva ? '' : '!'}` } }
        const c = applica([avvio, accesso(), accesso(), fine, accesso()], opzioni)
        expect(quiete(c)).toHaveLength(1)
        const riga = quiete(c)[0]
        expect(riga).toMatchObject({ id: 'accesso-chatgpt:2026-12-10T19:00:00.000Z', role: 'system', content: '«chat.chatgptAccess.resumed»', created_at: '2026-12-10T19:00:00.000Z', state: 'persisted', run_id: RUN })
        // no metadata of a card: the list draws it as its plain quiet status line
        expect(Object.keys(riga.metadata)).toEqual(['origine'])
        expect(chiavi[0]).toBe('chat.chatgptAccess.resumed')
    })

    it('ACG-02 the four outcomes and «sending your message»; unknown outcome or schema: nothing, like the PC', () => {
        const chiave = (campi: Record<string, unknown>) => quiete(applica([avvio, accesso(campi)], { testoDaChiave: (k) => k }))[0]?.content ?? null
        expect(chiave({ esito: 'rinnovato' })).toBe('chat.chatgptAccess.renewed')
        expect(chiave({ esito: 'rinnovato', allInvio: true })).toBe('chat.chatgptAccess.renewed')
        expect(chiave({ esito: 'ripreso', allInvio: true })).toBe('chat.chatgptAccess.resumed')
        expect(chiave({ esito: 'rientrato' })).toBe('chat.chatgptAccess.signedInAgain')
        expect(chiave({ esito: 'rientrato', allInvio: true })).toBe('chat.chatgptAccess.signedInAgainSending')
        expect(chiave({ esito: 'raggiunto' })).toBe('chat.chatgptAccess.reachedAgain')
        expect(chiave({ esito: 'raggiunto', allInvio: true })).toBe('chat.chatgptAccess.reachedAgainSending')
        expect(chiave({ esito: 'altro' })).toBeNull()
        expect(chiave({ schema: 'talos.accesso-chatgpt.v2' })).toBeNull()
        expect(chiave({ at: 7 })).toBeNull()
        // without a translator (a reader of the history), the server's English sentence
        expect(quiete(applica([avvio, accesso()]))[0].content).toBe('The ChatGPT sign-in had expired: renewed, picking up from here')
        // outside a turn it still lands, at the bottom
        expect(quiete(applica([accesso()], { testoDaChiave: (k) => k }))[0]).toMatchObject({ content: 'chat.chatgptAccess.resumed', run_id: null })
    })

    it('ACG-03 the live row: only live, only for the open turn; it ends with its «fine», or with the end of the turn', () => {
        // the replay does not open it (it is not stored, and an old one would count seconds from the past)
        expect(applica([avvio, rinnovo('invio')]).rinnovoAccesso ?? null).toBeNull()
        const vivo = applica([avvio, fine, rinnovo('invio')])
        expect(vivo.rinnovoAccesso).toEqual({ requestId: 'q1', dal: 1_765_000_000_000 })
        expect(applica([rinnovo('fine', { requestId: 'q2' })], {}, vivo).rinnovoAccesso).toEqual({ requestId: 'q1', dal: 1_765_000_000_000 })
        expect(applica([rinnovo('fine')], {}, vivo).rinnovoAccesso ?? null).toBeNull()
        for (const chiusura of [{ type: 'RunFinished', runId: RUN }, { type: 'RunError', runId: RUN, code: 'PROVIDER_ERROR', message: 'x' }]) {
            expect(applica([chiusura], {}, vivo).rinnovoAccesso ?? null, chiusura.type).toBeNull()
        }
        // another turn, another channel, a malformed value: nothing
        expect(applica([fine, rinnovo('invio')]).rinnovoAccesso ?? null).toBeNull()
        expect(applica([avvio, fine, rinnovo('invio', { runId: 'r9' })]).rinnovoAccesso ?? null).toBeNull()
        expect(applica([avvio, fine, rinnovo('invio', { canale: 'tetto-uscita' })]).rinnovoAccesso ?? null).toBeNull()
        expect(applica([avvio, fine, rinnovo('invio', { at: 'adesso' })]).rinnovoAccesso ?? null).toBeNull()
        expect(applica([avvio, fine, rinnovo('invio', { schema: 'x' })]).rinnovoAccesso ?? null).toBeNull()
        // the live row is not a message
        expect(vivo.messaggi.some((m) => m.id.includes('provider-retry'))).toBe(false)
    })
})

describe('the renewal trace through the conversation (116)', () => {
    it('ACG-04 the phone\'s own renewal resumes saying why (the server writes the quiet row); an older PC that refuses the field: once more without it', async () => {
        const richieste: { percorso: string; corpo?: string }[] = []
        let ascolta: ((d: Record<string, unknown>) => void) | null = null
        let flusso = ''
        const scope = effectScope()
        const conv = scope.run(() => useConversazioneR4({
            cartella: '/w', sessioneId: 's1', attesaRiapertura: () => 0, rinnovaAccesso: async () => undefined,
            cliente: {
                richiesta: async (r) => {
                    richieste.push({ percorso: r.percorso, corpo: r.corpo })
                    if (r.percorso.endsWith('/resume') && r.corpo?.includes('ripresaDopo')) {
                        return { stato: 400, corpo: JSON.stringify({ ok: false, error: { code: 'QUERY_INVALID', message: 'Invalid body' } }) }
                    }
                    return { stato: 200, corpo: '{"ok":true,"data":{}}' }
                },
                apriFlusso: async (f) => { flusso = f.id },
                chiudiFlusso: async () => undefined,
                addListener: async (evento, a) => { if (evento === 'r4Pezzo') ascolta = a; return { remove: async () => undefined } },
            },
        }))!
        await conv.apri()
        const sse = (...e: Record<string, unknown>[]) => ascolta!({ id: flusso, testo: e.map((x) => `data: ${JSON.stringify(x)}\n\n`).join('') })
        sse(fine, avvio, rinnovo('invio'))
        expect(conv.rinnovoAccesso.value).toEqual({ requestId: 'q1', dal: 1_765_000_000_000 })
        sse({ type: 'RunError', runId: RUN, code: 'CHATGPT_TOKEN_DA_RINNOVARE', message: 'The ChatGPT access token must be renewed by the app.' })
        expect(conv.rinnovoAccesso.value).toBeNull()
        await vi.waitFor(() => expect(richieste.filter((r) => r.percorso === '/api/v1/sessions/s1/resume').map((r) => r.corpo)).toEqual(['{"ripresaDopo":"rinnovo"}', '{}']))
        await vi.waitFor(() => expect(conv.errore.value).toBeNull())
        // the quiet row the server writes after the resume, in the app language through the dictionary
        sse({ ...avvio, runId: 'r2' }, accesso({ runId: 'r2' }))
        expect(conv.messaggi.value.filter((m) => m.id.startsWith('accesso-chatgpt:')).map((m) => m.content)).toEqual(['T:chat.chatgptAccess.resumed'])
        scope.stop()
    })
})

/**
 * `chiedeTokenAllApp` (decision 116 C, state 2 on the phone): after a 401 the r4 inside the app asks the APP for a new token on the live
 * row and waits for it at most 10 s (`chatgpt-accesso-ospite.mjs` `attendiTokenNuovo`). The phone used to answer only the RunError that
 * comes AFTER those 10 s. Now it answers the request itself, at once: renew and push (the wait resolves on the push), or say the failure
 * at once. Like Codex's host asking its client (`ChatgptAuthTokensRefresh`, answered with tokens or an error). Fake values only.
 */
describe('the phone answers chiedeTokenAllApp at once (116 C)', () => {
    const IMPRONTA_FINTA = '0123456789abcdef'
    const chiede = (campi: Record<string, unknown> = {}) => rinnovo('invio', { chiedeTokenAllApp: true, impronta: IMPRONTA_FINTA, ...campi })
    function conversazione(rinnovaAccesso: (modello: string | null, forza?: boolean) => Promise<void>) {
        const richieste: { percorso: string; corpo?: string }[] = []
        let ascolta: ((d: Record<string, unknown>) => void) | null = null
        let flusso = ''
        const scope = effectScope()
        const conv = scope.run(() => useConversazioneR4({
            cartella: '/w', sessioneId: 's1', attesaRiapertura: () => 0, rinnovaAccesso,
            cliente: {
                richiesta: async (r) => { richieste.push({ percorso: r.percorso, corpo: r.corpo }); return { stato: 200, corpo: '{"ok":true,"data":{}}' } },
                apriFlusso: async (f) => { flusso = f.id },
                chiudiFlusso: async () => undefined,
                addListener: async (evento, a) => { if (evento === 'r4Pezzo') ascolta = a; return { remove: async () => undefined } },
            },
        }))!
        const sse = (...e: Record<string, unknown>[]) => ascolta!({ id: flusso, testo: e.map((x) => `data: ${JSON.stringify(x)}\n\n`).join('') })
        return { conv, sse, richieste, scope }
    }

    it('ACG-05 the live request renews and pushes at once, once per request, without waiting for the RunError', async () => {
        const rinnova = vi.fn(async () => undefined)
        const { conv, sse, richieste, scope } = conversazione(rinnova)
        await conv.apri()
        // from the history (replay): never; another phase, no request flag, another channel: never
        sse(avvio, chiede())
        sse(fine, rinnovo('fine', { chiedeTokenAllApp: true }), rinnovo('invio', { requestId: 'q0' }), chiede({ canale: 'tetto-uscita', requestId: 'q8' }),
            chiede({ chiedeTokenAllApp: 'true', requestId: 'q3' }), chiede({ schema: 'talos.provider-retry.v2', requestId: 'q4' }),
            chiede({ requestId: '' }), chiede({ requestId: 7 }), { ...chiede({ requestId: 'q5' }), name: 'talos.accesso-chatgpt' },
            { ...chiede({ requestId: 'q6' }), type: 'StateDelta' }, { type: 'CUSTOM', name: 'talos.provider-retry', value: null })
        await Promise.resolve()
        expect(rinnova).not.toHaveBeenCalled()
        // live: at once, and the same request seen twice (a reopened stream) answers once
        sse(chiede())
        expect(rinnova).toHaveBeenCalledTimes(1)
        sse(chiede())
        expect(rinnova).toHaveBeenCalledTimes(1)
        await vi.waitFor(() => expect(conv.errore.value).toBeNull())
        // a new request of the same turn (the host allows up to three renewals per turn): answered too
        sse(chiede({ requestId: 'q2' }))
        expect(rinnova).toHaveBeenCalledTimes(2)
        // the host got its token: it repeats the call itself, the phone resumes nothing
        sse(rinnovo('fine', { chiedeTokenAllApp: true }))
        await Promise.resolve()
        expect(richieste.some((r) => r.percorso.endsWith('/resume'))).toBe(false)
        scope.stop()
    })

    it('ACG-06 a renewal that fails is said at once; the RunError 10 s later does not renew a second time', async () => {
        const guasto = Object.assign(new Error('The ChatGPT sign-in has expired: sign in again.'), { code: 'CHATGPT_ACCESSO_SCADUTO' })
        const rinnova = vi.fn(async () => { throw guasto })
        const { conv, sse, richieste, scope } = conversazione(rinnova)
        await conv.apri()
        sse(fine, avvio, chiede())
        expect(rinnova).toHaveBeenCalledTimes(1)
        await vi.waitFor(() => expect(conv.errore.value?.code).toBe('CHATGPT_ACCESSO_SCADUTO'))
        sse({ type: 'RunError', runId: RUN, code: 'CHATGPT_TOKEN_DA_RINNOVARE', message: 'The ChatGPT access token must be renewed by the app.' })
        await new Promise((fatto) => setTimeout(fatto, 0))
        expect(rinnova).toHaveBeenCalledTimes(1)
        expect(richieste.some((r) => r.percorso.endsWith('/resume'))).toBe(false)
        expect(conv.errore.value?.code).toBe('CHATGPT_ACCESSO_SCADUTO')
        scope.stop()
    })

    it('ACG-08 (review 0.1.54 F5) the request already renewed: the RunError after the 10 s pushes again WITHOUT a second forced rotation', async () => {
        const rinnova = vi.fn(async (_modello: string | null, _forza?: boolean) => undefined)
        const { conv, sse, richieste, scope } = conversazione(rinnova)
        await conv.apri()
        sse(fine, avvio, chiede())
        await vi.waitFor(() => expect(rinnova).toHaveBeenCalledTimes(1))
        expect(rinnova.mock.calls[0][1] ?? true).toBe(true)
        await new Promise((fatto) => setTimeout(fatto, 0))
        // the phone's renewal took longer than r4's wait: r4 gave up, forgot the token and closed the turn
        sse({ type: 'RunError', runId: RUN, code: 'CHATGPT_TOKEN_DA_RINNOVARE', message: 'The ChatGPT access token must be renewed by the app.' })
        await vi.waitFor(() => expect(richieste.some((r) => r.percorso.endsWith('/resume'))).toBe(true))
        expect(rinnova).toHaveBeenCalledTimes(2)
        expect(rinnova.mock.calls[1][1], 'a second forced rotation for one 401').toBe(false)
        scope.stop()
    })

    it('ACG-09 (second review 0.1.54 R6) the RunError arrives while the request\'s renewal is still pushing: it waits for it, no second forced rotation', async () => {
        let libera: () => void = () => {}
        const tenuto = new Promise<void>((ok) => { libera = ok })
        const rinnova = vi.fn(async (_modello: string | null, _forza?: boolean) => { if (rinnova.mock.calls.length === 1) await tenuto })
        const { conv, sse, richieste, scope } = conversazione(rinnova)
        await conv.apri()
        sse(fine, avvio, chiede())
        await vi.waitFor(() => expect(rinnova).toHaveBeenCalledTimes(1))
        // r4 gave up while the phone was still pushing the new token
        sse({ type: 'RunError', runId: RUN, code: 'CHATGPT_TOKEN_DA_RINNOVARE', message: 'The ChatGPT access token must be renewed by the app.' })
        await new Promise((fatto) => setTimeout(fatto, 0))
        libera()
        await vi.waitFor(() => expect(richieste.some((r) => r.percorso.endsWith('/resume'))).toBe(true))
        expect(rinnova).toHaveBeenCalledTimes(2)
        expect(rinnova.mock.calls[1][1], 'a second forced rotation for one 401').toBe(false)
        scope.stop()
    })

    it('ACG-10 (second review 0.1.54 R6) a failed renewal of one turn does not stop the next turn from renewing', async () => {
        const guasto = Object.assign(new Error('The ChatGPT renewal failed.'), { code: 'CHATGPT_RINNOVO_FALLITO' })
        const rinnova = vi.fn(async (_modello: string | null, _forza?: boolean) => { if (rinnova.mock.calls.length === 1) throw guasto })
        const { conv, sse, richieste, scope } = conversazione(rinnova)
        await conv.apri()
        sse(fine, avvio, chiede())
        await vi.waitFor(() => expect(conv.errore.value?.code).toBe('CHATGPT_RINNOVO_FALLITO'))
        sse({ type: 'RunError', runId: RUN, code: 'CHATGPT_TOKEN_DA_RINNOVARE', message: 'The ChatGPT access token must be renewed by the app.' })
        await new Promise((fatto) => setTimeout(fatto, 0))
        expect(await conv.invia('Try again.')).toBe(true)
        sse({ ...avvio, runId: 'r2' }, { type: 'RunError', runId: 'r2', code: 'CHATGPT_TOKEN_DA_RINNOVARE', message: 'The ChatGPT access token must be renewed by the app.' })
        await vi.waitFor(() => expect(richieste.some((r) => r.percorso.endsWith('/resume') && r.corpo?.includes('ripresaDopo'))).toBe(true))
        expect(rinnova).toHaveBeenCalledTimes(2)
        scope.stop()
    })

    it('ACG-07 nobody to renew (a PC session, the web): no answer and no error; a closed conversation answers nothing', async () => {
        const senza = conversazione(undefined as unknown as (modello: string | null) => Promise<void>)
        await senza.conv.apri()
        senza.sse(fine, avvio, chiede())
        await new Promise((fatto) => setTimeout(fatto, 0))
        expect(senza.conv.errore.value).toBeNull()
        senza.scope.stop()
        const rinnova = vi.fn(async () => undefined)
        const chiusa = conversazione(rinnova)
        await chiusa.conv.apri()
        chiusa.sse(fine, avvio)
        chiusa.scope.stop()
        await Promise.resolve()
        chiusa.sse(chiede())
        expect(rinnova).not.toHaveBeenCalled()
    })
})
