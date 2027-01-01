// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { reactive } from 'vue'
import { TalosLibraryPolicyConflictError } from '@/lib/chat/libraryPolicy'
import type { TalosSearchSourceId } from '@/lib/search/searchSources'
import AiDefaults from '@/components/talos/settings/TalosMobileSettingsAiDefaultsPanel.vue'
import Search from '@/components/talos/settings/TalosMobileSettingsSearchPanel.vue'
import Select from '@/components/talos/ui/TalosThemedSelect.vue'

const keys = vi.hoisted(() => ({ hasProviderKey: vi.fn(), setProviderKey: vi.fn(), clearProviderKey: vi.fn() }))
const open = vi.hoisted(() => vi.fn())
vi.mock('@/services/secureKeyStore', () => keys)
vi.mock('@/services/inAppBrowserService', () => ({ openTalosLinkOnce: open }))
vi.mock('@/stores/settings', () => ({ useSettingsStore: () => store }))

function settings() {
    const state = reactive({
        search: { source: null as TalosSearchSourceId | null, endpoint: null as string | null },
        tone: { preset: 'balanced' },
        ai_defaults: { vision_enabled: false },
        shell: {
            library_context_enabled: false,
            library_context_policy: null as { enabled: boolean; revision: number; mode: string } | null,
            library_autosave_generated: true,
            stop_con_sotto_agenti: 'chiedi',
        },
        outbound: 'ask',
    })
    return {
        state, effectiveToolPermissions: () => ({ outbound: state.outbound }),
        setSearchPreferences: vi.fn(async (patch) => { Object.assign(state.search, patch) }),
        setTone: vi.fn(), setAiDefaults: vi.fn(), setLibraryContextPolicy: vi.fn(),
        setShell: vi.fn(async (patch) => { Object.assign(state.shell, patch) }),
    }
}

let store: ReturnType<typeof settings>
const by = (name: string) => '[data-testid="talos-' + name + '"]'
enableAutoUnmount(afterEach)
beforeEach(() => {
    vi.resetAllMocks()
    store = settings()
    keys.hasProviderKey.mockResolvedValue(false)
})

async function search(source: TalosSearchSourceId | null) {
    store.state.search.source = source
    const page = mount(Search, { attachTo: document.body })
    await flushPromises()
    return page
}

