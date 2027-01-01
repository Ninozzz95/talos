// @vitest-environment jsdom

import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import TalosMobileLockScreen from '@/components/security/TalosMobileLockScreen.vue'
import type { TalosAppLockPinState } from '@/services/appLock'

// F2-T6 — lock screen: unlock ONLY through a real verification (PIN or OS
// biometric success); wrong attempts stay honest; no skip path exists.
// R1-3 — the surface is Teleported to body with the shared modality (inert
// workspace, Tab trap), so queries go through document.body.
const appLock = vi.hoisted(() => ({
    verifyAppLockPin: vi.fn(async () => false),
    requestBiometricUnlock: vi.fn(async () => false),
    appLockThrottleRemainingMs: vi.fn(async () => 0),
    talosAppLockPinState: vi.fn(async () => 'presente' as TalosAppLockPinState),
}))
vi.mock('@/services/appLock', () => appLock)
const database = vi.hoisted(() => ({ unlock: vi.fn(async () => true) }))
vi.mock('@/services/databaseProtection', async importOriginal => ({
    ...await importOriginal<typeof import('@/services/databaseProtection')>(),
    unlockTalosDatabase: database.unlock,
}))

const native = vi.hoisted(() => ({ on: false, show: vi.fn(async () => {}) }))
vi.mock('@capacitor/keyboard', () => ({ Keyboard: { show: native.show } }))
vi.mock('@capacitor/core', async importOriginal => {
    const core = await importOriginal<typeof import('@capacitor/core')>()
    return { ...core, Capacitor: { ...core.Capacitor, isNativePlatform: () => native.on } }
})

beforeEach(() => {
    native.on = false
    native.show.mockClear()
    appLock.verifyAppLockPin.mockReset().mockResolvedValue(false)
    appLock.requestBiometricUnlock.mockReset().mockResolvedValue(false)
    appLock.appLockThrottleRemainingMs.mockReset().mockResolvedValue(0)
    appLock.talosAppLockPinState.mockReset().mockResolvedValue('presente')
    document.body.innerHTML = ''
})

function mountLock(biometricEnabled: boolean) {
    return mount(TalosMobileLockScreen, { props: { biometricEnabled }, attachTo: document.body })
}

function bodyGet<T extends HTMLElement>(selector: string): T {
    const element = document.body.querySelector<T>(selector)
    if (!element) throw new Error(`missing ${selector}`)
    return element
}

describe('TalosMobileLockScreen (F2-T6)', () => {
    it('rejects a wrong PIN with an honest error and stays locked', async () => {
        const wrapper = mountLock(false)
        expect(bodyGet('#talos-lock-purpose').textContent).toContain('Enter your PIN to continue.')
        const pin = bodyGet<HTMLInputElement>('[data-testid="talos-lock-pin"]')
        pin.value = '0000'
        pin.dispatchEvent(new Event('input'))
        await flushPromises()
        bodyGet('[data-testid="talos-lock-submit"]').click()
        await flushPromises()
        expect(document.body.textContent).toMatch(/wrong pin/i)
        expect(wrapper.emitted('unlocked')).toBeUndefined()
        wrapper.unmount()
    })

    it('unlocks on a verified PIN', async () => {
        appLock.verifyAppLockPin.mockResolvedValue(true)
        const wrapper = mountLock(false)
        const pin = bodyGet<HTMLInputElement>('[data-testid="talos-lock-pin"]')
        pin.value = '123456'
        pin.dispatchEvent(new Event('input'))
        await flushPromises()
        bodyGet('[data-testid="talos-lock-submit"]').click()
        await flushPromises()
        expect(appLock.verifyAppLockPin).toHaveBeenCalledWith('123456')
        expect(wrapper.emitted('unlocked')).toHaveLength(1)
        wrapper.unmount()
    })

    it('attempts biometric unlock on mount when enabled and unlocks on success', async () => {
        appLock.requestBiometricUnlock.mockResolvedValue(true)
        const wrapper = mountLock(true)
        await flushPromises()
        expect(appLock.requestBiometricUnlock).toHaveBeenCalled()
        expect(wrapper.emitted('unlocked')).toHaveLength(1)
        wrapper.unmount()
    })

    it('Debt S3: shows the lockout and refuses to submit while throttled', async () => {
        appLock.appLockThrottleRemainingMs.mockResolvedValue(45_000)
        const wrapper = mountLock(false)
        await flushPromises()
        expect(document.body.textContent).toMatch(/too many attempts/i)
        const submit = bodyGet<HTMLButtonElement>('[data-testid="talos-lock-submit"]')
        expect(submit.disabled).toBe(true)
        const pin = bodyGet<HTMLInputElement>('[data-testid="talos-lock-pin"]')
        pin.value = '481902'
        pin.dispatchEvent(new Event('input'))
        await flushPromises()
        submit.click()
        await flushPromises()
        // The gate is the service's, but the UI must not even ask while blocked.
        expect(appLock.verifyAppLockPin).not.toHaveBeenCalled()
        wrapper.unmount()
    })

    it('Debt S3: a failed attempt that trips the throttle surfaces the wait', async () => {
        const wrapper = mountLock(false)
        await flushPromises()
        appLock.appLockThrottleRemainingMs.mockResolvedValue(15_000)
        const pin = bodyGet<HTMLInputElement>('[data-testid="talos-lock-pin"]')
        pin.value = '000000'
        pin.dispatchEvent(new Event('input'))
        await flushPromises()
        bodyGet('[data-testid="talos-lock-submit"]').click()
        await flushPromises()
        expect(document.body.textContent).toMatch(/too many attempts/i)
        wrapper.unmount()
    })

    // Pad tour of 31/12: the cursor was in the field, the keyboard stayed closed, and Unlock on a wrong PIN closed it again.
    it('KEYBOARD-01 opens the keyboard with the field and keeps it after a wrong PIN', async () => {
        native.on = true
        const wrapper = mountLock(false)
        await flushPromises()
        const pin = bodyGet<HTMLInputElement>('[data-testid="talos-lock-pin"]')
        expect(document.activeElement).toBe(pin)
        expect(native.show).toHaveBeenCalledTimes(1)
        pin.value = '0000'
        pin.dispatchEvent(new Event('input'))
        await flushPromises()
        const submit = bodyGet<HTMLButtonElement>('[data-testid="talos-lock-submit"]')
        const press = new MouseEvent('mousedown', { bubbles: true, cancelable: true })
        submit.dispatchEvent(press)
        expect(press.defaultPrevented, 'the button never takes the focus away from the field').toBe(true)
        pin.blur()
        submit.click()
        await flushPromises()
        expect(document.body.textContent).toMatch(/wrong pin/i)
        expect(document.activeElement).toBe(pin)
        expect(native.show).toHaveBeenCalledTimes(2)
        wrapper.unmount()
    })

    it('KEYBOARD-02 asks for no keyboard while the logo is up, with a fingerprint prompt, or in a browser', async () => {
        native.on = true
        const booting = mount(TalosMobileLockScreen, { props: { biometricEnabled: false, booting: true }, attachTo: document.body })
        await flushPromises()
        expect(native.show).not.toHaveBeenCalled()
        await booting.setProps({ booting: false })
        expect(native.show).toHaveBeenCalledTimes(1)
        booting.unmount()
        native.show.mockClear()
        appLock.requestBiometricUnlock.mockResolvedValue(true)
        const biometric = mountLock(true)
        await flushPromises()
        expect(native.show).not.toHaveBeenCalled()
        biometric.unmount()
        native.on = false
        const browser = mountLock(false)
        await flushPromises()
        expect(native.show).not.toHaveBeenCalled()
        browser.unmount()
    })

    it('never renders a skip control', () => {
        const wrapper = mountLock(false)
        expect(document.body.textContent).not.toMatch(/skip/i)
        wrapper.unmount()
    })

    it('R1-3: the lock is an aria-modal surface (inert workspace contract)', () => {
        const wrapper = mountLock(false)
        const surface = bodyGet('[data-testid="talos-lock-screen"]')
        expect(surface.getAttribute('aria-modal')).toBe('true')
        expect(surface.getAttribute('role')).toBe('dialog')
        wrapper.unmount()
    })
})

