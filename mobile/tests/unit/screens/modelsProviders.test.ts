// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { reactive, ref } from 'vue'
import { TalosUiError } from '@/i18n/uiErrors'
import TalosMobileProviderRuntimePanel from '@/components/talos/models/TalosMobileProviderRuntimePanel.vue'

import TalosMobileHuggingFaceAccessCard from '@/components/talos/models/TalosMobileHuggingFaceAccessCard.vue'
import TalosMobileModelAdvancedOptions from '@/components/talos/models/TalosMobileModelAdvancedOptions.vue'

const services = vi.hoisted(() => ({
    controller: null as unknown,
    resume: vi.fn(),
    signIn: vi.fn(),
    write: vi.fn(),
    token: vi.fn(),
    readToken: vi.fn(),
}))
vi.mock('@/services/secureKeyStore', () => ({
    clearProviderKey: vi.fn(), hasProviderKey: async () => false, setProviderKey: services.write,
}))
vi.mock('@/stores/localModels', () => ({
    talosLocalModels: { hasToken: false }, talosRefreshHuggingFaceToken: services.readToken,
    talosSetHuggingFaceToken: services.token, talosForgetHuggingFaceToken: vi.fn(),
}))
vi.mock('@/stores/chatController', () => ({ useChatController: () => services.controller }))
vi.mock('@/services/openRouterLogin', () => ({
    talosRiprendiAccessoOpenRouter: services.resume,
    talosLoginWithOpenRouter: services.signIn,
}))
vi.mock('@/services/chatgptAccesso', () => ({ talosChatgpt: () => ({ stato: async () => ({ collegato: true }) }) }))

enableAutoUnmount(afterEach)
beforeEach(() => {
    services.write.mockReset().mockResolvedValue(undefined)
    services.token.mockReset().mockResolvedValue(undefined)
    services.readToken.mockReset().mockResolvedValue(undefined)
    services.resume.mockReset().mockResolvedValue(null)
    services.signIn.mockReset()
})

function panel(openrouter = true, altriStub: Record<string, boolean> = {}) {
    const runtime = reactive<Record<string, { timeout_seconds: number }>>({ ollama: { timeout_seconds: 45 } })
    const controller = {
        endpoints: reactive<Record<string, string | null>>({}),
        modelLabPreferences: ref({ provider_runtime: runtime }),
        secrets: reactive({ openrouter }),
        catalogs: reactive(Object.fromEntries(
            ['openai', 'openrouter', 'anthropic', 'gemini', 'deepseek', 'ollama']
                .map(id => [id, { status: 'idle', models: [] as string[], error: null }]),
        )),
        setProviderTimeout: vi.fn(async (id: string, seconds: number) => {
            runtime[id] = { timeout_seconds: seconds }
        }),
        refreshProvider: vi.fn().mockResolvedValue(null),
        saveEndpoint: vi.fn().mockResolvedValue(undefined),
        removeEndpoint: vi.fn().mockResolvedValue(undefined),
        // the store calls `stored` as soon as the secure write is done, before it reads the model list
        saveKey: vi.fn(async (provider: string, key: string, stored?: () => void) => { await services.write(provider, key); stored?.() }),
        removeKey: vi.fn().mockResolvedValue(undefined),
    }
    services.controller = controller
    const wrapper = mount(TalosMobileProviderRuntimePanel, { global: { stubs: {
        TalosMobileProviderKeysR4: true, TalosMobileMemoriaModelloR4: true, TalosMobileChatgptAccesso: true, ...altriStub,
    } } })
    const row = (id: string) => wrapper.get('[data-provider-runtime][data-provider="' + id + '"]')
    async function open(id = 'ollama') {
        await row(id).get('button[aria-expanded]').trigger('click')
        await flushPromises()
    }
    async function saveOllama(endpoint = '', seconds = '90') {
        await row('ollama').get('input[type="number"]').setValue(seconds)
        await row('ollama').get('input[type="url"]').setValue(endpoint)
        await row('ollama').get('[aria-label="Save Ollama Local runtime options"]').trigger('click')
        await flushPromises()
    }
    return { wrapper, row, controller, open, saveOllama }
}

