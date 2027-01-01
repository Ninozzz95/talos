// @vitest-environment jsdom
/**
 * NOME-AVVIO-01: la regola intera del nome di un modello locale arriva con un modulo a parte. Qui il modulo non arriva mai: il
 * compositore mostra il nome del catalogo, e mai un percorso o il nome di un file.
 */
import { afterEach, describe, expect, it, vi } from 'vitest'
import { mount, type VueWrapper } from '@vue/test-utils'
import TalosMobileComposer from '@/components/chat/TalosMobileComposer.vue'
import type { TalosMobileModelProfileView } from '@/components/chat/mobileChatTypes'
import { __resetSettingsStoreForTests } from '@/stores/settings'

vi.mock('@/lib/models/nomeModelloUmano', () => new Promise(() => undefined))

const locale: TalosMobileModelProfileView = {
    id: 'local:granite', provider: 'local', model: '/privato/modelli/Granite-4.2.gguf', display_name: '', status: 'healthy',
    has_secret: true, effort_levels: [], supports_thinking: false, thinking_toggle: false, show_in_composer: true,
    capabilities: null, probe_ok: true,
}

let w: VueWrapper | null = null
afterEach(() => { w?.unmount(); w = null; document.body.innerHTML = ''; __resetSettingsStoreForTests() })

describe('NOME-AVVIO il nome del modello prima che arrivi la regola intera', () => {
    it.each([
        ['/privato/modelli/Granite-4.2.gguf', 'On this device'],
        ['C:\\privato\\modelli\\model.gguf', 'On this device'],
        ['Granite-4.2.gguf', 'On this device'],
        ['content%3A%2F%2Fprivato%2F123', 'On this device'],
        ['  ', 'On this device'],
        ['Il mio Granite', 'Il mio Granite'],
    ])('NOME-AVVIO-01 un locale di nome «%s» si legge «%s»', async (display_name, nome) => {
        w = mount(TalosMobileComposer, {
            attachTo: document.body,
            global: { stubs: { teleport: true } },
            props: {
                prompt: '', modelProfiles: [{ ...locale, display_name }], routingProfiles: [], selectedModelProfileId: locale.id,
                selectedRoutingProfileId: null, selectedEffort: null, thinking: false, canSend: true, sending: false,
                sendDisabledReason: '', dictationSupported: true,
            },
        })
        await w.get('[data-testid="talos-composer-prompt"]').trigger('focus')
        const chip = w.get('[data-testid="talos-composer-model-chip"]')
        expect(chip.get('.talos-model-chip__nome').text()).toBe(nome)
        expect(chip.html()).not.toContain('privato')
    })
})
