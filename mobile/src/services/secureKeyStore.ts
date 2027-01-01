/**
 * Provider API keys held in the OS secure enclave (Android Keystore / iOS Keychain
 * via @aparajita/capacitor-secure-storage) — never in Preferences/localStorage
 * plaintext, never logged or sent to telemetry. Keys are namespaced per provider.
 * The store never surfaces the secret to persisted app state; the UI only learns a
 * boolean `has_secret` from `hasProviderKey`.
 */
import { SecureStorage } from '@aparajita/capacitor-secure-storage'
import { TalosUiError } from '@/i18n/uiErrors'
import { talosBridgeCall } from '@/lib/talosBridge'

const KEY_PREFIX = 'talos.provider.key.'

/** The subset of the Keystore backend the service needs; injectable for tests. */
export interface SecureKeyBackend {
    get(key: string): Promise<unknown>
    set(key: string, value: string): Promise<void>
    remove(key: string): Promise<boolean>
    /** Every stored name (the plugin's `keys()`). Only the key collection of row 160 needs it; absent = that collection closes. */
    keys?(): Promise<readonly string[]>
}

// R1-6: fenced — a hung Keystore bridge at boot (refreshSecrets) must reject
// into the Doctor ring, never deadlock composer initialization.
const defaultBackend: SecureKeyBackend = {
    get: (key) => talosBridgeCall('TALOS_KEYSTORE_GET', () => SecureStorage.get(key) as Promise<unknown>),
    set: (key, value) => talosBridgeCall('TALOS_KEYSTORE_SET', () => SecureStorage.set(key, value)),
    remove: (key) => talosBridgeCall('TALOS_KEYSTORE_REMOVE', () => SecureStorage.remove(key)),
    keys: () => talosBridgeCall('TALOS_KEYSTORE_KEYS', () => SecureStorage.keys()),
}

function storageKey(provider: string): string {
    return `${KEY_PREFIX}${provider}`
}

export async function setProviderKey(
    provider: string,
    key: string,
    backend: SecureKeyBackend = defaultBackend,
): Promise<void> {
    const trimmed = key.trim()
    if (trimmed === '') {
        throw new TalosUiError(
            'TALOS_PROVIDER_KEY_REQUIRED',
            'models.providerKeyRequired',
            { provider },
        )
    }
    await backend.set(storageKey(provider), trimmed)
}

/**
 * The provider ids the keystore REALLY holds (round 3 of the report cure): a key restored from a backup under an id no list knows
 * is still found. Fail-closed: a store that cannot list, or answers with something that is not a list, throws (never a shorter list).
 */
export async function listProviderKeyIds(backend: SecureKeyBackend = defaultBackend): Promise<string[]> {
    if (typeof backend.keys !== 'function') throw new Error('TALOS_KEYSTORE_KEYS_UNAVAILABLE')
    const keys = await backend.keys()
    if (!Array.isArray(keys)) throw new Error('TALOS_KEYSTORE_KEYS_UNAVAILABLE')
    return keys
        .filter((k): k is string => typeof k === 'string' && k.startsWith(KEY_PREFIX))
        .map((k) => k.slice(KEY_PREFIX.length))
}

export async function getProviderKey(
    provider: string,
    backend: SecureKeyBackend = defaultBackend,
): Promise<string | null> {
    const value = await backend.get(storageKey(provider))
    return typeof value === 'string' && value !== '' ? value : null
}

export async function hasProviderKey(
    provider: string,
    backend: SecureKeyBackend = defaultBackend,
): Promise<boolean> {
    return (await getProviderKey(provider, backend)) !== null
}

export async function clearProviderKey(
    provider: string,
    backend: SecureKeyBackend = defaultBackend,
): Promise<void> {
    await backend.remove(storageKey(provider))
}

/** The ChatGPT session (`chatgptCustodia.ts`) and the two database keys in the clear, the real one and the pending one (`databaseKey.ts`): secrets too, outside the provider prefix. */
const CHATGPT_SESSION_KEY = 'talos.chatgpt.sessione'
const CHATGPT_SESSION_TOKENS = ['accessToken', 'refreshToken', 'idToken'] as const
const DATABASE_KEYS = ['talos.db.key.v1', 'talos.db.key.pending.v1']

