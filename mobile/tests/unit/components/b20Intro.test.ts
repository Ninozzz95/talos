// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { reactive } from 'vue'
import TalosMobileSetupIntro from '@/components/intro/TalosMobileSetupIntro.vue'
import { TALOS_AZIONI_GOVERNATE } from '@/lib/tools/toolControlCatalog'

const data = vi.hoisted(() => ({
    account: { display_name: '' },
    rules: vi.fn(),
    battery: vi.fn(),
    saveName: vi.fn(),
    sync: vi.fn(),
    state: {
        security: { app_lock_enabled: false },
        tools_chosen: [] as string[],
        shell: { library_context_enabled: false },
        agent_tools: { library_context_policy_update: false, device_screen_drive: false },
    },
}))
vi.mock('@/stores/settings', () => ({
    useSettingsStore: () => {
        const state = reactive(data.state)
        return {
            state,
            setToolPermissions: data.rules,
            setShell: async (patch: object) => Object.assign(state.shell, patch),
            setAgentToolEnabled: async (key: keyof typeof state.agent_tools, value: boolean) => {
                state.agent_tools[key] = value
            },
        }
    },
}))
vi.mock('@/stores/account', () => ({
    useTalosAccountStore: () => ({ state: reactive(data.account), setDisplayName: data.saveName }),
}))
vi.mock('@/stores/chatController', () => ({
    useChatController: () => ({ secrets: {}, chat: { state: { persistenceStatus: 'ready' } }, memories: { list: async () => [], upsertDisplayName: data.sync } }),
}))
vi.mock('@/services/devicePermissions', () => ({
    readTalosDeviceState: async () => ({ batteryExempt: false, manufacturer: '', brand: '' }),
    requestTalosBatteryExemption: data.battery,
}))
vi.mock('@/components/talos/models/TalosMobileProviderRuntimePanel.vue', () => ({
    __esModule: true, default: { template: '<div />' },
}))
vi.mock('@/components/talos/settings/TalosMobileSettingsPrivacyPanel.vue', () => ({
    __esModule: true, default: { template: '<div />' },
}))

enableAutoUnmount(afterEach)
beforeEach(() => {
    vi.resetAllMocks()
    data.state.shell.library_context_enabled = false
    data.state.agent_tools.library_context_policy_update = false
    data.state.agent_tools.device_screen_drive = false
    data.account.display_name = ''
    data.saveName.mockImplementation(async (name: string) => { data.account.display_name = name })
})

async function guide() {
    const wrapper = mount(TalosMobileSetupIntro, { attachTo: document.body })
    const get = (id: string) => wrapper.get(`[data-testid="talos-${id}"]`)
    const click = async (id: string) => {
        await get(id).trigger('click')
        await flushPromises()
    }
    await flushPromises()
    await click('language-continue')
    await click('setup-begin')
    return { wrapper, get, click }
}
async function autonomy() {
    const ui = await guide()
    await ui.get('setup-name').setValue('Ada')
    for (let n = 0; n < 3; n++) await ui.click('setup-next')
    return { ...ui, message: () => ui.get('setup-consequence').text() }
}

