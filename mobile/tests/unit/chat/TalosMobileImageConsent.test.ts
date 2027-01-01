// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import { nextTick } from 'vue'
import type { Composer } from 'vue-i18n'
import { createTalosI18n } from '@/i18n'
import { TALOS_IT_MESSAGES } from '@/i18n/locales/it'
import TalosMobileImageConsent from '@/components/chat/TalosMobileImageConsent.vue'
import { handleTalosOverlayBack } from '@/composables/useTalosOverlayBack'

function mountConsent(remote = false) {
    const app = document.createElement('main')
    app.id = 'app'
    const opener = document.createElement('button')
    app.append(opener)
    document.body.append(app)
    opener.focus()
    const wrapper = mount(TalosMobileImageConsent, {
        attachTo: app,
        props: { count: 2, provider: "O'Brien & Co", remote },
    })
    dispose = () => wrapper.unmount()
    return { wrapper, app, opener }
}

let dispose: (() => void) | null = null
afterEach(() => {
    dispose?.()
    dispose = null
    document.body.replaceChildren()
})

function getButton(action: string) {
    const button = document.querySelector<HTMLButtonElement>(`[data-testid="talos-image-consent-${action}"]`)
    if (!button) throw new Error(`Missing image action ${action}`)
    return button
}

const dialog = () => document.querySelector<HTMLElement>('[role="dialog"][aria-modal="true"]')!

describe('B9 · consenso immagini in Chat e Codice R4', () => {
    it('mantiene la modalità, l’origine remota e i nomi senza escape visibile', async () => {
        const { wrapper, app, opener } = mountConsent(true)
        expect(app.hasAttribute('inert')).toBe(true)
        expect(dialog().contains(document.activeElement)).toBe(true)
        expect(dialog().textContent).toContain("2 images to O'Brien & Co")
        expect(dialog().textContent).toContain('from your computer')
        getButton('once').click()
        expect(wrapper.emitted('answer')).toEqual([['once']])
        wrapper.unmount()
        dispose = null
        await nextTick()
        expect(app.hasAttribute('inert')).toBe(false)
        expect(document.activeElement).toBe(opener)
    })

    it('sul telefono dice che le immagini escono da qui col messaggio, al singolare e al plurale in italiano', async () => {
        const lingua = (await createTalosI18n()).global as unknown as Composer
        lingua.setLocaleMessage('it', TALOS_IT_MESSAGES as never)
        const { wrapper } = mountConsent()
        expect(dialog().textContent).toContain('Sent outside this device, with your message')
        try {
            lingua.locale.value = 'it'
            await nextTick()
            expect(dialog().textContent).toContain('Escono da questo dispositivo, insieme al tuo messaggio')
            await wrapper.setProps({ count: 1 })
            expect(dialog().textContent).toContain('Esce da questo dispositivo, insieme al tuo messaggio')
            expect(dialog().textContent).not.toContain('|')
        } finally {
            lingua.locale.value = 'en'
        }
    })

    it('mantiene Tab e Maiusc+Tab nel dialogo fin dalla prima apertura e rifiuta al tocco sul velo', () => {
        const { wrapper } = mountConsent()
        const tab = (shiftKey: boolean) => document.activeElement?.dispatchEvent(
            new KeyboardEvent('keydown', { key: 'Tab', shiftKey, bubbles: true, cancelable: true }),
        )
        tab(true)
        expect(document.activeElement).toBe(getButton('always'))
        tab(false)
        expect(document.activeElement).toBe(getButton('close'))
        const veil = document.querySelector<HTMLElement>('[data-testid="talos-confirm-dialog"] > [aria-hidden="true"]')!
        veil.click()
        expect(wrapper.emitted('answer')).toEqual([['deny']])
    })

    it('richiede un secondo tocco per il consenso permanente, anche sul PC', async () => {
        const { wrapper } = mountConsent(true)
        getButton('always').click()
        await nextTick()
        expect(wrapper.emitted('answer')).toBeUndefined()
        expect(dialog().textContent).toContain('other providers')
        expect(dialog().contains(document.activeElement)).toBe(true)
        expect(document.activeElement).not.toBe(getButton('confirm-always'))
        getButton('confirm-always').click()
        expect(wrapper.emitted('answer')).toEqual([['allow']])
    })

    it.each(['back', 'close', 'escape', 'android'])('torna senza consenso con %s, poi chiude con un rifiuto', async (action) => {
        const { wrapper } = mountConsent()
        getButton('always').click()
        await nextTick()
        if (action === 'android') expect(handleTalosOverlayBack()).toBe(true)
        else if (action === 'escape') dialog().dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
        else getButton(action).click()
        await nextTick()
        expect(wrapper.emitted('answer')).toBeUndefined()
        expect(document.activeElement).toBe(getButton('always'))
        expect(handleTalosOverlayBack()).toBe(true)
        expect(wrapper.emitted('answer')).toEqual([['deny']])
    })

    it('azzera il secondo passo se cambia la richiesta', async () => {
        const { wrapper } = mountConsent()
        for (const change of [{ count: 1 }, { provider: 'OpenAI' }, { remote: true }]) {
            getButton('always').click()
            await nextTick()
            await wrapper.setProps(change)
            expect(dialog().querySelector('[data-testid="talos-image-consent-confirm-always"]')).toBeNull()
            expect(wrapper.emitted('answer')).toBeUndefined()
        }
        expect(dialog().textContent).toContain('Send the image to OpenAI?')
        getButton('no').click()
        expect(wrapper.emitted('answer')).toEqual([['deny']])
    })
})
