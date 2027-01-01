// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { enableAutoUnmount, flushPromises, mount, RouterLinkStub } from '@vue/test-utils'
import { nextTick, ref } from 'vue'
import Hub from '@/components/talos/models/TalosMobileModelLabHub.vue'
import Capacity from '@/components/talos/models/TalosMobileDeviceCapacityCard.vue'
import Choice from '@/components/talos/models/TalosMobileLocalBackendChoice.vue'
import Catalog from '@/components/talos/models/TalosMobileModelCatalog.vue'
import Profile from '@/components/talos/models/TalosMobileCatalogProfileRow.vue'
import Memory from '@/components/talos/models/TalosMobileMemoriaModelloR4.vue'
import Select from '@/components/talos/ui/TalosThemedSelect.vue'
import { talosAnnounceLocalCatalogueChange } from '@/lib/models/localCatalogueSignal'
import type { TalosMobileModelProfileView } from '@/components/chat/mobileChatTypes'

const mocks = vi.hoisted(() => ({
    controller: null as unknown,
    installed: vi.fn(),
    measure: vi.fn(),
    status: vi.fn(),
    stored: vi.fn(),
    persist: vi.fn(),
    ready: vi.fn(),
    available: vi.fn(),
}))
vi.mock('@/stores/chatController', () => ({ useChatController: () => mocks.controller }))
vi.mock('@/stores/localModels', () => ({
    talosLocalModels: {
        hasToken: true,
        device: { deviceModel: 'Tablet', availableRamBytes: null, freeStorageBytes: 16_000_000_000 },
    },
    talosRefreshHuggingFaceToken: async () => {},
    talosRefreshDeviceCapacity: mocks.measure,
}))
vi.mock('@/services/localEngine', () => ({
    talosLocalInstalledModels: mocks.installed,
    talosLocalEngineStatus: mocks.status,
    talosLocalEngineBackendFacts: async () => ({ backendDevice: null, gpuLayersEffective: 0, offloadDevices: [] }),
    talosNpuState: async () => ({ accepted: false, installed: false, acceptedAtMs: null }),
}))
vi.mock('@capacitor/preferences', () => ({
    Preferences: { get: mocks.stored, set: mocks.persist },
}))
vi.mock('@/lib/harness/terminalePonte', () => ({ talosR4Disponibile: mocks.available, talosR4Pronto: mocks.ready }))
vi.mock('@/lib/harness/r4/clienteR4', () => ({ talosClienteR4: vi.fn() }))

function profile(index: number): TalosMobileModelProfileView {
    return {
        id: 'm' + index, provider: index % 2 ? 'openai' : 'ollama',
        display_name: 'Model ' + index, model: 'repo/variant-' + index,
        status: 'untested', has_secret: true, effort_levels: [], supports_thinking: true,
        show_in_composer: true, capabilities: { input_modalities: ['text', 'image'] }, probe_ok: null,
    }
}
function controller(count = 2) {
    return {
        secrets: { openai: true, anthropic: false }, init: vi.fn(async () => {}),
        selectedProviderModel: ref(null), selectedModelId: ref('m0'),
        profiles: ref(Array.from({ length: count }, (_, i) => profile(i))), profiliCaricati: ref(true),
        setModelDisplayName: vi.fn(), selectModel: vi.fn(), setModelVisibility: vi.fn(), probeModel: vi.fn(),
    }
}
function hub() {
    return mount(Hub, { global: { stubs: { RouterLink: RouterLinkStub, TalosMobileLocalBackendChoice: true } } })
}
const access = '[data-testid="talos-model-lab-count"]'
const count = '[data-testid="talos-model-catalog-count"]'
const search = 'input[type="search"]'
const more = '[data-testid="talos-model-catalog-load-more"]'
const probe = '[data-testid="talos-model-catalog-probe"]'
const save = '[data-testid="talos-model-catalog-save"]'
const select = 'button[data-primary-model-action]'
const visible = '[role="switch"]'
const auto = '[data-testid="talos-backend-choice-auto"]'
const cpu = '[data-testid="talos-backend-choice-cpu"]'
const hexagon = '[data-testid="talos-backend-choice-hexagon"]'
const devices = [{ registry: 'HTP', name: 'HTP0', canOffload: true }]

