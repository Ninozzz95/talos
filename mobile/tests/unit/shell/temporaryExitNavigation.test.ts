// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ref } from 'vue'
import { DOMWrapper, enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { createMemoryHistory, createRouter } from 'vue-router'
import { TALOS_TEMPORARY_EXIT } from '@/composables/useTalosTemporaryExit'
import TalosMobileChatOptionsMenu from '@/components/shell/TalosMobileChatOptionsMenu.vue'
import TalosMobileSpeedDial from '@/components/shell/TalosMobileSpeedDial.vue'
import TalosGlobalSearchDialog from '@/components/shell/TalosGlobalSearchDialog.vue'
import ChatsScreen from '@/screens/ChatsScreen.vue'

// Hold the continuation just as the shell does while the choice is on screen.
const requestExit = vi.fn<(target: unknown, run: () => void) => void>()
const selectSession = vi.fn(async (_id: string) => {})
const newSession = vi.fn(async () => {})
const history = [
    { id: 'a', title: 'Sicilia', updated_at: '2026-12-01T10:00:00Z', metadata: {} },
    { id: 'b', title: 'Venezia', updated_at: '2026-11-02T10:00:00Z', metadata: { archived: true } },
]
const empty = async () => []
const controller = {
    chat: {
        history, sessions: history, messages: [], activeSession: ref({ id: 'tmp-1' }),
        state: { sending: false, sendingSessionId: null, queues: {} },
    },
    pendingToolAuthorizations: ref([]), toolAuthorizationRecoveries: ref([]),
    sessionLifecycle: { selectSession, newSession },
    notes: { list: async () => [{ id: 'n', title: 'Traghetto', content: '' }] },
    tasks: { list: empty }, memories: { list: empty }, listSearchFiles: empty, searchMessages: empty,
    listSessionIdsWithAttachments: empty, attachments: { vaultFiles: [], refreshVault: empty },
}
vi.mock('@/stores/chatController', () => ({ useChatController: () => controller }))

let router: ReturnType<typeof createRouter>
function options() {
    return { attachTo: document.body, global: { plugins: [router], provide: { [TALOS_TEMPORARY_EXIT]: requestExit } } }
}
function pending(target: object) {
    expect(requestExit).toHaveBeenCalledTimes(1)
    expect(requestExit.mock.calls[0]!.slice(0, 2)).toEqual([target, expect.any(Function)])
    expect(selectSession).not.toHaveBeenCalled()
    expect(newSession).not.toHaveBeenCalled()
    expect(router.currentRoute.value.name).toBe('chats')
    return requestExit.mock.calls[0]![1]
}

beforeEach(async () => {
    vi.clearAllMocks()
    router = createRouter({
        history: createMemoryHistory(),
        routes: ['chat', 'chats', 'task-new', 'note-item'].map((name) => ({
            path: name === 'note-item' ? '/notes/:id' : '/' + name, name, component: { template: '<div />' },
        })),
    })
    await router.push('/chats')
    await router.isReady()
})
enableAutoUnmount(afterEach)
afterEach(() => { document.body.innerHTML = '' })

describe('B11 · temporary chat navigation', () => {
    it.each([
        ['new', 'new', 'newChat', true],
        ['temporary', 'normal', 'normalMode', false],
    ] as const)('keeps chat options open while asking about %s', async (item, kind, event, canGoIncognito) => {
        const wrapper = mount(TalosMobileChatOptionsMenu, {
            ...options(), props: { activeTitle: 'Temporary', busy: false, incognito: true, canGoIncognito },
        })
        await wrapper.get('[aria-haspopup="menu"]').trigger('click')
        await wrapper.get('[data-testid="talos-chat-options-' + item + '"]').trigger('click')
        const confirm = pending({ kind })
        expect(wrapper.emitted(event)).toBeUndefined()
        expect(document.querySelector('[data-testid="talos-leave-incognito-confirm"]')).toBeNull()
        const dialog = document.createElement('dialog')
        dialog.dataset.testid = 'talos-temporary-exit'
        const stay = document.createElement('button')
        dialog.appendChild(stay)
        document.body.appendChild(dialog)
        // A backdrop tap targets the native dialog itself.
        for (const target of [stay, dialog]) await new DOMWrapper(target).trigger('pointerdown')
        expect(wrapper.find('[role="menu"]').exists()).toBe(true)
        confirm()
        await flushPromises()
        expect(wrapper.emitted(event)).toHaveLength(1)
        expect(wrapper.find('[role="menu"]').exists()).toBe(false)
    })

    it('defers both speed-dial events and its dismissal until Chat is confirmed', async () => {
        const events: string[] = []
        const wrapper = mount(TalosMobileSpeedDial, {
            ...options(), props: { iconOnly: true, onStarted: () => events.push('started'), onChat: () => events.push('chat') },
        })
        await wrapper.get('[data-testid="talos-speed-dial-trigger"]').trigger('click')
        await wrapper.get('[data-testid="talos-speed-dial-chat"]').trigger('click')
        const confirm = pending({ kind: 'new' })
        expect(events).toEqual([])
        expect(wrapper.find('[role="menu"]').exists()).toBe(true)
        confirm()
        expect(events).toEqual(['started', 'chat'])
        await flushPromises()
        expect(wrapper.find('[role="menu"]').exists()).toBe(false)
    })

    it('Stay closes the menu of + and starts nothing', async () => {
        const onStarted = vi.fn()
        const wrapper = mount(TalosMobileSpeedDial, { ...options(), props: { iconOnly: true, onStarted } })
        await wrapper.get('[data-testid="talos-speed-dial-trigger"]').trigger('click')
        await wrapper.get('[data-testid="talos-speed-dial-chat"]').trigger('click')
        const stay = (requestExit.mock.calls[0] as unknown[])[2]
        expect(stay).toBeTypeOf('function')
        ;(stay as () => void)()
        await flushPromises()
        expect(wrapper.find('[role="menu"]').exists()).toBe(false)
        expect(onStarted).not.toHaveBeenCalled()
    })

    it('opens a task from + without leaving the conversation', async () => {
        const wrapper = mount(TalosMobileSpeedDial, options())
        await wrapper.get('[data-testid="talos-speed-dial-trigger"]').trigger('click')
        await wrapper.get('[data-testid="talos-speed-dial-task"]').trigger('click')
        await flushPromises()
        expect(requestExit).not.toHaveBeenCalled()
        expect(router.currentRoute.value.name).toBe('task-new')
        expect(wrapper.emitted('started')).toHaveLength(1)
    })

    it('keeps the query and search sheet in place before selecting a conversation', async () => {
        const wrapper = mount(TalosGlobalSearchDialog, options())
        await flushPromises()
        const input = new DOMWrapper(document.querySelector<HTMLInputElement>('[role="combobox"]')!)
        await input.setValue('Sicilia')
        await input.trigger('keydown', { key: 'Enter' })
        const confirm = pending({ kind: 'open', id: 'a', title: 'Sicilia' })
        expect(input.element.value).toBe('Sicilia')
        expect(wrapper.emitted('close')).toBeUndefined()
        confirm()
        await flushPromises()
        expect(selectSession).toHaveBeenCalledWith('a')
        expect(router.currentRoute.value.name).toBe('chat')
        expect(wrapper.emitted('close')).toEqual([[true]])
    })

    it('keeps a tap on a result out of the parent sheet drag handler', async () => {
        mount(TalosGlobalSearchDialog, options())
        await flushPromises()
        const result = document.querySelector<HTMLElement>('[data-result-id="chat:a"]')!
        const sheet = result.closest<HTMLElement>('[role="dialog"]')!
        const capture = vi.fn()
        sheet.setPointerCapture = capture
        result.querySelector('strong')!.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, button: 0 }))
        expect(capture).not.toHaveBeenCalled()
        result.click()
        pending({ kind: 'open', id: 'a', title: 'Sicilia' })
    })

    it('lets non-chat search results open without a prompt', async () => {
        mount(TalosGlobalSearchDialog, options())
        await flushPromises()
        document.querySelector<HTMLElement>('[data-result-id="note:n"]')!.click()
        await flushPromises()
        expect(requestExit).not.toHaveBeenCalled()
        expect(router.currentRoute.value.name).toBe('note-item')
    })

    it.each(['open', 'archived-open', 'action-open', 'new'])('defers history action %s and its navigation', async (action) => {
        const embedded = action === 'archived-open'
        const wrapper = mount(ChatsScreen, { ...options(), props: { embedded } })
        if (embedded) await wrapper.get('[data-testid="talos-chats-archived-toggle"]').trigger('click')
        if (action === 'action-open') await wrapper.get('[data-testid="talos-chats-menu-a"]').trigger('click')
        document.querySelector<HTMLElement>('[data-testid="talos-chats-' + action + '"]')!.click()
        await flushPromises()
        const { id, title } = history[embedded ? 1 : 0]!
        const confirm = pending(action === 'new' ? { kind: 'new' } : { kind: 'open', id, title })
        expect(wrapper.emitted('activated')).toBeUndefined()
        confirm()
        await flushPromises()
        if (action === 'new') expect(newSession).toHaveBeenCalledTimes(1)
        else expect(selectSession).toHaveBeenCalledWith(id)
        expect(router.currentRoute.value.name).toBe(embedded ? 'chats' : 'chat')
        if (embedded) expect(wrapper.emitted('activated')).toHaveLength(1)
    })
})
