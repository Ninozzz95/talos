import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { requestDeviceUnlock, talosDeviceHasScreenLock } from '@/services/appLock'

// The device's own unlock replaces a PIN that cannot be asked for, for one opening: it must not touch the keystore.
const native = vi.hoisted(() => ({ value: true }))
vi.mock('@capacitor/core', async (original) => {
    const core = await original<typeof import('@capacitor/core')>()
    return { ...core, Capacitor: { ...core.Capacitor, isNativePlatform: () => native.value } }
})
const auth = vi.hoisted(() => ({ checkBiometry: vi.fn(), authenticate: vi.fn() }))
vi.mock('@aparajita/capacitor-biometric-auth', () => ({ BiometricAuth: auth }))
const storage = vi.hoisted(() => ({ get: vi.fn(), set: vi.fn(), remove: vi.fn() }))
vi.mock('@aparajita/capacitor-secure-storage', () => ({ SecureStorage: storage }))

beforeEach(() => {
    vi.clearAllMocks()
    native.value = true
    auth.checkBiometry.mockResolvedValue({ deviceIsSecure: true })
    auth.authenticate.mockResolvedValue(undefined)
})
afterEach(() => {
    expect([storage.get, storage.set, storage.remove].flatMap(call => call.mock.calls)).toEqual([])
    vi.useRealTimers()
})

describe('requestDeviceUnlock', () => {
    it('accepts the code of the device, not only a fingerprint', async () => {
        expect(await requestDeviceUnlock('TALOS is locked')).toBe(true)
        expect(auth.authenticate).toHaveBeenCalledWith({ androidTitle: 'TALOS is locked', allowDeviceCredential: true })
    })

    it('a refusal opens nothing', async () => {
        auth.authenticate.mockRejectedValue(new Error('userCancel'))
        expect(await requestDeviceUnlock('t')).toBe(false)
    })

    it('asks nothing when the device has no lock, does not answer, or is a browser', async () => {
        auth.checkBiometry.mockResolvedValueOnce({ deviceIsSecure: false })
        expect(await requestDeviceUnlock('t')).toBe(false)
        auth.checkBiometry.mockRejectedValueOnce(new Error('bridge'))
        expect(await requestDeviceUnlock('t')).toBe(false)
        native.value = false
        expect(await requestDeviceUnlock('t')).toBe(false)
        expect(auth.authenticate).not.toHaveBeenCalled()
    })
})

it('a device that never answers is «not known», not «no lock»', async () => {
    vi.useFakeTimers()
    auth.checkBiometry.mockReturnValue(new Promise(() => undefined))
    const answer = talosDeviceHasScreenLock()
    await vi.advanceTimersByTimeAsync(10_000)
    expect(await answer).toBeNull()
})
