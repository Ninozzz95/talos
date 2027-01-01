import { createCipheriv, pbkdf2Sync, randomBytes } from 'node:crypto'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { paginaSqlcipher } from '../../helpers/paginaSqlcipher'
import {
    __resetAppLockSessionThrottle,
    appLockThrottleRemainingMs,
    hasAppLockPin,
    setupAppLockPin,
    talosAppLockPinState,
    verifyAppLockPin,
} from '@/services/appLock'
import {
    __resetTalosDatabaseKeyForTests,
    commitTalosDatabaseKey,
    peekTalosDatabaseKey,
    protectTalosDatabaseKey,
} from '@/services/databaseKey'

// What the keystore says about the PIN. The plugin answers `null` both for «no PIN» and for a lost key, and it
// throws when the device is not ready: none of the two may open the app in silence.
const PIN = '482913'
const RECORD = 'talos.applock.v1'
const PLAIN = 'talos.db.key.v1'
const WRAPPED = 'talos.db.key.wrapped.v1'
const ATTEMPTS = 'talos.app_lock.attempts.v1'
const KEY = 'a'.repeat(64)

const native = vi.hoisted(() => ({ value: true, get: null as null | ((key: string) => Promise<unknown>) }))
vi.mock('@capacitor/core', async (original) => {
    const real = await original<typeof import('@capacitor/core')>()
    return { ...real, Capacitor: { ...real.Capacitor, isNativePlatform: () => native.value } }
})
vi.mock('@aparajita/capacitor-secure-storage', () => ({
    SecureStorage: { get: (key: string) => native.get!(key), set: async () => undefined, remove: async () => true },
}))
const settings = vi.hoisted(() => {
    const state = { security: { app_lock_enabled: true, app_lock_biometric: true } }
    return {
        state,
        impostazioniLette: vi.fn(() => true),
        hydrate: vi.fn(async () => undefined),
        setSecurity: vi.fn(async (patch: Record<string, boolean>) => { Object.assign(state.security, patch) }),
    }
})
vi.mock('@/stores/settings', () => ({ useSettingsStore: () => settings }))
const disk = vi.hoisted(() => ({ page: null as string | null }))
vi.mock('@capacitor/filesystem', () => ({
    Directory: { Data: 'DATA' },
    Filesystem: {
        readFile: async (what: { path: string }) => {
            if (!disk.page || what.path !== '../databases/talos_mobileSQLite.db') throw new Error('File does not exist')
            return { data: disk.page }
        },
    },
}))
const PAGE = paginaSqlcipher(KEY)

function store(initial: Record<string, string> = {}) {
    const data: Record<string, string> = { ...initial }
    const broken = new Set<string>()
    return {
        data,
        broken,
        async get(key: string): Promise<unknown> {
            if (broken.has(key)) throw new Error('osError: AEADBadTagException')
            return data[key] ?? null
        },
        async set(key: string, value: string) {
            if (broken.has(`set ${key}`)) throw new Error('osError')
            data[key] = value
        },
        async remove(key: string) { return delete data[key] },
    }
}
async function locked(also: Record<string, string> = {}) {
    const backend = store(also)
    await commitTalosDatabaseKey(KEY, backend)
    await protectTalosDatabaseKey(PIN, backend)
    __resetTalosDatabaseKeyForTests()
    return backend
}
async function withRecord(backend?: ReturnType<typeof store>) {
    const kept = backend ?? await locked()
    await setupAppLockPin(PIN, kept)
    return kept
}
function unreadable(backend: ReturnType<typeof store>, ...keys: string[]) {
    for (const key of keys) backend.broken.add(key)
    return backend
}
/** The key as the version before wrapped it: PBKDF2-SHA256 and AES-GCM. */
async function protectedV1() {
    const [salt, iv] = [randomBytes(16), randomBytes(12)]
    const cipher = createCipheriv('aes-256-gcm', pbkdf2Sync(PIN, salt, 210_000, 32, 'sha256'), iv)
    const payload = Buffer.concat([cipher.update(KEY), cipher.final(), cipher.getAuthTag()])
    return store({ [WRAPPED]: JSON.stringify({
        salt: salt.toString('base64'), iv: iv.toString('base64'), payload: payload.toString('base64'), iterations: 210_000,
    }) })
}

