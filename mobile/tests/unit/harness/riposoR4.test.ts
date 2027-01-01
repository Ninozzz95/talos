// @vitest-environment jsdom
/**
 * Owner, 31/12/2026 (battery): the engine inside the app stops by itself after ten idle minutes, never while something needs it, and
 * starts again at the next use without losing a message. The native side is fake, the clock too.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

type Risposta = { stato: number, corpo: string }
const m = vi.hoisted(() => ({
    acceso: false, avvii: 0, ferme: 0, vista: 'visible',
    /** Requests that reached an engine with its port open. */
    arrivate: [] as string[],
    /** The port answers this long after the start. */
    porta: 0, apertaAlle: 0,
    /** Data that replace those of an idle engine; a function decides by itself. */
    dati: {} as Record<string, unknown>,
    prima: null as null | ((percorso: string) => void),
    ferma: null as null | (() => Promise<void>),
    stato: null as null | (() => void),
    chat: null as unknown as Record<string, { value: unknown }> & { chat: { state: Record<string, unknown> } },
    attesaImmagine: null as null | Promise<void>,
}))
const nativi = vi.hoisted(() => {
    const fermo: Record<string, unknown> = {
        '/api/v1/sessions': { items: [{ sessionId: 's1', conclusa: true }] },
        '/api/v1/automations': { items: [], automazioniNonLette: 0 },
        '/api/v1/terminals': { items: [] },
        '/api/v1/huggingface/downloads': { items: [{ id: 'd0', state: 'ready' }, { id: 'd1', state: 'paused' }] },
        '/api/v1/sessions/s1/queue': { voci: [], inPausa: false },
        '/api/v1/sessions/s1/processes/resources': { processi: [] },
        '/api/v1/sessions/s1/terminals': { items: [] },
        '/api/v1/sessions/s1/workflows': { items: [{ status: 'completed' }, { status: 'paused' }], nextOffset: null },
    }
    const aperta = (): void => {
        if (!m.acceso || Date.now() < m.apertaAlle) throw new Error('TALOS_R4_IRRAGGIUNGIBILE')
    }
    const statoR4 = () => ({ disponibile: true, acceso: m.acceso, porta: 4178, cartella: '/data/w' })
    return {
        TalosTerminal: {
            statoR4Sviluppo: async () => { m.stato?.(); return statoR4() },
            avviaR4Sviluppo: async () => {
                if (!m.acceso) { m.avvii += 1; m.acceso = true; m.apertaAlle = Date.now() + m.porta }
                return statoR4()
            },
            fermaR4Sviluppo: async () => { m.ferme += 1; await m.ferma?.(); m.acceso = false; return statoR4() },
        },
        TalosR4Cliente: {
            richiesta: async ({ metodo, percorso }: { metodo: string, percorso: string }): Promise<Risposta> => {
                aperta()
                m.prima?.(percorso)
                m.arrivate.push(`${metodo} ${percorso}`)
                const dato = m.dati[percorso] ?? fermo[percorso]
                if (typeof dato === 'function') return (dato as () => Risposta)()
                return { stato: 200, corpo: JSON.stringify({ ok: true, data: dato ?? {} }) }
            },
            apriFlusso: async () => { aperta(); m.arrivate.push('STREAM') },
            immagine: async () => { aperta(); await m.attesaImmagine; return { stato: 200, tipo: 'image/png', base64: '' } },
            chiudiFlusso: async () => { m.arrivate.push('CLOSE') },
        },
    } as Record<string, unknown>
})
vi.mock('@capacitor/core', () => ({
    Capacitor: { isPluginAvailable: () => true, isNativePlatform: () => true, getPlatform: () => 'android' },
    registerPlugin: (nome: string) => nativi[nome] ?? nativi.TalosTerminal,
}))
vi.mock('@/stores/chatController', () => ({ useChatController: () => m.chat }))

const MINUTO = 60_000
const RIPOSO = 10 * MINUTO
const INIZIO = Date.parse('2026-12-31T10:00:00Z')
const fra = (minuti: number): string => new Date(INIZIO + minuti * MINUTO).toISOString()

