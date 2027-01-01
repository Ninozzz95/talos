// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { reactive, ref } from 'vue'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'

// 27/12, seen on the Pad: search + «Finished», open a chat, Back -> the list was on «All» with an empty search.
const mockState = vi.hoisted(() => ({ controller: null as unknown, routerPush: vi.fn() }))
vi.mock('vue-router', () => ({ useRouter: () => ({ push: mockState.routerPush }) }))
vi.mock('@/stores/chatController', () => ({ useChatController: () => mockState.controller }))

import ChatsScreen from '@/screens/ChatsScreen.vue'

const selectSession = vi.fn()
function makeController() {
    const sessions = reactive([
        { id: 's1', title: 'Pancake recipe', updated_at: '2026-07-23T08:00:00.000Z', metadata: {} },
        { id: 's2', title: 'Streaming design', updated_at: '2026-07-23T09:00:00.000Z', metadata: {} },
    ])
    return {
        searchMessages: vi.fn().mockResolvedValue([]),
        pendingToolAuthorizations: ref([]),
        toolAuthorizationRecoveries: ref([]),
        chat: {
            sessions,
            history: sessions,
            state: reactive({ sending: false, sendingSessionId: null, queues: { s1: { voci: [{}], inPausa: true } } }),
            messages: reactive([]),
            activeSession: ref(null),
        },
        sessionLifecycle: { selectSession, newSession: vi.fn().mockResolvedValue(undefined) },
        listSessionIdsWithAttachments: vi.fn().mockResolvedValue([]),
    }
}

let main: HTMLElement
function apri(props: { embedded?: boolean } = {}): VueWrapper {
    const casa = document.createElement('div')
    main.replaceChildren(casa)
    return mount(ChatsScreen, { attachTo: casa, props })
}
const cerca = (w: VueWrapper) => w.get<HTMLInputElement>('[data-testid="talos-chats-search"]')
const scheda = (w: VueWrapper, id: string) => w.get(`[data-testid="talos-chats-filter-${id}"]`)
async function filtraEApri(w: VueWrapper): Promise<void> {
    await cerca(w).setValue('pancake')
    await flushPromises()
    main.scrollTop = 240
    await w.findAll('[data-testid="talos-chats-open"]')[0].trigger('click')
    await flushPromises()
}

describe('Chats: back from a chat, the list is as it was left', () => {
    beforeEach(() => {
        main = document.createElement('main')
        document.body.replaceChildren(main)
        mockState.routerPush.mockReset()
        selectSession.mockReset().mockResolvedValue(undefined)
        mockState.controller = makeController()
    })
    afterEach(() => { apri().unmount() })

    it('RIT-01 search and position come back, once', async () => {
        const prima = apri()
        await filtraEApri(prima)
        expect(mockState.routerPush).toHaveBeenCalledWith({ name: 'chat' })
        prima.unmount()
        main.scrollTop = 0
        const dopo = apri()
        await flushPromises()
        expect(cerca(dopo).element.value).toBe('pancake')
        expect(main.scrollTop).toBe(240)
        dopo.unmount()
        const terza = apri()
        expect(cerca(terza).element.value).toBe('')
        terza.unmount()
    })

    it('RIT-02 the status tab comes back too', async () => {
        const prima = apri()
        await scheda(prima, 'in-pausa').trigger('click')
        const righe = prima.findAll('[data-testid="talos-chats-open"]')
        expect(righe.length).toBeGreaterThan(0)
        await righe[0].trigger('click')
        await flushPromises()
        prima.unmount()
        const dopo = apri()
        expect(scheda(dopo, 'in-pausa').attributes('aria-checked')).toBe('true')
        dopo.unmount()
    })

    it('RIT-03 leaving without opening a chat remembers nothing', async () => {
        const prima = apri()
        await cerca(prima).setValue('pancake')
        prima.unmount()
        const dopo = apri()
        expect(cerca(dopo).element.value).toBe('')
        dopo.unmount()
    })

    it('RIT-04 a chat that does not open leaves no memory', async () => {
        selectSession.mockRejectedValue(new Error('no'))
        const prima = apri()
        await filtraEApri(prima)
        expect(mockState.routerPush).not.toHaveBeenCalled()
        prima.unmount()
        const dopo = apri()
        expect(cerca(dopo).element.value).toBe('')
        dopo.unmount()
    })

    it('RIT-05 the tablet panel neither takes nor uses the memory of the page', async () => {
        const prima = apri()
        await filtraEApri(prima)
        prima.unmount()
        const pannello = apri({ embedded: true })
        expect(cerca(pannello).element.value).toBe('')
        pannello.unmount()
        const dopo = apri()
        expect(cerca(dopo).element.value).toBe('pancake')
        dopo.unmount()
    })
})
