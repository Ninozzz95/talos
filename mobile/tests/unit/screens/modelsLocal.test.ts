// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { nextTick, reactive, ref } from 'vue'
import { flushPromises, mount, RouterLinkStub } from '@vue/test-utils'
import { handleTalosOverlayBack } from '@/composables/useTalosOverlayBack'
import { talosFormatBytes } from '@/lib/models/presentation'
import { useTalosI18n } from '@/i18n'
import Local from '@/components/talos/models/TalosMobileLocalModels.vue'
import Detail from '@/components/talos/models/TalosMobileLocalRepoDetail.vue'

const MiB = 1024 ** 2
const repoId = 'example/Orion-GGUF'
const file = (name: string, mb: number, conversational = true, repo = repoId) => ({
    name, path: '/models/' + repo + '/' + name, conversational, bytes: mb * MiB, modifiedAt: 123,
})
const model = file('Orion-Q4_K_M.gguf', 512)
const second = file('Orion-Q5_K_M.gguf', 720)
const projector = file('mmproj-vision.gguf', 64, false)
const another = file('mmproj-vision-f16.gguf', 128, false)
const unrelated = file('mmproj-other.gguf', 256, false, 'example/Other')
const profile = { provider: 'local', model: model.path, id: 'chat-local' }
const selected = ref<typeof profile | null>(null)
const state = reactive({
    device: { availableRamBytes: 4096 * MiB as number | null, lowMemoryThresholdBytes: 256 * MiB, freeStorageBytes: 8192 * MiB },
    repo: { id: repoId, sets: [model, second].map(f => ({
        label: f.name.split('-')[1]!.split('.')[0], paths: [f.name], totalBytes: f.bytes,
        incomplete: false, examination: { state: 'pending' },
    })) },
    results: [], browseFilters: [], browseTab: 'installed', leftovers: { totalBytes: 0 },
    transfer: { items: [] as Array<{ id: string, repo: string, paths: string[], phase: string, totalBytes: number, haveBytes: number }> },
    context: 4096, kvCacheType: 'auto',
})
const actions = vi.hoisted(() => ({
    list: vi.fn(), remove: vi.fn(), save: vi.fn(), pick: vi.fn(), cancel: vi.fn(), pause: vi.fn(),
    tab: vi.fn(), push: vi.fn(), download: vi.fn(), kv: vi.fn(), ctx: vi.fn(),
}))
vi.mock('vue-router', () => ({ RouterLink: { name: 'RouterLink' }, useRouter: () => ({ push: actions.push }) }))
vi.mock('@/composables/useIngressoRiprendi', () => ({ useMostraLaChat: () => vi.fn() }))
vi.mock('@/stores/settings', () => ({
    useSettingsStore: () => ({
        state: { shell: { local_model_aliases: { [model.path]: 'Orion', [unrelated.path]: 'Keep' } } },
        setShell: actions.save,
    }),
}))
vi.mock('@/stores/chatController', () => ({
    useChatController: () => ({ profiles: ref([profile]), selectedProfile: selected, selectModel: actions.pick }),
}))
vi.mock('@/stores/localModels', () => ({
    get talosLocalModels() { return state },
    talosOpenModelRepo: vi.fn(), talosCloseModelRepo: vi.fn(), talosDescribeModelRepo: vi.fn(),
    talosExamineRepo: vi.fn(async () => {}), talosLoadLocalCatalogue: vi.fn(), talosRefreshLeftovers: vi.fn(),
    talosRefreshDeviceCapacity: vi.fn(), talosRefreshHuggingFaceToken: vi.fn(), talosSearchLocalModels: vi.fn(),
    talosSetBrowseTab: actions.tab, talosDownloadSet: actions.download,
    talosSetLocalKvCacheType: actions.kv, talosSetLocalContext: actions.ctx,
}))
vi.mock('@/stores/modelTransfers', () => ({
    talosRetainModelTransferObserver: () => () => {},
    talosCancelManagedModelTransfer: actions.cancel, talosPauseManagedModelTransfer: actions.pause,
}))
vi.mock('@/services/localEngine', () => ({
    talosLocalInstalledModels: actions.list, talosLocalModelDelete: actions.remove,
}))