describe('Model provider settings', () => {
    it.each([true, false])('keeps the Ollama error by the field when OpenRouter has a key = %s', async saved => {
        const { wrapper, row, controller, open, saveOllama } = panel(saved)
        await open()
        await saveOllama('   ')
        expect(controller.setProviderTimeout).toHaveBeenCalledWith('ollama', 90)
        expect(controller.saveEndpoint).not.toHaveBeenCalled()
        expect(controller.removeEndpoint).not.toHaveBeenCalled()
        expect(controller.refreshProvider).not.toHaveBeenCalled()
        const alert = row('ollama').get('[role="alert"]')
        expect(wrapper.findAll('[role="alert"]')).toHaveLength(1)
        expect(alert.text()).toContain('90')
        expect(alert.text()).toContain('Ollama requires')
        expect(row('ollama').get('input[type="url"]').attributes('aria-describedby')).toContain(alert.attributes('id'))
        expect(row('ollama').get('input[type="url"]').attributes('aria-invalid')).toBe('true')
    })

    it('never labels a speculative timeout as saved and shows the previous value on rollback', async () => {
        const { controller, open, row, saveOllama } = panel()
        const state = controller.modelLabPreferences.value
        let rejectWrite!: () => void
        controller.setProviderTimeout.mockImplementationOnce((id, seconds) => {
            const previous = state.provider_runtime
            state.provider_runtime = { ...previous, [id]: { timeout_seconds: seconds } }
            return new Promise<void>((_, reject) => {
                rejectWrite = () => {
                    state.provider_runtime = previous
                    reject(new Error('failed'))
                }
            })
        })
        await open()
        const badge = '[data-testid="talos-provider-timeout-stored-ollama"]'
        expect(row('ollama').get(badge).text()).toContain('45 s')
        await saveOllama('http://127.0.0.1:11434', '95')
        expect(state.provider_runtime.ollama?.timeout_seconds).toBe(95)
        const pending = row('ollama').find(badge).exists()
        rejectWrite()
        await flushPromises()
        expect(pending).toBe(false)
        expect(row('ollama').get(badge).text()).toContain('45 s')
        expect(row('ollama').get('[role="alert"]').text()).not.toContain('95')
        expect(controller.saveEndpoint).not.toHaveBeenCalled()
    })

    it.each(['openrouter', 'ollama'])('reports an empty successful %s catalog as zero models', async provider => {
        const { controller, row } = panel()
        controller.catalogs[provider].status = 'empty'
        await flushPromises()
        expect(row(provider).get('[data-testid="talos-provider-catalog-line"]').text()).toBe('0 models available')
        expect(row(provider).find('[data-testid="key-present"]').exists()).toBe(provider === 'openrouter')
    })

    it('does not claim a partial save when the timeout itself failed', async () => {
        const { row, controller, open, saveOllama } = panel()
        controller.setProviderTimeout.mockRejectedValueOnce(new Error('private storage detail'))
        await open()
        await saveOllama('http://127.0.0.1:11434')
        expect(controller.saveEndpoint).not.toHaveBeenCalled()
        const alert = row('ollama').get('[role="alert"]')
        expect(alert.text()).not.toMatch(/saved|private storage detail|address rejected/i)
        expect(row('ollama').get('input[type="number"]').attributes('aria-describedby')).toContain(alert.attributes('id'))
    })

    it('attributes the rejection to the address after a successful timeout update', async () => {
        const { controller, row, open, saveOllama } = panel()
        controller.saveEndpoint.mockRejectedValueOnce(new TalosUiError('MALFORMED', 'models.endpointRefused.malformed'))
        await open()
        await saveOllama('http://', '120')
        expect(controller.setProviderTimeout.mock.invocationCallOrder[0]).toBeLessThan(controller.saveEndpoint.mock.invocationCallOrder[0])
        const alert = row('ollama').get('[role="alert"]')
        expect(alert.text()).toContain('120')
        expect(alert.text()).toContain('not a complete address')
        expect(row('ollama').get('input[type="url"]').attributes('aria-invalid')).toBe('true')
    })

    it('replaces a stale failure when retrying and preserves trimming and call order', async () => {
        const { controller, row, open, saveOllama } = panel()
        await open()
        await saveOllama()
        await saveOllama(' http://127.0.0.1:11434 ', '120')
        expect(controller.setProviderTimeout).toHaveBeenCalledTimes(2)
        expect(controller.saveEndpoint).toHaveBeenCalledWith('ollama', 'http://127.0.0.1:11434')
        expect(row('ollama').find('[role="alert"]').exists()).toBe(false)
        expect(row('ollama').get('[role="status"]').text()).toMatch(/saved/i)
    })

    it('keeps the error in one accordion when a different provider is refreshed', async () => {
        const { controller, row, open, saveOllama } = panel()
        await open()
        await saveOllama()
        await open('gemini')
        await row('gemini').get('[aria-label="Refresh Google Gemini models"]').trigger('click')
        expect(controller.refreshProvider).toHaveBeenCalledWith('gemini')
        expect(row('ollama').find('[role="alert"]').exists()).toBe(true)
        expect(row('gemini').find('[role="alert"]').exists()).toBe(false)
    })

    it('retains the official default when an optional endpoint is left blank', async () => {
        const { controller, row, open } = panel()
        await open('openrouter')
        await row('openrouter').get('[aria-label="Save OpenRouter runtime options"]').trigger('click')
        await flushPromises()
        expect(controller.setProviderTimeout).toHaveBeenCalledWith('openrouter', 60)
        expect(controller.removeEndpoint).toHaveBeenCalledWith('openrouter')
        expect(controller.refreshProvider).toHaveBeenCalledWith('openrouter')
    })

    it('distinguishes an invalid timeout from an invalid address without changing either write', async () => {
        const { controller, row, open, saveOllama } = panel()
        controller.setProviderTimeout.mockRejectedValueOnce(new Error('rejected'))
        await open()
        await saveOllama('', '301')
        expect(controller.setProviderTimeout).toHaveBeenCalledWith('ollama', 301)
        expect(controller.saveEndpoint).not.toHaveBeenCalled()
        const alert = row('ollama').get('[role="alert"]')
        expect(alert.text()).toContain('5 to 300')
        expect(alert.text()).not.toContain('saved')
        expect(row('ollama').get('input[type="url"]').attributes('aria-invalid')).toBeUndefined()
    })

    it('does not describe a storage failure as a rejected address or expose it', async () => {
        const { controller, row, open, saveOllama } = panel()
        controller.saveEndpoint.mockRejectedValueOnce(new Error('private storage detail'))
        await open()
        await saveOllama('http://127.0.0.1:11434')
        const alert = row('ollama').get('[role="alert"]')
        expect(alert.text()).toContain('90')
        expect(alert.text()).not.toMatch(/address rejected|private storage detail/i)
        expect(row('ollama').get('input[type="url"]').attributes('aria-invalid')).toBeUndefined()
    })

    it('does not submit twice while the timeout is pending', async () => {
        const { controller, open, saveOllama } = panel()
        let unlock!: () => void
        controller.setProviderTimeout.mockReturnValueOnce(new Promise<void>(resolve => { unlock = resolve }))
        await open()
        await saveOllama()
        await saveOllama()
        unlock()
        await flushPromises()
        expect(controller.setProviderTimeout).toHaveBeenCalledTimes(1)
    })

    it('does not echo an arbitrary storage error or a pasted key', async () => {
        const { controller, row, open } = panel(false)
        await open('openrouter')
        controller.saveKey.mockRejectedValueOnce(new Error('private test sample'))
        await row('openrouter').get('input[type="password"]').setValue('private test sample')
        await row('openrouter').get('[aria-label="Save OpenRouter key"]').trigger('click')
        await flushPromises()
        expect(controller.saveKey).toHaveBeenCalledTimes(1)
        expect(row('openrouter').get('[role="alert"]').text()).not.toContain('private test sample')
    })

    it('assigns a resumed browser failure to OpenRouter even when its row is closed', async () => {
        services.resume.mockResolvedValueOnce({ ok: false, reason: 'browser' })
        const { row } = panel(false)
        await vi.waitFor(() => expect(row('openrouter').get('[role="alert"]').text()).toContain('browser'))
        expect(row('ollama').find('[role="alert"]').exists()).toBe(false)
    })

    it('shows OpenAI plan and model count together', async () => {
        const { controller, row } = panel()
        controller.catalogs.openai.status = 'ready'
        controller.catalogs.openai.models = ['m1', 'm2']
        await vi.waitFor(() => expect(row('openai').find('[data-testid="talos-openai-access-line"]').exists()).toBe(true))
        expect(row('openai').get('[data-testid="talos-provider-catalog-line"]').text()).toContain('2')
    })
})