let ponte: typeof import('@/lib/harness/terminalePonte')
let clienti: typeof import('@/lib/harness/r4/clienteR4')
let uso: typeof import('@/lib/harness/r4/usoR4')

const assesta = async () => { for (let i = 0; i < 3; i++) { await vi.dynamicImportSettled(); await vi.advanceTimersByTimeAsync(0) } }
const passa = async (ms: number) => { await vi.advanceTimersByTimeAsync(ms); await assesta() }
const vista = (stato: string) => { m.vista = stato; document.dispatchEvent(new Event('visibilitychange')) }
const manda = () => clienti.talosClienteR4().richiesta({ metodo: 'POST', percorso: '/api/v1/chat-turns', corpo: '{"testo":"ciao"}' })
const partiti = () => m.arrivate.filter((r) => r === 'POST /api/v1/chat-turns').length

beforeEach(async () => {
    vi.useFakeTimers({ now: INIZIO })
    vi.resetModules()
    Object.assign(m, { acceso: false, avvii: 0, ferme: 0, vista: 'visible', porta: 0, apertaAlle: 0, prima: null, ferma: null, stato: null, attesaImmagine: null, dati: {} })
    m.arrivate.length = 0
    m.chat = {
        chat: { state: { sending: false, compattazioneInCorso: null, compattazioneControllo: [], queues: {} } },
        pendingToolAuthorizations: { value: [] }, imageConsentRequest: { value: null }, planRequest: { value: null }, attesaDelPiano: { value: null },
    } as never
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => m.vista })
    ponte = await import('@/lib/harness/terminalePonte')
    clienti = await import('@/lib/harness/r4/clienteR4')
    uso = await import('@/lib/harness/r4/usoR4')
    expect(await ponte.talosR4Pronto()).toMatchObject({ acceso: true })
    await assesta()
})
afterEach(() => { vi.clearAllTimers(); vi.useRealTimers() })

describe('the engine rests when nobody needs it', () => {
    it('RP-01 stops after ten idle minutes, not before, and nothing keeps counting afterwards', async () => {
        await passa(RIPOSO - 1000)
        expect(m.ferme).toBe(0)
        await passa(1000)
        expect(m.ferme).toBe(1)
        expect(m.acceso).toBe(false)
        await passa(RIPOSO * 6)
        expect([m.ferme, m.avvii]).toEqual([1, 1])
    })

    it('RP-02 every use starts the count again', async () => {
        await passa(6 * MINUTO)
        await manda()
        await passa(9 * MINUTO)
        expect(m.ferme).toBe(0)
        await passa(MINUTO)
        expect(m.ferme).toBe(1)
    })

    it('RP-03 the readings of the check are not a use, and an engine turned off elsewhere is left alone', async () => {
        m.acceso = false
        await passa(RIPOSO)
        expect(m.ferme).toBe(0)
        expect(m.arrivate).toEqual([])
    })
})

