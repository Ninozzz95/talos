// @vitest-environment jsdom

/**
 * Owner, 30/12/2026, su «Provider e accessi»: «mancano tantissimi provider che nel PC ci sono, devono essere ovviamente condivisi».
 * ELENCO: la pagina ha un solo elenco coi 26 fornitori del registro del computer, prima quelli già configurati, con lo stesso marchio.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { reactive, ref } from 'vue'
import { flushPromises, mount } from '@vue/test-utils'

const s = vi.hoisted(() => ({ controller: null as unknown, chiavi: new Set<string>(), piano: false, conLaChat: true }))
vi.mock('@/lib/harness/r4/fornitoriR4', async (originale) => {
    const vero = await originale<typeof import('@/lib/harness/r4/fornitoriR4')>()
    return { ...vero, get NUCLEO_CON_LA_CHAT() { return s.conLaChat } }
})
vi.mock('@/services/secureKeyStore', () => ({
    hasProviderKey: async (id: string) => s.chiavi.has(id),
    getProviderKey: async () => null,
    setProviderKey: async (id: string) => { s.chiavi.add(id) },
    clearProviderKey: async (id: string) => { s.chiavi.delete(id) },
}))
vi.mock('@/services/chatgptAccesso', () => ({ talosChatgpt: () => ({ stato: async () => ({ collegato: s.piano }) }) }))
vi.mock('@/stores/chatController', () => ({ useChatController: () => s.controller }))
vi.mock('@/services/openRouterLogin', () => ({ talosRiprendiAccessoOpenRouter: async () => null, talosLoginWithOpenRouter: vi.fn() }))

import TalosMobileProviderRuntimePanel from '@/components/talos/models/TalosMobileProviderRuntimePanel.vue'
import TalosMobileProviderIcon from '@/components/models/TalosMobileProviderIcon.vue'
import kimiLogo from '../../../../harness-ui/frontend/src/assets/loghi-fornitori/Kimi.svg'
import provenienza from '../../../../harness-ui/frontend/src/assets/loghi-fornitori/provenienza.json'
import { ID_APP_DEL_TELEFONO_R4 } from '@/lib/harness/r4/fornitoriR4'
import { TALOS_EN_MESSAGES } from '@/i18n/locales/en'
import { TALOS_IT_MESSAGES } from '@/i18n/locales/it'

const DELLA_CHAT = ['openai', 'chatgpt', 'deepseek', 'anthropic', 'gemini', 'openrouter', 'ollama', 'local']

async function pannello() {
    const wrapper = mount(TalosMobileProviderRuntimePanel, { global: { stubs: { TalosMobileMemoriaModelloR4: true, TalosMobileChatgptAccesso: true } } })
    await flushPromises()
    return { wrapper, ordine: () => wrapper.findAll('.provider-card').map((r) => r.attributes('data-provider')) }
}

beforeEach(() => {
    s.chiavi = new Set()
    s.piano = false
    s.conLaChat = true
    s.controller = {
        endpoints: reactive<Record<string, string | null>>({}),
        modelLabPreferences: ref({ provider_runtime: {} }),
        secrets: reactive<Record<string, boolean>>({}),
        catalogs: reactive(Object.fromEntries(DELLA_CHAT.map((id) => [id, { status: 'idle', models: [], error: null }]))),
        refreshSecrets: vi.fn().mockResolvedValue(undefined),
        refreshProvider: vi.fn().mockResolvedValue(null),
        saveKey: vi.fn(async (id: string, _chiave: string, salvata?: () => void) => { s.chiavi.add(id); salvata?.() }),
        removeKey: vi.fn(async (id: string) => { s.chiavi.delete(id) }),
    }
})

describe('Provider e accessi: un solo elenco', () => {
    it('ELENCO-01 i 26 fornitori del registro, una scheda ciascuno, nell ordine del registro', async () => {
        const { wrapper, ordine } = await pannello()
        expect(ID_APP_DEL_TELEFONO_R4).toHaveLength(26)
        expect(ordine()).toEqual([...ID_APP_DEL_TELEFONO_R4])
        expect(wrapper.findAll('h3')).toHaveLength(1)
        // ogni scheda si apre allo stesso modo
        for (const scheda of wrapper.findAll('.provider-card')) {
            const testata = scheda.get('button[aria-expanded]')
            expect(testata.attributes('aria-expanded')).toBe('false')
            await testata.trigger('click')
            expect(testata.attributes('aria-expanded')).toBe('true')
            expect(scheda.get(`[id="${testata.attributes('aria-controls')}"]`).element.childElementCount).toBeGreaterThan(0)
        }
    })

    it('ELENCO-02 in alto quelli già configurati (chat, Codice, piano, indirizzo di Ollama), poi gli altri', async () => {
        s.chiavi = new Set(['groq', 'xai'])
        s.piano = true
        const c = s.controller as { secrets: Record<string, boolean>, endpoints: Record<string, string | null> }
        c.secrets.gemini = true
        c.endpoints.ollama = 'http://192.168.1.20:11434'
        const { ordine } = await pannello()
        const primi = ['chatgpt', 'gemini', 'ollama', 'groq', 'xai']
        expect(ordine()).toEqual([...primi, ...ID_APP_DEL_TELEFONO_R4.filter((id) => !primi.includes(id))])
    })

    it('ELENCO-03b with an engine that cannot answer the chat every provider the chat does not have says «Only Code», key or no key', async () => {
        s.conLaChat = false
        s.chiavi = new Set(['zai'])
        const { wrapper } = await pannello()
        const testata = (id: string) => wrapper.get(`[data-provider="${id}"] button[aria-expanded]`).text()
        const conAvviso = ID_APP_DEL_TELEFONO_R4.filter((id) => testata(id).includes(TALOS_EN_MESSAGES.models.provider18CodeOnly))
        expect(conAvviso).toEqual(ID_APP_DEL_TELEFONO_R4.filter((id) => !DELLA_CHAT.includes(id) && id !== 'lmstudio'))
        expect(testata('zai')).toContain(TALOS_EN_MESSAGES.models.keySaved)
    })

    it('ELENCO-03 con la chiave salvata la riga dice quanti modelli ha la chat, o che l elenco non arriva; «solo il Codice» resta dove è vero', async () => {
        s.chiavi = new Set(['zai', 'groq', 'xai'])
        const cataloghi = (s.controller as { catalogs: Record<string, unknown> }).catalogs
        cataloghi.zai = { status: 'ready', models: [{ id: 'a' }, { id: 'b' }], error: null, nome: 'Z.AI' }
        cataloghi.xai = { status: 'error', models: [], error: 'xAI: down', nome: 'xAI' }
        const { wrapper } = await pannello()
        const testata = (id: string) => wrapper.get(`[data-provider="${id}"] button[aria-expanded]`).text()
        const conAvviso = ID_APP_DEL_TELEFONO_R4.filter((id) => testata(id).includes(TALOS_EN_MESSAGES.models.provider18CodeOnly))
        expect(conAvviso).toEqual(['groq']) // the chat could not add it: the app has no engine
        expect(testata('zai')).toContain('2 models available')
        expect(testata('xai')).toContain(TALOS_EN_MESSAGES.models.discoveryFailed)
        await wrapper.get('[data-provider="xai"] button[aria-expanded]').trigger('click')
        await wrapper.get('[data-testid="talos-provider-retry-xai"]').trigger('click')
        expect((s.controller as { refreshProvider: ReturnType<typeof vi.fn> }).refreshProvider).toHaveBeenCalledWith('xai')
        expect(testata('lmstudio')).toContain(TALOS_EN_MESSAGES.models.provider18OnComputer)
        for (const voce of ['provider18CodeOnly', 'provider18OnComputer', 'provider18OnComputerBody', 'provider18OnPhone', 'provider18OnPhoneBody'] as const) {
            expect(TALOS_IT_MESSAGES.models[voce]).toBeTruthy()
            expect(TALOS_IT_MESSAGES.models[voce]).not.toBe(TALOS_EN_MESSAGES.models[voce])
        }
    })

    it('ELENCO-04 le schede non si spostano sotto il dito: salvata una chiave, l ordine resta quello finché la pagina è aperta', async () => {
        const { wrapper, ordine } = await pannello()
        const prima = ordine()
        const xai = wrapper.get('[data-provider="xai"]')
        await xai.get('button[aria-expanded]').trigger('click')
        await xai.get('input[type="password"]').setValue('finta')
        await xai.get('[aria-label="Save xAI key"]').trigger('click')
        await flushPromises()
        expect(xai.find('[data-testid="key-present"]').exists()).toBe(true)
        expect(ordine()).toEqual(prima)
        expect((await pannello()).ordine()[0]).toBe('xai')
    })

    it('ELENCO-05 la scheda del piano ChatGPT ha il suo accesso; con quella di OpenAI ne resta aperta una sola', async () => {
        const { wrapper } = await pannello()
        const apri = (id: string) => wrapper.get(`[data-provider="${id}"] button[aria-expanded]`)
        expect(apri('chatgpt').text()).toContain(TALOS_EN_MESSAGES.chatgptPlan.notConnected)
        await apri('openai').trigger('click')
        await apri('chatgpt').trigger('click')
        await vi.waitFor(() => expect(wrapper.findAll('talos-mobile-chatgpt-accesso-stub')).toHaveLength(1))
        expect(wrapper.find('[data-provider="chatgpt"] talos-mobile-chatgpt-accesso-stub').exists()).toBe(true)
        expect(apri('openai').attributes('aria-expanded')).toBe('false')
    })

    it('ELENCO-06 dove il computer ha il marchio c è anche qui, dal file del computer; dove non c è restano le due lettere', () => {
        const icona = (provider: string) => mount(TalosMobileProviderIcon, { props: { provider } })
        const senza = ID_APP_DEL_TELEFONO_R4.filter((id) => !icona(id).find('img').exists())
        expect(senza).toEqual(['zai', 'groq', 'cerebras', 'mistral', 'together', 'fireworks', 'deepinfra', 'novita', 'nebius', 'xai', 'zai-anthropic'])
        expect(provenienza.icone.map((i) => i.id).filter((id) => senza.includes(id))).toEqual([])
        expect(icona('kimi').get('img').attributes('src')).toBe(kimiLogo)
        expect(icona('groq').get('[data-provider-fallback]').text()).toBe('GR')
    })
})
