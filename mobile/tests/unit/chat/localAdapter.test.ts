import { beforeEach, describe, expect, it, vi } from 'vitest'
import { z } from 'zod'
import { runTalosAgentLoop } from '@/lib/tools/agentLoop'
import { executeTalosTool } from '@/lib/tools/executor'

const localEngine = vi.hoisted(() => {
    class TalosLocalEngineOpenError extends Error {
        readonly stage: string
        readonly nativeCode: string

        constructor(stage: string, nativeCode = 'TALOS_LLAMA_OPEN_FAILED') {
            super(nativeCode)
            this.stage = stage
            this.nativeCode = nativeCode
        }
    }
    class TalosLocalEngineGenerationError extends Error {
        readonly stage: string
        readonly nativeCode: string

        constructor(stage: string, nativeCode = 'TALOS_LLAMA_GENERATION_FAILED') {
            super(nativeCode)
            this.stage = stage
            this.nativeCode = nativeCode
        }
    }
    return {
        TalosLocalEngineGenerationError,
        TalosLocalEngineOpenError,
        talosLocalInstalledModels: vi.fn(),
        talosLocalEngineStatus: vi.fn(),
        talosLocalEngineOpen: vi.fn(),
        talosLocalEngineOpenWithFallback: vi.fn(),
        // D13 (01/10/2026): l'apertura per la chat interrompe la prova dei motori.
        talosCancelAutomaticProbe: vi.fn(async () => undefined),
        talosLocalEngineChatPlan: vi.fn(),
        talosLocalEnginePlanPrompt: vi.fn(),
        talosLocalEngineTemplateCapabilities: vi.fn(),
        /*
         * Non una spia: il valore VERO, perche' l'aritmetica del tetto ci si
         * appoggia e una spia che risponde `undefined` non farebbe fallire il
         * conto — lo farebbe rispondere un numero sbagliato in silenzio.
         * I due valori sono fissati da `tests/unit/models/kvCacheType.test.ts`,
         * dove `q8_0` vale 34/32 e non 1: un blocco q8_0 porta con se' la sua
         * scala.
         */
        talosKvBytesPerElement: (type: string | null | undefined) =>
            (type === 'q8_0' ? 34 / 32 : 2),
        talosLocalEngineChatPrompt: vi.fn(),
        talosLocalEngineGenerate: vi.fn(),
        talosLocalEngineCancel: vi.fn(),
        talosLocalEngineClose: vi.fn(),
        /*
         * ⛔ I due fatti che dicono DOVE può girare il modello. Il caso
         * normale di questa suite è quello di un telefono senza acceleratore
         * e senza misure — cioè «non chiedere niente», il comportamento di
         * sempre — e le prove che seguono lo cambiano una alla volta.
         */
        talosLocalEngineBackendFacts: vi.fn(async () => ({
            backendDevice: null,
            gpuLayersEffective: 0,
            offloadDevices: null,
            threadPoolSplit: null,
        })),
        talosLocalPerformanceProfiles: vi.fn(async () => [] as unknown[]),
        /*
         * ⛔ Il formato dei pesi entra nella decisione del backend dall'11/09:
         * `Q4_0` e' il caso in cui l'NPU ha senso, e queste prove riguardano
         * l'NPU e la GPU. Su `Q4_K_M` l'NPU misurava 55,7 t/s contro 206 della
         * GPU, ed e' coperto da `localBackendPlan.test.ts`.
         */
        talosLocalModelQuantisation: vi.fn(async () => 'Q4_0' as string | null),
        // B1: chiamata dopo ogni generazione riuscita per tracciare i tempi
        // nativi. `null` e' l'esito onesto gia' definito dalla funzione vera
        // quando non c'e' niente da riportare - non un valore inventato per
        // il test.
        talosLocalEngineTimings: vi.fn(async () => null),
    }
})
vi.mock('@/services/localEngine', () => localEngine)

const deviceCapacity = vi.hoisted(() => ({ talosMeasureDevice: vi.fn() }))
vi.mock('@/services/deviceCapacity', () => deviceCapacity)

/** La preferenza «CPU · GPU · Hexagon» vive nelle Preferences: qui, in memoria. */
const prefs = vi.hoisted(() => new Map<string, string>())
vi.mock('@capacitor/preferences', () => ({
    Preferences: {
        get: async ({ key }: { key: string }) => ({ value: prefs.get(key) ?? null }),
        set: async ({ key, value }: { key: string, value: string }) => { prefs.set(key, value) },
        remove: async ({ key }: { key: string }) => { prefs.delete(key) },
    },
}))

const GIB = 1024 * 1024 * 1024

/** Llama-3.2-3B-Instruct-IQ4_XS, come lo dichiara il file. */
const LLAMA_3B_SHAPE = {
    layers: 28,
    kvHeads: 8,
    headDim: 128,
    trainedContext: 131072,
    weightBytes: Math.round(1.75 * GIB),
    kvBytesPerElement: 2,
}

/** Un telefono stretto: il caso in cui un tetto scritto a mano PROMETTE troppo. */
const SMALL_PHONE = {
    totalRamBytes: 4 * GIB,
    availableRamBytes: Math.round(0.9 * GIB),
    lowMemoryThresholdBytes: Math.round(0.35 * GIB),
    freeStorageBytes: 8 * GIB,
    memoryBandwidthBytesPerSecond: null,
    thermal: 'none' as const,
    abiSupported: true,
}

const { localAdapter, prefissoResoDi, prefissoResoDiProiettato, talosApriPerIlCodice, talosLocalFinestraPerCompattazione, talosLocalTokenDellaRichiesta, talosScordaRiaperture } = await import('@/lib/chat/providers/localAdapter')
// ⛔ La chiave si importa, non si riscrive: due stringhe uguali a mano sono
// due stringhe che possono divergere, e il test smetterebbe di parlare del
// codice vero senza diventare rosso.
const { TALOS_LOCAL_BACKEND_PREFERENCE_KEY } = await import('@/lib/models/localBackendPreferenceStore')
const { talosProjectLocalToolConversation } = await import('@/lib/chat/localToolPromptProtocol')

/**
 * The difference between "you have no models" and "I could not look".
 *
 * They were the same sentence for as long as the code below existed: the walk
 * over the models folder answered null for a folder it could not open, the
 * caller read null as an empty list, and the model picker said "no models
 * available". The advice those two situations need is opposite — one means
 * download something, the other means downloading will change nothing — and on
 * 2026-08-01 the wrong one sent a real debugging session in the wrong direction
 * for three rounds, on a tablet with a two-gigabyte model in the folder.
 */
describe('local provider catalogue', () => {
    beforeEach(() => {
        localEngine.talosLocalInstalledModels.mockReset()
    })

    it('reports an empty device as empty, not as broken', async () => {
        localEngine.talosLocalInstalledModels.mockResolvedValue({ models: [], unreadable: [] })

        const catalog = await localAdapter.listModels(
            { apiKey: null, endpoint: null },
            (() => { throw new Error('the local engine must not reach the network') }) as never,
        )

        expect(catalog.models).toEqual([])
    })

    it('refuses to call a folder it could not open an empty device', async () => {
        localEngine.talosLocalInstalledModels.mockResolvedValue({
            models: [],
            unreadable: [{
                path: '/storage/emulated/0/Android/data/ai.talos/files/models',
                reason: 'AccessDeniedException: /storage/emulated/0/Android/data/ai.talos/files/models',
            }],
        })

        // The path travels with the error: a folder nobody can name is a folder
        // nobody can fix. Asserted on the parameters rather than on rendered
        // text so it holds in both languages.
        await expect(localAdapter.listModels(
            { apiKey: null, endpoint: null },
            (() => { throw new Error('unreachable') }) as never,
        )).rejects.toMatchObject({
            uiMessageKey: 'models.localModelsUnreadable',
            uiMessageParameters: {
                path: '/storage/emulated/0/Android/data/ai.talos/files/models',
            },
        })
    })

    it('still offers the models it could read when only part of the walk failed', async () => {
        localEngine.talosLocalInstalledModels.mockResolvedValue({
            models: [{ path: '/models/a/qwen.gguf', name: 'qwen.gguf', bytes: 1 }],
            unreadable: [{ path: '/models/b', reason: 'AccessDeniedException: /models/b' }],
        })

        // One locked folder must not hide the model beside it. The user can run
        // what is runnable, and a refusal here would take that away to report a
        // problem with something they were not asking for.
        const catalog = await localAdapter.listModels(
            { apiKey: null, endpoint: null },
            (() => { throw new Error('unreachable') }) as never,
        )

        expect(catalog.models.map((model) => model.id)).toEqual(['/models/a/qwen.gguf'])
    })
})


/**
 * ⛔ Il contesto aperto si controlla per PROPRIETÀ, non per numero esatto.
 *
 * Questi test pretendevano `8192`, che era la politica di allocazione
 * travestita da aspettativa: cambiandola per una ragione misurata — allocare
 * il doppio costa ~10% della generazione, perché ogni token rilegge la cache —
 * cadevano cinque test senza che niente fosse rotto.
 *
 * Ciò che devono proteggere è un'altra cosa, e resta: si apre **una volta
 * sola**, con un contesto che **regge** il fabbisogno e **non spreca**.
 */
function contestoAperto(finto: { mock: { calls: unknown[][] } }): number {
    const chiamate = finto.mock.calls
    const opzioni = chiamate[chiamate.length - 1]?.[1] as { contextTokens?: number } | undefined
    return opzioni?.contextTokens ?? 0
}

function reggeSenzaSprecare(ottenuto: number, promptTokens: number, completion = 1024): void {
    const necessario = promptTokens + completion + 1
    expect(ottenuto, 'il contesto deve REGGERE il fabbisogno').toBeGreaterThanOrEqual(necessario)
    expect(ottenuto, 'e non deve sprecare: il doppio costa il 10% della generazione')
        .toBeLessThan(necessario * 1.5)
}