const global = { stubs: { RouterLink: RouterLinkStub } }
let wrapper: { unmount: () => void }
async function open(page: 'local' | 'repo' | 'settings', files = [model, projector]) {
    actions.list.mockResolvedValue({ models: files })
    wrapper = page === 'local' ? mount(Local, { attachTo: document.body, global })
        : mount(Detail, { attachTo: document.body, global, props: { repoId, revision: 'v1', view: page === 'settings' ? 'settings' : undefined } })
    await flushPromises()
}
const by = (id: string) => {
    const row = id === 'lmp-actions' ? '[data-model-path="' + model.path + '"] ' : ''
    return document.querySelector<HTMLElement>(row + '[data-testid="talos-' + id + '"]')
}
async function click(id: string) {
    const button = by(id)
    expect(button, id).toBeTruthy()
    button!.focus()
    button!.click()
    await flushPromises()
}
async function key(key: string, shiftKey = false) {
    document.activeElement?.dispatchEvent(new KeyboardEvent('keydown', { key, shiftKey, bubbles: true, cancelable: true }))
    await flushPromises()
}
const names = () => Array.from(document.querySelectorAll('[data-testid="talos-lmp-delete-file"]'), n => n.textContent)
const size = (mb: number) => talosFormatBytes(mb * MiB, useTalosI18n().locale.value)
beforeEach(() => {
    vi.clearAllMocks()
    actions.tab.mockImplementation(tab => { state.browseTab = tab })
    actions.download.mockResolvedValue({ ok: true })
    state.browseTab = 'installed'
    selected.value = null
    state.device.availableRamBytes = 4096 * MiB
    state.transfer.items = []
})
afterEach(() => {
    wrapper?.unmount()
    document.body.replaceChildren()
})

describe('B18 · files in the one removal confirmation', () => {
    it('names the last chat file and all its image files in deletion order with the full total', async () => {
        await open('repo', [projector, model, unrelated, another, file('tokens.txt', 512, false)])
        await click('lmp-delete')
        expect(names()).toEqual([model.name, projector.name, another.name])
        expect(by('lmp-delete-total')?.textContent).toContain(size(704))
        expect(actions.remove).not.toHaveBeenCalled()
        expect(document.querySelectorAll('[role="dialog"]')).toHaveLength(1)
        await click('models-delete-confirm')
        expect(actions.remove.mock.calls).toEqual([[model.path], [projector.path], [another.path]])
        expect(actions.save).toHaveBeenCalledWith({ local_model_aliases: { [unrelated.path]: 'Keep' } })
        expect(actions.save.mock.invocationCallOrder[0]).toBeLessThan(actions.remove.mock.invocationCallOrder[1]!)
    })
    it('keeps shared image files when another chat variant exists', async () => {
        await open('repo', [model, second, projector])
        await click('lmp-delete')
        expect(names()).toEqual([model.name])
        expect(by('lmp-delete-total')?.textContent).toContain(size(512))
        await click('models-delete-confirm')
        expect(actions.remove.mock.calls).toEqual([[model.path]])
    })
    it('lists only the actual selected file behind its alias in My Models', async () => {
        await open('local')
        await click('lmp-actions')
        await click('lmp-act-delete')
        expect(names()).toEqual([model.name])
        expect(by('lmp-delete-total')?.textContent).toContain(size(512))
        expect(by('lmp-sheet')?.textContent).not.toContain(projector.name)
        await click('models-delete-confirm')
        expect(actions.remove.mock.calls).toEqual([[model.path]])
    })
    it('moves focus into cancel, traps Tab, and returns to actions after Escape without writing', async () => {
        await open('local')
        await click('lmp-actions')
        await click('lmp-act-delete')
        expect(document.activeElement).toBe(by('models-cancel-delete'))
        await key('Tab', true)
        expect(document.activeElement).toBe(by('models-delete-confirm'))
        await key('Tab')
        expect(document.activeElement).toBe(by('models-cancel-delete'))
        await key('Escape')
        expect(document.activeElement).toBe(by('lmp-actions'))
        expect(actions.remove).not.toHaveBeenCalled()
        expect(actions.save).not.toHaveBeenCalled()
    })
    it('closes on system Back without deleting the chat model or projection file', async () => {
        await open('repo')
        await click('lmp-delete')
        expect(handleTalosOverlayBack()).toBe(true)
        await nextTick()
        expect(by('lmp-sheet')).toBeNull()
        expect(actions.remove).not.toHaveBeenCalled()
    })
    it('respects the active profile in repository view', async () => {
        selected.value = profile
        await open('repo')
        expect(by('lmp-delete')).toBeNull()
        await click('lmp-open-chat')
        expect(actions.push).toHaveBeenCalledWith({ name: 'chat' })
    })
})