describe('Runtime feedback on short screens', () => {
    afterEach(() => vi.restoreAllMocks())

    it.each(['', 'http://127.0.0.1:11434'])('reveals only the new result without moving focus for "%s"', async address => {
        const { open, saveOllama, row } = panel()
        await open()
        const scroll = vi.spyOn(Element.prototype, 'scrollIntoView')
        const focus = vi.spyOn(HTMLElement.prototype, 'focus')
        await saveOllama(address)
        const result = row('ollama').get(address ? '[role="status"]' : '[role="alert"]')
        expect(scroll).toHaveBeenCalledTimes(1)
        expect(scroll.mock.contexts[0]).toBe(result.element)
        expect(scroll).toHaveBeenCalledWith(expect.objectContaining({ block: 'nearest', behavior: 'instant' }))
        expect(focus).not.toHaveBeenCalled()
    })

    it.each(['closed', 'other provider', 'unmounted'])('leaves the view alone after navigation to %s', async target => {
        const { open, saveOllama, wrapper, controller } = panel()
        let finish!: () => void
        controller.setProviderTimeout.mockReturnValueOnce(new Promise<void>(resolve => { finish = resolve }))
        await open()
        const scroll = vi.spyOn(Element.prototype, 'scrollIntoView')
        await saveOllama()
        if (target === 'unmounted') wrapper.unmount()
        else await open(target === 'closed' ? 'ollama' : 'gemini')
        finish()
        await flushPromises()
        expect(scroll).not.toHaveBeenCalled()
    })

    it('never scrolls to a background OAuth failure', async () => {
        const scroll = vi.spyOn(Element.prototype, 'scrollIntoView')
        services.resume.mockResolvedValueOnce({ ok: false, reason: 'browser' })
        const { row } = panel(false)
        await vi.waitFor(() => expect(row('openrouter').find('[role="alert"]').exists()).toBe(true))
        expect(scroll).not.toHaveBeenCalled()
    })
})

