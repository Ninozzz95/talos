import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

/**
 * ⭐⭐⭐ 0.1.52, riga 282, cura 6 — L'OROLOGIO PARTE DAL TOCCO, non dal modello aperto.
 *
 * ## Il difetto, misurato
 *
 * gemma-4-E2B su GPU a cache fredda: ~76 s dal tocco alla prima parola, mentre lo
 * schermo ne mostrava 24,2 (`LEDGER-VELOCITA-MOTORE-LOCALE-2026-09-10.md:2408-2412`).
 * Il cronometro della riga parte a `generate_start`, cioè DOPO `native_open_done`:
 * 50 s di tensori e 5 s di JIT non esistevano per lo schermo. Senza questo numero
 * nessuna delle cure del primo caricamento si vede.
 *
 * ## La regola
 *
 * Il tocco si segna dove la persona lo fa: l'invio (la porta unica `chat.send`,
 * che serve composer, barra, riprova e coda) e la scelta di un modello locale. Il
 * numero è «dal tocco più recente al primo token visibile». ⛔ Il vecchio numero
 * (`firstVisibleMs`, dal via alla generazione) resta com'è: è il TTFT della
 * letteratura, ed è l'altro termine del confronto.
 */

const localEngine = vi.hoisted(() => {
    class TalosLocalEngineOpenError extends Error {}
    class TalosLocalEngineGenerationError extends Error {}
    return {
        TalosLocalEngineGenerationError,
        TalosLocalEngineOpenError,
        talosLocalInstalledModels: vi.fn(async () => []),
        talosLocalEngineStatus: vi.fn(),
        talosLocalEngineOpen: vi.fn(),
        talosLocalEngineOpenWithFallback: vi.fn(),
        talosCancelAutomaticProbe: vi.fn(async () => undefined),
        talosLocalEngineChatPlan: vi.fn(),
        talosLocalEnginePlanPrompt: vi.fn(async () => null),
        talosLocalEngineTemplateCapabilities: vi.fn(),
        talosKvBytesPerElement: () => 2,
        talosLocalEngineChatPrompt: vi.fn(),
        talosLocalEngineGenerate: vi.fn(),
        talosLocalEngineCancel: vi.fn(),
        talosLocalEngineClose: vi.fn(),
        talosLocalEngineTimings: vi.fn(async () => null),
        talosFreezePrefix: vi.fn(async () => null),
        talosThawPrefix: vi.fn(async () => null),
        talosEvictPrefixes: vi.fn(async () => null),
    }
})
vi.mock('@/services/localEngine', () => localEngine)
vi.mock('@/services/deviceCapacity', () => ({ talosMeasureDevice: vi.fn(async () => null) }))
vi.mock('@capacitor/core', () => ({ Capacitor: { Plugins: {} } }))

const { localAdapter } = await import('@/lib/chat/providers/localAdapter')
const trace = await import('@/lib/chat/providers/localTrace')
const { createChatStore } = await import('@/stores/chat')
const { createMemoryChatRepository } = await import('@/repositories/memoryChatRepository')
const { talosTestT } = await import('../../helpers/talosTestI18n')

function richiestaLocale() {
    return {
        model: {
            id: '/models/qwen.gguf', provider: 'local', displayName: 'Qwen',
            chatCompatibility: 'unknown', supportedParameters: [],
            inputModalities: ['text'], outputModalities: ['text'],
        },
        turns: [{ role: 'user', content: 'ciao' }],
        effort: 'low',
        thinking: false,
    }
}

async function generaConApertura(aperturaMs: number, primoVisibileMs: number): Promise<void> {
    localEngine.talosLocalEngineOpenWithFallback.mockImplementation(async () => {
        vi.advanceTimersByTime(aperturaMs)
        return { contextTokens: 4096 }
    })
    localEngine.talosLocalEngineGenerate.mockImplementation(
        async (_prompt: string, onDelta: (delta: string) => void) => {
            vi.advanceTimersByTime(primoVisibileMs)
            onDelta('Ciao!')
            vi.advanceTimersByTime(500)
            return { text: 'Ciao!', tokens: 6 }
        },
    )
    await localAdapter.streamComplete(
        richiestaLocale() as never,
        { apiKey: null, endpoint: null },
        { onChunk: () => {} } as never,
    )
}

