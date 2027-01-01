import { SecureStorage } from '@aparajita/capacitor-secure-storage'
import { Capacitor } from '@capacitor/core'
import { TalosUiError } from '@/i18n/uiErrors'
import { talosBridgeCall } from '@/lib/talosBridge'
import type { SecureKeyBackend } from '@/services/secureKeyStore'

/**
 * F2-T6 — app lock. The PIN is NEVER stored: a PBKDF2-SHA256 derivation
 * (210k iterations, 16-byte random salt — OWASP guidance) lives in the OS
 * Keystore next to the provider keys. Verification is fail-closed: a missing
 * or malformed record never unlocks. Biometrics (pinned
 * `@aparajita/capacitor-biometric-auth@10.0.0`, lazy import) are a
 * convenience layer ABOVE the PIN — never a replacement, never faked on web.
 */
const APP_LOCK_KEY = 'talos.applock.v1'
const PBKDF2_ITERATIONS = 210_000
const MAX_ITERATIONS = 1_000_000

// Fenced like secureKeyStore: a keystore that never answers is an error after a while, not a boot that never ends.
const defaultBackend: SecureKeyBackend = {
    get: (key) => talosBridgeCall('TALOS_APP_LOCK_GET', () => SecureStorage.get(key) as Promise<unknown>),
    set: (key, value) => talosBridgeCall('TALOS_APP_LOCK_SET', () => SecureStorage.set(key, value)),
    remove: (key) => talosBridgeCall('TALOS_APP_LOCK_REMOVE', () => SecureStorage.remove(key)),
}

interface AppLockRecord {
    salt: string
    hash: string
    iterations: number
}

function toBase64(bytes: Uint8Array): string {
    let binary = ''
    for (const byte of bytes) binary += String.fromCharCode(byte)
    return btoa(binary)
}

function fromBase64(value: string): Uint8Array {
    const binary = atob(value)
    const bytes = new Uint8Array(binary.length)
    for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index)
    return bytes
}

async function derive(pin: string, salt: Uint8Array, iterations: number): Promise<string> {
    const material = await crypto.subtle.importKey(
        'raw',
        new TextEncoder().encode(pin),
        'PBKDF2',
        false,
        ['deriveBits'],
    )
    const bits = await crypto.subtle.deriveBits(
        { name: 'PBKDF2', hash: 'SHA-256', salt: salt as BufferSource, iterations },
        material,
        256,
    )
    return toBase64(new Uint8Array(bits))
}

export async function setupAppLockPin(
    pin: string,
    backend: SecureKeyBackend = defaultBackend,
): Promise<void> {
    assertAppLockPin(pin)
    await writeRecord(pin.trim(), backend)
    // Setup enforces the minimum, so a fresh PIN is never weak.
    await backend.set(WEAK_PIN_KEY, 'false')
}

/** Refuses a PIN that cannot be chosen, before anything is written. */
export function assertAppLockPin(pin: string): void {
    const trimmed = pin.trim()
    // Debt S3 (security review): a 4-digit minimum is 10 000 unthrottled
    // candidates against a local verifier. Six digits, and no trivial sequence.
    if (trimmed.length < 6) {
        throw new TalosUiError('TALOS_APP_LOCK_PIN_TOO_SHORT', 'lock.pinTooShort')
    }
    if (isTrivialPin(trimmed)) {
        throw new TalosUiError('TALOS_APP_LOCK_PIN_PREDICTABLE', 'lock.pinPredictable')
    }
}

async function writeRecord(pin: string, backend: SecureKeyBackend): Promise<void> {
    const salt = crypto.getRandomValues(new Uint8Array(16))
    const record: AppLockRecord = {
        salt: toBase64(salt),
        hash: await derive(pin, salt, PBKDF2_ITERATIONS),
        iterations: PBKDF2_ITERATIONS,
    }
    await backend.set(APP_LOCK_KEY, JSON.stringify(record))
}

function parseRecord(value: unknown): AppLockRecord | null {
    if (typeof value !== 'string' || value === '') return null
    try {
        const parsed = JSON.parse(value) as Partial<AppLockRecord>
        if (typeof parsed.salt !== 'string' || typeof parsed.hash !== 'string') return null
        const { salt, hash, iterations = PBKDF2_ITERATIONS } = parsed
        // A ruined record is no record: one that never matches, or asks for endless work, would refuse the right PIN for ever.
        if (!fromBase64(salt).length || fromBase64(hash).length !== 32) return null
        return iterations >= 1 && iterations <= MAX_ITERATIONS ? { salt, hash, iterations } : null
    } catch {
        return null
    }
}

