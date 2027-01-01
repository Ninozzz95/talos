import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ref, type Ref } from 'vue'
import { useTalosPinGate } from '@/composables/useTalosPinGate'
import { paginaSqlcipher } from '../../helpers/paginaSqlcipher'
import { registerTalosResumeRelock } from '@/services/resumeRelock'

// The cold start and the return from the background, with the real services over a fake keystore.
const native = vi.hoisted(() => ({
    get: (async () => null) as (key: string) => Promise<unknown>,
    state: null as null | ((state: { isActive: boolean }) => void),
}))
vi.mock('@capacitor/core', async (original) => {
    const real = await original<typeof import('@capacitor/core')>()
    return { ...real, Capacitor: { ...real.Capacitor, isNativePlatform: () => true } }
})
vi.mock('@aparajita/capacitor-secure-storage', () => ({
    SecureStorage: { get: (key: string) => native.get(key), set: async () => undefined, remove: async () => true },
}))
vi.mock('@capacitor/app', () => ({
    App: {
        addListener: async (_event: string, on: (state: { isActive: boolean }) => void) => {
            native.state = on
            return { remove: async () => undefined }
        },
    },
}))
const security = vi.hoisted(() => ({ app_lock_enabled: true, app_lock_biometric: false }))
const choices = vi.hoisted(() => ({ loaded: null as unknown as Ref<boolean> }))
vi.mock('@/stores/settings', () => ({
    useSettingsStore: () => ({
        state: { security },
        impostazioniLette: () => choices.loaded.value,
        hydrate: async () => { if (!choices.loaded.value) throw new Error('TALOS_SETTINGS_HYDRATE') },
        setSecurity: async (patch: Partial<typeof security>) => { Object.assign(security, patch) },
    }),
}))
const disk = vi.hoisted(() => ({ page: '' }))
vi.mock('@capacitor/filesystem', () => ({
    Directory: { Data: 'DATA' },
    Filesystem: { readFile: async () => ({ data: disk.page }) },
}))
const RECORD = JSON.stringify({ salt: btoa('s'.repeat(16)), hash: btoa('h'.repeat(32)), iterations: 210_000 })

const fails = async () => { throw new Error('osError') }
const silent = () => new Promise<unknown>(() => undefined)
const inTheClear = async (key: string) => key === 'talos.db.key.v1' ? 'a'.repeat(64) : null
const settle = () => vi.advanceTimersByTimeAsync(50)

beforeEach(async () => {
    // Loaded before the fake clock: a first import does not answer to it.
    await Promise.all([import('@/services/appLock'), import('@/services/databaseKey'), import('@/services/databaseKeyProbe')])
    vi.useFakeTimers()
    vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    security.app_lock_enabled = true
    choices.loaded = ref(true)
    disk.page ||= paginaSqlcipher('a'.repeat(64))
    native.get = async () => null
})
afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks() })

function gate() { return useTalosPinGate(() => !choices.loaded.value || security.app_lock_enabled) }

/** Six minutes away, then back. */
async function comeBack(pin: ReturnType<typeof gate>) {
    let now = 0
    const relocked = vi.fn(() => { void pin.close(true) })
    registerTalosResumeRelock({ isEnabled: pin.needed, onRelock: relocked, now: () => now })
    await settle()
    native.state!({ isActive: false })
    now += 6 * 60_000
    native.state!({ isActive: true })
    await settle()
    return relocked
}

