// @vitest-environment jsdom

import { afterEach, describe, expect, it, vi } from 'vitest'
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { createMemoryHistory, createRouter } from 'vue-router'
import { createTalosI18n } from '@/i18n'
import type { TalosLocalTask, UpdateTaskPatch } from '@/repositories/chatRepository'
import TaskItemScreen from '@/screens/TaskItemScreen.vue'
import TaskNewScreen from '@/screens/TaskNewScreen.vue'
import TalosMobileTaskCard from '@/components/talos/tasks/TalosMobileTaskCard.vue'
import TasksScreen from '@/screens/TasksScreen.vue'

const service = vi.hoisted(() => ({ tasks: { list: vi.fn(), update: vi.fn(), setStatus: vi.fn(), remove: vi.fn() } }))
vi.mock('@/stores/chatController', () => ({ useChatController: () => service }))
enableAutoUnmount(afterEach)
afterEach(() => {
    vi.resetAllMocks()
})

function task(overrides: Partial<TalosLocalTask> = {}): TalosLocalTask {
    return {
        id: 'one', title: 'Revisione del catalogo', status: 'todo', priority: 'high',
        content_origin: 'user-direct', description: null, paused: false, last_run_at: null,
        schedule_json: JSON.stringify({ kind: 'weekly', at: '09:15', days: [1, 3] }),
        instruction: 'Controlla il registro', run_id: null,
        created_at: '2026-01-02T08:00:00Z', updated_at: '2026-01-02T08:00:00Z',
        ...overrides,
    }
}

async function setup(path: string, rows = [task()]) {
    const router = createRouter({
        history: createMemoryHistory(),
        routes: [
            { name: 'tasks', path: '/tasks', component: TasksScreen },
            { name: 'task-new', path: '/tasks/new', component: TaskNewScreen },
            { name: 'task-edit', path: '/tasks/:id/edit', component: TaskNewScreen },
            { name: 'task-item', path: '/tasks/:id', component: TaskItemScreen },
        ],
    })
    await router.push(path)
    service.tasks.list.mockResolvedValue(rows)
    service.tasks.update.mockImplementation(async (id: string, patch: UpdateTaskPatch) => ({
        ...rows.find(row => row.id === id), ...patch,
    }))
    const page = path === '/tasks' ? TasksScreen : path.endsWith('/edit') || path.endsWith('/new')
        ? TaskNewScreen : TaskItemScreen
    const wrapper = mount(page, { global: { plugins: [router], stubs: { teleport: true } }, attachTo: document.body })
    await flushPromises()
    const find = (name: string) => wrapper.find('[data-testid="talos-' + name + '"]')
    const { global } = await createTalosI18n()
    return { wrapper, router, find, t: (key: string) => global.t('tasks.' + key) }
}

