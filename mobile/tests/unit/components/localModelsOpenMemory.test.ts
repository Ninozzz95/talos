// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'

/**
 * Phone 0.2.11 (tablet, live): the model in use read «Does not fit», because Android's free memory is already net of
 * the model TALOS holds open. The REAL store and page run here; only the phone and the engine are played.
 */
const GB = 1024 ** 3
const ROOT = '/storage/emulated/0/Android/data/ai.talos.dev/files/models'
const OPEN = `${ROOT}/acme/Big-GGUF/main/Big-4B-Q4_K_M.gguf`
const OTHER = `${ROOT}/acme/Other-GGUF/main/Other-4B-Q4_K_M.gguf`

const phone = vi.hoisted(() => ({
    free: 0,
    status: null as unknown,
    hang: false,
    measure: vi.fn(),
}))

vi.mock('@/services/deviceCapacity', () => ({
    talosMeasureDevice: phone.measure,
    talosCurrentThermalState: vi.fn(async () => 'none'),
}))
vi.mock('@/services/localEngine', () => ({
    talosLocalEngineStatus: vi.fn(() => phone.hang ? new Promise(() => undefined) : Promise.resolve(phone.status)),
    talosLocalInstalledModels: vi.fn(async () => ({
        models: [OPEN, OTHER].map((path) => ({ path, name: path.split('/').pop()!, bytes: 3 * 1024 ** 3, modifiedAt: 1 })),
        unreadable: [],
    })),
    talosLocalModelDelete: vi.fn(async () => undefined),
}))
vi.mock('@/services/hubTransport', () => ({
    talosCreateHubTransport: () => (async () => new Response('[]')) as typeof globalThis.fetch,
    talosDecodeHubBody: (value: unknown) => value,
}))
vi.mock('@/services/secureKeyStore', () => ({
    getProviderKey: vi.fn(async () => null),
    setProviderKey: vi.fn(async () => undefined),
    clearProviderKey: vi.fn(async () => undefined),
}))
vi.mock('@/services/modelCatalogue', () => ({ talosLoadModelCatalogue: vi.fn(async () => ({ state: 'unconfigured' })) }))
vi.mock('@/stores/chatController', async () => {
    const { computed: c } = await import('vue')
    return {
        useChatController: () => ({
            profiles: c(() => []), selectedProfile: c(() => null), selectModel: vi.fn(async () => undefined),
        }),
    }
})

import TalosMobileLocalModels from '@/components/talos/models/TalosMobileLocalModels.vue'
import { __resetTalosLocalWarmStateForTests, talosSetLocalWarmState } from '@/lib/models/localWarmState'
import { __resetSettingsStoreForTests } from '@/stores/settings'

/** 3 GB of weights; the cache is 32 layers x 8 heads x 128 x 2 x 2 bytes = 131,072 bytes a token. */
const SHAPE = {
    weightBytes: 3 * GB, layers: 32, kvHeads: 8, headDim: 128, kvBytesPerElement: 2, trainedContext: 32_768,
}
const holding = (path: string | null, shape: unknown = SHAPE) => ({
    available: true, backends: 'cpu', loadedPath: path, shape: path ? shape : null, kvCacheType: null,
    contextTokens: path ? 4096 : null, engineBuild: null,
})
const warm = (phase: 'idle' | 'opening' | 'ready', path: string | null) => talosSetLocalWarmState({
    phase, path, model: '', openMs: null, refusal: null, withoutMeasuredProfiles: false,
})

let wrapper: ReturnType<typeof mount> | null = null
async function page() {
    wrapper = mount(TalosMobileLocalModels, { attachTo: document.body, global: { stubs: { RouterLink: true } } })
    await flushPromises()
    return wrapper
}
const tone = (path: string) => wrapper!.get(`[data-model-path="${path}"] [data-testid="talos-model-fit"]`).attributes('data-fit-tone')
const header = () => wrapper!.get('[data-testid="talos-lmp-dev"]').text()

beforeEach(() => {
    phone.hang = false
    phone.free = 2 * GB
    phone.status = holding(OPEN)
    phone.measure.mockReset().mockImplementation(async () => ({
        totalRamBytes: 8 * GB, availableRamBytes: phone.free, lowMemoryThresholdBytes: 300_000_000,
        freeStorageBytes: 60 * GB, abiSupported: true, thermal: 'none', memoryBandwidthBytesPerSecond: 60_000_000_000,
        deviceModel: 'Pad', androidSdk: 36, cpuCores: 8, cpuCapacities: [],
    }))
})
afterEach(() => {
    wrapper?.unmount()
    wrapper = null
    __resetTalosLocalWarmStateForTests()
    __resetSettingsStoreForTests()
    vi.useRealTimers()
})

describe('the memory of the model TALOS holds open', () => {
    it('counts it back: the open model fits, and so does another one that would replace it', async () => {
        warm('ready', OPEN)
        await page()
        expect(tone(OPEN)).not.toBe('over')
        expect(tone(OTHER)).not.toBe('over')
        // The header still says what is free right now, not a reconstruction.
        expect(header()).toContain('1.7')
    })

    it('stays prudent when nothing is open, or when the engine does not say how big the open model is', async () => {
        phone.status = holding(null)
        await page()
        expect(tone(OPEN)).toBe('over')
        expect(tone(OTHER)).toBe('over')
        wrapper!.unmount()

        phone.status = holding(OPEN, null)
        await page()
        expect(tone(OPEN)).toBe('tight')
        expect(tone(OTHER)).toBe('over')
    })

    it('reads the memory again when a model has opened and when it is closed', async () => {
        phone.status = holding(null)
        phone.free = 6 * GB
        await page()
        expect(header()).toContain('5.7')

        phone.status = holding(OPEN)
        phone.free = 2 * GB
        warm('opening', OPEN)
        warm('ready', OPEN)
        await flushPromises()
        expect(header()).toContain('1.7')
        expect(tone(OTHER)).not.toBe('over')

        phone.status = holding(null)
        phone.free = 6 * GB
        warm('idle', null)
        await flushPromises()
        expect(header()).toContain('5.7')
    })

    it('an engine busy writing an answer does not hold the page: the phone is measured, the others stay prudent', async () => {
        vi.useFakeTimers()
        phone.hang = true
        warm('ready', OPEN)
        await page()
        await vi.advanceTimersByTimeAsync(2_000)
        expect(header()).toContain('1.7')
        expect(tone(OPEN)).toBe('tight')
        expect(tone(OTHER)).toBe('over')
    })

    it('a model that opened while the phone was being measured is not counted twice', async () => {
        phone.status = holding(null)
        phone.free = 6 * GB
        phone.measure.mockImplementationOnce(async () => {
            phone.status = holding(OPEN)
            return {
                totalRamBytes: 8 * GB, availableRamBytes: 2 * GB, lowMemoryThresholdBytes: 300_000_000,
                freeStorageBytes: 60 * GB, abiSupported: true, thermal: 'none', memoryBandwidthBytesPerSecond: null,
                deviceModel: 'Pad', androidSdk: 36, cpuCores: 8, cpuCapacities: [],
            }
        })
        await page()
        expect(tone(OTHER)).toBe('over')
    })
})