describe('B18 · local navigation and transfer controls', () => {
    it('switches tabs with the keyboard and associates each selected tab with its panel', async () => {
        await open('local')
        by('lmp-tab-mine')?.focus()
        await key('ArrowRight')
        expect(state.browseTab).toBe('hub')
        expect(document.activeElement).toBe(by('lmp-tab-hub'))
        expect(document.querySelector('[role="tabpanel"]')?.getAttribute('aria-labelledby')).toBe(by('lmp-tab-hub')?.id)
        await key('Home')
        expect(state.browseTab).toBe('installed')
    })
    it('retains the file identity on rename and keeps all other aliases', async () => {
        await open('local')
        await click('lmp-actions')
        await click('lmp-act-rename')
        const input = by('models-rename-field') as HTMLInputElement
        input.value = 'Demo'
        input.dispatchEvent(new Event('input'))
        await click('models-rename-save')
        expect(actions.save).toHaveBeenCalledWith({ local_model_aliases: { [model.path]: 'Demo', [unrelated.path]: 'Keep' } })
    })
    it('does not present an unknown transfer length as zero percent', async () => {
        state.transfer.items = [{ repo: repoId, id: 'd1', phase: 'running', haveBytes: 1024, totalBytes: 0, paths: [model.name] }]
        await open('local')
        expect(by('lmp-dl-row')?.textContent).not.toContain('0%')
        expect(by('lmp-dl-row')?.querySelector('[role="progressbar"]')?.hasAttribute('aria-valuenow')).toBe(false)
        await click('lmp-dl-pause')
        expect(actions.pause).toHaveBeenCalledWith('d1')
        await click('lmp-dl-cancel')
        expect(actions.cancel).not.toHaveBeenCalled()
        await click('lmp-dl-confirm-cancel')
        expect(actions.cancel).toHaveBeenCalledWith('d1')
    })
})

