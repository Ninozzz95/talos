// @vitest-environment jsdom

/**
 * ⛔ Riga 281 (owner v3058): i 17 fornitori del registro di r4 che la chat non ha si usano nel Codice solo con una chiave.
 * PKR4: una scheda per ciascuno (dal registro, nome nella lingua dell'app), la chiave va nell'archivio
 * sicuro col nome del fornitore, «Ottieni una chiave» apre la pagina del registro nel browser di sistema.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { defineComponent, h } from 'vue'

const archivio = vi.hoisted(() => ({
    chiavi: new Map<string, string>(),
    rotto: false,
    apri: vi.fn().mockResolvedValue(undefined),
    // la rilettura del token di Hugging Face si può tenere sospesa (PKR4-08)
    sospesa: null as null | Promise<void>,
}))
vi.mock('@/services/secureKeyStore', () => ({
    hasProviderKey: async (id: string) => { if (archivio.rotto) throw new Error('archivio'); return archivio.chiavi.has(id) },
    getProviderKey: async (id: string) => {
        if (id === 'huggingface' && archivio.sospesa) await archivio.sospesa
        return archivio.chiavi.get(id) ?? null
    },
    setProviderKey: async (id: string, chiave: string) => { if (archivio.rotto) throw new Error('archivio'); archivio.chiavi.set(id, chiave) },
    clearProviderKey: async (id: string) => { archivio.chiavi.delete(id) },
}))
vi.mock('@/services/inAppBrowserService', () => ({ openTalosLinkOnce: archivio.apri }))

import Scheda from '@/components/talos/models/TalosMobileProviderKeysR4.vue'
import { fornitoriSoloDelCodiceR4, nomeDelFornitoreR4 } from '@/lib/harness/r4/fornitoriR4'
import { TALOS_MOBILE_PROVIDERS } from '@/lib/mobileProviders'
import TalosMobileHuggingFaceAccessCard from '@/components/talos/models/TalosMobileHuggingFaceAccessCard.vue'
import { talosLocalModels, talosRefreshHuggingFaceToken } from '@/stores/localModels'
import { TALOS_EN_MESSAGES } from '@/i18n/locales/en'
import { TALOS_IT_MESSAGES } from '@/i18n/locales/it'

// Dal 30/12/2026 il componente è UNA scheda dell'elenco unico (ELENCO in fornitoriUnElenco.test.ts): qui le 17 con una chiave insieme.
const SOLO_CODICE = fornitoriSoloDelCodiceR4(new Set(TALOS_MOBILE_PROVIDERS.map((p) => p.id)))
const TalosMobileProviderKeysR4 = defineComponent({ render: () => h('div', SOLO_CODICE.map((fornitore) => h(Scheda, { key: fornitore.app, fornitore }))) })

/** The second step of a removal: the sheet lives in the body, not inside the panel. */
async function rispondi(scelta: 'confirm' | 'cancel'): Promise<string> {
    const foglio = document.body.querySelector('[data-testid="talos-lmp-sheet"]')
    const testo = foglio?.textContent ?? ''
    foglio?.querySelector<HTMLElement>(`[data-testid="talos-provider-key-remove-${scelta}"]`)?.click()
    await flushPromises()
    return testo
}

beforeEach(() => { archivio.chiavi = new Map([['groq', 'gsk-gia']]); archivio.rotto = false; archivio.sospesa = null; archivio.apri.mockClear() })