describe('B17 · Web search', () => {
    it.each(['allow', 'ask', 'deny'])('points to Agent tools for %s without claiming a key on a keyless source', async outbound => {
        store.state.outbound = outbound
        const page = await search('duckduckgo')
        expect(page.get(by('search-permission-pointer')).text()).toMatch(/Agent tools/i)
        const status = page.get(by('search-readiness'))
        expect(status.attributes('role')).toBe('status')
        expect(status.attributes('data-ready')).toBe(outbound)
        expect(status.text()).not.toMatch(/key is saved/i)
    })

    // Clearing can fail without a word: what the page says after «Forget» is what the key store answers when read again.
    it.each([
        { outcome: 'gone', says: /key removed from this device/i, role: 'status' },
        { outcome: 'still there', says: /key is still saved/i, role: 'alert' },
        { outcome: 'unreadable', says: /key removal unverified/i, role: 'alert' },
    ])('forget reads the store again and says the key is $outcome', async ({ outcome, says, role }) => {
        const saved = new Set(['search.tavily'])
        let unreadable = false
        keys.hasProviderKey.mockImplementation(async id => {
            if (unreadable) throw Error('private storage detail')
            return saved.has(id)
        })
        keys.clearProviderKey.mockImplementation(async id => {
            unreadable = outcome === 'unreadable'
            if (outcome !== 'gone') throw Error('private storage detail')
            saved.delete(id)
        })
        const page = await search('tavily')
        await page.get(by('search-forget-key')).trigger('click')
        await flushPromises()
        expect(keys.clearProviderKey).toHaveBeenCalledExactlyOnceWith('search.tavily')
        expect(store.setSearchPreferences).toHaveBeenCalledExactlyOnceWith({ source: null })
        expect(page.text()).not.toMatch(/private storage detail/i)
        const feedback = page.get(by('search-feedback'))
        expect(feedback.text()).toMatch(/source turned off/i)
        expect(feedback.text()).toMatch(says)
        if (outcome !== 'gone') expect(feedback.text()).not.toMatch(/key removed/i)
        expect(feedback.attributes('role')).toBe(role)
        expect(document.activeElement).toBe(feedback.element)
        unreadable = false
        await page.get(by('search-source-tavily')).trigger('click')
        await flushPromises()
        expect(page.find(by('search-feedback')).exists()).toBe(false)
        expect(page.find(by('search-key-set')).exists()).toBe(outcome !== 'gone')
    })

    it('turns the source off without touching credentials or address', async () => {
        keys.hasProviderKey.mockResolvedValue(true)
        store.state.search.endpoint = 'https://example.org'
        const page = await search('brave')
        await page.get(by('search-clear')).trigger('click')
        await flushPromises()
        expect(keys.clearProviderKey).not.toHaveBeenCalled()
        expect(store.setSearchPreferences).toHaveBeenCalledExactlyOnceWith({ source: null })
        expect(store.state.search.endpoint).toBe('https://example.org')
        expect(page.get(by('search-feedback')).text()).toMatch(/source turned off/i)
    })

    it('keeps a failed key draft concealed, retries and clears only after saving', async () => {
        const page = await search('brave')
        const key = page.get(by('search-key'))
        expect(key.attributes('type')).toBe('password')
        expect(key.attributes('autocomplete')).toBe('off')
        const save = page.get(by('search-save-key'))
        expect(save.attributes('disabled')).toBeDefined()
        await key.setValue('test-only-value')
        keys.setProviderKey.mockRejectedValueOnce(Error('test-only-value'))
        await save.trigger('click')
        await flushPromises()
        expect(page.get(by('search-feedback')).attributes('role')).toBe('alert')
        expect(page.text()).not.toContain('test-only-value')
        expect((key.element as HTMLInputElement).value).toBe('test-only-value')
        keys.hasProviderKey.mockResolvedValue(true)
        await save.trigger('click')
        await flushPromises()
        expect(keys.setProviderKey).toHaveBeenLastCalledWith('search.brave', 'test-only-value')
        expect((key.element as HTMLInputElement).value).toBe('')
        expect(page.get(by('search-feedback')).attributes('role')).toBe('status')
        expect(page.find(by('search-key-set')).exists()).toBe(true)
    })

    it('keeps the existing system-browser destination and reports an unavailable browser', async () => {
        open.mockResolvedValue(false)
        const page = await search('tavily')
        await page.get(by('tavily-api-key-link')).trigger('click')
        await flushPromises()
        expect(open).toHaveBeenCalledExactlyOnceWith('https://app.tavily.com/', 'system_browser')
        expect(page.get(by('search-feedback')).attributes('aria-live')).toBe('assertive')
    })

    it('saves an accepted address on blur, rejects public HTTP and distinguishes removing the address', async () => {
        const page = await search('searxng')
        const field = page.get(by('search-endpoint'))
        await field.setValue('http://searx.example.org')
        await field.trigger('blur')
        expect(store.setSearchPreferences).not.toHaveBeenCalled()
        expect(field.attributes('aria-invalid')).toBe('true')
        await field.setValue('https://searx.example.org')
        await field.trigger('blur')
        await flushPromises()
        expect(store.setSearchPreferences).toHaveBeenCalledExactlyOnceWith({ endpoint: 'https://searx.example.org' })
        await field.setValue('')
        await field.trigger('blur')
        await flushPromises()
        expect(store.setSearchPreferences).toHaveBeenLastCalledWith({ endpoint: null })
        expect(page.get(by('search-feedback')).text()).toMatch(/address cleared/i)
    })

    it('uses a single radio stop and leaves the selected provider in focus', async () => {
        const page = await search(null)
        expect(page.findAll('[role=radio]')).toHaveLength(6)
        expect(page.findAll('[role=radio][tabindex="0"]')).toHaveLength(1)
        await page.get(by('search-source-tavily')).trigger('keydown', { key: 'End' })
        await flushPromises()
        expect(document.activeElement).toBe(page.get(by('search-source-duckduckgo')).element)
        expect(store.state.search.source).toBe('duckduckgo')
    })
})

