// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import MemoryScreen from '@/screens/MemoryScreen.vue'
import MemoryItemScreen from '@/screens/MemoryItemScreen.vue'
import MemoryNewScreen from '@/screens/MemoryNewScreen.vue'
import { talosMemoryStateOf } from '@/components/talos/memory/memoryShape'
import type { TalosLocalMemory, TalosMemoryStatus } from '@/repositories/chatRepository'

const memories = vi.hoisted(() => ({ list: vi.fn(), setStatus: vi.fn(), update: vi.fn(), remove: vi.fn() }))
vi.mock('@/stores/chatController', () => ({ useChatController: () => ({ memories }) }))
vi.mock('vue-router', () => ({
    useRoute: () => ({ name: 'memory-edit', params: { id: 'm1' } }),
    useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
}))

function entry(status: TalosMemoryStatus): TalosLocalMemory {
    return {
        id: 'm1', kind: 'rejected', status, title: 'Formato 3/4', content: 'Stampa',
        scope_type: 'project', scope_id: 'P/24', source: null, metadata: {},
        trust_level: 'untrusted', content_origin: 'user-direct', last_used_at: null,
        created_at: '2026-10-10', updated_at: '2026-12-01',
    }
}
const by = (id: string) => `[data-testid="talos-memory-${id}"]`
enableAutoUnmount(afterEach)
beforeEach(() => {
    vi.resetAllMocks()
    memories.list.mockResolvedValue([entry('active')])
    memories.setStatus.mockImplementation(async (_id: string, status: TalosMemoryStatus) => entry(status))
})

describe('B16 · memory review and availability in chats', () => {
    it.each(['list', 'grid'])('offers Pause for a rejected kind that is active in %s', async mode => {
        const view = mount(MemoryScreen, { attachTo: document.body })
        await flushPromises()
        await view.get(by('filter-review')).trigger('click')
        await view.get(by('view-' + mode)).trigger('click')
        expect(view.get(by(mode)).text()).toMatch(/Needs review|Da rivedere/)
        await view.get(by('actions-m1')).trigger('click')
        const action = document.querySelector<HTMLButtonElement>(by('action-toggle'))!
        expect(action.textContent).toMatch(/Pause|Metti in pausa/)
        action.click()
        await flushPromises()
        expect(memories.setStatus).toHaveBeenCalledWith('m1', 'disabled')
    })

    it.each(['active', 'disabled', 'quarantined', 'rejected'] as const)(
        'keeps a rejected kind reviewable while using status %s to control the switch',
        async status => {
            const row = entry(status)
            expect(talosMemoryStateOf(row)).toBe('review')
            memories.list.mockResolvedValue([row])
            const view = mount(MemoryItemScreen)
            await flushPromises()
            const toggle = view.get(by('item-toggle'))
            const name = toggle.attributes('aria-label')
            const enabled = status === 'active'
            expect(toggle.attributes('aria-checked')).toBe(String(enabled))
            expect(view.get(by('item-state')).text()).toMatch(enabled
                ? /Attiva per le chat|Active in chats/
                : status === 'disabled' ? /In pausa|Paused/ : /Non attiva|Inactive/)
            await toggle.trigger('click')
            await flushPromises()
            expect(memories.setStatus).toHaveBeenCalledWith(row.id, enabled ? 'disabled' : 'active')
            expect(toggle.attributes('aria-checked')).toBe(String(!enabled))
            expect(toggle.attributes('aria-label')).toBe(name)
            expect(view.text()).toMatch(/Needs review|Da rivedere/)
        },
    )

    it('does not claim a status change after a rejected write', async () => {
        memories.setStatus.mockRejectedValue(new Error('Unavailable'))
        const view = mount(MemoryItemScreen)
        await flushPromises()
        await view.get(by('item-toggle')).trigger('click')
        await flushPromises()
        expect(view.get(by('item-toggle')).attributes('aria-checked')).toBe('true')
        expect(view.get('[role="alert"]').text()).toBe('Unavailable')
    })

    it('shows the title in the inline confirmation and keeps the entry on cancel', async () => {
        const view = mount(MemoryItemScreen)
        await flushPromises()
        await view.get(by('item-delete')).trigger('click')
        expect(view.get(by('item-delete-confirm')).element.closest('section')?.textContent).toContain('Formato 3/4')
        await view.get(by('item-delete-cancel')).trigger('click')
        expect(memories.remove).not.toHaveBeenCalled()
    })

    it('shows scope, effective state and implicit choice without overwriting status on edit', async () => {
        const form = mount(MemoryNewScreen)
        await flushPromises()
        expect(form.get(by('kind-missing')).text()).toMatch(/preferenza|preference/)
        expect(form.text()).toContain('P/24')
        expect(form.text()).toMatch(/Attiva per le chat|Active in chats/)
        await form.get('form').trigger('submit')
        expect(memories.update).toHaveBeenCalledWith({ id: 'm1', kind: 'preference', title: 'Formato 3/4', content: 'Stampa' })
    })

    it('does not show an empty collection or zero on a failed read', async () => {
        memories.list.mockRejectedValue(new Error('Read failed'))
        const view = mount(MemoryScreen)
        await flushPromises()
        expect(view.get('[role="alert"]').text()).toBe('Read failed')
        expect(view.get(by('count')).text()).toBe('')
        expect(view.find(by('empty')).exists()).toBe(false)
    })

    it('lets a keyboard user switch filters using a single tab stop', async () => {
        const view = mount(MemoryScreen, { attachTo: document.body })
        await flushPromises()
        await view.get(by('filter-all')).trigger('keydown', { key: 'End' })
        expect(view.get(by('filter-review')).attributes('aria-checked')).toBe('true')
        expect(document.activeElement).toBe(view.get(by('filter-review')).element)
    })
})