describe('LOCAL-CONTEXT-PARITY-01 local chat open', () => {
    beforeEach(() => {
        localEngine.talosLocalEngineStatus.mockReset()
        localEngine.talosLocalEngineOpen.mockReset()
        localEngine.talosLocalEngineOpenWithFallback.mockReset()
        localEngine.talosLocalEngineChatPlan.mockReset()
        localEngine.talosLocalEnginePlanPrompt.mockReset()
        localEngine.talosLocalEngineTemplateCapabilities.mockReset()
        localEngine.talosLocalEngineTemplateCapabilities.mockResolvedValue({
            supportsTools: true,
            supportsToolCalls: true,
            supportsSystemRole: true,
            /*
             * ⛔ Dall'11/09 sul trasporto NATIVO gli attrezzi si offrono solo
             * se una grammatica puo' tenerli. Qui la fixture dichiara di si',
             * perche' queste prove riguardano il round-trip degli attrezzi; il
             * caso contrario ha le sue, sotto.
             */
            grammarForTools: true,
        })
        // Il lato nativo che NON sa contare prima di aprire: è la build più
        // vecchia, ed è il caso che deve continuare a funzionare com'era.
        localEngine.talosLocalEnginePlanPrompt.mockResolvedValue(null)
        localEngine.talosLocalEngineChatPrompt.mockReset()
        localEngine.talosLocalEngineGenerate.mockReset()
        deviceCapacity.talosMeasureDevice.mockReset()
        // Il caso normale di questa suite: nessuna misura. Che è anche il caso
        // reale di una build senza motore nativo — e deve LASCIAR PROVARE, non
        // rifiutare.
        deviceCapacity.talosMeasureDevice.mockResolvedValue(null)
        localEngine.talosLocalEngineStatus.mockResolvedValue({
            available: true,
            backends: 'CPU',
            loadedPath: null,
            shape: null,
        })
        localEngine.talosLocalEngineChatPrompt.mockResolvedValue('templated prompt')
        localEngine.talosLocalEngineChatPlan.mockResolvedValue({
            prompt: 'templated prompt',
            promptTokens: 120,
            contextTokens: 4096,
        })
        localEngine.talosLocalEngineGenerate.mockResolvedValue({ text: 'Ciao', tokens: 1 })
    })

    function input(path = '/models/qwen.gguf') {
        return {
            model: {
                id: path,
                provider: 'local',
                displayName: 'Qwen',
                chatCompatibility: 'unknown',
                supportedParameters: [],
                inputModalities: ['text'],
                outputModalities: ['text'],
            },
            turns: [{ role: 'user', content: 'Rispondi con ciao.' }],
            effort: 'low',
            thinking: false,
        }
    }

    it('opens through the shared 4096 policy instead of the former private 16384', async () => {
        localEngine.talosLocalEngineOpenWithFallback.mockResolvedValue({ contextTokens: 4096 })

        await localAdapter.complete(
            input() as never,
            { apiKey: null, endpoint: null },
            (() => { throw new Error('local must not use transport') }) as never,
        )

        expect(localEngine.talosLocalEngineOpenWithFallback).toHaveBeenCalledWith(
            '/models/qwen.gguf',
            { contextTokens: 4096, kvCacheType: 'f16' },
        )
        expect(localEngine.talosLocalEngineOpen).not.toHaveBeenCalled()
    })

    /**
     * ⛔⛔ TRONC-05 (D-LOC-1, owner 2026-10-23): il motore locale dice PERCHÉ si è fermato.
     *
     * `finishReason` era scritto a mano `'stop'`: una risposta tagliata al tetto (Spark, `producedTokens 1024` nel registro
     * del Pad) sembrava finita, il ciclo eseguiva una chiamata a metà e la riga «Si è fermata qui» non compariva mai.
     */
    it('TRONC-05 al tetto di token dice length, sotto dice stop', async () => {
        localEngine.talosLocalEngineOpenWithFallback.mockResolvedValue({ contextTokens: 4096 })
        const credenziale = { apiKey: null, endpoint: null }
        const trasporto = (() => { throw new Error('local must not use transport') }) as never

        localEngine.talosLocalEngineGenerate.mockResolvedValue({ text: '<html><body>', tokens: 1024 })
        const tagliata = await localAdapter.complete(input() as never, credenziale, trasporto)
        expect(tagliata.finishReason).toBe('length')

        localEngine.talosLocalEngineGenerate.mockResolvedValue({ text: 'Ciao', tokens: 3 })
        const finita = await localAdapter.complete(input() as never, credenziale, trasporto)
        expect(finita.finishReason).toBe('stop')
    })

    it('ALTRI-14 una risposta che era solo una chiamata grezza lo dice, le altre no', async () => {
        localEngine.talosLocalEngineOpenWithFallback.mockResolvedValue({ contextTokens: 4096 })
        const credenziale = { apiKey: null, endpoint: null }
        const trasporto = (() => { throw new Error('local must not use transport') }) as never
        const rispondi = async (text: string, tokens = 9, turns?: unknown[]) => {
            localEngine.talosLocalEngineGenerate.mockResolvedValue({ text, tokens })
            return localAdapter.complete({ ...input(), ...(turns ? { turns } : {}) } as never, credenziale, trasporto)
        }
        const grezza = '<function=cerca><parameter=q>meteo</parameter></function>'

        expect(await rispondi(grezza)).toMatchObject({ text: '', toolCallMissed: true })
        expect((await rispondi(`Ecco. ${grezza}`)).toolCallMissed).not.toBe(true)
        expect((await rispondi('')).toolCallMissed).not.toBe(true)
        expect((await rispondi(grezza, 1024)).toolCallMissed).not.toBe(true)
        expect((await rispondi('<think>Ci penso.</think>')).toolCallMissed).not.toBe(true)
        expect((await rispondi(grezza, 9, [
            ...(input() as unknown as { turns: unknown[] }).turns,
            { role: 'tool', content: 'fatto', toolCallId: 'c1', toolName: 'cerca' },
        ])).toolCallMissed).not.toBe(true)
    })

    it('RECINTO-05 il blocco di codice con dentro solo una chiamata offerta si raccoglie e non si mostra', async () => {
        localEngine.talosLocalEngineOpenWithFallback.mockResolvedValue({ contextTokens: 4096 })
        const rispondi = async (text: string) => {
            localEngine.talosLocalEngineGenerate.mockResolvedValue({ text, tokens: 9 })
            return localAdapter.complete({ ...input(), tools: [attrezzoCerca()], executableToolNames: ['cerca'] } as never, { apiKey: null, endpoint: null },
                (() => { throw new Error('local must not use transport') }) as never)
        }
        const recinto = '```xml\n<tool_call>{"name":"cerca","arguments":{"q":"meteo"}}</tool_call>\n```'
        const raccolta = await rispondi(recinto)
        expect(raccolta.toolCalls).toBeUndefined()
        expect(raccolta.chiamataNelTesto).toBe(true)
        expect(raccolta.text.trim()).toBe('')

        const ignota = recinto.replace('cerca', 'altro')
        const lasciata = await rispondi(ignota)
        expect(lasciata.toolCalls ?? []).toEqual([])
        expect(lasciata.chiamataNelTesto).toBeUndefined()
        expect(lasciata.text).toContain('<tool_call>')
    })

    /*
     * ⛔⛔ PAR-087 (29/12/2026): col template nativo conta solo la chiamata letta dal motore. Il testo che le somiglia non parte
     * mai, nemmeno col permesso «consenti»; si toglie, si segnala, e il ciclo chiede UNA volta di rifarla.
     */
    function attrezzoCerca(run = vi.fn(async () => ({ ok: true, content: 'trovato' }))) {
        return {
            name: 'cerca', title: 'Cerca', description: 'Cerca.', action: 'write' as const,
            input: z.object({ q: z.string() }), run,
        }
    }
    const NUDA = '{"name":"cerca","arguments":{"q":"meteo"}}'
    async function completa(generata: Record<string, unknown>, extra: Record<string, unknown> = {}, path?: string) {
        localEngine.talosLocalEngineOpenWithFallback.mockResolvedValue({ contextTokens: 4096 })
        localEngine.talosLocalEngineGenerate.mockResolvedValue({ tokens: 9, ...generata })
        return localAdapter.complete({ ...input(path), tools: [attrezzoCerca()], executableToolNames: ['cerca'], ...extra } as never,
            { apiKey: null, endpoint: null }, (() => { throw new Error('local must not use transport') }) as never)
    }
    /** Il giro vero: adattatore, ciclo, esecutore, con tutti i permessi su «consenti». */
    async function giro(risposte: Array<Record<string, unknown>>) {
        localEngine.talosLocalEngineOpenWithFallback.mockResolvedValue({ contextTokens: 4096 })
        localEngine.talosLocalEngineGenerate.mockReset()
        for (const risposta of risposte) localEngine.talosLocalEngineGenerate.mockResolvedValueOnce({ tokens: 9, ...risposta })
        const run = vi.fn(async () => ({ ok: true, content: 'trovato' }))
        const attrezzo = attrezzoCerca(run)
        const esito = await runTalosAgentLoop([{ role: 'user', content: 'Cerca il meteo' }], {
            complete: (turns) => localAdapter.complete({ ...input(), turns, tools: [attrezzo], executableToolNames: ['cerca'] } as never,
                { apiKey: null, endpoint: null }, (() => { throw new Error('local must not use transport') }) as never),
            execute: (call) => executeTalosTool(attrezzo as never, call.arguments, {
                permissions: { read: 'allow', write: 'allow', outbound: 'allow', execute: 'allow' },
                callId: call.id, isToolEnabled: () => true, requestConsent: async () => 'unanswered', audit: async () => {}, context: {} as never,
            }),
        })
        return { esito, run, generazioni: localEngine.talosLocalEngineGenerate.mock.calls.length }
    }

    it('NATIVO-01 permesso «consenti» e JSON nudo: nessuna esecuzione, una sola ripresa', async () => {
        const { esito, run, generazioni } = await giro([{ text: NUDA }, { text: 'Non posso cercare adesso.' }])
        expect(run).not.toHaveBeenCalled()
        expect(generazioni).toBe(2)
        expect(esito.text).toBe('Non posso cercare adesso.')
        expect(esito.azioneNonEseguita).toBeFalsy()
    })

    it('NATIVO-02 il modello insiste: ci si ferma alla seconda e si dice che l\'azione non è partita', async () => {
        const { esito, run, generazioni } = await giro([{ text: NUDA }, { text: NUDA }, { text: NUDA }])
        expect(run).not.toHaveBeenCalled()
        expect(generazioni).toBe(2)
        expect(esito.azioneNonEseguita).toBe(true)
        expect(esito.text).not.toContain('"cerca"')
    })

    it('NATIVO-03 testo e chiamate vere alternati: il tetto dei giri ferma comunque', async () => {
        const vera = (i: number) => ({ text: '', toolCalls: [{ id: `c${i}`, name: 'cerca', arguments: `{"q":"meteo ${i}"}` }] })
        const { run, generazioni } = await giro(Array.from({ length: 30 }, (_, i) => (i % 2 ? vera(i) : { text: NUDA })))
        // Cinque giri da due generazioni (ripresa + chiamata vera), il sesto rifiutato dal tetto, e la risposta che chiude.
        expect(generazioni).toBe(5 * 2 + 2 + 1)
        expect(run).toHaveBeenCalledTimes(5)
    })

    it('NATIVO-04 la chiamata in fondo alla prosa si toglie e si segnala, la prosa resta', async () => {
        const discorso = 'Per sapere che tempo fa domani guardo le previsioni della tua zona.'
        const esito = await completa({ text: `${discorso}\n${NUDA}` })
        expect(esito).toMatchObject({ text: discorso, chiamataNelTesto: true })
        expect(esito.toolCalls).toBeUndefined()
        expect(esito.toolCallMissed).toBeUndefined()
    })

    it('NATIVO-05 un esempio dentro il discorso e i dati chiesti dalla persona restano, senza segno', async () => {
        for (const text of [
            `Lo strumento si chiama così:\n\n\`\`\`json\n${NUDA}\n\`\`\`\n\nIl campo q è il testo da cercare, tutto il resto è facoltativo.`,
            '{"titolo":"Ricetta","passi":["taglia","cuoci"]}',
        ]) {
            const esito = await completa({ text })
            expect(esito.text).toBe(text)
            expect(esito.toolCalls).toBeUndefined()
            expect(esito.chiamataNelTesto).toBeUndefined()
        }
    })

    it('NATIVO-06 con la chiamata letta dal motore il testo è un doppione: si butta, nessun segno, una chiamata sola', async () => {
        const vera = [{ id: 'c1', name: 'cerca', arguments: '{"q":"meteo"}' }]
        for (const text of [NUDA, NUDA.replace('meteo', 'altro')]) {
            const esito = await completa({ text, toolCalls: vera })
            expect(esito.toolCalls?.map((c) => [c.name, c.arguments])).toEqual([['cerca', '{"q":"meteo"}']])
            expect(esito.text).toBe('')
            expect(esito.chiamataNelTesto).toBeUndefined()
        }
    })

    it('NATIVO-07 una seconda chiamata scritta nel testo accanto a quella vera non si aggiunge', async () => {
        const esito = await completa({
            text: NUDA, toolCalls: [{ id: 'c1', name: 'altra', arguments: '{}' }],
        }, { tools: [attrezzoCerca(), { ...attrezzoCerca(), name: 'altra', input: z.object({}) }] })
        expect(esito.toolCalls?.map((c) => c.name)).toEqual(['altra'])
        expect(esito.text).toBe('')
    })

    it('NATIVO-08 il blocco col segno del modello, sfuggito al motore, si segnala allo stesso modo', async () => {
        const esito = await completa({ text: `Cerco.<tool_call>${NUDA}</tool_call>` })
        expect(esito).toMatchObject({ text: 'Cerco.', chiamataNelTesto: true })
        expect(esito.toolCalls).toBeUndefined()
    })

    it('NATIVO-09 confine: senza strumenti nativi nel template la chiamata nel testo si legge ancora', async () => {
        localEngine.talosLocalEngineTemplateCapabilities.mockResolvedValue({
            supportsTools: false, supportsToolCalls: false, supportsSystemRole: true, grammarForTools: false,
        })
        const esito = await completa({ text: NUDA }, {}, '/models/gemma3-confine.gguf')
        expect(esito.toolCalls?.map((c) => [c.name, c.arguments])).toEqual([['cerca', '{"q":"meteo"}']])
        // ⛔ Owner 29/12 17:46: letta dal testo, e lo dice: a valle chiede sempre conferma
        expect(esito.toolCalls?.map((c) => c.provenienza)).toEqual(['testo'])
        expect(esito.chiamataNelTesto).toBeUndefined()
        expect(esito.text).toBe('')
    })

    it('DALTESTO-11: una chiamata riconosciuta dal motore porta il segno «motore»', async () => {
        const esito = await completa({ text: '', toolCalls: [{ id: 'c1', name: 'cerca', arguments: '{"q":"meteo"}' }] })
        expect(esito.toolCalls?.map((c) => [c.name, c.provenienza])).toEqual([['cerca', 'motore']])
    })

    /**
     * ⛔ La cache leggera va CHIESTA — e per due giorni nessuno l'ha fatto.
     *
     * Il motore sa crearla dall'8C, collaudo e ripiego in `f16` compresi, e il
     * predefinito nativo è `f16`. Visto sul Pad il 2026-08-07: una conversazione
     * da 8470 token girava con `kvCacheType: "f16"`, cioè 1,72 GB di cache dove
     * ne bastavano 0,91.
     *
     * ⭐ Ma la misura successiva ha cambiato la conclusione: **la leggera costa
     * il 40% del prefill** — 72,2 contro 43,6 token/s a parità di contesto e di
     * prompt, stesso modello e stessa sessione. Quindi non si chiede sempre: si
     * chiede la pesante finché ci sta, ed è quello che queste due prove fissano.
     */
    it('con margine chiede la cache PESANTE, che è la veloce', async () => {
        deviceCapacity.talosMeasureDevice.mockResolvedValue({
            totalRamBytes: 12 * GIB,
            availableRamBytes: 6 * GIB,
            lowMemoryThresholdBytes: Math.round(0.35 * GIB),
            freeStorageBytes: 8 * GIB,
            memoryBandwidthBytesPerSecond: null,
            thermal: 'none' as const,
            abiSupported: true,
        })
        localEngine.talosLocalEnginePlanPrompt.mockResolvedValue({
            promptTokens: 5779,
            shape: LLAMA_3B_SHAPE,
        })
        localEngine.talosLocalEngineOpenWithFallback.mockResolvedValue({ contextTokens: 8192 })
        localEngine.talosLocalEngineChatPlan.mockResolvedValue({
            prompt: 'qwen-8192',
            promptTokens: 5779,
            contextTokens: 8192,
        })

        await localAdapter.complete(
            input() as never,
            { apiKey: null, endpoint: null },
            (() => { throw new Error('local must not use transport') }) as never,
        )

        expect(localEngine.talosLocalEngineOpenWithFallback).toHaveBeenCalledWith(
            '/models/qwen.gguf',
            expect.objectContaining({ kvCacheType: 'f16' }),
        )
    })

    /**
     * ⭐ E la leggera solo quando è l'unico modo di avere la conversazione.
     *
     * I numeri sono la differenza fra le due cache su questo modello e questo
     * dispositivo, calcolati e non scelti: con 3,4 GiB liberi il tetto è **6144**
     * token in `f16` e **11776** in `q8_0`. Il fabbisogno è 6804. Cioè con la
     * cache veloce il messaggio verrebbe rifiutato, con la lenta passa — ed è
     * esattamente il caso in cui il 40% di prefill in più è il prezzo giusto.
     */
    it('e la leggera solo quando è l\'unico modo di avere la conversazione', async () => {
        deviceCapacity.talosMeasureDevice.mockResolvedValue({
            totalRamBytes: 12 * GIB,
            availableRamBytes: Math.round(3.4 * GIB),
            lowMemoryThresholdBytes: Math.round(0.35 * GIB),
            freeStorageBytes: 8 * GIB,
            memoryBandwidthBytesPerSecond: null,
            thermal: 'none' as const,
            abiSupported: true,
        })
        localEngine.talosLocalEnginePlanPrompt.mockResolvedValue({
            promptTokens: 5779,
            shape: LLAMA_3B_SHAPE,
        })
        localEngine.talosLocalEngineOpenWithFallback.mockResolvedValue({ contextTokens: 8192 })
        localEngine.talosLocalEngineStatus.mockResolvedValue({
            available: true,
            backends: 'CPU',
            loadedPath: null,
            shape: LLAMA_3B_SHAPE,
            kvCacheType: 'q8_0',
        })
        localEngine.talosLocalEngineChatPlan.mockResolvedValue({
            prompt: 'qwen-8192',
            promptTokens: 5779,
            contextTokens: 8192,
        })

        await localAdapter.complete(
            input() as never,
            { apiKey: null, endpoint: null },
            (() => { throw new Error('local must not use transport') }) as never,
        )

        expect(localEngine.talosLocalEngineOpenWithFallback).toHaveBeenCalledWith(
            '/models/qwen.gguf',
            expect.objectContaining({ kvCacheType: 'q8_0' }),
        )
        reggeSenzaSprecare(contestoAperto(localEngine.talosLocalEngineOpenWithFallback as never), 5779)
    })

    it('turns a final context failure into actionable localized provider metadata', async () => {
        localEngine.talosLocalEngineOpenWithFallback.mockRejectedValue(
            new localEngine.TalosLocalEngineOpenError('context'),
        )

        await expect(localAdapter.complete(
            input() as never,
            { apiKey: null, endpoint: null },
            (() => { throw new Error('local must not use transport') }) as never,
        )).rejects.toMatchObject({
            provider: 'local',
            operation: 'complete',
            message: 'TALOS_LOCAL_MODEL_OPEN_CONTEXT',
            uiMessageKey: 'models.localModelOpenContext',
        })
    })

    /**
     * ⭐⭐ IL CERCHIO SPEZZATO: si conta prima, si apre una volta sola.
     *
     * Il test sopra (`C45-RED-18H`) descrive il mondo di prima: apri a 4096,
     * scopri che servono 6804 token, riapri a 8192. Due aperture per un
     * messaggio — MISURATE sul Pad il 2026-08-07 a **2938 ms** la prima su un
     * modello da 1,8 GB, e molte di più su uno grande.
     *
     * Adesso il fabbisogno si conosce prima di caricare i pesi: `vocab_only`
     * carica il solo vocabolario, applica il template e conta, in **~200 ms**.
     * Stesso prompt, stessa aritmetica, **una** apertura.
     */
    it('con il piano anticipato apre UNA volta, già a 8192, per lo stesso prompt da 6804', async () => {
        localEngine.talosLocalEnginePlanPrompt.mockResolvedValue({
            promptTokens: 5779,
            shape: LLAMA_3B_SHAPE,
        })
        localEngine.talosLocalEngineOpenWithFallback.mockResolvedValue({ contextTokens: 8192 })
        localEngine.talosLocalEngineChatPlan.mockResolvedValue({
            prompt: 'qwen-8192',
            promptTokens: 5779,
            contextTokens: 8192,
        })

        await localAdapter.complete(
            input() as never,
            { apiKey: null, endpoint: null },
            (() => { throw new Error('local must not use transport') }) as never,
        )

        expect(localEngine.talosLocalEngineOpenWithFallback).toHaveBeenCalledWith(
            '/models/qwen.gguf',
            expect.objectContaining({ kvCacheType: 'f16' }),
        )
        reggeSenzaSprecare(contestoAperto(localEngine.talosLocalEngineOpenWithFallback as never), 5779)
        // ⛔ La riga che vale il lavoro: la seconda apertura non c'è più.
        expect(localEngine.talosLocalEngineOpen).not.toHaveBeenCalled()
    })

    /**
     * ⛔ Il SEGNO del tetto, prima di aprire.
     *
     * `talosMaxContextFor` sottrae i pesi dalla memoria libera, perché nasce per
     * la domanda «se caricassi questo modello, quanto contesto mi resterebbe?».
     * Dopo l'apertura i pesi vanno RIMESSI — `availableRamBytes` li ha già
     * scontati — ed è la correzione che il Doctor e la chat documentano
     * entrambi. Prima dell'apertura no: il modello non è in memoria, e rimetterli
     * regalerebbe un tetto che il dispositivo non può onorare.
     *
     * I numeri di questa prova sono la differenza fra i due segni, calcolata su
     * un dispositivo con 3,5 GiB liberi e un 3B da 1,75 GiB: **7168** col segno
     * giusto, **23552** con quello sbagliato. Il fabbisogno è 6804, quindi col
     * segno sbagliato si aprirebbe a 8192 — cioè oltre ciò che la memoria regge.
     */
    it('prima di aprire NON rimette i pesi nella memoria libera', async () => {
        deviceCapacity.talosMeasureDevice.mockResolvedValue({
            totalRamBytes: 12 * GIB,
            availableRamBytes: Math.round(3.5 * GIB),
            lowMemoryThresholdBytes: Math.round(0.35 * GIB),
            freeStorageBytes: 8 * GIB,
            memoryBandwidthBytesPerSecond: null,
            thermal: 'none' as const,
            abiSupported: true,
        })
        localEngine.talosLocalEnginePlanPrompt.mockResolvedValue({
            promptTokens: 5779,
            shape: LLAMA_3B_SHAPE,
        })
        localEngine.talosLocalEngineOpenWithFallback.mockResolvedValue({ contextTokens: 7168 })
        localEngine.talosLocalEngineStatus.mockResolvedValue({
            available: true,
            backends: 'CPU',
            loadedPath: null,
            shape: LLAMA_3B_SHAPE,
        })
        localEngine.talosLocalEngineChatPlan.mockResolvedValue({
            prompt: 'qwen-7168',
            promptTokens: 5779,
            contextTokens: 7168,
        })

        await localAdapter.complete(
            input() as never,
            { apiKey: null, endpoint: null },
            (() => { throw new Error('local must not use transport') }) as never,
        )

        expect(localEngine.talosLocalEngineOpenWithFallback).toHaveBeenCalledWith(
            '/models/qwen.gguf',
            expect.objectContaining({ kvCacheType: 'f16' }),
        )
        reggeSenzaSprecare(contestoAperto(localEngine.talosLocalEngineOpenWithFallback as never), 5779)
    })

    /**
     * Il lato nativo più vecchio — caso reale con le installazioni affiancate —
     * non sa contare prima di aprire. Deve tornare al comportamento di prima,
     * non rifiutare: una funzione che serve a RISPARMIARE un lavoro non deve
     * poter impedire quel lavoro.
     */
    it('senza piano anticipato riparte dal predefinito, come prima', async () => {
        localEngine.talosLocalEnginePlanPrompt.mockResolvedValue(null)
        localEngine.talosLocalEngineOpenWithFallback.mockResolvedValue({ contextTokens: 4096 })

        await localAdapter.complete(
            input() as never,
            { apiKey: null, endpoint: null },
            (() => { throw new Error('local must not use transport') }) as never,
        )

        expect(localEngine.talosLocalEngineOpenWithFallback).toHaveBeenCalledWith(
            '/models/qwen.gguf',
            { contextTokens: 4096, kvCacheType: 'f16' },
        )
    })

    it('C45-RED-18H reopens the same model exactly once at 8192 for the measured Qwen tool prompt', async () => {
        localEngine.talosLocalEngineOpenWithFallback.mockResolvedValue({ contextTokens: 4096 })
        localEngine.talosLocalEngineOpen.mockResolvedValue({ contextTokens: 8192 })
        localEngine.talosLocalEngineChatPlan
            .mockResolvedValueOnce({
                prompt: 'qwen-4096',
                promptTokens: 5779,
                contextTokens: 4096,
            })
            .mockResolvedValueOnce({
                prompt: 'qwen-8192',
                promptTokens: 5779,
                contextTokens: 8192,
            })

        await localAdapter.complete(
            input() as never,
            { apiKey: null, endpoint: null },
            (() => { throw new Error('local must not use transport') }) as never,
        )

        expect(localEngine.talosLocalEngineOpen).toHaveBeenCalledTimes(1)
        expect(localEngine.talosLocalEngineOpen).toHaveBeenCalledWith(
            '/models/qwen.gguf',
            expect.objectContaining({ kvCacheType: 'f16' }),
        )
        reggeSenzaSprecare(contestoAperto(localEngine.talosLocalEngineOpen as never), 5779)
        expect(localEngine.talosLocalEngineChatPlan).toHaveBeenCalledTimes(2)
        expect(localEngine.talosLocalEngineGenerate).toHaveBeenCalledWith(
            'qwen-8192',
            expect.any(Function),
            { maxTokens: 1024, stopAtEndOfGeneration: true },
        )
    })

    /**
     * C45-RED-19D — il rifiuto adesso viene da una MISURA, non da un numero.
     *
     * Il telefono è stretto e il modello è grande: il tetto onesto sta sotto ciò
     * che la conversazione chiede, quindi si rifiuta senza troncare e senza
     * generare. È lo stesso esito di prima, ottenuto per la ragione giusta —
     * e su un dispositivo capiente lo stesso codice non rifiuta più (sotto).
     */
    it('C45-RED-19D refuses above the MEASURED ceiling, without truncating or generating', async () => {
        localEngine.talosLocalEngineStatus.mockResolvedValue({
            available: true,
            backends: 'CPU',
            loadedPath: null,
            shape: LLAMA_3B_SHAPE,
        })
        deviceCapacity.talosMeasureDevice.mockResolvedValue(SMALL_PHONE)
        localEngine.talosLocalEngineOpenWithFallback.mockResolvedValue({ contextTokens: 4096 })
        localEngine.talosLocalEngineChatPlan.mockResolvedValue({
            prompt: 'too-large',
            promptTokens: 8000,
            contextTokens: 4096,
        })

        await expect(localAdapter.complete(
            input() as never,
            { apiKey: null, endpoint: null },
            (() => { throw new Error('local must not use transport') }) as never,
        )).rejects.toMatchObject({
            message: 'TALOS_LOCAL_PROMPT_TOO_LONG',
            uiMessageKey: 'models.localPromptTooLong',
        })
        expect(localEngine.talosLocalEngineOpen).not.toHaveBeenCalled()
        expect(localEngine.talosLocalEngineGenerate).not.toHaveBeenCalled()
    })

    /**
     * Lo STESSO prompt, su un tablet capiente, non si rifiuta più.
     *
     * È il difetto dell'owner: `PROVIDER_CHAT_FAILED` su un dispositivo da 12 GB
     * per un contesto che reggeva senza fatica. Le due prove sono gemelle
     * apposta — cambia solo il dispositivo, e cambia l'esito. Con un tetto
     * scritto a mano non potrebbero esistere entrambe.
     */
    it('C45-RED-19D the same conversation is served on a device that can hold it', async () => {
        localEngine.talosLocalEngineStatus.mockResolvedValue({
            available: true,
            backends: 'CPU',
            loadedPath: null,
            shape: LLAMA_3B_SHAPE,
        })
        deviceCapacity.talosMeasureDevice.mockResolvedValue({
            totalRamBytes: Math.round(11.2 * GIB),
            availableRamBytes: Math.round(4.47 * GIB),
            lowMemoryThresholdBytes: Math.round(0.5 * GIB),
            freeStorageBytes: 46 * GIB,
            memoryBandwidthBytesPerSecond: null,
            thermal: 'none',
            abiSupported: true,
        })
        localEngine.talosLocalEngineOpenWithFallback.mockResolvedValue({ contextTokens: 4096 })
        localEngine.talosLocalEngineOpen.mockResolvedValue({ contextTokens: 16384 })
        localEngine.talosLocalEngineChatPlan
            .mockResolvedValueOnce({ prompt: 'big-4096', promptTokens: 8000, contextTokens: 4096 })
            .mockResolvedValueOnce({ prompt: 'big-16384', promptTokens: 8000, contextTokens: 16384 })

        await localAdapter.complete(
            input() as never,
            { apiKey: null, endpoint: null },
            (() => { throw new Error('local must not use transport') }) as never,
        )

        expect(localEngine.talosLocalEngineOpen).toHaveBeenCalledWith(
            '/models/qwen.gguf',
            expect.objectContaining({ kvCacheType: 'f16' }),
        )
        reggeSenzaSprecare(contestoAperto(localEngine.talosLocalEngineOpen as never), 8000)
        expect(localEngine.talosLocalEngineGenerate).toHaveBeenCalled()
    })

    /*
     * ⭐⭐ P4-ter passo 2 (02/10/2026) — la compattazione della chat col modello locale ha bisogno della finestra VERA: non
     * il predefinito con cui si apre, ma il tetto del dispositivo fin dove il contesto può salire (`pianoDiApertura`), e il
     * numero vero dei token dell'ultima richiesta. Il motore li conosceva a ogni chiamata e non li diceva a nessuno.
     */
    it('LOCAL-COMP-01 dopo una risposta il motore dice il tetto del dispositivo e i token veri dell\'ultima richiesta', async () => {
        expect(talosLocalFinestraPerCompattazione('/models/mai-aperto.gguf')).toBeNull()
        localEngine.talosLocalEngineStatus.mockResolvedValue({ available: true, backends: 'CPU', loadedPath: null, shape: LLAMA_3B_SHAPE })
        deviceCapacity.talosMeasureDevice.mockResolvedValue({
            totalRamBytes: Math.round(11.2 * GIB), availableRamBytes: Math.round(4.47 * GIB), lowMemoryThresholdBytes: Math.round(0.5 * GIB),
            freeStorageBytes: 46 * GIB, memoryBandwidthBytesPerSecond: null, thermal: 'none', abiSupported: true,
        })
        localEngine.talosLocalEngineOpenWithFallback.mockResolvedValue({ contextTokens: 4096 })
        localEngine.talosLocalEngineOpen.mockResolvedValue({ contextTokens: 16384 })
        localEngine.talosLocalEngineChatPlan
            .mockResolvedValueOnce({ prompt: 'big-4096', promptTokens: 8000, contextTokens: 4096 })
            .mockResolvedValueOnce({ prompt: 'big-16384', promptTokens: 8000, contextTokens: 16384 })
        await localAdapter.complete(input() as never, { apiKey: null, endpoint: null }, (() => { throw new Error('local must not use transport') }) as never)
        const finestra = talosLocalFinestraPerCompattazione('/models/qwen.gguf')
        expect(finestra).not.toBeNull()
        expect(finestra!.promptTokens).toBe(8000)
        expect(finestra!.riservaUscita).toBeGreaterThan(0)
        // Il tetto è quello del dispositivo (ci sta la richiesta più la risposta), non il predefinito 4.096.
        expect(finestra!.finestraToken).toBeGreaterThanOrEqual(8000 + finestra!.riservaUscita)
        expect(talosLocalFinestraPerCompattazione('/models/altro.gguf')).toBeNull()
    })

    /**
     * Quando non c'è misura, l'ultima parola resta al motore.
     *
     * Rifiutare qui vorrebbe dire decidere al posto del dispositivo su un numero
     * che non abbiamo — cioè rimettere il muro, solo più in basso.
     */
    it('C45-RED-19D asks the engine instead of refusing when nothing could be measured', async () => {
        localEngine.talosLocalEngineOpenWithFallback.mockResolvedValue({ contextTokens: 4096 })
        localEngine.talosLocalEngineOpen.mockResolvedValue({ contextTokens: 16384 })
        localEngine.talosLocalEngineChatPlan
            .mockResolvedValueOnce({ prompt: 'p-4096', promptTokens: 8000, contextTokens: 4096 })
            .mockResolvedValueOnce({ prompt: 'p-16384', promptTokens: 8000, contextTokens: 16384 })

        await localAdapter.complete(
            input() as never,
            { apiKey: null, endpoint: null },
            (() => { throw new Error('local must not use transport') }) as never,
        )

        expect(localEngine.talosLocalEngineOpen).toHaveBeenCalledWith(
            '/models/qwen.gguf',
            expect.objectContaining({ kvCacheType: 'f16' }),
        )
        reggeSenzaSprecare(contestoAperto(localEngine.talosLocalEngineOpen as never), 8000)
    })

    /*
     * ⛔ LOCAL-COMP-02 — trovato sul Pad il 02/10 (P4-ter passo 2, Spark-X2.5-4B): senza un tetto misurato la finestra
     * registrata era il contesto APERTO per quella chiamata (poco più del bisogno), e la chat si compattava dopo ogni
     * risposta (soglia ~0,75 × quel contesto, superata sempre). Senza misura il limite vero non si sa: niente finestra,
     * e la compattazione parte solo quando il motore dice «contesto pieno».
     */
    /*
     * ⭐⭐ LOCAL-COMP-03 — owner 02/10 «estremamente precisa» ⇒ «Token veri»: il motore conta la richiesta col suo
     * tokenizzatore SENZA generare, con gli stessi turni e attrezzi che manderebbe una risposta vera.
     */
    it('LOCAL-COMP-03 conta i token veri della richiesta senza generare, con gli stessi argomenti di una risposta vera', async () => {
        localEngine.talosLocalEnginePlanPrompt.mockResolvedValue({ promptTokens: 1234, shape: null })
        const contati = await talosLocalTokenDellaRichiesta(input() as never)
        expect(contati).toBe(1234)
        expect(localEngine.talosLocalEngineGenerate).not.toHaveBeenCalled()
        expect(localEngine.talosLocalEngineOpen).not.toHaveBeenCalled()
        const argomentiContati = localEngine.talosLocalEnginePlanPrompt.mock.calls.at(-1)
        localEngine.talosLocalEnginePlanPrompt.mockClear()
        localEngine.talosLocalEngineOpenWithFallback.mockResolvedValue({ contextTokens: 4096 })
        localEngine.talosLocalEngineChatPlan.mockResolvedValue({ prompt: 'p', promptTokens: 1234, contextTokens: 4096 })
        await localAdapter.complete(input() as never, { apiKey: null, endpoint: null }, (() => { throw new Error('local must not use transport') }) as never)
        expect(localEngine.talosLocalEnginePlanPrompt.mock.calls[0]).toEqual(argomentiContati)
        localEngine.talosLocalEnginePlanPrompt.mockResolvedValue(null)
        expect(await talosLocalTokenDellaRichiesta(input() as never)).toBeNull()
    })

    /*
     * ⭐⭐ LOCAL-COMP-04 — owner 02/10 «Trovare il tetto vero»: sul Pad lo stato del motore dopo il caricamento non porta la
     * forma (b165), la pianificazione sì. La finestra della compattazione è il tetto calcolato da quella forma.
     */
    it('LOCAL-COMP-04 senza forma nello stato ma con la forma della pianificazione: il tetto vero del dispositivo', async () => {
        localEngine.talosLocalEngineStatus.mockResolvedValue({ available: true, backends: 'CPU', loadedPath: null, shape: null })
        localEngine.talosLocalEnginePlanPrompt.mockResolvedValue({ promptTokens: 8000, shape: LLAMA_3B_SHAPE })
        deviceCapacity.talosMeasureDevice.mockResolvedValue({
            totalRamBytes: Math.round(11.2 * GIB), availableRamBytes: Math.round(4.47 * GIB), lowMemoryThresholdBytes: Math.round(0.5 * GIB),
            freeStorageBytes: 46 * GIB, memoryBandwidthBytesPerSecond: null, thermal: 'none', abiSupported: true,
        })
        localEngine.talosLocalEngineOpenWithFallback.mockResolvedValue({ contextTokens: 16384 })
        localEngine.talosLocalEngineOpen.mockResolvedValue({ contextTokens: 16384 })
        localEngine.talosLocalEngineChatPlan.mockResolvedValue({ prompt: 'p', promptTokens: 8000, contextTokens: 16384 })
        await localAdapter.complete(input('/models/forma-dal-piano.gguf') as never, { apiKey: null, endpoint: null }, (() => { throw new Error('local must not use transport') }) as never)
        const finestra = talosLocalFinestraPerCompattazione('/models/forma-dal-piano.gguf')
        expect(finestra?.finestraToken).not.toBeNull()
        expect(finestra!.finestraToken!).toBeGreaterThanOrEqual(8000 + finestra!.riservaUscita)
    })

    /*
     * ⭐⭐ REG-COMP-11 — il tetto che scendeva mentre il contesto cresceva (P4-ter passo 2-bis, 02/10/2026, numeri del Pad).
     * Spark-X2.5-4B aperto a 6144 (f16): RAM libera 1.633.353.728 su 11.998.535.680, soglia 679.477.248. La RAM libera
     * ha già tolto pesi E cache aperta; il tetto rimetteva solo i pesi ⇒ 1792 token e «chiedono 6313, può darne 1792».
     * Owner «Pesi e cache aperta»: + 6144 × 147.456 = 905.969.664 byte ⇒ 8061 → 7936 (multiplo di 256). I margini fissi
     * del motore restano sottratti (lato prudente).
     */
    const SPARK_SHAPE = { layers: 36, kvHeads: 4, headDim: 256, trainedContext: 1_048_576, weightBytes: 2_594_836_480, kvBytesPerElement: 2 }
    const PAD_APERTO = {
        totalRamBytes: 11_998_535_680, availableRamBytes: 1_633_353_728, lowMemoryThresholdBytes: 679_477_248,
        freeStorageBytes: 46 * GIB, memoryBandwidthBytesPerSecond: null, thermal: 'none', abiSupported: true,
    }
    function sparkApertoA6144(path: string) {
        localEngine.talosLocalEngineStatus.mockResolvedValue({
            available: true, backends: 'CPU', loadedPath: path, shape: SPARK_SHAPE, contextTokens: 6144, kvCacheType: 'f16',
        })
        deviceCapacity.talosMeasureDevice.mockResolvedValue(PAD_APERTO)
        localEngine.talosLocalEngineOpen.mockResolvedValue({ contextTokens: 7936 })
        localEngine.talosLocalEngineChatPlan
            .mockResolvedValueOnce({ prompt: 'p-6144', promptTokens: 5288, contextTokens: 6144 })
            .mockResolvedValueOnce({ prompt: 'p-7936', promptTokens: 5288, contextTokens: 7936 })
    }

    it('LOCAL-CEIL-01 col contesto già aperto la cache aperta torna nel conto: la conversazione cresce invece di essere rifiutata', async () => {
        sparkApertoA6144('/models/spark.gguf')
        await localAdapter.complete(input('/models/spark.gguf') as never, { apiKey: null, endpoint: null }, (() => { throw new Error('local must not use transport') }) as never)
        const aperture = (localEngine.talosLocalEngineOpen as unknown as { mock: { calls: Array<[string, { contextTokens: number }]> } }).mock.calls
        expect(aperture.length).toBeGreaterThan(0)
        expect(aperture.at(-1)![1].contextTokens).toBeGreaterThanOrEqual(5288 + 1024 + 1)
        expect(aperture.at(-1)![1].contextTokens).toBeLessThanOrEqual(7936)
    })

    it('LOCAL-COMP-05 la finestra della compattazione è il tetto con la cache aperta rimessa (7936, non 1792)', async () => {
        sparkApertoA6144('/models/spark-finestra.gguf')
        await localAdapter.complete(input('/models/spark-finestra.gguf') as never, { apiKey: null, endpoint: null }, (() => { throw new Error('local must not use transport') }) as never)
        expect(talosLocalFinestraPerCompattazione('/models/spark-finestra.gguf')?.finestraToken).toBe(7936)
    })

    it('LOCAL-COMP-02 senza un tetto misurato la finestra resta ignota (mai il contesto appena aperto)', async () => {
        localEngine.talosLocalEngineOpenWithFallback.mockResolvedValue({ contextTokens: 4096 })
        localEngine.talosLocalEngineOpen.mockResolvedValue({ contextTokens: 16384 })
        localEngine.talosLocalEngineChatPlan
            .mockResolvedValueOnce({ prompt: 'p-4096', promptTokens: 8000, contextTokens: 4096 })
            .mockResolvedValueOnce({ prompt: 'p-16384', promptTokens: 8000, contextTokens: 16384 })
        await localAdapter.complete(input('/models/senza-misura.gguf') as never, { apiKey: null, endpoint: null }, (() => { throw new Error('local must not use transport') }) as never)
        const finestra = talosLocalFinestraPerCompattazione('/models/senza-misura.gguf')
        expect(finestra?.finestraToken).toBeNull()
        expect(finestra?.promptTokens).toBe(8000)
    })
})

