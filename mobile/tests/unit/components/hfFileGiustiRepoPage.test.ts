// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { config, flushPromises, mount } from '@vue/test-utils'
import { TALOS_IT_MESSAGES } from '@/i18n/locales/it'

/**
 * Riga 285, la pagina del repository con lo store VERO e il client Hugging Face VERO: solo la rete è finta, e risponde
 * con quello che il Hub ha risposto il 09/12/2026 per `AtomicChat/Qwen4-35B-A3B-Uncensored-GGUF` (taglie da
 * `/paths-info/main`, riassunto `gguf` letto dal LoRA, README con `&middot;`). Il dispositivo è il Pad del collaudo:
 * 2,2 GB di memoria libera, 76 GB di spazio.
 */
const GB = 1024 ** 3
const bridge = vi.hoisted(() => ({
    measure: vi.fn(async () => ({
        totalRamBytes: 8 * 1024 ** 3,
        availableRamBytes: 2.5 * 1024 ** 3,
        lowMemoryThresholdBytes: 300_000_000,
        freeStorageBytes: 76 * 1024 ** 3,
        abiSupported: true,
        thermal: 'none' as const,
        memoryBandwidthBytesPerSecond: 30_000_000_000,
        deviceModel: 'Pad',
        androidSdk: 35,
    })),
}))

vi.mock('@/services/hubTransport', () => ({
    talosCreateHubTransport: () => (async () => new Response('{}')) as typeof globalThis.fetch,
    talosDecodeHubBody: (value: unknown) => value,
}))
vi.mock('@/services/secureKeyStore', () => ({
    getProviderKey: vi.fn(async () => null),
    setProviderKey: vi.fn(async () => undefined),
    clearProviderKey: vi.fn(async () => undefined),
}))
vi.mock('@/services/deviceCapacity', () => ({
    talosMeasureDevice: bridge.measure,
    talosCurrentThermalState: vi.fn(async () => 'none'),
}))
vi.mock('@/services/modelTransfer', () => ({
    talosStartModelTransfer: vi.fn(async () => ({ ok: false, reason: 'test' })),
    talosPauseModelTransfer: vi.fn(async () => ({ ok: true })),
    talosResumeModelTransfer: vi.fn(async () => ({ ok: true })),
    talosCancelModelTransfer: vi.fn(async () => ({ ok: true })),
    talosStopModelTransfer: vi.fn(async () => undefined),
    talosModelTransferStatus: vi.fn(async () => ({
        phase: 'idle', active: false, repo: null, revision: null, paths: [],
        modelName: null, haveBytes: 0, totalBytes: 0, runner: null,
        networkBound: true, failure: null, resumable: false, readFailure: null,
    })),
    talosModelTransferLeftovers: vi.fn(async () => ({ items: [], totalBytes: 0 })),
    talosTransfersAreSupported: () => true,
}))
vi.mock('@/services/localEngine', () => ({
    talosLocalEngineStatus: vi.fn(async () => null),
    talosLocalInstalledModels: vi.fn(async () => ({ models: [], unreadable: [] })),
    talosLocalModelDelete: vi.fn(async () => undefined),
}))
vi.mock('@/stores/chatController', async () => {
    const { computed: c } = await import('vue')
    return {
        useChatController: () => ({
            profiles: c(() => []),
            selectedProfile: c(() => null),
            selectModel: vi.fn(async () => undefined),
            secrets: {},
            init: vi.fn(async () => undefined),
            selectedProviderModel: c(() => null),
        }),
    }
})

import TalosMobileLocalRepoDetail from '@/components/talos/models/TalosMobileLocalRepoDetail.vue'
import * as store from '@/stores/localModels'

const REPO = 'AtomicChat/Qwen4-35B-A3B-Uncensored-GGUF'

/** Un'intestazione GGUF con byte veri: i campi testo e interi che servono a dire «modello» o «adattatore». */
function ggufHeader(fields: Array<[string, 'str', string] | [string, 'u32', number]>): ArrayBuffer {
    const parts: number[] = []
    const push32 = (value: number) => { for (let shift = 0; shift < 32; shift += 8) parts.push((value >>> shift) & 0xff) }
    const push64 = (value: number) => { push32(value); push32(0) }
    const pushText = (value: string) => {
        const encoded = new TextEncoder().encode(value)
        push64(encoded.length)
        for (const byte of encoded) parts.push(byte)
    }
    for (const byte of new TextEncoder().encode('GGUF')) parts.push(byte)
    push32(3)
    push64(1)
    push64(fields.length)
    for (const [key, type, value] of fields) {
        pushText(key)
        if (type === 'str') { push32(8); pushText(value as string) } else { push32(4); push32(value as number) }
    }
    pushText('blk.0.attn_q.lora_a'); push32(2); push64(2048); push64(16); push32(1); push64(0)
    return new Uint8Array(parts).buffer
}

