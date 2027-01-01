// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { reactive, ref } from 'vue'
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { createMemoryHistory, createRouter } from 'vue-router'
import SettingsScreen from '@/screens/SettingsScreen.vue'
import Language from '@/components/talos/settings/TalosMobileSettingsLanguagePanel.vue'
import { useTalosSheetNav } from '@/composables/useTalosSheetNav'
import { talosT } from '@/i18n'
import type { TalosLocaleMode } from '@/i18n/contracts'

const wide = ref(false)
const state = reactive({ mode: 'system' as TalosLocaleMode, locale: 'it', systemLocale: 'en', switching: false, error: '' })
const setMode = vi.fn(async (mode: TalosLocaleMode) => { state.mode = mode })
vi.mock('@/composables/useTalosMediaQuery', () => ({ useTalosMediaQuery: () => wide }))
vi.mock('@/stores/account', () => ({ useTalosAccountStore: () => ({ state: { display_name: 'Studio' } }) }))
vi.mock('@/i18n', async importOriginal => ({
    ...await importOriginal<typeof import('@/i18n')>(),
    useTalosLocalization: () => ({ state, setMode }),
}))
enableAutoUnmount(afterEach)
afterEach(() => {
    wide.value = false
    Object.assign(state, { mode: 'system', switching: false, error: '' })
    setMode.mockClear()
    document.body.replaceChildren()
})

async function open(query = '?ref=demo') {
    const router = createRouter({
        history: createMemoryHistory(),
        routes: ['settings', 'settings-models', 'settings-privilege'].map(name => ({
            name, path: '/' + name, component: SettingsScreen,
        })),
    })
    await router.push('/settings' + query)
    const wrapper = mount(SettingsScreen, {
        attachTo: document.body,
        global: { plugins: [router], stubs: {
            TalosMobileSettingsAiDefaultsPanel: true,
            TalosMobileSettingsSearchPanel: true,
            TalosMobileVoiceSettings: true,
            TalosAccountAvatar: true,
            TalosMobileScreen: { template: '<main><slot /></main>' },
        } },
    })
    await flushPromises()
    return { wrapper, router }
}

describe('B17 · Settings navigation', () => {
    it('keeps the profile first and gives the four groups headings and an independent report action', async () => {
        const { wrapper } = await open()
        expect(wrapper.get('[data-settings-tab="account"]').text()).toContain('Studio')
        const groups = wrapper.findAll('[data-testid="settings-group-heading"]')
        expect(groups).toHaveLength(4)
        for (const heading of groups) {
            expect(heading.attributes('id')).toBeTruthy()
            expect(heading.element.closest('section')?.getAttribute('aria-labelledby')).toBe(heading.attributes('id'))
        }
        expect(wrapper.get('[data-testid="settings-system-report"]').element.closest('section')).toBeNull()
        expect(wrapper.get('[data-testid="settings-model-lab-link"]').attributes('href')).toBe('/settings-models')
        expect(wrapper.get('[data-testid="settings-privilege-link"]').attributes('href')).toBe('/settings-privilege')
    })

    it('keeps unrelated query fields and returns focus to the row from the single sheet header', async () => {
        const { router, wrapper } = await open()
        const row = wrapper.get('[data-settings-tab="language"]')
        await row.trigger('click')
        await flushPromises()
        expect(router.currentRoute.value.query).toEqual({ ref: 'demo', tab: 'language' })
        expect(row.attributes('aria-current')).toBe('page')
        expect(document.activeElement).toBe(wrapper.get('[data-testid="settings-detail-pane"]').element)
        useTalosSheetNav().subView.value!.back()
        await flushPromises()
        expect(router.currentRoute.value.query).toEqual({ ref: 'demo' })
        expect(document.activeElement).toBe(row.element)
    })

    it('starts the next category at the top of its own scrolling detail and keeps the selected item on rotation', async () => {
        wide.value = true
        const { wrapper } = await open('?tab=language')
        const detail = wrapper.get('[data-testid="settings-detail-pane"]').element
        detail.scrollTop = 320
        await wrapper.get('[data-settings-tab="search"]').trigger('click')
        await flushPromises()
        expect(detail.scrollTop).toBe(0)
        expect(useTalosSheetNav().subView.value).toBeNull()
        wide.value = false
        await flushPromises()
        expect(useTalosSheetNav().subView.value?.title).toBe(talosT('settingsCenter.tabs.search.label'))
        wide.value = true
        await flushPromises()
        await wrapper.get('[data-testid="settings-all-link"]').trigger('click')
        await flushPromises()
        expect(document.activeElement).toBe(wrapper.get('[data-settings-tab="search"]').element)
    })

    it.each(['?tab=', '?tab=other', '?tab=voice&tab=language'])('leaves the category list available on %s', async query => {
        const { wrapper } = await open(query)
        expect(wrapper.find('[aria-current="page"]').exists()).toBe(false)
        expect(wrapper.get('[data-testid="settings-detail-pane"]').classes()).toContain('hidden')
    })
})

describe('B17 · Language', () => {
    function language() {
        return mount(Language, { attachTo: document.body })
    }
    it('distinguishes the language currently shown from the system setting', () => {
        const wrapper = language()
        expect(wrapper.get('[data-testid="talos-language-current"]').text()).toContain(talosT('language.italian'))
        expect(wrapper.get('[data-language-mode="system"]').text()).toContain(talosT('language.english'))
    })
    it.each([['ArrowLeft', 'en'], ['ArrowDown', 'it'], ['End', 'en']])('moves selection and focus on %s', async (key, mode) => {
        const wrapper = language()
        await wrapper.get('[data-language-mode="system"]').trigger('keydown', { key })
        await flushPromises()
        expect(setMode).toHaveBeenCalledExactlyOnceWith(mode)
        const target = wrapper.get('[data-language-mode="' + mode + '"]')
        expect(document.activeElement).toBe(target.element)
        expect(target.attributes('aria-checked')).toBe('true')
        expect(wrapper.findAll('[role="radio"][tabindex="0"]')).toHaveLength(1)
    })
    it('does not request another language when switching or when the selected option is pressed', async () => {
        const wrapper = language()
        await wrapper.get('[data-language-mode="system"]').trigger('click')
        state.switching = true
        await flushPromises()
        await wrapper.get('[data-language-mode="it"]').trigger('keydown', { key: 'End' })
        expect(setMode).not.toHaveBeenCalled()
        expect(wrapper.get('[role="status"]').text()).toBe(talosT('language.switching'))
    })
    it('keeps the applied language visible when persistence failed and announces only the error', () => {
        state.error = 'Could not save'
        const wrapper = language()
        expect(wrapper.get('[role="alert"]').text()).toBe(state.error)
        expect(wrapper.get('[data-testid="talos-language-current"]').text()).toContain(talosT('language.italian'))
    })
})
