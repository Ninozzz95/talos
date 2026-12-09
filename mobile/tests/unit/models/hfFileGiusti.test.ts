import { describe, expect, it, vi } from 'vitest'
import { talosCreateHuggingFaceClient, type TalosHuggingFaceFile } from '@/lib/models/huggingFace'
import { talosGroupGgufFiles } from '@/lib/models/ggufSet'
import { talosSelectMobileBrowseVariant } from '@/lib/models/browseVariant'
import { talosReadmeSummary } from '@/lib/models/readmeSummary'

/**
 * Riga 285 (collaudo sul Pad, foto 57-58 e 101-103): la scheda Hugging Face consigliava e scaricava un adattatore LoRA
 * da 102 MB come «la versione per questo dispositivo» di un modello da 35 miliardi, la riga diceva «Q4_K_M · 15 MB»
 * e i consigliati per la chat erano riconoscitori vocali e sintesi vocale.
 *
 * Le risposte qui sotto sono quelle del Hub, MISURATE il 09/12/2026 (`/api/models?filter=gguf&expand[]=…`,
 * `/paths-info/main`): numeri, nomi e etichette sono copiati, non inventati.
 */

/** `AtomicChat/Qwen4-35B-A3B-Uncensored-GGUF`: il riassunto `gguf` del Hub è letto dal LoRA (26,8 milioni). */
const ATOMIC_ROW = {
    id: 'AtomicChat/Qwen4-35B-A3B-Uncensored-GGUF',
    sha: 'a'.repeat(40),
    downloads: 4_300_000,
    likes: 120,
    pipeline_tag: 'image-text-to-text',
    tags: ['gguf', 'safetensors', 'llama.cpp', 'qwen4', 'image-text-to-text',
        'base_model:Qwen/Qwen4-35B-A3B', 'base_model:quantized:Qwen/Qwen4-35B-A3B', 'license:apache-2.0'],
    cardData: { license: 'apache-2.0', pipeline_tag: 'image-text-to-text', library_name: 'gguf' },
    gguf: { total: 26_817_024, architecture: 'qwen4exp', totalFileSize: 107_287_392 },
    siblings: [
        { rfilename: 'Qwen4-35B-A3B-Uncensored-AD-IQ2_XXS-00001-of-00002.gguf' },
        { rfilename: 'Qwen4-35B-A3B-Uncensored-AD-IQ2_XXS-00002-of-00002.gguf' },
        { rfilename: 'Qwen4-35B-A3B-Uncensored-AD-Q4_K_M-00001-of-00002.gguf' },
        { rfilename: 'Qwen4-35B-A3B-Uncensored-AD-Q4_K_M-00002-of-00002.gguf' },
        { rfilename: 'Qwen4-35B-A3B-Uncensored-LoRA.gguf' },
        { rfilename: 'Qwen4-35B-A3B-Uncensored-Q8_0-00001-of-00002.gguf' },
        { rfilename: 'Qwen4-35B-A3B-Uncensored-Q8_0-00002-of-00002.gguf' },
        { rfilename: 'mmproj-Qwen4-35B-A3B-BF16.gguf' },
        { rfilename: 'mmproj-Qwen4-35B-A3B-F16.gguf' },
        { rfilename: 'README.md' },
    ],
}

/** Un repository di soli adattatori: etichette `lora` e `base_model:adapter:`, nessun `context_length`. */
const LORA_ONLY_ROW = {
    id: 'LPFchan/Qwen4-35B-A3B-Multilingual-Fix-LoRA',
    sha: 'b'.repeat(40),
    downloads: 9_000,
    likes: 3,
    pipeline_tag: 'image-text-to-text',
    tags: ['gguf', 'peft', 'lora', 'base_model:adapter:Qwen/Qwen4-35B-A3B'],
    cardData: { library_name: 'peft' },
    gguf: { total: 9_263_616, architecture: 'qwen4exp', totalFileSize: 18_527_744 },
    siblings: [{ rfilename: 'qwen4-35b-a3b-multilingual-fix.gguf' }],
}