describe('B16 · Task schedules', () => {
    it.each([true, false])('warns using the saved plan before removal, paused=%s', async paused => {
        const { find, t } = await setup('/tasks/one/edit', [task({ paused })])
        await find('task-schedule-at').setValue('12:45')
        await find('task-instruction').setValue('Nuova istruzione')
        await find('task-schedule-enable').trigger('click')
        const warning = find('task-plan-removal')
        expect(warning.text()).toContain('09:15')
        expect(warning.text()).toContain('Controlla il registro')
        expect(warning.text()).toContain(t(paused ? 'keepPaused' : 'keepWithPause'))
        expect(find('task-save').attributes('aria-describedby')).toBe(warning.attributes('id'))
        expect(service.tasks.update).not.toHaveBeenCalled()
        await find('task-schedule-enable').trigger('click')
        expect(find('task-plan-removal').exists()).toBe(false)
        expect((find('task-instruction').element as HTMLTextAreaElement).value).toBe('Nuova istruzione')
        expect((find('task-schedule-at').element as HTMLInputElement).value).toBe('12:45')
    })

    it('scrolls to the warning and switch without moving focus when a saved schedule is disabled', async () => {
        const { find } = await setup('/tasks/one/edit')
        const panel = find('task-schedule').element.parentElement!
        panel.scrollIntoView = vi.fn()
        const toggle = find('task-schedule-enable')
        const button = toggle.element as HTMLButtonElement
        button.focus()
        await toggle.trigger('click')
        expect(panel.scrollIntoView).toHaveBeenCalledExactlyOnceWith({ block: 'start' })
        expect(document.activeElement).toBe(toggle.element)
        await toggle.trigger('click')
        expect(panel.scrollIntoView).toHaveBeenCalledTimes(1)
    })

    it('saves removal in one step and keeps the original return route', async () => {
        const { wrapper, router, find } = await setup('/tasks/one/edit')
        await find('task-schedule-enable').trigger('click')
        await wrapper.get('form').trigger('submit')
        await flushPromises()
        expect(service.tasks.update).toHaveBeenCalledExactlyOnceWith('one', {
            title: task().title, description: null, instruction: null, schedule_json: null,
        })
        expect(router.currentRoute.value.path).toBe('/tasks/one')
    })

    it('does not carry a removal warning to an unrelated edit or a new task', async () => {
        const { router, find } = await setup('/tasks/one/edit', [task(), task({ id: 'two', schedule_json: null, instruction: null })])
        await find('task-schedule-enable').trigger('click')
        expect(find('task-plan-removal').exists()).toBe(true)
        await router.push('/tasks/two/edit')
        await flushPromises()
        expect(find('task-plan-removal').exists()).toBe(false)
        await router.push('/tasks/new')
        await flushPromises()
        await find('task-schedule-enable').trigger('click')
        await find('task-schedule-enable').trigger('click')
        expect(find('task-plan-removal').exists()).toBe(false)
    })

    it('retains the saved warning on error and sends only the edited plan after reactivation', async () => {
        const { wrapper, find } = await setup('/tasks/one/edit')
        service.tasks.update.mockRejectedValueOnce(new Error('Offline'))
        await find('task-schedule-enable').trigger('click')
        await wrapper.get('form').trigger('submit')
        await flushPromises()
        expect(find('task-new-error').text()).toBe('Offline')
        expect(find('task-plan-removal').text()).toContain('09:15')
        await find('task-schedule-enable').trigger('click')
        await find('task-schedule-at').setValue('10:20')
        await wrapper.get('form').trigger('submit')
        await flushPromises()
        const patch = service.tasks.update.mock.calls[1]![1]
        expect(JSON.parse(patch.schedule_json)).toMatchObject({ kind: 'weekly', at: '10:20', days: [1, 3] })
        expect(patch.instruction).toBe('Controlla il registro')
        expect(patch).not.toHaveProperty('paused')
    })

    it('keeps the recurrence visible while paused and resumes without rewriting it', async () => {
        const { find } = await setup('/tasks/one', [task({ paused: true })])
        expect(find('task-item-recurrence').text()).toContain('09:15')
        await find('task-item-pause').trigger('click')
        await flushPromises()
        expect(service.tasks.update).toHaveBeenCalledExactlyOnceWith('one', { paused: false })
        expect(find('task-item-instruction').text()).toBe('Controlla il registro')
    })

    it.each([[undefined, 'notifyDefault'], [false, 'notifyOff'], [true, 'notifyOn']] as const)(
        'describes the notification preference without a write, onlyIfChanged=%s', async (onlyIfChanged, label) => {
            const schedule_json = JSON.stringify({ kind: 'daily', at: '08:00', onlyIfChanged })
            const { find, t } = await setup('/tasks/one', [task({ schedule_json })])
            expect(find('task-notifications').text()).toBe(t(label))
            expect(service.tasks.update).not.toHaveBeenCalled()
        },
    )

    it.each(['once', 'daily', 'weekly', 'interval'])('shows and saves the %s controls', async kind => {
        const { wrapper, find } = await setup('/tasks/one/edit')
        const choice = find('task-kind-' + kind)
        expect(choice.attributes('type')).toBe('radio')
        await choice.setValue(true)
        expect(find('task-schedule-at').exists()).toBe(kind !== 'interval')
        expect(find('task-schedule-every').exists()).toBe(kind === 'interval')
        expect(find('task-schedule-day-1').exists()).toBe(kind === 'weekly')
        expect(find('task-schedule-date').exists()).toBe(kind === 'once')
        if (kind === 'once') await find('task-schedule-date').setValue('2000-01-01')
        await find('task-schedule-only-if-changed').trigger('click')
        await wrapper.get('form').trigger('submit')
        await flushPromises()
        expect(service.tasks.update).toHaveBeenCalledTimes(1)
        const patch = service.tasks.update.mock.calls[0]![1]
        expect(JSON.parse(patch.schedule_json)).toMatchObject({ kind, onlyIfChanged: true })
    })

    it('explains why a short interval cannot be saved', async () => {
        const schedule_json = JSON.stringify({ kind: 'interval', everyMinutes: 45 })
        const { find } = await setup('/tasks/one/edit', [task({ schedule_json })])
        await find('task-schedule-every').setValue('10')
        expect(find('task-validation').text()).toContain('15')
        expect(find('task-save').attributes('disabled')).toBeDefined()
        await find('task-schedule-every').setValue('15')
        expect(find('task-save').attributes('disabled')).toBeUndefined()
    })
})