describe('cura 6 — l orologio dal tocco al primo token', () => {
    beforeEach(() => {
        vi.useFakeTimers()
        vi.setSystemTime(new Date('2026-12-02T10:00:00.000Z'))
        trace.talosScordaMisureLocali()
        trace.talosScordaToccoLocale()
        localEngine.talosLocalEngineStatus.mockResolvedValue({
            available: true, backends: 'CPU', loadedPath: null, shape: null,
        })
        localEngine.talosLocalEngineTemplateCapabilities.mockResolvedValue({
            supportsToolCalls: false, supportsSystemRole: true,
        })
        localEngine.talosLocalEngineChatPlan.mockResolvedValue({
            prompt: 'p', promptTokens: 120, contextTokens: 4096,
        })
        localEngine.talosLocalEngineTimings.mockResolvedValue(null)
    })

    afterEach(() => {
        vi.useRealTimers()
    })

    it('TOCCO-01 il numero contiene l apertura del modello: tocco → apertura 5 s → primo token', async () => {
        trace.talosSegnaToccoLocale('send')
        vi.advanceTimersByTime(40) // dal tocco all'adattatore: il ponte JS
        await generaConApertura(5_000, 350)

        const misura = trace.talosRitiraMisuraLocale()
        expect(misura?.fromTouchMs).toBe(40 + 5_000 + 350)
        // ⛔ Il vecchio numero NON cambia: resta dal via alla generazione.
        expect(misura?.firstVisibleMs).toBe(350)
    })

    it('TOCCO-02 vale il tocco PIÙ RECENTE: scelta del modello, poi invio', async () => {
        trace.talosSegnaToccoLocale('model-choice')
        vi.advanceTimersByTime(30_000) // la persona scrive
        trace.talosSegnaToccoLocale('send')
        await generaConApertura(2_000, 100)

        expect(trace.talosRitiraMisuraLocale()?.fromTouchMs).toBe(2_100)
    })

    it('TOCCO-03 la scelta del modello da sola fa partire l orologio', async () => {
        trace.talosSegnaToccoLocale('model-choice')
        vi.advanceTimersByTime(1_000)
        await generaConApertura(3_000, 200)

        expect(trace.talosRitiraMisuraLocale()?.fromTouchMs).toBe(4_200)
    })

    it('TOCCO-04 AL CONTRARIO: senza tocco il numero MANCA, non vale il tempo della generazione', async () => {
        await generaConApertura(5_000, 350)

        const misura = trace.talosRitiraMisuraLocale()
        expect(misura?.fromTouchMs).toBeNull()
        expect(misura?.firstVisibleMs).toBe(350)
    })

    it('TOCCO-05 AL CONTRARIO: un tocco vecchio di oltre dieci minuti non è di questa risposta', async () => {
        trace.talosSegnaToccoLocale('send')
        vi.advanceTimersByTime(10 * 60_000 + 1)
        await generaConApertura(100, 100)

        expect(trace.talosRitiraMisuraLocale()?.fromTouchMs).toBeNull()
    })

    it('TOCCO-05b AL CONTRARIO: un tocco «nel futuro» (orologio del telefono tornato indietro) non vale', () => {
        trace.talosSegnaToccoLocale('send')
        vi.setSystemTime(new Date('2026-12-02T09:59:00.000Z'))
        expect(trace.talosLeggiToccoLocale()).toBeNull()
    })

    it('TOCCO-06 AL CONTRARIO: nessun token visibile, nessun numero dal tocco', async () => {
        trace.talosSegnaToccoLocale('send')
        localEngine.talosLocalEngineOpenWithFallback.mockResolvedValue({ contextTokens: 4096 })
        localEngine.talosLocalEngineGenerate.mockImplementation(async () => {
            vi.advanceTimersByTime(300)
            return { text: '', tokens: 0 }
        })
        await localAdapter.streamComplete(
            richiestaLocale() as never,
            { apiKey: null, endpoint: null },
            { onChunk: () => {} } as never,
        ).catch(() => undefined)

        const misura = trace.talosRitiraMisuraLocale()
        if (misura !== null) expect(misura.fromTouchMs).toBeNull()
    })

    it('TOCCO-07 la porta unica dell invio segna il tocco PRIMA di chiamare il modello', async () => {
        let toccoVistoDalModello: number | null = null
        const complete = vi.fn(async () => {
            toccoVistoDalModello = trace.talosLeggiToccoLocale()?.at ?? null
            return { text: 'ok', finishReason: 'stop' }
        })
        const store = createChatStore(complete as never, {
            repository: createMemoryChatRepository(),
            translate: talosTestT('en'),
        })
        await store.initialize()
        vi.setSystemTime(new Date('2026-12-02T10:05:00.000Z'))
        const prima = Date.now()
        await store.send('ciao')

        expect(complete).toHaveBeenCalled()
        expect(toccoVistoDalModello).not.toBeNull()
        expect(toccoVistoDalModello!).toBeGreaterThanOrEqual(prima)
        expect(trace.talosLeggiToccoLocale()?.origine).toBe('send')
    })

    it('TOCCO-08 AL CONTRARIO: un invio rifiutato (testo vuoto) non segna niente', async () => {
        const store = createChatStore(vi.fn() as never, {
            repository: createMemoryChatRepository(),
            translate: talosTestT('en'),
        })
        await store.initialize()
        expect(await store.send('   ')).toBe(false)
        expect(trace.talosLeggiToccoLocale()).toBeNull()
    })

    it('TOCCO-09 la scelta di un modello LOCALE segna il tocco, nel ramo locale e prima dell apertura anticipata', () => {
        const sorgente = readFileSync(resolve(process.cwd(), 'src/stores/chatController.ts'), 'utf8')
        const inizio = sorgente.indexOf('async function selectModel(id: string)')
        expect(inizio).toBeGreaterThanOrEqual(0)
        const corpo = sorgente.slice(inizio, sorgente.indexOf('const operations: Promise<unknown>[]', inizio))
        const ramoLocale = corpo.indexOf("if (profiloScelto?.provider === 'local') {")
        const segno = corpo.indexOf("talosSegnaToccoLocale('model-choice')")
        const apertura = corpo.indexOf('const apriInAnticipo')
        expect(ramoLocale).toBeGreaterThanOrEqual(0)
        expect(segno).toBeGreaterThan(ramoLocale)
        expect(segno).toBeLessThan(apertura)
    })
})