const ADAPTER_HEADER = ggufHeader([
    ['general.type', 'str', 'adapter'],
    ['general.architecture', 'str', 'qwen4exp'],
    ['adapter.type', 'str', 'lora'],
])

const README = [
    '---', 'license: apache-2.0', 'pipeline_tag: image-text-to-text', '---', '',
    '# Read our guide: [How to Run Qwen4-35B-A3B Uncensored Locally](https://atomic.chat/blog)',
    '<div>',
    '  <p><em>Atomic Dynamic GGUFs of Qwen 4 35B with the refusals taken out, from 23 GB to 60 GB.</em></p>',
    '  <p><strong>Download Safetensors:</strong> <a href="https://huggingface.co/x/bf16">BF16</a> &middot; <a href="https://huggingface.co/x/nvfp4">NVFP4</a> &middot; <a href="https://huggingface.co/x/fp8">FP8</a></p>',
    '</div>',
].join('\n')

/** Le taglie VERE di `/paths-info/main`, 09/12/2026. */
const ATOMIC_FILES: Array<[string, number]> = [
    ['Qwen4-35B-A3B-Uncensored-AD-IQ2_XXS-00001-of-00002.gguf', 11_619_170_592],
    ['Qwen4-35B-A3B-Uncensored-AD-IQ2_XXS-00002-of-00002.gguf', 11_520_258_240],
    ['Qwen4-35B-A3B-Uncensored-AD-Q4_K_M-00001-of-00002.gguf', 24_496_398_624],
    ['Qwen4-35B-A3B-Uncensored-AD-Q4_K_M-00002-of-00002.gguf', 14_080_315_584],
    ['Qwen4-35B-A3B-Uncensored-LoRA.gguf', 107_287_392],
    ['mmproj-Qwen4-35B-A3B-BF16.gguf', 899_283_104],
    ['mmproj-Qwen4-35B-A3B-F16.gguf', 899_283_104],
]

/** Il Hub ha letto il LoRA: 26,8 milioni, non 35 miliardi. */
const LORA_SUMMARY = { total: 26_817_024, architecture: 'qwen4exp', totalFileSize: 107_287_392 }

function hub(
    files: Array<[string, number]>,
    headers: Record<string, ArrayBuffer> = {},
    gguf: Record<string, unknown> = LORA_SUMMARY,
    repo = REPO,
): typeof globalThis.fetch {
    const json = (body: unknown) => new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } })
    return (async (input: RequestInfo | URL) => {
        const url = String(input)
        if (url.includes('/tree/')) return json([...files.map(([path]) => ({ type: 'file', path })), { type: 'file', path: 'README.md' }])
        if (url.includes('/paths-info/')) {
            return json(files.map(([path, size]) => ({ path, type: 'file', size, lfs: { oid: 'a'.repeat(64), size } })))
        }
        if (url.includes('/raw/main/README.md')) return new Response(README, { status: 200 })
        const resolved = /\/resolve\/main\/(.+)$/.exec(url)
        if (resolved) {
            return new Response(null, {
                status: 302,
                headers: { location: `https://us.aws.cdn.hf.co/xet/f?p=${encodeURIComponent(resolved[1]!)}&Expires=9999999999` },
            })
        }
        if (url.includes('us.aws.cdn.hf.co')) {
            const path = decodeURIComponent(new URL(url).searchParams.get('p') ?? '')
            const header = headers[path]
            return header ? new Response(header, { status: 206 }) : new Response('nope', { status: 404 })
        }
        if (url.includes(`/api/models/${repo.split('/')[0]}`)) {
            return json({
                id: repo, author: repo.split('/')[0], downloads: 4_300_000, likes: 120,
                tags: ['gguf', 'image-text-to-text', 'license:apache-2.0'],
                cardData: { license: 'apache-2.0' },
                gguf,
            })
        }
        return new Response('no route', { status: 404 })
    }) as typeof globalThis.fetch
}

const i18n = config.global.plugins[0] as unknown as {
    global: { locale: { value: string }, setLocaleMessage(locale: string, messages: typeof TALOS_IT_MESSAGES): void }
}
const RouterLink = { props: ['to'], template: '<a :data-to="JSON.stringify(to)"><slot /></a>' }
const mounted: Array<{ unmount: () => void }> = []