describe('B16 · Task reading and navigation', () => {
    it('retains intervening lines and toggles only the original line', async () => {
        const description = '  Prima\n- [x] Prova\n\n  In mezzo\n- [ ] Prova\nFine'
        const { wrapper, find } = await setup('/tasks/one', [task({ description })])
        const paragraphs = wrapper.findAll('[data-testid="talos-task-detail-text"]')
        expect(paragraphs.map(p => p.element.textContent)).toEqual(['  Prima', '', '  In mezzo', 'Fine'])
        expect(find('task-item-progress').text()).toMatch(/1.*2/)
        await wrapper.get('[data-index="1"]').trigger('click')
        await flushPromises()
        expect(service.tasks.update).toHaveBeenCalledExactlyOnceWith('one', {
            description: description.replace('[x]', '[ ]'),
        })
    })

    it('shows a removal failure next to the confirmation even on long task details', async () => {
        const { find, router } = await setup('/tasks/one', [task({ description: 'Dettagli '.repeat(400) })])
        await find('task-item-delete').trigger('click')
        service.tasks.remove.mockRejectedValueOnce(new Error('Offline'))
        await find('task-item-delete-confirm').trigger('click')
        await flushPromises()
        expect(router.currentRoute.value.name).toBe('task-item')
        expect(find('task-item-error').text()).toContain('Offline')
        expect(find('task-item-delete-confirm').element.closest('.task-confirm')?.contains(
            find('task-item-error').element,
        )).toBe(true)
    })

    it('keeps a failed removal inside the confirmation for the selected task', async () => {
        const { wrapper, find } = await setup('/tasks', [task(), task({ id: 'two', title: 'Preventivo' })])
        const cards = wrapper.findAllComponents(TalosMobileTaskCard)
        cards[0]!.vm.$emit('action', 'delete')
        await flushPromises()
        service.tasks.remove.mockRejectedValueOnce(new Error('Offline'))
        await find('tasks-delete-confirm').trigger('click')
        await flushPromises()
        const dialog = wrapper.getComponent({ name: 'TalosMobileConfirmDialog' })
        expect(dialog.text()).toContain('Offline')
        dialog.vm.$emit('close')
        await flushPromises()
        cards[1]!.vm.$emit('action', 'delete')
        await flushPromises()
        expect(wrapper.getComponent({ name: 'TalosMobileConfirmDialog' }).text()).not.toContain('Offline')
        expect(service.tasks.remove).toHaveBeenCalledTimes(1)
    })

    it('identifies all selected tasks and retains a partial deletion error after the list reloads', async () => {
        const second = task({ id: 'two', title: 'Preventivo' })
        const { wrapper, find } = await setup('/tasks', [task(), second])
        const cards = wrapper.findAllComponents(TalosMobileTaskCard)
        cards[0]!.vm.$emit('action', 'select')
        cards[1]!.vm.$emit('open')
        await flushPromises()
        await find('tasks-bulk-delete').trigger('click')
        const dialog = find('confirm-dialog')
        expect(dialog.text()).toContain(second.title)
        expect(dialog.text()).toContain(task().title)
        service.tasks.remove.mockResolvedValueOnce(undefined).mockRejectedValueOnce(new Error('Offline'))
        service.tasks.list.mockResolvedValue([second])
        await find('tasks-bulk-delete-confirm').trigger('click')
        await flushPromises()
        expect(find('tasks-error').text()).toContain('Offline')
        expect(wrapper.findAll('[data-testid="talos-task-row"]')).toHaveLength(1)
    })

    it('retains the paused time across layouts and changes filter from the keyboard', async () => {
        const { find } = await setup('/tasks', [task({ paused: true })])
        expect(find('task-schedule').text()).toContain('09:15')
        await find('tasks-view-list').trigger('click')
        expect(find('task-schedule').text()).toContain('09:15')
        await find('tasks-filter-all').trigger('keydown', { key: 'ArrowRight' })
        expect(find('tasks-filter-todo').attributes('aria-checked')).toBe('true')
        expect(document.activeElement).toBe(find('tasks-filter-todo').element)
        expect(find('tasks-no-matches').exists()).toBe(true)
    })
})