/** Il nome dice LoRA ma è un modello intero (context_length presente, 11,9 miliardi): deve restare. */
const MERGED_ROW = {
    id: 'efficiencyx/Jun-LoRA-12B-GGUF',
    sha: 'c'.repeat(40),
    downloads: 8_000,
    likes: 4,
    pipeline_tag: 'text-generation',
    tags: ['gguf', 'lora', 'base_model:adapter:unsloth/gemma-4-12B-it-qat-q4_0-unquantized', 'conversational'],
    cardData: {},
    gguf: { total: 11_907_350_576, architecture: 'gemma4', context_length: 262_144, totalFileSize: 7_381_383_840, chat_template: 'x' },
    siblings: [
        { rfilename: 'Jun-LoRA-12B.BF16-mmproj.gguf' },
        { rfilename: 'Jun-LoRA-12B.Q4_K_M.gguf' },
        { rfilename: 'Jun-LoRA-12B.Q6_K.gguf' },
    ],
}

const ASR_ROW = {
    id: 'handy-computer/Qwen3-ASR-1.7B-gguf',
    sha: 'd'.repeat(40),
    downloads: 3_900_000,
    likes: 50,
    pipeline_tag: 'automatic-speech-recognition',
    // Ha perfino il modello di chat e l'etichetta `conversational`: il compito dichiarato decide.
    tags: ['gguf', 'conversational'],
    cardData: {},
    gguf: { total: 2_038_078_608, architecture: 'qwen3_asr', totalFileSize: 4_083_087_904, chat_template: 'x' },
    siblings: [{ rfilename: 'Qwen3-ASR-1.7B-Q4_K_M.gguf' }],
}

const TTS_ROW = {
    id: 'audio-cpp/audio.cpp-gguf',
    sha: 'e'.repeat(40),
    downloads: 10_500_000,
    likes: 80,
    pipeline_tag: 'text-to-speech',
    tags: ['gguf'],
    cardData: {},
    gguf: { total: 16_578_590, architecture: 'audiocpp', totalFileSize: 66_398_592 },
    siblings: [{ rfilename: 'kokoro-Q4_0.gguf' }],
}

/** Nessun `pipeline_tag`, ma è un modello da chat (modello di chat nell'intestazione, `conversational`). */
const CHAT_NO_TASK_ROW = {
    id: 'unsloth/Qwen3.8-27B-GGUF',
    sha: 'f'.repeat(40),
    downloads: 2_700_000,
    likes: 400,
    tags: ['gguf', 'conversational'],
    cardData: {},
    gguf: { total: 27_320_697_856, architecture: 'qwen35', context_length: 262_144, totalFileSize: 16_056_478_688, chat_template: 'x' },
    siblings: [{ rfilename: 'Qwen3.8-27B-Q4_K_M.gguf' }, { rfilename: 'mmproj-F16.gguf' }],
}

/** Nessun `pipeline_tag` e niente che parli: un codificatore (city96/umt5-xxl-encoder-gguf). */
const ENCODER_NO_TASK_ROW = {
    id: 'city96/umt5-xxl-encoder-gguf',
    sha: '1'.repeat(40),
    downloads: 900_000,
    likes: 200,
    tags: ['gguf'],
    cardData: {},
    gguf: { total: 5_680_910_336, architecture: 't5encoder', context_length: 512, totalFileSize: 11_368_687_456 },
    siblings: [{ rfilename: 'umt5-xxl-encoder-Q4_K_M.gguf' }],
}

function client(routes: Record<string, unknown>) {
    const fetch = vi.fn(async (url: string) => {
        const key = Object.keys(routes).find((k) => url.includes(k)) ?? ''
        const body = routes[key] ?? []
        return {
            ok: true,
            status: 200,
            json: async () => body,
            text: async () => (typeof body === 'string' ? body : JSON.stringify(body)),
        } as unknown as Response
    })
    return talosCreateHuggingFaceClient({ fetch: fetch as never })
}

const file = (path: string, sizeBytes: number): TalosHuggingFaceFile => ({
    path, sizeBytes, sha256: null, xetHash: null, security: 'safe',
})