/** Debt S3: exponential backoff after repeated failures, persisted so it is not
 *  reset by killing the app. Exposed for the lock screen's countdown. */
const ATTEMPTS_KEY = 'talos.app_lock.attempts.v1'
/** Set at the only moment the PIN length is known: a successful verification. */
const WEAK_PIN_KEY = 'talos.app_lock.weak_pin.v1'
const THROTTLE_AFTER = 3
const THROTTLE_STEP_MS = 15_000
const THROTTLE_MAX_MS = 15 * 60_000
/** One minute of wait. */
const FAILURES_WHEN_UNKNOWN = 5

interface AttemptRecord { failures: number; blockedUntil: number }

/**
 * The attempts on disk. When they are there and cannot be understood, nobody knows how many came before: this process
 * starts from a wait instead of from zero, so ruining the record never buys free guesses, and the right PIN still opens.
 */
async function readAttempts(backend: SecureKeyBackend, now: number): Promise<AttemptRecord> {
    // A deadline further away than the wait itself was written with the clock ahead: once the clock is right again it
    // would start over at every look. It becomes one whole wait from now, one time, here and (below) on disk.
    sessionBlockedUntil = Math.min(sessionBlockedUntil, now + backoffMs(sessionFailures))
    try {
        const raw = await backend.get(ATTEMPTS_KEY)
        if (raw === null || raw === undefined) return { failures: 0, blockedUntil: 0 }
        const { failures, blockedUntil } = JSON.parse(raw as string) as AttemptRecord
        if (failures >= 0 && blockedUntil >= 0 && typeof failures === 'number' && typeof blockedUntil === 'number') {
            if (blockedUntil <= now + backoffMs(Math.max(failures, sessionFailures))) return { failures, blockedUntil }
            if (sessionFailures < failures) {
                sessionFailures = failures
                sessionBlockedUntil = now + backoffMs(failures)
            }
            const corrected = { failures, blockedUntil: sessionBlockedUntil }
            await backend.set(ATTEMPTS_KEY, JSON.stringify(corrected)).catch(() => undefined) // held here all the same
            return corrected
        }
    } catch { /* unreadable: the same wait as a ruined one */ }
    if (sessionFailures < FAILURES_WHEN_UNKNOWN) {
        sessionFailures = FAILURES_WHEN_UNKNOWN
        sessionBlockedUntil = now + backoffMs(sessionFailures)
    }
    return { failures: sessionFailures, blockedUntil: sessionBlockedUntil }
}

function backoffMs(failures: number): number {
    if (failures < THROTTLE_AFTER) return 0
    const step = 2 ** (failures - THROTTLE_AFTER) * THROTTLE_STEP_MS
    return Math.min(step, THROTTLE_MAX_MS)
}

// SF-MAJOR: the deadline is wall-clock, and Android lets anyone move the clock
// from Settings with no authentication. Two corrections:
//  - the remaining wait is CLAMPED to the backoff the failure count earns, so a
//    clock that was wrong-in-the-future cannot lock the owner out for years;
//  - failures counted in THIS process are held in memory as well, so winding
//    the clock forward clears the deadline but never the count — the next
//    failure re-arms an equal or longer wait instead of starting from zero.
let sessionFailures = 0
let sessionBlockedUntil = 0

function effectiveRemaining(attempts: AttemptRecord, now: number): number {
    const failures = Math.max(attempts.failures, sessionFailures)
    return Math.max(0, Math.min(Math.max(attempts.blockedUntil, sessionBlockedUntil) - now, backoffMs(failures)))
}

/** Remaining lockout in ms (0 when unlocking is allowed). */
export async function appLockThrottleRemainingMs(
    backend: SecureKeyBackend = defaultBackend,
    now: () => number = Date.now,
): Promise<number> {
    return effectiveRemaining(await readAttempts(backend, now()), now())
}

/** Test seam: the in-process failure count is module state by design. */
export function __resetAppLockSessionThrottle(): void {
    sessionFailures = 0
    sessionBlockedUntil = 0
}

/** What a read gives when the keystore refuses or does not answer: not a «no». */
const UNREADABLE = Symbol('unreadable')
function attempt<T>(read: Promise<T>): Promise<T | typeof UNREADABLE> {
    return read.catch(() => UNREADABLE)
}

async function matchesRecord(pin: string, record: AppLockRecord): Promise<boolean> {
    const candidate = await derive(pin.trim(), fromBase64(record.salt), record.iterations)
    let diff = candidate.length ^ record.hash.length
    for (let index = 0; index < candidate.length; index += 1) {
        diff |= candidate.charCodeAt(index) ^ record.hash.charCodeAt(index)
    }
    return diff === 0
}