/** Each reason alone keeps the engine on; without it, the same engine stops at the following check. */
const MAI: Array<[string, string, unknown]> = [
    ['a turn', '/api/v1/sessions', { items: [{ sessionId: 's1', conclusa: false }] }],
    ['a helper at work', '/api/v1/sessions', { items: [{ sessionId: 's1', conclusa: true, discendentiAlLavoro: 1 }] }],
    ['a helper that waits', '/api/v1/sessions', { items: [{ sessionId: 's1', conclusa: true, inAttesaDiscendente: { sessionId: 'f1' } }] }],
    ['an approval', '/api/v1/sessions', { items: [{ sessionId: 's1', conclusa: true, inAttesaApprovazione: true }] }],
    ['a question', '/api/v1/sessions', { items: [{ sessionId: 's1', conclusa: true, inAttesaDomanda: true }] }],
    ['a plan', '/api/v1/sessions', { items: [{ sessionId: 's1', conclusa: true, inAttesaPiano: true }] }],
    ['a connector that asks', '/api/v1/sessions', { items: [{ sessionId: 's1', conclusa: true, inAttesaRichiestaMcp: true }] }],
    ['a queue', '/api/v1/sessions/s1/queue', { voci: [{ id: 'q1' }], inPausa: false }],
    ['a background process', '/api/v1/sessions/s1/processes/resources', { processi: [{ id: 'p1' }] }],
    ['a terminal of the session', '/api/v1/sessions/s1/terminals', { items: [{ id: 't1', attiva: true }] }],
    ['a terminal without a session', '/api/v1/terminals', { items: [{ id: 't1', attiva: true }] }],
    ['a flow that runs', '/api/v1/sessions/s1/workflows', { items: [{ status: 'running' }], nextOffset: null }],
    ['a flow that waits for the person', '/api/v1/sessions/s1/workflows', { items: [{ status: 'needs_attention' }], nextOffset: null }],
    ['an automation at work', '/api/v1/automations', { items: [{ attiva: false, giroInCorso: { id: 'g' } }], automazioniNonLette: 0 }],
    ['an automation about to start', '/api/v1/automations', { items: [{ attiva: true, prossimaEsecuzione: fra(24) }], automazioniNonLette: 0 }],
    ['an automation late on its time', '/api/v1/automations', { items: [{ attiva: true, prossimaEsecuzione: fra(5) }], automazioniNonLette: 0 }],
    ...['queued', 'running', 'verifying'].map((state): [string, string, unknown] =>
        [`a model that comes down (${state})`, '/api/v1/huggingface/downloads', { items: [{ id: 'd1', state: 'ready' }, { id: 'd2', state }] }]),
    ['automations that could not be read', '/api/v1/automations', { items: [], automazioniNonLette: 1 }],
    // when in doubt it stays on
    ['doubt: an engine error', '/api/v1/sessions', () => ({ stato: 500, corpo: '{"ok":false,"error":{"code":"INTERNAL"},"data":{"items":[]}}' })],
    ['doubt: an answer that is not JSON', '/api/v1/automations', () => ({ stato: 200, corpo: '<html>' })],
    ['doubt: a list that is missing', '/api/v1/sessions/s1/queue', { inPausa: false }],
    ['doubt: a date that is not a date', '/api/v1/automations', { items: [{ attiva: true, prossimaEsecuzione: 'soon' }], automazioniNonLette: 0 }],
    ['doubt: a request that fails', '/api/v1/terminals', () => { throw new Error('TALOS_R4_IRRAGGIUNGIBILE') }],
]
const MAI_CHAT: Array<[string, () => void]> = [
    ['a turn', () => { m.chat.chat.state.sending = true }],
    ['a compaction', () => { m.chat.chat.state.compattazioneInCorso = { id: 'c' } }],
    ['a compaction to check', () => { m.chat.chat.state.compattazioneControllo = ['c'] }],
    ['a queue', () => { m.chat.chat.state.queues = { a: { voci: [] }, b: { voci: [{ id: 'q' }] } } }],
    ['an approval', () => { m.chat.pendingToolAuthorizations.value = [{ id: 'a' }] }],
    ['a consent for an image', () => { m.chat.imageConsentRequest.value = {} }],
    ['a plan', () => { m.chat.planRequest.value = {} }],
    ['a plan that waits', () => { m.chat.attesaDelPiano.value = {} }],
]

