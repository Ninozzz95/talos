// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { Capacitor } from '@capacitor/core'
import PrivilegeScreen from '@/screens/PrivilegeScreen.vue'
import { handleTalosOverlayBack } from '@/composables/useTalosOverlayBack'

const phone = vi.hoisted(() => ({
    readWake: vi.fn(async () => ({ available: true, on: false, permesso: 'prompt' })),
    enableWake: vi.fn(async () => ({ available: true, on: false, permesso: 'denied' })),
    disableWake: vi.fn(async () => ({ available: true, on: false, permesso: 'granted' })),
    saveRules: vi.fn(async () => {}),
    bridgeStatus: vi.fn(async () => ({ packaged: false, connected: false })),
    keep: vi.fn(async ({ attivo = false }) => ({ attivo })),
}))
vi.mock('@/lib/device/parola', () => ({
    talosLeggiLaParola: phone.readWake,
    talosAccendiLaParola: phone.enableWake,
    talosSpegniLaParola: phone.disableWake,
}))
vi.mock('@/stores/settings', () => ({
    useSettingsStore: () => ({ state: { tools_chosen: [], tools: {} }, setToolPermissions: phone.saveRules }),
}))
vi.mock('@capacitor/app', () => ({ App: { addListener: async () => ({ remove: vi.fn() }) } }))

let screen: VueWrapper
beforeEach(() => {
    vi.clearAllMocks()
    vi.spyOn(Capacitor, 'registerPlugin').mockReturnValue({
        snapshot: async () => null,
        bridgeStatus: phone.bridgeStatus,
        ponteSempreAcceso: phone.keep,
    })
    document.body.innerHTML = '<div id="app"></div>'
})
afterEach(() => {
    screen.unmount()
    document.body.replaceChildren()
    vi.restoreAllMocks()
})

async function renderPhone() {
    screen = mount(PrivilegeScreen, { attachTo: '#app' })
    await flushPromises()
}

describe('B19-DEVICE · device control and voice consent', () => {
    it('links one panel to the trigger and retains the actual count while expanded', async () => {
        await renderPhone()
        const toggle = screen.get('[data-testid="talos-chiamate-testa"]')
        const summary = screen.get('[data-testid="talos-chiamate-sommario"]')
        expect(toggle.attributes('aria-expanded')).toBe('true')
        expect(summary.text()).toContain('0 of 5')
        const selector = '#' + toggle.attributes('aria-controls')
        expect(screen.findAll(selector)).toHaveLength(1)
        expect(screen.get(selector).findAll('[data-pronto]')).toHaveLength(5)
        await toggle.trigger('click')
        expect(screen.get(selector).attributes('hidden')).toBeDefined()
        expect(summary.text()).toContain('0 of 5')
    })

    it('distinguishes the reconnect preference from an unavailable bridge', async () => {
        phone.readWake.mockResolvedValueOnce({ available: false, on: false, permesso: 'prompt' })
        await renderPhone()
        expect(screen.get('[data-testid="talos-chiamate-sommario"]').text()).toContain('0 of 4')
        expect(screen.find('[data-testid="talos-parola"]').exists()).toBe(false)
        const control = screen.get('[data-testid="talos-ponte-sempre-acceso-levetta"]')
        await control.trigger('click')
        expect(phone.keep).toHaveBeenLastCalledWith({ attivo: true })
        expect(control.attributes('aria-checked')).toBe('true')
        expect(screen.find('[data-testid="talos-ponte"]').exists()).toBe(false)
        expect(screen.get('#' + control.attributes('aria-describedby')).text()).toMatch(/separately.*network.*key/i)
    })

    it('gives voice and tool rules distinct destinations, traps focus and returns it on Back', async () => {
        await renderPhone()
        const trigger = screen.get<HTMLButtonElement>('[data-testid="talos-parola-interruttore"]')
        trigger.element.focus()
        await trigger.trigger('click')
        await flushPromises()
        const dialog = document.querySelector<HTMLElement>('[data-testid="talos-consenso-autonomia"]')!
        expect(dialog.textContent).toMatch(/Settings › Agent Tools.*wake word.*Device control/is)
        expect(dialog.querySelector('[role="region"][tabindex="0"]')).not.toBeNull()
        expect(document.getElementById('app')?.hasAttribute('inert')).toBe(true)
        expect(dialog.contains(document.activeElement)).toBe(true)
        const [cancel, accept] = dialog.querySelectorAll('button')
        expect(cancel?.textContent?.trim()).toBe('Not now')
        accept!.focus()
        accept!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true }))
        expect(document.activeElement).toBe(dialog.querySelector('[role="region"]'))
        expect(handleTalosOverlayBack()).toBe(true)
        await flushPromises()
        expect(document.querySelector('[role="dialog"]')).toBeNull()
        expect(document.getElementById('app')?.hasAttribute('inert')).toBe(false)
        expect(document.activeElement).toBe(trigger.element)
        expect(phone.saveRules).not.toHaveBeenCalled()
        expect(phone.enableWake).not.toHaveBeenCalled()
    })

    it('keeps the previous state when the wake word is unavailable after consent', async () => {
        await renderPhone()
        await screen.get('[data-testid="talos-parola-interruttore"]').trigger('click')
        // a yes counts only once the sheet has been open for a moment (double tap)
        const now = performance.now()
        const clock = vi.spyOn(performance, 'now').mockReturnValue(now + 1000)
        document.querySelector<HTMLButtonElement>('[data-testid="talos-consenso-accetta"]')!.click()
        clock.mockRestore()
        await flushPromises()
        expect(phone.saveRules).toHaveBeenCalledExactlyOnceWith({ read: 'allow', write: 'allow', outbound: 'allow' })
        expect(phone.enableWake).toHaveBeenCalledOnce()
        expect(screen.get('[data-testid="talos-parola"]').attributes('data-pronto')).toBe('no')
        expect(screen.get('[data-testid="talos-chiamate-sommario"]').text()).toContain('0 of 5')
    })

    it('turns the wake word off without writing permission rules', async () => {
        phone.readWake.mockResolvedValueOnce({ available: true, on: true, permesso: 'granted' })
        await renderPhone()
        await screen.get('[data-testid="talos-chiamate-testa"]').trigger('click')
        await screen.get('[data-testid="talos-parola-interruttore"]').trigger('click')
        await flushPromises()
        expect(phone.disableWake).toHaveBeenCalledOnce()
        expect(phone.saveRules).not.toHaveBeenCalled()
        expect(document.querySelector('[role="dialog"]')).toBeNull()
        expect(screen.get('[data-testid="talos-chiamate-sommario"]').text()).toContain('0 of 5')
    })
})
