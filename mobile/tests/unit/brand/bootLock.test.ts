// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import TalosMobileLockScreen from '@/components/security/TalosMobileLockScreen.vue'

const auth = vi.hoisted(() => ({
    throttle: vi.fn(async () => 0),
    prompt: vi.fn(async () => false),
    protectedKey: vi.fn(async () => false),
    scan: vi.fn(async () => {}),
}))
vi.mock('@/services/appLock', () => ({
    appLockThrottleRemainingMs: auth.throttle,
    requestBiometricUnlock: auth.prompt,
    talosAppLockPinState: async () => 'presente',
}))
vi.mock('@/services/databaseKey', () => ({
    talosDatabaseKeyIsProtected: auth.protectedKey,
    talosBiometricUnlockIsArmed: async () => true,
    unlockTalosDatabaseKeyWithBiometrics: auth.scan,
}))
vi.mock('@/services/databaseProtection', () => ({ unlockTalosDatabase: vi.fn() }))
vi.mock('@/services/haptics', () => ({ talosLightImpact: vi.fn() }))

let app: HTMLElement
beforeEach(() => {
    vi.clearAllMocks()
    auth.protectedKey.mockResolvedValue(false)
    app = document.createElement('div')
    app.id = 'app'
    document.body.append(app)
})
afterEach(() => app.remove())
enableAutoUnmount(afterEach)

function lock(biometricEnabled: boolean, booting?: boolean) {
    return mount(TalosMobileLockScreen, { attachTo: app, props: { biometricEnabled, booting } })
}

describe('App lock during startup', () => {
    it('locks the workspace immediately and focuses the PIN only after the logo', async () => {
        const wrapper = lock(false, true)
        await flushPromises()
        expect(app.hasAttribute('inert')).toBe(true)
        expect(auth.throttle).toHaveBeenCalledOnce()
        expect(document.querySelector('[data-testid="talos-lock-pin"]')?.hasAttribute('disabled')).toBe(true)
        expect(auth.protectedKey).toHaveBeenCalledOnce()
        expect(document.activeElement).toBe(document.querySelector('[data-testid="talos-lock-screen"]'))
        await wrapper.setProps({ booting: false })
        expect(document.activeElement).toBe(document.querySelector('[data-testid="talos-lock-pin"]'))
        expect(app.hasAttribute('inert')).toBe(true)
        expect(wrapper.emitted('unlocked')).toBeUndefined()
    })

    it('defers the OS prompt once without unlocking on refusal', async () => {
        const wrapper = lock(true, true)
        await flushPromises()
        expect(auth.prompt).not.toHaveBeenCalled()
        expect(app.hasAttribute('inert')).toBe(true)
        await wrapper.setProps({ booting: false })
        await flushPromises()
        expect(auth.prompt).toHaveBeenCalledOnce()
        await wrapper.setProps({ booting: true })
        await wrapper.setProps({ booting: false })
        await flushPromises()
        expect(auth.prompt).toHaveBeenCalledOnce()
        expect(wrapper.emitted('unlocked')).toBeUndefined()
        expect(app.hasAttribute('inert')).toBe(true)
    })

    it('never starts a protected-key scan if unmounted during the logo', async () => {
        auth.protectedKey.mockResolvedValue(true)
        const wrapper = lock(true, true)
        await flushPromises()
        wrapper.unmount()
        await flushPromises()
        expect(auth.scan).not.toHaveBeenCalled()
        expect(auth.prompt).not.toHaveBeenCalled()
        expect(app.hasAttribute('inert')).toBe(false)
    })

    it('focuses the PIN immediately when mounted after startup', () => {
        lock(false)
        expect(document.activeElement).toBe(document.querySelector('[data-testid="talos-lock-pin"]'))
    })

    it('requests biometrics immediately when mounted after startup', async () => {
        const wrapper = lock(true, false)
        await flushPromises()
        expect(auth.prompt).toHaveBeenCalledOnce()
        expect(wrapper.emitted('unlocked')).toBeUndefined()
    })
})
