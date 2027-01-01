import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
    createCapacitorSqliteRuntime,
    managedDatabaseSecret,
    type TalosCapacitorSqliteGateway,
} from '@/persistence/capacitorSqliteRuntime'
import { __resetTalosDatabaseKeyForTests } from '@/services/databaseKey'

// The keystore lost the key, the database file is still there. The first start refused, but it had already stored a
// new key: the second one took that key for the right one.
const keystore = vi.hoisted(() => new Map<string, string>())
const broken = vi.hoisted(() => ({ value: false }))
vi.mock('@aparajita/capacitor-secure-storage', () => ({
    SecureStorage: {
        get: async (key: string) => {
            if (broken.value) throw new Error('osError: AEADBadTagException')
            return keystore.get(key) ?? null
        },
        set: async (key: string, value: string) => { keystore.set(key, value) },
        remove: async (key: string) => keystore.delete(key),
    },
}))

function start(databaseExists: boolean) {
    __resetTalosDatabaseKeyForTests()
    const gateway = {
        addUpgradeStatement: async () => undefined,
        checkConnectionsConsistency: async () => true,
        isConnection: async () => false,
        isSecretStored: async () => false,
        isDatabase: async () => databaseExists,
        setEncryptionSecret: vi.fn(async () => undefined),
        clearEncryptionSecret: vi.fn(async () => undefined),
        createConnection: async () => { throw new Error('END_OF_TEST') },
        closeConnection: async () => undefined,
    } as unknown as TalosCapacitorSqliteGateway
    const runtime = createCapacitorSqliteRuntime({
        platform: 'native', gateway, secret: managedDatabaseSecret, prepareWebStore: async () => undefined,
        persistMigration: async () => undefined, readMigration: async () => null, clearMigration: async () => undefined,
    })
    return { gateway, connect: () => runtime.connect() }
}

beforeEach(() => keystore.clear())

describe('no new key over an existing database', () => {
    it('two starts in a row refuse, store no key and keep the password of the plugin', async () => {
        for (let turn = 0; turn < 2; turn += 1) {
            const { connect, gateway } = start(true)
            await expect(connect()).rejects.toThrow(/TALOS_CHAT_DB_KEY_MISSING/)
            expect([...keystore.keys()]).toEqual([])
            expect(gateway.setEncryptionSecret).not.toHaveBeenCalled()
            expect(gateway.clearEncryptionSecret).not.toHaveBeenCalled()
        }
    })

    it('a key that cannot be read says so, without the raw error and without a new key', async () => {
        broken.value = true
        try {
            const cause = await start(true).connect().then(() => null, (error: Error) => error)
            expect(cause?.message).toMatch(/TALOS_DB_KEY_UNREADABLE/)
            expect(cause?.message).not.toMatch(/osError|AEAD/)
        } finally {
            broken.value = false
        }
        expect([...keystore.keys()]).toEqual([])
    })

    it('without a database the first start still creates its key', async () => {
        const { connect, gateway } = start(false)
        await expect(connect()).rejects.toThrow(/END_OF_TEST/)
        expect(keystore.get('talos.db.key.v1')).toMatch(/^[0-9a-f]{64}$/)
        expect(gateway.setEncryptionSecret).toHaveBeenCalledWith(keystore.get('talos.db.key.v1'))
    })
})