export async function verifyAppLockPin(
    pin: string,
    backend: SecureKeyBackend = defaultBackend,
    now: () => number = Date.now,
): Promise<boolean> {
    const saved = await attempt(backend.get(APP_LOCK_KEY))
    const record = saved === UNREADABLE ? null : parseRecord(saved)
    const attempts = await readAttempts(backend, now())
    if (effectiveRemaining(attempts, now()) > 0) return false
    const matches = record !== null && await matchesRecord(pin, record).catch(() => false)
    // The record is gone, cannot be read, or belongs to the PIN of before a change stopped halfway. The database key
    // decides: a PIN that opens it is the PIN, under the same attempts. `null`: there is no such key.
    const opened = matches ? null : await attempt(
        (await import('@/services/databaseKey')).talosPinOpensDatabaseKey(pin, backend))
    // Nothing to compare with, because the keystore did not answer: that says nothing about this PIN, and counts nothing.
    if (!record && (opened === UNREADABLE || (opened === null && saved === UNREADABLE))) {
        throw new Error('TALOS_APP_LOCK_UNREADABLE')
    }
    if (!record && opened === null) return false
    try {
        const ok = matches || opened === true
        // A change stopped halfway leaves the record of the old PIN beside the key of the new one: the old PIN is still
        // the record's, but it must not wipe the attempts made at the new one. Asked only when there are some to wipe.
        if (matches && Math.max(attempts.failures, sessionFailures) > 0) {
            const opens = await attempt((await import('@/services/databaseKey')).talosPinOpensDatabaseKey(pin, backend))
            if (opens === false || opens === UNREADABLE) return true
        }
        if (ok) {
            __resetAppLockSessionThrottle()
            // The PIN is right: a failed note must not turn it into «wrong PIN».
            try {
                if (!matches) await writeRecord(pin.trim(), backend)
                await backend.set(ATTEMPTS_KEY, JSON.stringify({ failures: 0, blockedUntil: 0 }))
                // SF-MAJOR: the 6-digit minimum only ever ran at setup, so every
                // user who armed the lock earlier kept a 4-digit PIN with nothing
                // ever telling them. Flag it at the one moment we know the length.
                await backend.set(WEAK_PIN_KEY, pin.trim().length < 6 ? 'true' : 'false')
            } catch { /* written again at the next unlock */ }
        } else {
            const failures = Math.max(attempts.failures, sessionFailures) + 1
            sessionFailures = failures
            sessionBlockedUntil = now() + backoffMs(failures)
            await backend.set(ATTEMPTS_KEY, JSON.stringify({ failures, blockedUntil: sessionBlockedUntil }))
        }
        return ok
    } catch {
        return false
    }
}

/** 000000, 123456, 121212, 112233 and friends: the first guesses anyone makes. */
function isTrivialPin(pin: string): boolean {
    const codes = [...pin].map((char) => char.charCodeAt(0))
    const ascending = codes.every((code, index) => index === 0 || code === codes[index - 1]! + 1)
    const descending = codes.every((code, index) => index === 0 || code === codes[index - 1]! - 1)
    if (ascending || descending) return true
    // SF-MINOR: an all-same PIN is period 1, so the period scan covers it.
    for (let period = 1; period <= Math.floor(codes.length / 2); period += 1) {
        if (codes.length % period !== 0) continue
        if (codes.every((code, index) => code === codes[index % period]!)) return true
    }
    // Doubled runs (112233, 445566) read as two-digit sequences.
    const pairs = codes.filter((_, index) => index % 2 === 0)
    if (codes.length % 2 === 0
        && codes.every((code, index) => code === codes[index - (index % 2)]!)
        && pairs.every((code, index) => index === 0 || code === pairs[index - 1]! + 1)) return true
    return false
}

/** True when the stored PIN was last verified with fewer than 6 digits. */
export async function appLockPinIsWeak(backend: SecureKeyBackend = defaultBackend): Promise<boolean> {
    return await backend.get(WEAK_PIN_KEY) === 'true'
}

export async function hasAppLockPin(backend: SecureKeyBackend = defaultBackend): Promise<boolean> {
    return parseRecord(await backend.get(APP_LOCK_KEY)) !== null
}

/**
 * What the keystore says about the PIN: `nessuno` (none), `presente` (it can be verified), `illeggibile` (error or
 * time limit), `perso` (the lock is on, and neither the PIN nor a database key is left).
 */