describe('riga 285 A: si offrono solo i GGUF di un modello intero', () => {
    it('LoRA, proiettori e matrici di importanza non diventano versioni; le parti di un modello diviso si sommano', () => {
        // Le taglie vere di /paths-info/main, 09/12/2026.
        const sets = talosGroupGgufFiles([
            file('Qwen4-35B-A3B-Uncensored-LoRA.gguf', 107_287_392),
            file('mmproj-Qwen4-35B-A3B-F16.gguf', 899_283_104),
            file('mmproj-Qwen4-35B-A3B-BF16.gguf', 899_283_104),
            file('imatrix_unsloth.gguf', 190_000_000),
            file('vision/mmproj-GLM-5.3-Flash-F16.gguf', 800_000_000),
            file('Qwen4-35B-A3B-abliterated-P3-LoRA-r2-F16.gguf', 69_074_656),
            file('Qwen4-35B-A3B-Uncensored-AD-Q4_K_M-00001-of-00002.gguf', 24_496_398_624),
            file('Qwen4-35B-A3B-Uncensored-AD-Q4_K_M-00002-of-00002.gguf', 14_080_315_584),
            file('Qwen4-35B-A3B-Uncensored-AD-IQ2_XXS-00001-of-00002.gguf', 11_619_170_592),
            file('Qwen4-35B-A3B-Uncensored-AD-IQ2_XXS-00002-of-00002.gguf', 11_520_258_240),
        ])
        expect(sets.map((s) => s.label)).toEqual(['IQ2_XXS', 'Q4_K_M'])
        expect(sets.map((s) => s.totalBytes)).toEqual([11_619_170_592 + 11_520_258_240, 24_496_398_624 + 14_080_315_584])
    })

    it('un modello fuso che ha «LoRA» nel nome resta, perché è quantizzato come un modello', () => {
        const sets = talosGroupGgufFiles([
            file('Jun-LoRA-12B.Q4_K_M.gguf', 7_300_000_000),
            file('Jun-LoRA-12B.BF16-mmproj.gguf', 900_000_000),
            // `lorablated` è una tecnica, non un adattatore
            file('Hermes-3-Llama-3.1-8B-lorablated-Q4_K_M.gguf', 4_900_000_000),
            file('Hermes-3-Llama-3.1-8B-lorablated-f16.gguf', 16_100_000_000),
            // «Imatrix» nel nome di un modello dice come è stato quantizzato (nomi veri del Hub, 09/12)
            file('Nexus-TinyDecision-L-1.7B-v2.0-SystemOne-Jev-Q4_K_M-imatrix.gguf', 1_100_000_000),
            file('Qwen3.8-27B-iMatrix-NVFP4-MTP.gguf', 16_000_000_000),
            // le matrici vere no
            file('imatrix-agentic-v2.gguf', 190_000_000),
            file('Jun-v9-12B-600.imatrix.gguf', 9_000_000),
        ])
        expect(sets.map((s) => s.paths[0])).toEqual([
            'Nexus-TinyDecision-L-1.7B-v2.0-SystemOne-Jev-Q4_K_M-imatrix.gguf',
            'Hermes-3-Llama-3.1-8B-lorablated-Q4_K_M.gguf',
            'Jun-LoRA-12B.Q4_K_M.gguf',
            'Qwen3.8-27B-iMatrix-NVFP4-MTP.gguf',
            'Hermes-3-Llama-3.1-8B-lorablated-f16.gguf',
        ])
    })

    it('la riga sfogliata non sceglie un proiettore Q4 al posto del modello', () => {
        const variant = talosSelectMobileBrowseVariant({
            id: 'prism-ml/Ternary-Bonsai-2-2B-gguf',
            parameters: null,
            siblings: [
                { path: 'mmproj-Q4_K_M.gguf', sizeBytes: 200_000_000, sha256: null },
                { path: 'Ternary-Bonsai-2-2B-Q4_K_M.gguf', sizeBytes: 1_300_000_000, sha256: null },
            ],
        })
        expect(variant?.paths).toEqual(['Ternary-Bonsai-2-2B-Q4_K_M.gguf'])
        expect(variant?.fileBytes).toBe(1_300_000_000)
    })

    it('la taglia della riga non viene dal LoRA che il Hub ha letto: 35B non pesa 15 MB', async () => {
        const page = await client({ '/api/models?': [ATOMIC_ROW] }).searchModelsPage('')
        const atomic = page.models.find((m) => m.id === ATOMIC_ROW.id)!
        // il riassunto del Hub viene da un adattatore: non sono i numeri del modello
        expect(atomic.gguf).toBeNull()
        expect(atomic.browseVariant?.quantisation).toBe('Q4_K_M')
        expect(atomic.browseVariant?.paths).toEqual([
            'Qwen4-35B-A3B-Uncensored-AD-Q4_K_M-00001-of-00002.gguf',
            'Qwen4-35B-A3B-Uncensored-AD-Q4_K_M-00002-of-00002.gguf',
        ])
        expect(atomic.browseVariant!.fileBytes).toBeGreaterThan(15 * 1024 ** 3)
        expect(atomic.browseVariant!.estimated).toBe(true)
    })

    it('un repository di soli adattatori non ha una taglia da scaricare', async () => {
        const page = await client({ '/api/models?': [LORA_ONLY_ROW, MERGED_ROW] }).searchModelsPage('')
        const lora = page.models.find((m) => m.id === LORA_ONLY_ROW.id)!
        expect(lora.gguf).toBeNull()
        expect(lora.browseVariant).toBeNull()
        // il modello fuso tiene i suoi numeri veri
        const merged = page.models.find((m) => m.id === MERGED_ROW.id)!
        expect(merged.gguf?.parameters).toBe(11_907_350_576)
        expect(merged.browseVariant?.paths).toEqual(['Jun-LoRA-12B.Q4_K_M.gguf'])
    })

    it('senza taglia nel nome decidono le etichette dell’adattatore o l’architettura del proiettore', async () => {
        const page = await client({
            '/api/models?': [
                {
                    // misurato 09/12: etichette `lora` e `base_model:adapter:`, 6,7 milioni, nessun contesto
                    id: 'AtomicChat/Inkling-2-Mini-Hermes-Agent-LoRA',
                    pipeline_tag: 'text-generation',
                    tags: ['gguf', 'peft', 'lora', 'base_model:adapter:thinkingmachines/Inkling-2-Mini'],
                    gguf: { total: 6_684_672, architecture: 'inkling2_loop', totalFileSize: 13_383_072 },
                    siblings: [{ rfilename: 'Inkling-2-Mini-Atomic-SWE-Hermes-F16.gguf' }],
                },
                {
                    // il riassunto viene dal proiettore (`clip`), e il nome non dice la taglia
                    id: 'ggml-org/SmolVLM-Instruct-GGUF',
                    pipeline_tag: 'image-text-to-text',
                    tags: ['gguf'],
                    gguf: { total: 428_000_000, architecture: 'clip', totalFileSize: 856_000_000 },
                    siblings: [{ rfilename: 'SmolVLM-Instruct-Q4_K_M.gguf' }, { rfilename: 'mmproj-SmolVLM-Instruct-f16.gguf' }],
                },
            ],
        }).searchModelsPage('')
        expect(page.models.map((m) => [m.id, m.gguf])).toEqual([
            ['AtomicChat/Inkling-2-Mini-Hermes-Agent-LoRA', null],
            ['ggml-org/SmolVLM-Instruct-GGUF', null],
        ])
    })

    it('la scheda del repository non prende i parametri dal LoRA', async () => {
        const card = await client({
            '/raw/main/README.md': '# x',
            '/api/models/AtomicChat': { ...ATOMIC_ROW, author: 'AtomicChat' },
        }).describeModel(ATOMIC_ROW.id)
        expect(card.gguf).toBeNull()
    })
})