describe('the engine never stops while something needs it', () => {
    it.each(MAI)('RP-10 in the engine: %s', async (_nome, percorso, dato) => {
        m.dati[percorso] = dato
        await passa(RIPOSO)
        expect(m.ferme).toBe(0)
        delete m.dati[percorso]
        await passa(RIPOSO)
        expect(m.ferme).toBe(1)
    })

    it('RP-11 in the engine: a live flow beyond the first page', async () => {
        m.dati['/api/v1/sessions/s1/workflows'] = { items: [{ status: 'completed' }], nextOffset: 50 }
        m.dati['/api/v1/sessions/s1/workflows?stato=created'] = { items: [] }
        m.dati['/api/v1/sessions/s1/workflows?stato=running'] = { items: [{ status: 'running' }] }
        m.dati['/api/v1/sessions/s1/workflows?stato=needs_attention'] = { items: [] }
        await passa(RIPOSO)
        expect(m.ferme).toBe(0)
        m.dati['/api/v1/sessions/s1/workflows?stato=running'] = { items: [] }
        await passa(RIPOSO)
        expect(m.ferme).toBe(1)
    })

    it.each(MAI_CHAT)('RP-12 in the chat: %s', async (_nome, occupa) => {
        occupa()
        await passa(RIPOSO)
        expect(m.ferme).toBe(0)
    })

    it('RP-13 the state of the engine cannot be read', async () => {
        m.stato = () => { throw new Error('bridge') }
        await passa(RIPOSO)
        expect(m.ferme).toBe(0)
        m.stato = null
        await passa(RIPOSO)
        expect(m.ferme).toBe(1)
    })

    it('RP-14 a file is still coming down from the engine', async () => {
        let finito = (): void => {}
        m.attesaImmagine = new Promise((si) => { finito = si })
        const scarico = clienti.talosClienteR4().immagine!({ id: 'a'.repeat(64) })
        await passa(RIPOSO * 3)
        expect(m.ferme).toBe(0)
        finito()
        await scarico
        await passa(RIPOSO)
        expect(m.ferme).toBe(1)
    })

    it('RP-15 the Code screen is in view; behind, the count begins', async () => {
        const via = uso.tieniInVistaR4()
        await passa(RIPOSO * 3)
        expect(m.ferme).toBe(0)
        vista('hidden')
        await passa(RIPOSO)
        expect(m.ferme).toBe(1)
        via()
        vista('visible')
        expect(uso.usoR4.inCorso).toBe(0)
    })

    it('RP-16 an engine without flows and a session without a folder are not a doubt', async () => {
        m.dati['/api/v1/sessions/s1/workflows'] = () => ({ stato: 503, corpo: '{"ok":false,"error":{"code":"WORKFLOW_STORE_UNAVAILABLE"}}' })
        m.dati['/api/v1/sessions/s1/terminals'] = () => ({ stato: 404, corpo: '{"ok":false,"error":{"code":"SESSION_NOT_FOUND"}}' })
        await passa(RIPOSO)
        expect(m.ferme).toBe(1)
    })
})

