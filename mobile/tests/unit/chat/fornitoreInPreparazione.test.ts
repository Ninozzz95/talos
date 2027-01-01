// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { nextTick, reactive } from 'vue'

const statoChat = vi.hoisted(() => ({ state: null as unknown }))
vi.mock('@/stores/chatController', () => ({
    useChatController: () => ({ chat: { state: statoChat.state, activeSession: { value: { id: 's1', title: 'A' } } }, toolActivity: { value: [] } }),
}))
vi.mock('@/stores/settings', () => ({ useSettingsStore: () => ({ state: { shell: { streaming_animation: 'typewriter' } } }) }))
vi.mock('@/services/localEngine', () => ({
    talosLocalModelLoadState: vi.fn(async () => ({ fraction: null, preparingGpu: false })),
    talosLocalModelLoadProgress: vi.fn(async () => null), talosCancelLocalModelLoad: vi.fn(async () => true),
}))

import TalosMobileStreamingReply from '@/components/chat/TalosMobileStreamingReply.vue'
import { nucleoInPreparazione } from '@/lib/chat/nucleoInPreparazione'

afterEach(() => { nucleoInPreparazione.value = null })

describe('the engine starts at the first request', () => {
    it('PREP-01 the reply says it while the provider is prepared, and stops saying it after', async () => {
        statoChat.state = reactive({ sending: true, streamingText: null, streamingSessionId: 's1' })
        const wrapper = mount(TalosMobileStreamingReply)
        const riga = '[data-testid="talos-provider-preparing"]'
        expect(wrapper.find(riga).exists()).toBe(false)
        nucleoInPreparazione.value = 'zai'
        await nextTick()
        expect(wrapper.get(riga).text()).toBe('Preparing the provider…')
        nucleoInPreparazione.value = null
        await nextTick()
        expect(wrapper.find(riga).exists()).toBe(false)
    })
})