/**
 * C45-RED-19N — la cucitura: il modello locale riempie il cassetto
 * «Ragionamento» come fanno i provider di rete.
 *
 * La prova sta QUI e non solo accanto al separatore puro, perché il difetto era
 * nella cucitura: il separatore non esisteva e l'adattatore mandava tutto in
 * `onChunk`. È la stessa lezione dell'avviso di partenza dei download.
 */
describe('C45-RED-19N reasoning is routed while it streams', () => {
    // `input()` dell'altro blocco e' fuori portata: qui serve il minimo.
    const richiesta = () => ({
        model: {
            id: '/models/qwen.gguf', provider: 'local', displayName: 'Qwen',
            chatCompatibility: 'unknown', supportedParameters: [],
            inputModalities: ['text'], outputModalities: ['text'],
        },
        turns: [{ role: 'user', content: 'Rispondi con PRONTO.' }],
        effort: 'low',
        thinking: false,
    })

    it('non manda mai il marcatore nella bolla, e riempie il ragionamento', async () => {
        localEngine.talosLocalEngineOpenWithFallback.mockResolvedValue({ contextTokens: 4096 })
        localEngine.talosLocalEngineChatPlan.mockResolvedValue({
            prompt: 'p', promptTokens: 100, contextTokens: 4096,
        })
        // Il motore consegna a pezzi arbitrari, col tag spezzato in mezzo.
        localEngine.talosLocalEngineGenerate.mockImplementation(
            async (_prompt: string, onDelta: (delta: string) => void) => {
                for (const pezzo of ['<thi', 'nk>rag', 'iono</th', 'ink>PRON', 'TO']) onDelta(pezzo)
                return { text: 'PRONTO', tokens: 2 }
            },
        )

        const testo: string[] = []
        const ragionamento: string[] = []
        localEngine.talosLocalEngineStatus.mockResolvedValue({
            available: true, backends: 'CPU', loadedPath: null, shape: null,
        })
        deviceCapacity.talosMeasureDevice.mockResolvedValue(null)
        await localAdapter.streamComplete(
            richiesta() as never,
            { apiKey: null, endpoint: null },
            {
                onChunk: (t: string) => testo.push(t),
                onReasoning: (t: string) => ragionamento.push(t),
            } as never,
        )

        expect(testo.join('')).toBe('PRONTO')
        expect(ragionamento.join('')).toBe('ragiono')
        // Nessun pezzo intermedio contiene il marcatore: è il punto di tutto.
        for (const pezzo of testo) expect(pezzo).not.toMatch(/<|>/)
    })

    it('DEBT-MOBILE-015 RED: honours an opening think tag already rendered in the prompt', async () => {
        localEngine.talosLocalEngineOpenWithFallback.mockResolvedValue({ contextTokens: 4096 })
        localEngine.talosLocalEngineChatPlan.mockResolvedValue({
            prompt: '<|im_start|>assistant\n<think>\n',
            promptTokens: 100,
            contextTokens: 4096,
        })
        localEngine.talosLocalEngineGenerate.mockImplementation(
            async (_prompt: string, onDelta: (delta: string) => void) => {
                for (const piece of [
                    'The user wants a recipe. ',
                    'I should answer in Italian.</thi',
                    'nk>Ciao! <|tool_call_start|>[library_search(query="x")]',
                    '<|tool_call_end|> Ecco la ricetta.',
                ]) onDelta(piece)
                return { text: 'Ciao! Ecco la ricetta.', tokens: 8 }
            },
        )
        localEngine.talosLocalEngineStatus.mockResolvedValue({
            available: true, backends: 'CPU', loadedPath: null, shape: null,
        })
        deviceCapacity.talosMeasureDevice.mockResolvedValue(null)

        const publicChunks: string[] = []
        const reasoningChunks: string[] = []
        await localAdapter.streamComplete(
            { ...richiesta(), thinking: true } as never,
            { apiKey: null, endpoint: null },
            {
                onChunk: (text: string) => publicChunks.push(text),
                onReasoning: (text: string) => reasoningChunks.push(text),
            } as never,
        )

        expect(publicChunks.join('')).toBe('Ciao!  Ecco la ricetta.')
        expect(reasoningChunks.join('')).toBe(
            'The user wants a recipe. I should answer in Italian.',
        )
        expect(publicChunks.join('')).not.toMatch(/The user|tool_call|library_search|think/)
    })

    it('GEMMA-06 (Pad 28/12): la chiamata di Gemma 4 non scorre a schermo e resta riconosciuta', async () => {
        const grezza = 'Cerco. <|tool_call>call:tool_search{query:<|"|>Impostazioni Bluetooth<|"|>}<tool_call|>'
        const toolCalls = [{ id: 'call_1', name: 'tool_search', arguments: '{"query":"Impostazioni Bluetooth"}' }]
        localEngine.talosLocalEngineOpenWithFallback.mockResolvedValue({ contextTokens: 4096 })
        localEngine.talosLocalEngineChatPlan.mockResolvedValue({ prompt: 'p', promptTokens: 100, contextTokens: 4096 })
        localEngine.talosLocalEngineStatus.mockResolvedValue({ available: true, backends: 'CPU', loadedPath: null, shape: null })
        deviceCapacity.talosMeasureDevice.mockResolvedValue(null)
        // Il parser nativo riesce (testo pulito) oppure rende il testo grezzo: a schermo e nel messaggio non cambia niente.
        for (const finale of ['Cerco. ', grezza]) {
            localEngine.talosLocalEngineGenerate.mockImplementation(
                async (_prompt: string, onDelta: (delta: string) => void) => {
                    for (const pezzo of grezza.match(/.{1,5}/gs)!) onDelta(pezzo)
                    return { text: finale, tokens: 8, toolCalls }
                },
            )
            const visti: string[] = []
            const esito = await localAdapter.streamComplete(
                { ...richiesta(), tools: [{
                    name: 'tool_search', title: 'Cerca', description: 'd', action: 'read',
                    input: z.object({ query: z.string() }), run: async () => ({ content: '' }),
                }] } as never,
                { apiKey: null, endpoint: null },
                { onChunk: (text: string) => visti.push(text) } as never,
            )
            expect(visti.join('')).toBe('Cerco. ')
            expect(esito.text.trim()).toBe('Cerco.')
            expect(esito.toolCalls).toEqual([expect.objectContaining({ name: 'tool_search' })])
        }
    })
})