/**
 * Riga 160, revisione avversaria F2: every secret value this phone holds, so that no web address or search the model drives can carry
 * one out (`chiaviNegliIndirizzi.ts`). Every `talos.provider.key.*` (every model provider, every search source, the Hugging Face token,
 * whatever a backup restored), the ChatGPT access, refresh and id tokens, and the plain database key. Values only, never names; never
 * logged. A store that cannot list, or cannot read any of its secrets, throws, and the caller closes (fail-closed). The device pairing
 * token is not here: it never leaves the native side (`TalosRemotoCustodia.kt`; `computerRemoti.ts` gets the relay without it).
 * Review of the row 160 fix, F-C: ONE entry whose data cannot be read (the plugin's `invalidData`: a broken JSON, a ciphertext
 * without its IV) counts as absent. The app cannot read that value either, so it cannot have put it in the conversation, and one broken
 * entry of an unused provider no longer shuts naviga, web_search, the photos, deep research and the Library update. When every
 * secret entry fails, the store itself is unreachable: that still throws (`TALOS_KEYSTORE_UNREADABLE`).
 * Review of fix 2, F-C2: only that data error counts as absent (`entryDataUnreadable`). A bridge timeout
 * (`TALOS_KEYSTORE_GET_TIMEOUT`), a bridge failure or any other plugin error (`osError`, which is also a failed decryption,
 * `unknownError`) is an entry the app may still read, so it throws and the caller closes. An entry that reads as empty does not count
 * as read.
 * Review of fix 3, F-C3: the plugin turns ANY `GeneralSecurityException` into `osError` ("An OS error occurred (<class>)"), so a
 * corrupted ciphertext (`AEADBadTagException`, `BadPaddingException`) closed everything for good. That is a permanent data error like
 * `invalidData`: the app cannot read that value either, so it counts as absent. Every other `osError` still throws.
 * The plugin messages are matched with patterns, not prose: they are never shown to the person.
 */
const PLUGIN_INVALID_DATA = /^Invalid data$/u
const PLUGIN_CORRUPTED_CIPHERTEXT = /\((?:AEADBadTagException|BadPaddingException)\)$/u
function entryDataUnreadable(error: unknown): boolean {
    if (typeof error !== 'object' || error === null) return false
    const { code, message } = error as { code?: unknown, message?: unknown }
    if (code === 'invalidData') return true
    if (typeof message !== 'string') return false
    return PLUGIN_INVALID_DATA.test(message) || (code === 'osError' && PLUGIN_CORRUPTED_CIPHERTEXT.test(message))
}

export async function everyStoredSecretValue(backend: SecureKeyBackend = defaultBackend): Promise<string[]> {
    if (typeof backend.keys !== 'function') throw new Error('TALOS_KEYSTORE_LIST_UNAVAILABLE')
    const values: string[] = []
    let read = 0
    let unreadable = 0
    for (const name of await backend.keys()) {
        if (!name.startsWith(KEY_PREFIX) && name !== CHATGPT_SESSION_KEY && !DATABASE_KEYS.includes(name)) continue
        let value: unknown
        try { value = await backend.get(name) } catch (error) {
            if (!entryDataUnreadable(error)) throw error
            unreadable += 1
            continue
        }
        if (typeof value !== 'string' || value === '') continue
        read += 1
        if (name !== CHATGPT_SESSION_KEY) { values.push(value); continue }
        let session: unknown = null
        try { session = JSON.parse(value) } catch { /* a broken session is no session: nothing to protect */ }
        for (const token of CHATGPT_SESSION_TOKENS) {
            const t = (session as Record<string, unknown> | null)?.[token]
            if (typeof t === 'string' && t !== '') values.push(t)
        }
    }
    if (unreadable > 0 && read === 0) throw new Error('TALOS_KEYSTORE_UNREADABLE')
    return values
}
