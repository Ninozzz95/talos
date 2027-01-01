import { beforeEach, describe, expect, it, vi } from 'vitest'
import { __resetAppLockSessionThrottle, appLockThrottleRemainingMs, setupAppLockPin, talosAppLockPinState, verifyAppLockPin } from '@/services/appLock'
import { armTalosAppLock } from '@/services/armAppLock'
import {
    __resetTalosDatabaseKeyForTests,
    commitTalosDatabaseKey,
    peekTalosDatabaseKey,
    protectTalosDatabaseKey,
    unlockTalosDatabaseKey,
} from '@/services/databaseKey'
import { unlockTalosDatabase } from '@/services/databaseProtection'

// The app can die between any two writes of a new PIN. Whatever is left must open with the old PIN or with the new one.
const OLD = '482913'
const NEW = '739152'
const KEY = 'a'.repeat(64)
const RECORD = 'talos.applock.v1'

const disk = vi.hoisted(() => ({ data: {} as Record<string, string>, writes: 0, diesAfter: Infinity, refuses: '' }))
vi.mock('@capacitor/core', async (original) => {
    const real = await original<typeof import('@capacitor/core')>()
    return { ...real, Capacitor: { ...real.Capacitor, isNativePlatform: () => true } }
})
vi.mock('@aparajita/capacitor-secure-storage', () => {
    const write = (key: string, run: () => void) => {
        if (key === disk.refuses || disk.writes >= disk.diesAfter) throw new Error('osError')
        disk.writes += 1
        run()
    }
    return {
        SecureStorage: {
            get: async (key: string) => disk.data[key] ?? null,
            set: async (key: string, value: string) => write(key, () => { disk.data[key] = value }),
            remove: async (key: string) => { write(key, () => { delete disk.data[key] }); return true },
        },
    }
})
const settings = vi.hoisted(() => ({ state: { security: { app_lock_enabled: false } }, setSecurity: vi.fn(async () => undefined) }))
vi.mock('@/stores/settings', () => ({ useSettingsStore: () => settings }))

/** The process ends and starts again over what reached the disk. */
function restart() {
    disk.diesAfter = Infinity
    disk.refuses = ''
    __resetTalosDatabaseKeyForTests()
    __resetAppLockSessionThrottle()
}
/** What a person gets by typing `pin`: the screen AND the chats. */
async function opens(pin: string) {
    restart()
    return await verifyAppLockPin(pin) && await unlockTalosDatabase(pin) && peekTalosDatabaseKey() === KEY
}
async function start(old: string | null) {
    Object.assign(disk, { data: {}, writes: 0 })
    restart()
    await commitTalosDatabaseKey(KEY)
    if (!old) return
    await protectTalosDatabaseKey(old)
    await setupAppLockPin(old)
    await unlockTalosDatabaseKey(old)
}

beforeEach(() => { vi.spyOn(console, 'warn').mockImplementation(() => undefined) })

describe('armTalosAppLock', () => {
    it('stopped before the record: the old PIN does not wipe the attempts made at the new one', async () => {
        await start(OLD)
        disk.refuses = RECORD
        await armTalosAppLock(NEW)
        restart()
        let clock = 1_000_000
        const now = () => clock
        let guesses = 0
        for (let turn = 0; turn < 8; turn += 1) {
            await verifyAppLockPin(OLD, undefined, now)
            if (await appLockThrottleRemainingMs(undefined, now) > 0) continue
            expect(await verifyAppLockPin(String(200_000 + turn), undefined, now)).toBe(false)
            guesses += 1
        }
        expect(guesses).toBe(3)
        clock += 15_000
        expect(await verifyAppLockPin(NEW, undefined, now)).toBe(true)
        expect(await verifyAppLockPin('200000', undefined, now)).toBe(false)
        expect(await appLockThrottleRemainingMs(undefined, now)).toBe(0) // the right PIN wiped them
    }, 60_000)

    it.each([['a first PIN', null], ['a changed PIN', OLD]] as const)('%s, stopped after every write: the old one or the new one opens the chats', async (_name, old) => {
        await start(old)
        const before = disk.writes
        await armTalosAppLock(NEW)
        const steps = disk.writes - before
        expect(steps).toBeGreaterThanOrEqual(3)
        expect(await opens(NEW)).toBe(true)
        for (let step = 0; step < steps; step += 1) {
            await start(old)
            disk.diesAfter = disk.writes + step
            await armTalosAppLock(NEW).catch(() => undefined)
            const left = { ...disk.data }
            const byNew = await opens(NEW)
            disk.data = { ...left }
            const byOld = old !== null && await opens(old)
            disk.data = { ...left }
            restart()
            // Without a PIN before, «no PIN yet» is a good ending too: the key is still readable without one.
            const none = old === null && await talosAppLockPinState() === 'nessuno' && left['talos.db.key.v1'] === KEY
            expect([step, byNew || byOld || none]).toEqual([step, true])
        }
    }, 120_000)

    it('a protection that is refused leaves the PIN of before, record included', async () => {
        await start(OLD)
        const before = disk.data[RECORD]
        restart()
        await expect(armTalosAppLock(NEW)).rejects.toThrow('TALOS_DB_KEY_LOCKED')
        expect(disk.data[RECORD]).toBe(before)
        expect(await opens(OLD)).toBe(true)
    }, 30_000)

    it('a record that cannot be written is not a failure: the new PIN already opens the key', async () => {
        await start(null)
        disk.refuses = RECORD
        await armTalosAppLock(NEW)
        expect(await opens(NEW)).toBe(true)
        expect(disk.data[RECORD]).toBeTruthy()
    }, 30_000)

    it('a PIN too easy is refused before anything is written', async () => {
        await start(null)
        const writes = disk.writes
        await expect(armTalosAppLock('123456')).rejects.toThrow()
        expect(disk.writes).toBe(writes)
    })
})
