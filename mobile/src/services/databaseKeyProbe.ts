import { talosBridgeCall } from '@/lib/talosBridge'
import { TALOS_CHAT_DATABASE_NAME } from '@/persistence/chatDatabaseSchema'

/** SQLCipher 4 as the plugin opens it: 4096-byte pages, 256 000 rounds of PBKDF2-SHA512, salt first and tag last on page 1. */
const PAGE = 4096
const TAG = 64
const KEY_ROUNDS = 256_000

async function derive(secret: Uint8Array, salt: Uint8Array, iterations: number): Promise<Uint8Array> {
    const material = await crypto.subtle.importKey('raw', secret as BufferSource, 'PBKDF2', false, ['deriveBits'])
    return new Uint8Array(await crypto.subtle.deriveBits(
        { name: 'PBKDF2', hash: 'SHA-512', salt: salt as BufferSource, iterations }, material, 256))
}

/**
 * Whether this key really opens the chats: the tag of the first page is checked here, in memory. No connection is opened
 * and nothing is written, so asking can neither create nor migrate a database. Every doubt is a no.
 */
export async function talosKeyOpensTheDatabase(key: string): Promise<boolean> {
    try {
        const { Directory, Filesystem } = await import('@capacitor/filesystem')
        const { data } = await talosBridgeCall('TALOS_DB_PROBE', () => Filesystem.readFile({
            path: `../databases/${TALOS_CHAT_DATABASE_NAME}SQLite.db`, directory: Directory.Data, offset: 0, length: PAGE,
        }))
        if (typeof data !== 'string') return false
        const page = Uint8Array.from(atob(data), (char) => char.charCodeAt(0))
        if (page.length !== PAGE) return false
        const salt = page.subarray(0, 16)
        const macKey = await derive(await derive(new TextEncoder().encode(key), salt, KEY_ROUNDS), salt.map((byte) => byte ^ 0x3a), 2)
        const mac = await crypto.subtle.importKey('raw', macKey as BufferSource, { name: 'HMAC', hash: 'SHA-512' }, false, ['verify'])
        return await crypto.subtle.verify('HMAC', mac, page.subarray(PAGE - TAG) as BufferSource,
            new Uint8Array([...page.subarray(salt.length, PAGE - TAG), 1, 0, 0, 0]))
    } catch {
        return false
    }
}
