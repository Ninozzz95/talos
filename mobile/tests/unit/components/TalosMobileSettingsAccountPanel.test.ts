// @vitest-environment jsdom

import { beforeEach, describe, expect, it, vi } from 'vitest'
import { config, flushPromises, mount } from '@vue/test-utils'
import { computed } from 'vue'
import TalosMobileSettingsAccountPanel from '@/components/talos/settings/TalosMobileSettingsAccountPanel.vue'
import { TALOS_IT_MESSAGES } from '@/i18n/locales/it'
import { TALOS_MOBILE_INTRO_KEY } from '@/lib/introInjection'

// F2-T6 — Account panel: local-first identity truth, "Replay introduction"
// (desktop Account-tab parity) and the App lock opt-in (PIN + optional
// biometrics; flags in Preferences, PIN derivation in the Keystore).
const push = vi.fn()
const upsertDisplayName = vi.hoisted(() => vi.fn(async () => ({})))
const testI18n = config.global.plugins[0] as unknown as {
    global: {
        locale: { value: string }
        setLocaleMessage(locale: string, messages: typeof TALOS_IT_MESSAGES): void
    }
}
testI18n.global.setLocaleMessage('it', TALOS_IT_MESSAGES)
vi.mock('vue-router', () => ({
    useRouter: () => ({ push }),
}))
vi.mock('@/stores/chatController', () => ({
    useChatController: () => ({
        memories: { upsertDisplayName },
        chat: { state: chatState },
    }),
}))
const chatState = vi.hoisted(() => ({ persistenceStatus: 'ready' }))

const appLock = vi.hoisted(() => ({
    setupAppLockPin: vi.fn(async () => {}),
    assertAppLockPin: vi.fn(),
    clearAppLock: vi.fn(async () => {}),
    hasAppLockPin: vi.fn(async () => false),
    biometricUnlockAvailable: vi.fn(async () => false),
    verifyAppLockPin: vi.fn(async () => false),
    appLockThrottleRemainingMs: vi.fn(async () => 0),
    appLockPinIsWeak: vi.fn(async () => false),
    requestBiometricUnlock: vi.fn(async () => false),
}))
vi.mock('@/services/appLock', () => appLock)

// Debt S1: arming the lock now wraps the DATABASE key with the PIN. The panel
// must not claim a lock it failed to arm.
const protection = vi.hoisted(() => ({
    enableTalosDatabaseProtection: vi.fn(async () => ({ migrated: false })),
    disableTalosDatabaseProtection: vi.fn(async () => {}),
}))
vi.mock('@/services/databaseProtection', () => protection)

const dictationDiagnostics = vi.hoisted(() => vi.fn(async () => ({
    buildId: 'test-build',
    native: true,
    registered: true,
    pluginLoaded: true,
    methods: ['available'],
    permissionsRaw: '{"speechRecognition":"granted"}',
    availableRaw: '{"available":true}',
    available: true,
    trace: 'build test-build · available:ok(1ms)',
    error: null,
})))
vi.mock('@/services/dictationDiagnostica', () => ({
    talosDictationDiagnostics: dictationDiagnostics,
}))

const settingsMock = vi.hoisted(() => {
    const state = { security: { app_lock_enabled: false, app_lock_biometric: false, screen_secure: false } }
    return {
        state,
        setSecurity: vi.fn(async (patch: Record<string, boolean>) => {
            Object.assign(state.security, patch)
        }),
    }
})
vi.mock('@/stores/settings', () => ({ useSettingsStore: () => settingsMock }))

beforeEach(() => {
    localStorage.clear() // the web side of Preferences: the mark of the PIN must not cross from one test to the next
    testI18n.global.locale.value = 'en'
    push.mockReset()
    appLock.setupAppLockPin.mockReset().mockResolvedValue(undefined)
    appLock.hasAppLockPin.mockReset().mockResolvedValue(true)
    protection.enableTalosDatabaseProtection.mockReset().mockResolvedValue({ migrated: false })
    protection.disableTalosDatabaseProtection.mockReset().mockResolvedValue(undefined)
    appLock.clearAppLock.mockReset().mockResolvedValue(undefined)
    appLock.biometricUnlockAvailable.mockReset().mockResolvedValue(false)
    settingsMock.state.security = { app_lock_enabled: false, app_lock_biometric: false, screen_secure: false }
    settingsMock.setSecurity.mockClear()
    upsertDisplayName.mockClear()
})

