// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createMemoryHistory, createRouter } from 'vue-router'
import { defineComponent, h } from 'vue'
import TalosMobileImmersiveChrome from '@/components/shell/TalosMobileImmersiveChrome.vue'
import { __resetTalosOverlayBackForTests, handleTalosOverlayBack, talosOverlayBackActive } from '@/composables/useTalosOverlayBack'

/*
 * Collaudo 0.1.53, giro 285 (foto 07, 10, 12, 14, 16): il menu ⋮ della chat restava aperto. Toccando fuori, passando
 * alle Impostazioni e tornando, e sotto il foglio «What do you want to do?». Lo sfondo `fixed inset-0` non riceveva il
 * tocco: la capsula che lo contiene ha `backdrop-blur`, e un `backdrop-filter` fa da riquadro ai figli `fixed` — lo
 * sfondo copriva la capsula e non lo schermo. Nella chat vuota offriva Rinomina, Esporta ed Elimina per una chat che
 * non c'era ancora.
 *
 * Montata la testata immersiva VERA, col menu vero dentro, sotto un router vero.
 */
afterEach(() => {
    document.body.innerHTML = ''
    __resetTalosOverlayBackForTests()
})

const Vuota = defineComponent({ render: () => h('div') })

async function monta(props: { canGoIncognito: boolean } = { canGoIncognito: false }) {
    const router = createRouter({
        history: createMemoryHistory(),
        routes: [
            { path: '/', name: 'chat', component: Vuota },
            { path: '/settings', name: 'settings', component: Vuota },
        ],
    })
    await router.push('/')
    await router.isReady()
    const fuori = document.createElement('button')
    fuori.setAttribute('data-testid', 'fuori')
    document.body.appendChild(fuori)
    const testata = mount(TalosMobileImmersiveChrome, {
        props: { activeTitle: 'Chat', busy: false, hideAppActions: true, canOpenMedia: true, ...props },
        attachTo: document.body,
        global: { plugins: [router] },
    })
    // Il menu è un pezzo pigro: si aspetta che arrivi, come sul telefono.
    for (let giro = 0; giro < 50 && !testata.find('[aria-haspopup="menu"]').exists(); giro += 1) {
        await new Promise((fatto) => setTimeout(fatto, 10))
        await flushPromises()
    }
    return { testata, router, fuori }
}

async function apri(testata: Awaited<ReturnType<typeof monta>>['testata']) {
    await testata.get('[aria-haspopup="menu"]').trigger('click')
    await flushPromises()
    expect(document.querySelector('[data-testid="talos-chat-options-menu"]')).not.toBeNull()
}

const menuAperto = () => document.querySelector('[data-testid="talos-chat-options-menu"]') !== null

describe('Il menu ⋮ della chat si chiude (collaudo 0.1.53, giro 285)', () => {
    it('identifica la chat, scorre le azioni e restituisce il fuoco al pulsante', async () => {
        const { testata } = await monta()
        await apri(testata)
        expect(testata.get('[data-testid="talos-chat-options-title"]').text()).toBe('Chat')
        const voci = testata.findAll('[role="menuitem"]')
        const prima = voci[0]!
        const ultima = voci[voci.length - 1]!
        await prima.trigger('keydown', { key: 'End' })
        expect(document.activeElement).toBe(ultima.element)
        await ultima.trigger('keydown', { key: 'ArrowDown' })
        expect(document.activeElement).toBe(prima.element)
        await prima.trigger('keydown', { key: 'Escape' })
        expect(menuAperto()).toBe(false)
        expect(document.activeElement).toBe(testata.get('[aria-haspopup="menu"]').element)
        testata.unmount()
    })

    it('al tocco fuori dal menu', async () => {
        const { testata, fuori } = await monta()
        await apri(testata)
        fuori.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }))
        fuori.click()
        await flushPromises()
        expect(menuAperto()).toBe(false)
    })

    it('un tocco DENTRO il menu non lo chiude prima della voce', async () => {
        const { testata } = await monta()
        await apri(testata)
        const voce = document.querySelector('[data-testid="talos-chat-options-new"]')!
        voce.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }))
        await flushPromises()
        expect(menuAperto()).toBe(true)
    })

    it('al cambio di pagina', async () => {
        const { testata, router } = await monta()
        await apri(testata)
        await router.push('/settings')
        await flushPromises()
        expect(menuAperto()).toBe(false)
    })

    it('con Indietro di Android, che chiude il menu e non la pagina', async () => {
        const { testata } = await monta()
        expect(talosOverlayBackActive()).toBe(false)
        await apri(testata)
        expect(talosOverlayBackActive()).toBe(true)
        expect(handleTalosOverlayBack()).toBe(true)
        await flushPromises()
        expect(menuAperto()).toBe(false)
        expect(talosOverlayBackActive()).toBe(false)
    })

    it('nella chat vuota non offre Rinomina, Esporta ed Elimina', async () => {
        const { testata } = await monta({ canGoIncognito: true })
        await apri(testata)
        expect(document.querySelector('[data-testid="talos-chat-options-rename"]')).toBeNull()
        expect(document.querySelector('[data-testid="talos-chat-options-export"]')).toBeNull()
        expect(document.querySelector('[data-testid="talos-chat-options-delete"]')).toBeNull()
        expect(document.querySelector('[data-testid="talos-chat-options-new"]')).not.toBeNull()
        // Nuova chat, Incognito, Media: le voci che hanno senso prima del primo messaggio.
        expect(document.querySelectorAll('[data-testid="talos-chat-options-menu"] [role="menuitem"]')).toHaveLength(3)
    })

    it('in una chat con messaggi li offre tutti e tre', async () => {
        const { testata } = await monta({ canGoIncognito: false })
        await apri(testata)
        expect(document.querySelector('[data-testid="talos-chat-options-rename"]')).not.toBeNull()
        expect(document.querySelector('[data-testid="talos-chat-options-export"]')).not.toBeNull()
        expect(document.querySelector('[data-testid="talos-chat-options-delete"]')).not.toBeNull()
    })
})
