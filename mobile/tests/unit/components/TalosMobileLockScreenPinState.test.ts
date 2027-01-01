// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import TalosMobileLockScreen from '@/components/security/TalosMobileLockScreen.vue'
import type { TalosAppLockPinState } from '@/services/appLock'

// The PIN cannot be read, or it is gone: a sentence and «Retry», never a mute key and never an opening in silence.
const appLock = vi.hoisted(() => ({
    verifyAppLockPin: vi.fn(async () => false),
    requestBiometricUnlock: vi.fn(async () => true),
    appLockThrottleRemainingMs: vi.fn(async () => 0),
    talosAppLockPinState: vi.fn(async (): Promise<TalosAppLockPinState> => 'presente'),
    talosDeviceHasScreenLock: vi.fn(async (): Promise<boolean | null> => true),
    requestDeviceUnlock: vi.fn(async (_title: string) => true),
}))
vi.mock('@/services/appLock', () => appLock)
const protectedKey = vi.hoisted(() => vi.fn(async () => false))
vi.mock('@/services/databaseKey', async (original) => ({
    ...await original<typeof import('@/services/databaseKey')>(),
    talosDatabaseKeyIsProtected: protectedKey,
}))
const openDatabase = vi.hoisted(() => vi.fn(async (_pin: string) => true))
vi.mock('@/services/databaseProtection', () => ({ unlockTalosDatabase: openDatabase }))
vi.mock('@/services/haptics', () => ({ talosLightImpact: vi.fn() }))

beforeEach(() => {
    appLock.verifyAppLockPin.mockReset().mockResolvedValue(false)
    appLock.requestBiometricUnlock.mockReset().mockResolvedValue(true)
    appLock.talosAppLockPinState.mockReset().mockResolvedValue('presente')
    appLock.talosDeviceHasScreenLock.mockReset().mockResolvedValue(true)
    appLock.requestDeviceUnlock.mockReset().mockResolvedValue(true)
    protectedKey.mockReset().mockResolvedValue(false)
    document.body.innerHTML = ''
})
enableAutoUnmount(afterEach)

const find = <T extends HTMLElement>(id: string) => document.body.querySelector<T>(`[data-testid="talos-lock-${id}"]`)
const sentence = () => document.body.querySelector('#talos-lock-feedback')?.textContent ?? ''
function show(props: { pinState?: TalosAppLockPinState; biometricEnabled?: boolean; booting?: boolean } = {}) {
    return mount(TalosMobileLockScreen, { props: { biometricEnabled: false, ...props }, attachTo: document.body })
}
async function press(id: string) {
    find(id)!.click()
    await flushPromises()
}

describe('the PIN cannot be read, or it is gone', () => {
    it.each([['illeggibile', /cannot read the saved PIN/], ['perso', /no longer on this device/]] as const)(
        '%s: a sentence and «Retry», no field, no fingerprint, no opening', async (pinState, text) => {
            const wrapper = show({ pinState, biometricEnabled: true })
            await flushPromises()
            expect(sentence()).toMatch(text)
            expect([find('pin'), find('submit'), find('biometric')]).toEqual([null, null, null])
            expect(document.activeElement).toBe(find('retry'))
            expect(appLock.requestBiometricUnlock).not.toHaveBeenCalled()
            expect(wrapper.emitted('unlocked')).toBeUndefined()
        })

    it('«Retry» reads again: still closed, then the PIN form', async () => {
        const wrapper = show({ pinState: 'illeggibile' })
        appLock.talosAppLockPinState.mockResolvedValueOnce('perso')
        await press('retry')
        expect(sentence()).toMatch(/no longer on this device/)
        await press('retry')
        expect(find('retry')).toBeNull()
        expect(document.activeElement).toBe(find('pin'))
        expect(wrapper.emitted('unlocked')).toBeUndefined()
    })

    it('«Retry» opens only when there is really no PIN', async () => {
        const wrapper = show({ pinState: 'illeggibile' })
        appLock.talosAppLockPinState.mockResolvedValueOnce('nessuno')
        await press('retry')
        expect(wrapper.emitted('unlocked')).toHaveLength(1)
    })

    it.each(['illeggibile', 'perso'] as const)('the fingerprint is not asked for when the PIN is «%s»', async (state) => {
        appLock.talosAppLockPinState.mockResolvedValue(state)
        const wrapper = show({ biometricEnabled: true })
        await flushPromises()
        expect(appLock.requestBiometricUnlock).not.toHaveBeenCalled()
        expect(find('retry')).not.toBeNull()
        expect(wrapper.emitted('unlocked')).toBeUndefined()
    })

    it('the fingerprint does not take a failed key read for an unprotected key', async () => {
        protectedKey.mockRejectedValue(new Error('osError'))
        const wrapper = show({ biometricEnabled: true })
        await flushPromises()
        expect(appLock.requestBiometricUnlock).not.toHaveBeenCalled()
        expect(find('retry')).not.toBeNull()
        expect(wrapper.emitted('unlocked')).toBeUndefined()
    })

    it('a keystore error on the PIN shows the sentence, never the raw error, and keeps the PIN typed', async () => {
        appLock.verifyAppLockPin.mockRejectedValueOnce(new Error('osError: AEADBadTagException'))
        const wrapper = show()
        const field = find<HTMLInputElement>('pin')!
        field.value = '481902'
        field.dispatchEvent(new Event('input'))
        await flushPromises()
        await press('submit')
        expect(sentence()).toMatch(/cannot read the saved PIN/)
        expect(document.body.textContent).not.toMatch(/osError|AEAD|481902/)
        await press('retry')
        expect(find<HTMLInputElement>('pin')!.value).toBe('481902')
        expect(wrapper.emitted('unlocked')).toBeUndefined()
    })

    it('a sentence that comes while the logo is up waits for it, then takes the focus', async () => {
        const wrapper = show({ booting: true })
        await wrapper.setProps({ pinState: 'illeggibile' })
        await flushPromises()
        expect(find<HTMLButtonElement>('retry')!.disabled).toBe(true)
        await wrapper.setProps({ booting: false })
        await flushPromises()
        expect(document.activeElement).toBe(find('retry'))
    })
})

