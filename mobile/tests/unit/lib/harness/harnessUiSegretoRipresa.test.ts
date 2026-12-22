// @vitest-environment jsdom
/**
 * Riga 309, VELOCITÀ V1 (18/12/2026): il flusso degli eventi via tunnel col PC spento. Il server chiede `retry: 250` e il polyfill
 * `eventsource` riproverebbe quattro volte al secondo per sempre: dal secondo tentativo di fila senza un byte si riposa 1, 2, 4, 8,
 * 10 s; `online` e l'app di nuovo in vista chiudono il riposo subito; il primo byte di un corpo rimette il conto a zero.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const ponte = vi.hoisted(() => ({
    disponibile: vi.fn(() => true),
    leggi: vi.fn(),
}))
vi.mock('@/lib/harness/terminalePonte', () => ({
    talosTerminaleDisponibile: ponte.disponibile,
    leggiSegretoServerDalPonte: ponte.leggi,
}))

type FetchDellaLibreria = (input: string, init?: { headers?: Record<string, string>; signal?: AbortSignal }) => Promise<Response>
const costruiti = vi.hoisted(() => [] as Array<{ url: string, opzioni: { fetch: FetchDellaLibreria } }>)
vi.mock('eventsource', () => ({
    EventSource: class {
        constructor(url: string, opzioni: never) { costruiti.push({ url, opzioni }) }
    },
}))

const URL_FLUSSO = 'http://localhost:4174/api/v1/sessions/s1/events'

async function apri() {
    vi.resetModules()
    const m = await import('@/lib/harness/harnessUiSegreto')
    m.apriEventiServerCodice(URL_FLUSSO)
    return { m, chiedi: (init: { signal?: AbortSignal } = {}) => costruiti.at(-1)!.opzioni.fetch(URL_FLUSSO, init) }
}

/** Un tentativo come lo fa la libreria: la caduta (PC spento) la si raccoglie, qui conta solo QUANDO parte il fetch. */
const tenta = (chiedi: () => Promise<Response>) => chiedi().then(() => 'aperto', (e: unknown) => (e as Error).name)

describe('RIPRESA-TEL — il flusso via tunnel col PC spento non martella il relay', () => {
    beforeEach(() => {
        vi.useFakeTimers()
        ponte.disponibile.mockReturnValue(true)
        ponte.leggi.mockReset()
        ponte.leggi.mockResolvedValue({ ok: true, segreto: '1'.repeat(64), motivo: null })
        costruiti.length = 0
        vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('Failed to fetch') }))
    })
    afterEach(() => {
        vi.useRealTimers()
        vi.unstubAllGlobals()
    })

    it('RIPRESA-TEL-01 il primo tentativo parte subito, poi il riposo cresce 1, 2, 4, 8, 10 s e si ferma a 10', async () => {
        const { m, chiedi } = await apri()
        expect([1, 2, 3, 4, 5, 6, 7, 20].map(m.riposoPrimaDelTentativo)).toEqual([0, 1000, 2000, 4000, 8000, 10000, 10000, 10000])
        expect(await tenta(chiedi)).toBe('TypeError')
        expect(fetch).toHaveBeenCalledTimes(1)
        let fatti = 1
        for (const ms of [1000, 2000, 4000, 8000, 10000, 10000]) {
            const esito = tenta(chiedi)
            await vi.advanceTimersByTimeAsync(ms - 1)
            expect(fetch).toHaveBeenCalledTimes(fatti)
            await vi.advanceTimersByTimeAsync(1)
            expect(await esito).toBe('TypeError')
            fatti += 1
            expect(fetch).toHaveBeenCalledTimes(fatti)
        }
    })

    it('RIPRESA-TEL-02 la rete che torna (online) e l\'app di nuovo in vista chiudono il riposo subito', async () => {
        const { chiedi } = await apri()
        await tenta(chiedi)
        for (const [bersaglio, evento] of [[window, 'online'], [document, 'visibilitychange']] as const) {
            const prima = vi.mocked(fetch).mock.calls.length
            const esito = tenta(chiedi)
            await vi.advanceTimersByTimeAsync(10)
            expect(fetch).toHaveBeenCalledTimes(prima)
            bersaglio.dispatchEvent(new Event(evento))
            await vi.advanceTimersByTimeAsync(0)
            expect(await esito).toBe('TypeError')
            expect(fetch).toHaveBeenCalledTimes(prima + 1)
        }
    })

    it('RIPRESA-TEL-03 il primo byte di un corpo rimette il conto a zero: la caduta dopo riparte subito', async () => {
        const { chiedi } = await apri()
        await tenta(chiedi)
        vi.mocked(fetch).mockResolvedValueOnce(new Response(':ok\n\n', { status: 200 }))
        const fine = new AbortController()
        const aperto = chiedi({ signal: fine.signal })
        await vi.advanceTimersByTimeAsync(1000)
        const risposta = await aperto
        expect(risposta.status).toBe(200)
        const pezzo = await risposta.body!.getReader().read()
        expect(new TextDecoder().decode(pezzo.value)).toBe(':ok\n\n')
        fine.abort()
        const prima = vi.mocked(fetch).mock.calls.length
        const esito = tenta(chiedi)
        await vi.advanceTimersByTimeAsync(0)
        expect(await esito).toBe('TypeError')
        expect(fetch).toHaveBeenCalledTimes(prima + 1)
    })

    it('RIPRESA-TEL-04 la close() della libreria durante il riposo finisce con AbortError, senza chiedere', async () => {
        const { chiedi } = await apri()
        await tenta(chiedi)
        const fine = new AbortController()
        const esito = tenta(() => chiedi({ signal: fine.signal }))
        await vi.advanceTimersByTimeAsync(100)
        fine.abort()
        expect(await esito).toBe('AbortError')
        expect(fetch).toHaveBeenCalledTimes(1)
    })
})