beforeEach(() => {
    i18n.global.setLocaleMessage('it', TALOS_IT_MESSAGES)
    i18n.global.locale.value = 'it'
})
afterEach(() => {
    i18n.global.locale.value = 'en'
    while (mounted.length) mounted.pop()?.unmount()
    document.body.innerHTML = ''
})

async function repoPage(
    files: Array<[string, number]>,
    headers: Record<string, ArrayBuffer> = {},
    gguf: Record<string, unknown> = LORA_SUMMARY,
    repo = REPO,
) {
    store.talosInitLocalModels(hub(files, headers, gguf, repo))
    const wrapper = mount(TalosMobileLocalRepoDetail, {
        attachTo: document.body,
        props: { repoId: repo, revision: 'main' },
        global: { stubs: { RouterLink } },
    })
    mounted.push(wrapper)
    for (let i = 0; i < 6; i += 1) await flushPromises()
    return wrapper
}

describe('riga 285: la pagina del repository Qwen4 35B sul Pad', () => {
    it('non consiglia né scarica il LoRA: le versioni sono solo modelli interi, con le parti sommate', async () => {
        const w = await repoPage(ATOMIC_FILES)
        const pick = w.get('[data-testid="talos-lmp-pick"]')
        expect(pick.text()).not.toContain('LoRA')
        expect(pick.text()).not.toContain('mmproj')
        // nessun modello intero da 23-38 GB entra in 2,2 GB: lo si dice, e non si offre lo scaricamento
        expect(pick.text()).toContain('Nessuna versione entra in questo dispositivo')
        expect(w.find('[data-testid="talos-lmp-download"]').exists()).toBe(false)
        const sets = store.talosLocalModels.repo!.sets
        expect(sets.map((s) => s.label)).toEqual(['IQ2_XXS', 'Q4_K_M'])
        expect(sets.map((s) => s.totalBytes)).toEqual([11_619_170_592 + 11_520_258_240, 24_496_398_624 + 14_080_315_584])
    })

    it('in testa niente «0 miliardi di parametri», e il riassunto non mostra «&middot;»', async () => {
        const w = await repoPage(ATOMIC_FILES)
        const facts = w.get('.lmp-facts').text()
        expect(facts).not.toMatch(/(^|\D)0 miliardi/)
        expect(facts).toContain('apache-2.0')
        const summary = w.get('.lmp-sum').text()
        expect(summary).not.toContain('&middot;')
        expect(summary).not.toContain('&')
    })

    it('un modello vero e minuscolo mostra il suo numero, non «0 miliardi»', async () => {
        // un modello da 15 milioni con contesto proprio: i numeri sono suoi, e vanno detti giusti
        const w = await repoPage(
            [['TinyStories-Q4_K_M.gguf', 12_000_000]],
            {},
            { total: 15_000_000, architecture: 'llama', context_length: 2048 },
            'roneneldan/TinyStories-GGUF',
        )
        const facts = w.get('.lmp-facts').text()
        expect(facts).not.toMatch(/(^|\D)0 miliardi/)
        expect(facts).toMatch(/(^|\D)0,015 miliardi di parametri/)
    })

    it('un repository di soli adattatori, anche senza «LoRA» nel nome: l’intestazione decide e lo scaricamento non c’è', async () => {
        const w = await repoPage(
            [['qwen4-35b-a3b-multilingual-fix.gguf', 18_527_744]],
            { 'qwen4-35b-a3b-multilingual-fix.gguf': ADAPTER_HEADER },
        )
        expect(store.talosLocalModels.repo!.sets).toEqual([])
        expect(w.get('[data-testid="talos-lmp-pick"]').text()).not.toContain('multilingual')
        expect(w.find('[data-testid="talos-lmp-download"]').exists()).toBe(false)
    })

    it('un adattatore senza nome rivelatore accanto a un modello vero: resta il modello', async () => {
        bridge.measure.mockResolvedValueOnce({
            totalRamBytes: 16 * GB, availableRamBytes: 12 * GB, lowMemoryThresholdBytes: 300_000_000,
            freeStorageBytes: 76 * GB, abiSupported: true, thermal: 'none',
            memoryBandwidthBytesPerSecond: 60_000_000_000, deviceModel: 'Pad', androidSdk: 35,
        })
        await repoPage(
            [['addons/fruit_naming.gguf', 12_792_832], ['Qwen3.5-0.8B-Q4_K_M.gguf', 530_000_000]],
            { 'addons/fruit_naming.gguf': ADAPTER_HEADER },
        )
        expect(store.talosLocalModels.repo!.sets.map((s) => s.paths[0])).toEqual(['Qwen3.5-0.8B-Q4_K_M.gguf'])
    })
})