/** La stessa richiesta usata dagli altri gruppi, qui a portata di questo. */
function richiestaLocale() {
    return {
        model: {
            id: '/models/qwen.gguf', provider: 'local', displayName: 'Qwen',
            chatCompatibility: 'unknown', supportedParameters: [],
            inputModalities: ['text'], outputModalities: ['text'],
        },
        turns: [{ role: 'user', content: 'Rispondi con PRONTO.' }],
        effort: 'low',
        thinking: false,
    }
}

/**
 * Fermarsi vuol dire fermare il NATIVO, non smettere di ascoltarlo.
 *
 * Owner 2026-08-06: «il pulsante stop non funziona bene nei modelli locali,
 * anzi non funziona proprio».
 *
 * Il difetto era che `talosLocalEngineCancel` **non era chiamata da nessuno**,
 * in tutto il progetto: la catena esisteva intera — flag atomico nel C++,
 * metodo nel plugin Java, funzione in TypeScript — e finiva nel vuoto. La chat
 * smetteva di mostrare le parole e il telefono continuava a macinare token con
 * la CPU al massimo finché il modello non finiva da solo.
 */
describe("lo Stop ferma il motore, non solo l'ascolto", () => {
    it('chiama il cancel nativo quando il segnale scatta a metà generazione', async () => {
        localEngine.talosLocalEngineOpenWithFallback.mockResolvedValue({ ok: true } as never)
        localEngine.talosLocalEngineChatPlan.mockResolvedValue({
            prompt: 'p', promptTokens: 10, contextTokens: 4096,
        })
        localEngine.talosLocalEngineStatus.mockResolvedValue({
            available: true, backends: 'CPU', loadedPath: null, shape: null,
        })
        deviceCapacity.talosMeasureDevice.mockResolvedValue(null)
        localEngine.talosLocalEngineCancel.mockClear()

        const controller = new AbortController()
        // Il motore parla, e a metà l'utente preme Stop.
        localEngine.talosLocalEngineGenerate.mockImplementation(
            async (_prompt: string, onDelta: (delta: string) => void) => {
                onDelta('sto rispon')
                controller.abort()
                await Promise.resolve()
                return { text: 'sto rispon', tokens: 2 }
            },
        )

        await localAdapter.streamComplete(
            richiestaLocale() as never,
            { apiKey: null, endpoint: null },
            { onChunk: () => {}, signal: controller.signal } as never,
        )

        expect(localEngine.talosLocalEngineCancel).toHaveBeenCalledTimes(1)
    })

    /**
     * E non lo chiama quando nessuno ha premuto niente: un annullamento
     * spontaneo a fine risposta fermerebbe la generazione SUCCESSIVA, che è un
     * difetto molto più difficile da capire di quello che stiamo curando.
     */
    it('non chiama il cancel se lo Stop non è stato premuto', async () => {
        localEngine.talosLocalEngineOpenWithFallback.mockResolvedValue({ ok: true } as never)
        localEngine.talosLocalEngineChatPlan.mockResolvedValue({
            prompt: 'p', promptTokens: 10, contextTokens: 4096,
        })
        localEngine.talosLocalEngineStatus.mockResolvedValue({
            available: true, backends: 'CPU', loadedPath: null, shape: null,
        })
        deviceCapacity.talosMeasureDevice.mockResolvedValue(null)
        localEngine.talosLocalEngineCancel.mockClear()
        localEngine.talosLocalEngineGenerate.mockImplementation(
            async (_p: string, onDelta: (d: string) => void) => {
                onDelta('tutto bene')
                return { text: 'tutto bene', tokens: 2 }
            },
        )

        const controller = new AbortController()
        await localAdapter.streamComplete(
            richiestaLocale() as never,
            { apiKey: null, endpoint: null },
            { onChunk: () => {}, signal: controller.signal } as never,
        )
        // E nemmeno DOPO: l'ascoltatore va staccato, o il prossimo Stop di
        // un'altra risposta fermerebbe anche questa.
        controller.abort()
        expect(localEngine.talosLocalEngineCancel).not.toHaveBeenCalled()
    })
})