describe('cold start', () => {
    it('an error with the flag on keeps the app closed and says so', async () => {
        native.get = fails
        const pin = gate()
        await pin.close()
        expect([pin.locked.value, pin.pinState.value]).toEqual([true, 'illeggibile'])
    })

    it.each([['an error', fails], ['no answer', silent]] as const)('who has no PIN is never locked out: %s with the flag off', async (_name, get) => {
        security.app_lock_enabled = false
        native.get = get
        const pin = gate()
        void pin.close()
        await vi.advanceTimersByTimeAsync(11_000)
        expect([pin.locked.value, pin.reading.value]).toEqual([false, false])
    })

    it('nothing of the app shows before the first answer, whatever the flag says', async () => {
        security.app_lock_enabled = false
        native.get = async () => { await new Promise((resolve) => setTimeout(resolve, 500)); return null }
        const pin = gate()
        expect(pin.reading.value).toBe(true)
        void pin.close()
        await vi.advanceTimersByTimeAsync(400)
        expect(pin.reading.value).toBe(true)
        await vi.advanceTimersByTimeAsync(200)
        expect([pin.locked.value, pin.reading.value]).toEqual([false, false])
    })

    it('choices not loaded count as lock on; loaded later with the lock off, it opens by itself', async () => {
        security.app_lock_enabled = false
        choices.loaded.value = false
        native.get = fails
        const pin = gate()
        await pin.close()
        expect([pin.locked.value, pin.pinState.value]).toEqual([true, 'illeggibile'])
        choices.loaded.value = true
        await settle()
        expect(pin.locked.value).toBe(false)
    })

    it('loaded later with a PIN that is there, it stays closed', async () => {
        security.app_lock_enabled = false
        choices.loaded.value = false
        native.get = async (key) => key === 'talos.applock.v1' ? RECORD : null
        const pin = gate()
        await pin.close()
        choices.loaded.value = true
        await settle()
        expect([pin.locked.value, pin.pinState.value]).toEqual([true, 'presente'])
    })

    it('a keystore that never answers: closed at once, and the start goes on after the limit', async () => {
        native.get = silent
        const pin = gate()
        const started = vi.fn()
        void pin.close().then(started)
        expect(pin.locked.value).toBe(true)
        await vi.advanceTimersByTimeAsync(11_000)
        expect(started).toHaveBeenCalled()
        expect([pin.locked.value, pin.pinState.value]).toEqual([true, 'illeggibile'])
    })

    it('null with the flag on is a lost PIN, not «no PIN»', async () => {
        const pin = gate()
        await pin.close()
        expect([pin.locked.value, pin.pinState.value]).toEqual([true, 'perso'])
    })

    it('a deactivation that stopped halfway opens', async () => {
        native.get = inTheClear
        const pin = gate()
        await pin.close()
        expect([pin.locked.value, security.app_lock_enabled]).toEqual([false, false])
    })

    it('no PIN and flag off: open', async () => {
        security.app_lock_enabled = false
        native.get = inTheClear
        const pin = gate()
        await pin.close()
        expect(pin.locked.value).toBe(false)
    })

    it('a slow answer does not close again what the right PIN has opened', async () => {
        const pin = gate()
        native.get = async () => { await new Promise((resolve) => setTimeout(resolve, 500)); return null }
        const done = pin.close()
        await settle()
        pin.locked.value = false
        await vi.advanceTimersByTimeAsync(5_000)
        await done
        expect(pin.locked.value).toBe(false)
    })
})

describe('return from the background', () => {
    it.each([
        ['an error', fails, 'illeggibile'],
        ['null with the flag on', async () => null, 'perso'],
    ] as const)('%s closes the app', async (_name, get, state) => {
        native.get = get
        const pin = gate()
        await comeBack(pin)
        expect([pin.locked.value, pin.pinState.value]).toEqual([true, state])
    })

    it('a keystore that never answers: closed at once, then the sentence', async () => {
        native.get = silent
        const pin = gate()
        await comeBack(pin)
        expect(pin.locked.value).toBe(true)
        await vi.advanceTimersByTimeAsync(11_000)
        expect([pin.locked.value, pin.pinState.value]).toEqual([true, 'illeggibile'])
    })

    it('a deactivation that stopped halfway opens again', async () => {
        native.get = inTheClear
        const pin = gate()
        await comeBack(pin)
        // The key is tried on the first page of the database with real cryptography: it does not run on the fake clock.
        await vi.waitFor(() => expect([pin.locked.value, security.app_lock_enabled]).toEqual([false, false]), { timeout: 5_000 })
    })

    it('without a PIN it never closes', async () => {
        security.app_lock_enabled = false
        native.get = inTheClear
        const pin = gate()
        expect(await comeBack(pin)).not.toHaveBeenCalled()
        expect(pin.locked.value).toBe(false)
    })

    it('a new lock does not start from the sentence of the previous one', async () => {
        native.get = fails
        const pin = gate()
        await pin.close()
        pin.locked.value = false
        native.get = silent
        void pin.close(true)
        expect([pin.locked.value, pin.pinState.value]).toEqual([true, 'presente'])
    })
})
