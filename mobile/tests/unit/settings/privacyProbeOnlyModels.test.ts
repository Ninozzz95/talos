// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { ref } from 'vue'
import { __resetSettingsStoreForTests, useSettingsStore } from '@/stores/settings'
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

describe('B20 · explicit consent and actual measurement are distinct', () => {
    it('keeps the automatic test notice visible before a consent decision', () => {
        wrapper = mount(Privacy, { global: { stubs: { RouterLink: true } } })
        expect(wrapper.findAll('h3').filter(h => h.text() === 'Device access')).toHaveLength(1)
        expect(wrapper.text()).toMatch(/automatically.*local model.*unless you.*declined/i)
        expect(engine.qualify).not.toHaveBeenCalled()
    })

    it('keeps the engine row in setup and associates the consequence with the action', async () => {
        const store = useSettingsStore()
        await store.setLocalEngineProbeConsent({ consent: 'declined' })
        wrapper = mount(Privacy, { props: { onboarding: true }, global: { stubs: { RouterLink: true } } })
        expect(wrapper.find('[data-testid="privacy-content-preferences"]').exists()).toBe(false)
        expect(wrapper.findAll('h3').some(h => h.text() === 'Device access')).toBe(false)
        const button = wrapper.get('[data-testid="talos-local-engine-probe-run"]')
        expect(button.attributes('aria-describedby')).toContain('probe-consequence')
        const note = wrapper.get('[id$="probe-consequence"]')
        expect(note.text()).toMatch(/even if you previously declined/i)
        expect(note.element.compareDocumentPosition(button.element) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
        expect(store.state.local_engine_probe.consent).toBe('declined')
        expect(engine.qualify).not.toHaveBeenCalled()
    })

    it('does not imply a new consent if there is no model', async () => {
        const store = useSettingsStore()
        await store.setLocalEngineProbeConsent({ consent: 'declined' })
        const panel = await runProbe([])
        const result = panel.get('[data-testid="talos-local-engine-probe-no-model"]')
        expect(result.attributes('role')).toBe('status')
        expect(result.text()).toMatch(/consent is unchanged/i)
        expect(store.state.local_engine_probe.consent).toBe('declined')
    })

    it.each([true, false])('reflects consent when no backend was measured, ran=%s', async (ran) => {
        const store = useSettingsStore()
        await store.setLocalEngineProbeConsent({ consent: 'declined' })
        engine.qualify.mockResolvedValueOnce({
            ran, reason: null, probedCpu: false, cpuInconclusive: false, probedGpu: false,
            gpuInconclusive: false, probedNpu: false, npuInconclusive: false,
            decisionBackend: 'cpu', decisionReason: null,
        })
        const panel = await runProbe([qwen])
        const result = panel.get('[data-testid="talos-local-engine-probe-result"]')
        expect(result.attributes('role')).toBe('status')
        expect(result.text()).toMatch(ran ? /no engine was measured/i : /did not run/i)
        expect(store.state.local_engine_probe.consent).toBe(ran ? 'granted' : 'declined')
        expect(panel.find('[id$="probe-consequence"]').exists()).toBe(!ran)
    })
})