/**
 * ⛔⛔ IL PROTOCOLLO DEGLI STRUMENTI NON ARRIVA MAI ALLO SCHERMO.
 *
 * RIPRODOTTO sul Pad l'11 agosto con `unsloth/Qwen3-1.7B-GGUF` Q4_K_M: a una
 * domanda di aritmetica in italiano, dove nessuno strumento serviva, la
 * risposta in chat era il CATALOGO degli strumenti — le nostre descrizioni,
 * alla lettera, dentro il formato del modello.
 *
 * ⛔ Questi casi stanno sull'ADATTATORE e non solo sulla regola pura: una
 * prova sulla funzione non dice niente su chi la chiama, ed è la lezione che
 * in questa sessione ho già pagato due volte.
 */
describe('⛔ F3 — il catalogo non finisce in chat', () => {
    /** Lo stesso ingresso minimo degli altri casi: qui conta solo l'USCITA. */
    const ingresso = () => ({
        model: {
            id: '/models/qwen.gguf', provider: 'local', displayName: 'Qwen',
            chatCompatibility: 'unknown', supportedParameters: [],
            inputModalities: ['text'], outputModalities: ['text'],
        },
        turns: [{ role: 'user', content: 'Quanto fa 6 + 6?' }],
        effort: 'low',
        thinking: false,
    })

    it('⭐ il testo del modello esce ripulito, sia risposta sia ragionamento', async () => {
        localEngine.talosLocalEngineGenerate.mockResolvedValue({
            text: '<tools> <tool_details> <tool_name>library_list</tool_name> '
                + '<tool_description>List every local Library file.</tool_description> '
                + '<tool_input>{}</tool_input> </tool_details> </tools>\nC = 2 kg.',
            reasoning: 'Vediamo. <tool_call>{"name":"x"}</tool_call> Poi rispondo.',
            tokens: 42,
        })

        const esito = await localAdapter.complete(
            ingresso() as never,
            { apiKey: null, endpoint: null },
            (() => { throw new Error('local must not use transport') }) as never,
        ) as { text: string, reasoning?: string }

        // ⛔ È questa la riga che morde: tolto il filtro dall'adattatore, qui
        // torna dentro tutto il catalogo.
        expect(esito.text).toBe('C = 2 kg.')
        expect(esito.text).not.toContain('tool_name')
        expect(esito.reasoning ?? '').not.toContain('tool_call')
        // E la prosa vera che stava attorno non si perde.
        expect(esito.reasoning ?? '').toContain('Poi rispondo.')
    })
})

/**
 * LOCAL-PARITY-TOOL-RESULT-02 — un locale deve ricevere il risultato nella
 * stessa forma canonica dei provider API. llama.cpp sa già renderizzare
 * `assistant.tool_calls` e `role: tool`; questo test protegge il ponte che
 * prima li cancellava.
 */
describe('LOCAL-PARITY-TOOL-RESULT-02 round-trip del risultato locale', () => {
    it('porta tool_calls, tool_call_id e nome fino a entrambi i planner nativi', async () => {
        localEngine.talosLocalEngineStatus.mockResolvedValue({
            available: true, backends: 'CPU', loadedPath: null, shape: null,
        })
        deviceCapacity.talosMeasureDevice.mockResolvedValue(null)
        localEngine.talosLocalEnginePlanPrompt.mockResolvedValue(null)
        localEngine.talosLocalEngineOpenWithFallback.mockResolvedValue({ contextTokens: 4096 })
        localEngine.talosLocalEngineChatPlan.mockResolvedValue({
            prompt: 'p', promptTokens: 100, contextTokens: 4096,
        })
        localEngine.talosLocalEngineGenerate.mockResolvedValue({
            text: 'Il valore è TALOS_NONCE_417.', tokens: 8,
        })

        const turns = [
            { role: 'user', content: 'Trova il valore.' },
            {
                role: 'assistant',
                content: '',
                toolCalls: [{
                    id: 'call_17', name: 'talos_diagnostic_echo',
                    arguments: '{"value":"TALOS_NONCE_417"}',
                }],
            },
            {
                role: 'tool',
                content: 'TALOS_NONCE_417',
                toolCallId: 'call_17',
                toolName: 'talos_diagnostic_echo',
            },
        ]

        await localAdapter.complete(
            {
                ...richiestaLocale(),
                turns,
            } as never,
            { apiKey: null, endpoint: null },
            (() => { throw new Error('local must not use transport') }) as never,
        )

        const planned = localEngine.talosLocalEnginePlanPrompt.mock.calls.at(-1)?.[1]
        const rendered = localEngine.talosLocalEngineChatPlan.mock.calls.at(-1)?.[0]
        for (const value of [planned, rendered]) {
            expect(value).toEqual(expect.arrayContaining([
                expect.objectContaining({
                    role: 'assistant',
                    tool_calls: [expect.objectContaining({ id: 'call_17' })],
                }),
                expect.objectContaining({
                    role: 'tool',
                    name: 'talos_diagnostic_echo',
                    tool_call_id: 'call_17',
                    content: 'TALOS_NONCE_417',
                }),
            ]))
        }
    })

    /**
     * ⭐⭐⭐ SENZA GRAMMATICA NON SI DANNO ATTREZZI — owner 11/09, «approvo».
     *
     * Misurato sul Pad lo stesso giorno: alla domanda «Come ti chiami»,
     * `Llama-3.2-3B-Q4_0` ha emesso `{"name":"tool_details",...}` e
     * `{"name":"library_list",...}`, ha scaricato sei documenti della Libreria
     * e ha chiesto di aprire una pagina web. Nel log: `peg-native`,
     * `grammatica: no`. In `common/chat.cpp` non esiste un handler per
     * Llama 3.x, quindi nessuna grammatica vincola l'uscita — e l'istruzione
     * contraria nel prompt c'e' gia' ed e' ignorata (When2Call, 2504.18851).
     */
    it('SENZA-GRAMMATICA-01 sul trasporto nativo gli attrezzi NON attraversano', async () => {
        localEngine.talosLocalEngineTemplateCapabilities.mockResolvedValue({
            supportsTools: true, supportsToolCalls: true, supportsSystemRole: true,
            grammarForTools: false,
        })
        localEngine.talosLocalEnginePlanPrompt.mockResolvedValue(null)
        localEngine.talosLocalEngineOpenWithFallback.mockResolvedValue({ contextTokens: 4096 })
        localEngine.talosLocalEngineChatPlan.mockResolvedValue({
            prompt: 'p', promptTokens: 10, contextTokens: 4096,
        })
        localEngine.talosLocalEngineGenerate.mockResolvedValue({ text: 'ok', tokens: 2 })

        const attrezzo = {
            name: 'talos_diagnostic_echo', title: 'Echo',
            description: 'Return one diagnostic value.', action: 'read' as const,
            input: z.object({ value: z.string() }), run: async () => ({ content: '' }),
        }
        await localAdapter.complete({
            ...richiestaLocale(),
            model: { ...richiestaLocale().model, id: '/models/llama32.gguf' },
            turns: [{ role: 'user', content: 'Come ti chiami' }],
            tools: [attrezzo],
        } as never, { apiKey: null, endpoint: null }, (() => {
            throw new Error('local must not use transport')
        }) as never)

        // ⛔ Il terzo argomento di planPrompt e' l'elenco degli attrezzi.
        expect(localEngine.talosLocalEnginePlanPrompt.mock.calls.at(-1)?.[2]).toBeUndefined()
        expect(localEngine.talosLocalEngineChatPlan.mock.calls.at(-1)?.[1]).toBeUndefined()
    })

    /**
     * ⛔⛔ AL CONTRARIO, ed e' la prova che il cancello non e' sempre chiuso:
     * lo stesso trasporto nativo, la stessa richiesta, ma la grammatica c'e' —
     * e gli attrezzi passano.
     */
    it('SENZA-GRAMMATICA-02 con la grammatica, sullo stesso trasporto, PASSANO', async () => {
        localEngine.talosLocalEngineTemplateCapabilities.mockResolvedValue({
            supportsTools: true, supportsToolCalls: true, supportsSystemRole: true,
            grammarForTools: true,
        })
        localEngine.talosLocalEnginePlanPrompt.mockResolvedValue(null)
        localEngine.talosLocalEngineOpenWithFallback.mockResolvedValue({ contextTokens: 4096 })
        localEngine.talosLocalEngineChatPlan.mockResolvedValue({
            prompt: 'p', promptTokens: 10, contextTokens: 4096,
        })
        localEngine.talosLocalEngineGenerate.mockResolvedValue({ text: 'ok', tokens: 2 })

        const attrezzo = {
            name: 'talos_diagnostic_echo', title: 'Echo',
            description: 'Return one diagnostic value.', action: 'read' as const,
            input: z.object({ value: z.string() }), run: async () => ({ content: '' }),
        }
        await localAdapter.complete({
            ...richiestaLocale(),
            model: { ...richiestaLocale().model, id: '/models/gemma4.gguf' },
            turns: [{ role: 'user', content: 'Come ti chiami' }],
            tools: [attrezzo],
        } as never, { apiKey: null, endpoint: null }, (() => {
            throw new Error('local must not use transport')
        }) as never)

        expect(localEngine.talosLocalEnginePlanPrompt.mock.calls.at(-1)?.[2]).toBeDefined()
    })

    it('LOCAL-PARITY-TEMPLATE-TRANSPORT-06 usa prompt-json-v1 per Gemma senza passare role tool al Jinja', async () => {
        localEngine.talosLocalEngineTemplateCapabilities.mockResolvedValue({
            supportsTools: false,
            supportsToolCalls: false,
            supportsSystemRole: true,
        })
        localEngine.talosLocalEngineStatus.mockResolvedValue({
            available: true, backends: 'CPU', loadedPath: null, shape: null,
        })
        deviceCapacity.talosMeasureDevice.mockResolvedValue(null)
        localEngine.talosLocalEnginePlanPrompt.mockResolvedValue(null)
        localEngine.talosLocalEngineOpenWithFallback.mockResolvedValue({ contextTokens: 4096 })
        localEngine.talosLocalEngineChatPlan.mockResolvedValue({
            prompt: 'gemma-prompt', promptTokens: 100, contextTokens: 4096,
        })
        localEngine.talosLocalEngineGenerate.mockResolvedValue({ text: 'TALOS_NONCE_417', tokens: 4 })

        const diagnosticTool = {
            name: 'talos_diagnostic_echo',
            title: 'Diagnostic echo',
            description: 'Return one diagnostic value.',
            action: 'read' as const,
            input: z.object({ value: z.string() }),
            run: async () => ({ content: '' }),
        }
        const turns = [
            { role: 'user', content: 'Trova il valore.' },
            {
                role: 'assistant',
                content: '',
                toolCalls: [{
                    id: 'call_17', name: 'talos_diagnostic_echo',
                    arguments: '{"value":"TALOS_NONCE_417"}',
                }],
            },
            {
                role: 'tool',
                content: 'TALOS_NONCE_417',
                toolCallId: 'call_17',
                toolName: 'talos_diagnostic_echo',
            },
        ]

        await localAdapter.complete({
            ...richiestaLocale(),
            model: {
                ...richiestaLocale().model,
                id: '/models/gemma.gguf',
                displayName: 'Gemma',
            },
            turns,
            tools: [diagnosticTool],
        } as never, { apiKey: null, endpoint: null }, (() => {
            throw new Error('local must not use transport')
        }) as never)

        const planned = localEngine.talosLocalEnginePlanPrompt.mock.calls.at(-1)
        const rendered = localEngine.talosLocalEngineChatPlan.mock.calls.at(-1)
        for (const candidate of [planned?.[1], rendered?.[0]]) {
            const projected = candidate as Array<{ role: string, content?: string }> | undefined
            expect(projected?.map((turn) => turn.role)).toEqual(['system', 'user', 'assistant', 'user'])
            expect(projected?.some((turn) => turn.role === 'tool')).toBe(false)
            expect(projected?.[0]?.content).toContain('TALOS prompt-json-v1 tool protocol')
            expect(projected?.at(-1)?.content).toContain('TALOS_NONCE_417')
        }
        expect(planned?.[2]).toBeUndefined()
        expect(rendered?.[1]).toBeUndefined()
    })

    /**
     * ⛔⛔ LINGUA-DOPO-IL-TOOL-01 — il filo, non la foglia.
     *
     * MISURATO sul Pad il 2026-08-19, `gemma-3-4b-it-Q4_K_M`:
     *
     *   «Ciao, come stai?»                 → «Ciao! Sto bene…»           ITALIANO ✓
     *   «Dimmi le coordinate del telefono» → «The phone's coordinates…»  INGLESE  ✗
     *
     * La riga sulla lingua c'è già, ma sta nel prompto di sistema — cioè PRIMA
     * di tutto — mentre l'inglese del tool è l'ultima cosa che il modello legge.
     * Il promemoria va anche dove guarda per ultimo.
     *
     * `linguaDopoIlTool.test.ts` prova la busta. Questo prova che il locale ci
     * ARRIVA: dall'interfaccia, attraverso il contratto del provider e
     * l'adattatore, fino ai turni che il motore riceve davvero. Senza questo,
     * la busta saprebbe fare una cosa che nessuno le chiede.
     */
    it('LINGUA-DOPO-IL-TOOL-01 porta il locale fino ai turni che il motore riceve', async () => {
        localEngine.talosLocalEngineTemplateCapabilities.mockResolvedValue({
            supportsTools: false,
            supportsToolCalls: false,
            supportsSystemRole: true,
        })
        localEngine.talosLocalEngineStatus.mockResolvedValue({
            available: true, backends: 'CPU', loadedPath: null, shape: null,
        })
        deviceCapacity.talosMeasureDevice.mockResolvedValue(null)
        localEngine.talosLocalEnginePlanPrompt.mockResolvedValue(null)
        localEngine.talosLocalEngineOpenWithFallback.mockResolvedValue({ contextTokens: 4096 })
        localEngine.talosLocalEngineChatPlan.mockResolvedValue({
            prompt: 'gemma-prompt', promptTokens: 100, contextTokens: 4096,
        })
        localEngine.talosLocalEngineGenerate.mockResolvedValue({ text: 'Sono a Roma.', tokens: 4 })

        const posizione = {
            name: 'device_location',
            title: 'Device location',
            description: 'Return the device coordinates.',
            action: 'read' as const,
            input: z.object({}),
            run: async () => ({ content: '' }),
        }
        const turns = [
            { role: 'user', content: 'Dimmi le coordinate del telefono' },
            {
                role: 'assistant',
                content: '',
                toolCalls: [{ id: 'call_9', name: 'device_location', arguments: '{}' }],
            },
            {
                role: 'tool',
                content: 'Latitude 41.899925, longitude 12.478631 (accurate to about 18 m).',
                toolCallId: 'call_9',
                toolName: 'device_location',
            },
        ]

        async function bustaCon(locale: string | null): Promise<string> {
            localEngine.talosLocalEngineChatPlan.mockClear()
            await localAdapter.complete({
                ...richiestaLocale(),
                model: { ...richiestaLocale().model, id: '/models/gemma.gguf', displayName: 'Gemma' },
                turns,
                tools: [posizione],
                locale,
            } as never, { apiKey: null, endpoint: null }, (() => {
                throw new Error('local must not use transport')
            }) as never)
            const inviati = localEngine.talosLocalEngineChatPlan.mock.calls.at(-1)?.[0] as
                Array<{ role: string, content?: string }> | undefined
            return inviati?.at(-1)?.content ?? ''
        }

        const conLingua = await bustaCon('it')
        expect(conLingua).toContain('Italian')
        // ⛔ DOPO i dati: se finisse prima, l'inglese del tool sarebbe di nuovo
        // l'ultima cosa letta e non avremmo spostato niente.
        expect(conLingua.indexOf('Italian')).toBeGreaterThan(conLingua.indexOf('41.899925'))

        // E al contrario: senza locale la busta resta quella di prima.
        const senzaLingua = await bustaCon(null)
        expect(senzaLingua).toContain('41.899925')
        expect(senzaLingua).not.toContain('Italian')
    })

    it('LOCAL-PARITY-SYSTEM-ROLE-07 non invia system a Gemma e conserva i bit nella cache', async () => {
        localEngine.talosLocalEngineTemplateCapabilities.mockClear()
        localEngine.talosLocalEngineTemplateCapabilities.mockResolvedValue({
            supportsTools: false,
            supportsToolCalls: false,
            supportsSystemRole: false,
        })
        localEngine.talosLocalEngineStatus.mockResolvedValue({
            available: true, backends: 'CPU', loadedPath: null, shape: null,
        })
        deviceCapacity.talosMeasureDevice.mockResolvedValue(null)
        localEngine.talosLocalEnginePlanPrompt.mockResolvedValue(null)
        localEngine.talosLocalEngineOpenWithFallback.mockResolvedValue({ contextTokens: 4096 })
        localEngine.talosLocalEngineChatPlan.mockResolvedValue({
            prompt: 'gemma-systemless', promptTokens: 100, contextTokens: 4096,
        })
        localEngine.talosLocalEngineGenerate.mockResolvedValue({ text: 'Pronto', tokens: 2 })

        const model = {
            ...richiestaLocale().model,
            id: '/models/gemma-systemless.gguf',
            displayName: 'Gemma systemless',
        }
        const input = {
            ...richiestaLocale(),
            model,
            system: 'TALOS_SYSTEM_SENTINEL',
            tools: [{
                name: 'talos_diagnostic_echo', title: 'Diagnostic echo',
                description: 'Return one diagnostic value.', action: 'read' as const,
                input: z.object({ value: z.string() }), run: async () => ({ content: '' }),
            }],
        }

        await localAdapter.complete(input as never, { apiKey: null, endpoint: null }, (() => {
            throw new Error('local must not use transport')
        }) as never)

        const first = (localEngine.talosLocalEngineChatPlan.mock.calls.at(-1)?.[0]) as Array<{ role: string, content?: string }> | undefined
        expect(first?.map((turn) => turn.role)).toEqual(['user'])
        expect(first?.[0]?.content).toContain('TALOS_SYSTEM_SENTINEL')
        expect(first?.[0]?.content).toContain('TALOS prompt-json-v1 tool protocol')

        // The cache must keep the measured `supportsSystemRole` bit with the
        // strategy. A second read that says otherwise cannot change the wire
        // shape for the same exact installed file during this app build.
        localEngine.talosLocalEngineTemplateCapabilities.mockResolvedValue({
            supportsTools: true,
            supportsToolCalls: true,
            supportsSystemRole: true,
        })
        await localAdapter.complete(input as never, { apiKey: null, endpoint: null }, (() => {
            throw new Error('local must not use transport')
        }) as never)

        const second = (localEngine.talosLocalEngineChatPlan.mock.calls.at(-1)?.[0]) as Array<{ role: string }> | undefined
        expect(second?.map((turn) => turn.role)).toEqual(['user'])
        expect(localEngine.talosLocalEngineTemplateCapabilities).toHaveBeenCalledTimes(1)
    })
})

