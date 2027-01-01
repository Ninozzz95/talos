// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { __resetSettingsStoreForTests, useSettingsStore } from '@/stores/settings'
import ResearchNewScreen from '@/screens/ResearchNewScreen.vue'
import ResearchScreen from '@/screens/ResearchScreen.vue'

const doubles = vi.hoisted(() => ({ start: vi.fn(), replace: vi.fn(), remove: vi.fn() }))
vi.mock('vue-router', () => ({ useRouter: () => ({ replace: doubles.replace }) }))
vi.mock('@/stores/chatController', () => ({
    useChatController: () => ({
        catalogs: { local: { models: [{ id: 'writer', displayName: 'Writer', provider: 'local' }] } },
        // The plan prices the composer's model when no writer is chosen; here there is none.
        selectedProfile: { value: null },
        selectedProviderModel: { value: null },
        research: {
            start: doubles.start,
            remove: doubles.remove,
            registry: { running: () => [], isRunning: () => false },
            list: async () => ['Shade trees', 'Parks', 'Sunlight'].map((question, index) => ({
                question, title: null, id: String(index), steps: [], plan: [], status: 'cancelled',
                startedAt: '2026-01-01T10:00:00Z', updatedAt: '2026-01-01T10:00:00Z',
            })),
        },
    }),
}))

enableAutoUnmount(afterEach)
beforeEach(() => {
    __resetSettingsStoreForTests()
    vi.clearAllMocks()
})

async function draft() {
    const view = mount(ResearchNewScreen)
    await view.get('[data-testid="talos-research-question"]').setValue('Shade trees')
    await view.get('[data-testid="talos-research-propose"]').trigger('click')
    return view
}

describe('B15 · Research setup and dossiers', () => {
    it('returns to an empty question and focuses the plan when explicitly prepared', async () => {
        const view = mount(ResearchNewScreen, { attachTo: document.body })
        const question = view.get('[data-testid="talos-research-question"]')
        const propose = view.get('[data-testid="talos-research-propose"]')
        await propose.trigger('click')
        expect(document.activeElement).toBe(question.element)
        expect(view.get('[role="alert"]').text()).toContain('Enter a question')
        await question.setValue('Parks')
        await propose.trigger('click')
        await flushPromises()
        expect(document.activeElement).toBe(view.get('[data-testid="talos-research-plan"] h2').element)
        expect(view.find('[role="alert"]').exists()).toBe(false)
    })

    it('keeps edits on author change, and warns before depth replaces them', async () => {
        const view = await draft()
        const branch = () => view.get<HTMLTextAreaElement>('[data-testid="talos-research-plan"] textarea')
        await branch().setValue('Plane trees')
        await branch().trigger('change')
        await useSettingsStore().setResearchModels({ author: 'local:writer' })
        await flushPromises()
        expect(branch().element.value).toBe('Plane trees')
        expect(view.get('[data-testid="talos-research-plan-warning"]').text()).toContain('earlier estimates')
        expect(view.text()).toContain('Changing depth replaces')
        await view.get('[data-testid="talos-research-depth-deep"]').trigger('click')
        expect(branch().element.value).not.toBe('Plane trees')
        expect(view.find('[data-testid="talos-research-plan-warning"]').exists()).toBe(false)
        expect(doubles.start).not.toHaveBeenCalled()
    })

    it('warns while the question and its preview differ, and only starts on request', async () => {
        const view = await draft()
        const question = view.get('[data-testid="talos-research-question"]')
        await question.setValue('Parks')
        expect(view.get('[data-testid="talos-research-plan-warning"]').text()).toContain('question has changed')
        await question.setValue(' Shade trees ')
        expect(view.find('[data-testid="talos-research-plan-warning"]').exists()).toBe(false)
        await question.setValue('Parks')
        await view.get('[data-testid="talos-research-propose"]').trigger('click')
        expect(view.find('[data-testid="talos-research-plan-warning"]').exists()).toBe(false)
        expect(doubles.start).not.toHaveBeenCalled()
        doubles.start.mockResolvedValueOnce({ id: 'run' })
        await view.get('[data-testid="talos-research-start"]').trigger('click')
        await flushPromises()
        expect(doubles.start).toHaveBeenCalledExactlyOnceWith({
            question: 'Parks', depth: 'quick', branches: expect.any(Array),
        })
        expect(doubles.replace).toHaveBeenCalledWith({ name: 'research-report', params: { id: 'run' } })
    })

    it('keeps focus on the selected view and filter while using arrow keys', async () => {
        await useSettingsStore().setShell({ research_view: 'grid' })
        const view = mount(ResearchScreen, { attachTo: document.body })
        await flushPromises()
        const control = (key: string) => view.get(`[data-testid="talos-research-${key}"]`)
        await control('view-grid').trigger('keydown', { key: 'ArrowRight' })
        await flushPromises()
        expect(control('view-list').attributes('aria-checked')).toBe('true')
        expect(document.activeElement).toBe(control('view-list').element)
        await control('filter-all').trigger('keydown', { key: 'ArrowRight' })
        expect(control('filter-running').attributes('aria-checked')).toBe('true')
        expect(document.activeElement).toBe(control('filter-running').element)
    })

    it('names the selected dossiers even after filtering and cancels without removal', async () => {
        const view = mount(ResearchScreen)
        await flushPromises()
        await view.get('[data-testid="talos-research-select-header"]').trigger('click')
        await view.get('[data-research-id="0"] [data-testid="talos-research-open"]').trigger('click')
        await view.get('[data-research-id="1"] [data-testid="talos-research-open"]').trigger('click')
        await view.get('[data-testid="talos-research-search"]').setValue('Parks')
        await view.get('[data-testid="talos-research-bulk-delete"]').trigger('click')
        const dialog = document.querySelector<HTMLElement>('[role="dialog"]')!
        expect(Array.from(dialog.querySelectorAll('li'), el => el.textContent).sort()).toEqual(['Parks', 'Shade trees'])
        dialog.querySelector('button')!.click()
        await flushPromises()
        expect(doubles.remove).not.toHaveBeenCalled()
        expect(document.querySelector('[role="dialog"]')).toBeNull()
    })
})