beforeEach(() => {
    native.value = true
    disk.page = PAGE
    settings.state.security = { app_lock_enabled: true, app_lock_biometric: true }
    settings.setSecurity.mockClear()
    settings.impostazioniLette.mockReset().mockReturnValue(true)
    settings.hydrate.mockReset().mockResolvedValue(undefined)
    __resetAppLockSessionThrottle()
    __resetTalosDatabaseKeyForTests()
})
afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks() })

describe('talosAppLockPinState', () => {
    // One row for every way the device can be found, and what the person sees: the app, the PIN (which then opens), a sentence.
    const RUINED = '{"salt":'
    type Row = [name: string, flag: boolean, build: () => ReturnType<typeof store> | Promise<ReturnType<typeof store>>, seen: string]
    it.each<Row>([
        ['never a PIN', false, () => store({ [PLAIN]: KEY }), 'nessuno'],
        ['never a PIN, the reads time out', false, () => unreadable(store({ [PLAIN]: KEY }), RECORD, WRAPPED, PLAIN), 'nessuno'],
        ['PIN over a v1 key', true, () => protectedV1(), 'presente'],
        ['PIN over a v2 key', true, () => withRecord(), 'presente'],
        ['the flag never reached the disk', false, () => withRecord(), 'presente'],
        ['the flag never reached the disk, only the record is there', false, () => withRecord(store()), 'presente'],
        ['PIN record gone', true, () => locked(), 'presente'],
        ['PIN record ruined', true, () => locked({ [RECORD]: RUINED }), 'presente'],
        ['PIN record ruined in its salt', true, () => locked({ [RECORD]: '{"salt":"%","hash":"%"}' }), 'presente'],
        ['PIN record that asks for endless work', true, () => locked({ [RECORD]: JSON.stringify({ salt: btoa('s'), hash: btoa('h'), iterations: 4e9 }) }), 'presente'],
        ['PIN record unreadable', true, async () => unreadable(await withRecord(), RECORD), 'presente'],
        ['wrapped key ruined', true, async () => { const kept = await withRecord(); kept.data[WRAPPED] = RUINED; return kept }, 'presente'],
        ['wrapped key gone, record there; same as a password only in the plugin', true, () => withRecord(store()), 'presente'],
        ['wrapped key unreadable', true, async () => unreadable(await withRecord(), WRAPPED), 'illeggibile'],
        ['wrapped key unreadable, flag never saved', false, async () => unreadable(await withRecord(), WRAPPED), 'illeggibile'],
        ['everything gone', true, () => store(), 'perso'],
        ['everything gone, a key in the clear that opens nothing', true, () => store({ [PLAIN]: 'b'.repeat(64) }), 'perso'],
        ['record ruined, only the key in the clear: not a deactivation', true, () => store({ [RECORD]: RUINED, [PLAIN]: KEY }), 'perso'],
        ['deactivation stopped halfway', true, () => store({ [PLAIN]: KEY }), 'nessuno'],
        ['a new device', false, () => store(), 'nessuno'],
    ])('%s (flag on: %s)', async (_name, flag, build, seen) => {
        const backend = await build()
        settings.state.security.app_lock_enabled = flag
        expect(await talosAppLockPinState(backend)).toBe(seen)
        // Only an unfinished deactivation touches the flag.
        expect(settings.setSecurity).toHaveBeenCalledTimes(flag && seen === 'nessuno' ? 1 : 0)
        if (seen === 'presente') {
            expect(await verifyAppLockPin('111222', backend)).toBe(false)
            expect(await verifyAppLockPin(PIN, backend)).toBe(true)
        }
    }, 30_000)

    it('no database file to try the key on: the PIN is not turned off', async () => {
        disk.page = null
        expect(await talosAppLockPinState(store({ [PLAIN]: KEY }))).toBe('perso')
        expect(settings.setSecurity).not.toHaveBeenCalled()
    })

    describe('the choices are not loaded: the lock counts as on', () => {
        beforeEach(() => { settings.state.security.app_lock_enabled = false; settings.impostazioniLette.mockReturnValue(false) })

        it('and it asks for them again: loaded with the lock off, it opens', async () => {
            settings.hydrate.mockImplementation(async () => { settings.impostazioniLette.mockReturnValue(true) })
            expect(await talosAppLockPinState(unreadable(store(), RECORD, WRAPPED))).toBe('nessuno')
        })

        it('still not loaded: closed on a doubt, and never a write over choices nobody read', async () => {
            expect(await talosAppLockPinState(unreadable(store(), RECORD))).toBe('illeggibile')
            expect(await talosAppLockPinState(store())).toBe('perso')
            expect(await talosAppLockPinState(store({ [PLAIN]: KEY }))).toBe('nessuno')
            expect(settings.setSecurity).not.toHaveBeenCalled()
        })
    })

    it.each([RECORD, WRAPPED])('illeggibile: reading %s throws, and nothing of the error is said', async (key) => {
        const spoken = (['log', 'warn', 'error'] as const).map((level) => vi.spyOn(console, level))
        const backend = store()
        backend.broken.add(key)
        expect(await talosAppLockPinState(backend)).toBe('illeggibile')
        expect(settings.state.security.app_lock_enabled).toBe(true)
        for (const spy of spoken) expect(spy).not.toHaveBeenCalled()
    })

    it('illeggibile: a keystore that never answers stops at its time limit', async () => {
        vi.useFakeTimers()
        vi.spyOn(console, 'warn').mockImplementation(() => undefined)
        native.get = (key) => key === RECORD ? new Promise(() => undefined) : Promise.resolve(null)
        const seen = vi.fn()
        void talosAppLockPinState().then(seen)
        await vi.advanceTimersByTimeAsync(9_000)
        expect(seen).not.toHaveBeenCalled()
        await vi.advanceTimersByTimeAsync(2_000)
        expect(seen).toHaveBeenCalledWith('illeggibile')
    })

    it('perso: flag on, no record, no key in the clear; the flag stays on', async () => {
        expect(await talosAppLockPinState(store())).toBe('perso')
        expect(settings.state.security.app_lock_enabled).toBe(true)
    })

    it('nessuno: a deactivation that stopped halfway is finished', async () => {
        expect(await talosAppLockPinState(store({ [PLAIN]: KEY }))).toBe('nessuno')
        expect(settings.state.security).toEqual({ app_lock_enabled: false, app_lock_biometric: false })
    })

    it('on the web, with no encrypted database, a flag without a record keeps opening', async () => {
        native.value = false
        expect(await talosAppLockPinState(store())).toBe('nessuno')
    })
})