/**
 * P1-3 — il prefisso AOT per `prompt-json-v1`, dove prima non si congelava
 * mai niente (la guardia tornava sempre `null` per questo trasporto).
 *
 * ⛔⛔ CR-09 è l'invariante che questi test provano, non solo la funzione:
 * il testo che si congela deve essere ESATTAMENTE quello che la generazione
 * vera manda al motore, mai una seconda versione ricostruita a parte. Un
 * bug qui non darebbe un errore — darebbe una risposta sbagliata dopo il
 * thaw, il modo peggiore di fallire (vedi `prefixCache.ts`).
 */
describe('P1-3 prefissoResoDiProiettato — il prefisso AOT per prompt-json-v1', () => {
    beforeEach(() => {
        vi.clearAllMocks()
    })

    const CAPABILITIES_PROMPT_JSON = {
        supportsTools: false,
        supportsToolCalls: false,
        supportsSystemRole: true,
    }

    const TOOLS = [{
        name: 'talos_diagnostic_echo',
        description: 'Return one diagnostic value.',
        parameters: { type: 'object', properties: { value: { type: 'string' } } },
    }]

    it('produce un prefisso non nullo — prima di questo blocco era SEMPRE null per questo trasporto', async () => {
        const SYSTEM_NON_NULLO = 'Sei TALOS. [test: non-nullo]'
        localEngine.talosLocalEngineChatPlan.mockResolvedValue({
            prompt: 'testo-reso-dal-motore', promptTokens: 900, contextTokens: 4096,
        })

        const testo = await prefissoResoDiProiettato(
            'prompt-json-v1', CAPABILITIES_PROMPT_JSON, SYSTEM_NON_NULLO, TOOLS, 'it', true,
        )

        expect(testo).toBe('testo-reso-dal-motore')
        expect(localEngine.talosLocalEngineChatPlan).toHaveBeenCalledTimes(1)
    })

    it('⛔⛔ CR-09 — MAI passa i tool al motore: sono già dentro il testo proiettato', async () => {
        const SYSTEM_CR09 = 'Sei TALOS. [test: CR-09]'
        localEngine.talosLocalEngineChatPlan.mockResolvedValue({
            prompt: 'x', promptTokens: 1, contextTokens: 4096,
        })

        await prefissoResoDiProiettato(
            'prompt-json-v1', CAPABILITIES_PROMPT_JSON, SYSTEM_CR09, TOOLS, 'it', true,
        )

        // Se la memoizzazione avesse trovato un altro test invece di
        // chiamare il motore, questa asserzione lo direbbe chiaramente —
        // invece di lasciar passare il test sotto per il motivo sbagliato.
        expect(localEngine.talosLocalEngineChatPlan).toHaveBeenCalledTimes(1)
        const chiamata = localEngine.talosLocalEngineChatPlan.mock.calls.at(-1)
        // Il secondo argomento di talosLocalEngineChatPlan è `tools`: se
        // qualcuno lo passasse di nuovo qui, il motore applicherebbe il
        // catalogo una seconda volta al template Jinja, sopra un testo che
        // già lo contiene come JSON — un prompt diverso da quello vero,
        // sotto la stessa identità di cache.
        expect(chiamata?.[1]).toBeUndefined()
    })

    /**
     * ⛔⛔⛔ VERIFICATO SUL PAD, 23/8 — questo test è nato ROTTO in un modo
     * grave: un turno di sistema da solo passato al motore vero produceva
     * SOLO `<start_of_turn>model` (4 token, il contenuto SPARITO), perché
     * Gemma non ha un ruolo system separato (ai.google.dev/gemma/docs/
     * core/prompt-structure). Il mock di questo test — che concatenava
     * `turns[0]?.content` — non poteva vederlo: era fedele a un'idea SBAGLIATA
     * di cosa il motore fa con un turno solitario, non al motore vero.
     *
     * ⇒ La cura (un turno utente SEGNAPOSTO dopo il sistema) rende il test
     * "bit-per-bit" concettualmente sbagliato: il testo congelato ora include
     * anche il rendering del segnaposto, quindi non può più essere uguale al
     * SOLO turno di sistema. L'invariante vero, quello che conta per CR-09,
     * è che i due testi condividano un prefisso comune LUNGO (system +
     * catalogo), divergendo solo in coda — dove il segnaposto finisce e un
     * messaggio vero comincia.
     */
    it('⭐ condivide un lungo prefisso comune col rendering della generazione VERA (diverge solo dove il messaggio vero comincia)', async () => {
        // Mock realistico: concatena i turni come farebbe un vero renderer di
        // template, non solo il primo — un mock che ignora il secondo turno
        // è esattamente il tipo di simulazione che ha nascosto il bug vero.
        localEngine.talosLocalEngineChatPlan.mockImplementation(async (turns: Array<{ content?: string }>) => ({
            prompt: turns.map((t) => t.content ?? '').join('|TURN|'),
            promptTokens: 1,
            contextTokens: 4096,
        }))

        const SYSTEM_PREFISSO_COMUNE = 'Sei TALOS. [test: prefisso-comune]'

        const testoCongelato = await prefissoResoDiProiettato(
            'prompt-json-v1', CAPABILITIES_PROMPT_JSON, SYSTEM_PREFISSO_COMUNE, TOOLS, 'it', true,
        )
        expect(testoCongelato).toBeTruthy()

        // La generazione vera (localAdapter.ts riga ~912) proietta l'INTERA
        // conversazione — qui simulata con lo STESSO system/tools/locale ma
        // un messaggio utente VERO, diverso dal segnaposto.
        const projectionConversazioneVera = talosProjectLocalToolConversation({
            transport: 'prompt-json-v1',
            capabilities: CAPABILITIES_PROMPT_JSON,
            turns: [
                { role: 'system', content: SYSTEM_PREFISSO_COMUNE },
                { role: 'user', content: 'Un messaggio vero, diverso dal segnaposto.' },
            ],
            tools: TOOLS,
            locale: 'it',
        })
        const renderConversazioneVera = projectionConversazioneVera.turns
            .map((t) => t.content ?? '').join('|TURN|')

        let prefissoComune = 0
        while (
            prefissoComune < testoCongelato!.length
            && prefissoComune < renderConversazioneVera.length
            && testoCongelato![prefissoComune] === renderConversazioneVera[prefissoComune]
        ) prefissoComune += 1

        // Il prefisso comune deve coprire l'intero system + catalogo tool
        // (centinaia di caratteri), non fermarsi a pochi caratteri come
        // farebbe se il segnaposto non funzionasse.
        expect(prefissoComune).toBeGreaterThan(300)
        // E deve fermarsi PRIMA della fine di entrambi i testi: sono
        // volutamente diversi in coda, non identici.
        expect(prefissoComune).toBeLessThan(testoCongelato!.length)
        expect(prefissoComune).toBeLessThan(renderConversazioneVera.length)
    })

    it('⛔⛔ AL CONTRARIO — un segnaposto VUOTO farebbe ricomparire il bug (provato sul motore vero)', async () => {
        // `projectPromptJson` scarta un turno utente con `content` falsy
        // (`if (turn.content) …`): un segnaposto vuoto sparirebbe prima di
        // raggiungere il motore, e si tornerebbe al turno-di-sistema-solo
        // che produce `<start_of_turn>model` senza contenuto.
        const projectionConSegnaposteVuoto = talosProjectLocalToolConversation({
            transport: 'prompt-json-v1',
            capabilities: CAPABILITIES_PROMPT_JSON,
            turns: [
                { role: 'system', content: 'Sei TALOS. [test: segnaposto-vuoto]' },
                { role: 'user', content: '' },
            ],
            tools: TOOLS,
            locale: 'it',
        })
        expect(projectionConSegnaposteVuoto.turns).toHaveLength(1)
        expect(projectionConSegnaposteVuoto.turns[0]?.role).toBe('system')
    })

    it('nessun system → null, come il percorso nativo esistente', async () => {
        const testo = await prefissoResoDiProiettato(
            'prompt-json-v1', CAPABILITIES_PROMPT_JSON, undefined, TOOLS, 'it', true,
        )
        expect(testo).toBeNull()
        expect(localEngine.talosLocalEngineChatPlan).not.toHaveBeenCalled()
    })

    it('memoizza: due chiamate identiche interrogano il motore una volta sola', async () => {
        const SYSTEM_MEMO = 'Sei TALOS. [test: memoizza]'
        localEngine.talosLocalEngineChatPlan.mockResolvedValue({
            prompt: 'memo', promptTokens: 1, contextTokens: 4096,
        })

        await prefissoResoDiProiettato('prompt-json-v1', CAPABILITIES_PROMPT_JSON, SYSTEM_MEMO, TOOLS, 'it', true)
        await prefissoResoDiProiettato('prompt-json-v1', CAPABILITIES_PROMPT_JSON, SYSTEM_MEMO, TOOLS, 'it', true)

        expect(localEngine.talosLocalEngineChatPlan).toHaveBeenCalledTimes(1)
    })

    it('AL CONTRARIO — cambiare i tool cambia la chiave: non è la stessa cache', async () => {
        const SYSTEM_AL_CONTRARIO = 'Sei TALOS. [test: al-contrario]'
        localEngine.talosLocalEngineChatPlan
            .mockResolvedValueOnce({ prompt: 'con-un-tool', promptTokens: 1, contextTokens: 4096 })
            .mockResolvedValueOnce({ prompt: 'con-due-tool', promptTokens: 1, contextTokens: 4096 })

        const primo = await prefissoResoDiProiettato(
            'prompt-json-v1', CAPABILITIES_PROMPT_JSON, SYSTEM_AL_CONTRARIO, TOOLS, 'it', true,
        )
        const secondo = await prefissoResoDiProiettato(
            'prompt-json-v1', CAPABILITIES_PROMPT_JSON, SYSTEM_AL_CONTRARIO, [...TOOLS, TOOLS[0]!], 'it', true,
        )

        expect(primo).not.toBe(secondo)
        expect(localEngine.talosLocalEngineChatPlan).toHaveBeenCalledTimes(2)
    })
})