describe('B18 · repository view', () => {
    it('never sends a second delete when the model delete fails', async () => {
        actions.remove.mockRejectedValueOnce(new Error('Device unavailable'))
        await open('repo')
        await click('lmp-delete')
        await click('models-delete-confirm')
        expect(actions.remove.mock.calls).toEqual([[model.path]])
        expect(actions.save).not.toHaveBeenCalled()
        expect(document.body.textContent).toContain('Device unavailable')
    })
    it('does not present a projector as a chat model with an estimated RAM fit', async () => {
        await open('local', [projector])
        expect(by('lmp-mine-row')?.textContent).toContain(projector.name)
        expect(by('model-fit')).toBeNull()
        expect(by('lmp-use')).toBeNull()
    })
    it('shows the revision and the full installed filename even if the recommended file differs', async () => {
        await open('repo')
        expect(by('models-repo-detail')?.textContent).toContain('v1')
        expect(by('lmp-pick')?.textContent).toContain(model.name)
    })
    it('uses the newly chosen file after navigating versions with the arrow keys', async () => {
        await open('repo', [])
        await click('lmp-other')
        const radios = document.querySelectorAll<HTMLButtonElement>('[role="radio"]')
        expect(radios).toHaveLength(2)
        radios[1]!.focus()
        await key('ArrowUp')
        expect(document.activeElement).toBe(radios[0])
        expect(radios[0]?.getAttribute('aria-checked')).toBe('true')
        await click('lmp-download')
        expect(actions.download).toHaveBeenCalledWith(model.name, 'Q4_K_M')
    })
    it('exposes an indeterminate download in repository view until a length exists', async () => {
        state.transfer.items = [{ repo: repoId, id: 'd1', phase: 'running', haveBytes: 512, totalBytes: 0, paths: [model.name] }]
        await open('repo', [])
        const bar = by('lmp-pick')?.querySelector('[role="progressbar"]')
        expect(bar?.hasAttribute('aria-valuenow')).toBe(false)
        state.transfer.items[0]!.totalBytes = 1024
        await nextTick()
        expect(bar?.getAttribute('aria-valuenow')).toBe('50')
    })
    it('moves within the context and cache groups without changing the other group', async () => {
        await open('settings')
        const radios = document.querySelectorAll<HTMLButtonElement>('[aria-checked="true"]')
        expect(radios).toHaveLength(2)
        radios[0]!.focus()
        await key('ArrowRight')
        expect(actions.ctx).toHaveBeenCalledWith(8192)
        expect(actions.kv).not.toHaveBeenCalled()
        radios[1]!.focus()
        await key('End')
        expect(actions.kv).toHaveBeenCalledWith('q8_0')
    })
})

describe('B18 · focus and read-only variants', () => {
    it('starts on the visible dialog when cancel is below its fold, then Tabs to cancel', async () => {
        await open('repo', [model, projector, another])
        const layout = vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
            return this.dataset.testid === 'talos-lmp-sheet'
                ? new DOMRect(0, 0, 720, 280) : new DOMRect(20, 365, 114, 48)
        })
        try {
            await click('lmp-delete')
            expect(document.activeElement).toBe(by('lmp-sheet'))
            expect(by('lmp-sheet')?.scrollTop).toBe(0)
            await key('Tab')
            expect(document.activeElement).toBe(by('models-cancel-delete'))
        } finally {
            layout.mockRestore()
        }
    })
    it('returns to My Models if deleting removes the focused row', async () => {
        await open('local')
        await click('lmp-actions')
        await click('lmp-act-delete')
        actions.list.mockResolvedValue({ models: [projector] })
        await click('models-delete-confirm')
        expect(by('lmp-actions')).toBeNull()
        expect(document.activeElement).toBe(by('lmp-tab-mine'))
    })
    it('returns to the repository menu if the last installed model disappears', async () => {
        await open('repo')
        await click('lmp-delete')
        actions.list.mockResolvedValue({ models: [] })
        await click('models-delete-confirm')
        expect(by('lmp-delete')).toBeNull()
        expect(document.activeElement).toBe(by('lmp-repo-menu'))
    })
    it('preserves subsequent navigation while the deletion is pending', async () => {
        let done!: () => void
        actions.remove.mockReturnValueOnce(new Promise<void>(resolve => { done = resolve }))
        await open('repo')
        await click('lmp-delete')
        actions.list.mockResolvedValue({ models: [] })
        await click('models-delete-confirm')
        by('lmp-other')!.focus()
        done()
        await flushPromises()
        expect(document.activeElement).toBe(by('lmp-other'))
    })
    it('lists variants without choice commands when RAM is unknown', async () => {
        state.device.availableRamBytes = null
        await open('repo', [])
        await click('lmp-other')
        expect(document.querySelector('[role="radio"]')).toBeNull()
        expect(by('lmp-pick')?.textContent).toContain('Q4_K_M')
        expect(by('lmp-pick')?.textContent).toContain('Q5_K_M')
        expect(by('lmp-download')).toBeNull()
    })
})