describe('TalosMobileProviderKeysR4 (riga 281)', () => {
    it('PKR4-01 una riga per ognuno dei 17 fornitori nuovi, chiusa, col nome del registro; nessun fornitore della chat', async () => {
        const wrapper = mount(TalosMobileProviderKeysR4)
        await flushPromises()
        const righe = wrapper.findAll('[data-provider-key-r4]')
        expect(righe).toHaveLength(17)
        expect(righe.map((r) => r.attributes('data-provider'))).toContain('xai')
        for (const id of ['openai', 'anthropic', 'gemini', 'deepseek', 'openrouter', 'ollama', 'chatgpt', 'local', 'lmstudio']) {
            expect(wrapper.find(`[data-provider="${id}"]`).exists()).toBe(false)
        }
        const groq = wrapper.get('[data-provider="groq"]')
        expect(groq.text()).toContain('Groq')
        expect(groq.get('button[aria-controls="provider-r4-groq-body"]').attributes('aria-expanded')).toBe('false')
        // la chiave già salvata si vede; quella che manca no
        expect(groq.find('[data-testid="key-present"]').exists()).toBe(true)
        expect(wrapper.get('[data-provider="mistral"]').find('[data-testid="key-present"]').exists()).toBe(false)
        expect(wrapper.html()).not.toContain('gsk-gia')
    })

    it('PKR4-02 salva la chiave col nome del fornitore, la casella si svuota; il cestino la toglie', async () => {
        const wrapper = mount(TalosMobileProviderKeysR4)
        await flushPromises()
        const mistral = wrapper.get('[data-provider="mistral"]')
        await mistral.get('button[aria-controls="provider-r4-mistral-body"]').trigger('click')
        const casella = mistral.get('input[type="password"]')
        await casella.setValue('  mk-nuova  ')
        await mistral.get('[aria-label="Save Mistral key"]').trigger('click')
        await flushPromises()
        expect(archivio.chiavi.get('mistral')).toBe('mk-nuova')
        expect((casella.element as HTMLInputElement).value).toBe('')
        expect(mistral.find('[data-testid="key-present"]').exists()).toBe(true)
        // the key is safe at once; the bin wakes up when the chat has finished looking for the models
        await vi.waitFor(() => expect(mistral.get('[aria-label="Remove Mistral key"]').attributes('disabled')).toBeUndefined())
        await mistral.get('[aria-label="Remove Mistral key"]').trigger('click')
        await flushPromises()
        expect(archivio.chiavi.get('mistral')).toBe('mk-nuova') // one tap removes nothing
        expect(await rispondi('cancel')).toContain('Mistral')
        expect(archivio.chiavi.get('mistral')).toBe('mk-nuova')
        expect(document.body.querySelector('[data-testid="talos-lmp-sheet"]')).toBeNull()
        await mistral.get('[aria-label="Remove Mistral key"]').trigger('click')
        await flushPromises()
        await rispondi('confirm')
        expect(archivio.chiavi.has('mistral')).toBe(false)
        expect(mistral.find('[data-testid="key-present"]').exists()).toBe(false)
    })

    it('PKR4-03 «Ottieni una chiave» apre la pagina del registro nel browser di sistema', async () => {
        const wrapper = mount(TalosMobileProviderKeysR4)
        await flushPromises()
        await wrapper.get('[data-testid="talos-provider-key-page-groq"]').trigger('click')
        expect(archivio.apri).toHaveBeenCalledWith('https://console.groq.com/keys', 'system_browser')
    })

    it('PKR4-04 un archivio che non risponde: nessuna chiave a schermo e un errore detto, mai la chiave', async () => {
        archivio.rotto = true
        const wrapper = mount(TalosMobileProviderKeysR4)
        await flushPromises()
        expect(wrapper.findAll('[data-testid="key-present"]')).toHaveLength(0)
        const xai = wrapper.get('[data-provider="xai"]')
        await xai.get('input[type="password"]').setValue('xai-segreta')
        await xai.get('[aria-label="Save xAI key"]').trigger('click')
        await flushPromises()
        expect(wrapper.get('[role="alert"]').text()).toBe('The provider operation failed.')
        expect(wrapper.html()).not.toContain('xai-segreta')
    })
    it('PKR4-05 (REV-HF-02) la riga Hugging Face dice che è il token dei download; cestino e Salva aggiornano i modelli locali', async () => {
        archivio.chiavi = new Map([['huggingface', 'hf_solo_download']])
        await talosRefreshHuggingFaceToken()
        expect(talosLocalModels.hasToken).toBe(true)
        const wrapper = mount(TalosMobileProviderKeysR4)
        await flushPromises()
        const hf = wrapper.get('[data-provider="huggingface"]')
        expect(hf.get('[data-testid="talos-provider-key-hf-shared"]').text()).toBe("It's the same token used to download models.")
        expect(wrapper.findAll('[data-testid="talos-provider-key-hf-shared"]')).toHaveLength(1)
        await hf.get('button[aria-controls="provider-r4-huggingface-body"]').trigger('click')
        await hf.get('[aria-label="Remove Hugging Face key"]').trigger('click')
        await flushPromises()
        await rispondi('confirm')
        expect(archivio.chiavi.has('huggingface')).toBe(false)
        expect(talosLocalModels.hasToken).toBe(false) // lo store dei modelli locali non resta col token vecchio
        await hf.get('input[type="password"]').setValue('hf_nuovo')
        await hf.get('[aria-label="Save Hugging Face key"]').trigger('click')
        await flushPromises()
        expect(archivio.chiavi.get('huggingface')).toBe('hf_nuovo')
        expect(talosLocalModels.hasToken).toBe(true)
    })

    it('PKR4-06 (M14) le chiavi di zai-anthropic e ollama-cloud vanno sotto la voce esatta, mai sotto «zai» o «ollama»', async () => {
        archivio.chiavi = new Map()
        const wrapper = mount(TalosMobileProviderKeysR4)
        await flushPromises()
        for (const id of ['zai-anthropic', 'ollama-cloud']) {
            const riga = wrapper.get(`[data-provider="${id}"]`)
            await riga.get('input[type="password"]').setValue(`chiave-${id}`)
            await riga.get(`[aria-label="Save ${nomeDelFornitoreR4(id, 'en')} key"]`).trigger('click')
            await flushPromises()
        }
        expect([...archivio.chiavi.entries()].sort()).toEqual([['ollama-cloud', 'chiave-ollama-cloud'], ['zai-anthropic', 'chiave-zai-anthropic']])
    })

    /**
     * Lista 0.1.52 voce b (secondo revisore della cura e, A2): «Impostazioni › Modelli e fornitori» monta sulla stessa schermata la
     * scheda «Accesso Hugging Face» e le righe di «Altri fornitori» (SettingsModelsProvidersScreen.vue). Salvare o togliere il token
     * dalla scheda deve accendere e spegnere subito «Chiave salvata» nella riga Hugging Face, senza riaprire la schermata.
     */
    it('PKR4-07 Salva e «Dimentica» nella scheda Hugging Face accendono e spengono «Chiave salvata» nella riga, senza rimontare', async () => {
        archivio.chiavi = new Map()
        await talosRefreshHuggingFaceToken()
        const Schermo = defineComponent({ render: () => h('div', [h(TalosMobileHuggingFaceAccessCard), h(TalosMobileProviderKeysR4)]) })
        const w = mount(Schermo)
        await flushPromises()
        const riga = () => w.get('[data-provider="huggingface"]')
        expect(riga().find('[data-testid="key-present"]').exists()).toBe(false)
        await w.get('[data-testid="talos-hf-access-input"]').setValue('hf_scheda')
        await w.get('form').trigger('submit')
        await flushPromises()
        expect(archivio.chiavi.get('huggingface')).toBe('hf_scheda')
        expect(riga().find('[data-testid="key-present"]').exists()).toBe(true)
        await w.get('[data-testid="talos-hf-access-forget"]').trigger('click')
        await flushPromises()
        expect(archivio.chiavi.has('huggingface')).toBe(false)
        expect(riga().find('[data-testid="key-present"]').exists()).toBe(false)
        // AL CONTRARIO: le altre righe non seguono il token di Hugging Face
        expect(w.get('[data-provider="mistral"]').find('[data-testid="key-present"]').exists()).toBe(false)
    })

    /** Lista 0.1.52 voce c, M08: la riga resta occupata finché lo store dei modelli locali non ha riletto il token. */
    it('PKR4-08 durante la rilettura del token il cestino è spento; dopo, lo store dice «token presente»', async () => {
        archivio.chiavi = new Map()
        await talosRefreshHuggingFaceToken()
        const w = mount(TalosMobileProviderKeysR4)
        await flushPromises()
        const hf = w.get('[data-provider="huggingface"]')
        await hf.get('button[aria-controls="provider-r4-huggingface-body"]').trigger('click')
        await hf.get('input[type="password"]').setValue('hf_x')
        let libera = () => {}
        archivio.sospesa = new Promise<void>((r) => { libera = r })
        await hf.get('[aria-label="Save Hugging Face key"]').trigger('click')
        await flushPromises()
        expect(archivio.chiavi.get('huggingface')).toBe('hf_x')
        expect(talosLocalModels.hasToken).toBe(false)
        expect(hf.get('[aria-label="Remove Hugging Face key"]').attributes('disabled')).toBeDefined()
        libera()
        archivio.sospesa = null
        await flushPromises()
        expect(talosLocalModels.hasToken).toBe(true)
        expect(hf.get('[aria-label="Remove Hugging Face key"]').attributes('disabled')).toBeUndefined()
    })

    /** Lista 0.1.52 voce c, M21: la frase della riga Hugging Face è tradotta davvero, non copiata dall'inglese. */
    it('PKR4-09 la frase «stesso token dei download» c\'è in italiano ed è diversa da quella inglese', () => {
        const italiano = TALOS_IT_MESSAGES.models.huggingFaceSharedToken
        expect(italiano).toBeTruthy()
        expect(italiano).not.toBe(TALOS_EN_MESSAGES.models.huggingFaceSharedToken)
        expect(italiano).toMatch(/\btoken\b/u)
        expect(italiano).toMatch(/\b(?:stesso|modelli)\b/u)
    })
})