function mountPanel(replayIntro = vi.fn()) {
    return {
        wrapper: mount(TalosMobileSettingsAccountPanel, {
            global: {
                stubs: { teleport: true },
                provide: {
                    [TALOS_MOBILE_INTRO_KEY as symbol]: {
                        introOpen: computed(() => false),
                        replaying: computed(() => false),
                        closeIntro: vi.fn(),
                        replayIntro,
                        setBack: vi.fn(),
                        handleBack: vi.fn(),
                    },
                },
            },
        }),
        replayIntro,
    }
}

describe('TalosMobileSettingsAccountPanel (F2-T6)', () => {
    it('states the local-first identity without a sign-in that does not sign in', () => {
        const { wrapper } = mountPanel()
        expect(wrapper.text()).toMatch(/local/i)
        expect(wrapper.text()).toMatch(/no account is required/i)
        // Owner 2026-12-02 (riga 284, 0.1.52): «Continue with Google/Apple · Soon» only answered «not yet» — gone.
        expect(wrapper.find('[data-testid^="talos-oauth-"]').exists()).toBe(false)
        expect(wrapper.text()).not.toMatch(/soon|roadmap|predisposed/i)
    })

    it('says the same in Italian, with no «Presto» and nothing «previsto»', () => {
        testI18n.global.locale.value = 'it'
        const { wrapper } = mountPanel()
        expect(wrapper.text()).toContain('Non serve un account.')
        expect(wrapper.text()).not.toMatch(/presto|prevista|Continua con Google/i)
    })

    it('edits and persists the local display name', async () => {
        const { wrapper } = mountPanel()
        const input = wrapper.get('[data-testid="talos-account-name"]')
        await input.setValue('Antonio')
        await wrapper.get('[data-testid="talos-account-name-save"]').trigger('click')
        await flushPromises()
        expect((wrapper.get('[data-testid="talos-account-name"]').element as HTMLInputElement).value).toBe('Antonio')
        expect(upsertDisplayName).toHaveBeenCalledWith('Antonio')
    })

    it('exposes one unified setup replay and returns to chat before opening it', async () => {
        const { wrapper, replayIntro } = mountPanel()
        await wrapper.get('button[data-testid="talos-setup-replay"]').trigger('click')
        expect(replayIntro).toHaveBeenCalledOnce()
        expect(push).toHaveBeenCalledWith({ name: 'chat' })
        expect(wrapper.find('[data-testid="talos-wizard-replay"]').exists()).toBe(false)
        expect(wrapper.find('[data-testid="talos-replay-intro"]').exists()).toBe(false)
    })

    it('DICT-ACCOUNT-01 labels a healthy diagnostic trace as details, never an error', async () => {
        const { wrapper } = mountPanel()
        await flushPromises()

        const diagnostics = wrapper.get('[data-testid="talos-dictation-diagnostics"]').text()
        expect(diagnostics).toContain('details:')
        expect(diagnostics).toContain('available:ok')
        expect(diagnostics).not.toContain('Error build')
    })
})