describe('the device unlock, when the PIN cannot be asked for', () => {
    const note = () => find('device-note')?.textContent ?? ''
    async function afterFailedRetry(state: 'illeggibile' | 'perso' = 'illeggibile') {
        appLock.talosAppLockPinState.mockResolvedValue(state)
        const wrapper = show({ pinState: state, biometricEnabled: true })
        await flushPromises()
        expect(find('device')).toBeNull()
        await press('retry')
        return wrapper
    }

    it.each(['illeggibile', 'perso'] as const)('%s: offered only after a «Retry» that did not help, and it opens', async (state) => {
        const wrapper = await afterFailedRetry(state)
        expect(find('device')).not.toBeNull()
        expect(appLock.requestDeviceUnlock).not.toHaveBeenCalled()
        expect(wrapper.emitted('unlocked')).toBeUndefined()
        await press('device')
        expect(appLock.requestDeviceUnlock).toHaveBeenCalledTimes(1)
        expect(wrapper.emitted('unlocked')).toHaveLength(1)
    })

    it('the right PIN over a key that does not open: a second time offers the device unlock too, never an endless turn', async () => {
        appLock.verifyAppLockPin.mockResolvedValue(true)
        openDatabase.mockResolvedValue(false)
        const wrapper = show()
        const type = async () => {
            const field = find<HTMLInputElement>('pin')!
            field.value = '481902'
            field.dispatchEvent(new Event('input'))
            await flushPromises()
            await press('submit')
        }
        await type()
        expect(find('device')).toBeNull()
        await type()
        expect(sentence()).toMatch(/PIN accepted/)
        expect(find('pin')).not.toBeNull()
        await press('device')
        expect(appLock.requestDeviceUnlock).toHaveBeenCalledTimes(1)
        expect(wrapper.emitted('unlocked')).toHaveLength(1)
        openDatabase.mockResolvedValue(true)
    })

    it('never with a PIN that reads: not after wrong PINs, not during the wait', async () => {
        show()
        for (const wait of [0, 30_000]) {
            appLock.appLockThrottleRemainingMs.mockResolvedValue(wait)
            const field = find<HTMLInputElement>('pin')!
            field.value = '111222'
            field.dispatchEvent(new Event('input'))
            await flushPromises()
            await press('submit')
            expect(find('device')).toBeNull()
        }
        appLock.appLockThrottleRemainingMs.mockResolvedValue(0)
        expect(appLock.verifyAppLockPin).toHaveBeenCalled()
        expect(appLock.talosDeviceHasScreenLock).not.toHaveBeenCalled()
    })

    it.each([[false, /has no screen lock/], [null, /^$/]] as const)(
        'a device whose own lock is «%s» leaves only «Retry»', async (lock, text) => {
            appLock.talosDeviceHasScreenLock.mockResolvedValue(lock)
            await afterFailedRetry()
            expect(find('device')).toBeNull()
            expect(find('retry')).not.toBeNull()
            expect(note().trim()).toMatch(text)
        })

    it('a PIN that reads again at the touch is asked for, not replaced', async () => {
        const wrapper = await afterFailedRetry()
        // Back to the normal way in: the fingerprint is offered as ever, and here it is refused.
        appLock.requestBiometricUnlock.mockResolvedValue(false)
        appLock.talosAppLockPinState.mockResolvedValue('presente')
        await press('device')
        expect(appLock.requestDeviceUnlock).not.toHaveBeenCalled()
        expect(find('pin')).not.toBeNull()
        expect(find('device')).toBeNull()
        expect(wrapper.emitted('unlocked')).toBeUndefined()
    })

    it('refused: it stays closed and says so', async () => {
        appLock.requestDeviceUnlock.mockResolvedValue(false)
        const wrapper = await afterFailedRetry()
        await press('device')
        expect(note()).toMatch(/did not succeed/)
        expect(find('retry')).not.toBeNull()
        expect(wrapper.emitted('unlocked')).toBeUndefined()
    })

    it('at the next lock it starts over', async () => {
        const wrapper = await afterFailedRetry()
        await press('device')
        wrapper.unmount()
        show({ pinState: 'illeggibile' })
        await flushPromises()
        expect(find('retry')).not.toBeNull()
        expect(find('device')).toBeNull()
    })
})