enableAutoUnmount(afterEach)
beforeEach(() => {
    vi.clearAllMocks()
    mocks.controller = controller()
    mocks.installed.mockResolvedValue({ models: [{ name: 'a.gguf' }, { name: 'vision.GGUF' }, { name: 'speech.bin' }] })
    mocks.status.mockResolvedValue({ available: true, loadedPath: null, backends: 'CPU,HTP' })
    mocks.stored.mockResolvedValue({ value: null })
    mocks.persist.mockResolvedValue(undefined)
    mocks.available.mockResolvedValue(true)
    mocks.ready.mockResolvedValue(false)
})

describe('Model Lab', () => {
    it('puts all three links first and separates access, profile and local model totals', async () => {
        const view = hub()
        await flushPromises()
        expect(view.findAllComponents(RouterLinkStub).map(link => link.props('to'))).toEqual([
            { name: 'settings-models-providers' }, { name: 'settings-models-catalog' }, { name: 'settings-models-local' },
        ])
        expect(view.findAll(access).map(x => x.text())).toEqual(['2 saved accesses', '2 profiles', '2 models'])
        expect(view.find('nav').element.compareDocumentPosition(view.get('article').element) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    })
    it('never counts the profiles before every list has been read', async () => {
        const data = controller(0)
        data.profiliCaricati.value = false
        mocks.controller = data
        const view = hub()
        await flushPromises()
        expect(view.findAll(access)[1]?.text()).toBe('Pending')
        data.profiles.value = [profile(0)]
        await flushPromises()
        expect(view.findAll(access)[1]?.text()).toBe('Pending')
        data.profiliCaricati.value = true
        await flushPromises()
        expect(view.findAll(access)[1]?.text()).toBe('1 profile')
    })
    it('keeps an unreadable disk distinct from an empty one and refreshes on catalogue signals', async () => {
        mocks.installed.mockRejectedValueOnce(new Error('offline'))
        const view = hub()
        await flushPromises()
        expect(view.findAll(access).at(-1)?.text()).toBe('Pending')
        mocks.installed.mockResolvedValueOnce({ models: [] })
        talosAnnounceLocalCatalogueChange('deleted')
        await flushPromises()
        expect(view.findAll(access).at(-1)?.text()).toBe('0 models')
        mocks.installed.mockResolvedValueOnce({ models: [{ name: 'A.GGUF' }] })
        talosAnnounceLocalCatalogueChange('imported')
        await flushPromises()
        expect(view.findAll(access).at(-1)?.text()).toBe('1 model')
    })
    it('reports the missing resource alongside a known value and allows measurement retry', async () => {
        mocks.measure.mockRejectedValueOnce(new Error('offline'))
        const view = mount(Capacity)
        await flushPromises()
        expect(view.get('[role=alert]').text()).toContain('Measurement failed')
        await view.get('button').trigger('click')
        await flushPromises()
        expect(mocks.measure).toHaveBeenCalledTimes(2)
        expect(view.find('[role=alert]').exists()).toBe(false)
        expect(view.findAll('dd')[0].text()).toBe('Pending')
        expect(view.findAll('dd')[1].text()).toContain('GB')
        expect(view.text()).toContain('Reserve')
    })
    it('states that there is no open model without guessing an active CPU', async () => {
        const view = hub()
        await vi.waitFor(() => expect(view.get('[data-testid="talos-backend-state"]').text()).toBe('No model open'))
    })
    it('does not present an unavailable engine as an active choice', async () => {
        mocks.status.mockResolvedValue({ available: false, loadedPath: null, backends: '' })
        const view = hub()
        await vi.waitFor(() => expect(view.findComponent({ name: 'TalosMobileLocalBackendChoice' }).exists()).toBe(false))
        expect(view.get('[data-testid="talos-backend-state"]').text()).toMatch(/unavailable|not available/i)
    })
    it('opens R4 only on demand and announces unavailable memory without a save action', async () => {
        const view = mount(Memory)
        await vi.waitFor(() => expect(view.find('button').exists()).toBe(true))
        expect(mocks.ready).not.toHaveBeenCalled()
        await view.get('button').trigger('click')
        await vi.waitFor(() => expect(view.find('[role=alert]').exists()).toBe(true))
        expect(view.find('[data-testid="talos-model-memory-r4-save"]').exists()).toBe(false)
    })
})

describe('Local backend', () => {
    it('uses one tab stop and skips unavailable engines with arrows', async () => {
        const view = mount(Choice, { attachTo: document.body, props: { devices: [], inUse: 'cpu' } })
        expect(view.get(auto).attributes('tabindex')).toBe('0')
        await view.get(auto).trigger('keydown', { key: 'ArrowUp' })
        expect(document.activeElement).toBe(view.get(cpu).element)
        expect(view.get(cpu).attributes('aria-checked')).toBe('true')
        await view.get(cpu).trigger('keydown', { key: 'ArrowDown' })
        expect(document.activeElement).toBe(view.get(auto).element)
        await vi.waitFor(() => expect(mocks.persist).toHaveBeenCalledWith({
            key: 'talos.engine.backend.v1',
            value: JSON.stringify({ mode: 'auto', manual: 'cpu' }),
        }))
    })
    it('keeps next choice distinct from the actual backend and its device name', async () => {
        const view = mount(Choice, { props: { devices, inUse: 'hexagon', inUseDevice: 'HTP0', quantisation: 'Q4_0' } })
        await view.get(cpu).trigger('click')
        expect(view.get('[data-testid="talos-backend-in-use"]').text()).toContain('HTP0')
        expect(view.get(cpu).attributes('aria-checked')).toBe('true')
    })
    it('returns to the previous radio after a rejected write', async () => {
        mocks.persist.mockRejectedValueOnce(new Error('Unavailable'))
        const view = mount(Choice, { props: { devices: [], inUse: null } })
        await view.get(cpu).trigger('click')
        await vi.waitFor(() => expect(view.find('[role=alert]').exists()).toBe(true))
        expect(view.get(auto).attributes('aria-checked')).toBe('true')
    })
    it('separates terms from selection and respects the measured NPU format list', async () => {
        const view = mount(Choice, { props: { devices, inUse: null, npu: { installed: true, accepted: false }, quantisation: 'Q4_0' } })
        await view.get(hexagon).trigger('click')
        expect(view.emitted('openNpuTerms')).toHaveLength(1)
        expect(mocks.persist).not.toHaveBeenCalled()
        await view.setProps({ npu: { installed: true, accepted: true }, quantisation: 'F32' })
        expect(view.get(hexagon).attributes('disabled')).toBeDefined()
        await view.setProps({ quantisation: 'Q4_K_M' })
        expect(view.get(hexagon).attributes('disabled')).toBeUndefined()
        expect(view.get(auto).attributes('aria-checked')).toBe('true')
    })
})

describe('Catalog', () => {
    it('distinguishes matches from total profiles and resets pagination for every filter', async () => {
        mocks.controller = controller(44)
        const view = mount(Catalog)
        expect(view.get(count).text()).toBe('40 of 44 profiles')
        await view.get(more).trigger('click')
        expect(view.findAll('[data-model-card]')).toHaveLength(44)
        view.getComponent(Select).vm.$emit('update:modelValue', 'ollama')
        await nextTick()
        expect(view.get(count).text()).toBe('22 of 44 profiles · 22 matches')
        await view.get(search).setValue('VARIANT-42')
        expect(view.get(count).text()).toBe('1 of 44 profiles · 1 match')
        expect(view.get('[data-model-card]').attributes('data-model-id')).toBe('m42')
        await view.get(search).setValue('')
        view.getComponent(Select).vm.$emit('update:modelValue', '')
        await nextTick()
        expect(view.findAll('[data-model-card]')).toHaveLength(40)
    })
    it('distinguishes an empty catalog from an unsuccessful search', async () => {
        const data = controller(0)
        mocks.controller = data
        const view = mount(Catalog)
        expect(view.text()).toContain('Configure a provider')
        data.profiles.value = [profile(0)]
        await view.get(search).setValue('missing')
        expect(view.get(count).text()).toContain('0 matches')
        expect(view.text()).toContain('No models match')
    })
    it('preserves long IDs, declared capabilities and missing context without truncating names', () => {
        const item = profile(0)
        item.model = 'org/' + 'long'.repeat(80) + '-Q4'
        item.display_name = 'Project '.repeat(22).trim()
        item.capabilities = { provenance: 'declared', input_modalities: ['text', 'image'] }
        const view = mount(Profile, { props: { profile: item, selected: true, busy: false } })
        expect(view.get('code').text()).toBe(item.model)
        expect(view.get('[data-testid="talos-model-catalog-name"]').text()).toBe(item.display_name)
        expect(view.get('details').text()).toContain('Declared capabilities')
        expect(view.get('details').text()).toContain('Context unavailable')
        expect(view.get('summary').attributes('aria-label')).toContain(item.display_name)
    })
    it('keeps a disabled model discoverable and editable, while a busy one blocks edits', async () => {
        const item = profile(1)
        item.status = 'disabled'
        const view = mount(Profile, { props: { profile: item, selected: false, busy: false } })
        for (const key of [select, visible, probe]) expect(view.get(key).attributes('disabled')).toBeDefined()
        expect(view.get(save).attributes('disabled')).toBeUndefined()
        await view.setProps({ busy: true })
        expect(view.get(save).attributes('disabled')).toBeDefined()
        expect(view.get('[role=status]').text()).toContain('in progress')
    })
    it('keeps a failed probe on the correct profile after reordering', async () => {
        const data = controller()
        mocks.controller = data
        data.probeModel.mockRejectedValueOnce(new Error('Response missing'))
        const view = mount(Catalog)
        await view.get(probe).trigger('click')
        await flushPromises()
        data.profiles.value.reverse()
        await nextTick()
        expect(view.get('[role=alert]').text()).toContain('Response missing')
        expect(view.get('[data-model-id="m0"] + [role=alert]').exists()).toBe(true)
        expect(view.find('[data-model-id="m1"] + [role=alert]').exists()).toBe(false)
    })
    it('submits the visible name on Enter and retains the existing empty-name reset', async () => {
        const data = controller()
        mocks.controller = data
        const view = mount(Catalog)
        const input = view.get('[data-model-id=m1] input[type=text]')
        await input.setValue('Nora')
        await input.trigger('keydown', { key: 'Enter' })
        await flushPromises()
        expect(data.setModelDisplayName).toHaveBeenCalledWith('m1', 'Nora')
        await input.setValue('')
        await view.get('[data-model-id=m1] ' + save).trigger('click')
        expect(data.setModelDisplayName).toHaveBeenLastCalledWith('m1', '')
    })
    it('sends independent visibility and selection actions with the model identity', async () => {
        const data = controller()
        mocks.controller = data
        const view = mount(Catalog)
        await view.get('[data-model-id=m0] ' + visible).trigger('click')
        await flushPromises()
        await view.get('[data-model-id=m1] ' + select).trigger('click')
        expect(data.setModelVisibility).toHaveBeenCalledWith('m0', false)
        expect(data.selectModel).toHaveBeenCalledWith('m1')
    })
})
