import { createHmac, pbkdf2Sync, randomBytes } from 'node:crypto'

/** The first page of a SQLCipher 4 database under `key`, written with node's own crypto; in base64, like the plugin's. */
export function paginaSqlcipher(key: string): string {
    const page = randomBytes(4096)
    const salt = page.subarray(0, 16)
    const cipherKey = pbkdf2Sync(key, salt, 256_000, 32, 'sha512')
    const macKey = pbkdf2Sync(cipherKey, salt.map((byte) => byte ^ 0x3a), 2, 32, 'sha512')
    createHmac('sha512', macKey).update(page.subarray(16, 4032)).update(Buffer.from([1, 0, 0, 0])).digest().copy(page, 4032)
    return page.toString('base64')
}