describe('B17 · AI defaults', () => {
    it('changes tone without affecting model selection or other preferences', async () => {
        const page = mount(AiDefaults)
        const tone = page.getComponent(Select)
        expect(tone.props('items')).toHaveLength(4)
        tone.vm.$emit('update:modelValue', 'concise')
        expect(store.setTone).toHaveBeenCalledExactlyOnceWith('concise')
        store.state.tone.preset = 'concise'
        await flushPromises()
        expect(page.text()).toContain('Gets straight to the point.')
    })

    it('moves focus along with the stop preference and wraps at the boundaries', async () => {
        const page = mount(AiDefaults, { attachTo: document.body })
        const first = page.get('[data-stop-agenti="chiedi"]')
        const initial = first.element as HTMLButtonElement
        initial.focus()
        await first.trigger('keydown', { key: 'ArrowUp' })
        await flushPromises()
        const last = page.get('[data-stop-agenti="solo-chat"]')
        expect(document.activeElement).toBe(last.element)
        expect(store.setShell).toHaveBeenCalledExactlyOnceWith({ stop_con_sotto_agenti: 'solo-chat' })
        await last.trigger('keydown', { key: 'Home' })
        await flushPromises()
        expect(document.activeElement).toBe(first.element)
    })

    it('keeps actual access disabled pending a choice and allows cancelling without a write', async () => {
        const page = mount(AiDefaults)
        const toggle = page.findAll('[role=switch]')[1]!
        await toggle.trigger('click')
        const chooser = page.get(by('library-mode-chooser'))
        expect(chooser.attributes('data-policy-source')).toBe('pending')
        expect(chooser.text()).toContain('Activation pending')
        expect(page.findAllComponents(Select)[1]!.props('modelValue')).toBe('')
        await toggle.trigger('click')
        expect(page.find(by('library-mode-chooser')).exists()).toBe(false)
        expect(store.setLibraryContextPolicy).not.toHaveBeenCalled()
    })

    it('keeps the pending state while saving a new mode and reports a rejected write without leaking details', async () => {
        let reject!: (e: Error) => void
        store.setLibraryContextPolicy.mockImplementation(() => new Promise((_, no) => { reject = no }))
        const page = mount(AiDefaults)
        const toggle = page.findAll('[role=switch]')[1]!
        await toggle.trigger('click')
        const mode = page.findAllComponents(Select)[1]!
        mode.vm.$emit('update:modelValue', 'smart_relevant_v1')
        await flushPromises()
        expect(store.setLibraryContextPolicy).toHaveBeenCalledExactlyOnceWith({ enabled: true, mode: 'smart_relevant_v1' }, 0)
        expect(mode.props('disabled')).toBe(true)
        expect(page.get('[role=status]').text()).toMatch(/Saving/)
        reject(Error('private detail'))
        await flushPromises()
        expect(page.get('[role=alert]').text()).not.toContain('private detail')
        expect(mode.props('modelValue')).toBe('')
        expect(mode.props('disabled')).toBe(false)
        expect(store.state.shell.library_context_enabled).toBe(false)
    })

    it('identifies previous preferences while preserving all four modes', async () => {
        store.state.shell.library_context_enabled = true
        const page = mount(AiDefaults)
        const mode = page.findAllComponents(Select)[1]!
        expect(mode.props('modelValue')).toBe('broad_compat_v1')
        expect(mode.props('items')).toHaveLength(4)
        expect(page.get(by('library-mode-chooser')).text()).toContain('Previous preference')
    })

    it('explains a revision conflict and keeps the global selection', async () => {
        store.state.shell.library_context_policy = { enabled: true, mode: 'smart_relevant_v1', revision: 3 }
        store.setLibraryContextPolicy.mockRejectedValue(new TalosLibraryPolicyConflictError(3, 4))
        const page = mount(AiDefaults)
        const mode = page.findAllComponents(Select)[1]!
        mode.vm.$emit('update:modelValue', 'ask_before_use_v1')
        await flushPromises()
        expect(store.setLibraryContextPolicy).toHaveBeenCalledExactlyOnceWith({ mode: 'ask_before_use_v1' }, 3)
        expect(page.get('[role=alert]').text()).toContain('rule changed')
        expect(mode.props('modelValue')).toBe('smart_relevant_v1')
    })

    it('keeps auto-save and image analysis independent from Library context access', async () => {
        const page = mount(AiDefaults)
        await page.get(by('ai-autosave') + ' [role=switch]').trigger('click')
        await page.get(by('ai-vision') + ' [role=switch]').trigger('click')
        expect(store.setShell).toHaveBeenCalledExactlyOnceWith({ library_autosave_generated: false })
        expect(store.setAiDefaults).toHaveBeenCalledExactlyOnceWith({ vision_enabled: true })
        expect(store.setLibraryContextPolicy).not.toHaveBeenCalled()
    })
})