describe('the PIN record is gone, the key is still wrapped by the PIN', () => {
    it('the right PIN opens and writes the record again, without handing out the key', async () => {
        const backend = await locked()
        expect(await hasAppLockPin(backend)).toBe(false)
        expect(await verifyAppLockPin(PIN, backend)).toBe(true)
        expect(await hasAppLockPin(backend)).toBe(true)
        expect(peekTalosDatabaseKey()).toBeNull()
        expect(JSON.stringify(backend.data)).not.toContain(PIN)
        expect(await verifyAppLockPin(PIN, backend)).toBe(true)
    })

    it('a wrong PIN counts like any other, ends in the wait, and writes no record', async () => {
        const backend = await locked()
        for (let turn = 0; turn < 5; turn += 1) expect(await verifyAppLockPin('111222', backend)).toBe(false)
        expect(await appLockThrottleRemainingMs(backend)).toBeGreaterThan(0)
        expect(await verifyAppLockPin(PIN, backend)).toBe(false)
        expect(await hasAppLockPin(backend)).toBe(false)
    }, 30_000)

    it('nothing left to verify against: refused, and no attempt is counted', async () => {
        const backend = store()
        for (let turn = 0; turn < 8; turn += 1) expect(await verifyAppLockPin(PIN, backend)).toBe(false)
        expect(await appLockThrottleRemainingMs(backend)).toBe(0)
    })
})