/**
 * ⛔⛔⛔ TROVATO IL 24/8 sul Pad reale, non da un test: `prefissoResoDi`
 * (il gemello di `prefissoResoDiProiettato` per il trasporto NATIVO —
 * Llama-3.2 e ogni altro modello che riceve `tools` passati al template
 * Jinja invece che dentro il testo) aveva lo STESSO bug del turno di
 * sistema solitario, mai corretto qui. Sintomo diverso: non testo
 * sparito, un'eccezione esplicita del template (`Cannot put tools in
 * the first user message when there's no first user message!`),
 * catturata in silenzio dal `catch` — il prefisso semplicemente non si
 * congelava mai per nessun modello a trasporto nativo.
 */
describe('P1-3 prefissoResoDi — stesso bug del turno solitario, trasporto nativo', () => {
    beforeEach(() => {
        vi.clearAllMocks()
    })

    const TOOLS_NATIVI = [{
        name: 'talos_diagnostic_echo',
        description: 'Return one diagnostic value.',
        parameters: { type: 'object', properties: { value: { type: 'string' } } },
    }]

    it('produce un prefisso non nullo con i tool passati NATIVAMENTE', async () => {
        localEngine.talosLocalEngineChatPlan.mockResolvedValue({
            prompt: 'testo-reso-nativo', promptTokens: 900, contextTokens: 4096,
        })

        const testo = await prefissoResoDi('Sei TALOS. [test: nativo-non-nullo]', TOOLS_NATIVI, true)

        expect(testo).toBe('testo-reso-nativo')
        expect(localEngine.talosLocalEngineChatPlan).toHaveBeenCalledTimes(1)
    })

    it('⛔⛔ manda un turno utente SEGNAPOSTO dopo il sistema — questo è esattamente la cura', async () => {
        localEngine.talosLocalEngineChatPlan.mockResolvedValue({
            prompt: 'x', promptTokens: 1, contextTokens: 4096,
        })

        await prefissoResoDi('Sei TALOS. [test: segnaposto-nativo]', TOOLS_NATIVI, true)

        const chiamata = localEngine.talosLocalEngineChatPlan.mock.calls.at(-1)
        const turni = chiamata?.[0] as Array<{ role: string, content: string }>
        expect(turni).toHaveLength(2)
        expect(turni[0]).toMatchObject({ role: 'system' })
        // Non una stringa vuota: un turno utente senza contenuto sarebbe
        // ambiguo quanto nessun turno affatto per lo stesso template.
        expect(turni[1]?.role).toBe('user')
        expect(turni[1]?.content).toBeTruthy()
    })

    it('a differenza del trasporto proiettato, i tool VANNO passati nativamente (non sono già nel testo)', async () => {
        localEngine.talosLocalEngineChatPlan.mockResolvedValue({
            prompt: 'x', promptTokens: 1, contextTokens: 4096,
        })

        await prefissoResoDi('Sei TALOS. [test: tool-nativi]', TOOLS_NATIVI, true)

        const chiamata = localEngine.talosLocalEngineChatPlan.mock.calls.at(-1)
        // Secondo argomento di talosLocalEngineChatPlan è `tools`: qui, a
        // differenza di CR-09 sul trasporto proiettato, DEVE essere quello
        // vero — è l'unico posto in cui il modello li riceve per questo
        // trasporto.
        expect(chiamata?.[1]).toBe(TOOLS_NATIVI)
    })

    it('⭐ condivide un lungo prefisso comune col rendering della generazione VERA (diverge solo dove il messaggio vero comincia)', async () => {
        localEngine.talosLocalEngineChatPlan.mockImplementation(async (turns: Array<{ content?: string }>) => ({
            prompt: turns.map((t) => t.content ?? '').join('|TURN|'),
            promptTokens: 1,
            contextTokens: 4096,
        }))

        const SYSTEM_PREFISSO_COMUNE_NATIVO = 'Sei TALOS. [test: prefisso-comune-nativo]'

        const testoCongelato = await prefissoResoDi(SYSTEM_PREFISSO_COMUNE_NATIVO, TOOLS_NATIVI, true)
        expect(testoCongelato).toBeTruthy()

        // La generazione vera manda lo stesso system, poi il messaggio VERO
        // dell'utente al posto del segnaposto — nessun projector di mezzo
        // per questo trasporto, i turni vanno diretti al motore. Stesso
        // mock di sopra (`mockImplementation` concatena i turni), chiamato
        // direttamente qui per simulare il percorso vero.
        const { prompt: renderConversazioneVera } = await localEngine.talosLocalEngineChatPlan(
            [
                { role: 'system', content: SYSTEM_PREFISSO_COMUNE_NATIVO },
                { role: 'user', content: 'Un messaggio vero, diverso dal segnaposto.' },
            ],
            TOOLS_NATIVI,
            true,
        )

        let prefissoComune = 0
        while (
            prefissoComune < testoCongelato!.length
            && prefissoComune < renderConversazioneVera.length
            && testoCongelato![prefissoComune] === renderConversazioneVera[prefissoComune]
        ) prefissoComune += 1

        // Calcolato dai pezzi veri, non a occhio (stessa disciplina di
        // "assert outcome, not the call"): entrambi i testi condividono
        // `system + '|TURN|'` per intero — il mock unisce i CONTENUTI dei
        // turni, mai i ruoli — e divergono esattamente al carattere dopo,
        // dove il segnaposto ('.') e il messaggio vero ('U'...) differiscono.
        expect(prefissoComune).toBe(`${SYSTEM_PREFISSO_COMUNE_NATIVO}|TURN|`.length)
        expect(prefissoComune).toBeLessThan(testoCongelato!.length)
        expect(prefissoComune).toBeLessThan(renderConversazioneVera.length)
    })

    it('nessun system → null, nessuna chiamata al motore', async () => {
        const testo = await prefissoResoDi(undefined, TOOLS_NATIVI, true)
        expect(testo).toBeNull()
        expect(localEngine.talosLocalEngineChatPlan).not.toHaveBeenCalled()
    })

    it('memoizza: due chiamate identiche interrogano il motore una volta sola', async () => {
        localEngine.talosLocalEngineChatPlan.mockResolvedValue({
            prompt: 'memo-nativo', promptTokens: 1, contextTokens: 4096,
        })

        await prefissoResoDi('Sei TALOS. [test: memoizza-nativo]', TOOLS_NATIVI, true)
        await prefissoResoDi('Sei TALOS. [test: memoizza-nativo]', TOOLS_NATIVI, true)

        expect(localEngine.talosLocalEngineChatPlan).toHaveBeenCalledTimes(1)
    })

    it('AL CONTRARIO — cambiare i tool cambia la chiave: non è la stessa cache', async () => {
        localEngine.talosLocalEngineChatPlan
            .mockResolvedValueOnce({ prompt: 'con-un-tool-nativo', promptTokens: 1, contextTokens: 4096 })
            .mockResolvedValueOnce({ prompt: 'con-due-tool-nativi', promptTokens: 1, contextTokens: 4096 })

        const primo = await prefissoResoDi('Sei TALOS. [test: al-contrario-nativo]', TOOLS_NATIVI, true)
        const secondo = await prefissoResoDi(
            'Sei TALOS. [test: al-contrario-nativo]', [...TOOLS_NATIVI, TOOLS_NATIVI[0]!], true,
        )

        expect(primo).not.toBe(secondo)
        expect(localEngine.talosLocalEngineChatPlan).toHaveBeenCalledTimes(2)
    })
})

/**
 * ⭐⭐⭐ DOVE gira il modello — la direttiva dell'owner, provata sul percorso
 * di apertura VERO.
 *
 * Owner 2026-09-10: «LA SCELTA RESTA ALL UTENTE, SCEGLIE SEMPRE LUI, CPU GPU O
 * HEXAGON, DI DEFAULT SCEGLIAMO QUELLO PIU VELOCE (DI SOLITO GPU)».
 *
 * ⛔⛔ PERCHÉ QUESTE PROVE STANNO QUI E NON SOLO SUL MODULO PURO. Il modulo che
 * decide (`lib/models/localBackendChoice.ts`) aveva già i suoi test verdi ed
 * era **ORFANO**: zero import in tutto `src/`. Una prova che chiama la
 * funzione direttamente sarebbe rimasta verde anche in quel mondo — cioè non
 * avrebbe misurato niente di ciò che conta. Queste passano dall'unica porta
 * che ogni messaggio attraversa, `localAdapter.complete`, e diventano ROSSE se
 * quella porta smette di chiamare la decisione.
 */