describe('TalosMobileSettingsAccountPanel app lock (F4-#25 OTP flow)', () => {
    it('enabling walks the OTP setup: 6-digit PIN, then confirm, arming on match', async () => {
        const { wrapper } = mountPanel()
        await wrapper.get('[data-testid="talos-applock-toggle"]').trigger('click')
        await flushPromises()
        // F5-#32: the PIN journey is a dedicated fullscreen modal.
        expect(wrapper.get('[data-testid="talos-applock-modal"]').attributes('aria-modal')).toBe('true')
        await wrapper.get('[data-testid="talos-applock-pin"]').setValue('123456')
        await flushPromises()
        await wrapper.get('[data-testid="talos-applock-pin-confirm"]').setValue('123456')
        await flushPromises()
        expect(appLock.setupAppLockPin).toHaveBeenCalledWith('123456')
        expect(settingsMock.setSecurity).toHaveBeenCalledWith({ app_lock_enabled: true, screen_secure: true })
    })

    it('rejects a mismatched confirmation honestly and restarts the confirm step', async () => {
        const { wrapper } = mountPanel()
        await wrapper.get('[data-testid="talos-applock-toggle"]').trigger('click')
        await wrapper.get('[data-testid="talos-applock-pin"]').setValue('123456')
        await flushPromises()
        await wrapper.get('[data-testid="talos-applock-pin-confirm"]').setValue('999999')
        await flushPromises()
        expect(wrapper.text()).toMatch(/do not match/i)
        expect(appLock.setupAppLockPin).not.toHaveBeenCalled()
        expect(settingsMock.setSecurity).not.toHaveBeenCalled()
        expect((wrapper.get('[data-testid="talos-applock-pin-confirm"]').element as HTMLInputElement).value).toBe('')
    })

    it('disabling requires the current PIN and clears only after verification', async () => {
        settingsMock.state.security = { app_lock_enabled: true, app_lock_biometric: false, screen_secure: true }
        appLock.verifyAppLockPin.mockResolvedValue(true)
        const { wrapper } = mountPanel()
        await wrapper.get('[data-testid="talos-applock-toggle"]').trigger('click')
        await flushPromises()
        expect(appLock.clearAppLock).not.toHaveBeenCalled()
        // SF-1: legacy PINs (4-8 digits) submit through the explicit Confirm.
        await wrapper.get('[data-testid="talos-applock-verify"]').setValue('4321')
        await wrapper.get('[data-testid="talos-applock-verify-submit"]').trigger('click')
        await flushPromises()
        expect(appLock.verifyAppLockPin).toHaveBeenCalledWith('4321')
        expect(appLock.clearAppLock).toHaveBeenCalledOnce()
        expect(settingsMock.setSecurity).toHaveBeenCalledWith({
            app_lock_enabled: false,
            app_lock_biometric: false,
        })
    })

    // Pad tour of 31/12: «Protect screen», turned on by the PIN alone, stayed on after the PIN was gone.
    async function pinOnAndOff(before: () => void, between?: (wrapper: ReturnType<typeof mountPanel>['wrapper']) => Promise<void>) {
        localStorage.clear()
        before()
        appLock.verifyAppLockPin.mockResolvedValue(true)
        const { wrapper } = mountPanel()
        const toggle = () => wrapper.get('[data-testid="talos-applock-toggle"]').trigger('click').then(flushPromises)
        await toggle()
        await wrapper.get('[data-testid="talos-applock-pin"]').setValue('481902')
        await flushPromises()
        await wrapper.get('[data-testid="talos-applock-pin-confirm"]').setValue('481902')
        await flushPromises()
        settingsMock.state.security = { app_lock_enabled: true, app_lock_biometric: false, screen_secure: true }
        await flushPromises()
        await between?.(wrapper)
        settingsMock.setSecurity.mockClear()
        const again = mountPanel().wrapper
        await again.get('[data-testid="talos-applock-toggle"]').trigger('click')
        await flushPromises()
        await again.get('[data-testid="talos-applock-verify"]').setValue('481902')
        await again.get('[data-testid="talos-applock-verify-submit"]').trigger('click')
        await flushPromises()
        return settingsMock.setSecurity.mock.calls.at(-1)![0]
    }

    it('SCREEN-01 turning the PIN off gives back the screen protection that only the PIN had turned on', async () => {
        expect(await pinOnAndOff(() => {})).toEqual({ app_lock_enabled: false, app_lock_biometric: false, screen_secure: false })
    })

    it('SCREEN-02 a protection the person had turned on before the PIN stays on', async () => {
        expect(await pinOnAndOff(() => { settingsMock.state.security.screen_secure = true }))
            .toEqual({ app_lock_enabled: false, app_lock_biometric: false })
    })

    it('SCREEN-03 touching the switch while the PIN is on makes it the choice of the person', async () => {
        expect(await pinOnAndOff(() => {}, async (wrapper) => {
            await wrapper.get('[data-testid="talos-screen-secure-toggle"]').trigger('click')
            await wrapper.get('[data-testid="talos-screen-secure-toggle"]').trigger('click')
            await flushPromises()
        })).toEqual({ app_lock_enabled: false, app_lock_biometric: false })
    })

    it.each([
        ['nessun PIN salvato: se ne sceglie uno', async () => false, 'talos-applock-pin'],
        ['il portachiavi non si legge: non è «nessun PIN», si chiede quello di prima', async () => { throw new Error('KEYSTORE') }, 'talos-applock-verify'],
    ] as const)('blocco acceso, %s', async (_nome, pin, campo) => {
        settingsMock.state.security = { app_lock_enabled: true, app_lock_biometric: false, screen_secure: true }
        appLock.hasAppLockPin.mockImplementation(pin)
        const { wrapper } = mountPanel()
        await wrapper.get('[data-testid="talos-applock-toggle"]').trigger('click')
        await flushPromises()
        expect(wrapper.find(`[data-testid="${campo}"]`).exists()).toBe(true)
        if (campo !== 'talos-applock-pin') return
        await wrapper.get('[data-testid="talos-applock-pin"]').setValue('481902')
        await flushPromises()
        await wrapper.get('[data-testid="talos-applock-pin-confirm"]').setValue('481902')
        await flushPromises()
        expect(protection.enableTalosDatabaseProtection).toHaveBeenCalledWith('481902')
        expect(appLock.setupAppLockPin).toHaveBeenCalledWith('481902')
        expect(settingsMock.setSecurity).toHaveBeenCalledWith({ app_lock_enabled: true, screen_secure: true })
    })

    it.each([true, false])('segno acceso %s, nessun PIN salvato e chat chiuse: niente PIN nuovo, il blocco resta com\'è e lo dice', async (acceso) => {
        settingsMock.state.security = { app_lock_enabled: acceso, app_lock_biometric: false, screen_secure: true }
        appLock.hasAppLockPin.mockResolvedValue(false)
        chatState.persistenceStatus = 'error'
        try {
            const { wrapper } = mountPanel()
            await wrapper.get('[data-testid="talos-applock-toggle"]').trigger('click')
            await flushPromises()
            expect(wrapper.find('[data-testid="talos-applock-pin"]').exists()).toBe(false)
            expect(wrapper.text()).toContain('Your chats stay closed')
        } finally {
            chatState.persistenceStatus = 'ready'
        }
    })

    it.each([
        ['TALOS_DB_KEY_REFUSED', 'The lock could not be removed: TALOS_DB_KEY_REFUSED'],
        ['osError: AEADBadTagException', 'The lock could not be removed.'],
    ])('a lock that could not be removed (%s): our code is said, the text of the keystore never', async (message, said) => {
        settingsMock.state.security = { app_lock_enabled: true, app_lock_biometric: false, screen_secure: true }
        appLock.verifyAppLockPin.mockResolvedValue(true)
        protection.disableTalosDatabaseProtection.mockRejectedValue(new Error(message))
        const { wrapper } = mountPanel()
        await wrapper.get('[data-testid="talos-applock-toggle"]').trigger('click')
        await flushPromises()
        await wrapper.get('[data-testid="talos-applock-verify"]').setValue('4321')
        await wrapper.get('[data-testid="talos-applock-verify-submit"]').trigger('click')
        await flushPromises()
        expect(wrapper.get('[data-testid="talos-applock-protect-error"]').text()).toBe(said)
        expect(appLock.clearAppLock).not.toHaveBeenCalled()
    })

    it('S1: refuses to arm the lock when the database key could not be protected', async () => {
        protection.enableTalosDatabaseProtection.mockRejectedValue(new Error('export refused'))
        const { wrapper } = mountPanel()
        await wrapper.get('[data-testid="talos-applock-toggle"]').trigger('click')
        await flushPromises()
        await wrapper.get('[data-testid="talos-applock-pin"]').setValue('481902')
        await flushPromises()
        await wrapper.get('[data-testid="talos-applock-pin-confirm"]').setValue('481902')
        await flushPromises()
        // A lock that reads "on" over an unprotected database is the exact
        // defect this change removes; failing closed is the only honest option.
        expect(settingsMock.setSecurity).not.toHaveBeenCalledWith(
            expect.objectContaining({ app_lock_enabled: true }))
        expect(wrapper.find('[data-testid="talos-applock-protect-error"]').exists()).toBe(true)
        // The record of the PIN is written only over a key that took it, and the raw error is not said.
        expect(appLock.setupAppLockPin).not.toHaveBeenCalled()
        expect(wrapper.text()).not.toContain('export refused')
    })

    it('keeps the lock armed when the verification PIN is wrong', async () => {
        settingsMock.state.security = { app_lock_enabled: true, app_lock_biometric: false, screen_secure: true }
        appLock.verifyAppLockPin.mockResolvedValue(false)
        const { wrapper } = mountPanel()
        await wrapper.get('[data-testid="talos-applock-toggle"]').trigger('click')
        await flushPromises()
        await wrapper.get('[data-testid="talos-applock-verify"]').setValue('999999')
        await wrapper.get('[data-testid="talos-applock-verify-submit"]').trigger('click')
        await flushPromises()
        expect(wrapper.text()).toMatch(/not recognized/i)
        expect(appLock.clearAppLock).not.toHaveBeenCalled()
        expect(settingsMock.setSecurity).not.toHaveBeenCalled()
    })

    it('disables through biometrics when they are enabled and available', async () => {
        settingsMock.state.security = { app_lock_enabled: true, app_lock_biometric: true, screen_secure: true }
        appLock.biometricUnlockAvailable.mockResolvedValue(true)
        appLock.requestBiometricUnlock.mockResolvedValue(true)
        const { wrapper } = mountPanel()
        await flushPromises()
        await wrapper.get('[data-testid="talos-applock-toggle"]').trigger('click')
        await flushPromises()
        await wrapper.get('[data-testid="talos-applock-verify-biometric"]').trigger('click')
        await flushPromises()
        expect(appLock.requestBiometricUnlock).toHaveBeenCalled()
        expect(appLock.clearAppLock).toHaveBeenCalledOnce()
    })

    it('offers the biometric toggle only when the lock is armed AND the device supports it', async () => {
        appLock.biometricUnlockAvailable.mockResolvedValue(true)
        settingsMock.state.security = { app_lock_enabled: true, app_lock_biometric: false, screen_secure: true }
        const { wrapper } = mountPanel()
        await flushPromises()
        await wrapper.get('[data-testid="talos-applock-biometric"]').trigger('click')
        expect(settingsMock.setSecurity).toHaveBeenCalledWith({ app_lock_biometric: true })
    })

    it('hides the biometric toggle honestly when the device has none', async () => {
        settingsMock.state.security = { app_lock_enabled: true, app_lock_biometric: false, screen_secure: true }
        const { wrapper } = mountPanel()
        await flushPromises()
        expect(wrapper.find('[data-testid="talos-applock-biometric"]').exists()).toBe(false)
    })
})

