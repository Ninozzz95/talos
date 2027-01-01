// @vitest-environment jsdom

import { afterEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import TalosMobileNotificationBell from '@/components/shell/TalosMobileNotificationBell.vue'
import { talosNotifications, talosNotify, talosResetNotificationCentre } from '@/stores/notificationCentre'
import { handleTalosOverlayBack } from '@/composables/useTalosOverlayBack'
import { createTalosI18n } from '@/i18n'
import { TALOS_IT_MESSAGES } from '@/i18n/locales/it'
import TalosMobileHeader from '@/components/shell/TalosMobileHeader.vue'

// F1-T3 — app-level header (D5): hamburger left, session title center.
// Owner 2026-07-24: RIGHT is the 3-dot chat options menu (shared with the
// immersive chrome), New chat lives inside it.
function mountHeader(props: Record<string, unknown> = {}) {
    return mount(TalosMobileHeader, {
        props: { title: 'Release review', creatingSession: false, canGoIncognito: false, ...props },
        attachTo: document.body,
    })
}

afterEach(() => { document.body.innerHTML = '' })

describe('TalosMobileHeader (F1-T3)', () => {
    it('renders hamburger (Open menu), centered title and the 3-dot options', async () => {
        const wrapper = mountHeader()
        await vi.dynamicImportSettled()
        await flushPromises()
        expect(wrapper.find('[data-testid="talos-mobile-header"]').exists()).toBe(true)
        expect(wrapper.find('[aria-label="Open menu"]').exists()).toBe(true)
        expect(wrapper.get('[data-testid="talos-mobile-header-title"]').text()).toBe('Release review')
        expect(wrapper.find('[aria-label="Chat options"]').exists()).toBe(true)
        wrapper.unmount()
    })

    it('wraps the full title and preserves the media action', async () => {
        const title = 'Release review ' + '20261228'.repeat(12)
        const wrapper = mountHeader({ title, canOpenMedia: true })
        const button = wrapper.get('[data-testid="talos-mobile-header-title"]')
        expect(button.text()).toBe(title)
        expect(button.classes()).not.toContain('truncate')
        await button.trigger('click')
        expect(wrapper.emitted('media')).toHaveLength(1)
        wrapper.unmount()
    })

    it.each([true, false])('un titolo lungo si ferma a due righe (con i contenuti: %s)', (canOpenMedia) => {
        const title = 'Release review '.repeat(17).trim()
        const wrapper = mountHeader({ title, canOpenMedia })
        const titolo = wrapper.get('[data-testid="talos-mobile-header-title"]')
        const testo = canOpenMedia ? titolo.get('span') : titolo
        expect(testo.text()).toBe(title)
        expect(testo.classes()).toContain('line-clamp-2')
        wrapper.unmount()
    })

    it.each(['Escape', 'Indietro'])('%s closes only the notification centre inside the sidebar dialog', async (key) => {
        const dialog = document.createElement('dialog')
        dialog.setAttribute('open', '')
        document.body.appendChild(dialog)
        talosNotify({ key: 'transfer:a', channel: 'transfers', weight: 'notable', title: 'Release notes', at: Date.now() })
        const wrapper = mount(TalosMobileNotificationBell, { attachTo: dialog })
        try {
            const bell = wrapper.get('[data-testid="talos-notification-bell"]')
            await bell.trigger('click')
            await vi.waitFor(() => {
                const entry = dialog.querySelector('[data-testid="talos-notification-entry"]')
                expect(entry?.textContent).toContain('Release notes')
            })
            expect(talosNotifications.unread).toBe(1)
            if (key === 'Escape') {
                const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true })
                dialog.querySelector('[data-testid="talos-notification-centre"]')!.dispatchEvent(event)
                expect(event.defaultPrevented).toBe(true)
            } else {
                expect(handleTalosOverlayBack()).toBe(true)
            }
            await vi.waitFor(() => {
                expect(dialog.querySelector('[data-testid="talos-notification-centre"]')).toBeNull()
                expect(document.activeElement).toBe(bell.element)
            })
            expect(talosNotifications.unread).toBe(0)
            expect(handleTalosOverlayBack()).toBe(false)
        } finally {
            wrapper.unmount()
            talosResetNotificationCentre()
        }
    })

    it('localizes the stored placeholder in the header and menu without replacing the underlying title', async () => {
        const { global } = await createTalosI18n()
        const locale = global.locale.value
        global.setLocaleMessage('it', TALOS_IT_MESSAGES)
        global.locale.value = 'it'
        const wrapper = mountHeader({ title: 'New chat', canOpenMedia: true, hideAppActions: true })
        try {
            await vi.dynamicImportSettled()
            await flushPromises()
            await wrapper.get('[aria-haspopup="menu"]').trigger('click')
            const header = wrapper.get('[data-testid="talos-mobile-header-title"]')
            const menu = wrapper.get('[data-testid="talos-chat-options-title"]')
            expect([header.text(), menu.text()]).toEqual(['Nuova chat', 'Nuova chat'])
            expect(header.attributes('aria-label')).not.toContain('New chat')
            expect(wrapper.getComponent({ name: 'TalosMobileChatOptionsMenu' }).props('activeTitle')).toBe('New chat')
            await wrapper.setProps({ title: 'New chat notes' })
            expect([header.text(), menu.text()]).toEqual(['New chat notes', 'New chat notes'])
        } finally {
            wrapper.unmount()
            global.locale.value = locale
        }
    })

    it('falls back to New chat when the title is blank', () => {
        const wrapper = mountHeader({ title: '   ' })
        expect(wrapper.get('[data-testid="talos-mobile-header-title"]').text()).toBe('New chat')
        wrapper.unmount()
    })

    it('emits openMenu from the hamburger and newChat from the options menu', async () => {
        const wrapper = mountHeader()
        await vi.dynamicImportSettled()
        await flushPromises()
        await wrapper.get('[aria-label="Open menu"]').trigger('click')
        expect(wrapper.emitted('openMenu')).toHaveLength(1)

        await wrapper.get('[aria-label="Chat options"]').trigger('click')
        const newChat = [...document.body.querySelectorAll('[role="menuitem"]')]
            .find((el) => el.textContent?.trim() === 'New chat') as HTMLElement
        newChat.click()
        expect(wrapper.emitted('newChat')).toHaveLength(1)
        wrapper.unmount()
    })

    /**
     * ⛔⛔ TRE gruppi, non due — e sbagliare il conto si è visto a schermo
     * due volte nello stesso giorno.
     *
     * Mattina: un flag solo per tutti e tre. Sul tablet il riquadro destro
     * non aveva niente — né campanella, né download, né rinomina, elimina,
     * esporta, media, incognito. Nel pannello quelle ultime voci NON ci sono,
     * quindi erano irraggiungibili.
     *
     * Pomeriggio, dopo la cura: due campanelle sullo stesso schermo, con lo
     * stesso pallino «1» — una nel pannello e una nel riquadro. Il pannello
     * la campanella ce l’aveva sempre avuta; la nota che diceva di no era
     * scritta senza guardare.
     *
     * ⇒ Tre domande, tre proprietà. Qui si prova che nessuna si porta dietro
     * le altre, ed è il solo modo in cui il conto resta giusto.
     */
    it('⛔ togliere l\'hamburger non porta via NESSUNA delle azioni', async () => {
        const wrapper = mountHeader({ hideMenu: true })
        await flushPromises()

        expect(wrapper.find('[aria-label="Open menu"]').exists()).toBe(false)
        expect(wrapper.find('[aria-label="Chat options"]').exists()).toBe(true)
        wrapper.unmount()
    })

    it('⛔ e togliere campanella e download non porta via le OPZIONI CHAT', async () => {
        // È il caso del tablet: il pannello ha le prime due e non le terze.
        const wrapper = mountHeader({ hideMenu: true, hideAppActions: true })
        await flushPromises()

        expect(wrapper.find('[aria-label="Chat options"]').exists()).toBe(true)
        wrapper.unmount()
    })

    it('e chi vuole togliere le opzioni chat lo dichiara a parte', async () => {
        const wrapper = mountHeader({ hideChatOptions: true })
        await flushPromises()

        expect(wrapper.find('[aria-label="Chat options"]').exists()).toBe(false)
        // E l’hamburger resta: è la terza domanda, e nessuno l’ha fatta.
        expect(wrapper.find('[aria-label="Open menu"]').exists()).toBe(true)
        wrapper.unmount()
    })
})
