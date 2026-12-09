// @vitest-environment jsdom
/**
 * Riga 285 p4 (Pad 09/12, foto 72, 76-79), the privacy page:
 * - «Reading your notifications» and «Running commands on this device» had neither a state nor a button;
 * - «Network access – Granted at install» wore the dashed «nothing known» circle instead of the check.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'

const leggiStato = vi.fn()
const apriNotifiche = vi.fn(async () => ({ opened: true }))
const vaiA = vi.fn(async () => undefined)

vi.mock('@/services/devicePermissions', async (originale) => {
    const vero = await originale<typeof import('@/services/devicePermissions')>()
    return { ...vero, readTalosDeviceState: (...argomenti: unknown[]) => leggiStato(...argomenti) }
})
vi.mock('@/lib/device/notificationsBridge', () => ({ TalosNotificationsBridge: { openSettings: () => apriNotifiche() } }))
vi.mock('@/router', () => ({ router: { push: (...argomenti: unknown[]) => vaiA(...argomenti) } }))

const { default: TalosMobileSettingsPrivacyPanel } = await import(
    '@/components/talos/settings/TalosMobileSettingsPrivacyPanel.vue'
)

async function pannello(speciali: { notificationAccess?: boolean | null, bridgeConnected?: boolean | null }) {
    leggiStato.mockResolvedValue({
        microphone: 'granted', notifications: 'granted', notificationsRuntime: true, biometricHardware: true,
        batteryExempt: true, manufacturer: 'oppo', brand: 'oneplus', runtime: {}, ...speciali,
    })
    const wrapper = mount(TalosMobileSettingsPrivacyPanel, {
        global: { stubs: { Button: { template: '<button v-bind="$attrs"><slot /></button>' } } },
    })
    await flushPromises()
    return wrapper
}
const riga = (w: Awaited<ReturnType<typeof pannello>>, id: string) => w.find(`[data-permission-row="${id}"]`)

describe('riga 285 p4: every row on the privacy page says where it stands', () => {
    beforeEach(() => { apriNotifiche.mockClear(); vaiA.mockClear() })

    it('notification access off: says so, and the button opens the system page for it', async () => {
        const w = await pannello({ notificationAccess: false, bridgeConnected: true })
        const notifiche = riga(w, 'notificationAccess')
        expect(notifiche.text().toLowerCase()).toContain('not enabled')
        const pulsante = notifiche.find('[data-testid="talos-permission-open"]')
        expect(pulsante.text()).toBe('Open system settings')
        await pulsante.trigger('click')
        await flushPromises()
        expect(apriNotifiche).toHaveBeenCalledTimes(1)
        expect(riga(w, 'bridge').text().toLowerCase()).toContain('allowed')
    })

    it('bridge not connected: says so, and the button goes to Device control', async () => {
        const w = await pannello({ notificationAccess: true, bridgeConnected: false })
        expect(riga(w, 'notificationAccess').text().toLowerCase()).toContain('allowed')
        const ponte = riga(w, 'bridge')
        expect(ponte.text().toLowerCase()).toContain('not enabled')
        await ponte.find('[data-testid="talos-permission-open"]').trigger('click')
        await flushPromises()
        expect(vaiA).toHaveBeenCalledWith({ name: 'settings-privilege' })
    })

    it('when the device did not answer, the two rows stay silent instead of inventing a state', async () => {
        const w = await pannello({ notificationAccess: null, bridgeConnected: null })
        for (const id of ['notificationAccess', 'bridge']) {
            expect(riga(w, id).find('button').exists()).toBe(false)
            expect(riga(w, id).text().toLowerCase()).not.toMatch(/allowed|not enabled/)
        }
    })

    it('network access, granted at install, wears the check and not the dashed circle', async () => {
        const w = await pannello({})
        expect(riga(w, 'network').find('.lucide-circle-check').exists()).toBe(true)
        expect(riga(w, 'network').find('.lucide-circle-dashed').exists()).toBe(false)
    })
})
