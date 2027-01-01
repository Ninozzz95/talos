import { Capacitor } from '@capacitor/core'
import { assertAppLockPin, setupAppLockPin } from '@/services/appLock'
import { enableTalosDatabaseProtection } from '@/services/databaseProtection'

/**
 * The only way a PIN is chosen or changed. The database key takes it FIRST: a refusal there leaves the PIN of before,
 * and an app that dies right after opens with the new one, because `verifyAppLockPin` tries the key too.
 */
export async function armTalosAppLock(pin: string): Promise<void> {
    assertAppLockPin(pin)
    await enableTalosDatabaseProtection(pin)
    try {
        await setupAppLockPin(pin)
    } catch (cause) {
        // On the web there is no key to open: the record is the whole lock. On a device the next unlock writes it.
        if (!Capacitor.isNativePlatform()) throw cause
    }
}