describe('Credentials and manual profiles', () => {
    it('reports a Code key failure only inside the affected row', async () => {
        services.write.mockRejectedValueOnce(new Error('fake credential'))
        const { wrapper } = panel(false, { TalosMobileProviderKeysR4: false })
        await flushPromises()
        const row = wrapper.get('[data-provider="groq"]')
        await row.get('button[aria-expanded]').trigger('click')
        await row.get('input').setValue('fake credential')
        await row.get('[aria-label="Save Groq key"]').trigger('click')
        await flushPromises()
        expect(services.write).toHaveBeenCalledWith('groq', 'fake credential')
        expect(row.get('[role="alert"]').text()).not.toContain('fake credential')
        expect(wrapper.findAll('[role="alert"]')).toHaveLength(1)
        expect(row.find('[data-testid="key-present"]').exists()).toBe(false)
    })

    it('refreshes the shared download token after saving the Code key for Hugging Face', async () => {
        const { wrapper } = panel(false, { TalosMobileProviderKeysR4: false })
        await flushPromises()
        const row = wrapper.get('[data-provider="huggingface"]')
        await row.get('button[aria-expanded]').trigger('click')
        await row.get('input').setValue(' sample ')
        await row.get('[aria-label="Save Hugging Face key"]').trigger('click')
        await flushPromises()
        expect(services.write).toHaveBeenCalledWith('huggingface', 'sample')
        expect(services.readToken).toHaveBeenCalledTimes(1)
        expect(row.get<HTMLInputElement>('input').element.value).toBe('')
    })

    it('clears the token draft before the download store rejects it', async () => {
        services.token.mockRejectedValueOnce(new Error('test token'))
        const wrapper = mount(TalosMobileHuggingFaceAccessCard)
        await wrapper.get('[data-testid="talos-hf-access-toggle"]').trigger('click')
        const input = wrapper.get<HTMLInputElement>('input')
        await input.setValue('test token')
        await wrapper.get('form').trigger('submit')
        await flushPromises()
        expect(input.element.value).toBe('')
        expect(wrapper.get('[role="alert"]').text()).not.toContain('test token')
    })

    it('never leaves a provider key in the field when the model list fails after saving it', async () => {
        const { row, controller, open } = panel(false)
        controller.saveKey.mockImplementationOnce(async (_provider, _key, stored) => {
            stored?.()
            controller.catalogs.deepseek!.status = 'error'
            throw new Error('network down')
        })
        await open('deepseek')
        const input = row('deepseek').get<HTMLInputElement>('.provider-key input')
        await input.setValue(' sample-key ')
        await row('deepseek').get('.provider-key .provider-primary').trigger('click')
        await flushPromises()
        expect(controller.saveKey.mock.calls[0]!.slice(0, 2)).toEqual(['deepseek', 'sample-key'])
        expect(row('deepseek').get('[role="alert"]').text()).not.toContain('sample-key')
        expect(input.element.value).toBe('')
    })

    it.each([false, true])('keeps the pasted key when the secure write fails (replacing a saved key = %s)', async (replacing) => {
        const { row, controller, open } = panel(replacing)
        controller.saveKey.mockRejectedValueOnce(new Error('keystore locked'))
        await open('openrouter')
        const input = row('openrouter').get<HTMLInputElement>('.provider-key input')
        await input.setValue('sample-key')
        await row('openrouter').get('[aria-label="Save OpenRouter key"]').trigger('click')
        await flushPromises()
        expect(row('openrouter').get('[role="alert"]').text()).not.toContain('sample-key')
        expect(input.element.value).toBe('sample-key')
        await row('openrouter').get('[aria-label="Save OpenRouter key"]').trigger('click')
        await flushPromises()
        expect(controller.saveKey).toHaveBeenCalledTimes(2)
        expect(input.element.value).toBe('')
    })

    it('drops the pasted key when another provider is opened while the write is failing', async () => {
        const { row, controller, open } = panel(false)
        let fail!: () => void
        controller.saveKey.mockImplementationOnce(() => new Promise<void>((_, reject) => { fail = () => reject(new Error('keystore locked')) }))
        await open('deepseek')
        const input = row('deepseek').get<HTMLInputElement>('.provider-key input')
        await input.setValue('sample-key')
        await row('deepseek').get('.provider-key .provider-primary').trigger('click')
        await open('anthropic')
        expect(input.element.value).toBe('')
        fail()
        await flushPromises()
        expect(input.element.value).toBe('')
    })

    it('removes a provider key only after the second, named step', async () => {
        const { row, controller, open } = panel(true)
        await open('openrouter')
        const remove = row('openrouter').get('[aria-label="Remove OpenRouter key"]')
        const sheet = () => document.body.querySelector('[data-testid="talos-lmp-sheet"]')
        const answer = async (choice: string) => {
            sheet()?.querySelector<HTMLElement>('[data-testid="talos-provider-key-remove-' + choice + '"]')?.click()
            await flushPromises()
        }
        await remove.trigger('click')
        await flushPromises()
        expect(controller.removeKey).not.toHaveBeenCalled()
        expect(sheet()?.textContent).toContain('OpenRouter')
        await answer('cancel')
        expect(sheet()).toBeNull()
        expect(controller.removeKey).not.toHaveBeenCalled()
        await remove.trigger('click')
        await flushPromises()
        await answer('confirm')
        expect(controller.removeKey.mock.calls).toEqual([['openrouter']])
        expect(sheet()).toBeNull()
    })

    it('preserves the browser failure message and accepts a successful OAuth retry', async () => {
        services.signIn.mockResolvedValueOnce({ ok: false, reason: 'browser' }).mockResolvedValueOnce({ ok: true, key: 'example' })
        const { controller, row, open } = panel(false)
        await open('openrouter')
        const login = row('openrouter').get('[data-testid="talos-provider-oauth-openrouter"]')
        await login.trigger('click')
        await vi.waitFor(() => expect(row('openrouter').get('[role="alert"]').text()).toContain('browser'))
        expect(controller.saveKey).not.toHaveBeenCalled()
        await login.trigger('click')
        await vi.waitFor(() => expect(controller.saveKey).toHaveBeenCalledWith('openrouter', 'example'))
        expect(row('openrouter').find('[role="alert"]').exists()).toBe(false)
    })

    it('preserves the manual model contract and clears only a successful draft', async () => {
        const saveManualModel = vi.fn().mockResolvedValue(undefined)
        services.controller = { saveManualModel, modelLabPreferences: ref({ manual_models: [] }) }
        const wrapper = mount(TalosMobileModelAdvancedOptions, { global: { stubs: { TalosThemedSelect: true } } })
        const key = wrapper.get<HTMLInputElement>('[aria-label="Manual model ID"]')
        await key.setValue(' user/model ')
        await wrapper.get('form').trigger('submit')
        expect(saveManualModel).not.toHaveBeenCalled()
        expect(key.element.value.trim()).toBe('user/model')
        await wrapper.get('[aria-label="Manual model display name"]').setValue('Label')
        await wrapper.get('form').trigger('submit')
        await flushPromises()
        expect(saveManualModel).toHaveBeenCalledWith(expect.objectContaining({
            model: 'user/model', display_name: 'Label', provider: 'openai',
            input_modalities: ['text'], output_modalities: ['text'], supported_parameters: [],
        }))
        expect(key.element.value).toBe('')
    })
})