describe('B20 · profile and app lock', () => {
    it('explains the screen protection side effect before enabling the PIN', async () => {
        const { wrapper } = mountPanel()
        expect(wrapper.get('[data-testid="talos-account-identity"]').text()).toContain('Profile on this device')
        expect(wrapper.get('#talos-pin-effect').text()).toContain('screen protection')
        await wrapper.get('[data-testid="talos-applock-toggle"]').trigger('click')
        const modal = wrapper.get('[data-testid="talos-applock-modal"]')
        expect(modal.attributes('aria-labelledby')).toBe('talos-pin-title')
        // The field itself carries the 48 px target (TalosMobilePinInput), not a wrapper around it.
        expect(modal.get('[data-testid="talos-applock-pin"]').classes()).toContain('h-touch')
        expect(modal.get('#talos-pin-title').text()).toMatch(/pin/i)
        await wrapper.get('[data-testid="talos-applock-pin"]').setValue('123456')
        await flushPromises()
        expect(wrapper.find('[data-testid="talos-applock-pin-confirm"]').exists()).toBe(true)
        expect(wrapper.get('[data-testid="talos-applock-modal"] h2').attributes('id')).toBe('talos-pin-title')
        expect(wrapper.get('[data-testid="talos-applock-modal"] h2').text()).toMatch(/confirm/i)
        await modal.trigger('keydown', { key: 'Escape' })
        expect(settingsMock.setSecurity).not.toHaveBeenCalled()
        wrapper.unmount()
    })

    it('names the operation being confirmed and does not disarm on open', async () => {
        settingsMock.state.security.app_lock_enabled = true
        const { wrapper } = mountPanel()
        expect(wrapper.get('#talos-pin-effect').text()).toContain('verify your identity')
        await wrapper.get('[data-testid="talos-applock-toggle"]').trigger('click')
        expect(wrapper.get('#talos-pin-title').text()).toMatch(/turn off app lock/i)
        expect(appLock.clearAppLock).not.toHaveBeenCalled()
        wrapper.unmount()
    })
})