describe('the engine starts again at the next use, and no message is lost', () => {
    it('RP-20 a message to a resting engine waits for the port and leaves once', async () => {
        await passa(RIPOSO)
        expect(m.acceso).toBe(false)
        m.porta = 3000
        const invio = manda()
        await passa(5000)
        expect((await invio).stato).toBe(200)
        expect([partiti(), m.avvii]).toEqual([1, 2])
        // and it rests again
        await passa(RIPOSO)
        expect(m.ferme).toBe(2)
    })

    it('RP-21 two messages together start one engine', async () => {
        await passa(RIPOSO)
        m.porta = 1000
        const invii = Promise.all([manda(), manda()])
        await passa(2000)
        await invii
        expect([partiti(), m.avvii]).toEqual([2, 2])
    })

    it('RP-22 race: a use during the check cancels the stop', async () => {
        let invio: Promise<unknown> | null = null
        m.prima = (percorso) => { if (percorso.endsWith('/workflows')) invio ??= manda() }
        await passa(RIPOSO)
        await invio
        expect([m.ferme, partiti()]).toEqual([0, 1])
        await passa(RIPOSO)
        expect(m.ferme).toBe(1)
    })

    it('RP-23 race: a message written while the engine stops waits, starts it again and leaves once', async () => {
        let spento = (): void => {}
        m.ferma = () => new Promise((si) => { spento = si })
        await passa(RIPOSO)
        expect(m.ferme).toBe(1)
        const invio = manda()
        await passa(1000)
        // the old engine is still up: the message must not end inside it
        expect(partiti()).toBe(0)
        spento()
        await passa(1000)
        expect((await invio).stato).toBe(200)
        expect([partiti(), m.avvii, m.acceso]).toEqual([1, 2, true])
    })

    it('RP-24 race: who asks for the engine while it stops gets one that stays', async () => {
        let spento = (): void => {}
        m.ferma = () => new Promise((si) => { spento = si })
        await passa(RIPOSO)
        const pronto = ponte.talosR4Pronto()
        const acceso = ponte.talosR4Acceso()
        await passa(100)
        spento()
        await passa(100)
        expect(await pronto).toMatchObject({ acceso: true })
        await acceso
        expect([m.avvii, m.acceso]).toEqual([2, true])
        // and somebody still watches over it
        m.ferma = null
        await passa(RIPOSO)
        expect([m.ferme, m.acceso]).toEqual([2, false])
    })

    it('RP-25 behind, the stream of a screen does not wake the engine; back in view it does; a message always does', async () => {
        await passa(RIPOSO)
        vista('hidden')
        await expect(clienti.talosClienteR4().apriFlusso({ id: 'f', percorso: '/api/v1/sessions/s1/events' })).rejects.toThrow('TALOS_R4_SPENTO')
        await expect(clienti.talosClienteR4().richiesta({ metodo: 'GET', percorso: '/api/v1/sessions' })).rejects.toThrow('TALOS_R4_SPENTO')
        await clienti.talosClienteR4().chiudiFlusso({ id: 'f' })
        expect(m.avvii).toBe(1)
        vista('visible')
        await clienti.talosClienteR4().apriFlusso({ id: 'f', percorso: '/api/v1/sessions/s1/events' })
        expect([m.avvii, m.arrivate.at(-1)]).toEqual([2, 'STREAM'])
        await passa(RIPOSO)
        vista('hidden')
        await manda()
        expect([m.avvii, partiti()]).toEqual([3, 1])
    })

    it('RP-26 a stop that fails is tried again, and meanwhile a message still leaves', async () => {
        m.ferma = async () => { throw new Error('bridge') }
        await passa(RIPOSO)
        await passa(RIPOSO)
        expect([m.ferme, m.acceso]).toEqual([2, true])
        await manda()
        expect(partiti()).toBe(1)
        m.ferma = null
        await passa(RIPOSO)
        expect([m.ferme, m.acceso]).toEqual([3, false])
    })

    it('RP-27 an automation twenty hours away keeps the engine on, however long it waits', async () => {
        m.dati['/api/v1/automations'] = { items: [{ attiva: false, prossimaEsecuzione: null }, { attiva: true, prossimaEsecuzione: fra(20 * 60) }], automazioniNonLette: 0 }
        await passa(RIPOSO)
        expect([m.ferme, m.acceso]).toEqual([0, true])
        vista('hidden')
        await passa(3 * 60 * MINUTO)
        expect([m.ferme, m.avvii, m.acceso]).toEqual([0, 1, true])
    })

    it('RP-28 an automation that is off, or has no next run, lets the engine rest, and nothing starts it again', async () => {
        m.dati['/api/v1/automations'] = { items: [{ attiva: false, prossimaEsecuzione: fra(60) }, { attiva: true, prossimaEsecuzione: null }, { attiva: true }], automazioniNonLette: 0 }
        await passa(RIPOSO)
        expect([m.ferme, m.acceso]).toEqual([1, false])
        await passa(120 * MINUTO)
        expect([m.ferme, m.avvii]).toEqual([1, 1])
    })

    it('RP-29 a count that ran out while the app was frozen does not stop the engine as the person comes back', async () => {
        await passa(9 * MINUTO)
        vista('hidden')
        // frozen: the clock goes on, no timer fires
        vi.setSystemTime(Date.now() + 60 * MINUTO)
        vista('visible')
        await passa(MINUTO)
        expect(m.ferme).toBe(0)
        await passa(9 * MINUTO - 1000)
        expect(m.ferme).toBe(0)
        await passa(1000)
        expect(m.ferme).toBe(1)
    })

    it('RP-30 a voice in use (dictation, reading aloud) keeps the engine on', async () => {
        const voce = await import('@/lib/voce/voceInCorso')
        voce.talosSegnaVoce('dettatura', true)
        await passa(RIPOSO * 2)
        expect(m.ferme).toBe(0)
        voce.talosSegnaVoce('dettatura', false)
        await passa(RIPOSO)
        expect(m.ferme).toBe(1)
    })
})