export type TalosAppLockPinState = 'nessuno' | 'presente' | 'illeggibile' | 'perso'

/**
 * The one answer for the cold start, the return from the background and the fingerprint. It never throws, and only
 * `nessuno` opens the app. The plugin answers `null` both for «no PIN» and for a lost key: the lock flag, kept
 * outside the keystore, tells them apart.
 */
export async function talosAppLockPinState(
    backend: SecureKeyBackend = defaultBackend,
): Promise<TalosAppLockPinState> {
    try {
        const settings = (await import('@/stores/settings')).useSettingsStore()
        // Only native has an encrypted database.
        const databaseKey = Capacitor.isNativePlatform() ? await import('@/services/databaseKey') : null
        const loaded = () => settings.impostazioniLette?.() !== false
        // Together: a keystore that does not answer costs one time limit, not three.
        const [wrapped, saved] = await Promise.all([
            databaseKey ? attempt(databaseKey.talosWrappedDatabaseKeyExists(backend)) : false,
            attempt(backend.get(APP_LOCK_KEY)),
            loaded() ? null : settings.hydrate().catch(() => undefined),
        ])
        // Choices nobody could read count as a lock that is on.
        const on = !loaded() || settings.state.security.app_lock_enabled
        const record = saved === UNREADABLE ? null : parseRecord(saved)
        // What is there asks for its PIN even when the flag never reached the disk; what cannot be read keeps closed
        // only who has a lock: without one, a keystore that fails must not shut the app.
        if (wrapped === true) return 'presente'
        if (wrapped === UNREADABLE) return on || record ? 'illeggibile' : 'nessuno'
        if (record) return 'presente'
        if (!on) return 'nessuno'
        if (saved === UNREADABLE) return 'illeggibile'
        if (!databaseKey) return 'nessuno'
        // Turning the lock off removes the record: a ruined one is not that. Nor is a key that does not open the chats.
        if (typeof saved === 'string' || !await databaseKey.talosClearKeyOpensTheDatabase(backend)) return 'perso'
        // The lock was being turned off and the app died before the flag: finish that.
        if (loaded()) await settings.setSecurity({ app_lock_enabled: false, app_lock_biometric: false }).catch(() => undefined)
        return 'nessuno'
    } catch {
        return 'illeggibile'
    }
}

export async function clearAppLock(backend: SecureKeyBackend = defaultBackend): Promise<void> {
    await backend.remove(APP_LOCK_KEY)
    // The lockout must not outlive the lock it belongs to.
    __resetAppLockSessionThrottle()
    await backend.remove(ATTEMPTS_KEY)
    await backend.remove(WEAK_PIN_KEY)
}

/** Biometric availability — honest: false on web or when the device has none. */
export async function biometricUnlockAvailable(): Promise<boolean> {
    if (!Capacitor.isNativePlatform()) return false
    try {
        const { BiometricAuth } = await import('@aparajita/capacitor-biometric-auth')
        const result = await BiometricAuth.checkBiometry()
        return result.isAvailable === true
    } catch {
        return false
    }
}

/** Prompt the OS biometric sheet; resolves true ONLY on a real success. */
export async function requestBiometricUnlock(reason: string): Promise<boolean> {
    if (!Capacitor.isNativePlatform()) return false
    try {
        const { BiometricAuth } = await import('@aparajita/capacitor-biometric-auth')
        await BiometricAuth.authenticate({ reason })
        return true
    } catch {
        return false
    }
}

/** Whether the device has its own lock (code, pattern or PIN); `null` when it did not answer. */
export async function talosDeviceHasScreenLock(): Promise<boolean | null> {
    if (!Capacitor.isNativePlatform()) return null
    try {
        const { BiometricAuth } = await import('@aparajita/capacitor-biometric-auth')
        const result = await talosBridgeCall('TALOS_DEVICE_LOCK', () => BiometricAuth.checkBiometry())
        return result.deviceIsSecure === true
    } catch {
        return null
    }
}

/**
 * The device's own unlock, for a PIN that cannot be read or is gone; true ONLY on a real success. It opens the screen
 * for this once: it reads no key and writes neither the PIN nor the lock flag.
 */
export async function requestDeviceUnlock(title: string): Promise<boolean> {
    if (await talosDeviceHasScreenLock() !== true) return false
    try {
        const { BiometricAuth } = await import('@aparajita/capacitor-biometric-auth')
        await BiometricAuth.authenticate({ androidTitle: title, allowDeviceCredential: true })
        return true
    } catch {
        return false
    }
}