describe('la scelta del backend attraversa l apertura, non resta un modulo', () => {
    beforeEach(() => {
        prefs.clear()
        localEngine.talosLocalEngineStatus.mockReset()
        localEngine.talosLocalEngineOpen.mockReset()
        localEngine.talosLocalEngineOpenWithFallback.mockReset()
        localEngine.talosLocalEngineChatPlan.mockReset()
        localEngine.talosLocalEnginePlanPrompt.mockReset()
        localEngine.talosLocalEngineTemplateCapabilities.mockReset()
        localEngine.talosLocalEngineChatPrompt.mockReset()
        localEngine.talosLocalEngineGenerate.mockReset()
        localEngine.talosLocalPerformanceProfiles.mockReset()
        localEngine.talosLocalEngineBackendFacts.mockReset()
        deviceCapacity.talosMeasureDevice.mockReset()
        deviceCapacity.talosMeasureDevice.mockResolvedValue(null)
        localEngine.talosLocalEngineTemplateCapabilities.mockResolvedValue({
            supportsTools: true, supportsToolCalls: true, supportsSystemRole: true,
        })
        localEngine.talosLocalEnginePlanPrompt.mockResolvedValue(null)
        localEngine.talosLocalPerformanceProfiles.mockResolvedValue([])
        localEngine.talosLocalEngineBackendFacts.mockResolvedValue({
            backendDevice: null, gpuLayersEffective: 0, offloadDevices: null, threadPoolSplit: null,
        })
        // Il telefono dell'owner in RELEASE: due registry, la CPU e l'Adreno.
        localEngine.talosLocalEngineStatus.mockResolvedValue({
            available: true, backends: 'CPU,OpenCL', loadedPath: null, shape: null,
        })
        localEngine.talosLocalEngineOpenWithFallback.mockResolvedValue({ contextTokens: 4096 })
        localEngine.talosLocalEngineChatPrompt.mockResolvedValue('templated prompt')
        localEngine.talosLocalEngineChatPlan.mockResolvedValue({
            prompt: 'templated prompt', promptTokens: 120, contextTokens: 4096,
        })
        localEngine.talosLocalEngineGenerate.mockResolvedValue({ text: 'Ciao', tokens: 1 })
    })

    function messaggio(path = '/models/qwen.gguf') {
        return {
            model: {
                id: path,
                provider: 'local',
                displayName: 'Qwen',
                chatCompatibility: 'unknown',
                supportedParameters: [],
                inputModalities: ['text'],
                outputModalities: ['text'],
            },
            turns: [{ role: 'user', content: 'Rispondi con ciao.' }],
            effort: 'low',
            thinking: false,
        }
    }

    async function invia(path = '/models/qwen.gguf') {
        await localAdapter.complete(
            messaggio(path) as never,
            { apiKey: null, endpoint: null },
            (() => { throw new Error('local must not use transport') }) as never,
        )
    }

    /** Un profilo misurato: quello che `qualifyBackend` scrive dopo un sondaggio vero. */
    function profilo(registry: string, ttftMs: number, decodeTokPerSec: number) {
        return {
            backendRegistry: registry,
            backendDevice: registry === 'CPU' ? null : 'Adreno',
            outcome: 'CORRECT' as const,
            ttftMs,
            decodeTokPerSec,
            qualificationLevel: 'Q1' as const,
            measuredAtMs: 1_757_500_000_000,
        }
    }

    /**
     * ⛔⛔ LA PROVA CHE MORDE SULL'ORFANEZZA.
     *
     * Se qualcuno stacca l'aggancio — cioè se `localBackendChoice.ts` torna a
     * essere un modulo che nessuno chiama — l'apertura torna a non nominare
     * niente e questa riga diventa rossa. È l'unica prova del gruppo che non
     * potrebbe restare verde in un mondo dove la decisione è di nuovo morta.
     */
    it('MORDE — la misura vince e il bersaglio viene NOMINATO all apertura', async () => {
        localEngine.talosLocalPerformanceProfiles.mockResolvedValue([
            profilo('CPU', 3_000, 9),
            profilo('OpenCL', 1_200, 24),
        ])

        await invia()

        expect(localEngine.talosLocalEngineOpenWithFallback).toHaveBeenCalledWith(
            '/models/qwen.gguf',
            expect.objectContaining({ gpuLayers: -1, backend: 'OpenCL' }),
        )
        // ⛔ E il modello viene interrogato sui SUOI profili, non su un elenco
        // globale: una misura presa su un altro file non parla di questo.
        expect(localEngine.talosLocalPerformanceProfiles).toHaveBeenCalledWith('/models/qwen.gguf')
    })

    /**
     * ⛔⛔ SCELTO non è IN USO: dopo aver aperto si CHIEDE al motore che cosa ha
     * risolto davvero, e non lo si deduce da ciò che gli era stato chiesto.
     *
     * «Backend selezionabile non equivale a backend realmente utilizzato» —
     * la ricerca dell'owner sul difetto di PocketPal. Due letture dei fatti
     * nativi per una apertura: una per decidere, una per verificare. Se la
     * seconda sparisce, questa riga diventa rossa.
     */
    it('MORDE — dopo l apertura si verifica che cosa sta girando DAVVERO', async () => {
        localEngine.talosLocalPerformanceProfiles.mockResolvedValue([
            profilo('CPU', 3_000, 9),
            profilo('OpenCL', 1_200, 24),
        ])

        await invia()

        expect(localEngine.talosLocalEngineBackendFacts).toHaveBeenCalledTimes(2)
    })

    /**
     * ⛔ (a) LA SCELTA MANUALE VINCE SEMPRE — anche quando la misura dice il
     * contrario, e soprattutto allora: è il caso in cui un'euristica sarebbe
     * tentata di «correggere» la persona.
     */
    it('AL CONTRARIO — la scelta manuale della persona batte la misura', async () => {
        prefs.set(
            TALOS_LOCAL_BACKEND_PREFERENCE_KEY,
            JSON.stringify({ mode: 'manual', manual: 'cpu' }),
        )
        localEngine.talosLocalPerformanceProfiles.mockResolvedValue([
            // La GPU è nettamente più veloce: l'euristica, da sola, la sceglierebbe.
            profilo('CPU', 3_000, 9),
            profilo('OpenCL', 1_200, 24),
        ])

        await invia()

        const opzioni = localEngine.talosLocalEngineOpenWithFallback.mock.calls[0]![1] as Record<string, unknown>
        expect(opzioni.gpuLayers).toBe(0)
        // Nessun bersaglio nominato: la CPU non è un dispositivo di offload.
        expect(opzioni).not.toHaveProperty('backend')
    })

    it('AL CONTRARIO — la persona chiede la GPU e la ottiene, senza misure', async () => {
        prefs.set(
            TALOS_LOCAL_BACKEND_PREFERENCE_KEY,
            JSON.stringify({ mode: 'manual', manual: 'gpu' }),
        )
        localEngine.talosLocalPerformanceProfiles.mockResolvedValue([])

        await invia()

        expect(localEngine.talosLocalEngineOpenWithFallback).toHaveBeenCalledWith(
            '/models/qwen.gguf',
            expect.objectContaining({ gpuLayers: -1, backend: 'OpenCL' }),
        )
    })

    /**
     * ⛔ La persona chiede Hexagon, che oggi non è compilato: NON si sostituisce
     * in silenzio. Si resta sul pavimento e lo si dichiara — «ho scelto Hexagon
     * e giro su CPU senza saperlo» è il difetto che si sta battendo.
     */
    it('AL CONTRARIO — un backend chiesto e assente NON diventa un altro backend', async () => {
        prefs.set(
            TALOS_LOCAL_BACKEND_PREFERENCE_KEY,
            JSON.stringify({ mode: 'manual', manual: 'hexagon' }),
        )

        await invia()

        const opzioni = localEngine.talosLocalEngineOpenWithFallback.mock.calls[0]![1] as Record<string, unknown>
        expect(opzioni.gpuLayers).toBe(0)
        expect(opzioni).not.toHaveProperty('backend')
    })

    /**
     * ⛔ (b) SENZA MISURA NON SI INVENTA UN PREDEFINITO — e «non inventare» qui
     * vuol dire non passare NIENTE.
     *
     * Scrivere `gpuLayers: 0` sarebbe un default silenzioso con l'aria di una
     * decisione, e spegnerebbe l'arbitro nativo (`TalosBackendChoice`) che
     * legge l'evidenza del sondaggio. L'apertura resta identica a quella di
     * ieri: contesto e cache, nient'altro.
     */
    // ⭐ CAMBIATO APPOSTA il 01/10/2026 (owner D10): con la GPU a bordo e
    // nessuna misura l'apertura chiede il motore SUGGERITO e lo nomina — sul
    // Pad la CPU dava 116 s alla prima parola. Senza acceleratori resta il
    // vecchio «non chiedere niente» (caso sotto).
    it('D10 — nessuna scelta e nessuna misura: l apertura chiede il suggerito, NOMINATO', async () => {
        await invia()

        expect(localEngine.talosLocalEngineOpenWithFallback).toHaveBeenCalledWith(
            '/models/qwen.gguf',
            { contextTokens: 4096, kvCacheType: 'f16', gpuLayers: -1, backend: 'OpenCL' },
        )
    })

    /**
     * ⭐ CANC-01 — D13 (owner, 01/10/2026): «una copia sola». Se la prova dei
     * motori sta girando quando la persona scrive, l'apertura la interrompe e
     * ASPETTA che abbia liberato la memoria prima di aprire il modello della
     * chat. Sul Pad due copie insieme hanno fatto chiudere l'app (OOM KILL).
     */
    it('CANC-01 prima di aprire il modello della chat interrompe la prova in corso', async () => {
        await invia()

        const interrompi = localEngine.talosCancelAutomaticProbe.mock.invocationCallOrder[0]
        const apri = localEngine.talosLocalEngineOpenWithFallback.mock.invocationCallOrder[0]
        expect(interrompi).toBeDefined()
        expect(apri).toBeDefined()
        expect(interrompi!).toBeLessThan(apri!)
    })

    it('AL CONTRARIO — nessuna scelta, nessuna misura e sola CPU: l apertura non chiede DOVE', async () => {
        localEngine.talosLocalEngineStatus.mockResolvedValue({
            available: true, backends: 'CPU', loadedPath: null, shape: null,
        })

        await invia()

        expect(localEngine.talosLocalEngineOpenWithFallback).toHaveBeenCalledWith(
            '/models/qwen.gguf',
            { contextTokens: 4096, kvCacheType: 'f16' },
        )
    })

    /**
     * ⛔ Un registry che non si è registrato in questa build non esiste, per
     * quanto la misura ne parli: sulle build di DEBUG l'acceleratore non è a
     * bordo (§9 del ledger 2026-09-10) e una misura vecchia non lo riporta in
     * vita.
     */
    it('AL CONTRARIO — una misura su un backend che questa build non ha non lo nomina', async () => {
        localEngine.talosLocalEngineStatus.mockResolvedValue({
            available: true, backends: 'CPU', loadedPath: null, shape: null,
        })
        localEngine.talosLocalPerformanceProfiles.mockResolvedValue([profilo('OpenCL', 1_200, 24)])

        await invia()

        expect(localEngine.talosLocalEngineOpenWithFallback).toHaveBeenCalledWith(
            '/models/qwen.gguf',
            { contextTokens: 4096, kvCacheType: 'f16' },
        )
    })

    /**
     * ⛔ E il motore che dichiara ZERO bersagli di offload chiude la questione:
     * il registry c'è, i dispositivi no.
     */
    it('AL CONTRARIO — zero dispositivi di offload: la GPU chiesta non c e', async () => {
        prefs.set(
            TALOS_LOCAL_BACKEND_PREFERENCE_KEY,
            JSON.stringify({ mode: 'manual', manual: 'gpu' }),
        )
        localEngine.talosLocalEngineBackendFacts.mockResolvedValue({
            backendDevice: null, gpuLayersEffective: 0, offloadDevices: 0, threadPoolSplit: null,
        })

        await invia()

        const opzioni = localEngine.talosLocalEngineOpenWithFallback.mock.calls[0]![1] as Record<string, unknown>
        expect(opzioni.gpuLayers).toBe(0)
        expect(opzioni).not.toHaveProperty('backend')
    })

    /*
     * ⛔⛔ Pad 22/10/2026 — il modello GIÀ APERTO sulla CPU non si rimetteva mai sul motore misurato.
     *
     * LFM2.5-2.6B Q4_0: profili CPU (scrittura 26,94, lettura 103,4) e hexagon/HTP0 (25,90, 1298,9). Il riscaldamento lo
     * aveva aperto con `gpuLayers 0`; da lì `ensureLoaded` tornava subito perché il percorso era lo stesso — nessuna
     * decisione, nessuna riga `backend_decided`, e ogni giro della chat sulla CPU (1977 token letti in 18,9 s).
     * Con un prompt da ~969 token e ~236 in uscita la formula dà ≈ 9,9 s all'NPU contro ≈ 18,3 s alla CPU.
     */
    describe('il modello già aperto sul motore sbagliato', () => {
        const LFM = '/models/LFM2.5-2.6B-QAD-Q4_0.gguf'
        const SULLA_CPU = { backendDevice: null, gpuLayersEffective: 0, offloadDevices: 2, threadPoolSplit: null }
        const SULL_NPU = { backendDevice: 'HTP0', gpuLayersEffective: -1, offloadDevices: 2, threadPoolSplit: null }
        const PROFILI_DEL_PAD = [
            {
                backendRegistry: 'CPU', backendDevice: null, outcome: 'CORRECT' as const,
                ttftMs: 5_002, decodeTokPerSec: 26.94, prefillTokPerSec: 103.4, openMs: null,
                qualificationLevel: 'Q1' as const, measuredAtMs: 1_761_100_000_000,
            },
            {
                backendRegistry: 'hexagon', backendDevice: 'HTP0', outcome: 'CORRECT' as const,
                ttftMs: 501, decodeTokPerSec: 25.90, prefillTokPerSec: 1298.9, openMs: null,
                qualificationLevel: 'Q1' as const, measuredAtMs: 1_761_100_000_000,
            },
        ]

        beforeEach(() => {
            talosScordaRiaperture()
            localEngine.talosCancelAutomaticProbe.mockClear()
            localEngine.talosLocalEngineStatus.mockResolvedValue({
                available: true, backends: 'CPU,OpenCL,HTP', loadedPath: LFM, shape: null, contextTokens: 4096,
            })
            localEngine.talosLocalEngineChatPlan.mockResolvedValue({
                prompt: 'templated prompt', promptTokens: 969, contextTokens: 4096,
            })
            // Il prompt del Pad, contato PRIMA di aprire: ~969 token da leggere (D-53).
            localEngine.talosLocalEnginePlanPrompt.mockResolvedValue({ promptTokens: 969, shape: null })
            localEngine.talosLocalPerformanceProfiles.mockResolvedValue(PROFILI_DEL_PAD)
            localEngine.talosLocalEngineBackendFacts.mockResolvedValue(SULLA_CPU)
        })

        it('al primo messaggio si riapre sull’NPU che la misura dà più veloce, interrompendo prima la prova', async () => {
            await invia(LFM)

            expect(localEngine.talosLocalEngineOpenWithFallback).toHaveBeenCalledTimes(1)
            expect(localEngine.talosLocalEngineOpenWithFallback).toHaveBeenCalledWith(
                LFM, expect.objectContaining({ gpuLayers: -1, backend: 'HTP' }),
            )
            // D13: la prova si interrompe PRIMA di riaprire, come per un'apertura da zero.
            const interrompi = localEngine.talosCancelAutomaticProbe.mock.invocationCallOrder[0]
            const apri = localEngine.talosLocalEngineOpenWithFallback.mock.invocationCallOrder[0]
            expect(interrompi!).toBeLessThan(apri!)
        })

        it('AL CONTRARIO — già sull’NPU: si usa com’è, nessuna riapertura', async () => {
            localEngine.talosLocalEngineBackendFacts.mockResolvedValue(SULL_NPU)

            await invia(LFM)

            expect(localEngine.talosLocalEngineOpenWithFallback).not.toHaveBeenCalled()
        })

        it('AL CONTRARIO — senza misure (solo il suggerimento del formato) non si riapre un modello già aperto', async () => {
            localEngine.talosLocalPerformanceProfiles.mockResolvedValue([])

            await invia(LFM)

            expect(localEngine.talosLocalEngineOpenWithFallback).not.toHaveBeenCalled()
        })

        it('AL CONTRARIO — restare dove si è non costa la riapertura: un vantaggio che non la ripaga non la fa (CR-12)', async () => {
            // Senza il conto del prompt: CPU già aperta 256/26,94 ≈ 9,5 s, NPU 0,5 s di apertura + 256/25,9 ≈ 10,4 s.
            localEngine.talosLocalEnginePlanPrompt.mockResolvedValue(null)

            await invia(LFM)

            expect(localEngine.talosLocalEngineOpenWithFallback).not.toHaveBeenCalled()
        })

        it('AL CONTRARIO — una riapertura che non ha cambiato motore non si ripete a ogni messaggio', async () => {
            // Il motore resta sulla CPU anche dopo aver chiesto l'NPU: riaprire a ogni giro costerebbe secondi ogni volta.
            await invia(LFM)
            await invia(LFM)

            expect(localEngine.talosLocalEngineOpenWithFallback).toHaveBeenCalledTimes(1)
        })

        /*
         * ⛔ Revisione avversaria 22/10, rilievo 1 — la chat che riapre il modello del Codice.
         *
         * Il Codice tiene aperto LFM a 26.624 (r4 manda a ogni giro il preambolo con gli attrezzi, minimo 24k). La chat, con
         * lo stesso percorso, decideva di spostarlo sull'NPU e lo riapriva col SUO piano (4k): il giro lungo successivo del
         * Codice si trovava una finestra di 4k (`CONTEXT_LENGTH_EXCEEDED` in `TalosMotoreOspiteServizio.giro`).
         */
        it('RIAP-CHAT-01 un modello aperto con una finestra più grande di quella della chat (il Codice) non si riapre', async () => {
            localEngine.talosLocalEngineStatus.mockResolvedValue({
                available: true, backends: 'CPU,OpenCL,HTP', loadedPath: LFM, shape: null, contextTokens: 26624,
            })

            await invia(LFM)

            expect(localEngine.talosLocalEngineOpenWithFallback).not.toHaveBeenCalled()
        })

        it('RIAP-CHAT-02 la riapertura già tentata dalla chat non toglie al Codice la sua (chiavi distinte)', async () => {
            // La chat (4k) chiede l'NPU e il motore resta sulla CPU: la sua riapertura è spesa.
            await invia(LFM)
            expect(localEngine.talosLocalEngineOpenWithFallback).toHaveBeenCalledTimes(1)
            // Poi il Codice trova lo stesso modello a 26.624, ancora sulla CPU: la sua prima riapertura è sua.
            localEngine.talosLocalEngineStatus.mockResolvedValue({
                available: true, backends: 'CPU,OpenCL,HTP', loadedPath: LFM, shape: null, contextTokens: 26624,
            })

            await talosApriPerIlCodice(LFM)

            expect(localEngine.talosLocalEngineOpen).toHaveBeenCalledWith(LFM, expect.objectContaining({ gpuLayers: -1, backend: 'HTP' }))
        })

        /*
         * Rilievo 2 — `talosLocalPerformanceProfiles` gira sul filo unico `qualificationWorker`: con una qualificazione in
         * corso la risposta arriva dopo minuti, e un modello GIÀ APERTO aspettava tutto quel tempo prima di rispondere.
         */
        it('RIAP-CHAT-03 misure che non arrivano entro il tetto del riscaldamento: si usa il modello aperto così com’è', async () => {
            localEngine.talosLocalPerformanceProfiles.mockReturnValue(new Promise(() => undefined))

            await invia(LFM)

            expect(localEngine.talosLocalEngineOpenWithFallback).not.toHaveBeenCalled()
            expect(localEngine.talosLocalEngineGenerate).toHaveBeenCalledTimes(1)
        }, 4_000)

        it('RIAP-CHAT-04 con il modello già aperto la prova si interrompe PRIMA di chiedere le misure', async () => {
            await invia(LFM)

            const interrompi = localEngine.talosCancelAutomaticProbe.mock.invocationCallOrder[0]
            const misure = localEngine.talosLocalPerformanceProfiles.mock.invocationCallOrder[0]
            expect(interrompi!).toBeLessThan(misure!)
        })

        /*
         * Rilievo 4 — `TalosLlamaPlugin.open` chiude il modello aperto PRIMA di provare il nuovo (due copie = OOM sul Pad):
         * una riapertura fallita sul motore deciso lasciava la persona senza modello e con un errore.
         */
        it('RIAP-CHAT-05 la riapertura sull’NPU fallisce: si torna sul motore di prima (la CPU) e la chat risponde', async () => {
            localEngine.talosLocalEngineOpenWithFallback
                .mockRejectedValueOnce(new localEngine.TalosLocalEngineOpenError('model-load'))
                .mockResolvedValueOnce({ contextTokens: 4096 })

            await invia(LFM)

            expect(localEngine.talosLocalEngineOpenWithFallback).toHaveBeenCalledTimes(2)
            const ritorno = localEngine.talosLocalEngineOpenWithFallback.mock.calls[1]![1] as Record<string, unknown>
            expect(ritorno.gpuLayers).toBe(0)
            expect(ritorno).not.toHaveProperty('backend')
            expect(localEngine.talosLocalEngineGenerate).toHaveBeenCalledTimes(1)
        })

        it('RIAP-CHAT-06 AL CONTRARIO — fallisce anche il ritorno: l’errore è quello della riapertura, con la frase della chat', async () => {
            localEngine.talosLocalEngineOpenWithFallback.mockRejectedValue(new localEngine.TalosLocalEngineOpenError('model-load'))

            await expect(invia(LFM)).rejects.toMatchObject({ provider: 'local' })
            expect(localEngine.talosLocalEngineOpenWithFallback).toHaveBeenCalledTimes(2)
        })
    })
})