describe('a keystore error is not an attempt', () => {
    it.each([
        ['no record, the wrapped key cannot be read', () => locked(), WRAPPED],
        ['no wrapped key, the record cannot be read', () => withRecord(store()), RECORD],
    ])('%s: it throws and counts nothing', async (_name, build, key) => {
        const backend = unreadable(await build(), key)
        for (let turn = 0; turn < 8; turn += 1) await expect(verifyAppLockPin('111222', backend)).rejects.toThrow()
        backend.broken.clear()
        expect(await appLockThrottleRemainingMs(backend)).toBe(0)
        expect(await verifyAppLockPin(PIN, backend)).toBe(true)
    }, 30_000)

    it('a good record and a wrapped key that cannot be read: a wrong PIN still counts', async () => {
        const backend = unreadable(await withRecord(), WRAPPED)
        for (let turn = 0; turn < 3; turn += 1) expect(await verifyAppLockPin('111222', backend)).toBe(false)
        expect(await appLockThrottleRemainingMs(backend)).toBeGreaterThan(0)
    }, 30_000)

    it('record and key disagree (a PIN changed halfway): the PIN of the key opens and the record follows it', async () => {
        const backend = await locked()
        await setupAppLockPin('739152', backend)
        expect(await verifyAppLockPin(PIN, backend)).toBe(true)
        backend.broken.add(WRAPPED)
        expect(await verifyAppLockPin(PIN, backend)).toBe(true)
    }, 30_000)

    it.each([
        ['ruined', (backend: ReturnType<typeof store>) => { backend.data[ATTEMPTS] = '{{' }],
        ['of the wrong shape', (backend: ReturnType<typeof store>) => { backend.data[ATTEMPTS] = '{"failures":"0"}' }],
        ['unreadable', (backend: ReturnType<typeof store>) => { backend.broken.add(ATTEMPTS) }],
    ])('attempts %s: the right PIN opens after a careful wait, and a restart does not skip it', async (_name, ruin) => {
        const backend = await withRecord()
        ruin(backend)
        let clock = 1_000_000
        const now = () => clock
        expect(await verifyAppLockPin(PIN, backend, now)).toBe(false)
        expect(await appLockThrottleRemainingMs(backend, now)).toBe(60_000)
        clock += 59_000
        expect(await appLockThrottleRemainingMs(backend, now)).toBe(1_000)
        __resetAppLockSessionThrottle()
        expect(await appLockThrottleRemainingMs(backend, now)).toBe(60_000)
        clock += 60_000
        // One wrong try, and the wait grows even if the record is ruined again.
        expect(await verifyAppLockPin('111222', backend, now)).toBe(false)
        ruin(backend)
        expect(await appLockThrottleRemainingMs(backend, now)).toBe(120_000)
        clock += 120_000
        expect(await verifyAppLockPin(PIN, backend, now)).toBe(true)
    }, 30_000)

    it.each([
        ['after a restart', true, false], ['in the same process', false, false], ['with a note that cannot be written', true, true],
    ])('attempts made with the clock years ahead, %s: one wait, then the right PIN opens', async (_name, restarted, stuck) => {
        const backend = await withRecord()
        let clock = 1_000_000 + 10 * 365 * 86_400_000
        const now = () => clock
        for (let turn = 0; turn < 3; turn += 1) expect(await verifyAppLockPin('111222', backend, now)).toBe(false)
        if (restarted) __resetAppLockSessionThrottle()
        if (stuck) backend.broken.add(`set ${ATTEMPTS}`)
        clock = 1_000_000
        // Putting the clock right is not a way around the wait.
        expect(await verifyAppLockPin(PIN, backend, now)).toBe(false)
        expect(await appLockThrottleRemainingMs(backend, now)).toBe(15_000)
        clock += 14_000
        expect(await appLockThrottleRemainingMs(backend, now)).toBe(1_000)
        clock += 1_000
        expect(await verifyAppLockPin(PIN, backend, now)).toBe(true)
    }, 30_000)

    it('the right PIN stays right when the notes after it cannot be written', async () => {
        const backend = await locked()
        await setupAppLockPin(PIN, backend)
        backend.broken.add(`set ${ATTEMPTS}`)
        expect(await verifyAppLockPin(PIN, backend)).toBe(true)
    })

    it('a wrong PIN still counts when its note cannot be written', async () => {
        const backend = store()
        await setupAppLockPin(PIN, backend)
        backend.broken.add(`set ${ATTEMPTS}`)
        for (let turn = 0; turn < 4; turn += 1) expect(await verifyAppLockPin('111222', backend)).toBe(false)
        backend.broken.clear()
        expect(await verifyAppLockPin('111222', backend)).toBe(false)
        expect(await appLockThrottleRemainingMs(backend)).toBeGreaterThan(0)
    })
})
