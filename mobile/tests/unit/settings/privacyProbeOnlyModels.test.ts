// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { ref } from 'vue'
import { __resetSettingsStoreForTests } from '@/stores/settings'
import Privacy from '@/components/talos/settings/TalosMobileSettingsPrivacyPanel.vue'

/*
 * Settings > Privacy > "Run now" on the local engine probe, with no local model chosen, measured the FIRST file under models/.
 * The on-device dictation model (Parakeet: tokens.txt and three *.int8.onnx) lives there too, in no guaranteed order (the native
 * walk is a DirectoryStream), so the probe could be spent on tokens.txt. It must pick what the chat itself would offer: a GGUF
 * that can talk (localAdapter.ts, `conversational !== false && .gguf`).
 */
const engine = vi.hoisted(() => ({
    installed: vi.fn(),
    qualify: vi.fn(async () => ({
        ran: true, reason: null, probedCpu: true, cpuInconclusive: false, probedGpu: false, gpuInconclusive: false,
        probedNpu: false, npuInconclusive: false, decisionBackend: 'cpu', decisionReason: null,
    })),
}))
vi.mock('@/stores/chatController', () => ({ useChatController: () => ({ selectedProfile: ref(null) }) }))
vi.mock('@/services/devicePermissions', async (original) => ({
    ...await original<typeof import('@/services/devicePermissions')>(),
    readTalosDeviceState: vi.fn(async () => ({
        microphone: 'granted', notifications: 'prompt', notificationsRuntime: false,
        biometricHardware: false, accessibilityEnabled: false, batteryExempt: true,
        manufacturer: '', brand: '', runtime: {},
    })),
}))
vi.mock('@/services/localEngine', () => ({
    talosLocalInstalledModels: engine.installed,
    talosQualifyLocalBackend: engine.qualify,
}))

const file = (path: string, conversational?: boolean) => ({
    path, name: path.split('/').pop()!, bytes: 1000, modifiedAt: 1, ...(conversational === undefined ? {} : { conversational }),
})
const parakeet = [
    file('/m/parakeet/tokens.txt'),
    file('/m/parakeet/encoder.int8.onnx'),
    file('/m/parakeet/decoder.int8.onnx'),
    file('/m/parakeet/joiner.int8.onnx'),
]
const projector = file('/m/gemma/mmproj-F16.gguf', false)
// no `conversational`: an older native side does not say, and in doubt a GGUF is a model (localEngine.ts)
const qwen = file('/m/qwen/Qwen3-1.7B-Q4_K_M.gguf')

let wrapper: VueWrapper | null = null
async function runProbe(models: ReturnType<typeof file>[]) {
    engine.installed.mockResolvedValue({ models, unreadable: [] })
    wrapper = mount(Privacy, {
        attachTo: document.body,
        global: { stubs: { TalosThemedSelect: true, RouterLink: { props: ['to'], template: '<a><slot /></a>' } } },
    })
    await wrapper.get('[data-testid="talos-local-engine-probe-run"]').trigger('click')
    // the panel loads the engine and the probe runner lazily: wait for the run to END (a result or «no model»), not for one tick
    const panel = wrapper
    await vi.waitFor(() => expect(panel.find('[data-testid="talos-local-engine-probe-result"], [data-testid="talos-local-engine-probe-no-model"]').exists()).toBe(true))
    await flushPromises()
    return panel
}

beforeEach(() => {
    localStorage.clear()
    __resetSettingsStoreForTests()
    engine.qualify.mockClear()
})
afterEach(() => {
    wrapper?.unmount()
    wrapper = null
    document.body.replaceChildren()
})

describe('Privacy panel: the manual probe measures a model, never a dictation file', () => {
    it('skips tokens.txt, the *.onnx and a projector listed before the GGUF, and measures the GGUF', async () => {
        const panel = await runProbe([...parakeet, projector, qwen])
        expect(engine.qualify).toHaveBeenCalledTimes(1)
        expect(engine.qualify).toHaveBeenCalledWith(qwen.path)
        expect(panel.find('[data-testid="talos-local-engine-probe-no-model"]').exists()).toBe(false)
        expect(panel.get('[data-testid="talos-local-engine-probe-result"]').exists()).toBe(true)
    })

    it('with only the dictation files on disk it says there is no model and measures nothing', async () => {
        const panel = await runProbe([...parakeet, projector])
        expect(engine.qualify).not.toHaveBeenCalled()
        expect(panel.get('[data-testid="talos-local-engine-probe-no-model"]').exists()).toBe(true)
    })
})