describe('B20-INTRO · setup', () => {
    it('announces the current step, keeps the title in focus and returns to the saved name', async () => {
        const { wrapper, get, click } = await guide()
        const progress = get('setup-position')
        expect(progress.text()).toMatch(/Name\s*1 \/ 5/)
        expect(progress.attributes('role')).toBe('status')
        expect(get('setup-name').attributes('maxlength')).toBe('60')
        await get('setup-name').setValue('  Ada  ')
        await get('setup-name').trigger('keydown.enter')
        await flushPromises()
        expect(data.sync).toHaveBeenCalledWith('Ada')
        expect(progress.text()).toMatch(/PIN\s*2 \/ 5/)
        expect(document.activeElement).toBe(wrapper.get('h1').element)
        await click('setup-back')
        expect((get('setup-name').element as HTMLInputElement).value).toBe('Ada')
        expect(progress.text()).toMatch(/Name\s*1 \/ 5/)
    })

    it('links the error to the input without declaring a failed memory write a missing name', async () => {
        const { get, click } = await guide()
        await get('setup-name').setValue('   ')
        await click('setup-next')
        expect(data.saveName).not.toHaveBeenCalled()
        expect(get('setup-name').attributes('aria-invalid')).toBe('true')
        expect(get('setup-name').attributes('aria-describedby')).toBe('talos-setup-identity-error')
        expect(get('setup-identity-error').attributes('id')).toBe('talos-setup-identity-error')
        data.sync.mockRejectedValueOnce(new Error('offline'))
        await get('setup-name').setValue('Ada')
        await click('setup-next')
        expect(get('setup-name').attributes('aria-invalid')).not.toBe('true')
        expect(get('setup-identity-error').text()).toMatch(/memory/i)
        expect(get('setup-position').text()).toContain('1 / 5')
    })

    it('explains an untouched board before moving on without persisting a decision', async () => {
        const { get, message, click } = await autonomy()
        expect(message()).toMatch(/without choosing/i)
        expect(get('setup-consequence').attributes('role')).toBe('status')
        expect(get('setup-next').attributes('aria-describedby')).toBe('talos-setup-consequence')
        expect(get('setup-consequence').attributes('id')).toBe('talos-setup-consequence')
        await click('setup-next')
        expect(data.rules).not.toHaveBeenCalled()
        expect(get('setup-position').text()).toContain('5 / 5')
        expect(data.battery).not.toHaveBeenCalled()
    })

    it('separates an explicit Ask from no decision and previews changes before they are saved', async () => {
        const { message, click } = await autonomy()
        await click('tool-permissions-all-ask')
        expect(message()).toMatch(/saves the rules/i)
        await click('tool-permission-write-deny')
        expect(message()).toMatch(/saves the rules/i)
        expect(message()).not.toMatch(/other apps/i)
        expect(data.rules).not.toHaveBeenCalled()
        await click('setup-next')
        expect(data.rules).toHaveBeenCalledWith({ read: 'ask', write: 'deny', outbound: 'ask' })
        expect(data.state.shell.library_context_enabled).toBe(false)
    })

    it.each(['global', 'individual'])('previews all three effects of Always via %s choices', async (mode) => {
        const { message, click } = await autonomy()
        if (mode === 'global') await click('tool-permissions-all-allow')
        else for (const action of TALOS_AZIONI_GOVERNATE) await click(`tool-permission-${action}-allow`)
        expect(message()).toMatch(/Next.*Library.*chat.*manage.*Library.*control.*other apps/i)
        expect(message()).toMatch(/will not turn/i)
        expect(data.state.shell.library_context_enabled).toBe(false)
        expect(data.rules).not.toHaveBeenCalled()
        await click('setup-next')
        await click('setup-back')
        await click('tool-permissions-all-ask')
        expect(message()).toMatch(/remain enabled/i)
        await click('setup-next')
        expect(data.state.shell.library_context_enabled).toBe(true)
        expect(data.state.agent_tools).toEqual({ library_context_policy_update: true, device_screen_drive: true })
    })

    it('never reports all three settings as active when only one is enabled', async () => {
        data.state.shell.library_context_enabled = true
        const { message, click } = await autonomy()
        await click('tool-permissions-all-ask')
        expect(message()).not.toMatch(/remain enabled/i)
        expect(message()).toMatch(/will not turn/i)
    })

    it('announces pending work and blocks duplicate submissions until the settings are saved', async () => {
        let finish!: () => void
        data.rules.mockReturnValueOnce(new Promise<void>(resolve => { finish = resolve }))
        const { get, click } = await autonomy()
        await click('tool-permissions-all-deny')
        await click('setup-next')
        expect(get('setup-next').text()).toMatch(/Saving/)
        expect(get('setup-next').attributes('disabled')).toBeDefined()
        expect(get('tool-permissions-all-ask').attributes('disabled')).toBeDefined()
        finish()
        await flushPromises()
        expect(get('setup-position').text()).toContain('5 / 5')
    })

    it('stays on the rules when saving fails, says so and lets the person try again', async () => {
        data.rules.mockRejectedValueOnce(new Error('raw technical text'))
        const { wrapper, get, click } = await autonomy()
        await click('tool-permissions-all-deny')
        await click('setup-next')
        expect(get('setup-position').text()).toContain('4 / 5')
        expect(get('setup-autonomy-error').attributes('role')).toBe('alert')
        expect(wrapper.text()).not.toContain('raw technical text')
        expect(get('setup-next').attributes('disabled')).toBeUndefined()
        await click('setup-next')
        expect(data.rules).toHaveBeenCalledTimes(2)
        expect(get('setup-position').text()).toContain('5 / 5')
    })

    it('moves focus and selection within a single radio group and leaves modified arrows alone', async () => {
        const { wrapper, get } = await autonomy()
        const ask = get('tool-permission-read-ask')
        const deny = get('tool-permission-read-deny')
        expect(ask.attributes('tabindex')).toBe('0')
        expect(deny.attributes('tabindex')).toBe('-1')
        await ask.trigger('keydown', { key: 'ArrowRight', ctrlKey: true })
        expect(ask.attributes('aria-checked')).toBe('true')
        await ask.trigger('keydown', { key: 'ArrowRight' })
        expect(document.activeElement).toBe(deny.element)
        expect(deny.attributes('aria-checked')).toBe('true')
        await deny.trigger('keydown', { key: 'ArrowDown' })
        expect(document.activeElement).toBe(get('tool-permission-read-allow').element)
        expect(wrapper.findAll('[role="radio"][tabindex="0"]')).toHaveLength(TALOS_AZIONI_GOVERNATE.length)
        expect(data.rules).not.toHaveBeenCalled()
    })
})