describe('riga 285 B: i consigliati per la chat sono modelli che scrivono testo', () => {
    it('via il riconoscimento vocale, la sintesi vocale e i codificatori; restano i modelli da chat', async () => {
        const page = await client({
            // l'ultima riga non dice niente (né compito né etichette): non si nasconde per un dato mancante
            '/api/models?': [TTS_ROW, ATOMIC_ROW, ASR_ROW, CHAT_NO_TASK_ROW, ENCODER_NO_TASK_ROW, MERGED_ROW, { id: 'a/bare-GGUF' }],
        }).searchModelsPage('')
        expect(page.models.map((m) => m.id)).toEqual([
            ATOMIC_ROW.id,
            CHAT_NO_TASK_ROW.id,
            MERGED_ROW.id,
            'a/bare-GGUF',
        ])
    })
})

describe('riga 285: il riassunto del README', () => {
    it('decodifica le entità come TESTO: «&middot;» diventa «·»', () => {
        const readme = [
            '---', 'license: apache-2.0', '---', '',
            '<p><strong>Download Safetensors:</strong> <a href="https://x/bf16">BF16</a> &middot; <a href="https://x/nvfp4">NVFP4</a> &middot; <a href="https://x/fp8">FP8</a> &mdash; AT&amp;T &#8220;quoted&#8221; &#x2014; and &lt;b&gt; stays text, five words more here</p>',
        ].join('\n')
        const summary = talosReadmeSummary(readme)!
        expect(summary).toContain('BF16 · NVFP4 · FP8 — AT&T “quoted” — and <b> stays text')
        expect(summary).not.toMatch(/&[a-z#0-9]+;/i)
    })

    it('un’entità sconosciuta resta com’è, e «&amp;middot;» diventa «&middot;» e non «·»', () => {
        const summary = talosReadmeSummary('This model card mentions &bogus; and &amp;middot; literally, with enough words to count as a sentence.')!
        expect(summary).toContain('&bogus;')
        expect(summary).toContain('&middot; literally')
    })
})