it('B20 · a right PIN over a database that does not open stays locked and offers no way to erase data', async () => {
    appLock.verifyAppLockPin.mockResolvedValue(true)
    database.unlock.mockResolvedValueOnce(false)
    const wrapper = mountLock(false)
    try {
        const pin = bodyGet<HTMLInputElement>('[data-testid="talos-lock-pin"]')
        pin.value = '123456'
        pin.dispatchEvent(new Event('input'))
        await flushPromises()
        bodyGet('[data-testid="talos-lock-submit"]').click()
        await flushPromises()
        expect(database.unlock).toHaveBeenCalledWith('123456')
        expect(bodyGet('#talos-lock-feedback').textContent).toContain('PIN accepted but the data could not be opened')
        expect(wrapper.emitted('unlocked')).toBeUndefined()
        const buttons = [...document.body.querySelectorAll('button')].map(button => button.dataset.testid)
        expect(buttons).toEqual(['talos-lock-submit'])
    } finally { wrapper.unmount() }
})

it('B20 · while the app is still starting neither the PIN nor biometrics can be used', async () => {
    const wrapper = mount(TalosMobileLockScreen, { props: { biometricEnabled: true, booting: true }, attachTo: document.body })
    try {
        await flushPromises()
        expect(bodyGet<HTMLInputElement>('[data-testid="talos-lock-pin"]').disabled).toBe(true)
        expect(bodyGet<HTMLButtonElement>('[data-testid="talos-lock-biometric"]').disabled).toBe(true)
        expect(wrapper.emitted('unlocked')).toBeUndefined()
    } finally { wrapper.unmount() }
})

it('B20 · keeps a named verification action and links a rejected attempt to its field', async () => {
    let finish!: (value: boolean) => void
    appLock.verifyAppLockPin.mockImplementationOnce(() => new Promise<boolean>(resolve => { finish = resolve }))
    const wrapper = mountLock(false)
    try {
        const pin = bodyGet<HTMLInputElement>('[data-testid="talos-lock-pin"]')
        pin.value = '0000'
        pin.dispatchEvent(new Event('input'))
        await flushPromises()
        const submit = bodyGet<HTMLButtonElement>('[data-testid="talos-lock-submit"]')
        submit.click()
        await flushPromises()
        expect(submit.getAttribute('aria-busy')).toBe('true')
        expect(submit.textContent).toMatch(/verifying/i)
        finish(false)
        await flushPromises()
        expect(pin.getAttribute('aria-invalid')).toBe('true')
        expect(pin.getAttribute('aria-describedby')).toContain('talos-lock-feedback')
        expect(bodyGet('#talos-lock-feedback').textContent).toMatch(/wrong pin/i)
        expect(wrapper.emitted('unlocked')).toBeUndefined()
    } finally { wrapper.unmount() }
})
