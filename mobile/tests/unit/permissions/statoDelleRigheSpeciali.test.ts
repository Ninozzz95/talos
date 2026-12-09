import { beforeEach, describe, expect, it, vi } from 'vitest'

/*
 * Riga 285 p4: the device state carries notification access and the command bridge, read from their own plugins.
 * ⛔ A plugin that does not answer leaves `null` (the row stays silent), never a made-up «not enabled».
 */
const notifiche = vi.fn()
const ponte = vi.fn()

vi.mock('@capacitor/core', async (originale) => ({
    ...(await originale<typeof import('@capacitor/core')>()),
    Capacitor: { isNativePlatform: () => true, isPluginAvailable: () => true, getPlatform: () => 'android' },
    registerPlugin: () => ({ state: async () => ({ notifications: 'granted', notificationsRuntime: true, microphone: 'granted', runtime: {} }) }),
}))
vi.mock('@/services/appLock', () => ({ biometricUnlockAvailable: async () => false }))
vi.mock('@/lib/device/notificationsBridge', () => ({ TalosNotificationsBridge: { status: () => notifiche() } }))
vi.mock('@/lib/harness/avvisoPonteCodice', () => ({ leggiStatoPonteCodice: () => ponte() }))

const { readTalosDeviceState } = await import('@/services/devicePermissions')

describe('riga 285 p4: the state of the two rows opened by hand', () => {
    beforeEach(() => { notifiche.mockReset(); ponte.mockReset() })

    it('granted access and a connected bridge read as true', async () => {
        notifiche.mockResolvedValue({ granted: true, connected: true })
        ponte.mockResolvedValue('collegato')
        expect(await readTalosDeviceState()).toMatchObject({ notificationAccess: true, bridgeConnected: true })
    })

    it('access off and a bridge not connected read as false', async () => {
        notifiche.mockResolvedValue({ granted: false, connected: false })
        ponte.mockResolvedValue('staccato')
        expect(await readTalosDeviceState()).toMatchObject({ notificationAccess: false, bridgeConnected: false })
    })

    it('no answer, or a copy without the bridge, is null and never «not enabled»', async () => {
        notifiche.mockRejectedValue(new Error('not implemented'))
        ponte.mockResolvedValue('assente')
        expect(await readTalosDeviceState()).toMatchObject({ notificationAccess: null, bridgeConnected: null })
        ponte.mockResolvedValue('sconosciuto')
        expect((await readTalosDeviceState()).bridgeConnected).toBeNull()
    })
})
